import { DEFAULT_KOREAN_ALIASES, getAliasNames } from "./default-aliases";
import {
  extractKoreanOnly,
  extractMainTitle,
  extractSubtitleKeys,
  findBuiltInAlias,
  hasHangul,
  toNaverQueryKeyword,
} from "./keyword-utils";
import type { AiKeywordCacheMap } from "./storage";
import type { GameDashboardRow, NaverKeywordApiItem } from "./types";

export interface KeywordCandidate {
  display: string;
  key: string;
  /** 부제를 뗀 메인 타이틀. 정식 제목의 검색량이 없을 때만 사용합니다. */
  isFallback: boolean;
}

export interface RowCandidates {
  ko: KeywordCandidate[];
  en: KeywordCandidate[];
}

/**
 * 시리즈 전체를 가리키는 이름. 개별 게임의 검색량으로 쓰면
 * 시리즈 검색량이 그대로 붙으므로 후보에서 제외합니다.
 */
const FRANCHISE_KEYS = new Set(
  [
    "Call of Duty", "콜 오브 듀티", "모던 워페어", "Modern Warfare",
    "Warhammer", "Warhammer 40000", "워해머", "워해머 40000",
    "Monster Hunter", "몬스터 헌터", "몬헌",
    "Assassin's Creed", "어쌔신 크리드",
    "Resident Evil", "Biohazard", "레지던트 이블", "바이오하자드",
    "Grand Theft Auto", "GTA",
    "Final Fantasy", "파이널 판타지",
    "Total War", "토탈 워",
    "Civilization", "Sid Meier's Civilization", "문명",
    "Star Wars", "스타워즈",
    "EA SPORTS FC", "Football Manager", "풋볼 매니저",
    "The Seven Deadly Sins", "일곱 개의 대죄",
    "Dark Souls", "다크 소울", "Persona", "페르소나",
    "Forza Horizon", "포르자 호라이즌",
    "Tom Clancy's", "톰 클랜시", "Battlefield", "배틀필드",
    "ARK", "Kingdom Come", "킹덤컴", "Cities", "시티즈",
  ].map(toNaverQueryKeyword)
);

/** 사전과 현재 차트의 "정식 제목" 키가 어떤 게임의 것인지 정리합니다. */
function buildTitleOwners(rows: GameDashboardRow[]): Map<string, Set<number>> {
  const owners = new Map<string, Set<number>>();
  const add = (title: string, appid: number) => {
    const key = toNaverQueryKeyword(title);
    if (!key) return;
    const set = owners.get(key) ?? new Set<number>();
    set.add(appid);
    owners.set(key, set);
  };
  for (const alias of DEFAULT_KOREAN_ALIASES) {
    if (!alias.appid) continue;
    add(alias.matchEn, alias.appid);
    for (const name of getAliasNames(alias)) add(name, alias.appid);
  }
  for (const row of rows) {
    add(row.keywordKo, row.appid);
    add(row.keywordEn, row.appid);
  }
  return owners;
}

/** 게임별 한글/영문 조회 후보와, 중복을 제거한 전체 조회 키 목록을 만듭니다. */
export function buildKeywordCandidates(
  rows: GameDashboardRow[],
  aiCache: AiKeywordCacheMap
): { byAppId: Map<number, RowCandidates>; queryKeys: string[] } {
  const owners = buildTitleOwners(rows);
  const byAppId = new Map<number, RowCandidates>();
  const queryKeys = new Set<string>();

  for (const row of rows) {
    const cands: RowCandidates = { ko: [], en: [] };

    const push = (lang: "ko" | "en", display: string, isFallback: boolean) => {
      const key = toNaverQueryKeyword(display);
      if (!key || cands[lang].some((c) => c.key === key)) return;
      cands[lang].push({ display: display.trim(), key, isFallback });
      queryKeys.add(key);
    };
    // 다른 게임이나 시리즈 전체를 뜻하는 이름이면 추가하지 않습니다.
    const pushExtra = (
      lang: "ko" | "en",
      display: string,
      isFallback: boolean
    ) => {
      const key = toNaverQueryKeyword(display);
      if (FRANCHISE_KEYS.has(key)) return;
      const owner = owners.get(key);
      if (owner && !owner.has(row.appid)) return;
      push(lang, display, isFallback);
    };

    push("ko", row.keywordKo, false);
    push("en", row.keywordEn, false);

    if (!row.isCustomAlias) {
      // 내장 사전은 확인된 이름이므로 AI 후보로 바꾸지 않습니다.
      const alias = row.isBuiltInAlias
        ? findBuiltInAlias(row.appid, row.nameEn)
        : null;
      for (const k of alias?.alt ?? []) push("ko", k, false);
      for (const e of alias?.altEn ?? []) push("en", e, false);
      const ai = row.isBuiltInAlias ? undefined : aiCache[row.appid];
      // 부제만 단독으로 쓰면 "망명"처럼 게임과 무관한 일반 단어의 검색량이 잡힙니다.
      const subtitleKeys = extractSubtitleKeys(row.nameKo);
      for (const k of ai?.ko ?? []) {
        if (!hasHangul(k) || subtitleKeys.includes(toNaverQueryKeyword(k))) {
          continue;
        }
        pushExtra("ko", k, false);
      }
      for (const e of ai?.en ?? []) if (!hasHangul(e)) pushExtra("en", e, false);

      const mainKo = extractKoreanOnly(extractMainTitle(row.nameKo));
      if (mainKo) pushExtra("ko", mainKo, true);
      const mainEn = extractMainTitle(row.nameEn);
      if (mainEn && !hasHangul(mainEn)) pushExtra("en", mainEn, true);
    }

    byAppId.set(row.appid, cands);
  }

  return { byAppId, queryKeys: Array.from(queryKeys) };
}

export interface PickedKeyword {
  entry: KeywordCandidate;
  item?: NaverKeywordApiItem;
  /** 조회 실패 때문에 검색량을 확정할 수 없는 상태 */
  failed: boolean;
}

/**
 * 정식 제목·사전의 다른 이름·AI 후보 중 검색량이 가장 큰 것을 고르고,
 * 모두 검색량이 없을 때만 메인 타이틀 폴백을 사용합니다.
 * 후보 하나라도 조회에 실패하면 어느 이름이 가장 큰지 알 수 없으므로 실패로 봅니다.
 */
export function pickKeyword(
  list: KeywordCandidate[],
  volumes: Record<string, NaverKeywordApiItem>,
  failedKeys: Set<string>
): PickedKeyword | null {
  if (list.length === 0) return null;

  const evaluate = (group: KeywordCandidate[]) => {
    let best: PickedKeyword | null = null;
    for (const entry of group) {
      const item = volumes[entry.key];
      if (item && (!best || item.total > (best.item?.total ?? 0))) {
        best = { entry, item, failed: false };
      }
    }
    return {
      best,
      failed: group.some((c) => failedKeys.has(c.key)),
      pending: group.some((c) => !volumes[c.key] && !failedKeys.has(c.key)),
    };
  };

  const primary = evaluate(list.filter((c) => !c.isFallback));
  if (primary.failed) {
    return { entry: primary.best?.entry ?? list[0], failed: true };
  }
  if (primary.best?.item?.total) return primary.best;
  if (primary.pending) return primary.best ?? { entry: list[0], failed: false };

  const fallback = evaluate(list.filter((c) => c.isFallback));
  if (fallback.best?.item?.total) return fallback.best;
  if (fallback.failed) return { entry: list[0], failed: true };
  return primary.best ?? fallback.best ?? { entry: list[0], failed: false };
}
