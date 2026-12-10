import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import type { DebateRecord } from '../types/debate';

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeFileName(raw: string): string {
  const cleaned = String(raw ?? 'mp')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_');
  return cleaned.slice(0, 80) || 'mp_summary';
}

function buildPrintableHtml(debate: DebateRecord, forCanvas = true): string {
  const generatedAt = new Date().toLocaleString('th-TH', {
    dateStyle: 'long',
    timeStyle: 'short',
  });

  const agenciesText =
    debate.agencies.length > 0
      ? debate.agencies.map(escapeHtml).join(' · ')
      : 'ไม่ระบุหน่วยงานเฉพาะเจาะจง';

  const negColor =
    debate.negativeLevel === 'สูง'
      ? '#b91c1c'
      : debate.negativeLevel === 'ปานกลาง'
        ? '#b45309'
        : '#047857';

  const topicBlocks = debate.topicBullets
    .map(
      (section, idx) => `
      <div class="topic-card">
        <div class="topic-header">
          <div class="topic-title">${idx + 1}. ประเด็น: ${escapeHtml(section.topic)}</div>
          <div class="topic-tone">ระดับเชิงลบ: ${escapeHtml(section.negativeTone)}</div>
        </div>
        <ul class="bullet-list">
          ${section.points.map((pt) => `<li>${escapeHtml(pt)}</li>`).join('')}
        </ul>
      </div>
    `,
    )
    .join('');

  const renderWordList = (items: Array<{ word: string; count: number }>, emptyMsg: string) =>
    items.length === 0
      ? `<p class="muted">${emptyMsg}</p>`
      : `<ol class="word-list">${items
          .slice(0, 10)
          .map(
            (w) =>
              `<li><span>${escapeHtml(w.word)}</span><span class="mono">${Number(w.count)}</span></li>`,
          )
          .join('')}</ol>`;

  const qaBlocks =
    debate.qaGuidance.length > 0
      ? `
      <section class="section">
        <h2>ประเด็นที่น่าจับตา (คำถามฝ่ายค้านและแนวทางชี้แจง)</h2>
        ${debate.qaGuidance
          .map(
            (qa, idx) => `
          <div class="qa-card">
            <div class="qa-q">${idx + 1}. คำถาม: ${escapeHtml(qa.question)}</div>
            <div class="qa-a"><strong>แนวทางชี้แจง:</strong> ${escapeHtml(qa.answerStrategy)}</div>
          </div>
        `,
          )
          .join('')}
      </section>
    `
      : '';

  const policiesBlock = debate.relatedPolicies
    ? `
      <section class="section">
        <h2>นโยบายรัฐบาลที่เกี่ยวข้อง</h2>
        <p class="body-text">${escapeHtml(debate.relatedPolicies)}</p>
      </section>
    `
    : '';

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <title>สรุปการอภิปราย-${escapeHtml(debate.mpName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4;
      margin: 14mm 15mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: 'IBM Plex Sans Thai', system-ui, -apple-system, sans-serif;
      font-size: 13px;
      line-height: 1.65;
    }
    .report-root {
      width: ${forCanvas ? '794px' : '100%'};
      padding: ${forCanvas ? '34px 40px 40px' : '0'};
      background: #ffffff;
    }
    .doc-header {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .doc-kicker {
      font-size: 10.5px;
      font-weight: 600;
      color: #475569;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    h1 {
      margin: 4px 0 6px;
      font-size: 22px;
      font-weight: 700;
      color: #0f172a;
      line-height: 1.3;
    }
    .meta-row {
      font-size: 11.5px;
      color: #475569;
    }
    .headline {
      margin: 8px 0 0;
      font-size: 13.5px;
      font-weight: 600;
      color: #1e293b;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: 1.55fr 1fr;
      gap: 14px;
      padding: 12px 14px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      margin-bottom: 16px;
    }
    .label {
      font-size: 10.5px;
      font-weight: 700;
      color: #475569;
      margin-bottom: 4px;
    }
    .bar {
      display: flex;
      height: 10px;
      width: 100%;
      background: #e2e8f0;
      border-radius: 3px;
      overflow: hidden;
      margin: 6px 0;
    }
    .bar-pos { background: #059669; }
    .bar-neg { background: #dc2626; }
    .bar-neu { background: #fbbf24; }
    .sent-nums {
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
      color: #334155;
    }
    .section {
      margin-bottom: 16px;
    }
    h2 {
      font-size: 14px;
      font-weight: 700;
      color: #0f172a;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 4px;
      margin: 0 0 8px;
    }
    .body-text {
      margin: 0;
      white-space: pre-line;
      color: #1e293b;
    }
    .topic-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 10px 12px;
      margin-bottom: 8px;
      break-inside: avoid;
      background: #ffffff;
    }
    .topic-header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      margin-bottom: 6px;
    }
    .topic-title {
      font-weight: 700;
      font-size: 13px;
      color: #0f172a;
    }
    .topic-tone {
      font-size: 11px;
      font-weight: 600;
      color: #475569;
      white-space: nowrap;
    }
    .bullet-list {
      margin: 0;
      padding-left: 18px;
      color: #1e293b;
    }
    .bullet-list li {
      margin-bottom: 3px;
    }
    .words-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      break-inside: avoid;
    }
    .word-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 10px;
      background: #ffffff;
    }
    .word-box h3 {
      margin: 0 0 6px;
      font-size: 12px;
      font-weight: 700;
    }
    .word-list {
      margin: 0;
      padding-left: 16px;
      font-size: 11.5px;
    }
    .word-list li {
      display: flex;
      justify-content: space-between;
      gap: 6px;
      padding: 1px 0;
    }
    .mono {
      font-family: ui-monospace, SFMono-Regular, monospace;
      color: #475569;
    }
    .qa-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 9px 12px;
      margin-bottom: 8px;
      break-inside: avoid;
      background: #ffffff;
    }
    .qa-q {
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 4px;
    }
    .qa-a {
      color: #1e293b;
    }
    .muted {
      color: #64748b;
      font-size: 11.5px;
      margin: 0;
    }
    .doc-footer {
      margin-top: 18px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 10.5px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div id="report-root" class="report-root">
    <header class="doc-header">
      <div class="doc-kicker">รายงานสรุปการอภิปรายไม่ไว้วางใจรายบุคคล · Parliamentary Monitor</div>
      <h1>ส.ส. ${escapeHtml(debate.mpName)}</h1>
      <div class="meta-row">
        พรรค: <strong>${escapeHtml(debate.party)}</strong>
        ${debate.debateTime ? ` · เวลาอภิปราย: ${escapeHtml(debate.debateTime)}` : ''}
        ${debate.sourceFileName ? ` · แหล่งเอกสาร: ${escapeHtml(debate.sourceFileName)}` : ''}
      </div>
      <p class="headline">${escapeHtml(debate.summaryHeadline)}</p>
    </header>

    <section class="summary-grid">
      <div>
        <div class="label">หน่วยงาน / กรมที่ถูกพาดพิง</div>
        <div>${agenciesText}</div>
      </div>
      <div>
        <div class="label" style="display:flex;justify-content:space-between;">
          <span>ภาพรวมอารมณ์คำอภิปราย</span>
          <span style="color:${negColor}">กระแสเชิงลบ${escapeHtml(debate.negativeLevel)}</span>
        </div>
        <div class="bar">
          <div class="bar-pos" style="width:${debate.sentiment.positive}%"></div>
          <div class="bar-neg" style="width:${debate.sentiment.negative}%"></div>
          <div class="bar-neu" style="width:${debate.sentiment.neutral}%"></div>
        </div>
        <div class="sent-nums">
          <span>บวก ${debate.sentiment.positive}%</span>
          <strong style="color:#b91c1c">ลบ ${debate.sentiment.negative}%</strong>
          <span>กลาง ${debate.sentiment.neutral}%</span>
        </div>
      </div>
    </section>

    <section class="section">
      <h2>บทวิเคราะห์ภาพรวม</h2>
      <p class="body-text">${escapeHtml(debate.executiveSummary)}</p>
    </section>

    <section class="section">
      <h2>วิเคราะห์ประเด็นสำคัญ (Bullet Points)</h2>
      ${topicBlocks || '<p class="muted">ไม่มีรายการประเด็นย่อย</p>'}
    </section>

    <section class="section">
      <h2>คำสำคัญจากการอภิปราย</h2>
      <div class="words-grid">
        <div class="word-box">
          <h3 style="color:#b91c1c">คำสำคัญเชิงลบ</h3>
          ${renderWordList(debate.negativeWords, 'ไม่พบคำสำคัญเชิงลบเด่นชัด')}
        </div>
        <div class="word-box">
          <h3 style="color:#047857">คำสำคัญเชิงบวก</h3>
          ${renderWordList(debate.positiveWords, 'ไม่พบคำสำคัญเชิงบวกเด่นชัด')}
        </div>
        <div class="word-box">
          <h3 style="color:#0f172a">คำที่พบบ่อยที่สุด</h3>
          ${renderWordList(debate.topWords, 'ไม่มีข้อมูลคำที่พบบ่อย')}
        </div>
      </div>
    </section>

    ${policiesBlock}
    ${qaBlocks}

    <footer class="doc-footer">
      <span>Parliamentary Debate &amp; Media Monitor</span>
      <span>จัดพิมพ์เมื่อ: ${escapeHtml(generatedAt)}</span>
    </footer>
  </div>
</body>
</html>`;
}

async function waitForIframeFonts(iframeDoc: Document): Promise<void> {
  const fontReady = (iframeDoc as Document & { fonts?: { ready?: Promise<unknown> } }).fonts?.ready;
  if (fontReady) {
    await Promise.race([
      fontReady,
      new Promise((resolve) => window.setTimeout(resolve, 1500)),
    ]);
  }
  await new Promise((resolve) => window.setTimeout(resolve, 150));
}

export function printDebateSummary(debate: DebateRecord): void {
  const existingFrame = document.getElementById('pm-pdf-print-frame');
  if (existingFrame) existingFrame.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'pm-pdf-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  const iframeWin = iframe.contentWindow;
  if (!iframeDoc || !iframeWin) {
    iframe.remove();
    return;
  }

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.remove();
    }, 1000);
  };

  iframeWin.addEventListener('afterprint', cleanup, { once: true });
  iframeDoc.open();
  iframeDoc.write(buildPrintableHtml(debate, false));
  iframeDoc.close();

  void waitForIframeFonts(iframeDoc).then(() => {
    try {
      iframeWin.focus();
      iframeWin.print();
    } finally {
      cleanup();
    }
  });
}

export async function exportDebateToPdf(debate: DebateRecord): Promise<void> {
  const existingFrame = document.getElementById('pm-pdf-render-frame');
  if (existingFrame) existingFrame.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'pm-pdf-render-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = '794px';
  iframe.style.height = '1200px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  try {
    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!iframeDoc) {
      throw new Error('Could not access PDF rendering frame');
    }

    iframeDoc.open();
    iframeDoc.write(buildPrintableHtml(debate, true));
    iframeDoc.close();

    await waitForIframeFonts(iframeDoc);

    const rootEl = iframeDoc.getElementById('report-root') || iframeDoc.body;
    const totalHeight = Math.max(rootEl.scrollHeight, 1000);
    iframe.style.height = `${totalHeight + 40}px`;

    const canvas = await html2canvas(rootEl, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      width: 794,
      windowWidth: 794,
      logging: false,
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const marginMm = 6;
    const contentWidthMm = pageWidthMm - marginMm * 2;
    const contentHeightMm = pageHeightMm - marginMm * 2;

    const pxPerMm = canvas.width / contentWidthMm;
    const pageSliceHeightPx = Math.floor(contentHeightMm * pxPerMm);

    let offsetY = 0;
    let pageIndex = 0;

    while (offsetY < canvas.height) {
      const sliceHeight = Math.min(pageSliceHeightPx, canvas.height - offsetY);
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = sliceHeight;

      const ctx = pageCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        ctx.drawImage(
          canvas,
          0,
          offsetY,
          canvas.width,
          sliceHeight,
          0,
          0,
          canvas.width,
          sliceHeight,
        );
      }

      if (pageIndex > 0) {
        pdf.addPage();
      }

      const sliceHeightMm = sliceHeight / pxPerMm;
      const imgData = pageCanvas.toDataURL('image/jpeg', 0.94);
      pdf.addImage(imgData, 'JPEG', marginMm, marginMm, contentWidthMm, sliceHeightMm);

      offsetY += sliceHeight;
      pageIndex += 1;
    }

    const fileName = `สรุปการอภิปราย_${sanitizeFileName(debate.mpName)}.pdf`;
    pdf.save(fileName);
  } catch (err) {
    console.warn('Direct PDF download failed, falling back to print view:', err);
    printDebateSummary(debate);
  } finally {
    if (iframe.parentNode) {
      iframe.remove();
    }
  }
}
