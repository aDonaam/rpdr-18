import { count, displayPercent, rankOf } from "./exactStats.mjs";

export function getLookApprovalStats(looks, votes) {
  let publicToots = 0, publicVoteCount = 0, userToots = 0, userVoteCount = 0;
  for (const look of looks) {
    publicToots = count(publicToots + look.tootCount);
    publicVoteCount = count(publicVoteCount + look.overallVoteCount);
    if (votes?.[look.id] === "TOOT") userToots++;
    if (votes?.[look.id]) userVoteCount++;
  }
  return { publicApproval: displayPercent(publicToots, publicVoteCount), publicVoteCount,
    userApproval: displayPercent(userToots, userVoteCount), userVoteCount: votes ? userVoteCount : null };
}

export function personalDetailRank(groupLookIds, groupId, votes) {
  if (!votes) return null;
  const groups = new Map();
  for (const [id, lookIds] of Object.entries(groupLookIds)) {
    let toots = 0, totalVotes = 0;
    for (const look of lookIds) {
      if (!votes[look]) continue;
      if (votes[look] === "TOOT") toots++;
      totalVotes++;
    }
    groups.set(id, { toots, totalVotes });
  }
  return rankOf(groups, groupId);
}
