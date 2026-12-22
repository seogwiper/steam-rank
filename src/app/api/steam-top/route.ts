import { NextRequest, NextResponse } from "next/server";
import { fetchSteamTopGames } from "@/lib/server/steam";
import type { TopLimit } from "@/lib/types";

export const dynamic = "force-dynamic";
export const preferredRegion = "icn1";

function parseLimit(raw: string | null): TopLimit {
  if (raw === "50") return 50;
  if (raw === "100") return 100;
  return 30;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const limit = parseLimit(searchParams.get("limit"));

  try {
    const games = await fetchSteamTopGames(limit);
    return NextResponse.json({ limit, fetchedAt: Date.now(), games });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "스팀 인기 차트를 불러오지 못했습니다.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
