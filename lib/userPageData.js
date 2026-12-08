import { supabaseAdmin } from "./supabaseAdmin";
import { getPersonalSeasonApproval } from "./seasonApproval";
import { getPersonalFeaturedLooks } from "./server/featuredLooks";
import { getPersonalCommunityAlignment } from "./server/communityAlignment";
import { MIN_ALIGNMENT_VOTES } from "./communityAlignment.mjs";

const UUID_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/**
 * Resolve a username (or raw user_id) param to a confirmed users row.
 * @returns {Promise<{user_id: string, username: string}|null>} null if no matching user exists
 */
async function resolveUser(usernameParam) {
  const raw = String(usernameParam || "").trim();
  if (!raw) return null;

  // Try username lookup first (case-insensitive), preserving legacy behavior
  const { data: byUsername } = await supabaseAdmin
    .from("users")
    .select("user_id, username")
    .ilike("username", raw);
  if (byUsername && byUsername.length > 0) {
    return { user_id: byUsername[0].user_id, username: byUsername[0].username };
  }

  // Fall back to direct user_id lookup if the param looks like a UUID
  if (UUID_RE.test(raw)) {
    const { data: byId } = await supabaseAdmin
      .from("users")
      .select("user_id, username")
      .eq("user_id", raw)
      .single();
    if (byId) {
      return { user_id: byId.user_id, username: byId.username };
    }
  }

  return null;
}

export async function getUserPageData(context, usernameParam) {
  const [season, resolvedUser] = await Promise.all([context.destination, resolveUser(usernameParam)]);
  if (!season || !resolvedUser) return null;

  const { user_id: userId, username: displayUsername } = resolvedUser;
  const { seasonId, franchiseId } = season;
  const { seasonApproval, validVoteCount } = getPersonalSeasonApproval(seasonId, franchiseId, userId, displayUsername);
  const [leaderboards, approval, featuredLooks, communityAlignment] = await Promise.all([
    getPersonalLeaderboards(context, userId),
    seasonApproval,
    getPersonalFeaturedLooks(userId, seasonId),
    validVoteCount.then((count) => count !== null && count < MIN_ALIGNMENT_VOTES
      ? { insufficient: true }
      : getPersonalCommunityAlignment(seasonId, userId)),
  ]);

  return {
    ...leaderboards,
    username: String(usernameParam || "").trim(),
    displayUsername,
    profileUserId: userId,
    seasonId,
    seasonApproval: approval,
    featuredLooks,
    communityAlignment,
  };
}

async function readPersonalLeaderboardInputs(categories, userId) {
  const categoryIds = categories.map((category) => category.category_id);
  if (!categoryIds.length) return {};

  // Looks scoped to this season only (via normalized category_id)
  const { data: looks, error: looksError } = await supabaseAdmin
    .from("looks")
    .select("id, appearance_id, display_name, category_id")
    .in("category_id", categoryIds);

  if (looksError || !looks) return {};

  // This user's votes, restricted to season-scoped look ids
  const lookIds = looks.map((l) => l.id);
  let votes = [];
  if (lookIds.length > 0) {
    const { data: votesData, error: votesError } = await supabaseAdmin
      .from("votes")
      .select("look_uuid, user_id, vote, updated_at")
      .eq("user_id", userId)
      .in("look_uuid", lookIds);

    if (!votesError && votesData) {
      votes = votesData;
    }
  }

  return { looks, votes };
}

