import { Icons } from "@/model/icons";
import type { ReliefIcon } from "@/model/physical/relief-generator";
import { Relief } from "@/model/physical/relief-generator";
import { Layers } from "@/renderers/layers";
import { cultivationView } from "@/renderers/viewport/cultivation-view";
import { ViewportLayers, type ViewportRenderContext } from "@/renderers/viewport/viewport-renderer";
import { log } from "@/utils/logger";
import { escapeHtml } from "@/utils/string-utils";

const layer = ViewportLayers.register({ id: "relief", render: reconcileRelief });
let detail = 0;
let isDrawn = false; // an erased layer draws nothing, an empty one still draws
let frameId: number | null = null;

let ridgeCache: { relief: ReliefIcon[]; zoomSize: number; groups: ReturnType<typeof groupPeaks> } | undefined;

export async function drawRelief(): Promise<void> {
  ridgeCache = undefined;
  log.time("drawRelief");
  if (!pack.relief?.length) Relief.generate();
  isDrawn = true;
  await Icons.loadAll(Relief.requiredIconSets(pack.relief, styles.relief.options.set));
  layer.render();
  log.timeEnd("drawRelief");
}

export const redrawRelief = (): void => {
  if (frameId !== null) return;
  frameId = requestAnimationFrame(() => {
    frameId = null;
    Layers.draw("relief");
  });
};

/** the icon a rendered `<use>` stands for: `data-id` is its index in `pack.relief` as of the last draw */
export const getReliefIcon = (dataId: string): ReliefIcon | undefined => pack.relief?.[Number(dataId)];

export function removeRelief(): void {
  isDrawn = false;
  document.querySelector("#terrain")?.replaceChildren();
}

interface Ridge {
  x: number;
  y: number;
  size: number;
  count: number;
  sumX: number;
  sumY: number;
  xx: number;
  xy: number;
  yy: number;
}

