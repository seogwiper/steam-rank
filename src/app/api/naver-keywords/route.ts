import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/api-guard";
import { parseNaverCount, toNaverQueryKeyword } from "@/lib/keyword-utils";
import type { NaverKeywordApiItem } from "@/lib/types";

export const dynamic = "force-dynamic";
export const preferredRegion = "icn1";

const NAVER_AD_BASE_URL = "https://api.searchad.naver.com";
const KEYWORD_TOOL_PATH = "/keywordstool";
const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 260;
const MAX_RETRIES = 3;
const MAX_KEYWORDS_PER_REQUEST = 20;
const MAX_REQUESTS_PER_MINUTE = 60;

interface NaverRawKeywordEntry {
  relKeyword?: string;
  monthlyPcQcCnt?: number | string;
  monthlyMobileQcCnt?: number | string;
}

interface NaverKeywordToolResponse {
  keywordList?: NaverRawKeywordEntry[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createNaverSignature(
  timestamp: string,
  method: string,
  uri: string,
  secretKey: string
): string {
  const message = `${timestamp}.${method}.${uri}`;
  return crypto
    .createHmac("sha256", secretKey)
    .update(message)
    .digest("base64");
}

async function fetchNaverBatch(
  batchKeys: string[],
  apiKey: string,
  secretKey: string,
  customerId: string
): Promise<Map<string, NaverKeywordApiItem>> {
  const hintKeywords = batchKeys.join(",");
  const url = `${NAVER_AD_BASE_URL}${KEYWORD_TOOL_PATH}?hintKeywords=${encodeURIComponent(
    hintKeywords
  )}&showDetail=1`;

  let res: Response | null = null;
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const timestamp = String(Date.now());
    const signature = createNaverSignature(
      timestamp,
      "GET",
      KEYWORD_TOOL_PATH,
      secretKey
    );

    try {
      res = await fetch(url, {
        method: "GET",
        headers: {
          "X-Timestamp": timestamp,
          "X-API-KEY": apiKey,
          "X-Customer": customerId,
          "X-Signature": signature,
        },
        cache: "no-store",
      });
    } catch (networkErr) {
      lastError =
        networkErr instanceof Error
          ? networkErr
          : new Error("네트워크 연결 오류");
      if (attempt < 2) {
        await sleep(BATCH_DELAY_MS * 2);
        continue;
      }
      throw lastError;
    }

    if (res.status === 429) {
      if (attempt < MAX_RETRIES) {
        await sleep(800 * (attempt + 1));
        continue;
      }
      const errorText = await res.text().catch(() => "");
      throw new Error(
        `네이버 검색광고 API 오류 (429): ${errorText.slice(0, 160)}`
      );
    }

    if (res.status >= 500) {
      if (attempt < 2) {
        await sleep(BATCH_DELAY_MS * 2);
        continue;
      }
      const errorText = await res.text().catch(() => "");
      throw new Error(
        `네이버 검색광고 API 오류 (${res.status}): ${errorText.slice(0, 160)}`
      );
    }

    break;
  }

  if (!res) {
    throw lastError ?? new Error("네이버 검색광고 API 응답이 없습니다.");
  }

  if (res.status === 400) {
    // If a multi-keyword batch has 1 invalid keyword (e.g. 11001), retry each keyword individually
    if (batchKeys.length > 1) {
      const fallbackMap = new Map<string, NaverKeywordApiItem>();
      for (const singleKey of batchKeys) {
        await sleep(BATCH_DELAY_MS);
        const singleRes = await fetchNaverBatch(
          [singleKey],
          apiKey,
          secretKey,
          customerId
        );
        for (const [k, v] of singleRes.entries()) {
          fallbackMap.set(k, v);
        }
      }
      return fallbackMap;
    }

    // Single keyword still rejected by Naver -> gracefully return < 10 instead of failing
    const fallbackMap = new Map<string, NaverKeywordApiItem>();
    for (const key of batchKeys) {
      fallbackMap.set(key, {
        queryKey: key,
        pc: 0,
        mobile: 0,
        total: 0,
        pcDisplay: "< 10",
        mobileDisplay: "< 10",
        isUnderTen: true,
        found: false,
      });
    }
    return fallbackMap;
  }

  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    throw new Error(
      `네이버 검색광고 API 오류 (${res.status}): ${errorText.slice(0, 160)}`
    );
  }

  const data = (await res.json()) as NaverKeywordToolResponse;
  const list = data.keywordList ?? [];

  const exactMap = new Map<string, NaverKeywordApiItem>();
  const requestedSet = new Set(batchKeys);

