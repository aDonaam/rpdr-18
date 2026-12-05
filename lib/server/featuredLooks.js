import { supabase } from "../supabaseClient";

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
