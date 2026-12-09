import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hashKeypadPin,
  isValidKeypadPin,
  matchesKeypadPinHash,
  normalizeKeypadSchoolKey,
} from '../backend/keypadPin.ts';

test('normalizes school names to the firmware keypad hash key', () => {
  assert.equal(normalizeKeypadSchoolKey('  Bell Craft School  '), 'BELL_CRAFT_SCHOOL');
  assert.equal(normalizeKeypadSchoolKey('***'), 'SCHOOL');
});

test('accepts only 4 to 8 digit keypad PINs', () => {
  assert.equal(isValidKeypadPin('1234'), true);
  assert.equal(isValidKeypadPin('12345678'), true);
  assert.equal(isValidKeypadPin('123'), false);
  assert.equal(isValidKeypadPin('123456789'), false);
  assert.equal(isValidKeypadPin('12a4'), false);
});

test('matches PINs against the school-scoped firmware hash', () => {
  const schoolKey = normalizeKeypadSchoolKey('Bell Craft School');
  const hash = hashKeypadPin('123456', schoolKey);

  assert.equal(matchesKeypadPinHash('123456', schoolKey, hash), true);
  assert.equal(matchesKeypadPinHash('654321', schoolKey, hash), false);
  assert.equal(matchesKeypadPinHash('123456', 'OTHER_SCHOOL', hash), false);
  assert.equal(matchesKeypadPinHash('123456', schoolKey, 'invalid'), false);
});
