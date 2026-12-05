import { supabase } from "./supabaseClient";
import { supabaseAdmin } from "./supabaseAdmin";
import { usernamePossessive } from "./username";

async function countVotes(client, seasonId, value, userId) {
  const query = client
    .from("votes")
    .select("vote_id, looks!inner(categories!inner(season_id))", { count: "exact", head: true })
    .eq("looks.categories.season_id", seasonId);
  const { count, error } = await (userId ? query.eq("user_id", userId) : query.not("user_id", "is", null))
    .filter("vote", "imatch", `^[[:space:]]*${value}[[:space:]]*$`);

  if (error) throw error;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error("Missing exact vote count");
  return count;
}

export function summarizeApproval(seasons, seasonId, approvalType = "public", username) {
  const current = seasons.find((season) => season.id === seasonId);
  if (!current) throw new Error("Season missing from approval comparison");
  if (!current.total) return { percentage: null, totalVotes: 0, ranking: null };

  let ahead = 0;
  let equal = 0;
  const eligible = seasons.filter((season) => season.total > 0);
  for (const season of eligible) {
    // Compare fractions exactly, including equal rates with different denominators.
    const difference = BigInt(season.toots) * BigInt(current.total) - BigInt(current.toots) * BigInt(season.total);
    if (difference > 0n) ahead++;
    if (difference === 0n) equal++;
  }
  const rank = ahead + 1;
  const ordinal = new Intl.PluralRules("en", { type: "ordinal" }).select(rank);
  const suffix = { one: "st", two: "nd", few: "rd", other: "th" }[ordinal];
  return {
    percentage: (current.toots / current.total) * 100,
    totalVotes: current.total,
    ranking: username
      ? `${usernamePossessive(username)} ${rank}${suffix} highest overall approval of ${eligible.length} ${eligible.length === 1 ? "season" : "seasons"}`
      : `${equal > 1 ? "Tied " : ""}${rank}${suffix} highest ${approvalType} approval of ${eligible.length} ${eligible.length === 1 ? "season" : "seasons"}`,
  };
}

export async function getSeasonApproval(seasonId) {
  return loadSeasonApproval(seasonId, supabase);
}

export async function getPersonalSeasonApproval(seasonId, franchiseId, userId, username) {
  if (!franchiseId || !userId) return { error: true };
  return loadSeasonApproval(seasonId, supabaseAdmin, { franchiseId, userId, username });
}

async function loadSeasonApproval(seasonId, client, { franchiseId, userId, username } = {}) {
  try {
    const seasons = [];
    let cursor;
    for (;;) {
      let query = client.from("seasons").select("season_id, franchises!inner(slug)")
        .order("season_id").limit(12);
      if (franchiseId) query = query.eq("franchise_id", franchiseId);
      if (cursor) query = query.gt("season_id", cursor);
      const { data, error } = await query;
      if (error) throw error;
      if (!data.length) break;
      const counts = await Promise.all(data.map(async ({ season_id: id }) => {
        const [toots, boots] = await Promise.all([countVotes(client, id, "TOOT", userId), countVotes(client, id, "BOOT", userId)]);
        return { id, toots, total: toots + boots };
      }));
      seasons.push(...counts);
      cursor = data[data.length - 1].season_id;
    }
    return summarizeApproval(seasons, seasonId, userId ? "personal" : "public", username);
  } catch (error) {
    console.error("[seasonApproval]", error.message);
    return { error: true };
  }
}
