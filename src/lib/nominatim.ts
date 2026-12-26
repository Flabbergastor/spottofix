export interface GeocodedPlace {
  displayName: string;
  city: string | null;
  county: string | null;
  state: string | null;
  lat: number;
  lng: number;
}

const USER_AGENT = "CivicRoute-ForgeHacks/0.1 (civic-routing-mvp)";

export async function reverseGeocode(lat: number, lng: number): Promise<GeocodedPlace | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`;
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      display_name?: string;
      address?: {
        city?: string;
        town?: string;
        village?: string;
        county?: string;
        state?: string;
      };
    };
    const addr = data.address ?? {};
    return {
      displayName: data.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      city: addr.city || addr.town || addr.village || null,
      county: addr.county || null,
      state: addr.state || null,
      lat,
      lng,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function forwardGeocode(query: string): Promise<GeocodedPlace[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=us&limit=5&addressdetails=1&q=${encodeURIComponent(
      trimmed
    )}`;
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const items = (await res.json()) as Array<{
      lat: string;
      lon: string;
      display_name: string;
      address?: {
        city?: string;
        town?: string;
        village?: string;
        county?: string;
        state?: string;
      };
    }>;
    return items.map((item) => ({
      displayName: item.display_name,
      city: item.address?.city || item.address?.town || item.address?.village || null,
      county: item.address?.county || null,
      state: item.address?.state || null,
      lat: Number(item.lat),
      lng: Number(item.lon),
    }));
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
