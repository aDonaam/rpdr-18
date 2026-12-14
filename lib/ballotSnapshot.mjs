import { validVote } from "./exactStats.mjs";

const lookId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

// user_votes returns a JSON dictionary keyed by look UUID. Only {} means
// verified empty history. Never publish the valid subset of a damaged map.
export function normalizeBallot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  const confirmed = {};
  for (const [key, raw] of Object.entries(snapshot)) {
    const vote = typeof raw === "string" && validVote(raw);
    if (!vote || !lookId.test(key)) return null;
    const id = key.toLowerCase();
    if (Object.hasOwn(confirmed, id)) return null;
    confirmed[id] = vote;
  }
  return confirmed;
}
