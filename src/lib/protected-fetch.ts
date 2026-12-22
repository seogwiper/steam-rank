/**
 * BotID로 보호하는 API를 호출합니다.
 * BotID는 요청 전에 브라우저 확인을 기다리는데, 광고 차단기 등으로 확인이 끝나지 않으면
 * fetch가 영원히 멈출 수 있습니다. 그래서 확인 단계까지 포함해 제한 시간을 둡니다.
 */
export async function protectedPost(
  path: string,
  body?: unknown,
  timeoutMs = 40_000
): Promise<Response> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("응답이 너무 늦어 요청을 중단했습니다.")),
      timeoutMs
    );
  });
  try {
    return await Promise.race([
      fetch(path, {
        method: "POST",
        cache: "no-store",
        ...(body !== undefined && {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      }),
      timeout,
    ]);
  } catch (err) {
    // BotID 스크립트를 불러오지 못하면 Error가 아닌 Event로 거절됩니다.
    if (err instanceof Error) throw err;
    throw new Error(
      "보안 확인을 불러오지 못했습니다. 광고 차단기를 끄고 다시 시도해 주세요."
    );
  } finally {
    clearTimeout(timer);
  }
}
