import {
  pickKeyword,
  type PickedKeyword,
  type RowCandidates,
} from "./keyword-candidates";
import { computeCombinedRow, formatNumber } from "./keyword-utils";
import type {
  GameDashboardRow,
  KeywordVolume,
  NaverKeywordApiItem,
} from "./types";

export function applyVolumeItem(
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

function resolveVolume(
  base: KeywordVolume,
  picked: PickedKeyword | null,
  finalize: boolean
): KeywordVolume {
  const next = {
    ...base,
    keyword: picked?.entry.display ?? "",
    queryKey: picked?.entry.key ?? "",
  };
  if (picked?.failed) return { ...next, status: "error" };
  if (picked?.item || finalize) return applyVolumeItem(next, picked?.item);
  return next;
}

/**
 * 지금까지 모인 검색량으로 행의 대표 키워드와 합산 수치를 정하는 함수를 만듭니다.
 * finalize가 true면 조회가 끝난 것으로 보고 결과가 없는 키워드를 "< 10"으로 확정합니다.
 */
export function createRowResolver(
  candidates: Map<number, RowCandidates>,
  volumes: Record<string, NaverKeywordApiItem>,
  failedKeys: Set<string>
) {
  return (row: GameDashboardRow, finalize: boolean): GameDashboardRow => {
    const cands = candidates.get(row.appid);
    const ko = pickKeyword(cands?.ko ?? [], volumes, failedKeys);
    const en = pickKeyword(cands?.en ?? [], volumes, failedKeys);
    const queryKeyKo = ko?.entry.key ?? "";
    const queryKeyEn = en?.entry.key ?? "";

    return computeCombinedRow({
      ...row,
      keywordKo: ko?.entry.display ?? "",
      keywordEn: en?.entry.display ?? "",
      queryKeyKo,
      queryKeyEn,
      isSameKeyword: Boolean(queryKeyKo && queryKeyKo === queryKeyEn),
      volumeKo: resolveVolume(row.volumeKo, ko, finalize),
      volumeEn: resolveVolume(row.volumeEn, en, finalize),
    });
  };
}
