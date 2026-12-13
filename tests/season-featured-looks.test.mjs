import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { authRequest, readSessionToken, unavailable } from "../lib/server/auth.js";

const season = "30000000-0000-4000-8000-000000000018";
const user = "80000000-0000-4000-8000-000000000001";
const token = "a".repeat(43);
const origin = "https://fixture.example";
process.env.AUTH_ORIGIN = origin;
const cookie = "__Host-rr_session";

const calls = [];
let saveResult = [];
globalThis.featuredTest = {
  authRequest, readSessionToken, unavailable,
  matchesVoteAccount: async (req, res) => {
    if (req.headers["x-rr-account"] === user) return true;
    res.status(409).json({ success: false });
    return false;
  },
  save: async (...args) => { calls.push(args); return saveResult; },
  read: async (...args) => { calls.push(args); return []; },
};

const hooks = registerHooks({
  resolve(specifier, context, next) {
    const stub = specifier === "../../lib/server/auth"
      ? "export const { authRequest, readSessionToken, unavailable, matchesVoteAccount, save: saveSeasonFeaturedLooks } = globalThis.featuredTest;"
      : specifier === "../../lib/server/featuredLooks"
        ? "export const { read: readSeasonFeaturedLooks } = globalThis.featuredTest;"
        : null;
    return stub ? { url: "data:text/javascript," + encodeURIComponent(stub), shortCircuit: true } : next(specifier, context);
  },
});
const { default: handler } = await import("../pages/api/season-featured-looks.js");
hooks.deregister();

async function request(method, body, requestOrigin = origin, session = token, expected = user) {
  const res = {
    headers: {}, setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; }, json(value) { this.body = value; },
  };
  await handler({ method, body, query: { user_id: user, season_id: season }, cookies: { [cookie]: session },
    headers: { origin: requestOrigin, "x-rr-account": expected, "content-type": "application/json" } }, res);
  return res;
}

test("public read and session-scoped replacement", async () => {
  assert.equal((await request("GET")).code, 200);
  assert.deepEqual(calls.pop(), [user, season]);
  const payload = { season_id: season, selections: [] };
  assert.equal((await request("POST", payload, "https://elsewhere.example")).code, 403);
  assert.equal((await request("POST", payload, origin, null)).code, 401);
  assert.equal((await request("POST", { ...payload, user_id: user })).code, 400);
  assert.equal((await request("POST", payload, origin, token, null)).code, 409);
  assert.equal((await request("POST", payload, origin, token, season)).code, 409);
  assert.deepEqual(calls, []);
  assert.deepEqual((await request("POST", payload)).body, { success: true, selections: [] });
  assert.deepEqual(calls.pop(), [token, season, []]);
  saveResult = null;
  assert.equal((await request("POST", payload)).code, 401);
});
