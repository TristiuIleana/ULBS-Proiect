import { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { seedWaitlistDemo } from '../prisma/waitlist-demo';
import { AvailabilityService } from '../src/modules/availability/availability.service';
import { PrismaService } from '../src/modules/prisma/prisma.service';

const integration = process.env.RUN_POSTGRES_TESTS === '1' ? describe : describe.skip;
const demo = 'Demonstrație Waitlist';
const origin = process.env.PUBLIC_WEB_ORIGIN || 'http://localhost:17173';

integration('Waitlist demonstration seed', () => {
  let app: INestApplication;
  let db: PrismaService;

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication();
    await app.init();
    for (const job of app.get(SchedulerRegistry).getCronJobs().values()) job.stop();
    db = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('fills three future working days, preserves existing data and supports reception conversion', async () => {
    const availability = app.get(AvailabilityService);
    const api = () => request(app.getHttpServer());
    const admin = request.agent(app.getHttpServer());
    const staff = await db.user.findMany({ where: { role: { in: ['ADMIN', 'SPECIALIST'] } } });
    const ioana = staff.find(user => user.role === 'ADMIN')!;
    const ana = staff.find(user => user.role === 'SPECIALIST')!;
    const password = randomUUID();
    const runSeed = () => execFileSync(process.execPath, ['-r', 'ts-node/register', 'prisma/seed.ts'], {
      env: { ...process.env, IOANA_SEED_PASSWORD: password, ANA_SEED_PASSWORD: password }, timeout: 30_000,
    });
    const nextDay = new Date(availability.toLocalIso(Date.now()).slice(0, 10) + 'T00:00:00Z');
    do { nextDay.setUTCDate(nextDay.getUTCDate() + 1); } while (nextDay.getUTCDay() === 0);
    const blockedDate = nextDay.toISOString().slice(0, 10);
    const existingOverride = await db.scheduleOverride.create({ data: {
      specialistId: ioana.id, date: blockedDate, reason: 'Excepție existentă',
    } });
    const service = await db.service.findFirstOrThrow({ where: { category: 'MAKEUP', totalDurationMinutes: 75 } });
    const { startMs } = availability.buildShiftWindow(blockedDate, '10:00', '11:15');
    const existingVisit = await db.appointment.create({ data: {
      specialistId: ana.id, serviceId: service.id, startTime: new Date(startMs), endTime: new Date(startMs + 75 * 60_000),
      totalPriceRon: service.priceRon, status: 'CONFIRMED', notes: 'Programare existentă',
      guestFirstName: 'Clientă', guestLastName: 'Test existent', guestPhone: '0700000000',
    } });
    const contact = { firstName: 'Clientă', lastName: 'Test Waitlist', phone: '+40700000000',
      email: `${randomUUID()}@example.test` };
    const appointments = () => db.appointment.findMany({ where: { notes: demo }, orderBy: { id: 'asc' },
      include: { stages: true } });
    const overrides = () => db.scheduleOverride.findMany({ where: { reason: demo }, orderBy: { date: 'asc' } });
    try {
      runSeed();
      const shifts = await overrides();
      expect(shifts).toHaveLength(6);
      const dates = [...new Set(shifts.map(shift => shift.date))];
      expect(dates).toHaveLength(3);
      const bookings = await appointments();
      for (const date of dates) {
        expect(date > blockedDate && new Date(date + 'T00:00:00Z').getUTCDay() !== 0).toBe(true);
        for (const person of staff) {
          expect(shifts).toContainEqual(expect.objectContaining({
            date, specialistId: person.id, isWorking: true, startTime: '09:00', endTime: '17:00',
          }));
          const services = await db.service.findMany({ where: { category: person.specialistCategory!, isActive: true } });
          for (const { id } of services) {
            const response = await api().get('/api/availability/days')
              .query({ specialistId: person.id, serviceId: id, date }).expect(200);
            expect(response.body.days[0]).toMatchObject({ date, status: 'full',
              morning: { free: 0 }, afternoon: { free: 0 } });
          }
        }
      }
      expect(bookings.every(booking => booking.status === 'CONFIRMED' && booking.stages.length > 0
        && booking.stages.every(stage => stage.status === 'CONFIRMED'))).toBe(true);
      expect(bookings.some(booking => booking.stages.length === 5 && booking.stages.some(stage => !stage.isBusy))).toBe(true);
      runSeed();
      expect((await appointments()).map(row => row.id)).toEqual(bookings.map(row => row.id));
      expect(await db.appointment.findUnique({ where: { id: existingVisit.id } })).toEqual(existingVisit);
      expect(await db.scheduleOverride.findUnique({ where: { id: existingOverride.id } })).toEqual(existingOverride);

      const date = dates[0];
      const { startMs: morning, endMs: evening } = availability.buildShiftWindow(date, '09:00', '17:00');
      const visit = bookings.find(row => row.specialistId === ana.id && row.startTime.getTime() >= morning
        && row.endTime.getTime() <= evening)!;
      const joined = await api().post('/api/waitlist').send({
        ...contact, date, specialistId: ana.id, serviceId: visit.serviceId, window: 'ANY',
      }).expect(201);
      await admin.post('/api/staff/login').set('Origin', origin).send({ email: ioana.email, password }).expect(200);
      await admin.post(`/api/staff/reception/appointments/${visit.id}/cancel`).set('Origin', origin).expect(200);
      const queuePath = '/api/staff/reception/waitlist';
      const board = await admin.get(queuePath).query({ date, specialistId: ana.id }).expect(200);
      expect(board.body.entries).toEqual([expect.objectContaining({ id: joined.body.id, status: 'NOTIFIED',
        offeredStartAt: visit.startTime.toISOString(), canConvert: true })]);
      expect(board.body.cancelledAppointments).toEqual([expect.objectContaining({ id: visit.id })]);
      runSeed();
      expect((await overrides()).filter(shift => !dates.includes(shift.date))).toHaveLength(2);
      expect((await db.appointment.findUniqueOrThrow({ where: { id: visit.id } })).status).toBe('CANCELLED');
      const converted = await admin.post(`${queuePath}/${joined.body.id}/convert`).set('Origin', origin).expect(201);
      expect(converted.body).toMatchObject({ status: 'CONFIRMED', startTime: visit.startTime.toISOString() });
    } finally {
      await db.waitlistEntry.deleteMany({ where: { guestEmail: contact.email } });
      await db.appointment.deleteMany({ where: { OR: [{ notes: demo }, { id: existingVisit.id }, { guestEmail: contact.email }] } });
      await db.scheduleOverride.deleteMany({ where: { OR: [{ reason: demo }, { id: existingOverride.id }] } });
      for (const { id, passwordHash } of staff) await db.user.update({ where: { id }, data: { passwordHash } });
    }
  }, 90_000);

  it('prioritizes 4 December and repairs eligible demo appointments while preserving a conflicting booking', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-30T10:00:00Z'));
    const staff = await db.user.findMany({ where: { role: { in: ['ADMIN', 'SPECIALIST'] } }, orderBy: { role: 'asc' } });
    const specialists = staff.map(person => ({ id: person.id, category: person.specialistCategory! }));
    const ana = specialists.find(person => person.category === 'MAKEUP')!;
    const date = '2026-12-04';
    const conflictingNote = 'Programare existentă peste demo';
    try {
      const dates = await seedWaitlistDemo(db, specialists);
      expect(dates).toHaveLength(3);
      expect(dates).toContain(date);
      const visits = await db.appointment.findMany({ where: { notes: demo, specialistId: ana.id }, include: { stages: true } });
      const repaired = visits.find(visit => visit.startTime.toISOString().startsWith(date))!;
      const blocked = visits.find(visit => !visit.startTime.toISOString().startsWith(date))!;
      const ids = [repaired.id, blocked.id];
      await db.$transaction([
        db.appointment.updateMany({ where: { id: { in: ids } }, data: { status: 'COMPLETED', autoCompletedAt: new Date() } }),
        db.appointmentStage.updateMany({ where: { appointmentId: { in: ids } }, data: { status: 'COMPLETED' } }),
      ]);
      const existing = await db.appointment.create({ data: {
        specialistId: blocked.specialistId, serviceId: blocked.serviceId, startTime: blocked.startTime, endTime: blocked.endTime,
        totalPriceRon: blocked.totalPriceRon, status: 'CONFIRMED', notes: conflictingNote,
        guestFirstName: 'Test', guestLastName: 'Waitlist', guestPhone: '0700000000',
        stages: { create: { specialistId: blocked.specialistId, stageOrder: 1, isBusy: true,
          startTime: blocked.startTime, endTime: blocked.endTime, status: 'CONFIRMED' } },
      } });
      expect(await seedWaitlistDemo(db, specialists)).toContain(date);
      expect(await db.appointment.findUniqueOrThrow({ where: { id: repaired.id }, include: { stages: true } }))
        .toMatchObject({ status: 'CONFIRMED', autoCompletedAt: null, stages: [{ status: 'CONFIRMED' }] });
      expect(await db.appointment.findUniqueOrThrow({ where: { id: blocked.id } })).toMatchObject({ status: 'COMPLETED' });
      expect(await db.appointment.findUnique({ where: { id: existing.id } })).toEqual(existing);
      for (const specialist of specialists) {
        const services = await db.service.findMany({ where: { category: specialist.category, isActive: true } });
        for (const { id } of services) {
          const response = await request(app.getHttpServer()).get('/api/availability/days')
            .query({ specialistId: specialist.id, serviceId: id, date }).expect(200);
          expect(response.body.days[0]).toMatchObject({ date, status: 'full', morning: { free: 0 }, afternoon: { free: 0 } });
        }
      }
    } finally {
      clock.mockRestore();
      await db.appointment.deleteMany({ where: { notes: { in: [demo, conflictingNote] } } });
      await db.scheduleOverride.deleteMany({ where: { reason: demo } });
    }
  }, 30_000);
});
