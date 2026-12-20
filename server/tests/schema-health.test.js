import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createSchemaHealthHandler } from "../schema-health.js";

test("schema health endpoint is admin-only and returns applied migrations", async (t) => {
  const app=express();
  app.get("/api/health/schema",createSchemaHealthHandler({isAdmin:req=>req.headers["x-admin-key"]==="ops",getSchemaStatus:async()=>({applied:[{version:"002_project_testing"}],required:["002_project_testing"]})}));
  const server=await new Promise(resolve=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s));});
  t.after(()=>new Promise((resolve,reject)=>server.close(err=>err?reject(err):resolve())));
  const url=`http://127.0.0.1:${server.address().port}/api/health/schema`;
  assert.equal((await fetch(url)).status,401);
  const response=await fetch(url,{headers:{"x-admin-key":"ops"}});
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).applied.map(x=>x.version),["002_project_testing"]);
});
