import { supabaseAdmin } from "./supabaseAdmin";

const SEASON_THEME_COLUMNS = `
  page_background, ground_text_primary, ground_text_secondary,
  element_fill, element_text_primary, element_text_secondary,
  stacked_element_fill, stacked_element_text, element_border,
  active_toot_fill, active_toot_text, active_boot_fill, active_boot_text
`;

export async function resolveSeasonContext(franchiseSlug, seasonNumber) {
  const { data, error } = await supabaseAdmin
    .from("seasons")
    .select(`season_id, franchise_id, season_number, theme_id, franchises!inner(slug), themes(${SEASON_THEME_COLUMNS})`)
    .eq("franchises.slug", franchiseSlug)
    .eq("season_number", seasonNumber)
    .maybeSingle();

  if (error) {
    throw new Error(`[seasonResolver] Failed to resolve ${franchiseSlug}/${seasonNumber}: ${error.message}`);
  }
  if (!data) return null;

  return {
    franchiseId: data.franchise_id,
    franchiseSlug: data.franchises.slug,
    seasonId: data.season_id,
    seasonNumber: data.season_number,
    theme: formatSeasonTheme(data.themes),
    hasMissingTheme: Boolean(data.theme_id && !data.themes),
  };
}

function formatSeasonTheme(data) {
  if (!data) return null;

  return {
    pageBackground: data.page_background,
    groundTextPrimary: data.ground_text_primary,
    groundTextSecondary: data.ground_text_secondary,
    elementFill: data.element_fill,
    elementTextPrimary: data.element_text_primary,
    elementTextSecondary: data.element_text_secondary,
    stackedElementFill: data.stacked_element_fill,
    stackedElementText: data.stacked_element_text,
    elementBorder: data.element_border,
    activeTootFill: data.active_toot_fill,
    activeTootText: data.active_toot_text,
    activeBootFill: data.active_boot_fill,
    activeBootText: data.active_boot_text,
  };
}

/**
 * Retrieve all categories for a season, ordered by sequence.
 * 
 * @param {string} seasonId - The season UUID (from resolveSeasonContext.seasonId)
 * @returns {Promise<Array>} Categories ordered by sequence
 * @throws {Error} If query fails
 */
export async function getSeasonCategories(seasonId) {
  const { data, error } = await supabaseAdmin
    .from("categories")
    .select("category_id, display_name, slug, sequence")
    .eq("season_id", seasonId)
    .order("sequence", { ascending: true });

  if (error) {
    throw new Error(
      `[seasonResolver] Failed to fetch categories for season ${seasonId}: ${error.message}`
    );
  }

  return data || [];
}

/**
 * Retrieve all season appearances for a season, including related queen records.
 * 
 * @param {string} seasonId - The season UUID (from resolveSeasonContext.seasonId)
 * @returns {Promise<Array>} Season appearances with joined queens data
 * @throws {Error} If query fails
 */
export async function getSeasonAppearances(seasonId) {
  const { data, error } = await supabaseAdmin
    .from("season_appearances")
    .select(
      `appearance_id,
       display_name,
       image_path,
       queens(display_name, slug)`
    )
    .eq("season_id", seasonId);

  if (error) {
    throw new Error(
      `[seasonResolver] Failed to fetch appearances for season ${seasonId}: ${error.message}`
    );
  }

  return data || [];
}
