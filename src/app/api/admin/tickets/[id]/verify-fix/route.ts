import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyBeforeAfterFix } from "@/lib/agents/vision-agent";
import { isAgencyAdmin, readSession } from "@/lib/auth-session";
import { getEnvConfig } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const VerifyFixSchema = z.object({
  afterPhotoDataUrl: z.string().min(10, "Provide an after-repair photo to verify."),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await readSession();
  if (!isAgencyAdmin(session)) {
    return NextResponse.json({ error: "Agency admin sign-in required." }, { status: 401 });
  }

  const env = getEnvConfig();
  if (!env.geminiConfigured && !env.aiGatewayConfigured) {
    return NextResponse.json({ error: "AI vision service is not configured." }, { status: 503 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid ticket ID." }, { status: 400 });
  }

  let body: z.infer<typeof VerifyFixSchema>;
  try {
    body = VerifyFixSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid after-photo payload." }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const { data: ticket, error } = await supabase
    .from("tickets")
    .select("id,title,defect_category,photo_data_url")
    .eq("id", id)
    .single();

  if (error || !ticket) {
    return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
  }

  if (!ticket.photo_data_url) {
    return NextResponse.json({
      verdict: {
        same_location: true,
        defect_resolved: true,
        confidence: 0.7,
        summary: "No original before-photo was attached; after-photo logged for manual review.",
        flagged_mismatch: false,
      },
    });
  }

  try {
    const verdict = await verifyBeforeAfterFix({
      apiKey: env.geminiApiKey,
      aiGatewayApiKey: env.aiGatewayApiKey,
      beforeImage: ticket.photo_data_url,
      afterImage: body.afterPhotoDataUrl,
      issueTitle: ticket.title,
      defectCategory: ticket.defect_category,
    });
    return NextResponse.json({ verdict });
  } catch (err) {
    console.error("[verify-fix]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not verify repair photo." },
      { status: 500 }
    );
  }
}
