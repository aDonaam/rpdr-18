import { createHash, createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import postgres from "postgres";
import { dummyPinHash, pinHash, verifyPin } from "./pin.mjs";

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
let connection;

function db() {
  if (!connection) {
    if (!process.env.AUTH_DATABASE_URL) throw new Error("Auth database is not configured");
    const { hostname, username } = new URL(process.env.AUTH_DATABASE_URL);
    if (!/^rr_auth_backend(?:\.[a-z0-9]+)?$/.test(username)) {
      throw new Error("Auth database requires the restricted role");
    }
    const localDatabase = ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
    const ca = process.env.AUTH_DATABASE_CA?.trim();
    connection = postgres(process.env.AUTH_DATABASE_URL, {
      max: 1,
      prepare: false,
      debug: false,
      ssl: process.env.NODE_ENV === "development" && localDatabase && process.env.AUTH_LOCAL_DB_INSECURE === "1"
        ? false : { rejectUnauthorized: true, ...(ca && { ca }) },
      idle_timeout: 15,
      connect_timeout: 5,
      onnotice: () => {},
    });
  }
  return connection;
}

function tokenDigest(token) {
  return typeof token === "string" && tokenPattern.test(token)
    ? createHash("sha256").update(token, "ascii").digest() : null;
}

function authOrigin() {
  if (process.env.AUTH_ORIGIN) return process.env.AUTH_ORIGIN;
  if (process.env.NODE_ENV === "development") return "http://localhost:3000";
  const branchHost = process.env.VERCEL_BRANCH_URL;
  if (process.env.VERCEL_ENV === "preview" && /^[a-z0-9-]+\.vercel\.app$/.test(branchHost || "")) {
    return `https://${branchHost}`;
  }
  return null;
}

function productionCookie() {
  return process.env.NODE_ENV !== "development" || authOrigin()?.startsWith("https:");
}

export function readSessionToken(req) {
  const token = req.cookies?.[productionCookie() ? "__Host-rr_session" : "rr_session_local"];
  return typeof token === "string" && tokenPattern.test(token) ? token : null;
}

export function writeSessionCookie(res, token) {
  const secure = productionCookie();
  const name = secure ? "__Host-rr_session" : "rr_session_local";
  res.setHeader("Set-Cookie", `${name}=${token || ""}; Path=/; Max-Age=${token ? 31536000 : 0}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`);
}

export function authRequest(req, res, method) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== method) {
    res.setHeader("Allow", method);
    res.status(405).json({ success: false, error: "Method not allowed." });
    return false;
  }
  if (method === "GET") return true;

  const origin = authOrigin();
  if (!origin || (process.env.NODE_ENV !== "development" && !origin.startsWith("https://")) || req.headers.origin !== origin ||
      req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
    res.status(403).json({ success: false, error: "Request origin or content type is invalid." });
    return false;
  }
  return true;
}

export function unavailable(res) {
  return res.status(503).json({ success: false, error: "Temporarily unavailable. Please try again." });
}

function sourceAddress(req) {
  const address = process.env.VERCEL === "1" ? req.headers["x-vercel-forwarded-for"] : req.socket.remoteAddress;
  const source = typeof address === "string" ? address.trim().replace(/^::ffff:(?=\d)/i, "") : "";
  if (isIP(source) !== 6) return isIP(source) === 4 ? source : "unknown";

  const [left, right] = new URL(`http://[${source}]/`).hostname.slice(1, -1).split("::");
  const parts = left ? left.split(":") : [];
  const suffix = right ? right.split(":") : [];
  if (right !== undefined) parts.push(...Array(8 - parts.length - suffix.length).fill("0"), ...suffix);
  return `${parts.slice(0, 4).join(":")}/64`;
}

function throttleDigest(scope, value) {
  const key = process.env.AUTH_THROTTLE_SECRET;
  if (!key || !/^[0-9a-f]{64}$/i.test(key)) throw new Error("Auth throttle secret is not configured");
  return createHmac("sha256", Buffer.from(key, "hex")).update(`${scope}\0${value}`).digest();
}

export function publicUser(row) {
  return { userId: row.user_id, username: row.username };
}

export async function signIn(req, username, pin) {
  const sql = db();
  // Use the database's exact case folding for both lookup and the shared account bucket.
  const [{ normalized }] = await sql`select lower(${username}::text) as normalized`;
  const accountBucket = throttleDigest("account", normalized);
  const source = sourceAddress(req);
  const sourceBucket = throttleDigest("source", source);
  const pairBucket = throttleDigest("pair", `${normalized}\0${source}`);
  const [{ retry }] = await sql`select rr_private.reserve_login(${accountBucket}, ${sourceBucket}, ${pairBucket}) as retry`;
  if (Math.random() < 0.1) {
    // Pruning uses its own transaction and a later login can retry it.
    await sql`select rr_private.prune_login_buckets()`.catch(() => {});
  }
  if (retry) return { retry };

  const token = randomBytes(32).toString("base64url");
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const [account] = await sql`select * from rr_private.login_account(${username})`;
    if (!account) {
      await dummyPinHash(pin);
      return null;
    }

    let hash = null;
    let nonce = null;
    let proof = null;
    if (account.pin_scheme === "legacy") {
      hash = await pinHash(pin);
      nonce = randomBytes(32);
      proof = createHash("sha256").update(nonce).update(pin, "utf8").digest();
    } else if (!(await verifyPin(pin, account.pin_hash))) {
      return null;
    }

    const [user] = await sql`select * from rr_private.finish_login(
      ${account.user_id}, ${account.credential_version}, ${account.pin_scheme}, ${hash},
      ${nonce}, ${proof}, ${tokenDigest(token)}, ${tokenDigest(readSessionToken(req))}, ${accountBucket}, ${pairBucket})`;
    if (user) return { token, user: publicUser(user) };

    const [current] = await sql`select credential_version from rr_private.login_account(${username})`;
    if (!current || current.credential_version === account.credential_version) return null;
  }
  return null;
}

export async function sessionFor(token) {
  const [session] = await db()`select * from rr_private.read_session(${tokenDigest(token)})`;
  return session;
}

// The cookie authorizes access. A client identity is only a precondition that
// prevents an old tab from acting on a newly signed-in account.
export async function matchesVoteAccount(req, res, token) {
  const expected = req.headers["x-rr-account"];
  if (expected === undefined) return true;
  const identity = await sessionFor(token);
  if (identity?.renewed) writeSessionCookie(res, token);
  if (identity?.user_id === expected) return true;
  res.status(identity ? 409 : 401).json({ success: false, error: "Your sign-in changed." });
  return false;
}

export async function revokeSession(token) {
  await db()`select rr_private.revoke_session(${tokenDigest(token)})`;
}

export async function readUserVotes(token) {
  const [{ votes }] = await db()`select rr_private.user_votes(${tokenDigest(token)}) as votes`;
  return votes;
}

export async function saveVote(token, lookId, vote) {
  const [{ saved }] = await db()`select rr_private.save_vote(${tokenDigest(token)}, ${lookId}, ${vote}) as saved`;
  return saved;
}

export async function saveSeasonFeaturedLooks(token, seasonId, selections) {
  const sql = db();
  const [{ saved }] = await sql`select rr_private.save_season_featured_looks(
    ${tokenDigest(token)}, ${seasonId}, ${sql.json(selections)}) as saved`;
  return saved;
}
