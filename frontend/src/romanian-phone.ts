export const romanianNationalPhone = /^[237]\d{8}$/;
export const romanianPhoneError = 'Introdu un număr valid: 9 cifre după +40, începând cu 2, 3 sau 7.';

function stripPhonePrefix(value: string) {
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('40')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

export function nationalPhoneDigits(value: string) {
  return stripPhonePrefix(value).slice(0, 9);
}

export function toRomanianPhone(value: string) {
  const digits = stripPhonePrefix(value);
  if (!romanianNationalPhone.test(digits)) throw new Error(romanianPhoneError);
  return `+40${digits}`;
}
