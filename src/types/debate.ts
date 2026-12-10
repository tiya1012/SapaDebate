export type NegativeLevel = 'สูง' | 'ปานกลาง' | 'ต่ำ';

export interface TopicBullet {
  topic: string;
  points: string[];
  negativeTone: NegativeLevel;
}

export interface WordCount {
  word: string;
  count: number;
}

export interface WordCloudItem {
  word: string;
  weight: number;
  sentiment: 'positive' | 'negative' | 'neutral';
}

export interface QaGuidance {
  question: string;
  answerStrategy: string;
}

export interface SentimentBreakdown {
  positive: number;
  negative: number;
  neutral: number;
}

export interface DebateAnalysisDraft {
  mpName: string;
  party: string;
  debateTime: string;
  sourceFileName: string;
  agencies: string[];
  summaryHeadline: string;
  executiveSummary: string;
  topicBullets: TopicBullet[];
  sentiment: SentimentBreakdown;
  negativeLevel: NegativeLevel;
  topWords: WordCount[];
  positiveWords: WordCount[];
  negativeWords: WordCount[];
  wordCloudItems: WordCloudItem[];
  relatedPolicies: string;
  qaGuidance: QaGuidance[];
}

export interface DebateRecord extends DebateAnalysisDraft {
  id: string;
  ownerId: string;
  mpKey: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface NewsOutletItem {
  outletName: string;
  debateIssue?: string;
  headline: string;
  angle: string;
  keyPoints?: string[];
  tone: 'เชิงลบ' | 'เป็นกลาง' | 'เชิงบวก';
  publishedNote: string;
  url: string;
}

export interface DepartmentGuidance {
  coreMessages: string[];
  factsToHighlight: string[];
  pitfallsToAvoid: string[];
  draftStatement: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface NewsAnalysisResult {
  latestNewsSummary: string;
  newsOutlets: NewsOutletItem[];
  departmentGuidance: DepartmentGuidance;
  sources: GroundingSource[];
  searchQueries: string[];
}

export interface NewsAnalysisRecord extends NewsAnalysisResult {
  id: string;
  ownerId: string;
  queryTopic: string;
  targetDepartment: string;
  relatedMpName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type UsageActionType =
  | 'visit'
  | 'analyze_debate'
  | 'save_debate'
  | 'news_analysis'
  | 'news_monitor'
  | 'save_news';

export interface ApiUsageMetrics {
  model: string;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

export interface SiteStats {
  totalVisits: number;
  uniqueUsers: number;
  updatedAtMs: number;
}

export interface UserProfileRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: 'admin' | 'user';
  visitCount: number;
  debateAnalysisCount: number;
  newsAnalysisCount: number;
  savedDebateCount: number;
  savedNewsCount: number;
  totalPromptTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalCostUsd: number;
  firstLoginAtMs: number;
  lastActiveAtMs: number;
}

export interface UsageLogRecord {
  id: string;
  userId: string;
  userEmail: string;
  userDisplayName: string;
  actionType: UsageActionType;
  actionDetail: string;
  model: string;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  createdAtMs: number;
}

