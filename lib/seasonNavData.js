export function getSeasonNavContext({ franchiseSlug, seasonNumber, theme, hasMissingTheme }, appearances, categories) {
  if (hasMissingTheme) return null;

  const queens = appearances
    .filter((appearance) => appearance.queens?.slug)
    .map((appearance) => ({
      slug: appearance.queens.slug,
      displayName: appearance.display_name || appearance.queens.display_name || "",
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  const categoryList = categories
    .slice()
    .sort((a, b) => (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER))
    .map((category) => ({ slug: category.slug, displayName: category.display_name }));

  return { franchiseSlug, seasonNumber, queens, categories: categoryList, theme };
}
