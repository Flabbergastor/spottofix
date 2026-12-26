"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EASE_SMOOTH } from "@/lib/ease";
import { IconCheck, IconClose, IconCopy } from "./icons";

export interface FallbackPacketData {
  ticketCode: string;
  title: string;
  address: string;
  lat?: number;
  lng?: number;
  entityName: string;
  entityType: string;
  recipient: string;
  citation?: string;
  summary?: string;
}

function buildPhoneScript(data: FallbackPacketData): string {
  const loc = data.address ? `near ${data.address}` : "in your service area";
  const coords =
    typeof data.lat === "number" && typeof data.lng === "number"
      ? ` (GPS: ${data.lat.toFixed(5)}, ${data.lng.toFixed(5)})`
      : "";
  const cite = data.citation ? ` This falls under ${data.citation}.` : "";
  return `Hello, I'm calling to report a maintenance issue ${loc}${coords}: ${data.title}.${cite} I have a reference ID (${data.ticketCode}) and photo evidence prepared through CivicRoute. Could you confirm which crew or department handles this repair and share a tracking number? Thank you.`;
}

function buildMailtoHref(data: FallbackPacketData, origin: string): string {
  const coords =
    typeof data.lat === "number" && typeof data.lng === "number"
      ? `${data.lat.toFixed(5)}, ${data.lng.toFixed(5)}`
      : "See attached link";
  const subject = `[CivicRoute ${data.ticketCode}] ${data.title}`;
  const body = [
    `Hello ${data.entityName},`,
    "",
    `I am reporting the following issue verified via CivicRoute:`,
    `- Issue: ${data.title}`,
    `- Reference: ${data.ticketCode}`,
    `- Location: ${data.address}`,
    `- Coordinates: ${coords}`,
    data.citation ? `- Policy / Ordinance reference: ${data.citation}` : null,
    data.summary ? `\nSummary:\n${data.summary}` : null,
    "",
    `View report on map: ${origin}/map?ticket=${encodeURIComponent(data.ticketCode)}`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  const to = data.recipient.includes("@") ? data.recipient : "";
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function FallbackPacketModal({
  packet,
  onClose,
}: {
  packet: FallbackPacketData | null;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!packet) return;
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [packet, onClose]);

  if (!mounted) return null;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    });
  };

  return createPortal(
    <AnimatePresence>
      {packet && (
        <motion.div
          key="fallback-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fallback-packet-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key="fallback-panel"
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: reduceMotion ? 0 : 0.22, ease: EASE_SMOOTH }}
            className="relative z-[60] flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
              <div className="min-w-0">
                <div className="font-mono text-xs text-[var(--muted)]">
                  Send myself · {packet.ticketCode}
                </div>
                <h2
                  id="fallback-packet-title"
                  className="text-base font-bold text-[var(--ink)] truncate"
                >
                  Actionable follow-up packet
                </h2>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label="Close packet modal"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--subtle)]"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <p className="text-[var(--muted)] leading-relaxed">
                This office does not accept automated 311 API submissions yet. Use any
                option below to send or follow up directly with{" "}
                <strong className="text-[var(--ink)]">{packet.entityName}</strong>.
              </p>

              {/* (a) Pre-filled email */}
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
                <div className="font-semibold text-[var(--ink)]">
                  1. Pre-filled email draft
                </div>
                <p className="text-[var(--muted)]">
                  Includes coordinates, reference ID{packet.citation ? `, and ${packet.citation}` : ""}.
                </p>
                <a
                  href={buildMailtoHref(packet, origin)}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[var(--brand)] px-4 font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
                >
                  Open in email app
                </a>
              </div>

              {/* (b) 30-second phone script */}
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--ink)]">
                    2. 30-second phone script
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText("script", buildPhoneScript(packet))}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
                  >
                    {copiedKey === "script" ? (
                      <>
                        <IconCheck className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <IconCopy className="w-3.5 h-3.5" />
                        <span>Copy script</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="rounded border border-[var(--border)] bg-[var(--surface)] p-2.5 leading-relaxed text-[var(--ink)]">
                  {buildPhoneScript(packet)}
                </p>
              </div>

              {/* (c) Shareable permalink & print */}
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
                <div className="font-semibold text-[var(--ink)]">
                  3. Shareable link &amp; PDF packet
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        "link",
                        `${origin}/map?ticket=${encodeURIComponent(packet.ticketCode)}`
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
                  >
                    {copiedKey === "link" ? (
                      <>
                        <IconCheck className="w-3.5 h-3.5" />
                        <span>Link copied</span>
                      </>
                    ) : (
                      <>
                        <IconCopy className="w-3.5 h-3.5" />
                        <span>Copy permalink</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex min-h-[40px] items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
                  >
                    Print / Save PDF
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
