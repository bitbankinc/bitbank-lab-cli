import type { ApiCredentials } from "./auth.js";
import { EXIT } from "./exit-codes.js";
import { loadProfiles } from "./profiles-store.js";
import type { Result } from "./types.js";

export type { ApiCredentials };

const NOT_CONFIGURED =
  "BITBANK API credentials are not configured. " +
  "Add a profile with `bitbank profile add <name>`, " +
  'or set "BITBANK_API_KEY" and "BITBANK_API_SECRET" environment variables.';

/** profile は登録済みだが default が解決できないときの案内。NOT_CONFIGURED の
 * 「profile add」案内を出すと、登録済みの利用者に重ねて登録させてしまうため分ける。
 * profile 名は利用者が付けたラベルで secret ではない（BITBANK_PROFILE の案内と同じく列挙する）。 */
function noUsableDefault(defaultName: string | null, names: string[]): string {
  const head =
    defaultName === null
      ? "No default profile is set in profiles.json"
      : `Default profile "${defaultName}" not found in profiles.json`;
  return (
    `${head} (registered: ${names.join(", ")}). ` +
    "Run `bitbank profile set-default <name>`, or pass `--profile=<name>`."
  );
}

function lookup(profiles: Record<string, { key: string; secret: string }>, name: string) {
  // Object.hasOwn で prototype 経由（"__proto__"/"toString" 等）を弾く
  if (!Object.hasOwn(profiles, name)) return undefined;
  return profiles[name];
}

/** Credential resolution for the no-flag path: BITBANK_PROFILE env → profiles.json
 * default → legacy "BITBANK_API_KEY"/"BITBANK_API_SECRET" env vars.
 * The `--profile=<name>` CLI flag is NOT handled here: cli/startup-credentials.ts
 * (resolveStartupCredentials) resolves the flag directly against profiles.json /
 * .env.<name> and only calls this function when no flag was given. The flag does
 * not pass through BITBANK_PROFILE, so callers must go via resolveStartupCredentials
 * to honor `--profile` — calling this directly would ignore it. */
export function resolveCredentials(): Result<ApiCredentials> {
  const profileName = process.env.BITBANK_PROFILE;
  if (profileName) {
    const file = loadProfiles();
    if (!file.success) return { success: false, error: file.error, exitCode: EXIT.AUTH };
    const p = lookup(file.data.profiles, profileName);
    if (!p) {
      const names = Object.keys(file.data.profiles);
      const avail = names.length > 0 ? names.join(", ") : "(none)";
      return {
        success: false,
        error: `Profile "${profileName}" not found in profiles.json. Available: ${avail}`,
        exitCode: EXIT.AUTH,
      };
    }
    return { success: true, data: { apiKey: p.key, apiSecret: p.secret } };
  }
  const file = loadProfiles();
  if (file.success && file.data.default) {
    const p = lookup(file.data.profiles, file.data.default);
    if (p) return { success: true, data: { apiKey: p.key, apiSecret: p.secret } };
  }
  const apiKey = process.env.BITBANK_API_KEY;
  const apiSecret = process.env.BITBANK_API_SECRET;
  if (apiKey && apiSecret) return { success: true, data: { apiKey, apiSecret } };
  const names = file.success ? Object.keys(file.data.profiles) : [];
  if (file.success && names.length > 0) {
    const error = noUsableDefault(file.data.default, names);
    return { success: false, error, exitCode: EXIT.AUTH };
  }
  return { success: false, error: NOT_CONFIGURED, exitCode: EXIT.AUTH };
}
