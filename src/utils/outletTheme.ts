export interface OutletTheme {
  monogram: string;
  accentBar: string;
  cardBorder: string;
  headerBg: string;
  hoverHeaderBg: string;
  avatarBg: string;
  titleText: string;
  subText: string;
  dotColor: string;
}

interface PalettePreset {
  accentBar: string;
  cardBorder: string;
  headerBg: string;
  hoverHeaderBg: string;
  avatarBg: string;
  titleText: string;
  subText: string;
  dotColor: string;
}

const PALETTES: Record<string, PalettePreset> = {
  emerald: {
    accentBar: 'bg-emerald-600',
    cardBorder: 'border-emerald-200',
    headerBg: 'bg-emerald-50/80',
    hoverHeaderBg: 'hover:bg-emerald-50/80',
    avatarBg: 'bg-emerald-600',
    titleText: 'text-emerald-950',
    subText: 'text-emerald-700',
    dotColor: 'bg-emerald-600',
  },
  orange: {
    accentBar: 'bg-orange-500',
    cardBorder: 'border-orange-200',
    headerBg: 'bg-orange-50/80',
    hoverHeaderBg: 'hover:bg-orange-50/80',
    avatarBg: 'bg-orange-500',
    titleText: 'text-orange-950',
    subText: 'text-orange-700',
    dotColor: 'bg-orange-500',
  },
  sky: {
    accentBar: 'bg-sky-600',
    cardBorder: 'border-sky-200',
    headerBg: 'bg-sky-50/80',
    hoverHeaderBg: 'hover:bg-sky-50/80',
    avatarBg: 'bg-sky-600',
    titleText: 'text-sky-950',
    subText: 'text-sky-700',
    dotColor: 'bg-sky-600',
  },
  indigo: {
    accentBar: 'bg-indigo-600',
    cardBorder: 'border-indigo-200',
    headerBg: 'bg-indigo-50/80',
    hoverHeaderBg: 'hover:bg-indigo-50/80',
    avatarBg: 'bg-indigo-600',
    titleText: 'text-indigo-950',
    subText: 'text-indigo-700',
    dotColor: 'bg-indigo-600',
  },
  rose: {
    accentBar: 'bg-rose-600',
    cardBorder: 'border-rose-200',
    headerBg: 'bg-rose-50/80',
    hoverHeaderBg: 'hover:bg-rose-50/80',
    avatarBg: 'bg-rose-600',
    titleText: 'text-rose-950',
    subText: 'text-rose-700',
    dotColor: 'bg-rose-600',
  },
  teal: {
    accentBar: 'bg-teal-600',
    cardBorder: 'border-teal-200',
    headerBg: 'bg-teal-50/80',
    hoverHeaderBg: 'hover:bg-teal-50/80',
    avatarBg: 'bg-teal-600',
    titleText: 'text-teal-950',
    subText: 'text-teal-700',
    dotColor: 'bg-teal-600',
  },
  amber: {
    accentBar: 'bg-amber-500',
    cardBorder: 'border-amber-200',
    headerBg: 'bg-amber-50/80',
    hoverHeaderBg: 'hover:bg-amber-50/80',
    avatarBg: 'bg-amber-600',
    titleText: 'text-amber-950',
    subText: 'text-amber-800',
    dotColor: 'bg-amber-500',
  },
  violet: {
    accentBar: 'bg-violet-600',
    cardBorder: 'border-violet-200',
    headerBg: 'bg-violet-50/80',
    hoverHeaderBg: 'hover:bg-violet-50/80',
    avatarBg: 'bg-violet-600',
    titleText: 'text-violet-950',
    subText: 'text-violet-700',
    dotColor: 'bg-violet-600',
  },
  blue: {
    accentBar: 'bg-blue-600',
    cardBorder: 'border-blue-200',
    headerBg: 'bg-blue-50/80',
    hoverHeaderBg: 'hover:bg-blue-50/80',
    avatarBg: 'bg-blue-600',
    titleText: 'text-blue-950',
    subText: 'text-blue-700',
    dotColor: 'bg-blue-600',
  },
  red: {
    accentBar: 'bg-red-600',
    cardBorder: 'border-red-200',
    headerBg: 'bg-red-50/80',
    hoverHeaderBg: 'hover:bg-red-50/80',
    avatarBg: 'bg-red-600',
    titleText: 'text-red-950',
    subText: 'text-red-700',
    dotColor: 'bg-red-600',
  },
};

