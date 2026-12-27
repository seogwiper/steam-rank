import { DEFAULT_KOREAN_ALIASES, type BuiltInAlias } from "./default-aliases";
import type {
  CustomAliasMap,
  GameDashboardRow,
  KeywordVolume,
  SteamGame,
} from "./types";

const EDITION_PATTERNS: RegExp[] = [
  /\bgame\s+of\s+the\s+year(?:\s+edition)?\b/gi,
  /\bgoty(?:\s+edition)?\b/gi,
  /\bdeluxe(?:\s+edition)?\b/gi,
  /\bultimate(?:\s+edition)?\b/gi,
  /\bstandard(?:\s+edition)?\b/gi,
  /\bdefinitive(?:\s+edition)?\b/gi,
  /\bcomplete(?:\s+edition|\s+collection)?\b/gi,
  /\bcollector'?s(?:\s+edition)?\b/gi,
  /\bspecial(?:\s+edition)?\b/gi,
  /\banniversary(?:\s+edition)?\b/gi,
  /\breloaded(?:\s+edition)?\b/gi,
  /\bgold(?:\s+edition)?\b/gi,
  /\bpremium(?:\s+edition|\s+ticket)?\b/gi,
  /\bdirector'?s\s+cut\b/gi,
  /\benhanced(?:\s+edition)?\b/gi,
  /\bremastered\b/gi,
  /\bclear\s+pass\b/gi,
  /\bseason\s+pass\b/gi,
  /\bbundle\b/gi,
  /\bpack\b/gi,
];

// JS 정규식의 \b는 한글 경계를 인식하지 못하므로 공백/문자열 끝을 기준으로 매칭합니다.
const KOREAN_EDITION_PATTERN =
  /(^|\s)(?:(?:디럭스|얼티밋|얼티메이트|스탠다드|스탠더드|골드|프리미엄|스페셜|컴플리트|디피니티브|인핸스드)\s*(?:에디션|판)|리마스터(?:드|판)?|인핸스드|번들)(?=\s|$)/g;

/**
 * 전각 영문/숫자(０-９, Ａ-Ｚ, ａ-ｚ)를 반각으로 변환합니다. (예: 진격의거인３ -> 진격의거인3)
 */
export function toHalfWidthAscii(text: string): string {
  return text.replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );
}

/**
 * 스팀 게임명을 네이버 검색량 조회용으로 자동 정제합니다.
 * - 전각 숫자/영문 반각 변환
 * - 상표권 기호 및 특수문자(®, ™, ©, :, -, —, /, · 등) 제거
 * - 물결 부제(～...～) 및 불필요한 에디션/DLC 키워드 제거
 * - 가독성 있는 UI 표시용 공백 정리 (네이버 API 요청 시에는 toNaverQueryKeyword 사용)
 */
