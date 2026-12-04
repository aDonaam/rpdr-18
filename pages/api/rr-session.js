import { authRequest, publicUser, readSessionToken, sessionFor, unavailable, writeSessionCookie } from "../../lib/server/auth";

export default async function handler(req, res) {
  if (!authRequest(req, res, "POST")) return;
  const token = readSessionToken(req);
  if (!token) return res.status(401).json({ success: false });

  try {
    const session = await sessionFor(token);
    if (!session) {
      writeSessionCookie(res, null);
      return res.status(401).json({ success: false });
    }
    if (session.renewed) writeSessionCookie(res, token);
    return res.status(200).json({ success: true, ...publicUser(session) });
  } catch {
    return unavailable(res);
  }
}
