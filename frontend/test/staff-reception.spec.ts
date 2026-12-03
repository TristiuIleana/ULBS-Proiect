import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Appointment, StaffSpecialist } from '../src/staff-api';

const ioanaPassword = process.env.IOANA_SEED_PASSWORD;
const anaPassword = process.env.ANA_SEED_PASSWORD;
const screenshots = process.env.STAFF_SCREENSHOT_DIR;
const icalScreenshots = process.env.ICAL_SCREENSHOT_DIR;

function isolatedSql(databaseUrl: string, sql: string) {
  const database = new URL(databaseUrl);
  const container = process.env.BOOKING_E2E_POSTGRES_CONTAINER;
  const user = decodeURIComponent(database.username);
  const name = decodeURIComponent(database.pathname.slice(1));
  return execFileSync(container ? 'docker' : 'psql', container
    ? ['exec', '-i', container, 'psql', '-XAt', '-U', user, '-d', name, '-v', 'ON_ERROR_STOP=1']
    : ['-XAt', '-v', 'ON_ERROR_STOP=1'], {
    env: { ...process.env, ...(!container ? { PGHOST: database.hostname, PGPORT: database.port || '5432',
      PGDATABASE: name, PGUSER: user, PGPASSWORD: decodeURIComponent(database.password) } : {}) },
    input: sql, encoding: 'utf8',
  }).trim();
}

