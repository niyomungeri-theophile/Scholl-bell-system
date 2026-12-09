import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  Lightbulb,
  Link2,
  Lock,
  Mail,
  Maximize2,
  Megaphone,
  Minimize2,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  Power,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Square,
  Trash2,
  Unlink,
  Unlock,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { FormEvent, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LanguageCode } from '../data/translations';
import { getScheduledLampState } from '../utils/lampSchedule';
import { auth, REALTIME_DB_URL } from '../../database/firebase';
import databaseRules from '../../database/database.rules.json';
import {
  assignEsp32DeviceToSchool,
  changeOwnPassword,
  checkCloudConnectivity,
  checkEsp32RtdbBridgeStatus,
  createAnnouncement,
  createBellSchedule,
  createRingLog,
  createSchool,
  createSchoolUser,
  deleteAnnouncement,
  deleteBellSchedule,
  deleteContactInquiry,
  deleteEsp32Device,
  deleteSchool,
  deleteSchoolUser,
  dispatchHardwareRingCommand,
  fetchSchoolEsp32LiveStatus,
  fetchSchoolWorkspace,
  findCurrentActiveSchedule,
  findNextPendingSchedule,
  findNextUpcomingForBridge,
  getCachedSchoolsList,
  getCachedWorkspace,
  getServerSyncedNowMs,
  initializeRealtimeDatabaseTables,
  isEsp32DeviceOnline,
  listAllAnnouncements,
  listContactInquiries,
  listEsp32Devices,
  listSchoolAnnouncements,
  listSchools,
  lockSchoolHardwareButtons,
  registerEsp32Device,
  saveSchoolHardwareConfig,
  SchoolEsp32LiveStatus,
  sendAdminVerificationEmail,
  sendSchoolUserPasswordReset,
  setSchoolServiceLock,
  stopHardwareRingCommand,
  submitContactInquiry,
  subscribeAllSchoolsServiceLocks,
  subscribeRealtimeConnection,
  subscribeSchoolEsp32LiveStatus,
  subscribeSchoolServiceLock,
  syncAutoRingFromHardwareButton,
  syncHardwareScheduleSnapshot,
  syncLiveCurrentActivityToBridge,
  syncSchoolsRegistryToBridge,
  toSchoolBridgeKey,
  toggleBellScheduleEnabled,
  unassignEsp32Device,
  unlockSchoolHardwareButtons,
  updateBellSchedule,
  updateSchoolKeypadSecurity,
  updateSchoolSettings,
  updateSchoolUser,
  verifyEsp32OnlineBeforeCommand,
  waitForHardwareCommandAcknowledgement,
  wakeRealtimeConnection,
} from '../services/schoolBellService';
import {
  AnnouncementAudience,
  AnnouncementItem,
  AppView,
  AuthUser,
  BELL_TONE_LABELS,
  BellSchedule,
  BellTone,
  ContactInquiry,
  Esp32Device,
  MAX_USERS_PER_SCHOOL,
  RingLog,
  SCHOOL_WEEKDAYS,
  ScheduleProfile,
  SchoolConfig,
  SchoolUserAccount,
  WEEKDAYS,
  Weekday,
} from '../types';
import { playSchoolBell, stopAllBells } from '../utils/bellAudio';
import { fetchNetworkClockOffsetMs, getSyncedNow } from '../utils/networkTime';
import { formatElapsedDuration, parseLocalDateTimeMs } from '../utils/scheduleDateTime';
import { isRecurringScheduleActive, matchesRecurringScheduleDay } from '../utils/scheduleTime';
import { downloadAllSchoolsSchedulePdf, downloadSchoolSchedulePdf } from '../utils/schedulePdf';
import { BellScheduleModal } from './BellScheduleModal';

interface ConsolePageProps {
  user: AuthUser | null;
  language?: LanguageCode;
  onNavigate: (view: AppView) => void;
  onSignOut: () => void;
  onFirebaseUserConnected?: (user: AuthUser) => void;
}

type ConsoleTab =
  | 'schools'
  | 'devices'
  | 'dashboard'
  | 'timetable'
  | 'users'
  | 'notices'
  | 'settings';

function isReachableFirmwareBackendUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    const hostname = url.hostname.toLowerCase();
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(hostname)
    );
  } catch {
    return false;
  }
}

const DASHBOARD_COPY: Record<
  LanguageCode,
  {
    sidebarSchools: string;
    sidebarDashboard: string;
    sidebarTimetable: string;
    sidebarUsers: string;
    sidebarSettings: string;
    currentLabel: string;
    ringingNow: string;
    inProgress: string;
    processed: string;
    waitingFirst: string;
    startedAt: string;
    until: string;
    startTimeLabel: string;
    endTimeLabel: string;
    noCurrentActivity: string;
    noCurrentActivityAt: string;
    noNextActivity: string;
    noNextActivityAt: string;
    lastProcessed: string;
    nextLabel: string;
    pending: string;
    noActivityBadge: string;
    scheduledAt: string;
    noUpcoming: string;
    manualTopTitle: string;
    manualTopSubtitle: string;
    modeAutomatic: string;
    modeManualSelected: string;
    automaticOption: string;
    manualOption: string;
    startManualBell: string;
    stopManualBell: string;
    modeAutoHint: string;
    modeManualHint: string;
    manualLockedHint: string;
    loginToSetBtn: string;
  }
> = {
  en: {
    sidebarSchools: 'All Schools',
    sidebarDashboard: 'Dashboard',
    sidebarTimetable: 'Set Schedule',
    sidebarUsers: 'School Users',
    sidebarSettings: 'Settings',
    currentLabel: 'Current Activity',
    ringingNow: 'Local sound preview',
    inProgress: 'In Progress',
    processed: 'Processed',
    waitingFirst: 'No scheduled activity right now',
    startedAt: 'Start Time',
    until: 'End Time',
    startTimeLabel: 'Start Time',
    endTimeLabel: 'End Time',
    noCurrentActivity: 'No Current Activity',
    noCurrentActivityAt: 'No scheduled activity running at',
    noNextActivity: 'No Next Activity',
    noNextActivityAt: 'No upcoming activity remaining today after',
    lastProcessed: 'Last bell request',
    nextLabel: 'Next Activity',
    pending: 'Pending',
    noActivityBadge: 'No Activity',
    scheduledAt: 'Scheduled',
    noUpcoming: 'No upcoming activity for today',
    manualTopTitle: 'MANUAL BELL',
    manualTopSubtitle: 'SCHOOL BELL CONTROL',
    modeAutomatic: 'Automatic Active',
    modeManualSelected: 'Manual Selected',
    automaticOption: 'Automatic',
    manualOption: 'Manual',
    startManualBell: 'START MANUAL BELL',
    stopManualBell: 'STOP MANUAL BELL',
    modeAutoHint: 'Automatic schedule is active.',
    modeManualHint: 'Manual mode selected — press button to ring.',
    manualLockedHint: 'Locked in Automatic mode — select Manual to ring',
    loginToSetBtn: 'Login to Set Daily Schedule',
  },
  rw: {
    sidebarSchools: 'Ibigo Byose',
    sidebarDashboard: 'Dashboard',
    sidebarTimetable: 'Tegura Ingengabihe',
    sidebarUsers: 'Abakoresha b’Ikigo',
    sidebarSettings: 'Settings',
    currentLabel: 'Igikorwa Kiriho Ubu',
    ringingNow: 'Ijwi ryo kuri ecran',
    inProgress: 'Kirimo Gukora',
    processed: 'Cyarangiye',
    waitingFirst: 'Nta gikorwa kiriho ubu',
    startedAt: 'Igihe Itangirira',
    until: 'Igihe Irangirira',
    startTimeLabel: 'Start Time',
    endTimeLabel: 'End Time',
    noCurrentActivity: 'Nta Gikorwa Kiriho Ubu',
    noCurrentActivityAt: 'Nta gikorwa giteganijwe ku isaha ya',
    noNextActivity: 'Nta Gikorwa Gikurikiyeho',
    noNextActivityAt: 'Nta gikorwa giteganijwe nyuma ya saa',
    lastProcessed: 'Iheruka gutangwa',
    nextLabel: 'Igikorwa Gikurikiyeho',
    pending: 'Gitegerejwe',
    noActivityBadge: 'Nta Gikorwa',
    scheduledAt: 'Igihe',
    noUpcoming: 'Nta gikorwa gikurikiyeho uyu munsi',
    manualTopTitle: 'MANUAL BELL',
    manualTopSubtitle: 'KUVUZA INZOGERA N’INTOKI',
    modeAutomatic: 'Automatic (Yikora)',
    modeManualSelected: 'Manual Selected (Intoki)',
    automaticOption: 'Automatic',
    manualOption: 'Manual',
    startManualBell: 'VUZA INZOGERA N’INTOKI',
    stopManualBell: 'HAGARIKA INZOGERA',
    modeAutoHint: 'Ingengabihe yikora irakora ku gihe.',
    modeManualHint: 'Manual yahiswemo — kanda buto itukura uvuze inzogera.',
    manualLockedHint: 'Ifunzwe muri Automatic — hitamo Manual ubone kuvuza',
    loginToSetBtn: 'Injira utegure ibikorwa by’umunsi',
  },
};

const JS_DAY_TO_WEEKDAY: Weekday[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const PROFILE_LABEL: Record<ScheduleProfile, string> = {
  Studying: 'For Studying',
  Exams: 'Exams',
};

const WEEKDAY_FULL_LABELS: Record<Weekday, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
};

function formatDurationSpan(startHHMM: string, endHHMM?: string): string {
  if (!endHHMM || endHHMM === startHHMM) return '';
  const [sh, sm] = startHHMM.split(':').map(Number);
  const [eh, em] = endHHMM.split(':').map(Number);
  if (Number.isNaN(sh) || Number.isNaN(sm) || Number.isNaN(eh) || Number.isNaN(em)) return '';
  const diffMin = eh * 60 + em - (sh * 60 + sm);
  if (diffMin <= 0) return '';
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins} min`;
}

function getExamStartAtMs(schedule: BellSchedule): number | null {
  return parseLocalDateTimeMs(schedule.examStartDate || schedule.examDate || '', schedule.time);
}

function getExamEndAtMs(schedule: BellSchedule): number | null {
  return parseLocalDateTimeMs(
    schedule.examEndDate || schedule.examDate || '',
    schedule.endTime || schedule.time
  );
}

function formatScheduleDuration(schedule: BellSchedule): string {
  if (schedule.profile !== 'Exams') return formatDurationSpan(schedule.time, schedule.endTime);
  return formatElapsedDuration(getExamStartAtMs(schedule), getExamEndAtMs(schedule));
}

function computeCountdown(now: Date, targetHHMM: string): string {
  const [hh, mm] = targetHHMM.split(':').map(Number);
  const target = new Date(now);
  target.setHours(hh, mm, 0, 0);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }
  const diffSec = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDeviceDate(ms: number | null): string {
  if (!ms) return 'Never';
  return new Date(ms).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatDeviceDateTime(ms: number | null): string {
  if (!ms) return 'Never';
  return new Date(ms).toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

const LiveClockText = memo(function LiveClockText({ offsetMs }: { offsetMs: number }) {
  const [clock, setClock] = useState(() =>
    getSyncedNow(offsetMs).toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
  );

  useEffect(() => {
    const update = () =>
      setClock(
        getSyncedNow(offsetMs).toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
      );
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [offsetMs]);

  return <>{clock}</>;
});

const LiveCountdownText = memo(function LiveCountdownText({
  offsetMs,
  targetHHMM,
}: {
  offsetMs: number;
  targetHHMM: string;
}) {
  const [text, setText] = useState(() => computeCountdown(getSyncedNow(offsetMs), targetHHMM));

  useEffect(() => {
    const update = () => setText(computeCountdown(getSyncedNow(offsetMs), targetHHMM));
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [offsetMs, targetHHMM]);

  return <>{text}</>;
});

export function ConsolePage({
  user,
  language = 'en',
  onNavigate,
  onSignOut,
  onFirebaseUserConnected,
}: ConsolePageProps) {
  const dCopy = DASHBOARD_COPY[language];
  const isCompanyAdmin = user?.role === 'company_admin';

  const [activeTab, setActiveTab] = useState<ConsoleTab>(() =>
    user?.role === 'company_admin' ? 'schools' : 'dashboard'
  );
  const [schools, setSchools] = useState<SchoolConfig[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(
    () => user?.schoolId ?? null
  );

  const [schoolConfig, setSchoolConfig] = useState<SchoolConfig | null>(null);
  const [schedules, setSchedules] = useState<BellSchedule[]>([]);
  const [logs, setLogs] = useState<RingLog[]>([]);
  const [schoolUsers, setSchoolUsers] = useState<SchoolUserAccount[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [inquiries, setInquiries] = useState<ContactInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [now, setNow] = useState<Date>(() => new Date());
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDay, setSelectedDay] = useState<Weekday | 'All'>(() => {
    const day = JS_DAY_TO_WEEKDAY[new Date().getDay()];
    return SCHOOL_WEEKDAYS.includes(day) ? day : 'Mon';
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<BellSchedule | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isRingingTitle, setIsRingingTitle] = useState<string | null>(null);
  const [guestAutoMode, setGuestAutoMode] = useState(true);

  // Company Admin: Announcements & Inquiries state
  const [annTitle, setAnnTitle] = useState('');
  const [annDetail, setAnnDetail] = useState('');
  const [annAudience, setAnnAudience] = useState<AnnouncementAudience>('schools');
  const [annTag, setAnnTag] = useState('School Notice');
  const [creatingAnn, setCreatingAnn] = useState(false);
  const [announcementModalOpen, setAnnouncementModalOpen] = useState(false);
  const [isDashboardFullscreen, setIsDashboardFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsDashboardFullscreen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsDashboardFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const toggleDashboardFullscreen = async () => {
    if (!isDashboardFullscreen) {
      setIsDashboardFullscreen(true);
      try {
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // Overlay fullscreen mode still remains active inside iframe/browser
      }
    } else {
      setIsDashboardFullscreen(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch {
        // Ignore exitFullscreen errors
      }
    }
  };

  // School User: Send Support Request to Company state
  const [supportSubject, setSupportSubject] = useState('System / Technical Support');
  const [supportMessage, setSupportMessage] = useState('');
  const [sendingSupport, setSendingSupport] = useState(false);

  // Company Admin: Add / Edit School state
  const [newSchoolName, setNewSchoolName] = useState('');
  const [newCampusLocation, setNewCampusLocation] = useState('');
  const [schoolSearchQuery, setSchoolSearchQuery] = useState('');
  const [creatingSchool, setCreatingSchool] = useState(false);
  const [confirmDeleteSchoolId, setConfirmDeleteSchoolId] = useState<string | null>(null);
  const [editingSchoolMetaId, setEditingSchoolMetaId] = useState<string | null>(null);
  const [editSchoolName, setEditSchoolName] = useState('');
  const [editCampusLocation, setEditCampusLocation] = useState('');

  // Company Admin: Manage School Users (2 standard per school + optional additional users)
  const [newUsername, setNewUsername] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);
  const [showExtraUserForm, setShowExtraUserForm] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserUsername, setEditUserUsername] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserCurrentPassword, setEditUserCurrentPassword] = useState('');
  const [editUserNewPassword, setEditUserNewPassword] = useState('');
  const [savingUserEdit, setSavingUserEdit] = useState(false);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [initializingRtdb, setInitializingRtdb] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPwdInput, setCurrentPwdInput] = useState('');
  const [newPwdInput, setNewPwdInput] = useState('');
  const [changingPwd, setChangingPwd] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);

  // Settings Tab: Single Enter Password to Enable Buttons Box + Toggleable New Password Form
  const [keypadLockEnabledInput, setKeypadLockEnabledInput] = useState(false);
  const [keypadPinInput, setKeypadPinInput] = useState('');
  const [keypadPinConfirmInput, setKeypadPinConfirmInput] = useState('');
  const [showKeypadPin, setShowKeypadPin] = useState(false);
  const [keypadAutoLockSecInput, setKeypadAutoLockSecInput] = useState(45);
  const [savingKeypadSettings, setSavingKeypadSettings] = useState(false);
  const [showNewPasswordForm, setShowNewPasswordForm] = useState(false);
  const [unlockButtonPinInput, setUnlockButtonPinInput] = useState('');
  const [showUnlockButtonPin, setShowUnlockButtonPin] = useState(false);
  const [unlockingButtons, setUnlockingButtons] = useState(false);
  const [lockingButtons, setLockingButtons] = useState(false);

  // ESP32 Device Management state
  const [devices, setDevices] = useState<Esp32Device[]>([]);
  const [deviceFilter, setDeviceFilter] = useState<'all' | 'unassigned'>('all');
  const [deviceSearchQuery, setDeviceSearchQuery] = useState('');
  const [assigningDevice, setAssigningDevice] = useState<Esp32Device | null>(null);
  const [assignSchoolIdInput, setAssignSchoolIdInput] = useState('');
  const [assigningSaving, setAssigningSaving] = useState(false);
  const [addDeviceModalOpen, setAddDeviceModalOpen] = useState(false);
  const [newDeviceSerial, setNewDeviceSerial] = useState('');
  const [newDeviceChipId, setNewDeviceChipId] = useState('');
  const [newDeviceRelayPin, setNewDeviceRelayPin] = useState(2);
  const [newDeviceSchoolId, setNewDeviceSchoolId] = useState('');
  const [addingDevice, setAddingDevice] = useState(false);
  const [firmwareModalOpen, setFirmwareModalOpen] = useState(false);
  const [firmwareSchoolId, setFirmwareSchoolId] = useState('');
  const [firmwareBackendUrl, setFirmwareBackendUrl] = useState('');
  const [firmwareRelayPin, setFirmwareRelayPin] = useState(2);
  const [firmwareRelayActiveLow, setFirmwareRelayActiveLow] = useState(true);
  const [firmwareLampEnabled, setFirmwareLampEnabled] = useState(true);
  const [firmwareLampRelayPin, setFirmwareLampRelayPin] = useState(18);
  const [firmwareLampStartTime, setFirmwareLampStartTime] = useState('08:00');
  const [firmwareLampEndTime, setFirmwareLampEndTime] = useState('06:00');
  const [savingFirmwareLampSettings, setSavingFirmwareLampSettings] = useState(false);
  const [firmwareWifiNetworks, setFirmwareWifiNetworks] = useState<
    Array<{ ssid: string; pass: string }>
  >([{ ssid: '', pass: '' }]);
  const [rtdbBridgeStatus, setRtdbBridgeStatus] = useState<{ ready: boolean; status: number } | null>(
    null
  );
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [verifyingHardwareSync, setVerifyingHardwareSync] = useState(false);
  const [lastDbSyncState, setLastDbSyncState] = useState<{ ok: boolean; atMs: number } | null>(null);
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isCloudOnline, setIsCloudOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [schoolEsp32Live, setSchoolEsp32Live] = useState<SchoolEsp32LiveStatus>({
    linked: false,
    online: false,
    lastSeenMs: null,
  });
  const schoolEsp32LiveRef = useRef<SchoolEsp32LiveStatus>(schoolEsp32Live);
  schoolEsp32LiveRef.current = schoolEsp32Live;
  const [statusClockMs, setStatusClockMs] = useState<number>(() => getServerSyncedNowMs());
  const [verifyingCommand, setVerifyingCommand] = useState(false);
  const [cardManualNotice, setCardManualNotice] = useState<{
    text: string;
    tone: 'error' | 'info';
  } | null>(null);
  const [confirmDeleteDeviceId, setConfirmDeleteDeviceId] = useState<string | null>(null);
  const [copiedKeyLabel, setCopiedKeyLabel] = useState<string | null>(null);
  const [exportingPdfSchoolId, setExportingPdfSchoolId] = useState<string | null>(null);
  const [exportingAllSchoolsPdf, setExportingAllSchoolsPdf] = useState(false);
  const [togglingSchoolLockId, setTogglingSchoolLockId] = useState<string | null>(null);
  const syncedLinkedSchoolsRef = useRef<Set<string>>(new Set());
  const linkedWorkspacesRef = useRef<
    Map<string, { school: SchoolConfig; schedules: BellSchedule[] }>
  >(new Map());

  const networkOffsetMsRef = useRef<number>(0);
  const lastMinuteKeyRef = useRef<string>('');
  const lastAutoTriggeredKeysRef = useRef<Set<string>>(new Set());
  const schedulesRef = useRef<BellSchedule[]>(schedules);
  const schoolConfigRef = useRef<SchoolConfig | null>(schoolConfig);
  const schoolsRef = useRef<SchoolConfig[]>(schools);
  const userRef = useRef<AuthUser | null>(user);
  const deletingExpiredSchedulesRef = useRef<Set<string>>(new Set());
  const expiredScheduleDeleteAttemptsRef = useRef<Map<string, number>>(new Map());

  schedulesRef.current = schedules;
  schoolConfigRef.current = schoolConfig;
  schoolsRef.current = schools;
  userRef.current = user;

  // Reset view when logged-in account changes
  useEffect(() => {
    if (!user) {
      setActiveTab('dashboard');
      setSelectedSchoolId(null);
      setSchools([]);
      return;
    }
    if (user.role === 'company_admin') {
      setActiveTab('schools');
      setSelectedSchoolId(null);
    } else {
      setActiveTab('dashboard');
      setSelectedSchoolId(user.schoolId);
    }
  }, [user?.id, user?.role, user?.schoolId]);

  useEffect(() => {
    setShowExtraUserForm(false);
  }, [selectedSchoolId]);

  useEffect(() => {
    const hwCfg = schoolConfig?.hardware?.config;
    setKeypadLockEnabledInput(Boolean(hwCfg?.keypadLockEnabled ?? false));
    setKeypadAutoLockSecInput(hwCfg?.keypadAutoLockSec ?? 45);
    setKeypadPinInput('');
    setKeypadPinConfirmInput('');
    setUnlockButtonPinInput('');
    setShowNewPasswordForm(false);
  }, [
    schoolConfig?.id,
    schoolConfig?.hardware?.config?.keypadLockEnabled,
    schoolConfig?.hardware?.config?.keypadAutoLockSec,
  ]);

  useEffect(() => {
    let active = true;
    const syncClock = async () => {
      const offset = await fetchNetworkClockOffsetMs();
      if (active && offset !== null) {
        networkOffsetMsRef.current = offset;
        setClockOffsetMs(offset);
        setNow(getSyncedNow(offset));
      }
    };

    syncClock();
    const resyncTimer = window.setInterval(syncClock, 5 * 60 * 1000);
    window.addEventListener('online', syncClock);

    return () => {
      active = false;
      window.clearInterval(resyncTimer);
      window.removeEventListener('online', syncClock);
    };
  }, []);

  const selectedSchoolIdRef = useRef<string | null>(selectedSchoolId);
  selectedSchoolIdRef.current = selectedSchoolId;
  const skipNextSelectedSchoolRefreshRef = useRef(false);
  const lastSyncedSnapshotSigRef = useRef<string>('');
  const handledHwModeRef = useRef<Map<string, string>>(new Map());
  const pendingWebModeGuardRef = useRef<Map<string, number>>(new Map());

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshWorkspace = useCallback(
    async (targetSchoolId?: string | null, options?: { skipAdminLists?: boolean }) => {
      if (!user || !mountedRef.current) return;
      try {
        let resolvedSchoolId = targetSchoolId ?? selectedSchoolIdRef.current ?? user.schoolId ?? null;

        if (user.role === 'company_admin') {
          // 1. Instant hydration from cache or in-memory schools list so UI never stalls on "Loading School..."
          const cachedList = getCachedSchoolsList(user.id);
          if (cachedList && cachedList.length > 0 && schoolsRef.current.length === 0) {
            setSchools(cachedList);
            if (!resolvedSchoolId) {
              resolvedSchoolId = cachedList[0].id;
              skipNextSelectedSchoolRefreshRef.current = true;
              setSelectedSchoolId(resolvedSchoolId);
            }
          }

          if (resolvedSchoolId) {
            const cachedWs = getCachedWorkspace(resolvedSchoolId);
            if (cachedWs?.school) {
              setSchoolConfig(cachedWs.school);
              setSchedules(cachedWs.schedules);
              setLogs(cachedWs.logs);
              setSchoolUsers(cachedWs.users);
              setLoading(false);
            }
          }

          // 2. Fire announcements & inquiries independently so they NEVER block Loading School...
          if (!options?.skipAdminLists) {
            void listAllAnnouncements()
              .then((allAnns) => {
                if (mountedRef.current) setAnnouncements(allAnns);
              })
              .catch(() => {});
            void listContactInquiries()
              .then((allInqs) => {
                if (mountedRef.current) setInquiries(allInqs);
              })
              .catch(() => {});
          }

          const shouldFetchSchools = !options?.skipAdminLists || schoolsRef.current.length === 0;
          const [allSchools, initialWorkspace] = await Promise.all([
            shouldFetchSchools ? listSchools() : Promise.resolve(schoolsRef.current),
            resolvedSchoolId ? fetchSchoolWorkspace(resolvedSchoolId) : Promise.resolve(null),
          ]);
          if (!mountedRef.current) return;
          if (shouldFetchSchools) {
            setSchools(allSchools);
          }

          if (!resolvedSchoolId || !allSchools.some((s) => s.id === resolvedSchoolId)) {
            resolvedSchoolId = allSchools[0]?.id ?? null;
            if (resolvedSchoolId !== selectedSchoolIdRef.current) {
              skipNextSelectedSchoolRefreshRef.current = true;
              setSelectedSchoolId(resolvedSchoolId);
            }
          }

          if (!resolvedSchoolId) {
            setSchoolConfig(null);
            setSchedules([]);
            setLogs([]);
            setSchoolUsers([]);
            setLoading(false);
            return;
          }

          if (initialWorkspace && initialWorkspace.school?.id === resolvedSchoolId) {
            setSchoolConfig(initialWorkspace.school);
            setSchedules(initialWorkspace.schedules);
            setLogs(initialWorkspace.logs);
            setSchoolUsers(initialWorkspace.users);
            setLoading(false);
            return;
          }

          const cachedSelected = getCachedWorkspace(resolvedSchoolId);
          if (cachedSelected?.school) {
            setSchoolConfig(cachedSelected.school);
            setSchedules(cachedSelected.schedules);
            setLogs(cachedSelected.logs);
            setSchoolUsers(cachedSelected.users);
            setLoading(false);
          }

          const workspace = await fetchSchoolWorkspace(resolvedSchoolId);
          if (!mountedRef.current) return;
          setSchoolConfig(workspace.school);
          setSchedules(workspace.schedules);
          setLogs(workspace.logs);
          setSchoolUsers(workspace.users);
          setLoading(false);
          return;
        }

        // School User path
        resolvedSchoolId = user.schoolId;
        if (!resolvedSchoolId) {
          setInquiries([]);
          setSchoolConfig(null);
          setSchedules([]);
          setLogs([]);
          setSchoolUsers([]);
          setLoading(false);
          void listSchoolAnnouncements()
            .then((schoolAnns) => {
              if (mountedRef.current) setAnnouncements(schoolAnns);
            })
            .catch(() => {});
          return;
        }

        const cachedWs = getCachedWorkspace(resolvedSchoolId);
        if (cachedWs?.school) {
          setSchoolConfig(cachedWs.school);
          setSchedules(cachedWs.schedules);
          setLogs(cachedWs.logs);
          setSchoolUsers(cachedWs.users);
          setLoading(false);
        }

        // Fetch announcements asynchronously so they never delay school name or bell schedule loading
        void listSchoolAnnouncements()
          .then((schoolAnns) => {
            if (mountedRef.current) setAnnouncements(schoolAnns);
          })
          .catch(() => {});

        const workspace = await fetchSchoolWorkspace(resolvedSchoolId);
        if (!mountedRef.current) return;
        setInquiries([]);
        setSchoolConfig(workspace.school);
        setSchedules(workspace.schedules);
        setLogs(workspace.logs);
        setSchoolUsers(workspace.users);
        setLoading(false);
      } catch (err) {
        if (!mountedRef.current) return;
        setErrorBanner(err instanceof Error ? err.message : 'Unable to load school workspace.');
        setLoading(false);
      }
    },
    [user]
  );

  useEffect(() => {
    if (!user) {
      setActiveTab('dashboard');
      setSchoolConfig(null);
      setSchedules([]);
      setLogs([]);
      setSchoolUsers([]);
      setAnnouncements([]);
      setInquiries([]);
      setLoading(false);
      return () => {
        stopAllBells();
      };
    }

    let cancelled = false;
    if (skipNextSelectedSchoolRefreshRef.current) {
      skipNextSelectedSchoolRefreshRef.current = false;
    } else {
      const targetId = selectedSchoolId ?? user.schoolId ?? null;
      const cachedWs = targetId ? getCachedWorkspace(targetId) : null;
      const matchedSchool = targetId
        ? schoolsRef.current.find((s) => s.id === targetId) || null
        : null;
      if (cachedWs?.school) {
        setSchoolConfig(cachedWs.school);
        setSchedules(cachedWs.schedules);
        setLogs(cachedWs.logs);
        setSchoolUsers(cachedWs.users);
        setLoading(false);
      } else if (matchedSchool) {
        setSchoolConfig(matchedSchool);
        setLoading(true);
      } else {
        setLoading(true);
      }
      void refreshWorkspace(selectedSchoolId, {
        skipAdminLists: Boolean(targetId && schoolsRef.current.length > 0),
      });
    }

    const syncTimer = window.setInterval(() => {
      if (!cancelled && document.visibilityState === 'visible') {
        void refreshWorkspace(selectedSchoolIdRef.current);
      }
    }, 60000);

    // Keep Firebase Auth token & RTDB WebSocket warm so idle tabs respond instantaneously on click
    const wakeSession = () => {
      if (!cancelled) {
        void wakeRealtimeConnection(false);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        wakeSession();
      }
    };
    const keepAliveTimer = window.setInterval(() => {
      if (!cancelled && document.visibilityState === 'visible') {
        wakeSession();
      }
    }, 4 * 60 * 1000);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', wakeSession);
    window.addEventListener('online', wakeSession);

    return () => {
      cancelled = true;
      window.clearInterval(syncTimer);
      window.clearInterval(keepAliveTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', wakeSession);
      window.removeEventListener('online', wakeSession);
      stopAllBells();
    };
  }, [user, selectedSchoolId, refreshWorkspace]);

  // Sync active school's schedule periods to Express & RTDB Bridge ONLY when actual schedule/config content changes
  useEffect(() => {
    if (!user || !schoolConfig) return;
    const hwCfg = schoolConfig.hardware?.config;
    const tzOffset = -new Date().getTimezoneOffset();
    const signature = JSON.stringify({
      id: schoolConfig.id,
      name: schoolConfig.schoolName,
      profile: schoolConfig.activeProfile,
      auto: schoolConfig.autoRingEnabled,
      hwEnabled: hwCfg?.enabled ?? true,
      relayPin: hwCfg?.relayPin ?? 2,
      lampRelayPin: hwCfg?.lampRelayPin ?? 18,
      lampControlEnabled: hwCfg?.lampControlEnabled ?? true,
      lampStartTime: hwCfg?.lampStartTime ?? '08:00',
      lampEndTime: hwCfg?.lampEndTime ?? '06:00',
      tzOffset,
      schedules: schedules.map((s) => [
        s.id,
        s.title,
        s.time,
        s.endTime || '',
        s.profile,
        s.durationSec,
        s.enabled,
        s.examDate || '',
        s.days.join(','),
      ]),
    });

    if (lastSyncedSnapshotSigRef.current === signature) {
      return;
    }
    lastSyncedSnapshotSigRef.current = signature;

    let active = true;
    syncedLinkedSchoolsRef.current.add(schoolConfig.id);
    void syncHardwareScheduleSnapshot(schoolConfig, schedules)
      .then((res) => {
        if (active) {
          setLastDbSyncState({ ok: res.dbSynced, atMs: res.updatedAtMs });
          if (res.serverSyncError) setErrorBanner(res.serverSyncError);
        }
      })
      .catch((error: unknown) => {
        console.error('Hardware schedule initialization failed:', error);
        if (active) {
          setLastDbSyncState({ ok: false, atMs: Date.now() });
          setErrorBanner(
            error instanceof Error ? error.message : 'Hardware schedule initialization failed.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, [user, schoolConfig, schedules]);

  useEffect(() => {
    if (!firmwareModalOpen) return;
    let active = true;

    void fetch('/api/esp32/server-url', { cache: 'no-store' })
      .then(async (response) => {
        const result = (await response.json().catch(() => null)) as
          | { url?: unknown; error?: unknown }
          | null;
        if (!response.ok || typeof result?.url !== 'string') {
          const message =
            typeof result?.error === 'string'
              ? result.error
              : `Unable to detect the BellCraft server address (HTTP ${response.status}).`;
          throw new Error(message);
        }
        if (!isReachableFirmwareBackendUrl(result.url)) {
          throw new Error('The detected BellCraft server address is not reachable by the ESP32.');
        }
        if (active) setFirmwareBackendUrl(result.url);
      })
      .catch((error: unknown) => {
        if (active) {
          setFirmwareBackendUrl('');
          setErrorBanner(
            error instanceof Error ? error.message : 'Unable to detect the BellCraft server address.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, [firmwareModalOpen]);

  const refreshDevices = useCallback(async () => {
    if (!user || !mountedRef.current) return;
    const list = await listEsp32Devices(
      user.role === 'company_admin' ? undefined : user.schoolId || undefined
    ).catch(() => [] as Esp32Device[]);
    if (mountedRef.current) {
      setDevices(list);
    }
  }, [user]);
  const refreshDevicesRef = useRef(refreshDevices);
  refreshDevicesRef.current = refreshDevices;

  // Sync Registered Schools list to Express Hardware Bridge so ESP32 firmware SCHOOL_NAME auto-links strictly to its school
  useEffect(() => {
    if (!user) return;
    const registryList = schools.length > 0 ? schools : schoolConfig ? [schoolConfig] : [];
    if (registryList.length === 0) return;
    void syncSchoolsRegistryToBridge(registryList).then((autoLinked) => {
      if (autoLinked > 0) {
        void refreshDevices();
      }
    });
  }, [user, schools, schoolConfig, refreshDevices]);

  // Ensure every school with a linked ESP32 has its schedule synced & cached for automatic background triggers
  useEffect(() => {
    if (!user || user.role !== 'company_admin' || devices.length === 0) return;
    const linkedSchoolIds = Array.from(
      new Set(
        devices
          .filter((d) => d.status === 'linked' && Boolean(d.schoolId))
          .map((d) => d.schoolId as string)
      )
    );
    const loadLinked = () => {
      linkedSchoolIds.forEach((sid) => {
        if (sid === schoolConfig?.id && schoolConfig) {
          linkedWorkspacesRef.current.set(sid, { school: schoolConfig, schedules });
          return;
        }
        const cachedEntry = linkedWorkspacesRef.current.get(sid);
        if (cachedEntry && syncedLinkedSchoolsRef.current.has(sid)) {
          const cur = findCurrentActiveSchedule(
            cachedEntry.schedules,
            cachedEntry.school.activeProfile
          );
          const nxtInfo = findNextUpcomingForBridge(
            cachedEntry.schedules,
            cachedEntry.school.activeProfile
          );
          void syncLiveCurrentActivityToBridge(
            cachedEntry.school,
            cur,
            nxtInfo?.item ?? null,
            nxtInfo?.dateISO ?? ''
          );
        }
        void fetchSchoolWorkspace(sid)
          .then((ws) => {
            if (ws.school) {
              linkedWorkspacesRef.current.set(sid, {
                school: ws.school,
                schedules: ws.schedules,
              });
              if (!syncedLinkedSchoolsRef.current.has(sid)) {
                syncedLinkedSchoolsRef.current.add(sid);
                return syncHardwareScheduleSnapshot(ws.school, ws.schedules).then(() => undefined);
              }
              const cur = findCurrentActiveSchedule(ws.schedules, ws.school.activeProfile);
              const nxtInfo = findNextUpcomingForBridge(ws.schedules, ws.school.activeProfile);
              return syncLiveCurrentActivityToBridge(
                ws.school,
                cur,
                nxtInfo?.item ?? null,
                nxtInfo?.dateISO ?? ''
              );
            }
            return undefined;
          })
          .catch(() => {
            syncedLinkedSchoolsRef.current.delete(sid);
          });
      });
    };
    loadLinked();
    const timer = window.setInterval(loadLinked, 45000);
    return () => window.clearInterval(timer);
  }, [user, devices, schoolConfig, schedules]);

  useEffect(() => {
    if (!user) {
      setDevices([]);
      syncedLinkedSchoolsRef.current.clear();
      return;
    }
    void refreshDevices();
    if (activeTab !== 'devices' && activeTab !== 'timetable') return;
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshDevices();
      }
    }, 8000);
    return () => window.clearInterval(poll);
  }, [user, activeTab, refreshDevices]);

  // Real-time System Online/Offline detection (Browser Network + Firebase RTDB + HTTPS Cloud Check)
  useEffect(() => {
    let active = true;
    let rtdbConnected = false;

    const verifyCloud = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (active) {
          setIsBrowserOnline(false);
          setIsCloudOnline(false);
        }
        return;
      }
      if (active) setIsBrowserOnline(true);
      if (rtdbConnected) {
        if (active) setIsCloudOnline(true);
        return;
      }
      const reachable = await checkCloudConnectivity();
      if (active) {
        setIsCloudOnline(reachable);
      }
    };

    const handleOnline = () => {
      if (!active) return;
      setIsBrowserOnline(true);
      void wakeRealtimeConnection(false);
      void verifyCloud();
    };
    const handleOffline = () => {
      if (!active) return;
      setIsBrowserOnline(false);
      setIsCloudOnline(false);
    };

    const unsubRtdb = subscribeRealtimeConnection((connected) => {
      rtdbConnected = connected;
      if (!active) return;
      if (connected) {
        setIsBrowserOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
        setIsCloudOnline(true);
      } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsCloudOnline(false);
      } else {
        void verifyCloud();
      }
    });

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    void verifyCloud();

    let tickCount = 0;
    const probeTimer = window.setInterval(() => {
      if (active && document.visibilityState === 'visible') {
        tickCount += 1;
        setStatusClockMs(getServerSyncedNowMs());
        if (!rtdbConnected && tickCount % 20 === 0) {
          void verifyCloud();
        }
      }
    }, 500);

    return () => {
      active = false;
      unsubRtdb();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(probeTimer);
    };
  }, []);

  // Real-time ESP32 Online/Offline monitoring + 2-way Button 1 <-> Dashboard Automatic/Manual sync
  useEffect(() => {
    const activeCfg = schoolConfigRef.current;
    if (!user || !activeCfg) {
      setSchoolEsp32Live({ linked: false, online: false, lastSeenMs: null });
      return;
    }
    let active = true;
    const applyLiveStatus = (live: SchoolEsp32LiveStatus) => {
      if (!active) return;
      setSchoolEsp32Live(live);
      if (live.chipId && live.lastSeenMs) {
        setDevices((prev) =>
          prev.map((d) =>
            d.chipId.toLowerCase() === live.chipId &&
            (d.lastSeenMs ?? 0) < (live.lastSeenMs ?? 0)
              ? {
                  ...d,
                  lastSeenMs: live.lastSeenMs,
                  ...(typeof live.hardwareManualMode === 'boolean'
                    ? { hardwareManualMode: live.hardwareManualMode }
                    : {}),
                  ...(live.hwModeActionId !== undefined
                    ? { hwModeActionId: live.hwModeActionId }
                    : {}),
                  ...(live.hwModeChangedAtMs !== undefined
                    ? { hwModeChangedAtMs: live.hwModeChangedAtMs }
                    : {}),
                }
              : d
          )
        );
      }

      const curSchool = schoolConfigRef.current;
      if (
        curSchool &&
        !curSchool.serviceLocked &&
        live.linked &&
        typeof live.hardwareManualMode === 'boolean' &&
        live.hwModeActionId
      ) {
        const nextAuto = !live.hardwareManualMode;
        const hwActId = live.hwModeActionId;
        const hwTs = live.hwModeChangedAtMs ?? 0;
        const webTs = curSchool.modeActionAtMs ?? 0;
        if (curSchool.modeActionId === hwActId) {
          handledHwModeRef.current.set(curSchool.id, hwActId);
        }
        const alreadyHandled =
          handledHwModeRef.current.get(curSchool.id) === hwActId ||
          curSchool.modeActionId === hwActId;
        const webGuardUntil = pendingWebModeGuardRef.current.get(curSchool.id) ?? 0;
        const withinWebGuard =
          Date.now() < webGuardUntil && !(hwTs > 0 && webTs > 0 && hwTs > webTs + 1500);
        const isFresherThanWeb = hwTs === 0 || webTs === 0 || hwTs > webTs;

        if (!alreadyHandled && !withinWebGuard && isFresherThanWeb) {
          handledHwModeRef.current.set(curSchool.id, hwActId);
          pendingWebModeGuardRef.current.delete(curSchool.id);
          const appliedAtMs = hwTs > 0 ? hwTs : Date.now();
          setSchoolConfig((prev) =>
            prev && prev.id === curSchool.id
              ? {
                  ...prev,
                  autoRingEnabled: nextAuto,
                  modeActionId: hwActId,
                  modeActionAtMs: appliedAtMs,
                }
              : prev
          );
          setSchools((prev) =>
            prev.map((s) =>
              s.id === curSchool.id
                ? {
                    ...s,
                    autoRingEnabled: nextAuto,
                    modeActionId: hwActId,
                    modeActionAtMs: appliedAtMs,
                  }
                : s
            )
          );
          const cached = linkedWorkspacesRef.current.get(curSchool.id);
          if (cached) {
            linkedWorkspacesRef.current.set(curSchool.id, {
              ...cached,
              school: {
                ...cached.school,
                autoRingEnabled: nextAuto,
                modeActionId: hwActId,
                modeActionAtMs: appliedAtMs,
              },
            });
          }
          if (!nextAuto) {
            stopAllBells();
            setIsRingingTitle(null);
          }
          void syncAutoRingFromHardwareButton(curSchool, nextAuto, hwActId, appliedAtMs).catch(
            () => {}
          );
          setStatusNotice(
            language === 'rw'
              ? nextAuto
                ? 'Hardware Button 1 yashyize Sisitemu muri AUTOMATIC (Web Dashboard yahujwe).'
                : 'Hardware Button 1 yashyize Sisitemu muri MANUAL (Web Dashboard yahujwe).'
              : nextAuto
              ? 'Hardware Button 1 switched System to AUTOMATIC (Web Dashboard synced).'
              : 'Hardware Button 1 switched System to MANUAL (Web Dashboard synced).'
          );
        }
      }
    };

    const unsubLive = subscribeSchoolEsp32LiveStatus(activeCfg, applyLiveStatus);
    const pollEspStatus = async () => {
      const cfg = schoolConfigRef.current;
      if (!cfg) return;
      const live = await fetchSchoolEsp32LiveStatus(cfg).catch(() => null);
      if (active && live) {
        applyLiveStatus(live);
      }
    };
    void pollEspStatus();
    const timer = window.setInterval(() => {
      if (active && document.visibilityState === 'visible') {
        void pollEspStatus();
      }
    }, 2500);
    return () => {
      active = false;
      unsubLive();
      window.clearInterval(timer);
    };
  }, [
    user,
    schoolConfig?.id,
    schoolConfig?.schoolName,
    schoolConfig?.hardware?.connectedChipId,
    language,
  ]);

  // Real-time School ON/OFF (Billing / Suspension Lock) subscriptions
  useEffect(() => {
    const targetSchoolId = schoolConfig?.id ?? selectedSchoolId ?? user?.schoolId ?? null;
    if (!user || !targetSchoolId) return;
    return subscribeSchoolServiceLock(targetSchoolId, (locked) => {
      setSchoolConfig((prev) =>
        prev && prev.id === targetSchoolId && Boolean(prev.serviceLocked) !== locked
          ? { ...prev, serviceLocked: locked }
          : prev
      );
      setSchools((prev) =>
        prev.map((s) => (s.id === targetSchoolId ? { ...s, serviceLocked: locked } : s))
      );
      const cached = linkedWorkspacesRef.current.get(targetSchoolId);
      if (cached) {
        linkedWorkspacesRef.current.set(targetSchoolId, {
          ...cached,
          school: { ...cached.school, serviceLocked: locked },
        });
      }
      if (locked) {
        stopAllBells();
        setIsRingingTitle(null);
      }
    });
  }, [user, schoolConfig?.id, selectedSchoolId]);

  useEffect(() => {
    if (!user || user.role !== 'company_admin') return;
    return subscribeAllSchoolsServiceLocks((locksBySchoolId) => {
      setSchools((prev) =>
        prev.map((s) => {
          const info = locksBySchoolId[s.id];
          if (!info) return s;
          if (Boolean(s.serviceLocked) === info.locked && s.serviceLockedAtMs === info.atMs) {
            return s;
          }
          return {
            ...s,
            serviceLocked: info.locked,
            serviceLockedAtMs: info.atMs ?? s.serviceLockedAtMs ?? null,
          };
        })
      );
      setSchoolConfig((prev) => {
        if (!prev) return prev;
        const info = locksBySchoolId[prev.id];
        if (!info) return prev;
        if (Boolean(prev.serviceLocked) === info.locked) return prev;
        return {
          ...prev,
          serviceLocked: info.locked,
          serviceLockedAtMs: info.atMs ?? prev.serviceLockedAtMs ?? null,
        };
      });
    });
  }, [user]);

  const verifyRtdbBridge = useCallback(async () => {
    setCheckingBridge(true);
    const result = await checkEsp32RtdbBridgeStatus();
    if (mountedRef.current) {
      setRtdbBridgeStatus(result);
      setCheckingBridge(false);
    }
  }, []);

  useEffect(() => {
    if (!firmwareModalOpen) return;
    void verifyRtdbBridge();
  }, [firmwareModalOpen, verifyRtdbBridge]);

  // Real-time bell trigger check on exact second 00 without re-rendering ConsolePage every second
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = getSyncedNow(networkOffsetMsRef.current);
      const hhmm = `${String(current.getHours()).padStart(2, '0')}:${String(current.getMinutes()).padStart(2, '0')}`;
      if (lastMinuteKeyRef.current !== hhmm) {
        lastMinuteKeyRef.current = hhmm;
        setNow(current);
      }

      const activeUser = userRef.current;
      const activeSchool = schoolConfigRef.current;
      if (!activeUser || current.getFullYear() < 2024) return;

      const ss = current.getSeconds();
      const todayWeekday = JS_DAY_TO_WEEKDAY[current.getDay()];
      const todayISO = `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}-${String(current.getDate()).padStart(2, '0')}`;

      const scheduleSchoolId =
        activeSchool?.id ?? selectedSchoolIdRef.current ?? userRef.current?.schoolId ?? null;
      schedulesRef.current.forEach((item) => {
        if (item.profile !== 'Exams') return;
        const endAtMs = getExamEndAtMs(item);
        if (
          endAtMs === null ||
          current.getTime() <= endAtMs + 5_000 ||
          !scheduleSchoolId ||
          activeSchool?.serviceLocked
        ) {
          return;
        }

        const deleteKey = `${scheduleSchoolId}/${item.id}`;
        const lastAttemptAt = expiredScheduleDeleteAttemptsRef.current.get(deleteKey) ?? 0;
        if (
          deletingExpiredSchedulesRef.current.has(deleteKey) ||
          current.getTime() - lastAttemptAt < 60_000
        ) {
          return;
        }
        deletingExpiredSchedulesRef.current.add(deleteKey);
        expiredScheduleDeleteAttemptsRef.current.set(deleteKey, current.getTime());
        void deleteBellSchedule(scheduleSchoolId, item.id)
          .then(() => {
            expiredScheduleDeleteAttemptsRef.current.delete(deleteKey);
            if (schoolConfigRef.current?.id === scheduleSchoolId) {
              setSchedules((prev) => prev.filter((schedule) => schedule.id !== item.id));
            }
            setSchools((prev) =>
              prev.map((school) =>
                school.id === scheduleSchoolId
                  ? { ...school, scheduleCount: Math.max(0, (school.scheduleCount ?? 1) - 1) }
                  : school
              )
            );
          })
          .catch((error: unknown) => {
            if (schoolConfigRef.current?.id === scheduleSchoolId) {
              setErrorBanner(
                error instanceof Error
                  ? `Could not auto-delete expired exam "${item.title}": ${error.message}`
                  : `Could not auto-delete expired exam "${item.title}".`
              );
            }
          })
          .finally(() => deletingExpiredSchedulesRef.current.delete(deleteKey));
      });

      const processSchoolAutoBells = (
        targetSchool: SchoolConfig,
        targetSchedules: BellSchedule[],
        isCurrentlyViewedSchool: boolean
      ) => {
        if (!targetSchool.autoRingEnabled || targetSchool.serviceLocked) return;
        const activeToday = targetSchedules.filter((item) => {
          if (!item.enabled || item.profile !== targetSchool.activeProfile) return false;
          if (item.examDate) {
            const startAtMs = getExamStartAtMs(item);
            const endAtMs = getExamEndAtMs(item);
            return (
              startAtMs !== null &&
              endAtMs !== null &&
              current.getTime() >= startAtMs &&
              current.getTime() <= endAtMs + 5_000
            );
          }
          const previousWeekday = WEEKDAYS[
            (WEEKDAYS.indexOf(todayWeekday) + WEEKDAYS.length - 1) % WEEKDAYS.length
          ];
          return matchesRecurringScheduleDay(
            item.days,
            item.time,
            item.endTime || item.time,
            todayWeekday,
            previousWeekday,
            hhmm
          );
        });

        // Single bell per minute guard: if one activity ends at HH:MM and the next starts at HH:MM (e.g. 12:30),
        // ring ONLY ONCE (5s total, never 5s + 5s = 10s), preferring the starting activity.
        if (ss <= 5) {
          const startBellItem = activeToday.find(
            (bell) => {
              if (bell.profile === 'Exams') {
                const startAtMs = getExamStartAtMs(bell);
                return (
                  startAtMs !== null &&
                  current.getTime() >= startAtMs &&
                  current.getTime() <= startAtMs + 5_000
                );
              }
              return (
                bell.time === hhmm &&
                (!bell.endTime || bell.endTime <= bell.time || hhmm < bell.endTime)
              );
            }
          );
          const endBellItem = startBellItem
            ? undefined
            : activeToday.find(
                (bell) => {
                  if (bell.profile === 'Exams') {
                    const endAtMs = getExamEndAtMs(bell);
                    return (
                      endAtMs !== null &&
                      current.getTime() >= endAtMs &&
                      current.getTime() <= endAtMs + 5_000
                    );
                  }
                  if (!bell.endTime || bell.endTime !== hhmm || bell.endTime === bell.time) {
                    return false;
                  }
                  const overnight = bell.endTime < bell.time;
                  return overnight
                    ? bell.days.includes(previousWeekday)
                    : bell.days.includes(todayWeekday);
                }
              );
          const chosenBell = startBellItem ?? endBellItem;
          if (chosenBell) {
            const minuteTriggerKey = chosenBell.profile === 'Exams'
              ? `${targetSchool.id}-${chosenBell.id}-${startBellItem ? 'start' : 'end'}-${current.getTime() - (current.getTime() % 60_000)}`
              : `${targetSchool.id}-${todayISO}-min-${hhmm}`;
            if (!lastAutoTriggeredKeysRef.current.has(minuteTriggerKey)) {
              lastAutoTriggeredKeysRef.current.add(minuteTriggerKey);
              const hardwareEnabled = targetSchool.hardware?.config?.enabled ?? true;
              const deviceKey = targetSchool.hardware?.config?.deviceKey;
              const ringTitle = startBellItem ? chosenBell.title : `${chosenBell.title} (End)`;
              if (isCurrentlyViewedSchool) {
                setIsRingingTitle(ringTitle);
                playSchoolBell(chosenBell.tone, targetSchool.masterVolume, () =>
                  setIsRingingTitle(null)
                );
              }
              if (hardwareEnabled) {
                dispatchHardwareRingCommand(targetSchool.id, {
                  title: ringTitle,
                  tone: chosenBell.tone,
                  durationSec: chosenBell.durationSec,
                  triggerType: 'Automatic',
                  profile: chosenBell.profile,
                  deviceKey,
                  schoolName: targetSchool.schoolName,
                  commandId: `auto-${minuteTriggerKey}`,
                })
                  .then(() => refreshDevicesRef.current())
                  .catch((error: unknown) => {
                    console.error('Automatic hardware command could not be queued:', error);
                    if (isCurrentlyViewedSchool && mountedRef.current) {
                      setErrorBanner(
                        error instanceof Error
                          ? error.message
                          : 'Automatic hardware command could not be queued.'
                      );
                    }
                  });
              }
              createRingLog(targetSchool.id, {
                title: ringTitle,
                zone: chosenBell.zone,
                tone: chosenBell.tone,
                triggerType: 'Automatic',
              })
                .then((createdLog) => {
                  if (isCurrentlyViewedSchool) {
                    setLogs((prev) => [createdLog, ...prev].slice(0, 10));
                  }
                })
                .catch((error: unknown) =>
                  console.error('Automatic bell request could not be logged:', error)
                );
            }
          }
        }

        activeToday.forEach((bell) => {
          const hardwareEnabled = targetSchool.hardware?.config?.enabled ?? true;
          const deviceKey = targetSchool.hardware?.config?.deviceKey;

          if (bell.profile !== 'Exams') return;
          const startAtMs = getExamStartAtMs(bell);
          const endAtMs = getExamEndAtMs(bell);
          if (startAtMs === null || endAtMs === null || endAtMs <= startAtMs) return;
          const halfwayAtMs = startAtMs + Math.floor((endAtMs - startAtMs) / 2);
          if (
            current.getTime() < halfwayAtMs ||
            current.getTime() > halfwayAtMs + 5_000
          ) {
            return;
          }

          const triggerKey = `${targetSchool.id}-${bell.id}-half-${halfwayAtMs}`;
          if (lastAutoTriggeredKeysRef.current.has(triggerKey)) return;
          lastAutoTriggeredKeysRef.current.add(triggerKey);
          const chkTitle = `${bell.title} (1/2 Time)`;
          if (isCurrentlyViewedSchool) {
            setIsRingingTitle(chkTitle);
            playSchoolBell(bell.tone, targetSchool.masterVolume, () =>
              setIsRingingTitle(null)
            );
          }
          if (hardwareEnabled) {
            dispatchHardwareRingCommand(targetSchool.id, {
              title: chkTitle,
              tone: bell.tone,
              durationSec: 1,
              triggerType: 'Automatic',
              profile: bell.profile,
              singlePulse: true,
              deviceKey,
              schoolName: targetSchool.schoolName,
              commandId: `auto-${targetSchool.id}-${bell.id}-half-${halfwayAtMs}`,
            })
              .then(() => refreshDevicesRef.current())
              .catch((error: unknown) => {
                console.error('Exam midpoint hardware command could not be queued:', error);
                if (isCurrentlyViewedSchool && mountedRef.current) {
                  setErrorBanner(
                    error instanceof Error
                      ? error.message
                      : 'Exam midpoint hardware command could not be queued.'
                  );
                }
              });
          }
          createRingLog(targetSchool.id, {
            title: chkTitle,
            zone: bell.zone,
            tone: bell.tone,
            triggerType: 'Automatic',
          })
            .then((createdLog) => {
              if (isCurrentlyViewedSchool) {
                setLogs((prev) => [createdLog, ...prev].slice(0, 10));
              }
            })
            .catch((error: unknown) =>
              console.error('Exam midpoint request could not be logged:', error)
            );
        });
      };

      if (activeSchool) {
        processSchoolAutoBells(activeSchool, schedulesRef.current, true);
      }
      if (activeUser.role === 'company_admin') {
        linkedWorkspacesRef.current.forEach((entry, sid) => {
          if (sid === activeSchool?.id) return;
          processSchoolAutoBells(entry.school, entry.schedules, false);
        });
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  const activeProfile: ScheduleProfile = schoolConfig?.activeProfile ?? 'Studying';
  const todayWeekday = JS_DAY_TO_WEEKDAY[now.getDay()];
  const previousWeekday = JS_DAY_TO_WEEKDAY[(now.getDay() + 6) % 7];
  const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const activeTodaySchedules = useMemo(() => {
    return schedules
      .filter(
        (s) =>
          s.enabled &&
          s.profile === activeProfile &&
          (s.examDate
            ? Boolean(
                (s.examStartDate || s.examDate) &&
                (s.examEndDate || s.examDate) &&
                todayISO >= (s.examStartDate || s.examDate!) &&
                todayISO <= (s.examEndDate || s.examDate!)
              )
            : matchesRecurringScheduleDay(
                s.days,
                s.time,
                s.endTime || s.time,
                todayWeekday,
                previousWeekday,
                currentHHMM
              ))
      )
      .sort(
        (a, b) =>
          a.time.localeCompare(b.time) || (a.endTime || '').localeCompare(b.endTime || '')
      );
  }, [schedules, activeProfile, todayWeekday, previousWeekday, todayISO, currentHHMM]);

  const currentActivity = useMemo(() => {
    const matching = activeTodaySchedules.filter((s) => {
      if (s.profile === 'Exams') {
        const startAtMs = getExamStartAtMs(s);
        const endAtMs = getExamEndAtMs(s);
        return (
          startAtMs !== null &&
          endAtMs !== null &&
          now.getTime() >= startAtMs &&
          now.getTime() <= endAtMs
        );
      }
      return isRecurringScheduleActive(
        s.days,
        s.time,
        s.endTime || s.time,
        todayWeekday,
        previousWeekday,
        currentHHMM
      );
    });
    return matching.length > 0 ? matching[matching.length - 1] : null;
  }, [activeTodaySchedules, currentHHMM, now]);

  const nextScheduledBell = useMemo(() => {
    return (
      activeTodaySchedules.find((s) => {
        if (s.profile === 'Exams') {
          const startAtMs = getExamStartAtMs(s);
          return startAtMs !== null && startAtMs > now.getTime();
        }
        return s.time > currentHHMM;
      }) ??
      activeTodaySchedules.find(
        (s) => s.profile === 'Exams' && (getExamEndAtMs(s) ?? 0) > now.getTime()
      ) ??
      null
    );
  }, [activeTodaySchedules, currentHHMM, now]);

  const nextUpcomingForBridge = useMemo(() => {
    if (nextScheduledBell) {
      return { item: nextScheduledBell, dateISO: todayISO };
    }
    return findNextUpcomingForBridge(schedules, activeProfile, now);
  }, [nextScheduledBell, todayISO, schedules, activeProfile, now]);

  const lastLiveActivitySigRef = useRef<string>('');
  useEffect(() => {
    if (!user || !schoolConfig) return;
    const curSig = currentActivity
      ? `${currentActivity.id}|${currentActivity.title}|${currentActivity.time}|${currentActivity.endTime || ''}`
      : 'NONE';
    const nxtSig = nextUpcomingForBridge
      ? `${nextUpcomingForBridge.item.id}|${nextUpcomingForBridge.item.title}|${nextUpcomingForBridge.item.time}|${nextUpcomingForBridge.dateISO}`
      : 'NONE';
    const sig = `${schoolConfig.id}|${schoolConfig.schoolName}|${curSig}|${nxtSig}`;
    if (lastLiveActivitySigRef.current === sig) return;
    lastLiveActivitySigRef.current = sig;
    void syncLiveCurrentActivityToBridge(
      schoolConfig,
      currentActivity,
      nextUpcomingForBridge?.item ?? null,
      nextUpcomingForBridge?.dateISO ?? ''
    );
  }, [user, schoolConfig, currentActivity, nextUpcomingForBridge]);

  const latestRingLog = logs[0] ?? null;
  const isAutomaticMode = user ? (schoolConfig?.autoRingEnabled ?? true) : guestAutoMode;

  const dayCounts = useMemo(() => {
    const counts: Record<Weekday, number> = {
      Mon: 0,
      Tue: 0,
      Wed: 0,
      Thu: 0,
      Fri: 0,
      Sat: 0,
      Sun: 0,
    };
    schedules.forEach((item) => {
      if (item.profile !== activeProfile) return;
      WEEKDAYS.forEach((day) => {
        if (item.days.includes(day)) counts[day] += 1;
      });
    });
    return counts;
  }, [schedules, activeProfile]);

  const filteredSchedules = useMemo(() => {
    return schedules
      .filter((item) => {
        if (item.profile !== activeProfile) return false;
        if (
          selectedDay !== 'All' &&
          item.profile !== 'Exams' &&
          !item.days.includes(selectedDay)
        ) {
          return false;
        }

        const q = searchQuery.trim().toLowerCase();
        return (
          !q ||
          item.title.toLowerCase().includes(q) ||
          (item.teacherName?.toLowerCase().includes(q) ?? false) ||
          (item.examDate?.includes(q) ?? false) ||
          (item.examStartDate?.includes(q) ?? false) ||
          (item.examEndDate?.includes(q) ?? false) ||
          item.time.includes(q) ||
          item.endTime.includes(q)
        );
      })
      .sort((a, b) => {
        if (a.profile === 'Exams' && b.profile === 'Exams') {
          return (getExamStartAtMs(a) ?? 0) - (getExamStartAtMs(b) ?? 0);
        }
        return a.time.localeCompare(b.time) || a.endTime.localeCompare(b.endTime);
      });
  }, [schedules, activeProfile, selectedDay, searchQuery]);

  const dayOverview = useMemo(() => {
    if (filteredSchedules.length === 0) return null;
    const firstStart = filteredSchedules[0].time;
    const lastEnd = filteredSchedules.reduce(
      (maxEnd, item) => (item.endTime && item.endTime > maxEnd ? item.endTime : maxEnd),
      filteredSchedules[0].endTime || filteredSchedules[0].time
    );
    const enabledCount = filteredSchedules.filter((s) => s.enabled).length;
    return {
      firstStart,
      lastEnd,
      totalCount: filteredSchedules.length,
      enabledCount,
    };
  }, [filteredSchedules]);

  const filteredSchools = useMemo(() => {
    const q = schoolSearchQuery.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter(
      (s) =>
        s.schoolName.toLowerCase().includes(q) || s.campusLocation.toLowerCase().includes(q)
    );
  }, [schools, schoolSearchQuery]);

  const activeSchoolId = schoolConfig?.id ?? selectedSchoolId ?? user?.schoolId ?? null;

  const activeSchoolLinkedDevices = useMemo(
    () =>
      activeSchoolId
        ? devices.filter((d) => d.status === 'linked' && d.schoolId === activeSchoolId)
        : [],
    [devices, activeSchoolId]
  );

  const isSystemOnline = isBrowserOnline && isCloudOnline;

  const activeEsp32Status = useMemo(() => {
    const dev = activeSchoolLinkedDevices[0];
    if (dev) {
      const bestLastSeen = Math.max(dev.lastSeenMs ?? 0, schoolEsp32Live.lastSeenMs ?? 0) || null;
      return {
        linked: true,
        online: isSystemOnline && isEsp32DeviceOnline(bestLastSeen, statusClockMs),
        serialNumber: dev.serialNumber || schoolEsp32Live.serialNumber,
        lastSeenMs: bestLastSeen,
      };
    }
    if (schoolEsp32Live.linked) {
      return {
        linked: true,
        online: isSystemOnline && isEsp32DeviceOnline(schoolEsp32Live.lastSeenMs, statusClockMs),
        serialNumber: schoolEsp32Live.serialNumber,
        lastSeenMs: schoolEsp32Live.lastSeenMs,
      };
    }
    return {
      linked: false,
      online: false,
      serialNumber: undefined,
      lastSeenMs: null as number | null,
    };
  }, [activeSchoolLinkedDevices, schoolEsp32Live, isSystemOnline, statusClockMs]);

  const hardwareConfig = schoolConfig?.hardware?.config;
  const lampScheduledState =
    user && activeEsp32Status.online
      ? getScheduledLampState(
          statusClockMs,
          hardwareConfig?.lampStartTime ?? '08:00',
          hardwareConfig?.lampEndTime ?? '06:00',
          typeof hardwareConfig?.timezoneOffsetMinutes === 'number' &&
          Number.isFinite(hardwareConfig.timezoneOffsetMinutes)
            ? hardwareConfig.timezoneOffsetMinutes
            : -new Date().getTimezoneOffset()
        )
      : null;
  const lampIsOn = Boolean(hardwareConfig?.lampControlEnabled ?? true) && lampScheduledState === true;

  const unassignedDevicesCount = useMemo(
    () => devices.filter((d) => d.status === 'awaiting_assignment' || !d.schoolId).length,
    [devices]
  );

  const filteredDevices = useMemo(() => {
    const q = deviceSearchQuery.trim().toLowerCase();
    return devices.filter((d) => {
      if (deviceFilter === 'unassigned' && d.status === 'linked' && d.schoolId) {
        return false;
      }
      if (!q) return true;
      return (
        d.serialNumber.toLowerCase().includes(q) ||
        d.chipId.toLowerCase().includes(q) ||
        (d.schoolName?.toLowerCase().includes(q) ?? false) ||
        (d.schoolEmail?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [devices, deviceFilter, deviceSearchQuery]);

  const triggerManualRing = async (
    title: string,
    tone: BellTone,
    zone = 'All Campus',
    profile?: ScheduleProfile
  ) => {
    setCardManualNotice(null);
    if (!user) {
      setIsRingingTitle(title);
      playSchoolBell(tone, 85, () => setIsRingingTitle(null));
      setCardManualNotice({
        text:
          language === 'rw'
            ? 'Injira muri konti yawe mbere yo kuvuza inzogera ya hardware y’ikigo (iyi ni preview).'
            : 'Playing browser preview — sign in to ring the physical school bell.',
        tone: 'info',
      });
      return;
    }
    if (!activeSchoolId) {
      const msg =
        language === 'rw'
          ? 'Hitamo ikigo mbere yo kuvuza inzogera.'
          : 'Select a school first before ringing the manual bell.';
      setErrorBanner(msg);
      setCardManualNotice({ text: msg, tone: 'error' });
      return;
    }
    if (schoolConfig?.serviceLocked) {
      const msg =
        language === 'rw'
          ? 'LOCKED: Sisitemu y’iki kigo irafunze (OFF). Ishyire kuri ON kugirango yongere gukora.'
          : 'LOCKED: This school is turned OFF. Turn it back ON before ringing.';
      setErrorBanner(msg);
      setCardManualNotice({ text: msg, tone: 'error' });
      return;
    }
    if (!isSystemOnline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      const msg =
        language === 'rw'
          ? 'Nta internet ihari (System OFFLINE). Subizaho internet mbere yo kuvuza.'
          : 'System is OFFLINE. Reconnect to the internet before sending bell commands.';
      setErrorBanner(msg);
      setCardManualNotice({ text: msg, tone: 'error' });
      return;
    }

    const hardwareEnabled = schoolConfig?.hardware?.config?.enabled ?? true;
    const deviceKey = schoolConfig?.hardware?.config?.deviceKey;

    if (hardwareEnabled) {
      if (verifyingCommand) return;
      setVerifyingCommand(true);
      try {
        const verification = await verifyEsp32OnlineBeforeCommand(schoolConfig);
        if (!mountedRef.current) return;
        setStatusClockMs(getServerSyncedNowMs());
        setSchoolEsp32Live((prev) => ({
          ...prev,
          linked: verification.linked,
          online: verification.online,
          serialNumber: verification.serialNumber,
          chipId: verification.chipId,
          lastSeenMs: verification.lastSeenMs,
        }));
        if (!verification.ready) {
          const msg =
            verification.reason ||
            'ESP32 is OFFLINE. Power on ESP32 and wait for ESP32: ONLINE before ringing.';
          setErrorBanner(msg);
          setCardManualNotice({ text: msg, tone: 'error' });
          return;
        }
      } finally {
        if (mountedRef.current) {
          setVerifyingCommand(false);
        }
      }
    }

    setErrorBanner(null);
    setCardManualNotice(null);
    setIsRingingTitle(title);
    playSchoolBell(tone, schoolConfig?.masterVolume ?? 85, () => setIsRingingTitle(null));
    void wakeRealtimeConnection(false);

    if (hardwareEnabled) {
      dispatchHardwareRingCommand(activeSchoolId, {
        title,
        tone,
        durationSec: schoolConfig?.hardware?.config?.defaultDurationSec || 5,
        triggerType: 'Manual',
        ...(profile ? { profile } : {}),
        deviceKey,
        schoolName: schoolConfig?.schoolName,
      })
        .then(async (command) => {
          refreshDevices();
          const acknowledged = await waitForHardwareCommandAcknowledgement(
            deviceKey || '',
            command.commandId
          );
          if (mountedRef.current) {
            setCardManualNotice({
              text: acknowledged
                ? 'ESP32 acknowledged the command. Physical relay and bell operation are not sensor-confirmed.'
                : 'Command was queued, but no ESP32 acknowledgement arrived before timeout. Physical bell status is unknown.',
              tone: acknowledged ? 'info' : 'error',
            });
          }
        })
        .catch((err) => {
          if (mountedRef.current) {
            const msg =
              err instanceof Error
                ? err.message
                : 'Failed to send manual bell command to ESP32 bridge.';
            setErrorBanner(msg);
            setCardManualNotice({ text: msg, tone: 'error' });
          }
        });
    }
    createRingLog(activeSchoolId, {
      title,
      zone,
      tone,
      triggerType: 'Manual',
    })
      .then((log) => {
        if (mountedRef.current) {
          setLogs((prev) => [log, ...prev].slice(0, 50));
        }
      })
      .catch((err) => {
        if (mountedRef.current) {
          setErrorBanner(err instanceof Error ? err.message : 'Could not log manual bell ring.');
        }
      });
  };

  const handleStopRinging = () => {
    stopAllBells();
    setIsRingingTitle(null);
    if (user && activeSchoolId) {
      void wakeRealtimeConnection(false);
      stopHardwareRingCommand(
        activeSchoolId,
        schoolConfig?.hardware?.config?.deviceKey,
        schoolConfig?.schoolName
      ).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Unable to send hardware stop command.';
        if (mountedRef.current) {
          setErrorBanner(message);
          setCardManualNotice({ text: message, tone: 'error' });
        }
      });
    }
  };

  const handleCopyValue = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKeyLabel(label);
      window.setTimeout(() => setCopiedKeyLabel((prev) => (prev === label ? null : prev)), 2000);
    } catch {
      setStatusNotice(`Copy ${label}: ${text}`);
    }
  };

  const loadFirmwareLampSettings = (schoolId: string) => {
    const config = schools.find((school) => school.id === schoolId)?.hardware?.config;
    setFirmwareLampEnabled(config?.lampControlEnabled ?? true);
    setFirmwareLampRelayPin(config?.lampRelayPin ?? 18);
    setFirmwareLampStartTime(config?.lampStartTime ?? '08:00');
    setFirmwareLampEndTime(config?.lampEndTime ?? '06:00');
  };

  const handleSaveFirmwareLampSettings = async () => {
    const school = schools.find((item) => item.id === firmwareSchoolId);
    if (!school) {
      setErrorBanner('Select a target school before saving lamp settings.');
      return;
    }

    setErrorBanner(null);
    setSavingFirmwareLampSettings(true);
    try {
      const saved = await saveSchoolHardwareConfig(school.id, school.hardware?.config, {
        lampControlEnabled: firmwareLampEnabled,
        lampRelayPin: firmwareLampRelayPin,
        lampStartTime: firmwareLampStartTime,
        lampEndTime: firmwareLampEndTime,
      });
      const withSavedHardware = (item: SchoolConfig): SchoolConfig => ({
        ...item,
        hardware: item.hardware
          ? {
              ...item.hardware,
              config: saved.config,
              lastSyncedAtMs: saved.lastSyncedAtMs,
            }
          : saved,
      });
      setSchools((previous) =>
        previous.map((item) =>
          item.id === school.id ? withSavedHardware(item) : item
        )
      );
      setSchoolConfig((previous) =>
        previous?.id === school.id ? withSavedHardware(previous) : previous
      );
      const linked = linkedWorkspacesRef.current.get(school.id);
      if (linked) {
        linkedWorkspacesRef.current.set(school.id, {
          ...linked,
          school: withSavedHardware(linked.school),
        });
      }
      setStatusNotice(
        `Lamp settings saved to lampSettings/${school.id}. The ESP32 will store them in NVS on its next sync.`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to save lamp settings to Firebase.'
      );
    } finally {
      setSavingFirmwareLampSettings(false);
    }
  };

  const handleRegisterEsp32Device = async (e: FormEvent) => {
    e.preventDefault();
    if (!isCompanyAdmin) return;
    setErrorBanner(null);
    setAddingDevice(true);
    try {
      const targetSchool = newDeviceSchoolId
        ? schools.find((s) => s.id === newDeviceSchoolId) || null
        : null;
      const created = await registerEsp32Device({
        serialNumber: newDeviceSerial.trim() || undefined,
        chipId: newDeviceChipId.trim(),
        relayPin: newDeviceRelayPin,
        schoolId: targetSchool?.id ?? null,
        schoolName: targetSchool?.schoolName ?? null,
        schoolEmail: targetSchool ? targetSchool.primaryEmail || targetSchool.campusLocation : null,
      });
      setAddDeviceModalOpen(false);
      setNewDeviceSerial('');
      setNewDeviceChipId('');
      setNewDeviceRelayPin(2);
      setNewDeviceSchoolId('');
      if (targetSchool) {
        const ws = await fetchSchoolWorkspace(targetSchool.id).catch(() => null);
        if (ws?.school) {
          await syncHardwareScheduleSnapshot(ws.school, ws.schedules);
        }
      }
      await refreshDevices();
      setStatusNotice(
        created.status === 'linked'
          ? `ESP32 ${created.serialNumber} registered & linked to ${created.schoolName}.`
          : `ESP32 ${created.serialNumber} added as Awaiting Assignment.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to register ESP32 device.');
    } finally {
      setAddingDevice(false);
    }
  };

  const handleAssignDeviceSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isCompanyAdmin || !assigningDevice || !assignSchoolIdInput) return;
    const school = schools.find((s) => s.id === assignSchoolIdInput);
    if (!school) return;
    setErrorBanner(null);
    setAssigningSaving(true);
    try {
      const updated = await assignEsp32DeviceToSchool(assigningDevice.id, {
        id: school.id,
        schoolName: school.schoolName,
        email: school.primaryEmail || school.campusLocation,
      });
      const ws = await fetchSchoolWorkspace(school.id).catch(() => null);
      if (ws?.school) {
        await syncHardwareScheduleSnapshot(ws.school, ws.schedules);
      }
      setAssigningDevice(null);
      setAssignSchoolIdInput('');
      await refreshDevices();
      setStatusNotice(
        `ESP32 ${updated.serialNumber} (Chip ${updated.chipId}) linked to ${school.schoolName} only.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to assign ESP32 device.');
    } finally {
      setAssigningSaving(false);
    }
  };

  const handleUnassignDevice = async (device: Esp32Device) => {
    if (!isCompanyAdmin) return;
    setErrorBanner(null);
    try {
      await unassignEsp32Device(device.id);
      await refreshDevices();
      setStatusNotice(`ESP32 ${device.serialNumber} unassigned.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to unassign ESP32 device.');
    }
  };

  const handleDeleteDevice = async (device: Esp32Device) => {
    if (!isCompanyAdmin) return;
    setErrorBanner(null);
    try {
      await deleteEsp32Device(device.id);
      setConfirmDeleteDeviceId(null);
      await refreshDevices();
      setStatusNotice(`ESP32 ${device.serialNumber} removed.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to delete ESP32 device.');
    }
  };

  const handleTestDeviceRing = async (device: Esp32Device) => {
    if (!device.schoolId) return;
    const linkedSchool = schools.find((s) => s.id === device.schoolId);
    if (linkedSchool?.serviceLocked) {
      setErrorBanner(
        `LOCKED: ${linkedSchool.schoolName} is currently turned OFF. Switch it ON before testing hardware.`
      );
      return;
    }
    setErrorBanner(null);
    const title = `ESP32 Test Ring (${device.serialNumber})`;
    setIsRingingTitle(title);
    playSchoolBell('brass-bell', schoolConfig?.masterVolume ?? 85, () => setIsRingingTitle(null));
    try {
      const command = await dispatchHardwareRingCommand(device.schoolId, {
        title,
        tone: 'brass-bell',
        durationSec: 5,
        triggerType: 'Test',
        schoolName: device.schoolName || undefined,
      });
      await refreshDevices();
      const acknowledged = await waitForHardwareCommandAcknowledgement(
        linkedSchool?.hardware?.config?.deviceKey || '',
        command.commandId
      );
      setStatusNotice(
        acknowledged
          ? `ESP32 acknowledged the test command for ${device.serialNumber}. Physical bell operation is not sensor-confirmed.`
          : `Test command queued for ${device.serialNumber}, but no ESP32 acknowledgement arrived before timeout.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to push ring command to ESP32.');
    }
  };

  const handleVerifyAndSyncHardware = async () => {
    if (!user || !schoolConfig) return;
    setErrorBanner(null);
    setVerifyingHardwareSync(true);
    try {
      const res = await syncHardwareScheduleSnapshot(schoolConfig, schedules);
      setLastDbSyncState({ ok: res.dbSynced, atMs: res.updatedAtMs });
      await refreshDevices();
      if (res.dbSynced) {
        setStatusNotice(
          `Database synced (${schedules.length} activities, TZ offset ${res.timezoneOffsetMinutes}m). ESP32 will confirm Flash EEPROM backup within seconds.`
        );
      } else {
        setErrorBanner(
          res.serverSyncError
            ? `Warning: ${res.serverSyncError}`
            : 'Warning: Cloud RTDB schedule snapshot could not be confirmed. Check your internet connection and try again.'
        );
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to verify hardware sync.');
    } finally {
      setVerifyingHardwareSync(false);
    }
  };

  const handleSaveSchedule = async (
    payload: Omit<BellSchedule, 'id' | 'ownerId'>,
    existingId?: string
  ) => {
    if (!user || !activeSchoolId) return;
    if (schoolConfig?.serviceLocked && !isCompanyAdmin) {
      throw new Error('LOCKED: System is currently turned OFF by BellCraft Company.');
    }
    setErrorBanner(null);
    if (existingId) {
      const updated = await updateBellSchedule(activeSchoolId, existingId, payload);
      setSchedules((prev) =>
        prev
          .map((item) => (item.id === existingId ? updated : item))
          .sort((a, b) => a.time.localeCompare(b.time))
      );
      setStatusNotice(`Updated "${payload.title}" at ${payload.time} (syncing to Database & ESP32 EEPROM).`);
    } else {
      const created = await createBellSchedule(activeSchoolId, payload);
      setSchedules((prev) => [...prev, created].sort((a, b) => a.time.localeCompare(b.time)));
      setSchools((prev) =>
        prev.map((s) =>
          s.id === activeSchoolId ? { ...s, scheduleCount: (s.scheduleCount ?? 0) + 1 } : s
        )
      );
      setStatusNotice(`Saved "${payload.title}" at ${payload.time} (syncing to Database & ESP32 EEPROM).`);
    }
    window.setTimeout(() => void refreshDevicesRef.current(), 1500);
    window.setTimeout(() => void refreshDevicesRef.current(), 4000);
  };

  const handleToggleSlotEnabled = async (item: BellSchedule) => {
    if (!user || !activeSchoolId) return;
    setErrorBanner(null);
    const nextEnabled = !item.enabled;
    setSchedules((prev) =>
      prev.map((s) => (s.id === item.id ? { ...s, enabled: nextEnabled } : s))
    );
    try {
      await toggleBellScheduleEnabled(activeSchoolId, item.id, nextEnabled);
      window.setTimeout(() => void refreshDevicesRef.current(), 1500);
      window.setTimeout(() => void refreshDevicesRef.current(), 4000);
    } catch (err) {
      setSchedules((prev) =>
        prev.map((s) => (s.id === item.id ? { ...s, enabled: item.enabled } : s))
      );
      setErrorBanner(err instanceof Error ? err.message : 'Unable to toggle schedule state.');
    }
  };

  const handleDeleteSchedule = async (scheduleId: string) => {
    if (!user || !activeSchoolId) return;
    setErrorBanner(null);
    try {
      await deleteBellSchedule(activeSchoolId, scheduleId);
      setConfirmDeleteId(null);
      setSchedules((prev) => prev.filter((s) => s.id !== scheduleId));
      setSchools((prev) =>
        prev.map((s) =>
          s.id === activeSchoolId
            ? { ...s, scheduleCount: Math.max(0, (s.scheduleCount ?? 1) - 1) }
            : s
        )
      );
      setStatusNotice('Bell slot removed & queued for ESP32 EEPROM update.');
      window.setTimeout(() => void refreshDevicesRef.current(), 1500);
      window.setTimeout(() => void refreshDevicesRef.current(), 4000);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to delete bell slot.');
    }
  };

  const handleDownloadSchoolPdf = async (targetSchool?: SchoolConfig) => {
    const schoolToExport = targetSchool || schoolConfig;
    if (!schoolToExport) return;
    setErrorBanner(null);
    setExportingPdfSchoolId(schoolToExport.id);
    try {
      let schoolSchedules = schedules;
      let resolvedSchool = schoolToExport;
      if (schoolToExport.id !== schoolConfig?.id) {
        const ws = await fetchSchoolWorkspace(schoolToExport.id);
        resolvedSchool = ws.school || schoolToExport;
        schoolSchedules = ws.schedules || [];
      }
      downloadSchoolSchedulePdf(resolvedSchool, schoolSchedules);
      setStatusNotice(`Downloaded PDF schedule for ${resolvedSchool.schoolName}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to generate PDF schedule.');
    } finally {
      setExportingPdfSchoolId(null);
    }
  };

  const handleDownloadAllSchoolsPdf = async () => {
    if (!isCompanyAdmin || schools.length === 0) return;
    setErrorBanner(null);
    setExportingAllSchoolsPdf(true);
    try {
      const entries = await Promise.all(
        schools.map(async (s) => {
          if (s.id === schoolConfig?.id) {
            return { school: schoolConfig, schedules };
          }
          const ws = await fetchSchoolWorkspace(s.id).catch(() => null);
          return {
            school: ws?.school || s,
            schedules: ws?.schedules || [],
          };
        })
      );
      downloadAllSchoolsSchedulePdf(entries);
      setStatusNotice(`Downloaded PDF schedules for all ${entries.length} schools.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to generate all-schools PDF.');
    } finally {
      setExportingAllSchoolsPdf(false);
    }
  };

  const handleToggleSchoolServiceLock = async (targetSchool: SchoolConfig) => {
    if (!isCompanyAdmin) return;
    const latestSchool =
      schoolsRef.current.find((s) => s.id === targetSchool.id) ||
      (schoolConfig?.id === targetSchool.id ? schoolConfig : targetSchool);
    const nextLocked = !Boolean(latestSchool.serviceLocked);
    setErrorBanner(null);
    setStatusNotice(null);
    setTogglingSchoolLockId(targetSchool.id);

    setSchools((prev) =>
      prev.map((s) => (s.id === targetSchool.id ? { ...s, serviceLocked: nextLocked } : s))
    );
    if (schoolConfig?.id === targetSchool.id) {
      setSchoolConfig((prev) => (prev ? { ...prev, serviceLocked: nextLocked } : prev));
    }
    if (nextLocked) {
      stopAllBells();
      setIsRingingTitle(null);
    }

    try {
      await setSchoolServiceLock(latestSchool, nextLocked);
      const cached = linkedWorkspacesRef.current.get(targetSchool.id);
      if (cached) {
        linkedWorkspacesRef.current.set(targetSchool.id, {
          ...cached,
          school: { ...cached.school, serviceLocked: nextLocked },
        });
      }
      setStatusNotice(
        nextLocked
          ? language === 'rw'
            ? `"${targetSchool.schoolName}" yashyizwe kuri OFF (LOCKED — Login, Web na ESP32 byahagaritswe).`
            : `"${targetSchool.schoolName}" switched OFF (LOCKED — Login, Web & ESP32 disabled).`
          : language === 'rw'
          ? `"${targetSchool.schoolName}" yashyizwe kuri ON (Irakora neza).`
          : `"${targetSchool.schoolName}" switched ON (Active).`
      );
    } catch (err) {
      setSchools((prev) =>
        prev.map((s) =>
          s.id === targetSchool.id ? { ...s, serviceLocked: !nextLocked } : s
        )
      );
      if (schoolConfig?.id === targetSchool.id) {
        setSchoolConfig((prev) => (prev ? { ...prev, serviceLocked: !nextLocked } : prev));
      }
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to update school ON/OFF status.'
      );
    } finally {
      setTogglingSchoolLockId(null);
    }
  };

  const handleSwitchActiveProfile = async (profile: ScheduleProfile) => {
    if (!user || !activeSchoolId) return;
    setErrorBanner(null);
    const prevProfile = schoolConfig?.activeProfile ?? 'Studying';
    setSchoolConfig((prev) => (prev ? { ...prev, activeProfile: profile } : prev));
    try {
      const updated = await updateSchoolSettings(activeSchoolId, { activeProfile: profile });
      setSchoolConfig(updated);
      setSchools((prev) =>
        prev.map((s) => (s.id === activeSchoolId ? { ...s, activeProfile: profile } : s))
      );
      setStatusNotice(`Active campus timetable switched to ${PROFILE_LABEL[profile]} mode.`);
    } catch (err) {
      setSchoolConfig((prev) => (prev ? { ...prev, activeProfile: prevProfile } : prev));
      setErrorBanner(err instanceof Error ? err.message : 'Unable to switch active profile.');
    }
  };

  const handleSetRingMode = async (enableAuto: boolean) => {
    setCardManualNotice(null);
    if (!user) {
      setGuestAutoMode(enableAuto);
      return;
    }
    if (!schoolConfig) {
      setErrorBanner(
        language === 'rw'
          ? 'Tegereza ikigo kirimo gufunguka cyangwa ugihitemo mbere yo guhindura Mode.'
          : 'School workspace is still loading. Select a school first before changing mode.'
      );
      return;
    }
    if (schoolConfig.serviceLocked && !isCompanyAdmin) {
      setErrorBanner(
        language === 'rw'
          ? 'LOCKED: Sisitemu y’iki kigo irafunze (OFF). Ishyire kuri ON mbere yo guhindura Mode.'
          : 'LOCKED: This school is turned OFF. Switch it ON before changing mode.'
      );
      return;
    }
    const curLive = schoolEsp32LiveRef.current;
    const modeMismatchOnHw =
      curLive.linked &&
      typeof curLive.hardwareManualMode === 'boolean' &&
      curLive.hardwareManualMode === enableAuto;
    if (
      schoolConfig.autoRingEnabled === enableAuto &&
      !modeMismatchOnHw &&
      Boolean(schoolConfig.modeActionId)
    ) {
      return;
    }
    setErrorBanner(null);
    const prevAuto = schoolConfig.autoRingEnabled;
    const prevModeActId = schoolConfig.modeActionId;
    const prevModeActAtMs = schoolConfig.modeActionAtMs ?? null;
    if (curLive.hwModeActionId) {
      handledHwModeRef.current.set(schoolConfig.id, curLive.hwModeActionId);
    }
    pendingWebModeGuardRef.current.set(schoolConfig.id, Date.now() + 8000);
    const optimisticTs = getServerSyncedNowMs();
    const optimisticActId = `web-mode-${optimisticTs}`;
    setSchoolConfig((prev) =>
      prev
        ? {
            ...prev,
            autoRingEnabled: enableAuto,
            modeActionId: optimisticActId,
            modeActionAtMs: optimisticTs,
          }
        : prev
    );
    setSchools((prev) =>
      prev.map((s) =>
        s.id === schoolConfig.id
          ? {
              ...s,
              autoRingEnabled: enableAuto,
              modeActionId: optimisticActId,
              modeActionAtMs: optimisticTs,
            }
          : s
      )
    );
    if (!enableAuto && isRingingTitle) {
      stopAllBells();
      setIsRingingTitle(null);
      void stopHardwareRingCommand(
        schoolConfig.id,
        schoolConfig.hardware?.config?.deviceKey,
        schoolConfig.schoolName
      ).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Unable to send hardware stop command.';
        if (mountedRef.current) setErrorBanner(message);
      });
    }
    try {
      const updated = await updateSchoolSettings(schoolConfig.id, {
        autoRingEnabled: enableAuto,
      });
      setSchoolConfig(updated);
      setSchools((prev) =>
        prev.map((s) =>
          s.id === schoolConfig.id
            ? {
                ...s,
                autoRingEnabled: updated.autoRingEnabled,
                modeActionId: updated.modeActionId,
                modeActionAtMs: updated.modeActionAtMs ?? null,
              }
            : s
        )
      );
      const cached = linkedWorkspacesRef.current.get(schoolConfig.id);
      if (cached) {
        linkedWorkspacesRef.current.set(schoolConfig.id, {
          ...cached,
          school: updated,
        });
      }
      setStatusNotice(
        language === 'rw'
          ? enableAuto
            ? 'Automatic Mode yashyizweho (Dashboard na Hardware ESP32 byahujwe).'
            : 'Manual Mode yashyizweho (Dashboard na Hardware ESP32 byahujwe — auto-bells zahagaze).'
          : enableAuto
          ? 'Automatic mode activated (Dashboard & ESP32 Hardware synced).'
          : 'Manual mode selected (Dashboard & ESP32 Hardware synced — scheduled auto-bells paused).'
      );
    } catch (err) {
      setSchoolConfig((prev) =>
        prev
          ? {
              ...prev,
              autoRingEnabled: prevAuto,
              modeActionId: prevModeActId,
              modeActionAtMs: prevModeActAtMs,
            }
          : prev
      );
      setSchools((prev) =>
        prev.map((s) =>
          s.id === schoolConfig.id
            ? {
                ...s,
                autoRingEnabled: prevAuto,
                modeActionId: prevModeActId,
                modeActionAtMs: prevModeActAtMs,
              }
            : s
        )
      );
      setErrorBanner(err instanceof Error ? err.message : 'Unable to update bell mode.');
    }
  };

  const handleToggleAutoRing = async () => {
    if (!user) {
      setGuestAutoMode((prev) => !prev);
      return;
    }
    if (!schoolConfig) return;
    await handleSetRingMode(!schoolConfig.autoRingEnabled);
  };

  const handleInitializeRtdb = async () => {
    setErrorBanner(null);
    setInitializingRtdb(true);
    try {
      await auth.authStateReady();
      if (!auth.currentUser) {
        onNavigate('login');
        return;
      }
      const result = await initializeRealtimeDatabaseTables();
      setStatusNotice(
        `Realtime Database synced (${result.schoolCount} school${result.schoolCount === 1 ? '' : 's'}); lampSettings entries initialized at ${result.databaseUrl}`
      );
      await refreshWorkspace(selectedSchoolId);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to sync Realtime Database.'
      );
    } finally {
      setInitializingRtdb(false);
    }
  };

  // Company Admin / Owner: School CRUD handlers
  const handleCreateSchool = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !newSchoolName.trim()) return;
    setErrorBanner(null);
    setCreatingSchool(true);
    try {
      const created = await createSchool(
        newSchoolName.trim(),
        newCampusLocation.trim() || 'Main Campus'
      );
      setNewSchoolName('');
      setNewCampusLocation('');
      setSchools((prev) => [...prev, created]);
      setSelectedSchoolId(created.id);
      setSchoolConfig(created);
      setSchedules([]);
      setLogs([]);
      setSchoolUsers([]);
      setStatusNotice(`School "${created.schoolName}" created with isolated settings.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to create school.');
    } finally {
      setCreatingSchool(false);
    }
  };

  const handleSaveSchoolMeta = async (schoolId: string) => {
    if (!isCompanyAdmin || !editSchoolName.trim()) return;
    setErrorBanner(null);
    try {
      const updated = await updateSchoolSettings(schoolId, {
        schoolName: editSchoolName.trim(),
        campusLocation: editCampusLocation.trim() || 'Main Campus',
      });
      setEditingSchoolMetaId(null);
      setSchools((prev) =>
        prev.map((s) =>
          s.id === schoolId
            ? { ...s, schoolName: updated.schoolName, campusLocation: updated.campusLocation }
            : s
        )
      );
      if (schoolConfig?.id === schoolId) {
        setSchoolConfig(updated);
      }
      setStatusNotice('School details updated.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to update school settings.');
    }
  };

  const handleDeleteSchool = async (schoolId: string) => {
    if (!isCompanyAdmin) return;
    setErrorBanner(null);
    try {
      await deleteSchool(schoolId);
      setConfirmDeleteSchoolId(null);
      const remaining = schools.filter((s) => s.id !== schoolId);
      setSchools(remaining);
      if (selectedSchoolId === schoolId) {
        const nextId = remaining[0]?.id ?? null;
        setSelectedSchoolId(nextId);
        if (!nextId) {
          setSchoolConfig(null);
          setSchedules([]);
          setLogs([]);
          setSchoolUsers([]);
        }
      }
      setStatusNotice('School removed.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to delete school.');
    }
  };

  // Company Admin: Per-School User Account Handlers (2 standard + optional additional users)
  const handleCreateSchoolUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!isCompanyAdmin || !activeSchoolId) return;
    if (!newUsername.trim() || !newUserEmail.trim() || !newUserPassword) {
      setErrorBanner('Enter staff name, login email, and password (at least 6 characters).');
      return;
    }
    setErrorBanner(null);
    setCreatingUser(true);
    try {
      const isAdditionalUser = schoolUsers.length >= MAX_USERS_PER_SCHOOL;
      const created = await createSchoolUser(
        activeSchoolId,
        newUsername.trim(),
        newUserEmail.trim(),
        newUserPassword,
        { allowExtra: isAdditionalUser || showExtraUserForm }
      );
      setNewUsername('');
      setNewUserEmail('');
      setNewUserPassword('');
      setShowExtraUserForm(false);
      setSchoolUsers((prev) => [...prev, created]);
      setSchools((prev) =>
        prev.map((s) =>
          s.id === activeSchoolId ? { ...s, userCount: (s.userCount ?? 0) + 1 } : s
        )
      );
      setStatusNotice(
        `Created ${isAdditionalUser ? 'additional ' : ''}login "${created.email}" (${created.username}) for ${schoolConfig?.schoolName || 'this school'}.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to create school user.');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleUpdateSchoolUser = async (userId: string) => {
    if (!isCompanyAdmin || !activeSchoolId) return;
    if (!editUserUsername.trim()) return;
    setErrorBanner(null);
    setSavingUserEdit(true);
    try {
      const updated = await updateSchoolUser(activeSchoolId, userId, {
        username: editUserUsername.trim(),
        email: editUserEmail.trim() || undefined,
        currentPassword: editUserCurrentPassword || undefined,
        newPassword: editUserNewPassword || undefined,
      });
      setEditingUserId(null);
      setEditUserUsername('');
      setEditUserEmail('');
      setEditUserCurrentPassword('');
      setEditUserNewPassword('');
      setSchoolUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      setStatusNotice(`Updated credentials for "${updated.username}" (${updated.email || 'no email'}).`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to update school user credentials.');
    } finally {
      setSavingUserEdit(false);
    }
  };

  const handleSendUserReset = async (email: string) => {
    if (!isCompanyAdmin || !email) return;
    setErrorBanner(null);
    try {
      await sendSchoolUserPasswordReset(email);
      setStatusNotice(`Password reset link sent to ${email}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to send password reset link.');
    }
  };

  const handleDeleteSchoolUser = async (userId: string) => {
    if (!isCompanyAdmin || !activeSchoolId) return;
    setErrorBanner(null);
    try {
      await deleteSchoolUser(activeSchoolId, userId);
      setConfirmDeleteUserId(null);
      setSchoolUsers((prev) => prev.filter((u) => u.id !== userId));
      setSchools((prev) =>
        prev.map((s) =>
          s.id === activeSchoolId
            ? { ...s, userCount: Math.max(0, (s.userCount ?? 1) - 1) }
            : s
        )
      );
      setStatusNotice('School user account deleted.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to delete school user.');
    }
  };

  const handleCreateAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!isCompanyAdmin || !annTitle.trim() || !annDetail.trim()) return;
    setErrorBanner(null);
    setCreatingAnn(true);
    try {
      const defaultTag =
        annAudience === 'public'
          ? 'Installation Promotion'
          : annAudience === 'all'
          ? 'Public & School Notice'
          : 'School Notice';
      const created = await createAnnouncement({
        tag: annTag.trim() || defaultTag,
        title: annTitle.trim(),
        detail: annDetail.trim(),
        audience: annAudience,
      });
      setAnnTitle('');
      setAnnDetail('');
      setAnnAudience('schools');
      setAnnTag('School Notice');
      setAnnouncementModalOpen(false);
      setAnnouncements((prev) => [created, ...prev]);
      const scopeDesc =
        created.audience === 'public'
          ? 'Public Website (Everyone & New Visitors)'
          : created.audience === 'all'
          ? 'Public Website & Registered Schools'
          : 'Registered Schools Only (Login Required)';
      setStatusNotice(`Announcement "${created.title}" published for ${scopeDesc}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to publish announcement.');
    } finally {
      setCreatingAnn(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (!isCompanyAdmin) return;
    setErrorBanner(null);
    try {
      await deleteAnnouncement(id);
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
      setStatusNotice('Announcement deleted.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to delete announcement.');
    }
  };

  const handleDeleteInquiry = async (id: string) => {
    if (!isCompanyAdmin) return;
    setErrorBanner(null);
    try {
      await deleteContactInquiry(id);
      setInquiries((prev) => prev.filter((i) => i.id !== id));
      setStatusNotice('Contact inquiry removed.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to delete inquiry.');
    }
  };

  const handleSubmitSchoolSupport = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !supportMessage.trim()) return;
    setErrorBanner(null);
    setSendingSupport(true);
    try {
      await submitContactInquiry({
        firstName: schoolConfig?.schoolName || 'School Account',
        lastName: user.username,
        email: auth.currentUser?.email || 'school@bellcraft.local',
        subject: supportSubject,
        message: supportMessage.trim(),
        schoolId: schoolConfig?.id || user.schoolId || undefined,
        schoolName: schoolConfig?.schoolName || undefined,
        senderRole: user.role,
      });
      setSupportMessage('');
      setStatusNotice(
        language === 'rw'
          ? 'Ubutumwa bwanyu bwoherejwe kuri BellCraft Company. Admin azabasubiza vuba.'
          : 'Your support request has been sent to BellCraft Company.'
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to send support request.');
    } finally {
      setSendingSupport(false);
    }
  };

  const handleSaveKeypadSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!schoolConfig) return;
    setErrorBanner(null);
    setStatusNotice(null);

    const cleanPin = keypadPinInput.trim();
    const cleanConfirm = keypadPinConfirmInput.trim();

    if (cleanPin.length > 0) {
      if (!/^\d{4,8}$/.test(cleanPin)) {
        setErrorBanner(
          language === 'rw'
            ? 'Password ya Keypad igomba kuba imibare 4 kugeza kuri 8 (0-9 gusa).'
            : 'Hardware Keypad password must be 4 to 8 digits (0-9 only).'
        );
        return;
      }
      if (cleanPin !== cleanConfirm) {
        setErrorBanner(
          language === 'rw'
            ? 'Imibare wemeje (Confirm Password) ntabwo ihura.'
            : 'Confirmation password does not match.'
        );
        return;
      }
    }

    setSavingKeypadSettings(true);
    try {
      const updatedHwCfg = await updateSchoolKeypadSecurity(schoolConfig, {
        keypadLockEnabled: keypadLockEnabledInput,
        newPin: cleanPin || undefined,
        keypadAutoLockSec: keypadAutoLockSecInput,
      });
      setSchoolConfig((prev) =>
        prev
          ? {
              ...prev,
              hardware: {
                config: updatedHwCfg,
                command: prev.hardware?.command ?? null,
                status: prev.hardware?.status ?? {
                  online: false,
                  lastHeartbeatMs: null,
                  relayState: 'UNKNOWN',
                },
                lastSyncedAtMs: updatedHwCfg.updatedAtMs,
                connectedChipId: prev.hardware?.connectedChipId,
                connectedSerial: prev.hardware?.connectedSerial,
              },
            }
          : prev
      );
      setSchools((prev) =>
        prev.map((s) =>
          s.id === schoolConfig.id
            ? {
                ...s,
                hardware: {
                  config: updatedHwCfg,
                  command: s.hardware?.command ?? null,
                  status: s.hardware?.status ?? {
                    online: false,
                    lastHeartbeatMs: null,
                    relayState: 'UNKNOWN',
                  },
                  lastSyncedAtMs: updatedHwCfg.updatedAtMs,
                  connectedChipId: s.hardware?.connectedChipId,
                  connectedSerial: s.hardware?.connectedSerial,
                },
              }
            : s
        )
      );
      setKeypadPinInput('');
      setKeypadPinConfirmInput('');
      setShowNewPasswordForm(false);
      setStatusNotice(
        language === 'rw'
          ? 'Password ya Hardware yabitswe kandi yoherejwe kuri ESP32 neza.'
          : 'Hardware password saved and synced to ESP32.'
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to save hardware keypad settings.'
      );
    } finally {
      setSavingKeypadSettings(false);
    }
  };

  const handleEnableButtonsWithPin = async (e: FormEvent) => {
    e.preventDefault();
    if (!schoolConfig) return;
    setErrorBanner(null);
    setStatusNotice(null);

    const cleanPin = unlockButtonPinInput.trim();
    if (!/^\d{4,8}$/.test(cleanPin)) {
      setErrorBanner(
        language === 'rw'
          ? 'Andika password y’imibare 4 kugeza kuri 8 kugirango ufungure za button.'
          : 'Enter your 4 to 8 digit password to enable the hardware buttons.'
      );
      return;
    }

    setUnlockingButtons(true);
    try {
      const { unlockUntilMs } = await unlockSchoolHardwareButtons(schoolConfig, cleanPin);
      const secs = Math.max(1, Math.round((unlockUntilMs - Date.now()) / 1000));
      setUnlockButtonPinInput('');
      setSchoolEsp32Live((prev) => ({
        ...prev,
        keypadLocked: false,
      }));
      setStatusNotice(
        language === 'rw'
          ? `Za Button zafunguwe neza! Zirakora mu gihe cy’amasegonda ${secs}.`
          : `Hardware buttons enabled for ${secs} seconds! Physical Button 1 is now unlocked.`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to enable hardware buttons with password.'
      );
    } finally {
      setUnlockingButtons(false);
    }
  };

  const handleLockButtonsNow = async () => {
    if (!schoolConfig) return;
    setErrorBanner(null);
    setStatusNotice(null);
    setLockingButtons(true);
    try {
      await lockSchoolHardwareButtons(schoolConfig);
      setSchoolEsp32Live((prev) => ({
        ...prev,
        keypadLocked: true,
      }));
      setStatusNotice(
        language === 'rw'
          ? 'Za Button za hardware zongeye gufungwa (LOCKED).'
          : 'Hardware buttons have been locked again.'
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to lock hardware buttons.');
    } finally {
      setLockingButtons(false);
    }
  };

  const formattedDate = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const tabBreadcrumbLabel =
    activeTab === 'schools'
      ? 'All Schools'
      : activeTab === 'devices'
      ? 'Device Management'
      : activeTab === 'users'
      ? 'School Users'
      : activeTab === 'timetable'
      ? 'Set Schedule'
      : activeTab === 'settings'
      ? 'Settings'
      : activeTab === 'notices'
      ? isCompanyAdmin
        ? 'Announcements & Inquiries'
        : 'Announcements & Support'
      : 'Dashboard';

  if (user && !isCompanyAdmin && schoolConfig?.serviceLocked) {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label="System Locked"
        className="fixed inset-0 z-[120] bg-[#060B19] text-slate-100 flex items-center justify-center p-6"
      >
        <div className="max-w-lg w-full rounded-3xl border-2 border-red-600/80 bg-[#0B1224] p-8 sm:p-10 text-center space-y-6 shadow-2xl">
          <div className="w-20 h-20 rounded-2xl bg-red-600/20 border-2 border-red-500 text-red-400 flex items-center justify-center mx-auto">
            <Lock className="w-10 h-10" />
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-red-600 text-white font-mono text-xs font-bold tracking-widest uppercase">
              <Power className="w-3.5 h-3.5" />
              <span>OFF · SYSTEM LOCKED</span>
            </span>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight pt-2">
              LOCKED
            </h1>
            <p className="text-sm font-semibold text-red-300">
              {schoolConfig.schoolName}
            </p>
          </div>

          <div className="rounded-xl bg-red-950/50 border border-red-800/80 p-4 text-xs sm:text-sm text-red-100 leading-relaxed space-y-2">
            <p>
              {language === 'rw'
                ? 'Sisitemu y’iki kigo yafunzwe (OFF) na BellCraft Company. Nta gikorwa na kimwe cyemewe (Login, Kuvuza inzogera, Ingengabihe, cyangwa ESP32) kugeza yongeye gushyirwa kuri ON.'
                : 'This school system has been turned OFF by BellCraft Company due to pending payment or account suspension. All web controls, login, and ESP32 hardware are LOCKED until turned back ON.'}
            </p>
            <p className="text-[11px] text-red-300/90">
              {language === 'rw'
                ? 'Ishyura cyangwa uvugishe BellCraft Company Admin kugirango bayishyire kuri ON.'
                : 'Please complete your subscription payment or contact BellCraft Company Admin to restore service.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="w-full py-3 px-5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-sm transition-colors cursor-pointer"
          >
            {language === 'rw' ? 'Sohoka (Sign Out)' : 'Sign Out'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${
        isDashboardFullscreen
          ? 'fixed inset-0 z-50 overflow-y-auto'
          : 'min-h-[calc(100vh-4rem)]'
      } bg-[#F8F9FA] dark:bg-[#060B19] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row transition-colors`}
    >
      {/* Left Sidebar Navigation — Shown after Login (hidden in Full Screen) */}
      {user && !isDashboardFullscreen && (
        <aside className="w-full lg:w-72 shrink-0 bg-white dark:bg-[#0B1224] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between">
          <div className="p-5">
            <div className="pb-5 mb-5 border-b border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs font-semibold text-blue-600 dark:text-cyan-400">
                {isCompanyAdmin ? 'Selected School' : 'Assigned School'}
              </p>

              {isCompanyAdmin && schools.length > 0 ? (
                <select
                  aria-label="Switch active school"
                  value={activeSchoolId || ''}
                  onChange={(e) => {
                    setSelectedSchoolId(e.target.value);
                    if (activeTab === 'schools') {
                      setActiveTab('dashboard');
                    }
                  }}
                  className="w-full px-3 py-2 text-sm font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.schoolName}
                    </option>
                  ))}
                </select>
              ) : (
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                  {schoolConfig?.schoolName ||
                    schools.find((s) => s.id === activeSchoolId)?.schoolName ||
                    (loading ? 'Loading School...' : 'No School Selected')}
                </h2>
              )}

              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {schoolConfig?.campusLocation || (isCompanyAdmin ? 'Select or add a school' : 'Main Campus')}
              </p>
            </div>

            <nav className="flex lg:flex-col gap-1.5 overflow-x-auto">
              {isCompanyAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab('schools')}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === 'schools'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Building2 className="w-4 h-4 shrink-0" />
                    <span>{dCopy.sidebarSchools}</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeTab === 'schools' ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {schools.length}
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={!activeSchoolId}
                onClick={() => setActiveTab('dashboard')}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                  activeTab === 'dashboard'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                <span>{dCopy.sidebarDashboard}</span>
              </button>

              <button
                type="button"
                disabled={!activeSchoolId}
                onClick={() => setActiveTab('timetable')}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                  activeTab === 'timetable'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <CalendarClock className="w-4 h-4 shrink-0" />
                <span>{dCopy.sidebarTimetable}</span>
              </button>

              <button
                type="button"
                disabled={!activeSchoolId}
                onClick={() => setActiveTab('settings')}
                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                  activeTab === 'settings'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Settings className="w-4 h-4 shrink-0" />
                  <span>{dCopy.sidebarSettings}</span>
                </span>
                {activeSchoolId && (
                  <span
                    className={`text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                      activeTab === 'settings'
                        ? 'bg-white/20 text-white'
                        : schoolEsp32Live.linked && schoolEsp32Live.hardwareManualMode === true
                        ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                        : schoolConfig?.hardware?.config?.keypadLockEnabled
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {schoolEsp32Live.linked && schoolEsp32Live.hardwareManualMode === true
                      ? 'Manual'
                      : schoolConfig?.hardware?.config?.keypadLockEnabled
                      ? 'PIN On'
                      : 'Setup'}
                  </span>
                )}
              </button>

              {isCompanyAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab('devices')}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === 'devices'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <HardDrive className="w-4 h-4 shrink-0" />
                    <span>Device Management</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeTab === 'devices' ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {devices.length}
                  </span>
                </button>
              )}

              {isCompanyAdmin && (
                <button
                  type="button"
                  disabled={!activeSchoolId}
                  onClick={() => setActiveTab('users')}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                    activeTab === 'users'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Users className="w-4 h-4 shrink-0" />
                    <span>{dCopy.sidebarUsers}</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeTab === 'users' ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {schoolUsers.length > MAX_USERS_PER_SCHOOL
                      ? `${MAX_USERS_PER_SCHOOL}+${schoolUsers.length - MAX_USERS_PER_SCHOOL}`
                      : `${schoolUsers.length}/${MAX_USERS_PER_SCHOOL}`}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('notices')}
                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'notices'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Megaphone className="w-4 h-4 shrink-0" />
                  <span>
                    {isCompanyAdmin
                      ? 'Notices & Inquiries'
                      : language === 'rw'
                      ? 'Amatangazo & Support'
                      : 'Announcements & Support'}
                  </span>
                </span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    activeTab === 'notices' ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {isCompanyAdmin ? announcements.length + inquiries.length : announcements.length}
                </span>
              </button>
            </nav>
          </div>

          <div className="hidden lg:block p-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {user.username}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {isCompanyAdmin ? 'Company Admin' : 'School Staff Account'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="flex-1 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Home Page
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Sign Out
              </button>
            </div>
            {isCompanyAdmin ? (
              <button
                type="button"
                onClick={() => {
                  setPwdError(null);
                  setCurrentPwdInput('');
                  setNewPwdInput('');
                  setPasswordModalOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-600 dark:text-cyan-400 border border-blue-200 dark:border-blue-900/60 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{language === 'rw' ? 'Hindura Password' : 'Change Password'}</span>
              </button>
            ) : (
              <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 pt-0.5">
                {language === 'rw'
                  ? 'Ask Admin for supporting it (guhindura password)'
                  : 'Ask Admin for supporting it (password changes)'}
              </p>
            )}
          </div>
        </aside>
      )}

      {/* Main Workspace */}
      <main
        className={`flex-1 min-w-0 p-4 sm:p-6 lg:p-8 flex flex-col ${
          activeTab === 'dashboard' || isDashboardFullscreen
            ? 'w-full max-w-none'
            : user
            ? 'max-w-6xl'
            : 'max-w-7xl mx-auto w-full'
        }`}
      >
        {/* Top Breadcrumb & Primary Action Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">
              {activeTab === 'schools' || activeTab === 'devices'
                ? 'BellCraft Company'
                : schoolConfig
                ? schoolConfig.schoolName
                : 'BellCraft Company'}{' '}
              <span aria-hidden="true">/</span>{' '}
              <span className="text-slate-800 dark:text-slate-200 font-medium">
                {tabBreadcrumbLabel}
              </span>
            </p>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
              {activeTab === 'devices' && (
                <HardDrive className="w-6 h-6 text-blue-600 dark:text-cyan-400 shrink-0" />
              )}
              {activeTab === 'settings' && (
                <Settings className="w-6 h-6 text-blue-600 dark:text-cyan-400 shrink-0" />
              )}
              <span>
                {activeTab === 'schools'
                  ? 'Company Schools Management'
                  : activeTab === 'devices'
                  ? 'Device Management'
                  : activeTab === 'users'
                  ? `School User Accounts (${schoolConfig?.schoolName || 'School'})`
                  : activeTab === 'settings'
                  ? language === 'rw'
                    ? 'Settings — Umutekano wa Hardware Keypad'
                    : 'Settings — Hardware Keypad & Security'
                  : activeTab === 'notices'
                  ? isCompanyAdmin
                    ? 'Company Announcements & Support Inbox'
                    : 'Company Announcements & Support'
                  : 'Automatic School Bell Controller'}
              </span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              className="inline-flex items-center gap-3 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1224] text-xs font-semibold whitespace-nowrap shrink-0"
              role="status"
              aria-live="polite"
            >
              <span
                className={`inline-flex items-center gap-1.5 ${
                  isSystemOnline
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {isSystemOnline ? (
                  <Wifi className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {isSystemOnline
                    ? language === 'rw'
                      ? 'Sisitemu: ONLINE'
                      : 'System: ONLINE'
                    : language === 'rw'
                    ? 'Sisitemu: OFFLINE'
                    : 'System: OFFLINE'}
                </span>
              </span>

              {user && activeSchoolId && (
                <>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    ·
                  </span>
                  <span
                    title={
                      activeEsp32Status.linked && activeEsp32Status.lastSeenMs
                        ? `Last seen: ${formatDeviceDateTime(activeEsp32Status.lastSeenMs)}`
                        : undefined
                    }
                    className={`inline-flex items-center gap-1.5 ${
                      !activeEsp32Status.linked
                        ? 'text-slate-500 dark:text-slate-400'
                        : activeEsp32Status.online
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    <HardDrive className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {!activeEsp32Status.linked
                        ? 'ESP32: Not Linked'
                        : activeEsp32Status.online
                        ? 'ESP32: ONLINE'
                        : 'ESP32: OFFLINE'}
                    </span>
                  </span>
                </>
              )}
            </div>

            {activeTab === 'dashboard' && (
              <button
                type="button"
                onClick={toggleDashboardFullscreen}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1224] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isDashboardFullscreen ? (
                  <>
                    <Minimize2 className="w-4 h-4" />
                    <span>{language === 'rw' ? 'Va muri Full Screen' : 'Exit Full Screen'}</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-4 h-4" />
                    <span>{language === 'rw' ? 'Gira Full Screen' : 'Full Screen'}</span>
                  </>
                )}
              </button>
            )}

            {!user ? (
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{dCopy.loginToSetBtn}</span>
              </button>
            ) : activeTab === 'timetable' ? (
              <>
                <button
                  type="button"
                  onClick={handleToggleAutoRing}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    schoolConfig?.autoRingEnabled
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {schoolConfig?.autoRingEnabled ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Auto-Ring Active</span>
                    </>
                  ) : (
                    <>
                      <PauseCircle className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      <span>Auto-Ring Paused</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={!schoolConfig || exportingPdfSchoolId === schoolConfig?.id}
                  onClick={() => void handleDownloadSchoolPdf()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1224] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
                  <span>
                    {exportingPdfSchoolId === schoolConfig?.id ? 'Exporting...' : 'Download PDF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Bell Slot</span>
                </button>
              </>
            ) : isCompanyAdmin && activeTab !== 'schools' && !isDashboardFullscreen ? (
              <button
                type="button"
                onClick={() => setActiveTab('schools')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1224] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Building2 className="w-4 h-4" />
                <span>All Schools</span>
              </button>
            ) : !isCompanyAdmin && activeSchoolId && activeTab !== 'settings' && !isDashboardFullscreen ? (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1224] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Settings className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
                <span>{dCopy.sidebarSettings}</span>
              </button>
            ) : null}
          </div>
        </div>

        {!isSystemOnline && (
          <div
            role="alert"
            className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-950/45 border border-red-200 dark:border-red-800/80 text-sm text-red-900 dark:text-red-200 flex items-start gap-3"
          >
            <WifiOff className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {language === 'rw'
                  ? 'Sisitemu iri OFFLINE — Nta Internet Ihari'
                  : 'System is Currently OFFLINE — No Internet Connection'}
              </p>
              <p className="text-xs opacity-90 mt-0.5">
                {language === 'rw'
                  ? 'Gukanda Manual Bell kuri internet no guhindura ingengabihe bisubira gukora internet igarutse. ESP32 ikomeza kuvuza ibikorwa byabitswe muri EEPROM nta network.'
                  : 'Cloud commands and schedule updates will resume automatically when internet returns. Your ESP32 continues ringing saved timetable slots offline from EEPROM.'}
              </p>
            </div>
          </div>
        )}

        {isCompanyAdmin && schoolConfig?.serviceLocked && (
          <div
            role="alert"
            className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-950/60 border-2 border-red-300 dark:border-red-700 text-sm text-red-950 dark:text-red-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  {language === 'rw'
                    ? `LOCKED (OFF): "${schoolConfig.schoolName}" irafunze`
                    : `SYSTEM LOCKED (OFF): ${schoolConfig.schoolName}`}
                </p>
                <p className="text-xs opacity-90 mt-0.5">
                  {language === 'rw'
                    ? 'Iki kigo kiri kuri OFF — Login y’ikigo, kuvuza inzogera kuri Web, na ESP32 byose birafunze kugeza ubishyize kuri ON.'
                    : 'School login, web bell triggers, and ESP32 hardware are all LOCKED until you switch this school back ON.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={togglingSchoolLockId === schoolConfig.id}
              onClick={() => void handleToggleSchoolServiceLock(schoolConfig)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              <Power className="w-3.5 h-3.5" />
              <span>
                {togglingSchoolLockId === schoolConfig.id
                  ? 'Updating...'
                  : language === 'rw'
                  ? 'Shyira kuri ON'
                  : 'Turn ON'}
              </span>
            </button>
          </div>
        )}

        {user &&
          activeSchoolId &&
          !schoolConfig?.serviceLocked &&
          schoolEsp32Live.linked &&
          schoolEsp32Live.hardwareManualMode === true &&
          isAutomaticMode && (
            <div
              role="alert"
              className="mb-6 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-300 dark:border-amber-700 text-sm text-amber-950 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {language === 'rw'
                      ? 'Menya neza: Hardware ESP32 iracyari muri MANUAL!'
                      : 'Notice: Physical ESP32 Hardware is still in MANUAL Mode'}
                  </p>
                  <p className="text-xs opacity-90 mt-0.5">
                    {language === 'rw'
                      ? 'Hardware ntabwo irahuza na Automatic yo kuri Dashboard (cyangwa iri offline). Kanda hano wohereze Automatic kuri byombi.'
                      : 'The ESP32 has not switched to Automatic yet. Click to sync both Dashboard and ESP32 to Automatic.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleSetRingMode(true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  {language === 'rw' ? 'Subiza Byombi Automatic' : 'Switch Both to Automatic'}
                </button>
                {activeTab !== 'settings' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('settings')}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    {language === 'rw' ? 'Reba Settings' : 'Security Settings'}
                  </button>
                )}
              </div>
            </div>
          )}

        {isCompanyAdmin && auth.currentUser && !auth.currentUser.emailVerified && (
          <div
            role="alert"
            className="mb-6 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 text-sm text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div>
              <p className="font-semibold">
                {language === 'rw'
                  ? 'Emeza Email yawe (Email Verification Required)'
                  : 'Admin Email Verification Required'}
              </p>
              <p className="text-xs opacity-90 mt-0.5">
                {language === 'rw'
                  ? 'Realtime Database Rules zisaba ko email ya Company Admin iba yemejwe. Kanda hano wohereze link yo kwemeza email muri Gmail yawe.'
                  : 'Realtime Database rules require a verified email for the Company Admin account before writing data.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={sendingVerification}
                onClick={async () => {
                  setErrorBanner(null);
                  setSendingVerification(true);
                  try {
                    await sendAdminVerificationEmail();
                    setStatusNotice(
                      `Verification email sent to ${auth.currentUser?.email}. Click the link in your inbox, then click Refresh Status.`
                    );
                  } catch (err) {
                    setErrorBanner(
                      err instanceof Error ? err.message : 'Unable to send verification email.'
                    );
                  } finally {
                    setSendingVerification(false);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {sendingVerification ? 'Sending...' : 'Send Verification Link'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (auth.currentUser) {
                    await auth.currentUser.reload();
                    await auth.currentUser.getIdToken(true);
                    await refreshWorkspace(selectedSchoolId);
                  }
                }}
                className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
              >
                Refresh Status
              </button>
            </div>
          </div>
        )}

        {errorBanner && (
          <div
            role="alert"
            className="mb-6 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-sm text-red-800 dark:text-red-200 flex items-center justify-between gap-4"
          >
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-xs font-semibold underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {statusNotice && (
          <div className="mb-6 p-3.5 rounded-xl bg-slate-900 dark:bg-blue-950/70 border border-slate-800 dark:border-blue-800 text-white text-sm flex items-center justify-between gap-4">
            <span>{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-xs text-slate-300 hover:text-white cursor-pointer shrink-0"
            >
              Close
            </button>
          </div>
        )}

        {/* ADMIN TAB: ALL SCHOOLS */}
        {isCompanyAdmin && activeTab === 'schools' && (
          <div className="space-y-6">
            {/* Create New School Form */}
            <section className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Register a School
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Each school gets its own isolated schedules, active mode, and {MAX_USERS_PER_SCHOOL} standard user accounts (with optional additional users).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-xs font-semibold text-blue-600 dark:text-cyan-400 tabular-nums">
                    {schools.length} {schools.length === 1 ? 'School' : 'Schools'} Active
                  </span>
                  <button
                    type="button"
                    onClick={handleInitializeRtdb}
                    disabled={initializingRtdb}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-60 text-blue-700 dark:text-cyan-300 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>
                      {initializingRtdb ? 'Syncing Realtime DB...' : 'Sync Realtime DB'}
                    </span>
                  </button>
                </div>
              </div>

              <form onSubmit={handleCreateSchool} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-5">
                  <label
                    htmlFor="new-school-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    School Name
                  </label>
                  <input
                    id="new-school-name"
                    type="text"
                    required
                    value={newSchoolName}
                    onChange={(e) => setNewSchoolName(e.target.value)}
                    placeholder="e.g., Kigali Technical Secondary School"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="md:col-span-4">
                  <label
                    htmlFor="new-campus-location"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Campus Location
                  </label>
                  <input
                    id="new-campus-location"
                    type="text"
                    value={newCampusLocation}
                    onChange={(e) => setNewCampusLocation(e.target.value)}
                    placeholder="e.g., Gasabo District"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="md:col-span-3">
                  <button
                    type="submit"
                    disabled={creatingSchool}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{creatingSchool ? 'Creating...' : 'Add School'}</span>
                  </button>
                </div>
              </form>
            </section>

            {/* Filter & School List */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Registered Schools
              </h2>
              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                <button
                  type="button"
                  disabled={schools.length === 0 || exportingAllSchoolsPdf}
                  onClick={() => void handleDownloadAllSchoolsPdf()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1224] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
                  <span>
                    {exportingAllSchoolsPdf ? 'Generating PDF...' : 'Download All Schools PDF'}
                  </span>
                </button>
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={schoolSearchQuery}
                    onChange={(e) => setSchoolSearchQuery(e.target.value)}
                    placeholder="Search school or location..."
                    className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1224] text-slate-900 dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            {filteredSchools.length === 0 ? (
              <div className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
                <Building2 className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <p className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1">
                  No schools match your search
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Register a new school above or clear your search filter.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredSchools.map((school) => {
                  const isSelected = school.id === activeSchoolId;
                  const isEditingMeta = editingSchoolMetaId === school.id;
                  const userCount = school.userCount ?? 0;
                  const scheduleCount = school.scheduleCount ?? 0;
                  const isSchoolLocked = Boolean(school.serviceLocked);

                  return (
                    <article
                      key={school.id}
                      className={`bg-white dark:bg-[#0B1224] border rounded-2xl p-5 sm:p-6 flex flex-col justify-between transition-colors ${
                        isSchoolLocked
                          ? 'border-red-400 dark:border-red-600/80'
                          : isSelected
                          ? 'border-blue-500 dark:border-cyan-500/70'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div>
                        {isEditingMeta ? (
                          <div className="space-y-3 mb-4">
                            <input
                              type="text"
                              value={editSchoolName}
                              onChange={(e) => setEditSchoolName(e.target.value)}
                              placeholder="School name"
                              className="w-full px-3 py-2 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white"
                            />
                            <input
                              type="text"
                              value={editCampusLocation}
                              onChange={(e) => setEditCampusLocation(e.target.value)}
                              placeholder="Campus location"
                              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleSaveSchoolMeta(school.id)}
                                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSchoolMetaId(null)}
                                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-3 mb-4">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
                                  {school.schoolName}
                                </h3>
                                {isSchoolLocked ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 dark:bg-red-950/80 border border-red-300 dark:border-red-700 text-[10px] font-bold text-red-700 dark:text-red-300 uppercase shrink-0">
                                    <Lock className="w-2.5 h-2.5" />
                                    <span>LOCKED</span>
                                  </span>
                                ) : (
                                  isSelected && (
                                    <span className="text-[11px] font-semibold text-blue-600 dark:text-cyan-400 shrink-0">
                                      · Active
                                    </span>
                                  )
                                )}
                              </div>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {school.campusLocation}
                              </p>
                            </div>

                            <button
                              type="button"
                              title="Edit school name or location"
                              onClick={() => {
                                setEditingSchoolMetaId(school.id);
                                setEditSchoolName(school.schoolName);
                                setEditCampusLocation(school.campusLocation);
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3.5 px-3.5 rounded-xl bg-slate-50 dark:bg-[#060B19] border border-slate-100 dark:border-slate-800/80 text-xs mb-5">
                          <div>
                            <p className="text-slate-400 dark:text-slate-500">Profile</p>
                            <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                              {PROFILE_LABEL[school.activeProfile]}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-400 dark:text-slate-500">Mode</p>
                            <p
                              className={`font-semibold mt-0.5 ${
                                school.autoRingEnabled
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-red-600 dark:text-[#FF6B63]'
                              }`}
                            >
                              {school.autoRingEnabled ? 'Automatic' : 'Manual'}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-400 dark:text-slate-500">Schedules</p>
                            <p className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums mt-0.5">
                              {scheduleCount}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-400 dark:text-slate-500">Users</p>
                            <p className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums mt-0.5">
                              {userCount > MAX_USERS_PER_SCHOOL
                                ? `${MAX_USERS_PER_SCHOOL} + ${userCount - MAX_USERS_PER_SCHOOL} extra`
                                : `${userCount} / ${MAX_USERS_PER_SCHOOL}`}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSchoolId(school.id);
                              setActiveTab('dashboard');
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <span>Enter School</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSchoolId(school.id);
                              setActiveTab('users');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>
                              Users (
                              {userCount > MAX_USERS_PER_SCHOOL
                                ? `${MAX_USERS_PER_SCHOOL}+${userCount - MAX_USERS_PER_SCHOOL}`
                                : `${userCount}/${MAX_USERS_PER_SCHOOL}`}
                              )
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={exportingPdfSchoolId === school.id}
                            onClick={() => void handleDownloadSchoolPdf(school)}
                            title={`Download ${school.schoolName} schedules as PDF`}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#060B19] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <Download className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
                            <span>{exportingPdfSchoolId === school.id ? 'PDF...' : 'PDF'}</span>
                          </button>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={!isSchoolLocked}
                            aria-label={`${school.schoolName} service ${isSchoolLocked ? 'OFF' : 'ON'}`}
                            disabled={togglingSchoolLockId === school.id}
                            onClick={() => void handleToggleSchoolServiceLock(school)}
                            title={
                              isSchoolLocked
                                ? 'Currently OFF (LOCKED) — Click to switch ON'
                                : 'Currently ON (Active) — Click to switch OFF & LOCK'
                            }
                            className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 ${
                              isSchoolLocked
                                ? 'border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/70 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/60'
                                : 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                            }`}
                          >
                            <span
                              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                                isSchoolLocked ? 'bg-red-600' : 'bg-emerald-500'
                              }`}
                            >
                              <span
                                className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                                  isSchoolLocked ? 'translate-x-0.5' : 'translate-x-3.5'
                                }`}
                              />
                            </span>
                            <span>
                              {togglingSchoolLockId === school.id
                                ? '...'
                                : isSchoolLocked
                                ? 'OFF'
                                : 'ON'}
                            </span>
                          </button>
                        </div>

                        {confirmDeleteSchoolId === school.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteSchool(school.id)}
                              className="px-2.5 py-1.5 rounded-md bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSchoolId(null)}
                              className="px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            title="Delete school"
                            onClick={() => setConfirmDeleteSchoolId(school.id)}
                            className="p-2 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ADMIN TAB: MANAGE SCHOOL USERS (2 STANDARD + OPTIONAL ADDITIONAL USERS) */}
        {isCompanyAdmin && activeTab === 'users' && (
          <div className="space-y-6">
            <section className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {showExtraUserForm && schoolUsers.length >= MAX_USERS_PER_SCHOOL
                      ? `Add Additional User Account (#${schoolUsers.length + 1})`
                      : 'Create School User Account'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Each school includes {MAX_USERS_PER_SCHOOL} standard user accounts with isolated access to {schoolConfig?.schoolName || 'this school'}, with an option to add additional users when needed.
                  </p>
                </div>
                <span
                  className={`font-mono text-xs font-semibold px-3 py-1.5 rounded-lg border tabular-nums ${
                    schoolUsers.length > MAX_USERS_PER_SCHOOL
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : schoolUsers.length === MAX_USERS_PER_SCHOOL
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                      : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-cyan-400'
                  }`}
                >
                  {schoolUsers.length > MAX_USERS_PER_SCHOOL
                    ? `${schoolUsers.length} Users (${MAX_USERS_PER_SCHOOL} Standard + ${
                        schoolUsers.length - MAX_USERS_PER_SCHOOL
                      } Additional)`
                    : `${schoolUsers.length} / ${MAX_USERS_PER_SCHOOL} Standard Users`}
                </span>
              </div>

              {schoolUsers.length >= MAX_USERS_PER_SCHOOL && !showExtraUserForm ? (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
                    <p className="font-semibold">
                      {schoolUsers.length === MAX_USERS_PER_SCHOOL
                        ? `Standard ${MAX_USERS_PER_SCHOOL}-user limit reached for ${schoolConfig?.schoolName || 'this school'}.`
                        : `${schoolUsers.length} users assigned (${MAX_USERS_PER_SCHOOL} standard + ${
                            schoolUsers.length - MAX_USERS_PER_SCHOOL
                          } additional).`}
                    </p>
                    <p className="text-amber-800/90 dark:text-amber-300/90">
                      Need another staff login for this school? Click <strong>Add Additional User</strong> to assign an extra account.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorBanner(null);
                      setShowExtraUserForm(true);
                    }}
                    className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Add Additional User</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {schoolUsers.length >= MAX_USERS_PER_SCHOOL && (
                    <div className="px-3.5 py-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/70 flex items-center justify-between gap-3">
                      <p className="text-xs font-medium text-blue-800 dark:text-cyan-300">
                        Creating additional user account #{schoolUsers.length + 1} (beyond the {MAX_USERS_PER_SCHOOL} standard slots).
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setShowExtraUserForm(false);
                          setNewUsername('');
                          setNewUserEmail('');
                          setNewUserPassword('');
                        }}
                        className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-2.5 py-1 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={handleCreateSchoolUser}
                    className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                  >
                    <div className="md:col-span-3">
                      <label
                        htmlFor="school-user-username"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Staff Name / Role
                      </label>
                      <input
                        id="school-user-username"
                        type="text"
                        required
                        value={newUsername}
                        onChange={(e) => setNewUsername(e.target.value)}
                        placeholder="e.g., Prefet"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="md:col-span-4">
                      <label
                        htmlFor="school-user-email"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Login Email
                      </label>
                      <input
                        id="school-user-email"
                        type="email"
                        required
                        value={newUserEmail}
                        onChange={(e) => setNewUserEmail(e.target.value)}
                        placeholder="prefet@school.rw"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label
                        htmlFor="school-user-password"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Assigned Password (6+ chars)
                      </label>
                      <input
                        id="school-user-password"
                        type="password"
                        required
                        minLength={6}
                        value={newUserPassword}
                        onChange={(e) => setNewUserPassword(e.target.value)}
                        placeholder="Assign password"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <button
                        type="submit"
                        disabled={creatingUser}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        <span>
                          {creatingUser
                            ? 'Adding...'
                            : schoolUsers.length >= MAX_USERS_PER_SCHOOL
                            ? 'Add User'
                            : 'Create'}
                        </span>
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </section>

            {/* Assigned Users Table */}
            <section className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Assigned User Accounts
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {schoolConfig?.schoolName}
                </span>
              </div>

              {schoolUsers.length === 0 ? (
                <div className="p-10 text-center">
                  <Users className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                  <p className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-1">
                    No School Users Created Yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Create up to {MAX_USERS_PER_SCHOOL} standard accounts above (or add additional users later) so staff at this school can sign in.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {schoolUsers.map((acct, index) => {
                    const isEditing = editingUserId === acct.id;
                    const isAdditional = index >= MAX_USERS_PER_SCHOOL;
                    return (
                      <div
                        key={acct.id}
                        className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="font-mono text-xs text-slate-400 tabular-nums">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                            <p className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                              {acct.username}
                            </p>
                            {isAdditional && (
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 text-blue-700 dark:text-cyan-300">
                                Additional User
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {acct.email
                              ? `${acct.email} · Created ${new Date(acct.createdAtMs).toLocaleDateString()}`
                              : `Legacy slot (no login email — delete & recreate with email) · ${new Date(acct.createdAtMs).toLocaleDateString()}`}
                          </p>
                        </div>

                        {isEditing ? (
                          <div className="w-full sm:w-auto sm:min-w-[440px] space-y-2.5 bg-slate-50 dark:bg-[#060B19] border border-slate-200 dark:border-slate-700 rounded-xl p-3.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                  Staff Name / Role
                                </label>
                                <input
                                  type="text"
                                  value={editUserUsername}
                                  onChange={(e) => setEditUserUsername(e.target.value)}
                                  placeholder="Staff name"
                                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1224] text-slate-900 dark:text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                  Login Email
                                </label>
                                <input
                                  type="email"
                                  value={editUserEmail}
                                  onChange={(e) => setEditUserEmail(e.target.value)}
                                  placeholder="staff@school.rw"
                                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1224] text-slate-900 dark:text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                  Current Password (if same email)
                                </label>
                                <input
                                  type="password"
                                  value={editUserCurrentPassword}
                                  onChange={(e) => setEditUserCurrentPassword(e.target.value)}
                                  placeholder="Current password"
                                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1224] text-slate-900 dark:text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                  New Password (6+ chars, optional)
                                </label>
                                <input
                                  type="password"
                                  minLength={6}
                                  value={editUserNewPassword}
                                  onChange={(e) => setEditUserNewPassword(e.target.value)}
                                  placeholder="Leave blank to keep"
                                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1224] text-slate-900 dark:text-white"
                                />
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={savingUserEdit}
                                onClick={() => setEditingUserId(null)}
                                className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={savingUserEdit}
                                onClick={() => handleUpdateSchoolUser(acct.id)}
                                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                              >
                                {savingUserEdit ? 'Saving...' : 'Save Credentials'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUserId(acct.id);
                                setEditUserUsername(acct.username);
                                setEditUserEmail(acct.email || '');
                                setEditUserCurrentPassword('');
                                setEditUserNewPassword('');
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Edit Credentials</span>
                            </button>

                            {acct.email && (
                              <button
                                type="button"
                                onClick={() => handleSendUserReset(acct.email!)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-cyan-300 text-xs font-semibold cursor-pointer"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                                <span>Send Reset Link</span>
                              </button>
                            )}

                            {confirmDeleteUserId === acct.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSchoolUser(acct.id)}
                                  className="px-2.5 py-1.5 rounded-md bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUserId(null)}
                                  className="px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                title="Delete school user"
                                onClick={() => setConfirmDeleteUserId(acct.id)}
                                className="p-2 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 0: DASHBOARD (Current Activity, Next Activity Pending, Manual Bell Power Card + Mode Ball) */}
        {activeTab === 'dashboard' && (
          <div className="flex-1 flex flex-col gap-6">
            {user && !isCompanyAdmin && !loading && !schoolConfig && (
              <section className="bg-white dark:bg-[#0B1224] border border-amber-200 dark:border-amber-800/70 rounded-2xl p-5 sm:p-6">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-1">
                  School Assignment Required
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  No school is currently assigned to your account. Contact BellCraft Company to complete your school installation and account setup.
                </p>
              </section>
            )}

            {user && announcements.length > 0 && (
              <div className="px-5 py-3.5 rounded-xl bg-blue-50/90 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <Megaphone className="w-4 h-4 text-blue-600 dark:text-cyan-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {announcements[0].title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {announcements[0].detail}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('notices')}
                  className="text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
                >
                  {language === 'rw' ? 'Reba byose & Sabe ubufasha' : 'View All & Support'}
                </button>
              </div>
            )}

            {/* Master Clock + Mode Indicator Ball Bar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-5 py-4 bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-cyan-400">
                    {language === 'rw' ? 'Isaha Iriho Ubu (Current Time)' : 'Current Time'}
                  </p>
                  <p className="font-mono text-4xl sm:text-5xl font-extrabold text-slate-900 dark:text-white tabular-nums tracking-tight leading-none mt-1">
                    <LiveClockText offsetMs={clockOffsetMs} />
                  </p>
                </div>
                <div className="h-10 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" aria-hidden="true" />
                <div className="space-y-0.5 text-xs">
                  <p className="text-slate-700 dark:text-slate-200 font-semibold">
                    {formattedDate}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>
                      Profile:{' '}
                      <strong className="text-slate-800 dark:text-slate-200">
                        {PROFILE_LABEL[activeProfile]}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold ${
                        isSystemOnline
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {isSystemOnline ? 'Online' : 'Offline'}
                    </span>
                    {user && activeEsp32Status.linked && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            activeEsp32Status.online
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          ESP32 {activeEsp32Status.online ? 'Online' : 'Offline'}
                        </span>
                      </>
                    )}
                    {user && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          title={
                            lampScheduledState === null
                              ? 'Lamp status is unavailable while the ESP32 is offline.'
                              : 'Scheduled lamp state based on configured hours; this is not live relay feedback.'
                          }
                          className={`inline-flex min-w-10 flex-col items-center justify-center gap-0.5 font-semibold leading-none ${
                            lampScheduledState === null
                              ? 'text-slate-500 dark:text-slate-400'
                              : lampIsOn
                              ? 'text-amber-400 dark:text-yellow-300'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          <span className="relative flex h-[168px] w-[168px] items-center justify-center">
                            {lampIsOn && (
                              <span
                                aria-hidden="true"
                                className="absolute inset-2 rounded-full bg-amber-300/30 blur-xl animate-pulse"
                              />
                            )}
                            <Lightbulb
                              aria-hidden="true"
                              className={`h-[168px] w-[168px] ${
                                lampIsOn
                                  ? 'animate-pulse drop-shadow-[0_0_14px_rgba(250,204,21,0.95)]'
                                  : ''
                              }`}
                            />
                            {lampIsOn && (
                              <>
                                <Star
                                  aria-hidden="true"
                                  className="absolute left-1/2 top-[35px] h-12 w-12 -translate-x-1/2 fill-current text-yellow-200 drop-shadow-[0_0_8px_rgba(250,204,21,1)]"
                                />
                                <Sparkles
                                  aria-hidden="true"
                                  className="absolute -right-3 top-2 h-9 w-9 animate-pulse text-yellow-200"
                                />
                              </>
                            )}
                          </span>
                          <span className="text-[10px]">
                            {lampScheduledState === null
                              ? language === 'rw'
                                ? 'Itara —'
                                : 'Lamp —'
                              : lampIsOn
                              ? 'ON'
                              : 'OFF'}
                          </span>
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              {/* Mode Indicator Ball + Interactive Switch (Automatic vs Manual Selected) */}
              <div className="flex items-center gap-3 shrink-0">
                <div className="flex items-center gap-2 text-xs font-semibold whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className={`w-3 h-3 rounded-full shrink-0 ring-4 transition-colors ${
                      isAutomaticMode
                        ? 'bg-emerald-500 ring-emerald-500/20'
                        : 'bg-[#FF453A] ring-[#FF453A]/20'
                    }`}
                  />
                  <span
                    className={
                      isAutomaticMode
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-[#FF6B63]'
                    }
                  >
                    {isAutomaticMode ? dCopy.modeAutomatic : dCopy.modeManualSelected}
                  </span>
                </div>

                <div
                  role="group"
                  aria-label="Bell Operation Mode"
                  className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#060B19] border border-slate-200 dark:border-slate-800"
                >
                  <button
                    type="button"
                    onClick={() => handleSetRingMode(true)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      isAutomaticMode
                        ? 'bg-white dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {dCopy.automaticOption}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetRingMode(false)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      !isAutomaticMode
                        ? 'bg-white dark:bg-red-950 text-red-700 dark:text-red-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {dCopy.manualOption}
                  </button>
                </div>
              </div>
            </div>

            {/* 3 Primary Dashboard Cards */}
            <section className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
              {/* 1. Current Activity (Based on Current Time) */}
              <div className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between min-w-0">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      01 · {dCopy.currentLabel}
                    </p>
                    <span
                      className={`text-xs font-semibold whitespace-nowrap ${
                        currentActivity && isRingingTitle
                          ? 'text-blue-600 dark:text-cyan-400'
                          : currentActivity
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {currentActivity
                        ? isRingingTitle
                          ? dCopy.ringingNow
                          : dCopy.inProgress
                        : dCopy.noActivityBadge}
                    </span>
                  </div>

                  {currentActivity ? (
                    <div>
                      <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white leading-snug">
                        {currentActivity.title}
                      </h2>
                      <div className="mt-4 grid grid-cols-2 gap-3">
                        <div className="px-3.5 py-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                            {dCopy.startTimeLabel}
                          </p>
                          <p className="font-mono text-3xl xl:text-4xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums tracking-tight leading-none mt-1.5">
                            {currentActivity.time}
                          </p>
                        </div>
                        <div className="px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-[#060B19] border border-slate-200 dark:border-slate-700">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {dCopy.endTimeLabel}
                          </p>
                          <p className="font-mono text-3xl xl:text-4xl font-extrabold text-slate-900 dark:text-white tabular-nums tracking-tight leading-none mt-1.5">
                            {currentActivity.endTime || currentActivity.time}
                          </p>
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5 truncate">
                        {currentActivity.profile === 'Exams'
                          ? `${currentActivity.examStartDate || currentActivity.examDate} ${currentActivity.time} → ${currentActivity.examEndDate || currentActivity.examDate} ${currentActivity.endTime || currentActivity.time} · Teacher: ${currentActivity.teacherName || '—'}`
                          : `${PROFILE_LABEL[currentActivity.profile]} · ${currentActivity.days.join(', ')}`}
                      </p>
                    </div>
                  ) : (
                    <div className="pt-1">
                      <h2 className="font-display text-xl font-bold text-slate-700 dark:text-slate-200 leading-snug">
                        {dCopy.noCurrentActivity}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                        {dCopy.noCurrentActivityAt}{' '}
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                          {currentHHMM}
                        </span>{' '}
                        ({PROFILE_LABEL[activeProfile]})
                      </p>
                      {isRingingTitle && (
                        <p className="text-xs font-semibold text-blue-600 dark:text-cyan-400 mt-2 font-mono tabular-nums">
                          {dCopy.ringingNow}: {isRingingTitle} (<LiveClockText offsetMs={clockOffsetMs} />)
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {latestRingLog ? (
                    <>
                      {dCopy.lastProcessed}:{' '}
                      <span className="text-slate-700 dark:text-slate-200 font-medium">
                        {latestRingLog.title}
                      </span>{' '}
                      <span className="font-mono tabular-nums">
                        (
                        {new Date(latestRingLog.triggeredAtMs).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })}
                        )
                      </span>
                    </>
                  ) : (
                    <span>{PROFILE_LABEL[activeProfile]} Schedule · {currentHHMM}</span>
                  )}
                </div>
              </div>

              {/* 2. Next Activity (Based on Current Time) */}
              <div className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between min-w-0">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      02 · {dCopy.nextLabel}
                    </p>
                    <span
                      className={`text-xs font-semibold whitespace-nowrap ${
                        nextScheduledBell
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {nextScheduledBell ? dCopy.pending : dCopy.noActivityBadge}
                    </span>
                  </div>

                  {nextScheduledBell ? (
                    <div>
                      <div className="flex items-baseline justify-between gap-3">
                        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white leading-snug truncate">
                          {nextScheduledBell.title}
                        </h2>
                        <span className="font-mono text-lg font-bold text-blue-600 dark:text-cyan-400 tabular-nums shrink-0">
                          <LiveCountdownText
                            offsetMs={clockOffsetMs}
                            targetHHMM={nextScheduledBell.time}
                          />
                        </span>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-3">
                        <div className="px-3.5 py-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/70">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-cyan-300">
                            {dCopy.startTimeLabel}
                          </p>
                          <p className="font-mono text-3xl xl:text-4xl font-extrabold text-blue-600 dark:text-cyan-400 tabular-nums tracking-tight leading-none mt-1.5">
                            {nextScheduledBell.time}
                          </p>
                        </div>
                        <div className="px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-[#060B19] border border-slate-200 dark:border-slate-700">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {dCopy.endTimeLabel}
                          </p>
                          <p className="font-mono text-3xl xl:text-4xl font-extrabold text-slate-900 dark:text-white tabular-nums tracking-tight leading-none mt-1.5">
                            {nextScheduledBell.endTime || nextScheduledBell.time}
                          </p>
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5 truncate">
                        {nextScheduledBell.profile === 'Exams'
                          ? `${nextScheduledBell.examStartDate || nextScheduledBell.examDate} ${nextScheduledBell.time} → ${nextScheduledBell.examEndDate || nextScheduledBell.examDate} ${nextScheduledBell.endTime || nextScheduledBell.time} · Teacher: ${nextScheduledBell.teacherName || '—'}`
                          : `${PROFILE_LABEL[nextScheduledBell.profile]} · ${nextScheduledBell.days.join(', ')}`}
                      </p>
                    </div>
                  ) : (
                    <div className="pt-1">
                      <h2 className="font-display text-xl font-bold text-slate-700 dark:text-slate-200 leading-snug">
                        {dCopy.noNextActivity}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                        {dCopy.noNextActivityAt}{' '}
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                          {currentHHMM}
                        </span>{' '}
                        ({PROFILE_LABEL[activeProfile]})
                      </p>
                    </div>
                  )}
                </div>

                <p className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {isAutomaticMode ? dCopy.modeAutoHint : dCopy.modeManualHint}
                </p>
              </div>

              {/* 3. Big Round Power-Style Manual Bell Button Card */}
              <div className="bg-[#060E09] text-white border border-slate-300 dark:border-emerald-900/50 rounded-2xl p-6 flex flex-col justify-between min-h-[290px] min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Bell
                      className={`w-6 h-6 shrink-0 ${
                        isRingingTitle ? 'text-[#22C55E] animate-pulse' : 'text-[#22C55E]'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className={`w-3 h-3 rounded-full shrink-0 ring-4 ${
                        isAutomaticMode
                          ? 'bg-[#22C55E] ring-[#22C55E]/25'
                          : 'bg-[#FF453A] ring-[#FF453A]/25'
                      }`}
                    />
                  </div>

                  <div className="text-right">
                    <p className="font-display text-xs font-extrabold tracking-widest text-[#22C55E]">
                      {dCopy.manualTopTitle}
                    </p>
                    <p className="text-[11px] font-semibold tracking-wider text-emerald-500/75 mt-0.5">
                      {dCopy.manualTopSubtitle}
                    </p>
                  </div>
                </div>

                {/* Center Big Round Power / Bell Button */}
                <div className="my-5 flex items-center justify-center">
                  <button
                    type="button"
                    disabled={verifyingCommand}
                    aria-label={
                      verifyingCommand
                        ? 'Checking ESP32 status...'
                        : isRingingTitle
                        ? dCopy.stopManualBell
                        : dCopy.startManualBell
                    }
                    title={
                      isAutomaticMode && !isRingingTitle
                        ? dCopy.manualLockedHint
                        : isRingingTitle
                        ? dCopy.stopManualBell
                        : dCopy.startManualBell
                    }
                    onClick={() => {
                      if (isRingingTitle) {
                        setCardManualNotice(null);
                        handleStopRinging();
                      } else if (isAutomaticMode) {
                        const hint =
                          language === 'rw'
                            ? 'Sisitemu iri muri AUTOMATIC. Kanda "Manual" hejuru cyangwa hano hasi ubone kuvuza n’intoki.'
                            : 'System is in AUTOMATIC mode. Switch to Manual above or below to ring manually.';
                        setCardManualNotice({ text: hint, tone: 'info' });
                        setStatusNotice(hint);
                      } else if (!verifyingCommand) {
                        void triggerManualRing('Manual School Bell', 'brass-bell');
                      }
                    }}
                    className={`w-28 h-28 rounded-full flex items-center justify-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40 ${
                      isRingingTitle
                        ? 'bg-[#22C55E] shadow-[0_0_45px_rgba(34,197,94,0.55)] hover:scale-105 active:scale-95 cursor-pointer'
                        : verifyingCommand
                        ? 'bg-amber-500/80 shadow-[0_0_35px_rgba(245,158,11,0.45)] animate-pulse cursor-wait'
                        : isAutomaticMode
                        ? 'bg-[#FF453A]/25 border border-[#FF453A]/45 opacity-70 hover:opacity-90 cursor-pointer'
                        : (schoolConfig?.hardware?.config?.enabled ?? true) &&
                          user &&
                          !activeEsp32Status.online
                        ? 'bg-amber-500/35 border border-amber-400/50 hover:bg-amber-500/50 cursor-pointer'
                        : 'bg-[#FF453A] hover:bg-[#FF584F] shadow-[0_0_45px_rgba(255,69,58,0.48)] hover:scale-105 active:scale-95 cursor-pointer'
                    }`}
                  >
                    {isRingingTitle ? (
                      <Square className="w-8 h-8 text-slate-950 fill-slate-950" />
                    ) : (
                      <Power
                        className={`w-10 h-10 stroke-[2.4] ${
                          isAutomaticMode ? 'text-slate-200/85' : 'text-slate-950'
                        }`}
                      />
                    )}
                  </button>
                </div>

                <div className="space-y-3 text-center">
                  <div>
                    <button
                      type="button"
                      disabled={verifyingCommand}
                      onClick={() => {
                        if (isRingingTitle) {
                          setCardManualNotice(null);
                          handleStopRinging();
                        } else if (isAutomaticMode) {
                          const hint =
                            language === 'rw'
                              ? 'Sisitemu iri muri AUTOMATIC. Kanda "Manual" hejuru cyangwa hano hasi ubone kuvuza n’intoki.'
                              : 'System is in AUTOMATIC mode. Switch to Manual above or below to ring manually.';
                          setCardManualNotice({ text: hint, tone: 'info' });
                          setStatusNotice(hint);
                        } else if (!verifyingCommand) {
                          void triggerManualRing('Manual School Bell', 'brass-bell');
                        }
                      }}
                      className={`font-display text-base font-extrabold tracking-widest transition-colors cursor-pointer ${
                        isAutomaticMode && !isRingingTitle
                          ? 'text-slate-400 hover:text-white'
                          : verifyingCommand
                          ? 'text-amber-400 cursor-wait'
                          : (schoolConfig?.hardware?.config?.enabled ?? true) &&
                            user &&
                            !activeEsp32Status.online
                          ? 'text-amber-400 hover:text-amber-300'
                          : 'text-[#22C55E] hover:text-emerald-300'
                      }`}
                    >
                      {verifyingCommand
                        ? 'CHECKING ESP32...'
                        : isRingingTitle
                        ? dCopy.stopManualBell
                        : dCopy.startManualBell}
                    </button>
                    <p
                      className={`text-[11px] font-medium mt-1 ${
                        !isAutomaticMode &&
                        user &&
                        (!isSystemOnline ||
                          ((schoolConfig?.hardware?.config?.enabled ?? true) &&
                            !activeEsp32Status.online))
                          ? 'text-amber-400'
                          : 'text-emerald-400/75'
                      }`}
                    >
                      {isAutomaticMode
                        ? dCopy.manualLockedHint
                        : !isSystemOnline
                        ? 'System OFFLINE — Check internet connection'
                        : user &&
                          (schoolConfig?.hardware?.config?.enabled ?? true) &&
                          !activeEsp32Status.online
                        ? activeEsp32Status.linked
                          ? 'ESP32 OFFLINE — Power on ESP32 before ringing'
                          : 'No ESP32 linked/online — Connect ESP32 first'
                        : dCopy.modeManualSelected}
                    </p>
                    {cardManualNotice && (
                      <div
                        className={`mt-2.5 px-3 py-2 rounded-lg border text-[11px] font-medium text-left flex flex-col gap-2 ${
                          cardManualNotice.tone === 'error'
                            ? 'bg-red-950/60 border-red-500/40 text-red-200'
                            : 'bg-amber-950/50 border-amber-500/40 text-amber-200'
                        }`}
                      >
                        <span>{cardManualNotice.text}</span>
                        {isAutomaticMode && (
                          <button
                            type="button"
                            onClick={() => void handleSetRingMode(false)}
                            className="self-start px-2.5 py-1 rounded-md bg-[#FF453A] hover:bg-[#FF584F] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            {language === 'rw' ? 'Hindura ujye muri Manual' : 'Switch to Manual'}
                          </button>
                        )}
                      </div>
                    )}
                    {user && activeSchoolId && activeSchoolLinkedDevices.length > 0 && (
                      <div className="mt-2">
                        {isCompanyAdmin ? (
                          <button
                            type="button"
                            onClick={() => setActiveTab('devices')}
                            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300/90 hover:text-white cursor-pointer"
                          >
                            <HardDrive className="w-3 h-3" />
                            <span>ESP32 Linked: {activeSchoolLinkedDevices[0].serialNumber}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300/90">
                            <HardDrive className="w-3 h-3" />
                            <span>ESP32 Linked: {activeSchoolLinkedDevices[0].serialNumber}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ADMIN TAB: ESP32 DEVICE MANAGEMENT */}
        {isCompanyAdmin && activeTab === 'devices' && (
          <div className="space-y-5">
            {/* Subtitle, Registered Schools Pill & Action Buttons */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 -mt-3">
              <div className="space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Manage and assign ESP32 devices to school accounts
                </p>
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/80 text-xs font-semibold text-blue-700 dark:text-cyan-300">
                  <Users className="w-3.5 h-3.5" />
                  <span>Registered schools detected: {schools.length}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void refreshDevices()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1224] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetSchoolId =
                      firmwareSchoolId || activeSchoolId || schools[0]?.id || '';
                    setFirmwareSchoolId(targetSchoolId);
                    loadFirmwareLampSettings(targetSchoolId);
                    setFirmwareModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1224] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Code2 className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
                  <span>ESP32 Firmware</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewDeviceSerial('');
                    setNewDeviceChipId('');
                    setNewDeviceRelayPin(2);
                    setNewDeviceSchoolId('');
                    setAddDeviceModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add ESP32 Board</span>
                </button>
              </div>
            </div>

            {/* Filter Tabs: All Devices (X) | Unassigned (Y) */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDeviceFilter('all')}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  deviceFilter === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                All Devices ({devices.length})
              </button>
              <button
                type="button"
                onClick={() => setDeviceFilter('unassigned')}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  deviceFilter === 'unassigned'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Unassigned ({unassignedDevicesCount})
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={deviceSearchQuery}
                onChange={(e) => setDeviceSearchQuery(e.target.value)}
                placeholder="Search by serial, chip ID, school name, or email..."
                className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1224] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* ESP32 Device Cards */}
            {filteredDevices.length === 0 ? (
              <div className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-3">
                <HardDrive className="w-9 h-9 text-slate-400 mx-auto" />
                <div>
                  <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {devices.length === 0
                      ? 'No ESP32 Boards Connected Yet'
                      : 'No ESP32 Devices Match Filter'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
                    {devices.length === 0
                      ? 'Click Add ESP32 Board above to enter your ESP32 Serial Number, Chip ID, and School to connect it directly in the database.'
                      : 'Try clearing your search or switching between All Devices and Unassigned.'}
                  </p>
                </div>
                {devices.length === 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setNewDeviceSerial('');
                        setNewDeviceChipId('');
                        setNewDeviceRelayPin(2);
                        setNewDeviceSchoolId('');
                        setAddDeviceModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add ESP32 Board</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredDevices.map((device) => {
                  const isLinked = device.status === 'linked' && Boolean(device.schoolId);
                  const linkedSchool = device.schoolId
                    ? schools.find((s) => s.id === device.schoolId)
                    : undefined;
                  const linkedTarget =
                    device.schoolEmail || linkedSchool?.primaryEmail || linkedSchool?.campusLocation || '';

                  return (
                    <article
                      key={device.id}
                      className={`rounded-2xl border p-5 transition-colors ${
                        isLinked
                          ? 'bg-white dark:bg-[#0B1224] border-slate-200 dark:border-slate-800'
                          : 'bg-amber-50/40 dark:bg-amber-950/15 border-amber-300 dark:border-amber-700/70'
                      }`}
                    >
                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 ${
                          isLinked ? 'lg:grid-cols-6' : 'lg:grid-cols-5'
                        } gap-4 items-start`}
                      >
                        {/* 1. Serial Number (+ Chip sublabel & Assign button when unassigned) */}
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500 dark:text-slate-400">Serial Number</p>
                          <p className="font-mono text-base font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                            {device.serialNumber}
                          </p>
                          {!isLinked && (
                            <>
                              <p className="font-mono text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                Chip: {device.chipId}
                              </p>
                              {device.requestedSchoolName && (
                                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300 mt-0.5 truncate">
                                  Firmware School: {device.requestedSchoolName}
                                </p>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setAssigningDevice(device);
                                  setAssignSchoolIdInput(schools[0]?.id || '');
                                }}
                                className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-100/90 dark:bg-amber-900/40 hover:bg-amber-200/80 dark:hover:bg-amber-800/50 border border-amber-300/80 dark:border-amber-700/60 text-amber-800 dark:text-amber-200 text-xs font-semibold transition-colors cursor-pointer"
                              >
                                <Link2 className="w-3.5 h-3.5" />
                                <span>Assign to School</span>
                              </button>
                            </>
                          )}
                        </div>

                        {/* 2. Chip ID (shown as dedicated column when Linked, matching reference layout) */}
                        {isLinked && (
                          <div className="min-w-0">
                            <p className="text-xs text-slate-500 dark:text-slate-400">Chip ID</p>
                            <p className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200 mt-1 truncate">
                              {device.chipId}
                            </p>
                          </div>
                        )}

                        {/* 3. Status */}
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500 dark:text-slate-400">Status</p>
                          {isLinked ? (
                            <>
                              <div className="mt-1 flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                                    isSystemOnline && isEsp32DeviceOnline(device.lastSeenMs, statusClockMs)
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-red-600 dark:text-red-400'
                                  }`}
                                >
                                  <span
                                    className={`w-2 h-2 rounded-full ${
                                      isSystemOnline && isEsp32DeviceOnline(device.lastSeenMs, statusClockMs)
                                        ? 'bg-emerald-500'
                                        : 'bg-red-500'
                                    }`}
                                  />
                                  <span>
                                    {isSystemOnline && isEsp32DeviceOnline(device.lastSeenMs, statusClockMs)
                                      ? 'Online'
                                      : 'Offline'}
                                  </span>
                                </span>
                                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-xs font-semibold text-blue-700 dark:text-cyan-300">
                                  Linked
                                </span>
                              </div>
                              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                                Last push:{' '}
                                {device.lastPushMs
                                  ? formatDeviceDateTime(device.lastPushMs)
                                  : 'Not pushed yet'}
                              </p>
                              {typeof device.syncedActivityCount === 'number' && (
                                <p className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                                  ESP32 Synced: {device.syncedActivityCount}{' '}
                                  {device.syncedActivityCount === 1 ? 'activity' : 'activities'}
                                  {device.nvsSaved === true
                                    ? ' · EEPROM OK'
                                    : device.nvsSaved === false
                                    ? ' · EEPROM Warning'
                                    : ''}
                                  {device.lastScheduleSyncMs
                                    ? ` · ${formatDeviceDateTime(device.lastScheduleSyncMs)}`
                                    : ''}
                                </p>
                              )}
                              {device.espClockStamp && (
                                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                                  ESP Clock: {device.espClockStamp}
                                </p>
                              )}
                              {(device.hardwareManualMode !== null &&
                                device.hardwareManualMode !== undefined) ||
                              (device.keypadLocked !== null && device.keypadLocked !== undefined) ? (
                                <p className="font-mono text-[11px] mt-0.5 tabular-nums flex flex-wrap items-center gap-2">
                                  {device.hardwareManualMode === true ? (
                                    <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                      HW Mode: MANUAL
                                    </span>
                                  ) : device.hardwareManualMode === false ? (
                                    <span className="text-slate-500 dark:text-slate-400">
                                      HW Mode: AUTO
                                    </span>
                                  ) : null}
                                  {device.keypadLocked === true ? (
                                    <span className="text-emerald-600 dark:text-emerald-400">
                                      · Keypad Locked
                                    </span>
                                  ) : device.keypadLocked === false ? (
                                    <span className="text-blue-600 dark:text-cyan-400">
                                      · Keypad Unlocked
                                    </span>
                                  ) : null}
                                </p>
                              ) : null}
                            </>
                          ) : (
                            <span className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100/80 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-800 dark:text-amber-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              <span>Awaiting Assignment</span>
                            </span>
                          )}
                        </div>

                        {/* 4. First Seen */}
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500 dark:text-slate-400">First Seen</p>
                          <p className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200 mt-1 tabular-nums">
                            {isLinked
                              ? formatDeviceDate(device.firstSeenMs)
                              : formatDeviceDateTime(device.firstSeenMs)}
                          </p>
                        </div>

                        {/* 5. Last Seen */}
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500 dark:text-slate-400">Last Seen</p>
                          <p className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200 mt-1 tabular-nums">
                            {device.lastSeenMs ? formatDeviceDateTime(device.lastSeenMs) : 'Never'}
                          </p>
                        </div>

                        {/* 6. Linked School & Actions */}
                        <div className="min-w-0 flex flex-col justify-between">
                          <div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Linked School
                            </p>
                            {isLinked ? (
                              <div className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 break-words">
                                <p>
                                  {device.schoolName || linkedSchool?.schoolName || 'Assigned School'}{' '}
                                  ---&gt;
                                </p>
                                {linkedTarget && (
                                  <p className="font-medium break-all">{linkedTarget}</p>
                                )}
                              </div>
                            ) : (
                              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                <span>Not yet assigned</span>
                              </p>
                            )}
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-1.5">
                            {isLinked && (
                              <>
                                <button
                                  type="button"
                                  title="Send a 5-second test bell ring to this ESP32"
                                  onClick={() => handleTestDeviceRing(device)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-cyan-300 text-[11px] font-semibold cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>Ring Test</span>
                                </button>
                                <button
                                  type="button"
                                  title="Unassign ESP32 from school"
                                  onClick={() => handleUnassignDevice(device)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold cursor-pointer"
                                >
                                  <Unlink className="w-3 h-3" />
                                  <span>Unassign</span>
                                </button>
                              </>
                            )}
                            {confirmDeleteDeviceId === device.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDevice(device)}
                                  className="px-2 py-1 rounded-md bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDeviceId(null)}
                                  className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                title="Delete ESP32 device"
                                onClick={() => setConfirmDeleteDeviceId(device.id)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {isLinked && device.syncedActivitiesSummary && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                            Activities in ESP32:
                          </span>
                          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 break-words">
                            {device.syncedActivitiesSummary}
                          </span>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB: COMPANY ANNOUNCEMENTS & SCHOOL SUPPORT */}
        {user && activeTab === 'notices' && (
          <div className="space-y-6">
            {isCompanyAdmin ? (
              <>
                <section className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <Megaphone className="w-4 h-4 text-blue-600 dark:text-cyan-400 shrink-0" />
                        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                          Company Announcements
                        </h2>
                        <span className="font-mono text-xs text-blue-600 dark:text-cyan-400 tabular-nums">
                          {announcements.length}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Choose whether each announcement goes to Registered Schools Only (after login) or the Public Website for everyone &amp; new visitors (e.g., Installation Promotions).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAnnouncementModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Publish Announcement</span>
                    </button>
                  </div>

                  {announcements.length === 0 ? (
                    <div className="p-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                      <Megaphone className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No announcements published yet.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {announcements.map((item) => {
                        const audienceBadge =
                          item.audience === 'public'
                            ? {
                                label: 'Public Website · Everyone & New Visitors',
                                classes:
                                  'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300',
                              }
                            : item.audience === 'all'
                            ? {
                                label: 'Public Website + Registered Schools',
                                classes:
                                  'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300',
                              }
                            : {
                                label: 'Registered Schools Only (Login Required)',
                                classes:
                                  'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-cyan-300',
                              };
                        return (
                          <div
                            key={item.id}
                            className="p-4 rounded-xl bg-slate-50 dark:bg-[#060B19] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${audienceBadge.classes}`}
                                >
                                  {audienceBadge.label}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                  {item.tag || 'Notice'}
                                </span>
                                <span className="font-mono text-[11px] text-slate-400">
                                  {new Date(item.createdAtMs).toLocaleString('en-GB', { hour12: false })}
                                </span>
                              </div>
                              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                                {item.title}
                              </h3>
                              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-line">
                                {item.detail}
                              </p>
                            </div>
                            <button
                              type="button"
                              title="Delete announcement"
                              onClick={() => handleDeleteAnnouncement(item.id)}
                              className="p-2 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Contact Page Inquiries & Registered School Support Requests (Admin Only) */}
                <section className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Mail className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
                        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                          Contact Us &amp; School Support Inquiries (Admin Only)
                        </h2>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Private inbox visible strictly to Company Admin — messages from the public Contact page and school support requests.
                      </p>
                    </div>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {inquiries.length} Messages
                    </span>
                  </div>

                  {inquiries.length === 0 ? (
                    <div className="p-10 text-center">
                      <Mail className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No contact inquiries or school support requests submitted yet.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {inquiries.map((inq) => (
                        <div
                          key={inq.id}
                          className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {inq.schoolName ? (
                                <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-blue-700 dark:text-cyan-300">
                                  School Support · {inq.schoolName}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                  Public Contact Page
                                </span>
                              )}
                              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                                {inq.subject}
                              </h3>
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                · {inq.firstName} {inq.lastName} ({inq.email})
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                              {inq.message}
                            </p>
                            <p className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                              {new Date(inq.createdAtMs).toLocaleString('en-GB', { hour12: false })}
                            </p>
                          </div>
                          <button
                            type="button"
                            title="Delete inquiry"
                            onClick={() => handleDeleteInquiry(inq.id)}
                            className="p-2 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer shrink-0 self-start"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            ) : (
              <>
                {/* Registered School View: School Bell Announcements (Login Required) */}
                <section className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                          {language === 'rw'
                            ? 'Amatangazo y’Inzogera ku Bigo Byiyandikishije (School Bell Announcements)'
                            : 'School Bell Announcements'}
                        </h2>
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-blue-700 dark:text-cyan-300">
                          {language === 'rw' ? 'Ibigo Byiyandikishije Gusa' : 'Registered Schools Only'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {language === 'rw'
                          ? 'Reba amatangazo yihariye atangwa na BellCraft Company ku bigo byamaze kwiyandikisha no kwinjira muri sisitemu.'
                          : 'Private maintenance advisories, manual-mode notices, and updates sent by BellCraft Admin strictly to registered schools.'}
                      </p>
                    </div>
                    <span className="font-mono text-xs text-blue-600 dark:text-cyan-400 tabular-nums shrink-0">
                      {announcements.length}
                    </span>
                  </div>

                  {announcements.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                      {language === 'rw'
                        ? 'Nta matangazo mashya agenewe ibigo byiyandikishije ahari ubu.'
                        : 'No registered-school announcements from BellCraft Admin at this time.'}
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {announcements.map((item) => (
                        <div
                          key={item.id}
                          className="p-4 rounded-xl bg-slate-50 dark:bg-[#060B19] border border-slate-200 dark:border-slate-800"
                        >
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-blue-700 dark:text-cyan-300">
                              {item.tag || 'School Notice'}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {new Date(item.createdAtMs).toLocaleString('en-GB', { hour12: false })}
                            </span>
                          </div>
                          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                            {item.title}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-line">
                            {item.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* School View: Submit Support Request to Company */}
                <section className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
                  <div className="mb-4">
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      {language === 'rw'
                        ? 'Saba Ubufasha kuri Company (Support Request)'
                        : 'Request Support from BellCraft Company'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {language === 'rw'
                        ? 'Ohereza ubutumwa cyangwa ikibazo cya tekiniki kugira ngo Company Admin abashe kubafasha.'
                        : 'Send an issue, password support inquiry, or technical request directly to BellCraft Company Admin.'}
                    </p>
                  </div>

                  <form onSubmit={handleSubmitSchoolSupport} className="space-y-3">
                    <div>
                      <label
                        htmlFor="school-support-subject"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        {language === 'rw' ? 'Ubwoko bw’ubufasha' : 'Support Topic'}
                      </label>
                      <select
                        id="school-support-subject"
                        value={supportSubject}
                        onChange={(e) => setSupportSubject(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="System / Technical Support">
                          System / Technical Support
                        </option>
                        <option value="Password / Account Support">
                          Password / Account Support
                        </option>
                        <option value="Timetable & Bell Schedule Help">
                          Timetable & Bell Schedule Help
                        </option>
                        <option value="Maintenance / Manual Mode Question">
                          Maintenance / Manual Mode Question
                        </option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="school-support-message"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        {language === 'rw' ? 'Ubutumwa bwanyu' : 'Describe how Company can support you'}
                      </label>
                      <textarea
                        id="school-support-message"
                        rows={4}
                        required
                        value={supportMessage}
                        onChange={(e) => setSupportMessage(e.target.value)}
                        placeholder={
                          language === 'rw'
                            ? 'Sobanura ikibazo cyangwa ubufasha mukeneye...'
                            : 'Explain the issue or support your school needs...'
                        }
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={sendingSupport}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                    >
                      <Mail className="w-4 h-4" />
                      <span>
                        {sendingSupport
                          ? language === 'rw'
                            ? 'Birimo koherezwa...'
                            : 'Sending...'
                          : language === 'rw'
                          ? 'Ohereza kuri Company'
                          : 'Send Support Request'}
                      </span>
                    </button>
                  </form>
                </section>
              </>
            )}
          </div>
        )}

        {/* TAB 1: TIMETABLE */}
        {activeTab === 'timetable' && (
          <section className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Active Mode:
                </span>
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#060B19] rounded-lg">
                  {(['Studying', 'Exams'] as ScheduleProfile[]).map((prof) => (
                    <button
                      key={prof}
                      type="button"
                      onClick={() => handleSwitchActiveProfile(prof)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeProfile === prof
                          ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {PROFILE_LABEL[prof]}
                    </button>
                  ))}
                </div>
                {(() => {
                  const linkedEsp = devices.find(
                    (d) =>
                      d.status === 'linked' &&
                      (d.schoolId === schoolConfig?.id ||
                        (d.schoolName &&
                          schoolConfig?.schoolName &&
                          toSchoolBridgeKey(d.schoolName) ===
                            toSchoolBridgeKey(schoolConfig.schoolName)))
                  );
                  if (!linkedEsp) return null;
                  return (
                    <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {typeof linkedEsp.syncedActivityCount === 'number'
                        ? `ESP32 (${linkedEsp.serialNumber}): ${linkedEsp.syncedActivityCount} activities synced`
                        : `ESP32 (${linkedEsp.serialNumber}) linked`}
                    </span>
                  );
                })()}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search activity, exam, or teacher..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#060B19] text-slate-900 dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Online + Offline Pre-Flight Verification Strip */}
            {schoolConfig && (
              <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-blue-50/40 dark:bg-blue-950/20 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {(() => {
                  const linkedEsp = devices.find(
                    (d) =>
                      d.status === 'linked' &&
                      (d.schoolId === schoolConfig.id ||
                        (d.schoolName &&
                          toSchoolBridgeKey(d.schoolName) ===
                            toSchoolBridgeKey(schoolConfig.schoolName)))
                  );
                  const expectedTzMin = -new Date().getTimezoneOffset();
                  const espOnlineRecent =
                    isSystemOnline && isEsp32DeviceOnline(linkedEsp?.lastSeenMs, statusClockMs);
                  const countMatches =
                    typeof linkedEsp?.syncedActivityCount === 'number' &&
                    linkedEsp.syncedActivityCount === schedules.length;
                  const syncFresh =
                    !lastDbSyncState ||
                    (typeof linkedEsp?.lastScheduleSyncMs === 'number' &&
                      linkedEsp.lastScheduleSyncMs >= lastDbSyncState.atMs - 3000);
                  const eepromVerified =
                    Boolean(linkedEsp) &&
                    countMatches &&
                    syncFresh &&
                    linkedEsp?.nvsSaved !== false;
                  const tzMatches =
                    linkedEsp?.espTimezoneOffsetMin === undefined ||
                    linkedEsp?.espTimezoneOffsetMin === null ||
                    linkedEsp.espTimezoneOffsetMin === expectedTzMin;

                  return (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 flex-1 text-xs">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              lastDbSyncState?.ok !== false ? 'bg-emerald-500' : 'bg-red-500'
                            }`}
                          />
                          <span className="text-slate-700 dark:text-slate-200">
                            <strong>DB:</strong>{' '}
                            {lastDbSyncState?.ok === false
                              ? 'Sync Error'
                              : `${schedules.length} saved in RTDB`}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              eepromVerified
                                ? 'bg-emerald-500'
                                : linkedEsp
                                ? 'bg-amber-500'
                                : 'bg-slate-400'
                            }`}
                          />
                          <span className="text-slate-700 dark:text-slate-200">
                            <strong>ESP32 EEPROM:</strong>{' '}
                            {!linkedEsp
                              ? 'No ESP32 linked'
                              : eepromVerified
                              ? `Verified (${linkedEsp.syncedActivityCount}/${schedules.length}${
                                  linkedEsp.nvsSaved ? ' · NVS OK' : ''
                                })`
                              : espOnlineRecent
                              ? `Syncing (${linkedEsp.syncedActivityCount ?? 0}/${schedules.length})...`
                              : `Pending (${linkedEsp.syncedActivityCount ?? 0}/${schedules.length} — ESP offline)`}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              tzMatches ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                          />
                          <span className="text-slate-700 dark:text-slate-200 font-mono tabular-nums">
                            <strong>Clock:</strong> {currentHHMM} ({todayISO})
                            {!tzMatches ? ' · TZ Mismatch' : ''}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              schoolConfig.autoRingEnabled ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                          />
                          <span className="text-slate-700 dark:text-slate-200 truncate">
                            <strong>Pre-Flight:</strong>{' '}
                            {!schoolConfig.autoRingEnabled
                              ? 'Auto-Ring Paused'
                              : nextScheduledBell
                              ? `Next "${nextScheduledBell.title}" @ ${nextScheduledBell.time}`
                              : 'No active pending slots right now'}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={verifyingHardwareSync}
                        onClick={() => void handleVerifyAndSyncHardware()}
                        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#0B1224] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-blue-600 dark:text-cyan-400 ${
                            verifyingHardwareSync ? 'animate-spin' : ''
                          }`}
                        />
                        <span>
                          {verifyingHardwareSync ? 'Verifying...' : 'Verify & Sync ESP32'}
                        </span>
                      </button>
                    </>
                  );
                })()}
              </div>
            )}

            {/* Day-by-Day Selector Bar */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060B19]/60 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1 shrink-0">
                  Day View:
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {WEEKDAYS.map((day) => {
                    const isSelected = selectedDay === day;
                    const isToday = day === todayWeekday;
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => setSelectedDay(day)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                            : 'bg-white dark:bg-[#0B1224] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <span>{WEEKDAY_FULL_LABELS[day]}</span>
                        {isToday && (
                          <span
                            aria-label="Today"
                            className={`w-1.5 h-1.5 rounded-full ${
                              isSelected ? 'bg-white' : 'bg-emerald-500'
                            }`}
                          />
                        )}
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            isSelected
                              ? 'text-blue-100'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          ({dayCounts[day]})
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setSelectedDay('All')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedDay === 'All'
                        ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                        : 'bg-white dark:bg-[#0B1224] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <span>All Days</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-display font-bold text-slate-900 dark:text-white text-sm">
                    {selectedDay === 'All'
                      ? `All Days · ${PROFILE_LABEL[activeProfile]}`
                      : `${WEEKDAY_FULL_LABELS[selectedDay]} Full Day Arrangement`}
                  </span>
                  {selectedDay !== 'All' && selectedDay === todayWeekday && (
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      · Today
                    </span>
                  )}
                </div>

                {dayOverview ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
                    <span>
                      Day Span:{' '}
                      <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                        {dayOverview.firstStart} – {dayOverview.lastEnd}
                      </strong>
                    </span>
                    <span className="text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="tabular-nums">
                      <strong className="text-slate-900 dark:text-white">
                        {dayOverview.enabledCount}
                      </strong>
                      /{dayOverview.totalCount} active slots
                    </span>
                  </div>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">
                    No slots scheduled for{' '}
                    {selectedDay === 'All' ? 'this mode' : WEEKDAY_FULL_LABELS[selectedDay]}
                  </span>
                )}
              </div>
            </div>

            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-11 bg-slate-100 dark:bg-slate-800/60 rounded-lg animate-pulse"
                  />
                ))}
              </div>
            ) : filteredSchedules.length === 0 ? (
              <div className="p-12 text-center">
                <CalendarClock className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1">
                  {selectedDay === 'All'
                    ? 'No Bell Slots Match Your View'
                    : `No Schedule Set for ${WEEKDAY_FULL_LABELS[selectedDay]}`}
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mb-5">
                  Add a new activity slot or switch to another day above to inspect its full
                  schedule.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingItem(null);
                      setModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Add Bell Slot
                  </button>
                  {selectedDay !== 'All' && dayCounts.Mon > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedDay('Mon')}
                      className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      View Monday Schedule
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060B19] text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 w-12">#</th>
                      <th className="py-3 px-4">Time (Start – End)</th>
                      <th className="py-3 px-4">Activity / Exam</th>
                      <th className="py-3 px-4">Days / Teacher</th>
                      <th className="py-3 px-4">State</th>
                      <th className="py-3 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                    {filteredSchedules.map((item, idx) => {
                      const durationLabel = formatScheduleDuration(item);
                      const examEndAtMs = item.profile === 'Exams' ? getExamEndAtMs(item) : null;
                      const isExpiredExam =
                        item.profile === 'Exams' &&
                        examEndAtMs !== null &&
                        now.getTime() > examEndAtMs;
                      return (
                        <tr
                          key={item.id}
                          className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors ${
                            isExpiredExam ? 'opacity-70' : ''
                          }`}
                        >
                          <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
                            {String(idx + 1).padStart(2, '0')}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <p className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
                              {item.profile === 'Exams'
                                ? `${item.examStartDate || item.examDate} ${item.time} – ${item.examEndDate || item.examDate} ${item.endTime || item.time}`
                                : `${item.time} – ${item.endTime || item.time}`}
                            </p>
                            {durationLabel && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {durationLabel}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-slate-900 dark:text-white">{item.title}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {PROFILE_LABEL[item.profile]}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {item.profile === 'Exams' ? (
                              <div>
                                {item.examDate && (
                                  <p className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                                    Continuous interval
                                  </p>
                                )}
                                <p className="text-slate-600 dark:text-slate-300">
                                  Teacher: {item.teacherName || '—'}
                                </p>
                              </div>
                            ) : (
                              item.days.join(', ')
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <button
                                type="button"
                                onClick={() => handleToggleSlotEnabled(item)}
                                className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                                  item.enabled
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-400 dark:text-slate-500'
                                }`}
                              >
                                {item.enabled ? (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Enabled</span>
                                  </>
                                ) : (
                                  <>
                                    <PauseCircle className="w-3.5 h-3.5" />
                                    <span>Disabled</span>
                                  </>
                                )}
                              </button>
                              {isExpiredExam && (
                                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300">
                                  Expired (Won&apos;t Ring)
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                title="Ring this bell now"
                                onClick={() =>
                                  triggerManualRing(item.title, item.tone, item.zone, item.profile)
                                }
                                className="p-2 rounded-lg text-blue-600 dark:text-cyan-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 cursor-pointer"
                              >
                                <Play className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Edit bell slot"
                                onClick={() => {
                                  setEditingItem(item);
                                  setModalOpen(true);
                                }}
                                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              {confirmDeleteId === item.id ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSchedule(item.id)}
                                  className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  title="Delete bell slot"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  className="p-2 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB: SETTINGS — SINGLE ENTER PASSWORD TO ENABLE BUTTONS BOX WITH NEW PASSWORD BUTTON */}
        {user && activeTab === 'settings' && (
          <div className="space-y-6 max-w-3xl">
            {!schoolConfig ? (
              <section className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {loading
                    ? 'Loading school settings...'
                    : 'Select a school first to manage hardware password settings.'}
                </p>
              </section>
            ) : (
              <>
                <section className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                          {language === 'rw'
                            ? 'Fungura za Button na Password'
                            : 'Enter Password to Enable Buttons'}
                        </h2>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {language === 'rw'
                          ? 'Andika password hano kugirango wemere ko Button zo kuri hardware zikora, cyangwa ukande New Password ushyireho inshya.'
                          : 'Enter your saved password below to enable the hardware buttons, or click New Password to set or change it.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${
                          schoolEsp32Live.keypadLocked === true
                            ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                            : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {schoolEsp32Live.keypadLocked === true ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : (
                          <Unlock className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {schoolEsp32Live.keypadLocked === true
                            ? 'Buttons Locked'
                            : schoolEsp32Live.keypadLocked === false
                            ? 'Buttons Enabled'
                            : schoolConfig.hardware?.config?.keypadLockEnabled
                            ? 'Buttons Locked'
                            : 'Buttons Enabled'}
                        </span>
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          setShowNewPasswordForm((prev) => {
                            const next = !prev;
                            if (next && !schoolConfig.hardware?.config?.keypadPinHash) {
                              setKeypadLockEnabledInput(true);
                            }
                            return next;
                          });
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          showNewPasswordForm
                            ? 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                            : 'bg-blue-600 hover:bg-blue-500 border-blue-600 text-white'
                        }`}
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>
                          {showNewPasswordForm
                            ? language === 'rw'
                              ? 'Funga'
                              : 'Cancel'
                            : language === 'rw'
                            ? 'New Password'
                            : 'New Password'}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
                    <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#060B19] border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        ESP32 Connection
                      </p>
                      <p
                        className={`text-xs font-bold mt-1 ${
                          !schoolEsp32Live.linked
                            ? 'text-slate-600 dark:text-slate-300'
                            : schoolEsp32Live.online
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {!schoolEsp32Live.linked
                          ? 'Not Linked'
                          : schoolEsp32Live.online
                          ? `Online (${schoolEsp32Live.serialNumber || 'ESP32'})`
                          : 'Offline'}
                      </p>
                    </div>
                    <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#060B19] border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Button 1 Access
                      </p>
                      <p className="text-xs font-bold mt-1 text-slate-900 dark:text-white">
                        {schoolEsp32Live.keypadLocked === true
                          ? 'LOCKED'
                          : schoolEsp32Live.keypadLocked === false
                          ? 'ENABLED'
                          : schoolConfig.hardware?.config?.keypadLockEnabled
                          ? 'LOCKED'
                          : 'ENABLED'}
                      </p>
                    </div>
                    <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#060B19] border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Hardware Mode
                      </p>
                      <p
                        className={`text-xs font-bold mt-1 ${
                          schoolEsp32Live.hardwareManualMode === true
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {schoolEsp32Live.hardwareManualMode === true ? 'MANUAL' : 'AUTOMATIC'}
                      </p>
                    </div>
                  </div>

                  {!schoolConfig.hardware?.config?.keypadPinHash && !showNewPasswordForm && (
                    <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
                      <span>
                        {language === 'rw'
                          ? 'Nta password irashyirwaho. Kanda New Password kugirango uyishyireho.'
                          : 'No hardware password set yet. Click New Password to create one.'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setKeypadLockEnabledInput(true);
                          setShowNewPasswordForm(true);
                        }}
                        className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
                      >
                        New Password
                      </button>
                    </div>
                  )}

                  {/* Main Unlock Form */}
                  <form onSubmit={handleEnableButtonsWithPin} className="space-y-4">
                    <div>
                      <label
                        htmlFor="unlock-buttons-pin-input"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        {language === 'rw'
                          ? 'Andika Password yo Gufungura za Button'
                          : 'Enter Saved Password (4–8 digits)'}
                      </label>
                      <div className="relative">
                        <input
                          id="unlock-buttons-pin-input"
                          type={showUnlockButtonPin ? 'text' : 'password'}
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={8}
                          autoComplete="off"
                          required
                          disabled={!schoolConfig.hardware?.config?.keypadPinHash}
                          value={unlockButtonPinInput}
                          onChange={(e) =>
                            setUnlockButtonPinInput(
                              e.target.value.replace(/\D/g, '').slice(0, 8)
                            )
                          }
                          placeholder={
                            schoolConfig.hardware?.config?.keypadPinHash
                              ? 'Enter PIN to enable buttons'
                              : 'Click New Password first'
                          }
                          className="w-full pr-10 pl-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowUnlockButtonPin((prev) => !prev)}
                          aria-label={showUnlockButtonPin ? 'Hide PIN' : 'Show PIN'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showUnlockButtonPin ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="submit"
                        disabled={
                          unlockingButtons || !schoolConfig.hardware?.config?.keypadPinHash
                        }
                        className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                      >
                        <Unlock className="w-4 h-4" />
                        <span>
                          {unlockingButtons
                            ? 'Enabling...'
                            : language === 'rw'
                            ? 'Fungura za Button'
                            : 'Enable Buttons'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={
                          lockingButtons || !schoolConfig.hardware?.config?.keypadLockEnabled
                        }
                        onClick={() => void handleLockButtonsNow()}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
                      >
                        <Lock className="w-4 h-4" />
                        <span>{language === 'rw' ? 'Funga Ubu' : 'Lock Now'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowNewPasswordForm((prev) => {
                            const next = !prev;
                            if (next && !schoolConfig.hardware?.config?.keypadPinHash) {
                              setKeypadLockEnabledInput(true);
                            }
                            return next;
                          });
                        }}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-cyan-300 text-sm font-semibold transition-colors cursor-pointer"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>New Password</span>
                      </button>
                    </div>
                  </form>

                  {/* Expandable New / Change Password Form (Only shown when New Password button is clicked) */}
                  {showNewPasswordForm && (
                    <form
                      onSubmit={handleSaveKeypadSettings}
                      className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <KeyRound className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
                          <span>
                            {language === 'rw'
                              ? 'Shyiraho / Hindura Password Nshya'
                              : 'Set / Update Hardware Password'}
                          </span>
                        </h3>
                        <button
                          type="button"
                          onClick={() => setShowNewPasswordForm(false)}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {language === 'rw' ? 'Funga' : 'Close'}
                        </button>
                      </div>

                      <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060B19] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={keypadLockEnabledInput}
                          onChange={(e) => setKeypadLockEnabledInput(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                        <div>
                          <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                            {language === 'rw'
                              ? 'Funga za Button na Password'
                              : 'Require Password to Enable Hardware Buttons'}
                          </span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {language === 'rw'
                              ? 'Iyo ifunze, Button 1 ntiyemera gukora kugeza password yemejwe.'
                              : 'When enabled, physical Button 1 stays locked until unlocked by password.'}
                          </span>
                        </div>
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="keypad-pin-input"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                          >
                            {schoolConfig.hardware?.config?.keypadPinHash
                              ? language === 'rw'
                                ? 'Password Nshya (4–8 digits)'
                                : 'New Password (4–8 digits, optional)'
                              : language === 'rw'
                              ? 'Password Nshya (4–8 digits) *'
                              : 'New Password (4–8 digits) *'}
                          </label>
                          <div className="relative">
                            <input
                              id="keypad-pin-input"
                              type={showKeypadPin ? 'text' : 'password'}
                              inputMode="numeric"
                              pattern="[0-9]*"
                              maxLength={8}
                              autoComplete="new-password"
                              required={
                                keypadLockEnabledInput &&
                                !schoolConfig.hardware?.config?.keypadPinHash
                              }
                              value={keypadPinInput}
                              onChange={(e) =>
                                setKeypadPinInput(e.target.value.replace(/\D/g, '').slice(0, 8))
                              }
                              placeholder={
                                schoolConfig.hardware?.config?.keypadPinHash
                                  ? `Saved (${
                                      schoolConfig.hardware?.config?.keypadPinLength || 4
                                    } digits) — type to change`
                                  : 'e.g. 2580'
                              }
                              className="w-full pr-10 pl-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                            <button
                              type="button"
                              onClick={() => setShowKeypadPin((prev) => !prev)}
                              aria-label={showKeypadPin ? 'Hide PIN' : 'Show PIN'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                              {showKeypadPin ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="keypad-pin-confirm"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                          >
                            {language === 'rw'
                              ? 'Emeza Password (Confirm PIN)'
                              : 'Confirm Password'}
                          </label>
                          <input
                            id="keypad-pin-confirm"
                            type={showKeypadPin ? 'text' : 'password'}
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={8}
                            autoComplete="new-password"
                            required={keypadPinInput.length > 0}
                            value={keypadPinConfirmInput}
                            onChange={(e) =>
                              setKeypadPinConfirmInput(
                                e.target.value.replace(/\D/g, '').slice(0, 8)
                              )
                            }
                            placeholder="Re-enter 4–8 digits"
                            className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                        <div>
                          <label
                            htmlFor="keypad-autolock-select"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                          >
                            {language === 'rw'
                              ? 'Igihe Yifungira (Auto-Lock)'
                              : 'Auto-Lock Timer'}
                          </label>
                          <select
                            id="keypad-autolock-select"
                            value={keypadAutoLockSecInput}
                            onChange={(e) => setKeypadAutoLockSecInput(Number(e.target.value))}
                            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                          >
                            <option value={30}>30 seconds</option>
                            <option value={45}>45 seconds (Recommended)</option>
                            <option value={60}>60 seconds (1 minute)</option>
                            <option value={120}>120 seconds (2 minutes)</option>
                            <option value={300}>300 seconds (5 minutes)</option>
                          </select>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={savingKeypadSettings}
                            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                          >
                            <KeyRound className="w-4 h-4" />
                            <span>
                              {savingKeypadSettings
                                ? 'Saving...'
                                : language === 'rw'
                                ? 'Bika Password'
                                : 'Save Password'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </section>

                {/* Compact collapsible Keypad Wiring / Usage Reference */}
                <details className="bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-3">
                  <summary className="text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                    {language === 'rw'
                      ? 'Uko 4x4 Keypad ikoreshwa & Pins za ESP32 (V2.32)'
                      : 'ESP32 4x4 Keypad Keys & GPIO Pinout (V2.32)'}
                  </summary>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="space-y-1 text-slate-600 dark:text-slate-300">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">Keypad Keys</p>
                      <p>0–9: Enter PIN (**** on LCD)</p>
                      <p>#: Submit PIN & Enable Button 1</p>
                      <p>*: Backspace / Re-lock Immediately</p>
                    </div>
                    <div className="font-mono text-slate-700 dark:text-slate-300">
                      <p className="font-sans font-semibold text-slate-800 dark:text-slate-200 mb-1">
                        Rows (Pins 1–4)
                      </p>
                      <p>R1→32 · R2→33 · R3→25 · R4→26</p>
                    </div>
                    <div className="font-mono text-slate-700 dark:text-slate-300">
                      <p className="font-sans font-semibold text-slate-800 dark:text-slate-200 mb-1">
                        Cols (Pins 5–8)
                      </p>
                      <p>C1→27 · C2→23 · C3→17 · C4→16</p>
                    </div>
                  </div>
                </details>
              </>
            )}
          </div>
        )}
      </main>

      <BellScheduleModal
        isOpen={modalOpen}
        editingItem={editingItem}
        defaultProfile={activeProfile}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveSchedule}
      />

      {isCompanyAdmin && passwordModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-1">
              {language === 'rw' ? 'Hindura Ijambo ry’Ibanga' : 'Change Password'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {language === 'rw'
                ? 'Shyiramo password usanzwe ukoresha hanyuma uhitemo nshya.'
                : 'Enter your current password and choose a new password (6+ characters).'}
            </p>
            {pwdError && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200">
                {pwdError}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPwdError(null);
                setChangingPwd(true);
                try {
                  await changeOwnPassword(currentPwdInput, newPwdInput);
                  setPasswordModalOpen(false);
                  setStatusNotice(
                    language === 'rw'
                      ? 'Password yahinduwe neza.'
                      : 'Your password has been updated successfully.'
                  );
                } catch (err) {
                  setPwdError(err instanceof Error ? err.message : 'Unable to update password.');
                } finally {
                  setChangingPwd(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {language === 'rw' ? 'Password ya kera' : 'Current Password'}
                </label>
                <input
                  type="password"
                  required
                  value={currentPwdInput}
                  onChange={(e) => setCurrentPwdInput(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {language === 'rw' ? 'Password nshya (6+)' : 'New Password (6+ chars)'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPwdInput}
                  onChange={(e) => setNewPwdInput(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  {language === 'rw' ? 'Hagarika' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={changingPwd}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {changingPwd
                    ? language === 'rw'
                      ? 'Birimo guhinduka...'
                      : 'Updating...'
                    : language === 'rw'
                    ? 'Emeza Password Nshya'
                    : 'Save New Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isCompanyAdmin && announcementModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-1">
              Publish Company Announcement
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Choose whether this notice goes strictly to registered logged-in schools or to the public Announcements page (e.g., new installation promotions for everyone).
            </p>
            <form onSubmit={handleCreateAnnouncement} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Target Audience
                </label>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAnnAudience('schools');
                      if (annTag === 'Installation Promotion' || annTag === 'Public & School Notice') {
                        setAnnTag('School Notice');
                      }
                    }}
                    className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      annAudience === 'schools'
                        ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-500 text-slate-900 dark:text-white'
                        : 'bg-slate-50 dark:bg-[#060B19] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold">
                      Registered Schools Only (After Login)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Shown only inside School Bell Announcements after a registered school logs in.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAnnAudience('public');
                      if (annTag === 'School Notice' || annTag === 'Public & School Notice') {
                        setAnnTag('Installation Promotion');
                      }
                    }}
                    className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      annAudience === 'public'
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-slate-900 dark:text-white'
                        : 'bg-slate-50 dark:bg-[#060B19] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold">
                      Public Website — Everyone &amp; New Visitors
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Shown on the public navbar Announcements page (e.g., New Installation Promotion).
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAnnAudience('all');
                      if (annTag === 'School Notice' || annTag === 'Installation Promotion') {
                        setAnnTag('Public & School Notice');
                      }
                    }}
                    className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      annAudience === 'all'
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-500 text-slate-900 dark:text-white'
                        : 'bg-slate-50 dark:bg-[#060B19] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold">
                      Both Public Website &amp; Registered Schools
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Appears on the public Announcements page and inside logged-in school dashboards.
                    </p>
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="ann-tag"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Category / Label
                </label>
                <input
                  id="ann-tag"
                  type="text"
                  required
                  value={annTag}
                  onChange={(e) => setAnnTag(e.target.value)}
                  placeholder={
                    annAudience === 'public'
                      ? 'e.g., Installation Promotion'
                      : 'e.g., Maintenance Notice'
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label
                  htmlFor="ann-title"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Announcement Title
                </label>
                <input
                  id="ann-title"
                  type="text"
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder={
                    annAudience === 'public'
                      ? 'e.g., 2026 New School Installation Promotion — Free Setup Consultation'
                      : 'e.g., Scheduled Maintenance 15:00 – Use Manual Mode'
                  }
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label
                  htmlFor="ann-detail"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Details
                </label>
                <textarea
                  id="ann-detail"
                  rows={4}
                  required
                  value={annDetail}
                  onChange={(e) => setAnnDetail(e.target.value)}
                  placeholder={
                    annAudience === 'public'
                      ? 'Write public announcement or installation promotion details for new visitors...'
                      : 'Write the announcement message for registered schools...'
                  }
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAnnouncementModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingAnn}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  <span>{creatingAnn ? 'Publishing...' : 'Publish Announcement'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isCompanyAdmin && assigningDevice && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-1">
              Assign ESP32 to School
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Link board{' '}
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {assigningDevice.serialNumber}
              </span>{' '}
              (Chip{' '}
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {assigningDevice.chipId}
              </span>
              ) to a registered school account.
            </p>
            {schools.length === 0 ? (
              <div className="space-y-4">
                <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
                  No schools are registered yet. Create a school under All Schools first.
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setAssigningDevice(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleAssignDeviceSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="assign-school-select"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Select Registered School
                  </label>
                  <select
                    id="assign-school-select"
                    required
                    value={assignSchoolIdInput}
                    onChange={(e) => setAssignSchoolIdInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.schoolName} ({s.primaryEmail || s.campusLocation})
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                    Once linked, only this selected school’s schedules and Manual Bell commands will be sent to this ESP32 board.
                  </p>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAssigningDevice(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={assigningSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{assigningSaving ? 'Assigning...' : 'Assign ESP32'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {isCompanyAdmin && addDeviceModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-1">
              Add ESP32 Board
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Enter your ESP32 Serial Number and Chip ID, pick the school, and register to connect it immediately in the database.
            </p>
            <form onSubmit={handleRegisterEsp32Device} className="space-y-3">
              <div>
                <label
                  htmlFor="esp-serial-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Serial Number
                </label>
                <input
                  id="esp-serial-input"
                  type="text"
                  value={newDeviceSerial}
                  onChange={(e) => setNewDeviceSerial(e.target.value)}
                  placeholder="e.g., BC-01-ESP"
                  className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label
                    htmlFor="esp-chip-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    ESP32 Chip ID *
                  </label>
                  <input
                    id="esp-chip-input"
                    type="text"
                    required
                    value={newDeviceChipId}
                    onChange={(e) => setNewDeviceChipId(e.target.value)}
                    placeholder="e.g., 24c2b6215788"
                    className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="esp-pin-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Relay Pin
                  </label>
                  <input
                    id="esp-pin-input"
                    type="number"
                    min={0}
                    max={48}
                    value={newDeviceRelayPin}
                    onChange={(e) => setNewDeviceRelayPin(Number(e.target.value))}
                    className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="esp-school-optional"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Select School (Connect in Database)
                </label>
                <select
                  id="esp-school-optional"
                  value={newDeviceSchoolId}
                  onChange={(e) => setNewDeviceSchoolId(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white"
                >
                  <option value="">Leave Unassigned (Awaiting Assignment)</option>
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.schoolName} ({s.primaryEmail || s.campusLocation})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddDeviceModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingDevice}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {addingDevice
                    ? 'Connecting...'
                    : newDeviceSchoolId
                      ? 'Register & Connect'
                      : 'Register Board'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isCompanyAdmin && firmwareModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800 p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  BellCraft ESP32 Firmware V2.46 — Verified Keypad PIN Save
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Synchronizes Automatic/Manual mode 2-ways between Web Dashboard and physical Button 1,
                  includes Admin ON/OFF Billing Lock (LCD LOCKED), 4x4 Matrix Keypad security,
                  keypad A PIN change with current-PIN verification and A/# submit keys (HTTPS required),
                  non-blocking Wi-Fi recovery with ten attempts per saved network, and EEPROM offline timetable.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFirmwareModalOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
              >
                Close
              </button>
            </div>

            {/* Firebase RTDB connectivity and secured device-feed setup */}
            {(() => {
              const rtdbRulesJson = JSON.stringify(databaseRules, null, 2);
              const isBridgeReady = rtdbBridgeStatus?.ready === true;
              return (
                <div
                  className={`mb-4 rounded-xl border p-3.5 text-xs ${
                    isBridgeReady
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/70'
                      : 'bg-amber-50/80 dark:bg-amber-950/25 border-amber-300 dark:border-amber-700/70'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isBridgeReady ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />
                      <span>
                        {isBridgeReady
                          ? 'Firebase RTDB reachable; ESP32 feed access uses the scoped BellCraft API'
                          : `Firebase RTDB health endpoint unavailable (Status ${
                              rtdbBridgeStatus?.status ?? 'Checking...'
                            })`}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!isBridgeReady && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleCopyValue('rtdb-rules', rtdbRulesJson)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            {copiedKeyLabel === 'rtdb-rules' ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Rules Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy RTDB Rules</span>
                              </>
                            )}
                          </button>
                          <a
                            href="https://console.firebase.google.com/project/schoolbellsystem-8c6fe/database/schoolbellsystem-8c6fe-default-rtdb/rules"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-[11px] font-semibold hover:bg-amber-50 dark:hover:bg-slate-700"
                          >
                            <span>Open Firebase Rules</span>
                            <ArrowRight className="w-3 h-3" />
                          </a>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={checkingBridge}
                        onClick={() => void verifyRtdbBridge()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${checkingBridge ? 'animate-spin' : ''}`}
                        />
                        <span>{checkingBridge ? 'Checking...' : 'Verify Bridge'}</span>
                      </button>
                    </div>
                  </div>
                  {!isBridgeReady && (
                    <p className="mt-2 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                      The ESP32 server address is detected automatically. For local development,
                      the computer and ESP32 must share a network. Publish restricted rules after
                      reflashing every controller. The generated
                      sketch embeds this school&apos;s device key and reads only its live/schedule
                      streams through the BellCraft API. Do not restore public reads on{' '}
                      <span className="font-mono">hardwareFeeds</span> or{' '}
                      <span className="font-mono">esp32Bridge</span>.
                    </p>
                  )}
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 mb-4">
              <p className="sm:col-span-6 text-[11px] text-slate-500 dark:text-slate-400">
                BellCraft server address is detected automatically. For local development, keep
                the computer and ESP32 on the same Wi-Fi network and allow port 3000 through the
                computer&apos;s firewall.
              </p>
              <div className="sm:col-span-3">
                <label
                  htmlFor="firmware-school-select"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Target School (<span className="font-mono">SCHOOL_NAME</span>)
                </label>
                <select
                  id="firmware-school-select"
                  value={firmwareSchoolId}
                  onChange={(e) => {
                    setFirmwareSchoolId(e.target.value);
                    loadFirmwareLampSettings(e.target.value);
                  }}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.schoolName} ({s.primaryEmail || s.campusLocation})
                    </option>
                  ))}
                  <option value="">Leave Unassigned (Assign Manually Later)</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="firmware-relay-pin"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Relay GPIO
                </label>
                <input
                  id="firmware-relay-pin"
                  type="number"
                  min={0}
                  max={39}
                  value={firmwareRelayPin}
                  onChange={(e) =>
                    setFirmwareRelayPin(Math.max(0, Math.min(39, Number(e.target.value) || 0)))
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="firmware-relay-logic"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Relay Logic
                </label>
                <select
                  id="firmware-relay-logic"
                  value={firmwareRelayActiveLow ? 'low' : 'high'}
                  onChange={(e) => setFirmwareRelayActiveLow(e.target.value === 'low')}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="low">Active-LOW (LOW = ON)</option>
                  <option value="high">Active-HIGH (HIGH = ON)</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="firmware-lamp-enabled"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Lamp Control
                </label>
                <select
                  id="firmware-lamp-enabled"
                  value={firmwareLampEnabled ? 'enabled' : 'disabled'}
                  onChange={(e) => setFirmwareLampEnabled(e.target.value === 'enabled')}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="enabled">Enabled</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="firmware-lamp-pin"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Lamp Relay GPIO
                </label>
                <input
                  id="firmware-lamp-pin"
                  type="number"
                  min={0}
                  max={39}
                  value={firmwareLampRelayPin}
                  onChange={(e) =>
                    setFirmwareLampRelayPin(Math.max(0, Math.min(39, Number(e.target.value) || 18)))
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="firmware-lamp-start-time"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Lamp ON Time
                </label>
                <input
                  id="firmware-lamp-start-time"
                  type="time"
                  value={firmwareLampStartTime}
                  onChange={(e) => setFirmwareLampStartTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="firmware-lamp-end-time"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Lamp OFF Time
                </label>
                <input
                  id="firmware-lamp-end-time"
                  type="time"
                  value={firmwareLampEndTime}
                  onChange={(e) => setFirmwareLampEndTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="sm:col-span-6 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Save per school to Firebase. The ESP32 caches updated times in flash-backed NVS
                  during its next sync.
                </p>
                <button
                  type="button"
                  disabled={savingFirmwareLampSettings || !firmwareSchoolId}
                  onClick={() => void handleSaveFirmwareLampSettings()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {savingFirmwareLampSettings ? 'Saving...' : 'Save Lamp Settings'}
                </button>
              </div>
              {firmwareWifiNetworks.map((net, idx) => (
                <div key={idx} className="sm:col-span-6 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
                  <div className="sm:col-span-3">
                    <label
                      htmlFor={`firmware-wifi-ssid-${idx}`}
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      {idx === 0 ? 'School WiFi Name (Optional)' : `WiFi ${idx + 1} Name (SSID)`}
                    </label>
                    <input
                      id={`firmware-wifi-ssid-${idx}`}
                      type="text"
                      value={net.ssid}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFirmwareWifiNetworks((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, ssid: val } : item))
                        );
                      }}
                      placeholder={idx === 0 ? 'SCHOOL_WIFI_NAME' : `SCHOOL_WIFI_${idx + 1}_NAME`}
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className={idx > 0 ? 'sm:col-span-2' : 'sm:col-span-3'}>
                    <label
                      htmlFor={`firmware-wifi-pass-${idx}`}
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      {idx === 0
                        ? 'School WiFi Password (Optional)'
                        : `WiFi ${idx + 1} Password`}
                    </label>
                    <input
                      id={`firmware-wifi-pass-${idx}`}
                      type="password"
                      autoComplete="new-password"
                      value={net.pass}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFirmwareWifiNetworks((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, pass: val } : item))
                        );
                      }}
                      placeholder={
                        idx === 0 ? 'SCHOOL_WIFI_PASSWORD' : `SCHOOL_WIFI_${idx + 1}_PASSWORD`
                      }
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#060B19] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  {idx > 0 && (
                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        aria-label={`Remove WiFi ${idx + 1}`}
                        onClick={() =>
                          setFirmwareWifiNetworks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/40 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span className="sm:hidden">Remove</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {firmwareWifiNetworks.length < 8 && (
                <div className="sm:col-span-6 flex justify-start">
                  <button
                    type="button"
                    onClick={() =>
                      setFirmwareWifiNetworks((prev) =>
                        prev.length < 8 ? [...prev, { ssid: '', pass: '' }] : prev
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add WiFi &amp; Password</span>
                  </button>
                </div>
              )}
              <p className="sm:col-span-6 text-[11px] text-slate-500 dark:text-slate-400">
                The ESP32 scans asynchronously, tries the strongest available saved network up to
                10 times, then fails over and continues retrying. WiFi passwords are embedded in
                the generated firmware.
              </p>
            </div>

            {(() => {
              const selectedFirmwareSchool =
                schools.find((s) => s.id === firmwareSchoolId) || null;
              const escapeCpp = (val: string) => val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
              const safeBackendBaseUrl = escapeCpp(firmwareBackendUrl.trim().replace(/\/+$/, ''));
              const backendUrlIsReachable = isReachableFirmwareBackendUrl(firmwareBackendUrl);
              const rawSchoolName = selectedFirmwareSchool?.schoolName || '';
              const safeSchoolNameLiteral = escapeCpp(rawSchoolName);
              const safeHardwareDeviceKey = escapeCpp(
                selectedFirmwareSchool?.hardware?.config?.deviceKey || ''
              );
              const hardwareKeyIsValid = safeHardwareDeviceKey.length >= 30;
              const wifiNetworkRowsCpp = firmwareWifiNetworks
                .map((net, idx) => {
                  const ssidFallback = idx === 0 ? 'SCHOOL_WIFI_NAME' : `SCHOOL_WIFI_${idx + 1}_NAME`;
                  const passFallback =
                    idx === 0 ? 'SCHOOL_WIFI_PASSWORD' : `SCHOOL_WIFI_${idx + 1}_PASSWORD`;
                  const safeSsid = escapeCpp(net.ssid.trim() || ssidFallback);
                  const safePass = escapeCpp(net.pass.trim() || passFallback);
                  return `  { "${safeSsid}", "${safePass}" }`;
                })
                .join(',\n');
              const safePin = Math.max(0, Math.min(39, Math.round(Number(firmwareRelayPin || 2))));
              const relayOnVal = firmwareRelayActiveLow ? 'LOW' : 'HIGH';
              const relayOffVal = firmwareRelayActiveLow ? 'HIGH' : 'LOW';
              const relayModeLabel = firmwareRelayActiveLow ? 'Active-LOW' : 'Active-HIGH';
              const safeLampPin = Math.max(0, Math.min(39, Math.round(Number(firmwareLampRelayPin || 18))));
              const safeLampStartTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(firmwareLampStartTime)
                ? firmwareLampStartTime
                : '08:00';
              const safeLampEndTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(firmwareLampEndTime)
                ? firmwareLampEndTime
                : '06:00';
              const sketch = `/*
  ============================================================
  BellCraft Automatic School Bell
  ESP32 FIRMWARE V2.46 - VERIFIED KEYPAD PIN SAVE + NON-BLOCKING WIFI RECOVERY

  Dual-Core Separation (Zero Lag, Zero Flash Stalls, Low Heat):
  - CORE 1 (hardwareControlTask, Priority 3 + IRAM GPIO Interrupts):
    * 2-Way Mode Sync: Web Dashboard (Automatic/Manual) <-> Physical Button 1 (AU/MN) stay synchronized!
    * Remote Billing Lock (ON/OFF switch from BellCraft Admin): displays LOCKED & blocks everything when OFF
    * 4x4 Matrix Keypad (no external library!) protects Button 1 (AUTO <-> MANUAL & Manual Ring)
    * Password configured remotely in Web Settings (SHA-256 verified online & offline from NVS!)
    * Buttons 1/2/3 (GPIO 14/19/13) via hardware interrupts -> 0ms touch response
    * Relay (GPIO ${safePin}): Exam 3x (2s ON/1s OFF) Start/End + 1s Beep at exact 1/2 Exam Time
    * LCD 16x2: Clock/day/mode + WiFi signal icon; activity name or next activity on row 2
    * Autonomous EEPROM Timetable Engine + 400kHz I2C LCD (zero WiFi/Flash blocking!)
  - CORE 0 (networkSyncTask, Priority 1):
    * Multi-WiFi: Retries configured networks, skips recently failed APs, and roams to stronger Wi-Fi
    * Firebase RTDB timestamp + HTTPS Date + NTP clock sync + live Hardware Manual Mode telemetry
    * Reuses warm TLS socket for schedules.json (fixes Code=-1 & avoids dropping live poll)
  - Thermal Optimization: 160MHz CPU clock + dual persistent TLS sockets + clean task sleep

  Pinout:
  - I2C LCD (16x2, 0x27/0x3F) & optional DS3231 RTC (0x68): SDA = GPIO 21, SCL = GPIO 22
  - Button 1 (GPIO 14, to GND): Hold >= 1.0s toggles AUTO <-> MANUAL | Click rings in MANUAL mode (Keypad Unlock if enabled)
  - Button 2 (GPIO 19, to GND): Scroll UP saved EEPROM activities
  - Button 3 (GPIO 13, to GND): Scroll DOWN saved EEPROM activities
  - 4x4 Matrix Keypad: Rows (R1-R4) = GPIO 32, 33, 25, 26 | Cols (C1-C4) = GPIO 27, 23, 17, 16
  - Keypad A changes PIN after current PIN verification; B/C browse saved activities; # submits and * deletes/cancels
  - LED Green (GPIO 4): ON when bell rings | LED Red (GPIO 5): ON when online, OFF when offline
  - Relay Pin (GPIO ${safePin}): ${relayModeLabel} (${relayOnVal} = ON, ${relayOffVal} = OFF)
  - Lamp Relay Pin (GPIO ${safeLampPin}): ${firmwareLampEnabled ? 'Active-LOW' : 'Disabled'} | ON ${safeLampStartTime}, OFF ${safeLampEndTime} (daily; overnight supported)
  - School Identification (${rawSchoolName || 'Unassigned'})
  ============================================================
*/

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include "mbedtls/md.h"
#include <time.h>
#include <sys/time.h>

// 1. MULTI-WIFI CONFIGURATION (ESP32 picks strongest RSSI & auto-roams automatically)
struct WifiNetwork {
  const char* ssid;
  const char* pass;
};

const WifiNetwork WIFI_NETWORKS[] = {
${wifiNetworkRowsCpp}
};
const int WIFI_NETWORK_COUNT = sizeof(WIFI_NETWORKS) / sizeof(WIFI_NETWORKS[0]);

// 2. BELLCRAFT API CONFIGURATION (Device-key scoped, server-authenticated feed access)
const char* BACKEND_API_URL = "${safeBackendBaseUrl}";
const char* SCHOOL_NAME = "${safeSchoolNameLiteral}";
const char* HARDWARE_DEVICE_KEY = "${safeHardwareDeviceKey}";
const char* FW_VERSION  = "2.46";

// 3. RELAY, BUTTONS, 4x4 KEYPAD, LEDS & I2C LCD/RTC CONFIGURATION
int activeRelayPin = ${safePin};
#define RELAY_ON                 ${relayOnVal}
#define RELAY_OFF                ${relayOffVal}
#define ALLOW_REMOTE_PIN_CHANGE  false // Keep false so server defaults don't move your wired Relay GPIO
#define LAMP_CONTROL_ENABLED     ${firmwareLampEnabled ? 'true' : 'false'}
const int LAMP_RELAY_PIN      = ${safeLampPin};
#define LAMP_ON                  LOW
#define LAMP_OFF                 HIGH
const char* LAMP_START_TIME      = "${safeLampStartTime}";
const char* LAMP_END_TIME        = "${safeLampEndTime}";
const char* LAMP_CONFIG_SIGNATURE = "${safeLampStartTime}|${safeLampEndTime}|${firmwareLampEnabled ? '1' : '0'}";
#define BTN1_MANUAL_PIN          14    // Hold 1.0s = Auto/Manual toggle | 1-Click = Ring (Manual only)
#define BTN2_UP_PIN              19    // Scroll UP saved EEPROM activities (active LOW to GND)
#define BTN3_DOWN_PIN            13    // Scroll DOWN saved EEPROM activities (active LOW to GND)
#define LED_GREEN_PIN            4     // Green LED: ON when bell starts/rings
#define LED_RED_PIN              5     // Red LED: ON when joined to a Wi-Fi access point, else OFF
#define LCD_I2C_ADDR             0x27  // Change to 0x3F if your I2C LCD backpack uses 0x3F
#define RTC_DS3231_ADDR          0x68  // Optional DS3231/DS1307 I2C RTC on same SDA=21/SCL=22
#define LCD_SDA_PIN              21
#define LCD_SCL_PIN              22
#define KEYPAD_ENABLED           true  // Native 4x4 Matrix Keypad (zero extra library required)
const uint8_t KEYPAD_ROW_PINS[4] = { 32, 33, 25, 26 };
const uint8_t KEYPAD_COL_PINS[4] = { 27, 23, 17, 16 };
const char KEYPAD_MAP[4][4] = {
  { '1', '2', '3', 'A' },
  { '4', '5', '6', 'B' },
  { '7', '8', '9', 'C' },
  { '*', '0', '#', 'D' }
};

// 4. TIMING & THERMAL TUNING (Cool-Run 160MHz + Persistent Sockets + Fast Offline Failover)
const unsigned long POLL_INTERVAL_MS          = 650;  // Balanced 650ms poll saves ~60% TLS/RF heat
const unsigned long FAST_RETRY_INTERVAL_MS    = 500;
const unsigned long OFFLINE_POLL_RETRY_MS     = 5000;
const int OFFLINE_FAIL_THRESHOLD              = 2;    // Declare network offline cleanly on 2 failures
const unsigned long PRESENCE_PING_INTERVAL_MS = 1600; // Fits safely inside dashboard 3.2s window
const unsigned long TLS_REFRESH_INTERVAL_MS   = 180000;
const unsigned long HEARTBEAT_INTERVAL_MS     = 30000;
const unsigned long WIFI_CONNECT_TIMEOUT_MS   = 12000;
const unsigned long WIFI_RETRY_INTERVAL_MS     = 30000;
const uint8_t WIFI_MAX_ATTEMPTS_PER_NETWORK    = 10;
const unsigned long POLL_HTTP_TIMEOUT_MS      = 2800; // Allows reliable TLS while detecting dropouts fast
const unsigned long SYNC_HTTP_TIMEOUT_MS      = 8500;
const unsigned long EXAM_ON_MS                = 2000; // Exam: 2 seconds ON per beep
const unsigned long EXAM_OFF_MS               = 1000; // Exam: 1 second OFF gap between the 3 beeps
const unsigned long BTN_DEBOUNCE_MS           = 25;   // Crisp 25ms debounce woken immediately by ISR
const unsigned long BTN1_HOLD_MODE_MS         = 1000; // Hold 1.0s to switch Auto <-> Manual
const unsigned long NVS_CLOCK_SAVE_MS         = 600000UL; // Save backup clock every 10 min
const int DEFAULT_DURATION_SEC                = 5;
const int MAX_DURATION_SEC                    = 300;
#define MAX_OFFLINE_SLOTS 60
#define NVS_CHUNK_SLOTS   10

struct OfflineBellSlot {
  char id[40];
  char title[38];
  char time[6];
  char endTime[6];
  char profile[12];
  char examDate[12];
  char examStartDate[12];
  char examEndDate[12];
  uint8_t dayMask;
  int32_t durationSec;
  uint8_t enabled;
};

time_t scheduleDateTimeEpoch(const char* date, const char* hhmm) {
  if (!date || strlen(date) != 10 || !hhmm || strlen(hhmm) != 5) return 0;
  int year = 0, month = 0, day = 0, hour = 0, minute = 0;
  if (sscanf(date, "%4d-%2d-%2d", &year, &month, &day) != 3 ||
      sscanf(hhmm, "%2d:%2d", &hour, &minute) != 2 ||
      month < 1 || month > 12 || day < 1 || day > 31 ||
      hour < 0 || hour > 23 || minute < 0 || minute > 59) return 0;
  struct tm target = {};
  target.tm_year = year - 1900;
  target.tm_mon = month - 1;
  target.tm_mday = day;
  target.tm_hour = hour;
  target.tm_min = minute;
  target.tm_isdst = -1;
  return mktime(&target);
}

struct PendingCloudAction {
  bool hasStart;
  bool hasStop;
  bool isExam;
  bool isManualOrTest;
  int durationSec;
  String commandId;
  String title;
};

// Survives ESP32 soft/brownout/watchdog resets in RTC RAM without wearing flash
RTC_DATA_ATTR uint32_t rtcClockMagic = 0;
RTC_DATA_ATTR time_t rtcLastEpoch    = 0;

// 5. SYSTEM, HARDWARE UI & MULTI-CORE SYNC VARIABLES
SemaphoreHandle_t sysMutex         = NULL; // Held ONLY for <50us RAM copies (never HTTP/NVS!)
TaskHandle_t hardwareTaskHandle    = NULL; // Pinned to Core 1 (Priority 3)
TaskHandle_t networkTaskHandle     = NULL; // Pinned to Core 0 (Priority 1)
OfflineBellSlot offlineSlots[MAX_OFFLINE_SLOTS];
OfflineBellSlot stagingSlots[MAX_OFFLINE_SLOTS]; // Core 0 staging buffer prevents locking Core 1
int offlineSlotCount               = 0;
int selectedSlotIdx                = 0;
String chipIdHex                   = "";
String activeSchoolKey             = "";
String lastCommandId               = "";
String lastLinkedSchool            = "";
String lastPollUrl                 = "";
String cachedActiveProfile         = "Studying";
String lastOfflineTriggerKey       = "";
String lastOfflineMinuteKey        = "";
String lastHalfTriggerKey          = "";
String lastOnlineTriggerMinute     = "";
String pendingAckCmdId             = "";
String currentBellTitle            = "Bell Ringing";
String liveCurrentActTitle         = "";
String liveCurrentActStart         = "";
String liveCurrentActEnd           = "";
String liveNextActTitle            = "";
String liveNextActTime             = "";
String liveNextActDate             = "";
String lastLcdLine0                = "";
String lastLcdLine1                = "";
String lcdNoticeLine0              = "";
String lcdNoticeLine1              = "";
String keypadPinHash               = "";
String keypadBuffer                = "";
String keypadPinChangeOldPin       = "";
String keypadPinChangeNewPin       = "";
String pendingPinChangeOldPin      = "";
String pendingPinChangeNewPin      = "";
char lampStartTime[6]              = "${safeLampStartTime}";
char lampEndTime[6]                = "${safeLampEndTime}";
String lastKeypadActionId          = "";
String lastWebModeActionId         = "";
String pendingHwModeActId          = "";
uint32_t hwModeSeq                 = 0;
bool keypadLockEnabled             = false;
bool keypadUnlocked                = false;
bool pendingPinChangeRequest       = false;
int keypadPinChangeStage           = 0;
int pendingPinChangeNotice         = 0;
bool lampControlEnabled            = LAMP_CONTROL_ENABLED;
int keypadAutoLockSec              = 45;
int keypadWrongAttempts            = 0;
unsigned long keypadUnlockUntilMs  = 0;
unsigned long keypadLastDigitMs    = 0;
unsigned long keypadLockoutUntilMs = 0;
volatile int pendingKeypadNotice   = 0;
volatile int pendingWebModeNotice  = 0;
volatile bool pendingSecurityReport = false;
volatile bool pendingHwModeReport  = false;
volatile bool isrBtn1Touched       = false;
volatile bool isrBtn2Touched       = false;
volatile bool isrBtn3Touched       = false;
volatile bool deviceAssigned       = true;
volatile bool espManualMode        = false; // false = AUTOMATIC (Web+EEPROM), true = MANUAL (Dashboard/Button 1 Manual)
volatile bool ringing              = false;
volatile bool relayPulseOn         = false;
volatile bool examRingActive       = false;
volatile int examBeepStep          = 0;
volatile bool wifiLinkUp           = false;
volatile uint8_t wifiSignalLevel   = 0;
volatile bool hwRtcPresent         = false;
volatile bool ntpTimeSynced        = false;
bool wifiStarted                   = false;
bool wifiWasConnected              = false;
bool ntpConfigured                 = false;
bool ntpSyncedLogged               = false;
volatile bool netClockVerified     = false;
volatile bool offlineAutoRing      = true;
volatile bool relayGlobalEnabled   = true;
volatile bool serviceLocked        = false;
volatile bool pendingScheduleSync  = true;
volatile bool pendingLcdRefresh    = false;
volatile bool pendingRtcWrite      = false;
volatile bool pendingSaveLastCmd   = false;
volatile bool pendingSaveManMode   = false;
volatile bool pendingSaveModeAct   = false;
bool wasOfflineMode                = false;
bool nvsVerified                   = false;
bool firstPollAttempted            = false;
bool systemApiWasOnline            = false;
volatile int timezoneOffsetMin     = ${-new Date().getTimezoneOffset()};
volatile int consecutivePollFails  = 0;
double lastSyncedScheduleTs        = 0.0;
unsigned long ringStopAtMs         = 0;
unsigned long lastPollMs           = 0;
unsigned long lastHeartbeatMs      = 0;
unsigned long lastWifiRetryMs      = 0;
volatile unsigned long lastSuccessfulPollMs = 0;
unsigned long lastTlsRefreshMs     = 0;
unsigned long lastOfflineCheckMs   = 0;
unsigned long lastOfflineLogMs     = 0;
unsigned long lastSchedSyncTryMs   = 0;
unsigned long lastPresencePingMs   = 0;
unsigned long lastAckAttemptMs     = 0;
unsigned long lastLcdRefreshMs     = 0;
unsigned long lastBrowseAtMs       = 0;
unsigned long lcdNoticeUntilMs     = 0;
unsigned long lastNvsClockSaveMs   = 0;
unsigned long lastRtcRamSaveMs     = 0;
int activeWifiIdx                  = -1;
int fallbackWifiCursor             = 0;
unsigned long wifiAttemptStartedMs = 0;
unsigned long lastWifiScanAtMs     = 0;
unsigned long lastWifiRoamAtMs     = 0;
bool wifiAsyncScanRunning          = false;
bool wifiScanForReconnect          = false;
bool wifiConnectAttemptPending     = false;
volatile bool wifiReconnectRequested = false;
uint8_t wifiConnectAttempts[8]     = {0};
unsigned long wifiFailedUntilMs[8] = {0};
PendingCloudAction pendingCloud    = {false, false, false, false, 5, "", ""};
Preferences preferences;
HTTPClient pollHttp;      // Dedicated keep-alive HTTPS client for schools/<key>/live.json
HTTPClient deviceHttp;    // Dedicated keep-alive HTTPS client for devices/<chipId>.json
LiquidCrystal_I2C lcd(LCD_I2C_ADDR, 16, 2);

inline void lockState()   { if (sysMutex) xSemaphoreTake(sysMutex, portMAX_DELAY); }
inline void unlockState() { if (sysMutex) xSemaphoreGive(sysMutex); }

void IRAM_ATTR wakeHardwareTaskFromISR() {
  BaseType_t woken = pdFALSE;
  if (hardwareTaskHandle != NULL) {
    vTaskNotifyGiveFromISR(hardwareTaskHandle, &woken);
    if (woken) portYIELD_FROM_ISR();
  }
}
void IRAM_ATTR onBtn1FallISR() { isrBtn1Touched = true; wakeHardwareTaskFromISR(); }
void IRAM_ATTR onBtn2FallISR() { isrBtn2Touched = true; wakeHardwareTaskFromISR(); }
void IRAM_ATTR onBtn3FallISR() { isrBtn3Touched = true; wakeHardwareTaskFromISR(); }

bool isExamProfileStr(const char* prof) {
  if (!prof) return false;
  return (strncasecmp(prof, "Exam", 4) == 0);
}

bool isNetworkOfflineNow() {
  if (!wifiLinkUp || WiFi.status() != WL_CONNECTED) return true;
  if (consecutivePollFails >= OFFLINE_FAIL_THRESHOLD) return true;
  unsigned long nowMs = millis();
  if (lastSuccessfulPollMs == 0 && nowMs > 6500) return true;
  if (lastSuccessfulPollMs > 0 && (nowMs - lastSuccessfulPollMs > 6500)) return true;
  return false;
}

// Instant Wi-Fi state callbacks (0ms offline detection, logs once per drop)
void onWiFiEvent(WiFiEvent_t event) {
  static bool wifiOffLogged = false;
  switch (event) {
    case ARDUINO_EVENT_WIFI_STA_GOT_IP:
      wifiLinkUp = true;
      wifiReconnectRequested = false;
      wifiSignalLevel = 1;
      wifiOffLogged = false;
      pendingLcdRefresh = true;
      Serial.println("[WIFI EVENT] Connected! IP=" + WiFi.localIP().toString());
      break;
    case ARDUINO_EVENT_WIFI_STA_DISCONNECTED:
    case ARDUINO_EVENT_WIFI_STA_LOST_IP:
      wifiLinkUp = false;
      wifiReconnectRequested = true;
      wifiSignalLevel = 0;
      consecutivePollFails = OFFLINE_FAIL_THRESHOLD;
      pendingLcdRefresh = true;
      if (!wifiOffLogged) {
        wifiOffLogged = true;
        Serial.println("[WIFI EVENT] Wi-Fi OFF -> Instant Offline EEPROM Failover ACTIVE!");
      }
      break;
    default:
      break;
  }
}

// Optional DS3231 / DS1307 I2C RTC helpers (no extra library needed; uses Wire SDA=21/SCL=22)
uint8_t bcdToDec(uint8_t val) { return (val / 16 * 10) + (val % 16); }
uint8_t decToBcd(uint8_t val) { return (val / 10 * 16) + (val % 10); }

int64_t civilDaysFromEpoch(int y, int m, int d) {
  y -= m <= 2;
  int era = (y >= 0 ? y : y - 399) / 400;
  unsigned yoe = (unsigned)(y - era * 400);
  unsigned doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
  unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return (int64_t)era * 146097 + (int64_t)doe - 719468;
}

bool probeAndLoadExternalRtc() {
  Wire.beginTransmission(RTC_DS3231_ADDR);
  if (Wire.endTransmission() != 0) {
    hwRtcPresent = false;
    return false;
  }
  hwRtcPresent = true;
  Wire.beginTransmission(RTC_DS3231_ADDR);
  Wire.write(0x00);
  if (Wire.endTransmission() != 0) return false;
  if (Wire.requestFrom((uint8_t)RTC_DS3231_ADDR, (uint8_t)7) < 7) return false;

  int sec  = bcdToDec(Wire.read() & 0x7F);
  int min  = bcdToDec(Wire.read() & 0x7F);
  int hour = bcdToDec(Wire.read() & 0x3F);
  Wire.read(); // day of week
  int mday = bcdToDec(Wire.read() & 0x3F);
  int mon  = bcdToDec(Wire.read() & 0x1F);
  int year = 2000 + bcdToDec(Wire.read());

  if (year < 2024 || mon < 1 || mon > 12 || mday < 1 || mday > 31) return false;
  int64_t days = civilDaysFromEpoch(year, mon, mday);
  time_t localEpoch = (time_t)(days * 86400LL + hour * 3600LL + min * 60LL + sec);
  time_t utcEpoch = localEpoch - ((time_t)timezoneOffsetMin * 60L);
  if (utcEpoch >= 1700000000L) {
    struct timeval tv = { .tv_sec = utcEpoch, .tv_usec = 0 };
    settimeofday(&tv, NULL);
    ntpTimeSynced = true;
    Serial.println("[HW RTC] DS3231/DS1307 clock loaded cleanly offline!");
    return true;
  }
  return false;
}

void writeTimeToExternalRtc(time_t utcEpoch) {
  if (!hwRtcPresent || utcEpoch < 1700000000L) return;
  time_t localEpoch = utcEpoch + ((time_t)timezoneOffsetMin * 60L);
  struct tm t;
  gmtime_r(&localEpoch, &t);
  Wire.beginTransmission(RTC_DS3231_ADDR);
  Wire.write(0x00);
  Wire.write(decToBcd((uint8_t)t.tm_sec));
  Wire.write(decToBcd((uint8_t)t.tm_min));
  Wire.write(decToBcd((uint8_t)t.tm_hour));
  Wire.write(decToBcd((uint8_t)(t.tm_wday + 1)));
  Wire.write(decToBcd((uint8_t)t.tm_mday));
  Wire.write(decToBcd((uint8_t)(t.tm_mon + 1)));
  Wire.write(decToBcd((uint8_t)((t.tm_year + 1900) - 2000)));
  Wire.endTransmission();
}

void applyTimezoneEnv() {
  long offSec = (long)timezoneOffsetMin * 60L;
  int absMin = abs(timezoneOffsetMin);
  int hh = absMin / 60;
  int mm = absMin % 60;
  char tzStr[20];
  // POSIX TZ sign is inverted: UTC+2 -> "UTC-2:00"
  snprintf(tzStr, sizeof(tzStr), "UTC%c%d:%02d", (offSec >= 0 ? '-' : '+'), hh, mm);
  setenv("TZ", tzStr, 1);
  tzset();
}

// Core 0 ONLY (NVS Flash writes stay strictly off Core 1)
void saveNvsClockCheckpoint(time_t nowEpoch) {
  if (nowEpoch < 1700000000L) return;
  preferences.putLong64("lastEpoch", (int64_t)nowEpoch);
  lastNvsClockSaveMs = millis();
}

void restoreClockOfflineFallback() {
  applyTimezoneEnv();
  netClockVerified = false;
  if (probeAndLoadExternalRtc()) {
    ntpTimeSynced = true;
    return;
  }
  if (rtcClockMagic == 0xBC202601UL && rtcLastEpoch >= 1700000000L) {
    struct timeval tv = { .tv_sec = rtcLastEpoch, .tv_usec = 0 };
    settimeofday(&tv, NULL);
    Serial.println("[RTC RAM] Provisional clock restored (will sync exact time online).");
    return;
  }
  int64_t savedEp = preferences.getLong64("lastEpoch", 0);
  if (savedEp >= 1700000000LL) {
    struct timeval tv = { .tv_sec = (time_t)savedEp, .tv_usec = 0 };
    settimeofday(&tv, NULL);
    Serial.println("[NVS CLOCK] Provisional clock restored offline (will auto-correct online).");
  }
}

String getEsp32ChipId() {
  uint64_t mac = ESP.getEfuseMac();
  char buf[13];
  snprintf(buf, sizeof(buf), "%012llx", (unsigned long long)(mac & 0xFFFFFFFFFFFFULL));
  return String(buf);
}

String normalizeSchoolKey(const String& name) {
  String key = "";
  bool lastUnderscore = true;
  for (size_t i = 0; i < name.length(); i++) {
    char c = name.charAt(i);
    if (isAlphaNumeric(c)) {
      key += (char)toupper(c);
      lastUnderscore = false;
    } else if (!lastUnderscore) {
      key += '_';
      lastUnderscore = true;
    }
  }
  if (key.endsWith("_")) key.remove(key.length() - 1);
  return key;
}

bool isValidRelayPin(int pin) {
  if (pin < 0 || pin > 39) return false;
  if (pin >= 6 && pin <= 11) return false;
  if (pin >= 34 && pin <= 39) return false;
  if (pin == 1 || pin == 3) return false;
  if (pin == 20 || pin == 24) return false;
  if (pin == BTN1_MANUAL_PIN || pin == BTN2_UP_PIN || pin == BTN3_DOWN_PIN) return false;
  if (pin == LED_GREEN_PIN || pin == LED_RED_PIN) return false;
  if (pin == LCD_SDA_PIN || pin == LCD_SCL_PIN) return false;
  if (KEYPAD_ENABLED) {
    for (int i = 0; i < 4; i++) {
      if (pin == KEYPAD_ROW_PINS[i] || pin == KEYPAD_COL_PINS[i]) return false;
    }
  }
  return true;
}

String padLcdLine(String text) {
  if (text.length() > 16) text = text.substring(0, 16);
  while (text.length() < 16) text += ' ';
  return text;
}

// Core 1 ONLY
void writeLcdLines(const String& l0, const String& l1) {
  String p0 = l0;
  if (p0.length() > 15) p0 = p0.substring(0, 15);
  while (p0.length() < 15) p0 += ' ';
  String p1 = padLcdLine(l1);
  bool systemOnline = lastSuccessfulPollMs > 0 && !isNetworkOfflineNow();
  int wifiIconLevel = systemOnline
    ? (wifiSignalLevel < 1 ? 1 : (wifiSignalLevel > 4 ? 4 : wifiSignalLevel))
    : 0;
  static int lastWifiIconLevel = -1;
  static bool wifiIconWritten = false;
  if (p0 != lastLcdLine0) {
    lcd.setCursor(0, 0);
    lcd.print(p0);
    lastLcdLine0 = p0;
  }
  if (!wifiIconWritten || wifiIconLevel != lastWifiIconLevel) {
    lcd.setCursor(15, 0);
    lcd.write((uint8_t)wifiIconLevel);
    lastWifiIconLevel = wifiIconLevel;
    wifiIconWritten = true;
  }
  if (p1 != lastLcdLine1) {
    lcd.setCursor(0, 1);
    lcd.print(p1);
    lastLcdLine1 = p1;
  }
}

// Core 1 ONLY
void showLcdNotice(const String& l0, const String& l1, unsigned long durationMs = 1800) {
  lcdNoticeLine0 = l0;
  lcdNoticeLine1 = l1;
  lcdNoticeUntilMs = millis() + durationMs;
  writeLcdLines(l0, l1);
}

// Core 1 ONLY
void updateStatusLeds() {
  bool wifiConnected = wifiLinkUp && WiFi.status() == WL_CONNECTED;
  lockState();
  bool svcLockedNow = serviceLocked;
  unlockState();
  digitalWrite(LED_RED_PIN, wifiConnected ? HIGH : LOW);
  digitalWrite(LED_GREEN_PIN, (!svcLockedNow && ringing) ? HIGH : LOW);
}

// Checks ALL NVS/Preferences activities (prefers active profile, falls back to any active slot so Studying/Exam never hides a running activity)
void findCurrentAndNextSlotSnapshot(time_t nowEpoch, const char* dateBuf, const char* hmBuf, int wday,
                                    const char* activeProf,
                                    OfflineBellSlot* outCurSlot, bool* outHasCur,
                                    OfflineBellSlot* outNextSlot, bool* outHasNext,
                                    int* outTotalSlots) {
  bool activeIsExam = isExamProfileStr(activeProf);
  lockState();
  *outTotalSlots = offlineSlotCount;
  int bestProfCurIdx = -1;
  int bestAnyCurIdx  = -1;

  for (int i = 0; i < offlineSlotCount; i++) {
    const OfflineBellSlot& s = offlineSlots[i];
    if (!s.enabled) continue;

    bool isCur = false;
    if (isExamProfileStr(s.profile)) {
      time_t startAt = scheduleDateTimeEpoch(
        strlen(s.examStartDate) == 10 ? s.examStartDate : s.examDate, s.time);
      time_t endAt = scheduleDateTimeEpoch(
        strlen(s.examEndDate) == 10 ? s.examEndDate : s.examDate,
        strlen(s.endTime) == 5 ? s.endTime : s.time);
      isCur = startAt > 0 && endAt > startAt && nowEpoch >= startAt && nowEpoch <= endAt;
    } else {
      bool overnight = strlen(s.endTime) == 5 && strcmp(s.endTime, s.time) < 0;
      bool dayMatches = false;
      if (overnight && strcmp(hmBuf, s.endTime) < 0) {
        int previousWday = (wday + 6) % 7;
        dayMatches = (s.dayMask & (1 << previousWday)) != 0;
      } else {
        dayMatches = (s.dayMask & (1 << wday)) != 0;
      }
      if (!dayMatches) continue;
      if (strlen(s.endTime) == 5 && strcmp(s.endTime, s.time) > 0) {
        isCur = (strcmp(hmBuf, s.time) >= 0 && strcmp(hmBuf, s.endTime) < 0);
      } else if (strlen(s.endTime) == 5 && strcmp(s.endTime, s.time) < 0) {
        isCur = (strcmp(hmBuf, s.time) >= 0 || strcmp(hmBuf, s.endTime) < 0);
      } else {
        isCur = (strcmp(hmBuf, s.time) == 0);
      }
    }

    if (isCur) {
      if (isExamProfileStr(s.profile) == activeIsExam) {
        if (bestProfCurIdx < 0 || strcmp(s.time, offlineSlots[bestProfCurIdx].time) >= 0) {
          bestProfCurIdx = i;
        }
      }
      if (bestAnyCurIdx < 0 || strcmp(s.time, offlineSlots[bestAnyCurIdx].time) >= 0) {
        bestAnyCurIdx = i;
      }
    }
  }

  int chosenCur = (bestProfCurIdx >= 0) ? bestProfCurIdx : bestAnyCurIdx;
  *outHasCur = (chosenCur >= 0);
  if (chosenCur >= 0) *outCurSlot = offlineSlots[chosenCur];

  // Look ahead today + next 7 days for NEXT upcoming activity
  int chosenNext = -1;
  for (int dayOffset = 0; dayOffset < 7 && chosenNext < 0; dayOffset++) {
    time_t candEpoch = nowEpoch + ((time_t)dayOffset * 86400L);
    struct tm ct;
    localtime_r(&candEpoch, &ct);
    char candDate[11];
    snprintf(candDate, sizeof(candDate), "%04d-%02d-%02d", ct.tm_year + 1900, ct.tm_mon + 1, ct.tm_mday);

    int bestProfNxt = -1;
    int bestAnyNxt  = -1;
    for (int i = 0; i < offlineSlotCount; i++) {
      const OfflineBellSlot& s = offlineSlots[i];
      if (!s.enabled || strlen(s.time) != 5) continue;
      bool dayOk = isExamProfileStr(s.profile)
        ? (strlen(s.examStartDate) == 10
            ? strcmp(s.examStartDate, candDate) == 0
            : strcmp(s.examDate, candDate) == 0)
        : ((s.dayMask & (1 << ct.tm_wday)) != 0);
      if (!dayOk) continue;
      if (dayOffset == 0 && strcmp(s.time, hmBuf) <= 0) continue;

      if (isExamProfileStr(s.profile) == activeIsExam) {
        if (bestProfNxt < 0 || strcmp(s.time, offlineSlots[bestProfNxt].time) < 0) {
          bestProfNxt = i;
        }
      }
      if (bestAnyNxt < 0 || strcmp(s.time, offlineSlots[bestAnyNxt].time) < 0) {
        bestAnyNxt = i;
      }
    }
    chosenNext = (bestProfNxt >= 0) ? bestProfNxt : bestAnyNxt;
  }

  *outHasNext = (chosenNext >= 0);
  if (chosenNext >= 0) *outNextSlot = offlineSlots[chosenNext];
  unlockState();
}

// Non-blocking marquee keeping fixed prefix (e.g. "16:21 " or "NEX ") while scrolling long titles smoothly
String fitOrScrollAfterPrefix(const String& prefix, const String& title, unsigned long nowMs, bool resetScroll = false) {
  static String prevSource = "";
  static int scrollOffset = 0;
  static unsigned long lastStepMs = 0;

  int winLen = 16 - (int)prefix.length();
  if (winLen < 1) return prefix;

  if (resetScroll || (int)title.length() <= winLen) {
    if (resetScroll) {
      prevSource = "";
      scrollOffset = 0;
      lastStepMs = nowMs;
    }
    return prefix + title;
  }

  String key = prefix + "|" + title;
  if (key != prevSource) {
    prevSource = key;
    scrollOffset = 0;
    lastStepMs = nowMs;
  }

  String padded = title + "   ";
  int totalLen = padded.length();
  if (nowMs - lastStepMs >= 350UL) {
    lastStepMs = nowMs;
    scrollOffset = (scrollOffset + 1) % totalLen;
  }

  String out = prefix;
  for (int i = 0; i < winLen; i++) {
    out += padded.charAt((scrollOffset + i) % totalLen);
  }
  return out;
}

bool isTimeInWindow(const char* hmBuf, const String& startStr, const String& endStr) {
  if (startStr.length() != 5) return false;
  if (endStr.length() != 5 || endStr == startStr) {
    return (strcmp(hmBuf, startStr.c_str()) == 0);
  }
  if (endStr > startStr) {
    return (strcmp(hmBuf, startStr.c_str()) >= 0 && strcmp(hmBuf, endStr.c_str()) < 0);
  }
  return (strcmp(hmBuf, startStr.c_str()) >= 0 || strcmp(hmBuf, endStr.c_str()) < 0);
}

// Core 1 ONLY — Classic V2.25 LCD Layout:
// Row 0: "HH:MM:SS DAY AU" (or !AU when offline), with system/Wi-Fi status icon at the far right
// Row 1: Current activity name | NEX <Next Activity> | No Activity
void updateLcd(bool force = false) {
  unsigned long nowMs = millis();
  if (!force && (nowMs - lastLcdRefreshMs < 200)) return;
  lastLcdRefreshMs = nowMs;

  lockState();
  int totalSlots = offlineSlotCount;
  if (totalSlots <= 0) {
    selectedSlotIdx = 0;
  } else {
    if (selectedSlotIdx < 0) selectedSlotIdx = totalSlots - 1;
    if (selectedSlotIdx >= totalSlots) selectedSlotIdx = 0;
  }
  int curSelIdx = selectedSlotIdx;
  OfflineBellSlot selCopy;
  if (totalSlots > 0) selCopy = offlineSlots[curSelIdx];
  String bellTitle   = currentBellTitle;
  String activeProf  = cachedActiveProfile;
  String liveCurTit  = liveCurrentActTitle;
  String liveCurSt   = liveCurrentActStart;
  String liveCurEnd  = liveCurrentActEnd;
  String liveNxtTit  = liveNextActTitle;
  String liveNxtTime = liveNextActTime;
  String liveNxtDate = liveNextActDate;
  bool isMan = espManualMode;
  unlockState();

  String bufSnap = "";
  bool svcLockedSnap = false;
  int pinChangeStageSnap = 0;
  lockState();
  bufSnap = keypadBuffer;
  svcLockedSnap = serviceLocked;
  pinChangeStageSnap = keypadPinChangeStage;
  unlockState();

  static const char* DAY_SHORT[7] = {"SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"};
  time_t nowEpoch = time(nullptr);
  bool hasClock = (nowEpoch >= 1700000000L);
  bool netOff = isNetworkOfflineNow();
  String modeTag = isMan ? "MN" : "AU";
  char sepChar = netOff ? '!' : ' ';

  char dateBuf[11] = "";
  char hmBuf[6] = "";
  char hmsBuf[9] = "";
  String line0 = "";
  String line1 = "";
  int wday = 0;

  if (hasClock) {
    struct tm t;
    localtime_r(&nowEpoch, &t);
    wday = t.tm_wday;
    snprintf(dateBuf, sizeof(dateBuf), "%04d-%02d-%02d", t.tm_year + 1900, t.tm_mon + 1, t.tm_mday);
    snprintf(hmBuf, sizeof(hmBuf), "%02d:%02d", t.tm_hour, t.tm_min);
    snprintf(hmsBuf, sizeof(hmsBuf), "%02d:%02d:%02d", t.tm_hour, t.tm_min, t.tm_sec);
    char l0Buf[17];
    snprintf(l0Buf, sizeof(l0Buf), "%s %s%c%s", hmsBuf, DAY_SHORT[wday], sepChar, modeTag.c_str());
    line0 = String(l0Buf);
  } else {
    line0 = "SYNC CLK ---" + String(sepChar) + modeTag;
  }

  if (svcLockedSnap) {
    fitOrScrollAfterPrefix("", "", nowMs, true);
    String lockL0 = hasClock ? (String(hmsBuf) + "  LOCKED") : String("===  LOCKED  ===");
    writeLcdLines(lockL0, "SYSTEM LOCKED!  ");
    return;
  }

  if (pinChangeStageSnap > 0) {
    fitOrScrollAfterPrefix("", "", nowMs, true);
    if (pinChangeStageSnap == 4) {
      writeLcdLines("SAVING NEW PIN", "Please wait...");
    } else {
      String prompt = pinChangeStageSnap == 1
        ? String("CURRENT PIN")
        : pinChangeStageSnap == 2 ? String("NEW PIN") : String("CONFIRM NEW PIN");
      String stars = "";
      for (size_t i = 0; i < bufSnap.length(); i++) stars += '*';
      writeLcdLines(prompt, "PIN:" + stars + " #=OK *=DEL");
    }
    return;
  }

  if (bufSnap.length() > 0) {
    fitOrScrollAfterPrefix("", "", nowMs, true);
    String stars = "";
    for (size_t i = 0; i < bufSnap.length(); i++) stars += '*';
    writeLcdLines("ENTER KEYPAD PIN", "PIN:" + stars + " #=OK *=DEL");
    return;
  }

  if (!ringing && lcdNoticeUntilMs > 0 && (int32_t)(nowMs - lcdNoticeUntilMs) < 0) {
    fitOrScrollAfterPrefix("", "", nowMs, true);
    writeLcdLines(lcdNoticeLine0, lcdNoticeLine1);
    return;
  }

  if (ringing) {
    if (examRingActive) {
      line0 = (hasClock ? String(hmsBuf) : String("EXAM    ")) + " EXM " + String(examBeepStep) + "/3";
    }
    line1 = fitOrScrollAfterPrefix("RING:", (bellTitle.length() > 0 ? bellTitle : String("School Bell")), nowMs, false);
    writeLcdLines(line0, line1);
    return;
  }

  bool browsing = (totalSlots > 0) && (lastBrowseAtMs > 0) && (nowMs - lastBrowseAtMs < 8000UL);
  if (browsing) {
    fitOrScrollAfterPrefix("", "", nowMs, true);
    String profTag = isExamProfileStr(selCopy.profile) ? "EXM" : "STD";
    char hdr[17];
    snprintf(hdr, sizeof(hdr), "SEL %02d/%02d [%s]", curSelIdx + 1, totalSlots, profTag.c_str());
    line0 = String(hdr);
    line1 = (selCopy.enabled ? String("") : String("*")) + String(selCopy.time) + " " + String(selCopy.title);
    writeLcdLines(line0, line1);
    return;
  }

  if (isMan) {
    fitOrScrollAfterPrefix("", "", nowMs, true);
    line1 = "MANUAL: Press B1";
  } else if (!hasClock) {
    fitOrScrollAfterPrefix("", "", nowMs, true);
    line1 = "Waiting for Time";
  } else {
    OfflineBellSlot curSlot;
    OfflineBellSlot nxtSlot;
    bool hasCur = false;
    bool hasNxt = false;
    int dummyTotal = 0;
    if (totalSlots > 0) {
      findCurrentAndNextSlotSnapshot(nowEpoch, dateBuf, hmBuf, wday, activeProf.c_str(),
                                     &curSlot, &hasCur, &nxtSlot, &hasNxt, &dummyTotal);
    }

    bool liveCurValid = !netOff && liveCurTit.length() > 0 &&
                        (liveCurSt.length() != 5 || isTimeInWindow(hmBuf, liveCurSt, liveCurEnd));
    bool liveNxtValid = !netOff && liveNxtTit.length() > 0 &&
                        (liveNxtDate.length() != 10 || liveNxtDate > String(dateBuf) ||
                         (liveNxtDate == String(dateBuf) && liveNxtTime > String(hmBuf)));

    String diagLine1 = "";
    if (hasCur) {
      line1 = fitOrScrollAfterPrefix("", String(curSlot.title), nowMs, false);
      diagLine1 = String(hmBuf) + " " + String(curSlot.title);
    } else if (liveCurValid) {
      line1 = fitOrScrollAfterPrefix("", liveCurTit, nowMs, false);
      diagLine1 = String(hmBuf) + " " + liveCurTit;
    } else if (hasNxt) {
      line1 = fitOrScrollAfterPrefix("NEX ", String(nxtSlot.title), nowMs, false);
      diagLine1 = "NEX " + String(nxtSlot.title);
    } else if (liveNxtValid) {
      line1 = fitOrScrollAfterPrefix("NEX ", liveNxtTit, nowMs, false);
      diagLine1 = "NEX " + liveNxtTit;
    } else {
      fitOrScrollAfterPrefix("", "", nowMs, true);
      line1 = totalSlots == 0 ? "No Schedule" : "No Activity";
      diagLine1 = line1;
    }

    static String lastDiagRaw = "";
    static unsigned long lastDiagMs = 0;
    if (diagLine1 != lastDiagRaw || (nowMs - lastDiagMs >= 20000UL)) {
      lastDiagRaw = diagLine1;
      lastDiagMs = nowMs;
      Serial.println("[LCD] " + String(hmBuf) + " (" + String(DAY_SHORT[wday]) + ") | NetClk=" +
                     String(netClockVerified ? "OK" : "EST") + " | Prof=" + activeProf +
                     " | Slots=" + String(totalSlots) +
                     " | EepCur=" + (hasCur ? String(curSlot.title) : String("none")) +
                     " | LiveCur=" + (liveCurValid ? liveCurTit : String("none")) +
                     " | Nxt=" + (hasNxt ? String(nxtSlot.title) : (liveNxtValid ? liveNxtTit : String("none"))) +
                     " -> " + diagLine1);
    }
  }

  writeLcdLines(line0, line1);
}

// Native 4x4 Matrix Keypad (zero third-party library required, safe hi-Z idle rows)
void initializeHardwareKeypad() {
  if (!KEYPAD_ENABLED) return;
  for (int r = 0; r < 4; r++) {
    pinMode(KEYPAD_ROW_PINS[r], INPUT_PULLUP);
  }
  for (int c = 0; c < 4; c++) {
    pinMode(KEYPAD_COL_PINS[c], INPUT_PULLUP);
  }
}

char scanKeypadRawChar() {
  if (!KEYPAD_ENABLED) return '\\0';
  char detected = '\\0';
  for (int r = 0; r < 4; r++) {
    pinMode(KEYPAD_ROW_PINS[r], OUTPUT);
    digitalWrite(KEYPAD_ROW_PINS[r], LOW);
    delayMicroseconds(12);
    for (int c = 0; c < 4; c++) {
      if (digitalRead(KEYPAD_COL_PINS[c]) == LOW) {
        detected = KEYPAD_MAP[r][c];
        break;
      }
    }
    pinMode(KEYPAD_ROW_PINS[r], INPUT_PULLUP);
    if (detected != '\\0') break;
  }
  return detected;
}

String computeSha256Hex(const String& input) {
  byte hashOut[32];
  mbedtls_md_context_t ctx;
  mbedtls_md_init(&ctx);
  mbedtls_md_setup(&ctx, mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), 0);
  mbedtls_md_starts(&ctx);
  mbedtls_md_update(&ctx, (const unsigned char*)input.c_str(), input.length());
  mbedtls_md_finish(&ctx, hashOut);
  mbedtls_md_free(&ctx);
  char hexBuf[65];
  for (int i = 0; i < 32; i++) {
    snprintf(hexBuf + (i * 2), 3, "%02x", hashOut[i]);
  }
  hexBuf[64] = '\\0';
  return String(hexBuf);
}

bool verifyKeypadPinHash(const String& typedPin, const String& expectedHash, const String& schoolKey) {
  if (expectedHash.length() != 64 || schoolKey.length() < 2) return false;
  String actual = computeSha256Hex(typedPin + ":" + schoolKey);
  if (actual.length() != 64) return false;
  uint8_t diff = 0;
  for (int i = 0; i < 64; i++) {
    diff |= (uint8_t)(actual.charAt(i) ^ expectedHash.charAt(i));
  }
  return diff == 0;
}

bool isHardwareLockActiveNow() {
  if (!KEYPAD_ENABLED) return false;
  lockState();
  bool active = keypadLockEnabled && (keypadPinHash.length() == 64);
  unlockState();
  return active;
}

bool isHardwareActionUnlockedNow() {
  if (!isHardwareLockActiveNow()) return true;
  lockState();
  bool unlocked = keypadUnlocked;
  unlockState();
  return unlocked;
}

void browseSavedActivity(bool moveUp, const char* source, unsigned long nowMs) {
  lockState();
  bool svcLockedNow = serviceLocked;
  int cnt = offlineSlotCount;
  String title = "";
  if (!svcLockedNow && cnt > 0) {
    if (moveUp) {
      selectedSlotIdx--;
      if (selectedSlotIdx < 0) selectedSlotIdx = cnt - 1;
    } else {
      selectedSlotIdx++;
      if (selectedSlotIdx >= cnt) selectedSlotIdx = 0;
    }
    title = String(offlineSlots[selectedSlotIdx].title);
  }
  int sel = selectedSlotIdx;
  unlockState();

  if (svcLockedNow) {
    Serial.println(String("[BILLING LOCK] ") + source + " blocked: SYSTEM LOCKED.");
    updateLcd(true);
  } else if (cnt > 0) {
    lastBrowseAtMs = nowMs;
    lcdNoticeUntilMs = 0;
    Serial.println(String("[") + source + "] Slot " + String(sel + 1) + "/" +
                   String(cnt) + ": " + title);
    updateLcd(true);
  } else {
    Serial.println(String("[") + source + "] No saved activities to browse.");
    showLcdNotice("NO ACTIVITIES", "Schedule is empty", 1600);
  }
}

// Core 1 ONLY — polls 4x4 Matrix Keypad non-blockingly and manages Auto-Lock
void pollHardwareKeypad() {
  if (!KEYPAD_ENABLED) return;
  unsigned long nowMs = millis();

  lockState();
  bool svcLockedPre = serviceLocked;
  if (svcLockedPre) {
    keypadBuffer = "";
    keypadUnlocked = false;
    keypadUnlockUntilMs = 0;
    keypadPinChangeStage = 0;
    keypadPinChangeOldPin = "";
    keypadPinChangeNewPin = "";
    pendingKeypadNotice = 0;
  }
  unlockState();

  static char lastRawKey = '\\0';
  static char stableKey = '\\0';
  static unsigned long keyDebounceMs = 0;
  char raw = scanKeypadRawChar();
  if (raw != lastRawKey) {
    lastRawKey = raw;
    keyDebounceMs = nowMs;
  }

  if (svcLockedPre) {
    if ((nowMs - keyDebounceMs) >= 35 && raw != stableKey) {
      stableKey = raw;
      if (stableKey != '\\0') {
        Serial.println("[BILLING LOCK] Keypad blocked: SYSTEM LOCKED.");
        updateLcd(true);
      }
    }
    return;
  }

  bool expiredLock = false;
  int remoteNotice = 0;
  int webModeNote = 0;
  int pinChangeNote = 0;
  int autoSecSnap = 45;
  lockState();
  if (keypadUnlocked && keypadUnlockUntilMs > 0 && (int32_t)(nowMs - keypadUnlockUntilMs) >= 0) {
    keypadUnlocked = false;
    keypadUnlockUntilMs = 0;
    expiredLock = true;
    pendingSecurityReport = true;
  }
  if (pendingKeypadNotice != 0) {
    remoteNotice = pendingKeypadNotice;
    pendingKeypadNotice = 0;
    autoSecSnap = keypadAutoLockSec;
  }
  if (pendingWebModeNotice != 0) {
    webModeNote = pendingWebModeNotice;
    pendingWebModeNotice = 0;
  }
  if (pendingPinChangeNotice != 0) {
    pinChangeNote = pendingPinChangeNotice;
    pendingPinChangeNotice = 0;
  }
  if (keypadBuffer.length() > 0 && keypadLastDigitMs > 0 && (nowMs - keypadLastDigitMs >= 15000UL)) {
    keypadBuffer = "";
    pendingLcdRefresh = true;
  }
  unlockState();

  if (expiredLock) {
    Serial.println("[KEYPAD] Session auto-locked (hardware protected).");
    showLcdNotice("SYSTEM AUTO-LOCK", "PIN Required Now", 1800);
  } else if (remoteNotice == 1) {
    Serial.println("[WEB UNLOCK] Physical Button 1 enabled for " + String(autoSecSnap) + "s.");
    showLcdNotice("WEB UNLOCKED!", "B1 Ready (" + String(autoSecSnap) + "s)", 2000);
  } else if (remoteNotice == 2) {
    Serial.println("[WEB LOCK] Physical Button 1 locked remotely.");
    showLcdNotice("WEB LOCKED!", "PIN Required", 1800);
  } else if (webModeNote == 1) {
    showLcdNotice("WEB: MANUAL MODE", "B1/Web Manual OK", 1800);
  } else if (webModeNote == 2) {
    showLcdNotice("WEB: AUTO MODE", "Schedules Active", 1800);
  } else if (pinChangeNote == 1) {
    Serial.println("[KEYPAD] PIN change completed and synced.");
    showLcdNotice("PIN UPDATED", "New PIN saved", 2200);
  } else if (pinChangeNote == 2) {
    Serial.println("[KEYPAD] PIN change failed; server did not accept the update.");
    showLcdNotice("PIN CHANGE FAIL", "Check WiFi/HTTPS", 2400);
  } else if (pinChangeNote == 3) {
    Serial.println("[KEYPAD] PIN changes require an HTTPS backend.");
    showLcdNotice("HTTPS REQUIRED", "Use secure server", 2400);
  } else if (pinChangeNote == 4) {
    Serial.println("[KEYPAD] Server PIN updated, but NVS cache verification failed.");
    showLcdNotice("SERVER UPDATED", "FLASH SAVE FAILED", 2600);
  }

  if ((nowMs - keyDebounceMs) < 35) return;
  if (raw == stableKey) return;
  stableKey = raw;
  if (stableKey == '\\0') return;
  Serial.println("[KEYPAD] Key pressed: " + String(stableKey));

  lockState();
  bool svcLockedSnap = serviceLocked;
  if (svcLockedSnap) keypadBuffer = "";
  bool lockOn = keypadLockEnabled && (keypadPinHash.length() == 64);
  bool pinConfigured = keypadPinHash.length() == 64;
  String hashSnap = keypadPinHash;
  String keySnap = activeSchoolKey;
  int autoSec = keypadAutoLockSec;
  bool wasUnlocked = keypadUnlocked;
  unsigned long lockoutEnd = keypadLockoutUntilMs;
  int pinChangeStageSnap = keypadPinChangeStage;
  bool keypadBufferHasDigits = keypadBuffer.length() > 0;
  unlockState();

  if (svcLockedSnap) {
    updateLcd(true);
    return;
  }

  if (stableKey == 'B' || stableKey == 'C') {
    browseSavedActivity(stableKey == 'B', stableKey == 'B' ? "KEYPAD B - UP" : "KEYPAD C - DOWN", nowMs);
    return;
  }

  if (!lockOn && pinChangeStageSnap == 0 && stableKey != 'A') {
    if (stableKey == '#' || (stableKey >= '0' && stableKey <= '9')) {
      showLcdNotice("KEYPAD LOCK OFF", "Set PIN+Lock Web", 1600);
    }
    return;
  }

  if (lockoutEnd > 0 && (int32_t)(nowMs - lockoutEnd) < 0) {
    unsigned long remSec = (lockoutEnd - nowMs + 999UL) / 1000UL;
    showLcdNotice("KEYPAD COOLDOWN", "Wait " + String(remSec) + "s...", 1500);
    return;
  }

  if (pinChangeStageSnap == 4) return;

  if (stableKey == 'A' && pinChangeStageSnap == 0) {
    if (!pinConfigured) {
      showLcdNotice("PIN NOT SET", "Set PIN from Web", 1800);
      return;
    }
    lockState();
    keypadPinChangeStage = 1;
    keypadPinChangeOldPin = "";
    keypadPinChangeNewPin = "";
    keypadBuffer = "";
    keypadLastDigitMs = nowMs;
    unlockState();
    Serial.println("[KEYPAD] PIN change started; enter current PIN, then press A or #. Press * to cancel.");
    updateLcd(true);
    return;
  }

  if (stableKey == 'A' && pinChangeStageSnap > 0 && !keypadBufferHasDigits) {
    showLcdNotice("ENTER PIN FIRST", "Type PIN + A/#", 1500);
    return;
  }

  if (stableKey >= '0' && stableKey <= '9') {
    lockState();
    if (keypadBuffer.length() < 8) {
      keypadBuffer += stableKey;
    }
    keypadLastDigitMs = nowMs;
    unlockState();
    updateLcd(true);
    return;
  }

  if (stableKey == '*') {
    if (pinChangeStageSnap > 0) {
      bool cancelled = false;
      lockState();
      if (keypadBuffer.length() > 0) {
        keypadBuffer.remove(keypadBuffer.length() - 1);
        keypadLastDigitMs = nowMs;
      } else {
        keypadPinChangeStage = 0;
        keypadPinChangeOldPin = "";
        keypadPinChangeNewPin = "";
        cancelled = true;
      }
      unlockState();
      if (cancelled) {
        Serial.println("[KEYPAD] PIN change cancelled.");
        showLcdNotice("PIN CHANGE", "Cancelled", 1500);
      } else {
        updateLcd(true);
      }
      return;
    }

    bool didBackspace = false;
    bool didRelock = false;
    lockState();
    if (keypadBuffer.length() > 0) {
      keypadBuffer.remove(keypadBuffer.length() - 1);
      keypadLastDigitMs = nowMs;
      didBackspace = true;
    } else if (wasUnlocked) {
      keypadUnlocked = false;
      keypadUnlockUntilMs = 0;
      pendingSecurityReport = true;
      didRelock = true;
    }
    unlockState();
    if (didRelock) {
      Serial.println("[KEYPAD] System re-locked manually via * key.");
      showLcdNotice("SYSTEM LOCKED!", "PIN Required", 1600);
    } else if (didBackspace) {
      updateLcd(true);
    }
    return;
  }

  if (stableKey == '#' || (stableKey == 'A' && pinChangeStageSnap > 0)) {
    String typed = "";
    lockState();
    typed = keypadBuffer;
    keypadBuffer = "";
    unlockState();

    if (pinChangeStageSnap > 0 && pinChangeStageSnap < 4) {
      if (typed.length() < 4) {
        showLcdNotice(
          "MIN 4 DIGITS!",
          pinChangeStageSnap > 0 ? "Enter PIN + A/#" : "Enter PIN + #",
          1500
        );
        return;
      }
      if (pinChangeStageSnap == 1) {
        if (verifyKeypadPinHash(typed, hashSnap, keySnap)) {
          lockState();
          keypadPinChangeOldPin = typed;
          keypadPinChangeStage = 2;
          keypadWrongAttempts = 0;
          keypadLockoutUntilMs = 0;
          keypadLastDigitMs = 0;
          unlockState();
          Serial.println("[KEYPAD] Current PIN verified; enter new PIN, then press A or #.");
          updateLcd(true);
        } else {
          bool trippedCooldown = false;
          lockState();
          keypadWrongAttempts++;
          if (keypadWrongAttempts >= 5) {
            keypadLockoutUntilMs = nowMs + 30000UL;
            keypadWrongAttempts = 0;
            trippedCooldown = true;
          }
          keypadPinChangeStage = 0;
          keypadPinChangeOldPin = "";
          keypadPinChangeNewPin = "";
          unlockState();
          Serial.println("[KEYPAD] Current PIN was incorrect.");
          showLcdNotice(
            trippedCooldown ? "TOO MANY TRIES" : "WRONG PASSWORD!",
            trippedCooldown ? "Wait 30s Lockout" : "Change cancelled",
            2200
          );
        }
      } else if (pinChangeStageSnap == 2) {
        lockState();
        keypadPinChangeNewPin = typed;
        keypadPinChangeStage = 3;
        keypadLastDigitMs = 0;
        unlockState();
        Serial.println("[KEYPAD] New PIN entered; confirm with A or #.");
        updateLcd(true);
      } else {
        String proposedPin = "";
        lockState();
        proposedPin = keypadPinChangeNewPin;
        if (typed == proposedPin && !pendingPinChangeRequest) {
          pendingPinChangeOldPin = keypadPinChangeOldPin;
          pendingPinChangeNewPin = proposedPin;
          pendingPinChangeRequest = true;
          keypadPinChangeStage = 4;
          keypadPinChangeOldPin = "";
          keypadPinChangeNewPin = "";
          keypadLastDigitMs = 0;
        } else if (typed != proposedPin) {
          keypadPinChangeNewPin = "";
          keypadPinChangeStage = 2;
        }
        bool requestBusy = pendingPinChangeRequest && keypadPinChangeStage != 4;
        unlockState();
        if (requestBusy) {
          showLcdNotice("PIN CHANGE BUSY", "Try again later", 1800);
        } else if (typed != proposedPin) {
          Serial.println("[KEYPAD] New PIN confirmation did not match.");
          showLcdNotice("PINS DIFFER", "Enter new PIN again", 1800);
        } else {
          Serial.println("[KEYPAD] PIN change queued for secure server update.");
          updateLcd(true);
        }
      }
      return;
    }

    if (typed.length() < 4) {
      showLcdNotice("MIN 4 DIGITS!", "Enter PIN + #", 1500);
      return;
    }

    if (verifyKeypadPinHash(typed, hashSnap, keySnap)) {
      lockState();
      keypadUnlocked = true;
      keypadWrongAttempts = 0;
      keypadLockoutUntilMs = 0;
      keypadUnlockUntilMs = nowMs + ((unsigned long)autoSec * 1000UL);
      pendingSecurityReport = true;
      unlockState();
      Serial.println("[KEYPAD] Unlock OK! Hardware Button 1 ready for " + String(autoSec) + "s.");
      showLcdNotice("SYSTEM UNLOCKED", "B1 Ready (" + String(autoSec) + "s)", 2000);
    } else {
      bool trippedCooldown = false;
      lockState();
      keypadWrongAttempts++;
      if (keypadWrongAttempts >= 5) {
        keypadLockoutUntilMs = nowMs + 30000UL;
        keypadWrongAttempts = 0;
        trippedCooldown = true;
      }
      unlockState();
      Serial.println("[KEYPAD] Invalid password entered.");
      if (trippedCooldown) {
        showLcdNotice("TOO MANY TRIES", "Wait 30s Lockout", 2200);
      } else {
        showLcdNotice("WRONG PASSWORD!", "Try Again + #", 1800);
      }
    }
  }
}

void initializeHardwareIndicators() {
  pinMode(LED_GREEN_PIN, OUTPUT);
  digitalWrite(LED_GREEN_PIN, LOW);
  pinMode(LED_RED_PIN, OUTPUT);
  digitalWrite(LED_RED_PIN, LOW);
  pinMode(BTN1_MANUAL_PIN, INPUT_PULLUP);
  pinMode(BTN2_UP_PIN, INPUT_PULLUP);
  pinMode(BTN3_DOWN_PIN, INPUT_PULLUP);
  initializeHardwareKeypad();
  Wire.begin(LCD_SDA_PIN, LCD_SCL_PIN);
  Wire.setClock(400000); // 400kHz Fast I2C keeps Core 1 LCD updates ultra-short
  lcd.init();
  uint8_t wifiFullGlyph[8] = {
    0b11111, 0b00000, 0b01110, 0b10001,
    0b00100, 0b00100, 0b00000, 0b00100
  };
  uint8_t wifiDisconnectedGlyph[8] = {
    0b10001, 0b01010, 0b00100, 0b01010,
    0b10001, 0b00000, 0b00100, 0b00000
  };
  uint8_t wifiLowGlyph[8] = {
    0b00000, 0b00000, 0b00000, 0b00000,
    0b00000, 0b00000, 0b00100, 0b00100
  };
  uint8_t wifiMediumGlyph[8] = {
    0b00000, 0b00000, 0b00000, 0b01110,
    0b10001, 0b00100, 0b00100, 0b00100
  };
  uint8_t wifiGoodGlyph[8] = {
    0b00000, 0b01110, 0b10001, 0b00000,
    0b01110, 0b10001, 0b00100, 0b00100
  };
  lcd.createChar(0, wifiDisconnectedGlyph);
  lcd.createChar(1, wifiLowGlyph);
  lcd.createChar(2, wifiMediumGlyph);
  lcd.createChar(3, wifiGoodGlyph);
  lcd.createChar(4, wifiFullGlyph);
  lcd.backlight();
  writeLcdLines("BellCraft V2.46", "VerifiedPIN+WiFi");
}

void setRelayHardware(bool turnOn) {
  int level = turnOn ? RELAY_ON : RELAY_OFF;
  digitalWrite(activeRelayPin, level);
  relayPulseOn = turnOn;
  Serial.println("BELL STATUS: " + String(turnOn ? "ON" : "OFF") + " -> GPIO " + String(activeRelayPin) + " = " + String(level == LOW ? "LOW" : "HIGH"));
}

void initializeRelay() {
  digitalWrite(activeRelayPin, RELAY_OFF);
  pinMode(activeRelayPin, OUTPUT);
  digitalWrite(activeRelayPin, RELAY_OFF);
  ringing = false;
  relayPulseOn = false;
  examRingActive = false;
  examBeepStep = 0;
  Serial.println("Relay initialized on GPIO " + String(activeRelayPin) + " | Polarity: " + String(RELAY_ON == LOW ? "Active-LOW (ON=LOW)" : "Active-HIGH (ON=HIGH)"));
}

void initializeLampRelay() {
  if (!LAMP_CONTROL_ENABLED) return;
  pinMode(LAMP_RELAY_PIN, OUTPUT);
  digitalWrite(LAMP_RELAY_PIN, LAMP_OFF);
  Serial.println("Lamp relay initialized on GPIO " + String(LAMP_RELAY_PIN));
}

void setLampHardware(bool turnOn) {
  if (!LAMP_CONTROL_ENABLED) return;
  digitalWrite(LAMP_RELAY_PIN, turnOn ? LAMP_ON : LAMP_OFF);
}

bool isValidLampTime(const char* value) {
  if (!value || strlen(value) != 5 || value[2] != ':') return false;
  for (int i = 0; i < 5; i++) {
    if (i == 2) continue;
    if (value[i] < '0' || value[i] > '9') return false;
  }
  int hour = (value[0] - '0') * 10 + (value[1] - '0');
  int minute = (value[3] - '0') * 10 + (value[4] - '0');
  return hour <= 23 && minute <= 59;
}

void loadLampSettingsFromNvs() {
  String storedSignature = preferences.getString("lampCfg", "");
  bool useFirmwareSettings = storedSignature != String(LAMP_CONFIG_SIGNATURE);
  String start = useFirmwareSettings
    ? String(LAMP_START_TIME)
    : preferences.getString("lampOn", LAMP_START_TIME);
  String end = useFirmwareSettings
    ? String(LAMP_END_TIME)
    : preferences.getString("lampOff", LAMP_END_TIME);
  bool enabled = useFirmwareSettings
    ? LAMP_CONTROL_ENABLED
    : preferences.getBool("lampEn", LAMP_CONTROL_ENABLED);
  if (!isValidLampTime(start.c_str())) start = LAMP_START_TIME;
  if (!isValidLampTime(end.c_str())) end = LAMP_END_TIME;

  lockState();
  strlcpy(lampStartTime, start.c_str(), sizeof(lampStartTime));
  strlcpy(lampEndTime, end.c_str(), sizeof(lampEndTime));
  lampControlEnabled = enabled;
  unlockState();

  if (useFirmwareSettings) {
    bool saved = preferences.putString("lampOn", start) > 0;
    saved = preferences.putString("lampOff", end) > 0 && saved;
    saved = preferences.putBool("lampEn", enabled) && saved;
    saved = preferences.putString("lampCfg", LAMP_CONFIG_SIGNATURE) > 0 && saved;
    if (!saved) {
      Serial.println("[LAMP NVS] Failed to save the generated lamp schedule.");
    }
  }
  Serial.println("[LAMP NVS] Loaded daily schedule: ON " + start + ", OFF " + end +
                 " | Enabled=" + String(enabled ? "yes" : "no"));
}

void updateLampSchedule(time_t nowEpoch) {
  static bool lampState = false;
  bool enabled;
  char startTime[6];
  char endTime[6];
  lockState();
  enabled = lampControlEnabled;
  strlcpy(startTime, lampStartTime, sizeof(startTime));
  strlcpy(endTime, lampEndTime, sizeof(endTime));
  unlockState();

  if (!LAMP_CONTROL_ENABLED || !enabled) {
    if (lampState) {
      lampState = false;
      setLampHardware(false);
    }
    return;
  }
  if (nowEpoch < 1700000000L) {
    if (lampState) {
      lampState = false;
      setLampHardware(false);
    }
    return;
  }

  struct tm t;
  localtime_r(&nowEpoch, &t);
  char hmBuf[6];
  snprintf(hmBuf, sizeof(hmBuf), "%02d:%02d", t.tm_hour, t.tm_min);

  int startVsEnd = strcmp(startTime, endTime);
  bool lampShouldBeOn = startVsEnd < 0
    ? (strcmp(hmBuf, startTime) >= 0 && strcmp(hmBuf, endTime) < 0)
    : (startVsEnd > 0 &&
       (strcmp(hmBuf, startTime) >= 0 || strcmp(hmBuf, endTime) < 0));

  if (lampShouldBeOn != lampState) {
    lampState = lampShouldBeOn;
    setLampHardware(lampState);
    Serial.println(String("[LAMP] Schedule control: ") + (lampState ? "ON" : "OFF"));
  }
}

// Core 1 ONLY
void stopBell() {
  if (ringing || relayPulseOn || examRingActive) {
    Serial.println("BELL STOPPED.");
  }
  ringing = false;
  examRingActive = false;
  examBeepStep = 0;
  setRelayHardware(false);
  updateStatusLeds();
  updateLcd(true);
}

// Instant 0ms manual click bell (Core 1 ONLY)
void startManualButtonBell(int durationSec) {
  if (serviceLocked) {
    stopBell();
    return;
  }
  if (durationSec < 1) durationSec = DEFAULT_DURATION_SEC;
  if (durationSec > MAX_DURATION_SEC) durationSec = MAX_DURATION_SEC;
  lockState();
  currentBellTitle = "Manual Bell";
  unlockState();
  ringing = true;
  examRingActive = false;
  examBeepStep = 0;
  setRelayHardware(true);
  ringStopAtMs = millis() + ((unsigned long)durationSec * 1000UL);
  Serial.println("[BUTTON 1 - MANUAL] BELL ACTIVATED (" + String(durationSec) + "s)");
  updateStatusLeds();
  updateLcd(true);
}

bool isDuplicateCommand(const String& commandId) {
  lockState();
  bool dup = (commandId.length() > 0 && commandId == lastCommandId);
  unlockState();
  return dup;
}

void saveCommandId(const String& commandId) {
  lockState();
  lastCommandId = commandId;
  pendingSaveLastCmd = true; // Written to Flash asynchronously on Core 0 (zero Core 1 stall!)
  unlockState();
}

// Core 1 ONLY (for Automatic / Cloud / EEPROM schedule triggers)
void startBell(String commandId, int durationSec, bool isExam = false, String bellTitle = "School Bell") {
  if (serviceLocked) {
    stopBell();
    return;
  }
  if (commandId.length() == 0 || isDuplicateCommand(commandId)) return;
  if (durationSec < 1) durationSec = DEFAULT_DURATION_SEC;
  if (durationSec > MAX_DURATION_SEC) durationSec = MAX_DURATION_SEC;
  saveCommandId(commandId);

  lockState();
  currentBellTitle = bellTitle;
  unlockState();

  ringing = true;
  if (isExam) {
    Serial.println("NEW EXAM BELL (3x: 2s ON / 1s OFF): " + commandId);
    examRingActive = true;
    examBeepStep = 1;
    setRelayHardware(true);
    ringStopAtMs = millis() + EXAM_ON_MS;
  } else {
    Serial.println("NEW BELL COMMAND: " + commandId + " (" + String(durationSec) + "s)");
    examRingActive = false;
    examBeepStep = 0;
    setRelayHardware(true);
    ringStopAtMs = millis() + ((unsigned long)durationSec * 1000UL);
  }
  updateStatusLeds();
  updateLcd(true);
}

// Core 1 ONLY
void checkRingDuration() {
  if (serviceLocked) {
    if (ringing || relayPulseOn || examRingActive) stopBell();
    return;
  }
  if (!ringing) return;
  if ((int32_t)(millis() - ringStopAtMs) < 0) return;

  if (examRingActive) {
    if (relayPulseOn) {
      setRelayHardware(false);
      if (examBeepStep >= 3) {
        Serial.println("Exam 3-beep sequence completed.");
        stopBell();
      } else {
        ringStopAtMs = millis() + EXAM_OFF_MS;
        updateLcd(true);
      }
    } else {
      examBeepStep++;
      setRelayHardware(true);
      ringStopAtMs = millis() + EXAM_ON_MS;
      updateLcd(true);
    }
  } else {
    Serial.println("Ring duration completed.");
    stopBell();
  }
}

// Core 1 ONLY — executes every 5ms with ZERO network blocking!
void checkHardwareButtons() {
  unsigned long nowMs = millis();

  static int b1LastStable = HIGH;
  static int b1LastRead = HIGH;
  static unsigned long b1DebounceMs = 0;
  static bool b1Pressed = false;
  static unsigned long b1PressStartMs = 0;
  static bool b1HoldHandled = false;

  int r1 = digitalRead(BTN1_MANUAL_PIN);
  if (r1 != b1LastRead) { b1DebounceMs = nowMs; b1LastRead = r1; }
  if ((nowMs - b1DebounceMs) >= BTN_DEBOUNCE_MS && r1 != b1LastStable) {
    b1LastStable = r1;
    if (b1LastStable == LOW) {
      b1Pressed = true;
      b1PressStartMs = nowMs;
      b1HoldHandled = false;
    } else if (b1Pressed) {
      b1Pressed = false;
      if (!b1HoldHandled) {
        lockState();
        bool svcLockedNow = serviceLocked;
        unlockState();
        if (svcLockedNow) {
          Serial.println("[BILLING LOCK] Button 1 blocked: SYSTEM LOCKED.");
          stopBell();
          updateLcd(true);
        } else if (!isHardwareActionUnlockedNow()) {
          Serial.println("[KEYPAD LOCK] Button 1 blocked! Enter PIN + # on Keypad.");
          showLcdNotice("HARDWARE LOCKED!", "Enter PIN + #", 1800);
        } else {
          lockState();
          if (keypadUnlocked) keypadUnlockUntilMs = nowMs + ((unsigned long)keypadAutoLockSec * 1000UL);
          unlockState();
          if (espManualMode) {
            if (ringing) {
              Serial.println("[BUTTON 1] Manual Bell Stopped.");
              stopBell();
            } else {
              startManualButtonBell(DEFAULT_DURATION_SEC);
            }
          } else {
            Serial.println("[BUTTON 1] Ignored (AUTOMATIC mode). Hold 1s to switch to MANUAL.");
            showLcdNotice("AUTO MODE ACTIVE", "Hold B1->Manual");
          }
        }
      }
    }
  }
  if (b1Pressed && b1LastStable == LOW && !b1HoldHandled && (nowMs - b1PressStartMs >= BTN1_HOLD_MODE_MS)) {
    b1HoldHandled = true;
    lockState();
    bool svcLockedNow = serviceLocked;
    unlockState();
    if (svcLockedNow) {
      Serial.println("[BILLING LOCK] Mode switch blocked: SYSTEM LOCKED.");
      stopBell();
      updateLcd(true);
    } else if (!isHardwareActionUnlockedNow()) {
      Serial.println("[KEYPAD LOCK] Mode switch blocked! Enter PIN + # on Keypad.");
      showLcdNotice("HARDWARE LOCKED!", "Enter PIN + #", 1800);
    } else {
      bool newMode = !espManualMode;
      lockState();
      espManualMode = newMode;
      hwModeSeq++;
      pendingHwModeActId = "esp-" + chipIdHex + "-" + String(hwModeSeq);
      pendingSaveManMode = true; // Written to Flash asynchronously on Core 0
      pendingSaveModeAct = true;
      pendingHwModeReport = true;
      pendingSecurityReport = true;
      if (keypadUnlocked) keypadUnlockUntilMs = nowMs + ((unsigned long)keypadAutoLockSec * 1000UL);
      pendingCloud.hasStart = false;
      pendingCloud.hasStop = false;
      unlockState();
      stopBell();
      if (newMode) {
        Serial.println("[MODE] MANUAL MODE ON (Synced to Dashboard; Click B1 or Web Manual to ring)");
        showLcdNotice("MANUAL MODE ON", "Click B1 to Ring");
      } else {
        Serial.println("[MODE] AUTOMATIC MODE ON (Synced to Dashboard; Web+EEPROM schedules ready)");
        showLcdNotice("AUTO MODE ACTIVE", "Web+EEPROM Ready");
      }
    }
  }

  // Button 2 (GPIO 19): Select UP saved EEPROM activity
  static int b2LastStable = HIGH;
  static int b2LastRead = HIGH;
  static unsigned long b2DebounceMs = 0;
  static unsigned long b2NextRepeatMs = 0;
  int r2 = digitalRead(BTN2_UP_PIN);
  if (r2 != b2LastRead) { b2DebounceMs = nowMs; b2LastRead = r2; }
  bool b2Fire = false;
  if ((nowMs - b2DebounceMs) >= BTN_DEBOUNCE_MS && r2 != b2LastStable) {
    b2LastStable = r2;
    if (b2LastStable == LOW) {
      b2Fire = true;
      b2NextRepeatMs = nowMs + 450;
    }
  } else if (b2LastStable == LOW && nowMs >= b2NextRepeatMs) {
    b2Fire = true;
    b2NextRepeatMs = nowMs + 220;
  }
  if (b2Fire) {
    browseSavedActivity(true, "BUTTON 2 - UP", nowMs);
  }

  // Button 3 (GPIO 13): Select DOWN saved EEPROM activity
  static int b3LastStable = HIGH;
  static int b3LastRead = HIGH;
  static unsigned long b3DebounceMs = 0;
  static unsigned long b3NextRepeatMs = 0;
  int r3 = digitalRead(BTN3_DOWN_PIN);
  if (r3 != b3LastRead) { b3DebounceMs = nowMs; b3LastRead = r3; }
  bool b3Fire = false;
  if ((nowMs - b3DebounceMs) >= BTN_DEBOUNCE_MS && r3 != b3LastStable) {
    b3LastStable = r3;
    if (b3LastStable == LOW) {
      b3Fire = true;
      b3NextRepeatMs = nowMs + 450;
    }
  } else if (b3LastStable == LOW && nowMs >= b3NextRepeatMs) {
    b3Fire = true;
    b3NextRepeatMs = nowMs + 220;
  }
  if (b3Fire) {
    browseSavedActivity(false, "BUTTON 3 - DOWN", nowMs);
  }
}

// Core 1 ONLY
void applyPendingCloudCommands() {
  PendingCloudAction act = {false, false, false, false, 5, "", ""};
  bool doLcd = false;
  bool manualNow = false;
  bool svcLockedNow = false;

  lockState();
  manualNow = espManualMode;
  svcLockedNow = serviceLocked;
  if (pendingCloud.hasStop || pendingCloud.hasStart) {
    act = pendingCloud;
    pendingCloud.hasStart = false;
    pendingCloud.hasStop = false;
    pendingCloud.isManualOrTest = false;
  }
  if (pendingLcdRefresh) {
    pendingLcdRefresh = false;
    doLcd = true;
  }
  unlockState();

  if (svcLockedNow) {
    if (ringing || relayPulseOn || examRingActive) {
      stopBell();
    } else if (doLcd) {
      updateLcd(true);
    }
    return;
  }

  if (act.hasStop) {
    stopBell();
  } else if (act.hasStart && (act.isManualOrTest || !manualNow)) {
    startBell(act.commandId, act.durationSec, act.isExam, act.title);
  }
  if (doLcd) {
    updateLcd(true);
  }
}

String sanitizeJsonText(String s) {
  s.replace("\\\\", "");
  s.replace("\\"", "'");
  s.replace("\\n", " ");
  s.replace("\\r", " ");
  return s;
}

void printOfflineSlots() {
  lockState();
  Serial.println("--- EEPROM/NVS ACTIVITIES (" + String(offlineSlotCount) + ") [Profile: " + cachedActiveProfile + " | Mode: " + String(espManualMode ? "MANUAL" : "AUTOMATIC") + " | AutoRing: " + String(offlineAutoRing ? "ON" : "OFF") + " | EEPROM: " + String(nvsVerified ? "VERIFIED" : "RAM") + "] ---");
  static const char* DAY_NAMES[7] = {"Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"};
  for (int i = 0; i < offlineSlotCount; i++) {
    const OfflineBellSlot& s = offlineSlots[i];
    String whenStr = "";
    if (strlen(s.examDate) > 0) {
      whenStr = "Date:" + String(s.examDate);
    } else {
      whenStr = "Days:";
      bool first = true;
      for (int d = 0; d < 7; d++) {
        if (s.dayMask & (1 << d)) {
          if (!first) whenStr += ",";
          whenStr += DAY_NAMES[d];
          first = false;
        }
      }
    }
    Serial.println("  " + String(i + 1) + ". [" + String(s.profile) + "] " + String(s.title) + " | " + String(s.time) + "-" + String(s.endTime) + " | " + whenStr + " | " + String(s.enabled ? "ON" : "PAUSED"));
  }
  Serial.println("------------------------------------------------------------");
  unlockState();
}

// Core 0 ONLY: writes offline slots to NVS Flash WITHOUT holding sysMutex
bool saveOfflineSlotsToNvsCore0(const OfflineBellSlot* slots, int count) {
  preferences.putInt("slotCnt", count);
  int chunks = (count + NVS_CHUNK_SLOTS - 1) / NVS_CHUNK_SLOTS;
  bool allOk = true;
  for (int c = 0; c < chunks; c++) {
    int startIdx = c * NVS_CHUNK_SLOTS;
    int cnt = count - startIdx;
    if (cnt > NVS_CHUNK_SLOTS) cnt = NVS_CHUNK_SLOTS;
    size_t byteLen = (size_t)cnt * sizeof(OfflineBellSlot);
    String key = "slots" + String(c);
    size_t written = preferences.putBytes(key.c_str(), &slots[startIdx], byteLen);
    if (written != byteLen) allOk = false;
  }
  int verifyCnt = preferences.getInt("slotCnt", -1);
  if (verifyCnt != count) allOk = false;
  preferences.putBool("nvsOk", allOk);
  return allOk;
}

void loadOfflineSlotsFromNvs() {
  lockState();
  offlineSlotCount = 0;
  int storedCnt = preferences.getInt("slotCnt", 0);
  if (storedCnt < 0) storedCnt = 0;
  if (storedCnt > MAX_OFFLINE_SLOTS) storedCnt = MAX_OFFLINE_SLOTS;
  int chunks = (storedCnt + NVS_CHUNK_SLOTS - 1) / NVS_CHUNK_SLOTS;
  bool readOk = (storedCnt == 0) ? true : preferences.getBool("nvsOk", false);
  for (int c = 0; c < chunks; c++) {
    int startIdx = c * NVS_CHUNK_SLOTS;
    int cnt = storedCnt - startIdx;
    if (cnt > NVS_CHUNK_SLOTS) cnt = NVS_CHUNK_SLOTS;
    size_t expectedBytes = (size_t)cnt * sizeof(OfflineBellSlot);
    String key = "slots" + String(c);
    size_t got = preferences.getBytes(key.c_str(), &offlineSlots[startIdx], expectedBytes);
    if (got != expectedBytes) {
      readOk = false;
      storedCnt = startIdx;
      break;
    }
  }
  offlineSlotCount = storedCnt;
  nvsVerified = readOk;
  unlockState();
}

String buildSyncedSummarySnapshot(int* outCount) {
  lockState();
  *outCount = offlineSlotCount;
  String summary = "";
  int limit = offlineSlotCount > 8 ? 8 : offlineSlotCount;
  for (int i = 0; i < limit; i++) {
    if (i > 0) summary += ", ";
    summary += sanitizeJsonText(String(offlineSlots[i].title)) + " (" + String(offlineSlots[i].time) + ")";
  }
  if (offlineSlotCount > 8) {
    summary += ", +" + String(offlineSlotCount - 8) + " more";
  }
  String res = (offlineSlotCount == 0) ? String("None") : summary;
  unlockState();
  return res;
}

// Core 0 ONLY
void closePollSocket() {
  pollHttp.end();
  lastPollUrl = "";
  lastTlsRefreshMs = 0;
}

void closeDeviceSocket() {
  deviceHttp.end();
}

String getCurrentClockStamp() {
  time_t nowEpoch = time(nullptr);
  if (nowEpoch < 1700000000L) return "";
  struct tm t;
  localtime_r(&nowEpoch, &t);
  char buf[20];
  snprintf(buf, sizeof(buf), "%04d-%02d-%02d %02d:%02d",
           t.tm_year + 1900, t.tm_mon + 1, t.tm_mday, t.tm_hour, t.tm_min);
  return String(buf);
}

bool parseHttpDateHeaderToEpoch(const String& hdr, time_t* outUtc) {
  if (hdr.length() < 20 || !outUtc) return false;
  char monStr[8] = "";
  int day = 0, year = 0, hh = 0, mm = 0, ss = 0;
  if (sscanf(hdr.c_str(), "%*[^,], %d %3s %d %d:%d:%d", &day, monStr, &year, &hh, &mm, &ss) != 6) {
    return false;
  }
  static const char* MONTHS[12] = {"Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"};
  int mon = 0;
  for (int i = 0; i < 12; i++) {
    if (strncasecmp(monStr, MONTHS[i], 3) == 0) {
      mon = i + 1;
      break;
    }
  }
  if (mon < 1 || year < 2024 || day < 1 || day > 31 || hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) {
    return false;
  }
  int64_t days = civilDaysFromEpoch(year, mon, day);
  time_t utcEp = (time_t)(days * 86400LL + (int64_t)hh * 3600LL + (int64_t)mm * 60LL + (int64_t)ss);
  if (utcEp < 1700000000L) return false;
  *outUtc = utcEp;
  return true;
}

// Core 0 ONLY: applies exact verified UTC epoch if unverified or drifted >3s
void applyVerifiedServerEpoch(time_t serverUtc, const char* sourceTag) {
  if (serverUtc < 1700000000L) return;
  time_t curUtc = time(nullptr);
  long diff = (long)(serverUtc - curUtc);
  if (diff < 0) diff = -diff;
  if (!netClockVerified || curUtc < 1700000000L || diff > 3L) {
    struct timeval tv = { .tv_sec = serverUtc, .tv_usec = 0 };
    settimeofday(&tv, NULL);
    applyTimezoneEnv();
    netClockVerified = true;
    ntpTimeSynced = true;
    pendingRtcWrite = true;
    pendingLcdRefresh = true;
    saveNvsClockCheckpoint(serverUtc);
    WiFi.setSleep(true);
    Serial.println("[CLOCK SYNC] Exact time via " + String(sourceTag) + ": " + getCurrentClockStamp() + " (TZ=" + String(timezoneOffsetMin) + "m)");
  }
}

// Core 0 ONLY: sets exact UTC epoch from HTTPS server Date header (works even when NTP UDP 123 is blocked!)
void syncClockFromHttpDate(const String& dateHdr) {
  time_t serverUtc = 0;
  if (!parseHttpDateHeaderToEpoch(dateHdr, &serverUtc)) return;
  applyVerifiedServerEpoch(serverUtc, "HTTPS Date");
}

// Core 0 ONLY: parses {"lastSeenMs": <epochMs>} returned by Firebase RTDB {.sv:"timestamp"} PATCH
void syncClockFromRtdbServerTsJson(const String& jsonResp) {
  if (jsonResp.length() < 12) return;
  DynamicJsonDocument tsDoc(256);
  if (deserializeJson(tsDoc, jsonResp)) return;
  double ms = tsDoc["lastSeenMs"] | 0.0;
  if (ms >= 1700000000000.0) {
    time_t serverUtc = (time_t)(ms / 1000.0);
    applyVerifiedServerEpoch(serverUtc, "RTDB ServerTS");
  }
}

void syncNtpClock(bool forceReconfig = false) {
  if (!wifiLinkUp || WiFi.status() != WL_CONNECTED) return;
  if (!ntpConfigured || forceReconfig) {
    if (!netClockVerified) WiFi.setSleep(false);
    configTime(0, 0, "pool.ntp.org", "time.google.com", "time.nist.gov");
    applyTimezoneEnv();
    ntpConfigured = true;
    ntpSyncedLogged = false;
    Serial.println("NTP clock sync configured (TZ offset min: " + String(timezoneOffsetMin) + ")");
  }
}

bool isConfiguredWifiEntry(int idx) {
  if (idx < 0 || idx >= WIFI_NETWORK_COUNT) return false;
  const char* s = WIFI_NETWORKS[idx].ssid;
  if (!s || strlen(s) == 0) return false;
  if (strncmp(s, "SCHOOL_WIFI_", 12) == 0 && strcmp(s, "SCHOOL_WIFI_NAME") != 0) return false;
  return true;
}

int findConfiguredWifiIndexBySsid(const String& foundSsid) {
  for (int i = 0; i < WIFI_NETWORK_COUNT; i++) {
    if (!isConfiguredWifiEntry(i)) continue;
    if (foundSsid == String(WIFI_NETWORKS[i].ssid)) return i;
  }
  return -1;
}

bool resetWifiAttemptBudgetIfExhausted() {
  int configuredCount = 0;
  bool hasRemainingAttempt = false;
  for (int i = 0; i < WIFI_NETWORK_COUNT; i++) {
    if (!isConfiguredWifiEntry(i)) continue;
    configuredCount++;
    if (wifiConnectAttempts[i] < WIFI_MAX_ATTEMPTS_PER_NETWORK) {
      hasRemainingAttempt = true;
    }
  }
  if (configuredCount == 0 || hasRemainingAttempt) return false;

  memset(wifiConnectAttempts, 0, sizeof(wifiConnectAttempts));
  Serial.println("[WIFI] All saved networks reached 10 attempts; starting a new retry cycle.");
  return true;
}

void beginWifiAttempt(int credIdx, const uint8_t* bssid, int32_t channel, int32_t rssi, const char* reasonTag);

int findNextWifiCandidate() {
  resetWifiAttemptBudgetIfExhausted();
  for (int step = 0; step < WIFI_NETWORK_COUNT; step++) {
    int idx = (fallbackWifiCursor + step) % WIFI_NETWORK_COUNT;
    if (isConfiguredWifiEntry(idx) &&
        wifiConnectAttempts[idx] < WIFI_MAX_ATTEMPTS_PER_NETWORK) {
      fallbackWifiCursor = idx;
      return idx;
    }
  }
  return -1;
}

void startWifiScan(bool forReconnect) {
  if (wifiAsyncScanRunning) return;
  wifiScanForReconnect = forReconnect;
  wifiAsyncScanRunning = true;
  lastWifiScanAtMs = millis();
  Serial.println(forReconnect
    ? "[WIFI] Starting non-blocking recovery scan..."
    : "[WIFI] Starting non-blocking strongest-signal scan...");
  WiFi.scanNetworks(true, false, false, 160);
}

void tryNextWifiCandidate(const char* reasonTag) {
  int idx = findNextWifiCandidate();
  if (idx >= 0) {
    beginWifiAttempt(idx, NULL, 0, -999, reasonTag);
    return;
  }
  lastWifiRetryMs = millis();
  Serial.println("[WIFI] No saved networks configured; recovery will retry.");
}

void beginWifiAttempt(int credIdx, const uint8_t* bssid, int32_t channel, int32_t rssi, const char* reasonTag) {
  if (!isConfiguredWifiEntry(credIdx)) return;
  closePollSocket();
  closeDeviceSocket();
  if (WiFi.status() == WL_CONNECTED) {
    wifiConnectAttemptPending = false;
    WiFi.disconnect(false, false);
  }
  WiFi.setTxPower(WIFI_POWER_17dBm);
  WiFi.setSleep(false); // Full RF speed while associating & establishing TLS
  WiFi.setAutoReconnect(false);
  activeWifiIdx = credIdx;
  wifiAttemptStartedMs = millis();
  wifiConnectAttemptPending = true;
  wifiReconnectRequested = false;
  wifiConnectAttempts[credIdx]++;
  lastWifiRetryMs = wifiAttemptStartedMs;

  if (bssid != NULL && channel > 0) {
    WiFi.begin(WIFI_NETWORKS[credIdx].ssid, WIFI_NETWORKS[credIdx].pass, channel, bssid, true);
    Serial.println("[WIFI " + String(reasonTag) + "] Attempt " +
                   String(wifiConnectAttempts[credIdx]) + "/" +
                   String(WIFI_MAX_ATTEMPTS_PER_NETWORK) + " on strongest AP: " +
                   String(WIFI_NETWORKS[credIdx].ssid) + " (RSSI=" +
                   String(rssi) + " dBm, CH=" + String(channel) + ")");
  } else {
    WiFi.begin(WIFI_NETWORKS[credIdx].ssid, WIFI_NETWORKS[credIdx].pass);
    Serial.println("[WIFI " + String(reasonTag) + "] Attempt " +
                   String(wifiConnectAttempts[credIdx]) + "/" +
                   String(WIFI_MAX_ATTEMPTS_PER_NETWORK) + " on Wi-Fi #" +
                   String(credIdx + 1) + ": " + String(WIFI_NETWORKS[credIdx].ssid));
  }
}

// Evaluates scan results & connects ONLY if disconnected OR a clearly stronger AP (+8 dBm) is found
bool applyBestFromWifiScanResults(int scanCount, bool forceConnectIfDisconnected) {
  unsigned long nowMs = millis();
  if (forceConnectIfDisconnected) resetWifiAttemptBudgetIfExhausted();
  int bestCredIdx = -1;
  int bestScanIdx = -1;
  int32_t bestRssi = -999;

  for (int s = 0; s < scanCount; s++) {
    int credIdx = findConfiguredWifiIndexBySsid(WiFi.SSID(s));
    if (credIdx < 0) continue;
    if (forceConnectIfDisconnected &&
        wifiConnectAttempts[credIdx] >= WIFI_MAX_ATTEMPTS_PER_NETWORK) {
      continue;
    }
    if (!forceConnectIfDisconnected && credIdx < 8 &&
        wifiFailedUntilMs[credIdx] > 0 &&
        (int32_t)(nowMs - wifiFailedUntilMs[credIdx]) < 0) {
      continue;
    }
    int32_t rssi = WiFi.RSSI(s);
    if (rssi > bestRssi) {
      bestRssi = rssi;
      bestCredIdx = credIdx;
      bestScanIdx = s;
    }
  }

  if (bestCredIdx < 0 || bestScanIdx < 0) {
    WiFi.scanDelete();
    return false;
  }

  // Read BSSID + channel BEFORE WiFi.scanDelete() frees scan memory!
  uint8_t bssidCopy[6];
  bool hasBssid = false;
  int32_t bestCh = WiFi.channel(bestScanIdx);
  const uint8_t* rawBssid = WiFi.BSSID(bestScanIdx);
  if (rawBssid) {
    memcpy(bssidCopy, rawBssid, 6);
    hasBssid = true;
  }
  WiFi.scanDelete();

  if (forceConnectIfDisconnected) {
    beginWifiAttempt(bestCredIdx, hasBssid ? bssidCopy : NULL, bestCh, bestRssi, "STRONGEST");
    return true;
  }

  // Already connected: switch if weak signal (<= -76 dBm) & stronger AP (+8 dBm) OR current AP lost internet
  int32_t curRssi = WiFi.RSSI();
  String curSsid = WiFi.SSID();
  bool currentNoInternet = (consecutivePollFails >= OFFLINE_FAIL_THRESHOLD);
  bool candidateIsDifferent = (String(WIFI_NETWORKS[bestCredIdx].ssid) != curSsid) || (bestRssi >= curRssi + 10);
  bool strongerSignalSwitch = (curRssi <= -76) && (bestRssi >= -75) && (bestRssi >= curRssi + 8);
  bool failedHttpSwitch = currentNoInternet && (String(WIFI_NETWORKS[bestCredIdx].ssid) != curSsid) && (bestRssi >= -78);

  if (candidateIsDifferent && (strongerSignalSwitch || failedHttpSwitch)) {
    if (failedHttpSwitch && activeWifiIdx >= 0 && activeWifiIdx < 8) {
      wifiFailedUntilMs[activeWifiIdx] = nowMs + 60000UL;
    }
    lastWifiRoamAtMs = nowMs;
    Serial.println("[WIFI ROAM] Switching '" + curSsid + "' (" + String(curRssi) + " dBm) -> '" +
                   String(WIFI_NETWORKS[bestCredIdx].ssid) + "' (" + String(bestRssi) + " dBm)!");
    beginWifiAttempt(bestCredIdx, hasBssid ? bssidCopy : NULL, bestCh, bestRssi, "ROAM");
    consecutivePollFails = 0;
    return true;
  }
  return false;
}

void connectWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.setTxPower(WIFI_POWER_17dBm); // Slightly lower RF peak reduces Wi-Fi chip heat
  WiFi.setSleep(false);             // Full RF until initial clock + TLS complete, then modem-sleep
  WiFi.setAutoReconnect(false);
  wifiStarted = true;
  Serial.println("[WIFI] Station ready; starting asynchronous network discovery.");
  startWifiScan(true);
}

void maintainWiFi() {
  unsigned long nowMs = millis();
  wl_status_t status = WiFi.status();

  if (!wifiStarted) {
    connectWiFi();
    return;
  }

  if (wifiAsyncScanRunning) {
    int scanRes = WiFi.scanComplete();
    if (scanRes == WIFI_SCAN_RUNNING) {
      if (WiFi.status() != WL_CONNECTED) return;
    } else {
      wifiAsyncScanRunning = false;
      bool reconnectScan = wifiScanForReconnect;
      wifiScanForReconnect = false;
      if (scanRes >= 0) {
        bool connected = WiFi.status() == WL_CONNECTED;
        if (applyBestFromWifiScanResults(scanRes, reconnectScan && !connected)) {
          return;
        }
      } else {
        WiFi.scanDelete();
        if (scanRes == WIFI_SCAN_FAILED) {
          Serial.println("[WIFI] Scan failed; will try saved credentials directly.");
        }
      }
      if (reconnectScan && WiFi.status() != WL_CONNECTED) {
        tryNextWifiCandidate("FALLBACK");
        return;
      }
    }
  }

  if (status == WL_CONNECTED) {
    if (!wifiWasConnected) {
      wifiWasConnected = true;
      firstPollAttempted = false;
      lastPollMs = 0;
      lastSuccessfulPollMs = 0;
      consecutivePollFails = 0;
      lastHeartbeatMs = 0;
      lastPresencePingMs = 0;
      systemApiWasOnline = false;
      pendingScheduleSync = true;
      Serial.println("[WIFI] Link restored; immediately resuming BellCraft API and schedule sync.");
    }
    wifiLinkUp = true;
    int32_t rssi = WiFi.RSSI();
    wifiSignalLevel = rssi >= -55 ? 4 : rssi >= -67 ? 3 : rssi >= -75 ? 2 : 1;
    wifiConnectAttemptPending = false;
    memset(wifiConnectAttempts, 0, sizeof(wifiConnectAttempts));
    if (activeWifiIdx >= 0 && activeWifiIdx < 8) {
      wifiFailedUntilMs[activeWifiIdx] = 0;
    }

    // Auto-roam check: if connected Wi-Fi is weak (<= -76 dBm) or failing HTTP, scan silently for a stronger configured AP
    int32_t curRssi = WiFi.RSSI();
    bool signalWeak = (curRssi <= -76) || (consecutivePollFails >= 1);
    if (signalWeak && !ringing && WIFI_NETWORK_COUNT > 1 &&
        (lastWifiScanAtMs == 0 || nowMs - lastWifiScanAtMs >= 35000UL) &&
        (lastWifiRoamAtMs == 0 || nowMs - lastWifiRoamAtMs >= 45000UL)) {
      startWifiScan(false);
    }
    return;
  }

  wifiWasConnected = false;
  wifiLinkUp = false;
  wifiSignalLevel = 0;
  bool authFailed = status == WL_CONNECT_FAILED || status == WL_NO_SSID_AVAIL;
  bool timedOut = wifiConnectAttemptPending &&
                  nowMs - wifiAttemptStartedMs >= WIFI_CONNECT_TIMEOUT_MS;

  if (wifiConnectAttemptPending && !authFailed && !timedOut) return;

  if (wifiConnectAttemptPending && (authFailed || timedOut)) {
    if (activeWifiIdx >= 0 && activeWifiIdx < 8) {
      wifiFailedUntilMs[activeWifiIdx] = nowMs + 60000UL;
      Serial.println("[WIFI] Network attempt failed: " +
                     String(WIFI_NETWORKS[activeWifiIdx].ssid) + " (" +
                     String(wifiConnectAttempts[activeWifiIdx]) + "/" +
                     String(WIFI_MAX_ATTEMPTS_PER_NETWORK) + ").");
    }
    wifiConnectAttemptPending = false;
    lastWifiRetryMs = nowMs;
  }

  bool retryDue = wifiReconnectRequested || authFailed || timedOut ||
                  nowMs - lastWifiRetryMs >= WIFI_RETRY_INTERVAL_MS;
  if (retryDue) {
    wifiReconnectRequested = false;
    resetWifiAttemptBudgetIfExhausted();
    startWifiScan(true);
  }
}

// Core 0 ONLY (reuses dedicated deviceHttp keep-alive socket)
bool sendCommandAck(const String& cmdId) {
  if (!wifiLinkUp || WiFi.status() != WL_CONNECTED || strlen(HARDWARE_DEVICE_KEY) < 30 || cmdId.length() == 0) return false;
  String devUrl = String(BACKEND_API_URL) + "/api/esp32/feed/status";
  deviceHttp.setReuse(true);
  deviceHttp.setConnectTimeout(SYNC_HTTP_TIMEOUT_MS);
  deviceHttp.setTimeout(SYNC_HTTP_TIMEOUT_MS);
  if (deviceHttp.begin(devUrl)) {
    deviceHttp.addHeader("Content-Type", "application/json");
    deviceHttp.addHeader("X-Hardware-Key", HARDWARE_DEVICE_KEY);
    String payload = "{\\"lastAckCommandId\\":\\"" + sanitizeJsonText(cmdId) + "\\","
                   + "\\"lastAckAtMs\\":{\\".sv\\":\\"timestamp\\"},"
                   + "\\"lastSeenMs\\":{\\".sv\\":\\"timestamp\\"}}";
    int code = deviceHttp.POST(payload);
    if (code >= 200 && code < 300) {
      String resp = deviceHttp.getString();
      syncClockFromRtdbServerTsJson(resp);
      return true;
    } else {
      closeDeviceSocket();
    }
    lastPresencePingMs = millis();
    Serial.println("[ACK] Command " + cmdId + " -> HTTP " + String(code));
  } else {
    closeDeviceSocket();
  }
  return false;
}

// Core 0 ONLY — securely updates the PIN at the backend and caches its hash in NVS.
void processPendingKeypadPinChange() {
  String currentPin = "";
  String newPin = "";
  lockState();
  if (!pendingPinChangeRequest) {
    unlockState();
    return;
  }
  currentPin = pendingPinChangeOldPin;
  newPin = pendingPinChangeNewPin;
  pendingPinChangeRequest = false;
  unlockState();

  if (String(BACKEND_API_URL).startsWith("https://") == false) {
    Serial.println("[KEYPAD] PIN change refused: backend URL must use HTTPS.");
    lockState();
    keypadPinChangeStage = 0;
    pendingPinChangeOldPin = "";
    pendingPinChangeNewPin = "";
    pendingPinChangeNotice = 3;
    unlockState();
    return;
  }

  String devUrl = String(BACKEND_API_URL) + "/api/esp32/keypad/change-pin";
  deviceHttp.setReuse(true);
  deviceHttp.setConnectTimeout(SYNC_HTTP_TIMEOUT_MS);
  deviceHttp.setTimeout(SYNC_HTTP_TIMEOUT_MS);
  if (!deviceHttp.begin(devUrl)) {
    closeDeviceSocket();
    lockState();
    keypadPinChangeStage = 0;
    pendingPinChangeOldPin = "";
    pendingPinChangeNewPin = "";
    pendingPinChangeNotice = 2;
    unlockState();
    Serial.println("[KEYPAD] Could not start secure PIN change request.");
    return;
  }

  deviceHttp.addHeader("Content-Type", "application/json");
  deviceHttp.addHeader("X-Hardware-Key", HARDWARE_DEVICE_KEY);
  String payload = "{\\"currentPin\\":\\"" + currentPin + "\\","
                 + "\\"newPin\\":\\"" + newPin + "\\"}";
  int code = deviceHttp.POST(payload);
  String response = deviceHttp.getString();
  DynamicJsonDocument responseDoc(128);
  DeserializationError responseErr = deserializeJson(responseDoc, response);
  bool serverAccepted = code >= 200 && code < 300 &&
                        !responseErr && responseDoc["ok"].is<bool>() &&
                        responseDoc["ok"].as<bool>();
  if (serverAccepted) {
    String schoolKeySnap = "";
    lockState();
    schoolKeySnap = activeSchoolKey;
    unlockState();
    String nextHash = computeSha256Hex(newPin + ":" + schoolKeySnap);
    lockState();
    keypadPinHash = nextHash;
    keypadUnlocked = false;
    keypadUnlockUntilMs = 0;
    keypadPinChangeStage = 0;
    pendingPinChangeOldPin = "";
    pendingPinChangeNewPin = "";
    pendingSecurityReport = true;
    pendingPinChangeNotice = 0;
    unlockState();
    bool cacheWritten = preferences.putString("kpHash", nextHash) > 0;
    bool cacheVerified = cacheWritten && preferences.getString("kpHash", "") == nextHash;
    lockState();
    pendingPinChangeNotice = cacheVerified ? 1 : 4;
    unlockState();
    if (!cacheVerified) {
      Serial.println("[SECURITY] Server accepted the PIN, but NVS cache write/readback failed.");
    } else {
      Serial.println("[SECURITY] New keypad PIN synced and cached in NVS.");
    }
    return;
  }

  closeDeviceSocket();
  lockState();
  keypadPinChangeStage = 0;
  pendingPinChangeOldPin = "";
  pendingPinChangeNewPin = "";
  pendingPinChangeNotice = 2;
  unlockState();
  Serial.println("[KEYPAD] Secure PIN change request failed with HTTP " + String(code) + ".");
}

// Core 0 ONLY (uses dedicated deviceHttp keep-alive socket -> ZERO collision with pollHttp!)
void sendFastPresencePing() {
  if (!wifiLinkUp || WiFi.status() != WL_CONNECTED || strlen(HARDWARE_DEVICE_KEY) < 30 || consecutivePollFails >= 1) return;
  lockState();
  bool manSnap = espManualMode;
  bool lockSnap = KEYPAD_ENABLED && keypadLockEnabled && (keypadPinHash.length() == 64) && !keypadUnlocked;
  bool secDirty = pendingSecurityReport;
  bool hwModeDirty = pendingHwModeReport;
  String hwModeActSnap = pendingHwModeActId;
  pendingSecurityReport = false;
  pendingHwModeReport = false;
  unlockState();

  String devUrl = String(BACKEND_API_URL) + "/api/esp32/feed/status";
  deviceHttp.setReuse(true);
  deviceHttp.setConnectTimeout(POLL_HTTP_TIMEOUT_MS);
  deviceHttp.setTimeout(POLL_HTTP_TIMEOUT_MS);
  if (deviceHttp.begin(devUrl)) {
    deviceHttp.addHeader("Content-Type", "application/json");
    deviceHttp.addHeader("X-Hardware-Key", HARDWARE_DEVICE_KEY);
    String payload = String("{\\"chipId\\":\\"") + chipIdHex
                   + "\\",\\"lastSeenMs\\":{\\".sv\\":\\"timestamp\\"}";
    if (secDirty || hwModeDirty) {
      payload += ",\\"hardwareManualMode\\":" + String(manSnap ? "true" : "false")
               + ",\\"keypadLocked\\":" + String(lockSnap ? "true" : "false");
    }
    if (hwModeDirty && hwModeActSnap.length() > 0) {
      payload += ",\\"hwModeActionId\\":\\"" + sanitizeJsonText(hwModeActSnap) + "\\""
               + ",\\"hwModeChangedAtMs\\":{\\".sv\\":\\"timestamp\\"}";
    }
    payload += "}";
    int code = deviceHttp.POST(payload);
    if (code >= 200 && code < 300) {
      String resp = deviceHttp.getString();
      syncClockFromRtdbServerTsJson(resp);
    } else {
      if (secDirty || hwModeDirty) {
        lockState();
        if (secDirty) pendingSecurityReport = true;
        if (hwModeDirty) pendingHwModeReport = true;
        unlockState();
      }
      closeDeviceSocket();
    }
  } else {
    if (secDirty || hwModeDirty) {
      lockState();
      if (secDirty) pendingSecurityReport = true;
      if (hwModeDirty) pendingHwModeReport = true;
      unlockState();
    }
    closeDeviceSocket();
  }
}

// Core 0 ONLY
void reportSyncedSchedulesToDashboard(int itemCount, const String& summaryText) {
  if (!wifiLinkUp || WiFi.status() != WL_CONNECTED || strlen(HARDWARE_DEVICE_KEY) < 30) return;
  String devUrl = String(BACKEND_API_URL) + "/api/esp32/feed/status";
  deviceHttp.setReuse(true);
  deviceHttp.setConnectTimeout(SYNC_HTTP_TIMEOUT_MS);
  deviceHttp.setTimeout(SYNC_HTTP_TIMEOUT_MS);
  if (deviceHttp.begin(devUrl)) {
    deviceHttp.addHeader("Content-Type", "application/json");
    deviceHttp.addHeader("X-Hardware-Key", HARDWARE_DEVICE_KEY);
    String clk = getCurrentClockStamp();
    String payload = "{\\"syncedActivityCount\\":" + String(itemCount) + ","
                   + "\\"syncedActivitiesSummary\\":\\"" + sanitizeJsonText(summaryText) + "\\","
                   + "\\"nvsSaved\\":" + String(nvsVerified ? "true" : "false") + ","
                   + "\\"espTimezoneOffsetMin\\":" + String(timezoneOffsetMin) + ","
                   + (clk.length() > 0 ? "\\"espClockStamp\\":\\"" + clk + "\\"," : "")
                   + "\\"lastScheduleSyncMs\\":{\\".sv\\":\\"timestamp\\"},"
                   + "\\"lastSeenMs\\":{\\".sv\\":\\"timestamp\\"}}";
    int code = deviceHttp.POST(payload);
    if (code >= 200 && code < 300) {
      deviceHttp.getString();
    } else {
      closeDeviceSocket();
    }
    lastPresencePingMs = millis();
  } else {
    closeDeviceSocket();
  }
}

// Core 0 ONLY
void syncDeviceHeartbeat() {
  if (!wifiLinkUp || WiFi.status() != WL_CONNECTED || strlen(HARDWARE_DEVICE_KEY) < 30 || consecutivePollFails >= 1) return;

  lockState();
  int slotCntSnap = offlineSlotCount;
  bool nvsSnap = nvsVerified;
  int tzSnap = timezoneOffsetMin;
  int pinSnap = activeRelayPin;
  bool manSnap = espManualMode;
  bool lockSnap = KEYPAD_ENABLED && keypadLockEnabled && (keypadPinHash.length() == 64) && !keypadUnlocked;
  bool hwModeDirty = pendingHwModeReport;
  String hwModeActSnap = pendingHwModeActId;
  pendingSecurityReport = false;
  pendingHwModeReport = false;
  unlockState();

  String devUrl = String(BACKEND_API_URL) + "/api/esp32/feed/status";
  deviceHttp.setReuse(true);
  deviceHttp.setConnectTimeout(SYNC_HTTP_TIMEOUT_MS);
  deviceHttp.setTimeout(SYNC_HTTP_TIMEOUT_MS);

  if (deviceHttp.begin(devUrl)) {
    deviceHttp.addHeader("Content-Type", "application/json");
    deviceHttp.addHeader("X-Hardware-Key", HARDWARE_DEVICE_KEY);
    String clk = getCurrentClockStamp();
    String payload = "{\\"chipId\\":\\"" + chipIdHex + "\\","
                   + "\\"schoolName\\":\\"" + sanitizeJsonText(String(SCHOOL_NAME)) + "\\","
                   + "\\"schoolKey\\":\\"" + normalizeSchoolKey(String(SCHOOL_NAME)) + "\\","
                   + "\\"relayPin\\":" + String(pinSnap) + ","
                   + "\\"firmwareVersion\\":\\"" + String(FW_VERSION) + "\\","
                   + "\\"nvsSaved\\":" + String(nvsSnap ? "true" : "false") + ","
                   + "\\"hardwareManualMode\\":" + String(manSnap ? "true" : "false") + ","
                   + "\\"keypadLocked\\":" + String(lockSnap ? "true" : "false") + ","
                   + (hwModeDirty && hwModeActSnap.length() > 0
                        ? "\\"hwModeActionId\\":\\"" + sanitizeJsonText(hwModeActSnap) + "\\",\\"hwModeChangedAtMs\\":{\\".sv\\":\\"timestamp\\"},"
                        : "")
                   + "\\"syncedActivityCount\\":" + String(slotCntSnap) + ","
                   + "\\"espTimezoneOffsetMin\\":" + String(tzSnap) + ","
                   + (clk.length() > 0 ? "\\"espClockStamp\\":\\"" + clk + "\\"," : "")
                   + "\\"lastSeenMs\\":{\\".sv\\":\\"timestamp\\"}}";
    int pCode = deviceHttp.POST(payload);
    if (pCode >= 200 && pCode < 300) {
      String pResp = deviceHttp.getString();
      syncClockFromRtdbServerTsJson(pResp);
    } else {
      if (hwModeDirty) {
        lockState();
        pendingHwModeReport = true;
        unlockState();
      }
      closeDeviceSocket();
    }
    lastPresencePingMs = millis();
  }
}

void normalizeHHMM(const char* src, char* dst, size_t dstLen) {
  if (!src || strlen(src) == 0) {
    dst[0] = '\\0';
    return;
  }
  int hh = 0, mm = 0;
  if (sscanf(src, "%d:%d", &hh, &mm) == 2 && hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
    snprintf(dst, dstLen, "%02d:%02d", hh, mm);
  } else {
    strlcpy(dst, src, dstLen);
  }
}

void parseOneSlotIntoStaging(JsonObject item, OfflineBellSlot& s) {
  static const char* DAY_NAMES[7] = {"Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"};
  memset(&s, 0, sizeof(OfflineBellSlot));
  strlcpy(s.id, item["id"] | "sched", sizeof(s.id));
  strlcpy(s.title, item["title"] | "Activity", sizeof(s.title));
  normalizeHHMM(item["time"] | "", s.time, sizeof(s.time));
  normalizeHHMM(item["endTime"] | "", s.endTime, sizeof(s.endTime));
  strlcpy(s.profile, item["profile"] | "Studying", sizeof(s.profile));
  strlcpy(s.examDate, item["examDate"] | "", sizeof(s.examDate));
  const char* examStartDate = item["examStartDate"] | "";
  const char* examEndDate = item["examEndDate"] | "";
  if (!examStartDate || strlen(examStartDate) == 0) examStartDate = item["examDate"] | "";
  if (!examEndDate || strlen(examEndDate) == 0) examEndDate = item["examDate"] | "";
  strlcpy(s.examStartDate, examStartDate, sizeof(s.examStartDate));
  strlcpy(s.examEndDate, examEndDate, sizeof(s.examEndDate));
  s.durationSec = (int32_t)(item["durationSec"] | DEFAULT_DURATION_SEC);
  s.enabled     = (item["enabled"] | true) ? 1 : 0;
  s.dayMask     = 0;
  JsonVariant daysVar = item["days"];
  if (daysVar.is<JsonArray>()) {
    for (JsonVariant d : daysVar.as<JsonArray>()) {
      const char* dStr = d.as<const char*>();
      if (!dStr) continue;
      for (int i = 0; i < 7; i++) {
        if (strncasecmp(dStr, DAY_NAMES[i], 3) == 0) {
          s.dayMask |= (1 << i);
          break;
        }
      }
    }
  } else if (daysVar.is<JsonObject>()) {
    for (JsonPair kv : daysVar.as<JsonObject>()) {
      const char* dStr = kv.value().as<const char*>();
      if (!dStr) continue;
      for (int i = 0; i < 7; i++) {
        if (strncasecmp(dStr, DAY_NAMES[i], 3) == 0) {
          s.dayMask |= (1 << i);
          break;
        }
      }
    }
  }
}

// Core 0 ONLY: parses JSON Array OR Object into caller-supplied staging buffer WITHOUT holding sysMutex
int parseSchedulesVariantIntoStaging(JsonVariant schedVar, OfflineBellSlot* dstSlots) {
  int count = 0;
  if (schedVar.is<JsonArray>()) {
    for (JsonObject item : schedVar.as<JsonArray>()) {
      if (count >= MAX_OFFLINE_SLOTS) break;
      if (item.isNull()) continue;
      parseOneSlotIntoStaging(item, dstSlots[count]);
      count++;
    }
  } else if (schedVar.is<JsonObject>()) {
    for (JsonPair kv : schedVar.as<JsonObject>()) {
      if (count >= MAX_OFFLINE_SLOTS) break;
      JsonObject item = kv.value().as<JsonObject>();
      if (item.isNull()) continue;
      parseOneSlotIntoStaging(item, dstSlots[count]);
      count++;
    }
  }
  return count;
}

// Core 0 ONLY
void syncOfflineScheduleCache() {
  lockState();
  bool okToRun = wifiLinkUp && (WiFi.status() == WL_CONNECTED) && deviceAssigned &&
                 (activeSchoolKey.length() >= 2) && (strlen(HARDWARE_DEVICE_KEY) >= 30);
  String schoolKeySnap = activeSchoolKey;
  unlockState();
  if (!okToRun) return;

  // Free secondary socket only if contiguous heap is tight; keep warm pollHttp TLS connection to the API!
  if (ESP.getMaxAllocHeap() < 48000) {
    closeDeviceSocket();
  }

  String schedUrl = String(BACKEND_API_URL) + "/api/esp32/feed/scheduleSync";
  WiFi.setSleep(false); // Full RF speed while downloading full timetable JSON
  pollHttp.setReuse(true);
  pollHttp.setConnectTimeout(SYNC_HTTP_TIMEOUT_MS);
  pollHttp.setTimeout(SYNC_HTTP_TIMEOUT_MS);

  if (pollHttp.begin(schedUrl)) {
    pollHttp.addHeader("X-Hardware-Key", HARDWARE_DEVICE_KEY);
    const char* hdrKeys[] = {"Date"};
    pollHttp.collectHeaders(hdrKeys, 1);
    int code = pollHttp.GET();
    WiFi.setSleep(true);
    if (code == HTTP_CODE_OK) {
      lastSuccessfulPollMs = millis();
      consecutivePollFails = 0;
      syncClockFromHttpDate(pollHttp.header("Date"));
      String body = pollHttp.getString();

      if (body != "null" && body.length() > 10) {
        size_t docCap = (body.length() * 4U) + 2048U;
        if (docCap < 12288U) docCap = 12288U;
        if (docCap > 36864U) docCap = 36864U;
        uint32_t maxBlk = ESP.getMaxAllocHeap();
        if (docCap + 4096U > maxBlk && maxBlk > 12288U) {
          docCap = maxBlk - 4096U;
        }
        DynamicJsonDocument schedDoc(docCap);
        DeserializationError err = deserializeJson(schedDoc, body);
        if (err) {
          Serial.println("[SCHED SYNC] JSON parse error: " + String(err.c_str()) + " (len=" + String(body.length()) + ", cap=" + String(docCap) + ", maxBlk=" + String(ESP.getMaxAllocHeap()) + ")");
          return;
        }
        if (schedDoc.containsKey("schedules") || schedDoc.containsKey("updatedAtMs")) {
          bool autoEn   = schedDoc["autoRingEnabled"] | offlineAutoRing;
          bool svcSch   = (schedDoc.containsKey("serviceLocked") && schedDoc["serviceLocked"].as<bool>());
          int tzMin     = schedDoc["timezoneOffsetMinutes"] | timezoneOffsetMin;
          String prof   = schedDoc["activeProfile"] | cachedActiveProfile;
          double updTs  = schedDoc["updatedAtMs"] | 0.0;
          int stagingCnt = parseSchedulesVariantIntoStaging(schedDoc["schedules"], stagingSlots);

          bool saveAutoDirty = false;
          bool saveSvcSchDirty = false;
          bool saveProfDirty = false;
          bool tzChanged = false;
          bool tsChanged = false;
          bool shouldSwap = false;
          bool shouldReport = false;
          int syncedCnt = 0;

          // Ultra-brief RAM swap under sysMutex (<50us, ZERO NVS inside lock!)
          // Only lock from schedules.json (never unlock from cached schedules snapshot; live.json is authoritative)
          lockState();
          if (svcSch && !serviceLocked) {
            serviceLocked = true;
            saveSvcSchDirty = true;
            pendingLcdRefresh = true;
            pendingCloud.hasStart = false;
            pendingCloud.hasStop = true;
            keypadUnlocked = false;
            keypadBuffer = "";
          }
          if (autoEn != offlineAutoRing) { offlineAutoRing = autoEn; saveAutoDirty = true; }
          if (prof != cachedActiveProfile) { cachedActiveProfile = prof; saveProfDirty = true; }
          if (tzMin != timezoneOffsetMin) { timezoneOffsetMin = tzMin; tzChanged = true; pendingLcdRefresh = true; }

          tsChanged = (updTs > 0.0 && updTs != lastSyncedScheduleTs) || !nvsVerified;
          bool contentChanged = (stagingCnt != offlineSlotCount) ||
            (stagingCnt > 0 && memcmp(offlineSlots, stagingSlots, (size_t)stagingCnt * sizeof(OfflineBellSlot)) != 0);
          shouldReport = tsChanged || contentChanged || (lastSyncedScheduleTs == 0.0);
          shouldSwap = tsChanged || contentChanged;
          if (shouldSwap) {
            if (stagingCnt > 0) {
              memcpy(offlineSlots, stagingSlots, (size_t)stagingCnt * sizeof(OfflineBellSlot));
            }
            offlineSlotCount = stagingCnt;
            if (updTs > 0.0) lastSyncedScheduleTs = updTs;
            if (selectedSlotIdx >= offlineSlotCount) selectedSlotIdx = 0;
            pendingLcdRefresh = true;
          }
          syncedCnt = offlineSlotCount;
          pendingScheduleSync = false;
          unlockState();

          // NVS Flash writes completely OUTSIDE sysMutex so Core 1 never stalls
          if (saveSvcSchDirty) preferences.putBool("svcLocked", svcSch);
          if (saveAutoDirty) preferences.putBool("autoRing", autoEn);
          if (saveProfDirty) preferences.putString("activeProf", prof);
          if (tzChanged) {
            applyTimezoneEnv();
            preferences.putInt("tzOffset", tzMin);
            syncNtpClock(true);
          }
          bool savedOk = nvsVerified;
          if (shouldSwap) {
            savedOk = saveOfflineSlotsToNvsCore0(stagingSlots, stagingCnt);
            lockState();
            nvsVerified = savedOk;
            unlockState();
            if (updTs > 0.0) preferences.putDouble("schedTs", updTs);
            Serial.println("Schedule saved (" + String(syncedCnt) + " activities, EEPROM NVS=" + String(savedOk ? "VERIFIED" : "FAIL") + ").");
            printOfflineSlots();
          }
          if (shouldReport) {
            int cntOut = 0;
            String summary = buildSyncedSummarySnapshot(&cntOut);
            reportSyncedSchedulesToDashboard(cntOut, summary);
          }
        }
      }
    } else {
      Serial.println("[SCHED SYNC] HTTP failed Code=" + String(code) + " | Heap=" + String(ESP.getFreeHeap()) + " MaxBlk=" + String(ESP.getMaxAllocHeap()));
      closePollSocket();
    }
  } else {
    WiFi.setSleep(true);
    Serial.println("[SCHED SYNC] pollHttp.begin() failed | Heap=" + String(ESP.getFreeHeap()) + " MaxBlk=" + String(ESP.getMaxAllocHeap()));
    closePollSocket();
  }
}

// Core 0 ONLY
void pollSchoolBell() {
  static bool pollConfigWarningShown = false;
  lockState();
  bool assignedSnap = deviceAssigned;
  String schoolKeySnap = activeSchoolKey;
  String lastCmdSnap = lastCommandId;
  String lastKpActSnap = lastKeypadActionId;
  bool manualSnap = espManualMode;
  unlockState();

  if (!assignedSnap || schoolKeySnap.length() < 2 || strlen(HARDWARE_DEVICE_KEY) < 30) {
    if (!pollConfigWarningShown) {
      Serial.print("[SYSTEM] API poll skipped: assignment=");
      Serial.print(assignedSnap ? "yes" : "no");
      Serial.print(", schoolKeyPresent=");
      Serial.print(schoolKeySnap.length() >= 2 ? "yes" : "no");
      Serial.print(", deviceKeyLength=");
      Serial.println(strlen(HARDWARE_DEVICE_KEY));
      pollConfigWarningShown = true;
    }
    lockState();
    pendingCloud.hasStop = true;
    unlockState();
    return;
  }
  pollConfigWarningShown = false;
  if (!wifiLinkUp || WiFi.status() != WL_CONNECTED) return;

  String url = String(BACKEND_API_URL) + "/api/esp32/feed/live";
  unsigned long nowPollMs = millis();
  if (lastPollUrl != url || (lastTlsRefreshMs > 0 && nowPollMs - lastTlsRefreshMs >= TLS_REFRESH_INTERVAL_MS)) {
    pollHttp.end();
    lastPollUrl = url;
    lastTlsRefreshMs = nowPollMs;
  }
  if (lastTlsRefreshMs == 0) lastTlsRefreshMs = nowPollMs;
  pollHttp.setReuse(true);
  pollHttp.setConnectTimeout(POLL_HTTP_TIMEOUT_MS);
  pollHttp.setTimeout(POLL_HTTP_TIMEOUT_MS);

  if (!pollHttp.begin(url)) {
    consecutivePollFails++;
    if (consecutivePollFails == 1 || consecutivePollFails == OFFLINE_FAIL_THRESHOLD) {
      Serial.println("[SYSTEM] Could not start API request; verify BACKEND_API_URL.");
    }
    if (consecutivePollFails >= OFFLINE_FAIL_THRESHOLD) {
      systemApiWasOnline = false;
    }
    pollHttp.end();
    return;
  }
  pollHttp.addHeader("X-Hardware-Key", HARDWARE_DEVICE_KEY);
  const char* hdrKeys[] = {"Date"};
  pollHttp.collectHeaders(hdrKeys, 1);
  int httpCode = pollHttp.GET();

  if (httpCode == HTTP_CODE_OK) {
    lastSuccessfulPollMs = millis();
    consecutivePollFails = 0;
    if (!systemApiWasOnline) {
      Serial.println("[SYSTEM] BellCraft API connected; live feed is responding.");
    }
    systemApiWasOnline = true;
    syncClockFromHttpDate(pollHttp.header("Date"));

    String response = pollHttp.getString();
    if (response == "null") return;

    DynamicJsonDocument doc(4096);
    DeserializationError jsonErr = deserializeJson(doc, response);
    if (jsonErr) {
      Serial.println("Live JSON parse error: " + String(jsonErr.c_str()));
      return;
    }

    bool enabled        = doc["enabled"] | true;
    lockState();
    bool prevSvcLocked  = serviceLocked;
    unlockState();
    bool svcLockedIn    = prevSvcLocked;
    if (doc.containsKey("serviceLocked") && !doc["serviceLocked"].isNull()) {
      svcLockedIn = doc["serviceLocked"].as<bool>();
    }
    JsonObject preCmd   = doc["command"];
    String preCmdTitle  = preCmd["title"] | "";
    if (!enabled && preCmdTitle == "SYSTEM LOCKED") {
      svcLockedIn = true;
    }
    bool hasAutoKey     = doc.containsKey("autoRingEnabled") && !doc["autoRingEnabled"].isNull();
    bool autoEn         = hasAutoKey ? doc["autoRingEnabled"].as<bool>() : offlineAutoRing;
    String modeActId    = doc["modeActionId"] | "";
    int tzMin           = doc["timezoneOffsetMinutes"] | timezoneOffsetMin;
    String prof         = doc["activeProfile"] | cachedActiveProfile;
    double schedTs      = doc["schedulesUpdatedAtMs"] | 0.0;
    String linkedSchool = doc["schoolName"] | "";
    String liveTitle    = doc["currentActivityTitle"] | "";
    String liveStart    = doc["currentActivityTime"] | "";
    String liveEnd      = doc["currentActivityEndTime"] | "";
    String liveNxtTitle = doc["nextActivityTitle"] | "";
    String liveNxtTime  = doc["nextActivityTime"] | "";
    String liveNxtDate  = doc["nextActivityDate"] | "";
    bool kpHasFlag      = doc.containsKey("keypadLockEnabled");
    bool kpEnIn         = doc["keypadLockEnabled"] | keypadLockEnabled;
    bool kpHasHash      = doc.containsKey("keypadPinHash");
    String kpHashIn     = doc["keypadPinHash"] | keypadPinHash;
    kpHashIn.toLowerCase();
    int kpAutoIn        = doc["keypadAutoLockSec"] | keypadAutoLockSec;
    bool hasLampEnabled = doc.containsKey("lampControlEnabled") && !doc["lampControlEnabled"].isNull();
    bool lampEnabledIn  = doc["lampControlEnabled"] | LAMP_CONTROL_ENABLED;
    String lampStartIn  = doc["lampStartTime"] | "";
    String lampEndIn    = doc["lampEndTime"] | "";
    if (kpAutoIn < 15) kpAutoIn = 15;
    if (kpAutoIn > 600) kpAutoIn = 600;
    String kpActId      = doc["keypadActionId"] | "";
    String kpActType    = doc["keypadAction"] | "";
    double kpActMs      = doc["keypadActionAtMs"] | 0.0;
    bool saveSvcDirty   = false;
    bool saveEnDirty    = false;
    bool saveAutoDirty  = false;
    bool saveProfDirty  = false;
    bool tzChanged      = false;
    bool saveKpEnDirty  = false;
    bool saveKpHashDirty = false;
    bool saveKpSecDirty = false;
    bool saveKpActDirty = false;
    bool saveLampSettings = false;
    bool lampEnabledSave = false;
    String lampStartSave = "";
    String lampEndSave = "";
    bool saveWebModeDirty = false;
    String saveWebModeVal = "";
    bool webModeDidChange = false;
    bool webModeForceMan  = false;

    lockState();
    if (hasLampEnabled && LAMP_CONTROL_ENABLED && lampEnabledIn != lampControlEnabled) {
      lampControlEnabled = lampEnabledIn;
      saveLampSettings = true;
    }
    if (lampStartIn.length() > 0 && isValidLampTime(lampStartIn.c_str()) &&
        strncmp(lampStartTime, lampStartIn.c_str(), sizeof(lampStartTime)) != 0) {
      strlcpy(lampStartTime, lampStartIn.c_str(), sizeof(lampStartTime));
      saveLampSettings = true;
    }
    if (lampEndIn.length() > 0 && isValidLampTime(lampEndIn.c_str()) &&
        strncmp(lampEndTime, lampEndIn.c_str(), sizeof(lampEndTime)) != 0) {
      strlcpy(lampEndTime, lampEndIn.c_str(), sizeof(lampEndTime));
      saveLampSettings = true;
    }
    lampEnabledSave = lampControlEnabled;
    lampStartSave = String(lampStartTime);
    lampEndSave = String(lampEndTime);
    if (svcLockedIn != serviceLocked) {
      serviceLocked = svcLockedIn;
      saveSvcDirty = true;
      pendingLcdRefresh = true;
      if (serviceLocked) {
        pendingCloud.hasStart = false;
        pendingCloud.hasStop = true;
        keypadBuffer = "";
        keypadUnlocked = false;
      }
    }
    if (enabled != relayGlobalEnabled) { relayGlobalEnabled = enabled; saveEnDirty = true; }
    if (autoEn != offlineAutoRing) { offlineAutoRing = autoEn; saveAutoDirty = true; }
    String lastWebSnap = lastWebModeActionId;
    bool hasPendingHwMode = pendingHwModeReport;
    if (modeActId.startsWith("web-mode-") && modeActId != lastWebSnap) {
      lastWebModeActionId = modeActId;
      saveWebModeDirty = true;
      saveWebModeVal = modeActId;
      bool targetMan = !autoEn;
      if (targetMan != espManualMode) {
        espManualMode = targetMan;
        manualSnap = targetMan;
        pendingSaveManMode = true;
        pendingSecurityReport = true;
        pendingHwModeReport = false;
        pendingCloud.hasStart = false;
        pendingCloud.hasStop = true;
        pendingLcdRefresh = true;
        pendingWebModeNotice = targetMan ? 1 : 2;
        webModeForceMan = targetMan;
        webModeDidChange = true;
      }
    } else if (modeActId.length() == 0 && lastWebSnap.length() == 0 && hasAutoKey && !hasPendingHwMode) {
      bool targetMan = !autoEn;
      if (targetMan != espManualMode) {
        espManualMode = targetMan;
        manualSnap = targetMan;
        pendingSaveManMode = true;
        pendingSecurityReport = true;
        pendingLcdRefresh = true;
        webModeForceMan = targetMan;
        webModeDidChange = true;
      }
    }
    if (prof != cachedActiveProfile) {
      cachedActiveProfile = prof;
      saveProfDirty = true;
      pendingLcdRefresh = true;
    }
    if (kpHasFlag && kpEnIn != keypadLockEnabled) {
      keypadLockEnabled = kpEnIn;
      saveKpEnDirty = true;
      if (kpEnIn) keypadUnlocked = false;
      pendingSecurityReport = true;
    }
    if (kpHasHash && kpHashIn != keypadPinHash && (kpHashIn.length() == 64 || kpHashIn.length() == 0)) {
      keypadPinHash = kpHashIn;
      saveKpHashDirty = true;
      keypadUnlocked = false;
      keypadBuffer = "";
      pendingSecurityReport = true;
    }
    if (kpAutoIn != keypadAutoLockSec) {
      keypadAutoLockSec = kpAutoIn;
      saveKpSecDirty = true;
    }
    if (kpActId.length() > 0 && kpActId != lastKpActSnap) {
      lastKeypadActionId = kpActId;
      saveKpActDirty = true;
      if (kpActType == "unlock" && !serviceLocked) {
        time_t nowEp = time(nullptr);
        bool expiredAct = (nowEp >= 1700000000L && kpActMs > 1700000000000.0 && (((double)nowEp * 1000.0) - kpActMs) > 60000.0);
        if (!expiredAct) {
          keypadUnlocked = true;
          keypadWrongAttempts = 0;
          keypadLockoutUntilMs = 0;
          keypadUnlockUntilMs = millis() + ((unsigned long)keypadAutoLockSec * 1000UL);
          pendingSecurityReport = true;
          pendingKeypadNotice = 1;
        }
      } else if (kpActType == "lock") {
        keypadUnlocked = false;
        keypadUnlockUntilMs = 0;
        pendingSecurityReport = true;
        pendingKeypadNotice = 2;
      }
    }
    if (liveTitle != liveCurrentActTitle || liveStart != liveCurrentActStart || liveEnd != liveCurrentActEnd ||
        liveNxtTitle != liveNextActTitle || liveNxtTime != liveNextActTime || liveNxtDate != liveNextActDate) {
      liveCurrentActTitle = liveTitle;
      liveCurrentActStart = liveStart;
      liveCurrentActEnd   = liveEnd;
      liveNextActTitle    = liveNxtTitle;
      liveNextActTime     = liveNxtTime;
      liveNextActDate     = liveNxtDate;
      pendingLcdRefresh   = true;
    }
    if (tzMin != timezoneOffsetMin) {
      timezoneOffsetMin = tzMin;
      tzChanged = true;
      pendingLcdRefresh = true;
    }
    if (!nvsVerified || (schedTs > 0.0 && schedTs != lastSyncedScheduleTs)) {
      pendingScheduleSync = true;
    }
    if (serviceLocked || (!enabled && !espManualMode)) {
      pendingCloud.hasStart = false;
      pendingCloud.hasStop = true;
    }
    if (linkedSchool.length() > 0 && linkedSchool != lastLinkedSchool) {
      lastLinkedSchool = linkedSchool;
      Serial.println("Linked exclusively to school: " + linkedSchool);
    }
    unlockState();

    // Flash NVS writes OUTSIDE sysMutex
    if (saveSvcDirty) {
      preferences.putBool("svcLocked", svcLockedIn);
      Serial.println(svcLockedIn ? "[BILLING LOCK] SYSTEM LOCKED (OFF by BellCraft Admin)" : "[BILLING LOCK] SYSTEM UNLOCKED (ON by BellCraft Admin)");
      if (hardwareTaskHandle != NULL) {
        xTaskNotifyGive(hardwareTaskHandle);
      }
    }
    if (saveEnDirty) preferences.putBool("relayEn", enabled);
    if (saveAutoDirty) preferences.putBool("autoRing", autoEn);
    if (saveWebModeDirty) preferences.putString("lastWebMode", saveWebModeVal);
    if (webModeDidChange) {
      Serial.println(webModeForceMan
        ? "[WEB SYNC] Dashboard switched Hardware to MANUAL MODE."
        : "[WEB SYNC] Dashboard switched Hardware to AUTOMATIC MODE.");
      if (hardwareTaskHandle != NULL) {
        xTaskNotifyGive(hardwareTaskHandle);
      }
    }
    if (saveProfDirty) preferences.putString("activeProf", prof);
    if (saveKpEnDirty) preferences.putBool("kpEn", kpEnIn);
    if (saveKpHashDirty) {
      preferences.putString("kpHash", kpHashIn);
      Serial.println("[SECURITY] Keypad PIN hash updated & cached to NVS.");
    }
    if (saveLampSettings) {
      bool saved = preferences.putString("lampOn", lampStartSave) > 0;
      saved = preferences.putString("lampOff", lampEndSave) > 0 && saved;
      saved = preferences.putBool("lampEn", lampEnabledSave) && saved;
      if (!saved) {
        Serial.println("[LAMP NVS] Failed to save updated lamp settings.");
      } else {
        Serial.println("[LAMP NVS] Updated schedule saved.");
      }
    }
    if (saveKpSecDirty) preferences.putInt("kpLockSec", kpAutoIn);
    if (saveKpActDirty) preferences.putString("lastKpAct", kpActId);
    if (tzChanged) {
      applyTimezoneEnv();
      preferences.putInt("tzOffset", tzMin);
      syncNtpClock(true);
    }
    if (svcLockedIn || !enabled) return;

    JsonObject cmd   = doc["command"];
    bool ringNow     = cmd["ringNow"] | false;
    String commandId = cmd["commandId"] | "";
    String trigType  = cmd["triggerType"] | "Automatic";
    String cmdTitle  = cmd["title"] | "School Bell";
    String cmdProf   = cmd["profile"] | "";
    int duration     = cmd["durationSec"] | DEFAULT_DURATION_SEC;

    bool isManualOrTest = (trigType == "Manual" || trigType == "Test");
    if (manualSnap && !isManualOrTest) {
      if (ringNow && commandId.length() > 0 && commandId != lastCmdSnap) {
        saveCommandId(commandId);
        Serial.println("[MANUAL MODE] Blocked Auto command: " + commandId + " (" + cmdTitle + ")");
      }
      return;
    }

    if (ringNow && commandId.length() > 0 && commandId != lastCmdSnap) {
      time_t nowEpoch = time(nullptr);
      if (!isManualOrTest && nowEpoch < 1700000000L && millis() < 12000) {
        return;
      }
      double cmdExpiryMs = cmd["expiresAtMs"] | 0.0;
      if (cmdExpiryMs < 1700000000000.0 && cmd.containsKey("triggeredAtMs")) {
        double trigMs = cmd["triggeredAtMs"] | 0.0;
        if (trigMs > 1700000000000.0) {
          cmdExpiryMs = trigMs + ((double)duration * 1000.0);
        }
      }
      if (nowEpoch >= 1700000000L && cmdExpiryMs > 1700000000000.0) {
        double nowEpochMs = (double)nowEpoch * 1000.0;
        double graceMs = isManualOrTest ? 45000.0 : 35000.0;
        if (nowEpochMs > (cmdExpiryMs + graceMs)) {
          saveCommandId(commandId);
          Serial.println("[PRE-FLIGHT] Skipped expired cloud command: " + commandId);
          return;
        }
      }
      bool singlePulse = cmd["singlePulse"] | false;
      bool isExamBell = !singlePulse && (isExamProfileStr(cmdProf.c_str()) || (trigType == "Automatic" && isExamProfileStr(prof.c_str())));
      String curStamp = getCurrentClockStamp();
      lockState();
      if (!isManualOrTest && !singlePulse && curStamp.length() >= 16 &&
          (curStamp == lastOnlineTriggerMinute || curStamp == lastOfflineMinuteKey)) {
        unlockState();
        saveCommandId(commandId);
        Serial.println("[SINGLE-BELL] Ignored duplicate minute bell (" + curStamp + "): " + commandId);
        return;
      }
      pendingCloud.hasStart       = true;
      pendingCloud.hasStop        = false;
      pendingCloud.isExam         = isExamBell;
      pendingCloud.isManualOrTest = isManualOrTest;
      pendingCloud.durationSec    = duration;
      pendingCloud.commandId      = commandId;
      pendingCloud.title          = cmdTitle;
      pendingAckCmdId             = commandId;
      if (!isManualOrTest && !singlePulse && curStamp.length() >= 16) lastOnlineTriggerMinute = curStamp;
      unlockState();
      if (hardwareTaskHandle != NULL) {
        xTaskNotifyGive(hardwareTaskHandle);
      }
    } else if (!ringNow && ringing && commandId.startsWith("stop-")) {
      lockState();
      pendingCloud.hasStop = true;
      unlockState();
      if (hardwareTaskHandle != NULL) {
        xTaskNotifyGive(hardwareTaskHandle);
      }
    }
  } else {
    consecutivePollFails++;
    closePollSocket();
    if (consecutivePollFails >= OFFLINE_FAIL_THRESHOLD) {
      systemApiWasOnline = false;
    }
    if (consecutivePollFails == 1 || consecutivePollFails == OFFLINE_FAIL_THRESHOLD) {
      Serial.print("[SYSTEM] API poll failed (Code ");
      Serial.print(httpCode);
      if (consecutivePollFails >= OFFLINE_FAIL_THRESHOLD) {
        Serial.println(") - Autonomous EEPROM Failover ARMED immediately!");
      } else {
        Serial.println(")");
      }
    }
  }
}

// Core 0 FreeRTOS Task — Network, Cloud Polling & ALL NVS Flash Storage (never stalls Core 1!)
void networkSyncTask(void* pvParameters) {
  (void)pvParameters;
  for (;;) {
    maintainWiFi();
    unsigned long nowMs = millis();

    // Flush deferred NVS flags from Core 1 asynchronously without locking Core 1
    bool doSaveCmd = false;
    String cmdSnap = "";
    bool doSaveMan = false;
    bool manSnap = false;
    bool doSaveModeAct = false;
    uint32_t seqSnap = 0;
    lockState();
    if (pendingSaveLastCmd) { pendingSaveLastCmd = false; doSaveCmd = true; cmdSnap = lastCommandId; }
    if (pendingSaveManMode) { pendingSaveManMode = false; doSaveMan = true; manSnap = espManualMode; }
    if (pendingSaveModeAct) { pendingSaveModeAct = false; doSaveModeAct = true; seqSnap = hwModeSeq; }
    unlockState();
    if (doSaveCmd) preferences.putString("lastCmd", cmdSnap);
    if (doSaveMan) preferences.putBool("manMode", manSnap);
    if (doSaveModeAct) preferences.putUInt("hwModeSeq", seqSnap);

    if (wifiLinkUp && WiFi.status() == WL_CONNECTED) {
      processPendingKeypadPinChange();
      syncNtpClock(false);
      unsigned long pollInterval = (consecutivePollFails >= OFFLINE_FAIL_THRESHOLD)
        ? OFFLINE_POLL_RETRY_MS
        : (consecutivePollFails > 0 ? FAST_RETRY_INTERVAL_MS : POLL_INTERVAL_MS);
      bool ranHeavySyncThisPass = false;

      if (!firstPollAttempted || (nowMs - lastPollMs >= pollInterval)) {
        firstPollAttempted = true;
        lastPollMs = nowMs;
        pollSchoolBell();
      }

      lockState();
      String ackId = pendingAckCmdId;
      bool needSched = pendingScheduleSync;
      double schedTsSnap = lastSyncedScheduleTs;
      bool nvsSnap = nvsVerified;
      unlockState();

      if (ackId.length() > 0 && !ringing && consecutivePollFails == 0 &&
          (lastAckAttemptMs == 0 || nowMs - lastAckAttemptMs >= 1500)) {
        lastAckAttemptMs = nowMs;
        if (sendCommandAck(ackId)) {
          lockState();
          if (pendingAckCmdId == ackId) pendingAckCmdId = "";
          unlockState();
        }
        ranHeavySyncThisPass = true;
      }
      if (!ranHeavySyncThisPass && !ringing && consecutivePollFails == 0 && (lastHeartbeatMs == 0 || nowMs - lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS)) {
        lastHeartbeatMs = nowMs;
        syncDeviceHeartbeat();
        lastPresencePingMs = millis();
        if (schedTsSnap == 0.0 || !nvsSnap) {
          lockState();
          pendingScheduleSync = true;
          unlockState();
        }
        ranHeavySyncThisPass = true;
      }
      if (!ranHeavySyncThisPass && !ringing && needSched && consecutivePollFails == 0 && (lastSchedSyncTryMs == 0 || nowMs - lastSchedSyncTryMs >= 5000)) {
        lastSchedSyncTryMs = nowMs;
        syncOfflineScheduleCache();
        lastPresencePingMs = millis();
        ranHeavySyncThisPass = true;
      }
      if (!ranHeavySyncThisPass && consecutivePollFails == 0 && (pendingSecurityReport || pendingHwModeReport || (nowMs - lastPresencePingMs >= PRESENCE_PING_INTERVAL_MS))) {
        lastPresencePingMs = nowMs;
        sendFastPresencePing();
      }
    }

    // Keep RTC RAM & NVS clock checkpoint updated while running
    time_t curEp = time(nullptr);
    if (curEp >= 1700000000L) {
      if (nowMs - lastRtcRamSaveMs >= 1000) {
        lastRtcRamSaveMs = nowMs;
        rtcLastEpoch = curEp;
        rtcClockMagic = 0xBC202601UL;
      }
      if (nowMs - lastNvsClockSaveMs >= NVS_CLOCK_SAVE_MS) {
        saveNvsClockCheckpoint(curEp);
      }
    }

    vTaskDelay(pdMS_TO_TICKS(35)); // Let Core 0 sleep coolly between network cycles
  }
}

// Core 1 ONLY — Autonomous EEPROM timetable engine (runs immediately when network/WiFi drops!)
void checkOfflineSchedule() {
  unsigned long nowMs = millis();
  if (nowMs - lastOfflineCheckMs < 250) return;
  lastOfflineCheckMs = nowMs;

  if (serviceLocked || espManualMode || !deviceAssigned || activeSchoolKey.length() < 2) return;

  bool networkDown = isNetworkOfflineNow();

  // Offline EEPROM Failover: when Wi-Fi/internet is OFF, ALWAYS run EEPROM schedules (unless Button 1 Manual Mode is ON or Master Relay is OFF).
  // When ONLINE, respect web autoRingEnabled so Web Manual mode isn't overridden by local backup.
  if (!relayGlobalEnabled || (!networkDown && !offlineAutoRing)) {
    if (networkDown && (!wasOfflineMode || nowMs - lastOfflineLogMs >= 15000)) {
      wasOfflineMode = true;
      lastOfflineLogMs = nowMs;
      Serial.println("[OFFLINE] Skipped EEPROM auto-ring: masterRelayEnabled=0");
    }
    return;
  }

  time_t nowEpoch = time(nullptr);
  if (nowEpoch < 1700000000L) {
    if (networkDown && (!wasOfflineMode || nowMs - lastOfflineLogMs >= 15000)) {
      wasOfflineMode = true;
      lastOfflineLogMs = nowMs;
      Serial.println("[OFFLINE MODE] No valid clock yet (connect WiFi once or attach DS3231 I2C RTC on 0x68).");
    }
    return;
  }

  struct tm t;
  localtime_r(&nowEpoch, &t);

  static const char* DAY_NAMES[7] = {"Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"};
  String todayDay = String(DAY_NAMES[t.tm_wday]);

  char dateBuf[11];
  snprintf(dateBuf, sizeof(dateBuf), "%04d-%02d-%02d", t.tm_year + 1900, t.tm_mon + 1, t.tm_mday);

  char hmBuf[6];
  snprintf(hmBuf, sizeof(hmBuf), "%02d:%02d", t.tm_hour, t.tm_min);

  char hmsBuf[9];
  snprintf(hmsBuf, sizeof(hmsBuf), "%02d:%02d:%02d", t.tm_hour, t.tm_min, t.tm_sec);

  if (networkDown) {
    if (!wasOfflineMode || nowMs - lastOfflineLogMs >= 15000) {
      wasOfflineMode = true;
      lastOfflineLogMs = nowMs;
      Serial.println("[OFFLINE EEPROM] Armed | Clock: " + String(dateBuf) + " " + String(hmsBuf) + " (" + todayDay + ") | Profile: " + cachedActiveProfile + " | Slots: " + String(offlineSlotCount));
    }
  } else {
    wasOfflineMode = false;
  }

  String curStamp = String(dateBuf) + " " + String(hmBuf);
  lockState();
  String onlineMinSnap  = lastOnlineTriggerMinute;
  String offlineMinSnap = lastOfflineMinuteKey;
  String lastCmdSnap    = lastCommandId;
  String activeProfile  = cachedActiveProfile.length() > 0 ? cachedActiveProfile : String("Studying");
  int slotCnt = offlineSlotCount;
  unlockState();

  if (slotCnt == 0) return;

  bool activeIsExam = isExamProfileStr(activeProfile.c_str());

  String matchedCmd = "";
  String matchedTitle = "";
  int matchedDur = DEFAULT_DURATION_SEC;
  bool matchedExam = false;
  int matchedPriority = 0; // 3 = start, 2 = end, 1 = exact 1/2 total exam time
  String matchedTrigKey = "";
  bool matchedIsHalf = false;

  lockState();
  for (int i = 0; i < offlineSlotCount; i++) {
    const OfflineBellSlot& s = offlineSlots[i];
    if (!s.enabled) continue;
    bool slotIsExam = isExamProfileStr(s.profile);
    if (slotIsExam != activeIsExam) continue;

    time_t examStartAt = 0;
    time_t examEndAt = 0;
    bool dayMatches = false;
    if (slotIsExam) {
      examStartAt = scheduleDateTimeEpoch(
        strlen(s.examStartDate) == 10 ? s.examStartDate : s.examDate, s.time);
      examEndAt = scheduleDateTimeEpoch(
        strlen(s.examEndDate) == 10 ? s.examEndDate : s.examDate,
        strlen(s.endTime) == 5 ? s.endTime : s.time);
      dayMatches = examStartAt > 0 && examEndAt > examStartAt &&
        nowEpoch >= examStartAt && nowEpoch <= examEndAt + 15;
    } else {
      bool overnight = strlen(s.endTime) == 5 && strcmp(s.endTime, s.time) < 0;
      if (overnight && strcmp(hmBuf, s.endTime) <= 0) {
        int previousWday = (t.tm_wday + 6) % 7;
        dayMatches = (s.dayMask & (1 << previousWday)) != 0;
      } else {
        dayMatches = (s.dayMask & (1 << t.tm_wday)) != 0;
      }
    }
    if (!dayMatches) continue;

    const char* triggerKind = "";
    int candPriority = 0;
    bool candExam = false;
    int candDur = (int)s.durationSec;
    String candTitle = String(s.title);
    String candTrigKey = "";
    bool candIsHalf = false;

    // Single bell per minute: never trigger both End of activity 1 and Start of activity 2 at the same HH:MM!
    bool minuteFree = (curStamp != offlineMinSnap) && (curStamp != onlineMinSnap);
    bool allowStartEnd = minuteFree && (networkDown || t.tm_sec >= 6);

    bool examStartDue = slotIsExam && examStartAt > 0 &&
      nowEpoch >= examStartAt && nowEpoch <= examStartAt + 15;
    bool examEndDue = slotIsExam && examEndAt > 0 &&
      nowEpoch >= examEndAt && nowEpoch <= examEndAt + 15;

    if (allowStartEnd && slotIsExam && examStartDue) {
      triggerKind = "start";
      candPriority = 3;
      candExam = true;
      candTrigKey = String(s.id) + "-start-" + String((long)examStartAt);
    } else if (allowStartEnd && slotIsExam && examEndDue) {
      triggerKind = "end";
      candPriority = 2;
      candExam = true;
      candTrigKey = String(s.id) + "-end-" + String((long)examEndAt);
    } else if (allowStartEnd && !slotIsExam && strcmp(s.time, hmBuf) == 0) {
      triggerKind = "start";
      candPriority = 3; // Prefer starting activity title when end == next start (e.g. 12:30)
      candTrigKey = String(dateBuf) + "-" + String(hmBuf) + "-min";
    } else if (allowStartEnd && !slotIsExam && strlen(s.endTime) == 5 && strcmp(s.endTime, s.time) != 0 && strcmp(s.endTime, hmBuf) == 0) {
      triggerKind = "end";
      candPriority = 2;
      candTrigKey = String(dateBuf) + "-" + String(hmBuf) + "-min";
    } else if (slotIsExam && examStartAt > 0 && examEndAt > examStartAt) {
      time_t halfwayAt = examStartAt + ((examEndAt - examStartAt) / 2);
      bool webAlreadyHalf = lastCmdSnap.indexOf(String(s.id) + "-half") >= 0;
      bool halfWindowOk = networkDown
        ? (nowEpoch >= halfwayAt && nowEpoch <= halfwayAt + 15)
        : (!webAlreadyHalf && nowEpoch >= halfwayAt + 6 && nowEpoch <= halfwayAt + 15);
      if (halfWindowOk) {
        long totalSec = (long)(examEndAt - examStartAt);
        triggerKind = "half";
        candPriority = 1;
        candExam = false;
        candDur = 1;
        candTitle = String(s.title) + " (1/2)";
        candTrigKey = String(s.id) + "-half-" + String((long)halfwayAt) + "-" + String(totalSec);
        candIsHalf = true;
      }
    }

    if (triggerKind[0] != '\\0' && candPriority > matchedPriority) {
      bool alreadyRan = candIsHalf ? (candTrigKey == lastHalfTriggerKey) : (candTrigKey == lastOfflineTriggerKey);
      if (!alreadyRan) {
        matchedPriority = candPriority;
        matchedTrigKey = candTrigKey;
        matchedIsHalf = candIsHalf;
        matchedCmd = String(networkDown ? "offline-" : "auto-esp-") + candTrigKey;
        matchedExam = candExam;
        matchedDur = candDur;
        matchedTitle = candTitle;
        if (candPriority == 3) break; // Found starting slot; scan still stops immediately without ringing again for End
      }
    }
  }
  if (matchedTrigKey.length() > 0) {
    if (matchedIsHalf) {
      lastHalfTriggerKey = matchedTrigKey;
    } else {
      lastOfflineTriggerKey = matchedTrigKey;
      lastOfflineMinuteKey = curStamp;
    }
  }
  unlockState();

  if (matchedCmd.length() > 0) {
    Serial.println(String(networkDown ? "[OFFLINE EEPROM] " : "[AUTONOMOUS] ") + "Verified bell trigger -> " + matchedTitle + " (" + String(matchedDur) + "s) at " + String(hmsBuf));
    startBell(matchedCmd, matchedDur, matchedExam, matchedTitle);
  }
}

// Core 1 FreeRTOS Task — Real-time Hardware, Interrupt Buttons, Relay, LEDs, LCD & Offline EEPROM
void hardwareControlTask(void* pvParameters) {
  (void)pvParameters;
  for (;;) {
    if (pendingRtcWrite) {
      pendingRtcWrite = false;
      writeTimeToExternalRtc(time(nullptr));
    }
    if (isrBtn1Touched || isrBtn2Touched || isrBtn3Touched) {
      isrBtn1Touched = false;
      isrBtn2Touched = false;
      isrBtn3Touched = false;
    }
    checkHardwareButtons();
    pollHardwareKeypad();
    checkRingDuration();
    updateLampSchedule(time(nullptr));
    applyPendingCloudCommands();
    checkOfflineSchedule();
    updateStatusLeds();
    updateLcd(false);
    // Sleep up to 12ms cleanly (saves power/heat) OR wake instantaneously in microseconds on GPIO button ISR!
    ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(12));
  }
}

void setup() {
  setCpuFrequencyMhz(160); // 160MHz cuts ESP32 CPU heat/power ~35% while keeping TLS + RTOS blazing fast
  Serial.begin(115200);
  delay(200);
  Serial.println("BellCraft Automatic School Bell - ESP32 Firmware V2.46 (Verified PIN Save + Wi-Fi Recovery)");
  sysMutex = xSemaphoreCreateMutex();
  initializeHardwareIndicators();
  initializeRelay();
  initializeLampRelay();
  chipIdHex = getEsp32ChipId();
  Serial.println("Detected ESP32 Chip ID: " + chipIdHex);
  Serial.println("Configured School: " + String(SCHOOL_NAME));
  activeSchoolKey = normalizeSchoolKey(String(SCHOOL_NAME));

  if (preferences.begin("bellcraft", false)) {
    lastCommandId        = preferences.getString("lastCmd", "");
    lastKeypadActionId   = preferences.getString("lastKpAct", "");
    lastWebModeActionId  = preferences.getString("lastWebMode", "");
    hwModeSeq            = preferences.getUInt("hwModeSeq", 0);
    cachedActiveProfile  = preferences.getString("activeProf", "Studying");
    offlineAutoRing      = preferences.getBool("autoRing", true);
    espManualMode        = preferences.getBool("manMode", false);
    relayGlobalEnabled   = preferences.getBool("relayEn", true);
    serviceLocked        = preferences.getBool("svcLocked", false);
    if (serviceLocked) {
      setRelayHardware(false);
      Serial.println("[BILLING LOCK] Booted in SYSTEM LOCKED state (OFF by BellCraft Admin).");
    }
    keypadLockEnabled    = preferences.getBool("kpEn", false);
    keypadPinHash        = preferences.getString("kpHash", "");
    keypadPinHash.toLowerCase();
    keypadAutoLockSec    = preferences.getInt("kpLockSec", 45);
    if (keypadAutoLockSec < 15 || keypadAutoLockSec > 600) keypadAutoLockSec = 45;
    keypadUnlocked       = false; // Always boot locked when Keypad Lock is enabled
    timezoneOffsetMin    = preferences.getInt("tzOffset", timezoneOffsetMin);
    lastSyncedScheduleTs = preferences.getDouble("schedTs", 0.0);
    loadLampSettingsFromNvs();
    String savedSchoolK  = preferences.getString("schoolKey", "");
    if (activeSchoolKey.length() < 2 && savedSchoolK.length() >= 2) {
      activeSchoolKey = savedSchoolK;
      deviceAssigned = preferences.getBool("assigned", true);
    } else if (activeSchoolKey.length() >= 2) {
      preferences.putString("schoolKey", activeSchoolKey);
      deviceAssigned = preferences.getBool("assigned", true);
    }
    loadOfflineSlotsFromNvs();
    restoreClockOfflineFallback();
    if (offlineSlotCount > 0) {
      Serial.println("Offline schedule loaded from Flash EEPROM/NVS (" + String(offlineSlotCount) + " slots, NVS=" + String(nvsVerified ? "VERIFIED" : "WARN") + ").");
      printOfflineSlots();
    }
    if (keypadLockEnabled && keypadPinHash.length() == 64) {
      Serial.println("[SECURITY] Hardware Keypad Lock ARMED (PIN hash cached in NVS).");
    }
  }

  WiFi.onEvent(onWiFiEvent);
  updateLcd(true);
  connectWiFi();

  // Pin Hardware Real-Time Task strictly to Core 1 (Priority 3) & Network/Storage Task strictly to Core 0 (Priority 1)
  xTaskCreatePinnedToCore(hardwareControlTask, "hwCore1",  6144, NULL, 3, &hardwareTaskHandle, 1);
  xTaskCreatePinnedToCore(networkSyncTask,     "netCore0", 12288, NULL, 1, &networkTaskHandle,  0);

  // Hardware falling-edge interrupts wake Core 1 task in microseconds on button touch
  attachInterrupt(digitalPinToInterrupt(BTN1_MANUAL_PIN), onBtn1FallISR, FALLING);
  attachInterrupt(digitalPinToInterrupt(BTN2_UP_PIN),     onBtn2FallISR, FALLING);
  attachInterrupt(digitalPinToInterrupt(BTN3_DOWN_PIN),   onBtn3FallISR, FALLING);
}

void loop() {
  // All tasks run on dedicated Core 1 (hardwareControlTask) and Core 0 (networkSyncTask)
  vTaskDelay(pdMS_TO_TICKS(10000));
}`;
              return (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 overflow-hidden">
    {!hardwareKeyIsValid && (
      <p className="border-b border-amber-800 bg-amber-950/40 px-4 py-2 text-[11px] text-amber-200">
        This school has no valid hardware key. Save its lamp settings or sync the
        school before copying firmware.
      </p>
    )}
                  <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-cyan-300 truncate">
                      Feed: {REALTIME_DB_URL}/hardwareFeeds/
                      {safeHardwareDeviceKey || '<SELECT A SCHOOL WITH A DEVICE KEY>'}/live.json
                    </span>
                    <button
                      type="button"
                      disabled={!backendUrlIsReachable || !hardwareKeyIsValid}
                      onClick={() => handleCopyValue('esp32-sketch', sketch)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white cursor-pointer shrink-0"
                    >
                      {copiedKeyLabel === 'esp32-sketch' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Sketch</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="p-4 text-[11px] font-mono leading-relaxed overflow-x-auto text-slate-200">
                    {sketch}
                  </pre>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
