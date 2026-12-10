import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Eye,
  Trash2,
  Newspaper,
  Database,
  Plus,
  RotateCcw,
  CheckCircle2,
  X,
  FileDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from 'lucide-react';
import type { DebateRecord, NegativeLevel } from '../types/debate';
import { exportDebateToPdf } from '../utils/exportDebatePdf';

const PAGE_SIZE = 10;

interface DebateDashboardProps {
  debates: DebateRecord[];
  loading: boolean;
  isSignedIn: boolean;
  isAdmin: boolean;
  seeding: boolean;
  filterResetKey?: number;
  highlightedDebateId?: string | null;
  bannerMessage?: string;
  onDismissBanner?: () => void;
  onSeedSamples: () => void;
  onSelectDebate: (debate: DebateRecord) => void;
  onDeleteDebate: (debate: DebateRecord) => void;
  onSendToNewsAnalysis: (debate: DebateRecord) => void;
  onGoToAnalyzeTab: () => void;
}

export function DebateDashboard({
  debates,
  loading,
  isSignedIn,
  isAdmin,
  seeding,
  filterResetKey = 0,
  highlightedDebateId = null,
  bannerMessage = '',
  onDismissBanner,
  onSeedSamples,
  onSelectDebate,
  onDeleteDebate,
  onSendToNewsAnalysis,
  onGoToAnalyzeTab,
}: DebateDashboardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedParty, setSelectedParty] = useState<string>('ALL');
  const [selectedAgency, setSelectedAgency] = useState<string>('ALL');
  const [selectedNegLevel, setSelectedNegLevel] = useState<'ALL' | NegativeLevel>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (filterResetKey > 0) {
      setSearchQuery('');
      setSelectedParty('ALL');
      setSelectedAgency('ALL');
      setSelectedNegLevel('ALL');
      setCurrentPage(1);
    }
  }, [filterResetKey]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedParty, selectedAgency, selectedNegLevel]);

  const parties = useMemo(() => {
    const set = new Set<string>();
    debates.forEach((d) => {
      if (d.party) set.add(d.party);
    });
    return Array.from(set).sort();
  }, [debates]);

  const agencies = useMemo(() => {
    const set = new Set<string>();
    debates.forEach((d) => {
      d.agencies.forEach((a) => {
        if (a) set.add(a);
      });
    });
    return Array.from(set).sort();
  }, [debates]);

  const filteredDebates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return debates.filter((d) => {
      if (selectedParty !== 'ALL' && d.party !== selectedParty) return false;
      if (selectedAgency !== 'ALL' && !d.agencies.includes(selectedAgency)) return false;
      if (selectedNegLevel !== 'ALL' && d.negativeLevel !== selectedNegLevel) return false;
      if (!q) return true;
      const hay = [
        d.mpName,
        d.party,
        d.summaryHeadline,
        d.executiveSummary,
        ...d.agencies,
        ...d.topicBullets.flatMap((tb) => [tb.topic, ...tb.points]),
        ...d.negativeWords.map((w) => w.word),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [debates, searchQuery, selectedParty, selectedAgency, selectedNegLevel]);

  // Dashboard analytics derived strictly from filteredDebates
  const stats = useMemo(() => {
    const totalMps = filteredDebates.length;
    const avgNegative =
      totalMps > 0
        ? Math.round(
            filteredDebates.reduce((acc, d) => acc + d.sentiment.negative, 0) / totalMps,
          )
        : 0;
    const totalTopics = filteredDebates.reduce((acc, d) => acc + d.topicBullets.length, 0);

    const agencyCounts = new Map<string, number>();
    const negWordCounts = new Map<string, number>();
    const posWordCounts = new Map<string, number>();

    filteredDebates.forEach((d) => {
      d.agencies.forEach((a) => {
        agencyCounts.set(a, (agencyCounts.get(a) ?? 0) + 1);
      });
      d.negativeWords.forEach((w) => {
        negWordCounts.set(w.word, (negWordCounts.get(w.word) ?? 0) + w.count);
      });
      d.positiveWords.forEach((w) => {
        posWordCounts.set(w.word, (posWordCounts.get(w.word) ?? 0) + w.count);
      });
    });

    const topAgencies = Array.from(agencyCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const topNegWords = Array.from(negWordCounts.entries())
      .map(([word, count]) => ({ word, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const topPosWords = Array.from(posWordCounts.entries())
      .map(([word, count]) => ({ word, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    return {
      totalMps,
      avgNegative,
      totalTopics,
      topAgency: topAgencies[0]?.name ?? '-',
      topAgencies,
      topNegWords,
      topPosWords,
    };
  }, [filteredDebates]);

  const maxAgencyCount = Math.max(1, ...stats.topAgencies.map((a) => a.count));
  const maxNegCount = Math.max(1, ...stats.topNegWords.map((w) => w.count));

  const totalPages = Math.max(1, Math.ceil(filteredDebates.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedDebates = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredDebates.slice(start, start + PAGE_SIZE);
  }, [filteredDebates, safePage]);

  const pageRangeStart = filteredDebates.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const pageRangeEnd = Math.min(safePage * PAGE_SIZE, filteredDebates.length);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedParty !== 'ALL' ||
    selectedAgency !== 'ALL' ||
    selectedNegLevel !== 'ALL';

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedParty('ALL');
    setSelectedAgency('ALL');
    setSelectedNegLevel('ALL');
    setCurrentPage(1);
  };

  const handleGoToPage = (nextPage: number) => {
    const bounded = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(bounded);
    document.getElementById('dashboard-debates-table')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const handleExportPdf = async (debate: DebateRecord) => {
    if (exportingId) return;
    setExportingId(debate.id);
    try {
      await exportDebateToPdf(debate);
    } finally {
      setExportingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* KPI Overview Strip */}
      <section aria-label="ตัวชี้วัดภาพรวมการอภิปราย" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">จำนวน ส.ส. ในฐานข้อมูล</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums font-mono">
            {stats.totalMps} <span className="text-sm font-normal text-slate-500 font-sans">ท่าน</span>
          </div>
          <div className="text-xs text-slate-500">ไม่ซ้ำชื่อตามฐานข้อมูล</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">ค่าเฉลี่ยกระแสเชิงลบ</div>
          <div className="text-2xl font-bold text-red-700 tabular-nums font-mono">
            {stats.avgNegative}%
          </div>
          <div className="text-xs text-slate-500">ประเมินจากอารมณ์คำอภิปรายรวม</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">ประเด็นวิพากษ์ทั้งหมด</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums font-mono">
            {stats.totalTopics} <span className="text-sm font-normal text-slate-500 font-sans">หัวข้อ</span>
          </div>
          <div className="text-xs text-slate-500">แยกหัวข้อแบบ Bullet Point</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">หน่วยงานที่ถูกพาดพิงสูงสุด</div>
          <div className="text-base font-bold text-slate-900 truncate pt-1" title={stats.topAgency}>
            {stats.topAgency}
          </div>
          <div className="text-xs text-slate-500">เรียงตามจำนวน ส.ส. ที่อภิปราย</div>
        </div>
      </section>

      {/* Visual Dashboard Charts */}
      {debates.length > 0 && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Chart 1: Sentiment Comparison by MP */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                สัดส่วนกระแสเชิงลบราย ส.ส.
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">ลบ / กลาง / บวก</span>
            </div>
            <div className="space-y-3.5">
              {filteredDebates.slice(0, 6).map((d) => (
                <div key={d.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => onSelectDebate(d)}
                      className="font-medium text-slate-800 hover:text-slate-950 hover:underline truncate pr-2 text-left"
                      title="คลิกเพื่อเปิด Pop-up ข้อมูล ส.ส."
                    >
                      {d.mpName} <span className="text-slate-400 font-normal">· {d.party}</span>
                    </button>
                    <span className="font-mono tabular-nums font-semibold text-red-700 shrink-0">
                      {d.sentiment.negative}%
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden flex">
                    <div
                      style={{ width: `${d.sentiment.negative}%` }}
                      className="bg-red-600 h-full"
                    />
                    <div
                      style={{ width: `${d.sentiment.neutral}%` }}
                      className="bg-amber-400 h-full"
                    />
                    <div
                      style={{ width: `${d.sentiment.positive}%` }}
                      className="bg-emerald-600 h-full"
                    />
                  </div>
                </div>
              ))}
              {filteredDebates.length === 0 && (
                <p className="text-xs text-slate-400 py-4 text-center">
                  ไม่มีข้อมูลตรงกับเงื่อนไขที่กรอง
                </p>
              )}
            </div>
          </div>

          {/* Chart 2: Top Mentioned Agencies */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              หน่วยงานที่ถูกพาดพิงมากที่สุด
            </h2>
            <div className="space-y-3">
              {stats.topAgencies.map((ag) => (
                <div key={ag.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 truncate pr-3">{ag.name}</span>
                    <span className="font-mono tabular-nums text-slate-600 shrink-0">
                      {ag.count} ครั้ง
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-slate-800"
                      style={{ width: `${Math.round((ag.count / maxAgencyCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
              {stats.topAgencies.length === 0 && (
                <p className="text-xs text-slate-400 py-4 text-center">ยังไม่มีข้อมูลหน่วยงาน</p>
              )}
            </div>
          </div>

          {/* Chart 3: Top Aggregated Negative Keywords */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              คำสำคัญเชิงลบที่ถูกกล่าวถึงบ่อย
            </h2>
            <div className="space-y-3">
              {stats.topNegWords.map((w) => (
                <div key={w.word} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 truncate pr-3">{w.word}</span>
                    <span className="font-mono tabular-nums text-red-700 shrink-0">
                      {w.count}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-red-600"
                      style={{ width: `${Math.round((w.count / maxNegCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
              {stats.topNegWords.length === 0 && (
                <p className="text-xs text-slate-400 py-4 text-center">ยังไม่มีข้อมูลคำสำคัญ</p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Filter Toolbar & High-Density Table */}
      <section
        id="dashboard-debates-table"
        className="bg-white border border-slate-200 rounded-lg overflow-hidden scroll-mt-20"
      >
        {bannerMessage && (
          <div className="px-5 py-3 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-3 text-xs text-emerald-900">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{bannerMessage}</span>
            </div>
            {onDismissBanner && (
              <button
                type="button"
                onClick={onDismissBanner}
                aria-label="ปิดข้อความแจ้งเตือน"
                className="p-1 text-emerald-700 hover:text-emerald-950 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="p-5 border-b border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                ตารางสรุปข้อมูลการอภิปรายราย ส.ส. (ฐานข้อมูล)
              </h2>
              <p className="text-xs text-slate-500">
                คลิกที่ชื่อ ส.ส. หรือแถวรายการเพื่อเปิด Pop-up บทวิเคราะห์ฉบับเต็ม · กรองตามพรรค หน่วยงาน หรือระดับกระแสเชิงลบ
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isSignedIn && (debates.length === 0 || isAdmin) && (
                <button
                  type="button"
                  onClick={onSeedSamples}
                  disabled={seeding}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <Database className="w-3.5 h-3.5" />
                  {seeding ? 'กำลังบันทึกตัวอย่าง...' : 'โหลดข้อมูลตัวอย่างจากเอกสารแนบ'}
                </button>
              )}
              <button
                type="button"
                onClick={onGoToAnalyzeTab}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                เพิ่ม/วิเคราะห์ ส.ส. ใหม่
              </button>
            </div>
          </div>

          {/* Filter Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-4 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อ ส.ส., ประเด็น, คำเชิงลบ..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-slate-400 transition-colors"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                aria-label="กรองตามพรรคการเมือง"
                value={selectedParty}
                onChange={(e) => setSelectedParty(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-slate-400"
              >
                <option value="ALL">ทุกพรรคการเมือง</option>
                {parties.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <select
                aria-label="กรองตามหน่วยงานที่พาดพิง"
                value={selectedAgency}
                onChange={(e) => setSelectedAgency(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-slate-400"
              >
                <option value="ALL">ทุกหน่วยงาน / กรม</option>
                {agencies.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3 flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
              {(['ALL', 'สูง', 'ปานกลาง', 'ต่ำ'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSelectedNegLevel(lvl)}
                  className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    selectedNegLevel === lvl
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lvl === 'ALL' ? 'ทุกระดับ' : lvl}
                </button>
              ))}
            </div>
          </div>

          {debates.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 border-t border-slate-100 text-xs">
              <span className="font-semibold text-slate-600 shrink-0">
                เรียกดูรายชื่อ ส.ส. ในฐานข้อมูล (คลิกเปิด Pop-up):
              </span>
              {debates.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectDebate(d)}
                  className={`font-medium transition-colors border-b pb-0.5 ${
                    highlightedDebateId === d.id
                      ? 'text-emerald-800 border-emerald-600 font-semibold'
                      : 'text-slate-800 border-slate-300 hover:text-slate-950 hover:border-slate-900'
                  }`}
                >
                  {d.mpName}
                </button>
              ))}
            </div>
          )}

          {hasActiveFilters && (
            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span className="tabular-nums">
                แสดง {filteredDebates.length} จากทั้งหมด {debates.length} รายการ
              </span>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium"
              >
                <RotateCcw className="w-3 h-3" />
                ล้างตัวกรอง
              </button>
            </div>
          )}
        </div>

        {/* Table Content */}
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-14 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filteredDebates.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-800">
              {debates.length === 0
                ? isSignedIn
                  ? 'ยังไม่มีข้อมูลการอภิปรายที่บันทึกในฐานข้อมูล'
                  : 'กรุณาเข้าสู่ระบบด้วย Google เพื่อบันทึกและเรียกดูข้อมูลการอภิปรายในฐานข้อมูล'
                : 'ไม่พบรายการที่ตรงกับตัวกรองปัจจุบัน'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {debates.length === 0
                ? 'คุณสามารถโหลดข้อมูลตัวอย่างจากเอกสารแนบ (ส.ส. ชลณัฏฐ์ โกยกุล และ ส.ส. กรวีร์ ปริศนานันทกุล) หรืออัปโหลดไฟล์ PDF เพื่อวิเคราะห์ ส.ส. คนใหม่ได้ทันที'
                : 'ลองปรับคำค้นหาหรือล้างตัวกรองเพื่อดูข้อมูลทั้งหมด'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 w-[18%]">ส.ส. / พรรค</th>
                  <th className="py-3 px-4 w-[18%]">หน่วยงานที่พาดพิง</th>
                  <th className="py-3 px-4 w-[36%]">บทสรุป & หัวข้อ Bullet Points</th>
                  <th className="py-3 px-4 w-[15%]">กระแสเชิงลบ</th>
                  <th className="py-3 px-4 w-[13%] text-right">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {paginatedDebates.map((debate) => {
                  const isHighlighted = highlightedDebateId === debate.id;
                  return (
                  <tr
                    key={debate.id}
                    onClick={() => onSelectDebate(debate)}
                    className={`cursor-pointer transition-colors align-top ${
                      isHighlighted
                        ? 'bg-emerald-50/70 hover:bg-emerald-50'
                        : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-4 px-4 space-y-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDebate(debate);
                        }}
                        className="font-semibold text-slate-900 hover:underline text-left block"
                      >
                        {debate.mpName}
                      </button>
                      <div className="text-xs text-slate-500">
                        {debate.party}
                        {debate.debateTime ? ` · ${debate.debateTime}` : ''}
                      </div>
                    </td>

                    <td className="py-4 px-4">
                      <div className="text-xs text-slate-700 leading-relaxed">
                        {debate.agencies.length > 0
                          ? debate.agencies.slice(0, 3).join(' · ')
                          : '-'}
                        {debate.agencies.length > 3 && (
                          <span className="text-slate-400">
                            {' '}
                            +{debate.agencies.length - 3} หน่วยงาน
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-4 px-4 space-y-2">
                      <p className="text-xs font-medium text-slate-900 leading-relaxed">
                        {debate.summaryHeadline}
                      </p>
                      <ul className="text-xs text-slate-600 list-disc pl-4 space-y-1">
                        {debate.topicBullets.slice(0, 3).map((tb, idx) => (
                          <li key={idx} className="leading-snug">
                            <span className="font-medium text-slate-800">{tb.topic}</span>
                            {tb.points[0] ? ` — ${tb.points[0]}` : ''}
                          </li>
                        ))}
                      </ul>
                      {debate.topicBullets.length > 3 && (
                        <div className="text-xs text-slate-400 tabular-nums">
                          และอีก {debate.topicBullets.length - 3} ประเด็น (คลิกดูทั้งหมด)
                        </div>
                      )}
                    </td>

                    <td className="py-4 px-4 space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`text-xs font-semibold ${
                            debate.negativeLevel === 'สูง'
                              ? 'text-red-700'
                              : debate.negativeLevel === 'ปานกลาง'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {debate.negativeLevel}
                        </span>
                        <span className="font-mono tabular-nums text-xs font-semibold text-slate-900">
                          {debate.sentiment.negative}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-sm overflow-hidden">
                        <div
                          className="h-full bg-red-600"
                          style={{ width: `${debate.sentiment.negative}%` }}
                        />
                      </div>
                      <div className="text-xs text-slate-500 leading-snug">
                        {debate.negativeWords
                          .slice(0, 3)
                          .map((w) => w.word)
                          .join(', ')}
                      </div>
                    </td>

                    <td className="py-4 px-4" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectDebate(debate)}
                          title="เปิดดูบทวิเคราะห์แบบ Pop-up"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 hover:text-slate-900 rounded transition-colors whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          ดูข้อมูล
                        </button>
                        <button
                          type="button"
                          onClick={() => onSendToNewsAnalysis(debate)}
                          title="วิเคราะห์ข่าว Google Search"
                          className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
                        >
                          <Newspaper className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExportPdf(debate)}
                          disabled={exportingId === debate.id}
                          title="ดาวน์โหลดรายงานสรุป ส.ส. เป็นไฟล์ PDF"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded transition-colors whitespace-nowrap disabled:opacity-60"
                        >
                          {exportingId === debate.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FileDown className="w-3.5 h-3.5" />
                          )}
                          PDF
                        </button>
                        {isAdmin &&
                          (confirmDeleteId === debate.id ? (
                            <div className="inline-flex items-center gap-1 bg-red-50 border border-red-200 rounded px-1.5 py-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  onDeleteDebate(debate);
                                }}
                                className="text-[11px] font-semibold text-red-700 hover:text-red-900 px-1"
                              >
                                ยืนยันลบ
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-[11px] text-slate-500 hover:text-slate-800 px-1"
                              >
                                ยกเลิก
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(debate.id)}
                              title="ลบข้อมูล (เฉพาะผู้ดูแลระบบ)"
                              className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ))}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
              <div className="text-slate-600 tabular-nums">
                แสดงลำดับที่{' '}
                <span className="font-semibold text-slate-900">
                  {pageRangeStart}–{pageRangeEnd}
                </span>{' '}
                จากทั้งหมด{' '}
                <span className="font-semibold text-slate-900">{filteredDebates.length}</span> ท่าน
                {' '}· หน้า {safePage} / {totalPages} (สูงสุด {PAGE_SIZE} ท่านต่อหน้า)
              </div>

              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleGoToPage(safePage - 1)}
                    disabled={safePage <= 1}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    ก่อนหน้า
                  </button>

                  <div className="flex items-center gap-1">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => handleGoToPage(pageNum)}
                        className={`min-w-[28px] h-7 px-2 rounded font-mono tabular-nums font-medium transition-colors ${
                          pageNum === safePage
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {pageNum}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleGoToPage(safePage + 1)}
                    disabled={safePage >= totalPages}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                  >
                    ถัดไป
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
