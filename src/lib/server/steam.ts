import type { SteamGame, TopLimit } from "@/lib/types";
import { isTimeoutError } from "./timeout";

interface SteamApiAssetInfo {
  asset_url_format?: string;
  small_capsule?: string;
  header?: string;
  main_capsule?: string;
}

interface SteamApiPurchaseOption {
  final_price_in_cents?: string | number;
  original_price_in_cents?: string | number;
  formatted_final_price?: string;
  discount_pct?: number;
}

interface SteamApiStoreItem {
  appid?: number;
  name?: string;
  is_free?: boolean;
  assets?: SteamApiAssetInfo;
  best_purchase_option?: SteamApiPurchaseOption;
}

interface SteamApiQueryResponse {
  response?: { store_items?: SteamApiStoreItem[] };
}

interface SteamApiWeeklyResponse {
  response?: {
    start_date?: number;
    ranks?: { rank: number; appid: number; consecutive_weeks?: number }[];
  };
}

interface WeeklyEntry {
  rank: number;
  weeks: number;
}

const STEAM_API = "https://api.steampowered.com";
const COUNTRY = "KR";
/** 스팀 상점 검색의 "최고 인기 제품" 정렬 */
const SORT_TOP_SELLERS = 10;
const WEEK_SECONDS = 7 * 24 * 60 * 60;
const WEEKLY_REVALIDATE_SECONDS = 60 * 60;
/** 스팀이 응답하지 않을 때 포기하는 시간 */
const TIMEOUT_MS = 8_000;

type SteamLanguage = "koreana" | "english";

function buildUrl(method: string, input: object): string {
  return `${STEAM_API}/${method}/v1/?input_json=${encodeURIComponent(
    JSON.stringify(input)
  )}`;
}

async function fetchJson<T>(
  url: string,
  revalidate?: number,
  signal = AbortSignal.timeout(TIMEOUT_MS)
): Promise<T> {
  try {
    const res = await fetch(url, {
      signal,
      ...(revalidate ? { next: { revalidate } } : { cache: "no-store" }),
    });
    if (!res.ok) throw new Error(`스팀 API 응답 오류 (${res.status})`);
    return (await res.json()) as T;
  } catch (err) {
    if (!isTimeoutError(err)) throw err;
    throw new Error("스팀이 제때 응답하지 않았습니다.");
  }
}

/** 지금 이 순간의 스팀 한국 최고 인기 게임(판매 수익순) */
async function fetchLiveTopSellers(
  language: SteamLanguage,
  limit: TopLimit,
  revalidate?: number
): Promise<SteamApiStoreItem[]> {
  const data = await fetchJson<SteamApiQueryResponse>(
    buildUrl("IStoreQueryService/Query", {
      query: { start: 0, count: limit, sort: SORT_TOP_SELLERS },
      context: { language, country_code: COUNTRY },
      data_request: { include_basic_info: true, include_assets: true },
    }),
    revalidate
  );
  return data.response?.store_items ?? [];
}

/**
 * 변동·연속 주 계산에 쓰는 주간 차트.
 * 스팀 차트 페이지와 같은 숫자가 나오도록, 최신 주간 차트의 한 주 전 차트를 기준으로 합니다.
 */
async function fetchWeeklyBaseline(): Promise<Map<number, WeeklyEntry> | null> {
  const method = "IStoreTopSellersService/GetWeeklyTopSellers";
  const context = { language: "english", country_code: COUNTRY };
  // 두 번 이어서 받으므로 제한 시간도 합쳐서 잽니다.
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const latest = await fetchJson<SteamApiWeeklyResponse>(
      buildUrl(method, { context, page_count: 1 }),
      WEEKLY_REVALIDATE_SECONDS,
      signal
    );
    const latestStart = latest.response?.start_date;
    if (!latestStart) return null;
    const baseline = await fetchJson<SteamApiWeeklyResponse>(
      buildUrl(method, {
        country_code: COUNTRY,
        context,
        start_date: latestStart - WEEK_SECONDS,
        page_count: 100,
      }),
      WEEKLY_REVALIDATE_SECONDS,
      signal
    );
    const ranks = baseline.response?.ranks ?? [];
    if (ranks.length === 0) return null;
    return new Map(
      ranks.map((r) => [
        r.appid,
        { rank: r.rank, weeks: r.consecutive_weeks ?? 1 },
      ])
    );
  } catch (err) {
    // 변동 정보가 없어도 순위는 보여줍니다.
    console.warn("[steam] weekly chart failed", err);
    return null;
  }
}

function resolveThumbnail(appid: number, assets?: SteamApiAssetInfo): string {
  const filename = assets?.small_capsule || assets?.header || assets?.main_capsule;
  if (assets?.asset_url_format && filename) {
    const path = assets.asset_url_format.replace("${FILENAME}", filename);
    if (path.startsWith("http")) return path;
    return `https://shared.fastly.steamstatic.com/store_item_assets/${path.replace(/^\/+/, "")}`;
  }
  return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/capsule_231x87.jpg`;
}

function parseKrwPrice(centsValue?: string | number): number {
  if (centsValue === undefined || centsValue === null) return 0;
  const num = Number(centsValue);
  if (!Number.isFinite(num) || num <= 0) return 0;
  // Steam KRW prices are stored in minor units (x100)
  return Math.round(num / 100);
}

/**
 * 스팀 한국의 실시간 최고 인기 게임을 한글/영문 제목과 함께 가져옵니다.
 * revalidate를 주지 않으면 항상 지금 순위를 새로 받아옵니다.
 */
export async function fetchSteamTopGames(
  limit: TopLimit,
  revalidate?: number
): Promise<SteamGame[]> {
  const [koItems, enItems, weekly] = await Promise.all([
    fetchLiveTopSellers("koreana", limit, revalidate),
    fetchLiveTopSellers("english", limit, revalidate),
    fetchWeeklyBaseline(),
  ]);
  const enByAppId = new Map(enItems.map((item) => [item.appid, item]));

  return koItems.slice(0, limit).map((koItem, index) => {
    const rank = index + 1;
    const appid = koItem.appid ?? 0;
    const enItem = enByAppId.get(appid);

    const nameKo = koItem.name?.trim() || enItem?.name?.trim() || `App ${appid}`;
    const nameEn = enItem?.name?.trim() || nameKo;

    const option = koItem.best_purchase_option;
    const finalPrice = parseKrwPrice(option?.final_price_in_cents);
    const originalPrice = parseKrwPrice(option?.original_price_in_cents) || finalPrice;
    const discountPercent = Math.max(0, Math.round(option?.discount_pct ?? 0));
    const isFree = Boolean(koItem.is_free) || (finalPrice === 0 && !option?.formatted_final_price);
    const formattedPrice = isFree
      ? "무료"
      : option?.formatted_final_price || `₩ ${finalPrice.toLocaleString("ko-KR")}`;
    const lastWeek = weekly?.get(appid);

    return {
      rank,
      // 주간 차트를 받지 못했으면 NEW로 잘못 표시하지 않도록 변동 없음으로 둡니다.
      lastWeekRank: weekly ? (lastWeek?.rank ?? 0) : rank,
      consecutiveWeeks: weekly ? (lastWeek?.weeks ?? 0) + 1 : 0,
      appid,
      nameKo,
      nameEn,
      thumbnail: resolveThumbnail(appid, koItem.assets ?? enItem?.assets),
      discountPercent,
      finalPrice,
      originalPrice,
      formattedPrice,
      isFree,
      storeUrl: `https://store.steampowered.com/app/${appid}`,
    };
  });
}
