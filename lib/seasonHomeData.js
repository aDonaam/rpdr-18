import { overviewRequests, decorateLooks } from "./server/seasonStatistics";
import { groupLeaderboards, userLeaderboard } from "./leaderboards.mjs";
import { selectFeaturedLooks } from "./featuredLooks";
import { poolSeasonCounts, summarizeApproval } from "./seasonApproval";

export async function getSeasonHomeData(context) {
  const season = await context.destination;
  if (!season) return null;
  const requests = overviewRequests(season);
  const [appearances, categories, { looks, userGroups }, seasons] = await Promise.all([
    context.getAppearances(), context.getCategories(), requests.active, requests.seasons,
  ]);
  const boards = groupLeaderboards(looks, appearances, categories, false);
  const sequence = new Map(categories.map(c => [c.category_id, c.sequence]));
  const candidates = decorateLooks(looks, categories, appearances).map(look => ({
    id: look.id, display_name: look.display_name, queen: look.appearanceDisplayName, queenSlug: look.queenSlug,
    category: look.categoryDisplayName, categorySlug: look.categorySlug,
    categorySequence: sequence.get(look.category_id) ?? 999, sequence: look.sequence ?? 999,
    lookNote: look.look_note?.trim() || "", imageSrc: look.image_path?.trim() || null,
    toots: look.tootCount, total: look.overallVoteCount,
  }));
  return { initialLooks: boards.rows, initialCategories: boards.categories,
    initialUsers: userLeaderboard(userGroups, boards.rows, appearances),
    seasonApproval: summarizeApproval(poolSeasonCounts(looks), seasons), featuredLooks: { items: selectFeaturedLooks(candidates) } };
}
