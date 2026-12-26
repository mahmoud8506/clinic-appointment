import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:4173/';
const OUT = '/downloads/shots';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=ar-EG', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
page.on('console', (m) => { if (m.type() === 'error') console.log('PAGE ERROR:', m.text().slice(0, 300)); });
page.on('pageerror', (e) => console.log('PAGE EXCEPTION:', String(e).slice(0, 300)));

async function shot(name) {
  await sleep(450);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('shot', name);
}
async function clickText(text, exact = false) {
  const ok = await page.evaluate((t, ex) => {
    const els = [...document.querySelectorAll('button, a, .seg-item, .tab, .list-row')];
    const el = els.find((e) => (ex ? e.textContent.trim() === t : e.textContent.includes(t)));
    if (!el) return false;
    el.click();
    return true;
  }, text, exact);
  if (!ok) throw new Error('button not found: ' + text);
  await sleep(700);
}
async function go(hash) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await sleep(900);
}

await page.goto(BASE + '#/login', { waitUntil: 'networkidle2' });
await page.waitForFunction(() => document.body.innerText.includes('إعداد العيادة') || document.body.innerText.includes('دخول الفريق'), { timeout: 30000 });

if (await page.evaluate(() => document.body.innerText.includes('إعداد العيادة'))) {
  await shot('00-setup');
  await clickText('تجربة سريعة ببيانات جاهزة');
  await sleep(2800);
  await page.waitForFunction(() => document.body.innerText.includes('دخول الفريق'), { timeout: 30000 });
}

await sleep(600);
await shot('01-login-staff');
await clickText('دخول المريضة');
await shot('02-login-patient');
await clickText('دخول الفريق');

const inputs = await page.$$('input');
await inputs[0].type('mohamed');
await inputs[1].type('clinic123');
await clickText('دخول', true);
await page.waitForFunction(() => document.body.innerText.includes('إدارة العيادة'), { timeout: 30000 });
await shot('03-dashboard');

await go('#/today');
await shot('04-today');
await go('#/queue');
await shot('05-queue');
await go('#/patients');
await shot('06-patients');
await go('#/patient/1');
await shot('07-patient-file');
await go('#/booking');
await shot('08-booking');
await go('#/doctors');
await shot('09-doctors');
await go('#/team');
await shot('10-team');
await go('#/settings');
await shot('11-settings');
await go('#/settings-hours');
await shot('12-hours');
await go('#/revenue');
await shot('13-revenue');

await go('#/patients');
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('ندى محمود'));
  if (btn) btn.click();
});
await sleep(900);
await shot('14-patient-file-again');

await go('#/booking');
{
  const fields = await page.$$('input');
  if (fields[1]) await fields[1].type('منى عبد الرحمن حسن');
  if (fields[2]) await fields[2].type('01223456789');
  await sleep(300);
}
await clickText('تأكيد الحجز وإصدار الكارت');
await sleep(1500);
await shot('15-pass');

// patient side
await page.evaluate(() => document.querySelector('button[aria-label="خروج"]')?.click());
await sleep(1200);
{
  const fields = await page.$$('input');
  if (fields[0]) await fields[0].type('01001234567');
  if (fields[1]) await fields[1].type('4821');
}
await clickText('دخول', true);
await sleep(1500);
await shot('16-portal');

await browser.close();
console.log('done');
