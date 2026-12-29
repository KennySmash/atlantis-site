// Where the people of the /city hero go: along the export's walk paths (hero_props.json `walk_paths`: the avenue
// pavements, open lines; a path left whole as a loop is walked round) and streetLife.ts's routes, sitting and leaning at
// its idle spots, and talking in circles at its talk spots. The layout is seeded (mulberry32), so every load looks the
// same. atlanteanCrowd.ts draws them. Should that fail, createPeople walks plain capsules (a body plus a head) instead.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { IdleSpot, TalkSpot, Vec3 } from './props.ts';
import type { StreetRoute } from './streetLife.ts';

/** Figures per walk path, desktop and mobile, and their walking speeds (m/s). */
export const PEOPLE_PER_PATH = 22;
export const PEOPLE_PER_PATH_MOBILE = 14;
export const WALK_SPEED: [number, number] = [0.9, 1.5];

/**
 * Idle people, desktop and mobile: sitters (the 12 and 8 there were) and leaners (a tenth of the 28
 * and 12 there were: a facade of leaners read as a queue).
 */
export const IDLE_SITTERS = 12;
export const IDLE_SITTERS_MOBILE = 8;
export const IDLE_LEANERS = 3;
export const IDLE_LEANERS_MOBILE = 1;
/** Share of the leaners that lean forward on a railing (rounded), where a rail top fits them. */
export const LEAN_FWD_SHARE = 0.5;
/** A forward leaner is scaled (within SCALE_RANGE) so its forearms meet the rail top; it may miss by this much (m). */
export const LEAN_FWD_TOLERANCE = 0.03;
/** Conversation groups at the export's talk spots, of CONVO_SIZE people (inclusive, seeded; v05: 2, 3, 4, 5 round the well). */
export const CONVO_GROUPS = 4;
export const CONVO_SIZE: [number, number] = [2, 5];
/** Neighbours in a conversation circle stand about this far (m) apart; the circle is at least CONVO_MIN_R across. */
const CONVO_GAP = 0.95;
const CONVO_MIN_R = 0.55;
/** Seeded jitter: radius (m, ±), angle round the circle and facing (rad, ±). */
const CONVO_JITTER_R = 0.06;
const CONVO_JITTER_ANGLE = 0.18;
const CONVO_JITTER_FACING = 0.2;
/** Turns per schedule (it loops), each CONVO_TURN_S long (s). */
const CONVO_TURNS = 24;
const CONVO_TURN_S: [number, number] = [2.5, 6];
/** Chance a turn has a second talker (someone chipping in): never more than two at once. */
const CONVO_OVERLAP = 0.3;
const CONVO_SEED = 0xc0b5;
/** Which conversation places go to the minibots (pickBotSlots). */
const BOT_SLOT_SEED = 0xb075;
/** A minibot in a conversation has this much room (m, middle to middle): its arms reach wider than a person's. */
export const BOT_ROOM = 1.35;
/** Idle people stand at least this far (m) apart, so a facade gets a few, not a row. */
export const IDLE_GAP = 2;
/** A sitter's seat height (scaled) may miss the spot's drop by this much (m): feet a little short of or into the ground. */
export const SIT_DROP_TOLERANCE = 0.12;
/** Spot order, variant and scale picks of the idle people. */
const IDLE_SEED = 0x1d1e;

/** Figure: body capsule from the ground up, head sphere on top; total height PERSON_HEIGHT. */
const PERSON_HEIGHT = 1.75;
const BODY_RADIUS = 0.2;
const BODY_HEIGHT = 1.45;
const HEAD_RADIUS = 0.13;
const BODY_CAP_SEGMENTS = 2;
const BODY_RADIAL_SEGMENTS = 6;
const HEAD_WIDTH_SEGMENTS = 6;
const HEAD_HEIGHT_SEGMENTS = 4;
/** Per-figure height scale range around PERSON_HEIGHT. */
const SCALE_RANGE: [number, number] = [0.92, 1.06];
/** Sideways spread (m, ±) from the path line, so a path reads as a pavement, not a queue. */
const LATERAL_SPREAD = 0.6;
/** A walker passes a minibot at least this far (m) to its side, all the way from NEAR (m) before it, starting at FAR. */
export const GIVE_WAY_M = 1.05;
const GIVE_WAY_NEAR = 1;
export const GIVE_WAY_FAR = 4;
/** Step bob: amplitude (m) once per stride (m). */
const STEP_BOB_M = 0.035;
const STRIDE_M = 0.75;
/** Muted clothing palette (8). */
const PALETTE = [0x6b5d52, 0x4f5b66, 0x8a7f6e, 0x5e6b58, 0x7a5a55, 0x3f4552, 0x9a9184, 0x6e6478];
const PERSON_ROUGHNESS = 0.85;
/** mulberry32 seed of path `i` is PATH_SEED + i; its variant picks come from VARIANT_SEED + i. */
const PATH_SEED = 0x5eed;
const VARIANT_SEED = 0xca57;
const ROUTE_SEED = 0x90e5;
/** First and last point closer than this (m) make a closed loop. */
const CLOSED_EPS = 1e-3;

