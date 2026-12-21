"use client";

import { formatNumber, getRankDelta } from "@/lib/keyword-utils";
import type { GameDashboardRow } from "@/lib/types";

interface SummaryCardsProps {
  rows: GameDashboardRow[];
}

export function SummaryCards({ rows }: SummaryCardsProps) {
  // 1. 검색량 1위 게임
  const topVolumeGame = rows.reduce<GameDashboardRow | null>(
    (best, row) => (!best || row.combinedTotal > best.combinedTotal ? row : best),
    null
  );

  // 2. 신규 진입(NEW) 또는 순위 급상승 게임 중 검색량 1위
  const risingCandidates = rows.filter((row) => {
    const delta = getRankDelta(row.rank, row.lastWeekRank);
    return delta.type === "new" || delta.type === "up";
  });
  const topRisingGame = risingCandidates.reduce<GameDashboardRow | null>(
    (best, row) => (!best || row.combinedTotal > best.combinedTotal ? row : best),
    null
  );
  const topRisingDelta = topRisingGame
    ? getRankDelta(topRisingGame.rank, topRisingGame.lastWeekRank)
    : null;

  // 3. 할인 중 검색량 TOP
  const discountedGames = rows.filter((row) => row.discountPercent > 0);
  const topDiscountGame = discountedGames.reduce<GameDashboardRow | null>(
    (best, row) => (!best || row.combinedTotal > best.combinedTotal ? row : best),
    null
  );

  // 4. 전체 검색량 & 플랫폼 비중
  const totalPc = rows.reduce((sum, r) => sum + r.combinedPc, 0);
  const totalMobile = rows.reduce((sum, r) => sum + r.combinedMobile, 0);
  const grandTotal = totalPc + totalMobile;
  const pcPct = grandTotal > 0 ? Math.round((totalPc / grandTotal) * 100) : 0;
  const mobilePct = grandTotal > 0 ? 100 - pcPct : 0;

  return (
    <section
      aria-label="핵심 요약 지표"
      className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
    >
      {/* Card 1: Warm Cream */}
      <div className="rounded-2xl border border-[#EAE1D7] bg-[#F5EFE7] px-5 py-4 transition-shadow hover:shadow-card">
        <p className="text-[12px] font-medium text-[#7F756B]">검색량 1위 게임</p>
        <p className="mt-1.5 text-[24px] font-bold tracking-tight text-[#2C2825] tabular-nums">
          {topVolumeGame ? formatNumber(topVolumeGame.combinedTotal) : "-"}
          <span className="ml-1 text-[13px] font-medium text-[#8B8177]">회/월</span>
        </p>
        <p className="mt-1 truncate text-[12px] text-[#7D746B]">
          {topVolumeGame
            ? `${topVolumeGame.keywordKo} · 스팀 #${topVolumeGame.rank}`
            : "데이터를 불러오는 중..."}
        </p>
      </div>

      {/* Card 2: Warm Alabaster */}
      <div className="rounded-2xl border border-[#E9E2DA] bg-[#F4F0EB] px-5 py-4 transition-shadow hover:shadow-card">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[12px] font-medium text-[#7F756B]">신규 · 급상승 TOP</p>
          {topRisingDelta && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                topRisingDelta.type === "new"
                  ? "bg-[#E7F0FA] text-[#4A739C]"
                  : "bg-[#E6F2E9] text-[#4A7856]"
              }`}
            >
              {topRisingDelta.type === "new" ? "NEW" : `▲ ${topRisingDelta.diff}`}
            </span>
          )}
        </div>
        <p className="mt-1.5 text-[24px] font-bold tracking-tight text-[#2C2825] tabular-nums">
          {topRisingGame ? formatNumber(topRisingGame.combinedTotal) : "-"}
          <span className="ml-1 text-[13px] font-medium text-[#8B8177]">회/월</span>
        </p>
        <p className="mt-1 truncate text-[12px] text-[#7D746B]">
          {topRisingGame
            ? `${topRisingGame.keywordKo} · 스팀 #${topRisingGame.rank}`
            : "신규/상승 게임 없음"}
        </p>
      </div>

      {/* Card 3: Soft Sage Mint (matches green card in reference) */}
      <div className="rounded-2xl border border-[#D7E6D9] bg-[#EBF3EC] px-5 py-4 transition-shadow hover:shadow-card">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[12px] font-medium text-[#57775E]">할인 중 검색량 TOP</p>
          {topDiscountGame && (
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-[#477553] tabular-nums">
              -{topDiscountGame.discountPercent}%
            </span>
          )}
        </div>
        <p className="mt-1.5 text-[24px] font-bold tracking-tight text-[#477553] tabular-nums">
          {topDiscountGame ? formatNumber(topDiscountGame.combinedTotal) : "-"}
          <span className="ml-1 text-[13px] font-medium text-[#6C8E74]">회/월</span>
        </p>
        <p className="mt-1 truncate text-[12px] text-[#5F8067]">
          {topDiscountGame
            ? `${topDiscountGame.keywordKo} · ${topDiscountGame.formattedPrice} (총 ${discountedGames.length}개 할인)`
            : "현재 할인 중인 게임 없음"}
        </p>
      </div>

      {/* Card 4: Soft Blush Coral (matches coral card in reference) */}
      <div className="rounded-2xl border border-[#F0D9D4] bg-[#F9ECE9] px-5 py-4 transition-shadow hover:shadow-card">
        <p className="text-[12px] font-medium text-[#9F655B]">전체 검색량 · 플랫폼 비중</p>
        <p className="mt-1.5 text-[24px] font-bold tracking-tight text-[#C25D4E] tabular-nums">
          {grandTotal > 0 ? formatNumber(grandTotal) : "-"}
        </p>
        <div className="mt-1.5 flex items-center gap-2 text-[11.5px] text-[#A26D64] tabular-nums">
          <span>PC {pcPct}%</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EED6D0]">
            <div
              className="h-full rounded-full bg-[#C86455]"
              style={{ width: `${pcPct}%` }}
            />
          </div>
          <span>모바일 {mobilePct}%</span>
        </div>
      </div>
    </section>
  );
}
