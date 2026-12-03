import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const screenshots = process.env.NAVIGATION_SCREENSHOT_DIR;

async function checkToolbarThemes(page: Page, screen?: string) {
  const toolbar = page.locator('.public-toolbar');
  const toggle = toolbar.getByRole('button', { name: /Mod (întunecat|luminos)/ });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark']) {
      if (await page.locator('html').getAttribute('data-theme') !== theme) await toggle.click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (screenshots && screen) {
        mkdirSync(screenshots, { recursive: true });
        await toolbar.screenshot({ path: join(screenshots,
          `DS-comp-history-nav.${screen}.${theme}${width === 390 ? '.mobile' : ''}.png`) });
      }
    }
  }
}

test('defaults to light in a dark browser and remembers manual theme choices', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');

  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate(() => localStorage.getItem('beauty-theme'))).toBeNull();

  await page.getByRole('button', { name: /Mod întunecat/ }).click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  const newTab = await page.context().newPage();
  await newTab.goto('/staff/login');
  await expect(newTab.locator('html')).toHaveAttribute('data-theme', 'dark');

  await newTab.getByRole('button', { name: /Mod luminos/ }).click();
  await newTab.reload();
  await expect(newTab.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await newTab.evaluate(() => localStorage.getItem('beauty-theme'))).toBe('light');
});

test('moves backward and forward between booking and client access using the toolbar', async ({ page }) => {
  await page.route('**/api/client/account', route => route.fulfill({ status: 401, json: {} }));
  await page.goto('/');

  await page.getByRole('link', { name: 'Contul meu / Autentificare' }).click();
  await expect(page.getByRole('heading', { name: 'Acces client' })).toBeVisible();
  const back = page.getByRole('button', { name: 'Înapoi', exact: true });
  await page.keyboard.press('Tab');
  await expect(back).toBeFocused();
  await back.press('Enter');
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('button', { name: 'Înainte', exact: true }).click();
  await expect(page).toHaveURL(/\/cont$/);
  await expect(page.getByRole('heading', { name: 'Acces client' })).toBeVisible();
});

for (const path of ['/', '/login', '/cont', '/staff/login']) {
  test(`shows the shared toolbar on ${path} in both themes`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.route('**/api/client/account', route => route.fulfill({ status: 401, json: {} }));
    await page.goto(path);
    if (path === '/login' || path === '/cont') {
      await expect(page.getByRole('heading', { name: 'Acces client' })).toBeVisible();
    }
    const toolbar = page.locator('.public-toolbar');
    await expect(toolbar.getByRole('button', { name: 'Înapoi', exact: true })).toBeVisible();
    await expect(toolbar.getByRole('button', { name: 'Înainte', exact: true })).toBeVisible();
    const booking = toolbar.getByRole('link', { name: '← Pagina de programare', exact: true });
    if (path === '/') await expect(booking).toHaveCount(0);
    else await expect(booking).toHaveAttribute('href', '/');

    await checkToolbarThemes(page, path === '/login' ? undefined : path === '/' ? 'public' : path.slice(1).replace('/', '-'));
    if (path !== '/') {
      await booking.click();
      await expect(page).toHaveURL(/\/$/);
    }
  });
}

test('navigates between booking and the staff panel and offers booking after logout', async ({ page }) => {
  const staff = { id: 'specialist-test', firstName: 'Specialistă', role: 'SPECIALIST' };
  let signedIn = false;
  await page.route('**/api/staff/login', route => {
    signedIn = true;
    return route.fulfill({ json: {} });
  });
  await page.route('**/api/staff/session', route => route.fulfill(signedIn
    ? { json: staff } : { status: 401, json: {} }));
  await page.route('**/api/staff/appointments?**', route => route.fulfill({
    json: { specialists: [], appointments: [], fullDays: [], timeBlocks: [] },
  }));
  await page.route('**/api/staff/logout', route => {
    signedIn = false;
    return route.fulfill({ json: {} });
  });
  const appDocument = await page.request.get('/');
  await page.route('**/staff/agenda', route => route.fulfill(signedIn
    ? { response: appDocument } : { status: 303, headers: { location: '/staff/login' } }));

  await page.goto('/');
  await page.goto('/staff/login');
  await page.getByLabel('E-mail').fill('specialist@example.test');
  await page.getByLabel('Parolă').fill('parola-de-test');
  await page.getByRole('button', { name: 'Autentifică-te' }).click();
  await expect(page.getByRole('heading', { name: 'Programările mele' })).toBeVisible();

  const booking = page.getByRole('link', { name: '← Pagina de programare', exact: true });
  await expect(booking).toHaveAttribute('href', '/');
  await checkToolbarThemes(page, 'staff-panel');
  await page.getByRole('button', { name: 'Înapoi', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('button', { name: 'Înainte', exact: true }).click();
  await expect(page).toHaveURL(/\/staff\/agenda$/);
  await expect(booking).toBeVisible();
  await booking.click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('button', { name: 'Înapoi', exact: true }).click();
  await expect(page).toHaveURL(/\/staff\/agenda$/);

  await page.getByRole('button', { name: 'Deconectare' }).click();
  await expect(page).toHaveURL(/\/staff\/login$/);
  await booking.click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/staff/agenda');
  await expect(page).toHaveURL(/\/staff\/login$/);
});
