import { Transform } from 'class-transformer';
import { IsEmail, IsInt, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { ROMANIAN_PHONE } from '../../common/romanian-phone';

export const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NAME = /^(?!.*\p{Cc}).*\p{L}.*$/u;

const trimText = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class TokenDto {
  @IsUUID()
  token!: string;
}

export class ResendTokenDto {
  @Matches(/^[a-f0-9]{64}$/)
  resendToken!: string;
}

export class SlotBookingDto {
  @IsString()
  @Matches(UUID)
  serviceId!: string;

  @IsString()
  @Matches(UUID)
  specialistId!: string;

  @IsInt()
  @Min(0)
  @Max(Date.UTC(9999, 11, 30, 23, 59, 59, 999)) // Leave room for the local offset.
  slotUtcMs!: number;
}

export class ContactDto {
  @Transform(trimText)
  @IsString()
  @MaxLength(100)
  @Matches(NAME)
  firstName!: string;

  @Transform(trimText)
  @IsString()
  @MaxLength(100)
  @Matches(NAME)
  lastName!: string;

  @Transform(trimText)
  @IsString()
  @MaxLength(12)
  @Matches(ROMANIAN_PHONE)
  phone!: string;

  @Transform(trimText)
  @MaxLength(254)
  @IsEmail()
  email!: string;
}

export class PublicBookingDto extends ContactDto {
  @IsString()
  @Matches(UUID)
  serviceId!: string;

  @IsString()
  @Matches(UUID)
  specialistId!: string;

  @IsInt()
  @Min(0)
  @Max(Date.UTC(9999, 11, 30, 23, 59, 59, 999))
  slotUtcMs!: number;
}
