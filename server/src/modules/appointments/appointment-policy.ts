export function bookingChangeNoticeHours() {
  const configured = Number(process.env.BOOKING_CHANGE_NOTICE_HOURS ?? 24);
  return Number.isInteger(configured) && configured >= 0 && configured <= 720 ? configured : 24;
}
