import 'dotenv/config';
import fs from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import type { RequestHandler, Response } from 'express';
import { nextInquiryRateBucket } from './inquiryRateLimit.ts';
import {
  hashKeypadPin,
  isValidKeypadPin,
  matchesKeypadPinHash,
  normalizeKeypadSchoolKey,
} from './keypadPin.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = path.resolve(__dirname, '..');
const LEGACY_DATA_DIR = path.resolve(
  process.env.BELLCRAFT_LEGACY_DATA_DIR ||
    process.env.BELLCRAFT_DATA_DIR ||
    path.join(ROOT_DIR, 'database', 'data')
);
const BACKEND_DATA_PATH = 'backendData';
const HARDWARE_DATA_PATH = `${BACKEND_DATA_PATH}/hardware`;
const DEVICES_DATA_PATH = `${BACKEND_DATA_PATH}/devices`;
const SCHOOLS_REGISTRY_DATA_PATH = `${BACKEND_DATA_PATH}/schoolRegistry`;
const FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || 'schoolbellsystem-8c6fe';
const RTDB_BASE_URL = (
  process.env.FIREBASE_DATABASE_URL ||
  'https://schoolbellsystem-8c6fe-default-rtdb.firebaseio.com'
).replace(/\/+$/, '');
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function getPrivateLanIpv4(): string | undefined {
  const addresses = Object.values(networkInterfaces())
    .flatMap((entries) => entries ?? [])
    .filter((entry) => entry.family === 'IPv4' && !entry.internal)
    .map((entry) => entry.address)
    .filter((address) => {
      const octets = address.split('.').map(Number);
      return (
        octets.length === 4 &&
        ((octets[0] === 10) ||
          (octets[0] === 192 && octets[1] === 168) ||
          (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31))
      );
    });

  const rank = (address: string): number => {
    if (address.startsWith('192.168.')) return 0;
    if (address.startsWith('10.')) return 1;
    return 2;
  };
  return addresses.sort((a, b) => rank(a) - rank(b))[0];
}

const firebaseAdminApp = initializeApp({
  credential: applicationDefault(),
  projectId: FIREBASE_PROJECT_ID,
  databaseURL: RTDB_BASE_URL,
});
const firebaseAdminAuth = getAuth(firebaseAdminApp);
const firebaseAdminDatabase = getDatabase(firebaseAdminApp);
const COMPANY_ADMIN_EMAIL = 'niyomungeritheophile02@gmail.com';

function isCompanyAdmin(user: DecodedIdToken): boolean {
  return user.email_verified === true && user.email?.toLowerCase() === COMPANY_ADMIN_EMAIL;
}

function getFirebaseUser(res: Response): DecodedIdToken | null {
  return (res.locals as { firebaseUser?: DecodedIdToken }).firebaseUser || null;
}

const requireFirebaseUser: RequestHandler = async (req, res, next) => {
  const authorization = req.header('authorization') || '';
  const tokenMatch = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!tokenMatch) {
    res.status(401).json({ ok: false, error: 'A Firebase sign-in token is required.' });
    return;
  }

  try {
    const user = await firebaseAdminAuth.verifyIdToken(tokenMatch[1]);
    (res.locals as { firebaseUser?: DecodedIdToken }).firebaseUser = user;
    next();
  } catch (error) {
    console.warn(
      'Firebase API token verification failed:',
      error instanceof Error ? error.message : 'Unknown verification error'
    );
    res.status(401).json({ ok: false, error: 'The Firebase sign-in token is invalid or expired.' });
  }
};

const requireCompanyAdmin: RequestHandler = (_req, res, next) => {
  const user = getFirebaseUser(res);
  if (!user || !isCompanyAdmin(user)) {
    res.status(403).json({ ok: false, error: 'Verified company-admin authorization is required.' });
    return;
  }
  next();
};

async function userCanAccessSchool(user: DecodedIdToken, schoolId: string): Promise<boolean> {
  if (isCompanyAdmin(user)) return true;
  const [membershipSnapshot, ownerSnapshot] = await Promise.all([
    firebaseAdminDatabase.ref(`users/${user.uid}/schoolId`).get(),
    firebaseAdminDatabase.ref(`schools/${schoolId}/ownerId`).get(),
  ]);
  return membershipSnapshot.val() === schoolId || ownerSnapshot.val() === user.uid;
}

const requireSchoolAccess: RequestHandler = async (req, res, next) => {
  const user = getFirebaseUser(res);
  const schoolId = String(req.params.schoolId || '').trim();
  if (!user || !schoolId) {
    res.status(400).json({ ok: false, error: 'A signed-in user and school ID are required.' });
    return;
  }

  try {
    if (!(await userCanAccessSchool(user, schoolId))) {
      res.status(403).json({ ok: false, error: 'You do not have access to this school.' });
      return;
    }
    next();
  } catch (error) {
    console.error('Failed to verify school authorization:', error);
    res.status(503).json({ ok: false, error: 'School authorization is temporarily unavailable.' });
  }
};

function scheduleDateTimeMs(date: string, time: string, timezoneOffsetMinutes: number): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return null;
  }
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  const utcMs = Date.UTC(year, month - 1, day, hours, minutes);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utcMs - timezoneOffsetMinutes * 60_000;
}

interface SyncedScheduleSlot {
  id: string;
  title: string;
  time: string;
  endTime: string;
  profile: 'Studying' | 'Exams';
  tone: string;
  durationSec: number;
  days: string[];
  examDate?: string;
  examStartDate?: string;
  examEndDate?: string;
  enabled: boolean;
}

interface StoredHardwareCommand {
  commandId: string;
  ringNow: boolean;
  title: string;
  tone: string;
  durationSec: number;
  triggerType: 'Automatic' | 'Manual' | 'Test';
  singlePulse?: boolean;
  triggeredAtMs: number;
  expiresAtMs: number;
}

interface StoredHardwareStatus {
  lastHeartbeatMs: number | null;
  relayState: 'IDLE' | 'RINGING' | 'UNKNOWN';
  ipAddress?: string;
  firmwareVersion?: string;
  lastAckCommandId?: string;
  lastAckAtMs?: number | null;
}

interface StoredSchoolHardwareRecord {
  schoolId: string;
  schoolName: string;
  activeProfile: 'Studying' | 'Exams';
  autoRingEnabled: boolean;
  serviceLocked?: boolean;
  config: {
    deviceId: string;
    deviceKey: string;
    enabled: boolean;
    relayPin: number;
    lampRelayPin?: number;
    lampRelayActiveLow?: boolean;
    lampControlEnabled?: boolean;
    lampStartTime?: string;
    lampEndTime?: string;
    defaultDurationSec: number;
    timezoneOffsetMinutes: number;
    updatedAtMs: number;
    keypadLockEnabled?: boolean;
    keypadPinHash?: string;
    keypadPinLength?: number;
    keypadAutoLockSec?: number;
  };
  schedules?: SyncedScheduleSlot[];
  command: StoredHardwareCommand | null;
  status: StoredHardwareStatus;
  lastSyncedAtMs: number;
}

interface StoredEsp32Device {
  id: string;
  serialNumber: string;
  chipId: string;
  status: 'linked' | 'awaiting_assignment';
  schoolId: string | null;
  schoolName: string | null;
  schoolEmail: string | null;
  requestedSchoolName?: string | null;
  manualUnassigned?: boolean;
  relayPin: number;
  firstSeenMs: number;
  lastSeenMs: number | null;
  lastPushMs: number | null;
  firmwareVersion?: string;
}

interface RegisteredSchoolMeta {
  id: string;
  schoolName: string;
  campusLocation: string;
  primaryEmail?: string | null;
}

function getScheduleSlots(
  record: Pick<StoredSchoolHardwareRecord, 'schedules'>
): SyncedScheduleSlot[] {
  return Array.isArray(record.schedules) ? record.schedules : [];
}

const firedMinuteKeys = new Set<string>();
const scheduleEvaluatorId = randomUUID();
let scheduleEvaluatorRunning = false;

async function findHardwareRecordByDeviceKey(
  deviceKey: string
): Promise<StoredSchoolHardwareRecord | undefined> {
  const providedKey = Buffer.from(deviceKey);
  if (providedKey.length < 30) return undefined;
  const snapshot = await firebaseAdminDatabase
    .ref(HARDWARE_DATA_PATH)
    .orderByChild('config/deviceKey')
    .equalTo(deviceKey)
    .limitToFirst(1)
    .get();
  const records = snapshot.val() as Record<string, StoredSchoolHardwareRecord> | null;
  const record = records ? Object.values(records)[0] : undefined;
  if (!record?.config?.deviceKey) return undefined;
  const storedKey = Buffer.from(record.config.deviceKey);
  return storedKey.length === providedKey.length && timingSafeEqual(storedKey, providedKey)
    ? record
    : undefined;
}

async function findDeviceByChipId(chipId: string): Promise<StoredEsp32Device | undefined> {
  const snapshot = await firebaseAdminDatabase
    .ref(DEVICES_DATA_PATH)
    .orderByChild('chipId')
    .equalTo(chipId)
    .limitToFirst(1)
    .get();
  const devices = snapshot.val() as Record<string, StoredEsp32Device> | null;
  return devices ? Object.values(devices)[0] : undefined;
}

const requireDeviceHardwareKey: RequestHandler = (req, res, next) => {
  const deviceKey = String(req.header('x-hardware-key') || '').trim();
  void findHardwareRecordByDeviceKey(deviceKey)
    .then((record) => {
      if (!record) {
        res.status(401).json({ ok: false, error: 'Invalid hardware device credentials.' });
        return;
      }
      (res.locals as { hardwareRecord?: StoredSchoolHardwareRecord }).hardwareRecord = record;
      next();
    })
    .catch((error: unknown) => {
      console.error('Failed to validate hardware device credentials:', error);
      res.status(503).json({ ok: false, error: 'Hardware authorization is temporarily unavailable.' });
    });
};

