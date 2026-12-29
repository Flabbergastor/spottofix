import { getSupabaseAdmin } from "@/lib/supabase";
import type { UserRole } from "@/lib/types";

export interface ResolvedAccess {
  role: UserRole;
  jurisdictionKey: string | null;
  verifiedAgency: boolean;
}

/**
 * Decides the role for an email whose ownership was just verified (code or link).
 * Agency access persists across sign-ins: any invite ever issued to the email
 * (used or not) or any submitted agency access request grants admin access,
 * so signing in again never drops the user back to a resident account.
 */
export async function resolveAccessForEmail(email: string): Promise<ResolvedAccess> {
  const fallback: ResolvedAccess = {
    role: "resident",
    jurisdictionKey: null,
    verifiedAgency: false,
  };
  const supabase = getSupabaseAdmin();
  if (!supabase) return fallback;

  const { data: invite } = await supabase
    .from("admin_invites")
    .select("id,role,jurisdiction_key,used_at,expires_at")
    .eq("email", email)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (invite) {
    const stillValid =
      Boolean(invite.used_at) ||
      !invite.expires_at ||
      new Date(invite.expires_at).getTime() > Date.now();
    if (stillValid) {
      if (!invite.used_at) {
        await supabase
          .from("admin_invites")
          .update({ used_at: new Date().toISOString() })
          .eq("id", invite.id);
      }
      return {
        role: invite.role as UserRole,
        jurisdictionKey: invite.jurisdiction_key,
        verifiedAgency: true,
      };
    }
  }

  const { data: request } = await supabase
    .from("agency_access_requests")
    .select("role_requested,jurisdiction_key")
    .eq("email", email)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (request) {
    return {
      role: request.role_requested as UserRole,
      jurisdictionKey: request.jurisdiction_key,
      verifiedAgency: true,
    };
  }

  return fallback;
}
