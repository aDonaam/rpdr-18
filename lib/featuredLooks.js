import { compareRates } from "./exactStats.mjs";
import { readRows } from "./readPages.mjs";
import { supabase } from "./supabaseClient";

export const MIN_FEATURED_LOOK_VOTES = 10;
export const TARGET_FEATURED_LOOK_COUNT = 5;

export const FEATURED_LOOK_COLUMNS =
  "id, display_name, look_note, sequence, image_path, categories!inner(display_name,slug,sequence,season_id), season_appearances(season_id,display_name,queens(display_name,slug))";

export function formatFeaturedLook(row) {
  const appearance = row.season_appearances?.season_id === row.categories.season_id ? row.season_appearances : null;
  return {
    id: row.id,
    queen: appearance?.display_name || appearance?.queens?.display_name || row.display_name || "",
    queenSlug: appearance?.queens?.slug || "",
    categorySlug: row.categories.slug || "",
    display_name: row.display_name,
    lookNote: row.look_note?.trim() || "",
    category: row.categories.display_name,
    categorySequence: row.categories.sequence ?? 999,
    sequence: row.sequence ?? 999,
    imageSrc: row.image_path?.trim() || null,
  };
}

function compareRate(a, b) {
  return compareRates(a.toots, a.total, b.toots, b.total);
}

export function selectFeaturedLooks(looks) {
  const eligible = looks.filter((look) => look.total >= MIN_FEATURED_LOOK_VOTES);
  if (eligible.length === 0) return [];
  // All Looks approval order breaks ties by participation, then runway order.
  eligible.sort((a, b) => compareRate(b, a) || b.total - a.total ||
    a.categorySequence - b.categorySequence || a.sequence - b.sequence ||
    a.queen.localeCompare(b.queen) || a.id.localeCompare(b.id));
  const cutoff = eligible[Math.min(TARGET_FEATURED_LOOK_COUNT, eligible.length) - 1];
  const featured = eligible.filter((look) => compareRate(look, cutoff) >= 0);

  let rank = 1;
  return featured.map((look, index) => {
    const tiedWithPrevious = index > 0 && compareRate(look, featured[index - 1]) === 0;
    const tiedWithNext = index + 1 < featured.length && compareRate(look, featured[index + 1]) === 0;
    if (!tiedWithPrevious) rank = index + 1;
    return {
      ...look,
      percentage: (look.toots / look.total) * 100,
      rank,
      tied: tiedWithPrevious || tiedWithNext,
    };
  });
}

export async function getFeaturedLookCatalog(seasonId) {
  const rows = await readRows(() => supabase.from("looks").select(FEATURED_LOOK_COLUMNS, { count: "exact" })
    .eq("categories.season_id", seasonId), "id");
  return rows.map(formatFeaturedLook).sort((a, b) => a.categorySequence - b.categorySequence ||
    a.sequence - b.sequence || a.queen.localeCompare(b.queen) || a.id.localeCompare(b.id));
}
