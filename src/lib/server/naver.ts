import crypto from "crypto";
import { parseNaverCount, toNaverQueryKeyword } from "@/lib/keyword-utils";
import type { NaverKeywordApiItem } from "@/lib/types";
import { isTimeoutError } from "./timeout";

const NAVER_AD_BASE_URL = "https://api.searchad.naver.com";
const KEYWORD_TOOL_PATH = "/keywordstool";
const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 260;
const MAX_RETRIES = 3;
/** 응답이 없는 요청 하나를 포기하는 시간 */
const REQUEST_TIMEOUT_MS = 8_000;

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
  credentials: NaverCredentials,
  deadlineAt: number
): Promise<Map<string, NaverKeywordApiItem>> {
  const { apiKey, secretKey, customerId } = credentials;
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

    const timeoutMs = Math.min(REQUEST_TIMEOUT_MS, deadlineAt - Date.now());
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
        signal: AbortSignal.timeout(Math.max(0, timeoutMs)),
      });
    } catch (networkErr) {
      // 응답이 없던 요청은 다시 보내도 또 기다리게 되므로 재시도하지 않습니다.
      if (isTimeoutError(networkErr)) throw networkErr;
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
          credentials,
          deadlineAt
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

export interface NaverCredentials {
  apiKey: string;
  secretKey: string;
  customerId: string;
}

/** 네이버 검색광고 키가 하나라도 빠졌을 때 발생합니다. */
export class MissingNaverKeysError extends Error {
  constructor(readonly missing: string[]) {
    super(
      `누락된 환경 변수: ${missing.join(", ")} (Vercel Settings → Environment Variables 저장 후 Redeploy 필요)`
    );
  }
}

export function getNaverCredentials(): NaverCredentials {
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
    throw new MissingNaverKeysError(missing);
  }
  return { apiKey, secretKey, customerId };
}

/**
 * 정규화·중복 제거된 키워드의 월간 검색량을 5개씩 나눠 조회합니다.
 * deadlineAt(epoch ms)이 지나면 기다리던 응답도 포기하고 실패로 처리합니다.
 */
export async function fetchNaverVolumes(
  keys: string[],
  credentials: NaverCredentials,
  deadlineAt = Infinity
): Promise<Record<string, NaverKeywordApiItem>> {
  const results: Record<string, NaverKeywordApiItem> = {};
  try {
    for (let i = 0; i < keys.length; i += BATCH_SIZE) {
      if (i > 0) await sleep(BATCH_DELAY_MS);
      const batch = await fetchNaverBatch(
        keys.slice(i, i + BATCH_SIZE),
        credentials,
        deadlineAt
      );
      for (const [key, value] of batch) results[key] = value;
    }
  } catch (err) {
    if (!isTimeoutError(err)) throw err;
    throw new Error("네이버 검색광고 API가 제때 응답하지 않았습니다.");
  }
  return results;
}