async function consumeInquiryRateLimit(ipAddress: string, nowMs: number): Promise<boolean> {
  const key = createHash('sha256').update(ipAddress).digest('hex');
  const result = await firebaseAdminDatabase
    .ref(`serverRateLimits/inquiries/${key}`)
    .transaction((current: unknown) => nextInquiryRateBucket(current, nowMs));
  return result.committed;
}

async function removeExpiredInquiryRateLimits(): Promise<void> {
  const rateLimitsRef = firebaseAdminDatabase.ref('serverRateLimits/inquiries');
  const cutoffMs = Date.now() - 15 * 60_000;
  const staleSnapshot = await rateLimitsRef
    .orderByChild('windowStartedAtMs')
    .endAt(cutoffMs)
    .limitToFirst(500)
    .get();
  const staleBuckets = staleSnapshot.val() as Record<string, unknown> | null;
  if (!staleBuckets) return;
  await Promise.all(
    Object.keys(staleBuckets).map((key) =>
      rateLimitsRef.child(key).transaction((current: unknown) => {
        if (
          current &&
          typeof current === 'object' &&
          'windowStartedAtMs' in current &&
          typeof current.windowStartedAtMs === 'number' &&
          current.windowStartedAtMs <= cutoffMs
        ) {
          return null;
        }
        return undefined;
      })
    )
  );
}

function normalizeSchoolNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function findMatchingRegisteredSchool(
  rawSchoolName: string,
  registry: RegisteredSchoolMeta[],
  hardwareRecords: StoredSchoolHardwareRecord[]
): RegisteredSchoolMeta | null {
  const key = normalizeSchoolNameKey(rawSchoolName);
  if (!key) return null;

  for (const school of registry) {
    if (normalizeSchoolNameKey(school.schoolName) === key) {
      return school;
    }
  }

  for (const record of hardwareRecords) {
    if (normalizeSchoolNameKey(record.schoolName) === key) {
      return {
        id: record.schoolId,
        schoolName: record.schoolName,
        campusLocation: 'Main Campus',
        primaryEmail: null,
      };
    }
  }

  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

async function readCollection<T>(path: string): Promise<Record<string, T>> {
  const snapshot = await firebaseAdminDatabase.ref(path).get();
  const value = snapshot.val();
  return isRecord(value) ? (value as Record<string, T>) : {};
}

async function readRecord<T>(collectionPath: string, key: string): Promise<T | null> {
  const snapshot = await firebaseAdminDatabase.ref(collectionPath).child(key).get();
  return (snapshot.val() as T | null) ?? null;
}

async function migrateLegacyJsonStore(fileName: string, targetPath: string): Promise<number> {
  try {
    const raw = await fs.readFile(path.join(LEGACY_DATA_DIR, fileName), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      throw new Error(`Legacy store ${fileName} must contain a JSON object.`);
    }
    const fingerprint = createHash('sha256').update(raw).digest('hex');
    const markerPath = `${BACKEND_DATA_PATH}/migrations/localJsonV1/${fileName.replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    )}_${fingerprint}`;
    const markerRef = firebaseAdminDatabase.ref(markerPath);
    if ((await markerRef.get()).exists()) return 0;

    let importedCount = 0;
    for (const [key, value] of Object.entries(parsed)) {
      if (!key || !isRecord(value)) continue;
      const result = await firebaseAdminDatabase
        .ref(targetPath)
        .child(key)
        .transaction((current: unknown) => (current == null ? value : undefined));
      if (result.committed) importedCount += 1;
    }
    await markerRef.set({ completedAtMs: Date.now() });
    return importedCount;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0;
    throw error;
  }
}

async function migrateLegacyJsonStores(): Promise<void> {
  const imported = await Promise.all([
    migrateLegacyJsonStore('hardware-bridge.json', HARDWARE_DATA_PATH),
    migrateLegacyJsonStore('esp32-devices.json', DEVICES_DATA_PATH),
    migrateLegacyJsonStore('schools-registry.json', SCHOOLS_REGISTRY_DATA_PATH),
  ]);
  const total = imported.reduce((sum, count) => sum + count, 0);
  if (total > 0) {
    console.info(`Legacy JSON migration complete; imported ${total} records into Firebase RTDB.`);
  }
}

async function markSchoolDevicesPushed(schoolId: string, nowMs: number): Promise<void> {
  const devicesRef = firebaseAdminDatabase.ref(DEVICES_DATA_PATH);
  const snapshot = await devicesRef.orderByChild('schoolId').equalTo(schoolId).get();
  const devices = snapshot.val() as Record<string, StoredEsp32Device> | null;
  if (!devices) return;

  await Promise.all(
    Object.keys(devices).map((id) =>
      devicesRef.child(id).transaction((current: unknown) =>
        isRecord(current) ? { ...current, lastPushMs: nowMs } : undefined
      )
    )
  );
}

async function acquireScheduleEvaluatorLease(nowMs: number): Promise<boolean> {
  const leaseRef = firebaseAdminDatabase.ref(`${BACKEND_DATA_PATH}/leases/scheduleEvaluator`);
  const result = await leaseRef.transaction((current: unknown) => {
    if (
      isRecord(current) &&
      current.ownerId !== scheduleEvaluatorId &&
      typeof current.leaseUntilMs === 'number' &&
      current.leaseUntilMs > nowMs
    ) {
      return undefined;
    }
    return { ownerId: scheduleEvaluatorId, leaseUntilMs: nowMs + 10_000 };
  });
  return result.committed && result.snapshot.child('ownerId').val() === scheduleEvaluatorId;
}

async function persistAutomaticCommand(
  schoolId: string,
  command: StoredHardwareCommand
): Promise<string | null> {
  const recordRef = firebaseAdminDatabase.ref(HARDWARE_DATA_PATH).child(schoolId);
  let alreadyPersisted = false;
  let deviceKey = '';
  const result = await recordRef.transaction((current: unknown) => {
    if (!isRecord(current) || !isRecord(current.config)) return undefined;
    deviceKey = typeof current.config.deviceKey === 'string' ? current.config.deviceKey : '';
    const currentCommand = current.command;
    if (isRecord(currentCommand) && currentCommand.commandId === command.commandId) {
      alreadyPersisted = true;
      return undefined;
    }
    return { ...current, command };
  });
  return (result.committed || alreadyPersisted) && deviceKey.length >= 30 ? deviceKey : null;
}

async function persistExpiredSchedules(
  schoolId: string,
  expiredSlots: SyncedScheduleSlot[]
): Promise<void> {
  if (expiredSlots.length === 0) return;
  const expiredById = new Map(expiredSlots.map((slot) => [slot.id, slot]));
  let confirmedExpiredIds: string[] = [];
  const saved = await firebaseAdminDatabase
    .ref(HARDWARE_DATA_PATH)
    .child(schoolId)
    .transaction((current: unknown) => {
      if (!isRecord(current) || !Array.isArray(current.schedules)) return undefined;
      confirmedExpiredIds = [];
      const schedules = current.schedules.filter((value) => {
        if (!isRecord(value) || typeof value.id !== 'string') return true;
        const expired = expiredById.get(value.id);
        const keep =
          !expired || value.endTime !== expired.endTime || value.examEndDate !== expired.examEndDate;
        if (!keep) confirmedExpiredIds.push(value.id);
        return keep;
      });
      if (confirmedExpiredIds.length === 0) return undefined;
      return { ...current, schedules };
    });
  if (!saved.committed) return;
  await Promise.all(
    confirmedExpiredIds.map((id) =>
      firebaseAdminDatabase
        .ref(`schedules/${schoolId}/${id}`)
        .remove()
        .catch((error: unknown) =>
          console.error(`Failed to remove expired exam schedule ${id}:`, error)
        )
    )
  );
}

async function mirrorCommandToFirebaseFeed(
  deviceKey: string,
  command: StoredHardwareCommand
): Promise<void> {
  if (!deviceKey || deviceKey.length < 30) {
    throw new Error('A valid hardware device key is required to publish a command.');
  }
  await firebaseAdminDatabase.ref(`hardwareFeeds/${deviceKey}`).update({
    command,
    'live/command': command,
  });
}

async function dispatchAutomaticCommand(
  record: StoredSchoolHardwareRecord,
  dedupeKey: string,
  command: StoredHardwareCommand
): Promise<void> {
  if (firedMinuteKeys.has(dedupeKey)) return;
  const deviceKey = await persistAutomaticCommand(record.schoolId, command);
  if (!deviceKey) return;
  await mirrorCommandToFirebaseFeed(deviceKey, command);
  await markSchoolDevicesPushed(record.schoolId, command.triggeredAtMs).catch((error: unknown) =>
    console.error(`Failed to update device push times for ${record.schoolId}:`, error)
  );
  firedMinuteKeys.add(dedupeKey);
  if (firedMinuteKeys.size > 2000) {
    firedMinuteKeys.clear();
    firedMinuteKeys.add(dedupeKey);
  }
}

async function evaluateAutomaticSchedules(): Promise<void> {
  const nowMs = Date.now();
  if (!(await acquireScheduleEvaluatorLease(nowMs))) return;
  const hardwareRecords = await readCollection<StoredSchoolHardwareRecord>(HARDWARE_DATA_PATH);
  for (const record of Object.values(hardwareRecords)) {
    const tzOffsetMin = Number.isFinite(record.config.timezoneOffsetMinutes)
      ? record.config.timezoneOffsetMinutes
      : 120;
    const localDate = new Date(nowMs + tzOffsetMin * 60_000);
    const sec = localDate.getUTCSeconds();
    const hh = String(localDate.getUTCHours()).padStart(2, '0');
    const mm = String(localDate.getUTCMinutes()).padStart(2, '0');
    const hhmm = `${hh}:${mm}`;
    const todayISO = `${localDate.getUTCFullYear()}-${String(localDate.getUTCMonth() + 1).padStart(
      2,
      '0'
    )}-${String(localDate.getUTCDate()).padStart(2, '0')}`;
    const todayWeekday = WEEKDAY_NAMES[localDate.getUTCDay()];
    const previousWeekday = WEEKDAY_NAMES[(localDate.getUTCDay() + 6) % WEEKDAY_NAMES.length];
    const currentHHMM = `${String(localDate.getUTCHours()).padStart(2, '0')}:${String(
      localDate.getUTCMinutes()
    ).padStart(2, '0')}`;

    const expiredSlots: SyncedScheduleSlot[] = [];
    const activeSchedules = getScheduleSlots(record).filter((slot) => {
      if (slot.profile !== 'Exams') return true;
      const endAtMs = scheduleDateTimeMs(
        slot.examEndDate || slot.examDate || '',
        slot.endTime || slot.time,
        tzOffsetMin
      );
      if (endAtMs !== null && nowMs > endAtMs + 5_000) {
        expiredSlots.push(slot);
        return false;
      }
      return true;
    });
    record.schedules = activeSchedules;
    if (expiredSlots.length > 0) {
      await persistExpiredSchedules(record.schoolId, expiredSlots);
    }

    if (record.serviceLocked || !record.config.enabled || !record.autoRingEnabled) continue;

    const matchingSlots = activeSchedules.filter(
      (slot) =>
        slot.enabled &&
        slot.profile === record.activeProfile &&
        (slot.profile === 'Exams'
          ? (() => {
              const startAtMs = scheduleDateTimeMs(
                slot.examStartDate || slot.examDate || '',
                slot.time,
                tzOffsetMin
              );
              const endAtMs = scheduleDateTimeMs(
                slot.examEndDate || slot.examDate || '',
                slot.endTime || slot.time,
                tzOffsetMin
              );
              return (
                startAtMs !== null &&
                endAtMs !== null &&
                nowMs >= startAtMs &&
                nowMs <= endAtMs + 5_000
              );
            })()
          : slot.days.includes(todayWeekday) ||
            Boolean(
              slot.endTime &&
                slot.endTime < slot.time &&
                currentHHMM <= slot.endTime &&
                slot.days.includes(previousWeekday)
            ))
    );

    // Single bell per minute guard: if one activity ends at HH:MM and the next starts at HH:MM (e.g. 12:30),
    // ring ONLY ONCE (5s total, never 5s + 5s = 10s), preferring the starting activity.
    if (sec <= 3) {
      const startSlot = matchingSlots.find((slot) => {
        if (slot.profile === 'Exams') {
          const startAtMs = scheduleDateTimeMs(
            slot.examStartDate || slot.examDate || '',
            slot.time,
            tzOffsetMin
          );
          return startAtMs !== null && nowMs >= startAtMs && nowMs <= startAtMs + 5_000;
        }
        return (
          slot.time === hhmm &&
          (!slot.endTime || slot.endTime <= slot.time || hhmm < slot.endTime)
        );
      });
      const endSlot = startSlot
        ? undefined
        : matchingSlots.find((slot) => {
            if (slot.profile === 'Exams') {
              const endAtMs = scheduleDateTimeMs(
                slot.examEndDate || slot.examDate || '',
                slot.endTime || slot.time,
                tzOffsetMin
              );
              return endAtMs !== null && nowMs >= endAtMs && nowMs <= endAtMs + 5_000;
            }
            if (!slot.endTime || slot.endTime !== hhmm || slot.endTime === slot.time) {
              return false;
            }
            return slot.endTime < slot.time
              ? slot.days.includes(previousWeekday)
              : slot.days.includes(todayWeekday);
          });
      const chosenSlot = startSlot ?? endSlot;
      const chosenExamStartMs =
        chosenSlot?.profile === 'Exams'
          ? scheduleDateTimeMs(
              startSlot
                ? chosenSlot.examStartDate || chosenSlot.examDate || ''
                : chosenSlot.examEndDate || chosenSlot.examDate || '',
              startSlot ? chosenSlot.time : chosenSlot.endTime || chosenSlot.time,
              tzOffsetMin
            )
          : null;
      const minuteDedupeKey =
        chosenSlot?.profile === 'Exams'
          ? `${record.schoolId}-${chosenSlot.id}-${startSlot ? 'start' : 'end'}-${chosenExamStartMs}`
          : `${record.schoolId}-${todayISO}-min-${hhmm}`;

      if (chosenSlot && !firedMinuteKeys.has(minuteDedupeKey)) {
        const titleToRing = startSlot ? chosenSlot.title : `${chosenSlot.title} (End)`;
        const durationSec = Math.min(
          60,
          Math.max(1, Number(chosenSlot.durationSec || record.config.defaultDurationSec || 5))
        );
        const command: StoredHardwareCommand = {
          commandId: `auto-${minuteDedupeKey}`
            .replace(/[^a-zA-Z0-9_-]/g, '')
            .slice(0, 80),
          ringNow: true,
          title: titleToRing,
          tone: chosenSlot.tone || 'brass-bell',
          durationSec,
          triggerType: 'Automatic',
          triggeredAtMs: nowMs,
          expiresAtMs: nowMs + durationSec * 1000,
        };
        await dispatchAutomaticCommand(record, minuteDedupeKey, command);
      }
    }

    for (const slot of matchingSlots) {
      if (slot.profile !== 'Exams' || !slot.time || !slot.endTime) continue;
      const startAtMs = scheduleDateTimeMs(
        slot.examStartDate || slot.examDate || '',
        slot.time,
        tzOffsetMin
      );
      const endAtMs = scheduleDateTimeMs(
        slot.examEndDate || slot.examDate || '',
        slot.endTime,
        tzOffsetMin
      );
      if (startAtMs === null || endAtMs === null || endAtMs <= startAtMs) continue;
      const halfwayAtMs = startAtMs + Math.floor((endAtMs - startAtMs) / 2);
      if (nowMs < halfwayAtMs || nowMs > halfwayAtMs + 5_000) continue;

      const dedupeKey = `${record.schoolId}-${slot.id}-half-${halfwayAtMs}`;
      if (firedMinuteKeys.has(dedupeKey)) continue;

      const command: StoredHardwareCommand = {
        commandId: `auto-${dedupeKey}`
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 80),
        ringNow: true,
        title: `${slot.title} (1/2 Time)`,
        tone: slot.tone || 'brass-bell',
        durationSec: 1,
        triggerType: 'Automatic',
        singlePulse: true,
        triggeredAtMs: nowMs,
        expiresAtMs: nowMs + 1000,
      };
      await dispatchAutomaticCommand(record, dedupeKey, command);
    }
  }
}

