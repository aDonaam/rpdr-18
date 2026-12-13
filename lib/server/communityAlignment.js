import { calculateSeasonAlignment, rankAlignmentPairs } from "../communityAlignment.mjs";
import { readRows } from "../readPages.mjs";
import { supabaseAdmin } from "../supabaseAdmin";

async function* readSeasonVotes(seasonId) {
  let cursor, remaining;
  for (;;) {
    let query = supabaseAdmin.from("votes")
      .select("look_uuid, user_id, vote, looks!inner(categories!inner())", { count: "exact" })
      .eq("looks.categories.season_id", seasonId)
      .not("user_id", "is", null)
      .filter("vote", "imatch", "^[[:space:]]*(TOOT|BOOT)[[:space:]]*$")
      .order("look_uuid")
      .order("user_id")
      .limit(1000);

    if (cursor) {
      const { look_uuid, user_id } = cursor;
      // The leading bound lets Postgres use the existing (look_uuid, user_id) key.
      query = query.gte("look_uuid", look_uuid)
        .or(`look_uuid.gt.${look_uuid},and(look_uuid.eq.${look_uuid},user_id.gt.${user_id})`);
    }

    const { data, error, count } = await query;
    if (error) throw error;
    if (!Array.isArray(data) || !Number.isSafeInteger(count) || count < data.length ||
        (count > 0 && !data.length) || (remaining !== undefined && remaining !== count)) {
      throw Error("Incomplete alignment data");
    }
    remaining = count - data.length;
    for (const row of data) {
      if (cursor && (row.look_uuid < cursor.look_uuid ||
          (row.look_uuid === cursor.look_uuid && row.user_id <= cursor.user_id))) {
        throw Error("Invalid alignment page order");
      }
      cursor = row;
      yield row;
    }
    if (!remaining) return;
  }
}

async function readUsernames(pairs) {
  const usernames = new Map();
  const ids = pairs.map(({ userId }) => userId);
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    const rows = await readRows(() => supabaseAdmin.from("users").select("user_id, username", { count: "exact" })
      .in("user_id", batch), "user_id");
    if (rows.length !== batch.length) throw Error("An alignment leaderboard username is missing");
    for (const row of rows) usernames.set(row.user_id, row.username);
  }
  return usernames;
}

export async function getPersonalCommunityAlignment(seasonId, userId, expectedVotes) {
  try {
    const result = await calculateSeasonAlignment(readSeasonVotes(seasonId), userId, expectedVotes);
    if (result.insufficient) return result;

    const usernames = await readUsernames(result.pairs);
    return { overall: result.overall, rows: rankAlignmentPairs(result.pairs, usernames) };
  } catch (error) {
    console.error("[communityAlignment]", error.message);
    return { error: true };
  }
}
