import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ApiUsageMetrics,
  SiteStats,
  UsageActionType,
  UsageLogRecord,
  UserProfileRecord,
} from '../types/debate';

export const ADMIN_EMAIL = 'vvajratiya@gmail.com';

const activeSessionRecordedUids = new Set<string>();
const PUBLIC_VISIT_SESSION_KEY = 'pm_public_visit_v1';
let publicVisitPromise: Promise<SiteStats> | null = null;

function toMillis(ts: unknown): number {
  if (
    ts &&
    typeof ts === 'object' &&
    'toMillis' in ts &&
    typeof (ts as Timestamp).toMillis === 'function'
  ) {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

function sanitizeUsage(usage?: ApiUsageMetrics): ApiUsageMetrics {
  const promptTokens = Math.max(0, Math.round(Number(usage?.promptTokens ?? 0) || 0));
  const outputTokens = Math.max(0, Math.round(Number(usage?.outputTokens ?? 0) || 0));
  const rawTotal = Math.max(0, Math.round(Number(usage?.totalTokens ?? 0) || 0));
  const totalTokens = rawTotal > 0 ? rawTotal : promptTokens + outputTokens;
  const rawCost = Number(usage?.estimatedCostUsd ?? 0);
  const estimatedCostUsd =
    Number.isFinite(rawCost) && rawCost > 0 ? Math.round(rawCost * 1_000_000) / 1_000_000 : 0;
  const model = typeof usage?.model === 'string' ? usage.model.trim().slice(0, 80) : '';
  return {
    model,
    promptTokens,
    outputTokens,
    totalTokens,
    estimatedCostUsd,
  };
}

export function isAdminUser(user: User | null): boolean {
  return Boolean(
    user &&
      user.email &&
      user.email.toLowerCase() === ADMIN_EMAIL &&
      user.emailVerified,
  );
}

export async function fetchSiteStats(): Promise<SiteStats> {
  const path = 'site_stats/visitors';
  try {
    const snap = await getDoc(doc(db, 'site_stats', 'visitors'));
    if (!snap.exists()) {
      return { totalVisits: 0, uniqueUsers: 0, updatedAtMs: Date.now() };
    }
    const data = snap.data();
    return {
      totalVisits: Number(data.totalVisits ?? 0),
      uniqueUsers: Number(data.uniqueUsers ?? 0),
      updatedAtMs: toMillis(data.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function recordPublicPageVisit(): Promise<SiteStats> {
  let alreadyRecorded = false;
  try {
    if (sessionStorage.getItem(PUBLIC_VISIT_SESSION_KEY) === '1') {
      alreadyRecorded = true;
    }
  } catch {
    // ignore sessionStorage restriction
  }

  if (alreadyRecorded) {
    return fetchSiteStats();
  }

  if (publicVisitPromise) {
    return publicVisitPromise;
  }

  try {
    sessionStorage.setItem(PUBLIC_VISIT_SESSION_KEY, '1');
  } catch {
    // ignore
  }

  const statsRef = doc(db, 'site_stats', 'visitors');
  publicVisitPromise = (async () => {
    try {
      return await runTransaction(db, async (tx) => {
        const statSnap = await tx.get(statsRef);
        if (!statSnap.exists()) {
          tx.set(statsRef, {
            totalVisits: 1,
            uniqueUsers: 0,
            updatedAt: serverTimestamp(),
          });
          return { totalVisits: 1, uniqueUsers: 0, updatedAtMs: Date.now() };
        }
        const data = statSnap.data();
        const nextVisits = Number(data.totalVisits ?? 0) + 1;
        const nextUnique = Number(data.uniqueUsers ?? 0);
        tx.update(statsRef, {
          totalVisits: nextVisits,
          uniqueUsers: nextUnique,
          updatedAt: serverTimestamp(),
        });
        return { totalVisits: nextVisits, uniqueUsers: nextUnique, updatedAtMs: Date.now() };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'site_stats/visitors');
    }
  })();

  return publicVisitPromise;
}

export async function recordSessionVisit(user: User): Promise<SiteStats | null> {
  if (!user.uid || !user.email || !user.emailVerified) return null;

  const sessionKey = 'pm_visit_session_v1';
  let alreadyRecorded = activeSessionRecordedUids.has(user.uid);
  try {
    if (!alreadyRecorded && sessionStorage.getItem(sessionKey) === user.uid) {
      alreadyRecorded = true;
      activeSessionRecordedUids.add(user.uid);
    }
  } catch {
    // ignore sessionStorage restriction
  }

  if (alreadyRecorded) {
    try {
      return await fetchSiteStats();
    } catch {
      return null;
    }
  }

  activeSessionRecordedUids.add(user.uid);
  try {
    sessionStorage.setItem(sessionKey, user.uid);
  } catch {
    // ignore
  }

  const userRef = doc(db, 'users', user.uid);
  const role: 'admin' | 'user' = isAdminUser(user) ? 'admin' : 'user';
  const cleanName = (user.displayName || user.email.split('@')[0] || 'ผู้ใช้งาน').slice(0, 120);
  const cleanPhoto = (user.photoURL || '').slice(0, 500);
  let isNewUser = false;

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      isNewUser = true;
      await setDoc(userRef, {
        uid: user.uid,
        email: user.email.slice(0, 200),
        displayName: cleanName,
        photoURL: cleanPhoto,
        role,
        visitCount: 1,
        debateAnalysisCount: 0,
        newsAnalysisCount: 0,
        savedDebateCount: 0,
        savedNewsCount: 0,
        totalPromptTokens: 0,
        totalOutputTokens: 0,
        totalTokens: 0,
        totalCostUsd: 0,
        firstLoginAt: serverTimestamp(),
        lastActiveAt: serverTimestamp(),
      });
    } else {
      const existingData = userSnap.data();
      const updatePatch: Record<string, unknown> = {
        displayName: cleanName,
        photoURL: cleanPhoto,
        role,
        visitCount: increment(1),
        lastActiveAt: serverTimestamp(),
      };
      if (existingData.totalPromptTokens === undefined) updatePatch.totalPromptTokens = 0;
      if (existingData.totalOutputTokens === undefined) updatePatch.totalOutputTokens = 0;
      if (existingData.totalTokens === undefined) updatePatch.totalTokens = 0;
      if (existingData.totalCostUsd === undefined) updatePatch.totalCostUsd = 0;
      await updateDoc(userRef, updatePatch);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }

  let publicVisitAlreadyCounted = false;
  try {
    publicVisitAlreadyCounted = sessionStorage.getItem(PUBLIC_VISIT_SESSION_KEY) === '1';
    sessionStorage.setItem(PUBLIC_VISIT_SESSION_KEY, '1');
  } catch {
    // ignore
  }

  let updatedStats: SiteStats | null = null;
  const statsRef = doc(db, 'site_stats', 'visitors');
  try {
    if (publicVisitAlreadyCounted && !isNewUser) {
      updatedStats = await fetchSiteStats();
    } else {
      updatedStats = await runTransaction(db, async (tx) => {
        const statSnap = await tx.get(statsRef);
        const visitDelta = publicVisitAlreadyCounted ? 0 : 1;
        if (!statSnap.exists()) {
          const nextVisits = 1;
          const nextUnique = 1;
          tx.set(statsRef, {
            totalVisits: nextVisits,
            uniqueUsers: nextUnique,
            updatedAt: serverTimestamp(),
          });
          return { totalVisits: nextVisits, uniqueUsers: nextUnique, updatedAtMs: Date.now() };
        }
        const data = statSnap.data();
        const nextVisits = Number(data.totalVisits ?? 0) + visitDelta;
        const nextUnique = Number(data.uniqueUsers ?? 0) + (isNewUser ? 1 : 0);
        tx.update(statsRef, {
          totalVisits: nextVisits,
          uniqueUsers: nextUnique,
          updatedAt: serverTimestamp(),
        });
        return { totalVisits: nextVisits, uniqueUsers: nextUnique, updatedAtMs: Date.now() };
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'site_stats/visitors');
  }

  try {
    await addDoc(collection(db, 'usage_logs'), {
      userId: user.uid,
      userEmail: user.email.slice(0, 200),
      userDisplayName: cleanName,
      actionType: 'visit',
      actionDetail: 'เข้าสู่ระบบด้วย Gmail และเข้าชมเว็บไซต์',
      model: '',
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not write visit log:', err);
  }

  return updatedStats;
}

export async function trackUserAction(
  user: User | null,
  actionType: UsageActionType,
  actionDetail: string,
  usage?: ApiUsageMetrics,
): Promise<void> {
  if (!user || !user.uid || !user.email || !user.emailVerified) return;

  const cleanName = (user.displayName || user.email.split('@')[0] || 'ผู้ใช้งาน').slice(0, 120);
  const cleanDetail = actionDetail.trim().slice(0, 300) || actionType;
  const cleanUsage = sanitizeUsage(usage);

  try {
    await addDoc(collection(db, 'usage_logs'), {
      userId: user.uid,
      userEmail: user.email.slice(0, 200),
      userDisplayName: cleanName,
      actionType,
      actionDetail: cleanDetail,
      model: cleanUsage.model,
      promptTokens: cleanUsage.promptTokens,
      outputTokens: cleanUsage.outputTokens,
      totalTokens: cleanUsage.totalTokens,
      estimatedCostUsd: cleanUsage.estimatedCostUsd,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Failed to write usage_logs entry:', err);
  }

  const counterPatch: Record<string, unknown> = {
    lastActiveAt: serverTimestamp(),
  };
  if (actionType === 'analyze_debate') {
    counterPatch.debateAnalysisCount = increment(1);
  } else if (actionType === 'save_debate') {
    counterPatch.savedDebateCount = increment(1);
  } else if (actionType === 'news_analysis' || actionType === 'news_monitor') {
    counterPatch.newsAnalysisCount = increment(1);
  } else if (actionType === 'save_news') {
    counterPatch.savedNewsCount = increment(1);
  }

  if (cleanUsage.promptTokens > 0) {
    counterPatch.totalPromptTokens = increment(cleanUsage.promptTokens);
  }
  if (cleanUsage.outputTokens > 0) {
    counterPatch.totalOutputTokens = increment(cleanUsage.outputTokens);
  }
  if (cleanUsage.totalTokens > 0) {
    counterPatch.totalTokens = increment(cleanUsage.totalTokens);
  }
  if (cleanUsage.estimatedCostUsd > 0) {
    counterPatch.totalCostUsd = increment(cleanUsage.estimatedCostUsd);
  }

  try {
    await updateDoc(doc(db, 'users', user.uid), counterPatch);
  } catch (err) {
    console.warn('Failed to increment user usage metric:', err);
  }
}

export async function fetchAllUsersForAdmin(): Promise<UserProfileRecord[]> {
  try {
    const q = query(collection(db, 'users'), orderBy('lastActiveAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        uid: String(d.uid ?? docSnap.id),
        email: String(d.email ?? ''),
        displayName: String(d.displayName ?? ''),
        photoURL: String(d.photoURL ?? ''),
        role: d.role === 'admin' ? 'admin' : 'user',
        visitCount: Number(d.visitCount ?? 0),
        debateAnalysisCount: Number(d.debateAnalysisCount ?? 0),
        newsAnalysisCount: Number(d.newsAnalysisCount ?? 0),
        savedDebateCount: Number(d.savedDebateCount ?? 0),
        savedNewsCount: Number(d.savedNewsCount ?? 0),
        totalPromptTokens: Number(d.totalPromptTokens ?? 0),
        totalOutputTokens: Number(d.totalOutputTokens ?? 0),
        totalTokens: Number(d.totalTokens ?? 0),
        totalCostUsd: Number(d.totalCostUsd ?? 0),
        firstLoginAtMs: toMillis(d.firstLoginAt),
        lastActiveAtMs: toMillis(d.lastActiveAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function fetchUsageLogsForAdmin(targetUserId?: string): Promise<UsageLogRecord[]> {
  try {
    const q = targetUserId
      ? query(
          collection(db, 'usage_logs'),
          where('userId', '==', targetUserId),
          limit(100),
        )
      : query(collection(db, 'usage_logs'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId ?? ''),
          userEmail: String(d.userEmail ?? ''),
          userDisplayName: String(d.userDisplayName ?? ''),
          actionType: (d.actionType as UsageActionType) ?? 'visit',
          actionDetail: String(d.actionDetail ?? ''),
          model: String(d.model ?? ''),
          promptTokens: Number(d.promptTokens ?? 0),
          outputTokens: Number(d.outputTokens ?? 0),
          totalTokens: Number(d.totalTokens ?? 0),
          estimatedCostUsd: Number(d.estimatedCostUsd ?? 0),
          createdAtMs: toMillis(d.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'usage_logs');
  }
}