async function startServer() {
  await migrateLegacyJsonStores();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  void removeExpiredInquiryRateLimits().catch((error: unknown) =>
    console.error('Failed to clean expired inquiry rate limits:', error)
  );
  const inquiryRateLimitCleanup = setInterval(() => {
    void removeExpiredInquiryRateLimits().catch((error: unknown) =>
      console.error('Failed to clean expired inquiry rate limits:', error)
    );
  }, 10 * 60_000);
  inquiryRateLimitCleanup.unref();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      uptimeSeconds: Math.floor(process.uptime()),
      dependencies: { firebase: 'not_checked', hardware: 'not_checked' },
    });
  });

  app.post('/api/inquiries', async (req, res) => {
    const nowMs = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    try {
      if (!(await consumeInquiryRateLimit(ip, nowMs))) {
        res.status(429).json({ ok: false, error: 'Too many inquiries. Please try again later.' });
        return;
      }
    } catch (error) {
      console.error('Failed to apply shared inquiry rate limit:', error);
      res.status(503).json({ ok: false, error: 'Inquiry service is temporarily unavailable.' });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const fields = {
      firstName: typeof body?.firstName === 'string' ? body.firstName.trim() : '',
      lastName: typeof body?.lastName === 'string' ? body.lastName.trim() : '',
      email: typeof body?.email === 'string' ? body.email.trim() : '',
      subject: typeof body?.subject === 'string' ? body.subject.trim() : '',
      message: typeof body?.message === 'string' ? body.message.trim() : '',
      schoolId: typeof body?.schoolId === 'string' ? body.schoolId.trim() : '',
      schoolName: typeof body?.schoolName === 'string' ? body.schoolName.trim() : '',
      senderRole: typeof body?.senderRole === 'string' ? body.senderRole.trim() : '',
    };
    if (
      !fields.firstName ||
      fields.firstName.length > 60 ||
      !fields.lastName ||
      fields.lastName.length > 60 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email) ||
      fields.email.length > 160 ||
      !fields.subject ||
      fields.subject.length > 120 ||
      !fields.message ||
      fields.message.length > 1000 ||
      fields.schoolId.length > 80 ||
      fields.schoolName.length > 140 ||
      fields.senderRole.length > 40
    ) {
      res.status(400).json({ ok: false, error: 'Inquiry fields are invalid or exceed allowed lengths.' });
      return;
    }

    const inquiryId = randomUUID();
    const inquiry = {
      id: inquiryId,
      ...fields,
      createdAtMs: nowMs,
    };
    try {
      await firebaseAdminDatabase.ref(`inquiries/${inquiryId}`).set(inquiry);
      res.status(201).json({ ok: true, inquiry });
    } catch (error) {
      console.error('Failed to store public inquiry:', error);
      res.status(503).json({ ok: false, error: 'Inquiry service is temporarily unavailable.' });
    }
  });

  // =========================================================================
  // SCHOOL REGISTRY SYNC (Maps ESP32 SCHOOL_NAME to Isolated schoolId)
  // =========================================================================

  app.post('/api/schools/registry', requireFirebaseUser, requireCompanyAdmin, async (req, res) => {
    const body = (req.body || {}) as {
      schools?: Array<{
        id?: string;
        schoolName?: string;
        campusLocation?: string;
        primaryEmail?: string | null;
      }>;
    };

    if (!Array.isArray(body.schools)) {
      res.status(400).json({ ok: false, error: 'schools array is required.' });
      return;
    }

    const incomingSchools: Record<string, RegisteredSchoolMeta> = {};
    for (const school of body.schools) {
      const id = String(school?.id || '').trim();
      const schoolName = String(school?.schoolName || '').trim();
      if (!id || !schoolName) continue;
      incomingSchools[id] = {
        id,
        schoolName,
        campusLocation: String(school?.campusLocation || 'Main Campus').trim() || 'Main Campus',
        primaryEmail: school?.primaryEmail ? String(school.primaryEmail).trim() : null,
      };
    }

    try {
      if (Object.keys(incomingSchools).length > 0) {
        await firebaseAdminDatabase.ref(SCHOOLS_REGISTRY_DATA_PATH).transaction((current: unknown) => {
          const next = isRecord(current) ? { ...current } : {};
          Object.keys(next).forEach((id) => {
            if (!(id in incomingSchools)) delete next[id];
          });
          return { ...next, ...incomingSchools };
        });
      }

      const [registeredSchools, hardwareRecords, devices] = await Promise.all([
        readCollection<RegisteredSchoolMeta>(SCHOOLS_REGISTRY_DATA_PATH),
        readCollection<StoredSchoolHardwareRecord>(HARDWARE_DATA_PATH),
        readCollection<StoredEsp32Device>(DEVICES_DATA_PATH),
      ]);
      let autoLinkedCount = 0;
      const updates: Promise<void>[] = [];

      for (const [deviceId, currentDevice] of Object.entries(devices)) {
        let device = currentDevice;
        if (device.status === 'linked' && device.schoolId) {
          const meta = registeredSchools[device.schoolId];
          if (
            meta &&
            (device.schoolName !== meta.schoolName ||
              (!device.schoolEmail && (meta.primaryEmail || meta.campusLocation)))
          ) {
            device = {
              ...device,
              schoolName: meta.schoolName,
              schoolEmail: meta.primaryEmail || meta.campusLocation,
            };
          }
        } else if (!device.manualUnassigned && device.requestedSchoolName) {
          const match = findMatchingRegisteredSchool(
            device.requestedSchoolName,
            Object.values(registeredSchools),
            Object.values(hardwareRecords)
          );
          if (match) {
            device = {
              ...device,
              status: 'linked',
              schoolId: match.id,
              schoolName: match.schoolName,
              schoolEmail: match.primaryEmail || match.campusLocation,
            };
            autoLinkedCount += 1;
          }
        }
        if (device !== currentDevice) {
          updates.push(
            firebaseAdminDatabase
              .ref(DEVICES_DATA_PATH)
              .child(deviceId)
              .transaction((current: unknown) =>
                isRecord(current)
                  ? {
                      ...current,
                      schoolId: device.schoolId,
                      schoolName: device.schoolName,
                      schoolEmail: device.schoolEmail,
                      status: device.status,
                      requestedSchoolName: device.requestedSchoolName ?? null,
                      manualUnassigned: device.manualUnassigned ?? false,
                    }
                  : undefined
              )
              .then(() => undefined)
          );
        }
      }

      await Promise.all(updates);
      res.json({
        ok: true,
        count: Object.keys(registeredSchools).length,
        autoLinkedCount,
      });
    } catch (error) {
      console.error('Failed to persist school registry synchronization:', error);
      res.status(503).json({ ok: false, error: 'School registry is temporarily unavailable.' });
    }
  });

  // =========================================================================
  // ESP32 DEVICE MANAGEMENT API
  // =========================================================================

  app.get('/api/esp32/feed/:stream', requireDeviceHardwareKey, async (req, res) => {
    const stream = String(req.params.stream || '');
    if (stream !== 'live' && stream !== 'scheduleSync') {
      res.status(404).json({ ok: false, error: 'Hardware feed stream not found.' });
      return;
    }

    const record = (res.locals as { hardwareRecord: StoredSchoolHardwareRecord }).hardwareRecord;
    try {
      const snapshot = await firebaseAdminDatabase
        .ref(`hardwareFeeds/${record.config.deviceKey}/${stream}`)
        .get();
      res.json(snapshot.val());
    } catch (error) {
      console.error(`Failed to read hardware ${stream} feed for ${record.schoolId}:`, error);
      res.status(503).json({ ok: false, error: 'Hardware feed is temporarily unavailable.' });
    }
  });

  app.post('/api/esp32/feed/status', requireDeviceHardwareKey, async (req, res) => {
    const record = (res.locals as { hardwareRecord: StoredSchoolHardwareRecord }).hardwareRecord;
    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ ok: false, error: 'A hardware status object is required.' });
      return;
    }

    const nowMs = Date.now();
    const updates: Record<string, unknown> = { lastSeenMs: nowMs };
    const stringFields: Record<string, number> = {
      chipId: 32,
      schoolName: 140,
      schoolKey: 100,
      firmwareVersion: 40,
      espClockStamp: 40,
      syncedActivitiesSummary: 1000,
      hwModeActionId: 100,
      lastAckCommandId: 100,
    };
    for (const [field, maxLength] of Object.entries(stringFields)) {
      const value = body[field];
      if (value === undefined) continue;
      if (typeof value !== 'string' || value.length > maxLength) {
        res.status(400).json({ ok: false, error: `Invalid hardware status field: ${field}.` });
        return;
      }
      updates[field] = value;
    }

    const booleanFields = ['nvsSaved', 'hardwareManualMode', 'keypadLocked'] as const;
    for (const field of booleanFields) {
      const value = body[field];
      if (value === undefined) continue;
      if (typeof value !== 'boolean') {
        res.status(400).json({ ok: false, error: `Invalid hardware status field: ${field}.` });
        return;
      }
      updates[field] = value;
    }

    const numberBounds: Record<string, [number, number]> = {
      syncedActivityCount: [0, 60],
      espTimezoneOffsetMin: [-840, 840],
      relayPin: [0, 48],
    };
    for (const [field, [minimum, maximum]] of Object.entries(numberBounds)) {
      const value = body[field];
      if (value === undefined) continue;
      if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum || value > maximum) {
        res.status(400).json({ ok: false, error: `Invalid hardware status field: ${field}.` });
        return;
      }
      updates[field] = value;
    }

    const chipId = typeof body.chipId === 'string' ? body.chipId.trim().toLowerCase() : '';
    if (body.chipId !== undefined && !/^[a-f0-9]{4,32}$/.test(chipId)) {
      res.status(400).json({ ok: false, error: 'Invalid hardware status field: chipId.' });
      return;
    }
    if (chipId) updates.chipId = chipId;

    if (body.lastAckCommandId !== undefined) updates.lastAckAtMs = nowMs;
    if (body.lastScheduleSyncMs !== undefined) updates.lastScheduleSyncMs = nowMs;
    if (body.hwModeChangedAtMs !== undefined) updates.hwModeChangedAtMs = nowMs;

    try {
      const updatesByPath: Record<string, unknown> = {};
      for (const [field, value] of Object.entries(updates)) {
        updatesByPath[`hardwareFeeds/${record.config.deviceKey}/status/${field}`] = value;
      }

      if (chipId) {
        const deviceId = `dev-${chipId.replace(/[^a-z0-9]/g, '')}`;
        const mirroredFields = [
          'chipId',
          'firmwareVersion',
          'relayPin',
          'syncedActivityCount',
          'syncedActivitiesSummary',
          'lastScheduleSyncMs',
          'nvsSaved',
          'espClockStamp',
          'espTimezoneOffsetMin',
          'hardwareManualMode',
          'keypadLocked',
          'hwModeActionId',
          'hwModeChangedAtMs',
        ];
        for (const field of mirroredFields) {
          if (updates[field] === undefined) continue;
          updatesByPath[`esp32Bridge/devices/${chipId}/${field}`] = updates[field];
          updatesByPath[`devices/${deviceId}/${field}`] = updates[field];
        }
        updatesByPath[`esp32Bridge/devices/${chipId}/lastSeenMs`] = nowMs;
        updatesByPath[`devices/${deviceId}/lastSeenMs`] = nowMs;
        updatesByPath[`${DEVICES_DATA_PATH}/${deviceId}/lastSeenMs`] = nowMs;
      }

      await firebaseAdminDatabase.ref().update(updatesByPath);
      res.json({ ok: true, lastSeenMs: nowMs });
    } catch (error) {
      console.error(`Failed to update hardware status for ${record.schoolId}:`, error);
      res.status(503).json({ ok: false, error: 'Hardware status is temporarily unavailable.' });
    }
  });

  app.post('/api/esp32/keypad/change-pin', requireDeviceHardwareKey, async (req, res) => {
    if (!req.secure) {
      res.status(426).json({ ok: false, error: 'HTTPS is required to change the keypad PIN.' });
      return;
    }

    const record = (res.locals as { hardwareRecord: StoredSchoolHardwareRecord }).hardwareRecord;
    const body = req.body as Record<string, unknown> | null;
    const currentPin = typeof body?.currentPin === 'string' ? body.currentPin : '';
    const newPin = typeof body?.newPin === 'string' ? body.newPin : '';
    if (!isValidKeypadPin(currentPin) || !isValidKeypadPin(newPin)) {
      res.status(400).json({ ok: false, error: 'Current and new PINs must each contain 4 to 8 digits.' });
      return;
    }
    if (!/^[a-f\d]{64}$/i.test(record.config.keypadPinHash || '')) {
      res.status(409).json({ ok: false, error: 'The hardware keypad PIN is not configured.' });
      return;
    }

    const deviceRateKey = createHash('sha256').update(record.config.deviceKey).digest('hex');
    try {
      const rateLimit = await firebaseAdminDatabase
        .ref(`serverRateLimits/keypadPinChanges/${deviceRateKey}`)
        .transaction((current: unknown) => nextInquiryRateBucket(current, Date.now()));
      if (!rateLimit.committed) {
        res.status(429).json({ ok: false, error: 'Too many PIN change attempts. Try again later.' });
        return;
      }

      const schoolKey = normalizeKeypadSchoolKey(record.schoolName);
      const newPinHash = hashKeypadPin(newPin, schoolKey);
      const recordRef = firebaseAdminDatabase.ref(HARDWARE_DATA_PATH).child(record.schoolId);
      let denial: 'missing' | 'locked' | 'unconfigured' | 'invalid_pin' | null = null;
      let previousPinHash = '';
      let previousPinLength: number | undefined;
      let previousKeypadUpdatedAtMs: number | undefined;
      let previousUpdatedAtMs: number | undefined;
      const nowMs = Date.now();
      const saved = await recordRef.transaction((current: unknown) => {
        if (!isRecord(current) || !isRecord(current.config)) {
          denial = 'missing';
          return undefined;
        }
        if (current.serviceLocked === true) {
          denial = 'locked';
          return undefined;
        }
        const config = current.config;
        const storedHash =
          typeof config.keypadPinHash === 'string' ? config.keypadPinHash.toLowerCase() : '';
        if (!/^[a-f\d]{64}$/.test(storedHash)) {
          denial = 'unconfigured';
          return undefined;
        }
        if (!matchesKeypadPinHash(currentPin, schoolKey, storedHash)) {
          denial = 'invalid_pin';
          return undefined;
        }
        previousPinHash = storedHash;
        previousPinLength =
          typeof config.keypadPinLength === 'number' ? config.keypadPinLength : undefined;
        previousKeypadUpdatedAtMs =
          typeof config.keypadUpdatedAtMs === 'number' ? config.keypadUpdatedAtMs : undefined;
        previousUpdatedAtMs = typeof config.updatedAtMs === 'number' ? config.updatedAtMs : undefined;
        return {
          ...current,
          config: {
            ...config,
            keypadPinHash: newPinHash,
            keypadPinLength: newPin.length,
            keypadUpdatedAtMs: nowMs,
            updatedAtMs: nowMs,
          },
        };
      });

      if (!saved.committed) {
        const status = denial === 'locked' ? 403 : denial === 'invalid_pin' ? 401 : 409;
        const error =
          denial === 'locked'
            ? 'The school hardware is locked.'
            : denial === 'invalid_pin'
              ? 'The current keypad PIN is incorrect.'
              : denial === 'unconfigured'
                ? 'The hardware keypad PIN is not configured.'
                : denial === 'missing'
                  ? 'School hardware is not configured.'
                  : 'The keypad PIN changed concurrently. Try again.';
        res.status(status).json({ ok: false, error });
        return;
      }

      const mirrorUpdates: Record<string, unknown> = {
        [`schools/${record.schoolId}/hardware/config/keypadPinHash`]: newPinHash,
        [`schools/${record.schoolId}/hardware/config/keypadPinLength`]: newPin.length,
        [`schools/${record.schoolId}/hardware/config/keypadUpdatedAtMs`]: nowMs,
        [`schools/${record.schoolId}/hardware/config/updatedAtMs`]: nowMs,
        [`schools/${record.schoolId}/hardware/lastSyncedAtMs`]: nowMs,
        [`hardwareFeeds/${record.config.deviceKey}/live/keypadPinHash`]: newPinHash,
        [`hardwareFeeds/${record.config.deviceKey}/live/keypadPinLength`]: newPin.length,
        [`hardwareFeeds/${record.config.deviceKey}/live/keypadUpdatedAtMs`]: nowMs,
        [`hardwareFeeds/${record.config.deviceKey}/live/updatedAtMs`]: nowMs,
        [`esp32Bridge/schools/${schoolKey}/live/keypadPinHash`]: newPinHash,
        [`esp32Bridge/schools/${schoolKey}/live/keypadPinLength`]: newPin.length,
        [`esp32Bridge/schools/${schoolKey}/live/keypadUpdatedAtMs`]: nowMs,
        [`esp32Bridge/schools/${schoolKey}/live/updatedAtMs`]: nowMs,
      };

      try {
        await firebaseAdminDatabase.ref().update(mirrorUpdates);
      } catch (error) {
        const rollback = await recordRef.transaction((current: unknown) => {
          if (!isRecord(current) || !isRecord(current.config)) return undefined;
          if (current.config.keypadPinHash !== newPinHash) return undefined;
          const config: Record<string, unknown> = {
            ...current.config,
            keypadPinHash: previousPinHash,
          };
          if (previousPinLength === undefined) delete config.keypadPinLength;
          else config.keypadPinLength = previousPinLength;
          if (previousKeypadUpdatedAtMs === undefined) delete config.keypadUpdatedAtMs;
          else config.keypadUpdatedAtMs = previousKeypadUpdatedAtMs;
          if (previousUpdatedAtMs === undefined) delete config.updatedAtMs;
          else config.updatedAtMs = previousUpdatedAtMs;
          return { ...current, config };
        });
        if (!rollback.committed) {
          console.error(`Failed to roll back keypad PIN update for ${record.schoolId}.`);
        }
        throw error;
      }

      res.json({ ok: true });
    } catch (error) {
      console.error(`Failed to update keypad PIN for ${record.schoolId}:`, error);
      res.status(503).json({ ok: false, error: 'The keypad PIN could not be updated.' });
    }
  });

  app.get('/api/devices', requireFirebaseUser, async (req, res) => {
    const user = getFirebaseUser(res);
    const schoolIdFilter = String(req.query.schoolId || '').trim();
    if (!user || (!isCompanyAdmin(user) && !schoolIdFilter)) {
      res.status(403).json({ ok: false, error: 'Company-admin access or a school filter is required.' });
      return;
    }
    if (schoolIdFilter) {
      try {
        if (!(await userCanAccessSchool(user, schoolIdFilter))) {
          res.status(403).json({ ok: false, error: 'You do not have access to this school.' });
          return;
        }
      } catch (error) {
        console.error('Failed to verify device-list school authorization:', error);
        res.status(503).json({ ok: false, error: 'School authorization is temporarily unavailable.' });
        return;
      }
    }
    try {
      const devicesRef = firebaseAdminDatabase.ref(DEVICES_DATA_PATH);
      const snapshot = schoolIdFilter
        ? await devicesRef.orderByChild('schoolId').equalTo(schoolIdFilter).get()
        : await devicesRef.get();
      const deviceRecords = snapshot.val() as Record<string, StoredEsp32Device> | null;
      const list = Object.values(deviceRecords || {})
        .sort((a, b) => b.firstSeenMs - a.firstSeenMs);
      res.json({ ok: true, devices: list });
    } catch (error) {
      console.error('Failed to read persistent ESP32 device records:', error);
      res.status(503).json({ ok: false, error: 'Device registry is temporarily unavailable.' });
    }
  });

  app.post('/api/devices', requireFirebaseUser, requireCompanyAdmin, async (req, res) => {
    const body = (req.body || {}) as {
      serialNumber?: string;
      chipId?: string;
      relayPin?: number;
      schoolId?: string | null;
      schoolName?: string | null;
      schoolEmail?: string | null;
      firmwareVersion?: string;
    };

    const chipId = String(body.chipId || '').trim().toLowerCase();
    const serialNumber = String(body.serialNumber || '').trim().toUpperCase();
    if (!chipId || chipId.length < 4) {
      res.status(400).json({ ok: false, error: 'ESP32 Chip ID is required (min 4 characters).' });
      return;
    }

    const nowMs = Date.now();
    const schoolId = body.schoolId ? String(body.schoolId).trim() : null;
    try {
      const existingByChip = await findDeviceByChipId(chipId);
      const deviceId = existingByChip?.id || `dev-${chipId.replace(/[^a-z0-9]/g, '')}`;
      const currentDeviceCount =
        !serialNumber && !existingByChip?.serialNumber
          ? Object.keys(await readCollection<StoredEsp32Device>(DEVICES_DATA_PATH)).length
          : 0;
      const result = await firebaseAdminDatabase.ref(DEVICES_DATA_PATH).child(deviceId).transaction(
        (current: unknown) => {
        const existing = isRecord(current)
          ? (current as unknown as StoredEsp32Device)
          : existingByChip;
        const cleanSerial =
          serialNumber ||
          existing?.serialNumber ||
          `BC-${String(currentDeviceCount + 1).padStart(2, '0')}-ESP`;
        const device: StoredEsp32Device = {
          id: deviceId,
          serialNumber: cleanSerial,
          chipId,
          status: schoolId ? 'linked' : existing?.status || 'awaiting_assignment',
          schoolId: schoolId || existing?.schoolId || null,
          schoolName: schoolId
            ? String(body.schoolName || existing?.schoolName || 'Registered School')
            : existing?.schoolName || null,
          schoolEmail: schoolId
            ? body.schoolEmail
              ? String(body.schoolEmail)
              : existing?.schoolEmail || null
            : existing?.schoolEmail || null,
          relayPin: Math.max(0, Math.min(48, Number(body.relayPin ?? existing?.relayPin ?? 2))),
          firstSeenMs: existing?.firstSeenMs ?? nowMs,
          lastSeenMs: existing?.lastSeenMs ?? null,
          lastPushMs: existing?.lastPushMs ?? null,
          firmwareVersion: body.firmwareVersion || existing?.firmwareVersion,
        };
        return device;
        }
      );
      if (!result.committed) {
        res.status(503).json({ ok: false, error: 'Device registration could not be saved.' });
        return;
      }
      res.json({ ok: true, device: result.snapshot.val() });
    } catch (error) {
      console.error('Failed to save ESP32 device registration:', error);
      res.status(503).json({ ok: false, error: 'Device registry is temporarily unavailable.' });
    }
  });

  app.post('/api/devices/:id/assign', requireFirebaseUser, requireCompanyAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    const body = (req.body || {}) as {
      schoolId?: string;
      schoolName?: string;
      schoolEmail?: string | null;
    };
    const schoolId = String(body.schoolId || '').trim();
    if (!schoolId) {
      res.status(400).json({ ok: false, error: 'schoolId is required.' });
      return;
    }

    try {
      const result = await firebaseAdminDatabase.ref(DEVICES_DATA_PATH).child(id).transaction(
        (current: unknown) =>
          isRecord(current)
            ? {
                ...current,
                schoolId,
                schoolName: String(body.schoolName || 'Registered School').trim(),
                schoolEmail: body.schoolEmail ? String(body.schoolEmail).trim() : null,
                requestedSchoolName: null,
                manualUnassigned: false,
                status: 'linked',
              }
            : undefined
      );
      if (!result.committed) {
        res.status(404).json({ ok: false, error: 'ESP32 device not found.' });
        return;
      }
      res.json({ ok: true, device: result.snapshot.val() });
    } catch (error) {
      console.error(`Failed to assign ESP32 device ${id}:`, error);
      res.status(503).json({ ok: false, error: 'Device registry is temporarily unavailable.' });
    }
  });

  app.post('/api/devices/:id/unassign', requireFirebaseUser, requireCompanyAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    try {
      const result = await firebaseAdminDatabase.ref(DEVICES_DATA_PATH).child(id).transaction(
        (current: unknown) =>
          isRecord(current)
            ? {
                ...current,
                schoolId: null,
                schoolName: null,
                schoolEmail: null,
                manualUnassigned: true,
                status: 'awaiting_assignment',
              }
            : undefined
      );
      if (!result.committed) {
        res.status(404).json({ ok: false, error: 'ESP32 device not found.' });
        return;
      }
      res.json({ ok: true, device: result.snapshot.val() });
    } catch (error) {
      console.error(`Failed to unassign ESP32 device ${id}:`, error);
      res.status(503).json({ ok: false, error: 'Device registry is temporarily unavailable.' });
    }
  });

  app.delete('/api/devices/:id', requireFirebaseUser, requireCompanyAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    try {
      const result = await firebaseAdminDatabase.ref(DEVICES_DATA_PATH).child(id).transaction(
        (current: unknown) => (current == null ? undefined : null)
      );
      if (!result.committed) {
        res.status(404).json({ ok: false, error: 'ESP32 device not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error(`Failed to delete ESP32 device ${id}:`, error);
      res.status(503).json({ ok: false, error: 'Device registry is temporarily unavailable.' });
    }
  });

  // ESP32 Hardware Board Auto-Check-In & Poll Endpoint
  // Reads Chip ID + configured SCHOOL_NAME from firmware to bind strictly to that school's isolated data
  app.get('/api/esp32/poll', async (req, res) => {
    const chipId = String(req.query.chipId || req.headers['x-chip-id'] || '')
      .trim()
      .toLowerCase();
    const serialQuery = String(req.query.serial || req.headers['x-serial-number'] || '')
      .trim()
      .toUpperCase();
    const hardwareKey = String(req.header('x-hardware-key') || '').trim();
    const firmwareVersion = String(req.query.fw || '').trim() || undefined;

    if (!chipId || chipId.length < 4) {
      res.status(400).json({ ok: false, ringNow: false, error: 'chipId query parameter required.' });
      return;
    }

    try {
      const registeredDevice = await findDeviceByChipId(chipId);
      const registeredSchoolId = registeredDevice?.schoolId;
      const record = registeredSchoolId
        ? await readRecord<StoredSchoolHardwareRecord>(HARDWARE_DATA_PATH, registeredSchoolId)
        : null;
      const providedKey = Buffer.from(hardwareKey);
      const storedKey = Buffer.from(record?.config.deviceKey || '');
      if (
        !registeredDevice ||
        registeredDevice.status !== 'linked' ||
        !registeredSchoolId ||
        !record ||
        storedKey.length < 30 ||
        providedKey.length !== storedKey.length ||
        !timingSafeEqual(providedKey, storedKey)
      ) {
        res.status(401).json({ ok: false, ringNow: false, error: 'Unregistered device credentials.' });
        return;
      }

      const nowMs = Date.now();
      const deviceRef = firebaseAdminDatabase.ref(DEVICES_DATA_PATH).child(registeredDevice.id);
      const deviceResult = await deviceRef.transaction((current: unknown) => {
        if (
          !isRecord(current) ||
          current.status !== 'linked' ||
          current.schoolId !== registeredSchoolId
        ) {
          return undefined;
        }
        return {
          ...current,
          lastSeenMs: nowMs,
          ...(firmwareVersion ? { firmwareVersion } : {}),
          ...(serialQuery && typeof current.serialNumber === 'string' && current.serialNumber.startsWith('BC-')
            ? { serialNumber: serialQuery }
            : {}),
        };
      });
      if (!deviceResult.committed) {
        res.status(401).json({ ok: false, ringNow: false, error: 'Unregistered device credentials.' });
        return;
      }

      const device = deviceResult.snapshot.val() as StoredEsp32Device;
      const serviceLocked = Boolean(record.serviceLocked);
      const cmd = record.command || null;
      const activeRing = Boolean(
        !serviceLocked && record.config.enabled && cmd && cmd.ringNow && nowMs < cmd.expiresAtMs
      );
      res.json({
        ok: true,
        assigned: true,
        status: 'linked',
        serialNumber: device.serialNumber,
        chipId: device.chipId,
        schoolId: device.schoolId,
        schoolName: device.schoolName || record.schoolName || 'Assigned School',
        serviceLocked,
        autoRingEnabled: record.autoRingEnabled,
        activeProfile: record.activeProfile,
        relayPin: typeof device.relayPin === 'number' ? device.relayPin : record.config.relayPin,
        ringNow: activeRing,
        commandId: cmd?.commandId || '',
        title: cmd?.title || '',
        tone: cmd?.tone || 'brass-bell',
        durationSec: cmd?.durationSec || record.config.defaultDurationSec || 5,
        triggerType: cmd?.triggerType || 'Automatic',
        singlePulse: Boolean(cmd?.singlePulse),
        remainingMs: activeRing && cmd ? Math.max(0, cmd.expiresAtMs - nowMs) : 0,
        serverTimeMs: nowMs,
      });
    } catch (error) {
      console.error(`Failed to poll ESP32 device ${chipId}:`, error);
      res.status(503).json({ ok: false, ringNow: false, error: 'Device service is temporarily unavailable.' });
    }
  });

  // =========================================================================
  // SCHOOL HARDWARE BRIDGE SYNC & COMMAND DISPATCH
  // =========================================================================

  app.post(
    '/api/hardware/:schoolId/sync',
    requireFirebaseUser,
    requireSchoolAccess,
    async (req, res) => {
    const schoolId = String(req.params.schoolId || '').trim();
    if (!schoolId) {
      res.status(400).json({ ok: false, error: 'schoolId is required.' });
      return;
    }

    const body = (req.body || {}) as Partial<StoredSchoolHardwareRecord> & {
      config?: Partial<StoredSchoolHardwareRecord['config']>;
    };
    if (Array.isArray(body.schedules) && body.schedules.length > 60) {
      res.status(400).json({ ok: false, error: 'ESP32 hardware supports at most 60 schedules.' });
      return;
    }
    let existing: StoredSchoolHardwareRecord | null;
    try {
      existing = await readRecord<StoredSchoolHardwareRecord>(HARDWARE_DATA_PATH, schoolId);
    } catch (error) {
      console.error(`Failed to load hardware record for ${schoolId}:`, error);
      res.status(503).json({ ok: false, error: 'Hardware data is temporarily unavailable.' });
      return;
    }
    const nowMs = Date.now();

    const nextConfig = {
      deviceId: String(
        body.config?.deviceId || existing?.config.deviceId || `HW-${schoolId.slice(-6).toUpperCase()}`
      ),
      deviceKey: String(body.config?.deviceKey || existing?.config.deviceKey || ''),
      enabled:
        typeof body.config?.enabled === 'boolean'
          ? body.config.enabled
          : existing?.config.enabled ?? true,
      relayPin: Math.max(
        0,
        Math.min(48, Number(body.config?.relayPin ?? existing?.config.relayPin ?? 2))
      ),
      lampRelayPin: Math.max(
        0,
        Math.min(48, Number(body.config?.lampRelayPin ?? existing?.config.lampRelayPin ?? 18))
      ),
      lampRelayActiveLow:
        typeof body.config?.lampRelayActiveLow === 'boolean'
          ? body.config.lampRelayActiveLow
          : existing?.config.lampRelayActiveLow ?? true,
      lampControlEnabled:
        typeof body.config?.lampControlEnabled === 'boolean'
          ? body.config.lampControlEnabled
          : existing?.config.lampControlEnabled ?? true,
      lampStartTime:
        typeof body.config?.lampStartTime === 'string' &&
        /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.config.lampStartTime)
          ? body.config.lampStartTime
          : existing?.config.lampStartTime ?? '08:00',
      lampEndTime:
        typeof body.config?.lampEndTime === 'string' &&
        /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.config.lampEndTime)
          ? body.config.lampEndTime
          : existing?.config.lampEndTime ?? '06:00',
      defaultDurationSec: Math.max(
        1,
        Math.min(
          60,
          Number(body.config?.defaultDurationSec ?? existing?.config.defaultDurationSec ?? 5)
        )
      ),
      timezoneOffsetMinutes: Number.isFinite(Number(body.config?.timezoneOffsetMinutes))
        ? Number(body.config?.timezoneOffsetMinutes)
        : existing?.config.timezoneOffsetMinutes ?? 120,
      updatedAtMs: nowMs,
      keypadLockEnabled:
        typeof body.config?.keypadLockEnabled === 'boolean'
          ? body.config.keypadLockEnabled
          : existing?.config.keypadLockEnabled ?? false,
      ...(typeof body.config?.keypadPinHash === 'string' && body.config.keypadPinHash.length === 64
        ? { keypadPinHash: body.config.keypadPinHash }
        : existing?.config.keypadPinHash
        ? { keypadPinHash: existing.config.keypadPinHash }
        : {}),
      keypadAutoLockSec: Number.isFinite(Number(body.config?.keypadAutoLockSec))
        ? Math.max(15, Math.min(600, Math.round(Number(body.config?.keypadAutoLockSec))))
        : existing?.config.keypadAutoLockSec ?? 45,
    };

    const nextSchedules: SyncedScheduleSlot[] = Array.isArray(body.schedules)
      ? body.schedules.map((s) => ({
          id: String(s.id || ''),
          title: String(s.title || 'Period'),
          time: String(s.time || '08:00'),
          endTime: String(s.endTime || s.time || '08:00'),
          profile: s.profile === 'Exams' ? 'Exams' : 'Studying',
          tone: String(s.tone || 'brass-bell'),
          durationSec: Math.max(1, Math.min(60, Number(s.durationSec ?? 5))),
          days: Array.isArray(s.days) ? s.days.map(String) : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
          examDate: typeof s.examDate === 'string' ? s.examDate : '',
          examStartDate: typeof s.examStartDate === 'string' ? s.examStartDate : (typeof s.examDate === 'string' ? s.examDate : ''),
          examEndDate: typeof s.examEndDate === 'string' ? s.examEndDate : (typeof s.examDate === 'string' ? s.examDate : ''),
          enabled: Boolean(s.enabled ?? true),
        }))
      : existing?.schedules || [];

    const serviceLocked =
      typeof body.serviceLocked === 'boolean'
        ? body.serviceLocked
        : Boolean(existing?.serviceLocked ?? false);

    const record: StoredSchoolHardwareRecord = {
      schoolId,
      schoolName: String(body.schoolName || existing?.schoolName || 'Registered School'),
      activeProfile: body.activeProfile === 'Exams' ? 'Exams' : existing?.activeProfile || 'Studying',
      autoRingEnabled:
        typeof body.autoRingEnabled === 'boolean'
          ? body.autoRingEnabled
          : existing?.autoRingEnabled ?? true,
      serviceLocked,
      config: nextConfig,
      schedules: nextSchedules,
      command: serviceLocked
        ? {
            commandId: `stop-lock-${nowMs}`,
            ringNow: false,
            title: 'SYSTEM LOCKED',
            tone: 'brass-bell',
            durationSec: 0,
            triggerType: 'Manual',
            triggeredAtMs: nowMs,
            expiresAtMs: nowMs,
          }
        : existing?.command ?? null,
      status: existing?.status ?? {
        lastHeartbeatMs: null,
        relayState: 'UNKNOWN',
      },
      lastSyncedAtMs: nowMs,
    };

    try {
      const saved = await firebaseAdminDatabase
        .ref(HARDWARE_DATA_PATH)
        .child(schoolId)
        .transaction((current: unknown) => {
          const latest = isRecord(current) ? (current as unknown as StoredSchoolHardwareRecord) : null;
          return {
            ...record,
            command: serviceLocked ? record.command : latest?.command ?? record.command,
            status: latest?.status ?? record.status,
          };
        });
      if (!saved.committed) {
        res.status(503).json({ ok: false, error: 'Hardware sync could not be saved.' });
        return;
      }
      await firebaseAdminDatabase
        .ref('lampSettings')
        .child(schoolId)
        .update({
          lampControlEnabled: nextConfig.lampControlEnabled,
          lampRelayPin: nextConfig.lampRelayPin,
          lampRelayActiveLow: nextConfig.lampRelayActiveLow,
          lampStartTime: nextConfig.lampStartTime,
          lampEndTime: nextConfig.lampEndTime,
          timezoneOffsetMinutes: nextConfig.timezoneOffsetMinutes,
          updatedAtMs: nowMs,
        });
      res.json({
        ok: true,
        schoolId,
        lastSyncedAtMs: nowMs,
        scheduleCount: nextSchedules.length,
      });
    } catch (error) {
      console.error(`Failed to persist hardware sync for ${schoolId}:`, error);
      res.status(503).json({ ok: false, error: 'Hardware data is temporarily unavailable.' });
    }
    }
  );

  app.post(
    '/api/hardware/:schoolId/command',
    requireFirebaseUser,
    requireSchoolAccess,
    async (req, res) => {
    const schoolId = String(req.params.schoolId || '').trim();
    let record: StoredSchoolHardwareRecord | null;
    try {
      record = await readRecord<StoredSchoolHardwareRecord>(HARDWARE_DATA_PATH, schoolId);
    } catch (error) {
      console.error(`Failed to load hardware command target ${schoolId}:`, error);
      res.status(503).json({ ok: false, error: 'Hardware data is temporarily unavailable.' });
      return;
    }
    if (!record) {
      res.status(404).json({ ok: false, error: 'School hardware bridge is not synced.' });
      return;
    }
    if (record?.serviceLocked) {
      res.status(403).json({
        ok: false,
        error: 'LOCKED: School service is suspended until turned back ON.',
      });
      return;
    }
    const body = (req.body || {}) as {
      commandId?: string;
      title?: string;
      tone?: string;
      durationSec?: number;
      triggerType?: 'Automatic' | 'Manual' | 'Test';
      singlePulse?: boolean;
    };

    const nowMs = Date.now();
    const durationSec = Math.max(1, Math.min(60, Number(body.durationSec ?? record.config.defaultDurationSec ?? 5)));
    const command: StoredHardwareCommand = {
      commandId: String(
        body.commandId || `cmd-${nowMs}-${Math.random().toString(36).slice(2, 8)}`
      ),
      ringNow: true,
      title: String(body.title || 'School Bell'),
      tone: String(body.tone || 'brass-bell'),
      durationSec,
      triggerType:
        body.triggerType === 'Manual' || body.triggerType === 'Test'
          ? body.triggerType
          : 'Automatic',
      ...(body.singlePulse ? { singlePulse: true } : {}),
      triggeredAtMs: nowMs,
      expiresAtMs: nowMs + durationSec * 1000,
    };

    try {
      let denial: 'missing' | 'locked' | null = null;
      const saved = await firebaseAdminDatabase
        .ref(HARDWARE_DATA_PATH)
        .child(schoolId)
        .transaction((current: unknown) => {
          if (!isRecord(current) || !isRecord(current.config)) {
            denial = 'missing';
            return undefined;
          }
          if (current.serviceLocked === true) {
            denial = 'locked';
            return undefined;
          }
          return { ...current, command };
        });
      if (!saved.committed) {
        res
          .status(denial === 'locked' ? 403 : 404)
          .json({
            ok: false,
            error:
              denial === 'locked'
                ? 'LOCKED: School service is suspended until turned back ON.'
                : 'School hardware bridge is not synced.',
          });
        return;
      }
      await mirrorCommandToFirebaseFeed(record.config.deviceKey, command);
      await markSchoolDevicesPushed(schoolId, nowMs).catch((error: unknown) =>
        console.error(`Failed to update device push times for ${schoolId}:`, error)
      );
    } catch (error) {
      console.error(`Failed to persist hardware command for ${schoolId}:`, error);
      res.status(503).json({ ok: false, error: 'Hardware command could not be saved.' });
      return;
    }
    res.json({ ok: true, command });
    }
  );

  app.post(
    '/api/hardware/:schoolId/stop',
    requireFirebaseUser,
    requireSchoolAccess,
    async (req, res) => {
    const schoolId = String(req.params.schoolId || '').trim();
    const nowMs = Date.now();
    const stopCommand: StoredHardwareCommand = {
      commandId: `stop-${nowMs}`,
      ringNow: false,
      title: 'Bell Stopped',
      tone: 'brass-bell',
      durationSec: 0,
      triggerType: 'Manual',
      triggeredAtMs: nowMs,
      expiresAtMs: nowMs,
    };

    try {
      const record = await readRecord<StoredSchoolHardwareRecord>(HARDWARE_DATA_PATH, schoolId);
      if (record) {
        const saved = await firebaseAdminDatabase
          .ref(HARDWARE_DATA_PATH)
          .child(schoolId)
          .transaction((current: unknown) =>
            isRecord(current)
              ? {
                  ...current,
                  command: stopCommand,
                  status: {
                    ...(isRecord(current.status) ? current.status : {}),
                    relayState: 'UNKNOWN',
                  },
                }
              : undefined
          );
        if (saved.committed) {
          await mirrorCommandToFirebaseFeed(record.config.deviceKey, stopCommand);
        }
      }
    } catch (error) {
      console.error(`Failed to persist stop command for ${schoolId}:`, error);
      res.status(503).json({ ok: false, error: 'Stop command could not be saved.' });
      return;
    }

    res.json({ ok: true, command: stopCommand });
    }
  );

  app.get('/api/hardware/:schoolId/command', async (req, res) => {
    const schoolId = String(req.params.schoolId || '').trim();
    const key = String(req.query.key || req.headers['x-hardware-key'] || '').trim();
    let record: StoredSchoolHardwareRecord | null;
    try {
      record = await readRecord<StoredSchoolHardwareRecord>(HARDWARE_DATA_PATH, schoolId);
    } catch (error) {
      console.error(`Failed to load hardware feed for ${schoolId}:`, error);
      res.status(503).json({ ok: false, ringNow: false, error: 'Hardware data is temporarily unavailable.' });
      return;
    }

    if (!record) {
      res.status(404).json({
        ok: false,
        ringNow: false,
        error: 'School hardware bridge not synced yet.',
      });
      return;
    }

    const providedKey = Buffer.from(key);
    const storedKey = Buffer.from(record.config.deviceKey);
    if (
      !key ||
      storedKey.length < 30 ||
      providedKey.length !== storedKey.length ||
      !timingSafeEqual(providedKey, storedKey)
    ) {
      res.status(401).json({ ok: false, ringNow: false, error: 'Invalid hardware key.' });
      return;
    }

    const nowMs = Date.now();
    const serviceLocked = Boolean(record.serviceLocked);
    const cmd = record.command;
    const activeRing = Boolean(
      !serviceLocked && record.config.enabled && cmd && cmd.ringNow && nowMs < cmd.expiresAtMs
    );

    res.json({
      ok: true,
      schoolId: record.schoolId,
      schoolName: record.schoolName,
      deviceId: record.config.deviceId,
      serviceLocked,
      hardwareEnabled: serviceLocked ? false : record.config.enabled,
      autoRingEnabled: record.autoRingEnabled,
      activeProfile: record.activeProfile,
      relayPin: record.config.relayPin,
      ringNow: activeRing,
      commandId: cmd?.commandId || '',
      title: cmd?.title || '',
      tone: cmd?.tone || 'brass-bell',
      durationSec: cmd?.durationSec || record.config.defaultDurationSec,
      triggerType: cmd?.triggerType || 'Automatic',
      singlePulse: Boolean(cmd?.singlePulse),
      triggeredAtMs: cmd?.triggeredAtMs || 0,
      expiresAtMs: cmd?.expiresAtMs || 0,
      remainingMs: activeRing && cmd ? Math.max(0, cmd.expiresAtMs - nowMs) : 0,
      serverTimeMs: nowMs,
      timezoneOffsetMinutes: record.config.timezoneOffsetMinutes,
      keypadLockEnabled: Boolean(record.config.keypadLockEnabled ?? false),
      keypadPinHash: record.config.keypadPinHash || '',
      keypadAutoLockSec: record.config.keypadAutoLockSec ?? 45,
      schedules: getScheduleSlots(record).filter(
        (s) => s.enabled && s.profile === record.activeProfile
      ),
    });
  });

  app.post('/api/hardware/:schoolId/heartbeat', async (req, res) => {
    const schoolId = String(req.params.schoolId || '').trim();
    const body = (req.body || {}) as {
      key?: string;
      relayState?: 'IDLE' | 'RINGING';
      ipAddress?: string;
      firmwareVersion?: string;
      ackCommandId?: string;
    };
    const key = String(body.key || req.query.key || req.headers['x-hardware-key'] || '').trim();
    let record: StoredSchoolHardwareRecord | null;
    try {
      record = await readRecord<StoredSchoolHardwareRecord>(HARDWARE_DATA_PATH, schoolId);
    } catch (error) {
      console.error(`Failed to load heartbeat target ${schoolId}:`, error);
      res.status(503).json({ ok: false, error: 'Hardware data is temporarily unavailable.' });
      return;
    }
    if (!record) {
      res.status(404).json({ ok: false, error: 'School hardware not registered.' });
      return;
    }
    const providedKey = Buffer.from(key);
    const storedKey = Buffer.from(record.config.deviceKey);
    if (
      !key ||
      storedKey.length < 30 ||
      providedKey.length !== storedKey.length ||
      !timingSafeEqual(providedKey, storedKey)
    ) {
      res.status(401).json({ ok: false, error: 'Invalid hardware key.' });
      return;
    }

    const nowMs = Date.now();
    try {
      const saved = await firebaseAdminDatabase
        .ref(HARDWARE_DATA_PATH)
        .child(schoolId)
        .transaction((current: unknown) => {
          if (!isRecord(current) || !isRecord(current.config) || current.config.deviceKey !== key) {
            return undefined;
          }
          const currentStatus = isRecord(current.status) ? current.status : {};
          return {
            ...current,
            status: {
              lastHeartbeatMs: nowMs,
              relayState: body.relayState === 'RINGING' ? 'RINGING' : 'IDLE',
              ipAddress: body.ipAddress || currentStatus.ipAddress,
              firmwareVersion: body.firmwareVersion || currentStatus.firmwareVersion,
              lastAckCommandId: body.ackCommandId || currentStatus.lastAckCommandId,
              lastAckAtMs: body.ackCommandId ? nowMs : currentStatus.lastAckAtMs ?? null,
            },
          };
        });
      if (!saved.committed) {
        res.status(401).json({ ok: false, error: 'Invalid hardware key.' });
        return;
      }
      res.json({ ok: true, serverTimeMs: nowMs, online: true });
    } catch (error) {
      console.error(`Failed to persist heartbeat for ${schoolId}:`, error);
      res.status(503).json({ ok: false, error: 'Hardware heartbeat is temporarily unavailable.' });
    }
  });

  app.get(
    '/api/hardware/:schoolId/status',
    requireFirebaseUser,
    requireSchoolAccess,
    async (req, res) => {
    const schoolId = String(req.params.schoolId || '').trim();
    let record: StoredSchoolHardwareRecord | null;
    try {
      record = await readRecord<StoredSchoolHardwareRecord>(HARDWARE_DATA_PATH, schoolId);
    } catch (error) {
      console.error(`Failed to load hardware status record for ${schoolId}:`, error);
      res.status(503).json({ ok: false, error: 'Hardware status is temporarily unavailable.' });
      return;
    }
    if (!record) {
      res.json({
        ok: true,
        status: { online: false, lastHeartbeatMs: null, relayState: 'UNKNOWN' },
        command: null,
        lastSyncedAtMs: null,
        }
      );
      return;
    }

    if (record.config.deviceKey.length < 30) {
      res.json({
        ok: true,
        status: { online: false, lastHeartbeatMs: null, relayState: 'UNKNOWN' },
        command: record.command,
        lastSyncedAtMs: record.lastSyncedAtMs,
      });
      return;
    }

    try {
      const feedSnapshot = await firebaseAdminDatabase
        .ref(`hardwareFeeds/${record.config.deviceKey}/status`)
        .get();
      const feedStatus = feedSnapshot.val() as Record<string, unknown> | null;
      const lastHeartbeatMs =
        typeof feedStatus?.lastSeenMs === 'number' ? feedStatus.lastSeenMs : null;
      const nowMs = Date.now();
      res.json({
        ok: true,
        status: {
          online: Boolean(lastHeartbeatMs && nowMs - lastHeartbeatMs < 120_000),
          lastHeartbeatMs,
          relayState:
            feedStatus?.relayState === 'IDLE' || feedStatus?.relayState === 'RINGING'
              ? feedStatus.relayState
              : 'UNKNOWN',
          ...(typeof feedStatus?.firmwareVersion === 'string'
            ? { firmwareVersion: feedStatus.firmwareVersion }
            : {}),
          ...(typeof feedStatus?.lastAckCommandId === 'string'
            ? { lastAckCommandId: feedStatus.lastAckCommandId }
            : {}),
          ...(typeof feedStatus?.lastAckAtMs === 'number'
            ? { lastAckAtMs: feedStatus.lastAckAtMs }
            : {}),
        },
        command: record.command,
        lastSyncedAtMs: record.lastSyncedAtMs,
      });
    } catch (error) {
      console.error('Hardware status feed lookup failed:', error);
      res.status(503).json({ ok: false, error: 'Hardware status is temporarily unavailable.' });
    }
  });

  app.get('/api/esp32/server-url', (req, res) => {
    const hostname = req.hostname.toLowerCase();
    const isLoopbackHost =
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname === '::1' ||
      hostname === '[::1]';

    if (!isLoopbackHost) {
      res.json({ url: `${req.protocol}://${req.get('host')}` });
      return;
    }

    const lanIpv4 = getPrivateLanIpv4();
    if (!lanIpv4) {
      res.status(503).json({
        ok: false,
        error: 'No private LAN IPv4 address is available for the ESP32.',
      });
      return;
    }
    res.json({ url: `http://${lanIpv4}:${PORT}` });
  });

  setInterval(() => {
    if (scheduleEvaluatorRunning) return;
    scheduleEvaluatorRunning = true;
    void evaluateAutomaticSchedules()
      .catch((error: unknown) => console.error('Automatic schedule evaluation failed:', error))
      .finally(() => {
        scheduleEvaluatorRunning = false;
      });
  }, 1000);

  // Vite / Static Frontend Serving
  if (process.env.NODE_ENV !== 'production') {
    const vitePromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            hmr: false,
            ws: false,
            watch: null,
          },
          appType: 'spa',
        })
      )
      .catch((err) => {
        console.error('Failed to initialize Vite middleware:', err);
        throw err;
      });

    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BellCraft School Bell server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