async function getPersonalLeaderboards(context, userId) {
  const categoriesRequest = context.getCategories();
  const [appearances, categories, { looks, votes }] = await Promise.all([
    context.getAppearances(),
    categoriesRequest,
    categoriesRequest.then((rows) => readPersonalLeaderboardInputs(rows, userId)),
  ]);
  if (!looks) return { rows: [], categories: [] };

  const categoryById = Object.fromEntries(categories.map((category) => [category.category_id, category]));
  // Map looks by UUID; queen identity comes from the normalized appearance relation.
  const lookByUuid = {};
  looks.forEach((look) => {
    const lookUuid = String(look.id || "").trim();
    if (lookUuid) lookByUuid[lookUuid] = look;
  });

  // Queen roster comes from season_appearances (all queens in this season),
  // not merely from looks the user happened to vote on.
  const queenInfoBySlug = {};
  appearances.forEach((app) => {
    const slug = app.queens && app.queens.slug;
    if (!slug) return;
    const displayName = app.display_name || app.queens.display_name || "";
    // Use image_path from season_appearances (authoritative), not from looks table
    queenInfoBySlug[slug] = {
      appearanceDisplayName: displayName,
      slug,
      image_path: app.image_path || null,
    };
  });

  // Only the latest vote per (look_uuid, user_id)
  const latestVoteByLookUser = {};
  for (const v of votes) {
    const lookUuid = String(v.look_uuid || "").trim();
    const userId = String(v.user_id || "").trim();
    const vote = String(v.vote || "").toUpperCase().trim();
    if (!lookUuid || !userId) continue;
    if (vote !== "TOOT" && vote !== "BOOT") continue;
    const key = `${lookUuid}::${userId}`;
    if (!latestVoteByLookUser[key] || new Date(v.updated_at) > new Date(latestVoteByLookUser[key].updated_at)) {
      latestVoteByLookUser[key] = { lookUuid, userId, vote, updated_at: v.updated_at };
    }
  }

  // Initialize queen stats for every queen in the season roster (zero votes included)
  const queenStats = {};
  Object.values(queenInfoBySlug).forEach((info) => {
    queenStats[info.slug] = { ...info, toots: 0, boots: 0, totalVotes: 0, approvalPct: null };
  });

  for (const key in latestVoteByLookUser) {
    const { lookUuid, vote } = latestVoteByLookUser[key];
    const look = lookByUuid[lookUuid];
    if (!look) continue;
    const appearance = appearances.find((app) => app.appearance_id === look.appearance_id);
    const s = queenStats[appearance?.queens?.slug];
    if (!s) continue;
    if (vote === "TOOT") s.toots += 1;
    if (vote === "BOOT") s.boots += 1;
    s.totalVotes += 1;
  }

  const rows = Object.values(queenStats).map((s) => {
    if (s.totalVotes > 0) {
      return { ...s, approvalPct: (s.toots / s.totalVotes) * 100 };
    }
    return { ...s, approvalPct: null };
  });

  // Sort by approval %, then total votes, then name (unvoted queens sink to bottom)
  rows.sort((a, b) => {
    if ((b.approvalPct ?? -1) !== (a.approvalPct ?? -1))
      return (b.approvalPct ?? -1) - (a.approvalPct ?? -1);
    if (b.totalVotes !== a.totalVotes) return b.totalVotes - a.totalVotes;
    return (a.appearanceDisplayName || "").localeCompare(b.appearanceDisplayName || "");
  });

  let lastPct = null;
  let currentRank = 0;
  rows.forEach((row, index) => {
    const pctKey = row.approvalPct == null ? null : row.approvalPct.toFixed(6);
    if (index === 0 || pctKey !== lastPct) {
      currentRank = index + 1;
      lastPct = pctKey;
    }
    row.rank = currentRank;
  });

  // Categories Leaderboard: only categories the user actually voted in this season
  const categorySet = new Set();
  for (const key in latestVoteByLookUser) {
    const { lookUuid } = latestVoteByLookUser[key];
    const look = lookByUuid[lookUuid];
    if (look && look.category_id) categorySet.add(look.category_id);
  }

  const categoryStats = {};
  categorySet.forEach((categoryId) => {
    const cat = categoryById[categoryId];
    if (!cat) return;
    categoryStats[categoryId] = {
      categoryDisplayName: cat.display_name,
      slug: cat.slug,
      toots: 0,
      boots: 0,
      totalVotes: 0,
      approvalPct: null,
    };
  });

  for (const key in latestVoteByLookUser) {
    const { lookUuid, vote } = latestVoteByLookUser[key];
    const look = lookByUuid[lookUuid];
    if (!look || !look.category_id) continue;
    const catStat = categoryStats[look.category_id];
    if (!catStat) continue;
    if (vote === "TOOT") catStat.toots += 1;
    if (vote === "BOOT") catStat.boots += 1;
    catStat.totalVotes += 1;
  }

  const categoryRows = Object.values(categoryStats).map((s) => {
    if (s.totalVotes > 0) {
      return { ...s, approvalPct: (s.toots / s.totalVotes) * 100 };
    }
    return { ...s, approvalPct: null };
  });

  categoryRows.sort((a, b) => {
    if ((b.approvalPct ?? -1) !== (a.approvalPct ?? -1))
      return (b.approvalPct ?? -1) - (a.approvalPct ?? -1);
    if (b.totalVotes !== a.totalVotes) return b.totalVotes - a.totalVotes;
    return (a.categoryDisplayName || "").localeCompare(b.categoryDisplayName || "");
  });

  lastPct = null;
  currentRank = 0;
  categoryRows.forEach((row, index) => {
    const pctKey = row.approvalPct == null ? null : row.approvalPct.toFixed(6);
    if (index === 0 || pctKey !== lastPct) {
      currentRank = index + 1;
      lastPct = pctKey;
    }
    row.rank = currentRank;
  });

  return { rows, categories: categoryRows };
}
