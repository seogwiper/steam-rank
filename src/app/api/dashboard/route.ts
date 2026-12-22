import { waitUntil } from "@vercel/functions";
import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/api-guard";
import {
  canRebuild,
  isCoolingDown,
  isStale,
  readSnapshot,
  rebuildSnapshot,
} from "@/lib/server/dashboard";
import { MissingNaverKeysError } from "@/lib/server/naver";

export const dynamic = "force-dynamic";
export const preferredRegion = "icn1";
export const maxDuration = 60;

const MAX_REBUILDS_PER_MINUTE = 6;

/**
 * 저장된 공용 결과를 반환합니다. 오전 10시(KST) 이후
 * 만든 결과가 아니면 그대로 보여주면서 뒤에서 갱신합니다.
 * 매일 오전 10시대에 실행되는 Vercel Cron도 이 경로를 호출합니다.
 */
export async function GET() {
  const snapshot = await readSnapshot();
  if (!snapshot) {
    return NextResponse.json({ code: "NO_SNAPSHOT" }, { status: 404 });
  }
  const refreshing = isStale(snapshot) && !isCoolingDown();
  if (refreshing) {
    waitUntil(
      rebuildSnapshot(snapshot.updatedAt).catch((err) =>
        console.error("[dashboard] background refresh failed", err)
      )
    );
  }
  return NextResponse.json({ ...snapshot, refreshing });
}

/** 결과가 없거나 새로고침을 눌렀을 때 새로 만듭니다. */
export async function POST(request: NextRequest) {
  const blocked = await guardApiRequest(
    request,
    "dashboard",
    MAX_REBUILDS_PER_MINUTE
  );
  if (blocked) return blocked;

  try {
    const current = await readSnapshot(true);
    if (current && !canRebuild(current)) {
      return NextResponse.json({ ...current, refreshing: false, reused: true });
    }
    const snapshot = await rebuildSnapshot(current?.updatedAt);
    return NextResponse.json({ ...snapshot, refreshing: false });
  } catch (err) {
    const missingKeys = err instanceof MissingNaverKeysError;
    return NextResponse.json(
      {
        ...(missingKeys && { code: "MISSING_API_KEYS" }),
        error:
          err instanceof Error ? err.message : "검색량을 조회하지 못했습니다.",
      },
      { status: missingKeys ? 503 : 502 }
    );
  }
}
