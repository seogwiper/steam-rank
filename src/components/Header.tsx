"use client";

import {
  BookOpen,
  Download,
  Gamepad2,
  RefreshCw,
} from "lucide-react";
import type { TopLimit } from "@/lib/types";

interface HeaderProps {
  limit: TopLimit;
  onLimitChange: (limit: TopLimit) => void;
  updatedAt: number | null;
  isFromCache: boolean;
  isDemo: boolean;
  isLoading: boolean;
  progress: { current: number; total: number; label: string } | null;
  customAliasCount: number;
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

const LIMITS: TopLimit[] = [30, 50, 100];

export function Header({
  limit,
  onLimitChange,
  updatedAt,
  isFromCache,
  isDemo,
  isLoading,
  progress,
  customAliasCount,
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
        {/* Left: Brand + Range Pills */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#5A8165] text-white shadow-soft">
              <Gamepad2 className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-[16px] font-bold tracking-tight text-[#2C2825] leading-tight">
                Steam Keyword Radar
              </h1>
            </div>
          </div>

          <span className="hidden h-4 w-px bg-[#E3DAD1] sm:inline-block" />

          {/* Range selector pills matching reference top bar */}
          <div className="flex items-center gap-1.5" role="tablist" aria-label="조회 범위 선택">
            {LIMITS.map((item) => {
              const active = limit === item;
              return (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={isLoading}
                  onClick={() => onLimitChange(item)}
                  className={`rounded-full px-3 py-1 text-[12.5px] font-medium transition-all tabular-nums ${
                    active
                      ? "bg-[#5A8165] text-white shadow-soft"
                      : "border border-[#E6DED6] bg-[#FAF7F4] text-[#6A6158] hover:border-[#D4C8BC] hover:bg-white"
                  } disabled:opacity-60`}
                >
                  Top {item}
                </button>
              );
            })}
          </div>

          {/* Last updated badge */}
          <div className="hidden items-center gap-1.5 text-[12px] text-[#948A80] md:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-[#6A9274]" />
            <span className="tabular-nums">갱신 {formatUpdatedAt(updatedAt)}</span>
            {isDemo && (
              <span className="rounded-full bg-[#FDF4DC] px-2 py-0.5 text-[11px] font-medium text-[#9A741B]">
                데모 모드
              </span>
            )}
            {!isDemo && isFromCache && (
              <span className="rounded-full bg-[#F3EEE8] px-2 py-0.5 text-[11px] text-[#7D7369]">
                캐시
              </span>
            )}
          </div>
        </div>

        {/* Right: Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenAliasModal}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5DDD5] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#575049] transition-colors hover:border-[#D3C7BB] hover:bg-[#FAF6F2]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#5A8165]" />
            <span>한글명 사전</span>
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
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5DDD5] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#575049] transition-colors hover:border-[#D3C7BB] hover:bg-[#FAF6F2] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-[#7C7268]" />
            <span className="hidden sm:inline">CSV 다운로드</span>
            <span className="sm:hidden">CSV</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#5E8669] px-4 py-1.5 text-[12.5px] font-semibold text-white shadow-soft transition-colors hover:bg-[#4F7459] disabled:opacity-60"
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
              {progress.label} ({progress.current} / {progress.total})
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