test('protects a direct request for an internal document', async ({ request }) => {
  const response = await request.get('/staff/receptie', { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(response.headers().location).toBe('/staff/login');
});

test('lays out overlapping reception visits in the weekly grid', async ({ page }) => {
  const ioana: StaffSpecialist = { id: 'brows', firstName: 'Ioana', specialistCategory: 'BROWS' };
  const ana: StaffSpecialist = { id: 'makeup', firstName: 'Ana', specialistCategory: 'MAKEUP' };
  const longService = 'Laminare completă a sprâncenelor cu stilizare și întreținere';
  const visit = (id: string, start: string, end: string, name: string, status: Appointment['status']): Appointment => ({
    id, specialistId: ioana.id, specialist: ioana, serviceId: id, service: { name }, status,
    startTime: `2026-12-01T${start}:00+02:00`, endTime: `2026-12-01T${end}:00+02:00`,
    contact: { firstName: 'Clientă', lastName: 'Exemplu', phone: null, email: null },
    canMarkNoShow: false, exportUntil: null, notes: null, stages: [],
  });
  const appointments = [
    visit('lamination', '09:00', '10:30', longService, 'COMPLETED'),
    visit('styling', '09:15', '09:35', 'Pensat simplu', 'COMPLETED'),
    visit('cancelled', '09:15', '09:45', 'Programare anulată', 'CANCELLED'),
    { ...visit('makeup', '09:00', '10:00', 'Make-up ocazie', 'CANCELLED'), specialistId: ana.id, specialist: ana },
  ];
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.clock.setFixedTime(new Date('2026-12-01T11:00:00Z'));
  await page.route('**/api/staff/reception/appointments?**', route => {
    const specialistId = new URL(route.request().url()).searchParams.get('specialistId');
    return route.fulfill({ json: {
      specialists: [ioana, ana].filter(person => !specialistId || person.id === specialistId),
      appointments: appointments.filter(row => !specialistId || row.specialistId === specialistId),
      fullDays: [], timeBlocks: [],
    } });
  });
  if (ioanaPassword) {
    await page.goto('/staff/login');
    await page.getByLabel('E-mail').fill('ioana@admin.com');
    await page.getByLabel('Parolă').fill(ioanaPassword);
    await page.getByRole('button', { name: 'Autentifică-te' }).click();
  } else {
    // Load the SPA shell with a test session so layout coverage can run without seed credentials.
    const app = await page.request.get('/');
    await page.route('**/staff/receptie', route => route.fulfill({ response: app }));
    await page.route('**/api/staff/session', route => route.fulfill({
      json: { id: ioana.id, firstName: ioana.firstName, role: 'ADMIN' },
    }));
    await page.goto('/staff/receptie');
  }
  await expect(page).toHaveURL(/\/staff\/receptie$/);
  const ioanaLane = page.getByRole('region', { name: 'Agenda Ioana' });
  const anaLane = page.getByRole('region', { name: 'Agenda Ana' });
  await expect(ioanaLane.getByText('Programare anulată')).toBeVisible();
  await page.getByRole('button', { name: 'Săptămână', exact: true }).click();
  await expect(anaLane.getByText('Nicio programare în perioada selectată.')).toBeVisible();
  await expect(ioanaLane.getByText('Programare anulată')).toHaveCount(0);

  const first = ioanaLane.getByRole('button', { name: new RegExp(longService) });
  const second = ioanaLane.getByRole('button', { name: /Pensat simplu/ });
  await expect(first).toHaveAttribute('title', /Laminare completă.*Clientă Exemplu.*Finalizată/);
  await expect(first).not.toContainText('Clientă Exemplu');
  await expect(first.getByText(longService)).toHaveCSS('text-overflow', 'ellipsis');
  await expect(first.getByText(longService)).toHaveCSS('white-space', 'nowrap');
  const firstBox = (await first.boundingBox())!;
  const secondBox = (await second.boundingBox())!;
  expect(secondBox.y).toBeLessThan(firstBox.y + firstBox.height);
  expect(Math.min(firstBox.x + firstBox.width, secondBox.x + secondBox.width))
    .toBeLessThanOrEqual(Math.max(firstBox.x, secondBox.x));
  const ioanaBox = (await ioanaLane.boundingBox())!;
  const anaBox = (await anaLane.boundingBox())!;
  expect(anaBox.x).toBe(ioanaBox.x);
  expect(anaBox.width).toBe(ioanaBox.width);
  expect(anaBox.y).toBeGreaterThanOrEqual(ioanaBox.y + ioanaBox.height);

  await first.focus();
  await page.keyboard.press('Enter');
  const details = page.getByRole('dialog', { name: 'Detalii programare' });
  await expect(details.getByText(longService)).toBeVisible();
  await expect(details.getByText('Clientă Exemplu')).toBeVisible();
  await expect(details.getByText('Finalizată')).toBeVisible();
  await page.keyboard.press('Escape');

  const weeklyScreens = process.env.RECEPTION_WEEK_SCREENSHOT_DIR;
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme === 'light' ? 'light' : 'dark' });
      if (await page.locator('html').getAttribute('data-theme') !== theme) {
        await page.getByRole('button', { name: /Mod luminos|Mod întunecat/ }).click();
      }
      if (weeklyScreens) await page.screenshot({
        path: join(weeklyScreens, `DS-adm-calendar.week.${theme}${width === 390 ? '.mobile' : ''}.png`), fullPage: true,
      });
    }
  }
  await page.getByLabel('Filtru specialistă').selectOption(ana.id);
  await expect(ioanaLane).toHaveCount(0);
  await expect(anaLane.getByText('Nicio programare în perioada selectată.')).toBeVisible();
});

