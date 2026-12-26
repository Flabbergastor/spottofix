import { getEnvConfig } from "@/lib/env";

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function postBrevoEmail(payload: {
  to: string;
  subject: string;
  textContent: string;
  htmlContent: string;
  tags: string[];
}): Promise<{ ok: boolean; error?: string; messageId?: string }> {
  const env = getEnvConfig();
  if (!env.brevoApiKey) {
    return { ok: false, error: "Email service is not configured on the server." };
  }

  const senderEmail = env.brevoSenderEmail || "hellonatrik@gmail.com";
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": env.brevoApiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: "CivicRoute", email: senderEmail },
        to: [{ email: payload.to }],
        subject: payload.subject,
        textContent: payload.textContent,
        htmlContent: payload.htmlContent,
        tags: payload.tags,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error("[Brevo auth error]", res.status, body.slice(0, 180));
      return {
        ok: false,
        error: "Could not send verification email right now. Please try again.",
      };
    }

    const json = (await res.json().catch(() => ({}))) as { messageId?: string };
    return { ok: true, messageId: json.messageId };
  } catch (err) {
    console.error("[Brevo auth exception]", err);
    return {
      ok: false,
      error: "Could not reach the email service. Please try again.",
    };
  }
}

export async function sendBrevoAuthEmail(params: {
  to: string;
  code: string;
  magicLinkUrl: string;
}) {
  const safeUrl = escapeHtml(params.magicLinkUrl);
  const safeCode = escapeHtml(params.code);

  const htmlContent = `
    <div style="font-family:Public Sans,system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#172026;background:#f7f5f0;border:1px solid #c6c1b5;border-radius:12px;">
      <div style="font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#145A46;margin-bottom:8px;">CivicRoute</div>
      <h1 style="font-size:20px;line-height:1.25;margin:0 0 12px;">Your CivicRoute sign-in code</h1>
      <p style="font-size:14px;line-height:1.5;color:#49555d;margin:0 0 18px;">
        Enter this 6-digit code in CivicRoute, or click the button below to sign in instantly. This link and code expire in 15 minutes.
      </p>
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:28px;font-weight:700;letter-spacing:0.22em;text-align:center;padding:14px 16px;background:#ffffff;border:1px solid #c6c1b5;border-radius:8px;color:#172026;margin:0 0 18px;">
        ${safeCode}
      </div>
      <a href="${safeUrl}" style="display:inline-block;background:#145A46;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:8px;">
        Sign in to CivicRoute
      </a>
      <p style="font-size:12px;color:#49555d;margin:18px 0 0;">
        If you did not request this sign-in email, you can safely ignore it.
      </p>
    </div>
  `;

  const textContent = [
    "Your CivicRoute sign-in code",
    "",
    `Code: ${params.code}`,
    "",
    `Or click this link to sign in (expires in 15 minutes):`,
    params.magicLinkUrl,
    "",
    "If you did not request this email, you can safely ignore it.",
  ].join("\n");

  return postBrevoEmail({
    to: params.to,
    subject: `${params.code} is your CivicRoute sign-in code`,
    textContent,
    htmlContent,
    tags: ["civicroute-auth"],
  });
}

export async function sendBrevoAccessRequestEmail(params: {
  to: string;
  fullName: string;
  organization: string;
  accountCategory: string;
  jurisdictionLabel: string;
  serviceArea?: string;
  domainVerified: boolean;
}) {
  const statusLabel = params.domainVerified
    ? "Domain verified (.gov/.us) — queued for final approval"
    : "Submitted for manual board verification";
  const areaLine = params.serviceArea
    ? `<li><strong>Service area:</strong> ${escapeHtml(params.serviceArea)}</li>`
    : "";

  const htmlContent = `
    <div style="font-family:Public Sans,system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#172026;background:#f7f5f0;border:1px solid #c6c1b5;border-radius:12px;">
      <div style="font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#145A46;margin-bottom:8px;">CivicRoute</div>
      <h1 style="font-size:19px;line-height:1.25;margin:0 0 12px;">Agency access request received</h1>
      <p style="font-size:14px;line-height:1.5;color:#49555d;margin:0 0 14px;">
        Hi ${escapeHtml(params.fullName)}, we received your request to access the CivicRoute agency portal.
      </p>
      <ul style="font-size:13px;line-height:1.6;padding-left:18px;margin:0 0 16px;color:#172026;">
        <li><strong>Organization:</strong> ${escapeHtml(params.organization)}</li>
        <li><strong>Role type:</strong> ${escapeHtml(params.accountCategory)}</li>
        <li><strong>Jurisdiction scope:</strong> ${escapeHtml(params.jurisdictionLabel)}</li>
        ${areaLine}
        <li><strong>Status:</strong> ${escapeHtml(statusLabel)}</li>
      </ul>
      <p style="font-size:12px;color:#49555d;margin:0;">
        You can reply to this message if you need to add supporting agency or HOA board details.
      </p>
    </div>
  `;

  const textContent = [
    `Hi ${params.fullName},`,
    "",
    "We received your request to access the CivicRoute agency portal.",
    `Organization: ${params.organization}`,
    `Role type: ${params.accountCategory}`,
    `Jurisdiction scope: ${params.jurisdictionLabel}`,
    params.serviceArea ? `Service area: ${params.serviceArea}` : null,
    `Status: ${statusLabel}`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  return postBrevoEmail({
    to: params.to,
    subject: `CivicRoute agency access request received (${params.organization})`,
    textContent,
    htmlContent,
    tags: ["civicroute-auth", "civicroute-access-request"],
  });
}
