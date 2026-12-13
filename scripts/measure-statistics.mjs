// Read-only SSR loader benchmark. Run with Node 24 --env-file=.env.local.
import { registerHooks } from "node:module";
import { extname } from "node:path";

registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith(".") && !extname(specifier) ? specifier + ".js" : specifier, context);
} });
let requests = 0;
const fetchOriginal = globalThis.fetch;
globalThis.fetch = (url, options) => {
  requests++;
  return fetchOriginal(url, options);
};
const { getSeasonPageProps } = await import("../lib/seasonPageProps.js");
const { getSeasonHomeData } = await import("../lib/seasonHomeData.js");
const { getCategoryPageData } = await import("../lib/categoryPageData.js");
const { getQueenPageData } = await import("../lib/queenPageData.js");
const { getUserPageData } = await import("../lib/userPageData.js");
const { getLooksPageData } = await import("../lib/looksPageData.js");
const params = { franchise: "us", season: "18" };
async function measure(label, load) {
  requests = 0;
  const start = performance.now();
  const { props } = await getSeasonPageProps(params, load);
  if (!props || props.seasonApproval?.error) throw Error("Unavailable benchmark page");
  console.log(label, requests, Math.round(performance.now() - start), Buffer.byteLength(JSON.stringify(props)));
  return props;
}
const home = await measure("home", getSeasonHomeData);
const queen = home.initialLooks[0].slug, category = home.initialCategories[0].slug;
const username = home.initialUsers[0].username;
await measure("queen/" + queen, ctx => getQueenPageData(ctx, queen));
await measure("category/" + category, ctx => getCategoryPageData(ctx, category));
const looks = await measure("looks", getLooksPageData);
await measure("profile", ctx => getUserPageData(ctx, username));
if (process.env.RR_COMPARE_SORT === "1") {
  const cards = looks.initialLooks;
  const oldRate = l => Math.round(l.tootCount / l.overallVoteCount * 100);
  const first = cards.find(a => cards.some(b => oldRate(a) === oldRate(b) && a.overallVoteCount > b.overallVoteCount &&
    a.tootCount*b.overallVoteCount < b.tootCount*a.overallVoteCount));
  if (first) {
    const second = cards.find(b => oldRate(first) === oldRate(b) && first.overallVoteCount > b.overallVoteCount &&
      first.tootCount*b.overallVoteCount < b.tootCount*first.overallVoteCount);
    console.log([first, second].map(l => [l.appearanceDisplayName,l.categoryDisplayName,l.tootCount,l.overallVoteCount,oldRate(l)]));
  }
}
