import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/api-guard";
import {
  getGeminiApiKey,
  suggestKeywords,
  type AiGameInput,
} from "@/lib/server/ai-keywords";

export const dynamic = "force-dynamic";
export const preferredRegion = "icn1";

const MAX_REQUESTS_PER_MINUTE = 12;

export async function POST(request: NextRequest) {
  const blocked = await guardApiRequest(
    request,
    "ai-keywords",
    MAX_REQUESTS_PER_MINUTE
  );
  if (blocked) return blocked;

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return NextResponse.json(
      {
        code: "MISSING_GEMINI_KEY",
        error: "GEMINI_API_KEY 환경 변수가 설정되지 않았습니다.",
      },
      { status: 503 }
    );
  }

  let body: { games?: unknown };
  try {
    body = (await request.json()) as { games?: unknown };
  } catch {
    return NextResponse.json({ error: "잘못된 JSON 요청입니다." }, { status: 400 });
  }

  if (!Array.isArray(body.games) || body.games.length === 0) {
    return NextResponse.json({ suggestions: {} });
  }

  const games: AiGameInput[] = body.games
    .filter(
      (g): g is AiGameInput =>
        Boolean(g) &&
        typeof (g as AiGameInput).appid === "number" &&
        typeof (g as AiGameInput).nameKo === "string" &&
        typeof (g as AiGameInput).nameEn === "string"
    );

  if (games.length === 0) {
    return NextResponse.json({ suggestions: {} });
  }

  try {
    const suggestions = await suggestKeywords(apiKey, games);
    return NextResponse.json({ suggestions });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "AI 키워드 추출 중 오류가 발생했습니다.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
