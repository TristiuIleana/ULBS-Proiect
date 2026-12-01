import { BadRequestException, ConflictException, Injectable, NotFoundException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { fromZonedTime } from 'date-fns-tz';
import { SALON_TZ } from '../availability/availability.service';
import { strictBody } from '../client-access/client-access.controller';
import { PrismaService } from '../prisma/prisma.service';
import { StaffAdminGuard } from './staff-access.controller';
import { staffIdentities } from './staff-identities';
import { lockSpecialist } from '../appointments/appointments.service';
import { occupyingAppointment } from '../appointments/confirmation-deadline';

const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
function bounds(date: string, startTime: string, endTime: string) {
  if (!validDate(date) || !validTime(startTime) || !validTime(endTime) || startTime >= endTime) {
    throw new BadRequestException('Data sau interval orar invalid.');
  }
  return { start: fromZonedTime(`${date}T${startTime}:00`, SALON_TZ), end: fromZonedTime(`${date}T${endTime}:00`, SALON_TZ) };
}
class ExceptionDraft {
  @IsUUID() specialistId!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) fromDate!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) toDate!: string;
  @IsIn(['CLOSED', 'SHORT_SHIFT']) kind!: 'CLOSED' | 'SHORT_SHIFT';
  @IsString() @MaxLength(160) reason!: string;
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime?: string;
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) endTime?: string;
}
class BlockDraft {
  @IsUUID() specialistId!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime!: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) endTime!: string;
  @IsString() @MaxLength(160) reason!: string;
}
@Injectable()
export class StaffSchedulesService {
  constructor(private readonly db: PrismaService) {}
  private async specialist(id: string) {
    const user = await this.db.user.findFirst({ where: { id, email: { in: staffIdentities.map(x => x.email) }, role: { in: ['ADMIN', 'SPECIALIST'] } }, select: { id: true } });
    if (!user) throw new NotFoundException('Specialista nu a fost găsită.');
  }
  async weekly() {
    const specialists = await this.db.user.findMany({ where: { email: { in: staffIdentities.map(x => x.email) } },
      select: { id: true, firstName: true, specialistCategory: true, schedules: { orderBy: { dayOfWeek: 'asc' } } }, orderBy: { firstName: 'asc' } });
    return { specialists };
  }
  async exceptions(specialistId: string, fromDate: string, toDate: string) {
    if (!validDate(fromDate) || !validDate(toDate) || fromDate > toDate || (Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86_400_000 > 90) {
      throw new BadRequestException('Intervalul trebuie să fie valid și să nu depășească 90 de zile.');
    }
    await this.specialist(specialistId);
    return { exceptions: await this.db.scheduleOverride.findMany({ where: { specialistId, date: { gte: fromDate, lte: toDate }, isFullDayPolicy: false }, orderBy: { date: 'asc' } }) };
  }
  async saveExceptions(input: ExceptionDraft) {
    if (!validDate(input.fromDate) || !validDate(input.toDate) || input.fromDate > input.toDate) throw new BadRequestException('Intervalul de date nu este valid.');
    if (input.kind === 'SHORT_SHIFT' && (!input.startTime || !input.endTime)) throw new BadRequestException('Programul scurt necesită ora de început și de sfârșit.');
    if (input.kind === 'SHORT_SHIFT' && input.startTime! >= input.endTime!) throw new BadRequestException('Intervalul orar nu este valid.');
    const totalDays = (Date.parse(`${input.toDate}T00:00:00Z`) - Date.parse(`${input.fromDate}T00:00:00Z`)) / 86_400_000;
    if (totalDays > 90) throw new BadRequestException('Intervalul nu poate depăși 90 de zile.');
    const specialistId = input.specialistId;
    return this.db.$transaction(async tx => {
      await lockSpecialist(tx, specialistId);
      await this.specialist(specialistId);
      const dates = Array.from({ length: totalDays + 1 }, (_, i) => new Date(Date.parse(`${input.fromDate}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
      const existing = await tx.scheduleOverride.findMany({ where: { specialistId, date: { in: dates } } });
      if (existing.some(item => item.isFullDayPolicy)) throw new ConflictException('O excepție Zi Full nu poate fi modificată aici.');
      const workWindowFor = async (date: string) => {
        const schedule = await tx.specialistSchedule.findUnique({ where: { specialistId_dayOfWeek: { specialistId, dayOfWeek: new Date(`${date}T00:00:00Z`).getUTCDay() } } });
        return schedule?.isWorking ? bounds(date, schedule.startTime, schedule.endTime) : null;
      };
      for (const date of dates) {
        const proposed = input.kind === 'CLOSED' ? null : bounds(date, input.startTime!, input.endTime!);
        const current = await workWindowFor(date);
        if (proposed && (!current || proposed.start < current.start || proposed.end > current.end)) {
          throw new BadRequestException(`Programul scurt trebuie să rămână în orarul normal din ${date}.`);
        }
        const dayStart = fromZonedTime(`${date}T00:00:00`, SALON_TZ);
        const nextDate = new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
        const dayEnd = fromZonedTime(`${nextDate}T00:00:00`, SALON_TZ);
        const [visits, offers] = await Promise.all([
          tx.appointment.findMany({ where: { specialistId, status: { in: ['CONFIRMED', 'PENDING_CONFIRMATION'] },
            ...occupyingAppointment(Date.now()), startTime: { lt: dayEnd }, endTime: { gt: dayStart } },
          select: { startTime: true, endTime: true } }),
          tx.waitlistOfferStage.findMany({ where: { startTime: { lt: dayEnd }, endTime: { gt: dayStart },
            entry: { specialistId, status: 'NOTIFIED', expiresAt: { gt: new Date() } } },
          select: { startTime: true, endTime: true } }),
        ]);
        const outsideProposedHours = ({ startTime, endTime }: { startTime: Date; endTime: Date }) =>
          !proposed || startTime < proposed.start || endTime > proposed.end;
        if (visits.some(outsideProposedHours) || offers.some(outsideProposedHours)) {
          throw new ConflictException(`Există o programare care intră în conflict cu excepția din ${date}.`);
        }
      }
      const data = dates.map(date => ({ specialistId, date, isWorking: input.kind === 'SHORT_SHIFT',
        startTime: input.kind === 'SHORT_SHIFT' ? input.startTime : null, endTime: input.kind === 'SHORT_SHIFT' ? input.endTime : null,
        reason: input.reason.trim() || null, isFullDayPolicy: false }));
      for (const entry of data) {
        await tx.scheduleOverride.upsert({ where: { specialistId_date: { specialistId, date: entry.date } },
          create: entry, update: { isWorking: entry.isWorking, startTime: entry.startTime, endTime: entry.endTime, reason: entry.reason } });
      }
      return { saved: data.length };
    });
  }
  async deleteException(specialistId: string, date: string) {
    await this.db.$transaction(async tx => {
      await lockSpecialist(tx, specialistId);
      const result = await tx.scheduleOverride.deleteMany({ where: { specialistId, date, isFullDayPolicy: false } });
      if (!result.count) throw new NotFoundException('Excepția nu a fost găsită.');
    });
    return { deleted: true };
  }
  async blocks(fromDate: string, toDate: string, specialistId?: string) {
    if (!validDate(fromDate) || !validDate(toDate) || fromDate > toDate) throw new BadRequestException('Intervalul de date nu este valid.');
    return { timeBlocks: await this.db.staffTimeBlock.findMany({ where: {
      specialistId: specialistId || undefined, startTime: { lt: fromZonedTime(`${toDate}T23:59:59`, SALON_TZ) }, endTime: { gt: fromZonedTime(`${fromDate}T00:00:00`, SALON_TZ) },
    }, include: { specialist: { select: { firstName: true } } }, orderBy: { startTime: 'asc' } }) };
  }
  async createBlock(input: BlockDraft) {
    const { start, end } = bounds(input.date, input.startTime, input.endTime);
    await this.specialist(input.specialistId);
    return this.db.$transaction(async tx => {
      await lockSpecialist(tx, input.specialistId);
      const now = Date.now();
      const [appointment, block, offer] = await Promise.all([
        tx.appointment.findFirst({ where: { specialistId: input.specialistId, status: { in: ['CONFIRMED', 'PENDING_CONFIRMATION'] }, startTime: { lt: end }, endTime: { gt: start }, ...occupyingAppointment(now) }, select: { id: true } }),
        tx.staffTimeBlock.findFirst({ where: { specialistId: input.specialistId, startTime: { lt: end }, endTime: { gt: start } }, select: { id: true } }),
        tx.waitlistOfferStage.findFirst({ where: { startTime: { lt: end }, endTime: { gt: start },
          entry: { specialistId: input.specialistId, status: 'NOTIFIED', expiresAt: { gt: new Date(now) } } }, select: { id: true } }),
      ]);
      if (appointment || block || offer) throw new ConflictException('Intervalul se suprapune cu o programare, ofertă Waitlist sau altă blocare.');
      return tx.staffTimeBlock.create({ data: { specialistId: input.specialistId, startTime: start, endTime: end, reason: input.reason.trim() || 'Blocare manuală' } });
    });
  }
  async deleteBlock(id: string) {
    const block = await this.db.staffTimeBlock.findUnique({ where: { id }, select: { specialistId: true } });
    if (!block) throw new NotFoundException('Blocarea nu a fost găsită.');
    await this.db.$transaction(async tx => { await lockSpecialist(tx, block.specialistId); await tx.staffTimeBlock.delete({ where: { id } }); });
    return { deleted: true };
  }
}
@Controller('api/staff/schedules')
@UseGuards(StaffAdminGuard)
export class StaffSchedulesController {
  constructor(private readonly schedules: StaffSchedulesService) {}
  @Get() weekly() { return this.schedules.weekly(); }
  @Get('exceptions') exceptions(@Query('specialistId') specialistId: string, @Query('fromDate') fromDate: string, @Query('toDate') toDate: string) {
    return this.schedules.exceptions(specialistId, fromDate, toDate);
  }
  @Post('exceptions') saveException(@Body(strictBody) body: ExceptionDraft) { return this.schedules.saveExceptions(body); }
  @Delete('exceptions/:specialistId/:date') deleteException(@Param('specialistId', ParseUUIDPipe) specialistId: string, @Param('date') date: string) {
    return this.schedules.deleteException(specialistId, date);
  }
  @Get('time-blocks') blocks(@Query('fromDate') fromDate: string, @Query('toDate') toDate: string, @Query('specialistId') specialistId?: string) {
    return this.schedules.blocks(fromDate, toDate, specialistId);
  }
  @Post('time-blocks') createBlock(@Body(strictBody) body: BlockDraft) { return this.schedules.createBlock(body); }
  @Delete('time-blocks/:id') deleteBlock(@Param('id', ParseUUIDPipe) id: string) { return this.schedules.deleteBlock(id); }
}
