import { checkBotId } from "botid/server";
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

async function isBotRequest(routeName: string): Promise<boolean> {
  // BotID는 Vercel에서만 동작하므로 로컬 실행에서는 건너뜁니다.
  if (!process.env.VERCEL) return false;
  try {
    const { isBot } = await checkBotId();
    if (isBot) console.warn(`[api-guard] BotID blocked ${routeName}`);
    return isBot;
  } catch (err) {
    // BotID 장애로 정상 사용자가 막히지 않도록 다른 방어선에 맡기고 통과시킵니다.
    console.error("[api-guard] BotID check failed", err);
    return false;
  }
}

/**
 * 유료/할당량이 있는 외부 API를 대신 호출하는 라우트의 1차 방어선입니다.
 * - 같은 사이트의 페이지에서 보낸 요청만 허용
 * - IP별 분당 호출 수 제한
 * - Vercel BotID로 자동화된 요청 차단
 *
 * 호출 수는 서버 인스턴스 메모리에만 저장되고 Origin 헤더는 브라우저 밖에서
 * 위조할 수 있으므로, Vercel Firewall의 호출 제한 규칙을 함께 쓰는 것을 권장합니다.
 */
export async function guardApiRequest(
  request: NextRequest,
  routeName: string,
  limitPerMinute: number
): Promise<NextResponse | null> {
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

  if (await isBotRequest(routeName)) {
    return NextResponse.json(
      {
        code: "BOT_DETECTED",
        error: "자동화된 요청으로 판단되어 차단했습니다.",
      },
      { status: 403 }
    );
  }
  return null;
}
