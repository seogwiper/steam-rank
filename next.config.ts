import { withBotId } from "botid/next/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vercel은 배포끼리 공유하는 정적 파일의 404 응답까지 1년 동안 저장하게 합니다.
  // 배포가 바뀌는 순간에 접속한 브라우저가 계속 멈춰 있지 않도록 끕니다.
  supportsImmutableAssets: false,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.steamstatic.com",
      },
      {
        protocol: "https",
        hostname: "steamcdn-a.akamaihd.net",
      },
    ],
  },
};

export default withBotId(nextConfig);
