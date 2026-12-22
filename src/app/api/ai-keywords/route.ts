import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/api-guard";
import { toNaverQueryKeyword } from "@/lib/keyword-utils";

export const dynamic = "force-dynamic";
export const preferredRegion = "icn1";

const MAX_REQUESTS_PER_MINUTE = 12;
const MAX_TITLE_LENGTH = 200;

interface AiGameInput {
  appid: number;
  nameKo: string;
  nameEn: string;
}

export interface AiKeywordSuggestion {
  appid: number;
  ko: string[];
  en: string[];
}

// 모델이 종료되면 코드 수정 없이 GEMINI_MODEL 환경 변수로 교체할 수 있습니다.
const GEMINI_MODEL =
  process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
const GEMINI_ENDPOINTS = [
  `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
  `https://aiplatform.googleapis.com/v1/publishers/google/models/${GEMINI_MODEL}:generateContent`,
];

// 과부하(503)·호출 제한(429)처럼 잠시 뒤 풀리는 오류는 이 간격(ms)으로 재시도합니다.
const RETRY_DELAYS_MS = [1_000, 2_500];

const GENERIC_SUFFIX = /\s*(?:게임|스팀|steam|game|download|다운로드)$/i;

function sanitizeCandidate(
  raw: string,
  lang: "ko" | "en",
  sourceTitle: string
): string {
  if (!raw || typeof raw !== "string") return "";
  let cleaned = raw
    .replace(/[®™©:\-—–/·•|!?~～_+*[\]{}()<>"'`.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // "붉은사막en", "엘든링kr" 같은 잘못된 언어 접미사 제거
  cleaned = cleaned.replace(/([가-힣])\s*(?:en|kr|ko)$/i, "$1").trim();
  // 불필요한 일반 접미사 제거 (원래 제목이 "...of Steam"처럼 끝나면 유지)
  if (!GENERIC_SUFFIX.test(sourceTitle.trim())) {
    cleaned = cleaned.replace(GENERIC_SUFFIX, "").trim();
  }

  if (!cleaned) return "";
  const key = toNaverQueryKeyword(cleaned);
  if (key.length < 2 || key.length > 25) return "";

  if (lang === "ko") {
    // 한글 후보에는 한글이 최소 1자 이상 포함되어야 함 (영문 전용이면 en으로)
    if (!/[가-힣]/.test(cleaned)) return "";
  } else {
    // 영문 후보에는 한글이 섞이면 안 됨
    if (/[가-힣]/.test(cleaned)) return "";
  }

  return cleaned;
}

async function callGemini(apiKey: string, prompt: string): Promise<string> {
  const body = JSON.stringify({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: "application/json",
    },
  });

  let lastError = "Gemini API 호출 실패";

  for (const endpoint of GEMINI_ENDPOINTS) {
    const request = () =>
      fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body,
        cache: "no-store",
      });

    let res = await request();
    for (const delay of RETRY_DELAYS_MS) {
      if (res.status !== 429 && res.status < 500) break;
      await new Promise((resolve) => setTimeout(resolve, delay));
      res = await request();
    }

    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
      };
      const text = (data.candidates?.[0]?.content?.parts ?? [])
        .filter((part) => !part.thought)
        .map((part) => part.text ?? "")
        .join("");
      if (text) return text;
      lastError = "Gemini API가 빈 응답을 반환했습니다.";
      break;
    }

    const errText = await res.text().catch(() => "");
    lastError = `Gemini API (${res.status}): ${errText.slice(0, 160)}`;

    // 401/403일 경우 다음 게이트웨이(AI Studio <-> Vertex Express)로 자동 폴백
    if (res.status !== 401 && res.status !== 403) {
      break;
    }
  }

  throw new Error(lastError);
}

