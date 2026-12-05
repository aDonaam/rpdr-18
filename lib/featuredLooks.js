import { supabase } from "./supabaseClient";

export const MIN_FEATURED_LOOK_VOTES = 10;
export const TARGET_FEATURED_LOOK_COUNT = 5;

export const FEATURED_LOOK_COLUMNS =
  "id, display_name, look_note, sequence, image_path, categories!inner(display_name,slug,sequence,season_id), season_appearances(display_name,queens(display_name,slug))";

export function formatFeaturedLook(row) {
  return {
    id: row.id,
    queen: row.season_appearances?.display_name || row.season_appearances?.queens?.display_name || row.display_name || "",
    queenSlug: row.season_appearances?.queens?.slug || "",
    categorySlug: row.categories.slug || "",
    display_name: row.display_name,
    lookNote: row.look_note?.trim() || "",
    category: row.categories.display_name,
    categorySequence: row.categories.sequence || 999,
    sequence: row.sequence ?? 999,
    imageSrc: row.image_path?.trim() || null,
  };
}

function compareRate(a, b) {
  const difference = BigInt(a.toots) * BigInt(b.total) - BigInt(b.toots) * BigInt(a.total);
  return difference > 0n ? 1 : difference < 0n ? -1 : 0;
}

export function selectFeaturedLooks(looks) {
  const eligible = looks.filter((look) => look.total >= MIN_FEATURED_LOOK_VOTES);
  if (eligible.length === 0) return [];
  // All Looks approval order breaks ties by participation, then runway order.
  eligible.sort((a, b) => compareRate(b, a) || b.total - a.total ||
    a.categorySequence - b.categorySequence || a.sequence - b.sequence ||
    a.queen.localeCompare(b.queen));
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

async function* pages(makeQuery, key) {
  let cursor;
  for (;;) {
    let query = makeQuery().order(key).limit(1000);
    if (cursor) query = query.gt(key, cursor);
    const { data, error } = await query;
    if (error) throw error;
    if (!data.length) return;
    yield data;
    cursor = data[data.length - 1][key];
  }
}

function seasonLookQuery(seasonId) {
  return supabase.from("looks").select(FEATURED_LOOK_COLUMNS).eq("categories.season_id", seasonId);
}

export async function getFeaturedLookCatalog(seasonId) {
  const catalog = [];
  for await (const rows of pages(() => seasonLookQuery(seasonId), "id")) {
    catalog.push(...rows.map(formatFeaturedLook));
  }
  return catalog.sort((a, b) => a.categorySequence - b.categorySequence ||
    a.sequence - b.sequence || a.queen.localeCompare(b.queen));
}

export async function getFeaturedLooks(seasonId) {
  try {
    const looks = new Map();
    for await (const rows of pages(() => seasonLookQuery(seasonId), "id")) {
      for (const row of rows) {
        looks.set(row.id, {
          ...formatFeaturedLook(row),
          toots: 0, boots: 0, total: 0,
        });
      }
    }
    const voteQuery = () => supabase.from("votes").select("vote_id,look_uuid,vote,looks!inner(categories!inner(season_id))")
      .eq("looks.categories.season_id", seasonId).not("user_id", "is", null);
    for await (const rows of pages(voteQuery, "vote_id")) {
      for (const row of rows) {
        const vote = row.vote?.trim().toUpperCase();
        if (vote !== "TOOT" && vote !== "BOOT") continue;
        const look = looks.get(row.look_uuid);
        if (!look) throw new Error("Season look roster changed during vote retrieval");
        if (vote === "TOOT") look.toots++;
        else look.boots++;
        look.total++;
      }
    }
    return { items: selectFeaturedLooks([...looks.values()]) };
  } catch (error) {
    console.error("[featuredLooks]", error.message);
    return { error: true };
  }
}
