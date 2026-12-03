import { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { AppointmentsService, bookingStages } from '../src/modules/appointments/appointments.service';
import { hashPassword } from '../src/modules/client-access/password';
import { PrismaService } from '../src/modules/prisma/prisma.service';

const integration = process.env.RUN_POSTGRES_TESTS === '1' ? describe : describe.skip;
const origin = process.env.PUBLIC_WEB_ORIGIN || 'http://localhost:17173';

integration('Sprint 4 staff and reception', () => {
  let app: INestApplication;
  let db: PrismaService;
  let ioana: Awaited<ReturnType<PrismaService['user']['findFirstOrThrow']>>;
  let ana: typeof ioana;
  let brows: string;
  let makeup: string;
  let ioanaId: string;
  let anaId: string;
  let anaFinished: string;
  const created: string[] = [];
  const password = randomUUID();
  const api = () => request(app.getHttpServer());
  const login = async (email: string) => {
    const agent = request.agent(app.getHttpServer());
    const response = await agent.post('/api/staff/login').set('Origin', origin).send({ email, password }).expect(200);
    expect(response.headers['set-cookie'][0]).toMatch(/httponly/i);
    return agent;
  };

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication();
    await app.init();
    for (const job of app.get(SchedulerRegistry).getCronJobs().values()) job.stop();
    db = app.get(PrismaService);
    ioana = await db.user.findFirstOrThrow({ where: { role: 'ADMIN', specialistCategory: 'BROWS' } });
    ana = await db.user.findFirstOrThrow({ where: { role: 'SPECIALIST', specialistCategory: 'MAKEUP' } });
    const passwordHash = await hashPassword(password);
    await db.user.updateMany({ where: { id: { in: [ioana.id, ana.id] } }, data: { passwordHash } });
    brows = (await db.service.findFirstOrThrow({ where: { category: 'BROWS', totalDurationMinutes: 20 } })).id;
    makeup = (await db.service.findFirstOrThrow({ where: { category: 'MAKEUP', totalDurationMinutes: 75 } })).id;
    async function create(specialistId: string, serviceId: string, start: string, end: string) {
      const row = await db.appointment.create({ data: {
        specialistId, serviceId, startTime: new Date(start), endTime: new Date(end), status: 'CONFIRMED',
        totalPriceRon: 50, guestFirstName: 'Test', guestLastName: 'Calendar', guestPhone: '0700000000',
        guestEmail: `${randomUUID()}@example.test`,
      } });
      created.push(row.id);
      return row.id;
    }
    ioanaId = await create(ioana.id, brows, '2098-04-14T10:00Z', '2098-04-14T10:20Z');
    anaId = await create(ana.id, makeup, '2098-04-14T10:00Z', '2098-04-14T11:15Z');
    const now = Date.now();
    anaFinished = await create(ana.id, makeup, new Date(now - 3_600_000).toISOString(), new Date(now).toISOString());
  });

  afterAll(async () => {
    try {
      if (db) {
        await db.appointment.deleteMany({ where: { id: { in: created } } });
        for (const user of [ioana, ana].filter(Boolean)) {
          await db.user.update({ where: { id: user.id }, data: { passwordHash: user.passwordHash } });
        }
      }
    } finally {
      await app?.close();
    }
  });

  it('uses a dedicated session for only the two fixed staff identities', async () => {
    const staff = await login('ana@admin.com');
    await staff.get('/api/staff/session').expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ id: ana.id, role: 'SPECIALIST' });
    });
    await api().post('/api/staff/login').set('Origin', origin).send({ email: 'unknown@example.test', password }).expect(401);
    await api().post('/api/client/login').send({ email: 'ana@admin.com', password }).expect(401);
    await staff.post('/api/staff/logout').set('Origin', origin).expect(200);
    await staff.get('/api/staff/session').expect(401);
  });

  it('marks staff cookies Secure behind an HTTPS reverse proxy', async () => {
    const response = await api().post('/api/staff/login').set('Origin', origin)
      .set('X-Forwarded-Proto', 'https').send({ email: 'ana@admin.com', password }).expect(200);
    expect(response.headers['set-cookie'][0]).toMatch(/; secure/i);
  });

  it('accepts localhost login over HTTP and omits Secure for the local cookie', async () => {
    const response = await api().post('/api/staff/login').set('Origin', 'http://localhost:17173')
      .send({ email: 'ana@admin.com', password }).expect(200);
    expect(response.headers['set-cookie'][0]).not.toMatch(/; secure/i);
  });

  it('keeps all global reads and writes away from Ana, including direct IDs and export', async () => {
    const staff = await login('ana@admin.com');
    const day = { date: '2098-04-14', view: 'day' };
    await staff.get('/api/staff/appointments').query({ ...day, specialistId: ioana.id }).expect(400);
    const list = await staff.get('/api/staff/appointments').query(day).expect(200);
    expect(list.body.appointments.map((row: { id: string }) => row.id)).toEqual([anaId]);
    await staff.get(`/api/staff/appointments/${ioanaId}`).expect(404);
    await staff.post(`/api/staff/appointments/${ioanaId}/complete`).set('Origin', origin).expect(404);
    for (const route of ['/appointments', '/calendar.ics', '/waitlist', '/slots']) {
      await staff.get(`/api/staff/reception${route}`).query(day).expect(403);
    }
    await staff.post('/api/staff/reception/appointments').set('Origin', origin).send({}).expect(403);
    await staff.post(`/api/admin/appointments/${anaId}/cancel`).set('Origin', origin).expect(403);
    const exported = await staff.get('/api/staff/calendar.ics').query(day).expect(200);
    expect(exported.text).toContain(anaId);
    expect(exported.text).not.toContain(ioanaId);
    expect(exported.text).not.toContain('0700000000');
  });

  it('marks ended visits, rejects premature status changes, and lets Ioana read both calendars', async () => {
    const employee = await login('ana@admin.com');
    await employee.post(`/api/staff/appointments/${anaId}/complete`).set('Origin', origin).expect(409);
    await employee.post(`/api/staff/appointments/${anaFinished}/no-show`).set('Origin', origin)
      .expect(200).expect(({ body }) => expect(body.status).toBe('NO_SHOW'));
    await employee.post(`/api/staff/appointments/${anaFinished}/no-show`).set('Origin', origin).expect(200);
    const admin = await login('ioana@admin.com');
    const day = { date: '2098-04-14', view: 'day' };
    const list = await admin.get('/api/staff/reception/appointments').query(day).expect(200);
    expect(list.body.appointments.map((row: { id: string }) => row.id).sort()).toEqual([ioanaId, anaId].sort());
    const exported = await admin.get('/api/staff/reception/calendar.ics').query({ ...day, specialistId: ioana.id }).expect(200);
    expect(exported.text).toContain(ioanaId);
    expect(exported.text).not.toContain(anaId);
  });

  it('shows future visits as active and exports unexpired pending visits only from the personal agenda', async () => {
    const now = Date.now();
    const addVisit = async (status: 'PENDING_CONFIRMATION' | 'COMPLETED' | 'CANCELLED', hour: number, createdAt: number) => {
      const { id } = await db.appointment.create({ data: {
        specialistId: ana.id, serviceId: makeup, status, createdAt: new Date(createdAt),
        startTime: new Date(Date.UTC(2098, 3, 25, hour)), endTime: new Date(Date.UTC(2098, 3, 25, hour + 1)),
        totalPriceRon: 75, guestFirstName: 'Test', guestLastName: 'Calendar', guestPhone: '0700000000',
        guestEmail: `${randomUUID()}@example.test`,
      } });
      created.push(id);
      return id;
    };
    const pending = await addVisit('PENDING_CONFIRMATION', 7, now);
    const expired = await addVisit('PENDING_CONFIRMATION', 8, now - 60 * 60_000);
    const cancelled = await addVisit('CANCELLED', 9, now);
    const prematurelyCompleted = await addVisit('COMPLETED', 10, now);
    const employee = await login('ana@admin.com');
    const admin = await login('ioana@admin.com');
    const date = '2098-04-25';
    const detail = await employee.get(`/api/staff/appointments/${prematurelyCompleted}`).expect(200);
    expect(detail.body).toMatchObject({ status: 'CONFIRMED', canMarkNoShow: false });
    for (const view of ['day', 'week']) {
      const list = await employee.get('/api/staff/appointments').query({ date, view }).expect(200);
      expect(list.body.appointments).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: prematurelyCompleted, status: 'CONFIRMED' }),
        expect.objectContaining({ id: pending, status: 'PENDING_CONFIRMATION' }),
        expect.objectContaining({ id: expired, status: 'CANCELLED' }),
      ]));
      const file = await employee.get('/api/staff/calendar.ics').query({ date, view }).expect(200);
      expect(file.headers['content-type']).toMatch(/^text\/calendar/);
      expect(file.headers['content-disposition']).toMatch(/attachment.*\.ics/);
      const events = file.text.split('BEGIN:VEVENT\r\n').slice(1);
      expect(events).toHaveLength(2);
      expect(events.find(event => event.includes(pending))).toContain('STATUS:TENTATIVE\r\n');
      expect(file.text).toContain(prematurelyCompleted);
      expect(file.text).not.toContain(expired);
      expect(file.text).not.toContain(cancelled);
    }
    await admin.get('/api/staff/reception/calendar.ics').query({ date }).expect(404);
  });

  it('synchronizes exactly at end time across concurrent calendar and report reads, then accepts a same-day correction', async () => {
    const now = Date.parse('2094-05-14T10:00:00Z');
    const fixture = async (end: number) => {
      const row = await db.appointment.create({ data: {
        specialistId: ana.id, serviceId: makeup, status: 'CONFIRMED',
        startTime: new Date(end - 3_600_000), endTime: new Date(end), totalPriceRon: 75,
        guestFirstName: 'Test', guestLastName: 'Sincronizare', guestPhone: '0700000000',
        stages: { create: { specialistId: ana.id, stageOrder: 1, isBusy: false,
          startTime: new Date(end - 3_600_000), endTime: new Date(end), status: 'CONFIRMED' } },
      } });
      created.push(row.id);
      return row.id;
    };
    const due = await fixture(now);
    const future = await fixture(now + 1);
    const historic = await fixture(now - 86_400_000);
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const employee = await login('ana@admin.com');
      const admin = await login('ioana@admin.com');
      const [personal, reception, reports] = await Promise.all([
        employee.get('/api/staff/appointments').query({ date: '2094-05-14' }).expect(200),
        admin.get('/api/staff/reception/appointments').query({ date: '2094-05-14' }).expect(200),
        admin.get('/api/staff/reports').query({ specialistId: ana.id }).expect(200),
      ]);
      for (const response of [personal, reception]) {
        expect(response.body.appointments).toEqual(expect.arrayContaining([
          expect.objectContaining({ id: due, status: 'COMPLETED', canMarkNoShow: true }),
          expect.objectContaining({ id: future, status: 'CONFIRMED', canMarkNoShow: false }),
        ]));
      }
      expect(reports.body.kpis).toMatchObject({ completed: 2, noShows: 0, netBani: 15000 });
      expect(await db.appointmentStage.findFirst({ where: { appointmentId: due } }))
        .toMatchObject({ status: 'COMPLETED' });
      await employee.post(`/api/staff/appointments/${historic}/no-show`).set('Origin', origin).expect(409);
      await employee.post(`/api/staff/appointments/${due}/no-show`).set('Origin', origin).expect(200)
        .expect(({ body }) => expect(body.status).toBe('NO_SHOW'));
      expect(await db.appointmentStage.findFirst({ where: { appointmentId: due } })).toMatchObject({ status: 'NO_SHOW' });
      await admin.get('/api/staff/reports').query({ specialistId: ana.id }).expect(200)
        .expect(({ body }) => expect(body.kpis).toMatchObject({ completed: 1, noShows: 1, netBani: 7500 }));
      clock.mockReturnValue(now + 1);
      expect(app.get(SchedulerRegistry).getCronJob('appointment-auto-completion')).toBeDefined();
      await app.get(AppointmentsService).completeEndedAppointments();
      expect(await db.appointment.findUnique({ where: { id: future }, select: { status: true } }))
        .toEqual({ status: 'COMPLETED' });
    } finally {
      clock.mockRestore();
      await db.appointment.deleteMany({ where: { id: { in: [due, future, historic] } } });
    }
  });

  it('reallocates the loyalty discount after correcting an automatic completion', async () => {
    const client = await db.user.create({ data: {
      email: `${randomUUID()}@example.test`, firstName: 'Test', lastName: 'Fidelizare', phone: '0700000000',
    } });
    const now = Date.parse('2094-06-14T10:00:00Z');
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const employee = await login('ana@admin.com');
      const visits = [];
      for (const days of [-5, -4, -3, -2, 0, 1]) {
        const endTime = new Date(now + 86_400_000 * days);
        visits.push(await db.appointment.create({ data: {
          clientId: client.id, specialistId: ana.id, serviceId: makeup, endTime,
          startTime: new Date(endTime.getTime() - 3_600_000), status: days < 0 ? 'COMPLETED' : 'CONFIRMED',
          totalPriceRon: 100, basePriceRon: 100,
        } }));
      }
      const due = visits[4].id;
      const future = visits[5].id;
      const discount = async (id: string) => (await db.appointment.findUniqueOrThrow({ where: { id } })).loyaltyDiscountRon.toNumber();
      await employee.get('/api/staff/appointments').query({ date: '2094-06-14' }).expect(200);
      expect(await discount(due)).toBe(10);
      expect(await discount(future)).toBe(0);
      await employee.post(`/api/staff/appointments/${due}/no-show`).set('Origin', origin).expect(200);
      expect(await discount(future)).toBe(10);
      expect((await db.user.findUniqueOrThrow({ where: { id: client.id } })).lateCancellationCount).toBe(0);
    } finally {
      clock.mockRestore();
      await db.appointment.deleteMany({ where: { clientId: client.id } });
      await db.user.delete({ where: { id: client.id } });
    }
  });

  it('lets Ioana book directly with a name and phone', async () => {
    const admin = await login('ioana@admin.com');
    await admin.post('/api/staff/reception/appointments').set('Origin', origin).send({
      specialistId: ana.id, serviceId: makeup, slotUtcMs: Date.parse('2098-04-15T10:00Z'),
      firstName: 'Test', lastName: 'Recepție', phone: '0700000001',
    }).expect(400);
    const booked = await admin.post('/api/staff/reception/appointments').set('Origin', origin).send({
      specialistId: ana.id, serviceId: makeup, slotUtcMs: Date.parse('2098-04-15T10:00Z'),
      firstName: 'Test', lastName: 'Recepție', phone: '+40743018896',
    }).expect(201);
    created.push(booked.body.id);
    expect(booked.body.status).toBe('CONFIRMED');
    expect(await db.appointmentStage.count({ where: { appointmentId: booked.body.id, status: 'CONFIRMED' } })).toBe(1);
  });

  it.each([
    ['public', '2099-02-02'],
    ['reception', '2099-02-03'],
  ] as const)('keeps a 09:00 lamination booked through %s exclusive until 10:30', async (channel, date) => {
    const admin = await login('ioana@admin.com');
    const lamination = await db.service.findFirstOrThrow({ where: { category: 'BROWS', isSplit: true } });
    const payload = (serviceId: string, time: string) => ({
      specialistId: ioana.id, serviceId, slotUtcMs: Date.parse(`${date}T${time}:00+02:00`),
      firstName: 'Test', lastName: 'Laminare', phone: '+40700000000', email: `${randomUUID()}@example.test`,
    });
    async function book(via: 'public' | 'reception', serviceId: string, time: string) {
      const request = via === 'public' ? api().post('/api/bookings')
        : admin.post('/api/staff/reception/appointments').set('Origin', origin);
      const response = await request.send(payload(serviceId, time));
      if (response.status === 201) created.push(response.body.id);
      return response;
    }

    const first = await book(channel, lamination.id, '09:00');
    expect(first.status).toBe(201);
    const booking = await db.appointment.findUniqueOrThrow({ where: { id: first.body.id },
      include: { stages: { orderBy: { stageOrder: 'asc' } } } });
    const intervals = [
      ['09:00', '09:15', true], ['09:15', '09:35', false], ['09:35', '09:50', true],
      ['09:50', '10:15', false], ['10:15', '10:30', true],
    ] as const;
    const utcDate = (time: string) => new Date(`${date}T${time}:00+02:00`);
    expect(booking.startTime).toEqual(utcDate('09:00'));
    expect(booking.endTime).toEqual(utcDate('10:30'));
    expect(booking.stages.map(({ startTime, endTime, isBusy }) => [startTime, endTime, isBusy]))
      .toEqual(intervals.map(([start, end, busy]) => [utcDate(start), utcDate(end), busy]));
    if (channel === 'public') expect(first.body.endsAtLocal.slice(11, 16)).toBe('10:30');

    const query = { date, specialistId: ioana.id, serviceId: lamination.id };
    const publicSlots = await api().get('/api/availability').query(query).expect(200);
    const deskSlots = await admin.get('/api/staff/reception/slots').query(query).expect(200);
    expect(publicSlots.body.slots[0]?.localIso.slice(11, 16)).toBe('10:30');
    expect(deskSlots.body.slots[0]?.localIso.slice(11, 16)).toBe('10:30');

    for (const time of ['09:15', '09:50']) {
      expect((await book('public', lamination.id, time)).status).toBe(409);
      expect((await book('reception', lamination.id, time)).status).toBe(409);
    }
    expect((await book('public', brows, '09:15')).status).toBe(201);
    expect((await book('reception', brows, '09:50')).status).toBe(201);
    expect((await book(channel, lamination.id, '10:30')).status).toBe(201);
  });

  it('keeps a Waitlist lamination exclusive while allowing its own priority claim', async () => {
    const date = '2099-02-04';
    const lamination = await db.service.findFirstOrThrow({ where: { category: 'BROWS', isSplit: true },
      include: { stages: { orderBy: { stageOrder: 'asc' } } } });
    const start = new Date(`${date}T09:00:00+02:00`);
    const token = randomUUID();
    const entry = await db.waitlistEntry.create({ data: {
      specialistId: ioana.id, serviceId: lamination.id, desiredDate: date, status: 'NOTIFIED',
      priorityToken: token, offeredStartAt: start, expiresAt: new Date(Date.now() + 30 * 60_000),
      guestFirstName: 'Test', guestLastName: 'Waitlist', guestPhone: '+40700000000', guestEmail: `${randomUUID()}@example.test`,
      offerStages: { create: bookingStages(start.getTime(), ioana.id, lamination.stages)
        .filter(stage => stage.isBusy).map(({ startTime, endTime }) => ({ startTime, endTime })) },
    } });
    try {
      const slots = await api().get('/api/availability')
        .query({ date, specialistId: ioana.id, serviceId: lamination.id }).expect(200);
      expect(slots.body.slots[0]?.localIso.slice(11, 16)).toBe('10:30');
      const claim = await api().post('/api/waitlist/claim').send({ token }).expect(201);
      created.push(claim.body.id);
      expect(claim.body.endsAtLocal.slice(11, 16)).toBe('10:30');
    } finally {
      await db.waitlistEntry.delete({ where: { id: entry.id } });
    }
  });
});
