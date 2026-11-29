// Đo số request Web gửi tới API khi đăng nhập quản trị viên và khi mở lại một tab (page.goto).
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs/promises';

const WEB = 'http://localhost:5173';
const PASSWORD = process.env.ICD_TEST_PASSWORD ?? process.env.BOOTSTRAP_ADMIN_PASSWORD;
const EMAIL = process.env.BOOTSTRAP_ADMIN_EMAIL;
const playwright = await import(pathToFileURL(path.join(process.env.PLAYWRIGHT_MODULE, 'index.js')).href);
const chromium = playwright.chromium ?? playwright.default.chromium;

const reqs = [];
const browser = await chromium.launch({ headless: true });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const t0 = Date.now();
page.on('response', (res) => {
  const url = new URL(res.url());
  if (url.port !== '3300') return;
  reqs.push({ t: Date.now() - t0, m: res.request().method(), p: url.pathname, page: url.searchParams.get('page'), s: res.status(), phase: globalThis.PHASE });
});

async function settle() {
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
}

globalThis.PHASE = 'login';
await page.goto(`${WEB}/`, { waitUntil: 'domcontentloaded' });
await page.locator('#login-email').fill(EMAIL);
await page.locator('#login-password').fill(PASSWORD);
await page.getByRole('button', { name: /Đăng nhập/ }).last().click();
await page.waitForURL(/\/app\//, { timeout: 30000 });
await settle();
globalThis.PHASE = 'goto-manifests';
await page.goto(`${WEB}/app/manifests`, { waitUntil: 'domcontentloaded' });
await settle();
await browser.close();

const summary = {};
for (const r of reqs) {
  const key = `${r.phase} ${r.m} ${r.p}`;
  const e = (summary[key] ??= { n: 0, maxPage: 0, statuses: {}, firstT: r.t, lastT: r.t });
  e.n++; e.maxPage = Math.max(e.maxPage, Number(r.page ?? 0)); e.statuses[r.s] = (e.statuses[r.s] ?? 0) + 1; e.lastT = r.t;
}
const byPhase = {};
for (const r of reqs) {
  const b = (byPhase[r.phase] ??= { n: 0, s429: 0, firstT: r.t, lastT: r.t });
  b.n++; if (r.s === 429) b.s429++; b.lastT = r.t;
}
await fs.writeFile(process.env.PROBE_OUT, JSON.stringify({ byPhase, summary, reqs }, null, 1), 'utf8');
console.log(JSON.stringify(byPhase));
const rows = Object.entries(summary).sort((a, b) => b[1].n - a[1].n).slice(0, 25);
for (const [k, v] of rows) console.log(String(v.n).padStart(5), 'maxPage', String(v.maxPage).padStart(4), JSON.stringify(v.statuses), k);
