import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnvConfig } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase";

const WatchSchema = z.object({
  email: z.string().email().max(180),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || id.length < 4) {
    return NextResponse.json({ error: "Invalid report ID." }, { status: 400 });
  }

  let parsedBody: z.infer<typeof WatchSchema>;
  try {
    parsedBody = WatchSchema.parse(await req.json());
  } catch {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Service unavailable." }, { status: 503 });
  }

  const { data: ticket, error: fetchErr } = await supabase
    .from("tickets")
    .select("id,ticket_code,title,status,routed_entity_name,address")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr || !ticket) {
    return NextResponse.json({ error: "Report not found." }, { status: 404 });
  }

  const email = parsedBody.email.trim().toLowerCase();
  await supabase
    .from("tickets")
    .update({ reporter_email: email })
    .eq("id", ticket.id);

  const env = getEnvConfig();
  const origin =
    req.nextUrl.origin ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "http://localhost:3000";
  const trackUrl = `${origin}/map?ticket=${encodeURIComponent(ticket.ticket_code)}`;

  let emailed = false;
  if (env.brevoApiKey) {
    try {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": env.brevoApiKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          sender: {
            name: "CivicRoute",
            email: env.brevoSenderEmail || "hellonatrik@gmail.com",
          },
          to: [{ email }],
          subject: `[CivicRoute] Tracking link for ${ticket.ticket_code}`,
          htmlContent: `<div style="font-family:system-ui,sans-serif;line-height:1.5;color:#172026">
            <h2 style="margin:0 0 8px">Tracking ${ticket.ticket_code}</h2>
            <p style="margin:0 0 12px">You'll receive updates for <strong>${ticket.title}</strong> (${ticket.address}).</p>
            <p style="margin:0 0 16px">Assigned office: <strong>${ticket.routed_entity_name}</strong></p>
            <a href="${trackUrl}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#145A46;color:#fff;text-decoration:none;font-weight:600">View live report status</a>
          </div>`,
          tags: ["civicroute-watch"],
        }),
      });
      emailed = res.ok;
    } catch {
      emailed = false;
    }
  }

  return NextResponse.json({
    ok: true,
    ticketCode: ticket.ticket_code,
    trackUrl,
    emailed,
  });
}
