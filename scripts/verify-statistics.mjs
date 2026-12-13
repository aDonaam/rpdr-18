// Read-only verification of real SSR outputs. Run with Node 24 --env-file=.env.local.
// Reference reads use offset ranges and exact totals, independent of app keysets and embedded counts.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import { createClient } from "@supabase/supabase-js";

registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith(".") && !extname(specifier) ? specifier + ".js" : specifier, context);
} });
const { getSeasonPageProps } = await import("../lib/seasonPageProps.js");
const { getSeasonHomeData } = await import("../lib/seasonHomeData.js");
const { getUserPageData } = await import("../lib/userPageData.js");
const { getLooksPageData } = await import("../lib/looksPageData.js");
const { getCategoryPageData } = await import("../lib/categoryPageData.js");
const { getQueenPageData } = await import("../lib/queenPageData.js");
const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const params = { franchise: "us", season: "18" };
async function page(load) {
  return (await getSeasonPageProps(params, load)).props;
}
const home = await page(getSeasonHomeData);
const profile = await page(ctx => getUserPageData(ctx, "andrew"));
const { initialLooks: catalog } = await page(getLooksPageData);
const records = [];
const seen = new Set();
let expected;
do {
  const { data, count, error } = await client.from("votes").select(
    "vote_id,look_uuid,user_id,vote,looks!inner(categories!inner(season_id,seasons!inner(season_number,franchises!inner(slug))))",
    { count: "exact" }).order("vote_id").range(records.length, records.length + 498);
  if (error) throw error;
  expected ??= count;
  assert.equal(expected, count);
  assert.ok(data.length || !expected);
  for (const row of data) {
    assert.ok(!seen.has(row.vote_id));
    seen.add(row.vote_id);
    const category = row.looks.categories;
    records.push({ id: row.look_uuid, user: row.user_id, value: row.vote?.trim().toUpperCase(),
      season: category.season_id, franchise: category.seasons.franchises.slug });
  }
} while (records.length < expected);
assert.equal(records.length, expected);
const valid = records.filter(r => r.user && ["TOOT", "BOOT"].includes(r.value));
const active = valid.filter(r => r.season === profile.seasonId);
const subject = profile.profileUserId;
const counts = rows => [rows.filter(r => r.value === "TOOT").length, rows.length];
const lookup = new Map(catalog.map(l => [l.id, l]));
function checkCounts(row, votes) { assert.deepEqual([row.toots, row.totalVotes], counts(votes)); }
function checkSummary(summary, rows) {
  const [toots, n] = counts(rows);
  assert.deepEqual([summary.toots, summary.totalVotes, summary.percentage], [toots, n, n ? toots/n*100 : null]);
}
function rateOrder(a, b) {
  return a[1] && b[1] ? a[0]*b[1] - b[0]*a[1] : Math.sign(a[1]-b[1]);
}
assert.ok(records.length < 1e7, "reference Number products must remain safe integers");
function checkBoards(rows, ballots, slugField) {
  const groups = rows.map(row => counts(ballots.filter(r => lookup.get(r.id)?.[slugField] === row.slug)));
  for (const [i, row] of rows.entries()) {
    assert.deepEqual([row.toots, row.totalVotes], groups[i]);
    assert.equal(row.rank, 1 + groups.filter(g => rateOrder(g, groups[i]) > 0).length);
  }
}
for (const [report, own] of [[home, false], [profile, true]]) {
  const rows = own ? active.filter(r => r.user === subject) : active;
  checkSummary(report.seasonApproval, rows);
  const eligible = valid.filter(r => !own || (r.user === subject && r.franchise === params.franchise));
  const seasons = [...new Set(eligible.map(r => r.season))].map(id => counts(eligible.filter(r => r.season === id)));
  const rank = 1 + seasons.filter(g => rateOrder(g, counts(rows)) > 0).length;
  assert.ok(report.seasonApproval.ranking.includes(rank + ["th","st","nd","rd"][rank < 4 ? rank : 0] + " highest"));
  assert.ok(report.seasonApproval.ranking.includes("of " + seasons.length + " season"));
  checkBoards(own ? report.rows : report.initialLooks, rows, "queenSlug");
  checkBoards(own ? report.categories : report.initialCategories, rows, "categorySlug");
}
assert.ok(active.every(r => lookup.has(r.id)));
for (const look of catalog) {
  assert.deepEqual([look.tootCount, look.overallVoteCount], counts(active.filter(r => r.id === look.id)));
}
const user = home.initialUsers.find(u => u.username === profile.displayUsername);
const personal = active.filter(r => r.user === subject);
checkCounts(user, personal);
const publicQueen = slug => home.initialLooks.find(q => q.slug === slug);
const biasOrder = [...profile.rows].filter(q => q.totalVotes).sort((a,b) =>
  rateOrder([b.toots,b.totalVotes],[a.toots,a.totalVotes]) ||
  rateOrder([publicQueen(a.slug).toots,publicQueen(a.slug).totalVotes],[publicQueen(b.slug).toots,publicQueen(b.slug).totalVotes]) ||
  a.appearanceDisplayName.localeCompare(b.appearanceDisplayName));
