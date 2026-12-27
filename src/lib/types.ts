export type TopLimit = 30 | 50 | 100;

export type SortDirection = "asc" | "desc";

export type SortKey =
  | "totalVolume"
  | "steamRank"
  | "name"
  | "price"
  | "rankDelta"
  | "consecutiveWeeks"
  | "koVolume"
  | "enVolume"
  | "pcVolume"
  | "mobileVolume"
  | "discountPercent";

export interface SteamGame {
  rank: number;
  lastWeekRank: number; // 0 means NEW entry (not in last week's chart)
  consecutiveWeeks: number; // Weeks consecutively on the chart (0 = unknown)
  appid: number;
  nameKo: string;
  nameEn: string;
  thumbnail: string;
  discountPercent: number;
  finalPrice: number; // KRW integer (0 if free)
  originalPrice: number; // KRW integer
  formattedPrice: string; // e.g., "₩ 32,000" or "무료"
  isFree: boolean;
  storeUrl: string;
}

export interface KeywordVolume {
  keyword: string; // Display keyword (spaces preserved)
  queryKey: string; // Normalized no-space keyword sent to Naver API
  pc: number; // Numeric value for sorting/summing ("< 10" -> 0)
  mobile: number; // Numeric value for sorting/summing ("< 10" -> 0)
  total: number;
  pcDisplay: string; // e.g. "1,240" or "< 10"
  mobileDisplay: string; // e.g. "5,400" or "< 10"
  totalDisplay: string;
  isUnderTen: boolean;
  status: "idle" | "loading" | "done" | "error";
}

export interface CustomAliasEntry {
  keywordKo: string; // "" = 사용자가 일부러 비움 (조회하지 않음)
  keywordEn?: string; // "" = 일부러 비움, undefined = 게임 제목에서 자동 추출
  updatedAt: number;
}

export type CustomAliasMap = Record<number, CustomAliasEntry>; // keyed by appid

export interface GameDashboardRow extends SteamGame {
  keywordKo: string; // Display Korean search keyword
  keywordEn: string; // Display English search keyword
  queryKeyKo: string; // Space-stripped Naver query key
  queryKeyEn: string; // Space-stripped Naver query key
  isSameKeyword: boolean; // True when queryKeyKo === queryKeyEn (dedupe!)
  isCustomAlias: boolean; // True when overridden via localStorage custom dictionary
  isBuiltInAlias: boolean; // True when matched via built-in Korean alias dictionary
  volumeKo: KeywordVolume;
  volumeEn: KeywordVolume;
  combinedPc: number;
  combinedMobile: number;
  combinedTotal: number;
  dominantLang: "ko" | "en" | "same" | "none";
}

export interface NaverKeywordApiItem {
  queryKey: string;
  pc: number;
  mobile: number;
  total: number;
  pcDisplay: string;
  mobileDisplay: string;
  isUnderTen: boolean;
  found: boolean;
}

export interface CachedDashboardPayload {
  limit: TopLimit;
  updatedAt: number; // epoch ms
  volumesAt?: number | null; // 이 결과를 만든 서버 조회 시각 (직접 조회했으면 null)
  rows: GameDashboardRow[];
  isDemo?: boolean;
}

/** 서버가 만들어 모든 방문자가 함께 쓰는 Top 100 결과 */
export interface DashboardSnapshot {
  updatedAt: number; // 스팀 순위를 받은 시각 (epoch ms)
  volumesAt: number; // 네이버 검색량을 전부 새로 조회한 시각 (epoch ms)
  rows: GameDashboardRow[];
  aiFailed: boolean; // AI 한글명 보완 없이 만든 결과
  complete: boolean; // 검색량 조회에 실패한 행이 없는 결과
}
