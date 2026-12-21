import { Router } from "express";
import { validateSession, getProjectById, ensureProjectTestingSchema, getProjectTestData, addProjectTester, changeProjectTester, saveProjectDailyCount, addProjectEvent, updateProjectTestingFields, setProjectTestStatus } from "../store.js";
import { getPlatformJourney } from "../../src/test-program-rules.js";

const TEST_STATUSES = new Set(["onboarding", "recruiting", "ready_to_start", "testing", "at_risk", "report_ready", "complete"]);
const PAYMENT_FLAGS = new Set(["none", "refunded", "disputed"]);
const PLATFORMS = new Set(["android", "ios"]);
const TIERS = new Set(["starter", "intelligence", "assurance"]);
const VALID_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isProjectTestingAdmin(req, adminPassword = process.env.ADMIN_PASSWORD || "Tragency001$") {
  return Boolean(adminPassword && String(req.headers["x-admin-key"] || "") === adminPassword);
}
function getToken(req) { const value = req.headers.authorization || ""; return value.startsWith("Bearer ") ? value.slice(7) : null; }
function clientKey(req) { return String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "anonymous").split(",")[0].trim(); }
function validDate(value) { if (!VALID_DATE.test(String(value || ""))) return false; const date = new Date(`${value}T00:00:00.000Z`); return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10) === value; }
function validTimezone(value) { try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; } }
function localDate(instant, timezone) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(instant);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function validUrl(value) { try { const url = new URL(value); return url.protocol === "https:"; } catch { return false; } }
function boundedText(value, max) { return typeof value === "string" && value.trim().length > 0 && value.trim().length <= max; }
const testingRateBuckets = new Map();
export function allowProjectTestingRequest(key, now = Date.now()) {
  const current = testingRateBuckets.get(key) || { count: 0, resetAt: now + 60000 };
  if (now >= current.resetAt) { current.count = 0; current.resetAt = now + 60000; }
  current.count += 1; testingRateBuckets.set(key, current);
  if (testingRateBuckets.size > 5000) for (const [bucket, value] of testingRateBuckets) if (now >= value.resetAt) testingRateBuckets.delete(bucket);
  return current.count <= 60;
}
function safeError(res, status, message) { return res.status(status).json({ ok: false, error: message }); }

