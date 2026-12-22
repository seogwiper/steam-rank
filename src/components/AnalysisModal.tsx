"use client";

import { useEffect, useRef } from "react";
import { ExternalLink, X } from "lucide-react";

const ANALYSIS_ORIGIN = "https://rujinple.vercel.app";

export function buildAnalysisUrl(keyword: string): string {
  return `${ANALYSIS_ORIGIN}/?q=${encodeURIComponent(keyword)}`;
}

interface AnalysisModalProps {
  keyword: string;
  onClose: () => void;
}

/** 러진플 키워드 분석을 사이트 안 팝업으로 보여줍니다. 바깥 클릭이나 Esc로 닫습니다. */
export function AnalysisModal({ keyword, onClose }: AnalysisModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    // 팝업 안쪽(러진플)을 누른 뒤의 Esc는 러진플이 메시지로 알려 줍니다.
    const onMessage = (e: MessageEvent) => {
      const frame = frameRef.current?.contentWindow;
      if (
        frame &&
        e.origin === ANALYSIS_ORIGIN &&
        e.source === frame &&
        e.data?.type === "rujinple:escape"
      ) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("message", onMessage);
      document.body.style.overflow = previousOverflow;
      opener?.focus({ preventScroll: true });
    };
  }, [onClose]);

  const url = buildAnalysisUrl(keyword);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C2825]/35 p-3 backdrop-blur-[2px] md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`${keyword} 키워드 분석`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[90vh] w-full max-w-[1040px] flex-col overflow-hidden rounded-2xl border border-[#EAE2DA] bg-[#FCF9F6] shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#EAE2DA] bg-white px-4 py-2.5">
          <p className="min-w-0 truncate text-[14px] font-semibold text-[#2C2825]">
            {keyword}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-[#E5DDD5] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#5B534B] hover:bg-[#FAF6F2]"
            >
              <span>새 창</span>
              <ExternalLink className="h-2.5 w-2.5 opacity-60" />
            </a>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="rounded-lg p-1.5 text-[#7D7369] hover:bg-[#F5EFE9]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <iframe
          ref={frameRef}
          key={url}
          src={url}
          title={`${keyword} 러진플 분석`}
          allow="clipboard-write"
          className="w-full flex-1 border-0"
        />
      </div>
    </div>
  );
}
