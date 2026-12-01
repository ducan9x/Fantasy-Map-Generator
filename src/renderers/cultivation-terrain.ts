import { getIsolines } from "@/utils/path-utils";

const terrain = [
  { name: "Hoang Mạc", color: "#e8d7ad" },
  { name: "Tuyết Nguyên", color: "#dce7ec" },
  { name: "Bình Nguyên", color: "#dee6ce" },
  { name: "Cao Nguyên", color: "#dfd2c3" }
];

export function terrainClass(height: number, biome: number, temperature: number, relief: number): number {
  if (height < 20) return 0;
  if (biome === 11 || temperature <= 0) return 2;
  if (biome === 1 || biome === 2) return 1;
  if (height >= 48 && relief <= 9) return 4;
  if (height <= 40 && relief <= 5 && (biome === 3 || biome === 4)) return 3;
  return 0;
}

export function drawCultivationTerrain(): string {
  const { cells } = pack;
  const types = new Uint8Array(cells.i.length);
  for (const i of cells.i) {
    const h = cells.h[i];
    let relief = 0;
    for (const j of cells.c[i]) relief = Math.max(relief, Math.abs(h - cells.h[j]));
    types[i] = terrainClass(h, cells.biome[i], grid.cells.temp[cells.g[i]], relief);
  }
  const regions = getIsolines(pack, i => types[i], { fill: true });
  const paths = Object.entries(regions).map(([id, region]) => {
    const { name, color } = terrain[Number(id) - 1];
    return `<path d="${region.fill}" fill="${color}"><title>${name}</title></path>`;
  });
  return `<g id="cultivationTerrain" mask="url(#land)" pointer-events="none">${paths.join("")}</g>`;
}
