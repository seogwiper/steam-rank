"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Sparkles } from "lucide-react";
import { AliasModal } from "./AliasModal";
import { Header } from "./Header";
import { AnalysisModal } from "./AnalysisModal";
import { RankingTable } from "./RankingTable";
import { getAliasNames } from "@/lib/default-aliases";
import { buildDemoRows } from "@/lib/demo-data";
import {
  buildCsvContent,
  buildInitialRow,
  computeCombinedRow,
  findBuiltInAlias,
  getRankDelta,
  hasFailedVolume,
  resolveGameKeywords,
  toNaverQueryKeyword,
  toSearchText,
} from "@/lib/keyword-utils";
import {
  buildKeywordCandidates,
} from "@/lib/keyword-candidates";
import { protectedPost } from "@/lib/protected-fetch";
import { applyVolumeItem, createRowResolver } from "@/lib/resolve-rows";
import {
  clearCachedDashboard,
  loadAiKeywordCache,
  loadCachedDashboard,
  loadCustomAliases,
  saveAiKeywordCache,
  saveCachedDashboard,
  saveCustomAliases,
} from "@/lib/storage";
import type {
  CustomAliasMap,
  DashboardSnapshot,
  GameDashboardRow,
  KeywordVolume,
  NaverKeywordApiItem,
  SortDirection,
  SortKey,
  SteamGame,
} from "@/lib/types";

const FIXED_LIMIT = 100 as const;
const NAVER_CLIENT_CHUNK_SIZE = 20;
// 첫 요청부터 연달아 실패하면 키 오류나 장애로 보고 조회를 중단합니다.
const MAX_LEADING_FAILURES = 3;
// 서버가 뒤에서 갱신 중일 때 새 결과를 다시 확인하는 간격과 횟수
const REFRESH_POLL_MS = 20_000;
const BUILD_TIMEOUT_MS = 65_000;
const MAX_REFRESH_POLLS = 3;

type LoadMode = "initial" | "refresh" | "background";

type SharedResponse = Partial<DashboardSnapshot> & {
  refreshing?: boolean;
};

/** 단건 재조회로 바뀌는 필드. 전체 조회가 진행 중이어도 이 값이 우선합니다. */
type RowEdit = Pick<
  GameDashboardRow,
  | "keywordKo"
  | "keywordEn"
  | "queryKeyKo"
  | "queryKeyEn"
  | "isSameKeyword"
  | "isCustomAlias"
  | "isBuiltInAlias"
  | "volumeKo"
  | "volumeEn"
>;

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

/** 화면에 숫자가 없는 칸("-", "동일", "재조회 필요")은 null을 돌려줍니다. */
function getVolumeSortValue(
  row: GameDashboardRow,
  key: "koVolume" | "enVolume" | "totalVolume"
): number | null {
  if (key === "totalVolume") {
    return hasFailedVolume(row) ? null : row.combinedTotal;
  }
  const isKo = key === "koVolume";
  const volume = isKo ? row.volumeKo : row.volumeEn;
  if (!(isKo ? row.queryKeyKo : row.queryKeyEn)) return null;
  if (volume.status === "error" || (!isKo && row.isSameKeyword)) return null;
  return volume.total;
}

