export interface UserLocationState {
  lat: number;
  lng: number;
  label: string;
}

export const DEFAULT_USER_LOCATION: UserLocationState = {
  lat: 34.2073,
  lng: -84.1402,
  label: "Cumming, GA",
};

const STORAGE_KEY = "civicroute:user-location";

export function loadUserLocation(): UserLocationState {
  if (typeof window === "undefined") return DEFAULT_USER_LOCATION;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_USER_LOCATION;
    const parsed = JSON.parse(raw) as Partial<UserLocationState>;
    if (
      typeof parsed.lat === "number" &&
      Number.isFinite(parsed.lat) &&
      typeof parsed.lng === "number" &&
      Number.isFinite(parsed.lng) &&
      typeof parsed.label === "string"
    ) {
      return { lat: parsed.lat, lng: parsed.lng, label: parsed.label };
    }
  } catch {
    // Ignore storage failures
  }
  return DEFAULT_USER_LOCATION;
}

export function saveUserLocation(loc: UserLocationState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(loc));
  } catch {
    // Ignore quota errors
  }
}
