import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClients(preferSecondary = true): GoogleGenAI[] {
  const rawKeys = preferSecondary
    ? [process.env.GEMINI_API_KEY2, process.env.GEMINI_API_KEY]
    : [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY2];

  const uniqueKeys = Array.from(
    new Set(rawKeys.map((k) => (typeof k === 'string' ? k.trim() : '')).filter(Boolean)),
  );

  if (uniqueKeys.length === 0) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }

  return uniqueKeys.map(
    (apiKey) =>
      new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      }),
  );
}

function isTransientDemandError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('ECONNRESET') ||
    msg.includes('TIMEOUT')
  );
}

function isQuotaOrKeyError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('exceeded your current quota') ||
    msg.includes('403') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('API_KEY_INVALID')
  );
}

function formatGeminiError(error: unknown, fallbackMessage: string): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return {
      // Return HTTP 500 instead of 503 so the hosting proxy does not intercept 503 with an HTML warmup page
      status: 500,
      message: 'ขณะนี้เซิร์ฟเวอร์ Gemini มีผู้ใช้งานหนาแน่นชั่วคราว (503) กรุณากดลองใหม่อีกครั้งในอีกสักครู่',
    };
  }
  if (raw.includes('TIMEOUT')) {
    return {
      // Return HTTP 408 instead of 504 so the hosting proxy does not intercept 504 with an HTML warmup page
      status: 408,
      message: 'การประมวลผลใช้เวลานานเกินกำหนด กรุณาลองลดขนาดไฟล์หรือกดลองใหม่อีกครั้ง',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED') || raw.includes('exceeded your current quota')) {
    return {
      status: 429,
      message:
        'โควตาการใช้งาน Gemini API (หรือ Google Search Grounding) ของคีย์ปัจจุบันเต็มแล้ว (429) กรุณาเพิ่ม/เลือก API Key ที่เปิดใช้งาน Billing ในเมนู Settings > Secrets (GEMINI_API_KEY หรือ GEMINI_API_KEY2) เพื่อเพิ่มโควตา',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 400,
      message: 'API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึง กรุณาตรวจสอบคีย์ใน Settings > Secrets (GEMINI_API_KEY / GEMINI_API_KEY2)',
    };
  }
  return { status: 500, message: raw || fallbackMessage };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`TIMEOUT: request exceeded ${timeoutMs}ms`));
    }, timeoutMs);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

interface UsageMetrics {
  model: string;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

const MODEL_PRICING_PER_MILLION: Record<string, { label: string; inputUsd: number; outputUsd: number }> = {
  'gemini-4-hydrogen': { label: 'Gemini Flash', inputUsd: 0.3, outputUsd: 2.5 },
  'gemini-3.1-flash-lite': { label: 'Gemini Flash-Lite', inputUsd: 0.1, outputUsd: 0.4 },
};

const SEARCH_GROUNDING_COST_USD = 0.035;

function computeUsageMetrics(
  calls: Array<{
    model: string;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      thoughtsTokenCount?: number;
      totalTokenCount?: number;
    };
  }>,
  groundingUsed = false,
): UsageMetrics {
  let promptTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;
  let costUsd = 0;
  let primaryLabel = 'Gemini Flash';

  calls.forEach((call, idx) => {
    const pricing =
      MODEL_PRICING_PER_MILLION[call.model] ?? MODEL_PRICING_PER_MILLION['gemini-4-hydrogen'];
    if (idx === 0) primaryLabel = pricing.label;

    const um = call.usageMetadata;
    const p = Math.max(0, Number(um?.promptTokenCount ?? 0));
    const c = Math.max(0, Number(um?.candidatesTokenCount ?? 0));
    const t = Math.max(0, Number(um?.thoughtsTokenCount ?? 0));
    const out = c + t;
    const tot = Math.max(p + out, Number(um?.totalTokenCount ?? 0));

    promptTokens += p;
    outputTokens += out;
    totalTokens += tot;
    costUsd += (p / 1_000_000) * pricing.inputUsd + (out / 1_000_000) * pricing.outputUsd;
  });

  if (groundingUsed) {
    costUsd += SEARCH_GROUNDING_COST_USD;
  }

  return {
    model: groundingUsed ? `${primaryLabel} + Search` : primaryLabel,
    promptTokens: Math.round(promptTokens),
    outputTokens: Math.round(outputTokens),
    totalTokens: Math.round(totalTokens),
    estimatedCostUsd: Math.round(costUsd * 1_000_000) / 1_000_000,
  };
}

async function generateContentWithRetry(
  aiOrClients: GoogleGenAI | GoogleGenAI[],
  request: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    config?: Parameters<GoogleGenAI['models']['generateContent']>[0]['config'];
  },
  primaryTimeoutMs = 45000,
) {
  const clients = Array.isArray(aiOrClients) ? aiOrClients : [aiOrClients];
  const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
  let lastError: unknown;
  let previousTimedOut = false;

  for (const model of modelsToTry) {
    const nextConfig =
      model === 'gemini-4-hydrogen'
        ? {
            ...(request.config ?? {}),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          }
        : request.config;

    for (const ai of clients) {
      try {
        const timeoutMs = previousTimedOut ? 25000 : primaryTimeoutMs;
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: request.contents,
            config: nextConfig,
          }),
          timeoutMs,
        );
        return { response, model };
      } catch (err) {
        lastError = err;
        const errMsg = err instanceof Error ? err.message : String(err);
        previousTimedOut = errMsg.includes('TIMEOUT');
        if (!isTransientDemandError(err) && !isQuotaOrKeyError(err)) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
  }
  throw lastError;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isBlockedPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

