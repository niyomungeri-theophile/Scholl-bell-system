import type { Weekday } from '../types';

export function matchesRecurringScheduleDay(
  days: Weekday[],
  startTime: string,
  endTime: string,
  today: Weekday,
  previousDay: Weekday,
  currentTime: string
): boolean {
  if (days.includes(today)) return true;
  return endTime < startTime && currentTime <= endTime && days.includes(previousDay);
}

export function isRecurringScheduleActive(
  days: Weekday[],
  startTime: string,
  endTime: string,
  today: Weekday,
  previousDay: Weekday,
  currentTime: string
): boolean {
  if (endTime > startTime) {
    return days.includes(today) && currentTime >= startTime && currentTime < endTime;
  }
  if (endTime < startTime) {
    if (currentTime >= startTime) return days.includes(today);
    if (currentTime < endTime) return days.includes(previousDay);
    return false;
  }
  return days.includes(today) && currentTime === startTime;
}
