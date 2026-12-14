import { authRequest, publicUser, readSessionToken, readUserVotes, sessionFor, unavailable, writeSessionCookie } from "../../lib/server/auth";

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
    const result = { success: true, ...publicUser(session) };
    if (req.body?.includeVotes === true) {
      // The same cookie authorizes both calls. user_votes independently checks
      // revocation under lock. A failed read can retry via the regular endpoint.
      try {
        result.votes = await readUserVotes(token);
      } catch {
        return res.status(200).json(result);
      }
      if (!result.votes) return res.status(401).json({ success: false });
    }
    return res.status(200).json(result);
  } catch {
    return unavailable(res);
  }
}