function groupPeaks(relief: ReliefIcon[], zoomSize: number) {
  const peaks = new Map<number, Ridge>();
  const buckets = new Map<string, Ridge[]>();
  const hidden = new Set<number>();
  const step = 32;
  relief.forEach((icon, index) => {
    if (!("type" in icon) || icon.set || (icon.type !== "mount" && icon.type !== "mountSnow")) return;
    const x = icon.x + icon.s / 2;
    const y = icon.y + icon.s / 2;
    const size = icon.s * zoomSize;
    const key = `${Math.floor(x / step)},${Math.floor(y / step)}`;
    const ridge = buckets.get(key)?.find(r => (x - r.x) ** 2 + (y - r.y) ** 2 <= r.size ** 2);
    if (ridge) {
      const dx = x - ridge.x;
      const dy = y - ridge.y;
      ridge.count++;
      ridge.sumX += dx;
      ridge.sumY += dy;
      ridge.xx += dx * dx;
      ridge.xy += dx * dy;
      ridge.yy += dy * dy;
      hidden.add(index);
      return;
    }
    const anchor = { x, y, size, count: 1, sumX: 0, sumY: 0, xx: 0, xy: 0, yy: 0 };
    peaks.set(index, anchor);
    for (let i = Math.floor((x - size) / step); i <= Math.floor((x + size) / step); i++) {
      for (let j = Math.floor((y - size) / step); j <= Math.floor((y + size) / step); j++) {
        const cell = `${i},${j}`;
        const bucket = buckets.get(cell);
        if (bucket) bucket.push(anchor);
        else buckets.set(cell, [anchor]);
      }
    }
  });
  return { peaks, hidden };
}
function reconcileRelief(context: ViewportRenderContext): void {
  const terrain = context.root.querySelectorAll<SVGGElement>("#terrain")[0];
  if (!terrain) return;
  if (!isDrawn || !Layers.isOn("relief")) return void terrain.replaceChildren();

  const { scale } = context.bounds;
  const { set, size } = styles.relief.options; // size is a render multiplier: the stored size stays as it is
  const liveInk = set === "inkwash" && context.root === document && !options.app.mode;
  const view = liveInk ? cultivationView(scale) : null;
  if (view === "country") return void terrain.replaceChildren();
  if (liveInk && context.scaling) return;
  if (liveInk) {
    if (scale < 0.7) detail = 2;
    else if (scale > 1.35) detail = 0;
    else if (scale < 1.15 && (detail !== 2 || scale > 0.8)) detail = 1;
    else if (detail === 2 && scale > 0.8) detail = 1;
  }
  const pad = liveInk ? 128 / scale : 0;
  const { x0, y0, x1, y1 } = context.bounds;
  const zoomSize = set === "inkwash" ? size / Math.sqrt(context.bounds.scale) : size;
  const relief = pack.relief ?? [];
  const hrefs = new Map<string, string>(); // a map draws a handful of symbols thousands of times
  const markup: string[] = [];

  const groupMountains = set === "inkwash" && !options.app.mode;
  if (groupMountains && (ridgeCache?.relief !== relief || ridgeCache.zoomSize !== zoomSize)) {
    ridgeCache = { relief, zoomSize, groups: groupPeaks(relief, zoomSize) };
  }
  const groups = groupMountains ? ridgeCache?.groups : undefined;

  for (let index = 0; index < relief.length; index++) {
    if (groups?.hidden.has(index)) continue;
    const icon = relief[index];
    const { x, y, s } = icon;
    const drawn = s * zoomSize;
    const shift = (drawn - s) / 2; // scale around the icon's centre, so it stays on its cell point
    const left = x - shift;
    const top = y - shift;
    const ridge = groups?.peaks.get(index);
    if (groupMountains && options.map.style?.preset === "macHoang" && "type" in icon && !icon.set) {
      if (icon.type === "hill" || icon.type === "grass") continue;
    }
    if (view && "type" in icon && !icon.set) {
      const pixels = drawn * scale * (ridge && ridge.count > 1 ? 2 : 1);
      if (pixels < (view === "region" ? 18 : 12)) continue;
    }
    if (ridge && ridge.count > 1) {
      const cx = ridge.x + ridge.sumX / ridge.count;
      const cy = ridge.y + ridge.sumY / ridge.count;
      if (cx + drawn < x0 - pad || cx - drawn > x1 + pad || cy + drawn < y0 - pad || cy - drawn > y1 + pad) continue;
      // Principal axis of the peak centres, measured in map coordinates.
      const xx = ridge.xx - ridge.sumX ** 2 / ridge.count;
      const yy = ridge.yy - ridge.sumY ** 2 / ridge.count;
      const xy = ridge.xy - (ridge.sumX * ridge.sumY) / ridge.count;
      const angle = (Math.atan2(2 * xy, xx - yy) * 90) / Math.PI;
      const radians = (angle * Math.PI) / 180;
      const offsets = [-0.55, 0.02, 0.55];
      if (radians < 0) offsets.reverse();
      const summits = offsets.map(offset => {
        const px = offset * Math.cos(radians);
        const py = offset * Math.sin(radians);
        const height = Math.abs(offset) < 0.1 ? 1 : offset < 0 ? 0.73 : 0.62;
        return `<g transform="translate(${px} ${py}) scale(${height})"><path fill="url(#ridgeInkWash)" stroke="none" stroke-linejoin="round" d="M-.58 .28Q-.39 .20 -.25 .01L-.14 -.10 -.06 -.29 .03 -.44 .11 -.20 .19 -.12Q.32 .13 .53 .25Q.30 .20 .08 .26T-.58 .28Z"/><path stroke="none" fill="url(#ridgeInkWash)" opacity=".67" d="M.03 -.42 .01 -.22 -.08 -.11 -.06 -.03 -.21 .15 .01 .05 .10 .09 .31 .19 .49 .24Q.27 .07 .18 -.13L.10 -.21Z"/></g>`;
      });
      markup.push(
        `<g data-id="${index}" data-bearing="${angle}" transform="translate(${cx} ${cy}) scale(${drawn})">${summits.join("")}</g>`
      );
      continue;
    }
    if (left > x1 + pad || top > y1 + pad || left + drawn < x0 - pad || top + drawn < y0 - pad) continue;
    if (liveInk && detail && "type" in icon && !icon.set) {
      const peak = icon.type === "mount" || icon.type === "mountSnow" || icon.type === "vulcan";
      const mask = peak ? detail - 1 : (1 << detail) - 1;
      const hash = Math.imul(Math.round(x * 32), 73856093) ^ Math.imul(Math.round(y * 32), 19349663);
      if (((hash ^ (hash >>> 16)) & mask) !== 0) continue;
    }
    const symbol = Relief.symbolId(icon, set);
    let href = hrefs.get(symbol);
    if (href === undefined) {
      href = escapeHtml(Icons.href(symbol));
      hrefs.set(symbol, href);
    }
    markup.push(`<use href="${href}" data-id="${index}" x="${left}" y="${top}" width="${drawn}" height="${drawn}"/>`);
  }

  if (groups && markup.some(element => element.includes("data-bearing="))) {
    markup.unshift(
      '<defs><linearGradient id="ridgeInkWash" x2="0" y2="1"><stop stop-color="#555b4c"/><stop offset=".36" stop-color="#747965" stop-opacity=".82"/><stop offset=".72" stop-color="#999982" stop-opacity=".48"/><stop offset="1" stop-color="#aaa58b" stop-opacity="0"/></linearGradient></defs>'
    );
  }
  terrain.innerHTML = markup.join("");
}