export type WalkerPose = { position: Vec3; heading: number };
/** `variantWeights`: relative pick weight per character variant (default: one variant). */
export type PeopleOptions = {
	perPath: number;
	speed: [number, number];
	variantWeights?: number[];
	/** Idle sitters and leaners placed at `idleSpots` (default none). */
	idle?: { sit: number; lean: number };
	idleSpots?: IdleSpot[];
	/** Railings where somebody always leans and looks out. */
	lookouts?: IdleSpot[];
	/** Conversation groups at `talkSpots` (default none). */
	convos?: number;
	talkSpots?: TalkSpot[];
	/** Routes besides the paths, with their own walkers: strolling groups, errands (streetLife.ts). */
	routes?: StreetRoute[];
	/** Conversation places handed to the minibots (pickBotSlots): left out here, returned as `slots`. */
	botSlots?: number;
};
/** One figure: its path, start distance s0 (m), speed (m/s), direction, offset and look (colour or character variant). */
export type Walker = {
	path: number;
	s0: number;
	speed: number;
	direction: 1 | -1;
	offset: number;
	scale: number;
	color: number;
	variant: number;
	/** Metres at either end of its path that lie indoors: it isn't drawn there. */
	hide?: number;
};
/** Someone on `path` whom the walkers there give way to: `along` it and to its `side` (m), as pathPlace has them. */
export type Passer = { path: number; along: number; side: number };
/** `walkers`: the walking layout; `slots`: the conversation places left for the minibots (opts.botSlots). */
export type People<M extends THREE.Mesh = THREE.Mesh> = {
	meshes: M[];
	/** `eye`: who is far away or out of its sight moves less often. */
	update(t: number, eye?: THREE.Camera): void;
	dispose(): void;
	walkers?: Walker[];
	slots?: ConvoMember[];
	/** Keep this share of the walkers (0 to 1); everyone who sits, leans or talks stays. */
	thin?(share: number): void;
	/** From now on the walkers step aside for those `passers` gives for a time (s). */
	giveWayTo?(passers: (t: number) => Passer[]): void;
};

/** A variant's static-pose measures (m, unscaled): the seat above the soles, the ledge's edge ahead of the
 * origin, the wall behind it, and for the forward lean the rail's near face ahead of it and its top. */
export type PoseBody = {
	seatH: number;
	sitEdge: number;
	leanBack: number;
	fwdFront?: number;
	fwdTop?: number;
};
/** One idle person: pose, character variant, height scale and the spot it's placed at. */
export type Idler = {
	pose: 'sit' | 'lean' | 'lean_fwd';
	variant: number;
	scale: number;
	spot: IdleSpot;
};
/** One person in a conversation: character variant, height scale, where it stands and its heading. */
export type ConvoMember = { variant: number; scale: number; position: Vec3; heading: number };
/** One talk turn of a conversation: its start (s, into the loop), length and talkers (1 or 2). */
export type ConvoTurn = { start: number; length: number; talkers: number[] };
/** A conversation: its spot, members round it and the looping talk schedule (`period` s long). */
export type Convo = { spot: TalkSpot; members: ConvoMember[]; turns: ConvoTurn[]; period: number };
/** mulberry32 PRNG: a function returning uniform floats in [0, 1). */
export function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

type PathMetric = { cumulative: number[]; length: number; closed: boolean };
const metrics = new WeakMap<Vec3[], PathMetric>();

