// Paired read-only SSR loader verification and measurement on the isolated hosted project.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createClient } from "@supabase/supabase-js";

const { SUPABASE_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_PREVIEW_PROJECT_REF } = process.env;
const [franchise, season, ...usernames] = process.argv.slice(2);
const runs = Number(process.env.RR_STATISTICS_RUNS ?? 7);
const origins = [process.env.RR_STATISTICS_FALLBACK_ORIGIN, process.env.RR_STATISTICS_RPC_ORIGIN];
assert.match(SUPABASE_PREVIEW_PROJECT_REF ?? "", /^[a-z0-9]{20}$/, "Supply the isolated test project reference");
assert.equal(SUPABASE_URL, `https://${SUPABASE_PREVIEW_PROJECT_REF}.supabase.co`);
assert.equal(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_URL);
assert.ok(franchise && /^[1-9]\d*$/.test(season ?? ""), "Pass a franchise slug, season number, and optional usernames");
assert.ok(Number.isSafeInteger(runs) && runs >= 3, "Use at least three timed pairs");
if (origins.some(Boolean)) {
  assert.ok(origins.every(origin => /^http:\/\/(localhost|127\.0\.0\.1):[1-9]\d*$/.test(origin ?? "")),
    "Supply both optional loopback HTTP origins, with ports");
  assert.notEqual(...origins);
}

registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith(".") && !extname(specifier) ? specifier + ".js" : specifier, context);
} });

function requestKind(url) {
  const table = url.pathname.slice("/rest/v1/".length);
  const select = url.searchParams.get("select");
  if (table === "rpc/rr_season_statistics") return "overviewRpc";
  if (table === "looks" && select?.includes("toots:votes(count)")) {
    return url.searchParams.get("categories.season_id")?.startsWith("neq.") ? "comparisonLookCounts" : "activeLookCounts";
  }
  if (table === "votes") return select?.startsWith("vote_id,") ? "publicBallots" : "alignmentBallots";
  if (table === "users" && url.searchParams.get("user_id")?.startsWith("in.")) return "alignmentUsernames";
  return "other";
}

const fetchOriginal = globalThis.fetch;
let capture;
globalThis.fetch = async (input, options) => {
  const pending = capture;
  const response = await fetchOriginal(input, options);
  if (!pending) return response;
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin === SUPABASE_URL && url.pathname.startsWith("/rest/v1/")) {
    const kind = requestKind(url);
    const { status } = response;
    const entry = pending.bytes
      ? response.clone().arrayBuffer().then(body => ({ kind, status, bytes: body.byteLength }))
      : { kind, status };
    pending.calls.push(entry);
  }
  return response;
};