async function resolveVertexGroundingUrl(uri: string): Promise<string> {
  if (!isSafeHttpUrl(uri)) return '';
  let current = uri;

  for (let hop = 0; hop < 3; hop++) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      return '';
    }

    if (parsed.hostname !== 'vertexaisearch.cloud.google.com') {
      return isBlockedPrivateHost(parsed.hostname) ? '' : current;
    }

    let nextLocation = '';
    for (const method of ['HEAD', 'GET'] as const) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const resp = await fetch(current, {
          method,
          redirect: 'manual',
          signal: controller.signal,
        });
        if (resp.body) {
          void resp.body.cancel().catch(() => undefined);
        }

        const location = resp.headers.get('location');
        if (location) {
          try {
            const resolvedUrl = new URL(location, current).toString();
            if (isSafeHttpUrl(resolvedUrl)) {
              const dest = new URL(resolvedUrl);
              if (!isBlockedPrivateHost(dest.hostname)) {
                nextLocation = resolvedUrl;
                break;
              }
            }
          } catch {
            // ignore malformed redirect URL
          }
        }

        // If Vertex redirect endpoint explicitly returns 400/404/410, token is invalid/corrupted
        if (resp.status === 400 || resp.status === 404 || resp.status === 410) {
          return '';
        }
      } catch {
        // try GET fallback or next step
      } finally {
        clearTimeout(timer);
      }
    }

    if (!nextLocation) {
      // Never return an unresolved vertexaisearch URL that could 404 for the user
      return '';
    }
    current = nextLocation;
  }

  try {
    const finalParsed = new URL(current);
    if (
      finalParsed.hostname === 'vertexaisearch.cloud.google.com' ||
      isBlockedPrivateHost(finalParsed.hostname)
    ) {
      return '';
    }
    return current;
  } catch {
    return '';
  }
}

