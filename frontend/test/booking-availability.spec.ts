import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const date = '2026-12-02';
const serviceId = '11111111-1111-4111-8111-111111111111';
const specialistId = '22222222-2222-4222-8222-222222222222';

function day(overrides: object = {}) {
  return {
    date, status: 'available', isFullDay: false,
    morning: { total: 1, free: 1 }, afternoon: { total: 0, free: 0 },
    choices: [{ utcMs: Date.parse(`${date}T07:00:00Z`), localIso: `${date}T09:00:00+02:00`, available: true }],
    schedule: { source: 'weekly', isWorking: true, isReduced: false, startTime: '09:00', endTime: '19:00', reason: null },
    timeBlocks: [], ...overrides,
  };
}

async function openBooking(page: import('@playwright/test').Page, availabilityDay: object) {
  await page.clock.setFixedTime(new Date(`${date}T07:00:00Z`));
  await page.route('**/api/services', route => route.fulfill({ json: {
    services: [{ id: serviceId, name: 'Pensat simplu', description: null, category: 'BROWS', priceRon: '50.00', totalDurationMinutes: 20 }],
    specialists: [{ id: specialistId, firstName: 'Ioana', category: 'BROWS' }],
  } }));
  await page.route('**/api/client/account', route => route.fulfill({ status: 401, json: {} }));
  await page.route('**/api/availability/changes?**', route => route.fulfill({
    contentType: 'text/event-stream', body: 'event: ready\ndata: ready\n\n',
  }));
  await page.route('**/api/availability/days?**', route => route.fulfill({ json: { days: [availabilityDay] } }));
  await page.goto('/');
  await expect(page.getByRole('group', { name: 'Ziua programării' }).getByRole('button')).toBeVisible();
}

test('offers Waitlist for a full working day with no remaining future slots', async ({ page }) => {
  await openBooking(page, day({ status: 'full', morning: { total: 0, free: 0 }, afternoon: { total: 0, free: 0 }, choices: [] }));

  await expect(page.getByText('Complet Ocupat', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Intră pe lista de așteptare' })).toBeVisible();
  await expect(page.getByText('Te poți înscrie pe lista de așteptare.')).toBeVisible();
});

test('does not offer day-level Waitlist while any slot is still available', async ({ page }) => {
  await openBooking(page, day({ morning: { total: 4, free: 0 }, afternoon: { total: 4, free: 1 },
    choices: [{ utcMs: Date.parse(`${date}T15:00:00Z`), localIso: `${date}T17:00:00+02:00`, available: true }] }));

  await expect(page.getByRole('region', { name: 'Intră pe lista de așteptare' })).toHaveCount(0);
});

test('shows an admin closure reason and hides Waitlist on a non-working day', async ({ page }) => {
  await openBooking(page, day({ status: 'closed', morning: { total: 0, free: 0 }, afternoon: { total: 0, free: 0 }, choices: [],
    schedule: { source: 'override', isWorking: false, startTime: null, endTime: null, reason: 'Concediu' } }));

  await expect(page.getByText('Indisponibil · Concediu', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Concediu', { exact: true }).last()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Intră pe lista de așteptare' })).toHaveCount(0);
});

test('shows reduced hours and manually blocked intervals on the selected date', async ({ page }) => {
  await openBooking(page, day({
    schedule: { source: 'override', isWorking: true, isReduced: true, startTime: '09:00', endTime: '13:00', reason: 'Ședință internă' },
    timeBlocks: [{ startTime: '10:00', endTime: '11:00', reason: 'Pauză tehnică' }],
  }));

  await expect(page.getByText('Program redus: 09:00 – 13:00 · Ședință internă', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Interval blocat: 10:00 – 11:00 · Pauză tehnică', { exact: true }).first()).toBeVisible();
  const screenshots = process.env.AVAILABILITY_SCREENSHOT_DIR;
  if (screenshots) {
    mkdirSync(screenshots, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.screenshot({ path: join(screenshots, 'DS-pub-booking.schedule.light.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod întunecat/ }).click();
    await page.screenshot({ path: join(screenshots, 'DS-pub-booking.schedule.dark.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(screenshots, 'DS-pub-booking.schedule.dark.mobile.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod luminos/ }).click();
    await page.screenshot({ path: join(screenshots, 'DS-pub-booking.schedule.light.mobile.png'), fullPage: true });
  }
});
