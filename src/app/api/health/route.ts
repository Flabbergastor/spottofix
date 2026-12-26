import { NextResponse } from "next/server";
import { getEnvConfig } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { HealthStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const env = getEnvConfig();
  const setupNotes: string[] = [];
  let postgisReady = false;
  let boundaryCount = 0;
  let policyCount = 0;

  if (!env.supabaseConfigured) {
    setupNotes.push(
      "Add NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to .env.local."
    );
  }
  if (!env.geminiConfigured) {
    setupNotes.push("Add GEMINI_API_KEY to .env.local for Vision and pgvector embeddings.");
  }
  if (env.brevoKeyPresent && !env.brevoConfigured) {
    setupNotes.push(
      "Brevo API key is loaded; add DISPATCH_TEST_EMAIL to .env.local to send live test dispatches."
    );
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const [bRes, pRes] = await Promise.all([
      supabase
        .from("jurisdiction_boundaries")
        .select("id", { count: "exact" })
        .limit(1),
      supabase
        .from("policy_documents")
        .select("id", { count: "exact" })
        .limit(1),
    ]);

    if (bRes.error || bRes.status >= 400) {
      setupNotes.push(
        "Run supabase/migrations/001_civicroute_schema.sql and 002_seed_ga_boundaries.sql in Supabase SQL Editor."
      );
    } else {
      postgisReady = true;
      boundaryCount = bRes.count ?? 0;
      if (boundaryCount === 0) {
        setupNotes.push(
          "Run supabase/migrations/002_seed_ga_boundaries.sql to load Cumming / Forsyth / Atlanta PostGIS polygons."
        );
      }
    }

    if (!pRes.error && pRes.status < 400) {
      policyCount = pRes.count ?? 0;
      if (policyCount === 0) {
        setupNotes.push(
          "Run npm run seed:policies to embed ordinances and CC&Rs into pgvector."
        );
      }
    }
  }

  const status: HealthStatus = {
    supabaseConfigured: env.supabaseConfigured,
    postgisReady,
    boundaryCount,
    policyCount,
    geminiConfigured: env.geminiConfigured,
    aiGatewayConfigured: env.aiGatewayConfigured,
    brevoKeyPresent: env.brevoKeyPresent,
    brevoConfigured: env.brevoConfigured,
    resendConfigured: env.resendConfigured,
    missingVars: env.missingVars,
    setupNotes,
  };

  return NextResponse.json(status);
}
