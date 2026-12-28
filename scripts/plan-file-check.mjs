// Optional browser test for Save file and Open file. Start npm run dev, then run with Playwright installed.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = process.argv[2] ?? 'http://localhost:4173';
const folder = await fs.mkdtemp(path.join(os.tmpdir(),'game-five-'));
const browser = await chromium.launch();
const errors = [];
const open = async width => {
  const page = await (await browser.newContext({viewport:{width,height:800},acceptDownloads:true})).newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin); await page.locator('#compare-open').waitFor({timeout:15000});
  await page.locator('#tab-plan').click(); await showSettings(page);
  return page;
};
// Phones fold the settings away. Open them the way a coach would.
const showSettings = async page => {
  const toggle = page.locator('#toggle-setup');
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  await page.locator('#save-plan-file').waitFor({timeout:5000});
};
const enter = async (page,name) => { await page.locator('#entry').fill(name); await page.locator('#entry').press('Enter'); };
const board = page => page.locator('.open').innerText();
const choose = async (page,name,text) => {
  const file = path.join(folder,name); await fs.writeFile(file,text);
  await page.locator('#plan-file-input').setInputFiles(file);
};
try {
  const analyst = await open(1440);
  await analyst.locator('#setting-Our-team').selectOption({label:'Cloud9'});
  await enter(analyst,'Ahri'); await enter(analyst,'Rumble'); await enter(analyst,'Ambessa');
  const [download] = await Promise.all([analyst.waitForEvent('download'),analyst.locator('#save-plan-file').click()]);
  assert.match(download.suggestedFilename(),/^game-five-cloud9-vs-[a-z0-9-]+-g1\.json$/);
  const text = await fs.readFile(await download.path(),'utf8');

  for (const width of [1440,390,320]) {
    const coach = await open(width);
    const extra = await coach.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    assert.ok(extra<=1,`${width}px: overflow ${extra}px`);
    await choose(coach,'plan.json',text);
    await coach.waitForFunction(()=>document.querySelector('.open').innerText.includes('Ahri'),null,{timeout:5000});
    assert.match(await board(coach),/Ahri[\s\S]*Rumble|Rumble[\s\S]*Ahri/);
    assert.equal(await coach.locator('#setting-Our-team').inputValue(),'Cloud9');
    assert.equal(await coach.evaluate(()=>document.activeElement.id),'entry');
    // A different plan is only replaced after a yes.
    await enter(coach,'Viego'); const before = await board(coach);
    await choose(coach,'plan.json',text); await coach.locator('#keep-plan').click();
    assert.equal(await board(coach),before);
    // Bad files leave the board alone and say why.
    const broken = JSON.parse(text); broken.rounds[0].actions[1] = broken.rounds[0].actions[0];
    const stranger = {...JSON.parse(text),them:'Unknown Club'};
    for (const [body,message] of [['hello',/not a Game Five plan/],[JSON.stringify(stranger),/no recent games for Unknown Club/],[JSON.stringify(broken),/breaks the draft rules/]]) {
      await choose(coach,'bad.json',body);
      await coach.waitForFunction(source=>new RegExp(source).test(document.querySelector('#plan-file-error').textContent),message.source,{timeout:5000});
      assert.match(await coach.locator('#status').textContent(),message);
      assert.equal(await board(coach),before);
    }
    await choose(coach,'plan.json',text); await coach.locator('#clear-confirm').click();
    assert.doesNotMatch(await board(coach),/Viego/);
    assert.equal(await coach.locator('#plan-file-error').innerText(),'');
    await coach.reload(); await coach.locator('#entry').waitFor({timeout:15000});
    assert.match(await board(coach),/Ambessa/);
    if (process.env.SHOTS) await coach.screenshot({path:path.join(process.env.SHOTS,`plan-${width}.jpg`)});
    console.log(width,'OK');
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await fs.rm(folder,{recursive:true}); }
