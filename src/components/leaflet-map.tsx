"use client";

import L from "leaflet";
import { useEffect, useRef } from "react";
import type { TicketRecord } from "@/lib/types";

export interface BoundaryFeatureCollection {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    id?: string;
    properties: {
      name: string;
      entity_type: string;
      priority: number;
      is_demo_seeded?: boolean;
      metadata?: {
        hidden_on_map?: boolean;
        source?: string;
        region?: string;
      };
    };
    geometry: GeoJSON.Geometry;
  }>;
}

export interface MapViewportBounds {
  west: number;
  south: number;
  east: number;
  north: number;
  zoom: number;
}

interface LeafletMapProps {
  center: [number, number];
  zoom?: number;
  selectedPin?: [number, number] | null;
  highlightOwnerName?: string | null;
  highlightedTicketId?: string | null;
  activeTicketId?: string | null;
  onSelectPin?: (lat: number, lng: number) => void;
  onDragPin?: (lat: number, lng: number) => void;
  onViewportChange?: (bounds: MapViewportBounds) => void;
  boundaries?: BoundaryFeatureCollection | null;
  showBoundaries?: boolean;
  tickets?: TicketRecord[];
  onSelectTicket?: (ticket: TicketRecord) => void;
  heightClassName?: string;
}

function boundaryStyle(entityType: string, isLine: boolean): L.PathOptions {
  if (isLine) {
    return {
      color: "#1B4D7A",
      weight: 3.5,
      opacity: 0.78,
    };
  }
  switch (entityType) {
    case "state_border":
      return {
        color: "#145A46",
        weight: 1.8,
        opacity: 0.65,
        dashArray: "4 4",
        fillColor: "#145A46",
        fillOpacity: 0.015,
      };
    case "hoa":
      return {
        color: "#2D3E4D",
        weight: 1.5,
        fillColor: "#4A6882",
        fillOpacity: 0.16,
      };
    case "state_dot":
      return {
        color: "#1B4D7A",
        weight: 1.8,
        fillColor: "#2B74B8",
        fillOpacity: 0.24,
      };
    case "city_311":
      return {
        color: "#145A46",
        weight: 2.2,
        fillColor: "#145A46",
        fillOpacity: 0.09,
      };
    case "county_311":
      return {
        color: "#49555D",
        weight: 1.8,
        dashArray: "6 5",
        fillColor: "#49555D",
        fillOpacity: 0.02,
      };
    default:
      return {
        color: "#736E63",
        weight: 1.2,
        fillColor: "#736E63",
        fillOpacity: 0.05,
      };
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatBoundaryLabel(entityType: string): string {
  switch (entityType) {
    case "state_border":
      return "US State";
    case "city_311":
      return "City jurisdiction";
    case "county_311":
      return "County jurisdiction";
    case "hoa":
      return "Neighborhood / HOA";
    case "state_dot":
      return "State / US highway";
    case "utility":
      return "Electric utility";
    default:
      return "Service area";
  }
}

function pinIcon(color: string, label: string, dropAnimate = false, burst = false) {
  return L.divIcon({
    className: "civicroute-marker",
    html: `<div class="cr-marker-inner${dropAnimate ? " cr-pin-drop" : ""}${burst ? " cr-marker-burst" : ""}" style="position:relative;width:28px;height:28px;">${
      dropAnimate ? `<span class="cr-pin-ripple" aria-hidden="true"></span>` : ""
    }<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:${color};border:2px solid #FFFFFF;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;"><span style="transform:rotate(45deg);color:#FFFFFF;font-size:11px;font-weight:700;font-family:Public Sans,sans-serif;">${label}</span></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
  });
}

export default function LeafletMap({
  center,
  zoom = 12,
  selectedPin,
  highlightOwnerName = null,
  highlightedTicketId = null,
  activeTicketId = null,
  onSelectPin,
  onDragPin,
  onViewportChange,
  boundaries,
  showBoundaries = true,
  tickets = [],
  onSelectTicket,
  heightClassName = "h-[300px] sm:h-[340px]",
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const boundaryLayerRef = useRef<L.GeoJSON | null>(null);
  const boundaryByNameRef = useRef<Map<string, L.Path[]>>(new Map());
  const ticketLayerRef = useRef<L.LayerGroup | null>(null);
  const ticketMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const pinMarkerRef = useRef<L.Marker | null>(null);
  const onSelectPinRef = useRef(onSelectPin);
  const onDragPinRef = useRef(onDragPin);
  const onSelectTicketRef = useRef(onSelectTicket);
  const onViewportChangeRef = useRef(onViewportChange);
  const viewportTimerRef = useRef<number | null>(null);
  const dragThrottleRef = useRef(0);
  const lastViewRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);

  onSelectPinRef.current = onSelectPin;
  onDragPinRef.current = onDragPin;
  onSelectTicketRef.current = onSelectTicket;
  onViewportChangeRef.current = onViewportChange;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      scrollWheelZoom: false,
      zoomControl: true,
    });

    lastViewRef.current = { lat: center[0], lng: center[1], zoom };

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const emitViewport = () => {
      if (!onViewportChangeRef.current) return;
      if (viewportTimerRef.current !== null) {
        window.clearTimeout(viewportTimerRef.current);
      }
      viewportTimerRef.current = window.setTimeout(() => {
        const b = map.getBounds();
        onViewportChangeRef.current?.({
          west: b.getWest(),
          south: b.getSouth(),
          east: b.getEast(),
          north: b.getNorth(),
          zoom: map.getZoom(),
        });
      }, 450);
    };

    map.on("click", (ev: L.LeafletMouseEvent) => {
      if (onSelectPinRef.current) {
        onSelectPinRef.current(ev.latlng.lat, ev.latlng.lng);
      }
    });

    map.on("moveend", emitViewport);
    map.on("zoomend", emitViewport);

    ticketLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    emitViewport();

    return () => {
      if (viewportTimerRef.current !== null) {
        window.clearTimeout(viewportTimerRef.current);
        viewportTimerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      boundaryLayerRef.current = null;
      ticketLayerRef.current = null;
      pinMarkerRef.current = null;
    };
    // Initialize map once; prop changes update via dedicated effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [centerLat, centerLng] = center;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const prev = lastViewRef.current;
    const moved =
      !prev ||
      Math.abs(prev.lat - centerLat) > 0.0001 ||
      Math.abs(prev.lng - centerLng) > 0.0001 ||
      prev.zoom !== zoom;
    if (!moved) return;

    lastViewRef.current = { lat: centerLat, lng: centerLng, zoom };
    map.setView([centerLat, centerLng], zoom, {
      animate: false,
    });
  }, [centerLat, centerLng, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (boundaryLayerRef.current) {
      map.removeLayer(boundaryLayerRef.current);
      boundaryLayerRef.current = null;
    }
    boundaryByNameRef.current.clear();

    if (!showBoundaries || !boundaries || !boundaries.features?.length) return;

    const visibleFeatures = boundaries.features
      .filter(
        (f) =>
          f.properties?.entity_type !== "utility" &&
          !f.properties?.metadata?.hidden_on_map
      )
      .sort((a, b) => (a.properties?.priority ?? 0) - (b.properties?.priority ?? 0));

    const layer = L.geoJSON(
      {
        type: "FeatureCollection",
        features: visibleFeatures,
      } as unknown as GeoJSON.GeoJsonObject,
      {
        style: (feature) => {
          const geomType = feature?.geometry?.type ?? "";
          const isLine = geomType === "LineString" || geomType === "MultiLineString";
          return boundaryStyle(
            String(feature?.properties?.entity_type ?? "county_311"),
            isLine
          );
        },
        onEachFeature: (feature, fLayer) => {
          const name = String(feature?.properties?.name ?? "Boundary");
          const entityType = String(feature?.properties?.entity_type ?? "");
          const typeLabel = formatBoundaryLabel(entityType);
          const rawRegion = String(feature?.properties?.metadata?.region ?? "").trim();
          const regionLine =
            rawRegion && !name.toLowerCase().includes(rawRegion.split(",")[0].trim().toLowerCase())
              ? `<div style="margin-top:2px;font-size:11px;color:var(--muted);">${escapeHtml(rawRegion)}</div>`
              : "";

          fLayer.bindPopup(
            `<div style="min-width:160px;max-width:240px;line-height:1.35;">` +
              `<div style="font-size:10px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--muted);margin-bottom:2px;">${escapeHtml(typeLabel)}</div>` +
              `<div style="font-size:13px;font-weight:700;color:var(--ink);">${escapeHtml(name)}</div>` +
              regionLine +
            `</div>`,
            { closeButton: true, maxWidth: 260 }
          );

          if (entityType === "hoa" || entityType === "city_311" || entityType === "state_dot") {
            fLayer.bindTooltip(name, {
              sticky: true,
              direction: "top",
              opacity: 0.92,
            });
          }

          if (fLayer instanceof L.Path) {
            const key = name.toLowerCase();
            const list = boundaryByNameRef.current.get(key) ?? [];
            list.push(fLayer);
            boundaryByNameRef.current.set(key, list);
          }

          if (entityType === "hoa" && fLayer instanceof L.Path) {
            fLayer.on("mouseover", () => {
              fLayer.setStyle({ fillOpacity: 0.34, weight: 2.4 });
            });
            fLayer.on("mouseout", () => {
              layer.resetStyle(fLayer);
            });
          }
        },
      }
    ).addTo(map);

    layer.bringToBack();
    boundaryLayerRef.current = layer;
  }, [boundaries, showBoundaries]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pinMarkerRef.current) {
      map.removeLayer(pinMarkerRef.current);
      pinMarkerRef.current = null;
    }

    if (selectedPin) {
      const marker = L.marker(selectedPin, {
        draggable: Boolean(onSelectPinRef.current),
        icon: pinIcon("#B83B17", "P", true),
      }).addTo(map);

      if (onSelectPinRef.current || onDragPinRef.current) {
        marker.on("drag", () => {
          const now = Date.now();
          if (now - dragThrottleRef.current < 180) return;
          dragThrottleRef.current = now;
          const pos = marker.getLatLng();
          onDragPinRef.current?.(pos.lat, pos.lng);
        });
        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          onDragPinRef.current?.(pos.lat, pos.lng);
          onSelectPinRef.current?.(pos.lat, pos.lng);
        });
      }

      pinMarkerRef.current = marker;
    }
  }, [selectedPin]);

  useEffect(() => {
    if (!highlightOwnerName || !boundaryLayerRef.current) return;
    const target = highlightOwnerName.toLowerCase();
    const matches: L.Path[] = [];
    boundaryByNameRef.current.forEach((paths, key) => {
      if (key === target || key.includes(target) || target.includes(key)) {
        matches.push(...paths);
      }
    });
    if (matches.length === 0) return;

    matches.forEach((p) => p.setStyle({ fillOpacity: 0.28 }));
    const t1 = window.setTimeout(() => {
      matches.forEach((p) => p.setStyle({ fillOpacity: 0.12 }));
    }, 320);
    const t2 = window.setTimeout(() => {
      if (boundaryLayerRef.current) {
        matches.forEach((p) => boundaryLayerRef.current?.resetStyle(p));
      }
    }, 560);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [highlightOwnerName]);

  useEffect(() => {
    const group = ticketLayerRef.current;
    if (!group) return;
    group.clearLayers();
    ticketMarkersRef.current.clear();

    for (const ticket of tickets) {
      const color =
        ticket.status === "resolved"
          ? "#047857"
          : ticket.status === "in_progress"
            ? "#9A5200"
            : ticket.status === "needs_verification"
              ? "#B83B17"
              : ticket.status === "pending_confirmations"
                ? "#475569"
                : ticket.routed_entity_type === "hoa"
                  ? "#2D3E4D"
                  : ticket.routed_entity_type === "state_dot" ||
                      ticket.routed_entity_type === "utility"
                    ? "#1B4D7A"
                    : "#145A46";

      const letter =
        ticket.status === "resolved"
          ? "✓"
          : ticket.status === "in_progress"
            ? "W"
            : ticket.status === "needs_verification"
              ? "?"
              : ticket.status === "pending_confirmations"
                ? String(Math.min(9, ticket.upvotes || 1))
                : ticket.routed_entity_type === "hoa"
                  ? "H"
                  : ticket.routed_entity_type === "state_dot"
                    ? "R"
                    : ticket.routed_entity_type === "utility"
                      ? "U"
                      : "C";

      const marker = L.marker([ticket.lat, ticket.lng], {
        icon: pinIcon(color, letter, false, true),
      });

      marker.on("click", () => {
        if (onSelectTicketRef.current) {
          onSelectTicketRef.current(ticket);
        }
      });

      marker.bindTooltip(`${ticket.ticket_code}: ${ticket.title}`, {
        direction: "top",
        offset: [0, -26],
      });

      marker.addTo(group);
      ticketMarkersRef.current.set(ticket.id, marker);
    }
  }, [tickets]);

  useEffect(() => {
    ticketMarkersRef.current.forEach((marker, id) => {
      const el = marker.getElement();
      if (!el) return;
      if (highlightedTicketId && id === highlightedTicketId) {
        el.classList.add("cr-pin-lifted");
      } else {
        el.classList.remove("cr-pin-lifted");
      }
      if (activeTicketId && id === activeTicketId) {
        el.classList.add("cr-pin-active");
      } else {
        el.classList.remove("cr-pin-active");
      }
    });
  }, [highlightedTicketId, activeTicketId]);

  return (
    <div
      ref={containerRef}
      className={`w-full rounded-md border border-[var(--border)] overflow-hidden ${heightClassName}`}
      aria-label="Interactive OpenStreetMap jurisdiction map"
    />
  );
}
