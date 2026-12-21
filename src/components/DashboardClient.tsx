"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Sparkles } from "lucide-react";
import { AliasModal } from "./AliasModal";
import { FilterBar } from "./FilterBar";
import { Header } from "./Header";
import { RankingTable } from "./RankingTable";
import { SummaryCards } from "./SummaryCards";
import { buildDemoRows } from "@/lib/demo-data";
import {
  buildCsvContent,
  buildInitialRow,
  computeCombinedRow,
  formatNumber,
  getRankDelta,
  matchesVolumeTier,
  resolveGameKeywords,
} from "@/lib/keyword-utils";
import {
  loadCachedDashboard,
  loadCustomAliases,
  saveCachedDashboard,
  saveCustomAliases,
} from "@/lib/storage";
import type {
  CustomAliasMap,
  GameDashboardRow,
  KeywordVolume,
  NaverKeywordApiItem,
  SortKey,
  SteamGame,
  TableColumnMode,
  TopLimit,
  VolumeTierFilter,
} from "@/lib/types";

const NAVER_CLIENT_CHUNK_SIZE = 5;

function applyVolumeItem(
  base: KeywordVolume,
  item?: NaverKeywordApiItem
): KeywordVolume {
  if (!item) {
    return {
      ...base,
      pc: 0,
      mobile: 0,
      total: 0,
      pcDisplay: "< 10",
      mobileDisplay: "< 10",
      totalDisplay: "< 10",
      isUnderTen: true,
      status: "done",
    };
  }
  return {
    ...base,
    pc: item.pc,
    mobile: item.mobile,
    total: item.total,
    pcDisplay: item.pcDisplay,
    mobileDisplay: item.mobileDisplay,
    totalDisplay: item.isUnderTen ? "< 10" : formatNumber(item.total),
    isUnderTen: item.isUnderTen,
    status: "done",
  };
}

