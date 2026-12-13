import { supabaseAdmin } from "../supabaseAdmin";
import { readPages } from "../readPages.mjs";
import { count, validVote } from "../exactStats.mjs";

const fields = "id,category_id,appearance_id,display_name,sequence,image_path,look_note";
const joinedCounts = "toots:votes(count),boots:votes(count)";
const exact = { count: "exact" };
const votePattern = value => `^[[:space:]]*${value}[[:space:]]*$`;

function withCounts(query, userId) {
  for (const [alias, value] of [["toots", "TOOT"], ["boots", "BOOT"]]) {
    query = query.filter(alias + ".vote", "imatch", votePattern(value));
    query = userId ? query.eq(alias + ".user_id", userId) : query.not(alias + ".user_id", "is", null);
  }
  return query;
}

function countsOf(row) {
  const tootCount = count(row.toots?.[0]?.count);
  return { tootCount, overallVoteCount: count(tootCount + count(row.boots?.[0]?.count)) };
}

export async function readSeasonLooks(seasonId, userId) {
  const query = () => withCounts(supabaseAdmin.from("looks")
    .select(`${fields},categories!inner(season_id),${joinedCounts}`, exact)
    .eq("categories.season_id", seasonId), userId);
  const looks = [];
  for await (const row of readPages(query, "id")) {
    const { categories, toots, boots, ...look } = row;
    looks.push({ ...look, ...countsOf(row) });
  }
  return looks;
}

async function readOtherSeasons({ seasonId, franchiseId }, userId) {
  const query = () => {
    const rows = supabaseAdmin.from("looks")
      .select(`id,categories!inner(season_id,seasons!inner(franchise_id,franchises!inner(slug))),${joinedCounts}`, exact)
      .neq("categories.season_id", seasonId);
    return withCounts(userId ? rows.eq("categories.seasons.franchise_id", franchiseId) : rows, userId);
  };
  const groups = new Map();
  for await (const row of readPages(query, "id")) {
    const id = row.categories.season_id;
    const group = groups.get(id) ?? { id, toots: 0, total: 0 };
    const { tootCount, overallVoteCount } = countsOf(row);
    group.toots = count(group.toots + tootCount);
    group.total = count(group.total + overallVoteCount);
    groups.set(id, group);
  }
  return [...groups.values()];
}

// The pre-migration public overview reads the current season's ballots once.
// User/appearance subtotals and look counts therefore use the same ballots.
async function readPublicOverview(seasonId) {
  const ballotQuery = () => supabaseAdmin.from("votes")
    .select("vote_id,look_uuid,user_id,vote,users(username),looks!inner(category_id,appearance_id,categories!inner(season_id))", exact)
    .eq("looks.categories.season_id", seasonId).not("user_id", "is", null)
    .filter("vote", "imatch", votePattern("(TOOT|BOOT)"));
  const ballots = readPages(ballotQuery, "vote_id");
  const [looks, first] = await Promise.all([readSeasonLooks(seasonId), ballots.next()]);
  const byId = new Map(looks.map(look => [look.id, look]));
  const observed = new Map();
  const groups = new Map();
  for (let item = first; !item.done; item = await ballots.next()) {
    const ballot = item.value;
    const look = byId.get(ballot.look_uuid);
    if (!look || look.category_id !== ballot.looks.category_id || look.appearance_id !== ballot.looks.appearance_id) {
      throw Error("Season catalog changed while loading votes");
    }
    const toot = Number(validVote(ballot.vote) === "TOOT");
    const subtotal = observed.get(look.id) ?? { toots: 0, total: 0 };
    subtotal.toots += toot;
    subtotal.total++;
    observed.set(look.id, subtotal);
    const key = ballot.user_id + "/" + look.appearance_id;
    const group = groups.get(key) ?? { user_id: ballot.user_id, username: ballot.users?.username ?? ballot.user_id,
      appearance_id: look.appearance_id, toots: 0, totalVotes: 0 };
    group.toots += toot;
    group.totalVotes++;
    groups.set(key, group);
  }
  for (const look of looks) {
    const actual = observed.get(look.id);
    if (look.tootCount !== (actual?.toots ?? 0) || look.overallVoteCount !== (actual?.total ?? 0)) {
      throw Error("Season votes changed during overview retrieval");
    }
  }
  return { looks, userGroups: [...groups.values()] };
}

async function readSnapshot(season, userId) {
  const { data, error } = await supabaseAdmin.rpc("rr_season_statistics", {
    p_season: season.seasonId, p_user: userId,
  });
  if (error) throw error;
  if (![data?.looks, data?.seasons, data?.userGroups].every(Array.isArray)) throw Error("Incomplete season snapshot");
  return data;
}

export function overviewRequests(season, userId = null) {
  if (process.env.RR_STATISTICS_RPC === "1") {
    const snapshot = readSnapshot(season, userId);
    return { active: snapshot, seasons: snapshot.then(data => data.seasons) };
  }
  const active = userId ? readSeasonLooks(season.seasonId, userId).then(looks => ({ looks, userGroups: [] }))
    : readPublicOverview(season.seasonId);
  const seasons = readOtherSeasons(season, userId).catch(error => {
    console.error("[season comparison]", error.message);
    return null;
  });
  return { active, seasons };
}

export function decorateLooks(looks, categories, appearances) {
  const categoryMap = new Map(categories.map(row => [row.category_id, row]));
  const appearanceMap = new Map(appearances.map(row => [row.appearance_id, row]));
  return looks.map(look => {
    const category = categoryMap.get(look.category_id);
    if (!category) throw Error("Season category changed during retrieval");
    const appearance = appearanceMap.get(look.appearance_id);
    return { ...look,
      appearanceDisplayName: appearance?.display_name || appearance?.queens?.display_name || look.display_name || "",
      queenSlug: appearance?.queens?.slug || null,
      categoryDisplayName: category.display_name, categorySlug: category.slug,
    };
  });
}
