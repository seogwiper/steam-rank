import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        cream: {
          50: "#FDFBF8",
          100: "#FAF5F0",
          200: "#F5EFE9",
          300: "#EAE2DA",
          400: "#D9CEC3",
        },
        sage: {
          50: "#EEF5F0",
          100: "#E2EFE5",
          200: "#C8DEC9",
          500: "#5E8669",
          600: "#52765C",
          700: "#42614B",
        },
        coral: {
          50: "#FDF1EE",
          100: "#F9E5E0",
          200: "#F0CFC7",
          500: "#C86455",
          600: "#B35244",
        },
        ink: {
          900: "#2C2825",
          700: "#4E4842",
          500: "#7E756C",
          400: "#9E948A",
        },
      },
      fontFamily: {
        sans: [
          "Pretendard Variable",
          "Pretendard",
          "-apple-system",
          "BlinkMacSystemFont",
          "system-ui",
          "Roboto",
          "Noto Sans KR",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "0 2px 16px rgba(90, 70, 52, 0.045)",
        soft: "0 1px 4px rgba(90, 70, 52, 0.05)",
      },
    },
  },
  plugins: [],
};

export default config;
