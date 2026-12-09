import { createHash, timingSafeEqual } from 'node:crypto';

export function normalizeKeypadSchoolKey(schoolName: string): string {
  return (
    schoolName
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'SCHOOL'
  );
}

export function isValidKeypadPin(pin: string): boolean {
  return /^\d{4,8}$/.test(pin);
}

export function hashKeypadPin(pin: string, schoolKey: string): string {
  return createHash('sha256').update(`${pin}:${schoolKey}`).digest('hex');
}

export function matchesKeypadPinHash(pin: string, schoolKey: string, expectedHash: string): boolean {
  if (!/^[a-f\d]{64}$/i.test(expectedHash)) return false;
  const expected = Buffer.from(expectedHash, 'hex');
  const actual = Buffer.from(hashKeypadPin(pin, schoolKey), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
