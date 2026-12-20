// CrazyGames rewarded-ad check, 412x915 touch. Usage: node tests/portal-check.cjs
// Needs playwright(-core) via PW_PATH (or `playwright` installed) and a Chromium/Chrome/Edge at CHROME.
// Real time (the game clock is the AudioContext). The CrazyGames SDK is stubbed in the page; AD = 'finish' | 'error' decides how the rewarded ad ends.
const path = require('path'), fs = require('fs'), http = require('http');
const { chromium } = require(process.env.PW_PATH || 'playwright');
const ROOT = path.join(__dirname, '..');
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(b); }); });
const results = []; const ok = (name, pass, info) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); };
const STUB = mode => `window.__sdkLog=[];window.CrazyGames={SDK:{init:${mode === 'slow' ? '()=>new Promise(()=>{})' : '()=>Promise.resolve()'},
  game:{loadingStart(){__sdkLog.push('loadingStart')},loadingStop(){__sdkLog.push('loadingStop')},gameplayStart(){__sdkLog.push('gameplayStart')},gameplayStop(){__sdkLog.push('gameplayStop')}},
  ad:{requestAd(t,cb){__sdkLog.push('requestAd:'+t);${mode === 'silent' ? 'return;' : ''}cb.adStarted&&cb.adStarted();setTimeout(()=>${mode === 'error' ? "cb.adError({code:'other'})" : 'cb.adFinished()'},800)}}}};`;

(async () => {
  await new Promise(r => srv.listen(0, r)); const base = 'http://127.0.0.1:' + srv.address().port + '/index.html';
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--autoplay-policy=no-user-gesture-required"] });
  async function open(mode) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await page.route(/crazygames-sdk-v3\.js/, r => r.abort());
    if (mode) await page.addInitScript(STUB(mode));
    await page.goto(base + (mode ? '?portal=crazygames' : '')); await page.waitForTimeout(500);
    return { ctx, page, errs };
  }
  const T = (page, fn, a) => page.evaluate(fn, a);
  const W = (page, ms) => page.waitForTimeout(ms);
  const start = async page => { await page.locator("#startBtn").click(); await W(page, 400); };
  const die = page => T(page, () => window.__RBR_TEST__.die());
  const info = page => T(page, () => { const t = window.__RBR_TEST__, r = t.run; return { state: t.state, title: document.getElementById("resTitle").textContent, coins: t.save.coins, best: t.save.best,
    earned: r ? r.earned : 0, score: r ? Math.floor(r.score) : 0, lives: r ? r.lives : 0, continued: !!(r && r.continued), ac: t.ac }; });
  const btn = page => page.locator("#continueBtn");

  // 1. No SDK: 20 s of play (no input, so the run ends on its own), no offer, no errors
  { const { ctx, page, errs } = await open(null);
    await start(page); await W(page, 20000);
    if ((await info(page)).state === "playing") { await die(page); await W(page, 1500); }
    ok("no SDK: the results screen shows no continue offer", (await info(page)).state === "results" && !(await btn(page).isVisible()));
    ok("no SDK: 20 s of play without page errors", errs.length === 0, errs);
    await ctx.close(); }

  // 2 + 4 + 5. Ad finishes: continue once per run; coins and best counted once
  { const { ctx, page, errs } = await open("finish");
    const c0 = await T(page, () => window.__RBR_TEST__.save.coins), b0 = await T(page, () => window.__RBR_TEST__.save.best);
    await start(page);
    await T(page, () => { const r = window.__RBR_TEST__.run; r.rawCoins = 100; r.score = 1000; });
    await die(page); await W(page, 1500);
    const d1 = await info(page);
    ok("stubbed SDK: RUN OVER offers a continue", d1.title === "RUN OVER" && await btn(page).isVisible(), d1);
    ok("the run is frozen (audio suspended) while the continue is offered", d1.ac === "suspended" || d1.ac === null, d1);
    await btn(page).click(); await W(page, 1500);
    const c = await info(page);
    ok("a finished ad continues the run with one heart and takes the coins back", c.state === "playing" && c.continued && c.lives === 1 && c.coins === c0 && (c.ac === "running" || c.ac === null), { c0, c });
    await T(page, () => { window.__RBR_TEST__.run.rawCoins += 50; });
    await die(page); await W(page, 1500);
    const d2 = await info(page);
    ok("coins after the continue and the final end are one award of the whole run", d2.state === "results" && d2.coins === c0 + d2.earned && d2.earned >= 150, { c0, d2 });
    ok("the best score is not inflated", d2.best === Math.max(b0, d2.score), { b0, d2 });
    ok("the continue is not offered twice in one run", !(await btn(page).isVisible()));
    const log = await T(page, () => window.__sdkLog);
    const gs = log.indexOf("gameplayStart"), ad = log.indexOf("requestAd:rewarded"), stop = log.lastIndexOf("gameplayStop", ad);
    ok("gameplayStart when play starts, gameplayStop before the ad", gs >= 0 && stop > gs && stop < ad, log);
    await page.locator("#againBtn").click(); await W(page, 500);
    await die(page); await W(page, 1500);
    ok("a new run offers the continue again", await btn(page).isVisible());
    ok("no page errors (ad finishes)", errs.length === 0, errs);
    await ctx.close(); }

  // 3. Ad errors: no continue, results stay, coins untouched, audio back
  { const { ctx, page, errs } = await open("error");
    await start(page);
    await T(page, () => { window.__RBR_TEST__.run.rawCoins = 30; });
    await die(page); await W(page, 1500);
    const before = await info(page);
    await btn(page).click(); await W(page, 1500);
    const after = await info(page);
    ok("an ad error gives no continue, keeps the coins and brings the audio back", after.state === "results" && !after.continued && after.coins === before.coins && (after.ac === "running" || after.ac === null) && !(await btn(page).isVisible()), { before, after });
    ok("no page errors (ad error)", errs.length === 0, errs);
    await ctx.close(); }

  // 6. SDK init never finishes: treated as no SDK (no offer, no SDK calls)
  { const { ctx, page, errs } = await open("slow");
    await W(page, 3500); await start(page);
    await die(page); await W(page, 1500);
    ok("SDK init never finishes: no continue offer", (await info(page)).state === "results" && !(await btn(page).isVisible()));
    const log = await T(page, () => window.__sdkLog);
    ok("SDK init never finishes: no calls into the unready SDK", !log.some(n => /^(loading|gameplay|requestAd)/.test(n)), log);
    ok("no page errors (slow SDK)", errs.length === 0, errs);
    await ctx.close(); }

  // 7. Ad never answers: after the backstop the results stay, no continue, audio back
  { const { ctx, page, errs } = await open("silent");
    await start(page);
    await die(page); await W(page, 1500);
    const before = await info(page);
    await btn(page).click(); await W(page, 11000);
    const after = await info(page);
    ok("an ad that never answers gives no continue and brings the audio back", after.state === "results" && !after.continued && after.coins === before.coins && (after.ac === "running" || after.ac === null), { before, after });
    ok("no page errors (silent ad)", errs.length === 0, errs);
    await ctx.close(); }

  await browser.close(); srv.close();
  const pass = results.filter(Boolean).length;
  console.log(pass === results.length ? `ALL PASSED (${pass})` : `FAILED ${results.length - pass} of ${results.length}`);
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
