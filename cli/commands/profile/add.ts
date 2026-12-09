import { EXIT } from "../../exit-codes.js";
import { nowIso } from "../../paper-state.js";
import { updateProfiles } from "../../profiles-mutate.js";
import { loadProfiles, type ProfilesFile } from "../../profiles-store.js";
import type { Result } from "../../types.js";
import { defaultPrompts, type Prompts } from "./prompt.js";
import { readCredentials } from "./read-credentials.js";
import { maskTail } from "./show.js";

const NAME_RE = /^[A-Za-z0-9._-]+$/;

export type ProfileAddArgs = {
  name: string;
  description?: string;
  setDefault?: boolean;
};

export type ProfileAddResult = {
  added: string;
  default: boolean;
  /** 登録したキーの末尾 4 文字。意図したキーかをその場で見比べるため */
  keyMasked: string;
  /** env から採った変数名（read-credentials.ts の ENV_KEY / ENV_SECRET）。入力したときは空 */
  fromEnv: string[];
  description?: string;
};

export async function profileAdd(
  args: ProfileAddArgs,
  prompts: Prompts = defaultPrompts,
  interactive: boolean = process.stdin.isTTY === true,
): Promise<Result<ProfileAddResult>> {
  const { name } = args;
  if (!NAME_RE.test(name) || name.startsWith(".") || name.includes("..")) {
    return { success: false, error: "Invalid profile name", exitCode: EXIT.PARAM };
  }

  // 早期 duplicate check（prompt を発火させないための UX 最適化）。
  // 本当の race-safe な重複検査は updateProfiles 内 mutator で行う。
  const initial = loadProfiles();
  if (!initial.success) return initial;
  if (Object.hasOwn(initial.data.profiles, name)) {
    return { success: false, error: `Profile "${name}" already exists`, exitCode: EXIT.PARAM };
  }

  const input = await readCredentials(name, prompts, interactive);
  const key = input.credentials.apiKey;
  if (!key) return { success: false, error: "API key is required", exitCode: EXIT.PARAM };
  const secret = input.credentials.apiSecret;
  if (!secret) return { success: false, error: "API secret is required", exitCode: EXIT.PARAM };

  let isDefault = false;
  const result = updateProfiles((current) => {
    if (Object.hasOwn(current.profiles, name)) {
      return { success: false, error: `Profile "${name}" already exists`, exitCode: EXIT.PARAM };
    }
    // 最初の 1 件は自動で default にする。default が無いままだと private コマンドが
    // 「profile add してください」と返し、登録した直後の利用者が止まるため。
    // 2 件目以降は --default を付けたときだけ切り替える（既存の default を黙って奪わない）
    const isFirst = Object.keys(current.profiles).length === 0;
    const next: ProfilesFile = {
      version: 1,
      default: args.setDefault || isFirst ? name : current.default,
      profiles: {
        ...current.profiles,
        [name]: { key, secret, description: args.description, createdAt: nowIso() },
      },
    };
    isDefault = next.default === name;
    return { success: true, data: next };
  });
  if (!result.success) return result;

  return {
    success: true,
    data: {
      added: name,
      default: isDefault,
      keyMasked: maskTail(key),
      fromEnv: input.fromEnv,
      description: args.description,
    },
  };
}
