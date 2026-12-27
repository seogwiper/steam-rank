# Steam Keyword Radar (`steam-rank`)

스팀 한국(KR) 최고 인기 게임 차트(Top Sellers)와 네이버 검색광고 API 월간 검색량(PC/모바일/합산)을 한눈에 분석·정렬·필터링할 수 있는 독립형 Next.js 대시보드입니다.

업데이트 내역은 [CHANGELOG.md](CHANGELOG.md)에 날짜별로 기록합니다.

## 주요 기능
- **스팀 KR 실시간 순위 (`/api/steam-top`)**: `IStoreQueryService/Query`로 스팀 차트의 "현재 최고 인기 게임 100개(판매 수익순)"를 한글·영문으로 받아 `appid` 기준으로 병합합니다. 변동(`▲`/`▼`/`NEW`)과 연속 주는 스팀 차트 페이지와 같은 기준으로 `GetWeeklyTopSellers/v1`의 주간 차트와 비교해 계산합니다.
- **키워드 분석 팝업**: 게임 이름을 누르면 러진플(`rujinple.vercel.app/?q=키워드`)을 사이트 안 팝업으로 엽니다. 바깥 클릭·Esc·닫기 버튼으로 닫습니다. 팝업 안쪽을 누른 뒤에는 Esc 입력이 러진플로 들어가므로, 러진플이 보내는 `{ type: 'rujinple:escape' }` 메시지를 받아 닫습니다(보낸 곳이 러진플 팝업인지 확인, 2026-12-22 추가).
- **네이버 검색광고 API 배치 조회 (`/api/naver-keywords`)**: HMAC-SHA256 Base64 서명, 5개 단위 배치 + 260ms 딜레이 + 429 최대 3회 재시도, `< 10` 안전 파싱, 중복 키워드 1회 조회 및 이중 합산 방지를 지원합니다.
- **공용 결과 저장**: `/api/dashboard`가 Top 100 결과를 만들어 Vercel Runtime Cache에 저장하고 모든 방문자가 함께 씁니다. Vercel Cron이 매일 오전 10시대(KST)에 한 번 갱신하고(네이버 검색량 업데이트가 보통 10시쯤 끝남), 실패한 날에는 10시 이후 첫 접속 때 기존 결과를 먼저 보여주면서 뒤에서 갱신합니다. 저장소를 쓸 수 없으면 브라우저가 직접 조회합니다. 새로고침하면 항상 지금 순위를 가져오고, 검색량은 그날 조회한 값을 다시 쓰며 새로 순위에 든 게임만 조회합니다.
- **외부 서버가 멈췄을 때**: 스팀과 네이버는 요청마다 8초, AI는 15초 안에 답이 없으면 포기합니다. AI가 빠져도 순위와 검색량은 갱신하고, AI 보완은 새로고침하거나 10분 뒤 다시 접속했을 때 재시도합니다.
- **API 보호**: 검색량·AI 라우트는 같은 사이트에서 온 요청만 받고, IP별 분당 호출 수와 요청당 키워드 수를 제한합니다. Vercel BotID로 자동화된 요청도 차단합니다(보호 경로 목록: `src/lib/bot-protected-routes.ts`). 호출 수는 서버 인스턴스별로만 집계되므로, 더 강한 차단이 필요하면 Vercel Firewall 규칙을 추가하세요.
- **후속작·DLC 구분**: 다른 게임이나 시리즈 전체를 뜻하는 이름은 조회 후보에서 빼고, 부제를 뗀 제목은 정식 제목의 검색량이 없을 때만 사용합니다.
- **키워드 정제 & 한글명 커스텀 사전**: `localStorage` 사용자 수정값 > 내장 기본 사전 > 스팀 자동 정제값 우선순위로 조회 키워드를 자동 생성합니다. 사전(`src/lib/default-aliases.ts`)에는 게임마다 줄임말이나 다른 표기도 적을 수 있으며, 모두 조회해 가장 많이 검색되는 이름을 씁니다(예: 데드바이데이라이트·데바데). 수정값과 사전에 없는 게임만 Gemini(기본 `gemini-3.5-flash-lite`, `GEMINI_MODEL`로 변경 가능)가 후보를 보완하며, 테이블 행에서 인라인 수정 후 해당 게임 1건만 즉시 재조회할 수 있습니다.
- **6시간 `localStorage` 캐싱 & CSV/키워드 복사**: 캐시 유효 시 즉시 렌더링하며, 다중 선택 후 키워드 일괄 복사 및 UTF-8 BOM CSV 다운로드를 지원합니다.

## 로컬 실행 방법

```bash
npm install
cp .env.local.example .env.local
# .env.local 파일에 네이버 검색광고 API 키 입력
npm run dev
```

## Vercel 배포 (`steam-rank`)
1. 이 저장소를 GitHub `steam-rank` 레포지토리에 푸시합니다.
2. Vercel에서 프로젝트를 Import하고 아래 환경 변수를 등록합니다:
   - `NAVER_AD_API_KEY`
   - `NAVER_AD_SECRET_KEY`
   - `NAVER_AD_CUSTOMER_ID`
3. Deploy를 클릭하면 바로 배포됩니다.
