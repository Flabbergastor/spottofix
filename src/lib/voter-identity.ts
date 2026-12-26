import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest, NextResponse } from "next/server";
import { readSession } from "@/lib/auth-session";
import { getEnvConfig } from "@/lib/env";

export const VOTER_COOKIE_NAME = "civicroute_voter";
const VOTER_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

export interface VoterIdentity {
  voterKey: string;
  fingerprintHash: string;
  newCookieValue: string | null;
}

function getVoterSecret(): string {
  const env = getEnvConfig();
  return (
    process.env.VOTER_SECRET?.trim() ||
    env.supabaseKey ||
    env.geminiApiKey ||
    "civicroute-voter-dev-secret"
  );
}

function signVoterId(voterId: string): string {
  return crypto
    .createHmac("sha256", getVoterSecret())
    .update(`civicroute:voter:${voterId}`)
    .digest("base64url");
}

function verifyVoterCookie(raw: string | undefined): string | null {
  if (!raw || !raw.includes(".")) return null;
  const [voterId, sig] = raw.split(".");
  if (!voterId || !sig) return null;
  const expected = signVoterId(voterId);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return voterId;
}

function buildFingerprintHash(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for") || "";
  const ip = forwarded.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  const ua = req.headers.get("user-agent") || "unknown";
  const lang = req.headers.get("accept-language") || "";
  return crypto
    .createHash("sha256")
    .update(`${getVoterSecret()}|${ip}|${ua}|${lang}`)
    .digest("hex");
}

export async function resolveVoterIdentity(
  req: NextRequest
): Promise<VoterIdentity> {
  const fingerprintHash = buildFingerprintHash(req);
  const session = await readSession();

  if (session?.userId) {
    return {
      voterKey: `user:${session.userId}`,
      fingerprintHash,
      newCookieValue: null,
    };
  }

  const existingId = verifyVoterCookie(req.cookies.get(VOTER_COOKIE_NAME)?.value);
  if (existingId) {
    return {
      voterKey: `cookie:${existingId}`,
      fingerprintHash,
      newCookieValue: null,
    };
  }

  const freshId = crypto.randomUUID();
  return {
    voterKey: `cookie:${freshId}`,
    fingerprintHash,
    newCookieValue: `${freshId}.${signVoterId(freshId)}`,
  };
}

export function attachVoterCookie(
  res: NextResponse,
  identity: VoterIdentity
): NextResponse {
  if (identity.newCookieValue) {
    res.cookies.set(VOTER_COOKIE_NAME, identity.newCookieValue, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: VOTER_COOKIE_MAX_AGE,
    });
  }
  return res;
}

export async function getConfirmedTicketIds(
  supabase: SupabaseClient,
  ticketIds: string[],
  identity: VoterIdentity
): Promise<Set<string>> {
  if (ticketIds.length === 0) return new Set();

  const { data, error } = await supabase
    .from("ticket_confirmations")
    .select("ticket_id")
    .in("ticket_id", ticketIds)
    .or(`voter_key.eq.${identity.voterKey},fingerprint_hash.eq.${identity.fingerprintHash}`);

  if (error || !data) {
    return new Set();
  }

  return new Set(
    (data as Array<{ ticket_id: string }>).map((row) => row.ticket_id)
  );
}
