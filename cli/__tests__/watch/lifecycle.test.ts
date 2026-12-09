import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type LifecycleReason, MAX_TIMER_SEC, setupLifecycle } from "../../watch/lifecycle.js";

describe("MAX_TIMER_SEC", () => {
  it("is the largest whole number of seconds setTimeout accepts (2^31-1 ms)", () => {
    expect(MAX_TIMER_SEC * 1000).toBeLessThanOrEqual(2 ** 31 - 1);
    expect((MAX_TIMER_SEC + 1) * 1000).toBeGreaterThan(2 ** 31 - 1);
  });
});

describe("setupLifecycle", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    process.removeAllListeners("SIGINT");
    process.removeAllListeners("SIGTERM");
  });

  it("fires duration timer", () => {
    const reasons: LifecycleReason[] = [];
    const h = setupLifecycle({ duration: 5, onStop: (r) => reasons.push(r) });
    vi.advanceTimersByTime(5000);
    expect(reasons).toEqual(["duration"]);
    h.teardown();
  });

  it("noteEvent triggers count stop and returns true at threshold", () => {
    const reasons: LifecycleReason[] = [];
    const h = setupLifecycle({ count: 3, onStop: (r) => reasons.push(r) });
    expect(h.noteEvent()).toBe(false);
    expect(h.noteEvent()).toBe(false);
    expect(h.noteEvent()).toBe(true);
    expect(reasons).toEqual(["count"]);
    h.teardown();
  });

  it("SIGINT triggers SIGINT reason", () => {
    const reasons: LifecycleReason[] = [];
    const h = setupLifecycle({ onStop: (r) => reasons.push(r) });
    process.emit("SIGINT");
    expect(reasons).toEqual(["SIGINT"]);
    h.teardown();
  });

  it("SIGTERM triggers SIGTERM reason", () => {
    const reasons: LifecycleReason[] = [];
    const h = setupLifecycle({ onStop: (r) => reasons.push(r) });
    process.emit("SIGTERM");
    expect(reasons).toEqual(["SIGTERM"]);
    h.teardown();
  });

  it("teardown removes SIGTERM listener too", () => {
    const before = process.listenerCount("SIGTERM");
    const h = setupLifecycle({ onStop: () => {} });
    expect(process.listenerCount("SIGTERM")).toBe(before + 1);
    h.teardown();
    expect(process.listenerCount("SIGTERM")).toBe(before);
  });

  it("only stops once", () => {
    const reasons: LifecycleReason[] = [];
    const h = setupLifecycle({ count: 1, onStop: (r) => reasons.push(r) });
    h.noteEvent();
    h.fail("max-retries");
    process.emit("SIGINT");
    expect(reasons).toEqual(["count"]);
    h.teardown();
  });

  it("teardown removes signal listeners", () => {
    const before = process.listenerCount("SIGINT");
    const h = setupLifecycle({ onStop: () => {} });
    expect(process.listenerCount("SIGINT")).toBe(before + 1);
    h.teardown();
    expect(process.listenerCount("SIGINT")).toBe(before);
  });
});
