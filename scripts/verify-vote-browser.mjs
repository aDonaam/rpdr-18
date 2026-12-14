// Run against a local Next dev server. All account and voting endpoints are fixtures.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const runner = process.argv[2] || process.env.RR_PLAYWRIGHT_PATH;
const { chromium } = await import(runner ? pathToFileURL(runner).href : "playwright-core");
const browser = await chromium.launch({ executablePath: process.argv[3] || process.env.RR_CHROME_PATH, headless: true });
const page = await browser.newPage();
try {
  const origin = process.argv[4] || "http://localhost:3000";
  assert.match(origin, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  const path = "/drag-race/us/18/queens/jane-don-t";
  const users = ["10000000-0000-4000-8000-000000000001","10000000-0000-4000-8000-000000000002"];
  let account = 0, fixture, savedId, failure = false, hold, started, refreshes = 0;
  const ballots = [{},{}];
  const errors = [];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/rr-session") return route.fulfill({json:{userId:users[account], username:"Fixture"+account}});
    if (url.pathname === "/api/user-votes") return route.fulfill({json:{votes:ballots[account]}});
    if (url.pathname === "/api/vote") {
      const {look_uuid:id,vote} = req.postDataJSON();
      const owner = account;
      savedId = id;
      assert.equal(req.headers()["x-rr-account"], users[owner]);
      started?.();
      if (hold) await hold;
      if (failure) return route.fulfill({status:503,json:{success:false}});
      const previous = ballots[owner][id];
      ballots[owner][id] = vote;
      const look = fixture.initialLooks.find(l=>l.id===id);
      look.overallVoteCount += previous ? 0 : 1;
      look.tootCount += Number(vote==="TOOT") - Number(previous==="TOOT");
      fixture.publicRank = 2;
      return route.fulfill({json:{ success:true,vote:{look_uuid:id,vote} }});
    }
    if (url.pathname.startsWith("/api/") || !["GET","HEAD"].includes(req.method())) return route.abort();
    if (fixture && url.pathname.includes("/_next/data/") && url.pathname.endsWith(path+".json")) {
      refreshes++;
      return route.fulfill({json:{pageProps:fixture,__N_SSP:true}});
    }
    return route.continue();
  });
  await page.goto(origin+path,{waitUntil:"domcontentloaded"});
  await page.getByText("Fixture0's Approval",{exact:true}).waitFor();
  fixture = await page.evaluate(()=>JSON.parse(document.querySelector("#__NEXT_DATA__").textContent).props.pageProps);
  const card = page.locator(".look-card").first();
  const toot = card.getByRole("button",{name:"TOOT",exact:true});
  const boot = card.getByRole("button",{name:"BOOT",exact:true});
  async function waitRefresh(n) {
    const limit = Date.now()+20000;
    while (refreshes < n && Date.now()<limit) await new Promise(r=>setTimeout(r,25));
    assert.ok(refreshes>=n,"SSR refresh was requested");
  }
  await toot.click();
  await waitRefresh(1);
  function publicNote() {
    const look = fixture.initialLooks.find(l=>l.id===savedId);
    return "Public approval: " + Math.round(100 * look.tootCount / look.overallVoteCount) + "% (" + look.overallVoteCount + " votes)";
  }
  await card.getByText(publicNote(), { exact:true }).waitFor();
  await card.getByText("You reviewed this look positively.").waitFor();
  await page.getByText(/^2nd of .* queens/).first().waitFor();
  await boot.click();
  await waitRefresh(2);
  await card.getByText(publicNote(), { exact:true }).waitFor();
  await card.getByText("You reviewed this look negatively.").waitFor();
  const confirmed = await card.innerText();
  failure = true;
  await toot.click();
  await waitRefresh(3);
  await card.getByText("You reviewed this look negatively.").waitFor();
  assert.equal((await card.innerText()).match(/Public approval:.*$/m)?.[0],confirmed.match(/Public approval:.*$/m)?.[0]);
  failure = false;
  let release;
  hold = new Promise(r=>release=r);
  const saving = new Promise(r=>started=r);
  await toot.click();
  await saving;
  assert.equal(await boot.isDisabled(),true);
  const category = card.locator('a[href*="/categories/"]').first();
  const destination = await category.getAttribute("href");
  await category.click();
  await page.waitForURL(origin+destination);
  account = 1;
  await page.evaluate(()=>window.dispatchEvent(new StorageEvent("storage",{key:"rr_user"})));
  await page.getByText("Fixture1's Approval",{exact:true}).waitFor();
  const refreshed = page.waitForResponse(r=>r.url().includes("/_next/data/") && r.url().includes("/categories/"));
  release();
  await refreshed;
  assert.equal(new URL(page.url()).pathname,destination);
  assert.ok((await page.locator("h1").last().textContent()).trim());
  assert.deepEqual(ballots[1],{});
  assert.ok(!(await page.locator("body").innerText()).includes("You reviewed this look positively."));
  assert.deepEqual(errors,[]);
  console.log("Successful vote, changed vote, failed vote, pending duplicate, navigation and account switch passed.");
} finally { await browser.close(); }
