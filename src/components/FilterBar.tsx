"use client";

import { Search, X } from "lucide-react";
import type { SortKey } from "@/lib/types";

interface FilterBarProps {
  sortKey: SortKey;
  onSortChange: (key: SortKey) => void;
  onlyDiscount: boolean;
  onToggleDiscount: () => void;
  onlyNew: boolean;
  onToggleNew: () => void;
  excludeFree: boolean;
  onToggleExcludeFree: () => void;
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

export function FilterBar({
  sortKey,
  onSortChange,
  onlyDiscount,
  onToggleDiscount,
  onlyNew,
  onToggleNew,
  excludeFree,
  onToggleExcludeFree,
  searchQuery,
  onSearchQueryChange,
  filteredCount,
  totalCount,
}: FilterBarProps) {
  return (
    <section
      aria-label="필터 및 정렬 컨트롤"
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#EAE2DA] bg-white/85 px-4 py-3 shadow-soft backdrop-blur-sm"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[12px] font-medium text-[#8C8278]">
          정렬
        </span>
        {SORT_OPTIONS.map((opt) => {
          const active = sortKey === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onSortChange(opt.value)}
              className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-all ${
                active
                  ? "bg-[#5A8165] text-white shadow-soft"
                  : "border border-[#E6DED6] bg-[#FAF7F4] text-[#665D54] hover:border-[#D5C9BD] hover:bg-white"
              }`}
            >
              {opt.label}
            </button>
          );
        })}

        <span className="mx-1 hidden h-4 w-px bg-[#E5DDD4] sm:inline-block" />

        {/* Quick filter toggles */}
        <button
          type="button"
          onClick={onToggleDiscount}
          className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-all ${
            onlyDiscount
              ? "bg-[#2C2825] text-white shadow-soft"
              : "border border-[#E6DED6] bg-white text-[#665D54] hover:border-[#D5C9BD] hover:bg-[#FAF7F4]"
          }`}
        >
          할인 중만
        </button>

        <button
          type="button"
          onClick={onToggleNew}
          className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-all ${
            onlyNew
              ? "bg-[#2C2825] text-white shadow-soft"
              : "border border-[#E6DED6] bg-white text-[#665D54] hover:border-[#D5C9BD] hover:bg-[#FAF7F4]"
          }`}
        >
          신규 진입(NEW)만
        </button>

        <button
          type="button"
          onClick={onToggleExcludeFree}
          className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-all ${
            excludeFree
              ? "bg-[#2C2825] text-white shadow-soft"
              : "border border-[#E6DED6] bg-white text-[#665D54] hover:border-[#D5C9BD] hover:bg-[#FAF7F4]"
          }`}
        >
          무료 게임 제외
        </button>
      </div>

      {/* Right: Count + Search input */}
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-[12px] text-[#8E847A] tabular-nums">
          <strong className="font-semibold text-[#4B453F]">{filteredCount}</strong> / {totalCount}개
        </span>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A0968C]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="게임명 또는 키워드 검색..."
            className="w-[200px] rounded-full border border-[#E5DDD5] bg-white py-1.5 pl-8 pr-8 text-[12.5px] text-[#2C2825] placeholder-[#A59B91] transition-colors focus:border-[#5A8165] focus:outline-none sm:w-[225px]"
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
    </section>
  );
}
