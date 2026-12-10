import type {
  DebateAnalysisDraft,
  NegativeLevel,
  NewsAnalysisResult,
} from '../types/debate';

export function normalizeMpName(rawName: string): string {
  return rawName
    .trim()
    .replace(/^(ส\.ส\.|สส\.|นาย|นางสาว|นาง|ดร\.|ผศ\.|รศ\.|ศ\.|พล\.อ\.|พล\.ต\.อ\.)\s*/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export async function computeDeterministicDebateId(uid: string, mpKey: string): Promise<string> {
  const input = `${uid}::${mpKey}`;
  const encoded = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `mp_${hex.slice(0, 32)}`;
}

export async function computeNewsAnalysisId(uid: string, queryTopic: string): Promise<string> {
  const input = `${uid}::news::${queryTopic.trim().toLowerCase()}`;
  const encoded = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `news_${hex.slice(0, 32)}`;
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return trimmed.slice(0, maxLen);
}

function normalizeNegativeLevel(val: unknown, negPct: number): NegativeLevel {
  if (val === 'สูง' || val === 'ปานกลาง' || val === 'ต่ำ') return val;
  if (negPct >= 60) return 'สูง';
  if (negPct >= 35) return 'ปานกลาง';
  return 'ต่ำ';
}

function normalizeSentiment(raw: unknown): { positive: number; negative: number; neutral: number } {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  let pos = Math.max(0, Math.min(100, Number(s.positive) || 0));
  let neg = Math.max(0, Math.min(100, Number(s.negative) || 0));
  let neu = Math.max(0, Math.min(100, Number(s.neutral) || 0));
  const sum = pos + neg + neu;
  if (sum <= 0) {
    return { positive: 10, negative: 70, neutral: 20 };
  }
  pos = Math.round((pos / sum) * 100);
  neg = Math.round((neg / sum) * 100);
  neu = Math.max(0, 100 - pos - neg);
  return { positive: pos, negative: neg, neutral: neu };
}

export function sanitizeDebateDraft(raw: Partial<DebateAnalysisDraft>, fallbackFileName = ''): DebateAnalysisDraft {
  const sentiment = normalizeSentiment(raw.sentiment);
  const mpName = clampString(raw.mpName, 120) || 'ไม่ระบุชื่อ ส.ส.';
  const party = clampString(raw.party, 100) || 'ไม่ระบุพรรค';
  const agencies = Array.isArray(raw.agencies)
    ? raw.agencies
        .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
        .map((a) => a.trim().slice(0, 120))
        .slice(0, 20)
    : [];

  const topicBullets = Array.isArray(raw.topicBullets)
    ? raw.topicBullets.slice(0, 20).map((item) => ({
        topic: clampString(item?.topic, 240) || 'ประเด็นอภิปราย',
        points: Array.isArray(item?.points)
          ? item.points
              .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
              .map((p) => p.trim().slice(0, 600))
              .slice(0, 12)
          : [],
        negativeTone: normalizeNegativeLevel(item?.negativeTone, sentiment.negative),
      }))
    : [];

  const mapWordCounts = (arr: unknown) =>
    Array.isArray(arr)
      ? arr
          .slice(0, 15)
          .map((item) => {
            const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
            return {
              word: clampString(obj.word, 60),
              count: Math.max(1, Math.round(Number(obj.count) || 1)),
            };
          })
          .filter((w) => w.word.length > 0)
      : [];

  const wordCloudItems = Array.isArray(raw.wordCloudItems)
    ? raw.wordCloudItems
        .slice(0, 60)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const sent = obj.sentiment === 'positive' || obj.sentiment === 'negative' ? obj.sentiment : 'neutral';
          return {
            word: clampString(obj.word, 60),
            weight: Math.max(1, Math.min(10, Math.round(Number(obj.weight) || 3))),
            sentiment: sent as 'positive' | 'negative' | 'neutral',
          };
        })
        .filter((w) => w.word.length > 0)
    : [];

  const qaGuidance = Array.isArray(raw.qaGuidance)
    ? raw.qaGuidance
        .slice(0, 15)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            question: clampString(obj.question, 600),
            answerStrategy: clampString(obj.answerStrategy, 1200),
          };
        })
        .filter((q) => q.question.length > 0)
    : [];

  return {
    mpName,
    party,
    debateTime: clampString(raw.debateTime, 80),
    sourceFileName: clampString(raw.sourceFileName || fallbackFileName, 200),
    agencies,
    summaryHeadline: clampString(raw.summaryHeadline, 400) || `สรุปการอภิปรายของ ${mpName}`,
    executiveSummary: clampString(raw.executiveSummary, 8000) || 'ไม่มีรายละเอียดบทสรุปเพิ่มเติม',
    topicBullets,
    sentiment,
    negativeLevel: normalizeNegativeLevel(raw.negativeLevel, sentiment.negative),
    topWords: mapWordCounts(raw.topWords),
    positiveWords: mapWordCounts(raw.positiveWords),
    negativeWords: mapWordCounts(raw.negativeWords),
    wordCloudItems,
    relatedPolicies: clampString(raw.relatedPolicies, 6000),
    qaGuidance,
  };
}

