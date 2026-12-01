export function cultivationView(scale: number): "country" | "region" | "local" | null {
  if (!options.map.cultivation || options.map.style?.preset !== "macHoang" || options.app.mode) return null;
  const relative = scale / (options.app.zoomExtent.min || 1);
  return relative < 1.8 ? "country" : relative < 4 ? "region" : "local";
}
