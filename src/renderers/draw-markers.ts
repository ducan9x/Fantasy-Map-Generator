import { Icons } from "@/model/icons";
import type { Marker } from "@/model/story/markers-generator";
import { scheduleCultivationLayout } from "@/renderers/labels/cultivation-layout";
import { Layers } from "@/renderers/layers";
import { cultivationView } from "@/renderers/viewport/cultivation-view";
import { zoomFontSize } from "@/renderers/viewport/viewport";
import {
  type Box,
  boundsIntersect,
  ViewportLayers,
  type ViewportRenderContext
} from "@/renderers/viewport/viewport-renderer";
import { log } from "@/utils/logger";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

const layer = ViewportLayers.register({ id: "markers", render: reconcileMarkers });
let editedMarker: Marker | null = null;
let visibleMarkerIds: Set<number> | null = null;

const cultivationSymbols: Record<string, { glyph: string; path: string }> = {
  "Bí cảnh": { glyph: "◇", path: "M5 23Q6 13 12 8L16 5 21 11 25 23H19L17 15 14 13 10 23Z" },
  "Đại tông môn": {
    glyph: "門",
    path: "M2 11Q10 10 15 3Q20 10 28 11L25 13H5ZM4 17Q11 16 15 11Q19 16 26 17L24 19H6ZM8 20H11V25H8ZM19 20H22V25H19ZM5 26H25V28H5Z"
  },
  "Tông môn": { glyph: "門", path: "M2 13Q9 13 15 5Q21 12 28 13L24 15H6ZM8 16H11V23H8ZM19 16H22V23H19ZM5 24H25V26H5Z" },
  "Linh mạch": { glyph: "◆", path: "M6 18 9 10 13 17 12 24ZM13 23 15 6 20 3 21 16 17 24ZM19 24 23 14 27 12 25 21Z" },
  "Dược cốc": { glyph: "✿", path: "M14 25Q14 16 9 12Q5 12 4 7Q14 7 15 17Q18 7 26 6Q26 16 19 17Q17 18 16 25Z" },
  "Linh tuyền": {
    glyph: "≈",
    path: "M15 4Q10 11 11 14Q15 20 19 14Q20 11 15 4ZM3 20Q8 16 15 20T27 19V21Q22 25 15 22T3 22Z"
  }
};
const pinShapes: { [key: string]: (fill: string, stroke: string) => string } = {
  bubble: (fill: string, stroke: string) =>
    `<path d="M6,19 l9,10 L24,19" fill="${stroke}" stroke="none" /><circle cx="15" cy="15" r="10" fill="${fill}" stroke="${stroke}"/>`,
  pin: (fill: string, stroke: string) =>
    `<path d="m 15,3 c -5.5,0 -9.7,4.09 -9.7,9.3 0,6.8 9.7,17 9.7,17 0,0 9.7,-10.2 9.7,-17 C 24.7,7.09 20.5,3 15,3 Z" fill="${fill}" stroke="${stroke}"/>`,
  square: (fill: string, stroke: string) =>
    `<path d="m 20,25 -5,4 -5,-4 z" fill="${stroke}"/><path d="M 5,5 H 25 V 25 H 5 Z" fill="${fill}" stroke="${stroke}"/>`,
  squarish: (fill: string, stroke: string) =>
    `<path d="m 5,5 h 20 v 20 h -6 l -4,4 -4,-4 H 5 Z" fill="${fill}" stroke="${stroke}" />`,
  diamond: (fill: string, stroke: string) => `<path d="M 2,15 15,1 28,15 15,29 Z" fill="${fill}" stroke="${stroke}" />`,
  hex: (fill: string, stroke: string) =>
    `<path d="M 15,29 4.61,21 V 9 L 15,3 25.4,9 v 12 z" fill="${fill}" stroke="${stroke}" />`,
  hexy: (fill: string, stroke: string) =>
    `<path d="M 15,29 6,21 5,8 15,4 25,8 24,21 Z" fill="${fill}" stroke="${stroke}" />`,
  shieldy: (fill: string, stroke: string) =>
    `<path d="M 15,29 6,21 5,7 c 0,0 5,-3 10,-3 5,0 10,3 10,3 l -1,14 z" fill="${fill}" stroke="${stroke}" />`,
  shield: (fill: string, stroke: string) =>
    `<path d="M 4.6,5.2 H 25 v 6.7 A 20.3,20.4 0 0 1 15,29 20.3,20.4 0 0 1 4.6,11.9 Z" fill="${fill}" stroke="${stroke}" />`,
  pentagon: (fill: string, stroke: string) =>
    `<path d="M 4,16 9,4 h 12 l 5,12 -11,13 z" fill="${fill}" stroke="${stroke}" />`,
  heptagon: (fill: string, stroke: string) =>
    `<path d="M 15,29 6,22 4,12 10,4 h 10 l 6,8 -2,10 z" fill="${fill}" stroke="${stroke}" />`,
  circle: (fill: string, stroke: string) => `<circle cx="15" cy="15" r="11" fill="${fill}" stroke="${stroke}" />`,
  no: () => ""
};

const getPin = (shape = "bubble", fill = "#fff", stroke = "#000"): string => {
  const shapeFunction = pinShapes[shape] || pinShapes.bubble;
  return shapeFunction(fill, stroke);
};

export function setEditedMarker(marker: Marker | null): void {
  editedMarker = marker;
  layer.render();
}

export const setMarkersFilter = (ids: number[] | null): void => {
  visibleMarkerIds = ids ? new Set(ids) : null;
};

export const drawMarkers = (): void => {
  log.time("drawMarkers");
  layer.render();
  log.timeEnd("drawMarkers");
};

