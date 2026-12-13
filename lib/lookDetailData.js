import { decorateLooks, readSeasonLooks } from "./server/seasonStatistics";
import { rankOf, tally } from "./exactStats.mjs";

export async function getLookCatalog(context) {
  const season = await context.destination;
  if (!season) return null;
  const [looks, categories, appearances] = await Promise.all([
    readSeasonLooks(season.seasonId), context.getCategories(), context.getAppearances(),
  ]);
  return { looks: decorateLooks(looks, categories, appearances), categories, appearances,
    categorySequenceMap: Object.fromEntries(categories.map(c => [c.category_id, c.sequence])) };
}

export function detailProps(catalog, field, id) {
  const represented = field === "appearance_id" ? catalog.looks.filter(look => look.queenSlug) : catalog.looks;
  const groups = tally(represented, field, "tootCount", "overallVoteCount");
  const groupLookIds = {};
  for (const look of represented) (groupLookIds[look[field]] ??= []).push(look.id);
  return { initialLooks: catalog.looks.filter(look => look[field] === id),
    publicRank: rankOf(groups, id), groupLookIds, groupId: id };
}
