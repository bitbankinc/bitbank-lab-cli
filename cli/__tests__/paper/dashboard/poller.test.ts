import { afterEach, describe, expect, it, vi } from "vitest";
import { startPolling } from "../../../paper-dashboard/poller.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("paper dashboard poller", () => {
  it("すぐに 1 回取得し、終わってから interval 秒ごとに次を始める", async () => {
    vi.useFakeTimers();
    const refresh = vi.fn(async () => {});
    const p = startPolling(refresh, 60);
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(59_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    await p.stop();
  });

  it("取得が遅くても重ならない（次の待ちは取得が終わってから数える）", async () => {
    vi.useFakeTimers();
    let active = 0;
    let maxActive = 0;
    const refresh = vi.fn(async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 90_000));
      active--;
    });
    const p = startPolling(refresh, 60);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(maxActive).toBe(1);
    // 0s 開始 → 90s 終了 → 150s 開始 → 240s 終了 → 300s 開始
    expect(refresh).toHaveBeenCalledTimes(3);
    // 300s に始まった取得の途中なので、stop はその取得が終わってから返る
    const done = p.stop();
    await vi.advanceTimersByTimeAsync(90_000);
    await done;
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("stop 後は次の取得を始めない", async () => {
    vi.useFakeTimers();
    const refresh = vi.fn(async () => {});
    const p = startPolling(refresh, 60);
    await vi.advanceTimersByTimeAsync(0);
    await p.stop();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("取得中に stop したら、その取得の後に次を予約しない", async () => {
    vi.useFakeTimers();
    let release: () => void = () => {};
    const refresh = vi.fn(
      () =>
        new Promise<void>((r) => {
          release = r;
        }),
    );
    const p = startPolling(refresh, 60);
    await vi.advanceTimersByTimeAsync(0);
    let stopped = false;
    const done = p.stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    // stop は取得の途中では返らない
    expect(stopped).toBe(false);
    release();
    await done;
    await vi.advanceTimersByTimeAsync(600_000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
