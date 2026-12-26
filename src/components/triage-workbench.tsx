"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { DEMO_PRESETS, type DemoPreset } from "@/lib/demo-presets";
import { extractExifGps } from "@/lib/exif-gps";
import {
  buildGoogleMapsDirectionsUrl,
  clearRecentSearches,
  loadFieldDraft,
  loadRecentSearches,
  saveFieldDraft,
  saveRecentSearch,
  type RecentAddressSearch,
} from "@/lib/field-storage";
import { applyPrivacyRedactions } from "@/lib/image-redact";
import { calculateThresholdFromPopulation } from "@/lib/population-threshold";
import {
  formatEntityTypeLabel,
  formatSeverityLabel,
  type DispatchChannel,
  type EntityType,
  type HoaEmailPayload,
  type Open311Payload,
  type PrivacyRedaction,
  type Severity,
  type TriageResult,
  type UtilityDotPayload,
} from "@/lib/types";
import { EntityBadge, SeverityBadge, StatusBadge } from "./badges";
import { BorderBeam } from "./border-beam";
import { ExecutionTimeline, traceToTimelineItems } from "./execution-timeline";
import { FieldFileUpload } from "./field-file-upload";
import { SlowLoadArcade } from "./slow-load-arcade";
import { ActionSwapBlur } from "./motion/action-swap-blur";
import { TextShimmer } from "./motion/text-shimmer";
import {
  IconAlert,
  IconCheck,
  IconCopy,
  IconDirections,
  IconLayers,
  IconMic,
  IconPin,
  IconRoute,
  IconSearch,
  IconUpvote,
} from "./icons";
import type {
  BoundaryFeatureCollection,
  MapViewportBounds,
} from "./leaflet-map";

const LeafletMap = dynamic(() => import("./leaflet-map"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[300px] sm:h-[340px] w-full items-center justify-center rounded-md border border-[var(--border)] bg-[var(--subtle)] text-sm text-[var(--muted)]">
      Loading OpenStreetMap view...
    </div>
  ),
});

