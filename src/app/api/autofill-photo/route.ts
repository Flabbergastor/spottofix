import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runVisionAgent } from "@/lib/agents/vision-agent";
import { getEnvConfig } from "@/lib/env";

export const dynamic = "force-dynamic";

const AutofillSchema = z.object({
  imageDataUrl: z.string().min(20, "Provide a valid photo to auto-fill."),
});

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error("Photo must be a valid base64 image data URL.");
  }
  return { mimeType: match[1], base64: match[2] };
}

export async function POST(req: NextRequest) {
  const env = getEnvConfig();
  if (!env.aiGatewayConfigured && !env.geminiConfigured) {
    return NextResponse.json(
      {
        error:
          "Photo auto-fill is unavailable because no AI API key is configured.",
      },
      { status: 503 }
    );
  }

  let body: z.infer<typeof AutofillSchema>;
  try {
    body = AutofillSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof z.ZodError
            ? err.issues[0]?.message || "Invalid photo payload."
            : "Invalid JSON request body.",
      },
      { status: 400 }
    );
  }

  let parsedImage: { mimeType: string; base64: string };
  try {
    parsedImage = parseDataUrl(body.imageDataUrl);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid image format." },
      { status: 400 }
    );
  }

  try {
    const vision = await runVisionAgent({
      apiKey: env.geminiApiKey,
      aiGatewayApiKey: env.aiGatewayApiKey,
      imageBase64: parsedImage.base64,
      mimeType: parsedImage.mimeType,
      description: "",
    });

    const parts = [vision.summary.trim()];
    if (
      vision.visual_evidence &&
      vision.visual_evidence.trim().toLowerCase() !== vision.summary.trim().toLowerCase()
    ) {
      parts.push(vision.visual_evidence.trim());
    }
    const description = parts.filter(Boolean).join(" ").slice(0, 1200);

    return NextResponse.json({
      title: vision.title,
      description,
      defect_category: vision.defect_category,
      asset_type: vision.asset_type,
      severity: vision.severity,
      defect_bbox: vision.defect_bbox,
      emergency_warning: vision.emergency_warning,
      emergency_message: vision.emergency_message,
    });
  } catch (err) {
    console.error("[/api/autofill-photo]", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Could not read photo: ${err.message}`
            : "Could not auto-fill fields from photo.",
      },
      { status: 500 }
    );
  }
}
