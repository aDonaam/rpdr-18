import { supabaseAdmin } from "./supabaseAdmin";
import { overviewRequests } from "./server/seasonStatistics";
import { groupLeaderboards } from "./leaderboards.mjs";
import { poolSeasonCounts, summarizeApproval } from "./seasonApproval";
import { getPersonalFeaturedLooks } from "./server/featuredLooks";
import { getPersonalCommunityAlignment } from "./server/communityAlignment";
import { MIN_ALIGNMENT_VOTES } from "./communityAlignment.mjs";

async function resolveUser(param) {
  const name = String(param || "").trim();
  if (!name) return null;
  const users = () => supabaseAdmin.from("users").select("user_id, username");
  // Escape LIKE wildcards. Each route identifies a single literal account name.
  const pattern = name.replace(/[\\%_]/g, "\\$&");
  const byName = await users().ilike("username", pattern).maybeSingle();
  if (byName.error) throw byName.error;
  if (byName.data || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(name)) return byName.data;
  const byId = await users().eq("user_id", name).maybeSingle();
  if (byId.error) throw byId.error;
  return byId.data;
}

export async function getUserPageData(context, usernameParam) {
  const [season, user] = await Promise.all([context.destination, resolveUser(usernameParam)]);
  if (!season || !user) return null;
  const { active, seasons } = overviewRequests(season, user.user_id);
  const counts = active.then(({ looks }) => poolSeasonCounts(looks));
  const [stats, currentCounts, comparison, appearances, categories, featuredLooks, communityAlignment] = await Promise.all([
    active, counts, seasons, context.getAppearances(), context.getCategories(),
    getPersonalFeaturedLooks(user.user_id, season.seasonId),
    counts.then(({ total }) => total < MIN_ALIGNMENT_VOTES ? { insufficient: true }
      : getPersonalCommunityAlignment(season.seasonId, user.user_id, total)),
  ]);
  const seasonApproval = summarizeApproval(currentCounts, comparison, user.username);
  return { ...groupLeaderboards(stats.looks, appearances, categories, true), username: usernameParam,
    displayUsername: user.username, profileUserId: user.user_id, seasonId: season.seasonId,
    seasonApproval, featuredLooks, communityAlignment };
}
