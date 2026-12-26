import crypto from "crypto";
import { cookies } from "next/headers";
import { getEnvConfig } from "@/lib/env";
import type { UserRole } from "@/lib/types";

export const SESSION_COOKIE_NAME = "civicroute_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export interface SessionPayload {
  userId: string;
  email: string;
  fullName?: string;
  role: UserRole;
  jurisdictionKey: string | null;
  verifiedAgency: boolean;
  isDemo?: boolean;
  exp?: number;
}

function getSessionSecret(): string {
  const env = getEnvConfig();
  return (
    process.env.SESSION_SECRET?.trim() ||
    env.supabaseKey ||
    env.geminiApiKey ||
    "civicroute-session-dev-secret"
  );
}

function signPayload(encoded: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(`civicroute:session:${encoded}`)
    .digest("base64url");
}

export function encodeSession(payload: SessionPayload): string {
  const full: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function decodeSession(raw: string | undefined | null): SessionPayload | null {
  if (!raw || !raw.includes(".")) return null;
  const [encoded, sig] = raw.split(".");
  if (!encoded || !sig) return null;

  const expected = signPayload(encoded);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!parsed.email || !parsed.role) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function readSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  return decodeSession(store.get(SESSION_COOKIE_NAME)?.value);
}

export function sessionCookieOptions() {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export function isAgencyAdmin(session: SessionPayload | null): boolean {
  if (!session) return false;
  return (
    session.verifiedAgency &&
    (session.role === "gov_admin" ||
      session.role === "hoa_admin" ||
      session.role === "super_admin")
  );
}

export const OTP_CHALLENGE_COOKIE = "civicroute_otp_challenge";
const OTP_TTL_SECONDS = 15 * 60;

function hashOtpCode(email: string, code: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(`civicroute:otp:${email.trim().toLowerCase()}:${code.trim()}`)
    .digest("hex");
}

function signToken(prefix: string, encoded: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(`${prefix}:${encoded}`)
    .digest("base64url");
}

export function encodeOtpChallenge(email: string, code: string): string {
  const normalized = email.trim().toLowerCase();
  const payload = {
    email: normalized,
    codeHash: hashOtpCode(normalized, code),
    exp: Math.floor(Date.now() / 1000) + OTP_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${signToken("civicroute:otp-cookie", encoded)}`;
}

export function verifyOtpChallenge(
  rawCookie: string | undefined | null,
  email: string,
  code: string
): boolean {
  if (!rawCookie || !rawCookie.includes(".")) return false;
  const [encoded, sig] = rawCookie.split(".");
  if (!encoded || !sig) return false;

  const expectedSig = signToken("civicroute:otp-cookie", encoded);
  const a = Buffer.from(expectedSig, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { email?: string; codeHash?: string; exp?: number };
    const normalized = email.trim().toLowerCase();
    if (!parsed.email || parsed.email !== normalized) return false;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return false;
    if (!parsed.codeHash) return false;

    const expectedHash = hashOtpCode(normalized, code);
    const ha = Buffer.from(expectedHash, "utf8");
    const hb = Buffer.from(parsed.codeHash, "utf8");
    return ha.length === hb.length && crypto.timingSafeEqual(ha, hb);
  } catch {
    return false;
  }
}

export function otpChallengeCookieOptions() {
  return {
    name: OTP_CHALLENGE_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: OTP_TTL_SECONDS,
  };
}

export function encodeMagicLoginToken(email: string): string {
  const payload = {
    email: email.trim().toLowerCase(),
    purpose: "magic_login" as const,
    exp: Math.floor(Date.now() / 1000) + OTP_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${signToken("civicroute:magic-login", encoded)}`;
}

export function decodeMagicLoginToken(
  token: string | undefined | null
): { email: string } | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;

  const expectedSig = signToken("civicroute:magic-login", encoded);
  const a = Buffer.from(expectedSig, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { email?: string; purpose?: string; exp?: number };
    if (parsed.purpose !== "magic_login" || !parsed.email) return null;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { email: parsed.email.trim().toLowerCase() };
  } catch {
    return null;
  }
}

export function deriveUserIdFromEmail(email: string): string {
  const hex = crypto
    .createHash("sha256")
    .update(`civicroute:user:${email.trim().toLowerCase()}`)
    .digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
