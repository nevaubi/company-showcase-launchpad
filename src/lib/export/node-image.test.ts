import { describe, expect, it } from "vitest";
import { imageName, wrapLines } from "./node-image";

describe("picture export", () => {
  it("wraps words to the width and never drops one", () => {
    const measure = (s: string) => s.length * 10;
    expect(wrapLines(measure, "NVIDIA supply chain map", 120)).toEqual(["NVIDIA", "supply chain", "map"]);
    expect(wrapLines(measure, "Supercalifragilistic word", 50)).toEqual(["Supercalifragilistic", "word"]);
    expect(wrapLines(measure, "  ", 50)).toEqual([]);
  });

  it("names the file after what it shows and the day", () => {
    expect(imageName(["NVDA", "Supply chain", "Globe"], "2026-12-15")).toBe("nvda-supply-chain-globe-2026-12-15.png");
    expect(imageName([""], "2026-12-15")).toBe("picture-2026-12-15.png");
  });
});