/** Cumulative segment lengths of `path`, cached per array. */
function metricOf(path: Vec3[]): PathMetric {
	let m = metrics.get(path);
	if (m) return m;
	const cumulative = [0];
	for (let k = 1; k < path.length; k++) {
		const [a, b] = [path[k - 1], path[k]];
		cumulative.push(cumulative[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
	}
	const first = path[0];
	const last = path[path.length - 1];
	const closed =
		path.length > 2 &&
		Math.hypot(last[0] - first[0], last[1] - first[1], last[2] - first[2]) < CLOSED_EPS;
	m = { cumulative, length: cumulative[cumulative.length - 1], closed };
	metrics.set(path, m);
	return m;
}

/**
 * Walker at distance `s` (m) along `path`. A closed path (first point == last)
 * wraps; an open one ping-pongs, turning round at each end. heading is a yaw
 * about +Y that turns local +Z, (0, 0, 1), to (sin h, 0, cos h): the walking
 * direction on the xz plane.
 */
export function walkerPose(path: Vec3[], s: number): WalkerPose {
	const { cumulative, length, closed } = metricOf(path);
	if (path.length < 2 || length <= 0) return { position: [...path[0]] as Vec3, heading: 0 };

	let d: number;
	let back = false;
	if (closed) {
		d = ((s % length) + length) % length;
	} else {
		const u = ((s % (2 * length)) + 2 * length) % (2 * length);
		back = u > length;
		d = back ? 2 * length - u : u;
	}

	// Segment k spans cumulative[k]..cumulative[k + 1]; binary search the last start ≤ d.
	let lo = 0;
	let hi = path.length - 2;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (cumulative[mid] <= d) lo = mid;
		else hi = mid - 1;
	}
	const a = path[lo];
	const b = path[lo + 1];
	const seg = cumulative[lo + 1] - cumulative[lo];
	const f = seg > 0 ? (d - cumulative[lo]) / seg : 0;
	const dx = (b[0] - a[0]) * (back ? -1 : 1);
	const dz = (b[2] - a[2]) * (back ? -1 : 1);
	return {
		position: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f],
		heading: Math.atan2(dx, dz)
	};
}

/** The seeded layout: `perPath` walkers on each path, path i drawn from mulberry32(PATH_SEED + i). */
export function planWalkers(paths: Vec3[][], opts: PeopleOptions): Walker[] {
	const walkers: Walker[] = [];
	paths.forEach((path, i) => {
		const rand = mulberry32(PATH_SEED + i);
		const { length, closed } = metricOf(path);
		// An open path's cycle is there and back.
		const cycle = closed ? length : 2 * length;
		// Its own stream, so the layout above doesn't change with the number of variants.
		const pick = mulberry32(VARIANT_SEED + i);
		for (let k = 0; k < opts.perPath; k++) {
			walkers.push({
				path: i,
				// Evenly spread, jittered within each slot.
				s0: (cycle * (k + rand())) / opts.perPath,
				speed: opts.speed[0] + (opts.speed[1] - opts.speed[0]) * rand(),
				// Open paths already walk both ways; loops get a direction each.
				direction: closed && rand() < 0.5 ? -1 : 1,
				offset: (rand() * 2 - 1) * LATERAL_SPREAD,
				scale: SCALE_RANGE[0] + (SCALE_RANGE[1] - SCALE_RANGE[0]) * rand(),
				color: PALETTE[Math.floor(rand() * PALETTE.length)],
				variant: weightedPick(opts.variantWeights, pick())
			});
		}
	});
	return walkers;
}

/** The walkers of `opts.routes`, on paths numbered from `first` on, dressed as planWalkers' are. */
export function planRouteWalkers(first: number, opts: PeopleOptions): Walker[] {
	const rand = mulberry32(ROUTE_SEED);
	return (opts.routes ?? []).flatMap((route, i) =>
		route.walkers.map((w): Walker => ({
			...w,
			path: first + i,
			direction: 1,
			scale: SCALE_RANGE[0] + (SCALE_RANGE[1] - SCALE_RANGE[0]) * rand(),
			color: PALETTE[Math.floor(rand() * PALETTE.length)],
			variant: weightedPick(opts.variantWeights, rand()),
			hide: route.hide
		}))
	);
}

