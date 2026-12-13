import { authRequest, matchesVoteAccount, readSessionToken, saveVote, unavailable } from "../../lib/server/auth";

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export const config = { api: { bodyParser: { sizeLimit: "4kb" } } };

export default async function handler(req, res) {
  if (!authRequest(req, res, "POST")) return;
  const token = readSessionToken(req);
  if (!token) return res.status(401).json({ success: false, error: "Sign in to vote." });

  const lookId = req.body?.look_uuid;
  const vote = typeof req.body?.vote === "string" ? req.body.vote.trim().toUpperCase() : "";
  if (typeof lookId !== "string" || !uuid.test(lookId) || !["TOOT", "BOOT"].includes(vote)) {
    return res.status(400).json({ success: false, error: "Choose a valid look and vote." });
  }

  try {
    if (!await matchesVoteAccount(req, res, token)) return;
    const saved = await saveVote(token, lookId, vote);
    if (!saved) return res.status(401).json({ success: false, error: "Sign in to vote." });
    return res.status(200).json({ success: true, vote: saved });
  } catch (error) {
    if (error?.code === "23503") return res.status(400).json({ success: false, error: "This look is no longer available." });
    return unavailable(res);
  }
}