test('downloads a personal agenda with only an unexpired pending visit', async ({ page }) => {
  const databaseUrl = process.env.BOOKING_E2E_DATABASE_URL;
  test.skip(!anaPassword || !databaseUrl, 'Requires the seed account and isolated PostgreSQL.');
  const pendingId = randomUUID();
  const cancelledId = randomUUID();
  const date = '2098-04-25';
  const cancelledDate = '2098-04-26';
  const psql = (sql: string) => isolatedSql(databaseUrl!, sql);
  try {
    psql(`
      INSERT INTO appointments (id, specialist_id, service_id, start_time, end_time, total_price_ron,
        guest_first_name, guest_last_name, guest_phone, guest_email, status)
      SELECT visits.id::uuid, users.id, '00000000-0000-0000-0000-000000000004',
        starts_at::timestamptz, starts_at::timestamptz + interval '75 minutes',
        150, 'Clientă', 'Test export', '0700000000', visits.id || '@example.test', status::"AppointmentStatus"
      FROM (VALUES ('${pendingId}', '${date}T08:00:00Z', 'PENDING_CONFIRMATION'),
        ('${cancelledId}', '${cancelledDate}T08:00:00Z', 'CANCELLED')) AS visits(id, starts_at, status)
      CROSS JOIN users WHERE users.role = 'SPECIALIST' AND users.specialist_category = 'MAKEUP';
    `);
    await page.goto('/staff/login');
    await page.getByLabel('E-mail').fill('ana@admin.com');
    await page.getByLabel('Parolă').fill(anaPassword!);
    await page.getByRole('button', { name: 'Autentifică-te' }).click();
    await expect(page).toHaveURL(/\/staff\/agenda$/);
    await page.getByLabel('Data calendarului').fill(date);
    const download = page.getByRole('link', { name: 'Descarcă .ics' });
    const { readFile } = await import('node:fs/promises');
    for (const view of ['day', 'week']) {
      if (view === 'week') await page.getByRole('button', { name: 'Săptămână', exact: true }).click();
      await expect(download).toHaveAttribute('href', new RegExp(`view=${view}`));
      const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
      expect(file.suggestedFilename()).toMatch(new RegExp(`^beauty-studio-.*-${view}\\.ics$`));
      const calendar = await readFile(await file.path(), 'utf8');
      expect(calendar).toContain('STATUS:TENTATIVE');
      expect(calendar).toContain(pendingId);
      expect(calendar).not.toContain(cancelledId);
    }
    await page.getByRole('button', { name: 'Zi', exact: true }).click();
    const pendingLabel = page.getByText('Programată · în așteptarea confirmării');
    await expect(pendingLabel).toBeVisible();
    const calendarScreens = process.env.AGENDA_PENDING_SCREENSHOT_DIR;
    if (calendarScreens) {
      await page.setViewportSize({ width: 1440, height: 960 });
      await page.screenshot({ path: join(calendarScreens, 'DS-emp-calendar.pending.light.png') });
      await page.getByRole('button', { name: /Mod întunecat/ }).click();
      await page.screenshot({ path: join(calendarScreens, 'DS-emp-calendar.pending.dark.png') });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(pendingLabel).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.getByLabel('Data calendarului').fill(cancelledDate);
    await expect(page.getByText('Anulată', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Descarcă .ics' })).toBeDisabled();
  } finally {
    psql(`DELETE FROM appointments WHERE id IN ('${pendingId}', '${cancelledId}');`);
  }
});

for (const { email, password, route, screen } of [
  { email: 'ioana@admin.com', password: ioanaPassword, route: '/staff/receptie', screen: 'DS-adm-calendar' },
  { email: 'ana@admin.com', password: anaPassword, route: '/staff/agenda', screen: 'DS-emp-calendar' },
]) {
  test(`copies a private calendar subscription URL on ${route}`, async ({ browser, baseURL }) => {
    test.skip(!password, 'Requires a local staff seed account.');
    const context = await browser.newContext({
      baseURL, permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 1280, height: 900 },
    });
    try {
      const page = await context.newPage();
      await page.route('**/api/staff/ical-subscription', route => route.fulfill({
        contentType: 'application/json', body: JSON.stringify({ url: 'https://calendar.example.test/api/calendar/ical/REDACTED.ics' }),
      }));
      await page.goto('/staff/login');
      await page.getByLabel('E-mail').fill(email);
      await page.getByLabel('Parolă').fill(password!);
      await page.getByRole('button', { name: 'Autentifică-te' }).click();
      await expect(page).toHaveURL(new RegExp(route + '$'));
      await page.getByRole('button', { name: 'Abonare iCal' }).click();
      const url = page.getByRole('textbox', { name: 'URL de abonare iCal' });
      await expect(url).not.toHaveValue('Se încarcă URL-ul…');
      if (icalScreenshots) {
        const { mkdirSync } = await import('node:fs');
        mkdirSync(icalScreenshots, { recursive: true });
        const prefix = route.endsWith('receptie') ? 'DS-adm-calendar-subscription' : 'DS-emp-calendar-subscription';
        await page.screenshot({ path: join(icalScreenshots, `${prefix}.light.png`) });
        await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
        await page.screenshot({ path: join(icalScreenshots, `${prefix}.dark.png`) });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({ path: join(icalScreenshots, `${prefix}.dark.mobile.png`) });
      }
      await page.getByRole('button', { name: 'Copiază URL abonare' }).click();
      await expect(page.getByText('URL copiat', { exact: true })).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBeTruthy();
    } finally {
      await context.close();
    }
  });

  test(`shows the selected date and only enables returning to today on ${route}`, async ({ browser, baseURL }) => {
    test.skip(!password, 'Requires a local staff seed account.');
    const context = await browser.newContext({
      baseURL, timezoneId: 'America/Los_Angeles', colorScheme: 'light', viewport: { width: 1440, height: 960 },
    });
    try {
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date('2026-11-29T22:05:00Z'));
      await page.goto('/staff/login');
      await page.getByLabel('E-mail').fill(email);
      await page.getByLabel('Parolă').fill(password!);
      await page.getByRole('button', { name: 'Autentifică-te' }).click();
      await expect(page).toHaveURL(new RegExp(route + '$'));
      const period = page.getByRole('group', { name: 'Perioada calendarului' });
      const date = page.getByLabel('Data calendarului');
      const today = period.getByRole('button').nth(1);
      const label = period.getByRole('status');
      const calendarScreens = process.env.CALENDAR_DATE_SCREENSHOT_DIR;

      await expect(date).toHaveValue('2026-11-30');
      await expect(today).toHaveText('Astăzi, 30 nov.');
      await expect(today).toBeDisabled();
      await expect(today).not.toHaveAttribute('title', 'Revino la astăzi');
      await expect(label).toHaveText('Astăzi · Luni, 30 nov. 2026');

      if (calendarScreens) {
        await expect(page.getByText('Se încarcă programările…')).toBeHidden();
        await page.screenshot({ path: join(calendarScreens, `${screen}.light.png`) });
        await page.getByRole('button', { name: /Mod întunecat/ }).click();
        await page.screenshot({ path: join(calendarScreens, `${screen}.dark.png`) });
      }

      await page.getByRole('button', { name: 'Perioada următoare' }).click();
      await expect(date).toHaveValue('2026-12-01');
      await expect(today).toHaveText('1 dec.');
      await expect(today).toBeEnabled();
      await expect(today).toHaveAttribute('title', 'Revino la astăzi');
      await expect(label).toHaveText('Marți, 1 dec. 2026');
      await expect(label.locator('time')).toHaveAttribute('datetime', '2026-12-01');

      await page.setViewportSize({ width: 390, height: 844 });
      await expect(label).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      if (calendarScreens) {
        await expect(page.getByText('Se încarcă programările…')).toBeHidden();
        await page.screenshot({ path: join(calendarScreens, `${screen}.dark.mobile.png`) });
        await page.getByRole('button', { name: /Mod luminos/ }).click();
        await page.screenshot({ path: join(calendarScreens, `${screen}.light.mobile.png`) });
      }
      await today.focus();
      await page.keyboard.press('Enter');
      await expect(date).toHaveValue('2026-11-30');
      await expect(today).toHaveText('Astăzi, 30 nov.');
      await expect(today).toBeDisabled();
      await expect(label).toHaveText('Astăzi · Luni, 30 nov. 2026');

      await date.fill('2026-12-01');
      await expect(today).toHaveText('1 dec.');
      await expect(label).toHaveText('Marți, 1 dec. 2026');
      await page.getByRole('button', { name: 'Perioada anterioară' }).click();
      await expect(date).toHaveValue('2026-11-30');
      await page.getByRole('button', { name: 'Săptămână', exact: true }).click();
      await page.getByRole('button', { name: 'Perioada următoare' }).click();
      await expect(label).toHaveText('Luni, 7 dec. 2026');
      await expect(today).toHaveText('7 dec.');
      await today.click();
      await expect(label).toHaveText('Astăzi · Luni, 30 nov. 2026');
      await expect(today).toBeDisabled();

      await page.clock.setFixedTime(new Date('2026-11-30T22:05:00Z'));
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(label).toHaveText('Luni, 30 nov. 2026');
      await expect(today).toHaveText('30 nov.');
      await expect(today).toBeEnabled();
      await today.click();
      await expect(label).toHaveText('Astăzi · Marți, 1 dec. 2026');
      await expect(today).toHaveText('Astăzi, 1 dec.');
      await expect(today).toBeDisabled();
    } finally {
      await context.close();
    }
  });
}

test('shows automatic completion in Reception, Agenda and Reports and corrects a same-day no-show', async ({ browser, baseURL }) => {
  const databaseUrl = process.env.BOOKING_E2E_DATABASE_URL;
  test.skip(!ioanaPassword || !anaPassword || !databaseUrl, 'Requires the seed accounts and isolated PostgreSQL.');
  test.setTimeout(60_000);
  const psql = (sql: string) => isolatedSql(databaseUrl!, sql);
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  const names = ids.map(id => `Vizita test ${id.slice(0, 8)}`);
  const offsets = ['-3 hours', '-2 hours', '2 hours'];
  const admin = await browser.newContext({ baseURL, colorScheme: 'light' });
  const employee = await browser.newContext({ baseURL, colorScheme: 'light' });
  try {
    const dates = psql(`
      WITH visits AS (
        INSERT INTO appointments (id, specialist_id, service_id, start_time, end_time, total_price_ron,
          guest_first_name, guest_last_name, guest_phone, status)
        SELECT cases.id::uuid, users.id, '00000000-0000-0000-0000-000000000004',
          now() + offset_time::interval, now() + offset_time::interval + interval '1 hour', 150,
          'Clienta', title, '0700000000', 'CONFIRMED'
        FROM (VALUES ${ids.map((id, i) => `('${id}', '${names[i]}', '${offsets[i]}')`).join(', ')}) AS cases(id, title, offset_time)
        CROSS JOIN users WHERE users.role = 'SPECIALIST' AND users.specialist_category = 'MAKEUP'
        RETURNING guest_last_name, start_time
      )
      SELECT string_agg(guest_last_name || '|' || to_char(start_time AT TIME ZONE 'Europe/Bucharest', 'YYYY-MM-DD'), E'\\n')
      FROM visits;
    `).split('\n');
    const dateFor = (name: string) => dates.find(row => row.startsWith(`${name}|`))!.split('|')[1];
    const adminPage = await admin.newPage();
    const employeePage = await employee.newPage();
    const assignments = [
      { page: adminPage, email: 'ioana@admin.com', password: ioanaPassword!, route: '/staff/receptie',
        screen: 'DS-adm-calendar', index: 0 },
      { page: employeePage, email: 'ana@admin.com', password: anaPassword!, route: '/staff/agenda',
        screen: 'DS-emp-calendar', index: 1 },
    ];
    for (const { page, email, password, route } of assignments) {
      await page.goto('/staff/login');
      await page.getByLabel('E-mail').fill(email);
      await page.getByLabel('Parolă').fill(password);
      await page.getByRole('button', { name: 'Autentifică-te' }).click();
      await expect(page).toHaveURL(new RegExp(route + '$'));
    }
    async function counts() {
      const response = await adminPage.request.get('/api/staff/reports?period=quarter');
      expect(response.ok()).toBe(true);
      return (await response.json()).kpis as { completed: number; noShows: number };
    }
    const before = await counts();
    expect(psql(`SELECT count(*) FROM appointments WHERE id IN ('${ids[0]}', '${ids[1]}') AND status = 'COMPLETED';`)).toBe('2');
    const future = employeePage.getByRole('button').filter({ hasText: names[2] });
    await employeePage.getByLabel('Data calendarului').fill(dateFor(names[2]));
    await future.click();
    const futureDialog = employeePage.getByRole('dialog');
    await expect(futureDialog.getByRole('button', { name: 'Marchează finalizată' })).toHaveCount(0);
    await expect(futureDialog.getByRole('button', { name: 'Neprezentare' })).toHaveCount(0);
    await futureDialog.getByRole('button', { name: 'Închide' }).click();

    for (const { page, screen, index } of assignments) {
      await page.getByLabel('Data calendarului').fill(dateFor(names[index]));
      const visit = page.getByRole('button').filter({ hasText: names[index] });
      await expect(visit.getByText('Finalizată', { exact: true })).toBeVisible();
      await visit.click();
      const dialog = page.getByRole('dialog', { name: 'Detalii programare' });
      await expect(dialog.getByRole('button', { name: 'Marchează finalizată' })).toHaveCount(0);
      await expect(dialog.getByRole('button', { name: 'Neprezentare' })).toBeEnabled();
      await expect(dialog.getByRole('button', { name: /Reprogramează|Anulează programarea/ })).toHaveCount(0);
      const attendanceScreens = process.env.ATTENDANCE_SCREENSHOT_DIR;
      if (attendanceScreens) {
        for (const [theme, width] of [['light', 1440], ['light', 390], ['dark', 1440], ['dark', 390]] as const) {
          await page.setViewportSize({ width, height: 960 });
          await page.emulateMedia({ colorScheme: theme });
          await page.evaluate(value => {
            if (document.documentElement.dataset.theme !== value) document.querySelector<HTMLButtonElement>('.staff-toolbar button')?.click();
          }, theme);
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          await page.screenshot({ path: join(attendanceScreens, `${screen}.${theme}${width === 390 ? '.mobile' : ''}.png`) });
        }
      }
      if (index === 1) {
        await dialog.getByRole('button', { name: 'Neprezentare', exact: true }).click();
        await expect(visit.getByText('Neprezentare', { exact: true })).toBeVisible();
      }
    }
    const after = await counts();
    expect(after.completed).toBe(before.completed - 1);
    expect(after.noShows).toBe(before.noShows + 1);
    const commonAction = `/api/staff/appointments/${ids[0]}/complete`;
    const adminReplay = await adminPage.request.post(commonAction, { headers: { Origin: baseURL! } });
    expect(adminReplay.status()).toBe(200);
    expect((await adminReplay.json()).status).toBe('COMPLETED');
  } finally {
    await Promise.all([admin.close(), employee.close()]);
    psql(`DELETE FROM appointments WHERE id IN (${ids.map(id => `'${id}'`).join(', ')});`);
  }
});

test('Ioana can create a visit at reception and Ana sees only her own calendar', async ({ browser, baseURL }) => {
  test.skip(!ioanaPassword || !anaPassword, 'Requires both local seed passwords and an isolated deployment.');
  test.setTimeout(60_000);
  const lastName = `Test recepție cu nume lung ${randomUUID().slice(0, 8)}`;
  const clientName = `Clientă ${lastName}`;
  for (const theme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ baseURL, colorScheme: theme, viewport: { width: 1440, height: 960 } });
    const page = await context.newPage();
    try {
      await page.goto('/staff/login');
      await expect(page.getByRole('heading', { name: 'Autentificare personal' })).toBeVisible();
      if (theme === 'dark') await page.getByRole('button', { name: /Mod întunecat/ }).click();
      if (screenshots) await page.screenshot({ path: join(screenshots, `DS-adm-login.${theme}.png`) });
      await page.getByLabel('E-mail').fill('ioana@admin.com');
      await page.getByLabel('Parolă').fill(ioanaPassword!);
      await page.getByRole('button', { name: 'Autentifică-te' }).click();
      await expect(page.getByRole('heading', { name: 'Calendar Recepție' })).toBeVisible();
      const anaLane = page.getByRole('region', { name: 'Agenda Ana' });
      await expect(anaLane).toBeVisible();
      await expect(page.getByRole('region', { name: 'Agenda Ioana' })).toBeVisible();
      if (theme === 'light') {
        await page.getByRole('button', { name: 'Programare nouă' }).click();
        const form = page.getByRole('dialog');
        await form.getByLabel('Specialistă').selectOption({ label: 'Ana' });
        await form.getByLabel(/^Serviciu/).selectOption({ label: 'Make-up ocazie (fără gene)' });
        const tomorrow = new Date(Date.now() + 86_400_000);
        const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Bucharest' }).format(tomorrow);
        await form.getByLabel('Data programării').fill(day);
        const slot = form.getByLabel('Ora programării');
        await expect(slot).toBeEnabled();
        await slot.selectOption({ index: 1 });
        await form.getByLabel('Prenume').fill('Clientă');
        await form.getByLabel('Nume', { exact: true }).fill(lastName);
        await form.getByLabel('Telefon').pressSequentially('0743018896');
        if (screenshots) {
          const previousSize = page.viewportSize();
          await page.setViewportSize({ width: 1440, height: 960 });
          await page.screenshot({ path: join(screenshots, 'DS-adm-calendar.create.light.png'), fullPage: true });
          await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
          await page.screenshot({ path: join(screenshots, 'DS-adm-calendar.create.dark.png'), fullPage: true });
          await page.setViewportSize({ width: 390, height: 844 });
          await page.screenshot({ path: join(screenshots, 'DS-adm-calendar.create.dark.mobile.png'), fullPage: true });
          await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
          await page.screenshot({ path: join(screenshots, 'DS-adm-calendar.create.light.mobile.png'), fullPage: true });
          if (previousSize) await page.setViewportSize(previousSize);
        }
        await form.getByRole('button', { name: 'Salvează programarea' }).click();
        await expect(page.getByText('Programarea a fost confirmată.')).toBeVisible();
      }
      await page.getByRole('button', { name: 'Perioada următoare' }).click();
      await expect(anaLane.getByText(clientName)).toBeVisible();
      if (screenshots) await page.screenshot({ path: join(screenshots, `DS-adm-calendar.${theme}.png`) });
      await page.getByRole('button', { name: 'Waitlist' }).click();
      await expect(page.getByText('Nu există cereri Waitlist pentru perioada selectată.')).toBeVisible();
      if (screenshots) await page.screenshot({ path: join(screenshots, `DS-adm-waitlist.${theme}.png`) });
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Deconectare' }).click();
      await expect(page).toHaveURL(/\/staff\/login$/);
      await page.getByLabel('E-mail').fill('ana@admin.com');
      await page.getByLabel('Parolă').fill(anaPassword!);
      await page.getByRole('button', { name: 'Autentifică-te' }).click();
      await expect(page.getByRole('heading', { name: 'Programările mele' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Recepție' })).toHaveCount(0);
      const reception = await page.request.get('/staff/receptie', { maxRedirects: 0 });
      expect(reception.status()).toBe(403);
      await page.getByRole('button', { name: 'Perioada următoare' }).click();
      await expect(anaLane.getByText(clientName)).toBeVisible();
      await expect(page.getByRole('region', { name: 'Agenda Ioana' })).toHaveCount(0);
      if (screenshots) await page.screenshot({ path: join(screenshots, `DS-emp-calendar.${theme}.png`) });
      const download = page.waitForEvent('download');
      await page.getByRole('link', { name: 'Descarcă .ics' }).click();
      expect((await download).suggestedFilename()).toMatch(/\.ics$/);
      await page.getByRole('button', { name: 'Săptămână' }).click();
      await expect(anaLane.getByText(clientName)).toBeVisible();
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByRole('heading', { name: 'Programările mele' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    } finally {
      await context.close();
    }
  }
});
