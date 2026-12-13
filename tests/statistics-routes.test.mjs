import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
const season = { seasonId:"season", seasonNumber:18, franchiseSlug:"us" };
let available = true, reads = 0;
globalThis.statisticsFixture = {
  resolveSeasonContext: async () => available ? season : null,
  getSeasonAppearances: async () => { reads++; return []; },
  getSeasonCategories: async () => { reads++; return []; },
};
const hooks = registerHooks({ resolve(specifier, context, next) {
  const stubs = {
    "./server/seasonStatistics": "export const decorateLooks = null, readSeasonLooks = null;",
    "./seasonNavData": "export const getSeasonNavContext = () => ({});",
    "./seasonResolver": "export const { resolveSeasonContext, getSeasonAppearances, getSeasonCategories } = globalThis.statisticsFixture;",
  };
  if (stubs[specifier]) return {url:"data:text/javascript,"+encodeURIComponent(stubs[specifier]),shortCircuit:true};
  return next(specifier,context);
} });
const { getSeasonPageProps } = await import("../lib/seasonPageProps.js");
const { detailProps } = await import("../lib/lookDetailData.js");
hooks.deregister();
const params = { franchise:"us", season:"18" };

test("a cross-season appearance contributes only to its destination category and season", () => {
  const catalog = { looks: [
    { id: "local", category_id: "c", appearance_id: "a", queenSlug: "local", tootCount: 0, overallVoteCount: 1 },
    { id: "moved", category_id: "c", appearance_id: "foreign", queenSlug: null, tootCount: 1, overallVoteCount: 1 },
  ] };
  const queen = detailProps(catalog, "appearance_id", "a");
  assert.equal(queen.publicRank, 1);
  assert.deepEqual(queen.groupLookIds, { a: ["local"] });
  const category = detailProps(catalog, "category_id", "c");
  assert.deepEqual(category.groupLookIds, { c: ["local", "moved"] });
  assert.equal(category.initialLooks.length, 2);
});

test("a failed query cannot produce a 404 or a zero-valued report", async () => {
  await assert.rejects(getSeasonPageProps(params,async()=>{throw Error("Offline")}), /Offline/);
  available = false;
  assert.deepEqual(await getSeasonPageProps(params,async()=>null),{notFound:true});
  available = true;
});

test("navigation and page content share a request-scoped roster", async () => {
  reads = 0;
  const result = await getSeasonPageProps(params,async ctx => {
    await Promise.all([ctx.getAppearances(),ctx.getCategories()]);
    return { initialLooks:[] };
  });
  assert.equal(reads,2);
  assert.deepEqual(result.props.initialLooks,[]);
});