/**
 * Where someone is along `path` after walking `s` m: the distance from its first point, and whether they are on the way
 * back (open paths ping-pong, as walkerPose; a closed one wraps, never back). Their `offset` to their right is the
 * path's left on the way back.
 */
export function pathPlace(path: Vec3[], s: number): { along: number; back: boolean } {
	const { length, closed } = metricOf(path);
	if (closed) return { along: THREE.MathUtils.euclideanModulo(s, length), back: false };
	const u = THREE.MathUtils.euclideanModulo(s, 2 * length);
	return u > length ? { along: 2 * length - u, back: true } : { along: u, back: false };
}

/** Whether walker `w`, `s` m into its open path's there-and-back, is behind a door. */
export function isIndoors(path: Vec3[], w: Walker, s: number): boolean {
	if (!w.hide) return false;
	const { along } = pathPlace(path, s);
	return along < w.hide || along > metricOf(path).length - w.hide;
}

/**
 * The side (m, in the path's frame) taken by a walker `along` a path who keeps to `side`: at least GIVE_WAY_M from each of
 * `passers`, on the side of the path away from theirs, in full within GIVE_WAY_NEAR along it and easing out to GIVE_WAY_FAR.
 */
export function giveWay(side: number, along: number, passers: readonly Passer[]): number {
	for (const p of passers) {
		const ahead = Math.abs(along - p.along);
		if (ahead >= GIVE_WAY_FAR) continue;
		const away = p.side > 0 ? -1 : 1;
		const short = GIVE_WAY_M - (side - p.side) * away;
		if (short > 0)
			side += away * short * (1 - THREE.MathUtils.smoothstep(ahead, GIVE_WAY_NEAR, GIVE_WAY_FAR));
	}
	return side;
}

/** Index into `weights` that `u` (in [0, 1)) falls in, by cumulative weight; 0 without weights. */
export function weightedPick(weights: number[] | undefined, u: number): number {
	if (!weights || weights.length === 0) return 0;
	const total = weights.reduce((a, w) => a + w, 0);
	let acc = 0;
	for (let k = 0; k < weights.length; k++) {
		acc += weights[k];
		if (u * total < acc) return k;
	}
	return weights.length - 1;
}

/**
 * Where an idle person stands: a sitter's origin is the ledge edge (spot pos)
 * moved back by the scaled `sitEdge` along its facing, `seatH` below the ledge
 * top; a leaner's is the wall foot moved out by the scaled `leanBack`. The
 * heading is the spot's (walkerPose's yaw: facing (sin h, 0, cos h)). With
 * `forward`, the leaner turns round to face the rail (heading + π), its origin
 * the scaled `fwdFront` out from the rail's foot.
 */
export function idlerPose(
	spot: IdleSpot,
	body: PoseBody,
	scale: number,
	forward = false
): WalkerPose {
	const [x, y, z] = spot.pos;
	const fx = Math.sin(spot.heading);
	const fz = Math.cos(spot.heading);
	if (spot.pose === 'sit') {
		const back = body.sitEdge * scale;
		return {
			position: [x - fx * back, y - body.seatH * scale, z - fz * back],
			heading: spot.heading
		};
	}
	const out = (forward ? body.fwdFront! : body.leanBack) * scale;
	return {
		position: [x + fx * out, y, z + fz * out],
		heading: forward ? spot.heading + Math.PI : spot.heading
	};
}

/**
 * The scale that sets a forward leaner's forearms on the spot's rail top
 * (clamped to SCALE_RANGE), or null when the spot has no rail top, the body
 * has no forward lean, or the clamped scale misses by more than `tolerance`.
 */
export function leanFwdScale(
	spot: IdleSpot,
	body: PoseBody,
	tolerance = LEAN_FWD_TOLERANCE
): number | null {
	if (spot.top == null || !(body.fwdTop! > 0)) return null;
	const scale = Math.min(SCALE_RANGE[1], Math.max(SCALE_RANGE[0], spot.top / body.fwdTop!));
	return Math.abs(body.fwdTop! * scale - spot.top) <= tolerance ? scale : null;
}

/** Whether a sitter's seat height (scaled) matches the spot's drop within SIT_DROP_TOLERANCE. */
export function sitFits(spot: IdleSpot, body: PoseBody, scale: number): boolean {
	return Math.abs((spot.drop ?? 0) - body.seatH * scale) <= SIT_DROP_TOLERANCE;
}

