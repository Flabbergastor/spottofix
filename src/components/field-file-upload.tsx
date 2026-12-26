"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import type { PrivacyRedaction } from "@/lib/types";
import { IconCamera, IconClose } from "./icons";
import { TextShimmer } from "./motion/text-shimmer";

interface FieldFileUploadProps {
  imageDataUrl: string | null;
  imageLabel: string;
  bbox?: [number, number, number, number] | null;
  privacyRedactions?: PrivacyRedaction[];
  privacyRedacted?: boolean;
  blurFacesEnabled?: boolean;
  scanKey?: number;
  autofilling?: boolean;
  onSelectFile: (file: File) => void;
  onClear: () => void;
}

export function FieldFileUpload({
  imageDataUrl,
  imageLabel,
  bbox,
  privacyRedactions = [],
  privacyRedacted = false,
  blurFacesEnabled = false,
  scanKey = 0,
  autofilling = false,
  onSelectFile,
  onClear,
}: FieldFileUploadProps) {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const reduceMotion = useReducedMotion();

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectFile(file);
    }
    e.target.value = "";
  };

  const handleDrag = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragging(true);
    } else if (e.type === "dragleave") {
      setDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      onSelectFile(file);
    }
  };

  const approxKb = imageDataUrl
    ? Math.max(1, Math.round((imageDataUrl.length * 0.75) / 1024))
    : 0;

  return (
    <div className="space-y-2">
      {/* Separate gallery upload input and direct mobile camera capture input */}
      <input
        ref={uploadInputRef}
        id="issue-photo"
        type="file"
        accept="image/*"
        onChange={handleChange}
        className="sr-only"
      />
      <input
        ref={cameraInputRef}
        id="issue-camera"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleChange}
        className="sr-only"
      />

      <AnimatePresence mode="wait" initial={false}>
      {imageDataUrl ? (
        <motion.div
          key="upload-preview"
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
          transition={{ duration: reduceMotion ? 0.12 : 0.16 }}
          className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--subtle)]"
        >
          <div className="relative w-full aspect-[4/3] overflow-hidden bg-[var(--subtle)]">
            <img
              src={imageDataUrl}
              alt={imageLabel || "Uploaded civic issue evidence"}
              width={640}
              height={480}
              className="h-full w-full object-cover"
            />
            {bbox && (
              <div
                aria-hidden="true"
                className="cr-bbox-enter pointer-events-none absolute border-2 border-[var(--accent)]"
                style={{
                  top: `${bbox[0] / 10}%`,
                  left: `${bbox[1] / 10}%`,
                  height: `${Math.max(4, (bbox[2] - bbox[0]) / 10)}%`,
                  width: `${Math.max(4, (bbox[3] - bbox[1]) / 10)}%`,
                }}
              >
                <span className="inline-block bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[var(--accent-fg)]">
                  Defect
                </span>
              </div>
            )}
            {privacyRedactions.map((item, idx) => (
              <div
                key={`${item.label}-${idx}`}
                aria-hidden="true"
                className="pointer-events-none absolute border border-dashed border-white/90 bg-black/20"
                style={{
                  top: `${item.bbox[0] / 10}%`,
                  left: `${item.bbox[1] / 10}%`,
                  height: `${Math.max(4, (item.bbox[2] - item.bbox[0]) / 10)}%`,
                  width: `${Math.max(4, (item.bbox[3] - item.bbox[1]) / 10)}%`,
                }}
              >
                <span className="inline-block bg-black/80 px-1 py-0.5 text-[9px] font-mono font-semibold text-white">
                  {item.label === "license_plate"
                    ? "Plate blurred"
                    : item.label === "face"
                      ? "Face blurred"
                      : "Number blurred"}
                </span>
              </div>
            ))}
            {scanKey > 0 && (
              <div key={`laser-${scanKey}`} aria-hidden="true" className="cr-laser-scan" />
            )}
            {(privacyRedacted || blurFacesEnabled) && (
              <div className="cr-badge-pop absolute bottom-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/65 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-sm">
                <span>Faces &amp; plates protected</span>
              </div>
            )}
            {autofilling && (
              <>
                <div aria-hidden="true" className="cr-scan-line" />
                <div
                  role="status"
                  aria-live="polite"
                  className="cr-badge-pop absolute bottom-2.5 right-2.5 z-10 inline-flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)]/95 px-2.5 py-1 text-xs font-semibold text-[var(--ink)] shadow-sm"
                >
                  <TextShimmer>Reading photo...</TextShimmer>
                </div>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
            <div className="min-w-0 space-y-1">
              <div className="truncate text-xs font-semibold text-[var(--ink)]">
                {imageLabel || "Field photo"}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[var(--muted)] cr-tabular">
                <span className="rounded border border-[var(--border)] bg-[var(--subtle)] px-1.5 py-0.5 text-[var(--ink)]">
                  ~{approxKb} KB
                </span>
                <span className="rounded border border-[var(--border)] bg-[var(--subtle)] px-1.5 py-0.5">
                  JPEG
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--subtle)]"
              >
                Retake
              </button>
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--subtle)]"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={onClear}
                aria-label="Remove uploaded photo"
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--hazard-bg)] hover:text-[var(--hazard-fg)] hover:border-[var(--hazard-border)]"
              >
                <IconClose className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </motion.div>
      ) : (
        <motion.div
          key="upload-dropzone"
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
          transition={{ duration: reduceMotion ? 0.12 : 0.18 }}
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          className={`group flex w-full min-h-[212px] flex-col items-center justify-center gap-4 rounded-xl border border-[var(--border-strong)] px-4 py-6 text-center transition-colors ${
            dragging
              ? "cr-dropzone-magnet border-[var(--brand)]"
              : "bg-[var(--subtle)]"
          }`}
        >
          {/* Staggered dual-tile lift (#19 drag-over magnet scale 1.12 + -4px) */}
          <span
            aria-hidden="true"
            className={`relative h-14 w-14 transition-transform duration-180 ease-out ${
              dragging ? "scale-[1.12] -translate-y-1" : ""
            }`}
          >
            <span
              className={`absolute inset-0 rounded-xl border border-dashed transition-colors ${
                dragging
                  ? "border-[var(--brand)] bg-[var(--city-bg)]"
                  : "border-[var(--border-strong)] bg-[var(--bg)]"
              }`}
            />
            <span
              className={`absolute inset-0 flex items-center justify-center rounded-xl border bg-[var(--surface)] text-[var(--brand)] shadow-[0_8px_18px_rgba(23,32,38,0.12)] transition-transform duration-300 ease-out ${
                dragging
                  ? "translate-x-1.5 -translate-y-1.5 border-[var(--brand)]"
                  : "border-[var(--border)] group-hover:translate-x-1.5 group-hover:-translate-y-1.5 group-hover:border-[var(--brand)]"
              }`}
            >
              <IconCamera className="w-6 h-6" />
            </span>
          </span>

          <div className="space-y-1">
            <p className="text-sm font-semibold text-[var(--ink)]">
              {dragging
                ? "Release to attach photo"
                : "Take a photo or drop an image here"}
            </p>
            <p className="text-xs text-[var(--muted)]">
              Photos are resized on your device before upload.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="cr-btn cr-lift cr-btn-shimmer inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[var(--brand)] px-4 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)] transition-colors"
            >
              <IconCamera className="w-4 h-4 shrink-0" />
              <span>Take photo</span>
            </button>
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="cr-btn inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] transition-colors"
            >
              Upload photo
            </button>
          </div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
