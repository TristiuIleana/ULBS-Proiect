import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const screenshots = process.env.AUTH_SCREENSHOT_DIR;

test('selects the account type and submits only the corresponding form', async ({ page }) => {
  await page.route('**/api/client/account', route => route.fulfill({ status: 401, json: {} }));
  let registrationBody: object | undefined;
  await page.route('**/api/client/register', route => {
    registrationBody = route.request().postDataJSON();
    return route.fulfill({ json: {} });
  });
  await page.route('**/api/client/login', route => route.fulfill({
    status: 401, json: { message: 'Datele de acces client sunt incorecte.' },
  }));
  await page.route('**/api/staff/login', route => route.fulfill({
    status: 401, json: { message: 'Datele de acces personal sunt incorecte.' },
  }));

  await page.goto('/cont');
  const client = page.getByRole('tab', { name: 'Acces client' });
  const staff = page.getByRole('tab', { name: 'Acces personal' });
  const login = page.getByRole('tab', { name: 'Autentificare' });
  const register = page.getByRole('tab', { name: 'Creează cont nou' });
  await expect(client).toHaveAttribute('aria-selected', 'true');
  await expect(login).toHaveAttribute('aria-selected', 'true');

  await register.click();
  await page.getByLabel('Prenume', { exact: true }).fill('Test');
  await page.getByLabel('Nume', { exact: true }).fill('Client');
  const phone = page.getByLabel('Telefon', { exact: true });
  await expect(page.locator('.ro-phone-prefix')).toHaveText('🇷🇴 +40');
  await expect(phone).toHaveAttribute('inputmode', 'numeric');
  await expect(phone).toHaveAttribute('maxlength', '9');
  await page.getByLabel('E-mail', { exact: true }).fill('client@example.test');
  await page.getByLabel('Parolă').fill('parola-de-test');
  await phone.fill('074301889');
  await page.getByRole('button', { name: 'Creează cont', exact: true }).click();
  await expect(page.getByText('Introdu un număr valid: 9 cifre după +40, începând cu 2, 3 sau 7.', { exact: true })).toBeVisible();
  expect(registrationBody).toBeUndefined();
  await phone.fill('');
  await phone.pressSequentially('40743018896');
  await expect(phone).toHaveValue('743018896');
  if (screenshots) {
    mkdirSync(screenshots, { recursive: true });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: join(screenshots, 'DS-pub-auth.register.light.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod întunecat/ }).click();
    await page.screenshot({ path: join(screenshots, 'DS-pub-auth.register.dark.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(screenshots, 'DS-pub-auth.register.dark.mobile.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod luminos/ }).click();
    await page.screenshot({ path: join(screenshots, 'DS-pub-auth.register.light.mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  const registration = page.waitForRequest('**/api/client/register');
  await page.getByRole('button', { name: 'Creează cont', exact: true }).click();
  expect((await registration).method()).toBe('POST');
  expect(registrationBody).toMatchObject({ phone: '+40743018896' });
  await expect(page.getByRole('status')).toContainText('Ți-am trimis un e-mail');

  await client.press('ArrowRight');
  await expect(staff).toBeFocused();
  await expect(staff).toHaveAttribute('aria-selected', 'true');
  await expect(login).toHaveCount(0);
  await expect(register).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(page.getByLabel('Parolă')).toHaveValue('');
  await page.getByLabel('E-mail').fill('staff@example.test');
  await page.getByLabel('Parolă').fill('parola-de-test');
  const staffLogin = page.waitForRequest('**/api/staff/login');
  await page.getByRole('button', { name: 'Autentifică-te' }).click();
  expect((await staffLogin).method()).toBe('POST');
  await expect(page.getByRole('alert')).toHaveText('Datele de acces personal sunt incorecte.');

  await staff.press('Home');
  await expect(client).toBeFocused();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await login.click();
  await expect(page.getByLabel('Parolă')).toHaveValue('');
  await page.getByLabel('E-mail').fill('client@example.test');
  await page.getByLabel('Parolă').fill('parola-de-test');
  const clientLogin = page.waitForRequest('**/api/client/login');
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  expect((await clientLogin).method()).toBe('POST');
  await expect(page.getByRole('alert')).toHaveText('Datele de acces client sunt incorecte.');
});

test('shows and hides client, registration, staff, and reset passwords accessibly', async ({ page }) => {
  await page.route('**/api/client/account', route => route.fulfill({ status: 401, json: {} }));
  await page.route('**/api/client/forgot-password', route => route.fulfill({ status: 200, json: { message: 'Dacă există un cont, vei primi un link de resetare.' } }));
  await page.route('**/api/client/reset-password', route => route.fulfill({ status: 200, json: { reset: true } }));
  await page.route('**/api/client/login', route => route.fulfill({ status: 401, json: { message: 'Autentificare eșuată.' } }));
  await page.route('**/api/staff/login', route => route.fulfill({ status: 401, json: { message: 'Autentificare eșuată.' } }));

  await page.goto('/cont');
  const clientPassword = page.getByLabel('Parolă');
  if (screenshots) {
    mkdirSync(screenshots, { recursive: true });
    await page.screenshot({ path: join(screenshots, 'DS-pub-auth.client.light.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod întunecat/ }).click();
    await page.screenshot({ path: join(screenshots, 'DS-pub-auth.client.dark.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod luminos/ }).click();
  }
  await clientPassword.fill('parola-test');
  await page.getByRole('button', { name: 'Arată parola' }).click();
  await expect(clientPassword).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Ascunde parola' }).click();
  await expect(clientPassword).toHaveAttribute('type', 'password');

  await page.getByRole('tab', { name: 'Creează cont nou' }).click();
  const registrationPassword = page.getByLabel('Parolă');
  await registrationPassword.fill('parola-test');
  await page.getByRole('button', { name: 'Arată parola' }).click();
  await expect(registrationPassword).toHaveAttribute('type', 'text');

  await page.getByRole('tab', { name: 'Autentificare' }).click();
  await page.getByRole('button', { name: 'Ai uitat parola?' }).click();
  await expect(page.getByRole('heading', { name: 'Resetare parolă' })).toBeVisible();
  if (screenshots) {
    await page.screenshot({ path: join(screenshots, 'DS-pub-auth.reset.light.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod întunecat/ }).click();
    await page.screenshot({ path: join(screenshots, 'DS-pub-auth.reset.dark.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod luminos/ }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(screenshots, 'DS-pub-auth.reset.light.mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  await page.getByLabel('E-mail').fill('client@example.test');
  const forgot = page.waitForRequest('**/api/client/forgot-password');
  await page.getByRole('button', { name: 'Trimite linkul de resetare' }).click();
  expect((await forgot).method()).toBe('POST');
  await expect(page.getByRole('status')).toContainText('Dacă există un cont');

  await page.goto('/cont/resetare-parola?token=valid-test-token');
  const newPassword = page.getByLabel('Parolă nouă');
  const confirmPassword = page.getByLabel('Confirmă parola');
  if (screenshots) {
    await page.screenshot({ path: join(screenshots, 'DS-pub-auth.new-password.light.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod întunecat/ }).click();
    await page.screenshot({ path: join(screenshots, 'DS-pub-auth.new-password.dark.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod luminos/ }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(screenshots, 'DS-pub-auth.new-password.light.mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  await newPassword.fill('parola-noua-test');
  await confirmPassword.fill('parola-diferita');
  await page.getByRole('button', { name: 'Resetează parola' }).click();
  await expect(page.getByRole('alert')).toContainText('Parolele nu coincid');
  await confirmPassword.fill('parola-noua-test');
  await page.getByRole('button', { name: 'Arată parola' }).first().click();
  await expect(newPassword).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Arată parola' }).click();
  await expect(confirmPassword).toHaveAttribute('type', 'text');
  const reset = page.waitForRequest('**/api/client/reset-password');
  await page.getByRole('button', { name: 'Resetează parola' }).click();
  expect((await reset).method()).toBe('POST');
  await expect(page.getByRole('status')).toContainText('Parola a fost resetată');

  await page.goto('/staff/login');
  const staffPassword = page.getByLabel('Parolă');
  if (screenshots) {
    await page.screenshot({ path: join(screenshots, 'DS-adm-login.light.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod întunecat/ }).click();
    await page.screenshot({ path: join(screenshots, 'DS-adm-login.dark.png'), fullPage: true });
    await page.getByRole('button', { name: /Mod luminos/ }).click();
  }
  await staffPassword.fill('parola-personal');
  await page.getByRole('button', { name: 'Arată parola' }).click();
  await expect(staffPassword).toHaveAttribute('type', 'text');
});
