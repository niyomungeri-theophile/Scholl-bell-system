export interface InquiryRateBucket {
  windowStartedAtMs: number;
  count: number;
}

export function nextInquiryRateBucket(
  current: unknown,
  nowMs: number,
  windowMs = 15 * 60_000,
  maxRequests = 5
): InquiryRateBucket | undefined {
  if (
    current &&
    typeof current === 'object' &&
    'windowStartedAtMs' in current &&
    'count' in current &&
    typeof current.windowStartedAtMs === 'number' &&
    typeof current.count === 'number' &&
    Number.isFinite(current.windowStartedAtMs) &&
    current.windowStartedAtMs <= nowMs &&
    Number.isInteger(current.count) &&
    current.count >= 0 &&
    nowMs - current.windowStartedAtMs < windowMs
  ) {
    if (current.count >= maxRequests) return undefined;
    return { windowStartedAtMs: current.windowStartedAtMs, count: current.count + 1 };
  }

  return { windowStartedAtMs: nowMs, count: 1 };
}