assert.equal(user.favorite_queen, biasOrder[0].slug);
const candidates = catalog.filter(l => l.overallVoteCount >= 10);
const featured = candidates.map(l => ({ id: l.id, rank: 1 + candidates.filter(other =>
  rateOrder([other.tootCount,other.overallVoteCount],[l.tootCount,l.overallVoteCount]) > 0).length }))
  .filter(l => l.rank <= 5);
assert.deepEqual(new Map(home.featuredLooks.items.map(l => [l.id,l.rank])), new Map(featured.map(l => [l.id,l.rank])));
for (const [rows, loader] of [[home.initialLooks, getQueenPageData], [home.initialCategories, getCategoryPageData]]) {
  const detail = await page(ctx => loader(ctx, rows[0].slug));
  assert.equal(detail.publicRank, rows[0].rank);
  assert.equal(detail.initialLooks.reduce((n,l) => n+l.tootCount,0), rows[0].toots);
  assert.ok(!JSON.stringify(detail).includes('"user_id"'));
}

// Directly enumerate every ordered pair of distinct voters on a shared look.
const overall = new Map(), pairs = new Map(), participation = new Map();
for (const l of catalog) {
  const ballots = active.filter(r => r.id === l.id);
  for (const a of ballots) {
    participation.set(a.user, (participation.get(a.user) ?? 0) + 1);
    for (const b of ballots) {
      if (a.user === b.user) continue;
      const agree = Number(a.value === b.value);
      const g = overall.get(a.user) ?? [0,0];
      g[0] += agree; g[1]++; overall.set(a.user,g);
      if (a.user === subject) {
        const p = pairs.get(b.user) ?? [0,0];
        p[0] += agree; p[1]++; pairs.set(b.user,p);
      }
    }
  }
}
const alignment = profile.communityAlignment, score = overall.get(subject);
assert.deepEqual([alignment.overall.agreements,alignment.overall.comparisons],score);
const population = [...overall].filter(([id]) => participation.get(id) >= 10).map(([,s])=>s);
const high = 1 + population.filter(s => rateOrder(s,score)>0).length;
const low = 1 + population.filter(s => rateOrder(s,score)<0).length;
assert.deepEqual(alignment.overall.ranking,{ rank: Math.min(high,low), direction: high <= low ? "most" : "least",
  eligible: population.length, tied: population.filter(s => rateOrder(s,score)===0).length>1 });
const individual = [...pairs.values()].filter(([,n])=>n>=10);
assert.deepEqual(alignment.rows.map(r=>[r.agreements,r.sharedLooks,r.rank]).sort(),
  individual.map(s=>[...s,1+individual.filter(o=>rateOrder(o,s)>0).length]).sort());
console.log(JSON.stringify({ scanned: records.length, looks: catalog.length, public: counts(active),
  personal: counts(personal), alignment: score, rankedUsers: population.length, listedPeers: individual.length,
  featured: featured.length, publicRank: home.seasonApproval.ranking, personalRank: profile.seasonApproval.ranking }));
