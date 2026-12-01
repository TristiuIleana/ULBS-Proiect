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

integration('Admin staff schedules and reception time blocks', () => {
  let app: INestApplication;
  let db: PrismaService;
  let ioana: { id: string; passwordHash: string | null };
  let ana: typeof ioana;
  let makeupId: string;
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
    const admin = await db.user.findUniqueOrThrow({ where: { email: 'ioana@admin.com' } });
    const specialist = await db.user.findUniqueOrThrow({ where: { email: 'ana@admin.com' } });
    ioana = { id: admin.id, passwordHash: admin.passwordHash };
    ana = { id: specialist.id, passwordHash: specialist.passwordHash };
    const passwordHash = await hashPassword(password);
    await db.user.updateMany({ where: { id: { in: [ioana.id, ana.id] } }, data: { passwordHash } });
    makeupId = (await db.service.findFirstOrThrow({ where: { category: 'MAKEUP', totalDurationMinutes: 75 } })).id;
  });

  afterAll(async () => {
    try {
      if (db) {
        for (const user of [ioana, ana].filter(Boolean)) {
          await db.user.update({ where: { id: user.id }, data: { passwordHash: user.passwordHash } });
        }
      }
    } finally {
      await app?.close();
    }
  });

  it('lets Admin inspect the weekly rota and create/delete date-range exceptions', async () => {
    const admin = await login('ioana@admin.com');
    const employee = await login('ana@admin.com');
    await api().get('/api/staff/schedules').expect(401);
    await employee.get('/api/staff/schedules').expect(403);
    await employee.post('/api/staff/schedules/exceptions').set('Origin', origin).send({}).expect(403);

    const weekly = await admin.get('/api/staff/schedules').expect(200);
    expect(weekly.body.specialists).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: ioana.id, schedules: expect.arrayContaining([expect.objectContaining({ dayOfWeek: 1 })]) }),
      expect.objectContaining({ id: ana.id, schedules: expect.arrayContaining([expect.objectContaining({ dayOfWeek: 0 })]) }),
    ]));

    await admin.post('/api/staff/schedules/exceptions').set('Origin', origin).send({
      specialistId: ana.id, fromDate: '2098-06-15', toDate: '2098-06-16', kind: 'CLOSED', reason: 'Concediu test',
    }).expect(201);
    const range = await admin.get('/api/staff/schedules/exceptions')
      .query({ specialistId: ana.id, fromDate: '2098-06-15', toDate: '2098-06-16' }).expect(200);
    expect(range.body.exceptions).toHaveLength(2);
    expect(range.body.exceptions.every((entry: { isWorking: boolean; reason: string }) =>
      !entry.isWorking && entry.reason === 'Concediu test')).toBe(true);
    await admin.delete(`/api/staff/schedules/exceptions/${ana.id}/2098-06-15`).set('Origin', origin).expect(200);
    const remaining = await admin.get('/api/staff/schedules/exceptions')
      .query({ specialistId: ana.id, fromDate: '2098-06-15', toDate: '2098-06-16' }).expect(200);
    expect(remaining.body.exceptions.map((entry: { date: string }) => entry.date)).toEqual(['2098-06-16']);
    await admin.delete(`/api/staff/schedules/exceptions/${ana.id}/2098-06-16`).set('Origin', origin).expect(200);
  });

  it('updates a short-shift exception against the weekly rota and deletes it cleanly', async () => {
    const admin = await login('ioana@admin.com');
    const range = { specialistId: ana.id, fromDate: '2098-08-03', toDate: '2098-08-04', kind: 'SHORT_SHIFT', reason: 'Program scurt test' };
    try {
      await admin.post('/api/staff/schedules/exceptions').set('Origin', origin)
        .send({ ...range, startTime: '10:00', endTime: '14:00' }).expect(201);
      await admin.post('/api/staff/schedules/exceptions').set('Origin', origin)
        .send({ ...range, startTime: '10:00', endTime: '15:00' }).expect(201);
      const saved = await admin.get('/api/staff/schedules/exceptions')
        .query({ specialistId: ana.id, fromDate: range.fromDate, toDate: range.toDate }).expect(200);
      expect(saved.body.exceptions).toHaveLength(2);
      expect(saved.body.exceptions.every((entry: { endTime: string }) => entry.endTime === '15:00')).toBe(true);
    } finally {
      for (const date of [range.fromDate, range.toDate]) {
        await admin.delete(`/api/staff/schedules/exceptions/${ana.id}/${date}`).set('Origin', origin);
      }
    }
  });

  it('blocks availability for a manual interval and restores it when Admin removes the block', async () => {
    const admin = await login('ioana@admin.com');
    await admin.post('/api/staff/schedules/time-blocks').set('Origin', origin).send({
      specialistId: ana.id, date: '2098-06-16', startTime: '10:00', endTime: '11:00', reason: 'Pauză privată',
    }).expect(201);
    const calendar = await admin.get('/api/staff/reception/appointments')
      .query({ date: '2098-06-16', specialistId: ana.id }).expect(200);
    expect(calendar.body.timeBlocks).toEqual([expect.objectContaining({
      specialistId: ana.id, reason: 'Pauză privată',
    })]);

    const query = { date: '2098-06-16', serviceId: makeupId, specialistId: ana.id };
    const blocked = await api().get('/api/availability').query(query).expect(200);
    expect(blocked.body.slots.some((slot: { localIso: string }) => slot.localIso.includes('T10:00:00'))).toBe(false);
    const blockId = calendar.body.timeBlocks[0].id;
    await admin.delete(`/api/staff/schedules/time-blocks/${blockId}`).set('Origin', origin).expect(200);
    const available = await api().get('/api/availability').query(query).expect(200);
    expect(available.body.slots.some((slot: { localIso: string }) => slot.localIso.includes('T10:00:00'))).toBe(true);
  });

  it('rejects a manual interval block that would overlap an existing appointment', async () => {
    const admin = await login('ioana@admin.com');
    const booking = await db.appointment.create({ data: {
      specialistId: ana.id, serviceId: makeupId, startTime: new Date('2098-06-17T10:00:00+03:00'),
      endTime: new Date('2098-06-17T11:15:00+03:00'), status: 'CONFIRMED', totalPriceRon: 150,
      guestFirstName: 'Fixture', guestLastName: 'Block', guestPhone: '0700000001', guestEmail: `${randomUUID()}@example.test`,
    } });
    try {
      await admin.post('/api/staff/schedules/time-blocks').set('Origin', origin).send({
        specialistId: ana.id, date: '2098-06-17', startTime: '10:30', endTime: '11:30', reason: 'Pauză',
      }).expect(409);
    } finally {
      await db.appointment.delete({ where: { id: booking.id } });
    }
  });

  it('protects an active Waitlist offer from overlapping schedule exceptions and manual blocks', async () => {
    const admin = await login('ioana@admin.com');
    const date = '2098-08-03';
    const entry = await db.waitlistEntry.create({ data: {
      specialistId: ana.id, serviceId: makeupId, desiredDate: date, window: 'ANY', status: 'NOTIFIED',
      expiresAt: new Date('2098-08-03T09:30:00Z'), guestFirstName: 'Waitlist', guestLastName: 'Fixture',
      guestPhone: '0700000002', guestEmail: `${randomUUID()}@example.test`,
      offerStages: { create: [{ startTime: new Date('2098-08-03T07:00:00Z'), endTime: new Date('2098-08-03T08:00:00Z') }] },
    } });
    try {
      await admin.post('/api/staff/schedules/exceptions').set('Origin', origin).send({
        specialistId: ana.id, fromDate: date, toDate: date, kind: 'CLOSED', reason: 'Închidere test',
      }).expect(409);
      await admin.post('/api/staff/schedules/time-blocks').set('Origin', origin).send({
        specialistId: ana.id, date, startTime: '10:30', endTime: '11:30', reason: 'Blocare test',
      }).expect(409);
    } finally {
      await admin.delete(`/api/staff/schedules/exceptions/${ana.id}/${date}`).set('Origin', origin);
      await db.waitlistEntry.delete({ where: { id: entry.id } });
    }
  });
});
