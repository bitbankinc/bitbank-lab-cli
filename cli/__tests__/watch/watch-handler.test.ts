// 100行超: watch handler の終了/エラー分岐を網羅
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockWatchCommand = vi.fn();
const mockOutput = vi.fn();

vi.mock("../../commands/watch/index.js", () => ({
  watchCommand: (...args: unknown[]) => mockWatchCommand(...args),
}));
vi.mock("../../output.js", () => ({
  output: (...args: unknown[]) => mockOutput(...args),
}));

import { watchCommands } from "../../commands/watch-handler.js";
import { MAX_TIMER_SEC } from "../../watch/lifecycle.js";

const handler = watchCommands.watch.handler;

describe("watch handler", () => {
  let stderrWrites: string[];
  let stderrSpy: { mockRestore: () => void };
  let originalArgv: string[];
  let originalIsTTY: boolean | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    mockWatchCommand.mockResolvedValue({ success: true, data: undefined });
    stderrWrites = [];
    stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(((c: unknown) => {
      stderrWrites.push(String(c));
      return true;
    }) as never);
    originalArgv = process.argv;
    originalIsTTY = process.stdout.isTTY;
  });

  afterEach(() => {
    stderrSpy.mockRestore();
    process.argv = originalArgv;
    Object.defineProperty(process.stdout, "isTTY", { value: originalIsTTY, configurable: true });
  });

  function setTTY(v: boolean): void {
    Object.defineProperty(process.stdout, "isTTY", { value: v, configurable: true });
  }

  it("forwards channel and pair as positional args", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    await handler(["ticker", "btc_jpy"], {}, "json");
    expect(mockWatchCommand).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "ticker", pair: "btc_jpy" }),
    );
  });

  it("uses table on TTY when --format is not specified", async () => {
    setTTY(true);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    await handler(["ticker", "btc_jpy"], {}, "json");
    expect(mockWatchCommand).toHaveBeenCalledWith(expect.objectContaining({ format: "table" }));
  });

  it("falls back to json with stderr warning when table is requested on non-TTY", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy", "--format=table"];
    await handler(["ticker", "btc_jpy"], { format: "table" }, "table");
    expect(mockWatchCommand).toHaveBeenCalledWith(expect.objectContaining({ format: "json" }));
    expect(stderrWrites.join("")).toContain("not a TTY");
  });

  it("non-TTY without --format defaults to json silently", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    await handler(["ticker", "btc_jpy"], {}, "json");
    expect(mockWatchCommand).toHaveBeenCalledWith(expect.objectContaining({ format: "json" }));
    expect(stderrWrites.join("")).not.toContain("not a TTY");
  });

  it("parses numeric options", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    await handler(
      ["ticker", "btc_jpy"],
      {
        duration: "10",
        count: "5",
        "idle-timeout": "15",
        "max-retries": "3",
        "backoff-cap": "16",
      },
      "json",
    );
    expect(mockWatchCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        duration: 10,
        count: 5,
        idleTimeout: 15,
        maxRetries: 3,
        backoffCap: 16,
      }),
    );
  });

  it("rejects invalid numeric option without invoking watchCommand", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    await handler(["ticker", "btc_jpy"], { "max-retries": "foo" }, "json");
    expect(mockWatchCommand).not.toHaveBeenCalled();
    expect(mockOutput).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, error: expect.stringContaining("max-retries") }),
      "json",
    );
  });

  // setTimeout は 2^31-1 ms を超えると 1ms に丸めて即座に発火する（--duration=2592000 で即終了していた）
  it.each([
    "duration",
    "idle-timeout",
    "backoff-cap",
  ])("rejects --%s above the setTimeout limit without invoking watchCommand", async (key) => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    await handler(["ticker", "btc_jpy"], { [key]: String(MAX_TIMER_SEC + 1) }, "json");
    expect(mockWatchCommand).not.toHaveBeenCalled();
    expect(mockOutput).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        exitCode: 4,
        error: expect.stringContaining(`--${key}`),
      }),
      "json",
    );
  });

  it("accepts timer options up to the setTimeout limit", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    const max = String(MAX_TIMER_SEC);
    await handler(
      ["ticker", "btc_jpy"],
      { duration: max, "idle-timeout": max, "backoff-cap": max },
      "json",
    );
    expect(mockWatchCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        duration: MAX_TIMER_SEC,
        idleTimeout: MAX_TIMER_SEC,
        backoffCap: MAX_TIMER_SEC,
      }),
    );
  });

  it("defaults --max-retries to a finite cap (100) when not specified", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    await handler(["ticker", "btc_jpy"], {}, "json");
    expect(mockWatchCommand).toHaveBeenCalledWith(expect.objectContaining({ maxRetries: 100 }));
  });

  it("accepts --max-retries=0 (no retry on first failure)", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    await handler(["ticker", "btc_jpy"], { "max-retries": "0" }, "json");
    expect(mockWatchCommand).toHaveBeenCalledWith(expect.objectContaining({ maxRetries: 0 }));
  });

  it("accepts --max-retries=infinite (opt-in to unbounded retries)", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    await handler(["ticker", "btc_jpy"], { "max-retries": "infinite" }, "json");
    expect(mockWatchCommand).toHaveBeenCalledWith(
      expect.objectContaining({ maxRetries: Number.POSITIVE_INFINITY }),
    );
  });

  it("rejects --max-retries=-1 (negative not allowed)", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    await handler(["ticker", "btc_jpy"], { "max-retries": "-1" }, "json");
    expect(mockWatchCommand).not.toHaveBeenCalled();
    expect(mockOutput).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, error: expect.stringContaining("max-retries") }),
      "json",
    );
  });

  it("rejects --max-retries=1.5 (non-integer not allowed)", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    await handler(["ticker", "btc_jpy"], { "max-retries": "1.5" }, "json");
    expect(mockWatchCommand).not.toHaveBeenCalled();
    expect(mockOutput).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, error: expect.stringContaining("max-retries") }),
      "json",
    );
  });

  it("rejects --max-retries with digits that overflow to Infinity (safe-integer guard)", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    const huge = "9".repeat(400);
    await handler(["ticker", "btc_jpy"], { "max-retries": huge }, "json");
    expect(mockWatchCommand).not.toHaveBeenCalled();
    expect(mockOutput).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, error: expect.stringContaining("safe integer") }),
      "json",
    );
  });

  it("rejects --max-retries just above Number.MAX_SAFE_INTEGER", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "ticker", "btc_jpy"];
    // 2^53 = 9007199254740992, the first integer that loses precision.
    await handler(["ticker", "btc_jpy"], { "max-retries": "9007199254740992" }, "json");
    expect(mockWatchCommand).not.toHaveBeenCalled();
    expect(mockOutput).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, error: expect.stringContaining("safe integer") }),
      "json",
    );
  });

  it("calls output() when watchCommand returns failure", async () => {
    setTTY(false);
    process.argv = ["node", "cli", "watch", "foo", "btc_jpy"];
    mockWatchCommand.mockResolvedValueOnce({ success: false, error: "bad", exitCode: 4 });
    await handler(["foo", "btc_jpy"], {}, "json");
    expect(mockOutput).toHaveBeenCalledWith({ success: false, error: "bad", exitCode: 4 }, "json");
  });
});