async function compressImageToDataUrl(fileOrBlob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read selected image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Selected file is not a valid image."));
      img.onload = () => {
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(fileOrBlob);
  });
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function TriageWorkbench() {
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageLabel, setImageLabel] = useState<string>("");
  const [isSampleDemo, setIsSampleDemo] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("215 Dahlonega St, Cumming, GA 30040");
  const [lat, setLat] = useState(34.2095);
  const [lng, setLng] = useState(-84.1398);
  const [mapZoom, setMapZoom] = useState(12);
  const [boundaries, setBoundaries] = useState<BoundaryFeatureCollection | null>(null);
  const [showBoundaries, setShowBoundaries] = useState(true);

  const [addressQuery, setAddressQuery] = useState("");
  const [searchResults, setSearchResults] = useState<
    Array<{ displayName: string; lat: number; lng: number }>
  >([]);
  const [searching, setSearching] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [triaging, setTriaging] = useState(false);
  const [triageError, setTriageError] = useState<string | null>(null);
  const [triageResult, setTriageResult] = useState<TriageResult | null>(null);

  const [dispatching, setDispatching] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [dispatchReceipt, setDispatchReceipt] = useState<{
    mode: "pending_confirmations" | "dispatched" | "queued_for_verification" | "merged";
    ticketId?: string;
    ticketCode: string;
    deliveryMode?: string | null;
    entityName: string;
    escalated?: boolean;
    autoDispatched?: boolean;
    newSeverity?: string;
    upvotes?: number;
    threshold?: number;
  } | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const [autofillFlashKey, setAutofillFlashKey] = useState(0);
  const [pipelineStage, setPipelineStage] = useState(0);
  const [watchEmail, setWatchEmail] = useState("");
  const [watchStatus, setWatchStatus] = useState<string | null>(null);
  const [watchBusy, setWatchBusy] = useState(false);
  const [gpsState, setGpsState] = useState<"idle" | "acquiring" | "locked">("idle");
  const [coordsCopied, setCoordsCopied] = useState(false);
  const [charShakeKey, setCharShakeKey] = useState(0);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editEntityName, setEditEntityName] = useState("");
  const [editEntityType, setEditEntityType] = useState<EntityType>("city_311");
  const [editAddress, setEditAddress] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [shakeSubmit, setShakeSubmit] = useState(false);
  const [recentSearches, setRecentSearches] = useState<RecentAddressSearch[]>([]);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [autoFillEnabled, setAutoFillEnabled] = useState(true);
  const [autoRedactEnabled, setAutoRedactEnabled] = useState(true);
  const [autofilling, setAutofilling] = useState(false);
  const [autoFillNotice, setAutoFillNotice] = useState<string | null>(null);
  const [previewBbox, setPreviewBbox] = useState<[number, number, number, number] | null>(null);
  const [detectedRedactions, setDetectedRedactions] = useState<PrivacyRedaction[]>([]);
  const [privacyRedacted, setPrivacyRedacted] = useState(false);
  const [redactionCount, setRedactionCount] = useState(0);
  const [severityOverride, setSeverityOverride] = useState<Severity | null>(null);
  const [pinInspection, setPinInspection] = useState<{
    source: string;
    ownerName: string;
    entityType: string;
    isAmbiguous: boolean;
    boundaryKind: string;
    borderDistanceFt: number | null;
    borderDistanceM: number | null;
    areaPopulation: number | null;
    areaLabel: string | null;
    safetyThreshold: number | null;
    standardThreshold: number | null;
  } | null>(null);
  const [inspectingPin, setInspectingPin] = useState(false);
  const inspectAbortRef = useRef<AbortController | null>(null);
  const descriptionAutoFilledRef = useRef(false);
  const autoFillRunIdRef = useRef(0);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    setVoiceSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));

    const urlPreset = new URLSearchParams(window.location.search).get("preset");
    const matchingPreset = urlPreset
      ? DEMO_PRESETS.find((item) => item.id === urlPreset)
      : undefined;

    if (!matchingPreset) {
      const draft = loadFieldDraft();
      if (draft) {
        if (typeof draft.description === "string") setDescription(draft.description);
        if (typeof draft.address === "string") setAddress(draft.address);
        if (typeof draft.addressQuery === "string") setAddressQuery(draft.addressQuery);
        if (typeof draft.lat === "number" && Number.isFinite(draft.lat)) setLat(draft.lat);
        if (typeof draft.lng === "number" && Number.isFinite(draft.lng)) setLng(draft.lng);
      }
    }
    setRecentSearches(loadRecentSearches());
    setDraftLoaded(true);

    fetch("/api/boundaries")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: BoundaryFeatureCollection | null) => {
        if (data?.features) setBoundaries(data);
      })
      .catch(() => {
        // Non-fatal: map still renders OSM base layer
      });
  }, []);

  useEffect(() => {
    if (!draftLoaded) return;
    saveFieldDraft({ description, address, addressQuery, lat, lng });
  }, [draftLoaded, description, address, addressQuery, lat, lng]);

  const inspectPinLive = useCallback(async (targetLat: number, targetLng: number) => {
    if (inspectAbortRef.current) {
      inspectAbortRef.current.abort();
    }
    const controller = new AbortController();
    inspectAbortRef.current = controller;
    setInspectingPin(true);
    try {
      const res = await fetch(
        `/api/inspect-pin?lat=${targetLat.toFixed(6)}&lng=${targetLng.toFixed(6)}`,
        { signal: controller.signal }
      );
      if (res.ok) {
        const data = await res.json();
        setPinInspection({
          source: data.source || "Boundary lookup",
          ownerName: data.ownerName || "Unmapped US Area",
          entityType: data.entityType || "county_311",
          isAmbiguous: Boolean(data.isAmbiguous),
          boundaryKind: data.boundaryKind || "Local jurisdiction",
          borderDistanceFt:
            typeof data.borderDistanceFt === "number" ? data.borderDistanceFt : null,
          borderDistanceM:
            typeof data.borderDistanceM === "number" ? data.borderDistanceM : null,
          areaPopulation:
            typeof data.areaPopulation === "number" ? data.areaPopulation : null,
          areaLabel: typeof data.areaLabel === "string" ? data.areaLabel : null,
          safetyThreshold:
            typeof data.safetyThreshold === "number" ? data.safetyThreshold : null,
          standardThreshold:
            typeof data.standardThreshold === "number" ? data.standardThreshold : null,
        });
      }
    } catch {
      // Ignore aborts while dragging across borders
    } finally {
      if (inspectAbortRef.current === controller) {
        setInspectingPin(false);
      }
    }
  }, []);

  useEffect(() => {
    void inspectPinLive(lat, lng);
  }, [lat, lng, inspectPinLive]);

  const runPhotoAutoFill = useCallback(
    async (
      compressedDataUrl: string,
      opts?: { exifCoords?: { lat: number; lng: number } | null; force?: boolean }
    ) => {
      const runId = ++autoFillRunIdRef.current;
      setAutofilling(true);
      setAutoFillNotice(null);

      let foundGps = false;
      if (opts?.exifCoords) {
        foundGps = true;
        const { lat: exifLat, lng: exifLng } = opts.exifCoords;
        setLat(exifLat);
        setLng(exifLng);
        setMapZoom(16);
        try {
          const geoRes = await fetch(`/api/geocode?lat=${exifLat}&lng=${exifLng}`);
          if (geoRes.ok && runId === autoFillRunIdRef.current) {
            const geoData = (await geoRes.json()) as {
              place?: { displayName?: string };
            };
            if (geoData.place?.displayName) {
              setAddress(geoData.place.displayName);
            }
          }
        } catch {
          // Retain coordinates even if reverse geocode fails
        }
      }

      try {
        const res = await fetch("/api/autofill-photo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageDataUrl: compressedDataUrl }),
        });
        if (runId !== autoFillRunIdRef.current) return;
        const data = (await res.json()) as {
          description?: string;
          defect_bbox?: [number, number, number, number] | null;
          error?: string;
        };
        if (!res.ok) {
          setAutoFillNotice(
            foundGps
              ? "Loaded GPS location from photo. Could not auto-fill description."
              : data.error || "Could not auto-fill fields from this photo."
          );
          return;
        }

        if (data.defect_bbox) {
          setPreviewBbox(data.defect_bbox);
        }

        if (data.description) {
          setDescription((prev) => {
            if (opts?.force || !prev.trim() || descriptionAutoFilledRef.current) {
              descriptionAutoFilledRef.current = true;
              return data.description || prev;
            }
            return prev;
          });
          setAutofillFlashKey((k) => k + 1);
        }

        setAutoFillNotice(
          foundGps
            ? "Auto-filled description and photo GPS location."
            : "Auto-filled description from photo. Confirm the map pin below."
        );
      } catch {
        if (runId !== autoFillRunIdRef.current) return;
        setAutoFillNotice(
          foundGps
            ? "Loaded GPS location from photo. Could not auto-fill description."
            : "Could not auto-fill fields from this photo."
        );
      } finally {
        if (runId === autoFillRunIdRef.current) {
          setAutofilling(false);
        }
      }
    },
    []
  );

  const handleSelectFile = async (file: File) => {
    setTriageError(null);
    setDispatchReceipt(null);
    setAutoFillNotice(null);
    setPreviewBbox(null);
    try {
      const [compressed, exifCoords] = await Promise.all([
        compressImageToDataUrl(file),
        autoFillEnabled ? extractExifGps(file) : Promise.resolve(null),
      ]);
      setImageDataUrl(compressed);
      setImageLabel(file.name);
      setScanKey((k) => k + 1);
      setIsSampleDemo(false);
      setActivePresetId(null);
      setTriageResult(null);

      if (autoFillEnabled) {
        void runPhotoAutoFill(compressed, { exifCoords });
      }
    } catch (err) {
      setTriageError(err instanceof Error ? err.message : "Could not load photo.");
    }
  };

  const handleClearFile = () => {
    autoFillRunIdRef.current += 1;
    setImageDataUrl(null);
    setImageLabel("");
    setIsSampleDemo(false);
    setActivePresetId(null);
    setTriageResult(null);
    setDispatchReceipt(null);
    setAutofilling(false);
    setAutoFillNotice(null);
    setPreviewBbox(null);
    setDetectedRedactions([]);
    setPrivacyRedacted(false);
    setRedactionCount(0);
    setSeverityOverride(null);
  };

  const applyDemoPreset = useCallback(async (preset: DemoPreset) => {
    autoFillRunIdRef.current += 1;
    setTriageError(null);
    setDispatchError(null);
    setDispatchReceipt(null);
    setTriageResult(null);
    setAutofilling(false);
    setAutoFillNotice(null);
    setPreviewBbox(null);
    setActivePresetId(preset.id);
    setIsSampleDemo(true);
    setAddress(preset.address);
    setLat(preset.lat);
    setLng(preset.lng);
    setMapZoom(14);
    setDescription(preset.description);
    descriptionAutoFilledRef.current = false;

    try {
      const res = await fetch(preset.imageUrl);
      if (!res.ok) throw new Error("Sample image unavailable.");
      const blob = await res.blob();
      const compressed = await compressImageToDataUrl(blob);
      setImageDataUrl(compressed);
      setImageLabel(`Sample demo photo: ${preset.label}`);
      setScanKey((k) => k + 1);
      if (window.innerWidth < 1024) {
        document.getElementById("workbench")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }
    } catch (err) {
      setTriageError(
        err instanceof Error ? err.message : "Could not load sample preset photo."
      );
    }
  }, []);

  useEffect(() => {
    const presetParam = new URLSearchParams(window.location.search).get("preset");
    if (!presetParam) return;
    const match = DEMO_PRESETS.find((item) => item.id === presetParam);
    if (match) {
      void applyDemoPreset(match);
    }
  }, [applyDemoPreset]);

  const boundsAbortRef = useRef<AbortController | null>(null);

  const handleViewportChange = useCallback(async (bounds: MapViewportBounds) => {
    if (boundsAbortRef.current) {
      boundsAbortRef.current.abort();
    }
    const controller = new AbortController();
    boundsAbortRef.current = controller;
    try {
      const qs = new URLSearchParams({
        west: bounds.west.toFixed(4),
        south: bounds.south.toFixed(4),
        east: bounds.east.toFixed(4),
        north: bounds.north.toFixed(4),
        zoom: String(bounds.zoom),
      });
      const res = await fetch(`/api/boundaries?${qs.toString()}`, {
        signal: controller.signal,
      });
      if (res.ok) {
        const json = (await res.json()) as BoundaryFeatureCollection;
        if (json?.features) {
          setBoundaries(json);
        }
      }
    } catch {
      // Retain existing borders if aborted or temporarily unavailable
    }
  }, []);

  const handleMapPin = useCallback(async (newLat: number, newLng: number) => {
    setLat(Number(newLat.toFixed(6)));
    setLng(Number(newLng.toFixed(6)));
    setDispatchReceipt(null);
    try {
      const res = await fetch(`/api/geocode?lat=${newLat}&lng=${newLng}`);
      if (res.ok) {
        const data = (await res.json()) as { place?: { displayName?: string } };
        if (data.place?.displayName) {
          setAddress(data.place.displayName);
        }
      }
    } catch {
      // Retain coordinates even if reverse geocode fails
    }
  }, []);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setTriageError(
        "Location services are unavailable in this browser. Search an address or click the map to place a pin."
      );
      return;
    }
    setGpsState("acquiring");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsState("locked");
        setMapZoom(16);
        void handleMapPin(pos.coords.latitude, pos.coords.longitude);
        window.setTimeout(() => setGpsState("idle"), 2000);
      },
      () => {
        setGpsState("idle");
        setTriageError("Location access was denied. Click the map to drop a pin manually.");
      }
    );
  };

  const handleAddressSearch = async () => {
    if (!addressQuery.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(addressQuery)}`);
      if (res.ok) {
        const data = (await res.json()) as {
          results: Array<{ displayName: string; lat: number; lng: number }>;
        };
        setSearchResults(data.results || []);
      }
    } finally {
      setSearching(false);
    }
  };

  const toggleVoiceNote = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setDescription((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleRunTriage = async () => {
    if (!imageDataUrl) {
      setTriageError("Upload a photo or pick an example report first.");
      setShakeSubmit(true);
      window.setTimeout(() => setShakeSubmit(false), 380);
      return;
    }
    setTriaging(true);
    setPipelineStage(0);
    setTriageError(null);
    setDispatchError(null);
    setDispatchReceipt(null);
    setTriageResult(null);

    const t1 = window.setTimeout(() => setPipelineStage(1), 550);
    const t2 = window.setTimeout(() => setPipelineStage(2), 1450);
    const t3 = window.setTimeout(() => setPipelineStage(3), 2400);

    try {
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl,
          description,
          address,
          lat,
          lng,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Triage request failed.");
      }
      const result = data as TriageResult;
      setTriageResult(result);
      setSeverityOverride(result.vision.severity);

      const redactions = result.vision.privacy_redactions ?? [];
      setDetectedRedactions(redactions);
      if (autoRedactEnabled && redactions.length > 0 && imageDataUrl) {
        const redacted = await applyPrivacyRedactions(imageDataUrl, redactions);
        if (redacted.count > 0) {
          setImageDataUrl(redacted.dataUrl);
          setPrivacyRedacted(true);
          setRedactionCount(redacted.count);
        }
      } else {
        setPrivacyRedacted(false);
        setRedactionCount(0);
      }
    } catch (err) {
      setTriageError(
        err instanceof Error ? err.message : "Could not review your report right now."
      );
    } finally {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      setPipelineStage(4);
      setTriaging(false);
    }
  };

  const applyDefaultsFromTriage = useCallback(
    (result: TriageResult, userNote: string) => {
      setEditTitle(result.vision.title);
      setEditEntityName(result.routed_entity_name);
      setEditEntityType(result.routed_entity_type);
      setEditAddress(result.address);
      if (result.dispatch_format === "hoa_ccr_email") {
        setEditMessage((result.dispatch_payload as HoaEmailPayload).body);
      } else {
        const cleanParts = [result.vision.summary.trim()];
        if (
          userNote.trim() &&
          userNote.trim().toLowerCase() !== result.vision.summary.trim().toLowerCase()
        ) {
          cleanParts.push(`Resident note: ${userNote.trim()}`);
        }
        setEditMessage(cleanParts.filter(Boolean).join("\n\n"));
      }
      setSeverityOverride(result.vision.severity);
    },
    []
  );

  useEffect(() => {
    if (triageResult) {
      applyDefaultsFromTriage(triageResult, description);
    }
    // Only reset editable fields when a brand-new triage result arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triageResult, applyDefaultsFromTriage]);

  const handleSubmitAction = async (
    action: "dispatch" | "queue_verification" | "merge_duplicate",
    existingTicketId?: string
  ) => {
    if (!triageResult) return;
    setDispatching(true);
    setDispatchError(null);

    const activeSeverity = severityOverride ?? triageResult.vision.severity;
    const finalTitle = editTitle.trim() || triageResult.vision.title;
    const finalEntityName = editEntityName.trim() || triageResult.routed_entity_name;
    const finalAddress = editAddress.trim() || triageResult.address;
    const finalMessage = editMessage.trim() || description || triageResult.vision.summary;
    const derivedChannel: DispatchChannel =
      editEntityType === "hoa"
        ? "hoa_ccr_email"
        : editEntityType === "state_dot" || editEntityType === "utility"
          ? "utility_dot_report"
          : "open311_json";
    const basePayload = triageResult.dispatch_payload as unknown as Record<string, unknown>;
    const updatedPayload: Record<string, unknown> =
      derivedChannel === "hoa_ccr_email"
        ? {
            to:
              typeof basePayload.to === "string"
                ? basePayload.to
                : triageResult.contact_endpoint,
            subject: `[CivicRoute ${formatSeverityLabel(activeSeverity)}] ${finalTitle}`,
            body: finalMessage,
            ccr_citations: triageResult.cited_clauses.map((c) => c.code_ref),
            priority: activeSeverity,
          }
        : derivedChannel === "utility_dot_report"
          ? {
              ...(basePayload as unknown as UtilityDotPayload),
              recipient:
                typeof basePayload.recipient === "string"
                  ? basePayload.recipient
                  : triageResult.contact_endpoint,
              route_or_corridor: finalAddress,
              hazard_level: activeSeverity,
              incident_summary: finalMessage,
            }
          : {
              ...(basePayload as unknown as Open311Payload),
              address_string: finalAddress,
              description: finalMessage,
              severity: activeSeverity,
            };

    try {
      const body =
        action === "merge_duplicate" && existingTicketId
          ? {
              action,
              existingTicketId,
              photoDataUrl: imageDataUrl,
              note: finalMessage,
            }
          : {
              action,
              title: finalTitle,
              description: finalMessage,
              photoDataUrl: imageDataUrl,
              address: finalAddress,
              lat: triageResult.lat,
              lng: triageResult.lng,
              defectCategory: triageResult.vision.defect_category,
              assetType: triageResult.vision.asset_type,
              severity: activeSeverity,
              confidence: triageResult.overall_confidence,
              routedEntityName: finalEntityName,
              routedEntityType: editEntityType,
              contactChannel: derivedChannel,
              contactEndpoint: triageResult.contact_endpoint,
              routingReason: triageResult.routing_reason,
              citedClauses: triageResult.cited_clauses,
              competingJurisdictions: triageResult.competing_jurisdictions,
              verificationReason: triageResult.verification_reason,
              dispatchPayload: updatedPayload,
              spatialMatches: triageResult.spatial_matches,
              agentTrace: triageResult.agent_trace,
              embedding: triageResult.embedding,
              isSampleDemo,
              privacyRedacted,
              redactionCount,
            };

      const res = await fetch("/api/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.status === 409 && data.alreadyConfirmed) {
        setDispatchError("You have already confirmed this report.");
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || "Dispatch failed.");
      }

      setDispatchReceipt({
        mode: data.mode,
        ticketId: data.ticket?.id,
        ticketCode: data.ticket?.ticket_code || "Logged",
        deliveryMode: data.deliveryMode ?? null,
        entityName:
          data.ticket?.routed_entity_name || triageResult.routed_entity_name,
        escalated: Boolean(data.escalated),
        autoDispatched: Boolean(data.autoDispatched),
        newSeverity: data.ticket?.severity,
        upvotes: Number(data.ticket?.upvotes ?? 1),
        threshold: Number(data.confirmationThreshold ?? 3),
      });
      setWatchEmail("");
      setWatchStatus(null);
    } catch (err) {
      setDispatchError(
        err instanceof Error ? err.message : "Could not save report."
      );
    } finally {
      setDispatching(false);
    }
  };

  const handleCopyPayload = () => {
    if (!triageResult) return;
    const text = [
      `Issue: ${editTitle.trim() || triageResult.vision.title}`,
      `Assigned office: ${editEntityName.trim() || triageResult.routed_entity_name} (${formatEntityTypeLabel(editEntityType)})`,
      `Location: ${editAddress.trim() || triageResult.address}`,
      `Priority: ${formatSeverityLabel(severityOverride ?? triageResult.vision.severity)}`,
      "",
      editMessage.trim() || triageResult.vision.summary,
    ].join("\n");

    navigator.clipboard?.writeText(text).then(() => {
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 1800);
    });
  };

  const bbox = triageResult?.vision.defect_bbox ?? previewBbox;

  return (
    <>
      {/* Compact resident-facing masthead */}
      <section className="flex flex-col gap-3 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
            Report a local issue
          </h1>
          <p className="max-w-2xl text-sm text-[var(--muted)]">
            Add a photo of the problem and confirm the location pin. CivicRoute checks
            which local office handles it and prepares your report.
          </p>
        </div>
        <Link
          href="/map"
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] transition-colors shrink-0"
        >
          View neighborhood map
        </Link>
      </section>

      {/* Compact inline example chip strip (does not repeat homepage gallery) */}
      <div
        id="scenarios"
        aria-label="Try an example report"
        className="flex flex-wrap items-center gap-2 scroll-mt-24"
      >
        <span className="text-xs font-semibold text-[var(--muted)] mr-1">
          Try an example:
        </span>
        {DEMO_PRESETS.map((preset) => {
          const active = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active}
              onClick={() => void applyDemoPreset(preset)}
              className={`cr-preset-snap inline-flex min-h-[38px] items-center rounded-lg border px-3.5 text-xs font-semibold ${
                active
                  ? "cr-preset-active-ring border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-fg)]"
                  : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--subtle)]"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* 5/7 Report Workbench with sticky right summary column */}
      <div
        id="workbench"
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start scroll-mt-24"
      >
        {/* Left: Intake Form */}
        <section
          aria-labelledby="intake-heading"
          className="lg:col-span-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-5 min-w-0"
        >
          <div className="border-b border-[var(--border)] pb-3">
            <h2 id="intake-heading" className="text-lg font-bold text-[var(--ink)]">
              Add photo and location
            </h2>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--ink)]">
                Issue photo
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="autofill-toggle"
                  className="inline-flex min-h-[32px] items-center gap-2 text-xs font-medium text-[var(--muted)] select-none"
                >
                  <input
                    id="autofill-toggle"
                    type="checkbox"
                    checked={autoFillEnabled}
                    onChange={(e) => setAutoFillEnabled(e.target.checked)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`cr-check-box inline-flex h-4 w-4 items-center justify-center rounded-[4px] border ${
                      autoFillEnabled
                        ? "scale-100 border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-fg)]"
                        : "scale-95 border-[var(--border-strong)] bg-[var(--surface)]"
                    }`}
                  >
                    <svg width="11" height="11" viewBox="0 0 14 14" fill="none">
                      <path
                        d="M2.5 7.2L5.5 10.2L11.5 3.8"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={`cr-check-path ${autoFillEnabled ? "cr-check-path-on" : ""}`}
                      />
                    </svg>
                  </span>
                  <span>Auto-fill</span>
                </label>
                <label
                  htmlFor="autoredact-toggle"
                  className="inline-flex min-h-[32px] items-center gap-2 text-xs font-medium text-[var(--muted)] select-none"
                >
                  <input
                    id="autoredact-toggle"
                    type="checkbox"
                    checked={autoRedactEnabled}
                    onChange={(e) => setAutoRedactEnabled(e.target.checked)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`cr-check-box inline-flex h-4 w-4 items-center justify-center rounded-[4px] border ${
                      autoRedactEnabled
                        ? "scale-100 border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-fg)]"
                        : "scale-95 border-[var(--border-strong)] bg-[var(--surface)]"
                    }`}
                  >
                    <svg width="11" height="11" viewBox="0 0 14 14" fill="none">
                      <path
                        d="M2.5 7.2L5.5 10.2L11.5 3.8"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={`cr-check-path ${autoRedactEnabled ? "cr-check-path-on" : ""}`}
                      />
                    </svg>
                  </span>
                  <span>Blur faces/plates</span>
                </label>
              </div>
            </div>

            <FieldFileUpload
              imageDataUrl={imageDataUrl}
              imageLabel={imageLabel}
              bbox={bbox}
              privacyRedactions={detectedRedactions}
              privacyRedacted={privacyRedacted}
              blurFacesEnabled={autoRedactEnabled}
              scanKey={scanKey}
              autofilling={autofilling}
              onSelectFile={(file) => void handleSelectFile(file)}
              onClear={handleClearFile}
            />

            {autoFillNotice && (
              <p
                role="status"
                aria-live="polite"
                className="cr-badge-pop inline-flex items-center gap-1.5 rounded-md border border-[var(--city-border)] bg-[var(--city-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--city-fg)]"
              >
                <IconCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{autoFillNotice}</span>
              </p>
            )}
          </div>

          {/* Description */}
          <div className="space-y-2">
            <label
              htmlFor="issue-description"
              className="block text-sm font-semibold text-[var(--ink)]"
            >
              Describe what happened (optional)
            </label>
            <div
              key={`desc-wrap-${autofillFlashKey}`}
              className={`rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/35 transition-colors overflow-hidden ${
                autofillFlashKey > 0 ? "cr-autofill-flash" : ""
              }`}
            >
              <textarea
                key={autofillFlashKey > 0 ? `desc-${autofillFlashKey}` : "desc"}
                id="issue-description"
                rows={3}
                maxLength={1200}
                value={description}
                onChange={(e) => {
                  descriptionAutoFilledRef.current = false;
                  const val = e.target.value;
                  if (val.length >= 1200 && description.length < 1200) {
                    setCharShakeKey((k) => k + 1);
                  }
                  setDescription(val);
                }}
                placeholder="Describe what you see (example: bent gate arm inside cul-de-sac entrance, or pothole blocking bike lane)..."
                className={`w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none ${
                  autofillFlashKey > 0 ? "cr-autofill-text" : ""
                }`}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--subtle)] px-2.5 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!voiceSupported}
                    onClick={toggleVoiceNote}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                      listening
                        ? "cr-voice-ripple border-[var(--accent)] bg-[var(--hazard-bg)] text-[var(--hazard-fg)]"
                        : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--city-bg)] disabled:opacity-50"
                    }`}
                    title={
                      voiceSupported
                        ? "Dictate issue description using browser microphone"
                        : "Voice dictation is not supported in this browser"
                    }
                  >
                    {listening ? (
                      <span
                        aria-hidden="true"
                        className="inline-flex h-4 items-center gap-[3px]"
                      >
                        {[320, 460, 380, 520, 400].map((dur, idx) => (
                          <span
                            key={dur}
                            className="cr-eq-bar"
                            style={{
                              animation: `cr-eq-bounce ${dur}ms ease-in-out ${idx * 40}ms alternate infinite`,
                            }}
                          />
                        ))}
                      </span>
                    ) : (
                      <IconMic className="w-3.5 h-3.5" />
                    )}
                    <ActionSwapBlur value={listening ? "listening" : "idle"}>
                      <span>{listening ? "Stop voice" : "Voice note"}</span>
                    </ActionSwapBlur>
                  </button>
                  {imageDataUrl && (
                    <button
                      type="button"
                      disabled={autofilling}
                      onClick={() => void runPhotoAutoFill(imageDataUrl, { force: true })}
                      className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink)] hover:bg-[var(--city-bg)] disabled:opacity-50"
                    >
                      {autofilling ? "Reading photo..." : "Auto-fill from photo"}
                    </button>
                  )}
                </div>
                <span
                  key={charShakeKey > 0 ? `cnt-${charShakeKey}` : "cnt"}
                  className={`font-mono text-[10px] cr-tabular transition-colors duration-150 ${
                    description.length >= 1200 ? "cr-limit-shake font-bold text-[var(--accent)]" :
                    description.length > 1140
                      ? "font-semibold text-[var(--accent)]"
                      : description.length > 960
                        ? "font-semibold text-[var(--urgent-fg)]"
                        : "text-[var(--muted)]"
                  }`}
                >
                  {description.length}/1200
                </span>
              </div>
            </div>
          </div>

          {/* Address search + Leaflet pin map */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="address-search"
                className="text-sm font-semibold text-[var(--ink)]"
              >
                Location pin &amp; area
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowBoundaries((v) => !v)}
                  aria-pressed={showBoundaries}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--subtle)]"
                >
                  <IconLayers className="w-3.5 h-3.5" />
                  <span>{showBoundaries ? "Hide service areas" : "Show service areas"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleUseGps}
                  className="relative inline-flex min-h-[36px] items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--subtle)]"
                >
                  <span className="relative inline-flex h-4 w-4 items-center justify-center">
                    {gpsState === "locked" ? (
                      <IconCheck className="w-3.5 h-3.5 text-[var(--brand)]" />
                    ) : (
                      <IconPin className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <span>{gpsState === "acquiring" ? "Locating..." : gpsState === "locked" ? "Locked" : "GPS"}</span>
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                id="address-search"
                type="text"
                value={addressQuery}
                onChange={(e) => setAddressQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleAddressSearch();
                  }
                }}
                placeholder="Search any US street or intersection..."
                className="min-w-0 flex-1 min-h-[44px] rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
              />
              <button
                type="button"
                onClick={() => void handleAddressSearch()}
                disabled={searching}
                aria-label="Search address"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--subtle)] text-[var(--ink)] hover:bg-[var(--city-bg)]"
              >
                <IconSearch className="w-4 h-4" />
              </button>
            </div>

            {searchResults.length > 0 && (
              <ul
                role="listbox"
                aria-label="Address search results"
                className="cr-dropdown-unfold rounded-md border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)] text-xs"
              >
                {searchResults.map((item, idx) => (
                  <li
                    key={`${item.lat}-${item.lng}`}
                    className="cr-dropdown-unfold"
                    style={{ animationDelay: `${Math.min(idx, 4) * 25}ms` }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setAddress(item.displayName);
                        setLat(item.lat);
                        setLng(item.lng);
                        setMapZoom(15);
                        setSearchResults([]);
                        setActivePresetId(null);
                        setIsSampleDemo(false);
                        setRecentSearches(
                          saveRecentSearch({
                            displayName: item.displayName,
                            lat: item.lat,
                            lng: item.lng,
                          })
                        );
                      }}
                      className="w-full min-h-[44px] px-3 py-2 text-left text-[var(--ink)] hover:bg-[var(--subtle)]"
                    >
                      {item.displayName}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {recentSearches.length > 0 && searchResults.length === 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--muted)]">
                  <span>Recent searches</span>
                  <button
                    type="button"
                    onClick={() => {
                      clearRecentSearches();
                      setRecentSearches([]);
                    }}
                    className="hover:text-[var(--ink)] underline"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentSearches.map((item) => (
                    <button
                      key={`${item.lat}-${item.lng}-${item.savedAt}`}
                      type="button"
                      onClick={() => {
                        setAddress(item.displayName);
                        setLat(item.lat);
                        setLng(item.lng);
                        setMapZoom(15);
                        setActivePresetId(null);
                        setIsSampleDemo(false);
                      }}
                      className="max-w-full truncate rounded-full border border-[var(--border)] bg-[var(--subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--brand)] hover:bg-[var(--city-bg)]"
                    >
                      {item.displayName.split(",")[0]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Live Drag-Across-the-Border Routing Inspector Pill */}
            <div
              key={pinInspection?.ownerName ?? "inspect-idle"}
              role="status"
              aria-live="polite"
              data-testid="live-routing-inspector"
              className={`cr-boundary-slide rounded-lg border px-3 py-2.5 text-xs transition-colors ${
                pinInspection?.isAmbiguous
                  ? "border-[var(--urgent-border)] bg-[var(--urgent-bg)] text-[var(--urgent-fg)]"
                  : "border-[var(--city-border)] bg-[var(--city-bg)] text-[var(--city-fg)]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold truncate">
                    {pinInspection
                      ? pinInspection.ownerName
                      : inspectingPin
                        ? "Checking boundary..."
                        : "Drop or drag pin to inspect owner"}
                  </span>
                </div>
                <span className="font-mono text-[10px] font-semibold opacity-90 shrink-0">
                  {pinInspection?.source || "Boundary lookup"}
                </span>
              </div>
              {pinInspection && (
                <div className="mt-1 space-y-0.5 text-[11px] opacity-90">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{pinInspection.boundaryKind}</span>
                    {pinInspection.borderDistanceFt !== null && (
                      <span className="font-mono cr-tabular">
                        · {pinInspection.borderDistanceFt} ft from border
                      </span>
                    )}
                  </div>
                  {pinInspection.areaPopulation !== null &&
                    pinInspection.safetyThreshold !== null &&
                    pinInspection.standardThreshold !== null && (
                      <div className="font-mono cr-tabular font-semibold">
                        Pop. {pinInspection.areaPopulation.toLocaleString()} · Quorum{" "}
                        {Math.min(pinInspection.safetyThreshold, pinInspection.standardThreshold)}–
                        {Math.max(pinInspection.safetyThreshold, pinInspection.standardThreshold)}
                      </div>
                    )}
                </div>
              )}
            </div>

            <LeafletMap
              center={[lat, lng]}
              zoom={mapZoom}
              selectedPin={[lat, lng]}
              highlightOwnerName={pinInspection?.ownerName ?? null}
              onSelectPin={(newLat, newLng) => void handleMapPin(newLat, newLng)}
              onDragPin={(dragLat, dragLng) => void inspectPinLive(dragLat, dragLng)}
              onViewportChange={(b) => void handleViewportChange(b)}
              boundaries={boundaries}
              showBoundaries={showBoundaries}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
              <span className="truncate max-w-full" title={address}>
                {address}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`${lat.toFixed(5)}, ${lng.toFixed(5)}`).then(() => {
                      setCoordsCopied(true);
                      window.setTimeout(() => setCoordsCopied(false), 1100);
                    });
                  }}
                  title="Copy coordinates"
                  className="relative inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono cr-tabular text-[var(--muted)] hover:bg-[var(--subtle)] hover:text-[var(--ink)]"
                >
                  {coordsCopied ? (
                    <>
                      <IconCheck className="w-3 h-3 text-[var(--brand)] cr-badge-pop" />
                      <span className="text-[var(--brand)] font-semibold">Copied</span>
                    </>
                  ) : (
                    <span>
                      {lat.toFixed(4)}, {lng.toFixed(4)}
                    </span>
                  )}
                </button>
                <a
                  href={buildGoogleMapsDirectionsUrl(lat, lng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--brand)] hover:bg-[var(--city-bg)]"
                >
                  <IconDirections className="w-3 h-3" />
                  <span>Directions</span>
                </a>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-[11px] text-[var(--muted)]">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#145A46]" aria-hidden="true" />
                City limits
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#2D3E4D]" aria-hidden="true" />
                Neighborhood / HOA
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#1B4D7A]" aria-hidden="true" />
                State / US highway
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={triaging}
            onClick={() => void handleRunTriage()}
            className={`cr-cta-nudge cr-btn-shimmer flex w-full min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[var(--brand)] px-4 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)] disabled:opacity-90 transition-colors ${
              triaging ? "cr-btn-loading-sheen" : ""
            } ${shakeSubmit ? "cr-shake" : ""}`}
          >
            <IconRoute className="w-4 h-4" />
            {triaging ? (
              <ActionSwapBlur value={String(pipelineStage)}>
                <span>
                  {pipelineStage === 0
                    ? "Checking boundary..."
                    : pipelineStage === 1
                      ? "Analyzing photo..."
                      : pipelineStage === 2
                        ? "Matching ordinances..."
                        : "Checking duplicates..."}
                </span>
              </ActionSwapBlur>
            ) : (
              <>
                <span>Find the right office</span>
                <span aria-hidden="true" className="cr-cta-arrow">→</span>
              </>
            )}
          </button>
        </section>

        {/* Right: Sticky Resident-Friendly Report Preview & Send */}
        <section
          aria-labelledby="output-heading"
          className="lg:col-span-7 lg:sticky lg:top-24 space-y-4 min-w-0"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-3">
            <h2 id="output-heading" className="text-lg font-bold text-[var(--ink)]">
              Where your report goes
            </h2>
            <Link
              href="/privacy?tab=technical"
              className="text-xs font-medium text-[var(--muted)] hover:text-[var(--brand)] hover:underline"
            >
              How this works
            </Link>
          </div>

          {/* Error state (R-27) */}
          {triageError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--hazard-border)] bg-[var(--hazard-bg)] p-4 text-sm text-[var(--hazard-fg)] space-y-2"
            >
              <div className="flex items-start gap-2 font-semibold">
                <IconAlert className="w-4 h-4 mt-0.5 shrink-0" />
                <span>Could not review this report yet</span>
              </div>
              <p className="text-xs sm:text-sm">
                {triageError.includes("GEMINI_API_KEY") ||
                triageError.includes("Supabase is not configured")
                  ? "This preview is not connected to its live reporting service yet."
                  : triageError}
              </p>
            </div>
          )}

          {/* Live 4-Stage Pipeline Stepper while triaging */}
          {triaging && (
            <div
              role="status"
              aria-live="polite"
              className="cr-preview-enter rounded-xl border border-[var(--brand)]/40 bg-[var(--surface)] p-5 space-y-4"
            >
              <div className="flex items-center gap-2.5">
                <p className="text-sm font-semibold text-[var(--ink)]">
                  <TextShimmer>Routing your report...</TextShimmer>
                </p>
              </div>
              <ol className="space-y-0">
                {[
                  { title: "Boundary lookup", sub: "Checking jurisdiction borders & distance" },
                  { title: "Photo inspection", sub: "Identifying defect cues & hazard level" },
                  { title: "Policy & ordinance match", sub: "Matching local rules and CC&Rs" },
                  { title: "Duplicate check", sub: "Scanning nearby open reports within 50m" },
                ].map((stage, idx) => {
                  const done = pipelineStage > idx;
                  const active = pipelineStage === idx;
                  return (
                    <li key={stage.title} className="relative flex items-start gap-3 pb-4 last:pb-0">
                      {idx < 3 && (
                        <span
                          aria-hidden="true"
                          className="absolute left-[13px] top-7 bottom-0 w-[2px] bg-[var(--border)] overflow-hidden"
                        >
                          <span
                            className="block w-full bg-[var(--brand)] transition-[height] duration-200 ease-out"
                            style={{ height: done ? "100%" : "0%" }}
                          />
                        </span>
                      )}
                      <span
                        aria-hidden="true"
                        className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-bold transition-colors ${
                          done
                            ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-fg)]"
                            : active
                              ? "cr-stage-pulse border-[var(--brand)] bg-[var(--city-bg)] text-[var(--city-fg)]"
                              : "border-[var(--border)] bg-[var(--subtle)] text-[var(--muted)]"
                        }`}
                      >
                        {done ? (
                          <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                            <path
                              d="M3.5 8.5L6.5 11.5L12.5 4.5"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              style={{
                                strokeDasharray: 20,
                                strokeDashoffset: 0,
                                transition: "stroke-dashoffset 220ms ease-out",
                              }}
                            />
                          </svg>
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <div className="pt-0.5 min-w-0">
                        <div className="text-xs font-bold text-[var(--ink)]">{stage.title}</div>
                        <div className="text-[11px] text-[var(--muted)]">{stage.sub}</div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {/* Empty state */}
          {!triaging && !triageResult && !triageError && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
              <p className="text-sm font-semibold text-[var(--ink)]">
                Add a photo and confirm the map pin, then select Find the right office.
              </p>
              <ol className="space-y-3 text-sm text-[var(--muted)]">
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 text-xs font-bold text-[var(--brand)] shrink-0">
                    1.
                  </span>
                  <span>
                    <strong className="text-[var(--ink)]">Share a photo.</strong>{" "}
                    Snap or upload a picture and adjust the map pin if needed.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 text-xs font-bold text-[var(--brand)] shrink-0">
                    2.
                  </span>
                  <span>
                    <strong className="text-[var(--ink)]">See who handles it.</strong>{" "}
                    CivicRoute identifies whether it belongs to your city, county, state DOT, a utility, or your HOA anywhere in the US.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 text-xs font-bold text-[var(--brand)] shrink-0">
                    3.
                  </span>
                  <span>
                    <strong className="text-[var(--ink)]">Send or confirm.</strong>{" "}
                    Submit your prepared report, or confirm an existing neighbor report nearby.
                  </span>
                </li>
              </ol>
              <p className="border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]">
                We only use your photo and pin to route your report.
              </p>
            </div>
          )}

          {/* Receipt */}
          {dispatchReceipt && (
            <div
              role="status"
              className="cr-badge-pop rounded-xl border border-[var(--city-border)] bg-[var(--city-bg)] p-4 text-sm text-[var(--city-fg)] space-y-2"
            >
              <div className="flex items-center gap-2 font-bold">
                <IconCheck className="w-4 h-4 shrink-0" />
                <span>
                  {dispatchReceipt.mode === "merged"
                    ? dispatchReceipt.autoDispatched
                      ? `Threshold reached (${dispatchReceipt.upvotes}/${dispatchReceipt.threshold})! Report ${dispatchReceipt.ticketCode} automatically dispatched to ${dispatchReceipt.entityName}`
                      : `Confirmed existing report ${dispatchReceipt.ticketCode} (${dispatchReceipt.upvotes}/${dispatchReceipt.threshold} confirmations)${
                          dispatchReceipt.escalated && dispatchReceipt.newSeverity
                            ? ` and bumped priority to ${formatSeverityLabel(dispatchReceipt.newSeverity)}`
                            : ""
                        }`
                    : dispatchReceipt.mode === "queued_for_verification"
                      ? `Report ${dispatchReceipt.ticketCode} saved for boundary review`
                      : `Published report ${dispatchReceipt.ticketCode} (1/${dispatchReceipt.threshold || 3} confirmations)`}
                </span>
              </div>
              <p className="text-xs">
                {dispatchReceipt.mode === "pending_confirmations"
                  ? (() => {
                      const remaining = Math.max(0, (dispatchReceipt.threshold || 3) - 1);
                      return `It is now visible within 50 miles on the map and Activity page. Once ${remaining} more ${
                        remaining === 1 ? "neighbor confirms" : "neighbors confirm"
                      } it, CivicRoute automatically sends it to ${dispatchReceipt.entityName}.`;
                    })()
                  : dispatchReceipt.autoDispatched
                    ? dispatchReceipt.deliveryMode === "brevo_live" ||
                      dispatchReceipt.deliveryMode === "resend_live"
                      ? "The dispatch email (with one-click status links) has been sent and logged in Activity."
                      : "The dispatch record is now logged in Activity > Sent reports."
                    : dispatchReceipt.mode === "merged"
                      ? "Your photo was added as supporting evidence. Once this report reaches its local confirmation threshold, CivicRoute sends it automatically."
                      : "Review competing owners inside Activity > Boundary review."}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href={`/map?ticket=${encodeURIComponent(dispatchReceipt.ticketCode)}`}
                  className="inline-flex min-h-[40px] items-center rounded-lg border border-[var(--city-border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
                >
                  View neighborhood map
                </Link>
                <Link
                  href="/activity"
                  className="inline-flex min-h-[40px] items-center rounded-lg border border-[var(--city-border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
                >
                  Open Activity
                </Link>
              </div>

              {dispatchReceipt.ticketId && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!watchEmail.trim() || !dispatchReceipt.ticketId) return;
                    setWatchBusy(true);
                    setWatchStatus(null);
                    try {
                      const res = await fetch(`/api/tickets/${dispatchReceipt.ticketId}/watch`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ email: watchEmail.trim() }),
                      });
                      const json = await res.json();
                      if (!res.ok) throw new Error(json.error || "Could not save tracking email.");
                      setWatchStatus(
                        json.emailed
                          ? `Tracking link emailed to ${watchEmail.trim()}.`
                          : `Saved updates for ${watchEmail.trim()} (share link ready on map).`
                      );
                      setWatchEmail("");
                    } catch (err) {
                      setWatchStatus(
                        err instanceof Error ? err.message : "Could not save tracking email."
                      );
                    } finally {
                      setWatchBusy(false);
                    }
                  }}
                  className="mt-2 border-t border-[var(--city-border)] pt-3 space-y-2"
                >
                  <label
                    htmlFor="watch-email"
                    className="block text-[11px] font-semibold text-[var(--city-fg)]"
                  >
                    Get status updates (no account needed)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="watch-email"
                      type="email"
                      required
                      value={watchEmail}
                      onChange={(e) => setWatchEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="min-w-0 flex-1 min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)]"
                    />
                    <button
                      type="submit"
                      disabled={watchBusy}
                      className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-lg bg-[var(--brand)] px-3.5 text-xs font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)] disabled:opacity-60"
                    >
                      {watchBusy ? "Sending..." : "Email tracking link"}
                    </button>
                  </div>
                  {watchStatus && (
                    <p role="status" className="text-[11px] font-medium text-[var(--city-fg)]">
                      {watchStatus}
                    </p>
                  )}
                </form>
              )}
            </div>
          )}

          {dispatchError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--hazard-border)] bg-[var(--hazard-bg)] p-4 text-sm text-[var(--hazard-fg)]"
            >
              {dispatchError}
            </div>
          )}

          {/* Full Triage Result */}
          {triageResult && (
            <div className="cr-preview-enter space-y-4">
              {/* Emergency Warning */}
              {triageResult.vision.emergency_warning && (
                <div
                  role="alert"
                  className="rounded-lg border-2 border-[var(--accent)] bg-[var(--hazard-bg)] p-4 text-sm text-[var(--hazard-fg)] space-y-1"
                >
                  <div className="flex items-center gap-2 font-bold">
                    <IconAlert className="w-4 h-4 shrink-0" />
                    <span>Immediate Life-Safety Hazard Detected</span>
                  </div>
                  <p>
                    {triageResult.vision.emergency_message ||
                      "Call 911 or your local electric utility emergency line immediately. Do not approach."}
                  </p>
                </div>
              )}

              {/* Side-by-Side Visual Duplicate Comparison (ST_DWithin + pgvector cosine) */}
              {triageResult.duplicates.length > 0 && !dispatchReceipt && (
                <div className="rounded-xl border-2 border-[var(--urgent-border)] bg-[var(--urgent-bg)] p-4 space-y-3 text-[var(--urgent-fg)]">
                  <div className="flex items-start gap-2">
                    <IconAlert className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-bold">
                        Possible duplicate detected within 50 meters
                      </h3>
                      <p className="text-xs">
                        Compare your photo with the existing open report. Confirming merges your
                        photo as evidence and escalates priority automatically when the local
                        confirmation threshold is reached.
                      </p>
                    </div>
                  </div>
                  {triageResult.duplicates.map((dup) => {
                    const nextCount = dup.upvotes + 1;
                    const bumpLabel =
                      nextCount >= 3 && dup.severity !== "safety_hazard"
                        ? "Bumps to Safety Hazard"
                        : nextCount === 2 &&
                            (dup.severity === "standard" || dup.severity === "cosmetic")
                          ? "Bumps to Urgent"
                          : `Adds confirmation #${nextCount}`;

                    return (
                      <div
                        key={dup.id}
                        className="rounded-lg border border-[var(--urgent-border)] bg-[var(--surface)] p-3.5 text-[var(--ink)] space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-[var(--ink)]">
                              {dup.ticket_code}
                            </span>
                            <span className="rounded bg-[var(--subtle)] px-2 py-0.5 font-mono font-semibold text-[var(--ink)]">
                              {Math.round(dup.distance_m)} m away
                            </span>
                            <span className="rounded bg-[var(--city-bg)] px-2 py-0.5 font-mono font-semibold text-[var(--city-fg)]">
                              {Math.round(dup.similarity * 100)}% match
                            </span>
                          </div>
                          <span className="font-semibold text-[var(--accent)]">
                            {bumpLabel}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                              Your new photo
                            </span>
                            <div className="aspect-[16/10] overflow-hidden rounded-md border border-[var(--border)] bg-[var(--subtle)]">
                              {imageDataUrl && (
                                <img
                                  src={imageDataUrl}
                                  alt="Your uploaded photo"
                                  width={480}
                                  height={300}
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </div>
                          </div>
                          <div className="space-y-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                              Existing ({dup.upvotes} confirmation{dup.upvotes === 1 ? "" : "s"})
                            </span>
                            <div className="aspect-[16/10] overflow-hidden rounded-md border border-[var(--border)] bg-[var(--subtle)] flex items-center justify-center text-[11px] text-[var(--muted)]">
                              {dup.photo_data_url ? (
                                <img
                                  src={dup.photo_data_url}
                                  alt={dup.title}
                                  width={480}
                                  height={300}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                "No photo saved"
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <p className="text-sm font-bold truncate">{dup.title}</p>
                            <p className="text-xs text-[var(--muted)] truncate">
                              {dup.address}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={dispatching}
                            onClick={() => void handleSubmitAction("merge_duplicate", dup.id)}
                            className="cr-lift cr-btn-shimmer inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[var(--brand)] px-4 text-xs font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)] disabled:opacity-60"
                          >
                            <IconUpvote className="w-3.5 h-3.5" />
                            <span>Confirm Same Issue (+1 Resident)</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Confidence-Gated Verification Alert */}
              {triageResult.needs_verification && !dispatchReceipt && (
                <div className="rounded-lg border border-[var(--urgent-border)] bg-[var(--urgent-bg)] p-4 space-y-3 text-[var(--urgent-fg)]">
                  <div className="flex items-start gap-2">
                    <IconAlert className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold">
                        Quick boundary check recommended
                      </h3>
                      <p className="text-xs">{triageResult.verification_reason}</p>
                    </div>
                  </div>
                  {triageResult.competing_jurisdictions.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {triageResult.competing_jurisdictions.map((cand) => (
                        <div
                          key={`${cand.entity_name}-${cand.entity_type}`}
                          className="rounded-md border border-[var(--urgent-border)] bg-[var(--surface)] p-3 text-xs text-[var(--ink)] space-y-1"
                        >
                          <div className="font-bold">{cand.entity_name}</div>
                          <div className="font-mono text-[var(--muted)]">
                            {formatEntityTypeLabel(cand.entity_type)} | {cand.policy_basis}
                          </div>
                          <p className="text-[var(--muted)]">{cand.spatial_evidence}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Primary Routing Decision Card with BorderBeam */}
              <div className="relative overflow-hidden rounded-xl border border-[var(--brand)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
                <BorderBeam active={!dispatchReceipt} />
                {/* Live editable header synced with user edits */}
                <div className="flex flex-wrap items-center gap-2">
                  <EntityBadge
                    entityType={editEntityType}
                    label={editEntityName || triageResult.routed_entity_name}
                  />
                  <SeverityBadge severity={severityOverride ?? triageResult.vision.severity} />
                  {privacyRedacted && (
                    <span className="rounded border border-[var(--border-strong)] bg-[var(--subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink)]">
                      Privacy blurred ({redactionCount})
                    </span>
                  )}
                  {triageResult.needs_verification && (
                    <StatusBadge status="needs_verification" />
                  )}
                  <span className="ml-auto text-xs font-mono font-semibold text-[var(--muted)]">
                    {Math.round(triageResult.overall_confidence * 100)}% confidence
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-lg font-bold text-[var(--ink)]">
                    {editTitle || triageResult.vision.title}
                  </h3>
                  <p className="text-sm text-[var(--ink)]">{triageResult.routing_reason}</p>
                  <p className="text-xs text-[var(--muted)]">
                    Visual clues: {triageResult.vision.visual_evidence}
                  </p>
                </div>

                {/* Defect Signals & Editable Priority Override */}
                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ink)]">
                      Detected defect cues &amp; priority override
                    </span>
                    <span className="text-xs font-medium text-[var(--muted)] capitalize">
                      {triageResult.vision.defect_category.replaceAll("_", " ")} ·{" "}
                      {triageResult.vision.asset_type.replaceAll("_", " ")}
                    </span>
                  </div>
                  {triageResult.vision.hazard_indicators?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {triageResult.vision.hazard_indicators.map((cue) => (
                        <span
                          key={cue}
                          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 font-medium text-[var(--ink)]"
                        >
                          {cue}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[var(--muted)] font-medium mr-1">Priority:</span>
                    {(["safety_hazard", "urgent", "standard", "cosmetic"] as const).map((sev) => {
                      const active = (severityOverride ?? triageResult.vision.severity) === sev;
                      return (
                        <button
                          key={sev}
                          type="button"
                          onClick={() => setSeverityOverride(sev)}
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            active
                              ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-fg)]"
                              : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--subtle)]"
                          }`}
                        >
                          {formatSeverityLabel(sev)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Prominent "Why This Office?" Ordinance Proof Panel (pgvector RAG) */}
                {triageResult.cited_clauses.length > 0 && (
                  <div className="rounded-lg border border-[var(--city-border)] bg-[var(--city-bg)] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--city-fg)]">
                        Why this office? (Matched Ordinance / CC&amp;R)
                      </h4>
                      <span className="font-mono text-[10px] font-semibold text-[var(--city-fg)]">
                        Policy match ({triageResult.cited_clauses.length} clause{triageResult.cited_clauses.length === 1 ? "" : "s"})
                      </span>
                    </div>
                    <ul className="space-y-2 text-xs">
                      {triageResult.cited_clauses.map((clause) => (
                        <li
                          key={clause.code_ref}
                          className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5 space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                            <span className="font-semibold text-[var(--brand)]">
                              {clause.code_ref}
                            </span>
                            <span className="rounded bg-[var(--city-bg)] px-1.5 py-0.5 font-semibold text-[var(--city-fg)]">
                              {Math.round(clause.similarity * 100)}% relevance
                            </span>
                          </div>
                          <div className="font-semibold text-[var(--ink)]">{clause.title}</div>
                          <p className="text-[var(--muted)]">{clause.excerpt}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Plain-English Editable Report Form (replaces raw JSON preview) */}
                {(() => {
                  const hasEdits =
                    editTitle !== triageResult.vision.title ||
                    editEntityName !== triageResult.routed_entity_name ||
                    editEntityType !== triageResult.routed_entity_type ||
                    editAddress !== triageResult.address ||
                    (severityOverride !== null &&
                      severityOverride !== triageResult.vision.severity);

                  return (
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--subtle)] p-4 space-y-3.5 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-[var(--ink)]">
                            Review &amp; edit your report
                          </h4>
                          <p className="text-xs text-[var(--muted)]">
                            Change anything below before you publish it to your neighbors and local office.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {hasEdits && (
                            <button
                              type="button"
                              onClick={() => applyDefaultsFromTriage(triageResult, description)}
                              className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--bg)]"
                            >
                              Reset changes
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={handleCopyPayload}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--city-bg)]"
                          >
                            <ActionSwapBlur value={copiedPayload ? "copied" : "copy"}>
                              <IconCopy className="w-3.5 h-3.5" />
                              <span>{copiedPayload ? "Copied" : "Copy report text"}</span>
                            </ActionSwapBlur>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="edit-report-title"
                          className="block text-xs font-semibold text-[var(--ink)]"
                        >
                          Issue title
                        </label>
                        <input
                          id="edit-report-title"
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label
                            htmlFor="edit-report-office"
                            className="block text-xs font-semibold text-[var(--ink)]"
                          >
                            Assigned office
                          </label>
                          <input
                            id="edit-report-office"
                            type="text"
                            value={editEntityName}
                            onChange={(e) => setEditEntityName(e.target.value)}
                            className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
                          />
                        </div>
                        <div className="space-y-1">
                          <label
                            htmlFor="edit-report-office-type"
                            className="block text-xs font-semibold text-[var(--ink)]"
                          >
                            Office type
                          </label>
                          <select
                            id="edit-report-office-type"
                            value={editEntityType}
                            onChange={(e) => setEditEntityType(e.target.value as EntityType)}
                            className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
                          >
                            <option value="city_311">City limits</option>
                            <option value="county_311">County jurisdiction</option>
                            <option value="hoa">Neighborhood / HOA</option>
                            <option value="state_dot">State / US highway</option>
                            <option value="utility">Electric utility</option>
                          </select>
                        </div>
                      </div>

                      {triageResult.competing_jurisdictions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="text-[var(--muted)] font-medium">Switch office:</span>
                          {triageResult.competing_jurisdictions.map((cand) => (
                            <button
                              key={`${cand.entity_name}-${cand.entity_type}`}
                              type="button"
                              onClick={() => {
                                setEditEntityName(cand.entity_name);
                                setEditEntityType(cand.entity_type);
                              }}
                              className="rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--ink)] hover:border-[var(--brand)] hover:text-[var(--brand)]"
                            >
                              {cand.entity_name}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1">
                        <label
                          htmlFor="edit-report-address"
                          className="block text-xs font-semibold text-[var(--ink)]"
                        >
                          Location / address
                        </label>
                        <input
                          id="edit-report-address"
                          type="text"
                          value={editAddress}
                          onChange={(e) => setEditAddress(e.target.value)}
                          className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="edit-report-message"
                          className="block text-xs font-semibold text-[var(--ink)]"
                        >
                          Message to the office
                        </label>
                        <textarea
                          id="edit-report-message"
                          rows={4}
                          value={editMessage}
                          onChange={(e) => setEditMessage(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2.5 text-sm leading-relaxed text-[var(--ink)]"
                        />
                      </div>
                    </div>
                  );
                })()}

                {/* Action buttons */}
                {!dispatchReceipt && (
                  <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    {triageResult.needs_verification ? (
                      <>
                        <button
                          type="button"
                          disabled={dispatching}
                          onClick={() => void handleSubmitAction("queue_verification")}
                          className="cr-lift cr-btn-shimmer flex-1 min-h-[48px] rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
                        >
                          {dispatching
                            ? "Saving..."
                            : "Send for boundary review"}
                        </button>
                        <button
                          type="button"
                          disabled={dispatching}
                          onClick={() => void handleSubmitAction("dispatch")}
                          className="cr-lift min-h-[48px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] disabled:opacity-60 transition-colors"
                        >
                          Send anyway
                        </button>
                      </>
                    ) : (() => {
                      const activeSev = severityOverride ?? triageResult.vision.severity;
                      const dynBase = triageResult.dynamic_threshold;
                      const liveDyn = dynBase
                        ? calculateThresholdFromPopulation({
                            population: dynBase.areaPopulation,
                            severity: activeSev,
                            entityType: triageResult.routed_entity_type,
                            areaLabel: dynBase.areaLabel,
                            source: dynBase.populationSource,
                          })
                        : null;
                      const liveThreshold = liveDyn?.threshold ?? 15;
                      return (
                        <div className="w-full space-y-2">
                          <button
                            type="button"
                            disabled={dispatching}
                            onClick={() => void handleSubmitAction("dispatch")}
                            className="cr-lift cr-btn-shimmer w-full min-h-[48px] rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
                          >
                            {dispatching
                              ? "Publishing report..."
                              : `Publish for community confirmation (1/${liveThreshold})`}
                          </button>
                          <p className="text-center text-xs text-[var(--muted)]">
                            {liveDyn ? (
                              <>
                                Representative quorum for{" "}
                                <strong className="text-[var(--ink)]">{liveDyn.areaLabel}</strong>{" "}
                                (pop. <strong>{liveDyn.areaPopulation.toLocaleString()}</strong> ·{" "}
                                {liveDyn.perCapitaRate}): auto-dispatches to{" "}
                                <strong className="text-[var(--ink)]">
                                  {triageResult.routed_entity_name}
                                </strong>{" "}
                                at <strong>{liveThreshold}</strong> confirmations.
                              </>
                            ) : (
                              <>
                                Reports are automatically sent to{" "}
                                <strong className="text-[var(--ink)]">
                                  {triageResult.routed_entity_name}
                                </strong>{" "}
                                once the local population quorum confirms the issue.
                              </>
                            )}
                          </p>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              {triageResult.agent_trace?.length > 0 && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                  <ExecutionTimeline
                    heading="How we checked your report"
                    items={traceToTimelineItems(triageResult.agent_trace)}
                  />
                </div>
              )}
            </div>
          )}
        </section>
      </div>
      <SlowLoadArcade
        active={triaging || autofilling}
        delayMs={triaging ? 700 : 1000}
        title={triaging ? "Routing your report..." : "Reading your photo..."}
        subtitle={
          triaging
            ? "Checking boundaries, inspecting your photo, and matching local policy. Play while you wait."
            : "Extracting issue summary and details from your photo. Play while you wait."
        }
      />
    </>
  );
}
