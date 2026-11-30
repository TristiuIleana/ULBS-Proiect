import { AppointmentStatus, Prisma, ServiceCategory } from '@prisma/client';
import { bookingStages, lockSpecialist } from '../src/modules/appointments/appointments.service';
import { AvailabilityService } from '../src/modules/availability/availability.service';
import { ShiftWindow } from '../src/modules/availability/availability.types';
import { PrismaService } from '../src/modules/prisma/prisma.service';

const marker = 'Demonstrație Waitlist';
const opening = '09:00';
const closing = '17:00';
const dayLimit = 3;
const searchDays = 28;
const minuteMs = 60_000;
const dayMs = 24 * 60 * minuteMs;
const guests = ['Mara', 'Irina', 'Sonia', 'Clara', 'Daria', 'Alina', 'Iris', 'Oana'];

type DemoService = Prisma.ServiceGetPayload<{ include: { stages: true } }>;
type Specialist = { id: string; category: ServiceCategory };

function pack(services: DemoService[], minutes: number) {
  // Keep the longest fill that fits and cycle through services with a feasible remainder.
  const reachable = [true];
  for (let length = 1; length <= minutes; length++) {
    reachable[length] = services.some(service => reachable[length - service.totalDurationMinutes]);
  }
  const placements: { offset: number; service: DemoService }[] = [];
  let cursor = 0;
  let next = 0;
  for (let remaining = reachable.lastIndexOf(true); remaining > 0;) {
    const index = services.map((_, index) => (next + index) % services.length)
      .find(index => reachable[remaining - services[index].totalDurationMinutes])!;
    const service = services[index];
    const duration = service.totalDurationMinutes;
    placements.push({ offset: cursor, service });
    remaining -= duration;
    cursor += duration;
    next = (index + 1) % services.length;
  }
  return placements;
}

async function isFull(availability: AvailabilityService, tx: Prisma.TransactionClient, specialistId: string,
  shift: ShiftWindow, services: DemoService[]) {
  const choices = await Promise.all(services.map(service =>
    availability.getSlotChoices(specialistId, shift, service.stages, tx)));
  return choices.some(slots => slots.length > 0) && choices.every(slots => slots.every(slot => !slot.available));
}

export async function seedWaitlistDemo(prisma: PrismaService, specialists: Specialist[]) {
  const availability = new AvailabilityService(prisma);
  const today = Date.parse(availability.toLocalIso(Date.now()).slice(0, 10) + 'T00:00:00Z');
  const specialistIds = specialists.map(person => person.id);
  return prisma.$transaction(async tx => {
    // Use the same specialist locks and order as the staff seed and reservation paths.
    for (const { id } of specialists) await lockSpecialist(tx, id);
    const services = await tx.service.findMany({
      where: { isActive: true, category: { in: specialists.map(person => person.category) } },
      orderBy: { id: 'asc' }, include: { stages: { orderBy: { stageOrder: 'asc' } } },
    });
    const calendars = specialists.map(person => ({ ...person, services: services.filter(service =>
      service.category === person.category && service.stages.length > 0 && service.totalDurationMinutes > 0) }));
    const reusable: string[] = [];
    const empty: string[] = [];
    for (let offset = 1; offset <= searchDays && reusable.length < dayLimit; offset++) {
      const date = new Date(today + offset * dayMs).toISOString().slice(0, 10);
      const shift = availability.buildShiftWindow(date, opening, closing);
      const day = availability.buildShiftWindow(date, '00:00', '23:59');
      const [overrides, appointments, requests] = await Promise.all([
        tx.scheduleOverride.findMany({ where: { date, specialistId: { in: specialistIds } } }),
        tx.appointment.findMany({ where: { specialistId: { in: specialistIds },
          startTime: { lt: new Date(day.endMs + minuteMs) }, endTime: { gt: new Date(day.startMs) } },
          select: { specialistId: true, notes: true, status: true } }),
        tx.waitlistEntry.count({ where: { desiredDate: date, specialistId: { in: specialistIds } } }),
      ]);
      const demoDay = overrides.length === specialists.length && overrides.every(row =>
        row.reason === marker && row.isWorking && row.startTime === opening && row.endTime === closing);
      if (demoDay && appointments.every(row => row.notes === marker && row.status === AppointmentStatus.CONFIRMED)) {
        const full = await Promise.all(calendars.map(person =>
          isFull(availability, tx, person.id, shift, person.services)));
        if (full.every(Boolean)) reusable.push(date);
      } else if (empty.length < dayLimit && !overrides.length && !appointments.length && !requests) {
        const regular = await Promise.all(specialists.map(person => availability.resolveShiftWindow(person.id, date, tx)));
        if (regular.every(window => window && window.startMs <= shift.startMs && window.endMs >= shift.endMs)) empty.push(date);
      }
    }

    const selected = empty.slice(0, dayLimit - reusable.length);
    if (reusable.length + selected.length < 2) {
      throw new Error('Waitlist demo requires two suitable working days within the next four weeks.');
    }
    for (const date of selected) {
      const shift = availability.buildShiftWindow(date, opening, closing);
      for (const specialist of calendars) {
        const schedule = pack(specialist.services, (shift.endMs - shift.startMs) / minuteMs);
        const continuous = specialist.services.filter(service => service.stages.every(stage => stage.isBusy));
        const visits = schedule.flatMap(({ offset, service }) => {
          const stages = bookingStages(shift.startMs + offset * minuteMs, specialist.id, service.stages);
          const splitVisits = stages.filter(stage => !stage.isBusy).flatMap(stage =>
            pack(continuous, (stage.endTime.getTime() - stage.startTime.getTime()) / minuteMs)
              .map(({ offset, service }) => ({
                service, stages: bookingStages(stage.startTime.getTime() + offset * minuteMs, specialist.id, service.stages),
              })));
          return [{ service, stages }, ...splitVisits];
        });
        await tx.scheduleOverride.create({ data: {
          specialistId: specialist.id, date, isWorking: true, startTime: opening, endTime: closing, reason: marker,
        } });
        for (const [index, { service, stages }] of visits.entries()) {
          const status = AppointmentStatus.CONFIRMED;
          await tx.appointment.create({ data: {
            specialistId: specialist.id, serviceId: service.id, status, notes: marker,
            startTime: stages[0].startTime, endTime: stages[stages.length - 1].endTime,
            totalPriceRon: service.priceRon, basePriceRon: service.priceRon,
            guestFirstName: guests[index % guests.length], guestLastName: `Clientă demo ${index + 1}`, guestPhone: '0700000000',
            stages: { create: stages.map(stage => ({ ...stage, status })) },
          } });
        }
        if (!visits.length || !await isFull(availability, tx, specialist.id, shift, specialist.services)) {
          throw new Error('The active service catalog could not fill a Waitlist demo day.');
        }
      }
    }
    return [...reusable, ...selected].sort();
  }, { timeout: 30_000 });
}
