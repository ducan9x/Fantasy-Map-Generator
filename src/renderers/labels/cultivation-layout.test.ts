// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { layoutCultivationLabels } from "./cultivation-layout";

vi.mock("@/renderers/viewport/cultivation-view", () => ({ cultivationView: () => "local" }));

test("a sect reserves its space before a town and a curved road label", () => {
  document.body.innerHTML =
    '<svg><g id="markers"><svg><g/></svg></g><g id="labels"><text data-label-type="route"/><text data-label-type="burg"/></g></svg>';
  const icon = document.querySelector("#markers g")!;
  const [route, town] = document.querySelectorAll("#labels text");
  const bounds = (x: number) => new DOMRect(x, 0, 30, 12);
  vi.spyOn(icon, "getBoundingClientRect").mockReturnValue(bounds(0));
  vi.spyOn(route, "getBoundingClientRect").mockReturnValue(bounds(10));
  const townBox = vi.spyOn(town, "getBoundingClientRect").mockReturnValue(bounds(15));
  layoutCultivationLabels();
  expect(route.hasAttribute("data-crowded")).toBe(true);
  expect(town.hasAttribute("data-crowded")).toBe(true);
  townBox.mockReturnValue(bounds(60));
  layoutCultivationLabels();
  expect(town.hasAttribute("data-crowded")).toBe(false);
});
