import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI, Type } from "@google/genai";
import { generateText, Output } from "ai";
import { z } from "zod";
import {
  SeveritySchema,
  VisionOutputSchema,
  type PrivacyRedaction,
  type ResolutionAiVerdict,
  type VisionOutput,
} from "@/lib/types";

const VISION_MODEL_DIRECT = "gemini-3.5-flash-lite";
const VISION_MODEL_GATEWAY = "google/gemini-2.5-flash-lite";

const VISION_CACHE_TTL_MS = 15 * 60 * 1000;
const VISION_CACHE_MAX = 80;
const visionCache = new Map<string, { expiresAt: number; value: VisionOutput }>();

function getCachedVision(key: string): VisionOutput | null {
  const entry = visionCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    visionCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedVision(key: string, value: VisionOutput) {
  if (visionCache.size >= VISION_CACHE_MAX) {
    const oldest = visionCache.keys().next().value;
    if (oldest !== undefined) visionCache.delete(oldest);
  }
  visionCache.set(key, { expiresAt: Date.now() + VISION_CACHE_TTL_MS, value });
}

const PrivacyRedactionGatewaySchema = z.object({
  label: z.enum(["license_plate", "face", "house_number"]),
  bbox: z.array(z.number()).length(4),
});

const VisionAgentGatewaySchema = z.object({
  defect_category: z.string(),
  asset_type: z.string(),
  severity: SeveritySchema,
  title: z.string(),
  summary: z.string(),
  visual_evidence: z.string(),
  hazard_indicators: z.array(z.string()),
  defect_bbox: z.array(z.number()).length(4).nullable(),
  privacy_redactions: z.array(PrivacyRedactionGatewaySchema).optional().default([]),
  vision_confidence: z.number(),
  emergency_warning: z.boolean(),
  emergency_message: z.string().nullable(),
});

const ResolutionVerdictGatewaySchema = z.object({
  same_location: z.boolean(),
  defect_resolved: z.boolean(),
  confidence: z.number(),
  summary: z.string(),
  flagged_mismatch: z.boolean(),
});

function normalizeVisionOutput(raw: Record<string, unknown>): VisionOutput {
  const rawBbox = raw.defect_bbox;
  const normalizedBbox =
    Array.isArray(rawBbox) && rawBbox.length === 4
      ? (rawBbox.map((n) => Math.max(0, Math.min(1000, Number(n)))) as [
          number,
          number,
          number,
          number,
        ])
      : null;

  const rawRedactions = Array.isArray(raw.privacy_redactions)
    ? raw.privacy_redactions
    : [];
  const normalizedRedactions: PrivacyRedaction[] = [];
  for (const item of rawRedactions) {
    if (
      item &&
      typeof item === "object" &&
      "label" in item &&
      "bbox" in item &&
      Array.isArray((item as { bbox?: unknown }).bbox) &&
      (item as { bbox: unknown[] }).bbox.length === 4
    ) {
      const lbl = String((item as { label: unknown }).label);
      if (lbl === "license_plate" || lbl === "face" || lbl === "house_number") {
        normalizedRedactions.push({
          label: lbl,
          bbox: (item as { bbox: unknown[] }).bbox.map((n) =>
            Math.max(0, Math.min(1000, Number(n)))
          ) as [number, number, number, number],
        });
      }
    }
  }

  return VisionOutputSchema.parse({
    ...raw,
    defect_bbox: normalizedBbox,
    privacy_redactions: normalizedRedactions,
    vision_confidence: Math.max(
      0,
      Math.min(1, Number(raw.vision_confidence ?? 0.5))
    ),
  });
}

export async function runVisionAgent(params: {
  apiKey: string;
  aiGatewayApiKey?: string;
  imageBase64: string;
  mimeType: string;
  description: string;
}): Promise<VisionOutput> {
  const noteClean = params.description.trim();
  const imgHash = crypto.createHash("sha256").update(params.imageBase64).digest("hex").slice(0, 24);
  const cacheKey = `${imgHash}|${noteClean.toLowerCase().slice(0, 120)}`;
  const cached = getCachedVision(cacheKey);
  if (cached) return cached;

  const prompt = [
    "Civic photo triage. Inspect photo + note and return JSON.",
    "Severity: safety_hazard (immediate danger: deep pothole, guardrail, downed wire, collapsed drain), urgent (major outage/blocked gate/leak), standard (minor wear/sign/brush), cosmetic (litter/graffiti).",
    "emergency_warning=true only for downed power lines, fire/gas, or road collapse.",
    "defect_bbox & privacy_redactions (license_plate|face|house_number): [ymin,xmin,ymax,xmax] 0-1000, or null/[].",
    "Plain English, concise, no em dashes.",
    noteClean ? `Note: ${noteClean.slice(0, 400)}` : "Note: (none)",
  ].join("\n");

  let resultOut: VisionOutput | null = null;

  if (params.aiGatewayApiKey) {
    try {
      const result = await generateText({
        model: VISION_MODEL_GATEWAY,
        maxOutputTokens: 900,
        output: Output.object({ schema: VisionAgentGatewaySchema }),
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              {
                type: "file",
                mediaType: params.mimeType,
                data: params.imageBase64,
              },
            ],
          },
        ],
      });
      if (result.output) {
        resultOut = normalizeVisionOutput(
          result.output as unknown as Record<string, unknown>
        );
      }
    } catch (err) {
      console.warn(
        "[Vision Agent] Vercel AI Gateway failed, falling back to @google/genai:",
        err instanceof Error ? err.message : err
      );
    }
  }

  if (!resultOut) {
    const ai = new GoogleGenAI({ apiKey: params.apiKey });
    const response = await ai.models.generateContent({
      model: VISION_MODEL_DIRECT,
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: params.mimeType,
                data: params.imageBase64,
              },
            },
            { text: prompt },
          ],
        },
      ],
      config: {
        maxOutputTokens: 900,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            defect_category: { type: Type.STRING },
            asset_type: { type: Type.STRING },
            severity: {
              type: Type.STRING,
              enum: ["safety_hazard", "urgent", "standard", "cosmetic"],
            },
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            visual_evidence: { type: Type.STRING },
            hazard_indicators: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            defect_bbox: {
              type: Type.ARRAY,
              items: { type: Type.NUMBER },
              nullable: true,
            },
            privacy_redactions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: {
                    type: Type.STRING,
                    enum: ["license_plate", "face", "house_number"],
                  },
                  bbox: {
                    type: Type.ARRAY,
                    items: { type: Type.NUMBER },
                  },
                },
                required: ["label", "bbox"],
              },
            },
            vision_confidence: { type: Type.NUMBER },
            emergency_warning: { type: Type.BOOLEAN },
            emergency_message: { type: Type.STRING, nullable: true },
          },
          required: [
            "defect_category",
            "asset_type",
            "severity",
            "title",
            "summary",
            "visual_evidence",
            "hazard_indicators",
            "defect_bbox",
            "vision_confidence",
            "emergency_warning",
            "emergency_message",
          ],
        },
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new Error("Vision Agent returned an empty response.");
    }

    resultOut = normalizeVisionOutput(JSON.parse(rawText) as Record<string, unknown>);
  }

  setCachedVision(cacheKey, resultOut);
  return resultOut;
}

