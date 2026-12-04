import assert from 'node:assert/strict';
import test from 'node:test';
import { nextInquiryRateBucket } from '../backend/inquiryRateLimit.ts';

test('allows five requests and blocks the next request in the same window', () => {
  let bucket: unknown;
  for (let count = 1; count <= 5; count++) {
    bucket = nextInquiryRateBucket(bucket, 1_000);
    assert.deepEqual(bucket, { windowStartedAtMs: 1_000, count });
  }

  assert.equal(nextInquiryRateBucket(bucket, 1_001), undefined);
});

test('starts a new window after fifteen minutes', () => {
  assert.deepEqual(
    nextInquiryRateBucket({ windowStartedAtMs: 1_000, count: 5 }, 901_000),
    { windowStartedAtMs: 901_000, count: 1 }
  );
});

test('resets malformed stored bucket data', () => {
  assert.deepEqual(nextInquiryRateBucket({ count: 'many' }, 5_000), {
    windowStartedAtMs: 5_000,
    count: 1,
  });
});

test('resets a bucket with a future timestamp or invalid count', () => {
  assert.deepEqual(nextInquiryRateBucket({ windowStartedAtMs: 6_000, count: 5 }, 5_000), {
    windowStartedAtMs: 5_000,
    count: 1,
  });
  assert.deepEqual(nextInquiryRateBucket({ windowStartedAtMs: 1_000, count: -1 }, 5_000), {
    windowStartedAtMs: 5_000,
    count: 1,
  });
});
