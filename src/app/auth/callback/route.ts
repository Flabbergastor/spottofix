import { NextRequest, NextResponse } from "next/server";
import {
  decodeMagicLoginToken,
  deriveUserIdFromEmail,
  encodeSession,
  OTP_CHALLENGE_COOKIE,
  otpChallengeCookieOptions,
  sessionCookieOptions,
} from "@/lib/auth-session";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { UserRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  const verified = decodeMagicLoginToken(token);

  if (!verified) {
    return NextResponse.redirect(
      new URL("/login?error=invalid_link", req.nextUrl.origin)
    );
  }

  const email = verified.email;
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

  const redirectPath = sessionPayload.verifiedAgency ? "/admin" : "/report";
  const res = NextResponse.redirect(new URL(redirectPath, req.nextUrl.origin));
  const sessOpts = sessionCookieOptions();
  res.cookies.set(sessOpts.name, encodeSession(sessionPayload), sessOpts);
  res.cookies.set(OTP_CHALLENGE_COOKIE, "", { ...otpChallengeCookieOptions(), maxAge: 0 });
  return res;
}
