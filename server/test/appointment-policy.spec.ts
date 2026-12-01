import { bookingChangeNoticeHours } from '../src/modules/appointments/appointment-policy';

describe('booking change notice policy', () => {
  const original = process.env.BOOKING_CHANGE_NOTICE_HOURS;
  afterEach(() => {
    if (original === undefined) delete process.env.BOOKING_CHANGE_NOTICE_HOURS;
    else process.env.BOOKING_CHANGE_NOTICE_HOURS = original;
  });

  it('defaults to the approved 24 hour threshold', () => {
    delete process.env.BOOKING_CHANGE_NOTICE_HOURS;
    expect(bookingChangeNoticeHours()).toBe(24);
  });

  it('reads a valid integer threshold from the environment', () => {
    process.env.BOOKING_CHANGE_NOTICE_HOURS = '12';
    expect(bookingChangeNoticeHours()).toBe(12);
  });

  it('falls back to 24 for invalid values', () => {
    process.env.BOOKING_CHANGE_NOTICE_HOURS = '1.5';
    expect(bookingChangeNoticeHours()).toBe(24);
  });
});
