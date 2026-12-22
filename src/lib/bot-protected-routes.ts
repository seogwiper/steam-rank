/**
 * BotID로 보호하는 경로. guardApiRequest를 쓰는 라우트는 반드시 여기에도 있어야 합니다.
 * 빠지면 브라우저가 확인 정보를 보내지 않아 정상 사용자도 봇으로 판정됩니다.
 */
export const BOT_PROTECTED_ROUTES = [
  { path: "/api/dashboard", method: "POST" },
  { path: "/api/naver-keywords", method: "POST" },
  { path: "/api/ai-keywords", method: "POST" },
];
