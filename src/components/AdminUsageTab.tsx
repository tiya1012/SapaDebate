import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Coins,
  Cpu,
  Eye,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  SiteStats,
  UsageActionType,
  UsageLogRecord,
  UserProfileRecord,
} from '../types/debate';
import {
  fetchAllUsersForAdmin,
  fetchSiteStats,
  fetchUsageLogsForAdmin,
} from '../utils/usageTracker';

interface AdminUsageTabProps {
  siteStats: SiteStats;
  onStatsUpdated: (stats: SiteStats) => void;
}

const USD_TO_THB = 34.5;

const ACTION_LABELS: Record<UsageActionType, { label: string; style: string }> = {
  visit: { label: 'เข้าชมเว็บไซต์', style: 'text-slate-700 bg-slate-100' },
  analyze_debate: { label: 'วิเคราะห์คำอภิปราย', style: 'text-indigo-800 bg-indigo-50' },
  save_debate: { label: 'บันทึกข้อมูล ส.ส.', style: 'text-emerald-800 bg-emerald-50' },
  news_analysis: { label: 'วิเคราะห์ข่าว Google Search', style: 'text-sky-800 bg-sky-50' },
  news_monitor: { label: 'มอนิเตอร์ข่าวอัตโนมัติ', style: 'text-amber-800 bg-amber-50' },
  save_news: { label: 'บันทึกรายงานข่าว', style: 'text-teal-800 bg-teal-50' },
};

function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatTokens(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString('th-TH');
}

