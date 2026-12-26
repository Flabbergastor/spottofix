import { NextRequest, NextResponse } from "next/server";
import { forwardGeocode, reverseGeocode } from "@/lib/nominatim";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q");
  const lat = req.nextUrl.searchParams.get("lat");
  const lng = req.nextUrl.searchParams.get("lng");

  if (q) {
    const results = await forwardGeocode(q);
    return NextResponse.json({ results });
  }

  if (lat && lng) {
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      return NextResponse.json({ error: "Invalid coordinates." }, { status: 400 });
    }
    const place = await reverseGeocode(parsedLat, parsedLng);
    return NextResponse.json({ place });
  }

  return NextResponse.json(
    { error: "Provide either q (search query) or lat and lng parameters." },
    { status: 400 }
  );
}
