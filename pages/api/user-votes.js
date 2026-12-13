import { authRequest, matchesVoteAccount, readSessionToken, readUserVotes, unavailable } from "../../lib/server/auth";

export default async function handler(req, res) {
  if (!authRequest(req, res, "GET")) return;
  const token = readSessionToken(req);
  if (!token) return res.status(401).json({ success: false, error: "Sign in to read your votes." });
  try {
    if (!await matchesVoteAccount(req, res, token)) return;
    const votes = await readUserVotes(token);
    if (!votes) return res.status(401).json({ success: false, error: "Sign in to read your votes." });
    return res.status(200).json({ success: true, votes });
  } catch {
    return unavailable(res);
  }
}