async function verifyDirectArticleUrl(uri: string): Promise<string> {
  if (!isSafeHttpUrl(uri)) return '';
  try {
    const parsed = new URL(uri);
    if (isBlockedPrivateHost(parsed.hostname)) return '';
    if (parsed.hostname === 'vertexaisearch.cloud.google.com') {
      return resolveVertexGroundingUrl(uri);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const resp = await fetch(uri, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        },
      });
      if (resp.body) {
        void resp.body.cancel().catch(() => undefined);
      }
      if (resp.status === 404 || resp.status === 410) {
        return '';
      }
      if (resp.url && isSafeHttpUrl(resp.url)) {
        const finalHost = new URL(resp.url).hostname;
        if (!isBlockedPrivateHost(finalHost)) {
          return resp.url;
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Keep original URL on network/timeout/TLS quirk so browser can still open Cloudflare/bot-protected sites
  }
  return uri;
}

async function extractGroundedSources(
  rawChunks: Array<{ web?: { uri?: string; title?: string } }>,
): Promise<Array<{ title: string; uri: string }>> {
  const candidates: Array<{ title: string; uri: string }> = [];
  const seenRaw = new Set<string>();

  for (const chunk of rawChunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (typeof uri === 'string' && isSafeHttpUrl(uri) && !seenRaw.has(uri)) {
      seenRaw.add(uri);
      candidates.push({
        title: typeof title === 'string' && title.trim() ? title.trim() : uri,
        uri,
      });
    }
    if (candidates.length >= 25) break;
  }

  const resolved = await Promise.all(
    candidates.map(async (item) => {
      const finalUri = item.uri.includes('vertexaisearch.cloud.google.com')
        ? await resolveVertexGroundingUrl(item.uri)
        : item.uri;
      return { title: item.title, uri: finalUri };
    }),
  );

  const deduped: Array<{ title: string; uri: string }> = [];
  const seenFinal = new Set<string>();
  for (const item of resolved) {
    if (isSafeHttpUrl(item.uri) && !seenFinal.has(item.uri)) {
      seenFinal.add(item.uri);
      deduped.push(item);
    }
  }
  return deduped;
}

const OUTLET_DOMAIN_ALIASES: Array<{ keywords: string[]; domains: string[] }> = [
  { keywords: ['ไทยรัฐ', 'thairath', 'ไทยรัฐทีวี'], domains: ['thairath.co.th'] },
  { keywords: ['มติชน', 'matichon'], domains: ['matichon.co.th'] },
  { keywords: ['ข่าวสด', 'khaosod'], domains: ['khaosod.co.th'] },
  { keywords: ['ประชาชาติ', 'prachachat'], domains: ['prachachat.net'] },
  { keywords: ['กรุงเทพธุรกิจ', 'krungthep', 'bangkokbiznews'], domains: ['bangkokbiznews.com'] },
  { keywords: ['เดลินิวส์', 'dailynews'], domains: ['dailynews.co.th'] },
  { keywords: ['ไทยพีบีเอส', 'thai pbs', 'thaipbs', 'the active'], domains: ['thaipbs.or.th'] },
  { keywords: ['the standard', 'เดอะสแตนดาร์ด'], domains: ['thestandard.co'] },
  { keywords: ['pptv', 'พีพีทีวี'], domains: ['pptvhd36.com'] },
  { keywords: ['ผู้จัดการ', 'mgr', 'mgronline'], domains: ['mgronline.com'] },
  { keywords: ['workpoint', 'เวิร์คพอยท์'], domains: ['workpointtoday.com'] },
  { keywords: ['เนชั่น', 'nation'], domains: ['nationtv.tv', 'komchadluek.net', 'nationthailand.com'] },
  { keywords: ['คมชัดลึก', 'komchadluek'], domains: ['komchadluek.net'] },
  { keywords: ['ฐานเศรษฐกิจ', 'thansettakij'], domains: ['thansettakij.com'] },
  { keywords: ['โพสต์ทูเดย์', 'post today', 'posttoday'], domains: ['posttoday.com'] },
  { keywords: ['ช่อง 3', 'ch3', 'เรื่องเล่าเช้านี้', 'ch3plus'], domains: ['ch3plus.com'] },
  { keywords: ['ช่อง 7', 'ch7'], domains: ['ch7.com'] },
  { keywords: ['ไทยโพสต์', 'thaipost'], domains: ['thaipost.net'] },
  { keywords: ['แนวหน้า', 'naewna'], domains: ['naewna.com'] },
  { keywords: ['สยามรัฐ', 'siamrath'], domains: ['siamrath.co.th'] },
  { keywords: ['bangkok post', 'บางกอกโพสต์'], domains: ['bangkokpost.com'] },
  { keywords: ['bbc', 'บีบีซี'], domains: ['bbc.com'] },
  { keywords: ['อมรินทร์', 'amarin'], domains: ['amarintv.com'] },
  { keywords: ['one31', 'วันนิวส์', 'ช่องวัน'], domains: ['one31.net'] },
  { keywords: ['tnn', 'ทีเอ็นเอ็น'], domains: ['tnnthailand.com'] },
  { keywords: ['สำนักข่าวอิศรา', 'อิศรา', 'isranews'], domains: ['isranews.org'] },
  { keywords: ['ประชาไท', 'prachatai'], domains: ['prachatai.com'] },
  { keywords: ['the reporters'], domains: ['thereporters.co'] },
  { keywords: ['the matter'], domains: ['thematter.co'] },
  { keywords: ['the better'], domains: ['thebetter.co.th'] },
  { keywords: ['บ้านเมือง', 'banmuang'], domains: ['banmuang.co.th'] },
  { keywords: ['ข่าวหุ้น', 'kaohoon'], domains: ['kaohoon.com'] },
  { keywords: ['tpchannel', 'tp channel'], domains: ['tpchannel.org'] },
  { keywords: ['mcot', 'สำนักข่าวไทย'], domains: ['mcot.net'] },
  { keywords: ['sanook', 'สนุก'], domains: ['sanook.com'] },
  { keywords: ['kapook', 'กระปุก'], domains: ['kapook.com'] },
  { keywords: ['line today', 'ไลน์ทูเดย์'], domains: ['today.line.me'] },
];

function findMatchingSourceForOutlet(
  outletName: string,
  headline: string,
  sources: Array<{ title: string; uri: string }>,
): { title: string; uri: string } | undefined {
  const lowerName = outletName.toLowerCase();
  const aliasEntry = OUTLET_DOMAIN_ALIASES.find((entry) =>
    entry.keywords.some((kw) => lowerName.includes(kw)),
  );

  if (aliasEntry) {
    const domainMatch = sources.find((s) => {
      const u = s.uri.toLowerCase();
      const t = s.title.toLowerCase();
      return (
        aliasEntry.domains.some((d) => u.includes(d) || t.includes(d)) ||
        aliasEntry.keywords.some((kw) => t.includes(kw))
      );
    });
    if (domainMatch) return domainMatch;
  }

  const directMatch = sources.find((s) => {
    const t = s.title.toLowerCase();
    const u = s.uri.toLowerCase();
    return lowerName.length >= 2 && (t.includes(lowerName) || u.includes(lowerName));
  });
  if (directMatch) return directMatch;

  // Fallback by overlapping headline words (>= 4 chars) with source title
  const words = headline
    .toLowerCase()
    .split(/[\s,."“”'():-]+/)
    .filter((w) => w.length >= 4);
  if (words.length > 0) {
    const titleMatch = sources.find((s) => {
      const t = s.title.toLowerCase();
      return words.filter((w) => t.includes(w)).length >= 2;
    });
    if (titleMatch) return titleMatch;
  }

  return undefined;
}

async function enrichOutletsWithSources(
  parsedData: Record<string, unknown>,
  sources: Array<{ title: string; uri: string }>,
): Promise<{ enrichedResult: Record<string, unknown>; finalSources: Array<{ title: string; uri: string }> }> {
  const rawOutlets = Array.isArray(parsedData.newsOutlets) ? parsedData.newsOutlets : [];
  const enriched = await Promise.all(
    rawOutlets.map(async (item) => {
      const outlet = (item && typeof item === 'object' ? { ...item } : {}) as Record<string, unknown>;
      const currentUrl = typeof outlet.url === 'string' ? outlet.url.trim() : '';
      const outletName = String(outlet.outletName ?? '');
      const headline = String(outlet.headline ?? '');
      const matched = findMatchingSourceForOutlet(outletName, headline, sources);

      if (matched && (!isSafeHttpUrl(currentUrl) || currentUrl.includes('vertexaisearch.cloud.google.com'))) {
        outlet.url = matched.uri;
      } else if (isSafeHttpUrl(currentUrl)) {
        outlet.url = await verifyDirectArticleUrl(currentUrl);
        if (!outlet.url && matched) {
          outlet.url = matched.uri;
        }
      } else {
        outlet.url = '';
      }
      return outlet;
    }),
  );

  const finalSources = [...sources];
  const seenUris = new Set(finalSources.map((s) => s.uri));
  for (const outlet of enriched) {
    const uri = typeof outlet.url === 'string' ? outlet.url : '';
    if (isSafeHttpUrl(uri) && !seenUris.has(uri)) {
      seenUris.add(uri);
      const name = String(outlet.outletName ?? '').trim();
      const head = String(outlet.headline ?? '').trim();
      finalSources.push({
        title: name && head ? `${name}: ${head}` : head || name || uri,
        uri,
      });
    }
  }

  return {
    enrichedResult: {
      ...parsedData,
      newsOutlets: enriched,
    },
    finalSources: finalSources.slice(0, 25),
  };
}

function extractJsonBlock(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Model response could not be parsed as JSON.');
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '30mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasNewsKey: Boolean(process.env.GEMINI_API_KEY2) });
  });

  app.post('/api/analyze-debate', async (req, res) => {
    try {
      const { fileName, mimeType, fileBase64, rawText, overrideMpName } = req.body ?? {};

      const hasFile = typeof fileBase64 === 'string' && fileBase64.length > 0;
      const hasText = typeof rawText === 'string' && rawText.trim().length > 0;

      if (!hasFile && !hasText) {
        res.status(400).json({ error: 'กรุณาอัปโหลดไฟล์เอกสาร (PDF/รูปภาพ/ข้อความ) หรือวางเนื้อหาคำอภิปราย' });
        return;
      }

      const allowedMimeTypes = new Set([
        'application/pdf',
        'text/plain',
        'image/png',
        'image/jpeg',
        'image/webp',
      ]);

      if (hasFile && (!mimeType || !allowedMimeTypes.has(String(mimeType)))) {
        res.status(400).json({ error: 'รองรับเฉพาะไฟล์ PDF, TXT, PNG, JPG หรือ WEBP เท่านั้น' });
        return;
      }

      const ai = getAiClients(true);

      const promptText = `คุณคือนักวิเคราะห์นโยบายสาธารณะและการสื่อสารภาครัฐระดับอาวุโส
จงวิเคราะห์เอกสารการอภิปรายไม่ไว้วางใจ / การประชุมสภาที่แนบมานี้ แล้วสรุปข้อมูลออกมาเป็นโครงสร้าง JSON ภาษาไทยที่แม่นยำ ครบถ้วน และเป็นกลางตามข้อเท็จจริงในเอกสาร:
${overrideMpName ? `- ให้ใช้ชื่อ ส.ส. ผู้อภิปรายว่า: "${String(overrideMpName).trim()}"` : '- ระบุชื่อ ส.ส. ผู้อภิปรายที่ปรากฏในเอกสาร'}
- ระบุพรรคการเมืองที่สังกัด (หากไม่ปรากฏชัดเจน ให้ระบุ "ไม่ระบุพรรค")
- ระบุช่วงเวลาหรือวันที่อภิปราย (ถ้ามีในเอกสาร เช่น "09.49–10.42 น." ถ้าไม่มีให้ใส่ "")
- agencies: รายชื่อกระทรวง กรม กองทุน หรือหน่วยงานรัฐที่ถูกพาดพิงในคำอภิปราย
- summaryHeadline: พาดหัวสรุปใจความสำคัญ 1 ประโยค
- executiveSummary: บทวิเคราะห์ภาพรวมและใจความสำคัญของการอภิปรายทั้งหมด
- topicBullets: แยกหัวข้อประเด็นสำคัญ (3–6 หัวข้อ) แต่ละหัวข้อมีชื่อประเด็น (topic), รายการ bullet points ย่อยแบบเจาะลึกพร้อมตัวเลข/วันที่ที่ปรากฏ (points), และระดับโทนเชิงลบของประเด็นนั้น (negativeTone: "สูง" | "ปานกลาง" | "ต่ำ")
- sentiment: สัดส่วนอารมณ์ของการอภิปรายรวมเป็น 100 (positive, negative, neutral เป็นตัวเลข 0–100)
- negativeLevel: ระดับความรุนแรงของกระแสเชิงลบโดยรวม ("สูง" | "ปานกลาง" | "ต่ำ")
- topWords: 8–10 คำที่พบบ่อยหรือสำคัญที่สุดในเอกสาร พร้อมความถี่โดยประมาณ (word, count)
- positiveWords: สูงสุด 8–10 คำสำคัญเชิงบวกที่ปรากฏหรือเกี่ยวข้องกับการพัฒนา/แก้ปัญหา (word, count)
- negativeWords: สูงสุด 8–10 คำสำคัญเชิงลบ/คำวิพากษ์วิจารณ์ที่พบในคำอภิปราย (word, count)
- wordCloudItems: 15–22 คำสำคัญสำหรับสร้าง Word Cloud พร้อมน้ำหนัก 1–10 และกลุ่มอารมณ์ ("positive" | "negative" | "neutral")
- relatedPolicies: สรุปนโยบายรัฐบาลที่เกี่ยวข้องและจุดที่ถูกวิพากษ์วิจารณ์อย่างกระชับ
- qaGuidance: ประเด็นคำถามฝ่ายค้านที่น่าจับตา (3–5 ข้อ) พร้อมแนวทางการตอบชี้แจงเชิงสร้างสรรค์และข้อเท็จจริงที่หน่วยงานควรใช้ตอบ`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (hasFile) {
        if (mimeType === 'text/plain') {
          const decoded = Buffer.from(fileBase64, 'base64').toString('utf-8');
          parts.push({ text: `เนื้อหาจากไฟล์ ${fileName || 'transcript.txt'}:\n\n${decoded}` });
        } else {
          parts.push({
            inlineData: {
              mimeType: String(mimeType),
              data: String(fileBase64),
            },
          });
        }
      }

      if (hasText) {
        parts.push({ text: `เนื้อหาคำอภิปรายเพิ่มเติม:\n\n${String(rawText).trim()}` });
      }

      parts.push({ text: promptText });

      const { response, model: usedModel } = await generateContentWithRetry(ai, {
        contents: { parts },
        config: {
          systemInstruction:
            'You are a Thai parliamentary analyst. Extract strictly factual data from the provided debate transcript or PDF. Never fabricate numbers not grounded in the document. Respond strictly with valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              mpName: { type: Type.STRING },
              party: { type: Type.STRING },
              debateTime: { type: Type.STRING },
              agencies: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              summaryHeadline: { type: Type.STRING },
              executiveSummary: { type: Type.STRING },
              topicBullets: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    topic: { type: Type.STRING },
                    points: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    negativeTone: { type: Type.STRING },
                  },
                  required: ['topic', 'points', 'negativeTone'],
                },
              },
              sentiment: {
                type: Type.OBJECT,
                properties: {
                  positive: { type: Type.NUMBER },
                  negative: { type: Type.NUMBER },
                  neutral: { type: Type.NUMBER },
                },
                required: ['positive', 'negative', 'neutral'],
              },
              negativeLevel: { type: Type.STRING },
              topWords: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: { type: Type.STRING },
                    count: { type: Type.NUMBER },
                  },
                  required: ['word', 'count'],
                },
              },
              positiveWords: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: { type: Type.STRING },
                    count: { type: Type.NUMBER },
                  },
                  required: ['word', 'count'],
                },
              },
              negativeWords: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: { type: Type.STRING },
                    count: { type: Type.NUMBER },
                  },
                  required: ['word', 'count'],
                },
              },
              wordCloudItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: { type: Type.STRING },
                    weight: { type: Type.NUMBER },
                    sentiment: { type: Type.STRING },
                  },
                  required: ['word', 'weight', 'sentiment'],
                },
              },
              relatedPolicies: { type: Type.STRING },
              qaGuidance: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    answerStrategy: { type: Type.STRING },
                  },
                  required: ['question', 'answerStrategy'],
                },
              },
            },
            required: [
              'mpName',
              'party',
              'debateTime',
              'agencies',
              'summaryHeadline',
              'executiveSummary',
              'topicBullets',
              'sentiment',
              'negativeLevel',
              'topWords',
              'positiveWords',
              'negativeWords',
              'wordCloudItems',
              'relatedPolicies',
              'qaGuidance',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      if (overrideMpName && typeof overrideMpName === 'string' && overrideMpName.trim()) {
        parsed.mpName = overrideMpName.trim();
      }
      const usage = computeUsageMetrics(
        [{ model: usedModel, usageMetadata: response.usageMetadata }],
        false,
      );
      res.json({ analysis: parsed, usage });
    } catch (error) {
      const formatted = formatGeminiError(error, 'ไม่สามารถวิเคราะห์เอกสารได้');
      if (formatted.status >= 500) {
        console.error('Error in /api/analyze-debate:', error);
      } else {
        console.warn(`/api/analyze-debate returned ${formatted.status}`);
      }
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/news-analysis', async (req, res) => {
    try {
      const { queryTopic, targetDepartment, relatedMpName, debateSummary } = req.body ?? {};
      if (typeof queryTopic !== 'string' || !queryTopic.trim()) {
        res.status(400).json({ error: 'กรุณาระบุหัวข้อหรือคำค้นหาข่าว' });
        return;
      }

      const ai = getAiClients(true);
      const deptText =
        typeof targetDepartment === 'string' && targetDepartment.trim()
          ? targetDepartment.trim()
          : 'หน่วยงานภาครัฐที่เกี่ยวข้อง';
      const mpText =
        typeof relatedMpName === 'string' && relatedMpName.trim() ? relatedMpName.trim() : '';

      const prompt = `ค้นหาข่าวล่าสุดจากเว็บข่าวแต่ละสำนักในประเทศไทยผ่าน Google Search เกี่ยวกับประเด็น: "${queryTopic.trim()}" และความเคลื่อนไหว "อภิปรายไม่ไว้วางใจ"
${mpText ? `เกี่ยวข้องกับการอภิปรายของ ส.ส.: ${mpText}` : ''}
${deptText ? `หน่วยงาน/กรมที่รับผิดชอบ: ${deptText}` : ''}
${typeof debateSummary === 'string' && debateSummary.trim() ? `บริบทสรุปจากการอภิปราย: ${debateSummary.trim().slice(0, 1000)}` : ''}

ภารกิจสำคัญ:
1. ค้นหาข้อมูลล่าสุดจากเว็บข่าวหลายสำนักที่พบจริงผ่าน Google Search (เช่น ไทยรัฐ, มติชน, กรุงเทพธุรกิจ, Thai PBS, The Standard, PPTV, ข่าวสด, ประชาชาติธุรกิจ, ผู้จัดการ, เดลินิวส์ ฯลฯ)
2. ระบุให้ชัดเจนว่า **แต่ละสำนักข่าวเล่นประเด็นใด** โดยจัดกลุ่ม/แยกชื่อประเด็นเกี่ยวกับการอภิปรายไม่ไว้วางใจให้ชัดเจนในฟิลด์ "debateIssue" (เช่น "ประเด็นงบประมาณและโครงการรัฐ", "ประเด็นที่ดินและการตรวจสอบความโปร่งใส", "ประเด็นเศรษฐกิจและค่าครองชีพ", "ประเด็นท่าทีการเมืองและเสียงโหวต" เป็นต้น)
3. สรุปประเด็นย่อยที่สำนักข่าวนั้นรายงาน (keyPoints 2-3 ข้อ) พร้อมโทนข่าวและ URL จริงของหน้าข่าวนั้นจากผลค้นหา

ตอบกลับมาเป็น JSON ภาษาไทยเท่านั้น (ห้ามมีข้อความอื่นนอก JSON) ตามโครงสร้างนี้:
{
  "latestNewsSummary": "สรุปภาพรวมข่าวล่าสุดจากสื่อแต่ละสำนัก แยกให้เห็นว่าประเด็นหลักของการอภิปรายไม่ไว้วางใจที่สื่อกำลังจับตามีเรื่องใดบ้าง",
  "newsOutlets": [
    {
      "outletName": "ชื่อสำนักข่าวจริงที่พบในผลค้นหา",
      "debateIssue": "ชื่อหมวดประเด็นอภิปรายไม่ไว้วางใจที่สำนักข่าวนี้เล่น (ตั้งชื่อให้สื่อสารตรงกันหากหลายสำนักเล่นประเด็นเดียวกัน เพื่อใช้จัดกลุ่มได้)",
      "headline": "พาดหัวข่าวของสำนักข่าวนี้",
      "angle": "มุมมองหลักหรือจุดที่สำนักข่าวนี้นำเสนอ/ขยี้ประเด็น",
      "keyPoints": [
        "ประเด็นย่อย/ข้อเท็จจริง/ตัวเลขที่สำนักข่าวนี้รายงาน (2-3 ข้อ)"
      ],
      "tone": "เชิงลบ" | "เป็นกลาง" | "เชิงบวก",
      "publishedNote": "วันที่หรือช่วงเวลาข่าว (ถ้าพบ)",
      "url": "URL ของข่าวจริงจากผลค้นหา Google Search ของสำนักข่าวนั้น"
    }
  ],
  "departmentGuidance": {
    "coreMessages": [
      "ประเด็นหลักที่กรม/หน่วยงานควรพูดถึงเพื่ออธิบายประชาชนให้เข้าใจถูกต้อง (3-5 ข้อ)"
    ],
    "factsToHighlight": [
      "ข้อเท็จจริง ตัวเลข หลักฐาน หรือขั้นตอนทางกฎหมายที่ควรนำมาแสดงความโปร่งใส (3-5 ข้อ)"
    ],
    "pitfallsToAvoid": [
      "ข้อควรระวังในการสื่อสาร หรือถ้อยคำที่อาจขยายความขัดแย้ง (2-4 ข้อ)"
    ],
    "draftStatement": "ร่างประเด็นแถลงการณ์ชี้แจงสาธารณะสำหรับโฆษกหรือผู้บริหารกรม ความยาว 1-2 ย่อหน้า น้ำเสียงสุภาพ ตรงไปตรงมา ยึดประโยชน์ประชาชน"
  }
}`;

      const primaryCall = await generateContentWithRetry(ai, {
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });
      const response = primaryCall.response;
      const usageCalls: Array<{
        model: string;
        usageMetadata?: typeof response.usageMetadata;
      }> = [{ model: primaryCall.model, usageMetadata: response.usageMetadata }];

      const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
      const rawChunks = (groundingMetadata?.groundingChunks ?? []) as Array<{
        web?: { uri?: string; title?: string };
      }>;
      const sources = await extractGroundedSources(rawChunks);

      const searchQueries = Array.isArray(groundingMetadata?.webSearchQueries)
        ? groundingMetadata.webSearchQueries.filter((q): q is string => typeof q === 'string').slice(0, 10)
        : [];

      let parsedData: Record<string, unknown>;
      try {
        parsedData = extractJsonBlock(response.text ?? '') as Record<string, unknown>;
      } catch {
        const fallbackCall = await generateContentWithRetry(ai, {
          contents: `แปลงบทวิเคราะห์ข่าวต่อไปนี้ให้เป็น JSON ตามโครงสร้างที่กำหนดโดยไม่แต่งเติมข้อมูลนอกเหนือจากเนื้อหานี้:\n\n${response.text ?? ''}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                latestNewsSummary: { type: Type.STRING },
                newsOutlets: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      outletName: { type: Type.STRING },
                      debateIssue: { type: Type.STRING },
                      headline: { type: Type.STRING },
                      angle: { type: Type.STRING },
                      keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                      tone: { type: Type.STRING },
                      publishedNote: { type: Type.STRING },
                      url: { type: Type.STRING },
                    },
                    required: ['outletName', 'debateIssue', 'headline', 'angle', 'keyPoints', 'tone', 'publishedNote', 'url'],
                  },
                },
                departmentGuidance: {
                  type: Type.OBJECT,
                  properties: {
                    coreMessages: { type: Type.ARRAY, items: { type: Type.STRING } },
                    factsToHighlight: { type: Type.ARRAY, items: { type: Type.STRING } },
                    pitfallsToAvoid: { type: Type.ARRAY, items: { type: Type.STRING } },
                    draftStatement: { type: Type.STRING },
                  },
                  required: ['coreMessages', 'factsToHighlight', 'pitfallsToAvoid', 'draftStatement'],
                },
              },
              required: ['latestNewsSummary', 'newsOutlets', 'departmentGuidance'],
            },
          },
        });
        usageCalls.push({
          model: fallbackCall.model,
          usageMetadata: fallbackCall.response.usageMetadata,
        });
        parsedData = JSON.parse((fallbackCall.response.text ?? '{}').trim());
      }

      const { enrichedResult, finalSources } = await enrichOutletsWithSources(parsedData, sources);
      const usage = computeUsageMetrics(usageCalls, true);

      res.json({
        result: {
          ...enrichedResult,
          sources: finalSources,
          searchQueries,
        },
        usage,
      });
    } catch (error) {
      const formatted = formatGeminiError(error, 'ไม่สามารถดึงข้อมูลข่าวจาก Google Search ได้');
      if (formatted.status >= 500) {
        console.error('Error in /api/news-analysis:', error);
      } else {
        console.warn(`/api/news-analysis returned ${formatted.status}`);
      }
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/news-monitor', async (req, res) => {
    try {
      const { keywords, targetDepartment } = req.body ?? {};
      const keywordList: string[] = Array.isArray(keywords)
        ? keywords
            .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
            .map((k) => k.trim().slice(0, 100))
            .slice(0, 6)
        : [];

      const activeKeywords = keywordList.length > 0 ? keywordList : ['อภิปรายไม่ไว้วางใจ'];
      const deptText =
        typeof targetDepartment === 'string' && targetDepartment.trim()
          ? targetDepartment.trim().slice(0, 150)
          : 'หน่วยงานภาครัฐและกรมที่เกี่ยวข้อง';

      const ai = getAiClients(true);
      const keywordPhrase = activeKeywords.join(', ');

      const prompt = `ค้นหาข่าวล่าสุดจากเว็บข่าวแต่ละสำนักในประเทศไทยผ่าน Google Search สำหรับระบบมอนิเตอร์ข่าวอัตโนมัติ โดยใช้คีย์เวิร์ดหลัก: ${keywordPhrase}
หน่วยงานเป้าหมาย: ${deptText}

ภารกิจสำคัญ:
1. ค้นหาข่าวความเคลื่อนไหวล่าสุดจากเว็บข่าวแต่ละสำนักที่พบจริงผ่าน Google Search (เช่น ไทยรัฐ, มติชน, กรุงเทพธุรกิจ, Thai PBS, The Standard, PPTV, ข่าวสด, ประชาชาติธุรกิจ, ผู้จัดการ ฯลฯ)
2. ระบุให้ชัดเจนว่าแต่ละสำนักข่าวเล่นประเด็นใด โดยแยก/จัดกลุ่มประเด็นเกี่ยวกับการอภิปรายไม่ไว้วางใจในฟิลด์ "debateIssue" และสรุป keyPoints (2-3 ข้อ) ของแต่ละข่าว พร้อม URL จริงของข่าวนั้นจากผลค้นหา

ตอบกลับเป็น JSON ภาษาไทยเท่านั้น (ห้ามมีข้อความอื่นนอก JSON) ตามโครงสร้างนี้:
{
  "latestNewsSummary": "สรุปสถานการณ์ข่าวล่าสุดเกี่ยวกับ ${keywordPhrase} อย่างกระชับ ชัดเจน แยกประเด็นร้อนที่สื่อแต่ละสำนักกำลังเล่น",
  "newsOutlets": [
    {
      "outletName": "ชื่อสำนักข่าวจริงที่พบในผลค้นหา",
      "debateIssue": "หมวดประเด็นเกี่ยวกับอภิปรายไม่ไว้วางใจที่สำนักข่าวนี้เล่น",
      "headline": "พาดหัวหรือประเด็นที่สำนักข่าวนี้กำลังเล่น",
      "angle": "มุมมอง/ประเด็นหลักที่สำนักข่าวนี้นำเสนอ",
      "keyPoints": [
        "ประเด็นย่อยหรือข้อเท็จจริงที่สำนักข่าวนี้นำเสนอ (2-3 ข้อ)"
      ],
      "tone": "เชิงลบ" | "เป็นกลาง" | "เชิงบวก",
      "publishedNote": "วันที่หรือช่วงเวลาข่าว (ถ้าพบ)",
      "url": "URL ของข่าวจริงจากผลค้นหา Google Search ของสำนักข่าวนั้น"
    }
  ],
  "departmentGuidance": {
    "coreMessages": [
      "ประเด็นหลักที่กรม/หน่วยงานควรพูดถึงเพื่ออธิบายประชาชนจากกระแสข่าวล่าสุด (3-5 ข้อ)"
    ],
    "factsToHighlight": [
      "ข้อเท็จจริง ตัวเลข หรือขั้นตอนการดำเนินงานที่ควรนำมาสื่อสารเพื่อสร้างความเข้าใจที่ถูกต้อง (3-5 ข้อ)"
    ],
    "pitfallsToAvoid": [
      "ข้อควรระวังในการสื่อสารต่อสาธารณะ (2-4 ข้อ)"
    ],
    "draftStatement": "ร่างคำชี้แจงสาธารณะสั้นสำหรับโฆษกกรมเพื่อตอบสนองต่อกระแสข่าวล่าสุดอย่างทันท่วงที"
  }
}`;

      const primaryCall = await generateContentWithRetry(ai, {
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });
      const response = primaryCall.response;
      const usageCalls: Array<{
        model: string;
        usageMetadata?: typeof response.usageMetadata;
      }> = [{ model: primaryCall.model, usageMetadata: response.usageMetadata }];

      const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
      const rawChunks = (groundingMetadata?.groundingChunks ?? []) as Array<{
        web?: { uri?: string; title?: string };
      }>;
      const sources = await extractGroundedSources(rawChunks);

      const searchQueries = Array.isArray(groundingMetadata?.webSearchQueries)
        ? groundingMetadata.webSearchQueries.filter((q): q is string => typeof q === 'string').slice(0, 10)
        : [];

      let parsedData: Record<string, unknown>;
      try {
        parsedData = extractJsonBlock(response.text ?? '') as Record<string, unknown>;
      } catch {
        const fallbackCall = await generateContentWithRetry(ai, {
          contents: `แปลงบทวิเคราะห์ข่าวต่อไปนี้ให้เป็น JSON ตามโครงสร้างที่กำหนดโดยไม่แต่งเติมข้อมูลนอกเหนือจากเนื้อหานี้:\n\n${response.text ?? ''}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                latestNewsSummary: { type: Type.STRING },
                newsOutlets: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      outletName: { type: Type.STRING },
                      debateIssue: { type: Type.STRING },
                      headline: { type: Type.STRING },
                      angle: { type: Type.STRING },
                      keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                      tone: { type: Type.STRING },
                      publishedNote: { type: Type.STRING },
                      url: { type: Type.STRING },
                    },
                    required: ['outletName', 'debateIssue', 'headline', 'angle', 'keyPoints', 'tone', 'publishedNote', 'url'],
                  },
                },
                departmentGuidance: {
                  type: Type.OBJECT,
                  properties: {
                    coreMessages: { type: Type.ARRAY, items: { type: Type.STRING } },
                    factsToHighlight: { type: Type.ARRAY, items: { type: Type.STRING } },
                    pitfallsToAvoid: { type: Type.ARRAY, items: { type: Type.STRING } },
                    draftStatement: { type: Type.STRING },
                  },
                  required: ['coreMessages', 'factsToHighlight', 'pitfallsToAvoid', 'draftStatement'],
                },
              },
              required: ['latestNewsSummary', 'newsOutlets', 'departmentGuidance'],
            },
          },
        });
        usageCalls.push({
          model: fallbackCall.model,
          usageMetadata: fallbackCall.response.usageMetadata,
        });
        parsedData = JSON.parse((fallbackCall.response.text ?? '{}').trim());
      }

      const { enrichedResult, finalSources } = await enrichOutletsWithSources(parsedData, sources);
      const usage = computeUsageMetrics(usageCalls, true);

      res.json({
        keywords: activeKeywords,
        fetchedAt: new Date().toISOString(),
        result: {
          ...enrichedResult,
          sources: finalSources,
          searchQueries,
        },
        usage,
      });
    } catch (error) {
      const formatted = formatGeminiError(error, 'ไม่สามารถดึงข้อมูลมอนิเตอร์อัตโนมัติได้');
      if (formatted.status >= 500) {
        console.error('Error in /api/news-monitor:', error);
      } else {
        console.warn(`/api/news-monitor returned ${formatted.status}`);
      }
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'ไม่พบ API endpoint ที่ร้องขอ' });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (req.path.startsWith('/api')) {
        const rawStatus = (err as { status?: number })?.status ?? 500;
        const status = [403, 502, 503, 504].includes(rawStatus) ? 500 : rawStatus;
        const message =
          status === 413
            ? 'ไฟล์ที่อัปโหลดมีขนาดใหญ่เกิน 30MB กรุณาลดขนาดไฟล์แล้วลองใหม่'
            : err instanceof Error
              ? err.message
              : 'เกิดข้อผิดพลาดที่เซิร์ฟเวอร์';
        res.status(status).json({ error: message });
        return;
      }
      next(err);
    },
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
