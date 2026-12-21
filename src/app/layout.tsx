import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Steam Keyword Radar — 스팀 KR 인기 게임 × 네이버 검색량",
  description:
    "스팀 한국 최고 인기 게임 차트와 네이버 검색광고 월간 검색량(PC/모바일)을 한눈에 분석하는 대시보드",
  icons: {
    icon: [
      { url: "/favicon.ico?v=2", sizes: "any" },
      { url: "/icon-192.png?v=2", type: "image/png", sizes: "192x192" },
    ],
    apple: [
      { url: "/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" },
    ],
    other: [
      {
        rel: "mask-icon",
        url: "/safari-pinned-tab.svg?v=2",
        color: "#5A8165",
      },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          as="style"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="font-sans text-[#2C2825] antialiased selection:bg-[#E2EFE5] selection:text-[#3A5A43]">
        {children}
      </body>
    </html>
  );
}
