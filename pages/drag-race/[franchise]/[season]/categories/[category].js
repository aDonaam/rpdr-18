/**
 * pages/drag-race/[franchise]/[season]/categories/[category].js
 *
 * Canonical season-scoped category page.
 * Dynamic route parameters:
 * - [franchise]: franchise slug (e.g. "us", "uk", "es-all-stars")
 * - [season]: season number (e.g. 18, 17, 1)
 * - [category]: category slug, unique only within the resolved season (categories.slug)
 *
 * Example URLs:
 * - /drag-race/us/18/categories/drag-excellence
 * - /drag-race/us/18/categories/drag-family-resemblance
 *
 * Uses shared CategoryPage component (same presentation as pages/category/[category]).
 * Category resolution must happen within the resolved season only - category slugs
 * are not globally unique. Nonexistent franchise/season/category returns 404.
 */

import CategoryPage from "../../../../../components/CategoryPage";
import { getCategoryPageData } from "../../../../../lib/categoryPageData";
import { getSeasonPageProps } from "../../../../../lib/seasonPageProps";

export default function CanonicalCategoryPage(props) {
  return <CategoryPage {...props} />;
}

export async function getServerSideProps({ params }) {
  const categorySlug = String(params.category || "").toLowerCase();
  return getSeasonPageProps(params, (context) => getCategoryPageData(context, categorySlug));
}
