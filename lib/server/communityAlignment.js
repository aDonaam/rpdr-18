import { calculateSeasonAlignment, rankAlignmentPairs } from "../communityAlignment.mjs";
import { supabaseAdmin } from "../supabaseAdmin";

async function* readSeasonVotes(seasonId) {
  let cursor;
  for (;;) {
    let query = supabaseAdmin.from("votes")
      .select("look_uuid, user_id, vote, looks!inner(categories!inner())")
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

    const { data, error } = await query;
    if (error) throw error;
    // A short page can be the API's configured maximum. Only an empty page ends the scan.
    if (!data.length) return;
    yield* data;
    cursor = data.at(-1);
  }
}

async function readUsernames(pairs) {
  const usernames = new Map();
  const ids = pairs.map(({ userId }) => userId);
  for (let offset = 0; offset < ids.length; offset += 100) {
    let pending = ids.slice(offset, offset + 100);
    while (pending.length) {
      const { data, error } = await supabaseAdmin.from("users").select("user_id, username").in("user_id", pending);
      if (error) throw error;
      if (!data.length) throw new Error("An alignment leaderboard username is missing");
      for (const { user_id, username } of data) usernames.set(user_id, username);
      pending = pending.filter((id) => !usernames.has(id));
    }
  }
  return usernames;
}

export async function getPersonalCommunityAlignment(seasonId, userId) {
  try {
    const result = await calculateSeasonAlignment(readSeasonVotes(seasonId), userId);
    if (result.insufficient) return result;

    const usernames = await readUsernames(result.pairs);
    return { overall: result.overall, rows: rankAlignmentPairs(result.pairs, usernames) };
  } catch (error) {
    console.error("[communityAlignment]", error.message);
    return { error: true };
  }
}
