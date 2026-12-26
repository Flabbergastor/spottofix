import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  deriveUserIdFromEmail,
  encodeMagicLoginToken,
  encodeOtpChallenge,
  encodeSession,
  OTP_CHALLENGE_COOKIE,
  otpChallengeCookieOptions,
  sessionCookieOptions,
  verifyOtpChallenge,
} from "@/lib/auth-session";
import { sendBrevoAuthEmail } from "@/lib/brevo-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { UserRole } from "@/lib/types";

export const dynamic = "force-dynamic";

const SendOtpSchema = z.object({
  email: z.string().email("Enter a valid email address."),
});

const VerifyOtpSchema = z.object({
  email: z.string().email(),
  token: z.string().min(4).max(10),
});

export async function POST(req: NextRequest) {
  let body: z.infer<typeof SendOtpSchema>;
  try {
    body = SendOtpSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof z.ZodError ? err.issues[0]?.message : "Invalid email." },
      { status: 400 }
    );
  }

  const email = body.email.trim().toLowerCase();
  const code = crypto.randomInt(100000, 1000000).toString();
  const magicToken = encodeMagicLoginToken(email);
  const magicLinkUrl = `${req.nextUrl.origin}/auth/callback?token=${encodeURIComponent(magicToken)}`;

  const sendResult = await sendBrevoAuthEmail({
    to: email,
    code,
    magicLinkUrl,
  });

  if (!sendResult.ok) {
    return NextResponse.json(
      { error: sendResult.error || "Could not send verification email." },
      { status: 502 }
    );
  }

  const res = NextResponse.json({
    ok: true,
    provider: "brevo",
    message: "Check your inbox for your one-click sign-in link or 6-digit code.",
  });
  const challengeOpts = otpChallengeCookieOptions();
  res.cookies.set(challengeOpts.name, encodeOtpChallenge(email, code), challengeOpts);
  return res;
}

export async function PUT(req: NextRequest) {
  let body: z.infer<typeof VerifyOtpSchema>;
  try {
    body = VerifyOtpSchema.parse(await req.json());
  } catch {
    return NextResponse.json(
      { error: "Enter your email and 6-digit verification code." },
      { status: 400 }
    );
  }

  const email = body.email.trim().toLowerCase();
  const rawChallenge = req.cookies.get(OTP_CHALLENGE_COOKIE)?.value;
  if (!verifyOtpChallenge(rawChallenge, email, body.token)) {
    return NextResponse.json(
      { error: "Invalid or expired verification code. Request a new code to continue." },
      { status: 401 }
    );
  }

  let role: UserRole = "resident";
  let jurisdictionKey: string | null = null;
  let verifiedAgency = false;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data: invite } = await supabase
      .from("admin_invites")
      .select("id,role,jurisdiction_key")
      .eq("email", email)
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();

    if (invite) {
      role = invite.role as UserRole;
      jurisdictionKey = invite.jurisdiction_key;
      verifiedAgency = true;
      await supabase
        .from("admin_invites")
        .update({ used_at: new Date().toISOString() })
        .eq("id", invite.id);
    }
  }

  const sessionPayload = {
    userId: deriveUserIdFromEmail(email),
    email,
    role,
    jurisdictionKey,
    verifiedAgency,
  };

  const res = NextResponse.json({ user: sessionPayload, provider: "brevo" });
  const sessOpts = sessionCookieOptions();
  res.cookies.set(sessOpts.name, encodeSession(sessionPayload), sessOpts);
  res.cookies.set(OTP_CHALLENGE_COOKIE, "", { ...otpChallengeCookieOptions(), maxAge: 0 });
  return res;
}