export function normalizeKeyword(raw: string): string {
  if (!raw) return "";

  let cleaned = toHalfWidthAscii(raw)
    // 일본어/한국어 물결 부제 제거 (예: ～음란 주점의 내기～)
    .replace(/[～~][^～~]{2,}[～~]/g, " ")
    // 괄호 안의 에디션/연도 부가 정보 제거 (예: (2024), (Deluxe Edition))
    .replace(/\([^)]*(?:edition|goty|remastered|bundle|enhanced|cut|pack|reloaded)[^)]*\)/gi, " ")
    // 상표권 및 주요 특수문자 제거. 작은따옴표는 띄우지 않고 붙입니다. (Director's Cut -> Directors Cut)
    .replace(/[®™©'’`]/g, "")
    .replace(/[:\-—–/·•|!?~～_+*[\]{}()<>"]/g, " ");

  for (const pattern of EDITION_PATTERNS) {
    cleaned = cleaned.replace(pattern, " ");
  }
  cleaned = cleaned.replace(KOREAN_EDITION_PATTERN, " ");

  return cleaned.replace(/\s+/g, " ").trim();
}

/**
 * 부제(`:`, ` - `, `～`)가 붙은 게임명에서 앞쪽 메인 타이틀만 추출합니다.
 * 예: "일곱 개의 대죄: Origin" -> "일곱 개의 대죄"
 *     "DJMAX RESPECT V - CLEAR PASS : S21" -> "DJMAX RESPECT V"
 */
export function extractMainTitle(raw: string): string {
  if (!raw) return "";
  const withoutTilde = toHalfWidthAscii(raw)
    .replace(/[～~][^～~]{2,}[～~]/g, " ")
    .trim();
  const splitMatch = withoutTilde.split(/\s*[:—–]\s*|\s+-\s+/);
  const head = (splitMatch[0] ?? "").trim();
  const normalized = normalizeKeyword(head);
  return normalized.length >= 2 ? normalized : "";
}

/** 제목에서 콜론/대시 뒤에 오는 부제들의 조회 키를 반환합니다. (예: "소녀전선2: 망명" -> ["망명"]) */
export function extractSubtitleKeys(raw: string): string[] {
  return toHalfWidthAscii(raw)
    .split(/\s*[:—–]\s*|\s+-\s+/)
    .slice(1)
    .map((part) => toNaverQueryKeyword(extractKoreanOnly(part)))
    .filter(Boolean);
}

/**
 * 한영 혼용 타이틀(예: "슬롯바운드 SLOTBOUND", "STALZONE 스탈존")에서
 * 영문 3글자 이상 단어 블록을 떼어내고 순수 한글(+숫자/짧은 약어) 타이틀만 추출합니다.
 */
export function extractKoreanOnly(raw: string): string {
  if (!raw) return "";
  // 괄호 안에 한글이 전혀 없는 영문 병기 통째 제거 (예: (ACE COMBAT 8: WINGS OF THEVE))
  const withoutEnParens = toHalfWidthAscii(raw).replace(
    /\([^가-힣)]*[a-zA-Z][^가-힣)]*\)/g,
    " "
  );
  const norm = normalizeKeyword(withoutEnParens);
  if (!/[가-힣]/.test(norm)) return "";
  if (!/[a-zA-Z]{3,}/.test(norm)) return norm;

  const koOnly = norm
    .replace(/\b[a-zA-Z]{3,}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /[가-힣]/.test(koOnly) && koOnly.length >= 2 ? koOnly : "";
}

/**
 * 한영 혼용 타이틀(예: "슬롯바운드 SLOTBOUND", "STALZONE 스탈존")에서
 * 한글 블록을 떼어내고 순수 영문(+숫자) 타이틀만 추출합니다.
 */
export function extractEnglishOnly(raw: string): string {
  const norm = normalizeKeyword(raw);
  if (!/[a-zA-Z]{2,}/.test(norm)) return "";
  if (!/[가-힣]/.test(norm)) return norm;

  const enOnly = norm
    .replace(/[가-힣ㄱ-ㅎㅏ-ㅣ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /[a-zA-Z]{2,}/.test(enOnly) ? enOnly : "";
}

/**
 * 네이버 검색광고 API(`/keywordstool`) 규칙에 맞춰
 * 전각 숫자/영문을 반각 변환하고 한글·영문(ASCII)·숫자만 남깁니다.
 * (네이버 API는 허용되지 않은 문자가 하나라도 포함되면 11001 BAD_REQUEST를 반환함)
 */
export function toNaverQueryKeyword(keyword: string): string {
  if (!keyword) return "";
  return toHalfWidthAscii(keyword)
    .replace(/Ⅰ/g, "1")
    .replace(/Ⅱ/g, "2")
    .replace(/Ⅲ/g, "3")
    .replace(/Ⅳ/g, "4")
    .replace(/Ⅴ/g, "5")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // 라틴 악센트 기호 제거 (é -> e)
    .normalize("NFC") // 한글 음절 원복
    .replace(/[^가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9]/g, "")
    .trim()
    .toUpperCase()
    .slice(0, 30);
}

/**
 * 네이버 API 응답의 "< 10" 또는 숫자를 안전하게 파싱합니다.
 */
export function parseNaverCount(value: string | number | undefined | null): {
  numeric: number;
  display: string;
  isUnderTen: boolean;
} {
  if (value === undefined || value === null || value === "") {
    return { numeric: 0, display: "0", isUnderTen: false };
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.includes("<")) {
      return { numeric: 0, display: "< 10", isUnderTen: true };
    }
    const parsed = Number(trimmed.replace(/,/g, ""));
    if (Number.isFinite(parsed)) {
      return {
        numeric: parsed,
        display: parsed.toLocaleString("ko-KR"),
        isUnderTen: false,
      };
    }
    return { numeric: 0, display: "0", isUnderTen: false };
  }
  if (Number.isFinite(value)) {
    return {
      numeric: value,
      display: value.toLocaleString("ko-KR"),
      isUnderTen: false,
    };
  }
  return { numeric: 0, display: "0", isUnderTen: false };
}

export function createEmptyVolume(
  keyword: string,
  status: KeywordVolume["status"] = "idle"
): KeywordVolume {
  return {
    keyword,
    queryKey: toNaverQueryKeyword(keyword),
    pc: 0,
    mobile: 0,
    total: 0,
    pcDisplay: "-",
    mobileDisplay: "-",
    totalDisplay: "-",
    isUnderTen: false,
    status,
  };
}

/**
 * 내장 기본 사전에서 appid 또는 정제된 영문명으로 게임을 찾습니다.
 * 부제를 뗀 제목으로는 찾지 않습니다. (후속작·DLC에 본편 이름이 붙는 것을 방지)
 */
export function findBuiltInAlias(
  appid: number,
  nameEn: string
): BuiltInAlias | null {
  const byId = DEFAULT_KOREAN_ALIASES.find((item) => item.appid === appid);
  if (byId) return byId;

  const normEn = normalizeKeyword(nameEn).toLowerCase();
  return (
    DEFAULT_KOREAN_ALIASES.find(
      (item) => normalizeKeyword(item.matchEn).toLowerCase() === normEn
    ) ?? null
  );
}

/** 띄어쓰기와 기호를 무시하고 찾을 수 있도록 글자와 숫자만 남깁니다. */
export function toSearchText(text: string): string {
  return text
    .replace(/[\s\p{P}\p{S}]+/gu, "")
    .normalize("NFKC")
    .toLowerCase();
}

export function hasHangul(text: string): boolean {
  return /[가-힣]/.test(text);
}

/**
 * 우선순위(localStorage 사용자 수정값 > 내장 기본 사전 > 스팀 자동 정제값)에 따라
 * 한글/영문 조회 키워드를 결정합니다.
 * - 한글이 포함되지 않은 영문 전용 타이틀은 keywordKo를 비우고 keywordEn으로만 분류해
 *   영문 검색량이 한글명 검색량 컬럼에 잘못 표시되는 현상을 방지합니다.
 */
export function resolveGameKeywords(
  game: SteamGame,
  customAliases: CustomAliasMap
): {
  keywordKo: string;
  keywordEn: string;
  queryKeyKo: string;
  queryKeyEn: string;
  isSameKeyword: boolean;
  isCustomAlias: boolean;
  isBuiltInAlias: boolean;
} {
  const custom = customAliases[game.appid];
  const builtIn = findBuiltInAlias(game.appid, game.nameEn);

  const normalizedSteamKo = normalizeKeyword(game.nameKo);
  const normalizedSteamEn = normalizeKeyword(game.nameEn);

  let keywordKo = "";
  let isCustomAlias = false;
  let isBuiltInAlias = false;

  if (custom) {
    keywordKo = custom.keywordKo.trim();
    isCustomAlias = true;
  } else if (builtIn) {
    keywordKo = builtIn.ko;
    isBuiltInAlias = true;
  } else if (hasHangul(normalizedSteamKo)) {
    keywordKo = extractKoreanOnly(game.nameKo) || normalizedSteamKo;
  }

  const cleanSteamEn = extractEnglishOnly(game.nameEn) || normalizedSteamEn;
  const fallbackEnFromKo = extractEnglishOnly(game.nameKo);

  const keywordEn = custom?.keywordEn !== undefined
    ? custom.keywordEn.trim()
    : !hasHangul(cleanSteamEn) && cleanSteamEn
    ? cleanSteamEn
    : fallbackEnFromKo;

  const queryKeyKo = toNaverQueryKeyword(keywordKo);
  const queryKeyEn = toNaverQueryKeyword(keywordEn);
  const isSameKeyword = Boolean(queryKeyKo && queryKeyEn && queryKeyKo === queryKeyEn);

  return {
    keywordKo,
    keywordEn,
    queryKeyKo,
    queryKeyEn,
    isSameKeyword,
    isCustomAlias,
    isBuiltInAlias,
  };
}

/** 조회에 실패한 키워드가 있어 합산 검색량을 믿을 수 없는 행인지 확인합니다. */
export function hasFailedVolume(row: GameDashboardRow): boolean {
  return (
    (Boolean(row.queryKeyKo) && row.volumeKo.status === "error") ||
    (Boolean(row.queryKeyEn) && row.volumeEn.status === "error")
  );
}

/**
 * 한글/영문 검색량으로부터 중복 합산을 방지한 최종 합산 수치를 계산합니다.
 */
export function computeCombinedRow(row: GameDashboardRow): GameDashboardRow {
  const koPc = row.queryKeyKo ? row.volumeKo.pc : 0;
  const koMobile = row.queryKeyKo ? row.volumeKo.mobile : 0;
  const enPc = row.isSameKeyword || !row.queryKeyEn ? 0 : row.volumeEn.pc;
  const enMobile = row.isSameKeyword || !row.queryKeyEn ? 0 : row.volumeEn.mobile;

  const combinedPc = koPc + enPc;
  const combinedMobile = koMobile + enMobile;
  const combinedTotal = combinedPc + combinedMobile;

  let dominantLang: GameDashboardRow["dominantLang"] = "none";
  if (hasFailedVolume(row)) {
    dominantLang = "none";
  } else if (row.isSameKeyword) {
    dominantLang = combinedTotal > 0 ? "same" : "none";
  } else if (row.queryKeyKo && !row.queryKeyEn) {
    dominantLang = row.volumeKo.total > 0 ? "ko" : "none";
  } else if (!row.queryKeyKo && row.queryKeyEn) {
    dominantLang = row.volumeEn.total > 0 ? "en" : "none";
  } else if (row.volumeKo.total > 0 || row.volumeEn.total > 0) {
    dominantLang = row.volumeKo.total >= row.volumeEn.total ? "ko" : "en";
  }

  return {
    ...row,
    combinedPc,
    combinedMobile,
    combinedTotal,
    dominantLang,
  };
}

export function buildInitialRow(
  game: SteamGame,
  customAliases: CustomAliasMap
): GameDashboardRow {
  const resolved = resolveGameKeywords(game, customAliases);
  return {
    ...game,
    ...resolved,
    volumeKo: createEmptyVolume(resolved.keywordKo, "idle"),
    volumeEn: createEmptyVolume(resolved.keywordEn, "idle"),
    combinedPc: 0,
    combinedMobile: 0,
    combinedTotal: 0,
    dominantLang: "none",
  };
}


export function formatNumber(n: number): string {
  return n.toLocaleString("ko-KR");
}

export function formatPriceKRW(price: number, isFree: boolean): string {
  if (isFree || price <= 0) return "무료";
  return `₩ ${price.toLocaleString("ko-KR")}`;
}

export function getRankDelta(
  rank: number,
  lastWeekRank: number
): { type: "new" | "up" | "down" | "same"; diff: number } {
  if (!lastWeekRank || lastWeekRank <= 0) {
    return { type: "new", diff: 0 };
  }
  const diff = lastWeekRank - rank;
  if (diff > 0) return { type: "up", diff };
  if (diff < 0) return { type: "down", diff: Math.abs(diff) };
  return { type: "same", diff: 0 };
}

/**
 * 테이블 행 배열을 UTF-8 BOM 포함 CSV 문자열로 변환합니다 (엑셀 한글 깨짐 방지).
 */
export function buildCsvContent(rows: GameDashboardRow[]): string {
  const headers = [
    "스팀순위",
    "지난주순위",
    "연속주",
    "AppID",
    "한글게임명",
    "영문게임명",
    "할인율(%)",
    "현재가",
    "한글조회키워드",
    "한글PC검색량",
    "한글모바일검색량",
    "한글합산",
    "영문조회키워드",
    "영문PC검색량",
    "영문모바일검색량",
    "영문합산",
    "최종합산PC",
    "최종합산모바일",
    "최종합산검색량",
    "스팀URL",
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val ?? "");
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  // 화면과 같게, 조회할 키워드가 없는 칸은 "-"로, 조회에 실패한 칸은 "조회실패"로 씁니다.
  const FAILED = "조회실패";
  const volumeCells = (volume: KeywordVolume, skip: boolean) => {
    if (skip) return ["-", "-", "-"];
    if (volume.status === "error") return [FAILED, FAILED, FAILED];
    return [volume.pcDisplay, volume.mobileDisplay, volume.total];
  };
  const lines = rows.map((r) => {
    const anyFailed = hasFailedVolume(r);
    // 주간 차트를 받지 못한 결과는 연속 주가 0입니다.
    const hasWeekly = r.consecutiveWeeks > 0;
    return [
      r.rank,
      hasWeekly ? r.lastWeekRank || "NEW" : "-",
      hasWeekly ? `${r.consecutiveWeeks}주` : "-",
      r.appid,
      r.nameKo,
      r.nameEn,
      r.discountPercent,
      r.formattedPrice,
      r.keywordKo,
      ...volumeCells(r.volumeKo, !r.queryKeyKo),
      r.isSameKeyword ? "동일" : r.keywordEn,
      ...volumeCells(r.volumeEn, r.isSameKeyword || !r.queryKeyEn),
      anyFailed ? FAILED : r.combinedPc,
      anyFailed ? FAILED : r.combinedMobile,
      anyFailed ? FAILED : r.combinedTotal,
      r.storeUrl,
    ]
      .map(escapeCsv)
      .join(",");
  });

  return "\uFEFF" + [headers.join(","), ...lines].join("\r\n");
}