function reconcileMarkers({ root, bounds, scaling }: ViewportRenderContext): void {
  const container = root.querySelector<SVGGElement>("#markers");
  if (!container || !Layers.isOn("markers")) return;

  if (root === document && !scaling) scheduleCultivationLayout();
  const fontSize = zoomFontSize("markers", bounds.scale); // a marker is sized in em of the layer font
  const view = root === document ? cultivationView(bounds.scale) : null;
  if (view === "country" && !editedMarker) return void container.replaceChildren();
  const anyPinned = pack.markers.some(marker => marker.pinned);
  const selected = root === document && editedMarker ? container.querySelector(`#marker${editedMarker.i}`) : null;
  const markup: string[] = [];
  const obstacles: Box[] = [];
  const names: { marker: Marker; drawn: number; index: number }[] = [];
  let selectedMarkup = "";

  for (const marker of pack.markers) {
    const edited = root === document && marker === editedMarker;
    if (marker.hidden) continue;
    if (
      !edited &&
      (view === "country" || (view === "region" && marker.type !== "Tông môn" && marker.type !== "Đại tông môn"))
    )
      continue;
    if (!edited && ((anyPinned && !marker.pinned) || (visibleMarkerIds && !visibleMarkerIds.has(marker.i)))) continue;
    const { x, y, size = 30 } = marker;
    const site = marker.tags?.includes("Tu tiên");
    const symbol = site ? cultivationSymbols[marker.type] : undefined;
    const ink = symbol && marker.pin === "circle" && marker.icon === Icons.glyph(symbol.glyph);
    const drawn = (size / 100) * fontSize * (ink ? 0.55 : 1); // the box in map units, for culling
    if (!edited && (x - drawn / 2 > bounds.x1 || y - drawn > bounds.y1 || x + drawn / 2 < bounds.x0 || y < bounds.y0))
      continue;
    // the box sits at the marker point; its content is shifted so the pin's tip is the point
    const showName =
      site &&
      (view ||
        bounds.scale >= 4 ||
        (bounds.scale >= 2 && (marker.type === "Tông môn" || marker.type === "Đại tông môn")));
    if (drawn > 0) {
      obstacles.push({ x0: x - drawn / 2, x1: x + drawn / 2, y0: y - drawn, y1: y });
      if (showName && !edited) names.push({ marker, drawn, index: markup.length });
    }
    const content = ink
      ? `<g transform="translate(-15 -24)"><rect width="30" height="30" fill="transparent"/><path d="${symbol.path}" fill="${escapeHtml(marker.stroke || "#494e44")}" stroke="#fafaf7" stroke-width="1.4" paint-order="stroke"/></g>`
      : getMarkerContent(marker);
    const extent = ink ? drawn : `${size / 100}em`;
    const html = /*html*/ `<svg id="marker${marker.i}" viewBox="0 0 30 30" width="${extent}" height="${extent}" x="${x}" y="${y}" overflow="visible">${content}</svg>`;
    if (edited) selectedMarkup = html;
    else markup.push(html);
  }

  const priority = (marker: Marker) =>
    marker.pinned || marker.type === "Đại tông môn" ? 0 : marker.type === "Tông môn" ? 1 : 2;
  names.sort((a, b) => priority(a.marker) - priority(b.marker) || a.marker.i - b.marker.i);
  const em = 12 / bounds.scale;
  for (const { marker, drawn, index } of names) {
    const width = (marker.name.normalize("NFC").length * 0.62 + 1) * em;
    const center = marker.y - drawn / 2;
    const gap = drawn / 2 + em / 3;
    for (const right of [true, false]) {
      const start = right ? marker.x + gap : marker.x - gap - width;
      const box = { x0: start, x1: start + width, y0: center - em * 0.7, y1: center + em * 0.7 };
      if (obstacles.some(other => boundsIntersect(box, other))) continue;
      obstacles.push(box);
      const units = 30 / drawn;
      const x = (right ? gap : -gap) * units;
      const y = (-drawn / 2 + em / 3) * units;
      const text = `<text x="${x}" y="${y}" text-anchor="${right ? "start" : "end"}" font-family="serif" font-size="${em * units}" fill="#353931" stroke="#fafaf7" stroke-width="${(2 * units) / bounds.scale}" paint-order="stroke" pointer-events="none">${escapeHtml(marker.name)}</text>`;
      markup[index] = `${markup[index].slice(0, -6) + text}</svg>`;
      break;
    }
  }

  markup.push(selectedMarkup);
  container.innerHTML = markup.join("");

  // Preserve the edited SVG's drag handlers while replacing its rendered content.
  if (selected && selectedMarkup) {
    const rendered = container.lastElementChild!;
    for (const { name, value } of Array.from(rendered.attributes)) selected.setAttribute(name, value);
    selected.replaceChildren(...rendered.childNodes);
    rendered.replaceWith(selected);
  }
}

function getMarkerContent({
  icon,
  dx = 50,
  dy = 50,
  px = 12,
  pin,
  fill,
  stroke,
  iconFill,
  iconStroke
}: Marker): string {
  // the icon box is centred on the dx/dy point of the pin box
  const x = rn((dx * 30) / 100 - px / 2, 2);
  const y = rn((dy * 30) / 100 - px / 2, 2);
  const use = icon
    ? `<use href="${escapeHtml(Icons.href(icon))}" x="${x}" y="${y}" width="${px}" height="${px}"${Icons.paintAttributes(icon, { fill: iconFill, stroke: iconStroke })}/>`
    : "";
  // the one group carries the shift, so the pin's tip lands on the marker point at any box size
  return /* html */ `<g transform="translate(-15 -30)">${getPin(pin, fill, stroke)}${use}</g>`;
}
