import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AppointmentsService } from '../src/modules/appointments/appointments.service';
import { ContactDto } from '../src/modules/appointments/public-booking.dto';
import { ClientAccessService } from '../src/modules/client-access/client-access.service';
import { WaitlistService } from '../src/modules/waitlist/waitlist.service';

const invalidPhones = [
  '0743018896', '+40123456789', '+4074301889', '+407430188960', '+40 743 018 896',
];

describe('Romanian phone validation', () => {
  it.each(invalidPhones)('rejects invalid phone format %s in contact DTOs', phone => {
    const dto = plainToInstance(ContactDto, {
      firstName: 'Test', lastName: 'Client', phone, email: 'client@example.test',
    });
    expect(validateSync(dto).some(error => error.property === 'phone')).toBe(true);
  });

  it('accepts a canonical Romanian mobile number in contact DTOs', () => {
    const dto = plainToInstance(ContactDto, {
      firstName: 'Test', lastName: 'Client', phone: '+40743018896', email: 'client@example.test',
    });
    expect(validateSync(dto).some(error => error.property === 'phone')).toBe(false);
  });

  it('rejects invalid phone numbers at appointment service entry', async () => {
    const service = new AppointmentsService({} as never, {} as never, {} as never);
    await expect(service.reserve({} as never, {
      specialistId: 'specialist', serviceId: 'service', slotUtcMs: Date.now() + 60_000,
      firstName: 'Test', lastName: 'Client', phone: '0700000000', email: 'client@example.test',
    } as never)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects invalid phone numbers at client registration service entry', async () => {
    const service = new ClientAccessService({} as never, {} as never);
    await expect(service.register({
      firstName: 'Test', lastName: 'Client', phone: '0700000000', email: 'client@example.test', password: 'password123',
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects invalid phone numbers at waitlist service entry', async () => {
    const service = new WaitlistService({} as never, {} as never, {} as never);
    await expect(service.enroll({
      firstName: 'Test', lastName: 'Client', phone: '0700000000', email: 'client@example.test',
      serviceId: 'service', specialistId: 'specialist', date: '2099-01-01', window: 'ANY',
    } as never)).rejects.toBeInstanceOf(BadRequestException);
  });
});