export function createProjectTestingRouter(deps = {}) {
  const router = Router();
  const adminCheck = deps.isAdmin || isProjectTestingAdmin;
  const getProject = deps.getProjectById || getProjectById;
  const getData = deps.getProjectTestData || getProjectTestData;
  const event = deps.addProjectEvent || addProjectEvent;
  const rateLimit = deps.checkRateLimit || allowProjectTestingRequest;
  const authenticate = deps.validateSession || validateSession;
  const projectUrl = (deps.ticketServiceUrl || process.env.TICKET_SERVICE_URL || process.env.VITE_TICKET_SERVICE_URL || "").replace(/\/$/, "");

  router.use(async (req, res, next) => {
    if (!rateLimit(`project-testing:${clientKey(req)}`)) return safeError(res, 429, "Too many requests. Please try again shortly.");
    if (adminCheck(req)) { req.testingAdmin = true; req.testingActor = "admin"; return next(); }
    try {
      const auth = await authenticate(getToken(req));
      if (!auth) return safeError(res, 401, "Login required.");
      req.testingUser = auth;
      req.testingActor = String(auth.email || "client").slice(0, 254);
      return next();
    } catch { return safeError(res, 401, "Login required."); }
  });

  router.get("/:id", async (req, res) => {
    try {
      const project = await getProject(req.params.id);
      if (!project) return safeError(res, 404, "Project not found.");
      const admin = req.testingAdmin;
      if (!admin && project.email?.toLowerCase() !== req.testingUser.email?.toLowerCase()) return safeError(res, 404, "Project not found.");
      await (deps.ensureSchema || ensureProjectTestingSchema)();
      const data = await getData(project.id, !admin);
      const counts = data.counts || [];
      const today = new Date();
      const journey = project.test_start_date ? getPlatformJourney({ platform: project.platform || "android", testStartDate: String(project.test_start_date).slice(0,10), testLengthDays: project.test_length_days || 14, testTimezone: project.test_timezone || "UTC", counts, now: today }) : null;
      const latestCount = counts.at(-1)?.optedInCount ?? 0;
      const displayStatus = !project.test_start_date && latestCount >= (project.target_testers || 12) ? "ready_to_start" : project.test_status;
      const safeProject = { id: project.id, platform: project.platform, tier: project.tier, app_name: project.app_name, package_id: project.package_id, bundle_id: project.bundle_id, test_track: project.test_track, test_start_date: project.test_start_date, test_started_at: project.test_started_at, test_restart_reason: project.test_restart_reason, test_timezone: project.test_timezone, test_length_days: project.test_length_days, test_status: displayStatus, target_testers: project.target_testers, report_url: project.report_url };
      return res.json({ ok: true, project: admin ? { ...project, test_status: displayStatus } : safeProject, ...data, journey });
    } catch (error) { console.error("[project-testing/read]", error?.message || "unknown"); return safeError(res, 500, "Could not load testing details."); }
  });

  router.patch("/:id", async (req, res) => {
    if (!req.testingAdmin) return safeError(res, 403, "Admin access required.");
    const allowed = new Set(["platform","tier","app_name","package_id","bundle_id","test_track","test_start_date","test_timezone","test_length_days","test_status","target_testers","report_url","payment_flag"]);
    const body = req.body || {};
    const fields = Object.fromEntries(Object.entries(body).filter(([key]) => allowed.has(key)));
    if (!Object.keys(fields).length || Object.keys(body).some((key) => key !== "confirmed" && !allowed.has(key))) return safeError(res, 400, "No valid fields provided.");
    if (fields.platform && !PLATFORMS.has(fields.platform)) return safeError(res, 400, "Platform must be android or ios.");
    if (fields.tier && !TIERS.has(fields.tier)) return safeError(res, 400, "Invalid service tier.");
    if (fields.test_status && !TEST_STATUSES.has(fields.test_status)) return safeError(res, 400, "Invalid test status.");
    if (fields.payment_flag && !PAYMENT_FLAGS.has(fields.payment_flag)) return safeError(res, 400, "Invalid payment flag.");
    if (fields.payment_flag !== undefined && req.body.confirmed !== true) return safeError(res, 409, "Confirm this payment flag change.");
    if (fields.test_status !== undefined && req.body.confirmed !== true) return safeError(res, 409, "Confirm this test status change.");
    if (fields.test_start_date && !validDate(fields.test_start_date)) return safeError(res, 400, "Use a valid YYYY-MM-DD test start date.");
    if (fields.test_timezone && !validTimezone(fields.test_timezone)) return safeError(res, 400, "Use a valid IANA time zone.");
    if (fields.test_length_days != null && (!Number.isInteger(Number(fields.test_length_days)) || Number(fields.test_length_days) < 1 || Number(fields.test_length_days) > 365)) return safeError(res, 400, "Test length must be 1 to 365 days.");
    if (fields.target_testers != null && (!Number.isInteger(Number(fields.target_testers)) || Number(fields.target_testers) < 1 || Number(fields.target_testers) > 500)) return safeError(res, 400, "Tester target must be 1 to 500.");
    if (fields.report_url && !validUrl(fields.report_url)) return safeError(res, 400, "Report link must use HTTPS.");
    for (const field of ["app_name", "package_id", "bundle_id", "test_track"]) if (fields[field] != null && (!boundedText(fields[field], 200) || /[<>]/.test(fields[field]))) return safeError(res, 400, `${field} is invalid or too long.`);
    if (fields.platform === "android" && fields.bundle_id) return safeError(res, 400, "Android projects use package_id, not bundle_id.");
    if (fields.platform === "ios" && fields.package_id) return safeError(res, 400, "iOS projects use bundle_id, not package_id.");
    if (fields.package_id && !/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/.test(fields.package_id)) return safeError(res, 400, "Package ID must be a dotted Android identifier.");
    if (fields.bundle_id && !/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(fields.bundle_id)) return safeError(res, 400, "Bundle ID must be a dotted iOS identifier.");
    try {
      const before = await getProject(req.params.id);
      if (!before) return safeError(res, 404, "Project not found.");
      const updated = await (deps.updateFields || updateProjectTestingFields)(req.params.id, fields);
      for (const [key, value] of Object.entries(fields)) if (before[key] !== value) await event(req.params.id, { type: key === "payment_flag" ? "payment_flag_changed" : key === "test_status" ? "test_status_changed" : "project_field_changed", actor: req.testingActor, summary: `${key} changed from ${String(before[key] ?? "—")} to ${String(value)}`, visibleToClient: false });
      return res.json({ ok: true, project: updated });
    } catch (error) { console.error("[project-testing/update]", error?.message || "unknown"); return safeError(res, 500, "Could not update testing details."); }
  });

  router.post("/:id/start", async (req, res) => {
    if (!req.testingAdmin) return safeError(res, 403, "Admin access required.");
    const project = await getProject(req.params.id);
    if (!project) return safeError(res, 404, "Project not found.");
    const startAt = req.body?.start_at ? new Date(req.body.start_at) : new Date();
    if (Number.isNaN(startAt.getTime())) return safeError(res, 400, "Use a valid start date and time.");
    const target = Number(project.target_testers || 12);
    const data = await getData(project.id, false);
    const joined = data.counts?.at(-1)?.optedInCount ?? 0;
    if (joined < target && req.body?.override !== true) return res.status(409).json({ ok: false, code: "TESTER_TARGET_NOT_MET", error: `Only ${joined} of ${target} testers have opted in. Confirm an override with a note to start anyway.` });
    if (joined < target && !boundedText(req.body?.override_note, 1000)) return safeError(res, 400, "An override note is required when starting below the tester target.");
    try {
      const startDate = localDate(startAt, project.test_timezone || "UTC");
      const updated = await (deps.updateFields || updateProjectTestingFields)(project.id, { test_start_date: startDate, test_started_at: startAt.toISOString(), test_status: "testing" });
      await event(project.id, { type: "test_started", actor: req.testingActor, summary: `Testing started on ${startDate}${joined < target ? ` below target (${joined}/${target}); override: ${String(req.body.override_note).trim()}` : ""}`, visibleToClient: true });
      return res.json({ ok: true, project: updated });
    } catch (error) { console.error("[project-testing/start]", error?.message || "unknown"); return safeError(res, 500, "Could not start the test."); }
  });

  router.post("/:id/restart", async (req, res) => {
    if (!req.testingAdmin) return safeError(res, 403, "Admin access required.");
    if (!boundedText(req.body?.reason, 1000)) return safeError(res, 400, "A restart reason is required.");
    const project = await getProject(req.params.id);
    if (!project) return safeError(res, 404, "Project not found.");
    const startAt = req.body?.start_at ? new Date(req.body.start_at) : new Date();
    if (Number.isNaN(startAt.getTime())) return safeError(res, 400, "Use a valid start date and time.");
    try {
      const startDate = localDate(startAt, project.test_timezone || "UTC");
      const updated = await (deps.updateFields || updateProjectTestingFields)(project.id, { test_start_date: startDate, test_started_at: startAt.toISOString(), test_restart_reason: String(req.body.reason).trim(), test_status: "testing" });
      await event(project.id, { type: "test_restarted", actor: req.testingActor, summary: `Testing count restarted from ${startDate}: ${String(req.body.reason).trim()}`, visibleToClient: true });
      return res.json({ ok: true, project: updated });
    } catch (error) { console.error("[project-testing/restart]", error?.message || "unknown"); return safeError(res, 500, "Could not restart the test."); }
  });

  router.post("/:id/testers", async (req, res) => {
    if (!req.testingAdmin) return safeError(res, 403, "Admin access required.");
    const handle = String(req.body?.handle || "").trim();
    const discordHandle = req.body?.discord_handle == null || req.body.discord_handle === "" ? null : String(req.body.discord_handle).trim();
    if (!boundedText(handle, 80) || /[@\s]/.test(handle) || (discordHandle && !boundedText(discordHandle, 80))) return safeError(res, 400, "Enter a tester handle (not an email) and optional Discord handle, up to 80 characters.");
    try { if (!await getProject(req.params.id)) return safeError(res, 404, "Project not found."); const tester = await (deps.addTester || addProjectTester)(req.params.id, { handle, discordHandle }); await event(req.params.id,{type:"tester_added",actor:req.testingActor,summary:`Tester ${handle} added`,visibleToClient:false}); return res.status(201).json({ok:true,tester}); }
    catch(error){ console.error("[project-testing/tester-add]",error?.message||"unknown"); return safeError(res,500,"Could not add tester."); }
  });

  router.patch("/:id/testers/:testerId", async (req,res) => {
    if (!req.testingAdmin) return safeError(res,403,"Admin access required.");
    const status=req.body?.status;
    if(!["dropped","replaced"].includes(status)) return safeError(res,400,"Status must be dropped or replaced.");
    try { let replacement=null; if(status==="replaced"){const replacementHandle=String(req.body?.replacement_handle||"").trim(); if(!boundedText(replacementHandle,80)||/[@\s]/.test(replacementHandle))return safeError(res,400,"Enter a replacement tester handle, not an email."); replacement=await (deps.addTester||addProjectTester)(req.params.id,{handle:replacementHandle,discordHandle:null});} const tester=await (deps.changeTester||changeProjectTester)(req.params.id,req.params.testerId,status,replacement?.id||null); if(!tester) return safeError(res,404,"Tester not found."); await event(req.params.id,{type:`tester_${status}`,actor:req.testingActor,summary:replacement?`Tester ${tester.handle} replaced by ${replacement.handle}`:`Tester ${tester.handle} marked ${status}`,visibleToClient:false}); return res.json({ok:true,tester,replacement}); }
    catch(error){ console.error("[project-testing/tester-change]",error?.message||"unknown"); return safeError(res,500,"Could not update tester."); }
  });

  router.put("/:id/counts", async (req,res) => {
    if(!req.testingAdmin) return safeError(res,403,"Admin access required.");
    const date=String(req.body?.date||""); const count=Number(req.body?.opted_in_count); const note=req.body?.note == null ? null : String(req.body.note).trim();
    if(!validDate(date)||!Number.isInteger(count)||count<0||count>500||(note&&note.length>1000)) return safeError(res,400,"Provide a valid date, count from 0 to 500, and note up to 1,000 characters.");
    try { const project=await getProject(req.params.id); if(!project) return safeError(res,404,"Project not found."); const zone=project.test_timezone||"UTC"; const todayParts=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()); const currentDay=Object.fromEntries(todayParts.map(part=>[part.type,part.value])); const today=`${currentDay.year}-${currentDay.month}-${currentDay.day}`; if(date>today)return safeError(res,400,"You can log today or back-fill a past date, not a future date."); if(project.test_start_date&&date<String(project.test_start_date).slice(0,10))return safeError(res,400,"Count date cannot be before this project's testing start date."); const saved=await (deps.saveCount||saveProjectDailyCount)(req.params.id,date,count,note,req.testingActor); const journey=getPlatformJourney({platform:project.platform||"android",testStartDate:String(project.test_start_date||date).slice(0,10),testLengthDays:project.test_length_days||14,testTimezone:project.test_timezone||"UTC",counts:[...(await getData(req.params.id)).counts.filter(row=>row.date!==date),saved]}); if(project.platform!=="ios") await (deps.setStatus||setProjectTestStatus)(req.params.id,journey.restartWarning?"at_risk":journey.status==="safe"||journey.status==="low_buffer"||journey.status==="at_risk"?"testing":journey.status==="not_running"?"at_risk":"onboarding"); await event(req.params.id,{type:"daily_count_logged",actor:req.testingActor,summary:`${count} opted-in testers recorded for ${date}${count<12&&project.platform!=="ios"?"; restart warning":""}`,visibleToClient:false}); return res.json({ok:true,count:saved,journey}); }
    catch(error){ console.error("[project-testing/count]",error?.message||"unknown"); return safeError(res,500,"Could not save daily count."); }
  });

  router.post("/:id/notes", async (req,res) => {
    if(!req.testingAdmin) return safeError(res,403,"Admin access required.");
    const summary=String(req.body?.summary||"").trim(); if(!boundedText(summary,2000)) return safeError(res,400,"Internal note is required (up to 2,000 characters).");
    try{if(!await getProject(req.params.id))return safeError(res,404,"Project not found."); const note=await event(req.params.id,{type:"internal_note",actor:req.testingActor,summary,visibleToClient:false}); return res.status(201).json({ok:true,event:note});}catch(error){console.error("[project-testing/note]",error?.message||"unknown");return safeError(res,500,"Could not save internal note.");}
  });

  router.post("/:id/updates/:eventId/retry", async (req,res) => {
    if(!req.testingAdmin)return safeError(res,403,"Admin access required.");
    try{
      const project=await getProject(req.params.id); if(!project)return safeError(res,404,"Project not found.");
      if(!projectUrl||!process.env.INTERNAL_API_SECRET||!project.discord_ticket_channel_id)return safeError(res,503,"Discord delivery is not configured or this project has no linked ticket channel.");
      const {events}=await getData(req.params.id,false); const saved=(events||[]).find(item=>String(item.id)===String(req.params.eventId)&&item.visible_to_client===true);
      if(!saved)return safeError(res,404,"Saved client update not found.");
      const response=await fetch(`${projectUrl}/api/ticket/notify`,{method:"POST",headers:{"content-type":"application/json","x-internal-secret":process.env.INTERNAL_API_SECRET},body:JSON.stringify({channelId:project.discord_ticket_channel_id,type:"note",details:{project_id:project.id,message:saved.summary}}),signal:AbortSignal.timeout(8000)});
      const payload=await response.json().catch(()=>({})); if(!response.ok)throw new Error(payload.error||`Ticket service returned HTTP ${response.status}`);
      return res.json({ok:true,update:saved,notification:payload});
    }catch(error){const message=String(error?.message||"Discord notification failed").slice(0,300);console.error("[project-testing/retry]",message);return res.status(502).json({ok:false,error:`Discord retry failed: ${message}`,retry_available:true});}
  });

  router.post("/:id/updates", async (req,res) => {
    if(!req.testingAdmin)return safeError(res,403,"Admin access required.");
    const summary=String(req.body?.summary||"").trim(); const notify=req.body?.notify_discord===true;
    if(!boundedText(summary,2000))return safeError(res,400,"Client update is required (up to 2,000 characters).");
    try{
      const project=await getProject(req.params.id); if(!project)return safeError(res,404,"Project not found.");
      const update=await event(req.params.id,{type:"client_update",actor:req.testingActor,summary,visibleToClient:true});
      let notification=null;
      if(notify){
        if(!projectUrl||!process.env.INTERNAL_API_SECRET||!project.discord_ticket_channel_id) return res.status(503).json({ok:false,error:"The update was saved, but Discord delivery is not configured or this project has no linked ticket channel.",update,retry_available:true});
        try{const response=await fetch(`${projectUrl}/api/ticket/notify`,{method:"POST",headers:{"content-type":"application/json","x-internal-secret":process.env.INTERNAL_API_SECRET},body:JSON.stringify({channelId:project.discord_ticket_channel_id,type:"note",details:{project_id:project.id,message:summary}}),signal:AbortSignal.timeout(8000)}); const payload=await response.json().catch(()=>({})); if(!response.ok) throw new Error(payload.error||`Ticket service returned HTTP ${response.status}`); notification=payload;}
        catch(error){const message=String(error?.message||"Discord notification failed").slice(0,300); await event(req.params.id,{type:"discord_update_failed",actor:req.testingActor,summary:`Discord delivery failed for client update: ${message}`,visibleToClient:false}); return res.status(502).json({ok:false,error:`Update saved, but Discord delivery failed: ${message}`,update,retry_available:true});}
      }
      return res.status(201).json({ok:true,update,notification});
    }catch(error){console.error("[project-testing/update-post]",error?.message||"unknown");return safeError(res,500,"Could not post client update.");}
  });
  return router;
}
export default createProjectTestingRouter();
