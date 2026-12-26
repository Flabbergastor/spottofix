import type { SupabaseClient } from "@supabase/supabase-js";
import { sendDispatchEmail, type EmailDeliveryMode } from "@/lib/email-dispatch";
import type { TicketRecord } from "@/lib/types";

export interface AutoDispatchOutcome {
  autoDispatched: boolean;
  ticket: TicketRecord;
  deliveryMode: EmailDeliveryMode | null;
}

/**
 * Checks whether a ticket awaiting community confirmation has reached its
 * resident confirmation threshold (default 3). When reached, flips status to
 * 'dispatched', sends the Brevo/Resend email with signed magic links, and logs
 * the delivery inside dispatch_logs.
 */
export async function maybeAutoDispatchTicket(
  supabase: SupabaseClient,
  ticket: TicketRecord,
  baseUrl: string
): Promise<AutoDispatchOutcome> {
  const threshold = ticket.confirmation_threshold || 15;
  if (ticket.status !== "pending_confirmations" || ticket.upvotes < threshold) {
    return {
      autoDispatched: false,
      ticket,
      deliveryMode: null,
    };
  }

  const { data: updated, error: updateError } = await supabase
    .from("tickets")
    .update({
      status: "dispatched",
      updated_by: `Community Threshold (${ticket.upvotes}/${threshold})`,
      updated_at: new Date().toISOString(),
    })
    .eq("id", ticket.id)
    .select("*")
    .single();

  if (updateError || !updated) {
    console.error("[auto-dispatch update]", updateError);
    return { autoDispatched: false, ticket, deliveryMode: null };
  }

  const payloadObj =
    updated.dispatch_payload && typeof updated.dispatch_payload === "object"
      ? (updated.dispatch_payload as Record<string, unknown>)
      : {};
  const recipient =
    typeof payloadObj.to === "string"
      ? payloadObj.to
      : typeof payloadObj.recipient === "string"
        ? payloadObj.recipient
        : "office@civicroute.local";

  const delivery = await sendDispatchEmail({
    ticketId: updated.id,
    baseUrl,
    ticketCode: updated.ticket_code,
    title: updated.title,
    routedEntityName: updated.routed_entity_name,
    recipient,
    channel: updated.dispatch_format,
    address: updated.address,
    payload: payloadObj,
  });

  await supabase.from("dispatch_logs").insert({
    ticket_id: updated.id,
    channel: updated.dispatch_format,
    recipient,
    delivery_mode: delivery.deliveryMode,
    status: "delivered",
    payload: updated.dispatch_payload,
    external_id: delivery.externalId,
  });

  return {
    autoDispatched: true,
    ticket: updated as TicketRecord,
    deliveryMode: delivery.deliveryMode,
  };
}
