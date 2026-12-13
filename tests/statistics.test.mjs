import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { compareRates, displayPercent, rankGroups } from "../lib/exactStats.mjs";
import { readRows } from "../lib/readPages.mjs";
import { groupLeaderboards, userLeaderboard } from "../lib/leaderboards.mjs";
import { getLookApprovalStats, personalDetailRank } from "../lib/lookApprovalStats.js";
import { createVoteRefresh } from "../lib/voteRefresh.mjs";

const hooks = registerHooks({ resolve(specifier, ctx, next) {
  if (specifier === "./supabaseClient") return { url: "data:text/javascript,export const supabase = null", shortCircuit: true };
  return next(specifier,ctx);
} });
const { selectFeaturedLooks } = await import("../lib/featuredLooks.js");
hooks.deregister();

test("pooled ballot counts, exact decimal boundaries and empty personal ranks", () => {
  const looks = [{ id: "a", tootCount: 101, overallVoteCount: 200 },
    { id: "b", tootCount: 0, overallVoteCount: 1 }];
  assert.equal(getLookApprovalStats(looks, {}).publicApproval, "50.2");
  assert.equal(getLookApprovalStats(looks.slice(0,1), {}).publicApproval, "50.5");
  assert.equal(getLookApprovalStats([], {}).publicApproval, null);
  assert.equal(getLookApprovalStats([], null).userVoteCount, null);
  assert.equal(displayPercent(101,200,0), "51");
  assert.equal(displayPercent(29, 200, 0), "15");
  const groups = { a: ["1"], b: ["2"], c: ["3"] };
  assert.equal(personalDetailRank(groups,"a",{ 1: "BOOT", 2: "TOOT" }),2);
  assert.equal(personalDetailRank(groups,"c",{ 1: "BOOT", 2: "TOOT" }),null);
});

test("exact competition ranks retain true ties and distinguish a common six-decimal key", () => {
  const row = (name,toots,totalVotes) => ({ name,toots,totalVotes });
  const sorted = rankGroups([row("A",1,2),row("B",3,6),row("C",100000001,200000001),
    row("D",0,1),row("E",0,0)],"name");
  assert.deepEqual(sorted.map(r=>[r.name,r.rank]),[["C",1],["B",2],["A",2],["D",4],["E",5]]);
  const n = Number.MAX_SAFE_INTEGER;
  assert.equal(compareRates(n-1,n,n-2,n-1),1);
  assert.throws(()=>compareRates(n+1,n,1,1));
});

test("featured eligibility, competition rank and every fifth-place tie in runway order", () => {
  const row = (id,toots,total,sequence=1) => ({ id,toots,total,sequence,categorySequence: 1,queen:id });
  const result = selectFeaturedLooks([row("ineligible",9,9),row("first",10,10),row("second",9,10),
    row("third",18,20),row("fourth",8,10),row("z",10,20),row("a",5,10,2),row("b",5,10),row("below",4,10)]);
  assert.deepEqual(result.map(r=>[r.id,r.rank]),[["first",1],["third",2],["second",2],["fourth",4],["z",5],["b",5],["a",5]]);
});

test("independent public and personal populations and the three bias-queen keys", () => {
  const apps = ["Z","B","A","Empty"].map(name => ({ appearance_id:name,queens:{slug:name,display_name:name} }));
  const categories = [{ category_id: "cat", slug:"one", display_name:"One" }];
  const looks = apps.slice(0,3).map((a,i)=>({ ...a, category_id:"cat", tootCount:i ? 1 : 2, overallVoteCount:4 }));
  const board = groupLeaderboards(looks,apps,categories,false);
  assert.equal(board.rows.length,3);
  assert.equal(groupLeaderboards(looks,apps,categories,true).rows.length,4);
  const userGroups = apps.slice(0,3).map(a=>({ appearance_id:a.appearance_id,user_id:"u",username:"U",toots:1,totalVotes:2 }));
  const bias = () => userLeaderboard(userGroups,board.rows,apps)[0].favorite_queen;
  assert.equal(bias(),"A");
  userGroups[2].totalVotes=3;
  assert.equal(bias(),"B");
  userGroups[0].toots=2;
  assert.equal(bias(),"Z");
});

test("a short API cap can precede more pages; truncation, duplicate keys and query failures surface", async () => {
  function query(pages) {
    let i=0;
    return () => ({ order(){return this}, limit(){return this}, gt(){return this},
      then(resolve){resolve(pages[i++])} });
  }
  const page = (ids,count) => ({data:ids.map(id=>({id})),count});
  assert.deepEqual(await readRows(query([page(["a"],3),page(["b"],2),page(["c"],1)]),"id"),
    [{id:"a"},{id:"b"},{id:"c"}]);
  for (const bad of [page([],2),page(["a"],2),page(["b"],1),{data:null,count:null},{error:Error("offline")}]) {
    await assert.rejects(readRows(query([page(["a"],3),bad]),"id"));
  }
});

test("refresh follows navigation, coalesces rapid commits and recovers from failed refresh", async () => {
  const calls = [], tick = () => new Promise(resolve=>setImmediate(resolve));
  let errors = 0;
  const manager = createVoteRefresh(() => new Promise(resolve=>calls.push(resolve)),()=>errors++);
  manager.start("/category");
  manager.invalidate();
  assert.equal(calls.length,0);
  manager.end("/category");
  manager.invalidate();
  assert.equal(calls.length,1);
  calls[0](true); await tick(); assert.equal(calls.length,2);
  calls[1](false); await tick(); assert.equal(errors,1);
  const retry = manager.retry(); calls[2](true); await retry;
  await manager.retry();
  assert.equal(calls.length,3);
  manager.dispose();
});
