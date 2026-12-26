import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyMagicActionToken, type MagicAction } from "@/lib/magic-link";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const ActionSchema = z.enum(["in_progress", "resolved", "wrong_owner"]);

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.redirect(
      new URL("/ticket-updated?error=invalid_ticket", req.nextUrl.origin)
    );
  }

  const actionRaw = req.nextUrl.searchParams.get("action") || "";
  const token = req.nextUrl.searchParams.get("token") || "";
  const parsedAction = ActionSchema.safeParse(actionRaw);

  if (!parsedAction.success) {
    return NextResponse.redirect(
      new URL("/ticket-updated?error=invalid_action", req.nextUrl.origin)
    );
  }

  const action: MagicAction = parsedAction.data;
  if (!verifyMagicActionToken(id, action, token)) {
    return NextResponse.redirect(
      new URL("/ticket-updated?error=invalid_token", req.nextUrl.origin)
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.redirect(
      new URL("/ticket-updated?error=unavailable", req.nextUrl.origin)
    );
  }

  const nextStatus =
    action === "in_progress"
      ? "in_progress"
      : action === "resolved"
        ? "resolved"
        : "needs_verification";

  const updateFields: Record<string, unknown> = {
    status: nextStatus,
    updated_by: "Office Magic Link",
    updated_at: new Date().toISOString(),
  };

  if (action === "wrong_owner") {
    updateFields.verification_reason =
      "Assigned office flagged this report as wrong owner via email magic link.";
  }

  const { data: updated, error } = await supabase
    .from("tickets")
    .update(updateFields)
    .eq("id", id)
    .select("ticket_code,status,routed_entity_name,title")
    .single();

  if (error || !updated) {
    return NextResponse.redirect(
      new URL("/ticket-updated?error=not_found", req.nextUrl.origin)
    );
  }

  const target = new URL("/ticket-updated", req.nextUrl.origin);
  target.searchParams.set("code", updated.ticket_code);
  target.searchParams.set("status", updated.status);
  target.searchParams.set("entity", updated.routed_entity_name);
  target.searchParams.set("title", updated.title);
  return NextResponse.redirect(target);
}
