import type {
  CachedDashboardPayload,
  CustomAliasMap,
  TopLimit,
} from "./types";

const CACHE_KEY_PREFIX = "steam_rank_cache_v1_";
const ALIAS_STORAGE_KEY = "steam_rank_custom_aliases_v1";
export const DEFAULT_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export function loadCachedDashboard(
  limit: TopLimit,
  ttlMs: number = DEFAULT_CACHE_TTL_MS
): CachedDashboardPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${CACHE_KEY_PREFIX}${limit}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedDashboardPayload;
    if (!parsed || !Array.isArray(parsed.rows) || !parsed.updatedAt) {
      return null;
    }
    if (Date.now() - parsed.updatedAt > ttlMs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedDashboard(payload: CachedDashboardPayload): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${CACHE_KEY_PREFIX}${payload.limit}`,
      JSON.stringify(payload)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCachedDashboard(limit?: TopLimit): void {
  if (typeof window === "undefined") return;
  try {
    if (limit) {
      window.localStorage.removeItem(`${CACHE_KEY_PREFIX}${limit}`);
    } else {
      ([30, 50, 100] as TopLimit[]).forEach((l) => {
        window.localStorage.removeItem(`${CACHE_KEY_PREFIX}${l}`);
      });
    }
  } catch {
    // Ignore
  }
}

export function loadCustomAliases(): CustomAliasMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(ALIAS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CustomAliasMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveCustomAliases(aliases: CustomAliasMap): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ALIAS_STORAGE_KEY, JSON.stringify(aliases));
  } catch {
    // Ignore
  }
}

const AI_CACHE_KEY = "steam_rank_ai_keywords_v1";
export const AI_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface CachedAiKeywords {
  ko: string[];
  en: string[];
  updatedAt: number;
}

export type AiKeywordCacheMap = Record<number, CachedAiKeywords>;

export function loadAiKeywordCache(
  ttlMs: number = AI_CACHE_TTL_MS
): AiKeywordCacheMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(AI_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as AiKeywordCacheMap;
    if (!parsed || typeof parsed !== "object") return {};

    const now = Date.now();
    const valid: AiKeywordCacheMap = {};
    let pruned = false;

    for (const [key, entry] of Object.entries(parsed)) {
      if (
        entry &&
        typeof entry.updatedAt === "number" &&
        now - entry.updatedAt <= ttlMs
      ) {
        valid[Number(key)] = entry;
      } else {
        pruned = true;
      }
    }

    if (pruned) {
      saveAiKeywordCache(valid);
    }
    return valid;
  } catch {
    return {};
  }
}

export function saveAiKeywordCache(cache: AiKeywordCacheMap): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AI_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore
  }
}
