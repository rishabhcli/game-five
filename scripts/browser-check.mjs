// Optional end-to-end test. Start npm run dev, then run with Playwright installed.
import assert from 'node:assert/strict';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = process.argv[2] ?? 'http://localhost:4173';
assert.ok(['127.0.0.1','localhost','game-five-draft.netlify.app'].includes(new URL(origin).hostname));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);
  await page.locator('#compare').waitFor({timeout:10000});
  await page.evaluate(()=>document.fonts.ready);
  for (const width of [1440,1180,820,390,320]) {
    await page.setViewportSize({width,height:720});
    const fits = async () => {
      const extra = await page.evaluate(()=>{
        const root = document.documentElement;
        const dialog = document.querySelector('dialog[open]');
        return Math.max(root.scrollWidth-root.clientWidth,dialog ? dialog.scrollWidth-dialog.clientWidth : 0);
      });
      assert.ok(extra<=1,`${width}px: overflow ${extra}px`);
    };
    await fits();
    assert.ok((await page.locator('#reveal').boundingBox()).y < 540);
    await page.locator('.method-link').click();
    assert.match(await page.locator('#method').innerText(), /Before the first ban/);
    await fits(); await page.keyboard.press('Escape');
    await page.locator('.trade .link').click();
    assert.match(await page.locator('#evidence').innerText(), /Canna on Ambessa/);
    await fits(); await page.keyboard.press('Escape');
    if (width<=820) {
      await page.locator('.jump').getByText('Bans').click();
      assert.ok((await page.locator('section.bans').boundingBox()).y < 720);
      await page.locator('.jump').getByText('Overview').click();
      await page.locator('#toggle-setup').click(); await fits(); await page.locator('#toggle-setup').click();
    }
    console.log(width, 'OK');
  }
  await page.locator('#reveal').click();
  assert.match(await page.locator('#decision').innerText(), /4 of 5/);
  await page.locator('#rewind').click();
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
