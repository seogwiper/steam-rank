import { getCache } from "@vercel/functions";
import { DEFAULT_KOREAN_ALIASES } from "@/lib/default-aliases";
import { buildKeywordCandidates } from "@/lib/keyword-candidates";
import { buildInitialRow, hasFailedVolume } from "@/lib/keyword-utils";
import { createRowResolver } from "@/lib/resolve-rows";
import type { AiKeywordCacheMap } from "@/lib/storage";
import type {
  DashboardSnapshot,
  GameDashboardRow,
  NaverKeywordApiItem,
} from "@/lib/types";
import { getGeminiApiKey, MAX_AI_GAMES, suggestKeywords } from "./ai-keywords";
import { fetchNaverVolumes, getNaverCredentials } from "./naver";
import { fetchSteamTopGames } from "./steam";

const LIMIT = 100;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/**
 * 갱신 기준 시각은 매일 오전 10시(KST = UTC 1시)입니다.
 * 네이버 검색량은 하루 한 번, 보통 새벽부터 오전 10시 사이에 업데이트됩니다.
 * https://github.com/naver/searchad-apidoc/issues/990
 */
const DAILY_REFRESH_UTC_MS = 60 * MINUTE;
/** AI 보완이 빠진 결과는 금방 다시 시도합니다. */
const FRESH_WITHOUT_AI_MS = 10 * MINUTE;

const SNAPSHOT_TTL_MS = 30 * DAY;
const AI_TTL_MS = 7 * DAY;
const LOCK_TTL_MS = MINUTE;
const LOCK_POLL_MS = 2_000;
const MEMORY_TTL_MS = MINUTE;
const FAILURE_COOLDOWN_MS = MINUTE;

const NAVER_CHUNK_SIZE = 20;
const MAX_LEADING_FAILURES = 3;
/** 함수 제한 시간(60초) 전에 끝내기 위한 마감. 다른 갱신을 기다린 시간도 포함합니다. */
const BUILD_DEADLINE_MS = 45_000;
/** 다른 갱신을 기다린 뒤 이만큼도 남지 않았으면 새로 만들지 않습니다. */
const MIN_BUILD_TIME_MS = 25_000;

/** 사전이 바뀌어 배포되면 예전 결과를 쓰지 않도록 키에 사전 내용을 반영합니다. */
function dictionaryHash(): string {
  let hash = 5381;
  for (const ch of JSON.stringify(DEFAULT_KOREAN_ALIASES)) {
    hash = ((hash * 33) ^ ch.charCodeAt(0)) >>> 0;
  }
  return hash.toString(36);
}

// 결과 형식이나 키워드 선정 규칙을 바꾸면 버전을 올려 주세요.
const VERSION = `v3:${dictionaryHash()}`;
const SNAPSHOT_KEY = `steam-rank:dashboard:${VERSION}`;
const LOCK_KEY = `steam-rank:dashboard-lock:${VERSION}`;
// AI에게 주는 규칙을 바꾸면 버전을 올려 주세요. (브라우저 쪽은 storage.ts의 AI_CACHE_KEY)
const AI_KEY = "steam-rank:ai-keywords:v2";

let memory: { snapshot: DashboardSnapshot; readAt: number } | null = null;
let inflight: Promise<DashboardSnapshot> | null = null;
let lastFailureAt = 0;

// 서버 저장소가 멈추거나 한도를 넘어도 조회 자체는 계속되도록 오류를 삼킵니다.
async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    return ((await getCache().get(key)) as T | null | undefined) ?? null;
  } catch (err) {
    console.warn("[dashboard] cache read failed", err);
    return null;
  }
}

async function cacheSet(key: string, value: unknown, ttlMs: number) {
  try {
    await getCache().set(key, value, { ttl: Math.round(ttlMs / 1000) });
  } catch (err) {
    console.warn("[dashboard] cache write failed", err);
  }
}

