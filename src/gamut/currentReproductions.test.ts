import { expect, it } from "vitest";
import type { ResolvedColor } from "../types";
import { currentReproductions } from "./currentReproductions";

it("keeps unchanged library results and excludes edited or removed colors while recalculating", () => {
  const color = (id: string, l: number): ResolvedColor => ({ id, name: id, lab: { l, a: 0, b: 0 }, displayRgb: "black", source: "lab" });
  const previous = [color("library", 50), color("standard", 60), color("removed", 10)];
  const reproduction = { reproducedLab: { l: 50, a: 0, b: 0 }, deviceValues: [0, 0, 0, 0] };
  const values = new Map(previous.map((entry) => [entry.id, reproduction]));
  const result = currentReproductions([color("library", 50), color("standard", 61)], previous, values);
  expect([...result.keys()]).toEqual(["library"]);
});
