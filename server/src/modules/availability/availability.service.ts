import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { Subject, filter } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { occupyingAppointment } from '../appointments/confirmation-deadline';
import {
  AvailableSlot,
  AvailabilityDay,
  BusyInterval,
  DayTimeBlock,
  DayScheduleInfo,
  ShiftWindow,
  StageTemplate,
} from './availability.types';
import { toZonedTime, fromZonedTime, formatInTimeZone } from 'date-fns-tz';

/** IANA timezone for the salon. All local times (schedules, display) use this. */
export const SALON_TZ = 'Europe/Bucharest';

/** Candidate slot resolution in milliseconds (5-minute grid). */
const SLOT_STEP_MS = 5 * 60 * 1000;

export const activeAppointmentStatuses: AppointmentStatus[] = ['PENDING_CONFIRMATION', 'CONFIRMED'];

export function releasedStageIntervals(stages: { startTime: Date; endTime: Date }[]): BusyInterval[] {
  const intervals: BusyInterval[] = stages.map(({ startTime, endTime }) => ({
    startMs: startTime.getTime(), endMs: endTime.getTime(),
  }));
  if (intervals.length > 1) {
    intervals.push({
      startMs: Math.min(...intervals.map(stage => stage.startMs)),
      endMs: Math.max(...intervals.map(stage => stage.endMs)),
      splitOnly: true,
    });
  }
  return intervals;
}

@Injectable()
export class AvailabilityService {
  private readonly updates = new Subject<{ specialistId: string; date: string }>();

  constructor(private readonly prisma: PrismaService) {}

  changes(specialistId: string) {
    return this.updates.pipe(filter(update => update.specialistId === specialistId));
  }

  invalidate(specialistId: string, startTime: Date) {
    this.updates.next({ specialistId, date: this.toLocalIso(startTime.getTime()).slice(0, 10) });
  }

