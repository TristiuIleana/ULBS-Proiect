import { Injectable, NotFoundException } from '@nestjs/common';
import { randomToken } from '../client-access/password';
import { PrismaService } from '../prisma/prisma.service';
import { isStaffIdentity } from '../staff-access/staff-identities';
import { StaffUser, staffOrigin } from '../staff-access/staff-access.service';
import { serializeCalendar } from './calendar-export';

@Injectable()
export class StaffCalendarSubscriptionService {
  constructor(private readonly db: PrismaService) {}

  private url(token: string) {
    return new URL(`/api/calendar/ical/${token}.ics`, staffOrigin()).toString();
  }

  async getUrl(user: StaffUser) {
    const subscription = await this.db.staffCalendarSubscription.upsert({
      where: { staffId: user.id }, create: { staffId: user.id, token: randomToken() }, update: {},
      select: { token: true },
    });
    return { url: this.url(subscription.token) };
  }

  async regenerate(user: StaffUser) {
    const subscription = await this.db.staffCalendarSubscription.upsert({
      where: { staffId: user.id }, create: { staffId: user.id, token: randomToken() },
      update: { token: randomToken() }, select: { token: true },
    });
    return { url: this.url(subscription.token) };
  }

  async feed(token: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new NotFoundException();
    const subscription = await this.db.staffCalendarSubscription.findUnique({
      where: { token }, select: { staff: { select: { email: true, role: true, specialistCategory: true, id: true, firstName: true } } },
    });
    if (!subscription || !isStaffIdentity(subscription.staff)) throw new NotFoundException();

    const now = new Date();
    const recent = new Date(now.getTime() - 30 * 86_400_000);
    const events = await this.db.appointment.findMany({
      where: { specialistId: subscription.staff.id, OR: [
        { status: 'CONFIRMED', endTime: { gte: now } },
        { status: 'COMPLETED', autoCompletedAt: { not: null }, endTime: { gte: recent, lt: now } },
      ] },
      select: { id: true, startTime: true, endTime: true, updatedAt: true,
        service: { select: { name: true } }, specialist: { select: { firstName: true } } },
      orderBy: [{ startTime: 'asc' }, { id: 'asc' }],
    });
    return serializeCalendar(events);
  }
}