async function cacheDelete(key: string) {
  try {
    await getCache().delete(key);
  } catch {
    // 잠금은 LOCK_TTL_MS 뒤에 저절로 풀립니다.
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function readSnapshot(
  skipMemory = false
): Promise<DashboardSnapshot | null> {
  if (!skipMemory && memory && Date.now() - memory.readAt < MEMORY_TTL_MS) {
    return memory.snapshot;
  }
  const stored = await cacheGet<DashboardSnapshot>(SNAPSHOT_KEY);
  const known = memory?.snapshot ?? null;
  const latest =
    stored && (!known || stored.updatedAt >= known.updatedAt) ? stored : known;
  if (latest) memory = { snapshot: latest, readAt: Date.now() };
  return latest;
}

function refreshDay(time: number): number {
  return Math.floor((time - DAILY_REFRESH_UTC_MS) / DAY);
}

/**
 * 오전 10시가 지난 뒤 아직 갱신하지 않았으면 true입니다. 보통 Vercel Cron이 먼저
 * 갱신하고, Cron이 실패한 날에는 첫 접속 때 갱신됩니다.
 */
export function isStale(snapshot: DashboardSnapshot): boolean {
  const now = Date.now();
  if (snapshot.aiFailed && now - snapshot.updatedAt > FRESH_WITHOUT_AI_MS) {
    return true;
  }
  return !hasTodaysVolumes(snapshot);
}

/** 네이버 검색량은 하루 한 번만 바뀌므로 같은 날 조회한 값은 다시 씁니다. */
function hasTodaysVolumes(snapshot: DashboardSnapshot): boolean {
  return refreshDay(Date.now()) === refreshDay(snapshot.volumesAt);
}

/** 직전에 실패했다면 뒤에서 자동으로 다시 만드는 것을 잠시 쉽니다. */
export function isCoolingDown(): boolean {
  return Date.now() - lastFailureAt < FAILURE_COOLDOWN_MS;
}

/**
 * 순위는 항상 지금 것을 받아오고, 검색량은 오늘 조회한 적 없는 게임만 새로 조회합니다.
 */
async function buildSnapshot(deadlineAt: number): Promise<DashboardSnapshot> {
  const startedAt = Date.now();
  const previous = await readSnapshot(true);
  const reusable = previous && hasTodaysVolumes(previous) ? previous : null;
  const credentials = getNaverCredentials();
  const games = await fetchSteamTopGames(LIMIT);
  if (games.length === 0) throw new Error("스팀 인기 차트가 비어 있습니다.");
  const rows = games.map((game) => buildInitialRow(game, {}));

  const reusedRows = new Map<number, GameDashboardRow>();
  const previousRows = new Map(reusable?.rows.map((r) => [r.appid, r]));
  for (const game of games) {
    const prev = previousRows.get(game.appid);
    if (prev && prev.nameKo === game.nameKo && prev.nameEn === game.nameEn) {
      reusedRows.set(game.appid, { ...prev, ...game });
    }
  }

  // 사전에 없는 게임만 AI로 보완하고, 결과는 일주일 동안 재사용합니다.
  const storedAi = (await cacheGet<AiKeywordCacheMap>(AI_KEY)) ?? {};
  const ai: AiKeywordCacheMap = {};
  for (const [appid, entry] of Object.entries(storedAi)) {
    if (startedAt - entry.updatedAt < AI_TTL_MS) ai[Number(appid)] = entry;
  }
  const unknown = rows.filter((r) => !r.isBuiltInAlias && !ai[r.appid]);
  const newlySuggested = new Set<number>();
  let aiFailed = false;
  const askAi = async () => {
    const geminiKey = getGeminiApiKey();
    if (!geminiKey || unknown.length === 0) return;
    const chunks: (typeof unknown)[] = [];
    for (let i = 0; i < unknown.length; i += MAX_AI_GAMES) {
      chunks.push(unknown.slice(i, i + MAX_AI_GAMES));
    }
    await Promise.all(
      chunks.map(async (chunk) => {
        try {
          const suggestions = await suggestKeywords(geminiKey, chunk);
          for (const { appid } of chunk) {
            ai[appid] = {
              ko: suggestions[appid]?.ko ?? [],
              en: suggestions[appid]?.en ?? [],
              updatedAt: startedAt,
            };
            newlySuggested.add(appid);
          }
        } catch (err) {
          aiFailed = true;
          console.warn("[dashboard] AI keywords failed", err);
        }
      })
    );
    await cacheSet(AI_KEY, ai, AI_TTL_MS);
  };

  const volumes: Record<string, NaverKeywordApiItem> = {};
  const failedKeys = new Set<string>();
  let leadingFailures = 0;
  /** 다시 쓸 결과가 없는 게임의 이름 중 아직 조회하지 않은 것을 조회합니다. */
  const lookUpNames = async () => {
    // 후보는 전체 목록으로 만들어야 비슷한 제목끼리 걸러지므로, 조회할 키만 추립니다.
    const { byAppId, queryKeys: allKeys } = buildKeywordCandidates(rows, ai);
    const neededKeys = new Set<string>();
    for (const [appid, cands] of byAppId) {
      if (reusedRows.has(appid)) continue;
      for (const cand of [...cands.ko, ...cands.en]) neededKeys.add(cand.key);
    }
    const queryKeys = allKeys.filter(
      (key) => neededKeys.has(key) && !volumes[key] && !failedKeys.has(key)
    );
    for (let i = 0; i < queryKeys.length; i += NAVER_CHUNK_SIZE) {
      const chunk = queryKeys.slice(i, i + NAVER_CHUNK_SIZE);
      try {
        Object.assign(
          volumes,
          await fetchNaverVolumes(chunk, credentials, deadlineAt)
        );
      } catch (err) {
        chunk.forEach((key) => failedKeys.add(key));
        leadingFailures += 1;
        if (
          reusedRows.size === 0 &&
          Object.keys(volumes).length === 0 &&
          leadingFailures >= MAX_LEADING_FAILURES
        ) {
          throw err;
        }
      }
    }
    return byAppId;
  };

  // AI 답을 기다리는 동안 이미 아는 이름부터 조회하고, AI가 준 이름은 이어서 조회합니다.
  await Promise.all([askAi(), lookUpNames()]);
  newlySuggested.forEach((appid) => reusedRows.delete(appid));
  const byAppId = await lookUpNames();

  const resolveRow = createRowResolver(byAppId, volumes, failedKeys);
  const finalRows = rows.map(
    (row) => reusedRows.get(row.appid) ?? resolveRow(row, true)
  );
  return {
    updatedAt: Date.now(),
    volumesAt: reusable?.volumesAt ?? startedAt,
    rows: finalRows,
    aiFailed,
    complete: !finalRows.some(hasFailedVolume),
  };
}

async function buildWithLock(
  newerThan: number
): Promise<DashboardSnapshot> {
  const deadlineAt = Date.now() + BUILD_DEADLINE_MS;
  // 다른 서버 인스턴스가 이미 만들고 있으면 그 결과를 기다립니다.
  while (await cacheGet<number>(LOCK_KEY)) {
    if (Date.now() > deadlineAt) {
      throw new Error("다른 갱신이 끝나지 않았습니다. 잠시 뒤 다시 시도해 주세요.");
    }
    await sleep(LOCK_POLL_MS);
    const latest = await readSnapshot(true);
    if (latest && latest.updatedAt > newerThan) return latest;
  }
  if (deadlineAt - Date.now() < MIN_BUILD_TIME_MS) {
    throw new Error("앞선 갱신이 실패했습니다. 잠시 뒤 다시 시도해 주세요.");
  }

  await cacheSet(LOCK_KEY, Date.now(), LOCK_TTL_MS);
  try {
    const snapshot = await buildSnapshot(deadlineAt);
    // 조회에 실패한 게임이 섞인 결과는 다른 방문자에게 공유하지 않습니다.
    if (snapshot.complete) {
      memory = { snapshot, readAt: Date.now() };
      await cacheSet(SNAPSHOT_KEY, snapshot, SNAPSHOT_TTL_MS);
      lastFailureAt = 0;
    } else {
      lastFailureAt = Date.now();
    }
    return snapshot;
  } catch (err) {
    lastFailureAt = Date.now();
    throw err;
  } finally {
    await cacheDelete(LOCK_KEY);
  }
}

/** 새 결과를 만듭니다. 동시에 여러 번 불러도 조회는 한 번만 합니다. */
export function rebuildSnapshot(newerThan = 0): Promise<DashboardSnapshot> {
  inflight ??= buildWithLock(newerThan).finally(() => {
    inflight = null;
  });
  return inflight;
}