/**
 * The seeded idle layout: up to `want.sit` sitters and `want.lean` leaners at
 * `spots` in a seeded order (neither fills in for the other), each IDLE_GAP
 * from its own kind, with a weighted variant pick and a height scale. A sit
 * spot whose drop the picked person's seat doesn't fit (sitFits) is skipped.
 * Of the leaners, round(want.lean · LEAN_FWD_SHARE) lean forward where a rail
 * top fits the picked person (leanFwdScale, which also sets their scale); any
 * the rails can't take, and the rest, lean back.
 */
export function planIdlers(
	spots: IdleSpot[],
	want: { sit: number; lean: number },
	bodies: PoseBody[],
	weights?: number[]
): Idler[] {
	const rand = mulberry32(IDLE_SEED);
	const order = spots.map((_, k) => k);
	for (let k = order.length - 1; k > 0; k--) {
		const j = Math.floor(rand() * (k + 1));
		[order[k], order[j]] = [order[j], order[k]];
	}
	// Each spot's person is drawn up front, so a skip doesn't shift the picks after it.
	const draws = order.map(() => ({
		variant: weightedPick(weights, rand()),
		scale: SCALE_RANGE[0] + (SCALE_RANGE[1] - SCALE_RANGE[0]) * rand()
	}));
	const fwd = Math.round(want.lean * LEAN_FWD_SHARE);
	const left = { sit: want.sit, lean: want.lean - fwd, lean_fwd: fwd };
	// Sitters and leaners keep IDLE_GAP from their own kind only (the ledges and the walls barely
	// meet), so the number of leaners never moves a sitter.
	const placed: Record<IdleSpot['pose'], Idler[]> = { sit: [], lean: [] };
	const free = (spot: IdleSpot) =>
		placed[spot.pose].every(
			(o) => Math.hypot(o.spot.pos[0] - spot.pos[0], o.spot.pos[2] - spot.pos[2]) >= IDLE_GAP
		);
	const place = (spot: IdleSpot, n: number, forwardOk: boolean): void => {
		const { variant, scale } = draws[n];
		const body = bodies[variant];
		let idler: Idler | null = null;
		if (spot.pose === 'sit') {
			if (left.sit > 0 && sitFits(spot, body, scale)) idler = { pose: 'sit', variant, scale, spot };
		} else {
			const fit = forwardOk && left.lean_fwd > 0 ? leanFwdScale(spot, body) : null;
			if (fit !== null) idler = { pose: 'lean_fwd', variant, scale: fit, spot };
			else if (left.lean > 0) idler = { pose: 'lean', variant, scale, spot };
		}
		if (!idler || !free(spot)) return;
		left[idler.pose]--;
		placed[spot.pose].push(idler);
	};
	order.forEach((k, n) => place(spots[k], n, true));
	// Forward leans no rail could take become back leans on the spots left, in the same order.
	left.lean += left.lean_fwd;
	left.lean_fwd = 0;
	const taken = new Set(placed.lean.map((o) => o.spot));
	order.forEach(
		(k, n) => spots[k].pose === 'lean' && !taken.has(spots[k]) && place(spots[k], n, false)
	);
	const rank = new Map(order.map((k, n) => [spots[k], n]));
	return [...placed.sit, ...placed.lean].sort((a, b) => rank.get(a.spot)! - rank.get(b.spot)!);
}

/**
 * The seeded conversations: `groups` of CONVO_SIZE people (inclusive) at
 * distinct talk spots in a seeded order, each a different variant (weighted,
 * while the cast has any left) with a height scale, spaced round a circle
 * about CONVO_GAP apart (at least CONVO_MIN_R radius, inside the spot's
 * radius) and facing its centre, with a little seeded jitter. Each group gets
 * a looping talk schedule of CONVO_TURNS turns (convoShare).
 */
