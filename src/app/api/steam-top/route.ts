import { NextRequest, NextResponse } from "next/server";
import type { SteamGame, TopLimit } from "@/lib/types";

export const dynamic = "force-dynamic";
export const preferredRegion = "icn1";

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

interface SteamApiRankItem {
  rank: number;
  appid: number;
  last_week_rank?: number;
  consecutive_weeks?: number;
  first_top100?: boolean;
  item?: {
    appid?: number;
    name?: string;
    is_free?: boolean;
    assets?: SteamApiAssetInfo;
    best_purchase_option?: SteamApiPurchaseOption;
  };
}

interface SteamApiResponse {
  response?: {
    start_date?: number;
    ranks?: SteamApiRankItem[];
  };
}

const STEAM_ENDPOINT =
  "https://api.steampowered.com/IStoreTopSellersService/GetWeeklyTopSellers/v1/";

function parseLimit(raw: string | null): TopLimit {
  if (raw === "50") return 50;
  if (raw === "100") return 100;
  return 30;
}

function buildSteamUrl(language: "koreana" | "english", limit: TopLimit): string {
  const inputJson = JSON.stringify({
    country_code: "KR",
    context: {
      language,
      country_code: "KR",
    },
    data_request: {
      include_basic_info: true,
      include_assets: true,
    },
    page_count: limit,
  });

  return `${STEAM_ENDPOINT}?input_json=${encodeURIComponent(inputJson)}`;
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

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const limit = parseLimit(searchParams.get("limit"));

  try {
    const [koRes, enRes] = await Promise.all([
      fetch(buildSteamUrl("koreana", limit), {
        next: { revalidate: 300 },
        headers: {
          "Accept-Language": "ko-KR,ko;q=0.9",
        },
      }),
      fetch(buildSteamUrl("english", limit), {
        next: { revalidate: 300 },
        headers: {
          "Accept-Language": "en-US,en;q=0.9",
        },
      }),
    ]);

    if (!koRes.ok || !enRes.ok) {
      return NextResponse.json(
        {
          error: `스팀 API 응답 오류 (ko: ${koRes.status}, en: ${enRes.status})`,
        },
        { status: 502 }
      );
    }

    const koData = (await koRes.json()) as SteamApiResponse;
    const enData = (await enRes.json()) as SteamApiResponse;

    const koRanks = koData.response?.ranks ?? [];
    const enRanks = enData.response?.ranks ?? [];

    const enByAppId = new Map<number, SteamApiRankItem>();
    for (const entry of enRanks) {
      const id = entry.appid || entry.item?.appid;
      if (id) enByAppId.set(id, entry);
    }

    const games: SteamGame[] = koRanks.slice(0, limit).map((koEntry) => {
      const appid = koEntry.appid || koEntry.item?.appid || 0;
      const enEntry = enByAppId.get(appid);

      const koItem = koEntry.item;
      const enItem = enEntry?.item;

      const nameKo = koItem?.name?.trim() || enItem?.name?.trim() || `App ${appid}`;
      const nameEn = enItem?.name?.trim() || nameKo;

      const option = koItem?.best_purchase_option;
      const finalPrice = parseKrwPrice(option?.final_price_in_cents);
      const originalPrice = parseKrwPrice(option?.original_price_in_cents) || finalPrice;
      const discountPercent = Math.max(0, Math.round(option?.discount_pct ?? 0));
      const isFree = Boolean(koItem?.is_free) || (finalPrice === 0 && !option?.formatted_final_price);
      const formattedPrice = isFree
        ? "무료"
        : option?.formatted_final_price || `₩ ${finalPrice.toLocaleString("ko-KR")}`;

      return {
        rank: koEntry.rank,
        lastWeekRank: koEntry.last_week_rank ?? 0,
        consecutiveWeeks: Math.max(1, koEntry.consecutive_weeks ?? 1),
        appid,
        nameKo,
        nameEn,
        thumbnail: resolveThumbnail(appid, koItem?.assets ?? enItem?.assets),
        discountPercent,
        finalPrice,
        originalPrice,
        formattedPrice,
        isFree,
        storeUrl: `https://store.steampowered.com/app/${appid}`,
      };
    });

    return NextResponse.json({
      limit,
      fetchedAt: Date.now(),
      games,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "스팀 인기 차트를 불러오지 못했습니다.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