/** 저장할 수 없는 키워드 입력이면 그 이유를 돌려줍니다. */
function getKeywordInputError(ko: string, en: string): string | null {
  if (!ko && !en) return "한글과 영문 중 하나는 입력해 주세요.";
  const unusable = [ko, en].find((text) => text && !toNaverQueryKeyword(text));
  return unusable
    ? `'${unusable}'(으)로는 조회할 수 없어요. 한글, 영문, 숫자로 입력해 주세요.`
    : null;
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
  const [refreshingAppIds, setRefreshingAppIds] = useState<Set<number>>(
    new Set()
  );
  const [analysisKeyword, setAnalysisKeyword] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRequestIdRef = useRef(0);

  // 비동기 작업이 끝났을 때 오래된 값으로 덮어쓰지 않도록 최신 상태를 ref로 보관합니다.
  const rowsRef = useRef<GameDashboardRow[]>([]);
  const customAliasesRef = useRef<CustomAliasMap>({});
  const updatedAtRef = useRef<number | null>(null);
  // 화면에 있는 결과를 서버가 언제 조회한 것인지. 직접 조회한 결과면 null입니다.
  const volumesAtRef = useRef<number | null>(null);
  const isFetchingRef = useRef(false);
  const isDemoRef = useRef(false);
  const editsDuringFetchRef = useRef<Map<number, RowEdit>>(new Map());
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 예약해 둔 확인이 최신 loadShared를 부르도록 담아 둡니다. */
  const loadSharedRef = useRef<
    ((mode: LoadMode, polls: number) => Promise<void>) | null
  >(null);

  const commitRows = useCallback((next: GameDashboardRow[]) => {
    rowsRef.current = next;
    setRows(next);
  }, []);

  const commitAliases = useCallback((next: CustomAliasMap) => {
    customAliasesRef.current = next;
    setCustomAliases(next);
    saveCustomAliases(next);
  }, []);

  const commitUpdatedAt = useCallback((next: number | null) => {
    updatedAtRef.current = next;
    setUpdatedAt(next);
  }, []);

  const commitIsDemo = useCallback((next: boolean) => {
    isDemoRef.current = next;
    setIsDemo(next);
  }, []);

  /** 모든 행이 정상 조회된 경우에만 6시간 캐시에 저장합니다. */
  const persistRows = useCallback(() => {
    if (isFetchingRef.current || isDemoRef.current || !updatedAtRef.current) {
      return;
    }
    if (
      rowsRef.current.some(
        (row) =>
          hasFailedVolume(row) ||
          row.volumeKo.status !== "done" ||
          row.volumeEn.status !== "done"
      )
    ) {
      return;
    }
    saveCachedDashboard({
      limit: FIXED_LIMIT,
      updatedAt: updatedAtRef.current,
      volumesAt: volumesAtRef.current,
      rows: rowsRef.current,
      isDemo: false,
    });
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const fetchLiveDashboard = useCallback(async (aliases: CustomAliasMap) => {
    const requestId = ++activeRequestIdRef.current;
    isFetchingRef.current = true;
    editsDuringFetchRef.current = new Map();
    const applyEdits = (list: GameDashboardRow[]) =>
      list.map((row) => {
        const edit = editsDuringFetchRef.current.get(row.appid);
        return edit ? computeCombinedRow({ ...row, ...edit }) : row;
      });

    setIsLoading(true);
    setIsFromCache(false);
    commitIsDemo(false);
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

      commitRows(applyEdits(initialRows));

      // 1단계: 사용자 수정값·내장 사전에 없는 게임만 AI로 키워드 추출 (캐시된 appid는 생략)
      const aiCache = loadAiKeywordCache();
      const uncachedForAi = initialRows
        .filter(
          (r) => !r.isCustomAlias && !r.isBuiltInAlias && !aiCache[r.appid]
        )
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
        let aiFailed = false;
        setProgress({
          current: 0,
          total: uncachedForAi.length,
          label: "AI 키워드 정제 중...",
        });

        await Promise.all(
          aiChunks.map(async (chunk) => {
            if (activeRequestIdRef.current !== requestId) return;
            try {
              const aiRes = await protectedPost("/api/ai-keywords", {
                games: chunk,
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
              } else if (aiJson.code !== "MISSING_GEMINI_KEY") {
                aiFailed = true;
              }
            } catch {
              aiFailed = true;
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

        if (aiFailed && activeRequestIdRef.current === requestId) {
          showToast(
            "AI 한글명 보완에 실패했어요. 새로고침하면 다시 시도합니다."
          );
        }
      }

      if (activeRequestIdRef.current !== requestId) return;

      // 2단계: 게임별 한글/영문 후보 키워드 수집 (중복 제거)
      const { byAppId: candidatesByAppId, queryKeys: uniqueQueryKeys } =
        buildKeywordCandidates(initialRows, aiCache);
      const failedKeys = new Set<string>();

      const volumeMap: Record<string, NaverKeywordApiItem> = {};
      const resolveRow = createRowResolver(
        candidatesByAppId,
        volumeMap,
        failedKeys
      );
      let missingApiKeys = false;
      let failedChunks = 0;
      let succeededChunks = 0;
      let lastFailure = "";

      setProgress({
        current: 0,
        total: initialRows.length,
        label: "네이버 검색량 조회 중...",
      });

      for (let i = 0; i < uniqueQueryKeys.length; i += NAVER_CLIENT_CHUNK_SIZE) {
        if (activeRequestIdRef.current !== requestId) return;

        const chunk = uniqueQueryKeys.slice(i, i + NAVER_CLIENT_CHUNK_SIZE);
        try {
          const naverRes = await protectedPost("/api/naver-keywords", {
            keywords: chunk,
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
            lastFailure = naverJson.error ?? "";
            chunk.forEach((k) => failedKeys.add(k));
          } else if (naverJson.results) {
            succeededChunks += 1;
            Object.assign(volumeMap, naverJson.results);
          }
        } catch {
          failedChunks += 1;
          lastFailure = "네트워크 연결을 확인해 주세요.";
          chunk.forEach((k) => failedKeys.add(k));
        }

        if (succeededChunks === 0 && failedChunks >= MAX_LEADING_FAILURES) {
          uniqueQueryKeys.forEach((k) => failedKeys.add(k));
          break;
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

        commitRows(applyEdits(initialRows.map((row) => resolveRow(row, false))));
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
        return resolveRow(row, true);
      });

      commitRows(applyEdits(finalRows));
      commitUpdatedAt(Date.now());
      volumesAtRef.current = null;
      isFetchingRef.current = false;

      if (missingApiKeys) return;
      if (failedChunks === 0) {
        persistRows();
      } else if (succeededChunks === 0) {
        setErrorBanner({
          type: "error",
          message: `네이버 검색량을 조회하지 못했습니다. ${lastFailure}`.trim(),
        });
      } else {
        showToast(
          `일부 배치(${failedChunks}건)가 실패해 '재조회 필요'로 표시했어요.`
        );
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
        isFetchingRef.current = false;
        setIsLoading(false);
        setProgress(null);
      }
    }
  }, [commitIsDemo, commitRows, commitUpdatedAt, persistRows, showToast]);

  /**
   * 서버의 공용 결과를 불러오고, 이 브라우저에서 수정한 키워드만 따로 조회해 덧씌웁니다.
   * 서버에서 받지 못하면 브라우저가 직접 조회하는 방식으로 돌아갑니다.
   * - initial: 첫 접속 / refresh: 새로고침 버튼 / background: 화면을 막지 않는 조용한 확인
   */
  const loadShared = useCallback(
    async (mode: LoadMode, polls = 0) => {
      // 조용한 확인은 진행 중인 조회나 데모 화면을 방해하지 않습니다.
      if (mode === "background" && (isFetchingRef.current || isDemoRef.current)) {
        return;
      }
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      const requestId = ++activeRequestIdRef.current;
      const isCurrent = () => activeRequestIdRef.current === requestId;
      const build = () =>
        protectedPost("/api/dashboard", undefined, BUILD_TIMEOUT_MS);

      isFetchingRef.current = true;
      editsDuringFetchRef.current = new Map();
      if (mode !== "background") {
        setIsLoading(true);
        commitIsDemo(false);
        setErrorBanner(null);
        setSelectedAppIds(new Set());
        setProgress({
          current: 0,
          total: 0,
          label:
            mode === "refresh"
              ? "지금 스팀 순위를 가져오는 중..."
              : "Top 100 불러오는 중...",
        });
      }

      let data: SharedResponse | null = null;
      let keepReason = "";
      try {
        let res =
          mode === "refresh"
            ? await build()
            : await fetch("/api/dashboard", { cache: "no-store" });
        if (res.status === 404 && isCurrent()) {
          if (mode !== "background") {
            setProgress({
              current: 0,
              total: 0,
              label: "오늘의 첫 조회라 새로 만드는 중... (약 30초)",
            });
          }
          res = await build();
        }
        if (res.status === 429) {
          keepReason =
            "새로고침을 너무 자주 눌렀어요. 1분 뒤에 다시 시도해 주세요.";
        } else if (res.status === 403) {
          keepReason = "보안 확인에 실패해 기존 결과를 그대로 보여드려요.";
        } else if (mode === "refresh" && !res.ok) {
          keepReason = "지금 순위를 가져오지 못해 기존 결과를 보여드려요.";
        }
        if (res.ok) data = (await res.json()) as SharedResponse;
      } catch {
        keepReason = "연결에 실패해 기존 결과를 그대로 보여드려요.";
      }
      if (!isCurrent()) return;

      if (!data?.rows?.length || !data.updatedAt) {
        isFetchingRef.current = false;
        if (mode === "background") return;
        // 직접 조회해도 같은 이유로 막히므로, 볼 수 있는 결과가 있으면 그대로 둡니다.
        if (keepReason && rowsRef.current.length > 0) {
          setIsLoading(false);
          setProgress(null);
          showToast(keepReason);
          return;
        }
        await fetchLiveDashboard(customAliasesRef.current);
        return;
      }

      const aliases = customAliasesRef.current;
      const previous = new Map(rowsRef.current.map((r) => [r.appid, r]));
      const pendingKeys = new Set<string>();
      // 직접 조회한 결과가 서버 것보다 새로우면 그대로 둡니다.
      const keepLocal =
        mode === "background" && data.updatedAt < (updatedAtRef.current ?? 0);
      const isSameLookup =
        keepLocal || (data.volumesAt ?? null) === volumesAtRef.current;
      const nextRows = (keepLocal ? rowsRef.current : data.rows).map((row) => {
        if (!aliases[row.appid]) return row;
        const resolved = resolveGameKeywords(row, aliases);
        const prev = previous.get(row.appid);
        // 이미 조회해 둔 수정 키워드는 새로고침하거나 서버가 검색량을 새로 조회했을 때만
        // 다시 조회합니다.
        if (
          mode !== "refresh" &&
          isSameLookup &&
          prev &&
          prev.queryKeyKo === resolved.queryKeyKo &&
          prev.queryKeyEn === resolved.queryKeyEn &&
          prev.volumeKo.status === "done" &&
          prev.volumeEn.status === "done"
        ) {
          return computeCombinedRow({
            ...row,
            ...resolved,
            volumeKo: prev.volumeKo,
            volumeEn: prev.volumeEn,
          });
        }
        const base = buildInitialRow(row, aliases);
        for (const key of [base.queryKeyKo, base.queryKeyEn]) {
          if (key) pendingKeys.add(key);
        }
        return {
          ...base,
          volumeKo: { ...base.volumeKo, status: "loading" as const },
          volumeEn: { ...base.volumeEn, status: "loading" as const },
        };
      });

      const applyEdits = (list: GameDashboardRow[]) =>
        list.map((row) => {
          const edit = editsDuringFetchRef.current.get(row.appid);
          return edit ? computeCombinedRow({ ...row, ...edit }) : row;
        });
      commitRows(applyEdits(nextRows));
      if (!keepLocal) {
        commitUpdatedAt(data.updatedAt);
        volumesAtRef.current = data.volumesAt ?? null;
      }
      setIsFromCache(false);

      if (pendingKeys.size > 0) {
        const keys = Array.from(pendingKeys);
        const volumes: Record<string, NaverKeywordApiItem> = {};
        for (let i = 0; i < keys.length; i += NAVER_CLIENT_CHUNK_SIZE) {
          try {
            const res = await protectedPost("/api/naver-keywords", {
              keywords: keys.slice(i, i + NAVER_CLIENT_CHUNK_SIZE),
            });
            const json = (await res.json()) as {
              results?: Record<string, NaverKeywordApiItem>;
            };
            if (res.ok) Object.assign(volumes, json.results);
          } catch {
            // 결과가 없는 키워드는 아래에서 '재조회 필요'로 표시합니다.
          }
          if (!isCurrent()) return;
        }
        const finish = (volume: KeywordVolume): KeywordVolume => {
          if (volume.status !== "loading") return volume;
          const item = volumes[volume.queryKey];
          if (item || !volume.queryKey) return applyVolumeItem(volume, item);
          return { ...volume, status: "error" };
        };
        commitRows(
          applyEdits(
            nextRows.map((row) =>
              computeCombinedRow({
                ...row,
                volumeKo: finish(row.volumeKo),
                volumeEn: finish(row.volumeEn),
              })
            )
          )
        );
      }

      isFetchingRef.current = false;
      persistRows();
      if (mode !== "background") {
        setIsLoading(false);
        setProgress(null);
      }

      if (data.complete === false) {
        showToast("일부 게임은 조회에 실패해 '재조회 필요'로 표시했어요.");
      } else if (mode === "refresh") {
        showToast(
          data.aiFailed
            ? "순위는 갱신했지만 AI 한글명 보완에 실패했어요. 새로고침하면 다시 시도합니다."
            : "지금 스팀 순위로 갱신했어요."
        );
      }
      if (data.refreshing && polls < MAX_REFRESH_POLLS) {
        pollTimerRef.current = setTimeout(
          () => void loadSharedRef.current?.("background", polls + 1),
          REFRESH_POLL_MS
        );
      }
    },
    [
      commitIsDemo,
      commitRows,
      commitUpdatedAt,
      fetchLiveDashboard,
      persistRows,
      showToast,
    ]
  );
  useEffect(() => {
    loadSharedRef.current = loadShared;
  }, [loadShared]);

  // 첫 접속: 이 브라우저에 저장된 결과를 바로 보여주고, 서버의 최신 결과를 확인합니다.
  useEffect(() => {
    const storedAliases = loadCustomAliases();
    customAliasesRef.current = storedAliases;
    // 서버가 그린 첫 화면에는 브라우저 저장값이 없으므로, 화면이 뜬 뒤에 채웁니다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCustomAliases(storedAliases);

    const cached = loadCachedDashboard(FIXED_LIMIT);
    if (cached && cached.rows.length > 0) {
      commitRows(cached.rows);
      commitUpdatedAt(cached.updatedAt);
      volumesAtRef.current = cached.volumesAt ?? null;
      setIsFromCache(true);
      commitIsDemo(Boolean(cached.isDemo));
      setIsLoading(false);
      void loadShared("background");
    } else {
      void loadShared("initial");
    }
    return () => {
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, [commitIsDemo, commitRows, commitUpdatedAt, loadShared]);

  const closeAnalysis = useCallback(() => setAnalysisKeyword(null), []);

  const handleRefresh = () => {
    void loadShared("refresh");
  };

  const handleLoadDemo = () => {
    // 진행 중인 조회가 데모 화면을 덮어쓰지 않도록 취소합니다.
    activeRequestIdRef.current += 1;
    isFetchingRef.current = false;
    setIsLoading(false);
    setProgress(null);
    const demoRows = buildDemoRows(customAliases);
    commitRows(demoRows);
    commitUpdatedAt(Date.now());
    volumesAtRef.current = null;
    commitIsDemo(true);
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

  /** 키워드를 저장하고 그 게임만 바로 다시 조회합니다. 저장하지 않았으면 false를 돌려줍니다. */
  const handleSaveInlineKeyword = async (
    appid: number,
    keywordKo: string,
    keywordEn: string | undefined
  ): Promise<boolean> => {
    const targetRow = rowsRef.current.find((r) => r.appid === appid);
    if (!targetRow) return false;
    const inputError = getKeywordInputError(
      keywordKo,
      keywordEn ?? targetRow.keywordEn
    );
    if (inputError) {
      showToast(inputError);
      return false;
    }

    const nextAliases: CustomAliasMap = {
      ...customAliasesRef.current,
      [appid]: {
        keywordKo,
        keywordEn: keywordEn ?? targetRow.keywordEn,
        updatedAt: Date.now(),
      },
    };
    commitAliases(nextAliases);

    const resolved = resolveGameKeywords(targetRow, nextAliases);
    const label = resolved.keywordKo || resolved.keywordEn;

    const applyEdit = (volumeKo: KeywordVolume, volumeEn: KeywordVolume) => {
      const edit: RowEdit = { ...resolved, volumeKo, volumeEn };
      if (isFetchingRef.current) editsDuringFetchRef.current.set(appid, edit);
      commitRows(
        rowsRef.current.map((r) =>
          r.appid === appid ? computeCombinedRow({ ...r, ...edit }) : r
        )
      );
    };
    const baseKo: KeywordVolume = {
      ...targetRow.volumeKo,
      keyword: resolved.keywordKo,
      queryKey: resolved.queryKeyKo,
    };
    const baseEn: KeywordVolume = {
      ...targetRow.volumeEn,
      keyword: resolved.keywordEn,
      queryKey: resolved.queryKeyEn,
    };

    if (isDemoRef.current) {
      const updatedRows = rowsRef.current.map((r) =>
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
      commitRows(updatedRows);
      showToast(`'${label}' 키워드를 저장했어요 (데모 모드).`);
      return true;
    }

    setRefreshingAppIds((prev) => new Set(prev).add(appid));
    try {
      const keysToFetch = Array.from(
        new Set([resolved.queryKeyKo, resolved.queryKeyEn].filter(Boolean))
      );

      const res = await protectedPost("/api/naver-keywords", {
        keywords: keysToFetch,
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

      applyEdit(applyVolumeItem(baseKo, koItem), applyVolumeItem(baseEn, enItem));
      persistRows();
      showToast(`'${label}' 검색량을 최신화했어요.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "키워드 재조회 중 오류가 발생했습니다.";
      // 키워드는 저장됐지만 검색량을 모르는 상태이므로, 이전 값 대신 실패로 표시합니다.
      applyEdit({ ...baseKo, status: "error" }, { ...baseEn, status: "error" });
      if (!isFetchingRef.current) clearCachedDashboard(FIXED_LIMIT);
      showToast(msg);
    } finally {
      setRefreshingAppIds((prev) => {
        const next = new Set(prev);
        next.delete(appid);
        return next;
      });
    }
    return true;
  };

  const handleSaveModalAlias = (
    appid: number,
    keywordKo: string,
    keywordEn?: string
  ): boolean => {
    const inputError = getKeywordInputError(keywordKo, keywordEn ?? "");
    if (inputError) {
      showToast(inputError);
      return false;
    }
    if (rowsRef.current.some((r) => r.appid === appid)) {
      void handleSaveInlineKeyword(appid, keywordKo, keywordEn);
      return true;
    }
    commitAliases({
      ...customAliasesRef.current,
      [appid]: { keywordKo, keywordEn, updatedAt: Date.now() },
    });
    showToast(`AppID ${appid} 커스텀 한글명을 저장했어요.`);
    return true;
  };

  const handleDeleteModalAlias = (appid: number) => {
    const nextAliases = { ...customAliasesRef.current };
    delete nextAliases[appid];
    commitAliases(nextAliases);
    showToast("커스텀 매핑을 삭제했어요. 새로고침 시 기본 사전이 적용됩니다.");
  };

  // Filtered & sorted rows
  const sortedRows = useMemo(() => {
    const mult = sortDir === "asc" ? 1 : -1;

    return [...rows].sort((a, b) => {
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
        case "enVolume":
        case "totalVolume": {
          const va = getVolumeSortValue(a, sortKey);
          const vb = getVolumeSortValue(b, sortKey);
          // 숫자가 없는 행은 정렬 방향과 관계없이 항상 아래에 둡니다.
          if (va === null || vb === null) {
            if (va !== vb) return va === null ? 1 : -1;
          } else {
            cmp = va - vb;
          }
          break;
        }
        case "pcVolume":
          cmp = a.combinedPc - b.combinedPc;
          break;
        case "mobileVolume":
          cmp = a.combinedMobile - b.combinedMobile;
          break;
        case "discountPercent":
          cmp = a.discountPercent - b.discountPercent;
          break;
      }
      return cmp !== 0 ? cmp * mult : a.rank - b.rank;
    });
  }, [rows, sortKey, sortDir]);

  // 화면에 보이는 이름뿐 아니라 사전에 있는 다른 이름으로도 찾을 수 있게 합니다.
  const searchTexts = useMemo(
    () =>
      new Map(
        rows.map((row) => {
          const alias =
            row.isBuiltInAlias || row.isCustomAlias
              ? findBuiltInAlias(row.appid, row.nameEn)
              : null;
          const names = [
            row.nameKo,
            row.nameEn,
            row.keywordKo,
            row.keywordEn,
            ...(alias ? getAliasNames(alias) : []),
          ];
          return [row.appid, names.map(toSearchText)];
        })
      ),
    [rows]
  );
  const filteredRows = useMemo(() => {
    const q = toSearchText(searchQuery);
    if (!q) return sortedRows;
    return sortedRows.filter((row) =>
      searchTexts.get(row.appid)?.some((text) => text.includes(q))
    );
  }, [sortedRows, searchQuery, searchTexts]);

  // 검색으로 가려진 행도 "N개 선택됨"에 포함되므로 전체 목록에서 찾습니다.
  const selectedRows = sortedRows.filter((r) => selectedAppIds.has(r.appid));

  const handleToggleSelect = (appid: number) => {
    setSelectedAppIds((prev) => {
      const next = new Set(prev);
      if (next.has(appid)) next.delete(appid);
      else next.add(appid);
      return next;
    });
  };

  /** 지금 보이는 게임만 선택하거나 해제합니다. 검색으로 가려진 선택은 그대로 둡니다. */
  const handleToggleSelectAll = () => {
    const allSelected = filteredRows.every((r) => selectedAppIds.has(r.appid));
    setSelectedAppIds((prev) => {
      const next = new Set(prev);
      for (const { appid } of filteredRows) {
        if (allSelected) next.delete(appid);
        else next.add(appid);
      }
      return next;
    });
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
    // sv-SE 로케일은 YYYY-MM-DD 형식
    const dateStr = new Date().toLocaleDateString("sv-SE", {
      timeZone: "Asia/Seoul",
    });
    a.href = url;
    a.download = `steam-rank-${suffix}-${dateStr}.csv`;
    a.click();
    // 바로 지우면 사파리에서 저장이 취소될 수 있어 잠시 뒤에 지웁니다.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    showToast(`${targetRows.length}개 게임 CSV를 다운로드했어요.`);
  };

  const handleCopySelectedKeywords = async () => {
    const keywords = selectedRows
      .map((r) => r.keywordKo || r.keywordEn)
      .filter(Boolean);
    if (keywords.length === 0) {
      showToast("복사할 키워드가 없어요.");
      return;
    }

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
        onDownloadCsv={() =>
          triggerCsvDownload(
            filteredRows,
            filteredRows.length < rows.length ? "search" : "top100"
          )
        }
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
          selectedCount={selectedRows.length}
          onToggleSelect={handleToggleSelect}
          onToggleSelectAll={handleToggleSelectAll}
          onClearSelection={() => setSelectedAppIds(new Set())}
          onCopySelectedKeywords={handleCopySelectedKeywords}
          onDownloadSelectedCsv={() =>
            triggerCsvDownload(selectedRows, "selected")
          }
          onSaveInlineKeyword={handleSaveInlineKeyword}
          refreshingAppIds={refreshingAppIds}
          onOpenAnalysis={setAnalysisKeyword}
        />

        <footer className="pt-2 text-center text-[12px] text-[#9A9086]">
          Steam Keyword Radar · 스팀 KR Top 100 &amp; 네이버 월간 검색량 분석 도구
        </footer>
      </main>
      {analysisKeyword && (
        <AnalysisModal
          keyword={analysisKeyword}
          onClose={closeAnalysis}
        />
      )}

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
