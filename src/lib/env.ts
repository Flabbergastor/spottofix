export function getEnvConfig() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const aiGatewayApiKey = process.env.AI_GATEWAY_API_KEY?.trim() || "";
  const brevoApiKey = process.env.BREVO_API_KEY?.trim() || "";
  const brevoSenderEmail =
    process.env.BREVO_SENDER_EMAIL?.trim() || "hellonatrik@gmail.com";
  const brevoSenderName =
    process.env.BREVO_SENDER_NAME?.trim() || "CivicRoute Dispatch";
  const resendApiKey = process.env.RESEND_API_KEY?.trim() || "";
  const dispatchTestEmail = process.env.DISPATCH_TEST_EMAIL?.trim() || "";
  const resendFromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() || "CivicRoute Dispatch <onboarding@resend.dev>";

  const missingVars: string[] = [];
  if (!supabaseUrl) missingVars.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!supabaseServiceRoleKey && !supabaseAnonKey) {
    missingVars.push("SUPABASE_SERVICE_ROLE_KEY");
  }
  if (!geminiApiKey) missingVars.push("GEMINI_API_KEY");

  return {
    supabaseUrl,
    supabaseKey: supabaseServiceRoleKey || supabaseAnonKey,
    hasServiceRole: Boolean(supabaseServiceRoleKey),
    geminiApiKey,
    aiGatewayApiKey,
    brevoApiKey,
    brevoSenderEmail,
    brevoSenderName,
    resendApiKey,
    dispatchTestEmail,
    resendFromEmail,
    supabaseConfigured: Boolean(supabaseUrl && (supabaseServiceRoleKey || supabaseAnonKey)),
    geminiConfigured: Boolean(geminiApiKey),
    aiGatewayConfigured: Boolean(aiGatewayApiKey),
    brevoKeyPresent: Boolean(brevoApiKey),
    brevoConfigured: Boolean(brevoApiKey && dispatchTestEmail),
    resendConfigured: Boolean(resendApiKey && dispatchTestEmail),
    missingVars,
  };
}
