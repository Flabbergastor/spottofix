import { NextResponse } from "next/server";
import { encodeSession, sessionCookieOptions } from "@/lib/auth-session";

export const dynamic = "force-dynamic";

export async function POST() {
  const payload = {
    userId: "demo-judge-admin",
    email: "guest@civicroute.local",
    fullName: "Guest Municipal Ops Reviewer",
    role: "super_admin" as const,
    jurisdictionKey: null,
    verifiedAgency: true,
    isDemo: true,
  };

  const res = NextResponse.json({ user: payload });
  res.cookies.set(sessionCookieOptions().name, encodeSession(payload), sessionCookieOptions());
  return res;
}
