import { BadRequestException } from '@nestjs/common';

export const ROMANIAN_PHONE = /^\+40[237]\d{8}$/;

export function assertRomanianPhone(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !ROMANIAN_PHONE.test(value)) {
    throw new BadRequestException('Telefonul trebuie să fie în formatul +40 urmat de 9 cifre valide din România.');
  }
}