export function DashboardClient() {
  const [limit, setLimit] = useState<TopLimit>(30);
  const [rows, setRows] = useState<GameDashboardRow[]>([]);
  const [customAliases, setCustomAliases] = useState<CustomAliasMap>({});
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [isFromCache, setIsFromCache] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
    label: string;
  } | null>(null);
  const [errorBanner, setErrorBanner] = useState<{
    type: "missing_keys" | "error";
    message: string;
  } | null>(null);

  // Filters & sorting
  const [sortKey, setSortKey] = useState<SortKey>("totalVolume");
  const [onlyDiscount, setOnlyDiscount] = useState(false);
  const [onlyNew, setOnlyNew] = useState(false);
  const [excludeFree, setExcludeFree] = useState(false);
  const [volumeTier, setVolumeTier] = useState<VolumeTierFilter>("all");
  const [columnMode, setColumnMode] = useState<TableColumnMode>("compact");
  const [searchQuery, setSearchQuery] = useState("");

  // Selection, modal, inline refresh, toast
  const [selectedAppIds, setSelectedAppIds] = useState<Set<number>>(new Set());
  const [isAliasModalOpen, setIsAliasModalOpen] = useState(false);
  const [refreshingAppId, setRefreshingAppId] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRequestIdRef = useRef(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const fetchLiveDashboard = useCallback(
    async (targetLimit: TopLimit, aliases: CustomAliasMap) => {
      const requestId = ++activeRequestIdRef.current;
      setIsLoading(true);
      setIsFromCache(false);
      setIsDemo(false);
      setErrorBanner(null);
      setSelectedAppIds(new Set());
      setProgress({
        current: 0,
        total: targetLimit,
        label: "스팀 KR 인기 게임 불러오는 중...",
      });

      try {
        const steamRes = await fetch(`/api/steam-top?limit=${targetLimit}`, {
          cache: "no-store",
        });
        const steamJson = (await steamRes.json()) as {
          games?: SteamGame[];
          error?: string;
        };

        if (!steamRes.ok || !steamJson.games) {
          throw new Error(
            steamJson.error || "스팀 인기 차트를 불러오지 못했습니다."
          );
        }

        if (activeRequestIdRef.current !== requestId) return;

        const initialRows = steamJson.games.map((g) => ({
          ...buildInitialRow(g, aliases),
          volumeKo: {
            ...buildInitialRow(g, aliases).volumeKo,
            status: "loading" as const,
          },
          volumeEn: {
            ...buildInitialRow(g, aliases).volumeEn,
            status: "loading" as const,
          },
        }));

        setRows(initialRows);

        // Deduplicate query keys across all games (skipping queryKeyEn if identical)
        const uniqueQueryKeys: string[] = [];
        const seen = new Set<string>();
        for (const r of initialRows) {
          if (r.queryKeyKo && !seen.has(r.queryKeyKo)) {
            seen.add(r.queryKeyKo);
            uniqueQueryKeys.push(r.queryKeyKo);
          }
          if (!r.isSameKeyword && r.queryKeyEn && !seen.has(r.queryKeyEn)) {
            seen.add(r.queryKeyEn);
            uniqueQueryKeys.push(r.queryKeyEn);
          }
        }

        const volumeMap: Record<string, NaverKeywordApiItem> = {};
        let missingApiKeys = false;

        setProgress({
          current: 0,
          total: initialRows.length,
          label: "네이버 검색량 조회 중...",
        });

        for (let i = 0; i < uniqueQueryKeys.length; i += NAVER_CLIENT_CHUNK_SIZE) {
          if (activeRequestIdRef.current !== requestId) return;

          const chunk = uniqueQueryKeys.slice(i, i + NAVER_CLIENT_CHUNK_SIZE);
          const naverRes = await fetch("/api/naver-keywords", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ keywords: chunk }),
          });

          const naverJson = (await naverRes.json()) as {
            results?: Record<string, NaverKeywordApiItem>;
            code?: string;
            error?: string;
          };

          if (naverJson.code === "MISSING_API_KEYS") {
            missingApiKeys = true;
            setErrorBanner({
              type: "missing_keys",
              message:
                "네이버 검색광고 API 키(.env.local 또는 Vercel 환경 변수)가 아직 설정되지 않았습니다. 스팀 차트만 먼저 표시하며, 원하시면 데모 데이터로 전체 UI를 체험해 볼 수 있습니다.",
            });
            break;
          }

          if (!naverRes.ok) {
            throw new Error(
              naverJson.error || "네이버 검색량 조회에 실패했습니다."
            );
          }

          if (naverJson.results) {
            Object.assign(volumeMap, naverJson.results);
          }

          const completedGames = Math.min(
            initialRows.length,
            Math.round(
              ((i + chunk.length) / Math.max(1, uniqueQueryKeys.length)) *
                initialRows.length
            )
          );
          setProgress({
            current: completedGames,
            total: initialRows.length,
            label: "네이버 검색량 조회 중...",
          });

          // Incrementally paint rows as batches arrive
          setRows((prev) =>
            prev.map((row) => {
              const koItem = volumeMap[row.queryKeyKo];
              const enItem = row.isSameKeyword
                ? koItem
                : volumeMap[row.queryKeyEn];
              if (!koItem && !enItem) return row;
              return computeCombinedRow({
                ...row,
                volumeKo: koItem ? applyVolumeItem(row.volumeKo, koItem) : row.volumeKo,
                volumeEn: enItem ? applyVolumeItem(row.volumeEn, enItem) : row.volumeEn,
              });
            })
          );
        }

        if (activeRequestIdRef.current !== requestId) return;

        const finalRows = initialRows.map((row) => {
          if (missingApiKeys) {
            return {
              ...row,
              volumeKo: { ...row.volumeKo, status: "idle" as const },
              volumeEn: { ...row.volumeEn, status: "idle" as const },
            };
          }
          const koItem = volumeMap[row.queryKeyKo];
          const enItem = row.isSameKeyword ? koItem : volumeMap[row.queryKeyEn];
          return computeCombinedRow({
            ...row,
            volumeKo: applyVolumeItem(row.volumeKo, koItem),
            volumeEn: applyVolumeItem(row.volumeEn, enItem),
          });
        });

        const now = Date.now();
        setRows(finalRows);
        setUpdatedAt(now);

        if (!missingApiKeys) {
          saveCachedDashboard({
            limit: targetLimit,
            updatedAt: now,
            rows: finalRows,
            isDemo: false,
          });
        }
      } catch (err) {
        if (activeRequestIdRef.current !== requestId) return;
        const message =
          err instanceof Error
            ? err.message
            : "데이터를 불러오는 중 문제가 발생했습니다.";
        setErrorBanner({ type: "error", message });
      } finally {
        if (activeRequestIdRef.current === requestId) {
          setIsLoading(false);
          setProgress(null);
        }
      }
    },
    []
  );

  // Initial mount: hydrate aliases and check 6-hour localStorage cache
  useEffect(() => {
    const storedAliases = loadCustomAliases();
    setCustomAliases(storedAliases);

    const cached = loadCachedDashboard(30);
    if (cached && cached.rows.length > 0) {
      setRows(cached.rows);
      setUpdatedAt(cached.updatedAt);
      setIsFromCache(true);
      setIsDemo(Boolean(cached.isDemo));
    } else {
      void fetchLiveDashboard(30, storedAliases);
    }
  }, [fetchLiveDashboard]);

  const handleLimitChange = (nextLimit: TopLimit) => {
    if (nextLimit === limit) return;
    setLimit(nextLimit);
    const cached = loadCachedDashboard(nextLimit);
    if (cached && cached.rows.length > 0) {
      setRows(cached.rows);
      setUpdatedAt(cached.updatedAt);
      setIsFromCache(true);
      setIsDemo(Boolean(cached.isDemo));
      setErrorBanner(null);
      setSelectedAppIds(new Set());
    } else {
      void fetchLiveDashboard(nextLimit, customAliases);
    }
  };

  const handleRefresh = () => {
    void fetchLiveDashboard(limit, customAliases);
  };

  const handleLoadDemo = () => {
    const demoRows = buildDemoRows(customAliases);
    const now = Date.now();
    setRows(demoRows);
    setUpdatedAt(now);
    setIsDemo(true);
    setIsFromCache(false);
    setErrorBanner(null);
    setSelectedAppIds(new Set());
    showToast("데모 데이터를 불러왔어요. 모든 필터·정렬·수정을 체험할 수 있어요.");
  };

  // Inline keyword edit + single-row instant Naver re-fetch
  const handleSaveInlineKeyword = async (
    appid: number,
    keywordKo: string,
    keywordEn: string
  ) => {
    const targetRow = rows.find((r) => r.appid === appid);
    if (!targetRow) return;

    const nextAliases: CustomAliasMap = {
      ...customAliases,
      [appid]: {
        keywordKo: keywordKo || targetRow.keywordKo,
        keywordEn: keywordEn || targetRow.keywordEn,
        updatedAt: Date.now(),
      },
    };
    setCustomAliases(nextAliases);
    saveCustomAliases(nextAliases);

    const resolved = resolveGameKeywords(targetRow, nextAliases);

    // If demo mode, update locally without hitting live Naver endpoint
    if (isDemo) {
      const updatedRows = rows.map((r) =>
        r.appid === appid
          ? computeCombinedRow({
              ...r,
              ...resolved,
              volumeKo: { ...r.volumeKo, keyword: resolved.keywordKo, queryKey: resolved.queryKeyKo },
              volumeEn: { ...r.volumeEn, keyword: resolved.keywordEn, queryKey: resolved.queryKeyEn },
            })
          : r
      );
      setRows(updatedRows);
      showToast(`'${resolved.keywordKo}' 키워드를 저장했어요 (데모 모드).`);
      return;
    }

    setRefreshingAppId(appid);
    try {
      const keysToFetch = resolved.isSameKeyword
        ? [resolved.queryKeyKo]
        : [resolved.queryKeyKo, resolved.queryKeyEn];

      const res = await fetch("/api/naver-keywords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keywords: keysToFetch }),
      });
      const json = (await res.json()) as {
        results?: Record<string, NaverKeywordApiItem>;
        error?: string;
      };

      if (!res.ok || !json.results) {
        throw new Error(json.error || "단건 재조회에 실패했습니다.");
      }

      const koItem = json.results[resolved.queryKeyKo];
      const enItem = resolved.isSameKeyword
        ? koItem
        : json.results[resolved.queryKeyEn];

      const updatedRows = rows.map((r) => {
        if (r.appid !== appid) return r;
        return computeCombinedRow({
          ...r,
          ...resolved,
          volumeKo: applyVolumeItem(
            { ...r.volumeKo, keyword: resolved.keywordKo, queryKey: resolved.queryKeyKo },
            koItem
          ),
          volumeEn: applyVolumeItem(
            { ...r.volumeEn, keyword: resolved.keywordEn, queryKey: resolved.queryKeyEn },
            enItem
          ),
        });
      });

      setRows(updatedRows);
      if (updatedAt) {
        saveCachedDashboard({
          limit,
          updatedAt,
          rows: updatedRows,
          isDemo: false,
        });
      }
      showToast(`'${resolved.keywordKo}' 검색량을 최신화했어요.`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "키워드 재조회 중 오류가 발생했습니다.";
      showToast(msg);
    } finally {
      setRefreshingAppId(null);
    }
  };

  const handleSaveModalAlias = (
    appid: number,
    keywordKo: string,
    keywordEn?: string
  ) => {
    const nextAliases: CustomAliasMap = {
      ...customAliases,
      [appid]: {
        keywordKo,
        keywordEn,
        updatedAt: Date.now(),
      },
    };
    setCustomAliases(nextAliases);
    saveCustomAliases(nextAliases);

    // If this appid is currently in the table, re-query it right away
    const exists = rows.some((r) => r.appid === appid);
    if (exists) {
      void handleSaveInlineKeyword(appid, keywordKo, keywordEn ?? "");
    } else {
      showToast(`AppID ${appid} 커스텀 한글명을 저장했어요.`);
    }
  };

  const handleDeleteModalAlias = (appid: number) => {
    const nextAliases = { ...customAliases };
    delete nextAliases[appid];
    setCustomAliases(nextAliases);
    saveCustomAliases(nextAliases);
    showToast("커스텀 매핑을 삭제했어요. 새로고침 시 기본 사전이 적용됩니다.");
  };

  // Filtered & sorted rows
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = rows.filter((row) => {
      if (onlyDiscount && row.discountPercent <= 0) return false;
      if (onlyNew && getRankDelta(row.rank, row.lastWeekRank).type !== "new") {
        return false;
      }
      if (excludeFree && row.isFree) return false;
      if (!matchesVolumeTier(row.combinedTotal, volumeTier)) return false;

      if (q) {
        const haystack =
          `${row.nameKo} ${row.nameEn} ${row.keywordKo} ${row.keywordEn}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case "steamRank":
          return a.rank - b.rank;
        case "pcVolume":
          return b.combinedPc - a.combinedPc || a.rank - b.rank;
        case "mobileVolume":
          return b.combinedMobile - a.combinedMobile || a.rank - b.rank;
        case "discountPercent":
          return (
            b.discountPercent - a.discountPercent ||
            b.combinedTotal - a.combinedTotal
          );
        case "totalVolume":
        default:
          return b.combinedTotal - a.combinedTotal || a.rank - b.rank;
      }
    });
  }, [
    rows,
    onlyDiscount,
    onlyNew,
    excludeFree,
    volumeTier,
    searchQuery,
    sortKey,
  ]);

  // Selection handlers
  const handleToggleSelect = (appid: number) => {
    setSelectedAppIds((prev) => {
      const next = new Set(prev);
      if (next.has(appid)) next.delete(appid);
      else next.add(appid);
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    const allSelected =
      filteredRows.length > 0 &&
      filteredRows.every((r) => selectedAppIds.has(r.appid));
    if (allSelected) {
      setSelectedAppIds(new Set());
    } else {
      setSelectedAppIds(new Set(filteredRows.map((r) => r.appid)));
    }
  };

  const triggerCsvDownload = (targetRows: GameDashboardRow[], suffix: string) => {
    if (targetRows.length === 0) {
      showToast("다운로드할 데이터가 없어요.");
      return;
    }
    const csv = buildCsvContent(targetRows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `steam-rank-${suffix}-${dateStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`${targetRows.length}개 게임 CSV를 다운로드했어요.`);
  };

  const handleCopySelectedKeywords = async () => {
    const selected = filteredRows.filter((r) => selectedAppIds.has(r.appid));
    const keywords = selected.map((r) => r.keywordKo).filter(Boolean);
    if (keywords.length === 0) return;

    try {
      await navigator.clipboard.writeText(keywords.join(", "));
      showToast(`선택한 ${keywords.length}개 키워드를 클립보드에 복사했어요.`);
    } catch {
      showToast("클립보드 복사에 실패했습니다.");
    }
  };

  return (
    <div className="min-h-screen pb-16">
      <Header
        limit={limit}
        onLimitChange={handleLimitChange}
        updatedAt={updatedAt}
        isFromCache={isFromCache}
        isDemo={isDemo}
        isLoading={isLoading}
        progress={progress}
        customAliasCount={Object.keys(customAliases).length}
        onRefresh={handleRefresh}
        onOpenAliasModal={() => setIsAliasModalOpen(true)}
        onDownloadCsv={() => triggerCsvDownload(filteredRows, `top${limit}`)}
      />

      <main className="mx-auto max-w-[1380px] space-y-4 px-4 pt-5 sm:px-6">
        {/* Error / Missing API Keys Banner */}
        {errorBanner && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F0D5CE] bg-[#FDF2EF] px-4 py-3 text-[13px] text-[#8F463B]">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C25D4E]" />
              <p className="leading-relaxed">{errorBanner.message}</p>
            </div>
            <button
              type="button"
              onClick={handleLoadDemo}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#5E8669] px-3.5 py-1.5 text-[12px] font-semibold text-white shadow-soft transition-colors hover:bg-[#4F7459]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>데모 데이터로 미리보기</span>
            </button>
          </div>
        )}

        {/* 4 Summary Cards */}
        <SummaryCards rows={rows} />

        {/* Filter & Sort Controls */}
        <FilterBar
          sortKey={sortKey}
          onSortChange={setSortKey}
          onlyDiscount={onlyDiscount}
          onToggleDiscount={() => setOnlyDiscount((v) => !v)}
          onlyNew={onlyNew}
          onToggleNew={() => setOnlyNew((v) => !v)}
          excludeFree={excludeFree}
          onToggleExcludeFree={() => setExcludeFree((v) => !v)}
          volumeTier={volumeTier}
          onVolumeTierChange={setVolumeTier}
          columnMode={columnMode}
          onColumnModeChange={setColumnMode}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          filteredCount={filteredRows.length}
          totalCount={rows.length}
        />

        {/* Main Ranking Table */}
        <RankingTable
          rows={filteredRows}
          columnMode={columnMode}
          selectedAppIds={selectedAppIds}
          onToggleSelect={handleToggleSelect}
          onToggleSelectAll={handleToggleSelectAll}
          onClearSelection={() => setSelectedAppIds(new Set())}
          onCopySelectedKeywords={handleCopySelectedKeywords}
          onDownloadSelectedCsv={() =>
            triggerCsvDownload(
              filteredRows.filter((r) => selectedAppIds.has(r.appid)),
              "selected"
            )
          }
          onSaveInlineKeyword={handleSaveInlineKeyword}
          refreshingAppId={refreshingAppId}
        />

        <footer className="pt-2 text-center text-[12px] text-[#9A9086]">
          Steam Keyword Radar · 스팀 KR 인기 차트 &amp; 네이버 월간 검색량 분석 도구
        </footer>
      </main>

      {/* Custom Alias Dictionary Modal */}
      <AliasModal
        isOpen={isAliasModalOpen}
        onClose={() => setIsAliasModalOpen(false)}
        customAliases={customAliases}
        rows={rows}
        onSaveAlias={handleSaveModalAlias}
        onDeleteAlias={handleDeleteModalAlias}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed right-5 top-16 z-50 inline-flex items-center gap-2 rounded-full border border-[#D4E4D8] bg-white px-4 py-2 text-[12.5px] font-medium text-[#3F694A] shadow-lg"
        >
          <CheckCircle2 className="h-4 w-4 text-[#5A8165]" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
