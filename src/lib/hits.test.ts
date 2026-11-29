import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { snareHits } from "./hits";
import { withMarkers } from "./markers";
import { solvePlan } from "./plan";
import type { Body, Universe } from "./types";

const body = (id: string, pos: [number, number, number], extra: Partial<Body> = {}): Body => ({ id, name: id, kind: "station", pos, arrival: 20_000, ...extra });

describe("snareHits", () => {
  const bodies = [body("D", [0, 0, 0]), body("A", [1e9, 0, 0]), body("B", [0, 1e9, 0])];
  const options = { radius: 20_000, spread: "exact" as const };

  it("finds the routes through a spot, both ways along the line", () => {
    const hits = snareHits([1e8, 0, 0], bodies, options);
    expect(hits.map((h) => `${h.routes.map((r) => r.origin.id).join()}>${h.dest.id}`).sort()).toEqual(["A>D", "D>A"]);
    expect(hits.every((h) => h.routes[0].coverage === 1)).toBe(true);
  });

  it("finds nothing off every line", () => {
    expect(snareHits([1e8, 1e7, 5e7], bodies, options)).toEqual([]);
  });

  it("does not count a destination whose arrival sphere the spot is inside", () => {
    const hits = snareHits([10_000, 0, 0], bodies, options);
    expect(hits.map((h) => h.dest.id)).toEqual(["A"]);
  });

  it("reports partial cover of a wide route", () => {
    const [hit] = snareHits([5e8, 30_000, 0], bodies, { radius: 20_000, spread: 100_000 }).filter((h) => h.dest.id === "D");
    expect(hit.routes[0].coverage).toBeGreaterThan(0);
    expect(hit.routes[0].coverage).toBeLessThan(1);
  });

  it("agrees with the planner on real data, quickly", () => {
    const universe = JSON.parse(readFileSync("public/data/universe.json", "utf8")) as Universe;
    const system = universe.systems.find((s) => s.name === "Stanton")!;
    const all = withMarkers(system.bodies);
    const originIds = ["Stanton1", "RR_HUR_L1", "RR_HUR_L2"];
    const [leg] = solvePlan({ bodies: all, originIds, destIds: ["RR_ARC_L1"], spread: "auto", drift: 10_000, radius: 20_000, placement: 0.5 });
    expect(leg.corridor.feasible).toBe(true);
    const started = performance.now();
    const hits = snareHits(leg.snare, all, { radius: 20_000, spread: "auto", drift: 10_000 });
    expect(performance.now() - started).toBeLessThan(1500);
    const into = hits.find((h) => h.dest.id === "RR_ARC_L1");
    const full = into?.routes.filter((r) => r.coverage >= 1).map((r) => r.origin.id) ?? [];
    for (const id of originIds) expect(full).toContain(id);
  });
});
