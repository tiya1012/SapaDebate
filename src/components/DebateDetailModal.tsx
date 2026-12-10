import { useState } from 'react';
import { X, Newspaper, FileText, Building2, MessageSquareWarning, CheckCircle2, FileDown, Printer, Loader2 } from 'lucide-react';
import type { DebateRecord } from '../types/debate';
import { exportDebateToPdf, printDebateSummary } from '../utils/exportDebatePdf';
import { WordCloudCard } from './WordCloudCard';

interface DebateDetailModalProps {
  debate: DebateRecord | null;
  onClose: () => void;
  onAnalyzeNews: (debate: DebateRecord) => void;
}

export function DebateDetailModal({
  debate,
  onClose,
  onAnalyzeNews,
}: DebateDetailModalProps) {
  const [exportingPdf, setExportingPdf] = useState(false);

  if (!debate) return null;

  const handleDownloadPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportDebateToPdf(debate);
    } finally {
      setExportingPdf(false);
    }
  };

  const maxTopWord = Math.max(1, ...debate.topWords.map((w) => w.count));
  const maxPosWord = Math.max(1, ...debate.positiveWords.map((w) => w.count));
  const maxNegWord = Math.max(1, ...debate.negativeWords.map((w) => w.count));

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-start justify-center overflow-y-auto p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-5xl my-4 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 bg-slate-50/70">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-medium text-slate-700">{debate.party}</span>
              {debate.debateTime && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">เวลา {debate.debateTime}</span>
                </>
              )}
              {debate.sourceFileName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[260px]">{debate.sourceFileName}</span>
                </>
              )}
            </div>
            <h2
              id="detail-modal-title"
              className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight"
            >
              ส.ส. {debate.mpName}
            </h2>
            <p className="text-sm text-slate-700 leading-relaxed">{debate.summaryHeadline}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-md hover:bg-indigo-100 transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              {exportingPdf ? 'กำลังสร้าง PDF...' : 'ดาวน์โหลด PDF'}
            </button>
            <button
              type="button"
              onClick={() => printDebateSummary(debate)}
              title="สั่งพิมพ์รายงาน"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              พิมพ์
            </button>
            <button
              type="button"
              onClick={() => onAnalyzeNews(debate)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Newspaper className="w-3.5 h-3.5" />
              เช็คข่าว Google Search
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างรายละเอียด"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-md transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-8">
          {/* Metadata strip: Agencies & Sentiment */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pb-6 border-b border-slate-200">
            <div className="md:col-span-2 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Building2 className="w-3.5 h-3.5" />
                หน่วยงาน / กรมที่ถูกพาดพิง
              </div>
              <div className="text-sm text-slate-800 leading-relaxed">
                {debate.agencies.length > 0
                  ? debate.agencies.join(' · ')
                  : 'ไม่ระบุหน่วยงานเฉพาะเจาะจง'}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>ภาพรวมอารมณ์คำอภิปราย</span>
                <span
                  className={`font-semibold ${
                    debate.negativeLevel === 'สูง'
                      ? 'text-red-700'
                      : debate.negativeLevel === 'ปานกลาง'
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                  }`}
                >
                  กระแสเชิงลบ{debate.negativeLevel}
                </span>
              </div>
              <div className="h-2.5 w-full bg-slate-100 rounded-sm overflow-hidden flex">
                <div
                  style={{ width: `${debate.sentiment.positive}%` }}
                  className="bg-emerald-600 h-full"
                  title={`บวก ${debate.sentiment.positive}%`}
                />
                <div
                  style={{ width: `${debate.sentiment.negative}%` }}
                  className="bg-red-600 h-full"
                  title={`ลบ ${debate.sentiment.negative}%`}
                />
                <div
                  style={{ width: `${debate.sentiment.neutral}%` }}
                  className="bg-amber-400 h-full"
                  title={`กลาง ${debate.sentiment.neutral}%`}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                <span>บวก {debate.sentiment.positive}%</span>
                <span className="font-semibold text-red-700">ลบ {debate.sentiment.negative}%</span>
                <span>กลาง {debate.sentiment.neutral}%</span>
              </div>
            </div>
          </div>

          {/* Executive Summary */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-slate-500" />
              บทวิเคราะห์ภาพรวม
            </h3>
            <p className="text-sm text-slate-700 leading-7 whitespace-pre-line">
              {debate.executiveSummary}
            </p>
          </section>

          {/* Structured Bullet Points by Topic */}
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              วิเคราะห์ประเด็นสำคัญ (Bullet Points)
            </h3>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
              {debate.topicBullets.map((section, idx) => (
                <div key={idx} className="p-4 sm:p-5 space-y-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-900">
                      {idx + 1}. ประเด็น: {section.topic}
                    </h4>
                    <span
                      className={`text-xs font-medium tabular-nums ${
                        section.negativeTone === 'สูง'
                          ? 'text-red-700'
                          : section.negativeTone === 'ปานกลาง'
                            ? 'text-amber-700'
                            : 'text-slate-600'
                      }`}
                    >
                      ระดับเชิงลบ: {section.negativeTone}
                    </span>
                  </div>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5 leading-relaxed">
                    {section.points.map((pt, pIdx) => (
                      <li key={pIdx}>{pt}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          {/* Word Charts: Positive vs Negative vs Top 10 */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
            <div className="border border-slate-200 rounded-lg p-4 space-y-3">
              <h4 className="text-xs font-semibold text-emerald-800">10 คำสำคัญเชิงบวก</h4>
              <div className="space-y-2">
                {debate.positiveWords.slice(0, 10).map((item, i) => (
                  <div key={i} className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-700">
                      <span className="truncate pr-2">{item.word}</span>
                      <span className="font-mono tabular-nums text-slate-500">{item.count}</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-emerald-600"
                        style={{ width: `${Math.round((item.count / maxPosWord) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
                {debate.positiveWords.length === 0 && (
                  <p className="text-xs text-slate-400">ไม่พบคำสำคัญเชิงบวกเด่นชัด</p>
                )}
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-4 space-y-3">
              <h4 className="text-xs font-semibold text-red-800">10 คำสำคัญเชิงลบ</h4>
              <div className="space-y-2">
                {debate.negativeWords.slice(0, 10).map((item, i) => (
                  <div key={i} className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-700">
                      <span className="truncate pr-2">{item.word}</span>
                      <span className="font-mono tabular-nums text-slate-500">{item.count}</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-red-600"
                        style={{ width: `${Math.round((item.count / maxNegWord) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
                {debate.negativeWords.length === 0 && (
                  <p className="text-xs text-slate-400">ไม่พบคำสำคัญเชิงลบเด่นชัด</p>
                )}
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-4 space-y-3">
              <h4 className="text-xs font-semibold text-slate-800">10 คำที่พบบ่อยสุด</h4>
              <div className="space-y-2">
                {debate.topWords.slice(0, 10).map((item, i) => (
                  <div key={i} className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-700">
                      <span className="truncate pr-2">{item.word}</span>
                      <span className="font-mono tabular-nums text-slate-500">{item.count}</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-slate-700"
                        style={{ width: `${Math.round((item.count / maxTopWord) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Word Cloud */}
          <WordCloudCard
            items={debate.wordCloudItems}
            positiveWords={debate.positiveWords}
            negativeWords={debate.negativeWords}
            topWords={debate.topWords}
            title="กลุ่มคำสำคัญ (Word Cloud)"
          />

          {/* Related Policies */}
          {debate.relatedPolicies && (
            <section className="space-y-2 border-t border-slate-200 pt-5">
              <h3 className="text-sm font-semibold text-slate-900">นโยบายรัฐบาลที่เกี่ยวข้อง</h3>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {debate.relatedPolicies}
              </p>
            </section>
          )}

          {/* Opposition Q&A & Department Response Guidance */}
          {debate.qaGuidance.length > 0 && (
            <section className="space-y-3 border-t border-slate-200 pt-5">
              <h3 className="text-sm font-semibold text-slate-900">
                ประเด็นที่น่าจับตา (คำถามฝ่ายค้านและแนวทางชี้แจง)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {debate.qaGuidance.map((qa, idx) => (
                  <div key={idx} className="border border-slate-200 rounded-lg p-4 space-y-3">
                    <div className="flex items-start gap-2 text-xs font-semibold text-slate-900">
                      <MessageSquareWarning className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>คำถาม: {qa.question}</span>
                    </div>
                    <div className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed pt-2 border-t border-slate-100">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>แนวทางการตอบ: {qa.answerStrategy}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
