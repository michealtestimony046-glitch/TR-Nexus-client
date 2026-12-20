import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  createProjectOnboardingRouter,
  DEFAULT_SETTINGS,
  validateOnboardingSettings,
  validateUpload,
  sanitizeFilename,
} from "../routes/project-onboarding.js";
import {
  MAX_LEGACY_AUDIO_BYTES,
  canonicalFileMessage,
  isChatAttachmentAvailable,
  validateMessagePayload,
} from "../chat-message-validation.js";

test("upload validation requires allowed matching extension/MIME and configured byte ceiling", () => {
  const good = { filename: "report.PDF", mime: "application/pdf", size: 512 };
  assert.equal(validateUpload(good).ok, true);
  assert.equal(validateUpload({ ...good, mime: "text/plain" }).ok, false);
  assert.equal(validateUpload({ ...good, filename: "payload.exe" }).ok, false);
  assert.equal(validateUpload({ ...good, size: 10 * 1024 * 1024 + 1 }).ok, false);
  assert.equal(validateUpload({ ...good, size: 0 }).ok, false);
  assert.equal(validateUpload({ filename: "photo.jpeg", mime: "image/jpeg", size: 1 }).ok, true);
});

test("filename sanitization removes traversal and control characters", () => {
  assert.equal(sanitizeFilename("../../secret\n.pdf"), "_._secret_.pdf");
  assert.ok(!sanitizeFilename("../x").includes("/"));
});

test("admin settings accept defaults and reject untrusted MIME/template shapes and invalid bounds", () => {
  const valid = structuredClone(DEFAULT_SETTINGS);
  assert.equal(validateOnboardingSettings(valid).ok, true);
  assert.equal(validateOnboardingSettings({ ...valid, allowedFiles: { pdf: "text/html" } }).ok, false);
  assert.equal(validateOnboardingSettings({ ...valid, testLengthDays: 366 }).ok, false);
  assert.equal(validateOnboardingSettings({ ...valid, checklistTemplates: { android: [{ key: "same", label: "One" }, { key: "same", label: "Two" }], ios: [] } }).ok, false);
  assert.equal(validateOnboardingSettings({ ...valid, updateMessages: [{ html: "<script>" }] }).ok, false);
});

test("chat message validation bounds text and legacy audio and requires file IDs", () => {
  assert.equal(validateMessagePayload("text", "hello").ok, true);
  assert.equal(validateMessagePayload("text", "x".repeat(10_001)).ok, false);
  assert.equal(validateMessagePayload("audio", "data:audio/webm;base64,%%%=").ok, false);
  const tooLarge = Buffer.alloc(MAX_LEGACY_AUDIO_BYTES + 1).toString("base64");
  assert.equal(validateMessagePayload("voice", `data:audio/webm;base64,${tooLarge}`).ok, false);
  const allowed = Buffer.alloc(4, 1).toString("base64");
  assert.equal(validateMessagePayload("voice", `data:audio/webm;base64,${allowed}`).ok, true);
  assert.equal(validateMessagePayload("file", JSON.stringify({ filename: "forged.pdf" })).ok, false);
  assert.equal(validateMessagePayload("file", JSON.stringify({ fileId: "12", filename: "forged.pdf" })).ok, true);
  assert.equal(canonicalFileMessage({ id: 12, filename: "safe.pdf", mime: "application/pdf", size: "512" }), JSON.stringify({ fileId: "12", filename: "safe.pdf", mime: "application/pdf", size: 512 }));
  assert.equal(isChatAttachmentAvailable({ id: 12, project_id: "p1", visible_to_client: true }, "p1"), true);
  assert.equal(isChatAttachmentAvailable({ id: 12, project_id: "p2", visible_to_client: true }, "p1"), false);
  assert.equal(isChatAttachmentAvailable({ id: 12, project_id: "p1", visible_to_client: false }, "p1"), false);
});

test("client project ownership and hidden-file visibility are enforced", async (t) => {
  const app = express();
  app.use(express.json());
  const sql = async (strings) => {
    const query = strings.join("?");
    if (query.includes("SELECT settings FROM project_onboarding_settings")) return [{ settings: { ...DEFAULT_SETTINGS, testLengthDays: 21 } }];
    if (query.includes("project_checklist_items")) return [];
    if (query.includes("project_links")) return [];
    if (query.includes("project_files") && query.includes("visible_to_client=true")) return [];
    if (query.includes("project_files")) return [{ id: 8, project_id: "p1", filename: "secret.pdf", storage_key: "p1/private", mime: "application/pdf", visible_to_client: false }];
    return [];
  };
  app.use("/api/project-onboarding", createProjectOnboardingRouter({
    validateSession: async (token) => token === "owner" ? { email: "owner@example.test" } : token === "stranger" ? { email: "stranger@example.test" } : null,
    isAdmin: () => false,
    rateLimit: () => true,
    ensureSchema: async () => {},
    getDatabase: () => sql,
    getProject: async (id) => id === "p1" ? { id, email: "owner@example.test", platform: "ios" } : null,
    getProjectTestData: async () => ({ events: [] }),
  }));
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}/api/project-onboarding/p1`;
  assert.equal((await fetch(base)).status, 401);
  assert.equal((await fetch(base, { headers: { authorization: "Bearer stranger" } })).status, 404);
  const own = await fetch(base, { headers: { authorization: "Bearer owner" } }).then((response) => response.json());
  assert.equal(own.ok, true);
  assert.equal(own.project.test_length_days, 21);
  assert.equal(own.files.length, 0);
  const download = await fetch(`${base}/files/8/download`, { headers: { authorization: "Bearer owner" } });
  assert.equal(download.status, 404);
});
