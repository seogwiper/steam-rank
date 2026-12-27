/** AbortSignal.timeout()으로 정한 시간을 넘겨 중단된 요청인지 확인합니다. */
export function isTimeoutError(err: unknown): boolean {
  return err instanceof Error && err.name === "TimeoutError";
}
