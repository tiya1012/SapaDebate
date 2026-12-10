import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Loader2,
  ExternalLink,
  Copy,
  Check,
  Save,
  Trash2,
  AlertCircle,
  Newspaper,
  Megaphone,
  ShieldAlert,
  RefreshCw,
  Plus,
  X,
} from 'lucide-react';
import type {
  ApiUsageMetrics,
  DebateRecord,
  NewsAnalysisRecord,
  NewsAnalysisResult,
  NewsOutletItem,
  UsageActionType,
} from '../types/debate';
import { parseApiJson, sanitizeNewsResult } from '../utils/debateHelpers';
import {
  formatDomainLabel,
  getOutletFallbackSearchUrl,
  getOutletTheme,
  isValidDirectArticleUrl,
} from '../utils/outletTheme';

interface NewsAnalysisTabProps {
  debates: DebateRecord[];
  savedNews: NewsAnalysisRecord[];
  initialTopic?: string;
  initialDepartment?: string;
  initialMpName?: string;
  initialSummary?: string;
  isSignedIn: boolean;
  isAdmin: boolean;
  onSaveNews: (payload: {
    queryTopic: string;
    targetDepartment: string;
    relatedMpName: string;
    result: NewsAnalysisResult;
  }) => Promise<void>;
  onDeleteNews: (record: NewsAnalysisRecord) => void;
  onSignIn: () => void;
  onTrackUsage?: (actionType: UsageActionType, detail: string, usage?: ApiUsageMetrics) => void;
}

