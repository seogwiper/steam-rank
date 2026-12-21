export interface BuiltInAlias {
  appid?: number;
  matchEn: string; // Case-insensitive normalized English title
  ko: string; // Preferred Korean search keyword
}

/**
 * 스팀 한국 스토어에도 영문명으로 등록되거나, 국내 게이머들이 주로 부르는
 * 한글 명칭이 따로 있는 주요 인기작 30종 내장 기본 사전.
 * 우선순위: localStorage 사용자 수정값 > 내장 기본 사전 > 스팀 자동 정제값
 */
export const DEFAULT_KOREAN_ALIASES: BuiltInAlias[] = [
  { appid: 578080, matchEn: "PUBG BATTLEGROUNDS", ko: "배틀그라운드" },
  { appid: 730, matchEn: "Counter Strike 2", ko: "카운터스트라이크2" },
  { appid: 1245620, matchEn: "ELDEN RING", ko: "엘든링" },
  { appid: 1623730, matchEn: "Palworld", ko: "팰월드" },
  { appid: 1868140, matchEn: "DAVE THE DIVER", ko: "데이브더다이버" },
  { appid: 1086940, matchEn: "Baldur's Gate 3", ko: "발더스게이트3" },
  { appid: 2246340, matchEn: "Monster Hunter Wilds", ko: "몬스터헌터와일즈" },
  { appid: 582010, matchEn: "Monster Hunter World", ko: "몬스터헌터월드" },
  { appid: 1446780, matchEn: "MONSTER HUNTER RISE", ko: "몬스터헌터라이즈" },
  { appid: 1091500, matchEn: "Cyberpunk 2077", ko: "사이버펑크2077" },
  { appid: 2358720, matchEn: "Black Myth Wukong", ko: "검은신화오공" },
  { appid: 553850, matchEn: "HELLDIVERS 2", ko: "헬다이버즈2" },
  { appid: 1172470, matchEn: "Apex Legends", ko: "에이펙스레전드" },
  { appid: 271590, matchEn: "Grand Theft Auto V", ko: "GTA5" },
  { appid: 1174180, matchEn: "Red Dead Redemption 2", ko: "레드데드리뎀션2" },
  { appid: 413150, matchEn: "Stardew Valley", ko: "스타듀밸리" },
  { appid: 2694490, matchEn: "Path of Exile 2", ko: "패스오브엑자일2" },
  { appid: 238960, matchEn: "Path of Exile", ko: "패스오브엑자일" },
  { appid: 252490, matchEn: "Rust", ko: "러스트" },
  { appid: 1966720, matchEn: "Lethal Company", ko: "리썰컴퍼니" },
  { appid: 2379780, matchEn: "Balatro", ko: "발라트로" },
  { appid: 292030, matchEn: "The Witcher 3 Wild Hunt", ko: "위쳐3" },
  { appid: 105600, matchEn: "Terraria", ko: "테라리아" },
  { appid: 892970, matchEn: "Valheim", ko: "발헤임" },
  { appid: 2669320, matchEn: "EA SPORTS FC 25", ko: "FC25" },
  { appid: 1778820, matchEn: "TEKKEN 8", ko: "철권8" },
  { appid: 1364780, matchEn: "Street Fighter 6", ko: "스트리트파이터6" },
  { appid: 1627720, matchEn: "Lies of P", ko: "P의거짓" },
  { appid: 1973530, matchEn: "Limbus Company", ko: "림버스컴퍼니" },
  { appid: 1049590, matchEn: "Eternal Return", ko: "이터널리턴" },
  { appid: 2074920, matchEn: "The First Descendant", ko: "퍼스트디센던트" },
  { appid: 2767030, matchEn: "Marvel Rivals", ko: "마블라이벌즈" },
  { appid: 1771300, matchEn: "Kingdom Come Deliverance II", ko: "킹덤컴딜리버런스2" },
  { appid: 3164500, matchEn: "Schedule I", ko: "스케줄1" },
  { appid: 3241660, matchEn: "R.E.P.O.", ko: "레포" },
];
