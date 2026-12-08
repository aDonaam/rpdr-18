import { supabaseAdmin } from "./supabaseAdmin";

const DETAIL_LOOK_COLUMNS = "id, appearance_id, display_name, sequence, image_path, look_note, category_id";
const VOTE_COLUMNS = "look_uuid, vote, user_id";

async function readLookVotes(looks, columns) {
  if (!looks?.length) return [];
  const { data } = await supabaseAdmin
    .from("votes")
    .select(columns)
    .in("look_uuid", looks.map((look) => look.id));
  return data;
}

export async function getLookDetailData(filter) {
  const { data: looks, error } = await filter(supabaseAdmin.from("looks").select(DETAIL_LOOK_COLUMNS));
  if (error || !looks) return { looks: null, votes: [] };
  const votes = await readLookVotes(looks, `${VOTE_COLUMNS}, updated_at`);
  return { looks, votes: votes ?? [] };
}

export async function getSeasonRankData(categoryIds, groupColumn) {
  const { data: looks } = await supabaseAdmin
    .from("looks")
    .select(`id, ${groupColumn}`)
    .in("category_id", categoryIds);
  // Keep group and season reads independent. The legacy season-wide vote
  // response can reach the row limit even when the detail response fits.
  const votes = await readLookVotes(looks, groupColumn === "appearance_id" ? `${VOTE_COLUMNS}, updated_at` : VOTE_COLUMNS);
  return { looks, votes };
}
