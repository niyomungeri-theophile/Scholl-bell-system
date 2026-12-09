import assert from 'node:assert/strict';
import test from 'node:test';
import { getScheduledLampState } from '../frontend/utils/lampSchedule';

function atUtc(hour: number, minute: number): number {
  return Date.UTC(2026, 11, 4, hour, minute);
}

test('lamp schedule handles an ordinary daytime window and its exclusive end', () => {
  assert.equal(getScheduledLampState(atUtc(9, 0), '08:00', '18:00', 0), true);
  assert.equal(getScheduledLampState(atUtc(18, 0), '08:00', '18:00', 0), false);
});

test('lamp schedule handles a window that crosses midnight', () => {
  assert.equal(getScheduledLampState(atUtc(23, 0), '20:00', '06:00', 0), true);
  assert.equal(getScheduledLampState(atUtc(5, 59), '20:00', '06:00', 0), true);
  assert.equal(getScheduledLampState(atUtc(6, 0), '20:00', '06:00', 0), false);
});

test('lamp schedule applies the configured timezone offset', () => {
  assert.equal(getScheduledLampState(atUtc(6, 0), '08:00', '18:00', 120), true);
});

test('lamp schedule is off for equal start and end times and unknown for invalid input', () => {
  assert.equal(getScheduledLampState(atUtc(12, 0), '08:00', '08:00', 0), false);
  assert.equal(getScheduledLampState(atUtc(12, 0), 'invalid', '08:00', 0), null);
});