export function planConvos(spots: TalkSpot[], groups: number, weights?: number[]): Convo[] {
	const rand = mulberry32(CONVO_SEED);
	const order = spots.map((_, k) => k);
	for (let k = order.length - 1; k > 0; k--) {
		const j = Math.floor(rand() * (k + 1));
		[order[k], order[j]] = [order[j], order[k]];
	}
	const kinds = weights?.length || 1;
	const jitter = () => rand() * 2 - 1;
	return order.slice(0, groups).map((k): Convo => {
		const spot = spots[k];
		const n = CONVO_SIZE[0] + Math.floor(rand() * (CONVO_SIZE[1] - CONVO_SIZE[0] + 1));
		const ring = Math.min(
			spot.radius - 0.35 - CONVO_JITTER_R,
			Math.max(CONVO_MIN_R, CONVO_GAP / (2 * Math.sin(Math.PI / n)))
		);
		const a0 = rand() * 2 * Math.PI;
		const used = new Set<number>();
		const [x, y, z] = spot.pos;
		const members = Array.from({ length: n }, (_, i): ConvoMember => {
			// A fresh variant while the cast has any left (a few tries, so the draws stay seeded).
			let variant = weightedPick(weights, rand());
			for (let t = 0; t < 16 && used.has(variant) && used.size < kinds; t++)
				variant = weightedPick(weights, rand());
			used.add(variant);
			const a = a0 + (2 * Math.PI * i) / n + jitter() * CONVO_JITTER_ANGLE;
			const r = ring + jitter() * CONVO_JITTER_R;
			return {
				variant,
				scale: SCALE_RANGE[0] + (SCALE_RANGE[1] - SCALE_RANGE[0]) * rand(),
				position: [x + r * Math.sin(a), y, z + r * Math.cos(a)],
				// Facing the centre, (−sin a, 0, −cos a), give or take.
				heading: a + Math.PI + jitter() * CONVO_JITTER_FACING
			};
		});
		const turns: ConvoTurn[] = [];
		let start = 0;
		let last = -1;
		for (let t = 0; t < CONVO_TURNS; t++) {
			// A different talker from the last turn's.
			let talker = Math.floor(rand() * (last < 0 ? n : n - 1));
			if (last >= 0 && talker >= last) talker++;
			const talkers = [talker];
			if (n > 2 && rand() < CONVO_OVERLAP)
				talkers.push((talker + 1 + Math.floor(rand() * (n - 1))) % n);
			const length = CONVO_TURN_S[0] + (CONVO_TURN_S[1] - CONVO_TURN_S[0]) * rand();
			// A draw nobody uses any more: without it every group after this one would move.
			rand();
			turns.push({ start, length, talkers });
			start += length;
			last = talker;
		}
		return { spot, members, turns, period: start };
	});
}

/** A conversation place for a minibot: member `member` of conversation `convo`. */
export type BotSlot = { convo: number; member: number };

/**
 * `n` seeded conversation places for the minibots, one per group: the groups
 * of three or more first (so a group keeps two people), then the pairs; in
 * each the member whose nearest neighbour stands furthest off (a mech's arms
 * reach wider than a person's shoulders), ties broken at random.
 */
export function pickBotSlots(convos: Convo[], n: number): BotSlot[] {
	const rand = mulberry32(BOT_SLOT_SEED);
	const order = convos.map((_, k) => k);
	for (let k = order.length - 1; k > 0; k--) {
		const j = Math.floor(rand() * (k + 1));
		[order[k], order[j]] = [order[j], order[k]];
	}
	const big = order.filter((k) => convos[k].members.length >= 3);
	const pairs = order.filter((k) => convos[k].members.length < 3);
	return [...big, ...pairs].slice(0, Math.max(0, n)).map((convo) => {
		const ms = convos[convo].members;
		const room = ms.map((a, k) =>
			Math.min(
				...ms
					.filter((_, j) => j !== k)
					.map((b) => Math.hypot(b.position[0] - a.position[0], b.position[2] - a.position[2]))
			)
		);
		const best = Math.max(...room);
		const roomiest = ms.map((_, k) => k).filter((k) => room[k] >= best - 1e-6);
		return { convo, member: roomiest[Math.floor(rand() * roomiest.length)] };
	});
}

/**
 * Open conversation `c` out until its member `member`, a minibot, has BOT_ROOM to its nearest neighbour, as far as the
 * spot allows: everyone steps back from the centre alike.
 */
