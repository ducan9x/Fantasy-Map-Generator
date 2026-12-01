// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";
import { Styles } from "@/model/styles/styles";
import { setViewportSize, setViewportTransform } from "@/renderers/viewport/viewport";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { drawRelief } from "./draw-relief-icons";

vi.mock("@/renderers/layers", () => ({ Layers: { isOn: () => true, draw: vi.fn() } }));
vi.mock("@/model/icons", () => ({
  Icons: { loadAll: vi.fn().mockResolvedValue(undefined), href: (id: string) => `#${id}` }
}));

beforeEach(() => {
  document.body.innerHTML = '<svg id="map"><g id="viewbox"><g id="terrain" data-layer="relief"></g></g></svg>';
  Styles.set(Styles.parse(Styles.defaults));
  globalThis.pack = { relief: [{ type: "mount", x: 10, y: 20, s: 4 }] } as unknown as typeof pack;
  setViewportSize(1000, 1000);
});

test("the style size scales the drawn icon about its anchor without touching the data", async () => {
  styles.relief.options.size = 1;
  await drawRelief();
  let use = document.querySelector("#terrain use")!;
  expect(use.getAttribute("x")).toBe("10");
  expect(use.getAttribute("y")).toBe("20");
  expect(use.getAttribute("width")).toBe("4");

  styles.relief.options.size = 2;
  await drawRelief();
  use = document.querySelector("#terrain use")!;
  expect(use.getAttribute("x")).toBe("8"); // 10 - (8 - 4) / 2
  expect(use.getAttribute("y")).toBe("18"); // 20 - (8 - 4) / 2: the anchor stays at (12, 22)
  expect(use.getAttribute("width")).toBe("8");
  expect(pack.relief[0]).toEqual({ type: "mount", x: 10, y: 20, s: 4 });
});

test("a bigger icon above a smaller one stays behind it, at any size", async () => {
  // pack.relief is ordered by the anchor; the big icon's box bottom is lower, but its anchor is not,
  // so it must draw first and the smaller hill below it must cover it
  globalThis.pack = {
    relief: [
      { type: "mount", x: 0, y: 0, s: 40 }, // anchor 20, box bottom 40
      { type: "hill", x: 30, y: 20, s: 12 } // anchor 26, box bottom 32
    ]
  } as unknown as typeof pack;

  for (const size of [1, 0.5, 3]) {
    styles.relief.options.size = size;
    await drawRelief();
    const uses = Array.from(document.querySelectorAll("#terrain use"));
    expect(uses, `size ${size}`).toHaveLength(2);
    // the drawn anchor is the data anchor at every size, so the array order stays the paint order
    const anchors = uses.map(use => Number(use.getAttribute("y")) + Number(use.getAttribute("height")) / 2);
    expect(anchors, `size ${size}`).toEqual([20, 26]);
  }
});

test("a library icon draws itself; a type draws its pinned or the style's set", async () => {
  pack.relief = [
    { type: "mount", variant: 2, x: 0, y: 0, s: 4 },
    { type: "mount", set: "gray", x: 0, y: 0, s: 4 },
    { icon: "custom-a", x: 0, y: 0, s: 4 }
  ];
  await drawRelief();
  const hrefs = Array.from(document.querySelectorAll("#terrain use"), use => use.getAttribute("href"));
  expect(hrefs).toEqual(["#relief-simple-mount-2", "#relief-gray-mount-1", "#custom-a"]);
});

test("relief stroke color is a group attribute shared by mixed sets without replacing icons", async () => {
  styles.relief.options.set = "stickers";
  pack.relief = [
    { type: "mount", x: 30, y: 30, s: 40 },
    { type: "hill", x: 30, y: 30, s: 8, set: "gray" },
    { type: "grass", x: 30, y: 30, s: 18, set: "illustrated" }
  ];
  await drawRelief();
  const terrain = document.querySelector("#terrain")!;
  const uses = Array.from(terrain.querySelectorAll("use"));
  expect(uses).toHaveLength(3);
  for (const color of ["#aabbcc", "#23343f"]) {
    styles.relief.attrs.stroke = color;
    Styles.writeAttr(["relief", "attrs", "stroke"]);
    expect(terrain.getAttribute("stroke")).toBe(styles.relief.attrs.stroke);
    expect(Array.from(terrain.querySelectorAll("use"))).toEqual(uses);
    for (const use of uses) {
      expect(use.hasAttribute("style")).toBe(false);
      expect(use.hasAttribute("stroke-width")).toBe(false);
      expect(use.hasAttribute("stroke")).toBe(false);
    }
  }
});

test("zoom reuses relief nodes, settles to stable detail and exports the full scene", async () => {
  styles.relief.options.set = "inkwash";
  const originalPreset = options.map.style.preset;
  options.map.style.preset = "default";
  pack.relief = Array.from({ length: 80 }, (_, i) => ({ type: "conifer", x: i, y: 20, s: 4 }));
  setViewportTransform(2, 0, 0);
  try {
    await drawRelief();
    ViewportLayers.renderNow();
    const terrain = document.querySelector("#terrain")!;
    const first = terrain.firstChild;
    setViewportTransform(0.5, 0, 0);
    ViewportLayers.schedule(true);
    await new Promise(requestAnimationFrame);
    expect(terrain.firstChild).toBe(first);
    ViewportLayers.renderNow();
    expect(terrain.childElementCount).toBeGreaterThan(0);
    expect(terrain.childElementCount).toBeLessThan(80);
    const overview = terrain.innerHTML;
    ViewportLayers.renderNow();
    expect(terrain.innerHTML).toBe(overview);
    const clone = document.querySelector("#map")!.cloneNode(true) as SVGSVGElement;
    ViewportLayers.renderTo(clone);
    expect(clone.querySelectorAll("#terrain use")).toHaveLength(80);
    setViewportTransform(2, 0, 0);
    ViewportLayers.renderNow();
    expect(terrain.childElementCount).toBe(80);
  } finally {
    options.map.style.preset = originalPreset;
    setViewportTransform(1, 0, 0);
  }
});

test("Mac Hoang keeps trees, individual peaks and ridges while omitting decorative hills", async () => {
  styles.relief.options.set = "inkwash";
  pack.relief = [10, 12, 75].map(x => ({ type: "mount", x, y: 20, s: 12 }));
  pack.relief.push({ type: "hill", x: 40, y: 30, s: 30 }, { type: "conifer", x: 50, y: 40, s: 15 });
  await drawRelief();
  expect(document.querySelectorAll("#terrain [data-bearing]")).toHaveLength(1);
  const shadows = document.querySelectorAll("#terrain [data-bearing] path:nth-of-type(2)");
  expect(shadows).toHaveLength(3);
  for (const shadow of shadows) expect(shadow.getAttribute("stroke")).toBe("none");
  expect(Array.from(document.querySelectorAll("#terrain use"), node => node.getAttribute("data-id"))).toEqual([
    "2",
    "4"
  ]);
});

test.each([
  [8, 0, 0],
  [0, 8, 90],
  [6, 6, 45],
  [-6, 6, -45]
])("ridge follows peak displacement (%i, %i)", async (dx, dy, degrees) => {
  styles.relief.options.set = "inkwash";
  pack.relief = [0, 1].map(i => ({ type: "mount", x: 20 + i * dx, y: 20 + i * dy, s: 12 }));
  await drawRelief();
  expect(document.querySelector("#terrain [data-bearing]")?.getAttribute("data-bearing")).toBe(String(degrees));
});