  async getDays(specialistId: string, date: string, stages: StageTemplate[], appointmentId?: string): Promise<{ days: AvailabilityDay[] }> {
    const start = Date.parse(`${date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(start) ||
        date < '0001-01-01' || new Date(start).toISOString().slice(0, 10) !== date) {
      throw new BadRequestException('Data nu este validă.');
    }
    const dayMs = 86_400_000;
    const count = Math.min(6, 1 + (Date.UTC(9999, 11, 30) - start) / dayMs);
    const days = await Promise.all(Array.from({ length: count }, async (_, index) => {
      const day = new Date(start + index * dayMs).toISOString().slice(0, 10);
      const [resolved, timeBlocks] = await Promise.all([
        this.resolveSchedule(specialistId, day, this.prisma),
        this.getDayTimeBlocks(specialistId, day),
      ]);
      const { shift, schedule, isFullDay } = resolved;
      const choices = shift ? await this.getSlotChoices(specialistId, shift, stages, this.prisma, { appointmentId }) : [];
      const morning = choices.filter(slot => slot.localIso.slice(11, 16) < '13:00');
      const afternoon = choices.filter(slot => slot.localIso.slice(11, 16) >= '13:00');
      const group = (slots: typeof choices) => ({
        total: slots.length, free: slots.filter(slot => slot.available).length,
      });
      const status: AvailabilityDay['status'] = !schedule.isWorking ? 'closed' : choices.some(slot => slot.available) ? 'available' : 'full';
      return { date: day, status, isFullDay, schedule, timeBlocks, morning: group(morning),
        afternoon: group(afternoon), choices };
    }));
    return { days };
  }

  /**
   * Returns available start times (in SALON_TZ) for a given service, date and
   * specialist.
   *
   * Algorithm:
   * 1. Resolve the specialist's working shift for the given date in SALON_TZ → UTC
   *    bounds [W_start, W_end).
   * 2. Fetch pending and confirmed busy AppointmentStage intervals for the specialist
   *    within the shift window.
   * 3. Walk candidate start times in 5-minute steps from W_start to
   *    W_end − totalDuration. For each candidate T₀:
   *    a. Simulate stage intervals [T_{j-1}, T_j) for each stage j.
   *    b. For every busy stage, check for overlap with any booked busy interval.
   *    c. If no busy stage overlaps → T₀ is available.
   */
  async getAvailableSlots(
    specialistId: string,
    serviceId: string,
    date: string, // "YYYY-MM-DD"
  ): Promise<AvailableSlot[]> {
    // 1. Resolve shift window in UTC
    const shift = await this.resolveShiftWindow(specialistId, date);
    if (!shift) return [];

    // 2. Fetch service stages
    const service = await this.prisma.service.findUnique({
      where: { id: serviceId, isActive: true },
      include: { stages: { orderBy: { stageOrder: 'asc' } } },
    });
    if (!service) throw new NotFoundException(`Service ${serviceId} not found`);

    return this.getSlotsForShift(specialistId, shift, service.stages, this.prisma);
  }

  async getSlotsForShift(
    specialistId: string,
    shift: ShiftWindow,
    stages: StageTemplate[],
    db: Prisma.TransactionClient,
    omit: { appointmentId?: string; offerId?: string } = {},
    now = Date.now(),
  ): Promise<AvailableSlot[]> {
    const choices = await this.getSlotChoices(specialistId, shift, stages, db, omit, now);
    return choices.filter(slot => slot.available).map(({ utcMs, localIso }) => ({ utcMs, localIso }));
  }

  async getSlotChoices(
    specialistId: string,
    shift: ShiftWindow,
    stages: StageTemplate[],
    db: Prisma.TransactionClient,
    omit: { appointmentId?: string; offerId?: string } = {},
    now = Date.now(),
  ) {
    const latestStartMs = shift.endMs - stages.reduce((sum, stage) => sum + stage.durationMinutes * 60_000, 0);
    if (!stages.length || latestStartMs < now) return [];
    const split = stages.filter(stage => stage.isBusy).length > 1;
    const busyIntervals = await this.busyIntervals(specialistId, shift, db, omit, now, split);
    const slots: (AvailableSlot & { available: boolean })[] = [];

    for (
      let candMs = shift.startMs;
      candMs <= latestStartMs;
      candMs += SLOT_STEP_MS
    ) {
      if (candMs >= now) {
        slots.push({
          utcMs: candMs,
          localIso: this.toLocalIso(candMs),
          available: this.candidateFits(candMs, stages, busyIntervals),
        });
      }
    }

    return slots;
  }

  private async busyIntervals(
    specialistId: string,
    shift: ShiftWindow,
    db: Prisma.TransactionClient,
    omit: { appointmentId?: string; offerId?: string },
    now: number,
    split: boolean,
  ): Promise<BusyInterval[]> {
    const range = { startTime: { lt: new Date(shift.endMs) }, endTime: { gt: new Date(shift.startMs) } };
    const select = { startTime: true, endTime: true } as const;
    const [booked, held, blocks, visits, offers] = await Promise.all([
      db.appointmentStage.findMany({
        where: {
          ...range, specialistId, isBusy: true, status: { in: activeAppointmentStatuses },
          appointment: occupyingAppointment(now),
          appointmentId: omit.appointmentId ? { not: omit.appointmentId } : undefined,
        },
        select,
      }),
      db.waitlistOfferStage.findMany({
        where: {
          ...range,
          entry: {
            specialistId, status: 'NOTIFIED',
            id: omit.offerId ? { not: omit.offerId } : undefined,
          },
        },
        select,
      }),
      db.staffTimeBlock.findMany({ where: { ...range, specialistId }, select }),
      split ? db.appointment.findMany({
        where: {
          ...range, specialistId, ...occupyingAppointment(now),
          id: omit.appointmentId ? { not: omit.appointmentId } : undefined,
        },
        select: { ...select, _count: { select: { stages: { where: {
          isBusy: true, status: { in: activeAppointmentStatuses },
        } } } } },
      }) : [],
      split ? db.waitlistEntry.findMany({
        where: {
          specialistId, status: 'NOTIFIED', id: omit.offerId ? { not: omit.offerId } : undefined,
          offeredStartAt: range.startTime, offerStages: { some: { endTime: range.endTime } },
        },
        select: { offeredStartAt: true, offerStages: { orderBy: { endTime: 'desc' }, take: 2, select: { endTime: true } } },
      }) : [],
    ]);
    return [...booked, ...held].map(stage => ({
      startMs: stage.startTime.getTime(), endMs: stage.endTime.getTime(),
    })).concat(
      blocks.map(block => ({ startMs: block.startTime.getTime(), endMs: block.endTime.getTime(), blocksAllStages: true })),
      visits.filter(visit => visit._count.stages > 1).map(visit => ({
        startMs: visit.startTime.getTime(), endMs: visit.endTime.getTime(), splitOnly: true,
      })),
      offers.flatMap(offer => offer.offeredStartAt && offer.offerStages.length > 1 ? [{
        startMs: offer.offeredStartAt.getTime(), endMs: offer.offerStages[0].endTime.getTime(), splitOnly: true,
      }] : []),
    );
  }

  /**
   * Checks every busy stage, and keeps overlapping split visits out of each other's breaks.
   */
  candidateFits(
    candMs: number,
    stages: StageTemplate[],
    busyIntervals: BusyInterval[],
  ): boolean {
    let cursor = candMs;
    let busyStages = 0;
    for (const stage of stages) {
      const stageStart = cursor;
      const stageEnd = cursor + stage.durationMinutes * 60_000;
      if (stage.isBusy) busyStages++;

      for (const busy of busyIntervals) {
        if (busy.splitOnly || (!stage.isBusy && !busy.blocksAllStages)) continue;
        if (stageStart < busy.endMs && stageEnd > busy.startMs) {
          return false;
        }
      }

      cursor = stageEnd;
    }
    return busyStages < 2 || !busyIntervals.some(busy =>
      busy.splitOnly && candMs < busy.endMs && cursor > busy.startMs);
  }

  /**
   * Resolves the specialist's shift window for a given local date string.
   * Override → weekly schedule → null (closed).
   * Returns UTC ms bounds [startMs, endMs) or null if closed.
   */
  async resolveShiftWindow(
    specialistId: string,
    date: string, // "YYYY-MM-DD"
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<ShiftWindow | null> {
    return (await this.resolveSchedule(specialistId, date, db)).shift;
  }

  private async resolveSchedule(specialistId: string, date: string, db: Prisma.TransactionClient) {
    const override = await db.scheduleOverride.findUnique({
      where: { specialistId_date: { specialistId, date } },
    });
    const localDate = toZonedTime(new Date(`${date}T12:00:00Z`), SALON_TZ);
    const dayOfWeek = localDate.getDay();
    const weekly = await db.specialistSchedule.findUnique({
      where: { specialistId_dayOfWeek: { specialistId, dayOfWeek } },
    });

    if (override) {
      const isWorking = override.isWorking;
      const hasHours = Boolean(override.startTime && override.endTime);
      const isReduced = Boolean(isWorking && hasHours && weekly?.isWorking &&
        ((override.startTime as string) > weekly.startTime || (override.endTime as string) < weekly.endTime));
      return {
        shift: isWorking && hasHours ? this.buildShiftWindow(date, override.startTime!, override.endTime!) : null,
        isFullDay: override.isFullDayPolicy,
        schedule: { source: 'override', isWorking, isReduced, startTime: override.startTime,
          endTime: override.endTime, reason: override.reason } satisfies DayScheduleInfo,
      };
    }

    const isWorking = Boolean(weekly?.isWorking);
    return {
      shift: isWorking && weekly ? this.buildShiftWindow(date, weekly.startTime, weekly.endTime) : null,
      isFullDay: false,
      schedule: { source: 'weekly', isWorking, isReduced: false,
        startTime: isWorking && weekly ? weekly.startTime : null,
        endTime: isWorking && weekly ? weekly.endTime : null, reason: null } satisfies DayScheduleInfo,
    };
  }

  private async getDayTimeBlocks(specialistId: string, date: string): Promise<DayTimeBlock[]> {
    const nextDay = new Date(`${date}T00:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const dayStart = fromZonedTime(`${date}T00:00:00`, SALON_TZ);
    const dayEnd = fromZonedTime(`${nextDay.toISOString().slice(0, 10)}T00:00:00`, SALON_TZ);
    const blocks = await this.prisma.staffTimeBlock.findMany({
      where: { specialistId, startTime: { lt: dayEnd }, endTime: { gt: dayStart } },
      select: { startTime: true, endTime: true, reason: true }, orderBy: { startTime: 'asc' },
    });
    return blocks.map(block => ({
      startTime: formatInTimeZone(block.startTime, SALON_TZ, 'HH:mm'),
      endTime: formatInTimeZone(block.endTime, SALON_TZ, 'HH:mm'), reason: block.reason,
    }));
  }

  /**
   * Given a local date string ("YYYY-MM-DD") and local time strings ("09:00"),
   * builds a ShiftWindow with UTC ms bounds.
   */
  buildShiftWindow(
    date: string,
    startLocal: string,
    endLocal: string,
  ): ShiftWindow {
    // fromZonedTime converts "2026-11-20T09:00:00" interpreted in SALON_TZ to UTC
    const startMs = fromZonedTime(
      `${date}T${startLocal}:00`,
      SALON_TZ,
    ).getTime();
    const endMs = fromZonedTime(
      `${date}T${endLocal}:00`,
      SALON_TZ,
    ).getTime();
    return { startMs, endMs };
  }

  /** Formats a UTC ms timestamp as a local ISO string in SALON_TZ. */
  toLocalIso(utcMs: number): string {
    return formatInTimeZone(new Date(utcMs), SALON_TZ, "yyyy-MM-dd'T'HH:mm:ssxxx");
  }
}
