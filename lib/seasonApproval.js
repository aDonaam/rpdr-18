import { compareRates, count, ordinal, percentage } from "./exactStats.mjs";
import { usernamePossessive } from "./username";

export function poolSeasonCounts(looks) {
  let toots = 0, total = 0;
  for (const look of looks) {
    toots = count(toots + look.tootCount);
    total = count(total + look.overallVoteCount);
  }
  return { toots, total };
}

export function summarizeApproval({ toots, total }, otherSeasons, username) {
  if (!total) return { percentage: null, toots: 0, totalVotes: 0, ranking: null };
  if (!otherSeasons) return { toots, percentage: percentage(toots, total), totalVotes: total,
    ranking: "Season ranking could not be loaded." };
  let ahead = 0, ties = 0, eligible = 1;
  for (const season of otherSeasons) {
    if (!season.total) continue;
    eligible++;
    const order = compareRates(season.toots, season.total, toots, total);
    if (order > 0) ahead++;
    if (!order) ties++;
  }
  const rank = ahead + 1;
  const population = `${eligible} ${eligible === 1 ? "season" : "seasons"}`;
  return { toots, percentage: percentage(toots, total), totalVotes: total, ranking: username
    ? `${usernamePossessive(username)} ${ordinal(rank)} highest overall approval of ${population}`
    : `${ties ? "Tied " : ""}${ordinal(rank)} highest public approval of ${population}` };
}
