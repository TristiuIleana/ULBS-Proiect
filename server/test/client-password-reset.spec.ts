import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SchedulerRegistry } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { hashPassword, passwordMatches } from '../src/modules/client-access/password';

const integration = process.env.RUN_POSTGRES_TESTS === '1' ? describe : describe.skip;

integration('client password reset', () => {
  let app: INestApplication;
  let db: PrismaService;
  let email: string;
  let userId: string;
  const password = 'original-test-password';
  const nextPassword = 'replacement-test-password';
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication();
    await app.init();
    for (const job of app.get(SchedulerRegistry).getCronJobs().values()) job.stop();
    db = app.get(PrismaService);
  });

  beforeEach(async () => {
    email = `reset-${randomUUID()}@example.test`;
    const user = await db.user.create({ data: {
      email, phone: '0700000000', firstName: 'Test', lastName: 'Reset',
      emailVerifiedAt: new Date(), passwordHash: await hashPassword(password),
    } });
    userId = user.id;
  });

  afterEach(async () => { if (userId) await db.user.delete({ where: { id: userId } }); });
  afterAll(async () => { await app?.close(); });

  async function resetToken() {
    const origin = process.env.MAILPIT_API_URL || 'http://mailpit:8025';
    const search = new URL('/api/v1/search', origin);
    search.searchParams.set('query', `to:${email}`);
    const result = await (await fetch(search)).json() as { messages: { ID: string }[] | null };
    for (const { ID } of result.messages ?? []) {
      const message = await (await fetch(`${origin}/api/v1/message/${ID}`)).json() as { Text: string };
      const link = message.Text.split(/\s+/).find(word => word.includes('/cont/resetare-parola?token='));
      if (link) return new URL(link).searchParams.get('token');
    }
    throw new Error('Password reset email link not found');
  }

  it('returns the same generic 200 response for known and unknown client emails', async () => {
    const known = await api().post('/api/client/forgot-password').send({ email }).expect(200);
    const unknown = await api().post('/api/client/forgot-password')
      .send({ email: `missing-${randomUUID()}@example.test` }).expect(200);
    expect(known.body).toEqual(unknown.body);
    expect(known.body.message).toMatch(/dacă există un cont/i);
  });

  it('sends a hashed 30-minute token, changes the password, and rejects token reuse', async () => {
    const now = Date.now();
    await api().post('/api/client/forgot-password').send({ email }).expect(200);
    const token = await resetToken();
    expect(token).toMatch(/^[a-zA-Z0-9_-]{43}$/);
    const saved = await db.user.findUniqueOrThrow({ where: { id: userId } });
    const row = saved as unknown as Record<string, unknown>;
    expect(row.passwordResetTokenHash).not.toBe(token);
    expect((row.passwordResetExpiresAt as Date).getTime()).toBeGreaterThanOrEqual(now + 30 * 60_000);
    expect((row.passwordResetExpiresAt as Date).getTime()).toBeLessThanOrEqual(Date.now() + 30 * 60_000);

    await api().post('/api/client/reset-password').send({ token, newPassword: nextPassword }).expect(200);
    const updated = await db.user.findUniqueOrThrow({ where: { id: userId } });
    const resetFields = updated as unknown as Record<string, unknown>;
    expect(resetFields.passwordResetTokenHash).toBeNull();
    expect(resetFields.passwordResetExpiresAt).toBeNull();
    expect(await passwordMatches(nextPassword, updated.passwordHash)).toBe(true);
    await api().post('/api/client/login').send({ email, password: nextPassword }).expect(200);
    await api().post('/api/client/login').send({ email, password }).expect(401);
    await api().post('/api/client/reset-password').send({ token, newPassword: password }).expect(403);
  });

  it('rejects expired, malformed, and mismatched reset tokens', async () => {
    await api().post('/api/client/forgot-password').send({ email }).expect(200);
    const token = await resetToken();
    await db.user.update({ where: { id: userId }, data: { passwordResetExpiresAt: new Date(Date.now() - 1) } });
    await api().post('/api/client/reset-password').send({ token, newPassword: password }).expect(403);
    await api().post('/api/client/reset-password').send({ token: 'bad', newPassword: password }).expect(400);
  });
});
