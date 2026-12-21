"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Sparkles } from "lucide-react";
import { AliasModal } from "./AliasModal";
import { Header } from "./Header";
import { RankingTable } from "./RankingTable";
import { buildDemoRows } from "@/lib/demo-data";
import {
  buildCsvContent,
  buildInitialRow,
  computeCombinedRow,
  extractMainTitle,
  formatNumber,
  getRankDelta,
  hasHangul,
  resolveGameKeywords,
  toNaverQueryKeyword,
} from "@/lib/keyword-utils";
import {
  loadAiKeywordCache,
  loadCachedDashboard,
  loadCustomAliases,
  saveAiKeywordCache,
  saveCachedDashboard,
  saveCustomAliases,
} from "@/lib/storage";
import type {
  CustomAliasMap,
  GameDashboardRow,
  KeywordVolume,
  NaverKeywordApiItem,
  SortDirection,
  SortKey,
  SteamGame,
} from "@/lib/types";

const FIXED_LIMIT = 100 as const;
const NAVER_CLIENT_CHUNK_SIZE = 20;

function defaultDirectionFor(key: SortKey): SortDirection {
  if (key === "steamRank" || key === "name") return "asc";
  return "desc";
}

function getDeltaSortScore(row: GameDashboardRow): number {
  const delta = getRankDelta(row.rank, row.lastWeekRank);
  if (delta.type === "new") return 10000;
  if (delta.type === "up") return delta.diff;
  if (delta.type === "down") return -delta.diff;
  return 0;
}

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
  const [rows, setRows] = useState<GameDashboardRow[]>([]);
  const [customAliases, setCustomAliases] = useState<CustomAliasMap>({});
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [isFromCache, setIsFromCache] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
    label: string;
  } | null>(null);
  const [errorBanner, setErrorBanner] = useState<{
    type: "missing_keys" | "error";
    message: string;
  } | null>(null);

  // Sorting & search
  const [sortKey, setSortKey] = useState<SortKey>("totalVolume");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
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

  const fetchLiveDashboard = useCallback(async (aliases: CustomAliasMap) => {
    const requestId = ++activeRequestIdRef.current;
    setIsLoading(true);
    setIsFromCache(false);
    setIsDemo(false);
    setErrorBanner(null);
    setSelectedAppIds(new Set());
    setProgress({
      current: 0,
      total: FIXED_LIMIT,
      label: "스팀 KR Top 100 불러오는 중...",
    });

    try {
      const steamRes = await fetch(`/api/steam-top?limit=${FIXED_LIMIT}`, {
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

      const initialRows = steamJson.games.map((g) => {
        const base = buildInitialRow(g, aliases);
        return {
          ...base,
          volumeKo: { ...base.volumeKo, status: "loading" as const },
          volumeEn: { ...base.volumeEn, status: "loading" as const },
        };
      });

      setRows(initialRows);

      // 1단계: 전체 100개 게임에 대해 AI 키워드 추출 (localStorage 캐시된 appid는 재호출 생략)
      const aiCache = loadAiKeywordCache();
      const uncachedForAi = initialRows
        .filter((r) => !r.isCustomAlias && !aiCache[r.appid])
        .map((r) => ({
          appid: r.appid,
          nameKo: r.nameKo,
          nameEn: r.nameEn,
        }));

      if (uncachedForAi.length > 0) {
        const AI_CHUNK_SIZE = 35;
        const aiChunks: Array<typeof uncachedForAi> = [];
        for (let i = 0; i < uncachedForAi.length; i += AI_CHUNK_SIZE) {
          aiChunks.push(uncachedForAi.slice(i, i + AI_CHUNK_SIZE));
        }

        let aiDone = 0;
        setProgress({
          current: 0,
          total: uncachedForAi.length,
          label: "AI 키워드 정제 중...",
        });

        await Promise.all(
          aiChunks.map(async (chunk) => {
            if (activeRequestIdRef.current !== requestId) return;
            try {
              const aiRes = await fetch("/api/ai-keywords", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ games: chunk }),
              });
              const aiJson = (await aiRes.json()) as {
                suggestions?: Record<number, { ko: string[]; en: string[] }>;
                code?: string;
              };

              if (aiRes.ok && aiJson.suggestions) {
                const nowTs = Date.now();
                for (const g of chunk) {
                  const sug = aiJson.suggestions[g.appid];
                  aiCache[g.appid] = {
                    ko: sug?.ko ?? [],
                    en: sug?.en ?? [],
                    updatedAt: nowTs,
                  };
                }
                saveAiKeywordCache(aiCache);
              }
            } catch {
              // AI 일시 오류 시 규칙 기반 조회로 안전하게 폴백
            } finally {
              aiDone = Math.min(uncachedForAi.length, aiDone + chunk.length);
              if (activeRequestIdRef.current === requestId) {
                setProgress({
                  current: aiDone,
                  total: uncachedForAi.length,
                  label: "AI 키워드 정제 중...",
                });
              }
            }
          })
        );
      }

      if (activeRequestIdRef.current !== requestId) return;

      // 2단계: 게임별 한글/영문 후보 키워드 수집 (중복 제거)
      interface CandidateEntry {
        display: string;
        key: string;
      }
      const candidatesByAppId = new Map<
        number,
        { ko: CandidateEntry[]; en: CandidateEntry[] }
      >();

      const uniqueQueryKeys: string[] = [];
      const seen = new Set<string>();
      const pushKey = (k: string) => {
        if (k && !seen.has(k)) {
          seen.add(k);
          uniqueQueryKeys.push(k);
        }
      };

      const addCandidate = (
        list: CandidateEntry[],
        display: string
      ) => {
        const key = toNaverQueryKeyword(display);
        if (!key) return;
        if (list.some((c) => c.key === key)) return;
        list.push({ display: display.trim(), key });
        pushKey(key);
      };

      for (const r of initialRows) {
        const koList: CandidateEntry[] = [];
        const enList: CandidateEntry[] = [];

        // 기본 정제/사전 키워드 우선 등록
        if (r.keywordKo) addCandidate(koList, r.keywordKo);
        if (r.keywordEn && !r.isSameKeyword) addCandidate(enList, r.keywordEn);

        if (!r.isCustomAlias) {
          // AI 추출 후보 추가 (전부 적용)
          const aiEntry = aiCache[r.appid];
          if (aiEntry) {
            for (const k of aiEntry.ko) {
              if (hasHangul(k)) addCandidate(koList, k);
            }
            for (const e of aiEntry.en) {
              if (!hasHangul(e)) addCandidate(enList, e);
            }
          }

          // 부제(:, -, ～) 앞 메인 타이틀 폴백 후보 추가
          const mainKo = extractMainTitle(r.nameKo);
          if (mainKo && hasHangul(mainKo)) addCandidate(koList, mainKo);
          const mainEn = extractMainTitle(r.nameEn);
          if (mainEn && !hasHangul(mainEn)) addCandidate(enList, mainEn);
        }

        candidatesByAppId.set(r.appid, { ko: koList, en: enList });
      }

      const pickBestCandidate = (
        list: CandidateEntry[],
        map: Record<string, NaverKeywordApiItem>
      ): { entry: CandidateEntry; item?: NaverKeywordApiItem } | null => {
        if (list.length === 0) return null;
        let bestEntry = list[0];
        let bestItem = map[bestEntry.key];

        for (let i = 1; i < list.length; i++) {
          const entry = list[i];
          const item = map[entry.key];
          if (item && item.total > (bestItem?.total ?? 0)) {
            bestEntry = entry;
            bestItem = item;
          }
        }
        return { entry: bestEntry, item: bestItem };
      };

      const failedKeys = new Set<string>();

      const resolveRowWithMap = (
        row: GameDashboardRow,
        map: Record<string, NaverKeywordApiItem>,
        finalize: boolean
      ): GameDashboardRow => {
        const cands = candidatesByAppId.get(row.appid);
        const bestKo = cands ? pickBestCandidate(cands.ko, map) : null;
        const bestEn = cands ? pickBestCandidate(cands.en, map) : null;

        const koItem = bestKo?.item;
        const enItem = bestEn?.item;
        if (!finalize && !koItem && !enItem) return row;

        const nextKeywordKo = bestKo?.entry.display ?? "";
        const nextQueryKeyKo = bestKo?.entry.key ?? "";
        const nextKeywordEn = bestEn?.entry.display ?? "";
        const nextQueryKeyEn = bestEn?.entry.key ?? "";
        const nextIsSame = Boolean(
          nextQueryKeyKo && nextQueryKeyEn && nextQueryKeyKo === nextQueryKeyEn
        );

        const koFailed =
          finalize &&
          !koItem &&
          Boolean(
            cands?.ko.length && cands.ko.every((c) => failedKeys.has(c.key))
          );
        const enFailed =
          finalize &&
          !nextIsSame &&
          !enItem &&
          Boolean(
            cands?.en.length && cands.en.every((c) => failedKeys.has(c.key))
          );

        return computeCombinedRow({
          ...row,
          keywordKo: nextKeywordKo,
          keywordEn: nextKeywordEn,
          queryKeyKo: nextQueryKeyKo,
          queryKeyEn: nextQueryKeyEn,
          isSameKeyword: nextIsSame,
          volumeKo: koFailed
            ? {
                ...row.volumeKo,
                keyword: nextKeywordKo,
                queryKey: nextQueryKeyKo,
                status: "error",
              }
            : koItem || finalize
            ? applyVolumeItem(
                {
                  ...row.volumeKo,
                  keyword: nextKeywordKo,
                  queryKey: nextQueryKeyKo,
                },
                koItem
              )
            : row.volumeKo,
          volumeEn: enFailed
            ? {
                ...row.volumeEn,
                keyword: nextKeywordEn,
                queryKey: nextQueryKeyEn,
                status: "error",
              }
            : enItem || finalize
            ? applyVolumeItem(
                {
                  ...row.volumeEn,
                  keyword: nextKeywordEn,
                  queryKey: nextQueryKeyEn,
                },
                nextIsSame ? koItem : enItem
              )
            : row.volumeEn,
        });
      };

      const volumeMap: Record<string, NaverKeywordApiItem> = {};
      let missingApiKeys = false;
      let failedChunks = 0;

      setProgress({
        current: 0,
        total: initialRows.length,
        label: "네이버 검색량 조회 중...",
      });

      for (let i = 0; i < uniqueQueryKeys.length; i += NAVER_CLIENT_CHUNK_SIZE) {
        if (activeRequestIdRef.current !== requestId) return;

        const chunk = uniqueQueryKeys.slice(i, i + NAVER_CLIENT_CHUNK_SIZE);
        try {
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
                naverJson.error ||
                "네이버 검색광고 API 키(.env.local 또는 Vercel 환경 변수)가 아직 설정되지 않았습니다.",
            });
            break;
          }

          if (!naverRes.ok) {
            failedChunks += 1;
            chunk.forEach((k) => failedKeys.add(k));
          } else if (naverJson.results) {
            Object.assign(volumeMap, naverJson.results);
          }
        } catch {
          failedChunks += 1;
          chunk.forEach((k) => failedKeys.add(k));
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

        setRows((prev) =>
          prev.map((row) => resolveRowWithMap(row, volumeMap, false))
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
        return resolveRowWithMap(row, volumeMap, true);
      });

      const now = Date.now();
      setRows(finalRows);
      setUpdatedAt(now);

      if (!missingApiKeys) {
        if (failedChunks === 0) {
          saveCachedDashboard({
            limit: FIXED_LIMIT,
            updatedAt: now,
            rows: finalRows,
            isDemo: false,
          });
        } else {
          showToast(
            `일부 배치(${failedChunks}건)가 지연되어 '재조회 필요'로 표시되었습니다.`
          );
        }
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
  }, [showToast]);

  // Initial mount: hydrate aliases and check 6-hour Top 100 cache
  useEffect(() => {
    const storedAliases = loadCustomAliases();
    setCustomAliases(storedAliases);

    const cached = loadCachedDashboard(FIXED_LIMIT);
    if (cached && cached.rows.length > 0) {
      setRows(cached.rows);
      setUpdatedAt(cached.updatedAt);
      setIsFromCache(true);
      setIsDemo(Boolean(cached.isDemo));
      setIsLoading(false);
    } else {
      void fetchLiveDashboard(storedAliases);
    }
  }, [fetchLiveDashboard]);

  const handleRefresh = () => {
    void fetchLiveDashboard(customAliases);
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
    showToast("데모 데이터를 불러왔어요.");
  };

  // Top sort pill click: select key with its natural default direction (or toggle if same)
  const handleSortChange = (nextKey: SortKey) => {
    if (nextKey === sortKey) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(nextKey);
      setSortDir(defaultDirectionFor(nextKey));
    }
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

    if (isDemo) {
      const updatedRows = rows.map((r) =>
        r.appid === appid
          ? computeCombinedRow({
              ...r,
              ...resolved,
              volumeKo: {
                ...r.volumeKo,
                keyword: resolved.keywordKo,
                queryKey: resolved.queryKeyKo,
              },
              volumeEn: {
                ...r.volumeEn,
                keyword: resolved.keywordEn,
                queryKey: resolved.queryKeyEn,
              },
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
            {
              ...r.volumeKo,
              keyword: resolved.keywordKo,
              queryKey: resolved.queryKeyKo,
            },
            koItem
          ),
          volumeEn: applyVolumeItem(
            {
              ...r.volumeEn,
              keyword: resolved.keywordEn,
              queryKey: resolved.queryKeyEn,
            },
            enItem
          ),
        });
      });

      setRows(updatedRows);
      if (updatedAt) {
        saveCachedDashboard({
          limit: FIXED_LIMIT,
          updatedAt,
          rows: updatedRows,
          isDemo: false,
        });
      }
      showToast(`'${resolved.keywordKo}' 검색량을 최신화했어요.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "키워드 재조회 중 오류가 발생했습니다.";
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

    const filtered = q
      ? rows.filter((row) =>
          `${row.nameKo} ${row.nameEn} ${row.keywordKo} ${row.keywordEn}`
            .toLowerCase()
            .includes(q)
        )
      : rows;

    const mult = sortDir === "asc" ? 1 : -1;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "steamRank":
          cmp = a.rank - b.rank;
          break;
        case "name":
          cmp = a.nameKo.localeCompare(b.nameKo, "ko");
          break;
        case "price":
          cmp = a.finalPrice - b.finalPrice;
          break;
        case "rankDelta":
          cmp = getDeltaSortScore(a) - getDeltaSortScore(b);
          break;
        case "consecutiveWeeks":
          cmp = a.consecutiveWeeks - b.consecutiveWeeks;
          break;
        case "koVolume":
          cmp = a.volumeKo.total - b.volumeKo.total;
          break;
        case "enVolume":
          cmp =
            (a.isSameKeyword ? -1 : a.volumeEn.total) -
            (b.isSameKeyword ? -1 : b.volumeEn.total);
          break;
        case "pcVolume":
          cmp = a.combinedPc - b.combinedPc;
          break;
        case "mobileVolume":
          cmp = a.combinedMobile - b.combinedMobile;
          break;
        case "discountPercent":
          cmp = a.discountPercent - b.discountPercent;
          break;
        case "totalVolume":
        default:
          cmp = a.combinedTotal - b.combinedTotal;
          break;
      }
      return cmp !== 0 ? cmp * mult : a.rank - b.rank;
    });
  }, [rows, searchQuery, sortKey, sortDir]);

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
        updatedAt={updatedAt}
        isFromCache={isFromCache}
        isDemo={isDemo}
        isLoading={isLoading}
        progress={progress}
        customAliasCount={Object.keys(customAliases).length}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        filteredCount={filteredRows.length}
        totalCount={rows.length}
        onRefresh={handleRefresh}
        onOpenAliasModal={() => setIsAliasModalOpen(true)}
        onDownloadCsv={() => triggerCsvDownload(filteredRows, "top100")}
      />

      <main className="mx-auto max-w-[1380px] space-y-4 px-4 pt-5 sm:px-6">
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

        <RankingTable
          rows={filteredRows}
          isLoading={isLoading}
          sortKey={sortKey}
          sortDir={sortDir}
          onHeaderSort={handleSortChange}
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
          Steam Keyword Radar · 스팀 KR Top 100 &amp; 네이버 월간 검색량 분석 도구
        </footer>
      </main>

      <AliasModal
        isOpen={isAliasModalOpen}
        onClose={() => setIsAliasModalOpen(false)}
        customAliases={customAliases}
        rows={rows}
        onSaveAlias={handleSaveModalAlias}
        onDeleteAlias={handleDeleteModalAlias}
      />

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