const KNOWN_OUTLETS: Array<{ match: string[]; palette: keyof typeof PALETTES; monogram: string }> = [
  { match: ['ไทยรัฐ', 'thairath'], palette: 'emerald', monogram: 'TR' },
  { match: ['thai pbs', 'thaipbs', 'ไทยพีบีเอส'], palette: 'orange', monogram: 'TP' },
  { match: ['pptv', 'พีพีทีวี'], palette: 'sky', monogram: 'PP' },
  { match: ['มติชน', 'matichon'], palette: 'indigo', monogram: 'MT' },
  { match: ['the standard', 'เดอะสแตนดาร์ด'], palette: 'rose', monogram: 'TS' },
  { match: ['กรุงเทพธุรกิจ', 'bangkokbiznews'], palette: 'teal', monogram: 'BB' },
  { match: ['ฐานเศรษฐกิจ', 'thansettakij'], palette: 'amber', monogram: 'TS' },
  { match: ['ข่าวสด', 'khaosod'], palette: 'red', monogram: 'KS' },
  { match: ['workpoint', 'เวิร์คพอยท์'], palette: 'violet', monogram: 'WP' },
  { match: ['ประชาชาติ', 'prachachat'], palette: 'blue', monogram: 'PC' },
  { match: ['เดลินิวส์', 'dailynews'], palette: 'rose', monogram: 'DN' },
  { match: ['ผู้จัดการ', 'mgronline', 'mgr'], palette: 'orange', monogram: 'MG' },
  { match: ['tpchannel', 'tp channel'], palette: 'teal', monogram: 'TC' },
  { match: ['infoquest', 'อินโฟเควสท์'], palette: 'blue', monogram: 'IQ' },
  { match: ['เนชั่น', 'nation', 'คมชัดลึก'], palette: 'amber', monogram: 'NT' },
  { match: ['bangkok post', 'บางกอกโพสต์'], palette: 'indigo', monogram: 'BP' },
  { match: ['bbc', 'บีบีซี'], palette: 'red', monogram: 'BB' },
  { match: ['tnn', 'ทีเอ็นเอ็น'], palette: 'amber', monogram: 'TN' },
  { match: ['ช่อง 3', 'ch3', 'เรื่องเล่าเช้านี้'], palette: 'sky', monogram: 'C3' },
  { match: ['อมรินทร์', 'amarin'], palette: 'violet', monogram: 'AM' },
];

const FALLBACK_KEYS = Object.keys(PALETTES);

function hashOutletName(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getOutletTheme(outletName: string, fallbackUrl = ''): OutletTheme {
  const combined = `${outletName} ${fallbackUrl}`.toLowerCase();
  const known = KNOWN_OUTLETS.find((entry) =>
    entry.match.some((kw) => combined.includes(kw)),
  );
  if (known) {
    return {
      monogram: known.monogram,
      ...PALETTES[known.palette],
    };
  }

  const trimmed = outletName.trim() || 'NW';
  const asciiLetters = trimmed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const monogram =
    asciiLetters.length >= 2
      ? asciiLetters.slice(0, 2)
      : trimmed.slice(0, 2).toUpperCase();

  const key = FALLBACK_KEYS[hashOutletName(trimmed.toLowerCase()) % FALLBACK_KEYS.length];
  return {
    monogram,
    ...PALETTES[key],
  };
}

export function formatDomainLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export function isValidDirectArticleUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname !== 'vertexaisearch.cloud.google.com'
    );
  } catch {
    return false;
  }
}

const OUTLET_SEARCH_DOMAINS: Array<{ match: string[]; domain: string }> = [
  { match: ['ไทยรัฐ', 'thairath'], domain: 'thairath.co.th' },
  { match: ['thai pbs', 'thaipbs', 'ไทยพีบีเอส'], domain: 'thaipbs.or.th' },
  { match: ['pptv', 'พีพีทีวี'], domain: 'pptvhd36.com' },
  { match: ['มติชน', 'matichon'], domain: 'matichon.co.th' },
  { match: ['the standard', 'เดอะสแตนดาร์ด'], domain: 'thestandard.co' },
  { match: ['กรุงเทพธุรกิจ', 'krungthep', 'bangkokbiznews'], domain: 'bangkokbiznews.com' },
  { match: ['ฐานเศรษฐกิจ', 'thansettakij'], domain: 'thansettakij.com' },
  { match: ['ข่าวสด', 'khaosod'], domain: 'khaosod.co.th' },
  { match: ['workpoint', 'เวิร์คพอยท์'], domain: 'workpointtoday.com' },
  { match: ['ประชาชาติ', 'prachachat'], domain: 'prachachat.net' },
  { match: ['เดลินิวส์', 'dailynews'], domain: 'dailynews.co.th' },
  { match: ['ผู้จัดการ', 'mgronline', 'mgr'], domain: 'mgronline.com' },
  { match: ['tpchannel', 'tp channel'], domain: 'tpchannel.org' },
  { match: ['เนชั่น', 'nation', 'คมชัดลึก'], domain: 'nationtv.tv' },
  { match: ['bangkok post', 'บางกอกโพสต์'], domain: 'bangkokpost.com' },
  { match: ['ไทยโพสต์', 'thaipost'], domain: 'thaipost.net' },
  { match: ['โพสต์ทูเดย์', 'posttoday', 'post today'], domain: 'posttoday.com' },
  { match: ['บ้านเมือง', 'banmuang'], domain: 'banmuang.co.th' },
  { match: ['ข่าวหุ้น', 'kaohoon'], domain: 'kaohoon.com' },
  { match: ['the reporters'], domain: 'thereporters.co' },
  { match: ['tnn', 'ทีเอ็นเอ็น'], domain: 'tnnthailand.com' },
  { match: ['ช่อง 3', 'ch3', 'เรื่องเล่าเช้านี้'], domain: 'ch3plus.com' },
  { match: ['อมรินทร์', 'amarin'], domain: 'amarintv.com' },
];

export function getOutletFallbackSearchUrl(outletName: string, headline: string): string {
  const lower = outletName.toLowerCase();
  const hit = OUTLET_SEARCH_DOMAINS.find((e) => e.match.some((kw) => lower.includes(kw)));
  const cleanHeadline = headline.trim().slice(0, 120);
  const query = hit
    ? `site:${hit.domain} ${cleanHeadline}`
    : `${outletName.trim()} ${cleanHeadline}`;
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

