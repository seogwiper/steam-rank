import { NextRequest, NextResponse } from "next/server";

const WINDOW_MS = 60_000;
const MAX_TRACKED_CLIENTS = 5_000;

const hits = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(key: string, limit: number): boolean {
  const now = Date.now();
  if (hits.size > MAX_TRACKED_CLIENTS) {
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    if (hits.size > MAX_TRACKED_CLIENTS) hits.clear();
  }
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > limit;
}

/**
 * 유료/할당량이 있는 외부 API를 대신 호출하는 라우트의 1차 방어선입니다.
 * - 같은 사이트의 페이지에서 보낸 요청만 허용
 * - IP별 분당 호출 수 제한
 *
 * 호출 수는 서버 인스턴스 메모리에만 저장되고 Origin 헤더는 브라우저 밖에서
 * 위조할 수 있으므로, 완전한 차단이 필요하면 Vercel Firewall이나 로그인을 추가하세요.
 */
export function guardApiRequest(
  request: NextRequest,
  routeName: string,
  limitPerMinute: number
): NextResponse | null {
  const origin = request.headers.get("origin");
  let sameOrigin = false;
  try {
    sameOrigin = Boolean(
      origin && new URL(origin).host === request.headers.get("host")
    );
  } catch {
    // 잘못된 Origin 헤더는 외부 요청으로 처리
  }
  if (!sameOrigin) {
    return NextResponse.json(
      { error: "허용되지 않은 요청입니다." },
      { status: 403 }
    );
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (isRateLimited(`${routeName}:${ip}`, limitPerMinute)) {
    return NextResponse.json(
      { error: "요청이 너무 많습니다. 1분 뒤에 다시 시도해 주세요." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }
  return null;
}