export function makeRoom({ spot, members }: Convo, member: number): void {
	const [x, , z] = spot.pos;
	const bot = members[member].position;
	const others = members.filter((_, k) => k !== member).map((m) => m.position);
	const nearest = Math.min(...others.map((p) => Math.hypot(p[0] - bot[0], p[2] - bot[2])));
	const widest = Math.max(...members.map((m) => Math.hypot(m.position[0] - x, m.position[2] - z)));
	const wider = Math.max(1, Math.min(BOT_ROOM / nearest, (spot.radius - 0.35) / widest));
	for (const m of members)
		m.position = [x + (m.position[0] - x) * wider, m.position[1], z + (m.position[2] - z) * wider];
}

/** One figure, feet at y = 0, PERSON_HEIGHT tall. */
function personGeometry(): THREE.BufferGeometry {
	const body = new THREE.CapsuleGeometry(
		BODY_RADIUS,
		BODY_HEIGHT - 2 * BODY_RADIUS,
		BODY_CAP_SEGMENTS,
		BODY_RADIAL_SEGMENTS
	);
	body.translate(0, BODY_HEIGHT / 2, 0);
	const head = new THREE.SphereGeometry(HEAD_RADIUS, HEAD_WIDTH_SEGMENTS, HEAD_HEIGHT_SEGMENTS);
	head.translate(0, PERSON_HEIGHT - HEAD_RADIUS, 0);
	const merged = mergeGeometries([body, head]);
	body.dispose();
	head.dispose();
	if (!merged) throw new Error('people: could not merge the body and head');
	return merged;
}

const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _color = new THREE.Color();

/**
 * How much member `k` of a conversation is the one talking at time `t`, 0 to 1: the talkers of
 * each turn, fading into the next over `fade` seconds.
 */
export function convoShare(c: Convo, k: number, t: number, fade = 0.7): number {
	const u = THREE.MathUtils.euclideanModulo(t, c.period);
	let at = c.turns.length - 1;
	while (at > 0 && c.turns[at].start > u) at--;
	const has = (n: number): number =>
		c.turns[(n + c.turns.length) % c.turns.length].talkers.includes(k) ? 1 : 0;
	return THREE.MathUtils.lerp(
		has(at - 1),
		has(at),
		THREE.MathUtils.smoothstep(u - c.turns[at].start, 0, fade)
	);
}

/** Matrix of walker `w` at time `t` (s): on its path, offset to its right, turned to its heading, scaled. */
function walkerMatrix(paths: Vec3[][], w: Walker, t: number, out: THREE.Matrix4) {
	const s = w.s0 + w.direction * w.speed * t;
	if (isIndoors(paths[w.path], w, s)) return out.makeScale(0, 0, 0);
	const { position, heading } = walkerPose(paths[w.path], s);
	// Lateral offset to the walker's right, (cos h, 0, −sin h) for heading h.
	const lift = STEP_BOB_M * Math.abs(Math.sin((Math.PI * s) / STRIDE_M));
	_position.set(
		position[0] + w.offset * Math.cos(heading),
		position[1] + lift,
		position[2] - w.offset * Math.sin(heading)
	);
	_quaternion.setFromAxisAngle(_up, heading);
	_scale.setScalar(w.scale);
	return out.compose(_position, _quaternion, _scale);
}

/** Greybox fallback: all walkers of `paths` as capsules in one InstancedMesh (one draw call); update(t) walks them to time t (s). */
export function createPeople(paths: Vec3[][], opts: PeopleOptions): People<THREE.InstancedMesh> {
	const walkers = [...planWalkers(paths, opts), ...planRouteWalkers(paths.length, opts)];
	paths = [...paths, ...(opts.routes ?? []).map((r) => r.path)];
	const material = new THREE.MeshStandardMaterial({ roughness: PERSON_ROUGHNESS });
	const mesh = new THREE.InstancedMesh(personGeometry(), material, walkers.length);
	mesh.name = 'People';
	// The figures spread over the whole avenue and move; bounds would need recomputing every frame.
	mesh.frustumCulled = false;
	walkers.forEach((w, k) => mesh.setColorAt(k, _color.setHex(w.color)));

	const update = (t: number): void => {
		walkers.forEach((w, k) => mesh.setMatrixAt(k, walkerMatrix(paths, w, t, _matrix)));
		mesh.instanceMatrix.needsUpdate = true;
	};
	update(0);
	const dispose = (): void => {
		mesh.geometry.dispose();
		material.dispose();
		mesh.dispose();
	};
	return { meshes: [mesh], update, dispose, walkers };
}
