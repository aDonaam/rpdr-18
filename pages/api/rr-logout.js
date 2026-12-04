import { authRequest, readSessionToken, revokeSession, unavailable, writeSessionCookie } from "../../lib/server/auth";

export default async function handler(req, res) {
  if (!authRequest(req, res, "POST")) return;
  try {
    const token = readSessionToken(req);
    if (token) await revokeSession(token);
    writeSessionCookie(res, null);
    return res.status(200).json({ success: true });
  } catch {
    return unavailable(res);
  }
}
