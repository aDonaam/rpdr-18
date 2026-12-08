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

export function getPersonalSeasonApproval(seasonId, franchiseId, userId, username) {
  const currentVotes = readCurrentPersonalVotes(seasonId, userId).catch((error) => {
    console.error("[seasonApproval]", error.message);
    return null;
  });
  const readCurrentCounts = async () => {
    const current = await currentVotes;
    return current?.counts ?? readSeasonVoteCounts(supabaseAdmin, seasonId, userId);
  };
  return {
    seasonApproval: loadSeasonApproval(seasonId, supabaseAdmin, { franchiseId, userId, username, readCurrentCounts }),
    validVoteCount: currentVotes.then((current) => current?.total ?? null),
  };
}

async function readCurrentPersonalVotes(seasonId, userId) {
  const { data, count, error } = await supabaseAdmin
    .from("votes")
    .select("vote, looks!inner(categories!inner())", { count: "exact" })
    .eq("looks.categories.season_id", seasonId)
    .eq("user_id", userId)
    .filter("vote", "imatch", "^[[:space:]]*(TOOT|BOOT)[[:space:]]*$")
    .limit(1000);
  if (error) throw error;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error("Missing exact vote count");

  // Eligibility uses one database snapshot, even when the API caps the rows.
  // Approval needs every row to count TOOTs, so a short response uses the
  // existing exact per-value counts instead.
  if (data.length !== count) return { total: count };
  const toots = data.filter(({ vote }) => vote.trim().toUpperCase() === "TOOT").length;
  return { total: count, counts: { id: seasonId, toots, total: count } };
}

async function readSeasonVoteCounts(client, id, userId) {
  const [toots, boots] = await Promise.all([
    countVotes(client, id, "TOOT", userId),
    countVotes(client, id, "BOOT", userId),
  ]);
  return { id, toots, total: toots + boots };
}

async function loadSeasonApproval(seasonId, client, { franchiseId, userId, username, readCurrentCounts } = {}) {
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
      const counts = await Promise.all(data.map(({ season_id: id }) =>
        id === seasonId && readCurrentCounts ? readCurrentCounts() : readSeasonVoteCounts(client, id, userId)
      ));
      seasons.push(...counts);
      cursor = data[data.length - 1].season_id;
    }
    return summarizeApproval(seasons, seasonId, userId ? "personal" : "public", username);
  } catch (error) {
    console.error("[seasonApproval]", error.message);
    return { error: true };
  }
}
