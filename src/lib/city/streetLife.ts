// Life on the hero avenue beyond the pavement walkers: small groups strolling along the road's edge and across the
// end of the avenue in front of the well, and people on errands who come out of one door, walk along the pavement
// and go in at another, or turn into a side street. Both are open paths for people.ts, walked there and back; an errand's ends lie indoors,
// where its walker is not drawn, so the time spent inside is simply more path.

import { avenueHeight } from './cityLight.ts';
import { mulberry32 } from './people.ts';
import type { Avenue, Door, IdleSpot, Vec3 } from './props.ts';

/** The strollers' lane: metres from the avenue's middle, between the carts and the kerb. */
export const STROLL_X = 12.2;
/** Where they cross, and how far up the avenue they go before turning back (world z). */
export const STROLL_CROSS_Z = 1189.2;
export const STROLL_FAR_Z = 1035;
/** Groups strolling, desktop and mobile; each is 2 or 3 people. */
export const STROLL_GROUPS = 7;
export const STROLL_GROUPS_MOBILE = 5;
const STROLL_SPEED: [number, number] = [0.8, 1.1];
/** People in a group walk this far (m) apart, side by side. */
const GROUP_GAP = 0.78;

/** Errand routes at most, and walkers on each. */
export const ERRANDS = 8;
export const ERRAND_WALKERS = 2;
/** The errands' lane on the pavement: metres from the avenue's middle, on the buildings' side of the walkers. */
const ERRAND_X = 20.5;
/** An errand's doors are this far (m) apart along the avenue. */
const ERRAND_LENGTH: [number, number] = [9, 45];
/** Path walked unseen indoors at either end (m): about a quarter of a minute. */
export const INDOORS_M = 16;
const CORNER_M = 1.4;
const SEED = 0x57ee7;

/**
 * The skywalk over each pavement (concept-assets/city/generators/skywalk.py): its railing's near face and top, and the gap
 * between two flower troughs that the page's camera sees into, at its far end.
 */
const SKYWALK_RAIL_X = 17.545;
const SKYWALK_RAIL_TOP = 1.205;
const LOOKOUT_Z = 1175.6;
/** The deck's height at world z. */
export const skywalkHeight = (z: number): number => 17.95 + (1186.53 - z) * 0.020822;

/** A walker's place on its route, for people.ts to dress. */
export type RouteWalker = { s0: number; speed: number; offset: number };
/** `hide`: metres at either end of `path` that lie indoors. */
export type StreetRoute = { path: Vec3[]; hide: number; walkers: RouteWalker[] };

/** `points` (x, z) with their corners rounded to `radius` and laid on the avenue's paving. */
export function groundPath(points: [number, number][], radius: number, avenue: Avenue): Vec3[] {
	const out: Vec3[] = [];
	const add = (x: number, z: number) => out.push([x, avenueHeight(avenue, z), z]);
	points.forEach(([x, z], i) => {
		const [a, b] = [points[i - 1], points[i + 1]];
		if (!a || !b) return add(x, z);
		const [la, lb] = [Math.hypot(a[0] - x, a[1] - z), Math.hypot(b[0] - x, b[1] - z)];
		const r = Math.min(radius, la / 2, lb / 2);
		const from = [x + ((a[0] - x) * r) / la, z + ((a[1] - z) * r) / la];
		const to = [x + ((b[0] - x) * r) / lb, z + ((b[1] - z) * r) / lb];
		for (let k = 0; k <= 6; k++) {
			const u = k / 6;
			const w = [(1 - u) ** 2, 2 * u * (1 - u), u * u];
			add(w[0] * from[0] + w[1] * x + w[2] * to[0], w[0] * from[1] + w[1] * z + w[2] * to[1]);
		}
	});
	return out;
}

function lengthOf(path: Vec3[]): number {
	let sum = 0;
	for (let k = 1; k < path.length; k++)
		sum += Math.hypot(...path[k].map((v, i) => v - path[k - 1][i]));
	return sum;
}