function loadServerImage(source: string): { mimeType: string; base64: string } {
  const match = source.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], base64: match[2] };
  }
  if (source.startsWith("/")) {
    const safeRel = source.replace(/^\/+/, "");
    const absPath = path.join(process.cwd(), "public", safeRel);
    const publicRoot = path.join(process.cwd(), "public");
    if (!absPath.startsWith(publicRoot) || !fs.existsSync(absPath)) {
      throw new Error("Referenced sample photo could not be found.");
    }
    const ext = path.extname(absPath).toLowerCase();
    const mimeType = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    return { mimeType, base64: fs.readFileSync(absPath).toString("base64") };
  }
  throw new Error("Invalid image format for Before/After verification.");
}

export async function verifyBeforeAfterFix(params: {
  apiKey: string;
  aiGatewayApiKey?: string;
  beforeImage: string;
  afterImage: string;
  issueTitle: string;
  defectCategory: string;
}): Promise<ResolutionAiVerdict> {
  const before = loadServerImage(params.beforeImage);
  const after = loadServerImage(params.afterImage);

  const prompt = [
    `Compare BEFORE (img 1) and AFTER (img 2) for: ${params.issueTitle} (${params.defectCategory}).`,
    "Return JSON: same_location (bool), defect_resolved (bool), flagged_mismatch (!same_location || !defect_resolved), confidence (0-1), summary (1 plain-English sentence, no em dashes).",
  ].join("\n");

  if (params.aiGatewayApiKey) {
    try {
      const result = await generateText({
        model: VISION_MODEL_GATEWAY,
        maxOutputTokens: 500,
        output: Output.object({ schema: ResolutionVerdictGatewaySchema }),
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "text", text: "BEFORE:" },
              { type: "file", mediaType: before.mimeType, data: before.base64 },
              { type: "text", text: "AFTER:" },
              { type: "file", mediaType: after.mimeType, data: after.base64 },
            ],
          },
        ],
      });
      if (result.output) {
        return {
          same_location: Boolean(result.output.same_location),
          defect_resolved: Boolean(result.output.defect_resolved),
          confidence: Math.max(0, Math.min(1, Number(result.output.confidence))),
          summary: String(result.output.summary),
          flagged_mismatch: Boolean(
            result.output.flagged_mismatch ||
              !result.output.same_location ||
              !result.output.defect_resolved
          ),
        };
      }
    } catch (err) {
      console.warn(
        "[Before/After] Gateway failed, falling back to @google/genai:",
        err instanceof Error ? err.message : err
      );
    }
  }

  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  const response = await ai.models.generateContent({
    model: VISION_MODEL_DIRECT,
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          { text: "BEFORE:" },
          { inlineData: { mimeType: before.mimeType, data: before.base64 } },
          { text: "AFTER:" },
          { inlineData: { mimeType: after.mimeType, data: after.base64 } },
        ],
      },
    ],
    config: {
      maxOutputTokens: 220,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          same_location: { type: Type.BOOLEAN },
          defect_resolved: { type: Type.BOOLEAN },
          confidence: { type: Type.NUMBER },
          summary: { type: Type.STRING },
          flagged_mismatch: { type: Type.BOOLEAN },
        },
        required: [
          "same_location",
          "defect_resolved",
          "confidence",
          "summary",
          "flagged_mismatch",
        ],
      },
    },
  });

  if (!response.text) {
    throw new Error("Before/After verifier returned an empty response.");
  }
  const parsed = JSON.parse(response.text) as ResolutionAiVerdict;
  return {
    same_location: Boolean(parsed.same_location),
    defect_resolved: Boolean(parsed.defect_resolved),
    confidence: Math.max(0, Math.min(1, Number(parsed.confidence ?? 0.5))),
    summary: String(parsed.summary || "Comparison completed."),
    flagged_mismatch: Boolean(
      parsed.flagged_mismatch || !parsed.same_location || !parsed.defect_resolved
    ),
  };
}
