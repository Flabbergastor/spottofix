"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE_SMOOTH, SPRING_LAYOUT } from "@/lib/ease";
import { IconAlert, IconCheck } from "./icons";

interface AccountTypeOption {
  value: string;
  label: string;
  role: "gov_admin" | "hoa_admin";
}

interface JurisdictionOption {
  value: string;
  label: string;
}

const ACCOUNT_TYPE_GROUPS: Array<{ group: string; options: AccountTypeOption[] }> = [
  {
    group: "Public Agencies & Utilities",
    options: [
      { value: "gov_public_works", label: "City / Municipal Public Works", role: "gov_admin" },
      { value: "gov_county_roads", label: "County Roads, Stormwater & Engineering", role: "gov_admin" },
      { value: "gov_state_dot", label: "State DOT / Highway District", role: "gov_admin" },
      { value: "gov_utility", label: "Electric, Water & Gas Utility", role: "gov_admin" },
      { value: "gov_parks", label: "Parks, Trails & Recreation Dept.", role: "gov_admin" },
      { value: "gov_traffic", label: "Traffic, Signals & Transit Authority", role: "gov_admin" },
      { value: "gov_311", label: "311 Dispatch / Constituent Services", role: "gov_admin" },
      { value: "gov_code", label: "Code Enforcement & Permitting", role: "gov_admin" },
    ],
  },
  {
    group: "Neighborhoods & Associations",
    options: [
      { value: "hoa_board", label: "HOA Board Member", role: "hoa_admin" },
      { value: "hoa_management", label: "Property / Community Management Co.", role: "hoa_admin" },
      { value: "hoa_civic_assoc", label: "Neighborhood Civic Association", role: "hoa_admin" },
    ],
  },
];

const ALL_ACCOUNT_TYPES: AccountTypeOption[] = ACCOUNT_TYPE_GROUPS.flatMap((g) => g.options);

const JURISDICTION_GROUPS: Array<{ group: string; options: JurisdictionOption[] }> = [
  {
    group: "Local (Cumming & Forsyth County, GA)",
    options: [
      { value: "city_cumming", label: "City of Cumming" },
      { value: "forsyth_county", label: "Forsyth County" },
      { value: "gdot", label: "Georgia DOT (District 1)" },
      { value: "utility", label: "Sawnee EMC / Local Utility" },
      { value: "hoa_demo", label: "Neighborhood HOA (Local)" },
    ],
  },
  {
    group: "Nationwide US Jurisdictions",
    options: [
      { value: "us_city", label: "Other US City / Municipality (311)" },
      { value: "us_county", label: "Other US County Public Works" },
      { value: "us_state_dot", label: "Other State DOT / Highway Agency" },
      { value: "us_utility", label: "Regional Electric / Water / Telecom Utility" },
      { value: "us_hoa", label: "Private Subdivision / HOA / Condo Board" },
      { value: "us_campus", label: "School District / Campus Facilities" },
      { value: "us_transit", label: "Special Improvement / Transit District" },
      { value: "regional_ops", label: "Multi-Jurisdiction / Regional Ops" },
    ],
  },
];

const ALL_JURISDICTIONS: JurisdictionOption[] = JURISDICTION_GROUPS.flatMap((g) => g.options);

const ACCOUNT_DEFAULT_JURISDICTION: Record<string, string> = {
  gov_public_works: "city_cumming",
  gov_county_roads: "forsyth_county",
  gov_state_dot: "gdot",
  gov_utility: "utility",
  gov_parks: "city_cumming",
  gov_traffic: "city_cumming",
  gov_311: "city_cumming",
  gov_code: "city_cumming",
  hoa_board: "hoa_demo",
  hoa_management: "hoa_demo",
  hoa_civic_assoc: "hoa_demo",
};

const ACCOUNT_ALLOWED_JURISDICTIONS: Record<string, Set<string>> = {
  gov_public_works: new Set(["city_cumming", "us_city", "regional_ops"]),
  gov_county_roads: new Set(["forsyth_county", "us_county", "regional_ops"]),
  gov_state_dot: new Set(["gdot", "us_state_dot", "regional_ops"]),
  gov_utility: new Set(["utility", "us_utility", "regional_ops"]),
  gov_parks: new Set(["city_cumming", "forsyth_county", "us_city", "us_county", "regional_ops"]),
  gov_traffic: new Set(["city_cumming", "forsyth_county", "gdot", "us_city", "us_county", "us_state_dot", "us_transit", "regional_ops"]),
  gov_311: new Set(["city_cumming", "forsyth_county", "us_city", "us_county", "regional_ops"]),
  gov_code: new Set(["city_cumming", "forsyth_county", "us_city", "us_county", "regional_ops"]),
  hoa_board: new Set(["hoa_demo", "us_hoa"]),
  hoa_management: new Set(["hoa_demo", "us_hoa", "us_campus"]),
  hoa_civic_assoc: new Set(["hoa_demo", "us_hoa"]),
};

