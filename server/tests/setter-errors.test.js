import test from "node:test";
import assert from "node:assert/strict";
import { setterErrorText, setterNetworkError } from "../../src/setter-errors.js";

test("Setter HTTP error text includes the real status and server code", () => {
  assert.equal(
    setterErrorText({ response: { status: 401 }, data: { error: "Unauthorized.", code: "ADMIN_LOGIN_REQUIRED" } }, "/api/setters/admin/applications"),
    "Error 401: admin login required (ADMIN_LOGIN_REQUIRED)",
  );
  assert.equal(
    setterErrorText({ response: { status: 503 }, data: { error: "Setter request failed.", code: "SETTER_REQUEST_FAILED" } }, "/api/setters/admin/applications"),
    "Error 503: Setter request failed. (SETTER_REQUEST_FAILED)",
  );
});

test("Setter network failures include a route label and network code", () => {
  assert.equal(
    setterNetworkError(new Error("connection refused"), "GET /api/setters/admin/applications"),
    "Error 0: GET /api/setters/admin/applications: connection refused (NETWORK_ERROR)",
  );
});