export function sanitizeNewsResult(raw: Partial<NewsAnalysisResult>): NewsAnalysisResult {
  const newsOutlets = Array.isArray(raw.newsOutlets)
    ? raw.newsOutlets
        .slice(0, 20)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const tone =
            obj.tone === 'เชิงลบ' || obj.tone === 'เชิงบวก' || obj.tone === 'เป็นกลาง'
              ? obj.tone
              : 'เป็นกลาง';
          const keyPoints = Array.isArray(obj.keyPoints)
            ? obj.keyPoints
                .filter((kp): kp is string => typeof kp === 'string' && kp.trim().length > 0)
                .map((kp) => kp.trim().slice(0, 300))
                .slice(0, 5)
            : [];
          return {
            outletName: clampString(obj.outletName, 120) || 'สำนักข่าว',
            debateIssue: clampString(obj.debateIssue, 160) || 'ประเด็นอภิปรายไม่ไว้วางใจทั่วไป',
            headline: clampString(obj.headline, 300),
            angle: clampString(obj.angle, 600),
            keyPoints,
            tone: tone as 'เชิงลบ' | 'เป็นกลาง' | 'เชิงบวก',
            publishedNote: clampString(obj.publishedNote, 80),
            url: (() => {
              const u = clampString(obj.url, 2048);
              return u.includes('vertexaisearch.cloud.google.com') ? '' : u;
            })(),
          };
        })
        .filter((o) => o.headline.length > 0 || o.angle.length > 0)
    : [];

  const dg = (raw.departmentGuidance && typeof raw.departmentGuidance === 'object'
    ? raw.departmentGuidance
    : {}) as Record<string, unknown>;

  const strList = (val: unknown, maxItems = 15, maxChars = 600) =>
    Array.isArray(val)
      ? val
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim().slice(0, maxChars))
          .slice(0, maxItems)
      : [];

  const sources = Array.isArray(raw.sources)
    ? raw.sources
        .slice(0, 25)
        .map((s) => {
          const obj = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
          return {
            title: clampString(obj.title, 200),
            uri: clampString(obj.uri, 2048),
          };
        })
        .filter(
          (s) =>
            (s.uri.startsWith('http://') || s.uri.startsWith('https://')) &&
            !s.uri.includes('vertexaisearch.cloud.google.com'),
        )
    : [];

  const searchQueries = Array.isArray(raw.searchQueries)
    ? raw.searchQueries
        .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
        .map((q) => q.trim().slice(0, 200))
        .slice(0, 10)
    : [];

  return {
    latestNewsSummary: clampString(raw.latestNewsSummary, 8000) || 'ไม่พบสรุปข่าวเพิ่มเติม',
    newsOutlets,
    departmentGuidance: {
      coreMessages: strList(dg.coreMessages),
      factsToHighlight: strList(dg.factsToHighlight),
      pitfallsToAvoid: strList(dg.pitfallsToAvoid),
      draftStatement: clampString(dg.draftStatement, 4000),
    },
    sources,
    searchQueries,
  };
}

export async function parseApiJson<T>(response: Response, fallbackError: string): Promise<T> {
  const rawText = await response.text();
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error(`${fallbackError} (HTTP ${response.status})`);
  }
  if (trimmed.startsWith('<')) {
    if (response.status === 200) {
      throw new Error(
        'เซิร์ฟเวอร์ตอบกลับเป็นหน้าเว็บ HTML ชั่วคราว (HTTP 200) กรุณารีเฟรชหน้าเว็บหรือกดลองใหม่อีกครั้ง',
      );
    }
    throw new Error(
      `เซิร์ฟเวอร์ตอบกลับช้าหรือใช้เวลาประมวลผลเกินกำหนด (HTTP ${response.status}) กรุณากดลองใหม่อีกครั้ง`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(`${fallbackError} (รูปแบบข้อมูลจากเซิร์ฟเวอร์ไม่ถูกต้อง)`);
  }
  if (!response.ok) {
    const errMsg =
      parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `${fallbackError} (HTTP ${response.status})`;
    throw new Error(errMsg);
  }
  return parsed as T;
}

