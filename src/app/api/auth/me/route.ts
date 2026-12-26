import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth-session";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await readSession();
  return NextResponse.json({ user: session });
}
