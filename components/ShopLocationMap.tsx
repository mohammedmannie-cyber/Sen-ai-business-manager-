"use client";

import { useEffect, useRef, useState } from "react";
import { TomTomMap } from "@tomtom-org/maps-sdk/map";
import { TomTomConfig } from "@tomtom-org/maps-sdk/core";
import * as maplibregl from "maplibre-gl";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";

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
  const tomtomRef = useRef<TomTomMap | null>(null);
  const onChangeRef = useRef(onChange);
  const [mapError, setMapError] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  useEffect(() => {
    let cancelled = false;
    let marker: Marker | null = null;
    let tomtom: TomTomMap | null = null;
    async function initialise() {
      try {
        const response = await fetch("/api/map-config", { cache: "no-store" });
        if (!response.ok) throw new Error(response.status === 503
          ? "TomTom API key is missing from Vercel Production environment variables."
          : "The app could not read its map configuration.");
        const config = await response.json() as { key?: string };
        if (!config.key) throw new Error("TomTom API key is empty. Check TOMTOM_API_KEY in Vercel.");
        if (cancelled || !containerRef.current) return;

        const hasLocation = latitude !== null && longitude !== null;
        const center: [number, number] = hasLocation ? [longitude, latitude] : DEFAULT_CENTER;
        maplibregl.setWorkerUrl(`/maplibre/maplibre-gl-worker.mjs?v=${maplibregl.getVersion()}`);
        maplibregl.setWorkerUrl(`/maplibre/maplibre-gl-worker.mjs?v=${maplibregl.getVersion()}`);
        maplibregl.setWorkerUrl(`/maplibre/maplibre-gl-worker.mjs?v=${maplibregl.getVersion()}`);
        TomTomConfig.instance.put({ apiKey: config.key, language: "en-US" });
        tomtom = new TomTomMap({
          
          mapLibre: {
            container: containerRef.current,
            center,
            zoom: hasLocation ? 15 : 11,
          },
        });
        const map = tomtom.mapLibreMap;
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
          const detail = event.error instanceof Error ? event.error.message : "A TomTom map resource failed to load.";
          if (!cancelled) setMapError(`TomTom map display error: ${detail}`);
        });
        mapRef.current = map;
        markerRef.current = marker;
        tomtomRef.current = tomtom;
      } catch (error) {
        if (!cancelled) setMapError(error instanceof Error ? error.message : "TomTom map could not be loaded.");
      }
    }
    void initialise();
    return () => {
      cancelled = true;
      marker?.remove();
      tomtom?.mapLibreMap.remove();
      mapRef.current = null;
      markerRef.current = null;
      tomtomRef.current = null;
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
