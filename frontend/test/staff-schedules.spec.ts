import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const password = process.env.IOANA_SEED_PASSWORD;
const exceptionDates = ['2098-08-03', '2098-08-04'];
const blockDate = '2098-08-05';
async function login(page: import('@playwright/test').Page) {
  test.skip(!password, 'Requires the local Admin seed account.');
  await page.goto('/staff/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('E-mail').fill('ioana@admin.com');
  await page.getByLabel('Parolă').fill(password!);
  await page.getByRole('button', { name: 'Autentifică-te' }).click();
  await expect(page).toHaveURL(/\/staff\/(receptie|agenda)$/);
}

test('Admin views weekly schedule and manages date exceptions', async ({ page, baseURL }) => {
  await login(page);
  await page.goto('/staff/program-personal', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Program personal' })).toBeVisible();
  await expect(page.getByRole('table', { name: /Program săptămânal/ })).toBeVisible();
  await expect(page.getByText('09:00–19:00').first()).toBeVisible();
  const screenshotDir = process.env.STAFF_SCHEDULE_SCREENSHOT_DIR;
  if (screenshotDir) {
    mkdirSync(screenshotDir, { recursive: true });
    await page.screenshot({ path: join(screenshotDir, 'DS-adm-staff.light.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod întunecat/ }).click();
    await page.screenshot({ path: join(screenshotDir, 'DS-adm-staff.dark.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(screenshotDir, 'DS-adm-staff.dark.mobile.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod luminos/ }).click();
    await page.screenshot({ path: join(screenshotDir, 'DS-adm-staff.light.mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  await page.getByLabel('Specialistă').selectOption({ label: 'Ana' });
  await page.getByLabel('De la').fill(exceptionDates[0]);
  await page.getByLabel('Până la').fill(exceptionDates[1]);
  await page.getByLabel('Motiv').fill('Concediu e2e');
  await page.getByRole('button', { name: 'Salvează excepția' }).click();
  await expect(page.getByRole('status')).toContainText('Excepția a fost salvată pentru 2 zile');
  await expect(page.getByText(exceptionDates[0], { exact: true })).toBeVisible();
  const people = await page.request.get('/api/staff/schedules');
  for (const person of (await people.json()).specialists as Array<{ id: string }>) {
    for (const date of exceptionDates) await page.request.delete(`/api/staff/schedules/exceptions/${person.id}/${date}`, { headers: { Origin: baseURL! } });
  }
});

test('Reception creates and removes a manual time block', async ({ page, baseURL }) => {
  await login(page);
  await page.goto('/staff/receptie', { waitUntil: 'domcontentloaded' });
  const screenshotDir = process.env.STAFF_SCHEDULE_SCREENSHOT_DIR;
  if (screenshotDir) {
    mkdirSync(screenshotDir, { recursive: true });
    await page.getByRole('heading', { name: 'Calendar Recepție' }).waitFor();
    await page.screenshot({ path: join(screenshotDir, 'DS-adm-calendar.light.png') });
    await page.getByRole('button', { name: /Mod întunecat/ }).click();
    await page.screenshot({ path: join(screenshotDir, 'DS-adm-calendar.dark.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(screenshotDir, 'DS-adm-calendar.dark.mobile.png') });
    await page.getByRole('button', { name: /Mod luminos/ }).click();
    await page.screenshot({ path: join(screenshotDir, 'DS-adm-calendar.light.mobile.png') });
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  await page.getByLabel('Data calendarului').fill(blockDate);
  await page.getByRole('button', { name: 'Blochează interval' }).click();
  await page.getByLabel('Specialistă pentru blocare').selectOption({ label: 'Ana' });
  await page.getByLabel('Data', { exact: true }).fill(blockDate);
  await page.getByLabel('Ora de început a blocării').fill('10:00');
  await page.getByLabel('Ora de sfârșit a blocării').fill('11:00');
  await page.getByLabel('Motiv', { exact: true }).fill('Blocare e2e');
  await page.getByRole('button', { name: 'Blochează interval', exact: true }).last().click();
  await expect(page.getByText('Intervalul a fost blocat.')).toBeVisible();
  await expect(page.getByText('Blocare e2e')).toBeVisible();
  const result = await page.request.get(`/api/staff/schedules/time-blocks?fromDate=${blockDate}&toDate=${blockDate}`);
  const blocks = (await result.json()).timeBlocks as Array<{ id: string; reason: string }>;
  const created = blocks.find(item => item.reason === 'Blocare e2e');
  expect(created).toBeDefined();
  await page.request.delete(`/api/staff/schedules/time-blocks/${created!.id}`, { headers: { Origin: baseURL! } });
});

test('keeps the selected-date label clear of the date input on mobile', async ({ page }) => {
  await login(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/staff/receptie', { waitUntil: 'domcontentloaded' });
  const dateInput = page.getByLabel('Data calendarului');
  const dateNavigation = page.locator('.staff-date-navigation');
  const selectedDate = dateNavigation.getByRole('status');
  await expect(selectedDate).toBeVisible();
  await expect(dateNavigation).toHaveCSS('flex-wrap', 'wrap');
  const inputBox = await dateInput.boundingBox();
  const labelBox = await selectedDate.boundingBox();
  expect(inputBox).not.toBeNull();
  expect(labelBox).not.toBeNull();
  expect(labelBox!.y).toBeGreaterThanOrEqual(inputBox!.y + inputBox!.height);
});
