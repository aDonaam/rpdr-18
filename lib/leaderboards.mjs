import { compareRates, percentage, rankGroups, tally } from "./exactStats.mjs";

export function groupLeaderboards(looks, appearances, categories, personal) {
  const queens = tally(looks, "appearance_id", "tootCount", "overallVoteCount");
  const categoryCounts = tally(looks, "category_id", "tootCount", "overallVoteCount");
  const rows = appearances.filter(a => a.queens?.slug && (personal || queens.has(a.appearance_id))).map(a => ({
    slug: a.queens.slug, appearanceDisplayName: a.display_name || a.queens.display_name || "",
    image_path: a.image_path || null, ...(queens.get(a.appearance_id) ?? { toots: 0, totalVotes: 0 }),
  }));
  const categoryRows = categories.filter(c => personal ? categoryCounts.get(c.category_id)?.totalVotes
    : categoryCounts.has(c.category_id)).map(c => ({
    slug: c.slug, categoryDisplayName: c.display_name, ...categoryCounts.get(c.category_id),
  }));
  return { rows: rankGroups(rows, "appearanceDisplayName"), categories: rankGroups(categoryRows, "categoryDisplayName") };
}

export function userLeaderboard(groups, queenRows, appearances) {
  const queens = new Map(queenRows.map(q => [q.slug, q]));
  const byAppearance = new Map(appearances.map(a => [a.appearance_id, queens.get(a.queens?.slug)]));
  const totals = tally(groups, "user_id", "toots", "totalVotes");
  const users = new Map();
  function preference(candidate, current) {
    return compareRates(current.toots, current.totalVotes, candidate.toots, candidate.totalVotes)
      || compareRates(candidate.queen.toots, candidate.queen.totalVotes, current.queen.toots, current.queen.totalVotes)
      || candidate.queen.appearanceDisplayName.localeCompare(current.queen.appearanceDisplayName);
  }
  for (const group of groups) {
    const user = users.get(group.user_id) ?? { username: group.username, user_id: group.user_id,
      ...totals.get(group.user_id), favorite: null };
    const queen = byAppearance.get(group.appearance_id);
    const candidate = { ...group, queen };
    if (queen && group.totalVotes && (!user.favorite || preference(candidate, user.favorite) < 0)) user.favorite = candidate;
    users.set(group.user_id, user);
  }
  return [...users.values()].map(({ favorite, user_id, ...user }) => ({ ...user,
    favorite_queen: favorite?.queen.slug ?? null, approvalPct: percentage(user.toots, user.totalVotes),
  })).sort((a, b) => b.totalVotes - a.totalVotes || a.username.localeCompare(b.username));
}
