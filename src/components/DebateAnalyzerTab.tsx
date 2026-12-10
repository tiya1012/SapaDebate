import { useMemo, useState } from 'react';
import { Upload, FileText, Loader2, Save, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { ApiUsageMetrics, DebateAnalysisDraft, DebateRecord, UsageActionType } from '../types/debate';
import { normalizeMpName, parseApiJson, sanitizeDebateDraft } from '../utils/debateHelpers';
import { WordCloudCard } from './WordCloudCard';

interface DebateAnalyzerTabProps {
  existingDebates: DebateRecord[];
  isSignedIn: boolean;
  onSaveDebate: (draft: DebateAnalysisDraft) => Promise<{ updatedExisting: boolean; mpName: string }>;
  onSignIn: () => Promise<boolean>;
  onTrackUsage?: (actionType: UsageActionType, detail: string, usage?: ApiUsageMetrics) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
        return;
      }
      const commaIndex = result.indexOf(',');
      resolve(commaIndex !== -1 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('เกิดข้อผิดพลาดในการอ่านไฟล์'));
    reader.readAsDataURL(file);
  });
}

export function DebateAnalyzerTab({
  existingDebates,
  isSignedIn,
  onSaveDebate,
  onSignIn,
  onTrackUsage,
}: DebateAnalyzerTabProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState('');
  const [overrideMpName, setOverrideMpName] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [draft, setDraft] = useState<DebateAnalysisDraft | null>(null);

  const duplicateMatch = useMemo(() => {
    if (!draft) return null;
    const key = normalizeMpName(draft.mpName);
    return existingDebates.find((d) => d.mpKey === key) ?? null;
  }, [draft, existingDebates]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setError('');
    setSaveMessage('');
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaveMessage('');

    if (!selectedFile && !rawText.trim()) {
      setError('กรุณาเลือกไฟล์ PDF / รูปภาพ / ข้อความ หรือวางเนื้อหาคำอภิปรายก่อนเริ่มวิเคราะห์');
      return;
    }

    setAnalyzing(true);
    try {
      let fileBase64 = '';
      let mimeType = '';
      let fileName = '';

      if (selectedFile) {
        fileName = selectedFile.name;
        mimeType = selectedFile.type || (fileName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'text/plain');
        fileBase64 = await readFileAsBase64(selectedFile);
      }

      const response = await fetch('/api/analyze-debate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName,
          mimeType,
          fileBase64,
          rawText: rawText.trim(),
          overrideMpName: overrideMpName.trim(),
        }),
      });

      const data = await parseApiJson<{
        analysis: Partial<DebateAnalysisDraft>;
        usage?: ApiUsageMetrics;
      }>(response, 'การวิเคราะห์ล้มเหลว');

      const cleanDraft = sanitizeDebateDraft(data.analysis, fileName);
      setDraft(cleanDraft);
      onTrackUsage?.(
        'analyze_debate',
        cleanDraft.mpName || fileName || 'วิเคราะห์คำอภิปราย',
        data.usage,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์เอกสารได้');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaveError('');
    setSaveMessage('');
    if (!isSignedIn) {
      const signedInOk = await onSignIn();
      if (!signedInOk) {
        setSaveError('กรุณาเข้าสู่ระบบด้วย Google ก่อนบันทึกลงฐานข้อมูล');
        return;
      }
    }

    setSaving(true);
    setError('');
    try {
      const result = await onSaveDebate(draft);
      setSaveMessage(
        result.updatedExisting
          ? `อัปเดตข้อมูลของ ส.ส. "${result.mpName}" ในฐานข้อมูลเรียบร้อยแล้ว`
          : `บันทึกข้อมูล ส.ส. รายใหม่ "${result.mpName}" ลงฐานข้อมูลเรียบร้อยแล้ว`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'บันทึกข้อมูลไม่สำเร็จ';
      const friendly = msg.startsWith('{')
        ? 'ไม่สามารถบันทึกข้อมูลลงฐานข้อมูลได้ กรุณาลองใหม่อีกครั้งหรือตรวจสอบการเข้าสู่ระบบ'
        : msg;
      setError(friendly);
      setSaveError(friendly);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Form: Upload & Input */}
      <form
        onSubmit={handleAnalyze}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5"
      >
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900">
            วิเคราะห์เอกสารอภิปรายไม่ไว้วางใจ
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            อัปโหลดไฟล์ PDF บันทึกการประชุมสภา หรือวางข้อความ ระบบจะสรุปประเด็นแบบ Bullet Point
            วิเคราะห์กระแสเชิงลบ และจัดเตรียมบันทึกลงฐานข้อมูลโดยไม่ซ้ำรายชื่อ ส.ส.
          </p>
        </div>

        {/* File input */}
        <div className="space-y-2">
          <label
            htmlFor="debate-file-upload"
            className="block text-xs font-semibold text-slate-700"
          >
            1. เลือกไฟล์เอกสาร (PDF, TXT, PNG, JPG)
          </label>
          <label
            htmlFor="debate-file-upload"
            className="flex flex-col items-center justify-center gap-2 border border-dashed border-slate-300 rounded-lg p-5 bg-slate-50/70 hover:bg-slate-100/70 cursor-pointer transition-colors"
          >
            <Upload className="w-5 h-5 text-slate-500" />
            <span className="text-xs font-medium text-slate-700 text-center">
              {selectedFile
                ? `${selectedFile.name} (${Math.round(selectedFile.size / 1024)} KB)`
                : 'คลิกเพื่อเลือกไฟล์บันทึกการอภิปราย (.pdf / .txt / ภาพ)'}
            </span>
            <input
              id="debate-file-upload"
              type="file"
              accept=".pdf,.txt,.png,.jpg,.jpeg,.webp"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>

        {/* Optional raw text */}
        <div className="space-y-2">
          <label htmlFor="debate-raw-text" className="block text-xs font-semibold text-slate-700">
            2. หรือวางข้อความ/บทถอดเสียงการอภิปราย
          </label>
          <textarea
            id="debate-raw-text"
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="วางเนื้อหาคำอภิปรายหรือบันทึกประเด็นที่ต้องการให้สรุป..."
            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-slate-400"
          />
        </div>

        {/* Override MP Name */}
        <div className="space-y-1.5">
          <label htmlFor="override-mp-name" className="block text-xs font-semibold text-slate-700">
            3. ระบุชื่อ ส.ส. (ถ้าต้องการบันทึกเป็นชื่อ ส.ส. คนใหม่)
          </label>
          <input
            id="override-mp-name"
            type="text"
            value={overrideMpName}
            onChange={(e) => setOverrideMpName(e.target.value)}
            placeholder="เว้นว่างไว้เพื่อให้ระบบดึงชื่อ ส.ส. จากเอกสารอัตโนมัติ"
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
          disabled={analyzing}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors disabled:opacity-60"
        >
          {analyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              กำลังวิเคราะห์เอกสารด้วย AI...
            </>
          ) : (
            <>
              <FileText className="w-4 h-4" />
              เริ่มวิเคราะห์คำอภิปราย
            </>
          )}
        </button>
      </form>

      {/* Right Preview & Deduplication Save Panel */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
        {!draft ? (
          <div className="py-16 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800">
              ผลลัพธ์การวิเคราะห์จะแสดงที่นี่ก่อนบันทึกลงฐานข้อมูล
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              ระบบจะตรวจสอบรายชื่อ ส.ส. เพื่อป้องกันการสร้างข้อมูลซ้ำซ้อน
              และให้คุณแก้ไขชื่อเป็น ส.ส. คนใหม่ได้ก่อนกดบันทึก
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Editable Identity & Deduplication Status */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    ชื่อ ส.ส. (แก้ไขเพื่อบันทึกเป็น ส.ส. คนใหม่ได้)
                  </label>
                  <input
                    type="text"
                    value={draft.mpName}
                    onChange={(e) => setDraft({ ...draft, mpName: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">พรรคการเมือง</label>
                  <input
                    type="text"
                    value={draft.party}
                    onChange={(e) => setDraft({ ...draft, party: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-500"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-slate-200">
                <div className="text-xs leading-relaxed">
                  {duplicateMatch ? (
                    <span className="text-amber-800 font-medium">
                      พบชื่อ ส.ส. "{duplicateMatch.mpName}" ในฐานข้อมูลแล้ว —
                      การบันทึกจะอัปเดตข้อมูลเดิมโดยไม่สร้างซ้ำ (หรือเปลี่ยนชื่อด้านบนเพื่อสร้าง ส.ส. คนใหม่)
                    </span>
                  ) : (
                    <span className="text-emerald-700 font-medium">
                      รายชื่อ ส.ส. ใหม่ — พร้อมบันทึกลงฐานข้อมูล
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || !draft.mpName.trim()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  {isSignedIn
                    ? duplicateMatch
                      ? 'อัปเดตข้อมูล ส.ส. เดิม'
                      : 'บันทึกลงฐานข้อมูล'
                    : 'เข้าสู่ระบบเพื่อบันทึก'}
                </button>
              </div>
            </div>

            {saveError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{saveError}</span>
              </div>
            )}

            {saveMessage && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-start gap-2 text-xs text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{saveMessage}</span>
              </div>
            )}

            {/* Preview Summary & Sentiment */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>หน่วยงานที่พาดพิง: {draft.agencies.join(' · ') || '-'}</span>
                <span className="font-mono tabular-nums font-semibold text-red-700">
                  กระแสเชิงลบ {draft.sentiment.negative}% ({draft.negativeLevel})
                </span>
              </div>
              <div className="space-y-1.5">
                <div className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden flex">
                  <div
                    style={{ width: `${draft.sentiment.positive}%` }}
                    className="bg-emerald-600 h-full"
                    title={`เชิงบวก ${draft.sentiment.positive}%`}
                  />
                  <div
                    style={{ width: `${draft.sentiment.negative}%` }}
                    className="bg-red-600 h-full"
                    title={`เชิงลบ ${draft.sentiment.negative}%`}
                  />
                  <div
                    style={{ width: `${draft.sentiment.neutral}%` }}
                    className="bg-amber-400 h-full"
                    title={`เป็นกลาง ${draft.sentiment.neutral}%`}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                  <span>บวก {draft.sentiment.positive}%</span>
                  <span className="font-medium text-red-700">ลบ {draft.sentiment.negative}%</span>
                  <span>กลาง {draft.sentiment.neutral}%</span>
                </div>
              </div>
              <h3 className="text-base font-semibold text-slate-900 pt-1">{draft.summaryHeadline}</h3>
              <p className="text-sm text-slate-700 leading-relaxed">{draft.executiveSummary}</p>
            </div>

            {/* Word Cloud Visualization */}
            <WordCloudCard
              items={draft.wordCloudItems}
              positiveWords={draft.positiveWords}
              negativeWords={draft.negativeWords}
              topWords={draft.topWords}
              title="กลุ่มคำสำคัญจากการวิเคราะห์ (Word Cloud)"
            />

            {/* Preview Topic Bullets */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-slate-600">
                หัวข้อประเด็นสำคัญ ({draft.topicBullets.length} ประเด็น)
              </h4>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {draft.topicBullets.map((tb, idx) => (
                  <div key={idx} className="p-4 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {idx + 1}. {tb.topic}
                      </span>
                      <span className="text-xs text-red-700 font-medium shrink-0">
                        เชิงลบ: {tb.negativeTone}
                      </span>
                    </div>
                    <ul className="text-xs text-slate-700 list-disc pl-5 space-y-1 leading-relaxed">
                      {tb.points.map((pt, pIdx) => (
                        <li key={pIdx}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
