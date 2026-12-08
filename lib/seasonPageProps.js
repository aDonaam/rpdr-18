import { getSeasonNavContext } from "./seasonNavData";
import { getSeasonAppearances, getSeasonCategories, resolveSeasonContext } from "./seasonResolver";

export async function getSeasonPageProps({ franchise, season }, loadPageData) {
  if (!/^[1-9]\d*$/.test(season) || !Number.isSafeInteger(Number(season))) {
    return { notFound: true };
  }

  // Each SSR request owns its catalog promises. Page loaders start the reads
  // they need, and navigation reuses those same results.
  const destination = resolveSeasonContext(franchise, Number(season));
  let appearances;
  let categories;
  const context = {
    destination,
    getAppearances: () => appearances ??= destination.then(({ seasonId }) => getSeasonAppearances(seasonId)),
    getCategories: () => categories ??= destination.then(({ seasonId }) => getSeasonCategories(seasonId)),
  };

  try {
    const [resolved, pageData] = await Promise.all([destination, loadPageData(context)]);
    if (!resolved || !pageData) return { notFound: true };

    const [seasonAppearances, seasonCategories] = await Promise.all([
      context.getAppearances(),
      context.getCategories(),
    ]);
    const { franchiseSlug, seasonNumber } = resolved;
    const seasonNav = getSeasonNavContext(resolved, seasonAppearances, seasonCategories);
    return { props: { ...pageData, franchiseSlug, seasonNumber, seasonNav } };
  } catch (error) {
    console.error("[seasonPageProps]", error.message);
    return { notFound: true };
  }
}