export async function POST(request: NextRequest) {
  const blocked = guardApiRequest(
    request,
    "ai-keywords",
    MAX_REQUESTS_PER_MINUTE
  );
  if (blocked) return blocked;

  const apiKey = (
    process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
  )?.trim();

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
    )
    .slice(0, 40)
    .map((g) => ({
      appid: g.appid,
      nameKo: g.nameKo.slice(0, MAX_TITLE_LENGTH),
      nameEn: g.nameEn.slice(0, MAX_TITLE_LENGTH),
    }));

  if (games.length === 0) {
    return NextResponse.json({ suggestions: {} });
  }

  const prompt = `너는 한국 스팀(Steam) 게이머들이 네이버에서 실제로 검색하는 게임 키워드를 추출하는 전문가다.
아래 게임 목록에 대해 네이버 검색량 조회에 가장 적합한 순수 게임명 후보를 JSON 배열로 반환하라.

규칙 (필수 준수):
1. 각 항목은 {"appid": 숫자, "ko": ["한글후보1", "한글후보2"], "en": ["영문메인제목"]} 형식으로 출력한다.
2. "ko" 배열에는 한국 게이머들이 네이버에서 실제로 검색하는 대표 한글명(또는 한글 음차/약칭)을 최대 2개만 넣는다.
   - 예: "Brick by Brick: Tidy Up the Small Town!" -> ko: ["브릭바이브릭"], en: ["Brick by Brick"]
   - 예: "Crimson Desert" -> ko: ["붉은사막"], en: ["Crimson Desert"]
   - 예: "일곱 개의 대죄: Origin" -> ko: ["일곱개의대죄오리진"], en: ["Seven Deadly Sins Origin"]
3. "en" 배열에는 부제·에디션·DLC·특수문자를 제거한 순수 영문 메인 타이틀을 최대 1개만 넣는다.
4. 후속작·DLC·확장팩·시리즈물은 반드시 그 작품을 가리키는 이름만 넣는다. 본편이나 시리즈 이름만 단독으로 넣지 않는다.
   - 예: "Hollow Knight: Silksong" -> ko: ["할로우나이트실크송"], en: ["Hollow Knight Silksong"] ("할로우나이트" 금지)
   - 예: "Call of Duty: Modern Warfare 4" -> "콜오브듀티" 금지
   - 부제만 단독으로 넣는 것도 금지한다. 예: "소녀전선2: 망명" -> ko: ["소녀전선2망명", "소녀전선2"] ("망명" 금지)
5. 절대 금지:
   - 특수문자(:, -, !, ., ', ~) 포함 금지
   - "en", "kr", "게임", "스팀", "공략", "다운로드" 같은 접미사 추가 절대 금지 (예: "붉은사막en" 금지)
   - 한글 후보에 영어를 붙이거나, 영문 후보에 한글을 섞지 말 것

입력 게임 목록:
${JSON.stringify(games)}`;

  try {
    const rawText = await callGemini(apiKey, prompt);
    const cleanedJson = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const parsed = JSON.parse(cleanedJson) as Array<{
      appid?: number;
      ko?: string[];
      en?: string[];
    }>;

    const requested = new Map(games.map((g) => [g.appid, g]));
    const suggestions: Record<number, AiKeywordSuggestion> = {};
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (!item || typeof item.appid !== "number") continue;
        const source = requested.get(item.appid);
        if (!source) continue;
        const koList = Array.isArray(item.ko)
          ? Array.from(
              new Set(
                item.ko
                  .map((s) => sanitizeCandidate(s, "ko", source.nameKo))
                  .filter(Boolean)
              )
            ).slice(0, 2)
          : [];
        const enList = Array.isArray(item.en)
          ? Array.from(
              new Set(
                item.en
                  .map((s) => sanitizeCandidate(s, "en", source.nameEn))
                  .filter(Boolean)
              )
            ).slice(0, 1)
          : [];

        if (koList.length > 0 || enList.length > 0) {
          suggestions[item.appid] = {
            appid: item.appid,
            ko: koList,
            en: enList,
          };
        }
      }
    }

    return NextResponse.json({ suggestions });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "AI 키워드 추출 중 오류가 발생했습니다.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
