/**
 * lib/userPageData.js
 *
 * Shared data-loading logic for user-page (personal leaderboards) views.
 * Encapsulates season-aware data fetching for both temporary and canonical routes.
 *
 * Used by:
 * - pages/user/[username].js (temporary, S18-focused)
 * - pages/drag-race/[franchise]/[season]/users/[username].js (canonical, dynamic)
 *
 * Season scoping: votes has no season_id. Season membership is determined via
 * the normalized chain votes -> looks -> category_id -> categories -> season_id,
 * by restricting the looks query to the resolved season's category_ids.
 *
 * A user is not inherently a season participant, so a valid user + valid season
 * with zero appearances/categories/votes is a valid (empty) result, not null.
 * Only a nonexistent user or a nonexistent franchise/season resolves to null.
 */

import { supabaseAdmin } from "./supabaseAdmin";
import { resolveSeasonContext, getSeasonCategories, getSeasonAppearances } from "./seasonResolver";
import { getPersonalSeasonApproval } from "./seasonApproval";
import { getPersonalFeaturedLooks } from "./server/featuredLooks";
import { getPersonalCommunityAlignment } from "./server/communityAlignment";

function slugify(str) {
  return (str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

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

/**
 * Fetch and prepare user-page (personal leaderboards) data for a given
 * franchise/season/username.
 *
 * @param {string} franchiseSlug - e.g. "us", "uk", "es-all-stars"
 * @param {number} seasonNumber - e.g. 18, 17, 1
 * @param {string} usernameParam - username or raw user_id
 * @returns {Promise<{username, displayUsername, rows, categories, seasonApproval, featuredLooks, communityAlignment}|null>}
 *   Returns null if the user does not exist, or franchise/season does not exist.
 *   Returns a valid (possibly empty) props object for a real user + real season,
 *   even if that season has no appearances/categories/votes yet.
 */
export async function getUserPageData(franchiseSlug, seasonNumber, usernameParam) {
  try {
    const resolvedUser = await resolveUser(usernameParam);
    if (!resolvedUser) {
      // Nonexistent username/user_id
      return null;
    }
    const { user_id, username: displayUsername } = resolvedUser;
    const username = String(usernameParam || "").trim();

    // Resolve season context dynamically (throws if franchise/season don't exist)
    const seasonContext = await resolveSeasonContext(franchiseSlug, seasonNumber);

    const { seasonId, franchiseId } = seasonContext;
    const [categories, appearances, seasonApproval, featuredLooks, communityAlignment] = await Promise.all([
      getSeasonCategories(seasonId),
      getSeasonAppearances(seasonId),
      getPersonalSeasonApproval(seasonId, franchiseId, user_id, displayUsername),
      getPersonalFeaturedLooks(user_id, seasonId),
      getPersonalCommunityAlignment(seasonId, user_id),
    ]);
    const pageProps = {
      username, displayUsername, franchiseSlug, seasonNumber: seasonContext.seasonNumber,
      profileUserId: user_id, seasonId, seasonApproval, featuredLooks, communityAlignment,
    };

    // Season's categories establish season-scoped category_ids (may be empty, e.g. S17)
    const categoryIds = categories.map((c) => c.category_id);
    const categoryBySlugId = {};
    categories.forEach((c) => {
      categoryBySlugId[c.category_id] = c;
    });

    if (categoryIds.length === 0) {
      // Valid user + valid season with no categories yet (e.g. S17): render zero-data state
      return { ...pageProps, rows: [], categories: [] };
    }

    // Looks scoped to this season only (via normalized category_id)
    const { data: looks, error: looksError } = await supabaseAdmin
      .from("looks")
      .select("id, appearance_id, display_name, category_id")
      .in("category_id", categoryIds);

    if (looksError || !looks) {
      return { ...pageProps, rows: [], categories: [] };
    }

    // This user's votes, restricted to season-scoped look ids
    const lookIds = looks.map((l) => l.id);
    let votes = [];
    if (lookIds.length > 0) {
      const { data: votesData, error: votesError } = await supabaseAdmin
        .from("votes")
        .select("look_uuid, user_id, vote, updated_at")
        .eq("user_id", user_id)
        .in("look_uuid", lookIds);

      if (!votesError && votesData) {
        votes = votesData;
      }
    }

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
      const cat = categoryBySlugId[categoryId];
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

    return { ...pageProps, rows, categories: categoryRows };
  } catch (err) {
    console.error("[userPageData] Error loading user page data:", err);
    return null;
  }
}
