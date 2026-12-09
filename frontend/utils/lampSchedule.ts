export function getScheduledLampState(
  nowMs: number,
  startTime: string,
  endTime: string,
  timezoneOffsetMinutes: number
): boolean | null {
  const parseMinutes = (time: string): number | null => {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  };

  const start = parseMinutes(startTime);
  const end = parseMinutes(endTime);
  if (
    start === null ||
    end === null ||
    !Number.isFinite(nowMs) ||
    !Number.isFinite(timezoneOffsetMinutes)
  ) {
    return null;
  }
  if (start === end) return false;

  const localTime = new Date(nowMs + timezoneOffsetMinutes * 60_000);
  const currentMinute = localTime.getUTCHours() * 60 + localTime.getUTCMinutes();
  return start < end
    ? currentMinute >= start && currentMinute < end
    : currentMinute >= start || currentMinute < end;
}
