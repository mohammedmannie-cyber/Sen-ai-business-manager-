import { copyFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const source = resolve("node_modules/maplibre-gl/dist");
const destination = resolve("public/maplibre");

await mkdir(destination, { recursive: true });
await Promise.all([
  copyFile(resolve(source, "maplibre-gl-worker.mjs"), resolve(destination, "maplibre-gl-worker.mjs")),
  copyFile(resolve(source, "maplibre-gl-shared.mjs"), resolve(destination, "maplibre-gl-shared.mjs")),
]);
console.log("MapLibre worker files copied to public/maplibre.");
