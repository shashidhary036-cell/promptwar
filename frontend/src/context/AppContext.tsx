import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient, ApiError, getStoredToken, setStoredToken } from '../services/apiClient';
import { dataService } from '../services/dataService';
import {
  AuditLogEntry,
  CampusDesk,
  CampusZone,
  ClaimRecord,
  DraftReport,
  FoundItem,
  FraudReport,
  LanguageCode,
  LostReport,
  MatchCandidate,
  NotificationItem,
  UserProfile,
  UserRole,
} from '../types/domain';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}

const DEMO_CREDENTIALS: Record<string, { email: string; password: string }> = {
  student: { email: 'arjun.reddy@campus.edu.in', password: 'Reclaim@123' },
  staff: { email: 'mohan.security@campus.edu.in', password: 'Reclaim@123' },
  security: { email: 'mohan.security@campus.edu.in', password: 'Reclaim@123' },
  admin: { email: 'kavitha.menon@campus.edu.in', password: 'Reclaim@123' },
};

const EMPTY_GUEST_USER: UserProfile = {
  id: 'guest',
  name: 'Campus Visitor',
  rollNo: 'GUEST',
  department: 'Visitor Access',
  role: 'guest',
  status: 'ACTIVE',
  campusEmail: '',
  altRecoveryEmail: '',
  altPhone: '',
  preferredLang: 'en',
  trustScore: 80,
  fraudStrikes: 0,
  karmaPoints: 0,
  activeRecoveries: 0,
  joinedAt: 'Today',
  registeredBelongings: [],
};

interface AppContextValue {
  isMockPrototype: boolean;
  backendConnected: boolean;
  backendMode: string;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  isOfflineSimulated: boolean;
  setIsOfflineSimulated: (v: boolean) => void;
  aiDegradedMode: boolean;
  setAiDegradedMode: (v: boolean) => void;

