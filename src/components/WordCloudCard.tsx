import { useMemo, useState } from 'react';
import type { WordCloudItem, WordCount } from '../types/debate';

interface WordCloudCardProps {
  items: WordCloudItem[];
  positiveWords?: WordCount[];
  negativeWords?: WordCount[];
  topWords?: WordCount[];
  title?: string;
}

type SentimentFilter = 'all' | 'negative' | 'positive' | 'neutral';

export function WordCloudCard({
  items,
  positiveWords = [],
  negativeWords = [],
  topWords = [],
  title = 'กลุ่มคำสำคัญ (Word Cloud)',
}: WordCloudCardProps) {
  const [filter, setFilter] = useState<SentimentFilter>('all');
  const [hoveredWord, setHoveredWord] = useState<WordCloudItem | null>(null);

  const normalizedItems = useMemo<WordCloudItem[]>(() => {
    const source: WordCloudItem[] =
      items.length > 0
        ? items
        : [
            ...negativeWords.slice(0, 8).map((w, i) => ({
              word: w.word,
              weight: Math.max(4, 10 - i),
              sentiment: 'negative' as const,
            })),
            ...positiveWords.slice(0, 6).map((w, i) => ({
              word: w.word,
              weight: Math.max(3, 8 - i),
              sentiment: 'positive' as const,
            })),
            ...topWords.slice(0, 8).map((w, i) => ({
              word: w.word,
              weight: Math.max(2, 7 - i),
              sentiment: 'neutral' as const,
            })),
          ];

    const deduped = new Map<string, WordCloudItem>();
    for (const item of source) {
      const key = item.word.trim();
      if (!key) continue;
      const existing = deduped.get(key);
      if (!existing || item.weight > existing.weight) {
        deduped.set(key, {
          word: key,
          weight: Math.max(1, Math.min(10, item.weight)),
          sentiment: item.sentiment,
        });
      }
    }

    // Sort by weight descending, then interleave from center outward so largest keywords anchor the middle
    const sorted = Array.from(deduped.values()).sort((a, b) => b.weight - a.weight);
    const arranged: WordCloudItem[] = [];
    for (let i = 0; i < sorted.length; i++) {
      if (i % 2 === 0) {
        arranged.push(sorted[i]);
      } else {
        arranged.unshift(sorted[i]);
      }
    }
    return arranged;
  }, [items, positiveWords, negativeWords, topWords]);

  const counts = useMemo(() => {
    let neg = 0;
    let pos = 0;
    let neu = 0;
    for (const item of normalizedItems) {
      if (item.sentiment === 'negative') neg++;
      else if (item.sentiment === 'positive') pos++;
      else neu++;
    }
    return { all: normalizedItems.length, negative: neg, positive: pos, neutral: neu };
  }, [normalizedItems]);

  if (normalizedItems.length === 0) {
    return null;
  }

  const maxWeight = Math.max(1, ...normalizedItems.map((i) => i.weight));
  const minWeight = Math.min(...normalizedItems.map((i) => i.weight));

  const getVisualStyle = (item: WordCloudItem, idx: number) => {
    const ratio =
      maxWeight === minWeight ? 0.6 : (item.weight - minWeight) / (maxWeight - minWeight);
    const fontSize = Math.round(13 + ratio * 23); // 13px – 36px
    const fontWeight = ratio >= 0.72 ? 700 : ratio >= 0.4 ? 600 : 500;
    const verticalOffset = ((idx % 5) - 2) * 2; // subtle organic staggered rhythm (-4px to +4px)

    const isFilteredOut = filter !== 'all' && item.sentiment !== filter;
    const isDimmedByHover = hoveredWord !== null && hoveredWord.word !== item.word;

    let colorClass = 'text-slate-700 hover:text-slate-950';
    if (item.sentiment === 'negative') {
      colorClass =
        ratio >= 0.65
          ? 'text-red-700 hover:text-red-800'
          : 'text-rose-600 hover:text-red-700';
    } else if (item.sentiment === 'positive') {
      colorClass =
        ratio >= 0.65
          ? 'text-emerald-700 hover:text-emerald-800'
          : 'text-teal-700 hover:text-emerald-700';
    } else if (ratio >= 0.65) {
      colorClass = 'text-slate-900 hover:text-slate-950';
    }

    return {
      fontSize: `${fontSize}px`,
      fontWeight,
      transform: `translateY(${verticalOffset}px)`,
      opacity: isFilteredOut ? 0.16 : isDimmedByHover ? 0.45 : 1,
      colorClass,
    };
  };

  return (
    <section className="border border-slate-200 rounded-lg bg-white overflow-hidden">
      {/* Header & Sentiment Filter Tabs */}
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50/60">
        <div className="flex items-center gap-3">
          <h4 className="text-xs font-semibold text-slate-800">{title}</h4>
          <span className="text-xs text-slate-400 tabular-nums">
            {normalizedItems.length} คำสำคัญ
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          {(
            [
              { key: 'all', label: 'ทั้งหมด', count: counts.all, dot: 'bg-slate-400' },
              { key: 'negative', label: 'เชิงลบ', count: counts.negative, dot: 'bg-red-600' },
              { key: 'positive', label: 'เชิงบวก', count: counts.positive, dot: 'bg-emerald-600' },
              { key: 'neutral', label: 'ทั่วไป', count: counts.neutral, dot: 'bg-slate-600' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`inline-flex items-center gap-1.5 pb-0.5 transition-colors border-b-2 ${
                  active
                    ? 'border-slate-900 text-slate-900 font-semibold'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${tab.dot}`} aria-hidden="true" />
                <span>{tab.label}</span>
                <span className="tabular-nums text-slate-400">({tab.count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Centered Editorial Word Cloud Canvas */}
      <div
        className="relative px-6 py-8 sm:px-10 sm:py-10 flex flex-wrap items-center justify-center content-center gap-x-5 gap-y-3.5 min-h-[220px] bg-slate-50/40 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:20px_20px]"
        onMouseLeave={() => setHoveredWord(null)}
      >
        {normalizedItems.map((item, idx) => {
          const style = getVisualStyle(item, idx);
          return (
            <button
              key={item.word}
              type="button"
              onMouseEnter={() => setHoveredWord(item)}
              onFocus={() => setHoveredWord(item)}
              onClick={() => setHoveredWord(item)}
              style={{
                fontSize: style.fontSize,
                fontWeight: style.fontWeight,
                transform: style.transform,
                opacity: style.opacity,
              }}
              className={`leading-[1.35] tracking-tight transition-all duration-200 hover:scale-110 focus:outline-none cursor-default select-none ${style.colorClass}`}
            >
              {item.word}
            </button>
          );
        })}
      </div>

      {/* Subtle Inspection Footer */}
      <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        {hoveredWord ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-400">คำที่เลือก:</span>
            <span className="font-semibold text-slate-900">"{hoveredWord.word}"</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">น้ำหนัก {hoveredWord.weight}/10</span>
            <span aria-hidden="true">·</span>
            <span
              className={`font-medium ${
                hoveredWord.sentiment === 'negative'
                  ? 'text-red-700'
                  : hoveredWord.sentiment === 'positive'
                    ? 'text-emerald-700'
                    : 'text-slate-700'
              }`}
            >
              {hoveredWord.sentiment === 'negative'
                ? 'กลุ่มคำเชิงลบ'
                : hoveredWord.sentiment === 'positive'
                  ? 'กลุ่มคำเชิงบวก'
                  : 'คำสำคัญทั่วไป'}
            </span>
          </div>
        ) : (
          <span>วางเมาส์หรือแตะที่คำเพื่อดูค่าน้ำหนักและกลุ่มอารมณ์</span>
        )}
        <span className="text-slate-400 hidden sm:inline">
          ขนาดตัวอักษรแปรผันตามความสำคัญในคำอภิปราย
        </span>
      </div>
    </section>
  );
}
