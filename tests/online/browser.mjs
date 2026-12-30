/**
 * Separate browser sessions against a running site and backend.
 *   BASE_URL=http://localhost:5173 node tests/online/browser.mjs
 * Needs the playwright package. SHOTS=<folder> keeps screenshots.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.OFFLINE_MODULES ? `${process.env.OFFLINE_MODULES}/x.js` : import.meta.url)('playwright');
const BASE = process.env.BASE_URL ?? 'http://localhost:5173', SHOTS = process.env.SHOTS;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
async function person(name, opts = {}) {
  const context = await browser.newContext({ viewport: { width: 900, height: 640 }, reducedMotion: 'reduce', ...opts });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/409|422|429|Failed to load/.test(m.text())) problems.push(`${name}: ${m.text()}`); });
  return { name, page, context };
}
const shot = (p, n) => SHOTS && p.page.screenshot({ path: `${SHOTS}/${n}.png` });
const see = (p, text) => p.page.getByText(text, { exact: false }).first().waitFor({ timeout: 20_000 });
async function gather(names, opts = []) {
  const all = await Promise.all(names.map((n, i) => person(n, opts[i])));
  const [host, ...rest] = all;
  await host.page.goto(`${BASE}/?debug`);
  await host.page.getByLabel('Your nickname').fill(host.name);
  await host.page.getByRole('button', { name: 'Create a game' }).click();
  const code = (await host.page.locator('.code').textContent({ timeout: 20_000 })).trim();
  for (const [i, p] of rest.entries()) {
    // Half arrive by link, half type the code.
    await p.page.goto(i % 2 ? `${BASE}/?debug` : `${BASE}/?debug#/join/${code}`);
    await p.page.getByLabel('Your nickname').fill(p.name);
    if (i % 2) await p.page.getByLabel('Game code').fill(code.toLowerCase());
    await p.page.getByRole('button', { name: 'Join game' }).click();
    await p.page.locator('.code').waitFor({ timeout: 20_000 });
  }
  return { all, code };
}
const state = (p) => p.page.evaluate(() => { const t = window.skerry; return t && { me: t.seat, busy: t.state.busy, phase: t.state.pub.phase, cur: t.state.pub.current, turn: t.state.pub.turn, cards: t.state.priv?.hand, pub: JSON.stringify(t.state.pub) }; });

console.log('6-player lobby');
{
  const { all, code } = await gather(['Ada', 'Bo', 'Cy', 'Di', 'Eli', 'Fay'], [{ viewport: { width: 1280, height: 860 } }]);
  for (const p of all) await see(p, 'Fay');
  for (const p of all.slice(1)) await p.page.getByRole('button', { name: "I'm ready" }).click();
  await all[0].page.waitForFunction(() => document.querySelectorAll('.state.ready').length === 5, null, { timeout: 20_000 });
  await shot(all[0], 'lobby6');
  await all[0].page.getByRole('button', { name: 'Remove Cy' }).click();
  await see(all[2], 'removed from this game');
  await all[0].page.getByRole('button', { name: 'Leave this game' }).click();
  await all[1].page.getByRole('button', { name: 'Start game' }).waitFor({ timeout: 20_000 });
  assert.equal(await all[1].page.locator('.seats li:not(.empty)').count(), 4);
  assert.ok(code);
  for (const p of all) await p.context.close();
}

console.log('full 3-player game');
{
  const { all, code } = await gather(['Ada', 'Bo', 'Cy'], [{ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' }]);
  await all[0].page.getByRole('button', { name: 'Start game' }).click();
  for (const p of all) await p.page.waitForFunction('window.skerry', null, { timeout: 90_000 });
  // The first placement goes through the mouse, not the test hook.
  let first;
  for (const p of all) { const s = await state(p); if (s.me === s.cur) first = p; }
  await first.page.waitForFunction('!window.skerry.state.busy');
  const at = await first.page.evaluate(() => { const t = window.skerry, a = window.botFor(t.state.pub, t.state.priv, t.seat); return t.board.screenOf('corner', a.corner); });
  await first.page.mouse.move(at.x, at.y); await first.page.waitForTimeout(200);
  await first.page.mouse.click(at.x, at.y, { clickCount: 1 });
  await first.page.waitForFunction(() => window.skerry.state.pub.phase.need === 'road', null, { timeout: 15_000 });
  let refreshed = false, away = false, last = Date.now(), seen = '';
  for (const began = Date.now(); Date.now() - began < Number(process.env.LIMIT ?? 420_000);) {
    const states = await Promise.all(all.map(state));
    if (states.every((s) => s?.phase.k === 'over')) break;
    for (const [i, p] of all.entries()) {
      if (!states[i] || states[i].busy) continue;
      await p.page.evaluate(() => { const t = window.skerry; if (t.state.sending) return; const a = window.botFor(t.state.pub, t.state.priv, t.seat, t.state.pub.offers.some((o) => o.from === t.seat)); if (a) void t.act(a); });
    }
    if (!refreshed && states[0]?.turn >= 6) {
      const before = await state(all[1]);
      await all[1].page.reload();
      await all[1].page.waitForFunction('window.skerry', null, { timeout: 90_000 });
      const after = await state(all[1]);
      assert.equal(after.me, before.me, 'a refresh returns to the same seat');
      assert.ok(after.cards, 'with the hand visible');
      refreshed = true;
      console.log('  refreshed mid-game: same seat');
    }
    if (!away && states[0]?.turn >= 10) {
      away = true;
      await all[2].context.setOffline(true); await all[2].page.waitForTimeout(3000); await all[2].context.setOffline(false);
      console.log('  dropped and restored one connection');
    }
    const now = states.map((s) => s?.pub.length).join();
    if (now !== seen) { seen = now; last = Date.now(); }
    assert.ok(Date.now() - last < 90_000, `stuck: ${JSON.stringify(states.map((s) => s && { ...s, pub: 0 }))}`);
    await all[0].page.waitForTimeout(120);
  }
  const ends = await Promise.all(all.map(state));
  assert.ok(ends.every((s) => s.phase.k === 'over'), `ended: ${ends.map((s) => s.phase.k)} at turn ${ends[0].turn}`);
  assert.equal(new Set(ends.map((s) => s.pub)).size, 1, 'all three browsers show the same final table');
  await all[0].page.waitForTimeout(1500);
  await shot(all[0], 'online-over');
  console.log(`  finished after ${ends[0].turn} turns`);
  await all[1].page.getByRole('button', { name: 'Rematch' }).click();
  for (const p of all) await p.page.locator('.code').waitFor({ timeout: 20_000 });
  assert.equal((await all[2].page.locator('.code').textContent()).trim(), code, 'the rematch keeps the code');
  await all[0].page.getByRole('button', { name: 'Add a bot' }).click();
  await see(all[2], 'Bot');
}
await browser.close();
assert.deepEqual(problems, []);
console.log('all browser checks passed');
