import { Resend } from "resend";
import { getEnvConfig } from "@/lib/env";
import { buildMagicActionUrl } from "@/lib/magic-link";

export type EmailDeliveryMode =
  | "brevo_live"
  | "resend_live"
  | "simulated_outbox";

export interface SendDispatchEmailParams {
  ticketId?: string;
  baseUrl?: string;
  ticketCode: string;
  title: string;
  routedEntityName: string;
  recipient: string;
  channel: string;
  address: string;
  payload: Record<string, unknown>;
  verified?: boolean;
}

export interface SendDispatchEmailResult {
  deliveryMode: EmailDeliveryMode;
  externalId: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatChannelLabel(channel: string): string {
  if (channel === "open311_json") return "Open311 GeoReport v2 JSON";
  if (channel === "hoa_ccr_email") return "CC&R-Cited HOA Email";
  if (channel === "utility_dot_report") return "GDOT / Utility Report";
  return channel;
}

function buildEmailContent(params: SendDispatchEmailParams): {
  subject: string;
  textContent: string;
  htmlContent: string;
} {
  const prefix = params.verified ? "CivicRoute Verified" : "CivicRoute";
  const subject =
    typeof params.payload.subject === "string" && !params.verified
      ? params.payload.subject
      : `[${prefix} ${params.ticketCode}] ${params.title}`;

  const bodyText =
    typeof params.payload.body === "string"
      ? params.payload.body
      : JSON.stringify(params.payload, null, 2);

  const channelLabel = formatChannelLabel(params.channel);

  const actionRoot =
    params.baseUrl?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "http://localhost:3000";

  const magicLinks = params.ticketId
    ? {
        inProgress: buildMagicActionUrl(actionRoot, params.ticketId, "in_progress"),
        resolved: buildMagicActionUrl(actionRoot, params.ticketId, "resolved"),
        wrongOwner: buildMagicActionUrl(actionRoot, params.ticketId, "wrong_owner"),
      }
    : null;

  const magicTextBlock = magicLinks
    ? [
        "",
        "One-click status updates (live on /map and /activity):",
        `- Mark In Progress: ${magicLinks.inProgress}`,
        `- Mark Resolved: ${magicLinks.resolved}`,
        `- Flag Wrong Owner: ${magicLinks.wrongOwner}`,
      ].join("\n")
    : "";

  const magicHtmlBlock = magicLinks
    ? `<div style="margin-top:20px;padding:14px 16px;background-color:#F7F5F0;border:1px solid #C6C1B5;border-radius:8px;">
        <div style="font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#49555D;font-weight:700;margin-bottom:10px;">One-Click Live Status Update</div>
        <table role="presentation" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:6px 0;margin-left:-6px;">
          <tr>
            <td><a href="${escapeHtml(magicLinks.inProgress)}" style="display:inline-block;padding:9px 14px;background-color:#8F5100;color:#FFFFFF;text-decoration:none;border-radius:6px;font-size:12px;font-weight:700;">Mark In Progress</a></td>
            <td><a href="${escapeHtml(magicLinks.resolved)}" style="display:inline-block;padding:9px 14px;background-color:#145A46;color:#FFFFFF;text-decoration:none;border-radius:6px;font-size:12px;font-weight:700;">Mark Resolved</a></td>
            <td><a href="${escapeHtml(magicLinks.wrongOwner)}" style="display:inline-block;padding:9px 14px;background-color:#FFFFFF;color:#B83B17;border:1px solid #B83B17;text-decoration:none;border-radius:6px;font-size:12px;font-weight:700;">Flag Wrong Owner</a></td>
          </tr>
        </table>
      </div>`
    : "";

  const textContent = [
    `${prefix} Dispatch Notice`,
    `Ticket: ${params.ticketCode}`,
    `Intended Office: ${params.routedEntityName} (${params.recipient})`,
    `Channel: ${channelLabel}`,
    `Location: ${params.address}`,
    "",
    bodyText,
    magicTextBlock,
  ].join("\n");

  const htmlContent = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:#F7F5F0;color:#172026;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background-color:#FFFFFF;border:1px solid #C6C1B5;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="background-color:#145A46;color:#FFFFFF;padding:18px 24px;">
          <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;opacity:0.85;font-weight:600;">${escapeHtml(prefix)}</div>
          <h1 style="margin:6px 0 0;font-size:20px;line-height:1.25;font-weight:700;">${escapeHtml(params.title)}</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:20px 24px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;line-height:1.5;border-collapse:collapse;">
            <tr>
              <td style="padding:6px 0;color:#49555D;width:130px;font-weight:600;">Ticket Code</td>
              <td style="padding:6px 0;color:#172026;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(params.ticketCode)}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;color:#49555D;font-weight:600;">Intended Office</td>
              <td style="padding:6px 0;color:#172026;font-weight:600;">${escapeHtml(params.routedEntityName)}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;color:#49555D;font-weight:600;">Recipient</td>
              <td style="padding:6px 0;color:#172026;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;">${escapeHtml(params.recipient)}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;color:#49555D;font-weight:600;">Format</td>
              <td style="padding:6px 0;color:#172026;">${escapeHtml(channelLabel)}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;color:#49555D;font-weight:600;">Location</td>
              <td style="padding:6px 0;color:#172026;">${escapeHtml(params.address)}</td>
            </tr>
          </table>
          <div style="margin-top:18px;padding:14px 16px;background-color:#ECE8DF;border:1px solid #C6C1B5;border-radius:8px;">
            <div style="font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#49555D;font-weight:600;margin-bottom:8px;">Prepared Dispatch Payload</div>
            <pre style="margin:0;white-space:pre-wrap;word-break:break-word;font-size:12px;line-height:1.5;color:#172026;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(bodyText)}</pre>
          </div>
          ${magicHtmlBlock}
          <p style="margin:18px 0 0;font-size:12px;color:#49555D;line-height:1.5;">
            Sent to your configured test dispatch inbox by CivicRoute so demo reports never email live municipal or HOA offices.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, textContent, htmlContent };
}

