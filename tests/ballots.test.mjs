import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { votingPath } from "../lib/voteRoutes.mjs";

test("only individual category, individual queen and All Looks routes consume ballots", () => {
  const season = "/drag-race/us-all-stars/10";
  for (const path of ["/looks", "/looks/?a=b", "/categories/party#look", "/queens/queen"]) {
    assert.ok(votingPath.test(season + path));
  }
  for (const path of ["", "/users/queen", "/queens", "/categories", "/looks/more", "?next=/looks"]) {
    assert.ok(!votingPath.test(season + path));
  }
});

// Substitute only the API boundary. Client identity is deliberately different from the cookie owner.
const fixture = `
  export const authRequest = req => req.method === "POST";
  export const readSessionToken = req => req.cookie;
  export const sessionFor = token => token === "expired" ? null : { userId: "owner", username: "Test", renewed: true };
  export const publicUser = ({ userId, username }) => ({ userId, username });
  export const writeSessionCookie = (res, value) => { res.cookie = value; };
  export const unavailable = res => res.status(503);
  export async function readUserVotes(token) {
    if (token === "offline") throw Error("offline");
    if (token === "revoked") return null;
    return { [token]: "TOOT" };
  }
`;
const hooks = registerHooks({ resolve(name, context, next) {
  if (name === "../../lib/server/auth") return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(fixture) };
  return next(name, context);
} });
const { default: handler } = await import("../pages/api/rr-session.js");
hooks.deregister();

async function request(cookie, includeVotes) {
  const res = {
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; },
  };
  await handler({ method: "POST", cookie, body: { userId: "other", includeVotes } }, res);
  return res;
}

test("ballots are opt-in and authorized with the verified session token", async () => {
  for (const flag of [undefined, false, "true"]) assert.equal((await request("valid", flag)).body.votes, undefined);
  const res = await request("valid", true);
  assert.equal(res.cookie, "valid");
  assert.equal(res.code, 200);
  assert.equal(res.body.userId, "owner");
  assert.deepEqual(res.body.votes, { valid: "TOOT" });
});

test("missing, expired and independently revoked sessions withhold both identity and votes", async () => {
  for (const token of [null, "expired", "revoked"]) {
    const res = await request(token, true);
    assert.equal(res.code, 401);
    assert.deepEqual(res.body, { success: false });
  }
});

test("a ballot read error allows verified identity and separate retry without reporting an empty ballot", async () => {
  const res = await request("offline", true);
  assert.equal(res.code, 200);
  assert.deepEqual(res.body, { success: true, userId: "owner", username: "Test" });
});