/** The strollers' one long walk: down one side of the road, across in front of the well, up the other side. */
export function strollRoute(avenue: Avenue, groups: number): StreetRoute {
	const path = groundPath(
		[
			[-STROLL_X, STROLL_FAR_Z],
			[-STROLL_X, STROLL_CROSS_Z - 6],
			[-STROLL_X + 6, STROLL_CROSS_Z],
			[STROLL_X - 6, STROLL_CROSS_Z],
			[STROLL_X, STROLL_CROSS_Z - 6],
			[STROLL_X, STROLL_FAR_Z]
		],
		4,
		avenue
	);
	const rand = mulberry32(SEED);
	const cycle = 2 * lengthOf(path);
	const walkers: RouteWalker[] = [];
	for (let g = 0; g < groups; g++) {
		const s0 = (cycle * (g + 0.6 * rand())) / groups;
		const speed = STROLL_SPEED[0] + (STROLL_SPEED[1] - STROLL_SPEED[0]) * rand();
		const n = rand() < 0.55 ? 2 : 3;
		for (let k = 0; k < n; k++)
			walkers.push({
				s0: s0 + (k === 1 && n === 3 ? 0.35 : 0) + 0.12 * (rand() - 0.5),
				speed,
				offset: (k - (n - 1) / 2) * GROUP_GAP
			});
	}
	return { path, hide: 0, walkers };
}

/** Errands between pairs of `doors` on the same side of the avenue, the nearest to the well first. */
export function errandRoutes(doors: readonly Door[], avenue: Avenue): StreetRoute[] {
	const rand = mulberry32(SEED + 1);
	const routes: StreetRoute[] = [];
	const used = new Set<Door>();
	const near = [...doors].sort((a, b) => b.pos[2] - a.pos[2]);
	for (const a of near) {
		if (routes.length >= ERRANDS) break;
		if (used.has(a)) continue;
		const b = near.find((d) => {
			const gap = a.pos[2] - d.pos[2];
			return (
				d !== a &&
				!used.has(d) &&
				Math.sign(d.pos[0]) === Math.sign(a.pos[0]) &&
				gap >= ERRAND_LENGTH[0] &&
				gap <= ERRAND_LENGTH[1]
			);
		});
		if (!b) continue;
		used.add(a).add(b);
		const side = Math.sign(a.pos[0]);
		const lane = side * (ERRAND_X + 0.3 * (rand() - 0.5));
		const indoors = (d: Door): number => d.pos[0] + side * (d.deep + INDOORS_M);
		const path = groundPath(
			[
				[indoors(a), a.pos[2]],
				[lane, a.pos[2]],
				[lane, b.pos[2]],
				[indoors(b), b.pos[2]]
			],
			CORNER_M,
			avenue
		);
		// Up (or down) to the door's sill.
		for (const p of path) {
			const door = Math.abs(p[2] - a.pos[2]) < Math.abs(p[2] - b.pos[2]) ? a : b;
			if (side * (p[0] - door.pos[0]) > -0.1) p[1] = door.pos[1];
		}
		const step = (d: Door): Vec3 => [d.pos[0] - side * 0.1, d.pos[1], d.pos[2]];
		const foot = (d: Door): Vec3 => [
			d.pos[0] - side * 0.75,
			avenueHeight(avenue, d.pos[2]),
			d.pos[2]
		];
		path.splice(1, 0, step(a), foot(a));
		path.splice(path.length - 1, 0, foot(b), step(b));
		const cycle = 2 * lengthOf(path);
		const walkers = Array.from({ length: ERRAND_WALKERS }, (_, k) => ({
			s0: (cycle * (k + 0.7 * rand())) / ERRAND_WALKERS,
			speed: 0.95 + 0.35 * rand(),
			offset: 0
		}));
		routes.push({ path, hide: INDOORS_M, walkers });
	}
	return routes;
}

/** Where one person on each skywalk leans, looking out over the avenue: like the export's railings, facing away from it. */
export const LOOKOUTS = [-1, 1].map((side): IdleSpot => ({
	pose: 'lean',
	pos: [side * SKYWALK_RAIL_X, skywalkHeight(LOOKOUT_Z), LOOKOUT_Z],
	heading: (side * Math.PI) / 2,
	top: SKYWALK_RAIL_TOP
}));
