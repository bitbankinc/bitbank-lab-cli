// `profile add` の key / secret の入力元を決める。
//
// 以前は API キー・シークレットの env（下の ENV_KEY / ENV_SECRET）が設定されていると**何も聞かずに**それを
// 登録していた。bot 用のキーを export したまま別のキー（read-only 等）を登録しようとすると、
// 貼るつもりだったキーではなく env のキーが黙って登録される。
//
// - 対話端末: env の値を使ってよいか確認する（既定は No）。No なら通常どおり入力を求める
// - 非対話（CI・パイプ）: 確認できないので従来どおり env を使う（自動化の経路を壊さない）。
//   ただし使ったことを stderr に出す
//
// 空文字の env は未設定として扱う（空のキーで確認を出しても意味がないため）。
import type { ApiCredentials } from "../../auth.js";
import type { Prompts } from "./prompt.js";
import { maskTail } from "./show.js";

export const ENV_KEY = "BITBANK_API_KEY";
export const ENV_SECRET = "BITBANK_API_SECRET";

const YES_RE = /^y(es)?$/i;

export type CredentialInput = {
  credentials: ApiCredentials;
  /** env から採った変数名。確認で断った・env が無いときは空配列 */
  fromEnv: string[];
};

export async function readCredentials(
  name: string,
  prompts: Prompts,
  interactive: boolean,
  env: NodeJS.ProcessEnv = process.env,
): Promise<CredentialInput> {
  const envKey = env[ENV_KEY] || undefined;
  const envSecret = env[ENV_SECRET] || undefined;
  const present = [envKey ? ENV_KEY : null, envSecret ? ENV_SECRET : null].filter(
    (v): v is string => v !== null,
  );

  let useEnv = present.length > 0;
  if (useEnv && interactive) {
    const hint = envKey ? ` (key ${maskTail(envKey)})` : "";
    const answer = await prompts.readVisible(
      `${present.join(" / ")} is set in the environment${hint}. Register it as "${name}"? [y/N]: `,
    );
    useEnv = YES_RE.test(answer.trim());
  } else if (useEnv) {
    process.stderr.write(`Using ${present.join(" / ")} from the environment for "${name}".\n`);
  }

  const apiKey =
    (useEnv ? envKey : undefined) ?? (await prompts.readVisible(`API key for "${name}": `));
  // 空のキーは profileAdd が「API key is required」で拒否する。secret を入力させてから
  // 拒否すると入力が無駄になるので、secret を聞く前にここで返す
  if (!apiKey) return { credentials: { apiKey, apiSecret: "" }, fromEnv: [] };
  const apiSecret =
    (useEnv ? envSecret : undefined) ?? (await prompts.readHidden(`API secret for "${name}": `));
  return { credentials: { apiKey, apiSecret }, fromEnv: useEnv ? present : [] };
}
