export function getLookApprovalStats(looks, votes) {
  let publicToots = 0;
  let publicVoteCount = 0;
  let userToots = 0;
  let userVoteCount = 0;

  for (const look of looks) {
    if (look.overallApproval !== null) {
      publicToots += Math.round((look.overallApproval / 100) * look.overallVoteCount);
      publicVoteCount += look.overallVoteCount;
    }
    if (votes[look.id] === "TOOT") userToots += 1;
    if (votes[look.id]) userVoteCount += 1;
  }

  return {
    publicApproval: publicVoteCount > 0 ? (publicToots / publicVoteCount) * 100 : null,
    publicVoteCount,
    userApproval: userVoteCount > 0 ? (userToots / userVoteCount) * 100 : null,
    userVoteCount,
  };
}

function rankOf(rows, groupId) {
  rows.sort((a, b) => b.approval - a.approval);
  let lastApproval = null;
  let rank = null;
  for (const [index, row] of rows.entries()) {
    const approval = row.approval.toFixed(6);
    if (approval !== lastApproval) {
      rank = index + 1;
      lastApproval = approval;
    }
    if (row.id === groupId) return rank;
  }
  return null;
}

export function getLookGroupRanks(allLooks, allVotes, groupField, groupId, userId) {
  const groups = new Map();
  for (const look of allLooks) {
    const id = look[groupField];
    if (!groups.has(id)) groups.set(id, new Set());
    groups.get(id).add(look.id);
  }

  const publicRows = [];
  const userRows = [];
  for (const [id, lookIds] of groups) {
    let toots = 0;
    let total = 0;
    let userToots = 0;
    let userTotal = 0;
    for (const vote of allVotes) {
      if (!lookIds.has(vote.look_uuid)) continue;
      total += 1;
      if (vote.vote === "TOOT") toots += 1;
      if (userId && vote.user_id === userId) {
        userTotal += 1;
        if (vote.vote === "TOOT") userToots += 1;
      }
    }
    publicRows.push({ id, approval: total > 0 ? (toots / total) * 100 : 0 });
    if (userTotal > 0) userRows.push({ id, approval: (userToots / userTotal) * 100 });
  }

  return {
    publicRank: rankOf(publicRows, groupId),
    userRank: rankOf(userRows, groupId),
    totalGroups: groups.size,
  };
}
