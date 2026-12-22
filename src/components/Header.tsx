"use client";

import {
  BookOpen,
  Download,
  RefreshCw,
  Search,
  X,
} from "lucide-react";

interface HeaderProps {
  updatedAt: number | null;
  isFromCache: boolean;
  isDemo: boolean;
  isLoading: boolean;
  progress: { current: number; total: number; label: string } | null;
  customAliasCount: number;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  filteredCount: number;
  totalCount: number;
  onRefresh: () => void;
  onOpenAliasModal: () => void;
  onDownloadCsv: () => void;
}

function formatUpdatedAt(ts: number | null): string {
  if (!ts) return "조회 전";
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${mm}.${dd} ${hh}:${min}`;
}

export function Header({
  updatedAt,
  isFromCache,
  isDemo,
  isLoading,
  progress,
  customAliasCount,
  searchQuery,
  onSearchQueryChange,
  filteredCount,
  totalCount,
  onRefresh,
  onOpenAliasModal,
  onDownloadCsv,
}: HeaderProps) {
  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : 0;

  return (
    <header className="sticky top-0 z-30 border-b border-[#EAE2DA] bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Left: Brand + Fixed Top 100 Badge */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#2D5270] text-white shadow-soft">
            <svg
              viewBox="0 0 64 64"
              fill="none"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path
                d="M10.4 35.8L22.2 40.7C23.5 43.3 26.2 45 29.3 45C33.6 45 37.1 41.6 37.2 37.3L45.1 31.6C49.6 31.5 53.2 27.8 53.2 23.2C53.2 18.6 49.4 14.8 44.8 14.8C40.2 14.8 36.4 18.6 36.4 23.2V23.4L30.8 31.5C30.3 31.4 29.8 31.3 29.3 31.3C27.9 31.3 26.6 31.7 25.5 32.4L11.2 26.5C10.4 29.4 10.1 32.6 10.4 35.8Z"
                fill="currentColor"
              />
              <circle cx="44.8" cy="23.2" r="4.6" fill="#2D5270" />
              <circle cx="44.8" cy="23.2" r="2.7" fill="currentColor" />
              <circle cx="29.3" cy="38.2" r="4.2" fill="#2D5270" />
              <circle cx="29.3" cy="38.2" r="2.4" fill="currentColor" />
            </svg>
          </div>
          <h1 className="text-[16px] font-bold tracking-tight text-[#2C2825] leading-tight whitespace-nowrap">
            Steam Keyword Radar
          </h1>

          <span className="hidden h-4 w-px bg-[#E3DAD1] sm:inline-block" />

          <span className="hidden rounded-full bg-[#5A8165] px-2.5 py-0.5 text-[11.5px] font-semibold text-white shadow-soft tabular-nums sm:inline-flex">
            Top 100
          </span>

          <div className="hidden items-center gap-1.5 text-[11.5px] text-[#948A80] xl:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-[#6A9274]" />
            <span className="tabular-nums">{formatUpdatedAt(updatedAt)}</span>
            {isDemo && (
              <span className="rounded-full bg-[#FDF4DC] px-2 py-0.5 text-[10.5px] font-medium text-[#9A741B]">
                데모
              </span>
            )}
            {!isDemo && isFromCache && (
              <span className="rounded-full bg-[#F3EEE8] px-2 py-0.5 text-[10.5px] text-[#7D7369]">
                캐시
              </span>
            )}
          </div>
        </div>

        {/* Center: Game Name Search Input */}
        <div className="order-3 flex w-full items-center justify-center md:order-2 md:w-auto md:flex-1 md:px-4">
          <div className="relative w-full max-w-[360px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A0968C]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="게임명 검색 (한글 · 영문)..."
              className="w-full rounded-full border border-[#E5DDD5] bg-[#FAF7F4] py-1.5 pl-9 pr-16 text-[12.5px] text-[#2C2825] placeholder-[#A59B91] transition-colors focus:border-[#5A8165] focus:bg-white focus:outline-none"
            />
            <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {searchQuery && (
                <button
                  type="button"
                  aria-label="검색어 지우기"
                  onClick={() => onSearchQueryChange("")}
                  className="text-[#A0968C] hover:text-[#5B534B]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              {totalCount > 0 && (
                <span className="text-[11px] text-[#9A9086] tabular-nums">
                  {filteredCount}/{totalCount}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Action Buttons */}
        <div className="order-2 flex items-center gap-2 md:order-3">
          <button
            type="button"
            onClick={onOpenAliasModal}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5DDD5] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#575049] transition-colors hover:border-[#D3C7BB] hover:bg-[#FAF6F2]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#5A8165]" />
            <span className="hidden sm:inline">한글명 사전</span>
            {customAliasCount > 0 && (
              <span className="rounded-full bg-[#E8F3EB] px-1.5 py-0.2 text-[11px] font-semibold text-[#4A7856] tabular-nums">
                {customAliasCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onDownloadCsv}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5DDD5] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#575049] transition-colors hover:border-[#D3C7BB] hover:bg-[#FAF6F2] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-[#7C7268]" />
            <span className="hidden sm:inline">CSV</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#5E8669] px-3.5 py-1.5 text-[12.5px] font-semibold text-white shadow-soft transition-colors hover:bg-[#4F7459] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>{isLoading ? "조회 중..." : "새로고침"}</span>
          </button>
        </div>
      </div>

      {/* Live batch progress bar */}
      {progress && (
        <div className="border-t border-[#F0E8E0] bg-[#FCF9F6]">
          <div className="mx-auto flex max-w-[1380px] items-center gap-3 px-4 py-2 sm:px-6">
            <span className="text-[12px] font-medium text-[#5A8165] tabular-nums">
              {progress.label}
              {progress.total > 0 &&
                ` (${progress.current} / ${progress.total})`}
            </span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EAE2DA]">
              <div
                className="h-full rounded-full bg-[#5A8165] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="w-10 text-right text-[11.5px] font-semibold text-[#7A7066] tabular-nums">
              {progressPct}%
            </span>
          </div>
        </div>
      )}
    </header>
  );
}