export function NewsAnalysisTab({
  debates,
  savedNews,
  initialTopic = '',
  initialDepartment = '',
  initialMpName = '',
  initialSummary = '',
  isSignedIn,
  isAdmin,
  onSaveNews,
  onDeleteNews,
  onSignIn,
  onTrackUsage,
}: NewsAnalysisTabProps) {
  const [queryTopic, setQueryTopic] = useState(initialTopic);
  const [targetDepartment, setTargetDepartment] = useState(initialDepartment);
  const [relatedMpName, setRelatedMpName] = useState(initialMpName);
  const [debateSummary, setDebateSummary] = useState(initialSummary);

  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');
  const [copiedStatement, setCopiedStatement] = useState(false);
  const [copiedLinkKey, setCopiedLinkKey] = useState<string | null>(null);

  const [currentResult, setCurrentResult] = useState<NewsAnalysisResult | null>(null);
  const [outletViewMode, setOutletViewMode] = useState<'by_issue' | 'by_outlet'>('by_issue');
  const [selectedIssue, setSelectedIssue] = useState<string>('ALL');
  const [selectedOutlet, setSelectedOutlet] = useState<string>('ALL');

  const [monitorKeywords, setMonitorKeywords] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('monitor_keywords_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return ['อภิปรายไม่ไว้วางใจ'];
  });
  const [newKeywordInput, setNewKeywordInput] = useState('');
  const [autoMonitorEnabled, setAutoMonitorEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('auto_monitor_enabled_v2');
      return saved === 'true';
    } catch {
      return false;
    }
  });
  const [refreshMinutes, setRefreshMinutes] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('monitor_interval_min_v1'));
      return [15, 30, 60].includes(saved) ? saved : 30;
    } catch {
      return 30;
    }
  });
  const [monitorLoading, setMonitorLoading] = useState(false);
  const [lastMonitoredAt, setLastMonitoredAt] = useState<string>('');
  const initialMonitorTriggeredRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem('monitor_keywords_v1', JSON.stringify(monitorKeywords));
    } catch {
      // ignore
    }
  }, [monitorKeywords]);

  useEffect(() => {
    try {
      localStorage.setItem('auto_monitor_enabled_v2', String(autoMonitorEnabled));
      localStorage.setItem('monitor_interval_min_v1', String(refreshMinutes));
    } catch {
      // ignore
    }
  }, [autoMonitorEnabled, refreshMinutes]);

  const runAutoMonitor = useCallback(
    async (keywordsToUse?: string[]) => {
      const activeKws =
        keywordsToUse && keywordsToUse.length > 0 ? keywordsToUse : monitorKeywords;
      setMonitorLoading(true);
      setError('');
      setSaveSuccess('');
      try {
        const response = await fetch('/api/news-monitor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            keywords: activeKws,
            targetDepartment: targetDepartment.trim(),
          }),
        });
        const data = await parseApiJson<{
          result: Partial<NewsAnalysisResult>;
          usage?: ApiUsageMetrics;
        }>(response, 'ไม่สามารถดึงข้อมูลมอนิเตอร์อัตโนมัติได้');
        setQueryTopic(`มอนิเตอร์อัตโนมัติ: ${activeKws.join(', ')}`);
        setRelatedMpName('');
        setSelectedIssue('ALL');
        setSelectedOutlet('ALL');
        setCurrentResult(sanitizeNewsResult(data.result));
        onTrackUsage?.('news_monitor', activeKws.join(', '), data.usage);
        setLastMonitoredAt(
          new Date().toLocaleTimeString('th-TH', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : 'ไม่สามารถดึงข้อมูลมอนิเตอร์อัตโนมัติได้';
        setError(message);
        if (message.includes('429') || message.includes('โควตา')) {
          setAutoMonitorEnabled(false);
        }
      } finally {
        setMonitorLoading(false);
      }
    },
    [monitorKeywords, targetDepartment, onTrackUsage],
  );

  useEffect(() => {
    if (initialTopic) setQueryTopic(initialTopic);
    if (initialDepartment) setTargetDepartment(initialDepartment);
    if (initialMpName) setRelatedMpName(initialMpName);
    if (initialSummary) setDebateSummary(initialSummary);
  }, [initialTopic, initialDepartment, initialMpName, initialSummary]);

  // Auto-run monitor when tab opens if enabled and no preset topic was passed
  useEffect(() => {
    if (
      autoMonitorEnabled &&
      !initialMonitorTriggeredRef.current &&
      !initialTopic &&
      !currentResult
    ) {
      initialMonitorTriggeredRef.current = true;
      void runAutoMonitor();
    }
  }, [autoMonitorEnabled, initialTopic, currentResult, runAutoMonitor]);

  // Periodic background auto-refresh while on News tab
  useEffect(() => {
    if (!autoMonitorEnabled) return;
    const ms = refreshMinutes * 60 * 1000;
    const timer = window.setInterval(() => {
      void runAutoMonitor();
    }, ms);
    return () => window.clearInterval(timer);
  }, [autoMonitorEnabled, refreshMinutes, runAutoMonitor]);

  const handleAddMonitorKeyword = () => {
    const trimmed = newKeywordInput.trim();
    if (!trimmed) return;
    if (!monitorKeywords.includes(trimmed) && monitorKeywords.length < 6) {
      setMonitorKeywords([...monitorKeywords, trimmed]);
    }
    setNewKeywordInput('');
  };

  const handleRemoveMonitorKeyword = (kw: string) => {
    if (monitorKeywords.length <= 1) return;
    setMonitorKeywords(monitorKeywords.filter((k) => k !== kw));
  };

  const handleSelectDebatePreset = (debateId: string) => {
    const found = debates.find((d) => d.id === debateId);
    if (!found) return;
    setRelatedMpName(found.mpName);
    setTargetDepartment(found.agencies[0] || '');
    setQueryTopic(
      `${found.topicBullets[0]?.topic || found.summaryHeadline.slice(0, 80)} ${found.mpName}`.trim(),
    );
    setDebateSummary(found.executiveSummary);
    setError('');
    setSaveSuccess('');
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryTopic.trim()) {
      setError('กรุณาระบุประเด็นข่าวหรือคำค้นหาที่ต้องการตรวจสอบจาก Google Search');
      return;
    }

    setSearching(true);
    setError('');
    setSaveSuccess('');
    try {
      const response = await fetch('/api/news-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          queryTopic: queryTopic.trim(),
          targetDepartment: targetDepartment.trim(),
          relatedMpName: relatedMpName.trim(),
          debateSummary: debateSummary.trim(),
        }),
      });
      const data = await parseApiJson<{
        result: Partial<NewsAnalysisResult>;
        usage?: ApiUsageMetrics;
      }>(response, 'ไม่สามารถดึงข้อมูลข่าวจาก Google Search ได้');
      setSelectedIssue('ALL');
      setSelectedOutlet('ALL');
      setCurrentResult(sanitizeNewsResult(data.result));
      onTrackUsage?.('news_analysis', queryTopic.trim(), data.usage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการค้นหาข่าว');
    } finally {
      setSearching(false);
    }
  };

  const handleSave = async () => {
    if (!currentResult) return;
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    setSaving(true);
    setError('');
    setSaveSuccess('');
    try {
      await onSaveNews({
        queryTopic: queryTopic.trim(),
        targetDepartment: targetDepartment.trim(),
        relatedMpName: relatedMpName.trim(),
        result: currentResult,
      });
      setSaveSuccess('บันทึกผลวิเคราะห์ข่าวและแนวทางการชี้แจงลงฐานข้อมูลเรียบร้อยแล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกข้อมูลข่าวไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyStatement = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedStatement(true);
      setTimeout(() => setCopiedStatement(false), 2000);
    } catch {
      // Clipboard API may fail if permission denied
    }
  };

  const handleCopyUrl = async (url: string, key: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLinkKey(key);
      setTimeout(() => setCopiedLinkKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Clipboard API may fail if permission denied
    }
  };

  const resolveOutletLink = (
    outlet: NewsOutletItem,
    sources: Array<{ title: string; uri: string }>,
  ): { href: string; isDirect: boolean } => {
    if (isValidDirectArticleUrl(outlet.url)) {
      return { href: outlet.url, isDirect: true };
    }
    const lowerName = outlet.outletName.toLowerCase();
    const matched = sources.find((s) => {
      if (!isValidDirectArticleUrl(s.uri)) return false;
      const t = s.title.toLowerCase();
      const u = s.uri.toLowerCase();
      return (lowerName.length >= 2 && (t.includes(lowerName) || u.includes(lowerName)));
    });
    if (matched) {
      return { href: matched.uri, isDirect: true };
    }
    return {
      href: getOutletFallbackSearchUrl(outlet.outletName, outlet.headline),
      isDirect: false,
    };
  };

  const uniqueOutlets = useMemo(() => {
    if (!currentResult) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const o of currentResult.newsOutlets) {
      const name = o.outletName.trim();
      if (name && !seen.has(name)) {
        seen.add(name);
        list.push(name);
      }
    }
    return list;
  }, [currentResult]);

  const toneStats = useMemo(() => {
    if (!currentResult) return { total: 0, negative: 0, neutral: 0, positive: 0 };
    const total = currentResult.newsOutlets.length;
    const negative = currentResult.newsOutlets.filter((o) => o.tone === 'เชิงลบ').length;
    const neutral = currentResult.newsOutlets.filter((o) => o.tone === 'เป็นกลาง').length;
    const positive = currentResult.newsOutlets.filter((o) => o.tone === 'เชิงบวก').length;
    return { total, negative, neutral, positive };
  }, [currentResult]);

  const issueGroups = useMemo(() => {
    if (!currentResult) return [];
    const map = new Map<string, NewsOutletItem[]>();
    for (const outlet of currentResult.newsOutlets) {
      if (selectedOutlet !== 'ALL' && outlet.outletName.trim() !== selectedOutlet) {
        continue;
      }
      const key = (outlet.debateIssue || 'ประเด็นอภิปรายไม่ไว้วางใจทั่วไป').trim();
      const existing = map.get(key) ?? [];
      existing.push(outlet);
      map.set(key, existing);
    }
    return Array.from(map.entries()).map(([issue, outlets]) => ({
      issue,
      outlets,
      negativeCount: outlets.filter((o) => o.tone === 'เชิงลบ').length,
      neutralCount: outlets.filter((o) => o.tone === 'เป็นกลาง').length,
      positiveCount: outlets.filter((o) => o.tone === 'เชิงบวก').length,
    }));
  }, [currentResult, selectedOutlet]);

  const allIssueNames = useMemo(() => {
    if (!currentResult) return [];
    const counts = new Map<string, number>();
    for (const outlet of currentResult.newsOutlets) {
      const key = (outlet.debateIssue || 'ประเด็นอภิปรายไม่ไว้วางใจทั่วไป').trim();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([issue, count]) => ({ issue, count }));
  }, [currentResult]);

  const filteredOutlets = useMemo(() => {
    if (!currentResult) return [];
    return currentResult.newsOutlets.filter((o) => {
      const issueOk =
        selectedIssue === 'ALL' ||
        (o.debateIssue || 'ประเด็นอภิปรายไม่ไว้วางใจทั่วไป').trim() === selectedIssue;
      const outletOk = selectedOutlet === 'ALL' || o.outletName.trim() === selectedOutlet;
      return issueOk && outletOk;
    });
  }, [currentResult, selectedIssue, selectedOutlet]);

  const filteredIssueGroups = useMemo(() => {
    if (selectedIssue === 'ALL') return issueGroups;
    return issueGroups.filter((g) => g.issue === selectedIssue);
  }, [issueGroups, selectedIssue]);

  return (
    <div className="space-y-6">
      {/* Automated Keyword Monitor Bar */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-900">
                ระบบมอนิเตอร์ข่าวอัตโนมัติ (Google Search)
              </span>
              {lastMonitoredAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">อัปเดตล่าสุด {lastMonitoredAt} น.</span>
                </>
              )}
            </div>
            <p className="text-xs text-slate-500">
              ติดตามความเคลื่อนไหวข่าวล่าสุดตามคีย์เวิร์ดที่กำหนด และสรุปแนวทางชี้แจงสำหรับกรมโดยอัตโนมัติ
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoMonitorEnabled}
                onChange={(e) => setAutoMonitorEnabled(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              ดึงข้อมูลอัตโนมัติ
            </label>

            <select
              aria-label="ความถี่ในการดึงข้อมูลอัตโนมัติ"
              value={refreshMinutes}
              onChange={(e) => setRefreshMinutes(Number(e.target.value))}
              disabled={!autoMonitorEnabled}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none disabled:opacity-50"
            >
              <option value={15}>ทุก 15 นาที</option>
              <option value={30}>ทุก 30 นาที</option>
              <option value={60}>ทุก 1 ชั่วโมง</option>
            </select>

            <button
              type="button"
              onClick={() => void runAutoMonitor()}
              disabled={monitorLoading || searching}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {monitorLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {monitorLoading ? 'กำลังดึงข่าวมอนิเตอร์...' : 'ดึงข้อมูลมอนิเตอร์ทันที'}
            </button>
          </div>
        </div>

        {/* Monitored Keywords Editor */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <span className="font-semibold text-slate-600">คีย์เวิร์ดที่ติดตาม:</span>
            {monitorKeywords.map((kw) => (
              <span
                key={kw}
                className="inline-flex items-center gap-1.5 text-slate-900 font-medium border-b border-slate-300 pb-0.5"
              >
                {kw}
                {monitorKeywords.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveMonitorKeyword(kw)}
                    aria-label={`ลบคีย์เวิร์ด ${kw}`}
                    className="text-slate-400 hover:text-red-700 transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              type="text"
              value={newKeywordInput}
              onChange={(e) => setNewKeywordInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddMonitorKeyword();
                }
              }}
              placeholder="เพิ่มคีย์เวิร์ดติดตาม..."
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-slate-400 w-44"
            />
            <button
              type="button"
              onClick={handleAddMonitorKeyword}
              disabled={!newKeywordInput.trim() || monitorKeywords.length >= 6}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              เพิ่มคำ
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Sidebar: Search Form & Saved History */}
      <div className="lg:col-span-4 space-y-6">
        <form
          onSubmit={handleSearch}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              วิเคราะห์ข่าวล่าสุด (Google Search)
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              ค้นหาข่าวจริงจากสื่อออนไลน์ ดูว่าสำนักข่าวใดกำลังนำเสนอประเด็นนี้
              พร้อมสร้างแนวทางให้กรมชี้แจงต่อประชาชน
            </p>
          </div>

          {debates.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                เลือกดึงประเด็นจาก ส.ส. ที่บันทึกไว้
              </label>
              <select
                defaultValue=""
                onChange={(e) => handleSelectDebatePreset(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-slate-400"
              >
                <option value="" disabled>
                  -- เลือกข้อมูล ส.ส. เพื่อกรอกคำค้นอัตโนมัติ --
                </option>
                {debates.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.mpName} ({d.party})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="news-query-topic" className="block text-xs font-semibold text-slate-700">
              ประเด็นข่าว / คำค้นหา Google Search
            </label>
            <input
              id="news-query-topic"
              type="text"
              value={queryTopic}
              onChange={(e) => setQueryTopic(e.target.value)}
              placeholder="เช่น งบโมโตจีพี 4000 ล้าน เขากระโดง หรือ ตัดงบ อบต."
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-slate-400"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="news-department" className="block text-xs font-semibold text-slate-700">
              กรม / หน่วยงานที่ต้องชี้แจงประชาชน
            </label>
            <input
              id="news-department"
              type="text"
              value={targetDepartment}
              onChange={(e) => setTargetDepartment(e.target.value)}
              placeholder="เช่น การกีฬาแห่งประเทศไทย หรือ กรมส่งเสริมการปกครองท้องถิ่น"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-slate-400"
            />
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={searching}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors disabled:opacity-60"
          >
            {searching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                กำลังค้นหาข่าวล่าสุดและวิเคราะห์...
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                ค้นหาและวิเคราะห์ข่าวล่าสุด
              </>
            )}
          </button>
        </form>

        {/* Saved News Analyses History */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="text-xs font-semibold text-slate-700">
            ประวัติรายงานข่าวที่บันทึกไว้ ({savedNews.length})
          </h3>
          {savedNews.length === 0 ? (
            <p className="text-xs text-slate-400">ยังไม่มีประวัติรายงานข่าวที่บันทึกไว้</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {savedNews.map((item) => (
                <div key={item.id} className="py-2.5 flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setQueryTopic(item.queryTopic);
                      setTargetDepartment(item.targetDepartment);
                      setRelatedMpName(item.relatedMpName);
                      setSelectedIssue('ALL');
                      setSelectedOutlet('ALL');
                      setCurrentResult({
                        latestNewsSummary: item.latestNewsSummary,
                        newsOutlets: item.newsOutlets,
                        departmentGuidance: item.departmentGuidance,
                        sources: item.sources,
                        searchQueries: item.searchQueries,
                      });
                    }}
                    className="text-left space-y-0.5 min-w-0 flex-1"
                  >
                    <div className="text-xs font-medium text-slate-900 truncate hover:underline">
                      {item.queryTopic}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {item.targetDepartment || 'หน่วยงานทั่วไป'} · {item.newsOutlets.length} สำนักข่าว
                    </div>
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => onDeleteNews(item)}
                      title="ลบประวัติ (เฉพาะผู้ดูแลระบบ)"
                      className="p-1 text-slate-400 hover:text-red-700 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Result Panel */}
      <div className="lg:col-span-8 space-y-6">
        {!currentResult ? (
          <div className="bg-white border border-slate-200 rounded-lg p-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800">
              ค้นหาประเด็นข่าวเพื่อดูความเคลื่อนไหวสื่อและแนวทางชี้แจงสาธารณะ
            </p>
            <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
              ระบบจะดึงผลการค้นหาล่าสุดจาก Google Search API เพื่อสรุปว่าสำนักข่าวใดกำลังเล่นประเด็นไหน
              และกรมควรสื่อสารข้อเท็จจริงใดเพื่อให้ประชาชนเข้าใจอย่างถูกต้อง
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Top Action & Summary Card */}
            <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500">
                    {targetDepartment || 'หน่วยงานภาครัฐ'}
                    {relatedMpName ? ` · เชื่อมโยงคำอภิปราย ส.ส. ${relatedMpName}` : ''}
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">{queryTopic}</h2>
                </div>

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  {isSignedIn ? 'บันทึกรายงานข่าว' : 'เข้าสู่ระบบเพื่อบันทึก'}
                </button>
              </div>

              {saveSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800">
                  {saveSuccess}
                </div>
              )}

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Newspaper className="w-4 h-4 text-slate-500" />
                  สรุปสถานการณ์ข่าวล่าสุดจาก Google Search
                </h3>
                <p className="text-sm text-slate-700 leading-7 whitespace-pre-line">
                  {currentResult.latestNewsSummary}
                </p>
              </div>

              {toneStats.total > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
                  <div className="space-y-0.5">
                    <div className="text-xs text-slate-500">สำนักข่าวที่รายงาน</div>
                    <div className="text-lg font-bold text-slate-900 tabular-nums font-mono">
                      {uniqueOutlets.length}{' '}
                      <span className="text-xs font-normal font-sans text-slate-500">
                        สำนัก ({toneStats.total} ข่าว)
                      </span>
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-xs text-slate-500">ประเด็นอภิปรายที่พบ</div>
                    <div className="text-lg font-bold text-slate-900 tabular-nums font-mono">
                      {allIssueNames.length}{' '}
                      <span className="text-xs font-normal font-sans text-slate-500">หัวข้อ</span>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                      <span>โทนข่าวสื่อ</span>
                      <span>
                        ลบ {toneStats.negative} · กลาง {toneStats.neutral} · บวก {toneStats.positive}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden flex">
                      <div
                        className="bg-red-600 h-full"
                        style={{
                          width: `${Math.round((toneStats.negative / Math.max(1, toneStats.total)) * 100)}%`,
                        }}
                      />
                      <div
                        className="bg-amber-400 h-full"
                        style={{
                          width: `${Math.round((toneStats.neutral / Math.max(1, toneStats.total)) * 100)}%`,
                        }}
                      />
                      <div
                        className="bg-emerald-600 h-full"
                        style={{
                          width: `${Math.round((toneStats.positive / Math.max(1, toneStats.total)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {currentResult.searchQueries.length > 0 && (
                <div className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                  คำค้นที่ใช้ตรวจสอบ: {currentResult.searchQueries.join(' · ')}
                </div>
              )}
            </section>

            {/* Media Outlets Playing the Story — Color-Highlighted per Outlet & Grouped by Debate Issue */}
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 space-y-3 bg-slate-50/50">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      สำนักข่าวแต่ละเว็บและประเด็นที่เล่น (แยกตามหัวข้ออภิปรายไม่ไว้วางใจ)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      ไฮไลท์สีเฉพาะแต่ละสำนักข่าวเพื่อให้อ่านเปรียบเทียบมุมมองได้ง่าย · แยก{' '}
                      {allIssueNames.length} ประเด็นหลัก
                    </p>
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setOutletViewMode('by_issue')}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                        outletViewMode === 'by_issue'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      แยกตามประเด็น ({allIssueNames.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setOutletViewMode('by_outlet')}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                        outletViewMode === 'by_outlet'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      เรียงตามสำนักข่าว ({currentResult.newsOutlets.length})
                    </button>
                  </div>
                </div>

                {/* Color-Highlighted Outlet Filter Strip */}
                {uniqueOutlets.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70 text-xs">
                    <span className="font-semibold text-slate-600 mr-1">สำนักข่าว:</span>
                    <button
                      type="button"
                      onClick={() => setSelectedOutlet('ALL')}
                      className={`px-2.5 py-1 rounded-md border transition-colors ${
                        selectedOutlet === 'ALL'
                          ? 'bg-slate-900 text-white border-slate-900 font-medium'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      ทุกสำนัก ({currentResult.newsOutlets.length})
                    </button>
                    {uniqueOutlets.map((name) => {
                      const theme = getOutletTheme(name);
                      const active = selectedOutlet === name;
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => setSelectedOutlet(active ? 'ALL' : name)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-all ${
                            active
                              ? `${theme.headerBg} ${theme.cardBorder} ${theme.titleText} font-semibold ring-1 ring-slate-900/10`
                              : `bg-white border-slate-200 ${theme.titleText} ${theme.hoverHeaderBg}`
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full ${theme.dotColor}`} aria-hidden="true" />
                          <span>{name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Issue Category Tabs */}
                {allIssueNames.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 border-t border-slate-200/70 text-xs">
                    <button
                      type="button"
                      onClick={() => setSelectedIssue('ALL')}
                      className={`pb-1 border-b-2 transition-colors ${
                        selectedIssue === 'ALL'
                          ? 'border-slate-900 text-slate-900 font-semibold'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      ทุกประเด็น ({currentResult.newsOutlets.length})
                    </button>
                    {allIssueNames.map((item) => (
                      <button
                        key={item.issue}
                        type="button"
                        onClick={() => setSelectedIssue(item.issue)}
                        className={`pb-1 border-b-2 transition-colors text-left ${
                          selectedIssue === item.issue
                            ? 'border-slate-900 text-slate-900 font-semibold'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {item.issue}{' '}
                        <span className="tabular-nums text-slate-400">({item.count})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {currentResult.newsOutlets.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">
                  ไม่พบรายการแยกตามสำนักข่าวชัดเจน กรุณาตรวจสอบลิงก์แหล่งข่าวด้านล่าง
                </div>
              ) : outletViewMode === 'by_issue' ? (
                <div className="p-5 sm:p-6 space-y-8 bg-slate-50/40">
                  {filteredIssueGroups.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      ไม่พบข่าวที่ตรงกับเงื่อนไขสำนักข่าวและประเด็นที่เลือก
                    </p>
                  ) : (
                    filteredIssueGroups.map((group, gIdx) => (
                      <div key={group.issue} className="space-y-3.5">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-slate-200">
                          <h4 className="text-sm font-bold text-slate-900">
                            {gIdx + 1}. ประเด็น: {group.issue}
                          </h4>
                          <div className="flex items-center gap-3 text-xs text-slate-500 tabular-nums shrink-0">
                            <span>{group.outlets.length} สำนักข่าว</span>
                            {group.negativeCount > 0 && (
                              <span className="text-red-700 font-medium">
                                เชิงลบ {group.negativeCount}
                              </span>
                            )}
                            {group.neutralCount > 0 && (
                              <span>เป็นกลาง {group.neutralCount}</span>
                            )}
                            {group.positiveCount > 0 && (
                              <span className="text-emerald-700 font-medium">
                                เชิงบวก {group.positiveCount}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {group.outlets.map((outlet, idx) => {
                            const theme = getOutletTheme(outlet.outletName, outlet.url);
                            const { href, isDirect } = resolveOutletLink(outlet, currentResult.sources);
                            const copyKey = `issue-${gIdx}-${idx}`;
                            return (
                              <article
                                key={idx}
                                className={`bg-white border ${theme.cardBorder} rounded-lg overflow-hidden flex flex-col`}
                              >
                                <div className={`h-1 w-full ${theme.accentBar}`} />
                                <div
                                  className={`px-4 py-2.5 ${theme.headerBg} border-b ${theme.cardBorder} flex items-center justify-between gap-2`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span
                                      className={`w-6 h-6 rounded text-[10px] font-bold text-white flex items-center justify-center shrink-0 ${theme.avatarBg}`}
                                    >
                                      {theme.monogram}
                                    </span>
                                    <div className="min-w-0">
                                      <div className={`text-xs font-bold truncate ${theme.titleText}`}>
                                        {outlet.outletName}
                                      </div>
                                      {outlet.publishedNote && (
                                        <div className={`text-[11px] truncate ${theme.subText}`}>
                                          {outlet.publishedNote}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <span
                                    className={`text-[11px] font-semibold shrink-0 ${
                                      outlet.tone === 'เชิงลบ'
                                        ? 'text-red-700'
                                        : outlet.tone === 'เชิงบวก'
                                          ? 'text-emerald-700'
                                          : 'text-slate-600'
                                    }`}
                                  >
                                    {outlet.tone}
                                  </span>
                                </div>

                                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                                  <div className="space-y-2.5">
                                    <h5 className="text-sm font-semibold text-slate-900 leading-snug">
                                      <a
                                        href={href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="hover:underline inline-flex items-start gap-1 group"
                                      >
                                        <span>{outlet.headline}</span>
                                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 shrink-0 mt-0.5" />
                                      </a>
                                    </h5>
                                    <p className="text-xs text-slate-700 bg-slate-50 rounded px-3 py-2 leading-relaxed">
                                      <span className="font-semibold text-slate-900">
                                        มุมมองที่เล่น:{' '}
                                      </span>
                                      {outlet.angle}
                                    </p>

                                    {outlet.keyPoints && outlet.keyPoints.length > 0 && (
                                      <ul className="text-xs text-slate-700 list-disc pl-4 space-y-1 leading-relaxed">
                                        {outlet.keyPoints.map((kp, kpIdx) => (
                                          <li key={kpIdx}>{kp}</li>
                                        ))}
                                      </ul>
                                    )}
                                  </div>

                                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                                    <a
                                      href={href}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={`inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ${theme.subText}`}
                                    >
                                      {isDirect ? (
                                        <>
                                          อ่านข่าว {outlet.outletName}
                                          <ExternalLink className="w-3 h-3" />
                                        </>
                                      ) : (
                                        <>
                                          ค้นหาข่าวจาก {outlet.outletName}
                                          <Search className="w-3 h-3" />
                                        </>
                                      )}
                                    </a>
                                    <div className="flex items-center gap-2 min-w-0">
                                      {isDirect && (
                                        <>
                                          <span className="text-[11px] text-slate-400 font-mono truncate max-w-[140px]">
                                            {formatDomainLabel(href)}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => void handleCopyUrl(href, copyKey)}
                                            title="คัดลอกลิงก์ข่าว"
                                            className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors shrink-0"
                                          >
                                            {copiedLinkKey === copyKey ? (
                                              <Check className="w-3 h-3 text-emerald-700" />
                                            ) : (
                                              <Copy className="w-3 h-3" />
                                            )}
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/40">
                  {filteredOutlets.map((outlet, idx) => {
                    const theme = getOutletTheme(outlet.outletName, outlet.url);
                    const { href, isDirect } = resolveOutletLink(outlet, currentResult.sources);
                    const copyKey = `outlet-${idx}`;
                    return (
                      <article
                        key={idx}
                        className={`bg-white border ${theme.cardBorder} rounded-lg overflow-hidden flex flex-col`}
                      >
                        <div className={`h-1 w-full ${theme.accentBar}`} />
                        <div
                          className={`px-4 py-2.5 ${theme.headerBg} border-b ${theme.cardBorder} flex items-center justify-between gap-2`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 h-6 rounded text-[10px] font-bold text-white flex items-center justify-center shrink-0 ${theme.avatarBg}`}
                            >
                              {theme.monogram}
                            </span>
                            <div className="min-w-0">
                              <div className={`text-xs font-bold truncate ${theme.titleText}`}>
                                {outlet.outletName}
                              </div>
                              <div className={`text-[11px] truncate ${theme.subText}`}>
                                {outlet.debateIssue || 'อภิปรายไม่ไว้วางใจ'}
                                {outlet.publishedNote ? ` · ${outlet.publishedNote}` : ''}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              outlet.tone === 'เชิงลบ'
                                ? 'text-red-700'
                                : outlet.tone === 'เชิงบวก'
                                  ? 'text-emerald-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {outlet.tone}
                          </span>
                        </div>

                        <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                          <div className="space-y-2.5">
                            <h5 className="text-sm font-semibold text-slate-900 leading-snug">
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:underline inline-flex items-start gap-1 group"
                              >
                                <span>{outlet.headline}</span>
                                <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 shrink-0 mt-0.5" />
                              </a>
                            </h5>
                            <p className="text-xs text-slate-700 bg-slate-50 rounded px-3 py-2 leading-relaxed">
                              <span className="font-semibold text-slate-900">มุมมองที่เล่น: </span>
                              {outlet.angle}
                            </p>

                            {outlet.keyPoints && outlet.keyPoints.length > 0 && (
                              <ul className="text-xs text-slate-700 list-disc pl-4 space-y-1 leading-relaxed">
                                {outlet.keyPoints.map((kp, kpIdx) => (
                                  <li key={kpIdx}>{kp}</li>
                                ))}
                              </ul>
                            )}
                          </div>

                          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ${theme.subText}`}
                            >
                              {isDirect ? (
                                <>
                                  เปิดอ่านข่าวต้นฉบับ
                                  <ExternalLink className="w-3 h-3" />
                                </>
                              ) : (
                                <>
                                  ค้นหาข่าวจาก {outlet.outletName}
                                  <Search className="w-3 h-3" />
                                </>
                              )}
                            </a>
                            <div className="flex items-center gap-2 min-w-0">
                              {isDirect && (
                                <>
                                  <span className="text-[11px] text-slate-400 font-mono truncate max-w-[140px]">
                                    {formatDomainLabel(href)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyUrl(href, copyKey)}
                                    title="คัดลอกลิงก์ข่าว"
                                    className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors shrink-0"
                                  >
                                    {copiedLinkKey === copyKey ? (
                                      <Check className="w-3 h-3 text-emerald-700" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Department Public Communication Playbook */}
            <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
              <div className="space-y-1 border-b border-slate-100 pb-4">
                <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-slate-700" />
                  แนวทางสื่อสาร: กรมควรพูดถึงเรื่องอะไร เพื่ออธิบายประชาชน
                </h3>
                <p className="text-xs text-slate-500">
                  ประเด็นสื่อสารสำคัญ ข้อเท็จจริง และร่างแถลงการณ์เพื่อสร้างความเข้าใจที่ถูกต้องต่อสาธารณะ
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-slate-900">
                    ประเด็นหลักที่ควรสื่อสารทันที
                  </h4>
                  <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4 leading-relaxed">
                    {currentResult.departmentGuidance.coreMessages.map((msg, i) => (
                      <li key={i}>{msg}</li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-slate-900">
                    ข้อเท็จจริงและหลักฐานที่ควรหยิบยก
                  </h4>
                  <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4 leading-relaxed">
                    {currentResult.departmentGuidance.factsToHighlight.map((fact, i) => (
                      <li key={i}>{fact}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {currentResult.departmentGuidance.pitfallsToAvoid.length > 0 && (
                <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-md space-y-2">
                  <h4 className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4" />
                    ข้อควรระวังในการชี้แจง
                  </h4>
                  <ul className="space-y-1 text-xs text-amber-900 list-disc pl-4 leading-relaxed">
                    {currentResult.departmentGuidance.pitfallsToAvoid.map((pitfall, i) => (
                      <li key={i}>{pitfall}</li>
                    ))}
                  </ul>
                </div>
              )}

              {currentResult.departmentGuidance.draftStatement && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-900">
                      ร่างคำชี้แจงสาธารณะสำหรับโฆษก / ผู้บริหารกรม
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyStatement(currentResult.departmentGuidance.draftStatement)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
                    >
                      {copiedStatement ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          คัดลอกแล้ว
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          คัดลอกข้อความ
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-md p-4 leading-7 whitespace-pre-line">
                    {currentResult.departmentGuidance.draftStatement}
                  </p>
                </div>
              )}
            </section>

            {/* Verified Grounding Sources */}
            {currentResult.sources.length > 0 && (
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
                  <h4 className="text-sm font-semibold text-slate-900">
                    ลิงก์เว็บข่าวทั้งหมดจาก Google / Vertex Search ({currentResult.sources.length} เว็บ)
                  </h4>
                  <span className="text-xs text-slate-500">คลิกเพื่อเปิดอ่านข่าวต้นฉบับ</span>
                </div>
                <ul className="divide-y divide-slate-100">
                  {currentResult.sources.map((src, idx) => {
                    const theme = getOutletTheme(src.title, src.uri);
                    return (
                      <li key={idx} className="px-6 py-3 hover:bg-slate-50 transition-colors">
                        <a
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs group"
                        >
                          <span className="inline-flex items-center gap-2 font-medium text-slate-900 group-hover:underline min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${theme.dotColor}`}
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              {idx + 1}. {src.title}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-slate-500 font-mono truncate max-w-md shrink-0">
                            {formatDomainLabel(src.uri)}
                            <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
    </div>
  );
}
