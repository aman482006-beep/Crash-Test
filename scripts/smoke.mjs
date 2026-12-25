import { chromium } from 'playwright';

const errors = [];
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--disable-dev-shm-usage']
});
try {
  const page = await browser.newPage({ viewport: { width: 1365, height: 860 } });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if(message.type()==='error')errors.push('console: '+message.text()); });
  await page.goto('http://127.0.0.1:4173/?platform_id=mock', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('#game[data-ready="true"]', { timeout: 30000 });

  const carCount = await page.locator('[data-car]').count();
  const arenaCount = await page.locator('[data-arena]').count();
  if (carCount !== 7) throw new Error('Expected 7 selectable vehicles; found ' + carCount);
  if (arenaCount !== 6) throw new Error('Expected 6 selectable arenas; found ' + arenaCount);
  const bridgeReady = await page.locator('#game').getAttribute('data-bridge-ready');
  if (bridgeReady !== 'true') { const bridgeError=await page.locator('#game').getAttribute('data-bridge-error'); throw new Error('Playgama Bridge did not initialize in mock mode: '+bridgeError); }
  await page.locator('.pg-loader-overlay').waitFor({ state: 'hidden', timeout: 15000 });
  if (await page.locator('.mobile-steer').isVisible()) throw new Error('Touch steering is visible on a desktop device.');
  await page.locator('#start').click();
  for (let i=0;i<carCount;i++) { await page.locator('[data-car="'+i+'"]').click(); if(!(await page.locator('[data-car="'+i+'"]').getAttribute('class'))?.includes('active')) throw new Error('Vehicle selection failed for index '+i); }
  for (let i=0;i<arenaCount;i++) { await page.locator('[data-arena="'+i+'"]').click(); if(!(await page.locator('[data-arena="'+i+'"]').getAttribute('class'))?.includes('active')) throw new Error('Arena selection failed for index '+i); }
  await page.locator('[data-car="5"]').click();
  await page.locator('[data-arena="2"]').click();
  await page.locator('#power').fill('100');
  await page.locator('#launch').click();
  await page.waitForTimeout(6500);

  const resultVisible = await page.locator('#result').evaluate(el => el.classList.contains('show'));
  await page.screenshot({ path: 'smoke-test.png', fullPage: false });
  const resultCopy = await page.locator('#result-copy').innerText();
  if (resultVisible && /^0 objects moved/.test(resultCopy)) {
    const debug = await page.locator('#game').evaluate(el => ({ z: el.dataset.carZ, speed: el.dataset.carSpeed, approach: el.dataset.lastApproach, kickCount: el.dataset.targetKickCount, destroyed: el.dataset.destroyed }));
    throw new Error('Crash animation completed but no destructible objects moved: ' + resultCopy + ' Telemetry: ' + JSON.stringify(debug));
  }
  if (!resultVisible) {
    const debug = await page.locator('#game').evaluate(el => ({ launched: el.dataset.launched, x: el.dataset.carX, y: el.dataset.carY, z: el.dataset.carZ, speed: el.dataset.carSpeed, approach: el.dataset.lastApproach, elapsed: el.dataset.elapsed, wallElapsed: el.dataset.wallElapsed, impact: el.dataset.impactHandled, result: el.dataset.resultShown, destroyed: el.dataset.destroyed }));
    throw new Error('Crash test did not reach the results state. Runtime telemetry: ' + JSON.stringify(debug));
  }
  if (errors.length) throw new Error('Browser runtime errors: ' + errors.join(' | '));
  console.log('SMOKE TEST PASSED: Web app loaded, 7 vehicles and 6 arenas rendered, selection and launch worked, results displayed.');
} finally {
  await browser.close();
}
