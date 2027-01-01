"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl, { type Map as MapLibreMap, type Marker } from "maplibre-gl";

type Props = {
  latitude: number | null;
  longitude: number | null;
  selectable?: boolean;
  onChange?: (latitude: number, longitude: number) => void;
  height?: number;
};

const DEFAULT_CENTER: [number, number] = [-17.4677, 14.7167];

export default function ShopLocationMap({ latitude, longitude, selectable = false, onChange, height = 250 }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const [mapError, setMapError] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | null = null;
    let marker: Marker | null = null;
    async function initialise() {
      try {
        const response = await fetch("/api/map-config", { cache: "no-store" });
        if (!response.ok) throw new Error(response.status === 503
          ? "Map key is missing from Vercel Production environment variables."
          : "The app could not read its map configuration.");
        const config = await response.json() as { key?: string };
        if (!config.key) throw new Error("MapTiler key is empty. Check PUBLIC_MAPTILER_KEY in Vercel.");
        if (cancelled || !containerRef.current) return;

        const styleUrl = `https://api.maptiler.com/maps/streets-v2/style.json?key=${encodeURIComponent(config.key)}`;
        const styleResponse = await fetch(styleUrl);
        if (!styleResponse.ok) {
          if (styleResponse.status === 401 || styleResponse.status === 403) {
            throw new Error("MapTiler rejected the key (401/403). Check that the key is active and that https://sen-ai-business-manager.vercel.app is allowed in MapTiler key HTTP origins.");
          }
          throw new Error(`MapTiler style request failed (HTTP ${styleResponse.status}). Check the key and Streets v2 access.`);
        }
        if (cancelled || !containerRef.current) return;

        const hasLocation = latitude !== null && longitude !== null;
        const center: [number, number] = hasLocation ? [longitude, latitude] : DEFAULT_CENTER;
        map = new maplibregl.Map({
          container: containerRef.current,
          style: styleUrl,
          center,
          zoom: hasLocation ? 15 : 11,
        });
        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
        marker = new maplibregl.Marker({ color: "#1457e8", draggable: selectable })
          .setLngLat(center).addTo(map);
        marker.on("dragend", () => {
          const point = marker?.getLngLat();
          if (point) onChangeRef.current?.(point.lat, point.lng);
        });
        if (selectable) {
          map.on("click", event => {
            marker?.setLngLat(event.lngLat);
            onChangeRef.current?.(event.lngLat.lat, event.lngLat.lng);
          });
        }
        map.on("load", () => { if (!cancelled) setReady(true); });
        map.on("error", event => {
          const detail = event.error instanceof Error ? event.error.message : "A map tile or style resource failed to load.";
          if (!cancelled) setMapError(`Map display error: ${detail}`);
        });
        mapRef.current = map;
        markerRef.current = marker;
      } catch (error) {
        if (!cancelled) setMapError(error instanceof Error ? error.message : "Map could not be loaded.");
      }
    }
    void initialise();
    return () => {
      cancelled = true;
      marker?.remove();
      map?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [selectable]);

  useEffect(() => {
    if (latitude === null || longitude === null || !mapRef.current || !markerRef.current) return;
    markerRef.current.setLngLat([longitude, latitude]);
    mapRef.current.flyTo({ center: [longitude, latitude], zoom: Math.max(mapRef.current.getZoom(), 14) });
  }, [latitude, longitude]);

  return <div style={{ display: "grid", gap: 6 }}>
    <div ref={containerRef} style={{ width: "100%", height, minHeight: 190, borderRadius: 13, overflow: "hidden", background: "#e8eef5" }} aria-label="Shop location map" />
    {mapError && <p role="alert" style={{ color: "#b42318", fontSize: 13, margin: 0 }}>{mapError}</p>}
    {selectable && <small style={{ color: "#526079" }}>{ready ? "Tap the map or drag the blue pin to set your shop location." : "Loading map…"}</small>}
  </div>;
}