const { getSeasonPageProps } = await import("../lib/seasonPageProps.js");
const { getSeasonHomeData } = await import("../lib/seasonHomeData.js");
const { getUserPageData } = await import("../lib/userPageData.js");
const { supabaseAdmin } = await import("../lib/supabaseAdmin.js");
const { resolveSeasonContext } = await import("../lib/seasonResolver.js");
const params = { franchise, season };
const destination = await resolveSeasonContext(franchise, Number(season));
assert.ok(destination, "The requested test season does not exist");
const args = { p_season: destination.seasonId, p_user: null };
const server = await supabaseAdmin.rpc("rr_season_statistics", args);
assert.equal(server.error?.code, undefined, `Server RPC failed with ${server.error?.code}`);
assert.ok(Array.isArray(server.data?.looks), "Missing RPC result");
const browser = createClient(SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const denied = await browser.rpc("rr_season_statistics", args);
assert.ok(["42501", "PGRST202"].includes(denied.error?.code) && denied.data === null, "Anonymous RPC access was not denied");

async function load(mode, loader, bytes = false) {
  process.env.RR_STATISTICS_RPC = mode;
  const pending = { calls: [], bytes };
  const start = performance.now();
  capture = pending;
  let result;
  try {
    result = await getSeasonPageProps(params, loader);
  } finally {
    capture = null;
  }
  const elapsedMs = performance.now() - start;
  const props = result.props;
  assert.ok(props && props.seasonApproval && !props.featuredLooks?.error && !props.communityAlignment?.error,
    "The page or a dependent read is unavailable");
  assert.ok(!props.seasonApproval.ranking?.includes("could not be loaded"), "Comparison read failed");
  const calls = {};
  const responses = await Promise.all(pending.calls);
  for (const { kind, bytes: size, status } of responses) {
    assert.ok(status < 400, `Data API returned ${status} for ${kind}`);
    const row = calls[kind] ??= bytes ? { requests: 0, bytes: 0 } : { requests: 0 };
    row.requests++;
    if (bytes) row.bytes += size;
  }
  if (mode === "1") {
    assert.equal(calls.overviewRpc?.requests, 1, "Expected exactly one grouped overview read");
    assert.ok(!calls.activeLookCounts && !calls.comparisonLookCounts && !calls.publicBallots,
      "Unexpected existing-schema overview reads in RPC mode");
  } else {
    assert.ok(!calls.overviewRpc && calls.activeLookCounts && calls.comparisonLookCounts,
      "Expected the existing-schema overview reads");
  }
  const sum = (entries, key) => entries.reduce((total, row) => total + row[key], 0);
  const all = Object.values(calls);
  const statistical = Object.entries(calls).filter(([kind]) => kind !== "other").map(([, row]) => row);
  return {
    props,
    metrics: {
      elapsedMs: Number(elapsedMs.toFixed(1)),
      requests: sum(all, "requests"),
      ...(bytes && { apiBytes: sum(all, "bytes"), statisticalApiBytes: sum(statistical, "bytes") }),
      propsBytes: Buffer.byteLength(JSON.stringify(props)),
      calls,
    },
  };
}

const median = values => {
  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
};

function assertProps(rpc, fallback, label) {
  // isDeepStrictEqual's boolean avoids dumping complete page data on failure.
  assert.ok(isDeepStrictEqual(rpc, fallback), `SSR props differ for ${label}. Use stable test data and investigate before enabling.`);
}

async function measureHttp(mode, path, expected) {
  const origin = origins[Number(mode)];
  const start = performance.now();
  const response = await fetchOriginal(origin + path, { redirect: "error" });
  assert.equal(response.status, 200, `Unexpected HTTP response for ${path}`);
  const html = await response.text();
  const elapsedMs = Number((performance.now() - start).toFixed(1));
  const json = html.match(/<script[^>]+id="__NEXT_DATA__"[^>]*>([^<]+)<\/script>/)?.[1];
  assert.ok(json, "Next page response lacks serialized props");
  assertProps(JSON.parse(json).props.pageProps, expected, path);
  return { elapsedMs, htmlBytes: Buffer.byteLength(html) };
}

async function compare(label, loader, path) {
  const fallback = await load("0", loader, true);
  const rpc = await load("1", loader, true);
  assertProps(rpc.props, fallback.props, label);
  const samples = { fallback: [], rpc: [] };
  for (let run = 0; run < runs; run++) {
    for (const mode of run % 2 === 0 ? ["0", "1"] : ["1", "0"]) {
      const result = await load(mode, loader);
      assertProps(result.props, fallback.props, label);
      samples[mode === "1" ? "rpc" : "fallback"].push(result.metrics);
    }
  }
  const medians = Object.fromEntries(Object.entries(samples).map(([mode, rows]) => [
    mode, Object.fromEntries(Object.keys(rows[0]).filter(key => key !== "calls")
      .map(key => [key, median(rows.map(row => row[key]))])),
  ]));
  const payload = { fallback: fallback.metrics, rpc: rpc.metrics };
  delete payload.fallback.elapsedMs;
  delete payload.rpc.elapsedMs;
  const http = origins[0] ? { fallback: [], rpc: [] } : null;
  if (http) {
    for (let run = -1; run < runs; run++) {
      for (const mode of run % 2 === 0 ? ["0", "1"] : ["1", "0"]) {
        const result = await measureHttp(mode, path, fallback.props);
        if (run >= 0) http[mode === "1" ? "rpc" : "fallback"].push(result);
      }
    }
    for (const mode of ["fallback", "rpc"]) {
      medians[mode].httpMs = median(http[mode].map(row => row.elapsedMs));
    }
  }
  console.log(JSON.stringify({ label, ballots: fallback.props.seasonApproval.totalVotes, parity: true, medians, payload, samples, http }));
  return fallback.props;
}

console.log(JSON.stringify({ route: `${franchise}/${season}`, anonDenied: true, timedPairs: runs }));
const path = `/drag-race/${encodeURIComponent(franchise)}/${season}`;
const home = await compare("public", getSeasonHomeData, path);
const profiles = usernames.length ? usernames : [home.initialUsers[0]?.username].filter(Boolean);
for (const [index, username] of profiles.entries()) {
  await compare(`profile ${index + 1}`, context => getUserPageData(context, username), `${path}/users/${encodeURIComponent(username)}`);
}
