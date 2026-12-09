// paper dashboard（ADR-011）の定期取得。前回の取得が終わってから interval 秒待って次を始める
// （setInterval だと取得が遅いときに重なる）。ブラウザのタブの数に関係なく、API を叩く頻度はここで決まる。
export type Poller = {
  /** 次の取得を予約しない。取得の途中なら、その取得が終わるまで待つ（state の書き込みの途中で抜けない） */
  stop: () => Promise<void>;
};

export function startPolling(refresh: () => Promise<void>, intervalSec: number): Poller {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let current: Promise<void> = Promise.resolve();
  const loop = (): void => {
    current = refresh()
      // store.refresh は失敗を欄の error に変えて返すので通常ここには来ない。来ても取得の予約は続ける
      .catch((e) => {
        process.stderr.write(`Warning: dashboard refresh failed: ${String(e)}\n`);
      })
      .then(() => {
        if (!stopped) timer = setTimeout(loop, intervalSec * 1000);
      });
  };
  loop();
  return {
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      return current;
    },
  };
}
