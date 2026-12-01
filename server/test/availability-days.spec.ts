import { AvailabilityService } from '../src/modules/availability/availability.service';

const DATE = '2026-12-02';
const stages = [{ stageOrder: 1, durationMinutes: 20, isBusy: true }];

function prismaFor({
  now = Date.parse(`${DATE}T07:00:00Z`),
  override,
  blocks = [],
}: {
  now?: number;
  override?: { isWorking: boolean; startTime: string | null; endTime: string | null; reason: string | null; isFullDayPolicy: boolean };
  blocks?: { startTime: Date; endTime: Date; reason: string }[];
} = {}) {
  jest.spyOn(Date, 'now').mockReturnValue(now);
  return {
    scheduleOverride: {
      findUnique: jest.fn().mockImplementation(({ where }: { where: { specialistId_date: { date: string } } }) =>
        Promise.resolve(where.specialistId_date.date === DATE ? override ?? null : null)),
    },
    specialistSchedule: {
      findUnique: jest.fn().mockResolvedValue({ isWorking: true, startTime: '09:00', endTime: '19:00' }),
    },
    appointmentStage: { findMany: jest.fn().mockResolvedValue([]) },
    waitlistOfferStage: { findMany: jest.fn().mockResolvedValue([]) },
    staffTimeBlock: { findMany: jest.fn().mockResolvedValue(blocks) },
  } as any;
}

describe('AvailabilityService.getDays()', () => {
  afterEach(() => jest.restoreAllMocks());

  it('marks a working day with no future slots as full, even when its hours have passed', async () => {
    const prisma = prismaFor({ now: Date.parse(`${DATE}T17:00:00Z`) });
    const { days } = await new AvailabilityService(prisma).getDays('specialist', DATE, stages);

    expect(days[0]).toMatchObject({ date: DATE, status: 'full', schedule: {
      source: 'weekly', isWorking: true, startTime: '09:00', endTime: '19:00', reason: null,
    } });
    expect(days[0].choices).toHaveLength(0);
  });

  it('keeps an admin non-working override closed and returns its reason', async () => {
    const prisma = prismaFor({ override: {
      isWorking: false, startTime: null, endTime: null, reason: 'Concediu', isFullDayPolicy: false,
    } });
    const { days } = await new AvailabilityService(prisma).getDays('specialist', DATE, stages);

    expect(days[0]).toMatchObject({ date: DATE, status: 'closed', schedule: {
      source: 'override', isWorking: false, startTime: null, endTime: null, reason: 'Concediu',
    } });
  });

  it('returns reduced override hours and local time-block details', async () => {
    const prisma = prismaFor({
      override: { isWorking: true, startTime: '09:00', endTime: '13:00', reason: 'Program redus', isFullDayPolicy: false },
      blocks: [{ startTime: new Date(`${DATE}T08:00:00Z`), endTime: new Date(`${DATE}T09:00:00Z`), reason: 'Pauză tehnică' }],
    });
    const { days } = await new AvailabilityService(prisma).getDays('specialist', DATE, stages);

    expect(days[0]).toMatchObject({ status: 'available', schedule: {
      source: 'override', isWorking: true, startTime: '09:00', endTime: '13:00', reason: 'Program redus',
    }, timeBlocks: [{ startTime: '10:00', endTime: '11:00', reason: 'Pauză tehnică' }] });
  });
});
