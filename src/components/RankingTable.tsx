"use client";

import { useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Pencil,
  Search,
  X,
} from "lucide-react";
import {
  formatNumber,
  getRankDelta,
  getVolumeTierLabel,
} from "@/lib/keyword-utils";
import type { GameDashboardRow, TableColumnMode } from "@/lib/types";

interface RankingTableProps {
  rows: GameDashboardRow[];
  columnMode: TableColumnMode;
  selectedAppIds: Set<number>;
  onToggleSelect: (appid: number) => void;
  onToggleSelectAll: () => void;
  onClearSelection: () => void;
  onCopySelectedKeywords: () => void;
  onDownloadSelectedCsv: () => void;
  onSaveInlineKeyword: (
    appid: number,
    keywordKo: string,
    keywordEn: string
  ) => Promise<void>;
  refreshingAppId: number | null;
}

function TierBadge({ total }: { total: number }) {
  const { label, tone } = getVolumeTierLabel(total);
  const styles: Record<typeof tone, string> = {
    sage: "bg-[#E8F3EB] text-[#4A7856]",
    amber: "bg-[#FDF4DC] text-[#9A741B]",
    blue: "bg-[#EBF2FA] text-[#4A739C]",
    sand: "bg-[#F3EEE8] text-[#7E746A]",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums ${styles[tone]}`}
    >
      {label}
    </span>
  );
}

function PcMobileMiniBar({ pc, mobile }: { pc: number; mobile: number }) {
  const total = pc + mobile;
  if (total <= 0) return null;
  const pcPct = Math.round((pc / total) * 100);
  const mobilePct = 100 - pcPct;
  return (
    <div
      className="mt-1 flex items-center gap-1.5 text-[10.5px] text-[#948A80] tabular-nums"
      title={`PC ${formatNumber(pc)} (${pcPct}%) · 모바일 ${formatNumber(mobile)} (${mobilePct}%)`}
    >
      <span className="shrink-0">PC {pcPct}%</span>
      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[#EFE7DF]">
        <div
          className="h-full rounded-full bg-[#5A8165]"
          style={{ width: `${pcPct}%` }}
        />
      </div>
      <span className="shrink-0">M {mobilePct}%</span>
    </div>
  );
}

export function RankingTable({
  rows,
  columnMode,
  selectedAppIds,
  onToggleSelect,
  onToggleSelectAll,
  onClearSelection,
  onCopySelectedKeywords,
  onDownloadSelectedCsv,
  onSaveInlineKeyword,
  refreshingAppId,
}: RankingTableProps) {
  const [editingAppId, setEditingAppId] = useState<number | null>(null);
  const [draftKo, setDraftKo] = useState("");
  const [draftEn, setDraftEn] = useState("");

  const allSelected =
    rows.length > 0 && rows.every((row) => selectedAppIds.has(row.appid));

  const startEditing = (row: GameDashboardRow) => {
    setEditingAppId(row.appid);
    setDraftKo(row.keywordKo);
    setDraftEn(row.keywordEn);
  };

  const cancelEditing = () => {
    setEditingAppId(null);
    setDraftKo("");
    setDraftEn("");
  };

  const handleSave = async (appid: number) => {
    await onSaveInlineKeyword(appid, draftKo.trim(), draftEn.trim());
    setEditingAppId(null);
  };

  return (
    <div className="relative">
      <div className="overflow-hidden rounded-2xl border border-[#EAE2DA] bg-white shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#EAE2DA] bg-[#F5EFEA] text-[12px] font-medium text-[#847A70]">
                <th className="w-10 px-3 py-3 text-center">
                  <button
                    type="button"
                    aria-label="전체 선택"
                    onClick={onToggleSelectAll}
                    className={`inline-flex h-4 w-4 items-center justify-center rounded-[5px] border transition-colors ${
                      allSelected
                        ? "border-[#5A8165] bg-[#5A8165] text-white"
                        : "border-[#CFC4B8] bg-white hover:border-[#5A8165]"
                    }`}
                  >
                    {allSelected && <Check className="h-3 w-3 stroke-[3]" />}
                  </button>
                </th>
                <th className="w-14 px-2 py-3 text-center">순위</th>
                <th className="min-w-[270px] px-3 py-3">게임</th>
                <th className="w-[120px] px-3 py-3 text-right">가격</th>
                <th className="w-[74px] px-2 py-3 text-center">변동</th>
                <th className="w-[62px] px-2 py-3 text-center">주</th>

                {columnMode === "split" ? (
                  <>
                    <th className="w-[135px] px-3 py-3 text-right">한글명 검색량</th>
                    <th className="w-[135px] px-3 py-3 text-right">영문명 검색량</th>
                    <th className="w-[170px] px-3 py-3 text-right">합산 검색량</th>
                  </>
                ) : (
                  <th className="w-[235px] px-3 py-3 text-right">
                    네이버 월간 검색량
                  </th>
                )}

                <th className="w-[118px] px-3 py-3 text-center">바로가기</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#F1EAE3] text-[13px]">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={columnMode === "split" ? 10 : 8}
                    className="px-6 py-16 text-center text-[#93897F]"
                  >
                    <p className="text-[14px] font-semibold text-[#564F48]">
                      조건에 맞는 게임이 없어요.
                    </p>
                    <p className="mt-1 text-[12.5px]">
                      필터나 검색어를 조정해 보세요.
                    </p>
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const checked = selectedAppIds.has(row.appid);
                  const delta = getRankDelta(row.rank, row.lastWeekRank);
                  const isEditing = editingAppId === row.appid;
                  const isRowRefreshing = refreshingAppId === row.appid;
                  const naverSearchUrl = `https://search.naver.com/search.naver?query=${encodeURIComponent(
                    row.keywordKo || row.nameKo
                  )}`;

                  return (
                    <tr
                      key={row.appid}
                      className={`group transition-colors ${
                        checked
                          ? "bg-[#F4F9F5]"
                          : "bg-white hover:bg-[#FCF9F6]"
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="px-3 py-3 text-center">
                        <button
                          type="button"
                          aria-label={`${row.nameKo} 선택`}
                          onClick={() => onToggleSelect(row.appid)}
                          className={`inline-flex h-4 w-4 items-center justify-center rounded-[5px] border transition-colors ${
                            checked
                              ? "border-[#5A8165] bg-[#5A8165] text-white"
                              : "border-[#CFC4B8] bg-white group-hover:border-[#9EB4A4]"
                          }`}
                        >
                          {checked && <Check className="h-3 w-3 stroke-[3]" />}
                        </button>
                      </td>

                      {/* Steam Rank */}
                      <td className="px-2 py-3 text-center">
                        <span className="text-[13.5px] font-bold text-[#3D3732] tabular-nums">
                          {row.rank}
                        </span>
                      </td>

                      {/* Game Info (Steam thumbnail + Ko/En + inline keyword edit) */}
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-3">
                          <a
                            href={row.storeUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="shrink-0 overflow-hidden rounded-lg border border-[#EAE2DA] bg-[#F3EEE8]"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={row.thumbnail}
                              alt={row.nameKo}
                              width={82}
                              height={31}
                              loading="lazy"
                              className="h-[34px] w-[88px] object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                            />
                          </a>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[13.5px] font-semibold text-[#2C2825]">
                                {row.nameKo}
                              </span>

                              {/* Subtle pencil icon, emphasized on row hover */}
                              {!isEditing && (
                                <button
                                  type="button"
                                  onClick={() => startEditing(row)}
                                  title="조회 키워드 수정 및 단건 재조회"
                                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#C2B8AE] opacity-60 transition-all hover:bg-[#EFE8E0] hover:text-[#5A8165] group-hover:opacity-100"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>

                            {row.nameEn !== row.nameKo && (
                              <p className="truncate text-[11.5px] text-[#968C82]">
                                {row.nameEn}
                              </p>
                            )}

                            {/* Active search keywords pill line */}
                            {!isEditing ? (
                              <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.2 ${
                                    row.isCustomAlias
                                      ? "bg-[#E8F3EB] text-[#4A7856] font-medium"
                                      : row.isBuiltInAlias
                                      ? "bg-[#F1ECF9] text-[#6D5899]"
                                      : "bg-[#F4EFEA] text-[#7D7369]"
                                  }`}
                                >
                                  <span>{row.keywordKo}</span>
                                  {row.isCustomAlias && (
                                    <span className="text-[9.5px] opacity-80">수정</span>
                                  )}
                                  {!row.isCustomAlias && row.isBuiltInAlias && (
                                    <span className="text-[9.5px] opacity-80">사전</span>
                                  )}
                                </span>
                                {!row.isSameKeyword && (
                                  <span className="rounded-full bg-[#F6F2EE] px-2 py-0.2 text-[#8F857B]">
                                    {row.keywordEn}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-[#DCE8DF] bg-[#F7FBF8] p-2">
                                <input
                                  type="text"
                                  value={draftKo}
                                  onChange={(e) => setDraftKo(e.target.value)}
                                  placeholder="한글 조회 키워드"
                                  className="w-[128px] rounded-lg border border-[#D8E2DA] bg-white px-2 py-1 text-[12px] text-[#2C2825] focus:border-[#5A8165] focus:outline-none"
                                />
                                <input
                                  type="text"
                                  value={draftEn}
                                  onChange={(e) => setDraftEn(e.target.value)}
                                  placeholder="영문 조회 키워드"
                                  className="w-[128px] rounded-lg border border-[#D8E2DA] bg-white px-2 py-1 text-[12px] text-[#2C2825] focus:border-[#5A8165] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSave(row.appid)}
                                  disabled={isRowRefreshing}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#5A8165] px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-[#4B6F55] disabled:opacity-60"
                                >
                                  {isRowRefreshing ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Check className="h-3 w-3" />
                                  )}
                                  <span>저장</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelEditing}
                                  className="inline-flex items-center rounded-lg border border-[#E0D8CE] bg-white p-1 text-[#7D7369] hover:bg-[#F5EFE9]"
                                  title="취소"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Price & Discount (Steam column) */}
                      <td className="px-3 py-3 text-right tabular-nums">
                        <div className="flex flex-col items-end gap-0.5">
                          {row.discountPercent > 0 && (
                            <span className="inline-flex rounded-full bg-[#E8F3EB] px-2 py-0.5 text-[11px] font-semibold text-[#477553]">
                              -{row.discountPercent}%
                            </span>
                          )}
                          <span
                            className={`text-[13px] font-semibold ${
                              row.isFree ? "text-[#7F756B]" : "text-[#2C2825]"
                            }`}
                          >
                            {row.formattedPrice}
                          </span>
                        </div>
                      </td>

                      {/* Rank Change (Steam column) */}
                      <td className="px-2 py-3 text-center tabular-nums">
                        {delta.type === "new" && (
                          <span className="inline-flex rounded-full bg-[#EBF2FA] px-2 py-0.5 text-[11px] font-semibold text-[#4A739C]">
                            NEW
                          </span>
                        )}
                        {delta.type === "up" && (
                          <span className="inline-flex items-center rounded-full bg-[#E8F3EB] px-2 py-0.5 text-[11px] font-semibold text-[#477553]">
                            ▲ {delta.diff}
                          </span>
                        )}
                        {delta.type === "down" && (
                          <span className="inline-flex items-center rounded-full bg-[#FCECE8] px-2 py-0.5 text-[11px] font-semibold text-[#C25D4E]">
                            ▼ {delta.diff}
                          </span>
                        )}
                        {delta.type === "same" && (
                          <span className="text-[12px] text-[#B5ABA1]">-</span>
                        )}
                      </td>

                      {/* Consecutive Weeks (Steam column) */}
                      <td className="px-2 py-3 text-center text-[12.5px] text-[#7A7067] tabular-nums">
                        {row.consecutiveWeeks}주
                      </td>

                      {/* Naver Search Volume (Compact vs Split) */}
                      {columnMode === "split" ? (
                        <>
                          {/* Korean Volume */}
                          <td className="px-3 py-3 text-right tabular-nums">
                            {isRowRefreshing || row.volumeKo.status === "loading" ? (
                              <Loader2 className="ml-auto h-4 w-4 animate-spin text-[#5A8165]" />
                            ) : (
                              <div>
                                <p className="font-semibold text-[#2C2825]">
                                  {row.volumeKo.isUnderTen
                                    ? "< 10"
                                    : formatNumber(row.volumeKo.total)}
                                </p>
                                <p className="text-[11px] text-[#968C82]">
                                  PC {row.volumeKo.pcDisplay} · M{" "}
                                  {row.volumeKo.mobileDisplay}
                                </p>
                              </div>
                            )}
                          </td>

                          {/* English Volume */}
                          <td className="px-3 py-3 text-right tabular-nums">
                            {row.isSameKeyword ? (
                              <span className="inline-flex rounded-full bg-[#F3EEE8] px-2.5 py-0.5 text-[11px] font-medium text-[#847A70]">
                                동일
                              </span>
                            ) : isRowRefreshing ||
                              row.volumeEn.status === "loading" ? (
                              <Loader2 className="ml-auto h-4 w-4 animate-spin text-[#5A8165]" />
                            ) : (
                              <div>
                                <p className="font-semibold text-[#4B453F]">
                                  {row.volumeEn.isUnderTen
                                    ? "< 10"
                                    : formatNumber(row.volumeEn.total)}
                                </p>
                                <p className="text-[11px] text-[#968C82]">
                                  PC {row.volumeEn.pcDisplay} · M{" "}
                                  {row.volumeEn.mobileDisplay}
                                </p>
                              </div>
                            )}
                          </td>

                          {/* Combined Volume */}
                          <td className="px-3 py-3 text-right tabular-nums">
                            <div className="flex flex-col items-end">
                              <div className="flex items-center gap-1.5">
                                <TierBadge total={row.combinedTotal} />
                                <span className="text-[14px] font-bold text-[#2C2825]">
                                  {row.combinedTotal === 0 &&
                                  row.volumeKo.isUnderTen
                                    ? "< 10"
                                    : formatNumber(row.combinedTotal)}
                                </span>
                              </div>
                              <PcMobileMiniBar
                                pc={row.combinedPc}
                                mobile={row.combinedMobile}
                              />
                            </div>
                          </td>
                        </>
                      ) : (
                        /* Compact Steam-faithful column: Combined + Ko/En breakdown in 2 tidy lines */
                        <td className="px-3 py-3 text-right tabular-nums">
                          {isRowRefreshing || row.volumeKo.status === "loading" ? (
                            <div className="flex items-center justify-end gap-1.5 text-[12px] text-[#8E847A]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#5A8165]" />
                              <span>조회 중</span>
                            </div>
                          ) : (
                            <div className="flex flex-col items-end">
                              <div className="flex items-center gap-1.5">
                                {row.dominantLang === "ko" && (
                                  <span className="rounded-full bg-[#F1ECF9] px-1.5 py-0.2 text-[10px] font-semibold text-[#6D5899]">
                                    한글 우세
                                  </span>
                                )}
                                {row.dominantLang === "en" && (
                                  <span className="rounded-full bg-[#EBF2FA] px-1.5 py-0.2 text-[10px] font-semibold text-[#4A739C]">
                                    영문 우세
                                  </span>
                                )}
                                <TierBadge total={row.combinedTotal} />
                                <span className="text-[14.5px] font-bold text-[#2C2825]">
                                  {row.combinedTotal === 0 &&
                                  row.volumeKo.isUnderTen
                                    ? "< 10"
                                    : formatNumber(row.combinedTotal)}
                                </span>
                              </div>

                              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#8E847A]">
                                <span>
                                  한{" "}
                                  {row.volumeKo.isUnderTen
                                    ? "<10"
                                    : formatNumber(row.volumeKo.total)}
                                </span>
                                <span className="text-[#D2C7BC]">·</span>
                                {row.isSameKeyword ? (
                                  <span className="text-[#A0968C]">영 동일</span>
                                ) : (
                                  <span>
                                    영{" "}
                                    {row.volumeEn.isUnderTen
                                      ? "<10"
                                      : formatNumber(row.volumeEn.total)}
                                  </span>
                                )}
                              </div>

                              <PcMobileMiniBar
                                pc={row.combinedPc}
                                mobile={row.combinedMobile}
                              />
                            </div>
                          )}
                        </td>
                      )}

                      {/* Quick Links */}
                      <td className="px-3 py-3 text-center">
                        <div className="inline-flex items-center gap-1">
                          <a
                            href={row.storeUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 rounded-full border border-[#E5DDD5] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#5B534B] transition-colors hover:border-[#C9BDB0] hover:bg-[#FAF6F2]"
                          >
                            <span>스팀</span>
                            <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                          </a>
                          <a
                            href={naverSearchUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 rounded-full border border-[#D8E7DC] bg-[#F1F7F2] px-2.5 py-1 text-[11.5px] font-medium text-[#4A7856] transition-colors hover:bg-[#E4F0E7]"
                          >
                            <Search className="h-2.5 w-2.5" />
                            <span>네이버</span>
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Floating Multi-select Action Bar */}
      {selectedAppIds.size > 0 && (
        <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-[#D9CEC2] bg-[#2C2825] px-4 py-2.5 text-white shadow-lg">
          <span className="text-[12.5px] font-semibold tabular-nums">
            {selectedAppIds.size}개 선택됨
          </span>
          <span className="h-3.5 w-px bg-white/20" />
          <button
            type="button"
            onClick={onCopySelectedKeywords}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#5E8669] px-3 py-1 text-[12px] font-semibold text-white transition-colors hover:bg-[#4F7459]"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>선택 키워드 복사</span>
          </button>
          <button
            type="button"
            onClick={onDownloadSelectedCsv}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12px] font-medium text-white transition-colors hover:bg-white/20"
          >
            <Download className="h-3.5 w-3.5" />
            <span>선택 CSV</span>
          </button>
          <button
            type="button"
            onClick={onClearSelection}
            aria-label="선택 해제"
            className="rounded-full p-1 text-white/70 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
