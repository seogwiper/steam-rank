import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#5A8165",
          borderRadius: 38,
        }}
      >
        <svg
          width="140"
          height="140"
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <circle cx="32" cy="32" r="24" fill="#466850" fillOpacity="0.45" />
          <path
            d="M10.4 35.8L22.2 40.7C23.5 43.3 26.2 45 29.3 45C33.6 45 37.1 41.6 37.2 37.3L45.1 31.6C49.6 31.5 53.2 27.8 53.2 23.2C53.2 18.6 49.4 14.8 44.8 14.8C40.2 14.8 36.4 18.6 36.4 23.2V23.4L30.8 31.5C30.3 31.4 29.8 31.3 29.3 31.3C27.9 31.3 26.6 31.7 25.5 32.4L11.2 26.5C10.4 29.4 10.1 32.6 10.4 35.8Z"
            fill="#FFFFFF"
          />
          <circle cx="44.8" cy="23.2" r="4.6" fill="#5A8165" />
          <circle cx="44.8" cy="23.2" r="2.7" fill="#FFFFFF" />
          <circle cx="29.3" cy="38.2" r="4.2" fill="#5A8165" />
          <circle cx="29.3" cy="38.2" r="2.4" fill="#FFFFFF" />
        </svg>
      </div>
    ),
    {
      ...size,
    }
  );
}