  for (const item of list) {
    const normalizedRel = toNaverQueryKeyword(item.relKeyword ?? "");
    if (!normalizedRel || !requestedSet.has(normalizedRel)) continue;

    const pcParsed = parseNaverCount(item.monthlyPcQcCnt);
    const mobileParsed = parseNaverCount(item.monthlyMobileQcCnt);

    exactMap.set(normalizedRel, {
      queryKey: normalizedRel,
      pc: pcParsed.numeric,
      mobile: mobileParsed.numeric,
      total: pcParsed.numeric + mobileParsed.numeric,
      pcDisplay: pcParsed.display,
      mobileDisplay: mobileParsed.display,
      isUnderTen: pcParsed.isUnderTen && mobileParsed.isUnderTen,
      found: true,
    });
  }

  // Fill missing keys so caller always receives deterministic entries
  for (const key of batchKeys) {
    if (!exactMap.has(key)) {
      exactMap.set(key, {
        queryKey: key,
        pc: 0,
        mobile: 0,
        total: 0,
        pcDisplay: "< 10",
        mobileDisplay: "< 10",
        isUnderTen: true,
        found: false,
      });
    }
  }

  return exactMap;
}

export async function POST(request: NextRequest) {
  const blocked = guardApiRequest(
    request,
    "naver-keywords",
    MAX_REQUESTS_PER_MINUTE
  );
  if (blocked) return blocked;

  const apiKey = (
    process.env.NAVER_AD_API_KEY ||
    process.env.NAVER_API_KEY ||
    process.env.NAVER_SEARCHAD_API_KEY ||
    process.env.NAVER_ACCESS_LICENSE
  )?.trim();
  const secretKey = (
    process.env.NAVER_AD_SECRET_KEY ||
    process.env.NAVER_SECRET_KEY ||
    process.env.NAVER_SEARCHAD_SECRET_KEY
  )?.trim();
  const customerId = (
    process.env.NAVER_AD_CUSTOMER_ID ||
    process.env.NAVER_CUSTOMER_ID ||
    process.env.NAVER_SEARCHAD_CUSTOMER_ID
  )?.trim();

  if (!apiKey || !secretKey || !customerId) {
    const missing: string[] = [];
    if (!apiKey) missing.push("NAVER_AD_API_KEY");
    if (!secretKey) missing.push("NAVER_AD_SECRET_KEY");
    if (!customerId) missing.push("NAVER_AD_CUSTOMER_ID");

    return NextResponse.json(
      {
        code: "MISSING_API_KEYS",
        missing,
        error: `누락된 환경 변수: ${missing.join(", ")} (Vercel Settings → Environment Variables 저장 후 Redeploy 필요)`,
      },
      { status: 503 }
    );
  }

  let body: { keywords?: unknown };
  try {
    body = (await request.json()) as { keywords?: unknown };
  } catch {
    return NextResponse.json(
      { error: "유효한 JSON 요청 본문이 필요합니다." },
      { status: 400 }
    );
  }

  if (!Array.isArray(body.keywords)) {
    return NextResponse.json(
      { error: "keywords 배열이 필요합니다." },
      { status: 400 }
    );
  }

  if (body.keywords.length > MAX_KEYWORDS_PER_REQUEST) {
    return NextResponse.json(
      {
        error: `키워드는 한 번에 ${MAX_KEYWORDS_PER_REQUEST}개까지 조회할 수 있습니다.`,
      },
      { status: 400 }
    );
  }

  // Deduplicate & strip spaces for Naver API compatibility
  const uniqueKeys: string[] = [];
  const seen = new Set<string>();
  for (const raw of body.keywords) {
    if (typeof raw !== "string") continue;
    const key = toNaverQueryKeyword(raw);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniqueKeys.push(key);
  }

  if (uniqueKeys.length === 0) {
    return NextResponse.json({ results: {} });
  }

  try {
    const mergedResults: Record<string, NaverKeywordApiItem> = {};

    for (let i = 0; i < uniqueKeys.length; i += BATCH_SIZE) {
      const batch = uniqueKeys.slice(i, i + BATCH_SIZE);
      const batchMap = await fetchNaverBatch(
        batch,
        apiKey,
        secretKey,
        customerId
      );

      for (const [key, value] of batchMap.entries()) {
        mergedResults[key] = value;
      }

      if (i + BATCH_SIZE < uniqueKeys.length) {
        await sleep(BATCH_DELAY_MS);
      }
    }

    return NextResponse.json({ results: mergedResults });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "네이버 검색량 조회 중 오류가 발생했습니다.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
