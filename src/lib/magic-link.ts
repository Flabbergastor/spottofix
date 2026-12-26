import crypto from "crypto";
import { getEnvConfig } from "@/lib/env";

export type MagicAction = "in_progress" | "resolved" | "wrong_owner";

function getSigningSecret(): string {
  const env = getEnvConfig();
  return (
    process.env.MAGIC_LINK_SECRET?.trim() ||
    env.supabaseKey ||
    env.geminiApiKey ||
    "civicroute-dev-secret-change-me"
  );
}

export function signMagicActionToken(ticketId: string, action: MagicAction): string {
  const mac = crypto
    .createHmac("sha256", getSigningSecret())
    .update(`civicroute:magic:${ticketId}:${action}`)
    .digest("base64url");
  return mac;
}

export function verifyMagicActionToken(
  ticketId: string,
  action: MagicAction,
  token: string
): boolean {
  if (!token) return false;
  const expected = signMagicActionToken(ticketId, action);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(token, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function buildMagicActionUrl(
  baseUrl: string,
  ticketId: string,
  action: MagicAction
): string {
  const token = signMagicActionToken(ticketId, action);
  const root = baseUrl.replace(/\/+$/, "");
  return `${root}/api/tickets/${ticketId}/magic-action?action=${encodeURIComponent(
    action
  )}&token=${encodeURIComponent(token)}`;
}
