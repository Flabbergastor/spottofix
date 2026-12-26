import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sendBrevoAccessRequestEmail } from "@/lib/brevo-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const RequestAccessSchema = z.object({
  email: z.string().email("Enter a valid work or board email."),
  fullName: z.string().min(2).max(120),
  organization: z.string().min(2).max(180),
  accountCategory: z.string().min(2).max(120).optional(),
  jurisdictionKey: z.string().min(2).max(60),
  jurisdictionLabel: z.string().min(2).max(120).optional(),
  serviceArea: z.string().max(120).optional(),
  roleRequested: z.enum(["gov_admin", "hoa_admin"]),
});

export async function POST(req: NextRequest) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  let body: z.infer<typeof RequestAccessSchema>;
  try {
    body = RequestAccessSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof z.ZodError ? err.issues[0]?.message : "Invalid request." },
      { status: 400 }
    );
  }

  const email = body.email.trim().toLowerCase();
  const domain = email.split("@")[1] || "";
  const domainVerified = /\.gov$|\.us$/i.test(domain);
  const status = domainVerified ? "domain_verified_pending" : "pending_board_verification";

  const orgParts = [body.organization.trim()];
  if (body.accountCategory?.trim()) {
    orgParts.push(`(${body.accountCategory.trim()})`);
  }
  if (body.serviceArea?.trim()) {
    orgParts.push(`· ${body.serviceArea.trim()}`);
  }
  const combinedOrg = orgParts.join(" ").slice(0, 220);

  const { data, error } = await supabase
    .from("agency_access_requests")
    .insert({
      email,
      full_name: body.fullName.trim(),
      organization: combinedOrg,
      jurisdiction_key: body.jurisdictionKey,
      role_requested: body.roleRequested,
      domain_verified: domainVerified,
      status,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Could not submit access request: ${error.message}` },
      { status: 500 }
    );
  }

  const emailResult = await sendBrevoAccessRequestEmail({
    to: email,
    fullName: body.fullName.trim(),
    organization: body.organization.trim(),
    accountCategory:
      body.accountCategory?.trim() ||
      (body.roleRequested === "gov_admin"
        ? "Government / Public Works"
        : "HOA Board / Management"),
    jurisdictionLabel: body.jurisdictionLabel?.trim() || body.jurisdictionKey,
    serviceArea: body.serviceArea?.trim() || undefined,
    domainVerified,
  });

  return NextResponse.json({
    request: data,
    domainVerified,
    confirmationEmailed: emailResult.ok,
    message: domainVerified
      ? `Domain verified (.gov/.us). Your agency access request is queued for final approval${
          emailResult.ok ? " and a confirmation email is on the way." : "."
        }`
      : `Submitted for manual board verification${
          emailResult.ok ? " (confirmation email sent)" : ""
        }. You can preview the workflow anytime using a guest account.`,
  });
}
