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
  let appointmentId: string;
  let serviceId: string;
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
    serviceId = (await db.service.findFirstOrThrow({ where: { category: 'MAKEUP' } })).id;
  });

  afterAll(async () => {
    try {
      if (db) {
        if (appointmentId) await db.appointment.deleteMany({ where: { id: appointmentId } });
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
    appointmentId = visit.id;
    const employee = await login('ana@admin.com');
    const admin = await login('ioana@admin.com');

    await api().get('/api/staff/ical-subscription').expect(401);
    const subscription = await employee.get('/api/staff/ical-subscription').expect(200);
    expect(subscription.body.url).toMatch(/^http:\/\/localhost:17173\/api\/calendar\/ical\/[A-Za-z0-9_-]{43}\.ics$/);
    const oldFeedPath = new URL(subscription.body.url).pathname;
    const feed = await api().get(oldFeedPath).expect(200);
    expect(feed.headers['content-type']).toMatch(/^text\/calendar; charset=utf-8/i);
    expect(feed.text).toContain(`UID:${visit.id}@beautystudio.local`);
    expect(feed.text).toContain('SUMMARY:Make-up ocazie');
    expect(feed.text).toContain('DTSTART:20980414T100000Z');
    expect(feed.text).not.toContain('private@example.test');
    expect(feed.text).not.toContain('0700000000');
    expect((await admin.get('/api/staff/ical-subscription').expect(200)).body.url).not.toBe(subscription.body.url);
    await api().get('/api/calendar/ical/invalid.ics').expect(404);

    const rotated = await employee.post('/api/staff/ical-subscription/regenerate').set('Origin', origin).expect(200);
    expect(rotated.body.url).toMatch(/^http:\/\/localhost:17173\/api\/calendar\/ical\/[A-Za-z0-9_-]{43}\.ics$/);
    expect(rotated.body.url).not.toBe(subscription.body.url);
    await api().get(oldFeedPath).expect(404);
    await api().get(new URL(rotated.body.url).pathname).expect(200);
    await employee.post('/api/staff/ical-subscription/regenerate').set('Origin', 'https://invalid.example').expect(403);
  });
});