function formatThb(usd: number): string {
  const thb = Math.max(0, usd) * USD_TO_THB;
  if (thb === 0) return '฿0.00';
  const digits = thb < 1 ? 3 : 2;
  return `฿${thb.toLocaleString('th-TH', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

function formatUsd(usd: number): string {
  const safe = Math.max(0, usd);
  return `$${safe.toLocaleString('en-US', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  })}`;
}

export function AdminUsageTab({ siteStats, onStatsUpdated }: AdminUsageTabProps) {
  const [users, setUsers] = useState<UserProfileRecord[]>([]);
  const [logs, setLogs] = useState<UsageLogRecord[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>('ALL');
  const [userSearch, setUserSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [logsLoading, setLogsLoading] = useState(false);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [latestStats, userRows, logRows] = await Promise.all([
        fetchSiteStats(),
        fetchAllUsersForAdmin(),
        fetchUsageLogsForAdmin(selectedUserId === 'ALL' ? undefined : selectedUserId),
      ]);
      onStatsUpdated(latestStats);
      setUsers(userRows);
      setLogs(logRows);
    } catch (err) {
      console.error('Admin fetch error:', err);
      setError('ไม่สามารถโหลดข้อมูลผู้ใช้งานจากฐานข้อมูลได้ กรุณาลองรีเฟรชอีกครั้ง');
    } finally {
      setLoading(false);
    }
  }, [onStatsUpdated, selectedUserId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSelectUser = async (uid: string) => {
    setSelectedUserId(uid);
    setLogsLoading(true);
    setError('');
    try {
      const logRows = await fetchUsageLogsForAdmin(uid === 'ALL' ? undefined : uid);
      setLogs(logRows);
    } catch (err) {
      console.error('Admin logs fetch error:', err);
      setError('ไม่สามารถโหลดประวัติการใช้งานของผู้ใช้นี้ได้ กรุณาลองรีเฟรชอีกครั้ง');
    } finally {
      setLogsLoading(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q),
    );
  }, [users, userSearch]);

  const totals = useMemo(() => {
    return users.reduce(
      (acc, u) => ({
        debateAnalyses: acc.debateAnalyses + u.debateAnalysisCount,
        newsAnalyses: acc.newsAnalyses + u.newsAnalysisCount,
        savedItems: acc.savedItems + u.savedDebateCount + u.savedNewsCount,
        promptTokens: acc.promptTokens + u.totalPromptTokens,
        outputTokens: acc.outputTokens + u.totalOutputTokens,
        totalTokens: acc.totalTokens + u.totalTokens,
        totalCostUsd: acc.totalCostUsd + u.totalCostUsd,
      }),
      {
        debateAnalyses: 0,
        newsAnalyses: 0,
        savedItems: 0,
        promptTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        totalCostUsd: 0,
      },
    );
  }, [users]);

  const selectedUserObj = useMemo(
    () => users.find((u) => u.uid === selectedUserId) ?? null,
    [users, selectedUserId],
  );

  return (
    <div className="space-y-6">
      {/* Admin Header */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-800">
              <ShieldCheck className="w-4 h-4" />
              Admin Console (ผู้ดูแลระบบ)
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              สถิติผู้เข้าชม การใช้ Token และประมาณการค่าใช้จ่ายรายผู้ใช้งาน
            </h1>
            <p className="text-xs text-slate-500">
              ติดตามจำนวนการเข้าชม การใช้ Token (Input / Output) และค่าใช้จ่าย API โดยประมาณของบัญชี Gmail แต่ละราย
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors disabled:opacity-60 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            รีเฟรชข้อมูล
          </button>
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-1">
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-slate-400" />
              ผู้เข้าชม / บัญชี Gmail
            </div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums font-mono">
              {siteStats.totalVisits.toLocaleString('th-TH')}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              ผู้ใช้ยืนยันแล้ว {Math.max(users.length, siteStats.uniqueUsers).toLocaleString('th-TH')} บัญชี
            </div>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-1">
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-slate-400" />
              เรียกใช้ AI วิเคราะห์รวม
            </div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums font-mono">
              {(totals.debateAnalyses + totals.newsAnalyses).toLocaleString('th-TH')}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              อภิปราย {totals.debateAnalyses.toLocaleString('th-TH')} · ข่าว {totals.newsAnalyses.toLocaleString('th-TH')} ครั้ง
            </div>
          </div>

          <div className="p-4 bg-indigo-50/60 border border-indigo-200 rounded-md space-y-1">
            <div className="text-xs text-indigo-800 flex items-center gap-1.5 font-medium">
              <Cpu className="w-3.5 h-3.5 text-indigo-600" />
              Token ที่ใช้รวมทั้งหมด
            </div>
            <div className="text-2xl font-bold text-indigo-950 tabular-nums font-mono">
              {formatTokens(totals.totalTokens)}
            </div>
            <div className="text-[11px] text-indigo-800/80 tabular-nums font-mono">
              In {formatTokens(totals.promptTokens)} · Out {formatTokens(totals.outputTokens)}
            </div>
          </div>

          <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-md space-y-1">
            <div className="text-xs text-emerald-800 flex items-center gap-1.5 font-medium">
              <Coins className="w-3.5 h-3.5 text-emerald-600" />
              ค่าใช้จ่าย API โดยประมาณรวม
            </div>
            <div className="text-2xl font-bold text-emerald-950 tabular-nums font-mono">
              {formatThb(totals.totalCostUsd)}
            </div>
            <div className="text-[11px] text-emerald-800/80 tabular-nums font-mono">
              {formatUsd(totals.totalCostUsd)} USD (เรท ~฿{USD_TO_THB}/$)
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Users Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              รายชื่อผู้ใช้งาน สรุป Token และค่าใช้จ่ายรายบุคคล ({filteredUsers.length} บัญชี)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              คลิกที่แถวผู้ใช้งานเพื่อกรองดูประวัติการใช้งาน Token และค่าใช้จ่ายรายครั้งด้านล่าง
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="ค้นหาชื่อหรืออีเมล Gmail..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-slate-400"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                <th className="py-3 px-4">ผู้ใช้งาน (Gmail)</th>
                <th className="py-3 px-3 text-right">เข้าชม</th>
                <th className="py-3 px-3 text-right">อภิปราย / ข่าว</th>
                <th className="py-3 px-3 text-right">บันทึก</th>
                <th className="py-3 px-3 text-right">Token รวม (In / Out)</th>
                <th className="py-3 px-3 text-right">ค่าใช้จ่ายโดยประมาณ</th>
                <th className="py-3 px-4">ใช้งานล่าสุด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    กำลังโหลดรายชื่อผู้ใช้งาน...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    ไม่พบผู้ใช้งานที่ตรงกับคำค้นหา
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isSelected = selectedUserId === u.uid;
                  return (
                    <tr
                      key={u.uid}
                      onClick={() => void handleSelectUser(isSelected ? 'ALL' : u.uid)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          {u.photoURL ? (
                            <img
                              src={u.photoURL}
                              alt=""
                              className="w-7 h-7 rounded-full border border-slate-200 object-cover shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-slate-800 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                              {(u.displayName || u.email || 'U').slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                              <span className="truncate">{u.displayName || 'ไม่ระบุชื่อ'}</span>
                              {u.role === 'admin' && (
                                <span className="text-[10px] font-bold text-indigo-800 bg-indigo-100 px-1.5 py-0.5 rounded">
                                  ADMIN
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono truncate">
                              {u.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {u.visitCount.toLocaleString('th-TH')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {u.debateAnalysisCount.toLocaleString('th-TH')} / {u.newsAnalysisCount.toLocaleString('th-TH')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {(u.savedDebateCount + u.savedNewsCount).toLocaleString('th-TH')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-indigo-950">
                          {formatTokens(u.totalTokens)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          In {formatTokens(u.totalPromptTokens)} · Out {formatTokens(u.totalOutputTokens)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-emerald-800">
                          {formatThb(u.totalCostUsd)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {formatUsd(u.totalCostUsd)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap tabular-nums">
                        {formatDateTime(u.lastActiveAtMs)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Per-User Activity Log Feed */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {selectedUserObj
                ? `ประวัติการใช้งานของ ${selectedUserObj.displayName || selectedUserObj.email}`
                : 'ประวัติการใช้งานและอัตราสิ้นเปลือง Token ล่าสุด (100 รายการล่าสุด)'}
            </h2>
            {selectedUserObj && (
              <p className="text-xs text-slate-500 font-mono mt-0.5 tabular-nums">
                {selectedUserObj.email} · รวม {formatTokens(selectedUserObj.totalTokens)} tokens · {formatThb(selectedUserObj.totalCostUsd)} ({formatUsd(selectedUserObj.totalCostUsd)})
              </p>
            )}
          </div>
          {selectedUserId !== 'ALL' && (
            <button
              type="button"
              onClick={() => void handleSelectUser('ALL')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors self-start sm:self-auto"
            >
              ดูประวัติผู้ใช้ทั้งหมด
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100">
          {logsLoading ? (
            <div className="p-8 text-center text-xs text-slate-400">
              กำลังโหลดประวัติการใช้งาน...
            </div>
          ) : logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              ยังไม่มีบันทึกกิจกรรมการใช้งาน
            </div>
          ) : (
            logs.map((log) => {
              const badge = ACTION_LABELS[log.actionType] ?? ACTION_LABELS.visit;
              const hasTokenUsage = log.totalTokens > 0 || log.estimatedCostUsd > 0;
              return (
                <div
                  key={log.id}
                  className="px-6 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <span className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${badge.style}`}>
                      {badge.label}
                    </span>
                    <span className="font-medium text-slate-900 truncate max-w-md">
                      {log.actionDetail}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 font-mono truncate">{log.userEmail}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasTokenUsage && (
                      <div
                        className="inline-flex items-center gap-2 px-2 py-0.5 rounded bg-slate-50 border border-slate-200 font-mono tabular-nums text-[11px]"
                        title={`Input: ${formatTokens(log.promptTokens)} | Output: ${formatTokens(log.outputTokens)} | Cost: ${formatUsd(log.estimatedCostUsd)}`}
                      >
                        {log.model && (
                          <span className="text-slate-500">{log.model}</span>
                        )}
                        <span className="font-semibold text-indigo-800">
                          {formatTokens(log.totalTokens)} tok
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-semibold text-emerald-700">
                          {formatThb(log.estimatedCostUsd)}
                        </span>
                        <span className="text-slate-400">
                          ({formatUsd(log.estimatedCostUsd)})
                        </span>
                      </div>
                    )}
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {formatDateTime(log.createdAtMs)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500">
          หมายเหตุ: ค่าใช้จ่ายเป็นการประมาณการจากจำนวน Input/Output Token ของ Gemini API และค่าบริการ Google Search Grounding (แปลงเป็นเงินบาทที่ประมาณ ฿{USD_TO_THB} ต่อ 1 USD) เพื่อใช้ติดตามงบประมาณรายผู้ใช้งาน
        </div>
      </section>
    </div>
  );
}
