import { supabase } from "./supabaseClient";

async function countVotes(seasonId, value) {
  const { count, error } = await supabase
    .from("votes")
    .select("vote_id, looks!inner(categories!inner(season_id))", { count: "exact", head: true })
    .eq("looks.categories.season_id", seasonId)
    .not("user_id", "is", null)
    .filter("vote", "imatch", `^[[:space:]]*${value}[[:space:]]*$`);

  if (error) throw error;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error("Missing exact vote count");
  return count;
}

export function summarizeApproval(seasons, seasonId) {
  const current = seasons.find((season) => season.id === seasonId);
  if (!current) throw new Error("Season missing from public registry");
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
    ranking: `${equal > 1 ? "Tied " : ""}${rank}${suffix} highest public approval of ${eligible.length} ${eligible.length === 1 ? "season" : "seasons"}`,
  };
}

export async function getSeasonApproval(seasonId) {
  try {
    const seasons = [];
    let cursor;
    for (;;) {
      let query = supabase.from("seasons").select("season_id, franchises!inner(slug)")
        .order("season_id").limit(12);
      if (cursor) query = query.gt("season_id", cursor);
      const { data, error } = await query;
      if (error) throw error;
      if (!data.length) break;
      const counts = await Promise.all(data.map(async ({ season_id: id }) => {
        const [toots, boots] = await Promise.all([countVotes(id, "TOOT"), countVotes(id, "BOOT")]);
        return { id, toots, total: toots + boots };
      }));
      seasons.push(...counts);
      cursor = data[data.length - 1].season_id;
    }
    return summarizeApproval(seasons, seasonId);
  } catch (error) {
    console.error("[seasonApproval]", error.message);
    return { error: true };
  }
}
