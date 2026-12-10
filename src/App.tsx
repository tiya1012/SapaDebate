import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import { Eye, Loader2, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import type {
  ApiUsageMetrics,
  DebateAnalysisDraft,
  DebateRecord,
  NewsAnalysisRecord,
  NewsAnalysisResult,
  SiteStats,
  UsageActionType,
} from './types/debate';
import {
  computeDeterministicDebateId,
  computeNewsAnalysisId,
  normalizeMpName,
  sanitizeDebateDraft,
} from './utils/debateHelpers';
import {
  isAdminUser,
  recordPublicPageVisit,
  recordSessionVisit,
  trackUserAction,
} from './utils/usageTracker';
import { SAMPLE_DEBATES } from './data/sampleDebates';
import { DebateDashboard } from './components/DebateDashboard';
import { DebateAnalyzerTab } from './components/DebateAnalyzerTab';
import { NewsAnalysisTab } from './components/NewsAnalysisTab';
import { AdminUsageTab } from './components/AdminUsageTab';
import { DebateDetailModal } from './components/DebateDetailModal';
import { ErrorBoundary } from './components/ErrorBoundary';

type ActiveTab = 'dashboard' | 'analyze' | 'news' | 'admin';

function toMillis(ts: unknown): number {
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [siteStats, setSiteStats] = useState<SiteStats>({
    totalVisits: 0,
    uniqueUsers: 0,
    updatedAtMs: Date.now(),
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [debates, setDebates] = useState<DebateRecord[]>([]);
  const [debatesLoading, setDebatesLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const [savedNews, setSavedNews] = useState<NewsAnalysisRecord[]>([]);
  const [selectedDebate, setSelectedDebate] = useState<DebateRecord | null>(null);
  const [highlightedDebateId, setHighlightedDebateId] = useState<string | null>(null);
  const [dashboardBanner, setDashboardBanner] = useState<string>('');
  const [filterResetKey, setFilterResetKey] = useState(0);

  const [newsPreset, setNewsPreset] = useState<{
    topic: string;
    department: string;
    mpName: string;
    summary: string;
  }>({ topic: '', department: '', mpName: '', summary: '' });

  const isAdmin = isAdminUser(user);

  useEffect(() => {
    void recordPublicPageVisit()
      .then((stats) => setSiteStats(stats))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!isAdminUser(nextUser)) {
        setActiveTab((prev) => (prev === 'admin' ? 'dashboard' : prev));
      }
      if (nextUser && nextUser.emailVerified) {
        void recordSessionVisit(nextUser)
          .then((stats) => {
            if (stats) setSiteStats(stats);
          })
          .catch((err) => {
            console.warn('Session visit tracking error:', err);
          });
      }
    });
    return unsub;
  }, []);

  const handleTrackUsage = useCallback(
    (actionType: UsageActionType, detail: string, usage?: ApiUsageMetrics) => {
      void trackUserAction(auth.currentUser, actionType, detail, usage);
    },
    [],
  );

  const isSignedIn = Boolean(user && user.emailVerified);
  const uid = isSignedIn && user ? user.uid : null;
  useEffect(() => {
    if (!authReady) {
      return;
    }

    setDebatesLoading(true);
    const debatesPath = 'debates';
    const qDebates = query(
      collection(db, debatesPath),
      limit(100),
    );

    const unsubDebates = onSnapshot(
      qDebates,
      (snap) => {
        const rows: DebateRecord[] = snap.docs
          .map((docSnap) => {
            const data = docSnap.data();
            const clean = sanitizeDebateDraft(data as Partial<DebateAnalysisDraft>);
            return {
              ...clean,
              id: docSnap.id,
              ownerId: String(data.ownerId ?? ''),
              mpKey: String(data.mpKey ?? normalizeMpName(clean.mpName)),
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setDebates(rows);
        setDebatesLoading(false);
      },
      (err) => {
        setDebatesLoading(false);
        console.error('Debates onSnapshot error:', err);
        setAuthError('ไม่สามารถโหลดรายการข้อมูล ส.ส. จากฐานข้อมูลได้ กรุณารีเฟรชหน้าเว็บหรือเข้าสู่ระบบใหม่');
      },
    );

    const newsPath = 'news_analyses';
    const qNews = query(
      collection(db, newsPath),
      limit(50),
    );

    const unsubNews = onSnapshot(
      qNews,
      (snap) => {
        const rows: NewsAnalysisRecord[] = snap.docs
          .map((docSnap) => {
            const data = docSnap.data();
            return {
              id: docSnap.id,
              ownerId: String(data.ownerId ?? ''),
              queryTopic: String(data.queryTopic ?? ''),
              targetDepartment: String(data.targetDepartment ?? ''),
              relatedMpName: String(data.relatedMpName ?? ''),
              latestNewsSummary: String(data.latestNewsSummary ?? ''),
              newsOutlets: Array.isArray(data.newsOutlets) ? data.newsOutlets : [],
              departmentGuidance: data.departmentGuidance ?? {
                coreMessages: [],
                factsToHighlight: [],
                pitfallsToAvoid: [],
                draftStatement: '',
              },
              sources: Array.isArray(data.sources) ? data.sources : [],
              searchQueries: Array.isArray(data.searchQueries) ? data.searchQueries : [],
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setSavedNews(rows);
      },
      (err) => {
        console.error('News analyses onSnapshot error:', err);
      },
    );

    return () => {
      unsubDebates();
      unsubNews();
    };
  }, [authReady]);

  const handleSignIn = async (): Promise<boolean> => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ');
      return false;
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setActiveTab('dashboard');
    await signOut(auth);
  };

  const handleOpenAnalyzeTab = () => {
    setActiveTab('analyze');
    if (!isSignedIn && !signingIn) {
      void handleSignIn();
    }
  };

  const saveDebateToFirestore = async (
    rawDraft: DebateAnalysisDraft,
    options?: { navigateToDashboard?: boolean },
  ): Promise<{ updatedExisting: boolean; mpName: string; id: string }> => {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) {
      throw new Error('กรุณาเข้าสู่ระบบก่อนบันทึกข้อมูล');
    }

    const clean = sanitizeDebateDraft(rawDraft);
    const mpKey = normalizeMpName(clean.mpName) || `mp_${Date.now()}`;
    const existingShared = debates.find((d) => d.mpKey === mpKey);

    if (existingShared && existingShared.ownerId !== currentUid && !isAdmin) {
      throw new Error(
        `ข้อมูล ส.ส. "${clean.mpName}" มีอยู่ในฐานข้อมูลกลางแล้ว (เฉพาะผู้บันทึกเดิมหรือผู้ดูแลระบบเท่านั้นที่สามารถแก้ไขทับได้)`,
      );
    }

    const docId =
      existingShared && (existingShared.ownerId === currentUid || isAdmin)
        ? existingShared.id
        : await computeDeterministicDebateId(currentUid, mpKey);
    const docPath = `debates/${docId}`;
    const docRef = doc(db, 'debates', docId);

    try {
      const existingSnap = await getDoc(docRef);
      const exists = existingSnap.exists();
      const targetOwnerId = exists ? String(existingSnap.data().ownerId ?? currentUid) : currentUid;

      const payloadWithoutTimestamps = {
        ownerId: targetOwnerId,
        mpName: clean.mpName,
        mpKey,
        party: clean.party,
        debateTime: clean.debateTime,
        sourceFileName: clean.sourceFileName,
        agencies: clean.agencies,
        summaryHeadline: clean.summaryHeadline,
        executiveSummary: clean.executiveSummary,
        topicBullets: clean.topicBullets,
        sentiment: clean.sentiment,
        negativeLevel: clean.negativeLevel,
        topWords: clean.topWords,
        positiveWords: clean.positiveWords,
        negativeWords: clean.negativeWords,
        wordCloudItems: clean.wordCloudItems,
        relatedPolicies: clean.relatedPolicies,
        qaGuidance: clean.qaGuidance,
      };

      if (exists) {
        await updateDoc(docRef, {
          ...payloadWithoutTimestamps,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, {
          ...payloadWithoutTimestamps,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const nowMs = Date.now();
      const optimisticRecord: DebateRecord = {
        ...clean,
        id: docId,
        ownerId: targetOwnerId,
        mpKey,
        createdAtMs: exists ? (existingSnap.data().createdAt ? toMillis(existingSnap.data().createdAt) : nowMs) : nowMs,
        updatedAtMs: nowMs,
      };

      setDebates((prev) => {
        const next = [optimisticRecord, ...prev.filter((d) => d.id !== docId)];
        return next.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      });

      handleTrackUsage('save_debate', clean.mpName);

      if (options?.navigateToDashboard !== false) {
        setFilterResetKey((k) => k + 1);
        setHighlightedDebateId(docId);
        setDashboardBanner(
          exists
            ? `อัปเดตข้อมูลของ ส.ส. "${clean.mpName}" ลงฐานข้อมูลแล้ว (คลิกที่ชื่อ ส.ส. ด้านล่างเพื่อเปิดดู Pop-up)`
            : `บันทึกข้อมูล ส.ส. "${clean.mpName}" ลงฐานข้อมูลเรียบร้อยแล้ว (คลิกที่ชื่อ ส.ส. ด้านล่างเพื่อเปิดดู Pop-up)`,
        );
        setActiveTab('dashboard');
        window.setTimeout(() => {
          document.getElementById('dashboard-debates-table')?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }, 120);
      }

      return { updatedExisting: exists, mpName: clean.mpName, id: docId };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
  };

  const handleSeedSamples = async () => {
    if (!auth.currentUser) {
      await handleSignIn();
      return;
    }
    setSeeding(true);
    setAuthError('');
    try {
      const existingKeys = new Set(debates.map((d) => d.mpKey));
      for (const sample of SAMPLE_DEBATES) {
        const sampleKey = normalizeMpName(sample.mpName);
        if (!isAdmin && existingKeys.has(sampleKey)) {
          continue;
        }
        await saveDebateToFirestore(sample, { navigateToDashboard: false });
      }
      setFilterResetKey((k) => k + 1);
      setDashboardBanner('โหลดข้อมูลตัวอย่าง ส.ส. ลงฐานข้อมูลเรียบร้อยแล้ว (คลิกที่ชื่อ ส.ส. ด้านล่างเพื่อเปิดดู Pop-up)');
    } catch (err) {
      console.error('Error seeding samples:', err);
      setAuthError('ไม่สามารถโหลดข้อมูลตัวอย่างลง Firestore ได้ กรุณาตรวจสอบการเข้าสู่ระบบ');
    } finally {
      setSeeding(false);
    }
  };

  const handleDeleteDebate = async (debate: DebateRecord) => {
    if (!isAdmin) return;
    const docPath = `debates/${debate.id}`;
    try {
      await deleteDoc(doc(db, 'debates', debate.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  const handleSaveNewsAnalysis = async (payload: {
    queryTopic: string;
    targetDepartment: string;
    relatedMpName: string;
    result: NewsAnalysisResult;
  }) => {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) {
      throw new Error('กรุณาเข้าสู่ระบบก่อนบันทึกข้อมูล');
    }

    const docId = await computeNewsAnalysisId(currentUid, payload.queryTopic);
    const docPath = `news_analyses/${docId}`;
    const docRef = doc(db, 'news_analyses', docId);

    try {
      const existingSnap = await getDoc(docRef);
      const createdAtVal = existingSnap.exists()
        ? existingSnap.data().createdAt
        : serverTimestamp();

      await setDoc(docRef, {
        ownerId: currentUid,
        queryTopic: payload.queryTopic.slice(0, 300),
        targetDepartment: payload.targetDepartment.slice(0, 150),
        relatedMpName: payload.relatedMpName.slice(0, 120),
        latestNewsSummary: payload.result.latestNewsSummary.slice(0, 8000),
        newsOutlets: payload.result.newsOutlets.slice(0, 20),
        departmentGuidance: payload.result.departmentGuidance,
        sources: payload.result.sources.slice(0, 25),
        searchQueries: payload.result.searchQueries.slice(0, 10),
        createdAt: createdAtVal,
        updatedAt: serverTimestamp(),
      });
      handleTrackUsage('save_news', payload.queryTopic);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
  };

  const handleDeleteNews = async (record: NewsAnalysisRecord) => {
    if (!isAdmin) return;
    const docPath = `news_analyses/${record.id}`;
    try {
      await deleteDoc(doc(db, 'news_analyses', record.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  const handleSendToNewsAnalysis = (debate: DebateRecord) => {
    setSelectedDebate(null);
    setNewsPreset({
      topic: `${debate.topicBullets[0]?.topic || debate.summaryHeadline.slice(0, 80)} ${debate.mpName}`.trim(),
      department: debate.agencies[0] || '',
      mpName: debate.mpName,
      summary: debate.executiveSummary,
    });
    setActiveTab('news');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-lg px-8 py-6 flex items-center gap-3 text-sm text-slate-700">
          <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
          <span>กำลังโหลดข้อมูลแดชบอร์ด...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
          >
            Parliamentary Monitor
          </button>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="flex items-center gap-6 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'dashboard'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              แดชบอร์ด & ตารางข้อมูล
            </button>
            <button
              type="button"
              onClick={handleOpenAnalyzeTab}
              className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'analyze'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              วิเคราะห์คำอภิปรายใหม่
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('news')}
              className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'news'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              วิเคราะห์ข่าว Google Search
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  activeTab === 'admin'
                    ? 'border-indigo-700 text-indigo-800'
                    : 'border-transparent text-indigo-700 hover:text-indigo-900'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                ผู้ดูแลระบบ (Admin)
              </button>
            )}
          </nav>

          {/* Zone 3: Visitor Count & User Action */}
          <div className="flex items-center gap-3 shrink-0">
            <div
              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded text-xs text-slate-600 tabular-nums whitespace-nowrap"
              title="จำนวนผู้เข้าชมเว็บไซต์สะสม"
            >
              <Eye className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden sm:inline">ผู้เข้าชมสะสม</span>
              <span className="font-mono font-semibold text-slate-900">
                {siteStats.totalVisits.toLocaleString('th-TH')}
              </span>
              <span className="hidden sm:inline">ครั้ง</span>
            </div>

            {isSignedIn && user ? (
              <div className="flex items-center gap-2.5">
                <div className="hidden md:flex items-center gap-1.5 max-w-[200px]">
                  {isAdmin && (
                    <span className="text-[10px] font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded shrink-0">
                      ADMIN
                    </span>
                  )}
                  <span className="text-xs font-medium text-slate-700 truncate">
                    {user.displayName || user.email}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  ออกจากระบบ
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {signingIn ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LogIn className="w-3.5 h-3.5" />
                )}
                เข้าสู่ระบบด้วย Gmail
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {authError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
            {authError}
          </div>
        )}

        {activeTab === 'dashboard' && (
          <DebateDashboard
            debates={debates}
            loading={debatesLoading}
            isSignedIn={isSignedIn}
            isAdmin={isAdmin}
            seeding={seeding}
            filterResetKey={filterResetKey}
            highlightedDebateId={highlightedDebateId}
            bannerMessage={dashboardBanner}
            onDismissBanner={() => {
              setDashboardBanner('');
              setHighlightedDebateId(null);
            }}
            onSeedSamples={handleSeedSamples}
            onSelectDebate={setSelectedDebate}
            onDeleteDebate={handleDeleteDebate}
            onSendToNewsAnalysis={handleSendToNewsAnalysis}
            onGoToAnalyzeTab={handleOpenAnalyzeTab}
          />
        )}

        {activeTab === 'analyze' &&
          (isSignedIn ? (
            <DebateAnalyzerTab
              existingDebates={debates}
              isSignedIn={isSignedIn}
              onSaveDebate={(draft) => saveDebateToFirestore(draft, { navigateToDashboard: true })}
              onSignIn={handleSignIn}
              onTrackUsage={handleTrackUsage}
            />
          ) : (
            <div className="max-w-md mx-auto my-8 bg-white border border-slate-200 rounded-lg p-8 space-y-6">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  วิเคราะห์คำอภิปรายใหม่
                </div>
                <h2 className="text-xl font-bold text-slate-900">
                  เข้าสู่ระบบด้วย Gmail เพื่อใช้งาน
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  กรุณาลงชื่อเข้าใช้ด้วยบัญชี Google (Gmail) เพื่ออัปโหลดเอกสาร วิเคราะห์คำอภิปรายใหม่
                  และบันทึกข้อมูลลงฐานข้อมูล
                </p>
              </div>

              {user && !user.emailVerified && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900">
                  บัญชีอีเมลนี้ยังไม่ได้รับการยืนยัน กรุณาใช้อีเมล Gmail ที่ยืนยันตัวตนแล้ว
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={signingIn}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors disabled:opacity-60"
                >
                  {signingIn ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogIn className="w-4 h-4" />
                  )}
                  {signingIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google (Gmail)'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('dashboard')}
                  className="w-full px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-md transition-colors"
                >
                  กลับไปหน้าแดชบอร์ด
                </button>
              </div>
            </div>
          ))}

        {activeTab === 'news' && (
          <NewsAnalysisTab
            debates={debates}
            savedNews={savedNews}
            initialTopic={newsPreset.topic}
            initialDepartment={newsPreset.department}
            initialMpName={newsPreset.mpName}
            initialSummary={newsPreset.summary}
            isSignedIn={isSignedIn}
            isAdmin={isAdmin}
            onSaveNews={handleSaveNewsAnalysis}
            onDeleteNews={handleDeleteNews}
            onSignIn={handleSignIn}
            onTrackUsage={handleTrackUsage}
          />
        )}

        {activeTab === 'admin' && isAdmin && (
          <AdminUsageTab siteStats={siteStats} onStatsUpdated={setSiteStats} />
        )}
      </main>

      <footer className="bg-white border-t border-slate-200 py-4 px-4 sm:px-6 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span>
            {isSignedIn && user ? (
              <>
                เข้าใช้งานในชื่อ: <span className="font-mono text-slate-700">{user.email}</span>
                {isAdmin ? ' (ผู้ดูแลระบบ)' : ''}
              </>
            ) : (
              'กำลังดูแดชบอร์ดสาธารณะ · เข้าสู่ระบบด้วย Gmail เมื่อต้องการวิเคราะห์คำอภิปรายใหม่'
            )}
          </span>
          <span className="tabular-nums font-mono">
            ผู้เข้าชมเว็บไซต์ทั้งหมด {siteStats.totalVisits.toLocaleString('th-TH')} ครั้ง
          </span>
        </div>
      </footer>

      <DebateDetailModal
        debate={selectedDebate}
        onClose={() => setSelectedDebate(null)}
        onAnalyzeNews={handleSendToNewsAnalysis}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
