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
    assert.match(await page.locator('#freshness').textContent(),/Last match .*Source checked/);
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
    if (width === 1440) {
      await page.route('**/data/ban-check.json*',r=>r.fulfill({json:{board:{}}}));
      await page.locator('#open-study').click();
      await page.getByText('Retry comparison').waitFor({timeout:5000});
      await page.unroute('**/data/ban-check.json*');
      await page.getByText('Retry comparison').click();
    } else await page.locator('#open-study').click();
    const study = page.locator('#ban-test');
    await study.locator('#study-result').waitFor({timeout:8000});
    assert.match(await study.innerText(),/650 team views in 343 series/);
    assert.match(await study.innerText(),/191 .29.4%.*221 .34.0%/);
    assert.match(await study.innerText(),/-4.62 percentage points/);
    await fits(); await study.locator('summary').click();
    assert.match(await study.innerText(),/90 versus -9/);
    await study.locator('#study-depth').selectOption('games 3-5');
    assert.match(await study.innerText(),/156 team views in 105 series/);
    await fits(); await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'open-study');
    await page.locator('#compare-open').click();
    const compare = page.locator('#ban-compare');
    assert.equal(await page.locator('#option-0').inputValue(),'Ambessa');
    assert.equal(await page.locator('#option-1').inputValue(),'Nocturne');
    assert.match(await compare.innerText(),/Most contested/);
    assert.match(await compare.innerText(),/K'Sante 13%/);
    assert.match(await compare.innerText(),/-0.14/);
    assert.match(await compare.innerText(),/K'Sante leads for both players if Ambessa is banned. Karmine Corp has first pick/);
    assert.equal(await page.locator('#option-1 option[value=Ambessa]').isDisabled(),true);
    await fits();
    await page.locator('#option-1').selectOption('Pantheon');
    assert.match(await compare.innerText(),/Skarner 17%/);
    await fits();
    await compare.locator('.study-link').click(); await page.locator('#study-result').waitFor();
    await page.keyboard.press('Escape'); assert.ok(await compare.isVisible());
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'compare-open');
    assert.equal(await page.locator('#ban-result').count(),0);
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
  await page.locator('#compare-open').click();
  await page.locator('#pin-pair').click();
  await page.locator('#pool-us').click();
  const sheet = () => page.evaluate(()=>{ window.dispatchEvent(new Event('beforeprint')); return document.querySelector('#sheet').textContent; });
  assert.match(await sheet(), /Nocturne: 7% \/ 12%/);
  await page.locator('#pool-them').click();
  await page.locator('#reveal').click();
  assert.match(await page.locator('#ban-result').innerText(),/Karmine Corp picked Ambessa.*Karmine Corp banned Nocturne/);
  assert.doesNotMatch(await sheet(),/Compare bans/);
  assert.match(await page.locator('#decision').innerText(), /4 of 5/);
  await page.locator('#rewind').click();
  await page.setViewportSize({width:1280,height:720});
  const focusIs = async id => assert.equal(await page.evaluate(()=>document.activeElement.id),id);
  await page.locator('#skip').focus(); await page.keyboard.press('Enter'); await focusIs('bans');
  await page.locator('#pool-them').focus(); await page.keyboard.press('ArrowRight'); await focusIs('pool-us');
  await page.keyboard.press('Home'); await focusIs('pool-them');
  await page.locator('#step').focus(); await page.keyboard.press('ArrowRight'); await focusIs('step');
  assert.match(page.url(),/step=1$/); await page.keyboard.press('ArrowLeft');
  await page.locator('#tab-replay').focus(); await page.keyboard.press('End'); await focusIs('tab-plan');
  await page.keyboard.press('Home'); await focusIs('tab-replay');
  await page.locator('.trade .link').click(); await page.keyboard.press('Escape');
  assert.equal(await page.locator('.trade .link').evaluate(el=>el===document.activeElement),true);
  console.log('Tab keys, slider, skip link, dialog focus OK');
  const assertBoard = async () => {
    assert.equal(new URL(page.url()).origin,new URL(origin).origin);
    assert.equal(await page.title(),'Game Five: fearless draft planner');
    assert.match(await page.locator('#decision').innerText(),/Cloud9/);
  };
  const enter = async text => {
    await assertBoard(); await page.locator('#entry').fill(text);
    await assertBoard(); await page.locator('#entry').press('Enter');
  };
  await page.setViewportSize({width:1280,height:720});
  await page.locator('#tab-plan').click();
  await enter('!!!'); assert.match(await page.locator('#entry-note').innerText(),/Enter/);
  await enter('A'); assert.match(await page.locator('#entry-note').innerText(),/more letters/);
  await enter('Ahri'); await enter('Ahri');
  assert.match(await page.locator('#entry-note').innerText(),/already/);
  await page.locator('#tab-replay').click(); assert.match(page.url(),/game=5&step=0/);
  await page.locator('#tab-plan').click(); assert.match(await page.locator('.open').innerText(),/Ahri/);
  let firstPick;
  for (let i=1; i<20; i++) {
    if (await page.getByText('No ban',{exact:true}).count()) await page.getByText('No ban',{exact:true}).click();
    else {
      const name=await page.locator('#legal option').first().getAttribute('value');
      firstPick ??= name; await enter(name);
    }
    if (i < 19) assert.equal(await page.locator('#win-us').count(),0);
  }
  await page.locator('#win-us').click(); await enter(firstPick);
  assert.match(await page.locator('#entry-note').innerText(),/used in game 1/);
  console.log('20 actions, illegal repeats, mode restoration OK');
  const url = new URL(origin); url.hash='game=oops&step=-3';
  await page.route('**/data/backtest.json*', route => route.fulfill({status:503,body:'offline'}));
  await page.goto(url.href); await page.reload();
  await page.locator('#compare').waitFor({timeout:8000});
  await page.locator('.method-link').click(); assert.match(await page.locator('#method').innerText(),/unavailable/);
  await page.unroute('**/data/backtest.json*'); await page.getByText('Retry results').click();
  await page.getByText('Before the first ban',{exact:true}).waitFor({timeout:8000});
  await page.route('**/data/games.json*',route=>route.fulfill({json:{dict:[],games:[]}}));
  await page.reload(); await page.getByText('Retry draft').waitFor({timeout:8000});
  await page.unroute('**/data/games.json*'); await page.getByText('Retry draft').click();
  await page.locator('#compare').waitFor({timeout:8000});
  assert.match(page.url(),/game=5&step=0/);
  console.log('Report retry, empty data and invalid link recovery OK');
  await page.locator('#setting-Our-team').selectOption('BRION');
  assert.match(await page.locator('#decision').innerText(),/BRION vs DRX/);
  await page.reload(); await page.locator('#compare').waitFor({timeout:8000});
  assert.equal(await page.locator('#setting-Our-team').inputValue(),'BRION');
  await page.locator('#tab-plan').click();
  assert.notEqual(await page.locator('#setting-Our-team').inputValue(),'BRION');
  await page.locator('#tab-replay').click();
  assert.equal(await page.locator('#setting-Our-team').inputValue(),'BRION');
  console.log('Historical-only team replay, reload and return OK');
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