/**
 * Sends a CivicRoute-branded transactional email via Brevo (preferred) or
 * Resend (secondary fallback) to the configured DISPATCH_TEST_EMAIL inbox.
 * Tagged with ["civicroute", channel] so shared Brevo logs stay separate from BeeHood.
 */
export async function sendDispatchEmail(
  params: SendDispatchEmailParams
): Promise<SendDispatchEmailResult> {
  const env = getEnvConfig();
  const { subject, textContent, htmlContent } = buildEmailContent(params);

  if (env.brevoConfigured) {
    try {
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": env.brevoApiKey,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          sender: {
            name: env.brevoSenderName,
            email: env.brevoSenderEmail,
          },
          to: [{ email: env.dispatchTestEmail }],
          subject,
          htmlContent,
          textContent,
          tags: ["civicroute", params.channel],
        }),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        console.error("[Brevo error]", response.status, errText);
        return { deliveryMode: "simulated_outbox", externalId: null };
      }

      const data = (await response.json().catch(() => ({}))) as {
        messageId?: string;
      };
      return {
        deliveryMode: "brevo_live",
        externalId: data.messageId ?? null,
      };
    } catch (err) {
      console.error("[Brevo exception]", err);
      return { deliveryMode: "simulated_outbox", externalId: null };
    }
  }

  if (env.resendConfigured) {
    try {
      const resend = new Resend(env.resendApiKey);
      const res = await resend.emails.send({
        from: env.resendFromEmail,
        to: [env.dispatchTestEmail],
        subject,
        text: textContent,
        html: htmlContent,
      });

      if (res.error) {
        console.error("[Resend error]", res.error);
        return { deliveryMode: "simulated_outbox", externalId: null };
      }

      return {
        deliveryMode: "resend_live",
        externalId: res.data?.id ?? null,
      };
    } catch (err) {
      console.error("[Resend exception]", err);
      return { deliveryMode: "simulated_outbox", externalId: null };
    }
  }

  return { deliveryMode: "simulated_outbox", externalId: null };
}