  isAuthenticated: boolean;
  currentUser: UserProfile;
  loginWithCredentials: (email: string, password: string) => Promise<{ ok: boolean; role?: UserRole; error?: string }>;
  loginAsRole: (role: UserRole, customEmail?: string) => Promise<void>;
  registerUser: (payload: {
    name: string;
    rollNo: string;
    department: string;
    campusEmail: string;
    password: string;
    role?: 'student' | 'staff';
    altRecoveryEmail: string;
    altPhone: string;
    preferredLang: LanguageCode;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  addRegisteredBelonging: (item: { label: string; category: LostReport['category']; serialHint: string; color: string }) => Promise<void>;

  users: UserProfile[];
  zones: CampusZone[];
  desks: CampusDesk[];
  lostReports: LostReport[];
  publicLostReports: LostReport[];
  foundItems: FoundItem[];
  publicFoundItems: FoundItem[];
  hiddenValuablesCount: number;
  matches: MatchCandidate[];
  claims: ClaimRecord[];
  notifications: NotificationItem[];
  fraudReports: FraudReport[];
  auditLogs: AuditLogEntry[];
  drafts: DraftReport[];

  refreshAll: () => Promise<void>;
  saveDraft: (draft: DraftReport) => void;
  deleteDraft: (id: string) => void;
  submitLostReport: (
    report: Omit<LostReport, 'id' | 'trackingCode' | 'createdAt' | 'status' | 'snapshotLocked'> & {
      idempotencyKey?: string;
      contactPreference?: 'CAMPUS_EMAIL' | 'CAMPUS_EMAIL_AND_ALT' | 'SECURITY_DESK_ONLY';
      altContact?: string;
      imageFile?: File | null;
      isReferenceStock?: boolean;
    }
  ) => Promise<LostReport>;
  editLostReport: (
    id: string,
    patch: { itemName?: string; description?: string; colour?: string; brand?: string; location?: string; distinctivePrivateFeatures?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteLostReport: (id: string) => Promise<{ ok: boolean; error?: string }>;
  submitFoundItem: (
    item: Omit<FoundItem, 'id' | 'assetTagCode' | 'foundAt' | 'exifStripped' | 'piiRedacted' | 'aiStatus'> & {
      idempotencyKey?: string;
      keepingOrDeposited?: 'KEPT_BY_FINDER' | 'DEPOSITED_SECURITY' | 'DROP_BOX';
      imageFile?: File | null;
    }
  ) => Promise<FoundItem>;
  closeLostReport: (id: string) => Promise<void>;
  dismissMatch: (matchId: string) => Promise<void>;
  submitBlindVerification: (
    matchId: string,
    answers: { question: string; answer: string }[]
  ) => Promise<{ ok: boolean; claim?: ClaimRecord; error?: string }>;

  authorizeProxy: (claimId: string, proxyName: string, proxyRollNo: string) => Promise<void>;
  extendPickupHold: (claimId: string, days: number) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;

  adminApproveClaim: (claimId: string, note: string) => Promise<void>;
  adminRejectClaim: (claimId: string, reason: string, addStrike: boolean) => Promise<void>;
  adminRevokeClaim: (claimId: string, reason: string) => Promise<void>;
  securityCompleteHandover: (claimId: string, collectorIdInput: string, checksPassed: string[]) => Promise<void>;
  securityTransferDesk: (foundItemId: string, newDeskId: string, newShelf: string) => Promise<void>;
  updateUserStatus: (userId: string, status: UserProfile['status']) => Promise<void>;
  updateFraudStatus: (fraudId: string, status: FraudReport['status']) => Promise<void>;
  flagReportAsResolved: (lostId: string, status: LostReport['status']) => Promise<void>;

  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const staticCampusMeta = useMemo(() => dataService.loadInitialDataset(), []);

  const [backendConnected, setBackendConnected] = useState(false);
  const [backendMode, setBackendMode] = useState('Connecting...');
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [isOfflineSimulated, setIsOfflineSimulated] = useState(false);
  const [aiDegradedMode, setAiDegradedMode] = useState(false);

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile>(EMPTY_GUEST_USER);

  const [zones] = useState<CampusZone[]>(staticCampusMeta.zones);
  const [desks] = useState<CampusDesk[]>(staticCampusMeta.desks);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [lostReports, setLostReports] = useState<LostReport[]>([]);
  const [publicLostReports, setPublicLostReports] = useState<LostReport[]>([]);
  const [foundItems, setFoundItems] = useState<FoundItem[]>([]);
  const [publicFoundItems, setPublicFoundItems] = useState<FoundItem[]>([]);
  const [hiddenValuablesCount, setHiddenValuablesCount] = useState(0);
  const [matches, setMatches] = useState<MatchCandidate[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [fraudReports, setFraudReports] = useState<FraudReport[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [drafts, setDrafts] = useState<DraftReport[]>(() => dataService.loadDrafts());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const existing = toastTimersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    const timerId = window.setTimeout(() => {
      toastTimersRef.current.delete(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
    toastTimersRef.current.set(id, timerId);
  }, []);

  const fetchPublicBoards = useCallback(async () => {
    try {
      const [pubFound, pubLost] = await Promise.all([
        apiClient.get<{ items: FoundItem[]; hiddenValuablesCount: number }>('/api/found-items/public'),
        apiClient.get<{ items: LostReport[] }>('/api/lost-items/public'),
      ]);
      setPublicFoundItems(pubFound.items);
      setHiddenValuablesCount(pubFound.hiddenValuablesCount);
      setPublicLostReports(pubLost.items);
    } catch {
      // Handled gracefully
    }
  }, []);

  const fetchAuthedData = useCallback(async (role: UserRole) => {
    try {
      const isPrivileged = role === 'admin' || role === 'staff' || role === 'security';
      const baseCalls = await Promise.all([
        apiClient.get<{ items: LostReport[] }>('/api/lost-items?limit=100'),
        apiClient.get<{ items: FoundItem[] }>('/api/found-items?limit=100'),
        apiClient.get<{ items: MatchCandidate[] }>('/api/matches'),
        apiClient.get<{ items: ClaimRecord[] }>('/api/recovery-requests'),
        apiClient.get<{ items: NotificationItem[] }>('/api/notifications'),
      ]);
      setLostReports(baseCalls[0].items);
      setFoundItems(baseCalls[1].items);
      setMatches(baseCalls[2].items);
      setClaims(baseCalls[3].items);
      setNotifications(baseCalls[4].items);

      if (isPrivileged) {
        const adminCalls = await Promise.all([
          apiClient.get<{ items: UserProfile[] }>('/api/admin/users'),
          apiClient.get<{ items: FraudReport[] }>('/api/admin/fraud'),
          apiClient.get<{ items: AuditLogEntry[] }>('/api/admin/audit-logs'),
        ]);
        setUsers(adminCalls[0].items);
        setFraudReports(adminCalls[1].items);
        setAuditLogs(adminCalls[2].items);
      } else {
        setUsers([]);
        setFraudReports([]);
        setAuditLogs([]);
      }
    } catch {
      // Handled per caller
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await fetchPublicBoards();
    if (isAuthenticated && currentUser.role !== 'guest') {
      await fetchAuthedData(currentUser.role);
    }
  }, [fetchPublicBoards, fetchAuthedData, isAuthenticated, currentUser.role]);

  // Initial bootstrap against real PostgreSQL backend
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const health = await apiClient.get<{ status: string; databaseMode: string; aiMode: string }>('/api/health');
        if (!mounted) return;
        setBackendConnected(health.status === 'ok');
        setBackendMode(health.databaseMode);
        setAiDegradedMode(health.aiMode === 'SQL_FALLBACK');
        await fetchPublicBoards();

        // Check existing session or token; if none, auto-sign in demo student only if token exists
        if (getStoredToken()) {
          try {
            const me = await apiClient.get<{ user: UserProfile }>('/api/auth/me');
            if (mounted && me.user) {
              setCurrentUser(me.user);
              setLanguage(me.user.preferredLang || 'en');
              setIsAuthenticated(true);
              await fetchAuthedData(me.user.role);
            }
          } catch {
            setStoredToken(null);
          }
        }
      } catch {
        if (!mounted) return;
        setBackendConnected(false);
        setBackendMode('Offline');
      }
    })();
    return () => {
      mounted = false;
    };
  }, [fetchPublicBoards, fetchAuthedData]);

  const loginWithCredentials = async (email: string, password: string) => {
    try {
      const res = await apiClient.post<{ token: string; user: UserProfile }>('/api/auth/login', {
        email,
        password,
      });
      setStoredToken(res.token);
      setCurrentUser(res.user);
      setLanguage(res.user.preferredLang || 'en');
      setIsAuthenticated(true);
      await Promise.all([fetchPublicBoards(), fetchAuthedData(res.user.role)]);
      pushToast({
        type: 'success',
        title: `Signed in as ${res.user.name}`,
        description: `${res.user.role.toUpperCase()} • Real PostgreSQL Session Active`,
      });
      return { ok: true, role: res.user.role };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Login failed.';
      return { ok: false, error: msg };
    }
  };

  const loginAsRole = async (role: UserRole, customEmail?: string) => {
    const creds = DEMO_CREDENTIALS[role] ?? DEMO_CREDENTIALS.student;
    const emailToUse = customEmail || creds.email;
    const res = await loginWithCredentials(emailToUse, creds.password);
    if (!res.ok) {
      pushToast({ type: 'error', title: 'Login failed', description: res.error });
    }
  };

  const registerUser: AppContextValue['registerUser'] = async (payload) => {
    try {
      const res = await apiClient.post<{ token: string; user: UserProfile }>('/api/auth/register', payload);
      setStoredToken(res.token);
      setCurrentUser(res.user);
      setLanguage(res.user.preferredLang || 'en');
      setIsAuthenticated(true);
      await Promise.all([fetchPublicBoards(), fetchAuthedData(res.user.role)]);
      pushToast({
        type: 'success',
        title: 'Account created in PostgreSQL',
        description: 'Alternate recovery contact saved for Lost-Phone protection.',
      });
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Registration failed.';
      return { ok: false, error: msg };
    }
  };

  const logout = async () => {
    try {
      await apiClient.post('/api/auth/logout');
    } catch {
      // Always clear local session even if already expired
    }
    setStoredToken(null);
    setIsAuthenticated(false);
    setCurrentUser(EMPTY_GUEST_USER);
    setLostReports([]);
    setFoundItems([]);
    setMatches([]);
    setClaims([]);
    setNotifications([]);
    setUsers([]);
    setFraudReports([]);
    setAuditLogs([]);
    pushToast({ type: 'info', title: 'Signed out cleanly', description: 'JWT revoked on server.' });
  };

  const updateProfile = async (patch: Partial<UserProfile>) => {
    const res = await apiClient.patch<{ user: UserProfile }>('/api/auth/profile', {
      name: patch.name,
      altRecoveryEmail: patch.altRecoveryEmail,
      altPhone: patch.altPhone,
      preferredLang: patch.preferredLang,
      registeredBelongings: patch.registeredBelongings,
    });
    setCurrentUser(res.user);
    if (patch.preferredLang) setLanguage(patch.preferredLang);
    pushToast({ type: 'success', title: 'Profile persisted to database' });
  };

  const addRegisteredBelonging: AppContextValue['addRegisteredBelonging'] = async (item) => {
    const newItem = {
      id: `reg-${Date.now()}`,
      ...item,
      qrTagCode: `TAG-${currentUser.rollNo.slice(-3)}-${Math.floor(10 + Math.random() * 89)}`,
    };
    const nextList = [newItem, ...currentUser.registeredBelongings];
    await updateProfile({ registeredBelongings: nextList });
  };

  const saveDraft = (draft: DraftReport) => {
    setDrafts(dataService.saveDraft(draft));
    pushToast({
      type: 'info',
      title: 'Draft saved locally',
      description: 'Safe to resume anytime from My Reports — even after going offline.',
    });
  };

  const deleteDraft = (id: string) => {
    setDrafts(dataService.deleteDraft(id));
    pushToast({ type: 'info', title: 'Draft removed' });
  };

  const submitLostReport: AppContextValue['submitLostReport'] = async (input) => {
    const res = await apiClient.post<{ item: LostReport; matchesTriggered?: number }>('/api/lost-items', {
      idempotencyKey: input.idempotencyKey || `idem-lost-${Date.now()}`,
      category: input.category,
      itemName: input.title,
      description: input.description,
      colour: input.colorFamilies[0] || 'Black',
      colorFamilies: input.colorFamilies,
      brand: input.brand,
      lostDateWindow: input.lostDateWindow,
      location: input.locationUnknown ? 'Campus-Wide' : input.zones[0] || 'Central Library',
      zones: input.zones,
      locationUnknown: input.locationUnknown,
      distinctivePrivateFeatures: input.sealedProofHints,
      contactPreference: input.contactPreference || 'CAMPUS_EMAIL_AND_ALT',
      altContact: input.altContact || currentUser.altPhone,
      containedItems: input.containedItems ?? [],
      originalLanguage: input.originalLanguage,
      originalTranscript: input.originalTranscript,
      urgency: input.urgency,
    });

    if (input.imageFile) {
      await apiClient.uploadImage('LOST', res.item.id, input.imageFile, Boolean(input.isReferenceStock));
    }

    await refreshAll();
    return res.item;
  };

  const editLostReport: AppContextValue['editLostReport'] = async (id, patch) => {
    try {
      await apiClient.patch(`/api/lost-items/${id}`, patch);
      await refreshAll();
      pushToast({ type: 'success', title: 'Lost report updated' });
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Update failed';
      pushToast({ type: 'error', title: 'Could not update report', description: msg });
      return { ok: false, error: msg };
    }
  };

  const deleteLostReport: AppContextValue['deleteLostReport'] = async (id) => {
    try {
      await apiClient.delete(`/api/lost-items/${id}`);
      await refreshAll();
      pushToast({ type: 'success', title: 'Lost report permanently deleted' });
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Delete failed';
      pushToast({ type: 'error', title: 'Cannot delete report', description: msg });
      return { ok: false, error: msg };
    }
  };

  const submitFoundItem: AppContextValue['submitFoundItem'] = async (input) => {
    const keepingOrDeposited =
      input.keepingOrDeposited ??
      (input.custodyStatus === 'WITH_FINDER'
        ? 'KEPT_BY_FINDER'
        : input.custodyStatus === 'UNCONFIRMED_DROP'
        ? 'DROP_BOX'
        : 'DEPOSITED_SECURITY');

    const res = await apiClient.post<{ item: FoundItem }>('/api/found-items', {
      idempotencyKey: input.idempotencyKey || `idem-found-${Date.now()}`,
      category: input.category,
      description: input.canonicalEnglishSummary,
      colour: input.colorFamily,
      brand: 'Unspecified',
      foundLocation: input.foundZone,
      keepingOrDeposited,
      currentCustodyLocation: input.custodyDeskName,
      custodyDeskId: input.custodyDeskId,
      shelfBinCode: input.shelfBinCode,
      conditionPill: input.conditionPill,
      sealedDistinguishingMarks: input.sealedAttributes.exactDistinguishingMarks,
      sealedInnerContents: input.sealedAttributes.innerContentsOrLockScreen,
      sensitivityFlags: input.sensitivityFlags,
      originalLanguage: input.originalLanguage,
      originalTranscript: input.originalTranscript,
    });

    if (input.imageFile) {
      await apiClient.uploadImage('FOUND', res.item.id, input.imageFile, false);
    }

    await refreshAll();
    return res.item;
  };

  const closeLostReport = async (id: string) => {
    await apiClient.patch(`/api/lost-items/${id}`, { status: 'CLOSED' });
    await refreshAll();
    pushToast({ type: 'success', title: 'Report closed in database' });
  };

  const dismissMatch = async (matchId: string) => {
    await apiClient.post(`/api/matches/${matchId}/dismiss`);
    await refreshAll();
    pushToast({ type: 'info', title: 'Match dismissed' });
  };

  const submitBlindVerification: AppContextValue['submitBlindVerification'] = async (matchId, answers) => {
    try {
      const res = await apiClient.post<{ claim: ClaimRecord }>('/api/recovery-requests', { matchId, answers });
      await refreshAll();
      pushToast({
        type: 'success',
        title: 'Verification submitted securely',
        description: `Claim ${res.claim.claimCode} saved & original lost report snapshot locked.`,
      });
      return { ok: true, claim: res.claim };
    } catch (err) {
      return { ok: false, error: err instanceof ApiError ? err.message : 'Verification failed.' };
    }
  };

  const authorizeProxy = async (claimId: string, proxyName: string, proxyRollNo: string) => {
    const res = await apiClient.post<{ authorizedProxy: { otpCode: string } }>(
      `/api/recovery-requests/${claimId}/proxy`,
      { proxyName, proxyRollNo }
    );
    await refreshAll();
    pushToast({
      type: 'success',
      title: 'Proxy pickup authorized',
      description: `Share OTP ${res.authorizedProxy.otpCode} with ${proxyName}.`,
    });
  };

  const extendPickupHold = async (claimId: string, days: number) => {
    await apiClient.post(`/api/recovery-requests/${claimId}/extend-hold`, { days });
    await refreshAll();
    pushToast({ type: 'success', title: `Pickup hold extended by ${days} days` });
  };

  const markNotificationRead = async (id: string) => {
    await apiClient.patch(`/api/notifications/${id}/read`);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllNotificationsRead = async () => {
    await apiClient.post('/api/notifications/read-all');
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    pushToast({ type: 'info', title: 'All notifications marked read' });
  };

  const adminApproveClaim = async (claimId: string, note: string) => {
    try {
      await apiClient.post(`/api/recovery-requests/${claimId}/approve`, { note });
      await refreshAll();
      pushToast({ type: 'success', title: 'Claim decision persisted & audit-logged' });
    } catch (err) {
      pushToast({ type: 'error', title: 'Approval failed', description: err instanceof ApiError ? err.message : '' });
    }
  };

  const adminRejectClaim = async (claimId: string, reason: string, addFraudStrike: boolean) => {
    try {
      await apiClient.post(`/api/recovery-requests/${claimId}/reject`, { reason, addFraudStrike });
      await refreshAll();
      pushToast({ type: 'warning', title: 'Claim rejected (neutral notice sent)' });
    } catch (err) {
      pushToast({ type: 'error', title: 'Rejection failed', description: err instanceof ApiError ? err.message : '' });
    }
  };

  const adminRevokeClaim = async (claimId: string, reason: string) => {
    try {
      await apiClient.post(`/api/recovery-requests/${claimId}/revoke`, { note: reason });
      await refreshAll();
      pushToast({ type: 'error', title: 'Approval revoked & Pickup QR invalidated' });
    } catch (err) {
      pushToast({ type: 'error', title: 'Revoke failed', description: err instanceof ApiError ? err.message : '' });
    }
  };

  const securityCompleteHandover = async (claimId: string, collectorIdInput: string, checksPassed: string[]) => {
    try {
      await apiClient.post(`/api/recovery-requests/${claimId}/handover`, {
        collectorIdVerified: collectorIdInput,
        physicalChecksPassed: checksPassed,
      });
      await refreshAll();
      pushToast({
        type: 'success',
        title: 'Atomic handover committed to PostgreSQL',
        description: 'QR invalidated & owner release alert sent.',
      });
    } catch (err) {
      pushToast({ type: 'error', title: 'Handover failed', description: err instanceof ApiError ? err.message : '' });
    }
  };

  const securityTransferDesk = async (foundItemId: string, newDeskId: string, newShelf: string) => {
    const desk = desks.find((d) => d.id === newDeskId);
    if (!desk) return;
    try {
      await apiClient.patch(`/api/found-items/${foundItemId}/custody`, {
        custodyDeskId: desk.id,
        currentCustodyLocation: desk.name,
        shelfBinCode: newShelf,
      });
      await refreshAll();
      pushToast({ type: 'success', title: 'Custody transfer logged in DB', description: `${desk.name} • ${newShelf}` });
    } catch (err) {
      pushToast({ type: 'error', title: 'Custody transfer failed', description: err instanceof ApiError ? err.message : '' });
    }
  };

  const updateUserStatus = async (userId: string, status: UserProfile['status']) => {
    try {
      await apiClient.patch(`/api/admin/users/${userId}/status`, { status });
      await refreshAll();
      pushToast({ type: 'info', title: `User status updated to ${status}` });
    } catch (err) {
      pushToast({ type: 'error', title: 'Update failed', description: err instanceof ApiError ? err.message : '' });
    }
  };

  const updateFraudStatus = async (fraudId: string, status: FraudReport['status']) => {
    try {
      await apiClient.patch(`/api/admin/fraud/${fraudId}`, { status });
      await refreshAll();
      pushToast({ type: 'success', title: `Abuse case updated to ${status}` });
    } catch (err) {
      pushToast({ type: 'error', title: 'Abuse update failed', description: err instanceof ApiError ? err.message : '' });
    }
  };

  const flagReportAsResolved = async (lostId: string, status: LostReport['status']) => {
    try {
      await apiClient.patch(`/api/lost-items/${lostId}`, { status });
      await refreshAll();
      pushToast({ type: 'info', title: `Lost report updated to ${status}` });
    } catch (err) {
      pushToast({ type: 'error', title: 'Status update failed', description: err instanceof ApiError ? err.message : '' });
    }
  };

  const contextValue = useMemo<AppContextValue>(
    () => ({
      isMockPrototype: false,
      backendConnected,
      backendMode,
      language,
      setLanguage,
      isOfflineSimulated,
      setIsOfflineSimulated,
      aiDegradedMode,
      setAiDegradedMode,
      isAuthenticated,
      currentUser,
      loginWithCredentials,
      loginAsRole,
      registerUser,
      logout,
      updateProfile,
      addRegisteredBelonging,
      users,
      zones,
      desks,
      lostReports,
      publicLostReports,
      foundItems,
      publicFoundItems,
      hiddenValuablesCount,
      matches,
      claims,
      notifications,
      fraudReports,
      auditLogs,
      drafts,
      refreshAll,
      saveDraft,
      deleteDraft,
      submitLostReport,
      editLostReport,
      deleteLostReport,
      submitFoundItem,
      closeLostReport,
      dismissMatch,
      submitBlindVerification,
      authorizeProxy,
      extendPickupHold,
      markNotificationRead,
      markAllNotificationsRead,
      adminApproveClaim,
      adminRejectClaim,
      adminRevokeClaim,
      securityCompleteHandover,
      securityTransferDesk,
      updateUserStatus,
      updateFraudStatus,
      flagReportAsResolved,
      toasts,
      pushToast,
      dismissToast,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      backendConnected,
      backendMode,
      language,
      isOfflineSimulated,
      aiDegradedMode,
      isAuthenticated,
      currentUser,
      users,
      zones,
      desks,
      lostReports,
      publicLostReports,
      foundItems,
      publicFoundItems,
      hiddenValuablesCount,
      matches,
      claims,
      notifications,
      fraudReports,
      auditLogs,
      drafts,
      toasts,
      refreshAll,
      pushToast,
      dismissToast,
    ]
  );

  return <AppContext.Provider value={contextValue}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
