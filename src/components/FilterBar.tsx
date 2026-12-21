"use client";

import { Columns2, LayoutList, Search, SlidersHorizontal, X } from "lucide-react";
import type {
  SortKey,
  TableColumnMode,
  VolumeTierFilter,
} from "@/lib/types";

interface FilterBarProps {
  sortKey: SortKey;
  onSortChange: (key: SortKey) => void;
  onlyDiscount: boolean;
  onToggleDiscount: () => void;
  onlyNew: boolean;
  onToggleNew: () => void;
  excludeFree: boolean;
  onToggleExcludeFree: () => void;
  volumeTier: VolumeTierFilter;
  onVolumeTierChange: (tier: VolumeTierFilter) => void;
  columnMode: TableColumnMode;
  onColumnModeChange: (mode: TableColumnMode) => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  filteredCount: number;
  totalCount: number;
}

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "totalVolume", label: "합산 검색량순" },
  { value: "steamRank", label: "스팀 순위순" },
  { value: "pcVolume", label: "PC 검색량순" },
  { value: "mobileVolume", label: "모바일 검색량순" },
  { value: "discountPercent", label: "할인율 높은순" },
];

const TIER_OPTIONS: { value: VolumeTierFilter; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "10000+", label: "10,000+" },
  { value: "5000-9999", label: "5,000~9,999" },
  { value: "1000-4999", label: "1,000~4,999" },
  { value: "under1000", label: "1,000 미만" },
];

export function FilterBar({
  sortKey,
  onSortChange,
  onlyDiscount,
  onToggleDiscount,
  onlyNew,
  onToggleNew,
  excludeFree,
  onToggleExcludeFree,
  volumeTier,
  onVolumeTierChange,
  columnMode,
  onColumnModeChange,
  searchQuery,
  onSearchQueryChange,
  filteredCount,
  totalCount,
}: FilterBarProps) {
  return (
    <section
      aria-label="필터 및 정렬 컨트롤"
      className="flex flex-col gap-3 rounded-2xl border border-[#EAE2DA] bg-white/85 px-4 py-3.5 shadow-soft backdrop-blur-sm"
    >
      {/* Row 1: Quick Toggles + Sort + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Quick filter toggles matching reference pill style */}
          <button
            type="button"
            onClick={onToggleDiscount}
            className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-all ${
              onlyDiscount
                ? "bg-[#5A8165] text-white shadow-soft"
                : "border border-[#E6DED6] bg-[#FAF7F4] text-[#665D54] hover:border-[#D5C9BD] hover:bg-white"
            }`}
          >
            할인 중만
          </button>

          <button
            type="button"
            onClick={onToggleNew}
            className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-all ${
              onlyNew
                ? "bg-[#5A8165] text-white shadow-soft"
                : "border border-[#E6DED6] bg-[#FAF7F4] text-[#665D54] hover:border-[#D5C9BD] hover:bg-white"
            }`}
          >
            신규 진입(NEW)만
          </button>

          <button
            type="button"
            onClick={onToggleExcludeFree}
            className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-all ${
              excludeFree
                ? "bg-[#5A8165] text-white shadow-soft"
                : "border border-[#E6DED6] bg-[#FAF7F4] text-[#665D54] hover:border-[#D5C9BD] hover:bg-white"
            }`}
          >
            무료 게임 제외
          </button>

          <span className="mx-1 hidden h-4 w-px bg-[#E5DDD4] sm:inline-block" />

          {/* Sort select */}
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DED6] bg-white px-3 py-1.5 text-[12.5px] text-[#5B534B]">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#8A8076]" />
            <select
              aria-label="정렬 기준"
              value={sortKey}
              onChange={(e) => onSortChange(e.target.value as SortKey)}
              className="bg-transparent font-medium text-[#2C2825] outline-none cursor-pointer"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Right: View mode toggle + Search input */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Compact Steam style vs Split 한/영 style */}
          <div
            className="inline-flex rounded-full border border-[#E6DED6] bg-[#F7F3EE] p-0.5 text-[12px]"
            role="group"
            aria-label="테이블 보기 모드"
          >
            <button
              type="button"
              onClick={() => onColumnModeChange("compact")}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-all ${
                columnMode === "compact"
                  ? "bg-white text-[#2C2825] shadow-soft"
                  : "text-[#80766C] hover:text-[#4E4842]"
              }`}
              title="스팀 차트 + 합산 검색량 컴팩트 보기"
            >
              <LayoutList className="h-3.5 w-3.5" />
              <span>컴팩트</span>
            </button>
            <button
              type="button"
              onClick={() => onColumnModeChange("split")}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-all ${
                columnMode === "split"
                  ? "bg-white text-[#2C2825] shadow-soft"
                  : "text-[#80766C] hover:text-[#4E4842]"
              }`}
              title="한글명 · 영문명 · 합산 검색량 분리 보기"
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>한/영 분리</span>
            </button>
          </div>

          {/* Search input matching reference rounded search bar */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A0968C]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="게임명 또는 키워드 검색..."
              className="w-[210px] rounded-full border border-[#E5DDD5] bg-white py-1.5 pl-8 pr-8 text-[12.5px] text-[#2C2825] placeholder-[#A59B91] transition-colors focus:border-[#5A8165] focus:outline-none sm:w-[240px]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="검색어 지우기"
                onClick={() => onSearchQueryChange("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A0968C] hover:text-[#5B534B]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Volume Tier Pills + Count */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F2ECE5] pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[12px] font-medium text-[#8C8278]">
            검색량 티어
          </span>
          {TIER_OPTIONS.map((tier) => {
            const active = volumeTier === tier.value;
            return (
              <button
                key={tier.value}
                type="button"
                onClick={() => onVolumeTierChange(tier.value)}
                className={`rounded-full px-2.5 py-1 text-[12px] font-medium transition-all tabular-nums ${
                  active
                    ? "bg-[#2C2825] text-white"
                    : "bg-[#F6F1EB] text-[#6F665D] hover:bg-[#EDE6DE]"
                }`}
              >
                {tier.label}
              </button>
            );
          })}
        </div>

        <p className="text-[12px] text-[#8E847A] tabular-nums">
          표시 중 <strong className="font-semibold text-[#4B453F]">{filteredCount}</strong> / {totalCount}개 게임
        </p>
      </div>
    </section>
  );
}
