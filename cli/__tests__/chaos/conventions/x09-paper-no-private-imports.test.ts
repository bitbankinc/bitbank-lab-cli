import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";

/** Match imports of forbidden modules.
 * Order matters: list `http-private-post` before `http-private` so the
 * longer alternative wins (otherwise `.../http-private-post.js` is captured
 * as `http-private`). `\bauth` anchors on a word boundary so unrelated names
 * like "oauth" or "authority" do not match.
 * Type-only imports (`import type ...`) are erased at compile time and
 * cannot make API calls, so they're excluded.
 */
const FORBIDDEN_RE =
  "from ['\\\"][^'\\\"]*/(http-private-post|http-private|\\bauth)(\\.js)?['\\\"]";

function grepForbidden(paths: string[]): string[] {
  const joined = paths.join(" ");
  const out = execSync(
    `grep -rEn ${JSON.stringify(FORBIDDEN_RE)} ${joined} --include="*.ts" | grep -vE "^[^:]*:[0-9]+:import type " || true`,
    { encoding: "utf-8" },
  ).trim();
  return out ? out.split("\n") : [];
}

describe("Chaos X-09: paper uses only public ticker / candles (no private/trade API)", () => {
  it("cli/commands/paper/ does not import http-private / http-private-post / auth", () => {
    const hits = grepForbidden(["cli/commands/paper/"]);
    expect(
      hits,
      `paper commands must not touch private API (see CLAUDE.md "paper" 例外節 / .claude/rules/commands.md):\n${hits.join("\n")}`,
    ).toEqual([]);
  });

  it("cli/paper-*.ts does not import http-private / http-private-post / auth", () => {
    const helpers = execSync('find cli/ -maxdepth 1 -name "paper-*.ts"', { encoding: "utf-8" })
      .trim()
      .split("\n")
      .filter(Boolean);
    expect(helpers.length, "expected to discover cli/paper-*.ts helpers").toBeGreaterThan(0);
    const hits = grepForbidden(helpers);
    expect(
      hits,
      `paper helpers must not touch private API (see CLAUDE.md "paper" 例外節):\n${hits.join("\n")}`,
    ).toEqual([]);
  });

  // paper の信用（ADR-010）の計算本体。上の 2 つの範囲（cli/commands/paper/ と
  // cli/paper-*.ts）の外にあるので、ここを足さないと新しいコードに検査が効かない。
  it("cli/paper-margin/ does not import http-private / http-private-post / auth", () => {
    const files = execSync('find cli/paper-margin -name "*.ts"', { encoding: "utf-8" })
      .trim()
      .split("\n")
      .filter(Boolean);
    expect(files.length, "expected to discover cli/paper-margin/*.ts").toBeGreaterThan(0);
    const hits = grepForbidden(["cli/paper-margin/"]);
    expect(
      hits,
      `paper margin must not touch private API (see ADR-010 決定 1):\n${hits.join("\n")}`,
    ).toEqual([]);
  });

  // paper dashboard（ADR-011）。paper の各コマンドの関数を呼ぶだけで、上の範囲の外にある。
  it("cli/paper-dashboard/ does not import http-private / http-private-post / auth", () => {
    const files = execSync('find cli/paper-dashboard -name "*.ts"', { encoding: "utf-8" })
      .trim()
      .split("\n")
      .filter(Boolean);
    expect(files.length, "expected to discover cli/paper-dashboard/*.ts").toBeGreaterThan(0);
    const hits = grepForbidden(["cli/paper-dashboard/"]);
    expect(
      hits,
      `paper dashboard must not touch private API (see ADR-011):\n${hits.join("\n")}`,
    ).toEqual([]);
  });
});
