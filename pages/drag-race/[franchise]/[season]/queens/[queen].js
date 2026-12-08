/**
 * pages/drag-race/[franchise]/[season]/queens/[queen].js
 *
 * Canonical season-scoped queen page.
 * Dynamic route parameters:
 * - [franchise]: franchise slug (e.g. "us", "uk", "es-all-stars")
 * - [season]: season number (e.g. 18, 17, 1)
 * - [queen]: canonical queen slug (e.g. "jane-don-t")
 *
 * Example URLs:
 * - /drag-race/us/18/queens/jane-don-t
 * - /drag-race/uk/3/queens/justice
 *
 * Uses shared QueenPage component (same presentation as pages/queen/[queen]).
 * Queen resolution must confirm the queen appeared in the resolved season.
 * Nonexistent franchise/season/queen returns 404.
 */

import QueenPage from "../../../../../components/QueenPage";
import { getQueenPageData } from "../../../../../lib/queenPageData";
import { getSeasonPageProps } from "../../../../../lib/seasonPageProps";

export default function CanonicalQueenPage(props) {
  return <QueenPage {...props} />;
}

export async function getServerSideProps({ params }) {
  const queenSlug = String(params.queen || "").toLowerCase();
  return getSeasonPageProps(params, (context) => getQueenPageData(context, queenSlug));
}
