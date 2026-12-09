// 100行超: profile add の env 経路（対話で確認する / 非対話は env を使って通知する / 空 env /
// 片方だけの env）を、プロンプトの呼ばれ方と保存内容の両方で 1 ファイルに並べて検証するため。
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { profileAdd } from "../../commands/profile/add.js";
import { loadProfiles } from "../../profiles-store.js";
import type { Result } from "../../types.js";

function unwrap<T>(r: Result<T>): T {
  if (!r.success) throw new Error(`Expected success, got error: ${r.error}`);
  return r.data;
}

/** 呼ばれたプロンプト文言を記録する。visible は順に answers を返す */
function recordingPrompts(answers: string[], hidden = "promptedSecret") {
  const asked: string[] = [];
  return {
    asked,
    prompts: {
      readVisible: async (p: string) => {
        asked.push(p);
        return answers.shift() ?? "";
      },
      readHidden: async (p: string) => {
        asked.push(p);
        return hidden;
      },
    },
  };
}

describe("profile add: credentials from env", () => {
  let dir: string;
  const saved: Record<string, string | undefined> = {};
  const VARS = ["BITBANK_PROFILES_PATH", "BITBANK_API_KEY", "BITBANK_API_SECRET"];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "profile-add-env-"));
    for (const k of VARS) saved[k] = process.env[k];
    process.env.BITBANK_PROFILES_PATH = join(dir, "profiles.json");
    process.env.BITBANK_API_KEY = "envKeyAAAA";
    process.env.BITBANK_API_SECRET = "envSecretBBBB";
  });

  afterEach(() => {
    for (const k of VARS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  const stored = () => unwrap(loadProfiles()).profiles.tax;

  it("interactive: asks first and, by default (empty answer), prompts for new credentials", async () => {
    const { asked, prompts } = recordingPrompts(["", "typedKeyCCCC"], "typedSecret");
    const data = unwrap(await profileAdd({ name: "tax" }, prompts, true));
    expect(asked[0]).toContain("BITBANK_API_KEY / BITBANK_API_SECRET");
    expect(asked[0]).toContain("****AAAA");
    expect(asked[0]).not.toContain("envKeyAAAA");
    expect(asked[0]).toContain("[y/N]");
    expect(asked).toHaveLength(3);
    expect(stored().key).toBe("typedKeyCCCC");
    expect(stored().secret).toBe("typedSecret");
    expect(data.fromEnv).toEqual([]);
    expect(data.keyMasked).toBe("****CCCC");
  });

  it("interactive: answering y registers the env credentials without further prompts", async () => {
    const { asked, prompts } = recordingPrompts(["y"]);
    const data = unwrap(await profileAdd({ name: "tax" }, prompts, true));
    expect(asked).toHaveLength(1);
    expect(stored().key).toBe("envKeyAAAA");
    expect(stored().secret).toBe("envSecretBBBB");
    expect(data.fromEnv).toEqual(["BITBANK_API_KEY", "BITBANK_API_SECRET"]);
    expect(data.keyMasked).toBe("****AAAA");
  });

  it("interactive: only the key in env + y uses it and still prompts for the secret", async () => {
    delete process.env.BITBANK_API_SECRET;
    const { asked, prompts } = recordingPrompts(["yes"], "typedSecret");
    const data = unwrap(await profileAdd({ name: "tax" }, prompts, true));
    expect(asked[0]).toContain("BITBANK_API_KEY is set");
    expect(asked[1]).toContain("API secret");
    expect(stored().key).toBe("envKeyAAAA");
    expect(stored().secret).toBe("typedSecret");
    expect(data.fromEnv).toEqual(["BITBANK_API_KEY"]);
  });

  it("non-interactive: uses env as before and reports it on stderr", async () => {
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const { asked, prompts } = recordingPrompts([]);
    const data = unwrap(await profileAdd({ name: "tax" }, prompts, false));
    expect(asked).toEqual([]);
    expect(stored().key).toBe("envKeyAAAA");
    expect(data.fromEnv).toEqual(["BITBANK_API_KEY", "BITBANK_API_SECRET"]);
    const notice = err.mock.calls.map((c) => String(c[0])).join("");
    expect(notice).toContain("from the environment");
    expect(notice).not.toContain("envKeyAAAA");
    expect(notice).not.toContain("envSecretBBBB");
  });

  it("an empty API key is rejected before the secret is asked for", async () => {
    delete process.env.BITBANK_API_KEY;
    delete process.env.BITBANK_API_SECRET;
    const { asked, prompts } = recordingPrompts([""]);
    const r = await profileAdd({ name: "tax" }, prompts, true);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error).toBe("API key is required");
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("API key");
  });

  it("empty env values count as unset: no confirmation, straight to the prompts", async () => {
    process.env.BITBANK_API_KEY = "";
    process.env.BITBANK_API_SECRET = "";
    const { asked, prompts } = recordingPrompts(["typedKeyDDDD"]);
    const data = unwrap(await profileAdd({ name: "tax" }, prompts, true));
    expect(asked[0]).toContain("API key");
    expect(asked).toHaveLength(2);
    expect(data.fromEnv).toEqual([]);
  });
});
