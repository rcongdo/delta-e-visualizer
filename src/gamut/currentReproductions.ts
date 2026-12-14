import type { ResolvedColor } from "../types";
import type { Reproduction } from "./types";

/** Retain only results calculated for unchanged Lab values. */
export function currentReproductions(colors: ResolvedColor[], previousColors: ResolvedColor[], values: Map<string, Reproduction>) {
  const previous = new Map(previousColors.map((color) => [color.id, color.lab]));
  return new Map(colors.flatMap((color) => {
    const lab = previous.get(color.id);
    const result = values.get(color.id);
    return result && lab && lab.l === color.lab.l && lab.a === color.lab.a && lab.b === color.lab.b
      ? [[color.id, result] as const] : [];
  }));
}
