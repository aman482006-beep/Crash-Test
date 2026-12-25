import { chromium } from 'playwright';

const errors = [];
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--disable-dev-shm-usage']
});
try {
  const page = await browser.newPage({ viewport: { width: 1365, height: 860 } });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('#game[data-ready="true"]', { timeout: 30000 });

  const carCount = await page.locator('[data-car]').count();
  const arenaCount = await page.locator('[data-arena]').count();
  if (carCount !== 7) throw new Error('Expected 7 selectable vehicles; found ' + carCount);
  if (arenaCount !== 6) throw new Error('Expected 6 selectable arenas; found ' + arenaCount);

  await page.locator('#start').click();
  await page.locator('[data-car="5"]').click();
  await page.locator('[data-arena="2"]').click();
  await page.locator('#power').fill('100');
  await page.locator('#launch').click();
  await page.waitForTimeout(6500);

  const resultVisible = await page.locator('#result').evaluate(el => el.classList.contains('show'));
  await page.screenshot({ path: 'smoke-test.png', fullPage: false });
  const resultCopy = await page.locator('#result-copy').innerText();
  if (resultVisible && /^0 objects moved/.test(resultCopy)) throw new Error('Crash animation completed but no destructible objects moved: ' + resultCopy);
  if (!resultVisible) {
    const debug = await page.locator('#game').evaluate(el => ({ launched: el.dataset.launched, x: el.dataset.carX, y: el.dataset.carY, z: el.dataset.carZ, speed: el.dataset.carSpeed, approach: el.dataset.lastApproach, elapsed: el.dataset.elapsed, wallElapsed: el.dataset.wallElapsed, impact: el.dataset.impactHandled, result: el.dataset.resultShown, destroyed: el.dataset.destroyed }));
    throw new Error('Crash test did not reach the results state. Runtime telemetry: ' + JSON.stringify(debug));
  }
  if (errors.length) throw new Error('Browser runtime errors: ' + errors.join(' | '));
  console.log('SMOKE TEST PASSED: Web app loaded, 7 vehicles and 6 arenas rendered, selection and launch worked, results displayed.');
} finally {
  await browser.close();
}
