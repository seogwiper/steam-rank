import { useEffect, useRef, type MouseEvent, type RefObject } from "react";

/**
 * 팝업 공통 동작입니다. 열려 있는 동안 뒤 화면 스크롤을 막고, Esc나 바깥 클릭으로 닫고,
 * 닫히면 원래 있던 곳으로 포커스를 돌려줍니다. 돌려받은 값은 배경 요소에 펼쳐 넣습니다.
 */
export function useDialog(
  isOpen: boolean,
  onClose: () => void,
  initialFocusRef: RefObject<HTMLElement | null>
) {
  const onCloseRef = useRef(onClose);
  const pressedBackdropRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    initialFocusRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      // 한글을 조합하는 중의 Esc는 글자 입력을 취소하는 키입니다.
      if (e.key === "Escape" && !e.isComposing) onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      opener?.focus({ preventScroll: true });
    };
  }, [isOpen, initialFocusRef]);

  return {
    // 안쪽 글자를 끌어서 선택하다 바깥에서 손을 떼도 닫히지 않도록, 누른 곳도 바깥인지 봅니다.
    onMouseDown: (e: MouseEvent) => {
      pressedBackdropRef.current = e.target === e.currentTarget;
    },
    onClick: (e: MouseEvent) => {
      if (pressedBackdropRef.current && e.target === e.currentTarget) {
        onCloseRef.current();
      }
    },
  };
}
