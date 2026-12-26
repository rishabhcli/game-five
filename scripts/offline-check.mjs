import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url=pathToFileURL(process.argv[2] ?? 'Game Five.html').href;
const browser=await chromium.launch({headless:true});
try {
  const context=await browser.newContext({offline:true});
  const page=await context.newPage();
  const errors=[], remote=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith(url) && !r.url().startsWith('data:')) remote.push(r.url())});
  await page.goto(url); await page.locator('#compare-open').waitFor({timeout:5000});
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.evaluate(()=>document.fonts.check('500 16px Plex')),true);
  const guard=async()=>{
    assert.equal(page.url().split('#')[0],url);
    assert.equal(await page.title(),'Game Five: fearless draft planner');
    assert.match(await page.locator('#decision').innerText(),/Cloud9/);
  };
  for(const width of [1280,390,320]) {
    await page.setViewportSize({width,height:720});
    await page.locator('.trade .link').click();
    assert.match(await page.locator('.evidence-rates').innerText(),/Canna 20%[\s\S]+Karmine Corp 21%/);
    assert.equal(await page.locator('#evidence tbody tr').count(),10);
    await page.keyboard.press('Escape'); await guard();
    await page.locator('#compare').selectOption('Seraphine');
    assert.match(await page.locator('.ban-context').innerText(),/4 of 4 earlier games.*-0.01 net/);
    await page.locator('#compare-open').click();
    assert.equal(await page.locator('#option-0').inputValue(),'Seraphine');
    assert.doesNotMatch(await page.locator('#pair-values').innerText(),/null/);
    await page.keyboard.press('Escape'); await guard();
    await page.locator('#compare').selectOption('Ambessa');
    await page.locator('#compare-open').click();
    assert.match(await page.locator('#pair-values').innerText(),/K'Sante leads/);
    await page.keyboard.press('Escape');await page.locator('#open-study').click();
    await page.locator('#study-result').waitFor({timeout:5000});
    assert.match(await page.locator('#study-result').innerText(),/650 team views/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.keyboard.press('Escape');
    await page.locator('#reveal').click();assert.match(await page.locator('#decision').innerText(),/4 of 5/);
    await page.locator('#rewind').click();
  }
  await page.locator('#next-step').click(); await page.locator('#try-line').click();
  await guard();await page.locator('#entry').fill('Ambessa');await guard();await page.locator('#entry').press('Enter');
  assert.match(await page.locator('.open').innerText(),/Ambessa/);
  await page.locator('#leave-line').click(); await page.locator('#tab-plan').click();
  await guard();await page.locator('#entry').fill('Ahri');await guard();await page.locator('#entry').press('Enter');
  const storage=await page.locator('#tab-status').innerText();
  if (storage.includes('Saved')) {
    await page.reload(); await page.locator('#entry').waitFor({timeout:5000});
    assert.match(await page.locator('.open').innerText(),/Ahri/);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
  console.log('Offline: zero external requests, fonts, paired study, reveal, rehearsal and plan OK.',storage);
} finally { await browser.close(); }
