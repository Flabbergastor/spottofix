import { NextRequest, NextResponse } from "next/server";
import {
  decodeMagicLoginToken,
  deriveUserIdFromEmail,
  encodeSession,
  OTP_CHALLENGE_COOKIE,
  otpChallengeCookieOptions,
  sessionCookieOptions,
} from "@/lib/auth-session";
import { resolveAccessForEmail } from "@/lib/resolve-access";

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
  const { role, jurisdictionKey, verifiedAgency } = await resolveAccessForEmail(email);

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
