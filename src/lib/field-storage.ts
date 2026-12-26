export interface FieldDraft {
  description: string;
  address: string;
  addressQuery: string;
  lat: number;
  lng: number;
}

export interface RecentAddressSearch {
  displayName: string;
  lat: number;
  lng: number;
  savedAt: string;
}

const DRAFT_KEY = "civicroute-field-draft-v1";
const RECENT_SEARCHES_KEY = "civicroute-recent-searches-v1";
const MAX_RECENT = 5;

export function saveFieldDraft(draft: FieldDraft): void {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage unavailable in private mode
  }
}

export function loadFieldDraft(): Partial<FieldDraft> | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FieldDraft>;
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}

export function loadRecentSearches(): RecentAddressSearch[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_RECENT) as RecentAddressSearch[];
  } catch {
    return [];
  }
}

export function saveRecentSearch(entry: {
  displayName: string;
  lat: number;
  lng: number;
}): RecentAddressSearch[] {
  const existing = loadRecentSearches();
  const deduped = existing.filter(
    (item) =>
      item.displayName.toLowerCase() !== entry.displayName.toLowerCase()
  );
  const next: RecentAddressSearch[] = [
    {
      displayName: entry.displayName,
      lat: entry.lat,
      lng: entry.lng,
      savedAt: new Date().toISOString(),
    },
    ...deduped,
  ].slice(0, MAX_RECENT);

  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function clearRecentSearches(): void {
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Ignore
  }
}

export function buildGoogleMapsDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${lat},${lng}`
  )}`;
}
