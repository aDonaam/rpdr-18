import { authRequest, matchesVoteAccount, readSessionToken, saveSeasonFeaturedLooks, unavailable } from "../../lib/server/auth";
import { readSeasonFeaturedLooks } from "../../lib/server/featuredLooks";

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const isUuid = (value) => typeof value === "string" && uuid.test(value);

export const config = { api: { bodyParser: { sizeLimit: "16kb" } } };

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ success: false, error: "Method not allowed." });
  }
  if (!authRequest(req, res, req.method)) return;

  if (req.method === "GET") {
    const { user_id, season_id } = req.query;
    if (!isUuid(user_id) || !isUuid(season_id)) {
      return res.status(400).json({ success: false, error: "Choose a valid user and season." });
    }
    try {
      const selections = await readSeasonFeaturedLooks(user_id, season_id);
      return res.status(200).json({ success: true, selections });
    } catch {
      return unavailable(res);
    }
  }

  const token = readSessionToken(req);
  if (!token) return res.status(401).json({ success: false, error: "Sign in to save featured looks." });
  const { season_id, selections } = req.body ?? {};
  if (!isUuid(season_id) || !Array.isArray(selections) || selections.length > 5 ||
      Object.keys(req.body).some((key) => key !== "season_id" && key !== "selections")) {
    return res.status(400).json({ success: false, error: "Choose a season and up to five looks." });
  }
  try {
    if (!isUuid(req.headers["x-rr-account"])) {
      return res.status(409).json({ success: false, error: "Reopen the editor to confirm your account." });
    }
    if (!await matchesVoteAccount(req, res, token)) return;
    const saved = await saveSeasonFeaturedLooks(token, season_id, selections);
    if (saved === null) return res.status(401).json({ success: false, error: "Sign in to save featured looks." });
    return res.status(200).json({ success: true, selections: saved });
  } catch (error) {
    if (["22023", "22P02", "22P05"].includes(error?.code)) {
      return res.status(400).json({ success: false, error: "Choose distinct looks from this season and notes up to 120 characters." });
    }
    return unavailable(res);
  }
}
