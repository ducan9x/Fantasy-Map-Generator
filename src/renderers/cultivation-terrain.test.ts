import { expect, test } from "vitest";
import { terrainClass } from "./cultivation-terrain";

test("classifies dry, frozen and level land while leaving water and steep slopes clear", () => {
  expect(terrainClass(19, 11, -10, 0)).toBe(0);
  expect(terrainClass(35, 1, 25, 4)).toBe(1);
  expect(terrainClass(60, 2, -4, 2)).toBe(2);
  expect(terrainClass(26, 4, 16, 2)).toBe(3);
  expect(terrainClass(61, 4, 10, 5)).toBe(4);
  expect(terrainClass(61, 4, 10, 14)).toBe(0);
});
