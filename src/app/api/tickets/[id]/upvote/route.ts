import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { maybeAutoDispatchTicket } from "@/lib/auto-dispatch";
import { getSupabaseAdmin } from "@/lib/supabase";
import { type TicketRecord } from "@/lib/types";
import { attachVoterCookie, resolveVoterIdentity } from "@/lib/voter-identity";

export const dynamic = "force-dynamic";

const IdSchema = z.string().uuid();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const { id } = await context.params;
  if (!IdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid ticket ID." }, { status: 400 });
  }

  const identity = await resolveVoterIdentity(req);

  const { data, error } = await supabase.rpc("confirm_ticket_once", {
    p_ticket_id: id,
    p_voter_key: identity.voterKey,
    p_fingerprint_hash: identity.fingerprintHash,
    p_photo_data_url: null,
    p_note: null,
  });

  if (error || !Array.isArray(data) || !data[0]) {
    return NextResponse.json(
      { error: `Could not confirm ticket: ${error?.message || "Unknown"}` },
      { status: 500 }
    );
  }

  const row = data[0] as {
    already_confirmed: boolean;
    ticket_row: TicketRecord;
  };

  if (row.already_confirmed) {
    const res = NextResponse.json(
      {
        alreadyConfirmed: true,
        error: "You have already confirmed this report.",
        ticket: { ...row.ticket_row, confirmed_by_me: true },
        confirmationThreshold: row.ticket_row.confirmation_threshold || 15,
      },
      { status: 409 }
    );
    return attachVoterCookie(res, identity);
  }

  const outcome = await maybeAutoDispatchTicket(
    supabase,
    row.ticket_row,
    req.nextUrl.origin
  );

  const res = NextResponse.json({
    ticket: { ...outcome.ticket, confirmed_by_me: true },
    alreadyConfirmed: false,
    autoDispatched: outcome.autoDispatched,
    deliveryMode: outcome.deliveryMode,
    confirmationThreshold: outcome.ticket.confirmation_threshold || 15,
  });
  return attachVoterCookie(res, identity);
}
