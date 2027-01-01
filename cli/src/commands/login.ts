import type { Context } from "../context.ts";
import { flagText } from "../flags.ts";
import { getWithToken } from "../get-with-token.ts";
import { hasFlag } from "../has-flag.ts";
import { replyField } from "../reply-field.ts";

function signInHelp(base: string): string {
  const origin = base.replace("https://apigate.dev", "https://app.apigate.dev");
  return `Create a token in the console (${origin}, Profile, API tokens), then run:\n  apigate login --token apt_…\nor pipe it:  echo "$TOKEN" | apigate login --stdin\n`;
}

async function readToken({ flags, io }: Context): Promise<string | undefined> {
  const token = flagText(flags, "token");
  if (token || !hasFlag(flags, "stdin")) return token;
  const input = await io.readStdin();
  return input.trim();
}

/** `apigate login`: checks an API token and saves it, or saves only a gateway key. */
export async function login(context: Context): Promise<number> {
  const { base, config, flags, io, save } = context;
  const token = await readToken(context);
  const gatewayKey = flagText(flags, "gateway-key");
  if (!token && gatewayKey) {
    await save({ ...config, gatewayKey, url: base });
    io.out("Saved the gateway key.\n");
    return 0;
  }
  if (!token) {
    io.out(signInHelp(base));
    return 1;
  }
  const profile = await getWithToken(context, "/api/me", token);
  await save({ ...config, token, url: base, ...(gatewayKey ? { gatewayKey } : {}) });
  io.out(`Signed in as ${String(replyField(replyField(profile, "user"), "email"))}\n`);
  return 0;
}
