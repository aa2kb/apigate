import { appOrigin } from "./urls";

/** Public page the OAuth callback ends on. It says only "waiting" or "connected": nothing about the account or integration. */
export function connectDoneUrl(
  env: { PUBLIC_URL: string; APP_URL?: string },
  result: "connected" | "waiting",
): string {
  return `${appOrigin(env)}/connect/done${result === "connected" ? "?ok=1" : ""}`;
}
