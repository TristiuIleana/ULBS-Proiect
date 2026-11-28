import type { Appointment } from '@prisma/client';
import { formatInTimeZone } from 'date-fns-tz';
import { SALON_TZ } from '../availability/availability.service';

export function canMarkNoShow(booking: Pick<Appointment, 'status' | 'endTime' | 'autoCompletedAt'>, now: number) {
  if (booking.endTime.getTime() > now) return false;
  if (booking.status !== 'CONFIRMED' && !(booking.status === 'COMPLETED' && booking.autoCompletedAt)) return false;
  return formatInTimeZone(booking.endTime, SALON_TZ, 'yyyy-MM-dd') === formatInTimeZone(now, SALON_TZ, 'yyyy-MM-dd');
}
