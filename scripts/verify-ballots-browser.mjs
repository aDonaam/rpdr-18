// Run after next build, with optional playwright-core entry point and Chrome path.
// --baseline measures the pre-9D build. All browser API calls and SSR catalog reads use fixtures.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "playwright-core");
const baseline = process.argv.includes("--baseline");
const user = { userId: "80000000-0000-4000-8000-000000000001", username: "Fixture" };
const id = i => "50000000-0000-4000-8000-" + String(i).padStart(12, "0");
function fixtures(season) {
  const id = i => "50000000-0000-4000-8000-" + String(i).padStart(12, "0");
  return {
    seasons: [{ season_id: "s" + season, season_number: season, franchise_id: "f", franchises: { slug: "us" } }],
    categories: Array.from({ length: 14 }, (_, i) => ({ category_id: id(i), slug: i ? "party-" + i : "party", display_name: "Party " + i, sequence: i })),
    season_appearances: Array.from({ length: 16 }, (_, i) => ({ appearance_id: id(i), display_name: "Fixture " + i,
      queens: { slug: i ? "queen-" + i : "jane-don-t" } })),
    looks: Array.from({ length: 193 }, (_, i) => ({ id: id(season === 19 ? 500 + i : i), display_name: "Sample " + i, sequence: i,
      appearance_id: id(i % 16), category_id: id(i % 14), toots: [{ count: 1 }], boots: [{ count: 1 }] })),
  };
}
const stub = `globalThis.fetch = async input => {
  const table = new URL(input).pathname.split("/").pop();
  const season = [...new URL(input).searchParams.values()].some(v => ["eq.19", "eq.s19"].includes(v)) ? 19 : 18;
  const rows = (${fixtures.toString()})(season)[table];
  if (!rows) throw Error("Unexpected catalog request");
  return Response.json(rows, { headers: { "content-range": "0-" + (rows.length-1) + "/" + rows.length } });
}`;
const server = createServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const port = server.address().port;
server.close();
const origin = "http://127.0.0.1:" + port;
const app = spawn(process.execPath, ["--import", "data:text/javascript," + encodeURIComponent(stub),
  "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], { windowsHide: true });
process.on("exit", () => app.kill());
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(Error("Start failed")), 10000);
  app.stdout.on("data", data => {
    if (data.toString().includes("Ready")) {
      clearTimeout(timer);
      resolve();
    }
  });
});
const browser = await chromium.launch({ executablePath: process.argv[3], headless: true });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  context.setDefaultTimeout(8000);
  const season = "/drag-race/us/18";
  const category = season + "/categories/party";
  const queen = season + "/queens/jane-don-t";
  const looks = season + "/looks";
  let votes, sessions = 0, reads = 0, writes = 0, lost = false, interrupted = false, gate;
  let bootstrapOverride, readOverride, otherAccount = false;
  const other = { userId: id(9000), username: "Other" };
  const errors = [];
  context.on("weberror", e => errors.push(e.error().message));
  await context.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (path === "/api/rr-session") {
      sessions++;
      const include = req.postDataJSON().includeVotes;
      const snapshot = include ? (bootstrapOverride ?? { ...votes }) : undefined;
      await wait(120);
      return route.fulfill({ json: { ...(otherAccount ? other : user), votes: snapshot } });
    }
    if (path === "/api/user-votes") {
      reads++;
      if (interrupted) return route.abort();
      assert.equal(req.headers()["x-rr-account"], otherAccount ? other.userId : user.userId);
      const snapshot = readOverride ?? { ...votes };
      const current = gate;
      gate = undefined;
      current?.started.resolve();
      await current?.release.promise;
      await wait(120);
      return route.fulfill({ json: { votes: snapshot } });
    }
    if (path === "/api/vote") {
      writes++;
      const vote = req.postDataJSON();
      assert.equal(req.headers()["x-rr-account"], user.userId);
      votes[vote.look_uuid] = vote.vote;
      await wait(100);
      if (lost) return route.abort();
      return route.fulfill({ json: { vote } });
    }
    if (path.startsWith("/api/") || req.method() !== "GET") return route.abort();
    return route.continue();
  });
  await context.addInitScript(() => {
    const original = window.fetch;
    window.fetch = (...args) => {
      if (args[0] === "/api/rr-session") window.start = performance.now();
      return original(...args);
    };
    function observe() {
      const now = performance.now();
      if (document.querySelector("header a[href*='/users/']")) window.verified ??= now;
      if (document.querySelector(".look-card")?.textContent.includes("You reviewed")) window.confirmed ??= now;
      if (!window.confirmed || !window.verified) requestAnimationFrame(observe);
    }
    requestAnimationFrame(observe);
  });
  const history = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [id(i), "TOOT"]));
  const card = target => target.locator(".look-card").first();
  const reviewed = (target, positive) => card(target).getByText(positive ? "You reviewed this look positively." : "You reviewed this look negatively.").waitFor();
  const click = (target, name) => card(target).getByRole("button", { name, exact: true }).click();
  const navigate = (target, path) => target.evaluate(url => window.next.router.push(url), path);
  votes = history(200);
  await page.goto(origin + "/");
  await page.locator(".hub-auth-area strong").waitFor();
  await wait(180);
  console.log("Hub ballot reads", reads);
  if (!baseline) assert.equal(reads, 0);
  for (const [path, n] of [[category, 200], [category, 1000], [category, 3000], [category, 6000], [queen, 1000], [looks, 1000]]) {
    votes = history(n);
    if (path === looks) votes[id(500)] = "BOOT";
    const before = [sessions, reads];
    await page.goto(origin + path);
    await page.waitForFunction(() => window.confirmed && window.verified);
    const metrics = await page.evaluate(() => [document.querySelectorAll(".look-card").length,
      Math.round(window.verified - window.start), Math.round(window.confirmed - window.start)]);
    console.log(path, n, Buffer.byteLength(JSON.stringify({ votes })), metrics, sessions-before[0], reads-before[1]);
    assert.equal(sessions-before[0], 1);
    assert.equal(reads-before[1], baseline ? 1 : 0);
  }
  const counts = [sessions, reads];
  for (const path of [queen, category, category.replace("/18/", "/19/"), category]) {
    await navigate(page, path);
    await reviewed(page, !path.includes("/19/"));
  }
  assert.deepEqual([sessions, reads], counts);
  console.log("Reused across four navigations");
  if (!baseline) {
    await synchronization();
    for (const path of [category, queen, looks]) {
      votes = history(1000);
      await page.goto(origin + path);
      await reviewed(page, true);
      const button = card(page).getByRole("button", { name: "BOOT", exact: true });
      const feedback = await button.evaluate(element => new Promise(resolve => {
        const observer = new MutationObserver(() => {
          if (!element.disabled) return;
          observer.disconnect();
          const label = [...document.querySelectorAll("div")].find(el => el.textContent === "Fixture's Approval");
          resolve({ ms: Math.round(performance.now() - start), approval: label?.nextElementSibling.textContent });
        });
        observer.observe(element, { attributes: true });
        const start = performance.now();
        element.click();
      }));
      if (path === category) {
        assert.equal(feedback.approval, "100.0%");
        await page.getByText("92.9%", { exact: true }).waitFor();
      }
      await page.waitForFunction(() => !document.querySelector(".look-card__vote-button").disabled);
      await reviewed(page, false);
      console.log(path, "click to pending DOM (ms)", feedback.ms);
    }
    await malformedSnapshots();
    const suite = spawn(process.execPath, ["scripts/verify-vote-browser.mjs", process.argv[2] || "",
      process.argv[3] || "", origin], { windowsHide: true, stdio: "inherit" });
    assert.equal((await once(suite, "exit"))[0], 0);
  }
  assert.deepEqual(errors, []);
  async function malformedSnapshots() {
    const mixed = { [id(0)]: "BOOT", [id(14)]: 42 };
    const retry = page.getByRole("button", { name: "Retry", exact: true });
    const unavailable = () => page.getByText("Unavailable", { exact: true }).first().waitFor();
    const holdRead = () => (gate = { started: Promise.withResolvers(), release: Promise.withResolvers() });
    const invalidate = () => page.evaluate(() => dispatchEvent(new StorageEvent("storage", { key: "rr_votes" })));
    const before = [sessions, reads];
    votes = { [id(0)]: " toot " };
    bootstrapOverride = mixed;
    await page.goto(origin + category);
    await reviewed(page, true);
    assert.deepEqual([sessions - before[0], reads - before[1]], [1, 1]);

    readOverride = mixed;
    await page.goto(origin + category);
    await unavailable();
    await page.getByText("Fixture's Approval", { exact: true }).waitFor();
    await card(page).getByText("Your vote could not be loaded.").waitFor();
    assert.equal(await page.getByText(/You have not reviewed|You reviewed this look/).count(), 0);
    const personal = page.getByText("Fixture's Approval", { exact: true }).locator("..");
    assert.equal(await personal.getByText(/of .* categories/).count(), 0);
    await retry.click();
    await wait(600);
    assert.deepEqual([sessions - before[0], reads - before[1]], [2, 3]);
    await unavailable();
    readOverride = undefined;
    await retry.click();
    await reviewed(page, true);

    // The stale mixed map must not replace the last confirmed card or publish ranks.
    readOverride = mixed;
    await invalidate();
    await unavailable();
    await reviewed(page, true);
    await page.getByText(/last confirmed/i).waitFor();
    assert.equal(await personal.getByText(/of .* categories/).count(), 0);
    readOverride = { [id(0)]: "TOOT", [id(14)]: "invalid" };
    const held = holdRead();
    await retry.click();
    await waitForRead(held);
    await click(page, "BOOT");
    await page.waitForFunction(() => !document.querySelector(".look-card__vote-button").disabled);
    held.release.resolve();
    await wait(350);
    await unavailable();
    await reviewed(page, false);
    readOverride = undefined;
    await retry.click();
    await retry.waitFor({ state: "hidden" });
    await reviewed(page, false);

    readOverride = mixed;
    await invalidate();
    await unavailable();
    readOverride = { [id(0)]: "TOOT" };
    const previous = holdRead();
    await retry.click();
    await waitForRead(previous);
    otherAccount = true;
    readOverride = {};
    await page.evaluate(() => dispatchEvent(new StorageEvent("storage", { key: "rr_user" })));
    await page.getByText("Other's Approval", { exact: true }).waitFor();
    previous.release.resolve();
    await wait(350);
    await card(page).getByText("You have not reviewed this look.").waitFor();
    assert.equal(await retry.count(), 0);
    console.log("Malformed bootstrap, bounded retries, last confirmed votes, delayed reads and owner isolation passed");
  }
  function waitForRead(pending) {
    return Promise.race([pending.started.promise, wait(5000, null, { ref: false }).then(() => { throw Error("Read never started"); })]);
  }
  async function synchronization() {
    const peer = await context.newPage();
    await peer.goto(origin + category);
    await reviewed(peer, true);
    const before = reads;
    await click(page, "BOOT");
    await reviewed(peer, false);
    assert.equal(reads - before, 1);
    await click(page, "TOOT");
    await reviewed(peer, true);
    assert.equal(reads - before, 2);

    // One notification burst, one outstanding snapshot, then a newer local write.
    const pending = { started: Promise.withResolvers(), release: Promise.withResolvers() };
    gate = pending;
    await page.evaluate(() => {
      for (let i = 0; i < 5; i++) localStorage.setItem("rr_votes", crypto.randomUUID());
    });
    await waitForRead(pending);
    await click(peer, "BOOT");
    await reviewed(page, false);
    pending.release.resolve();
    await wait(300);
    await reviewed(peer, false);
    assert.equal(reads - before, 4);
    lost = true;
    await click(page, "TOOT");
    await card(page).locator("[role=alert]").waitFor();
    await reviewed(peer, true);
    await reviewed(page, true);
    lost = false;
    assert.equal(writes, 4);
    assert.equal(reads - before, 6);
    console.log("Two-tab replacement, burst deduplication, stale snapshot and lost receipt passed");

    // A brand-new review on a second card. Only the signal crosses tabs.
    const second = target => target.locator(".look-card").nth(1);
    votes = { [id(0)]: "TOOT" };
    for (const target of [page, peer]) {
      await target.reload();
      await second(target).getByText("You have not reviewed this look.").waitFor();
    }
    await second(page).getByRole("button", { name: "BOOT", exact: true }).click();
    await second(peer).getByText("You reviewed this look negatively.").waitFor();
    assert.equal(reads - before, 7);
    assert.match(await page.evaluate(() => localStorage.getItem("rr_votes")), /^[a-f0-9-]+$/);
    // Simulate a background tab receiving a change while hidden.
    await peer.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
    });
    await click(page, "BOOT");
    await wait(400);
    assert.equal(reads - before, 7);
    await peer.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
    await reviewed(peer, false);
    assert.equal(reads - before, 8);
    console.log("Hidden tab deferred refresh until resume");
    await peer.close();
    const previous = reads;
    interrupted = true;
    await page.evaluate(() => {
      window.dispatchEvent(new Event("offline"));
      window.dispatchEvent(new StorageEvent("storage", { key: "rr_votes" }));
    });
    await page.getByText(/Vote statistics could not be refreshed/).waitFor();
    interrupted = false;
    votes[id(0)] = "TOOT";
    await page.evaluate(() => {
      window.dispatchEvent(new Event("online"));
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await reviewed(page, true);
    await wait(200);
    assert.equal(reads - previous, 2);
    console.log("Cross-tab insert, interrupted read and coalesced recovery passed");
    votes = history(200);
    await page.goto(origin + "/");
    await page.locator(".hub-auth-area strong").waitFor();
    const count = reads;
    await page.evaluate(async ([a, b]) => {
      const router = window.next.router;
      const started = new Promise(resolve => {
        function onStart(url) {
          router.events.off("routeChangeStart", onStart);
          resolve(url);
        }
        router.events.on("routeChangeStart", onStart);
      });
      const first = router.push(a);
      await started;
      await Promise.allSettled([first, router.push(b)]);
    }, [queen, category]);
    await reviewed(page, true);
    assert.equal(new URL(page.url()).pathname, category);
    assert.equal(reads - count, 1);
    console.log("Rapid navigation shared one ballot read");
  }
} finally {
  await browser.close();
  app.kill();
}
