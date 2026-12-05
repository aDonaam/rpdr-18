import { supabase } from "../supabaseClient";
import { FEATURED_LOOK_COLUMNS, formatFeaturedLook } from "../featuredLooks";

export async function readSeasonFeaturedLooks(userId, seasonId) {
  const { data, error } = await supabase
    .from("season_featured_looks")
    .select("look_id, position, note")
    .eq("user_id", userId)
    .eq("season_id", seasonId)
    .order("position");
  if (error) throw error;
  return data;
}

export async function getPersonalFeaturedLooks(userId, seasonId) {
  try {
    const selections = await readSeasonFeaturedLooks(userId, seasonId);
    if (!selections.length) return { items: [] };

    const { data, error } = await supabase.from("looks")
      .select(FEATURED_LOOK_COLUMNS)
      .eq("categories.season_id", seasonId)
      .in("id", selections.map(({ look_id }) => look_id));
    if (error) throw error;

    const looks = new Map(data.map((row) => [row.id, formatFeaturedLook(row)]));
    return {
      // A catalog move or deletion can remove a pick between the two reads.
      items: selections.flatMap(({ look_id, note }) => {
        const look = looks.get(look_id);
        return look ? [{ ...look, personalNote: note }] : [];
      }),
    };
  } catch (error) {
    console.error("[personalFeaturedLooks]", error.message);
    return { error: true };
  }
}
