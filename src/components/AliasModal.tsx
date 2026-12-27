"use client";

import { useRef, useState } from "react";
import { BookOpen, Plus, Search, Trash2, X } from "lucide-react";
import { DEFAULT_KOREAN_ALIASES, getAliasNames } from "@/lib/default-aliases";
import { toSearchText } from "@/lib/keyword-utils";
import { useDialog } from "@/lib/use-dialog";
import type { CustomAliasMap, GameDashboardRow } from "@/lib/types";

interface AliasModalProps {
  isOpen: boolean;
  onClose: () => void;
  customAliases: CustomAliasMap;
  rows: GameDashboardRow[];
  /** 저장할 수 없는 입력이면 false를 돌려줍니다. */
  onSaveAlias: (
    appid: number,
    keywordKo: string,
    keywordEn?: string
  ) => boolean;
  onDeleteAlias: (appid: number) => void;
}

export function AliasModal({
  isOpen,
  onClose,
  customAliases,
  rows,
  onSaveAlias,
  onDeleteAlias,
}: AliasModalProps) {
  const [query, setQuery] = useState("");
  const [newAppId, setNewAppId] = useState("");
  const [newKo, setNewKo] = useState("");
  const [newEn, setNewEn] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);
  const backdropProps = useDialog(isOpen, onClose, closeRef);

  if (!isOpen) return null;

  const customEntries = Object.entries(customAliases).map(([idStr, entry]) => {
    const appid = Number(idStr);
    const matchedRow = rows.find((r) => r.appid === appid);
    return {
      appid,
      gameTitle: matchedRow?.nameEn || matchedRow?.nameKo || `AppID ${appid}`,
      ...entry,
    };
  });

  const q = toSearchText(query);
  const filteredBuiltIn = DEFAULT_KOREAN_ALIASES.filter((item) =>
    [item.matchEn, String(item.appid ?? ""), ...getAliasNames(item)].some(
      (text) => toSearchText(text).includes(q)
    )
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedId = Number(newAppId.trim());
    if (!Number.isFinite(parsedId) || parsedId <= 0 || !newKo.trim()) return;
    if (!onSaveAlias(parsedId, newKo.trim(), newEn.trim() || undefined)) return;
    setNewAppId("");
    setNewKo("");
    setNewEn("");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C2825]/35 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="한글명 사전 관리"
      {...backdropProps}
    >
      <div className="flex max-h-[85vh] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl border border-[#EAE2DA] bg-[#FCF9F6] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#EAE2DA] bg-white px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E8F3EB] text-[#4A7856]">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-[#2C2825]">
                한글명 커스텀 사전 관리
              </h2>
              <p className="text-[12px] text-[#8E847A]">
                우선순위: 사용자 수정(localStorage) &gt; 내장 기본 사전 &gt; 스팀 자동 정제
              </p>
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="rounded-full p-1.5 text-[#8E847A] hover:bg-[#F3EEE8] hover:text-[#2C2825]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Add Custom Alias Form */}
          <form
            onSubmit={handleAdd}
            className="rounded-2xl border border-[#EAE2DA] bg-white p-4"
          >
            <p className="mb-2.5 text-[12.5px] font-semibold text-[#3C3732]">
              새 커스텀 매핑 추가 (AppID 기준)
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="number"
                value={newAppId}
                onChange={(e) => setNewAppId(e.target.value)}
                placeholder="AppID (예: 1245620)"
                className="rounded-xl border border-[#E5DDD5] bg-[#FCF9F6] px-3 py-2 text-[12.5px] text-[#2C2825] focus:border-[#5A8165] focus:bg-white focus:outline-none sm:col-span-3 tabular-nums"
                required
              />
              <input
                type="text"
                value={newKo}
                onChange={(e) => setNewKo(e.target.value)}
                placeholder="한글 조회 키워드 (예: 엘든링)"
                className="rounded-xl border border-[#E5DDD5] bg-[#FCF9F6] px-3 py-2 text-[12.5px] text-[#2C2825] focus:border-[#5A8165] focus:bg-white focus:outline-none sm:col-span-4"
                required
              />
              <input
                type="text"
                value={newEn}
                onChange={(e) => setNewEn(e.target.value)}
                placeholder="영문 키워드 (선택)"
                className="rounded-xl border border-[#E5DDD5] bg-[#FCF9F6] px-3 py-2 text-[12.5px] text-[#2C2825] focus:border-[#5A8165] focus:bg-white focus:outline-none sm:col-span-3"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#5E8669] px-3 py-2 text-[12.5px] font-semibold text-white hover:bg-[#4F7459] sm:col-span-2"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>추가</span>
              </button>
            </div>
          </form>

          {/* User Custom Aliases */}
          <div>
            <h3 className="mb-2 text-[12.5px] font-semibold text-[#5A524A]">
              사용자 커스텀 사전 ({customEntries.length}건)
            </h3>
            {customEntries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DFD5CA] bg-white/70 px-4 py-5 text-center text-[12.5px] text-[#958B81]">
                아직 직접 수정한 한글명이 없습니다. 테이블 행의 연필 아이콘을 눌러 바로 수정할 수 있어요.
              </div>
            ) : (
              <div className="divide-y divide-[#F1EAE3] overflow-hidden rounded-xl border border-[#EAE2DA] bg-white">
                {customEntries.map((item) => (
                  <div
                    key={item.appid}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-[12.5px]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#2C2825]">
                        {item.gameTitle}{" "}
                        <span className="text-[11px] text-[#9A9086] tabular-nums">
                          #{item.appid}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[12px] text-[#4A7856]">
                        한글: <strong>{item.keywordKo || "(비움)"}</strong>
                        {item.keywordEn && (
                          <span className="ml-2 text-[#7E746A]">
                            영문: {item.keywordEn}
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteAlias(item.appid)}
                      className="rounded-lg p-1.5 text-[#A59A8F] hover:bg-[#FCECE8] hover:text-[#C25D4E]"
                      title="커스텀 매핑 삭제"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Built-in Aliases */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-[12.5px] font-semibold text-[#5A524A]">
                내장 기본 사전 ({DEFAULT_KOREAN_ALIASES.length}종)
              </h3>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A0968C]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="사전 검색..."
                  className="w-44 rounded-full border border-[#E5DDD5] bg-white py-1 pl-7 pr-3 text-[12px] text-[#2C2825] focus:border-[#5A8165] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid max-h-[220px] grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-[#EAE2DA] bg-white p-3 sm:grid-cols-2">
              {filteredBuiltIn.map((item) => (
                <div
                  key={`${item.appid ?? item.matchEn}`}
                  className="flex items-center justify-between rounded-lg bg-[#FAF7F3] px-3 py-1.5 text-[12px]"
                >
                  <span className="truncate text-[#6E655D]">{item.matchEn}</span>
                  <span className="ml-2 max-w-[65%] shrink-0 text-right font-semibold text-[#4A7856]">
                    {getAliasNames(item).join(" · ")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-[#EAE2DA] bg-white px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#2C2825] px-4 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#3F3A36]"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
