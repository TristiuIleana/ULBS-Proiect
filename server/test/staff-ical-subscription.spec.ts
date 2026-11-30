import { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/modules/client-access/password';
import { PrismaService } from '../src/modules/prisma/prisma.service';

const integration = process.env.RUN_POSTGRES_TESTS === '1' ? describe : describe.skip;
const origin = process.env.PUBLIC_WEB_ORIGIN || 'http://localhost:17173';

integration('staff iCalendar subscriptions', () => {
  let app: INestApplication;
  let db: PrismaService;
  let ioana: { id: string; passwordHash: string | null };
  let ana: typeof ioana;
  const appointmentIds: string[] = [];
  let serviceId: string;
  let serviceName: string;
  const password = randomUUID();
  const api = () => request(app.getHttpServer());
  const login = async (email: string) => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/staff/login').set('Origin', origin).send({ email, password }).expect(200);
    return agent;
  };

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication();
    await app.init();
    for (const job of app.get(SchedulerRegistry).getCronJobs().values()) job.stop();
    db = app.get(PrismaService);
    const admin = await db.user.findFirstOrThrow({ where: { email: 'ioana@admin.com' } });
    const specialist = await db.user.findFirstOrThrow({ where: { email: 'ana@admin.com' } });
    ioana = { id: admin.id, passwordHash: admin.passwordHash };
    ana = { id: specialist.id, passwordHash: specialist.passwordHash };
    const passwordHash = await hashPassword(password);
    await db.user.updateMany({ where: { id: { in: [ioana.id, ana.id] } }, data: { passwordHash } });
    const service = await db.service.findFirstOrThrow({ where: { category: 'MAKEUP' } });
    serviceId = service.id;
    serviceName = service.name;
  });

  afterAll(async () => {
    try {
      if (db) {
        await db.appointment.deleteMany({ where: { id: { in: appointmentIds } } });
        await db.staffCalendarSubscription.deleteMany({ where: { staffId: { in: [ioana?.id, ana?.id].filter(Boolean) } } });
        for (const user of [ioana, ana].filter(Boolean)) {
          await db.user.update({ where: { id: user.id }, data: { passwordHash: user.passwordHash } });
        }
      }
    } finally {
      await app?.close();
    }
  });

  it('serves only the logged-in employee calendar and rotates its private URL', async () => {
    const startTime = new Date('2098-04-14T10:00:00Z');
    const endTime = new Date('2098-04-14T11:15:00Z');
    const visit = await db.appointment.create({ data: {
      specialistId: ana.id, serviceId, startTime, endTime, status: 'CONFIRMED', totalPriceRon: 150,
      guestFirstName: 'Private', guestLastName: 'Client', guestPhone: '0700000000', guestEmail: 'private@example.test',
    } });
    appointmentIds.push(visit.id);
    const recentEnd = new Date(Date.now() - 3_600_000);
    const recentVisit = await db.appointment.create({ data: {
      specialistId: ana.id, serviceId, startTime: new Date(recentEnd.getTime() - 75 * 60_000), endTime: recentEnd,
      status: 'COMPLETED', autoCompletedAt: new Date(), totalPriceRon: 150,
      guestFirstName: 'Recent', guestLastName: 'Client', guestPhone: '0700000001', guestEmail: `${randomUUID()}@example.test`,
    } });
    appointmentIds.push(recentVisit.id);
    const cancelled = await db.appointment.create({ data: {
      specialistId: ana.id, serviceId, startTime: new Date(Date.now() + 86_400_000),
      endTime: new Date(Date.now() + 86_400_000 + 75 * 60_000), status: 'CANCELLED', totalPriceRon: 150,
      guestFirstName: 'Cancelled', guestLastName: 'Client', guestPhone: '0700000002', guestEmail: `${randomUUID()}@example.test`,
    } });
    appointmentIds.push(cancelled.id);
    const employee = await login('ana@admin.com');
    const admin = await login('ioana@admin.com');

    await api().get('/api/staff/ical-subscription').expect(401);
    const subscription = await employee.get('/api/staff/ical-subscription').expect(200);
    const subscriptionUrl = new URL(subscription.body.url);
    expect(subscriptionUrl.origin).toBe(origin);
    expect(/^\/api\/calendar\/ical\/[A-Za-z0-9_-]{43}\.ics$/.test(subscriptionUrl.pathname)).toBe(true);
    const oldFeedPath = subscriptionUrl.pathname;
    const feed = await api().get(oldFeedPath).expect(200);
    expect(feed.headers['content-type']).toMatch(/^text\/calendar; charset=utf-8/i);
    expect(feed.text).toContain(`UID:${visit.id}@beautystudio.local`);
    expect(feed.text).toContain(`SUMMARY:${serviceName} · Ana`);
    expect(feed.text).toContain('DTSTART:20980414T100000Z');
    expect(feed.text).toContain(`UID:${recentVisit.id}@beautystudio.local`);
    expect(feed.text).not.toContain(cancelled.id);
    expect(feed.text).not.toContain('private@example.test');
    expect(feed.text).not.toContain('0700000000');
    const emptyFeedUrl = new URL((await admin.get('/api/staff/ical-subscription').expect(200)).body.url);
    const emptyFeed = await api().get(emptyFeedUrl.pathname).expect(200);
    expect(emptyFeed.text).toContain('BEGIN:VTIMEZONE');
    expect(emptyFeed.text).not.toContain('BEGIN:VEVENT');
    expect(emptyFeedUrl.origin).toBe(origin);
    await api().get('/api/calendar/ical/invalid.ics').expect(404);
    await api().get(`/api/calendar/ical/${'x'.repeat(43)}.ics`).expect(404);

    const rotated = await employee.post('/api/staff/ical-subscription/regenerate').set('Origin', origin).expect(200);
    const rotatedUrl = new URL(rotated.body.url);
    expect(rotatedUrl.origin).toBe(origin);
    expect(/^\/api\/calendar\/ical\/[A-Za-z0-9_-]{43}\.ics$/.test(rotatedUrl.pathname)).toBe(true);
    expect(rotatedUrl.pathname).not.toBe(oldFeedPath);
    await api().get(oldFeedPath).expect(404);
    await api().get(rotatedUrl.pathname).expect(200);
    await employee.post('/api/staff/ical-subscription/regenerate').set('Origin', 'https://invalid.example').expect(403);
  });
});
