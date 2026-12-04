import assert from 'node:assert/strict';
import test from 'node:test';
import { isRecurringScheduleActive, matchesRecurringScheduleDay } from '../frontend/utils/scheduleTime';

test('overnight activity continues after midnight only from its selected previous day', () => {
  assert.equal(isRecurringScheduleActive(['Mon'], '23:00', '02:00', 'Tue', 'Mon', '01:59'), true);
  assert.equal(isRecurringScheduleActive(['Tue'], '23:00', '02:00', 'Tue', 'Mon', '01:00'), false);
  assert.equal(isRecurringScheduleActive(['Mon'], '23:00', '02:00', 'Tue', 'Mon', '02:00'), false);
});

test('overnight schedules are considered on their start day and through the end bell', () => {
  assert.equal(matchesRecurringScheduleDay(['Mon'], '23:00', '02:00', 'Mon', 'Sun', '23:00'), true);
  assert.equal(matchesRecurringScheduleDay(['Mon'], '23:00', '02:00', 'Tue', 'Mon', '02:00'), true);
  assert.equal(matchesRecurringScheduleDay(['Mon'], '23:00', '02:00', 'Tue', 'Mon', '02:01'), false);
});

test('daytime schedules do not carry into the next weekday', () => {
  assert.equal(isRecurringScheduleActive(['Mon'], '08:00', '09:00', 'Tue', 'Mon', '08:30'), false);
  assert.equal(isRecurringScheduleActive(['Tue'], '08:00', '09:00', 'Tue', 'Mon', '08:30'), true);
});