export function LoginView() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [tab, setTab] = useState<"otp" | "access">("otp");

  const [email, setEmail] = useState("");
  const [otpToken, setOtpToken] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [reqName, setReqName] = useState("");
  const [reqEmail, setReqEmail] = useState("");
  const [reqOrg, setReqOrg] = useState("");
  const [reqAccountType, setReqAccountType] = useState<string>("gov_public_works");
  const [reqJurisdiction, setReqJurisdiction] = useState("city_cumming");
  const [reqServiceArea, setReqServiceArea] = useState("");
  const [shakeKey, setShakeKey] = useState(0);
  const [invalidField, setInvalidField] = useState<string | null>(null);

  useEffect(() => {
    const errParam = new URLSearchParams(window.location.search).get("error");
    if (errParam === "invalid_link" || errParam === "missing_code") {
      setError("That sign-in link has expired or is invalid. Request a fresh code below.");
    }
  }, []);

  const allowedJurisdictions = ACCOUNT_ALLOWED_JURISDICTIONS[reqAccountType];
  const filteredJurisdictionGroups = JURISDICTION_GROUPS.map((grp) => ({
    ...grp,
    options: allowedJurisdictions
      ? grp.options.filter((opt) => allowedJurisdictions.has(opt.value))
      : grp.options,
  })).filter((grp) => grp.options.length > 0);

  const handleAccountTypeChange = (nextType: string) => {
    setReqAccountType(nextType);
    const allowed = ACCOUNT_ALLOWED_JURISDICTIONS[nextType];
    if (!allowed || !allowed.has(reqJurisdiction)) {
      setReqJurisdiction(ACCOUNT_DEFAULT_JURISDICTION[nextType] ?? "city_cumming");
    }
  };

  const needsServiceArea =
    reqJurisdiction.startsWith("us_") || reqJurisdiction === "regional_ops";

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setInvalidField("otp-email");
      setShakeKey((k) => k + 1);
      setError("Please enter a valid email address.");
      return;
    }
    setInvalidField(null);
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not send code.");
      setOtpSent(true);
      setMessage(data.message || "Check your email for a sign-in link or code.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send email.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/otp", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, token: otpToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid verification code.");
      if (data.user?.verifiedAgency) {
        router.push("/admin");
      } else {
        router.push("/report");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoAdmin = async () => {
    setDemoLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/demo-admin", { method: "POST" });
      if (!res.ok) throw new Error("Could not sign in as guest.");
      router.push("/admin");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open guest portal.");
    } finally {
      setDemoLoading(false);
    }
  };

  const handleAccessRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqName.trim() || reqName.trim().length < 2) {
      setInvalidField("req-name");
      setShakeKey((k) => k + 1);
      setError("Please enter your full name.");
      return;
    }
    if (!reqEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reqEmail.trim())) {
      setInvalidField("req-email");
      setShakeKey((k) => k + 1);
      setError("Please enter a valid work or board email.");
      return;
    }
    if (!reqOrg.trim() || reqOrg.trim().length < 2) {
      setInvalidField("req-org");
      setShakeKey((k) => k + 1);
      setError("Please enter your department or HOA name.");
      return;
    }
    setInvalidField(null);
    setLoading(true);
    setError(null);
    setMessage(null);
    const chosenRole =
      ALL_ACCOUNT_TYPES.find((o) => o.value === reqAccountType) ?? ALL_ACCOUNT_TYPES[0];
    const chosenJur = ALL_JURISDICTIONS.find((o) => o.value === reqJurisdiction);
    try {
      const res = await fetch("/api/auth/request-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: reqName,
          email: reqEmail,
          organization: reqOrg,
          accountCategory: chosenRole.label,
          jurisdictionKey: reqJurisdiction,
          jurisdictionLabel: chosenJur?.label || reqJurisdiction,
          serviceArea: needsServiceArea ? reqServiceArea.trim() : undefined,
          roleRequested: chosenRole.role,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not submit request.");
      setMessage(data.message);
      setReqName("");
      setReqEmail("");
      setReqOrg("");
      setReqServiceArea("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="space-y-1.5 border-b border-[var(--border)] pb-5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
          Sign in or request agency access
        </h1>
        <p className="text-sm text-[var(--muted)]">
          Reporting an issue never requires an account. Sign in to earn verified resident badges
          or access the scoped dispatch portal.
        </p>
      </section>

      {/* Guest portal card */}
      <article className="rounded-xl border-2 border-[var(--brand)] bg-[var(--city-bg)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-mono font-semibold uppercase tracking-[0.12em] text-[var(--city-fg)]">
            Guest access
          </div>
          <h2 className="text-base font-bold text-[var(--ink)]">
            Try the agency portal as a guest
          </h2>
          <p className="text-xs text-[var(--muted)]">
            Preview agency queues, status updates, reassignment, and before-and-after repair
            checks without waiting for a .gov email.
          </p>
        </div>
        <button
          type="button"
          disabled={demoLoading}
          onClick={() => void handleDemoAdmin()}
          className="cr-lift cr-btn-shimmer inline-flex min-h-[46px] shrink-0 items-center justify-center rounded-lg bg-[var(--brand)] px-5 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)] disabled:opacity-60"
        >
          {demoLoading ? "Opening portal..." : "Continue as Guest"}
        </button>
      </article>

      <div
        role="tablist"
        aria-label="Account options"
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            setTab((prev) => (prev === "otp" ? "access" : "otp"));
            setError(null);
            setMessage(null);
          }
        }}
        className="inline-flex w-full sm:w-auto rounded-lg border border-[var(--border)] bg-[var(--subtle)] p-1 gap-1"
      >
        {(["otp", "access"] as const).map((key) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(key);
                setError(null);
                setMessage(null);
              }}
              className={`relative flex-1 sm:flex-none min-h-[42px] rounded-md px-4 text-sm font-semibold transition-colors ${
                active ? "text-[var(--brand-fg)]" : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="login-tab-pill"
                  transition={reduceMotion ? { duration: 0 } : SPRING_LAYOUT}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md bg-[var(--brand)]"
                />
              )}
              <span className="relative z-10">
                {key === "otp" ? "Email sign-in" : "Request Gov / HOA access"}
              </span>
            </button>
          );
        })}
      </div>

      {message && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-[var(--city-border)] bg-[var(--city-bg)] p-4 text-sm text-[var(--city-fg)]"
        >
          <IconCheck className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div
          key={`err-${shakeKey}`}
          role="alert"
          className="cr-error-slide flex items-start gap-2 rounded-lg border border-[var(--hazard-border)] bg-[var(--hazard-bg)] p-4 text-sm text-[var(--hazard-fg)]"
        >
          <IconAlert className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <motion.div
        layout={!reduceMotion}
        transition={{ duration: reduceMotion ? 0.12 : 0.26, ease: EASE_SMOOTH }}
        className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
      >
        <AnimatePresence mode="wait" initial={false}>
      {tab === "otp" ? (
        <motion.div
          key="tab-otp"
          initial={{ opacity: 0, y: reduceMotion ? 0 : 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.12 : 0.18 }}
          className="p-5 sm:p-6 space-y-4"
        >
          {!otpSent ? (
            <form noValidate onSubmit={(e) => void handleSendOtp(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="otp-email" className="block text-sm font-semibold text-[var(--ink)]">
                  Email address
                </label>
                <input
                  key={invalidField === "otp-email" ? `shake-${shakeKey}` : "otp-email"}
                  id="otp-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (invalidField === "otp-email") setInvalidField(null);
                  }}
                  placeholder="name@example.com"
                  className={`w-full min-h-[44px] rounded-lg border px-3.5 text-sm text-[var(--ink)] bg-[var(--surface)] ${
                    invalidField === "otp-email"
                      ? "cr-input-shake border-[var(--accent)]"
                      : "border-[var(--border-strong)]"
                  }`}
                />
                <p className="text-xs text-[var(--muted)]">
                  We send a 6-digit code and one-click sign-in link directly to your inbox.
                </p>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="cr-lift inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                {loading ? "Sending..." : "Send passwordless sign-in link"}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-4">
              <p className="text-xs text-[var(--muted)]">
                Click the magic link sent to <strong>{email}</strong>, or enter the 6-digit code
                below:
              </p>
              <div className="space-y-1.5">
                <label htmlFor="otp-code" className="block text-sm font-semibold text-[var(--ink)]">
                  6-digit verification code
                </label>
                <input
                  id="otp-code"
                  type="text"
                  required
                  value={otpToken}
                  onChange={(e) => setOtpToken(e.target.value)}
                  placeholder="123456"
                  className="w-full min-h-[44px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-sm font-mono tracking-widest text-[var(--ink)]"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[44px] rounded-lg bg-[var(--brand)] px-5 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)] disabled:opacity-60"
                >
                  {loading ? "Verifying..." : "Verify code"}
                </button>
                <button
                  type="button"
                  onClick={() => setOtpSent(false)}
                  className="min-h-[44px] rounded-lg border border-[var(--border-strong)] px-4 text-sm font-semibold text-[var(--ink)]"
                >
                  Change email
                </button>
              </div>
            </form>
          )}
        </motion.div>
      ) : (
        <motion.form
          key="tab-access"
          noValidate
          initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.12 : 0.22, ease: EASE_SMOOTH }}
          onSubmit={(e) => void handleAccessRequest(e)}
          className="p-5 sm:p-6 space-y-4"
        >
          <motion.div
            initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: 0.04 }}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4"
          >
            <div className="space-y-1.5">
              <label htmlFor="req-name" className="block text-sm font-semibold text-[var(--ink)]">
                Full name
              </label>
              <input
                key={invalidField === "req-name" ? `shake-${shakeKey}` : "req-name"}
                id="req-name"
                type="text"
                required
                value={reqName}
                onChange={(e) => {
                  setReqName(e.target.value);
                  if (invalidField === "req-name") setInvalidField(null);
                }}
                className={`w-full min-h-[44px] rounded-lg border bg-[var(--surface)] px-3 text-sm text-[var(--ink)] ${
                  invalidField === "req-name"
                    ? "cr-input-shake border-[var(--accent)]"
                    : "border-[var(--border-strong)]"
                }`}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="req-email" className="block text-sm font-semibold text-[var(--ink)]">
                Work or board email
              </label>
              <input
                key={invalidField === "req-email" ? `shake-${shakeKey}` : "req-email"}
                id="req-email"
                type="email"
                required
                value={reqEmail}
                onChange={(e) => {
                  setReqEmail(e.target.value);
                  if (invalidField === "req-email") setInvalidField(null);
                }}
                placeholder="clerk@city.gov"
                className={`w-full min-h-[44px] rounded-lg border bg-[var(--surface)] px-3 text-sm text-[var(--ink)] ${
                  invalidField === "req-email"
                    ? "cr-input-shake border-[var(--accent)]"
                    : "border-[var(--border-strong)]"
                }`}
              />
            </div>
          </motion.div>
          <motion.div
            initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: 0.08 }}
            className="space-y-1.5"
          >
            <label htmlFor="req-org" className="block text-sm font-semibold text-[var(--ink)]">
              Department or HOA name
            </label>
            <input
              key={invalidField === "req-org" ? `shake-${shakeKey}` : "req-org"}
              id="req-org"
              type="text"
              required
              value={reqOrg}
              onChange={(e) => {
                setReqOrg(e.target.value);
                if (invalidField === "req-org") setInvalidField(null);
              }}
              placeholder="City of Cumming Public Works or Neighborhood HOA"
              className={`w-full min-h-[44px] rounded-lg border bg-[var(--surface)] px-3 text-sm text-[var(--ink)] ${
                invalidField === "req-org"
                  ? "cr-input-shake border-[var(--accent)]"
                  : "border-[var(--border-strong)]"
              }`}
            />
          </motion.div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="req-role" className="block text-sm font-semibold text-[var(--ink)]">
                Account type
              </label>
              <select
                id="req-role"
                value={reqAccountType}
                onChange={(e) => handleAccountTypeChange(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
              >
                {ACCOUNT_TYPE_GROUPS.map((grp) => (
                  <optgroup key={grp.group} label={grp.group}>
                    {grp.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="req-jur" className="block text-sm font-semibold text-[var(--ink)]">
                Jurisdiction scope
              </label>
              <select
                id="req-jur"
                value={reqJurisdiction}
                onChange={(e) => setReqJurisdiction(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
              >
                {filteredJurisdictionGroups.map((grp) => (
                  <optgroup key={grp.group} label={grp.group}>
                    {grp.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>
          {needsServiceArea && (
            <div className="cr-preview-enter space-y-1.5">
              <label htmlFor="req-area" className="block text-sm font-semibold text-[var(--ink)]">
                City, state, or ZIP covered
              </label>
              <input
                id="req-area"
                type="text"
                required
                value={reqServiceArea}
                onChange={(e) => setReqServiceArea(e.target.value)}
                placeholder="e.g. Austin, TX 78701"
                className="w-full min-h-[44px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
              />
            </div>
          )}
          <p className="text-xs text-[var(--muted)]">
            Emails ending in <code>.gov</code> or <code>.us</code> are automatically badged as
            domain-verified pending approval.
          </p>
          <button
            type="submit"
            disabled={loading}
            className="cr-lift inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--brand)] px-5 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)] disabled:opacity-60"
          >
            {loading ? "Submitting..." : "Submit access request"}
          </button>
        </motion.form>
      )}
        </AnimatePresence>
      </motion.div>

      <p className="text-xs text-[var(--muted)]">
        Just reporting a pothole or broken gate?{" "}
        <Link href="/report" className="font-semibold text-[var(--brand)] hover:underline">
          Go straight to the report form (no login needed)
        </Link>
      </p>
    </div>
  );
}
