// Run after next build. Optional arguments: playwright-core entry point and Chrome path.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { once } from "node:events";

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "playwright-core");
const hub = "/drag-race";
const season = hub + "/us/18";
const alice = { userId: "80000000-0000-4000-8000-000000000001", username: "FixtureAlice" };
const bob = { ...alice, userId: "80000000-0000-4000-8000-000000000002", username: "FixtureBob" };
const seasonId = "30000000-0000-4000-8000-000000000018";
const look = { id: "50000000-0000-4000-8000-000000000001", display_name: "Fixture look",
  appearanceDisplayName: "Fixture", categoryDisplayName: "Party", categorySlug: "party",
  queenSlug: "fixture", tootCount: 0, overallVoteCount: 0 };
const props = { franchiseSlug: "us", seasonNumber: 18, seasonId, initialLooks: [], initialUsers: [],
  initialCategories: [], seasonNav: { franchiseSlug: "us", seasonNumber: 18, categories: [], queens: [] },
  seasonApproval: { toots: 0, totalVotes: 0 }, featuredLooks: { items: [] } };

// The only dynamic document served by Next is the project hub. Stub its catalog read.
const stub = `globalThis.fetch = async url => {
  if (new URL(url).pathname !== "/rest/v1/seasons") throw Error("Unexpected server request");
  return Response.json([{ season_number: 18, franchises: { slug: "us", name: "US" } }]);
};`;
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
  const timeout = setTimeout(() => reject(Error("Local start failed")), 10000);
  app.stdout.on("data", data => {
    if (data.toString().includes("Ready")) {
      clearTimeout(timeout);
      resolve();
    }
  });
});
const browser = await chromium.launch({ executablePath: process.argv[3], headless: true });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  let account = alice, checks = 0, documents = 0, failure = 0;
  let denyVotes = false;
  let recovery;
  const holds = new Map();
  function hold(path) {
    const started = Promise.withResolvers(), gate = Promise.withResolvers();
    holds.set(path, { started, gate });
    return { started: started.promise, release: gate.resolve };
  }
  await page.context().route("**/*", async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    if (url.origin !== origin) {
      if (path === "/rest/v1/looks" && req.method() === "GET") {
        return route.fulfill({ headers: { "content-range": "0-0/1", "access-control-expose-headers": "content-range" },
          json: [{ ...look, categories: { season_id: seasonId, display_name: "Party", slug: "party" } }] });
      }
      return route.abort();
    }
    if (req.isNavigationRequest()) documents++;
    const owner = account;
    const pending = holds.get(path);
    if (pending) {
      holds.delete(path);
      pending.started.resolve();
      await pending.gate.promise;
    }
    if (path === "/api/rr-session") {
      checks++;
      if (recovery) {
        const tab = req.frame().page();
        const attempt = (recovery.counts.get(tab) || 0) + 1;
        recovery.counts.set(tab, attempt);
        if (attempt <= recovery.failures) return route.abort();
        await recovery.gate?.promise;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
      if (failure === -1) return route.abort();
      return route.fulfill({ status: failure || (owner ? 200 : 401), json: owner || {} });
    }
    if (path === "/api/rr-login") {
      if (recovery?.reject) return route.fulfill({ status: 401, json: { success: false } });
      account = recovery?.target ?? alice;
      if (recovery?.interrupt) return route.fulfill({ contentType: "application/json", body: '{"success":' });
      return route.fulfill({ json: { success: true, ...account } });
    }
    if (path === "/api/rr-logout") {
      account = null;
      if (recovery?.interrupt) return route.abort();
      return route.fulfill({ json: { success: true } });
    }
    if (path === "/api/user-votes" && denyVotes) return route.fulfill({ status: 409, json: {} });
    if (path === "/api/user-votes") return route.fulfill({ json: { votes: owner === alice ? { [look.id]: "TOOT" } : {} } });
    if (path === "/api/vote") return route.fulfill({ json: { vote: req.postDataJSON() } });
    if (path === "/api/season-featured-looks") {
      if (req.method() === "GET") return route.fulfill({ json: { selections: [] } });
      assert.equal(req.headers()["x-rr-account"], alice.userId);
      const status = failure || (!owner ? 401 : owner !== alice ? 409 : 200);
      return route.fulfill({ status, json: { success: status === 200, selections: [{ look_id: look.id, position: 1 }] } });
    }
    if (path.startsWith("/_next/data/")) {
      let pageProps = props;
      if (path.endsWith("/looks.json")) pageProps = { ...props, initialLooks: [look] };
      if (path.includes("/users/")) pageProps = { ...props, profileUserId: alice.userId,
        username: alice.username, rows: [], categories: [], communityAlignment: { insufficient: true } };
      if (path.endsWith("/drag-race.json")) pageProps = { seasons: [{ franchiseSlug: "us", seasonNumber: 18, franchiseName: "US" }] };
      return route.fulfill({ json: { pageProps, __N_SSP: true } });
    }
    if (req.method() !== "GET" || path.startsWith("/api/")) return route.abort();
    return route.continue();
  });
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = (...args) => {
      if (args[0] === "/api/rr-session") window.checkStart = performance.now();
      return original(...args);
    };
    function observe() {
      if (document.querySelector(".hub-auth-area strong")) window.resolved = performance.now();
      else requestAnimationFrame(observe);
    }
    requestAnimationFrame(observe);
  });
  const button = name => page.getByRole("button", { name, exact: true });
  const notify = () => page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "rr_user" })));
  const focus = () => page.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const navigate = path => page.evaluate(url => window.next.router.push(url), path);
  const identity = user => page.getByText(user.username, { exact: true }).first().waitFor();
  const anonymous = () => page.locator('a[href="/login"]').first().waitFor();
  const baseline = process.argv.includes("--baseline");
  for (const path of ["/", hub]) {
    const count = checks;
    await page.goto(origin + path);
    await page.waitForFunction(() => window.resolved && performance.getEntriesByName("first-contentful-paint").length);
    console.log(path, await page.evaluate(() => ({
      start: Math.round(window.checkStart), fcp: performance.getEntriesByName("first-contentful-paint")[0].startTime,
      resolved: Math.round(window.resolved)
    })));
    assert.equal(checks - count, 1);
  }
  let count = checks;
  await focus();
  await page.waitForTimeout(250);
  console.log("Paired events", checks - count);
  if (!baseline) assert.equal(checks - count, 1);
  account = null;
  await page.goto(origin + "/");
  await anonymous();
  await page.locator('a[href="/login"]').click();
  await page.getByLabel("Username").fill(alice.username);
  await page.getByLabel("PIN").fill("1234");
  const docs = documents;
  count = checks;
  await button("Log in").click();
  await identity(alice);
  console.log("Post-login checks and document loads", checks - count, documents - docs);
  if (!baseline) assert.deepEqual([checks - count, documents - docs], [0, 0]);
  count = checks;
  await page.locator('a[href="/drag-race"]').click();
  await page.locator('a[href="/drag-race/us/18"]').click();
  await identity(alice);
  await navigate("/");
  await identity(alice);
  console.log("Navigation checks", checks - count);
  assert.equal(checks, count);
  if (!baseline) {
    await transitions();
    await crossTabRecovery();
  }
  assert.deepEqual(errors, []);
  async function crossTabRecovery() {
    account = alice;
    const peer = await page.context().newPage();
    peer.setDefaultTimeout(5000);
    peer.on("pageerror", error => errors.push(error.message));
    await peer.goto(origin + "/");
    await peer.locator(".hub-auth-area strong").waitFor();
    const go = (tab, path) => tab.evaluate(url => window.next.router.push(url), path);
    const review = peer.locator(".look-card").first();
    const positive = () => review.getByText(/reviewed this look positively/).waitFor();
    const empty = () => review.getByText(/have not reviewed/).waitFor();
    const retry = tab => tab.getByRole("button", { name: "Retry", exact: true });
    await go(peer, season + "/looks");
    await positive();
    await page.goto(origin + "/login");
    await page.waitForFunction(() => document.querySelector("input").value === "FixtureAlice");
    for (const tab of [page, peer]) await tab.evaluate(() => {
      window.signals = [];
      addEventListener("storage", e => { if (e.key === "rr_user") window.signals.push(e.newValue); });
    });
    let notifications = 0;
    async function login(target, options = {}) {
      await navigate("/login");
      await page.getByLabel("Username").fill(target.username);
      await page.getByLabel("PIN").fill("1234");
      recovery = { counts: new Map(), target, interrupt: true, ...options };
      await button("Log in").click();
    }
    async function counts(local, remote) {
      await page.waitForTimeout(250);
      const signals = await peer.evaluate(() => window.signals);
      assert.equal(signals.length, ++notifications, "one peer notification per mutation");
      assert.match(signals.at(-1), /^[a-f0-9-]+$/);
      assert.deepEqual(await page.evaluate(() => window.signals), []);
      assert.deepEqual([page, peer].map(tab => recovery.counts.get(tab) || 0), [local, remote]);
    }
    await login(bob, { reject: true });
    await page.waitForTimeout(350);
    await positive();
    assert.deepEqual(await peer.evaluate(() => window.signals), []);
    assert.deepEqual([recovery.counts.get(page), recovery.counts.get(peer) || 0], [1, 0]);
    await login(bob, { interrupt: false });
    await empty();
    await counts(0, 1);
    await login(alice);
    await positive();
    await navigate("/");
    await identity(alice);
    await counts(1, 1);

    // A lost login response must hide the old review before either check settles.
    const gate = Promise.withResolvers();
    await login(bob, { gate });
    await review.getByText(/Loading your votes/).waitFor();
    assert.equal(await peer.locator("header a[href*='/users/']").count(), 0);
    await counts(1, 1);
    gate.resolve();
    await empty();
    await login(alice, { failures: 1 });
    await positive();
    await counts(2, 2);
    await go(peer, season + "/users/" + alice.username);
    await peer.getByRole("button", { name: "Edit", exact: true }).click();
    await peer.locator("dialog [data-selected]").first().click();
    await navigate("/");
    recovery = { counts: new Map(), interrupt: true, failures: 2 };
    await button("Log out").click();
    await peer.locator("dialog").waitFor({ state: "detached" });
    for (const tab of [page, peer]) await retry(tab).waitFor();
    assert.equal(await peer.getByRole("button", { name: "Edit", exact: true }).count(), 0);
    await counts(2, 2);
    await page.waitForTimeout(1100);
    assert.deepEqual([page, peer].map(tab => recovery.counts.get(tab)), [2, 2]);
    await page.evaluate(() => dispatchEvent(new Event("online")));
    await retry(peer).click();
    await anonymous();
    await peer.locator('header a[href="/login"]').first().waitFor();
    assert.deepEqual([page, peer].map(tab => recovery.counts.get(tab)), [3, 3]);

    const older = Promise.withResolvers();
    await login(alice, { gate: older });
    await counts(1, 1);
    await login(bob, { interrupt: false });
    older.resolve();
    await identity(bob);
    await peer.locator("header").getByText(bob.username, { exact: true }).waitFor();
    await counts(0, 1);
    await go(peer, season + "/looks");
    await empty();
    await peer.close();
    console.log("Two-tab interrupted login/logout, retries, editor isolation and supersession passed");
  }
  async function transitions() {
    const settle = () => page.waitForTimeout(220);
    const loggedOut = hold("/api/rr-session");
    await focus();
    await loggedOut.started;
    await button("Log out").click();
    await anonymous();
    loggedOut.release();
    await settle();
    await anonymous();

    await navigate("/login");
    const oldCheck = hold("/api/rr-session");
    await focus();
    await oldCheck.started;
    await page.getByLabel("Username").fill(alice.username);
    await page.getByLabel("PIN").fill("1234");
    await button("Log in").click();
    await identity(alice);
    oldCheck.release();
    await settle();
    await identity(alice);

    failure = 503;
    await focus();
    await settle();
    await identity(alice);
    failure = 0;
    const switching = hold("/api/rr-session");
    await focus();
    await switching.started;
    account = bob;
    await notify();
    await identity(bob);
    switching.release();
    await settle();
    await identity(bob);
    for (const status of [503, -1]) {
      failure = status;
      const attempts = checks;
      await notify();
      await page.locator(".hub-auth-area strong").waitFor({ state: "hidden" });
      await button("Retry").waitFor();
      assert.equal(checks - attempts, 2);
      assert.equal(await page.locator(".hub-auth-area a, .hub-auth-area strong").count(), 0);
      failure = 0;
      await button("Retry").click();
      await identity(bob);
    }
    account = null;
    await focus();
    await anonymous();
    console.log("Logout, login, superseded checks, revocation and failure recovery passed");

    await navigate(season + "/looks");
    const read = hold("/api/user-votes");
    account = alice;
    await notify();
    await read.started;
    account = bob;
    await notify();
    await identity(bob);
    read.release();
    await settle();
    const card = page.locator(".look-card").first();
    await card.getByText("You have not reviewed this look.").waitFor();
    account = alice;
    await notify();
    await card.getByText("You reviewed this look positively.").waitFor();
    const write = hold("/api/vote");
    await card.getByRole("button", { name: "BOOT", exact: true }).click();
    await write.started;
    account = bob;
    await notify();
    await identity(bob);
    await card.getByText("You have not reviewed this look.").waitFor();
    assert.equal(await card.getByRole("button", { name: "BOOT", exact: true }).isDisabled(), false);
    write.release();
    await settle();
    await card.getByText("You have not reviewed this look.").waitFor();
    console.log("Superseded vote reads and writes passed");

    denyVotes = true;
    const beforeConflict = checks;
    await notify();
    await button("Retry").waitFor();
    await settle();
    assert.equal(checks - beforeConflict, 2);
    denyVotes = false;
    await button("Retry").click();
    await identity(bob);
    await navigate(season + "/users/" + alice.username);
    async function draft() {
      account = alice;
      await notify();
      await button("Edit").click();
      await page.locator("dialog [data-selected]").first().click();
    }
    const closed = () => page.locator("dialog").waitFor({ state: "detached" });
    await draft();
    failure = 503;
    await button("Save").click();
    await page.locator("dialog [role=alert]").waitFor();
    failure = 0;
    await button("Save").click();
    await closed();
    await button("Edit").waitFor();
    for (const changed of [bob, null]) {
      await draft();
      account = changed;
      await button("Save").click();
      await closed();
      if (account) await identity(account);
      else await anonymous();
      assert.equal(await button("Edit").count(), 0);
    }
    await draft();
    const save = hold("/api/season-featured-looks");
    await button("Save").click();
    await save.started;
    account = bob;
    await notify();
    await closed();
    await identity(bob);
    await draft();
    save.release();
    await settle();
    assert.equal(await button("Save").isEnabled(), true);
    assert.equal(holds.size, 0);
    console.log("Featured Looks success, failure, mismatch, expiry and stale save passed");
  }
} finally {
  await browser.close();
  app.kill();
}
