/**
 * What a snare parked at a given spot would pull out: the reverse of the
 * planner. No destination is picked; every route between two places in the
 * system is checked against the sphere.
 */

import { arrivalOf, anchorOf, obstructions, plotted, spreadOf, weightOf, type SpreadMode, type Weights } from "./plan";
import { evaluate } from "./solver";
import type { Body } from "./types";
import { distance, type Vec3 } from "./vec";

export interface HitRoute {
  origin: Body;
  /** Fraction of the route's possible paths inside the snare, 0..1. */
  coverage: number;
  /** Set when the jump stops at an orbital marker first: that marker's name. */
  via?: string;
}

export interface SnareHit {
  dest: Body;
  /** Origins whose route into `dest` crosses the snare, fullest cover first. */
  routes: HitRoute[];
  /** Traffic caught: covered origin weights times the destination's. */
  score: number;
}

/** Places a pilot flies between: not the star, markers, hidden ones, or surface spots (those are their body). */
const place = (b: Body) => b.kind !== "star" && b.kind !== "marker" && !b.hidden && !b.on;

/**
 * Every destination with at least one route crossing a snare of `radius` at
 * `point`, heaviest traffic first. A route counts only on its last run, where
 * the game plots it, and only outside the destination's arrival sphere, where
 * the ship is still in quantum.
 */
export function snareHits(
  point: Vec3,
  bodies: Body[],
  options: { radius: number; spread: SpreadMode; drift?: number; weights?: Weights },
): SnareHit[] {
  const places = bodies.filter(place);
  const drift = options.drift ?? 0;
  const out: SnareHit[] = [];

  for (const dest of places) {
    const arrival = arrivalOf(dest);
    const fromDest = distance(point, dest.pos);
    // Inside the arrival sphere every jump here has already ended.
    if (fromDest <= arrival) continue;
    const ignore = new Set([anchorOf(dest)]);
    const routes: HitRoute[] = [];
    let score = 0;

    for (const origin of places) {
      if (origin === dest) continue;
      // The spot is farther from the destination than the origin is: the line never gets here.
      const spread = spreadOf(origin, options.spread);
      if (fromDest > distance(origin.pos, dest.pos) + spread + options.radius) continue;
      const route = plotted({ id: origin.id, label: origin.name, origin: origin.pos, spread }, dest, bodies, drift);
      if (obstructions(route.origin, dest.pos, bodies, new Set([...ignore, origin.id])).length > 0) continue;
      const [r] = evaluate(dest.pos, [route], point, options.radius).routes;
      if (r.coverage <= 0 || r.along <= arrival) continue;
      routes.push({ origin, coverage: r.coverage, via: route.via?.[route.via.length - 1]?.name });
      score += r.coverage * weightOf(origin, options.weights);
    }

    if (routes.length === 0) continue;
    routes.sort((a, b) => b.coverage - a.coverage || weightOf(b.origin, options.weights) - weightOf(a.origin, options.weights));
    out.push({ dest, routes, score: score * weightOf(dest, options.weights) });
  }

  return out.sort((a, b) => b.score - a.score || b.routes.length - a.routes.length);
}
