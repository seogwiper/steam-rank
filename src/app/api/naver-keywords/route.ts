import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/api-guard";
import { toNaverQueryKeyword } from "@/lib/keyword-utils";
import {
  fetchNaverVolumes,
  getNaverCredentials,
  MissingNaverKeysError,
  type NaverCredentials,
} from "@/lib/server/naver";

export const dynamic = "force-dynamic";
export const preferredRegion = "icn1";

const MAX_KEYWORDS_PER_REQUEST = 20;
const MAX_REQUESTS_PER_MINUTE = 60;

export async function POST(request: NextRequest) {
  const blocked = await guardApiRequest(
    request,
    "naver-keywords",
    MAX_REQUESTS_PER_MINUTE
  );
  if (blocked) return blocked;

  let credentials: NaverCredentials;
  try {
    credentials = getNaverCredentials();
  } catch (err) {
    if (!(err instanceof MissingNaverKeysError)) throw err;
    return NextResponse.json(
      { code: "MISSING_API_KEYS", missing: err.missing, error: err.message },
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
    const results = await fetchNaverVolumes(uniqueKeys, credentials);
    return NextResponse.json({ results });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "네이버 검색량 조회 중 오류가 발생했습니다.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
