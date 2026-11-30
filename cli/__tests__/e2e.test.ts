// 100行超: CLI 全体の E2E ハッピー/エラーパスを網羅
import { execFile } from "node:child_process";
import { describe, expect, it } from "vitest";

const CLI = "cli/index.ts";

function run(...args: string[]): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  return new Promise((resolve) => {
    execFile("npx", ["tsx", CLI, ...args], { timeout: 15000 }, (error, stdout, stderr) => {
      const code = error ? Number(error.code) || 1 : 0;
      resolve({ stdout, stderr, exitCode: code });
    });
  });
}

describe("CLI E2E", () => {
  it("shows global help with --help (exitCode 0)", async () => {
    const { stdout, exitCode } = await run("--help");
    expect(exitCode).toBe(0);
    expect(stdout).toContain("Usage: bitbank");
    expect(stdout).toContain("Commands:");
  });

  it("shows global help when invoked with no args", async () => {
    const { stdout, exitCode } = await run();
    expect(exitCode).toBe(0);
    expect(stdout).toContain("Usage: bitbank");
  });

  it.each([
    ["--version"],
    ["-v"],
  ])("%s prints the version and exits 0 (issue #28)", async (flag) => {
    const { stdout, exitCode } = await run(flag);
    expect(exitCode).toBe(0);
    expect(stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("--version --machine returns the standard envelope", async () => {
    const { stdout, exitCode } = await run("--version", "--machine");
    expect(exitCode).toBe(0);
    const env = JSON.parse(stdout) as { success: boolean; data: { version: string } };
    expect(env.success).toBe(true);
    expect(env.data.version).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("shows subcommand help with <command> --help", async () => {
    const { stdout, exitCode } = await run("ticker", "--help");
    expect(exitCode).toBe(0);
    expect(stdout.length).toBeGreaterThan(0);
  });

  // help は「正しい呼び出し方を知る」経路。他の入力が不正なときこそ読めないと困るので、
  // 未知フラグ・profile 解決・format 検証のいずれよりも先に返す。
  it.each([
    ["未知フラグ", ["ticker", "--help", "--no-such-flag"]],
    ["不正な profile", ["ticker", "--help", "--profile=no-such-profile-xyz"]],
    ["不正な format", ["ticker", "--help", "--format=xml"]],
  ])("--help は %s より優先される", async (_label, args) => {
    const { stdout, exitCode } = await run(...args);
    expect(exitCode).toBe(0);
    expect(stdout).toContain("Usage: bitbank ticker");
  });

  // schema 未登録のコマンドで --help がコマンド本体の実行に化けないこと。
  // group 単体 / 未知コマンドは従来どおり後段の分岐が扱う。
  it("group 単体の --help はグループ一覧を出す", async () => {
    const { stdout, exitCode } = await run("paper", "--help");
    expect(exitCode).toBe(0);
    expect(stdout).toContain("paper");
  });

  it("exits with code 4 for unknown command", async () => {
    const { stderr, exitCode } = await run("nonexistent-command");
    expect(exitCode).toBe(4);
    expect(stderr).toContain("Unknown command");
  });

  it("periodical-brief rejects an invalid --top with exit code 4 (no network)", async () => {
    const { stderr, exitCode } = await run("periodical-brief", "--top=abc");
    expect(exitCode).toBe(4);
    expect(stderr).toContain("--top must be a positive integer");
  });

  it("periodical-brief --help shows usage", async () => {
    const { stdout, exitCode } = await run("periodical-brief", "--help");
    expect(exitCode).toBe(0);
    expect(stdout).toContain("Usage: bitbank periodical-brief");
  });

  it("outputs JSON envelope on --machine for unknown command", async () => {
    const { stdout, exitCode } = await run("--machine", "nonexistent-command");
    expect(exitCode).toBe(4);
    const parsed = JSON.parse(stdout);
    expect(parsed.success).toBe(false);
    expect(parsed.error).toContain("Unknown command");
    expect(parsed.exitCode).toBe(4);
  });

  it("exits with code 4 for --format=invalid", async () => {
    const { stderr, exitCode } = await run("--format=invalid", "ticker");
    expect(exitCode).toBe(4);
    expect(stderr).toContain("Unknown format");
  });

  it("outputs --format=invalid error as JSON with --machine", async () => {
    const { stdout, exitCode } = await run("--machine", "--format=invalid", "ticker");
    expect(exitCode).toBe(4);
    const parsed = JSON.parse(stdout);
    expect(parsed.success).toBe(false);
    expect(parsed.error).toContain("Unknown format");
  });

  it("lists available commands in help output", async () => {
    const { stdout } = await run("--help");
    expect(stdout).toContain("ticker");
    expect(stdout).toContain("status");
    expect(stdout).toContain("candles");
    expect(stdout).toContain("trade <subcommand>");
  });

  it("shows trade subcommand list when invoked as 'bitbank trade'", async () => {
    const { stdout, exitCode } = await run("trade");
    expect(exitCode).toBe(0);
    expect(stdout).toContain("Usage: bitbank trade");
    expect(stdout).toContain("create-order");
  });

  it("rejects unknown trade subcommand with exit 4", async () => {
    const { stderr, exitCode } = await run("trade", "nope");
    expect(exitCode).toBe(4);
    expect(stderr).toContain("Unknown trade subcommand");
  });

  it("rejects flat invocation of trade commands (breaking change)", async () => {
    const { stderr, exitCode } = await run("create-order");
    expect(exitCode).toBe(4);
    expect(stderr).toContain("Unknown command");
  });

  it("shows trade subcommand help with 'trade <cmd> --help'", async () => {
    const { stdout, exitCode } = await run("trade", "create-order", "--help");
    expect(exitCode).toBe(0);
    expect(stdout).toContain("Usage: bitbank trade create-order");
  });

  // Regression (QA repro): trade コマンドの入力検証エラーは exit 4 (PARAM)。
  // 以前は exit 1 (GENERAL) で、bot が内部エラーと誤認してリトライしうる不具合だった。
  it("trade cancel-order without --pair exits 4 (repro #1)", async () => {
    const { stderr, exitCode } = await run("trade", "cancel-order", "--order-id=123");
    expect(exitCode).toBe(4);
    expect(stderr).toContain("pair is required");
  });

  it("trade create-order with malformed --pair exits 4 (repro #2)", async () => {
    const { stderr, exitCode } = await run(
      "trade",
      "create-order",
      "--pair=BTCJPY",
      "--side=buy",
      "--type=market",
      "--amount=0.001",
    );
    expect(exitCode).toBe(4);
    expect(stderr).toContain("pair must be like btc_jpy");
  });

  // Regression (QA): trade dry-run (既定の安全経路) を --machine で取得すると、以前は
  // 人間向け日本語テキストが stdout に出て JSON.parse が壊れた。単一 JSON envelope を期待する。
  it("trade create-order dry-run --machine emits a single JSON envelope on stdout", async () => {
    const { stdout, stderr, exitCode } = await run(
      "trade",
      "create-order",
      "--pair=btc_jpy",
      "--side=buy",
      "--type=limit",
      "--price=1000000",
      "--amount=0.0001",
      "--machine",
    );
    expect(exitCode).toBe(0);
    expect(stderr).toBe("");
    const parsed = JSON.parse(stdout);
    expect(parsed.success).toBe(true);
    expect(parsed.data.dryRun).toBe(true);
    expect(parsed.data.endpoint).toBe("/v1/user/spot/order");
    expect(stdout).not.toContain("DRY RUN");
  });

  it("trade create-order dry-run keeps the human DRY RUN box without --machine", async () => {
    const { stdout, exitCode } = await run(
      "trade",
      "create-order",
      "--pair=btc_jpy",
      "--side=buy",
      "--type=limit",
      "--price=1000000",
      "--amount=0.0001",
    );
    expect(exitCode).toBe(0);
    expect(stdout).toContain("DRY RUN");
    expect(stdout).toContain("--execute");
  });

  // Regression (QA repro): 未知/タイポの long-flag は黙殺せず PARAM(4) で弾く。
  // 以前は parseArgs が strict:false のため無警告で無視され、bot が「機械出力の
  // つもり」で人間向け出力を exit 0 で受け取り検知できなかった。
  it("rejects a typo'd flag --machien with exit 4 (repro #1)", async () => {
    const { stderr, exitCode } = await run("ticker", "btc_jpy", "--machien");
    expect(exitCode).toBe(4);
    expect(stderr).toContain("Unknown option");
    expect(stderr).toContain("--machien");
  });

  it("rejects a nonexistent flag --json with exit 4 (repro #2)", async () => {
    const { stderr, exitCode } = await run("ticker", "btc_jpy", "--json");
    expect(exitCode).toBe(4);
    expect(stderr).toContain("Unknown option");
  });

  it("emits the unknown-flag error as a JSON envelope with --machine", async () => {
    const { stdout, exitCode } = await run("--machine", "ticker", "btc_jpy", "--machien");
    expect(exitCode).toBe(4);
    const parsed = JSON.parse(stdout);
    expect(parsed.success).toBe(false);
    expect(parsed.error).toContain("Unknown option");
    expect(parsed.exitCode).toBe(4);
  });

  it("lists multiple distinct unknown flags", async () => {
    const { stderr, exitCode } = await run("ticker", "btc_jpy", "--foo", "--bar");
    expect(exitCode).toBe(4);
    expect(stderr).toContain("--foo");
    expect(stderr).toContain("--bar");
  });

  // Object.prototype 継承名（--toString 等）も黙殺せず弾く。`in` 判定だと取りこぼす回帰。
  it("rejects inherited prototype names like --toString with exit 4", async () => {
    const { stderr, exitCode } = await run("ticker", "btc_jpy", "--toString");
    expect(exitCode).toBe(4);
    expect(stderr).toContain("Unknown option");
  });

  // 現物の paper create-order に信用の flag が来たら、未知 flag のエラーに信用コマンドへの案内を添える（ADR-010）
  it("paper create-order --position-side is rejected with a pointer to create-margin-order", async () => {
    const { stderr, exitCode } = await run(
      "paper",
      "create-order",
      "--pair=btc_jpy",
      "--side=buy",
      "--type=market",
      "--amount=0.001",
      "--position-side=long",
    );
    expect(exitCode).toBe(4);
    expect(stderr).toContain("Unknown option(s): --position-side");
    expect(stderr).toContain("paper create-margin-order");
  });

  // 本番の trade create-order も同じ（ADR-009 決定 1）。現物の注文として黙って通さない
  it("trade create-order --position-side is rejected with a pointer to create-margin-order", async () => {
    const { stderr, exitCode } = await run(
      "trade",
      "create-order",
      "--pair=btc_jpy",
      "--side=sell",
      "--type=market",
      "--amount=0.001",
      "--position-side=long",
    );
    expect(exitCode).toBe(4);
    expect(stderr).toContain("Unknown option(s): --position-side");
    expect(stderr).toContain("trade create-margin-order");
  });

  // 信用の dry-run は手数料を見積らないので API を叩かずに出せる（認証も不要）
  it("trade create-margin-order dry-run shows the operation label without calling the API", async () => {
    const { stdout, exitCode } = await run(
      "trade",
      "create-margin-order",
      "--pair=btc_jpy",
      "--side=buy",
      "--position-side=short",
      "--type=market",
      "--amount=0.001",
    );
    expect(exitCode).toBe(0);
    expect(stdout).toContain("操作: ショート返済（buy × short）");
    expect(stdout).toContain("--confirm=I-UNDERSTAND-CREATE-MARGIN-ORDER");
  });

  // 正常系の非回帰: 正規 flag は従来どおり受理する（schema は network 不要で exit 0）。
  it("still accepts --format=table on a valid command (exit 0)", async () => {
    const { stderr, exitCode } = await run("schema", "--format=table");
    expect(exitCode).toBe(0);
    expect(stderr).not.toContain("Unknown option");
  });

  it("still accepts --machine on a valid command (exit 0)", async () => {
    const { exitCode } = await run("schema", "--machine");
    expect(exitCode).toBe(0);
  });

  // short-flag は対象外。未定義の short flag は従来どおり黙って無視し、PARAM にしない。
  it("does not flag short flags (-m) as unknown options", async () => {
    const { stderr, exitCode } = await run("ticker", "btc_jpy", "-m");
    expect(stderr).not.toContain("Unknown option");
    expect(exitCode).not.toBe(4);
  });

  // `--` 区切り後は positional 扱い。--json は unknown option ではなく pair として渡る。
  it("treats flags after -- as positionals, not unknown options", async () => {
    const { stderr, exitCode } = await run("ticker", "--", "--json");
    expect(stderr).not.toContain("Unknown option");
    expect(stderr).toContain("pair must be like btc_jpy");
    expect(exitCode).toBe(4);
  });

  const describeE2E = process.env.TEST_E2E === "1" ? describe : describe.skip;

  describeE2E("live API (TEST_E2E=1)", () => {
    it("status command returns exchange statuses in a meta envelope", async () => {
      const { stdout, exitCode } = await run("status");
      expect(exitCode).toBe(0);
      const { success, data, meta } = JSON.parse(stdout);
      expect(success).toBe(true);
      expect(Array.isArray(data)).toBe(true);
      expect(data[0]).toHaveProperty("pair");
      expect(data[0]).toHaveProperty("status");
      // 既定 json も envelope + 取得コンテキストを返す（PR4）
      expect(meta.request.command).toBe("status");
      expect(meta.source).toBe("public");
      expect(meta.timezone).toBe("UTC");
      expect(meta.returnedRows).toBe(data.length);
      expect(typeof meta.fetchedAt).toBe("string");
    });

    it("pairs command returns pair settings in a meta envelope", async () => {
      const { stdout, exitCode } = await run("pairs");
      expect(exitCode).toBe(0);
      const { success, data } = JSON.parse(stdout);
      expect(success).toBe(true);
      expect(Array.isArray(data)).toBe(true);
      expect(data[0]).toHaveProperty("name");
    });
  });
});
