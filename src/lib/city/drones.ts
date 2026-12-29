// Delivery drones for the /city hero: DRONE_COUNT procedural low-poly
// quadcopters (no model: a manta of a hull, four ducted rotors on swept arms,
// skids, translucent rotor discs spun in steps, PSX style) making deliveries and pickups round the
// view. A trip comes in at cruise height from a point the camera doesn't see,
// over the lowest sky it can find (or takes off from a drop spot out of view),
// flies a curve on down a glide to hover over a drop spot (the export's
// drone_spots: stops placed by hand on the plaza, by the kiosks, on the skywalks and roofs, each with a pad; straight
// down if no glide is clear), and either winches its parcel down onto the spot
// and the empty line back up (a delivery), or lowers its empty line to a parcel
// waiting there, hooks it and winches it up (a pickup); then it climbs and flies
// off out of view, and after a short hidden gap comes back with a new trip.
// Delivered parcels wait on their spots until a pickup collects them, no sooner
// than DRONE_PICKUP_WAIT later; at most DRONE_WAITING_MAX lie about (counting
// those on their way), and a delivery never goes to a spot that holds one.
// Drop spots and waiting parcels the camera sees at the current frame are
// preferred, the near ones more (spotWeight), and so are glides it sees, so
// deliveries and pickups happen in the frame. Cruise height clears the export's
// sky grid (drone_sky: the top of the scene) by DRONE_SKY_CLEAR along both legs,
// the glide by DRONE_GLIDE_CLEAR. The drone leans with its acceleration
// (speeding up, braking, turning), rocks to a stop, bobs when its load comes off
// or on, sometimes turns a pirouette after a delivery, and wobbles a little; the
// parcel swings on its line. Every trip flies one of
// the DRONE_LIVERIES (a pickup that of the parcel it collects): hull, trim, a
// stripe or chevron, rotor guards and motor caps, and the parcel and its band.
// Picks are seeded per drone (mulberry32), and every pose is a function of the
// scene clock (frozen with reduced motion). All drones share five
// InstancedMeshes (bodies, rotors, parcels and lines, nav lights, work lights) and
// the pads a sixth: 6 draw calls by day with shadows, 8 at night (the nav lights bloom; the work
// lights shine down on the drop spot while a drone hovers over it). Liveries
// cost no draw call: the bodies read their colours from a tiny livery texture by
// a per-instance index, the rotors and parcels from per-instance colours. The
// parcels are capsules that go back and forth: nothing in the city is one-use.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from './people.ts';
import type { DroneSky, DroneSpot, Vec3 } from './props.ts';

/** Drones flying at once: with trips from out of view and back, two or three are in the picture. */
export const DRONE_COUNT = 5;
/** Drone i draws its picks from mulberry32(DRONE_SEED + i). */
export const DRONE_SEED = 0xd20e5;
/** A spot is in view when one of its `frames` is within this many frames (the export samples every 5). */
export const DRONE_VIEW_SLACK = 5;
/** Spot weight falls off as the distance (m) from the camera to this power; nearer than DRONE_NEAR_MIN weighs as that. */
export const DRONE_NEAR_POWER = 1;
export const DRONE_NEAR_MIN = 15;
/** Cruise speed range (m/s) and horizontal acceleration (m/s²). */
export const DRONE_SPEED: [number, number] = [10, 14];
export const DRONE_ACCEL = 2.5;
/** Climb and descent speeds (m/s) and their acceleration (m/s²). */
export const DRONE_CLIMB_SPEED = 3;
export const DRONE_DESCENT_SPEED = 2.5;
export const DRONE_VERTICAL_ACCEL = 1.5;
/** Cruise height (m) above a ground drop spot, and above a roof one: [min, max]. */
export const DRONE_CRUISE_AGL: [number, number] = [25, 40];
export const DRONE_ROOF_AGL: [number, number] = [10, 18];
/** Half the drone's span (m), rounded up: the sky grid is read this far either side of its path. */
export const DRONE_RADIUS = 1;
/** Cruise legs stay this far (m) above the sky grid's top of the scene under them. */
export const DRONE_SKY_CLEAR = 8;
/** Entry and exit points: this far (m) from the drop spot horizontally, [min, max]; bearings tried for an unseen one. */
export const DRONE_FAR: [number, number] = [220, 320];
const DRONE_BEARING_TRIES = 12;
/** The cruise curves bow sideways by up to this fraction of their length (either way). */
export const DRONE_BEND = 0.3;
/**
 * The final approach glides down to the hover: DRONE_GLIDE_RATIO metres out per metre lost, DRONE_GLIDE_CLEAR (m)
 * above the sky grid but for the last DRONE_GLIDE_FREE (m) over the spot; DRONE_GLIDE_TRIES bearings tried.
 */
export const DRONE_GLIDE_RATIO = 2.5;
export const DRONE_GLIDE_CLEAR = 3;
export const DRONE_GLIDE_FREE = 8;
const DRONE_GLIDE_TRIES = 8;
/** Drop and take-off spots closer than this (m) to another drone's are busy, so two don't hover side by side. */
export const DRONE_SPOT_GAP = 12;
/** Chance a trip takes off from a drop spot out of view rather than flying in; it must be this far (m) from the drop. */
export const DRONE_TAKEOFF_CHANCE = 0.35;
export const DRONE_TAKEOFF_MIN = 60;
/** Rotors spinning on the ground before take-off (s). */
export const DRONE_SPINUP_S = 1.5;
/** The drone's origin (hull centre) above its skids' soles when landed (m). */
export const DRONE_SKID_H = 0.42;
/** Hull half height: the line leaves the belly this far (m) below the origin. */
export const DRONE_BELLY = 0.08;
/** Hover height (m) of the origin above the drop spot while the parcel is winched down. */
export const DRONE_HOVER_H = 5;
/** Line length (m) the parcel hangs on in flight, and the winch speed (m/s). */
export const DRONE_TETHER = 0.5;
export const DRONE_WINCH_SPEED = 1.2;
/** Pauses (s): stopped above the drop before descending, settling at the hover, the parcel on the ground. */
export const DRONE_STOP_S = 1.2;
export const DRONE_SETTLE_S = 1;
export const DRONE_RELEASE_S = 1;
/** Parcel (capsule) size (m): width (square) and height. */
export const DRONE_PARCEL_W = 0.46;
export const DRONE_PARCEL_H = 0.36;
/** A delivered parcel can be picked up this long (s) after it is set down: [min, max], per parcel. */
export const DRONE_PICKUP_WAIT: [number, number] = [20, 60];
/** Parcels lying on their spots at most, counting deliveries on their way; past it a drone picks one up or idles. */
export const DRONE_WAITING_MAX = 4;
/** Chance a trip collects a parcel the camera sees (one ready and free) rather than delivering. */
export const DRONE_PICKUP_CHANCE = 0.5;
/** Parcels already lying on spots when the drones start (or start afresh). */
export const DRONE_WAITING_START = 2;
/** Hidden pause (s) of a drone with nothing to do (every spot taken, or too many parcels and none to collect). */
export const DRONE_IDLE_S = 4;
/** Hidden pause (s) between one trip leaving the view and the next: [min, max]. */
export const DRONE_RESPAWN_GAP: [number, number] = [1, 6];
/** Lean: horizontal acceleration over this (m/s²), at most DRONE_TILT_MAX (radians). */
const GRAVITY = 9.81;
export const DRONE_TILT_MAX = 0.4;
/** Time step (s) of the central difference the acceleration is taken from (smooths the lean's onset). */
const TILT_DT = 0.3;
/** Hover wobble: position (m) and lean (radians) amplitudes. */
export const DRONE_WOBBLE_M = 0.06;
export const DRONE_WOBBLE_TILT = 0.03;
/** The lean is drawn this much stronger than physics asks for: they read as quick little machines. */
const DRONE_TILT_GAIN = 1.3;
/** A braked drone rocks to a stop: how far it overshoots (m) and leans back (radians), and how fast that dies away (1/s). */
const DRONE_SETTLE_M = 0.3;
const DRONE_SETTLE_TILT = 0.22;
const DRONE_SETTLE_DECAY = 2.2;
const DRONE_SETTLE_RATE = 4.5;
/** Letting a parcel go it bobs up, taking one it dips: by about this much (m). */
export const DRONE_KICK_M = 0.22;
/** A hanging parcel trails this much of the way to where the turn throws it, and swings about by up to this (radians). */
const DRONE_SWING_LAG_S = 0.35;
const DRONE_SWING = 0.07;
/** Below this height (m) over its spot a parcel's swing calms down, so it is set down and picked up straight. */
const DRONE_SWING_CALM_M = 2;
/** Share of deliveries after which the drone turns a full pirouette on its climb. */
const DRONE_PIROUETTE = 0.4;
/** Work light: the beam's radius (m) at the ground from the hover, and its brightness at full night. */
const DRONE_BEAM_R = 1.5;
const DRONE_BEAM_LEVEL = 0.06;
/** The landing pads: radius (m), how strongly they show at rest and with a drone or a parcel on them, and their colour. */
export const DRONE_PAD_R = 0.75;
const DRONE_PAD_REST = 0.3;
const DRONE_PAD_BUSY = 1;
const DRONE_PAD_COLOUR = 0x3fd6cf;
/** Rotor spin: steps per second and the angle (radians) of each step, PSX style; neighbours turn opposite ways. */
export const DRONE_ROTOR_STEPS = 24;
const DRONE_ROTOR_STEP_ANGLE = 2.2;
/** Nav light strobe (white): on for DRONE_STROBE_ON of every DRONE_STROBE_PERIOD seconds. */
export const DRONE_STROBE_PERIOD = 1.3;
export const DRONE_STROBE_ON = 0.1;
/**
 * A delivery company's livery (sRGB hex): hull, trim (the waist band, belly and arms), a mark (a stripe down
 * the spine and belly, a chevron on the nose top and belly, or both), rotor guards and motor caps, and its
 * parcels with their band. Strong hulls and trims: they read against the sky and the white buildings.
 */
export type Livery = {
	name: string;
	hull: number;
	trim: number;
	mark: 'stripe' | 'chevron' | 'both';
	markColour: number;
	caps: number;
	parcel: number;
	band: number;
};
export const DRONE_LIVERIES: Livery[] = [
	{
		name: 'Tidewater Post',
		hull: 0x1f3d73,
		trim: 0xef7d22,
		mark: 'stripe',
		markColour: 0xf2efe8,
		caps: 0xffc23d,
		parcel: 0xe8edf0,
		band: 0x1f3d73
	},
	{
		name: 'Lantern Express',
		hull: 0xf2c12e,
		trim: 0x26272b,
		mark: 'chevron',
		markColour: 0xd8402b,
		caps: 0x26272b,
		parcel: 0xf1ead9,
		band: 0xe0a91c
	},
	{
		name: 'Coral Couriers',
		hull: 0xe0584a,
		trim: 0xf0e6d2,
		mark: 'stripe',
		markColour: 0x23324f,
		caps: 0xf0e6d2,
		parcel: 0xf3e3d6,
		band: 0xe0584a
	},
	{
		name: 'Kelpline',
		hull: 0x2f7d4a,
		trim: 0xa9d13f,
		mark: 'chevron',
		markColour: 0xf5d742,
		caps: 0xa9d13f,
		parcel: 0xcfe0c8,
		band: 0x2f7d4a
	},
	{
		name: 'Abyss Freight',
		hull: 0x2b2e35,
		trim: 0x2fc4c8,
		mark: 'chevron',
		markColour: 0xe04f9a,
		caps: 0x2fc4c8,
		parcel: 0x3a3d44,
		band: 0x2fc4c8
	},
	{
		name: 'Pearl Line',
		hull: 0x6a3fa0,
		trim: 0xe0b54a,
		mark: 'both',
		markColour: 0xf2efe8,
		caps: 0xe0b54a,
		parcel: 0xc9b8e0,
		band: 0xe0b54a
	},
	{
		name: 'Harbour Hop',
		hull: 0x1f8a8a,
		trim: 0xf07a5a,
		mark: 'chevron',
		markColour: 0xf2efe8,
		caps: 0xf07a5a,
		parcel: 0xd5e6e4,
		band: 0x1f8a8a
	},
	{
		name: 'Gullwing',
		hull: 0xf06a1d,
		trim: 0x33363c,
		mark: 'stripe',
		markColour: 0xf2efe8,
		caps: 0xf2efe8,
		parcel: 0xe9e5dc,
		band: 0xf06a1d
	},
	{
		name: 'Current Mail',
		hull: 0x2c5bd6,
		trim: 0xf5d03a,
		mark: 'chevron',
		markColour: 0xf2efe8,
		caps: 0xf5d03a,
		parcel: 0xf5d03a,
		band: 0x2c5bd6
	},
	{
		name: 'Saltmarsh & Sons',
		hull: 0x7d2638,
		trim: 0xeadfc8,
		mark: 'stripe',
		markColour: 0xd9a441,
		caps: 0xeadfc8,
		parcel: 0xe6d9c4,
		band: 0x7d2638
	}
];
/** The body's livery pieces: a column of the livery texture each (its row is the livery). */
export const LIVERY_PIECES = [
	'hull',
	'trim',
	'spine',
	'bellyStripe',
	'noseChevron',
	'bellyChevron',
	'caps',
	'dark'
] as const;
type Piece = (typeof LIVERY_PIECES)[number];
const piece = (p: Piece): number => LIVERY_PIECES.indexOf(p);
/** The dark parts (motors, skids, camera pod): this grey, the same on every livery. */
const DARK = 0x2a2b2e;

/**
 * Each piece's colour (sRGB hex) in livery `l`, in LIVERY_PIECES order: a mark the livery doesn't have takes
 * the colour of what it lies on (the spine and nose the hull's, the belly marks the trim's).
 */
export function liveryColours(l: Livery): number[] {
	const stripe = l.mark !== 'chevron';
	const chevron = l.mark !== 'stripe';
	return [
		l.hull,
		l.trim,
		stripe ? l.markColour : l.hull,
		stripe ? l.markColour : l.trim,
		chevron ? l.markColour : l.hull,
		chevron ? l.markColour : l.trim,
		l.caps,
		DARK
	];
}

const LINE_COLOUR = 0x222222;
/** Trips planned in one update before giving up and starting afresh (a long-hidden tab). */
const MAX_TRIPS_PER_UPDATE = 100;

/** A trip segment: a move along `path` (eased to rest at both ends) or, with one point, a hold. */
type Segment = {
	/** Start time (s) from the trip's start, and its length (s). */
	t0: number;
	dur: number;
	path: Vec3[];
	cum: number[];
	len: number;
	speed: number;
	accel: number;
	/** Heading along the path (cruise), or turned from yaw0 to yaw1 over the segment. */
	follow: boolean;
	yaw0: number;
	yaw1: number;
	/** Line length (m) at the start and end (by distance moved, or by time for a hold). */
	tether0: number;
	tether1: number;
	/** Whether the parcel is on the line or on the drop spot. */
	dropped: boolean;
	/** Wobble on (in the air) or off (on the ground). */
	wobble: boolean;
	/** Turns once right round on the way. */
	pirouette: boolean;
};

/** One delivery or pickup (or a hidden idle spell): its segments, timed from `start` (s, scene clock) to `end`. */
export type DroneTrip = {
	kind: 'delivery' | 'pickup' | 'idle';
	start: number;
	end: number;
	/** Index of the drop spot (where it sets the parcel down or picks it up; -1 idle), and of the take-off spot (-1: flew in). */
	drop: number;
	takeoff: number;
	/** Index into DRONE_LIVERIES: the drone's and its parcel's. */
	livery: number;
	/** A delivery's parcel can be picked up from this time (s, scene clock); Infinity for a pickup. */
	ready: number;
	/** Cruise height (m, absolute). */
	alt: number;
	/** The parcel's heading on the ground (a delivery's: the drone's on arrival). */
	dropYaw: number;
	/** Wobble phase (radians), per trip. */
	phase: number;
	segments: Segment[];
};

export type DronePose = {
	position: Vec3;
	/** Yaw about +Y turning the nose (+Z) to the facing, as walkerPose. */
	heading: number;
	/** The lean: horizontal acceleration over g, [x, z] (the drone's up is (x, 1, z) normalised). */
	tilt: [number, number];
	/** Line length (m) below the belly. */
	tether: number;
	/** The parcel's centre: on the line, or on the drop spot (dropped: delivered, or not yet picked up). */
	parcel: Vec3;
	dropped: boolean;
};

/** Everything planTrip needs; `seen(p)` says whether the camera sees world point p now (none: nothing is seen). */
export type TripPlan = {
	spots: DroneSpot[];
	sky?: DroneSky;
	rand: () => number;
	start: number;
	frame: number;
	busy: Set<number>;
	eye?: Vec3;
	seen?: (p: Vec3) => boolean;
	/** Livery index to avoid (the drone's last). */
	lastLivery?: number;
	/** Spots no delivery may go to or take off from (holding a parcel, or another drone's); none if absent. */
	taken?: Set<number>;
	/** Collect this waiting parcel instead of delivering: a pickup. */
	pickup?: WaitingParcel;
};

/** A parcel lying on drop spot `spot`, turned `yaw`, of livery `livery`; it can be picked up from time `ready` (s). */
export type WaitingParcel = { spot: number; yaw: number; livery: number; ready: number };

/** Sky grid height (m) at (x, z), clamped to the grid's edge cells. */
export function skyHeight(sky: DroneSky, x: number, z: number): number {
	const i = THREE.MathUtils.clamp(Math.floor((x - sky.origin[0]) / sky.cell), 0, sky.nx - 1);
	const j = THREE.MathUtils.clamp(Math.floor((z - sky.origin[1]) / sky.cell), 0, sky.nz - 1);
	return sky.h[j * sky.nx + i];
}

/**
 * The highest sky grid height within DRONE_RADIUS of the polyline `pts` (in x, z), -Infinity without a grid:
 * points every 2·DRONE_RADIUS along it, each with the cells under the corners of its ±DRONE_RADIUS square, so
 * the squares cover the line and a cell it only clips at a corner still counts.
 */
export function skyMaxAlong(sky: DroneSky | undefined, pts: Vec3[]): number {
	if (!sky) return -Infinity;
	let top = -Infinity;
	const r = DRONE_RADIUS;
	for (let k = 0; k < pts.length; k++) {
		const a = pts[k];
		const b = pts[Math.min(k + 1, pts.length - 1)];
		const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / (2 * r)));
		for (let s = 0; s <= n; s++) {
			const x = a[0] + ((b[0] - a[0]) * s) / n;
			const z = a[2] + ((b[2] - a[2]) * s) / n;
			for (const [dx, dz] of CORNERS) top = Math.max(top, skyHeight(sky, x + dx * r, z + dz * r));
		}
	}
	return top;
}

const CORNERS = [
	[-1, -1],
	[1, -1],
	[-1, 1],
	[1, 1]
];

/** Time (s) to move `len` m from rest to rest: accelerate at `accel` up to `speed`, cruise, brake. */
export function moveDuration(len: number, speed: number, accel: number): number {
	if (len <= 0) return 0;
	const ramp = (speed * speed) / accel; // distance spent speeding up and braking at full speed
	if (len <= ramp) return 2 * Math.sqrt(len / accel);
	return 2 * (speed / accel) + (len - ramp) / speed;
}

/** Distance (m) covered `u` s into moveDuration's move, clamped to [0, len]. */
export function easedDistance(u: number, len: number, speed: number, accel: number): number {
	const total = moveDuration(len, speed, accel);
	if (len <= 0 || u <= 0) return 0;
	if (u >= total) return len;
	const vmax = Math.min(speed, Math.sqrt(len * accel));
	const ta = vmax / accel;
	if (u < ta) return 0.5 * accel * u * u;
	const back = total - u;
	if (back < ta) return len - 0.5 * accel * back * back;
	return 0.5 * accel * ta * ta + vmax * (u - ta);
}

/** Whether camera frame `frame` sees a drone over `spot`: one of its frames within DRONE_VIEW_SLACK. */
export function spotInView(spot: DroneSpot, frame: number): boolean {
	return spot.frames.some((f) => Math.abs(f - frame) <= DRONE_VIEW_SLACK);
}

/** How strongly to prefer `spot` seen from `eye`: 1 / d^DRONE_NEAR_POWER, d at least DRONE_NEAR_MIN. */
export function spotWeight(spot: DroneSpot, eye: Vec3): number {
	return Math.max(dist(spot.pos, eye), DRONE_NEAR_MIN) ** -DRONE_NEAR_POWER;
}

/**
 * A random drop spot index: among the spots not `taken` (-1 if every one is),
 * those not `busy` (all if every one is), the ones in view at `frame` if any;
 * weighted by spotWeight from `eye` when given, else evenly.
 */
export function pickSpot(
	spots: DroneSpot[],
	frame: number,
	rand: () => number,
	busy: Set<number>,
	eye?: Vec3,
	taken?: Set<number>
): number {
	const open = spots.map((_, k) => k).filter((k) => !taken?.has(k));
	if (!open.length) return -1;
	let free = open.filter((k) => !busy.has(k));
	if (!free.length) free = open;
	const seen = free.filter((k) => spotInView(spots[k], frame));
	const pool = seen.length ? seen : free;
	const weights = pool.map((k) => (eye ? spotWeight(spots[k], eye) : 1));
	let r = rand() * weights.reduce((a, b) => a + b, 0);
	for (let k = 0; k < pool.length; k++) if ((r -= weights[k]) < 0) return pool[k];
	return pool[pool.length - 1];
}

/** Heading (as walkerPose) of the horizontal direction from a to b. */
function headingOf(a: Vec3, b: Vec3): number {
	return Math.atan2(b[0] - a[0], b[2] - a[2]);
}

/** `n` + 1 points of the quadratic Bezier a → c → b. */
function bezier(a: Vec3, c: Vec3, b: Vec3, n = 24): Vec3[] {
	const out: Vec3[] = [];
	for (let k = 0; k <= n; k++) {
		const u = k / n;
		const p = (i: number): number =>
			(1 - u) * (1 - u) * a[i] + 2 * u * (1 - u) * c[i] + u * u * b[i];
		out.push([p(0), p(1), p(2)]);
	}
	return out;
}

/** A horizontal curve from a to b at height y, bowed sideways by `bend` of its length. */
function cruiseCurve(a: Vec3, b: Vec3, y: number, bend: number): Vec3[] {
	const dx = b[0] - a[0];
	const dz = b[2] - a[2];
	const c: Vec3 = [(a[0] + b[0]) / 2 - dz * bend, y, (a[2] + b[2]) / 2 + dx * bend];
	return bezier([a[0], y, a[2]], c, [b[0], y, b[2]]);
}

function cumulative(path: Vec3[]): number[] {
	const cum = [0];
	for (let k = 1; k < path.length; k++) cum.push(cum[k - 1] + dist(path[k - 1], path[k]));
	return cum;
}

/** The point `s` m along `path` (cumulative lengths `cum`), clamped to its ends. */
function pointAt(path: Vec3[], cum: number[], s: number): Vec3 {
	if (path.length === 1 || s <= 0) return [...path[0]] as Vec3;
	const len = cum[cum.length - 1];
	if (s >= len) return [...path[path.length - 1]] as Vec3;
	let k = 1;
	while (cum[k] < s) k++;
	const u = (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
	const a = path[k - 1];
	const b = path[k];
	return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

/** Angle b - a wrapped to (−π, π]. */
function angleDiff(b: number, a: number): number {
	return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

/**
 * An entry or exit point DRONE_FAR m from `centre` at height y: of DRONE_BEARING_TRIES random bearings, the
 * one the camera doesn't see with the lowest sky (skyMaxAlong) on the straight line to `centre`, so the
 * cruise can stay low (over the open avenue, not the rooftops) where the camera sees it; if every one is seen,
 * the lowest of those.
 */
export function farPoint(
	centre: Vec3,
	y: number,
	rand: () => number,
	seen: (p: Vec3) => boolean,
	sky?: DroneSky
): Vec3 {
	let best: Vec3 = centre;
	let bestScore = Infinity;
	for (let k = 0; k < DRONE_BEARING_TRIES; k++) {
		const a = rand() * 2 * Math.PI;
		const far = DRONE_FAR[0] + rand() * (DRONE_FAR[1] - DRONE_FAR[0]);
		const p: Vec3 = [centre[0] + far * Math.sin(a), y, centre[2] + far * Math.cos(a)];
		const score = (seen(p) ? 1e6 : 0) + Math.max(0, skyMaxAlong(sky, [p, centre]));
		if (score < bestScore) {
			best = p;
			bestScore = score;
		}
	}
	return best;
}

/**
 * Whether the straight glide from `q` down to `hover` stays DRONE_GLIDE_CLEAR above the sky grid (within
 * DRONE_RADIUS), except its last DRONE_GLIDE_FREE m over the drop spot (whose column the export checked).
 */
export function glideClear(sky: DroneSky | undefined, q: Vec3, hover: Vec3): boolean {
	if (!sky) return true;
	const run = Math.hypot(hover[0] - q[0], hover[2] - q[2]);
	const n = Math.max(1, Math.ceil(run / (2 * DRONE_RADIUS)));
	for (let k = 0; k <= n; k++) {
		const u = k / n;
		if (run * (1 - u) < DRONE_GLIDE_FREE) break;
		const p: Vec3 = [
			q[0] + (hover[0] - q[0]) * u,
			q[1] + (hover[1] - q[1]) * u,
			q[2] + (hover[2] - q[2]) * u
		];
		if (skyMaxAlong(sky, [p]) + DRONE_GLIDE_CLEAR > p[1]) return false;
	}
	return true;
}

/**
 * Where a glide in to `hover` starts, at cruise height `alt`: DRONE_GLIDE_RATIO times the height to lose out,
 * on the first of DRONE_GLIDE_TRIES bearings (evenly round from a random one) whose glide is clear
 * (glideClear) and seen half way down, else the first clear one; null if none is.
 */
export function pickGlide(
	hover: Vec3,
	alt: number,
	sky: DroneSky | undefined,
	rand: () => number,
	seen: (p: Vec3) => boolean
): Vec3 | null {
	const run = DRONE_GLIDE_RATIO * (alt - hover[1]);
	const a0 = rand() * 2 * Math.PI;
	if (run <= DRONE_GLIDE_FREE) return null;
	let fallback: Vec3 | null = null;
	for (let k = 0; k < DRONE_GLIDE_TRIES; k++) {
		const a = a0 + (2 * Math.PI * k) / DRONE_GLIDE_TRIES;
		const q: Vec3 = [hover[0] + run * Math.sin(a), alt, hover[2] + run * Math.cos(a)];
		if (!glideClear(sky, q, hover)) continue;
		const mid: Vec3 = [(q[0] + hover[0]) / 2, (q[1] + hover[1]) / 2, (q[2] + hover[2]) / 2];
		if (seen(mid)) return q;
		fallback ??= q;
	}
	return fallback;
}

/** `yaw` turned by a multiple of a quarter turn to lie nearest `ref`: a square parcel looks the same. */
export function squareYawNear(yaw: number, ref: number): number {
	return yaw + Math.round(angleDiff(ref, yaw) / (Math.PI / 2)) * (Math.PI / 2);
}

/**
 * A delivery setting off at `start` (or, with `plan.pickup`, a pickup: the
 * same flight to the parcel's spot, in its livery, carrying nothing in; then
 * the hover turning square to the parcel, the empty line lowered to it, a
 * hook, the parcel winched up to DRONE_TETHER and carried out): a drop spot
 * (pickSpot, never a `taken` one), then either a
 * take-off from an unseen spot DRONE_TAKEOFF_MIN away (DRONE_TAKEOFF_CHANCE)
 * or an unseen entry point DRONE_FAR out; a cruise curve at a height
 * clearing the sky grid along both legs by DRONE_SKY_CLEAR (and the drop by
 * DRONE_CRUISE_AGL / DRONE_ROOF_AGL) running on, without a stop, down a glide
 * to DRONE_HOVER_H over the drop (pickGlide; the camera sees it if it can), or,
 * if no glide is clear, to above the drop, a stop and the descent; the parcel winched down to the spot and left there, the empty
 * line winched up, the climb (turning to the way out) and a cruise curve to an
 * unseen exit point.
 */
export function planTrip(plan: TripPlan): DroneTrip {
	const { spots, sky, rand, busy } = plan;
	const seen = plan.seen ?? (() => false);
	const range = (r: [number, number]): number => r[0] + rand() * (r[1] - r[0]);
	const pickup = plan.pickup;
	const drop = pickup ? pickup.spot : pickSpot(spots, plan.frame, rand, busy, plan.eye, plan.taken);
	if (drop < 0) throw new Error('drones: every drop spot is taken');
	const d = spots[drop].pos;
	const roof = spots[drop].kind === 'roof';
	const agl = range(roof ? DRONE_ROOF_AGL : DRONE_CRUISE_AGL);
	const speed = range(DRONE_SPEED);
	let livery = pickup?.livery ?? Math.floor(rand() * DRONE_LIVERIES.length);
	if (!pickup && livery === plan.lastLivery) livery = (livery + 1) % DRONE_LIVERIES.length;

	let takeoff = -1;
	if (rand() < DRONE_TAKEOFF_CHANCE) {
		const pool = spots
			.map((_, k) => k)
			.filter(
				(k) =>
					k !== drop &&
					!busy.has(k) &&
					!plan.taken?.has(k) &&
					!spotInView(spots[k], plan.frame) &&
					Math.hypot(spots[k].pos[0] - d[0], spots[k].pos[2] - d[2]) >= DRONE_TAKEOFF_MIN
			);
		if (pool.length) takeoff = pool[Math.floor(rand() * pool.length)];
	}
	const guess = d[1] + agl;
	const from = takeoff >= 0 ? spots[takeoff].pos : farPoint(d, guess, rand, seen, sky);
	const to = farPoint(d, guess, rand, seen, sky);
	const bendIn = (rand() * 2 - 1) * DRONE_BEND;
	const bendOut = (rand() * 2 - 1) * DRONE_BEND;
	const hover: Vec3 = [d[0], d[1] + DRONE_HOVER_H, d[2]];
	const clearAlt = (pts: Vec3[]): number => skyMaxAlong(sky, pts) + DRONE_SKY_CLEAR;
	let alt = Math.max(guess, clearAlt([from, d]), clearAlt(cruiseCurve(d, to, 0, bendOut)));
	if (takeoff >= 0) alt = Math.max(alt, from[1] + DRONE_ROOF_AGL[0]);
	// A glide in if one clears the sky (a seen one first): the cruise curve ends along it, so the drone
	// flies on down it without stopping; else the curve ends over the drop and the drone descends straight.
	let inbound: Vec3[];
	const glide = pickGlide(hover, alt, sky, rand, seen);
	if (glide) {
		const q = glide;
		const ux = (d[0] - q[0]) / Math.hypot(d[0] - q[0], d[2] - q[2]);
		const uz = (d[2] - q[2]) / Math.hypot(d[0] - q[0], d[2] - q[2]);
		const k = Math.hypot(q[0] - from[0], q[2] - from[2]) / 2;
		const curve = (y: number): Vec3[] =>
			bezier([from[0], y, from[2]], [q[0] - ux * k, y, q[2] - uz * k], [q[0], y, q[2]]);
		// Higher only steepens the glide, which keeps it clear.
		alt = Math.max(alt, clearAlt(curve(0)));
		inbound = [...curve(alt), hover];
	} else {
		alt = Math.max(alt, clearAlt(cruiseCurve(from, d, 0, bendIn)));
		inbound = cruiseCurve(from, d, alt, bendIn);
	}
	const outbound = cruiseCurve(d, to, alt, bendOut);

	const segments: Segment[] = [];
	let t = 0;
	const add = (
		path: Vec3[],
		o: Partial<Segment> & { dur?: number; speed?: number; accel?: number }
	): Segment => {
		const cum = cumulative(path);
		const len = cum[cum.length - 1];
		const speedK = o.speed ?? 1;
		const accelK = o.accel ?? 1;
		const dur = path.length > 1 ? moveDuration(len, speedK, accelK) : (o.dur ?? 0);
		const yaw0 = o.yaw0 ?? 0;
		const seg: Segment = {
			t0: t,
			dur,
			path,
			cum,
			len,
			speed: speedK,
			accel: accelK,
			follow: o.follow ?? false,
			yaw0,
			yaw1: o.yaw1 ?? yaw0,
			tether0: o.tether0 ?? DRONE_TETHER,
			tether1: o.tether1 ?? o.tether0 ?? DRONE_TETHER,
			dropped: o.dropped ?? false,
			wobble: o.wobble ?? true,
			pirouette: o.pirouette ?? false
		};
		segments.push(seg);
		t += dur;
		return seg;
	};

	const phase = rand() * 2 * Math.PI;
	const yawIn = headingOf(inbound[0], inbound[1]);
	const yawArrive = headingOf(inbound[inbound.length - 2], inbound[inbound.length - 1]);
	const low = DRONE_HOVER_H - DRONE_BELLY - DRONE_PARCEL_H;
	const yawLeave = headingOf(outbound[0], outbound[1]);
	// A pickup flies in with no line out and the parcel on its spot; it hovers square to the parcel.
	const fly = pickup ? { tether0: 0, dropped: true } : {};
	const yawPark = pickup ? squareYawNear(pickup.yaw, yawArrive) : yawArrive;
	if (takeoff >= 0) {
		const ground: Vec3 = [from[0], from[1] + DRONE_SKID_H, from[2]];
		add([ground], { dur: DRONE_SPINUP_S, yaw0: yawIn, ...fly, tether0: 0, wobble: false });
		add([ground, inbound[0]], {
			speed: DRONE_CLIMB_SPEED,
			accel: DRONE_VERTICAL_ACCEL,
			yaw0: yawIn,
			...fly,
			tether0: 0,
			tether1: pickup ? 0 : DRONE_TETHER
		});
	}
	add(inbound, { speed, accel: DRONE_ACCEL, follow: true, ...fly });
	if (!glide) {
		const top = inbound[inbound.length - 1];
		add([top], { dur: DRONE_STOP_S, yaw0: yawArrive, ...fly });
		add([top, hover], {
			speed: DRONE_DESCENT_SPEED,
			accel: DRONE_VERTICAL_ACCEL,
			yaw0: yawArrive,
			...fly
		});
	}
	add([hover], { dur: DRONE_SETTLE_S, yaw0: yawArrive, yaw1: yawPark, ...fly });
	let release = 0;
	if (pickup) {
		add([hover], {
			dur: low / DRONE_WINCH_SPEED,
			yaw0: yawPark,
			tether0: 0,
			tether1: low,
			dropped: true
		});
		add([hover], { dur: DRONE_RELEASE_S, yaw0: yawPark, tether0: low, dropped: true });
		add([hover], {
			dur: (low - DRONE_TETHER) / DRONE_WINCH_SPEED,
			yaw0: yawPark,
			tether0: low,
			tether1: DRONE_TETHER
		});
		add([hover, outbound[0]], {
			speed: DRONE_CLIMB_SPEED,
			accel: DRONE_VERTICAL_ACCEL,
			yaw0: yawPark,
			yaw1: yawLeave
		});
		add(outbound, { speed, accel: DRONE_ACCEL, follow: true });
	} else {
		const winch = (low - DRONE_TETHER) / DRONE_WINCH_SPEED;
		add([hover], { dur: winch, yaw0: yawArrive, tether0: DRONE_TETHER, tether1: low });
		release = add([hover], {
			dur: DRONE_RELEASE_S,
			yaw0: yawArrive,
			tether0: low,
			dropped: true
		}).t0;
		add([hover], {
			dur: low / DRONE_WINCH_SPEED,
			yaw0: yawArrive,
			tether0: low,
			tether1: 0,
			dropped: true
		});
		add([hover, outbound[0]], {
			speed: DRONE_CLIMB_SPEED,
			accel: DRONE_VERTICAL_ACCEL,
			yaw0: yawArrive,
			yaw1: yawLeave,
			tether0: 0,
			dropped: true,
			pirouette: phase < DRONE_PIROUETTE * 2 * Math.PI
		});
		add(outbound, { speed, accel: DRONE_ACCEL, follow: true, tether0: 0, dropped: true });
	}

	return {
		kind: pickup ? 'pickup' : 'delivery',
		start: plan.start,
		end: plan.start + t,
		drop,
		takeoff,
		livery,
		ready: pickup ? Infinity : plan.start + release + range(DRONE_PICKUP_WAIT),
		alt,
		dropYaw: pickup ? pickup.yaw : yawArrive,
		phase,
		segments
	};
}

/** The segment holding trip time `u` (clamped to the trip). */
function segmentAt(trip: DroneTrip, u: number): Segment {
	const segs = trip.segments;
	let k = 0;
	while (k < segs.length - 1 && u >= segs[k].t0 + segs[k].dur) k++;
	return segs[k];
}

/** Where the trip's path puts the drone at scene time t (no wobble), and how far along its segment. */
function basePosition(trip: DroneTrip, t: number): { seg: Segment; p: Vec3; s: number; f: number } {
	const u = THREE.MathUtils.clamp(t - trip.start, 0, trip.end - trip.start);
	const seg = segmentAt(trip, u);
	const v = u - seg.t0;
	if (seg.path.length === 1)
		return { seg, p: [...seg.path[0]] as Vec3, s: 0, f: seg.dur > 0 ? v / seg.dur : 1 };
	const s = easedDistance(v, seg.len, seg.speed, seg.accel);
	return { seg, p: pointAt(seg.path, seg.cum, s), s, f: seg.len > 0 ? s / seg.len : 1 };
}

/** Seconds since the drone came to its hover and since it let go of (or took) its parcel; -1 before, or long after. */
function afterEvents(trip: DroneTrip, t: number): { stop: number; load: number; yaw: number } {
	const u = t - trip.start;
	const out = { stop: -1, load: -1, yaw: 0 };
	const segs = trip.segments;
	for (let k = 1; k < segs.length; k++) {
		const v = u - segs[k].t0;
		if (v < 0) break;
		if (v > 4) continue;
		if (segs[k - 1].follow && !segs[k].follow) {
			out.stop = v;
			out.yaw = segs[k].yaw0;
		}
		if (segs[k - 1].dropped !== segs[k].dropped) out.load = v;
	}
	return out;
}

/**
 * The drone at scene time t (clamped to the trip): position (with a small
 * wobble in the air), heading (along a cruise curve, else turned over the
 * segment), the lean from its acceleration (a central difference over
 * TILT_DT, capped at DRONE_TILT_MAX, plus a wobble), the line length and the
 * parcel: hanging below the belly, never below the drop spot, or on it.
 */
export function tripPose(trip: DroneTrip, t: number, spots: DroneSpot[]): DronePose {
	const { seg, p, s, f } = basePosition(trip, t);
	let heading: number;
	if (seg.follow) {
		const a = pointAt(seg.path, seg.cum, Math.max(0, s - 2));
		const b = pointAt(seg.path, seg.cum, Math.min(seg.len, s + 2));
		heading = headingOf(a, b);
	} else {
		heading = seg.yaw0 + angleDiff(seg.yaw1, seg.yaw0) * THREE.MathUtils.smoothstep(f, 0, 1);
	}
	const prev = basePosition(trip, t - TILT_DT).p;
	const next = basePosition(trip, t + TILT_DT).p;
	const h2 = TILT_DT * TILT_DT * GRAVITY;
	let tx = ((prev[0] + next[0] - 2 * p[0]) / h2) * DRONE_TILT_GAIN;
	let tz = ((prev[2] + next[2] - 2 * p[2]) / h2) * DRONE_TILT_GAIN;
	const cap = Math.tan(DRONE_TILT_MAX);
	const mag = Math.hypot(tx, tz);
	if (mag > cap) {
		tx *= cap / mag;
		tz *= cap / mag;
	}
	if (seg.wobble) {
		const w = t + trip.phase;
		p[0] += DRONE_WOBBLE_M * Math.sin(1.3 * w);
		p[1] += 0.5 * DRONE_WOBBLE_M * Math.sin(0.9 * w + 1);
		p[2] += DRONE_WOBBLE_M * Math.sin(1.1 * w + 2);
		tx += DRONE_WOBBLE_TILT * Math.sin(1.7 * w + 0.5);
		tz += DRONE_WOBBLE_TILT * Math.sin(1.5 * w + 1.5);
	}
	const since = afterEvents(trip, t);
	if (since.stop >= 0) {
		// Rocking to a stop: on past the hover and back, nose up first.
		const k = Math.exp(-DRONE_SETTLE_DECAY * since.stop) * Math.sin(DRONE_SETTLE_RATE * since.stop);
		const [dx, dz] = [Math.sin(since.yaw), Math.cos(since.yaw)];
		p[0] += dx * DRONE_SETTLE_M * k;
		p[2] += dz * DRONE_SETTLE_M * k;
		tx -= dx * DRONE_SETTLE_TILT * k;
		tz -= dz * DRONE_SETTLE_TILT * k;
	}
	if (since.load >= 0)
		p[1] +=
			(trip.kind === 'pickup' ? -1 : 1) *
			DRONE_KICK_M *
			Math.exp(-DRONE_SETTLE_DECAY * since.load) *
			Math.sin(DRONE_SETTLE_RATE * since.load);
	if (seg.pirouette) heading += 2 * Math.PI * THREE.MathUtils.smoothstep(f, 0.1, 0.9);
	const tether = seg.tether0 + (seg.tether1 - seg.tether0) * f;
	const d = spots[trip.drop].pos;
	const rest = d[1] + DRONE_PARCEL_H / 2;
	let parcel: Vec3 = [p[0], p[1] - DRONE_BELLY - tether - DRONE_PARCEL_H / 2, p[2]];
	const over = Math.hypot(p[0] - d[0], p[2] - d[2]) < 1;
	if (tether > 0) {
		// The parcel trails the drone's own acceleration of a moment ago, and swings a little.
		const u = t - DRONE_SWING_LAG_S;
		const [a, b, c] = [u - TILT_DT, u, u + TILT_DT].map((q) => basePosition(trip, q).p);
		const w = 2.6 * t + trip.phase;
		const calm = over ? THREE.MathUtils.clamp((parcel[1] - rest) / DRONE_SWING_CALM_M, 0, 1) : 1;
		const reach = (tether + DRONE_PARCEL_H / 2) * calm;
		const swing = (k: 0 | 2, wave: number): number =>
			THREE.MathUtils.clamp((2 * b[k] - a[k] - c[k]) / h2, -0.6, 0.6) + DRONE_SWING * wave;
		parcel[0] += swing(0, Math.sin(w)) * reach;
		parcel[2] += swing(2, Math.cos(0.83 * w)) * reach;
	}
	// Over the drop spot the parcel never sinks into it (the hover wobbles).
	if (over) parcel[1] = Math.max(parcel[1], rest);
	if (seg.dropped) parcel = [d[0], rest, d[2]];
	return { position: p, heading, tilt: [tx, tz], tether, parcel, dropped: seg.dropped };
}

/** The clock the rotors turn by: scene time, but winding up from still during a take-off's spin-up. */
export function rotorTime(trip: DroneTrip, t: number): number {
	const first = trip.segments[0];
	const u = t - trip.start;
	if (trip.takeoff < 0 || !first || u >= first.dur) return t;
	const f = Math.max(0, u) / first.dur;
	return trip.start + first.dur * (1 - (1 - f ** 3) / 3);
}

/** One drone's current trip, for tests and debugging. */
export type DroneState = {
	visible: boolean;
	kind: DroneTrip['kind'];
	drop: number;
	takeoff: number;
	livery: number;
	position: Vec3;
	/** The parcel is on the drop spot: delivered, or not yet picked up. */
	dropped: boolean;
};

/**
 * update(t, frame, eye, seen) flies every drone to time t (s), planning new
 * trips at camera frame `frame` (drop spots and waiting parcels in view, the
 * near ones from the camera's world position `eye` more) with entry and exit
 * points `seen(p)` says the camera doesn't see. waiting() lists the parcels
 * lying on their spots for a pickup (not those under a drone's own trip).
 */
export type Drones = {
	object: THREE.Group;
	update(t: number, frame: number, eye?: Vec3, seen?: (p: Vec3) => boolean): void;
	state(): DroneState[];
	waiting(): WaitingParcel[];
	/** Keep this share of the drones (0 to 1): the others finish their trips and stay away. */
	thin(share: number): void;
	setNight(level: number): void;
	dispose(): void;
};

/** Motor centres (m, nose +Z): an X frame, DRONE_ARM out on the diagonals. */
const DRONE_ARM = 0.5;
const MOTORS: Vec3[] = [
	[DRONE_ARM, 0.05, DRONE_ARM],
	[-DRONE_ARM, 0.05, DRONE_ARM],
	[-DRONE_ARM, 0.05, -DRONE_ARM],
	[DRONE_ARM, 0.05, -DRONE_ARM]
];
const ROTOR_R = 0.34;
const ROTOR_Y = 0.12;
/** Nav lights: red on the port (left, +X) front motor, green on the starboard one, white strobe on the tail. */
const LIGHTS: { at: Vec3; colour: [number, number, number] }[] = [
	{ at: [DRONE_ARM + 0.08, 0.05, DRONE_ARM + 0.08], colour: [9, 0.3, 0.2] },
	{ at: [-DRONE_ARM - 0.08, 0.05, DRONE_ARM + 0.08], colour: [0.3, 5, 0.8] },
	{ at: [0, 0.2, -0.5], colour: [7, 7, 7] },
	// the eye under the nose
	{ at: [0, -0.07, 0.43], colour: [0.8, 3.2, 4.2] }
];
const LINE_W = 0.025;
/** The weighted hook at the line's end: size (m) and colour. */
const HOOK_W = 0.15;
const HOOK_COLOUR = 0xe8903a;
/** Rotor tip band width (m), and the ducts' radius round the rotors (m). */
const ROTOR_GUARD_W = 0.025;
const DUCT_R = 0.365;

/** A box part with a flat vertex colour (1: the livery texture's colour as is) and its livery piece. */
function part(
	w: number,
	h: number,
	l: number,
	at: Vec3,
	which: Piece,
	geometry?: THREE.BufferGeometry
): THREE.BufferGeometry {
	const source = geometry ?? new THREE.BoxGeometry(w, h, l);
	const g = source.index ? source.toNonIndexed() : source;
	g.translate(at[0], at[1], at[2]);
	const n = g.getAttribute('position').count;
	g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(1), 3));
	g.setAttribute(
		'liveryPiece',
		new THREE.Float32BufferAttribute(new Array(n).fill(piece(which)), 1)
	);
	g.deleteAttribute('uv');
	return g;
}

/** Hull stations nose to tail: [z, half width, top, bottom], a flat, broad-shouldered manta. */
const HULL: [number, number, number, number][] = [
	[0.47, 0.03, 0.0, -0.03],
	[0.4, 0.13, 0.05, -0.06],
	[0.26, 0.22, 0.1, -DRONE_BELLY],
	[0.06, 0.26, 0.13, -DRONE_BELLY],
	[-0.16, 0.23, 0.12, -DRONE_BELLY],
	[-0.34, 0.14, 0.08, -0.05],
	[-0.5, 0.04, 0.05, 0.0]
];
/** Corners round a hull station: [across, up (of the top) or down (of the bottom)]. */
const HULL_RING: [number, number][] = [
	[0.34, 1],
	[0.8, 0.72],
	[1, 0.12],
	[1, -0.2],
	[0.68, -1],
	[-0.68, -1],
	[-1, -0.2],
	[-1, 0.12],
	[-0.8, 0.72],
	[-0.34, 1]
];

/** The hull between ring corners `from`..`to` (faces along the body), as one livery piece; its ends capped if whole. */
function hullStrip(corners: number[], which: Piece, lift = 0): THREE.BufferGeometry {
	const at = (st: (typeof HULL)[number], c: number): Vec3 => {
		const [x, y] = HULL_RING[c % HULL_RING.length];
		return [x * st[1], (y > 0 ? y * st[2] : -y * st[3]) + lift, st[0]];
	};
	const pos: number[] = [];
	for (let k = 0; k + 1 < HULL.length; k++)
		for (const c of corners) {
			const [a, b, d, e] = [
				at(HULL[k], c),
				at(HULL[k + 1], c),
				at(HULL[k + 1], c + 1),
				at(HULL[k], c + 1)
			];
			pos.push(...a, ...d, ...b, ...a, ...e, ...d);
		}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute(
		'uv',
		new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2)
	);
	g.computeVertexNormals();
	return part(0, 0, 0, [0, 0, 0], which, g);
}

/** A tapering bar from a to b, `r0` and `r1` thick, flattened to `flat` of its width. */
function spar(a: Vec3, b: Vec3, r0: number, r1: number, which: Piece, flat = 0.6) {
	const from = new THREE.Vector3(...a);
	const to = new THREE.Vector3(...b);
	const dir = to.clone().sub(from);
	const g = new THREE.CylinderGeometry(r1, r0, dir.length(), 5, 1).scale(1, 1, flat);
	const y = dir.normalize();
	const x = new THREE.Vector3(0, 1, 0).cross(y);
	if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
	x.normalize();
	const m = new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y));
	g.applyMatrix4(m.setPosition(from.add(to).multiplyScalar(0.5)));
	return part(0, 0, 0, [0, 0, 0], which, g);
}

/** A thin bar from (x0, z0) to (x1, z1) at height y (a chevron arm): `w` wide, `h` high. */
function bar(x0: number, z0: number, x1: number, z1: number, y: number, w: number, h: number) {
	const g = new THREE.BoxGeometry(w, h, Math.hypot(x1 - x0, z1 - z0) + w);
	g.rotateY(Math.atan2(x1 - x0, z1 - z0));
	g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
	return g;
}

/**
 * One courier drone, nose +Z, origin at the hull centre, soles of the skids DRONE_SKID_H below: a manta of a
 * hull with a raised back and a tail fin, swept arms to four ducted rotors, a winch and an eye under the
 * belly, sprung skids. Every vertex carries its livery piece (LIVERY_PIECES).
 */
export function droneGeometry(): THREE.BufferGeometry {
	const low = -DRONE_BELLY - 0.006;
	const parts: THREE.BufferGeometry[] = [
		hullStrip([9, 0, 1, 7, 8], 'hull'),
		hullStrip([2, 3, 4, 5, 6], 'trim'),
		// the back: a long blister, and the fin the company paints
		part(
			0,
			0,
			0,
			[0, 0.12, -0.05],
			'spine',
			new THREE.SphereGeometry(1, 8, 4, 0, 2 * Math.PI, 0, Math.PI / 2).scale(0.1, 0.075, 0.27)
		),
		part(0, 0, 0, [0, 0, 0], 'spine', fin()),
		// the marks under the belly and on the nose
		part(0.09, 0.012, 0.3, [0, low, -0.06], 'bellyStripe'),
		part(0, 0, 0, [0, 0, 0], 'noseChevron', bar(0.12, 0.17, 0, 0.29, 0.112, 0.05, 0.02)),
		part(0, 0, 0, [0, 0, 0], 'noseChevron', bar(-0.12, 0.17, 0, 0.29, 0.112, 0.05, 0.02)),
		part(0, 0, 0, [0, 0, 0], 'bellyChevron', bar(0.13, 0.1, 0, 0.22, low, 0.05, 0.012)),
		part(0, 0, 0, [0, 0, 0], 'bellyChevron', bar(-0.13, 0.1, 0, 0.22, low, 0.05, 0.012)),
		// the eye in its cradle, and the winch drum beside the line
		part(0, 0, 0, [0, -0.07, 0.36], 'dark', new THREE.SphereGeometry(0.07, 7, 5)),
		part(
			0,
			0,
			0,
			[0, -DRONE_BELLY - 0.02, -0.02],
			'dark',
			new THREE.CylinderGeometry(0.04, 0.04, 0.16, 7).rotateZ(Math.PI / 2)
		)
	];
	for (const m of MOTORS) {
		const [sx, sz] = [Math.sign(m[0]), Math.sign(m[2])];
		// swept arm, motor pod with its cap, the duct and the vanes that hold it
		parts.push(
			spar([sx * 0.16, 0.04, sz * 0.13], [sx * 0.36, 0.075, sz * 0.31], 0.075, 0.05, 'trim'),
			spar([sx * 0.36, 0.075, sz * 0.31], [m[0], m[1], m[2]], 0.05, 0.04, 'trim'),
			part(0, 0, 0, [m[0], m[1], m[2]], 'dark', new THREE.CylinderGeometry(0.055, 0.035, 0.13, 7)),
			part(0, 0, 0, [m[0], ROTOR_Y + 0.025, m[2]], 'caps', new THREE.ConeGeometry(0.055, 0.06, 7)),
			part(
				0,
				0,
				0,
				[m[0], ROTOR_Y - 0.01, m[2]],
				'caps',
				new THREE.TorusGeometry(DUCT_R, 0.024, 4, 16).rotateX(Math.PI / 2).scale(1, 1.9, 1)
			)
		);
		for (const a of [0.25, 0.92, 1.58]) {
			const t = Math.atan2(sx, sz) + a * Math.PI;
			parts.push(
				spar(
					[m[0], 0.05, m[2]],
					[m[0] + Math.sin(t) * DUCT_R, 0.085, m[2] + Math.cos(t) * DUCT_R],
					0.013,
					0.01,
					'dark',
					1
				)
			);
		}
	}
	for (const s of [-1, 1]) {
		const y = -DRONE_SKID_H + 0.02;
		parts.push(part(0.035, 0.04, 0.5, [s * 0.27, y, 0], 'dark'));
		parts.push(spar([s * 0.27, y, 0.25], [s * 0.27, y + 0.07, 0.34], 0.022, 0.012, 'dark', 1));
		for (const z of [-0.16, 0.16])
			parts.push(spar([s * 0.15, -0.05, z * 0.8], [s * 0.27, y, z], 0.026, 0.017, 'dark', 1));
	}
	const merged = mergeGeometries(parts);
	for (const p of parts) p.dispose();
	if (!merged) throw new Error('drones: could not merge the drone parts');
	return merged;
}

/** The tail fin: a swept blade, 2 cm thick. */
function fin(): THREE.BufferGeometry {
	const shape = new THREE.Shape([
		new THREE.Vector2(0.2, 0.1),
		new THREE.Vector2(0.48, 0.05),
		new THREE.Vector2(0.56, 0.24),
		new THREE.Vector2(0.45, 0.25)
	]);
	const g = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false });
	return g.translate(0, 0, -0.01).rotateY(Math.PI / 2);
}

/**
 * A rotor's blur: a translucent disc darker at the rim, three blades each trailing a fading smear, and a band
 * at the tips (RGBA vertex colours; the band's white takes the instance colour, the livery's caps).
 */
export function rotorGeometry(): THREE.BufferGeometry {
	const disc = new THREE.CircleGeometry(ROTOR_R, 10).toNonIndexed();
	// Each blade: a solid leading edge, then its smear over the next SMEAR radians.
	const smear = 0.75;
	const blades = [0, 1, 2].map((k) => {
		const a = (k * 2 * Math.PI) / 3;
		return new THREE.RingGeometry(0.05, ROTOR_R - ROTOR_GUARD_W, 3, 1, a, smear)
			.toNonIndexed()
			.translate(0, 0, 0.003);
	});
	const ring = new THREE.RingGeometry(ROTOR_R - ROTOR_GUARD_W, ROTOR_R, 10, 1).toNonIndexed();
	ring.translate(0, 0, 0.006);
	const rgba = (g: THREE.BufferGeometry, f: (x: number, y: number) => number[]): void => {
		const pos = g.getAttribute('position');
		const c: number[] = [];
		for (let k = 0; k < pos.count; k++) c.push(...f(pos.getX(k), pos.getY(k)));
		g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
		g.deleteAttribute('uv');
	};
	rgba(disc, (x, y) => (Math.hypot(x, y) < 1e-6 ? [0.2, 0.2, 0.2, 0.12] : [0.1, 0.1, 0.1, 0.4]));
	blades.forEach((g, k) =>
		rgba(g, (x, y) => {
			const a = Math.atan2(y, x) - (k * 2 * Math.PI) / 3;
			const past = (a - 2 * Math.PI * Math.floor((a + 0.01) / (2 * Math.PI))) / smear;
			return [0.05, 0.05, 0.06, 0.8 * (1 - THREE.MathUtils.clamp(past, 0, 1)) ** 2];
		})
	);
	rgba(ring, () => [1, 1, 1, 0.92]);
	const merged = mergeGeometries([disc, ...blades, ring]);
	disc.dispose();
	for (const g of blades) g.dispose();
	ring.dispose();
	if (!merged) throw new Error('drones: could not merge the rotor');
	merged.rotateX(-Math.PI / 2);
	return merged;
}

/** The work light's beam: an open cone from its tip at the origin down to y = -1, radius 1, fading out below, and its pool on the ground. */
export function beamGeometry(): THREE.BufferGeometry {
	const g = new THREE.CylinderGeometry(0.06, 1, 1, 14, 3, true).translate(0, -0.5, 0);
	const pos = g.getAttribute('position');
	const c: number[] = [];
	for (let k = 0; k < pos.count; k++) {
		const v = (1 + pos.getY(k)) ** 1.3;
		c.push(v, v, v);
	}
	g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
	// The pool: bright in the middle, nothing at the rim, just clear of the paving.
	const pool = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2).translate(0, -0.985, 0);
	const rim = pool.getAttribute('position');
	const p: number[] = [];
	for (let k = 0; k < rim.count; k++) {
		const v = 3 * Math.max(0, 1 - Math.hypot(rim.getX(k), rim.getZ(k)));
		p.push(v, v, v);
	}
	pool.setAttribute('color', new THREE.Float32BufferAttribute(p, 3));
	const both = mergeGeometries([g, pool]);
	both.deleteAttribute('uv');
	return both;
}

/** Fade the beam where its surface turns edge on, so the cone has no hard outline. */
function softenBeam(material: THREE.MeshBasicMaterial): void {
	material.onBeforeCompile = (shader) => {
		shader.vertexShader =
			'varying float vBeamFace;\n' +
			shader.vertexShader.replace(
				'#include <project_vertex>',
				`#include <project_vertex>
				vec3 beamN = normalize( normalMatrix * mat3( instanceMatrix ) * normal );
				vBeamFace = normal.y > 0.99 ? 1.0 : pow( abs( dot( beamN, normalize( mvPosition.xyz ) ) ), 1.6 );`
			);
		shader.fragmentShader =
			'varying float vBeamFace;\n' +
			shader.fragmentShader.replace(
				'#include <color_fragment>',
				'#include <color_fragment>\ndiffuseColor.rgb *= vBeamFace;'
			);
	};
}

/** The livery texture: a row a livery, a column a piece (LIVERY_PIECES), linear RGBA floats. */
export function liveryTexture(liveries: Livery[] = DRONE_LIVERIES): THREE.DataTexture {
	const w = LIVERY_PIECES.length;
	const data = new Float32Array(w * liveries.length * 4);
	const c = new THREE.Color();
	liveries.forEach((l, row) =>
		liveryColours(l).forEach((hex, col) => {
			c.setHex(hex);
			data.set([c.r, c.g, c.b, 1], (row * w + col) * 4);
		})
	);
	const tex = new THREE.DataTexture(data, w, liveries.length, THREE.RGBAFormat, THREE.FloatType);
	tex.magFilter = tex.minFilter = THREE.NearestFilter;
	tex.generateMipmaps = false;
	tex.needsUpdate = true;
	return tex;
}

/** The bodies' colours: each vertex's piece from the livery texture, on the instance's livery row. */
function liveryMaterial(map: THREE.DataTexture): THREE.MeshStandardMaterial {
	const m = new THREE.MeshStandardMaterial({
		vertexColors: true,
		flatShading: true,
		roughness: 0.55
	});
	m.onBeforeCompile = (shader) => {
		shader.uniforms.liveryMap = { value: map };
		shader.vertexShader = shader.vertexShader
			.replace(
				'#include <common>',
				'#include <common>\nuniform sampler2D liveryMap;\nattribute float livery;\nattribute float liveryPiece;'
			)
			.replace(
				'#include <color_vertex>',
				'#include <color_vertex>\n\tvColor.rgb = color * texelFetch( liveryMap, ivec2( int( liveryPiece + 0.5 ), int( livery + 0.5 ) ), 0 ).rgb;'
			);
	};
	m.customProgramCacheKey = () => 'droneLivery';
	return m;
}

/** Which part of a capsule a vertex belongs to (its `shell` attribute). */
const SHELL_BODY = 0;
const SHELL_BAND = 1;
const SHELL_DARK = 2;
const SHELL_LAMP = 3;

/**
 * A courier capsule, the city's returnable crate, in a unit box centred on the origin (the instances scale it):
 * a chamfered shell, a gasket band in the company's colour round the seam, corner bumpers, a carrying grip and
 * line eye on the lid, and a status lamp on each side. The same capsules go round and round; nothing is thrown away.
 */
export function capsuleGeometry(): THREE.BufferGeometry {
	const parts: THREE.BufferGeometry[] = [];
	const add = (g: THREE.BufferGeometry, which: number): void => {
		const flat = g.index ? g.toNonIndexed() : g;
		flat.deleteAttribute('uv');
		flat.computeVertexNormals();
		const n = flat.getAttribute('position').count;
		flat.setAttribute('shell', new THREE.Float32BufferAttribute(new Array(n).fill(which), 1));
		parts.push(flat);
	};
	/** An eight-sided slab: half width at the bottom and top, its corners cut by `cut`. */
	const slab = (
		w0: number,
		w1: number,
		y0: number,
		y1: number,
		cut: number,
		which: number
	): void => {
		const ring = (w: number): [number, number][] => {
			const c = w - cut;
			return [
				[w, -c],
				[w, c],
				[c, w],
				[-c, w],
				[-w, c],
				[-w, -c],
				[-c, -w],
				[c, -w]
			];
		};
		const [a, b] = [ring(w0), ring(w1)];
		const pos: number[] = [];
		for (let k = 0; k < 8; k++) {
			const q = (k + 1) % 8;
			const v = (p: [number, number], y: number): Vec3 => [p[0], y, p[1]];
			pos.push(...v(a[k], y0), ...v(b[k], y1), ...v(b[q], y1));
			pos.push(...v(a[k], y0), ...v(b[q], y1), ...v(a[q], y0));
			pos.push(0, y1, 0, ...v(b[q], y1), ...v(b[k], y1));
			pos.push(0, y0, 0, ...v(a[k], y0), ...v(a[q], y0));
		}
		const g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
		add(g, which);
	};
	const box = (w: number, h: number, l: number, at: Vec3, which: number): void =>
		add(new THREE.BoxGeometry(w, h, l).translate(...at), which);
	slab(0.4, 0.47, -0.5, -0.4, 0.13, SHELL_DARK);
	slab(0.47, 0.47, -0.4, 0.02, 0.13, SHELL_BODY);
	slab(0.485, 0.485, 0.02, 0.12, 0.13, SHELL_BAND);
	slab(0.47, 0.47, 0.12, 0.26, 0.13, SHELL_BODY);
	slab(0.47, 0.33, 0.26, 0.4, 0.13, SHELL_BODY);
	// the grip: two posts and a bar, the drone's hook takes the bar
	for (const x of [-0.18, 0.18]) box(0.06, 0.09, 0.09, [x, 0.425, 0], SHELL_DARK);
	box(0.42, 0.045, 0.1, [0, 0.4775, 0], SHELL_BAND);
	for (const [x, z] of [
		[1, 0],
		[-1, 0],
		[0, 1],
		[0, -1]
	]) {
		// each side: a recessed latch plate with its lamp above it
		box(x ? 0.03 : 0.3, 0.2, z ? 0.03 : 0.3, [x * 0.472, -0.17, z * 0.472], SHELL_DARK);
		box(x ? 0.03 : 0.17, 0.045, z ? 0.03 : 0.17, [x * 0.485, -0.12, z * 0.485], SHELL_LAMP);
	}
	const merged = mergeGeometries(parts);
	for (const p of parts) p.dispose();
	if (!merged) throw new Error('drones: could not merge the capsule');
	return merged;
}

/** The capsules' status lamp (linear rgb): by day a tint, at night it glows. */
const LAMP_COLOUR = 'vec3( 0.12, 0.85, 0.75 )';

/** The capsules' and lines' material: the instance colour, the per-instance `band` colour, the dark parts and the lamp. */
function parcelMaterial(night: THREE.IUniform<number>): THREE.MeshStandardMaterial {
	const m = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.1, flatShading: true });
	m.onBeforeCompile = (shader) => {
		shader.uniforms.capsuleNight = night;
		const vary = 'varying vec3 vBand;\nvarying float vShell;';
		shader.vertexShader = shader.vertexShader
			.replace(
				'#include <common>',
				`#include <common>\nattribute vec3 band;\nattribute float shell;\n${vary}`
			)
			.replace(
				'#include <begin_vertex>',
				'#include <begin_vertex>\n\tvBand = band;\n\tvShell = shell;'
			);
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>\nuniform float capsuleNight;\n${vary}`)
			.replace(
				'#include <color_fragment>',
				`#include <color_fragment>
	if ( vShell > 2.5 ) diffuseColor.rgb = ${LAMP_COLOUR};
	else if ( vShell > 1.5 ) diffuseColor.rgb = vec3( 0.035, 0.04, 0.05 );
	else if ( vShell > 0.5 ) diffuseColor.rgb = vBand;`
			)
			.replace(
				'#include <emissivemap_fragment>',
				`#include <emissivemap_fragment>
	if ( vShell > 2.5 ) totalEmissiveRadiance += ${LAMP_COLOUR} * ( 0.25 + 2.2 * capsuleNight );`
			);
	};
	m.customProgramCacheKey = () => 'droneCapsule';
	return m;
}

const _m = new THREE.Matrix4();
const _body = new THREE.Matrix4();
const _local = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qSpin = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0);
const _ONE = new THREE.Vector3(1, 1, 1);
const _ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _c = new THREE.Color();

/** A hidden spell of DRONE_IDLE_S from `start`: no spot, nothing drawn. */
function idleTrip(start: number): DroneTrip {
	return {
		kind: 'idle',
		start,
		end: start + DRONE_IDLE_S,
		drop: -1,
		takeoff: -1,
		livery: 0,
		ready: Infinity,
		alt: 0,
		dropYaw: 0,
		phase: 0,
		segments: []
	};
}

/** Seconds a pad takes to brighten or dim. */
const PAD_FADE_S = 1.5;

/** A small soft ring of light on the ground at every spot: one flat instanced mesh. light() says which are in use. */
function padMesh(spots: DroneSpot[]): {
	mesh: THREE.InstancedMesh;
	light(t: number, inUse: Set<number>): void;
	setNight(level: number): void;
} {
	const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
	const level = new THREE.InstancedBufferAttribute(new Float32Array(spots.length), 1);
	level.array.fill(DRONE_PAD_REST);
	level.setUsage(THREE.DynamicDrawUsage);
	geometry.setAttribute('padLevel', level);
	const uniforms = {
		colour: { value: new THREE.Color(DRONE_PAD_COLOUR) },
		night: { value: 0 }
	};
	const material = new THREE.ShaderMaterial({
		uniforms,
		vertexShader: /* glsl */ `
attribute float padLevel;
varying vec2 vPad;
varying float vLevel;
void main() {
	vPad = position.xz;
	vLevel = padLevel;
	gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4( position, 1.0 );
}`,
		fragmentShader: /* glsl */ `
uniform vec3 colour;
uniform float night;
varying vec2 vPad;
varying float vLevel;
void main() {
	float r = length( vPad );
	float w = max( fwidth( r ), 0.02 );
	float ring = 1.0 - smoothstep( 0.035, 0.035 + w, abs( r - 0.72 ) );
	float dot_ = 1.0 - smoothstep( 0.12, 0.12 + w, r );
	float soft = exp( - 9.0 * ( r - 0.72 ) * ( r - 0.72 ) ) * ( 1.0 - smoothstep( 0.8, 1.0, r ) );
	float a = max( max( ring, dot_ ) * 0.85, soft * 0.4 ) * vLevel;
	gl_FragColor = vec4( colour, a * ( 1.0 - 0.45 * night ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
		transparent: true,
		depthWrite: false,
		polygonOffset: true,
		polygonOffsetFactor: -2,
		polygonOffsetUnits: -2
	});
	const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
	mesh.name = 'DronePads';
	spots.forEach((s, k) => {
		_v.set(s.pos[0], s.pos[1] + 0.035, s.pos[2]);
		mesh.setMatrixAt(k, _m.compose(_v, _qSpin.identity(), _s.set(DRONE_PAD_R, 1, DRONE_PAD_R)));
	});
	let last = -Infinity;
	return {
		mesh,
		light(t, inUse) {
			const step = t > last && last > -Infinity ? (t - last) / PAD_FADE_S : 1;
			last = t;
			for (let k = 0; k < spots.length; k++) {
				const to = inUse.has(k) ? DRONE_PAD_BUSY : DRONE_PAD_REST;
				const now = level.getX(k);
				level.setX(k, now + THREE.MathUtils.clamp(to - now, -step, step));
			}
			level.needsUpdate = true;
		},
		setNight(amount) {
			uniforms.night.value = amount;
		}
	};
}

/**
 * DRONE_COUNT (or opts.count) drones over `spots`, cruising above `sky`, or
 * null without spots. Five InstancedMeshes: bodies (shadows when
 * opts.shadows; coloured from the livery texture by a per-instance livery
 * index), rotor discs (guards in the livery's caps colour), parcels and lines
 * (the drones' own, then DRONE_WAITING_MAX waiting on their spots; a
 * per-instance band colour; shadows too), nav lights (shown at night only).
 * Hidden instances are scaled to nothing.
 */
export function createDrones(
	spots: DroneSpot[] | undefined,
	sky: DroneSky | undefined,
	opts: { shadows: boolean; count?: number }
): Drones | null {
	if (!spots?.length) return null;
	const n = opts.count ?? DRONE_COUNT;
	const object = new THREE.Group();
	object.name = 'Drones';

	const liveryMap = liveryTexture();
	const bodyGeometry = droneGeometry();
	const bodyLivery = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
	bodyGeometry.setAttribute('livery', bodyLivery);
	const bodies = new THREE.InstancedMesh(bodyGeometry, liveryMaterial(liveryMap), n);
	const rotors = new THREE.InstancedMesh(
		rotorGeometry(),
		new THREE.MeshStandardMaterial({
			vertexColors: true,
			transparent: true,
			depthWrite: false,
			side: THREE.DoubleSide,
			roughness: 1
		}),
		4 * n
	);
	// Parcel k = 2i, its line 2i + 1, then the parcels waiting on their spots from 2n, then the lines' hooks: one unit capsule
	// scaled per instance (a line is one drawn out thin).
	const parcelGeometry = capsuleGeometry();
	const capsuleNight = { value: 0 };
	const band = new THREE.InstancedBufferAttribute(
		new Float32Array((3 * n + DRONE_WAITING_MAX) * 3),
		3
	);
	parcelGeometry.setAttribute('band', band);
	const parcels = new THREE.InstancedMesh(
		parcelGeometry,
		parcelMaterial(capsuleNight),
		3 * n + DRONE_WAITING_MAX
	);
	const lightMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });
	const lights = new THREE.InstancedMesh(
		new THREE.OctahedronGeometry(0.07, 0),
		lightMaterial,
		LIGHTS.length * n
	);
	// The work lights: additive cones, so they need no sorting.
	const beamMaterial = new THREE.MeshBasicMaterial({
		color: 0x000000,
		vertexColors: true,
		transparent: true,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		side: THREE.DoubleSide,
		fog: false
	});
	softenBeam(beamMaterial);
	const beams = new THREE.InstancedMesh(beamGeometry(), beamMaterial, n);
	beams.name = 'DroneBeams';
	beams.visible = false;
	bodies.name = 'DroneBodies';
	rotors.name = 'DroneRotors';
	parcels.name = 'DroneParcels';
	lights.name = 'DroneLights';
	lights.visible = false;
	const pads = padMesh(spots);
	for (const mesh of [bodies, rotors, parcels, lights, beams, pads.mesh]) {
		// The instances fly all over; their bounds would need recomputing every frame.
		mesh.frustumCulled = false;
		mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		object.add(mesh);
	}
	bodyLivery.setUsage(THREE.DynamicDrawUsage);
	band.setUsage(THREE.DynamicDrawUsage);
	bodies.castShadow = parcels.castShadow = opts.shadows;
	// Every instance colour set up front, so the shaders compile with them once.
	for (let i = 0; i < n; i++) {
		for (let k = 0; k < 4; k++) rotors.setColorAt(4 * i + k, _c.setHex(DRONE_LIVERIES[0].caps));
		for (let k = 0; k < LIGHTS.length; k++)
			lights.setColorAt(LIGHTS.length * i + k, _c.setRGB(...LIGHTS[k].colour));
		parcels.setColorAt(2 * i + 1, _c.setHex(LINE_COLOUR));
		band.setXYZ(2 * i + 1, _c.r, _c.g, _c.b);
	}
	for (let k = 0; k < parcels.count; k++) {
		if (k < 2 * n && k % 2) continue;
		if (k >= 2 * n + DRONE_WAITING_MAX) {
			parcels.setColorAt(k, _c.setHex(HOOK_COLOUR));
			band.setXYZ(k, _c.r, _c.g, _c.b);
			parcels.setMatrixAt(k, _ZERO);
			continue;
		}
		parcels.setColorAt(k, _c.setHex(DRONE_LIVERIES[0].parcel));
		parcels.setMatrixAt(k, _ZERO);
	}

	type Flyer = { rand: () => number; trip: DroneTrip | null; livery?: number };
	const flyers: Flyer[] = Array.from({ length: n }, (_, i) => ({
		rand: mulberry32(DRONE_SEED + i),
		trip: null
	}));
	const waiting: WaitingParcel[] = [];
	let seeded = false;
	// Each spot's neighbours within DRONE_SPOT_GAP (itself included): another drone's spots keep them all busy.
	const near = spots.map((a) =>
		spots
			.map((_, k) => k)
			.filter(
				(k) => Math.hypot(spots[k].pos[0] - a.pos[0], spots[k].pos[2] - a.pos[2]) < DRONE_SPOT_GAP
			)
	);
	const others = (i: number): DroneTrip[] =>
		flyers.flatMap((f, k) => (k !== i && f.trip && f.trip.kind !== 'idle' ? [f.trip] : []));
	const busyFor = (i: number): Set<number> => {
		const busy = new Set<number>();
		for (const trip of others(i)) {
			for (const j of near[trip.drop]) busy.add(j);
			if (trip.takeoff >= 0) for (const j of near[trip.takeoff]) busy.add(j);
		}
		return busy;
	};
	// Spots no delivery may use: those holding a parcel, and the other drones' own.
	const takenFor = (i: number): Set<number> => {
		const taken = new Set(waiting.map((w) => w.spot));
		for (const trip of others(i)) {
			taken.add(trip.drop);
			if (trip.takeoff >= 0) taken.add(trip.takeoff);
		}
		return taken;
	};
	/** The parcels already lying about at the start: DRONE_WAITING_START, on spots the camera sees if it can. */
	const seedWaiting = (t: number, frame: number, eye?: Vec3): void => {
		const rand = mulberry32(DRONE_SEED - 1);
		const taken = new Set<number>();
		for (let k = 0; k < DRONE_WAITING_START; k++) {
			const spot = pickSpot(spots, frame, rand, new Set(), eye, taken);
			if (spot < 0) break;
			taken.add(spot);
			waiting.push({
				spot,
				yaw: rand() * 2 * Math.PI,
				livery: Math.floor(rand() * DRONE_LIVERIES.length),
				ready: t + rand() * DRONE_PICKUP_WAIT[1]
			});
		}
	};
	/**
	 * Drone i's next trip from `start`: a pickup of a ready parcel on a free spot the camera sees
	 * (DRONE_PICKUP_CHANCE), or of any ready one when DRONE_WAITING_MAX lie about or are on their way; else a
	 * delivery to a spot not taken; idle when there are too many parcels and none to collect, or no spot.
	 */
	const plan = (
		i: number,
		start: number,
		frame: number,
		eye?: Vec3,
		seen?: (p: Vec3) => boolean,
		lead = 0
	): DroneTrip => {
		const f = flyers[i];
		const busy = busyFor(i);
		// Hard here: a delivery idles rather than work within DRONE_SPOT_GAP of another drone.
		const taken = new Set([...takenFor(i), ...busy]);
		const coming = others(i).filter((trip) => trip.kind === 'delivery').length;
		const full = waiting.length + coming >= DRONE_WAITING_MAX;
		const ready = waiting.filter((w) => w.ready <= start && !busy.has(w.spot));
		const inView = ready.filter((w) => spotInView(spots[w.spot], frame));
		const pool = full && !inView.length ? ready : inView;
		let pickup: WaitingParcel | undefined;
		if (pool.length && (full || f.rand() < DRONE_PICKUP_CHANCE)) {
			const skip = new Set(spots.map((_, k) => k).filter((k) => !pool.some((w) => w.spot === k)));
			const spot = pickSpot(spots, frame, f.rand, skip, eye);
			pickup = waiting.splice(
				waiting.findIndex((w) => w.spot === spot),
				1
			)[0];
		} else if (full || spots.every((_, k) => taken.has(k))) {
			return idleTrip(start);
		}
		const trip = planTrip({
			spots,
			sky,
			rand: f.rand,
			start,
			frame,
			busy,
			eye,
			seen,
			lastLivery: f.livery,
			taken,
			pickup
		});
		f.livery = trip.livery;
		// The first trips start part of the way through, so the drones don't all set off together.
		const shift = lead * (trip.end - trip.start);
		return {
			...trip,
			start: trip.start - shift,
			end: trip.end - shift,
			ready: trip.ready - shift
		};
	};
	const gap = (f: Flyer): number =>
		DRONE_RESPAWN_GAP[0] + f.rand() * (DRONE_RESPAWN_GAP[1] - DRONE_RESPAWN_GAP[0]);

	const hide = (i: number): void => {
		bodies.setMatrixAt(i, _ZERO);
		beams.setMatrixAt(i, _ZERO);
		for (let k = 0; k < 4; k++) rotors.setMatrixAt(4 * i + k, _ZERO);
		for (let k = 0; k < LIGHTS.length; k++) lights.setMatrixAt(LIGHTS.length * i + k, _ZERO);
		parcels.setMatrixAt(2 * i, _ZERO);
		parcels.setMatrixAt(2 * i + 1, _ZERO);
	};
	/** Parcel instance k at `at`, turned `yaw`, in livery l's parcel and band colours. */
	const placeParcel = (k: number, at: Vec3, yaw: number, l: number): void => {
		_qYaw.setFromAxisAngle(_Y, yaw);
		parcels.setMatrixAt(
			k,
			_m.compose(_v.set(...at), _qYaw, _s.set(DRONE_PARCEL_W, DRONE_PARCEL_H, DRONE_PARCEL_W))
		);
		parcels.setColorAt(k, _c.setHex(DRONE_LIVERIES[l].parcel));
		_c.setHex(DRONE_LIVERIES[l].band);
		band.setXYZ(k, _c.r, _c.g, _c.b);
	};
	const onSpot = (spot: number): Vec3 => {
		const d = spots[spot].pos;
		return [d[0], d[1] + DRONE_PARCEL_H / 2, d[2]];
	};
	const poses: (DronePose | null)[] = new Array(n).fill(null);

	let last = -Infinity;
	let flying = n;
	const update = (t: number, frame: number, eye?: Vec3, seen?: (p: Vec3) => boolean): void => {
		// The clock went back: start afresh, from the seeds, so a replay is the same.
		if (t < last) {
			flyers.forEach((f, i) => {
				f.trip = null;
				f.livery = undefined;
				f.rand = mulberry32(DRONE_SEED + i);
			});
			waiting.length = 0;
			seeded = false;
		}
		last = t;
		if (!seeded) seedWaiting(t, frame, eye);
		seeded = true;
		flyers.forEach((f, i) => {
			if (i >= flying && (!f.trip || t >= f.trip.end)) {
				// Thinned out: it finishes its trip and doesn't start another.
				if (f.trip?.kind === 'delivery')
					waiting.push({
						spot: f.trip.drop,
						yaw: f.trip.dropYaw,
						livery: f.trip.livery,
						ready: f.trip.ready
					});
				f.trip = null;
				poses[i] = null;
				return hide(i);
			}
			if (!f.trip) f.trip = plan(i, t, frame, eye, seen, f.rand());
			let guard = 0;
			while (t >= f.trip.end) {
				// A delivery's parcel stays on its spot until a pickup comes for it.
				const done: DroneTrip = f.trip;
				if (done.kind === 'delivery')
					waiting.push({
						spot: done.drop,
						yaw: done.dropYaw,
						livery: done.livery,
						ready: done.ready
					});
				f.trip =
					++guard > MAX_TRIPS_PER_UPDATE
						? plan(i, t, frame, eye, seen)
						: plan(i, done.end + gap(f), frame, eye, seen);
			}
			const trip = f.trip;
			if (trip.kind === 'idle' || t < trip.start) {
				poses[i] = null;
				hide(i);
				// A pickup on its way: its parcel still lies on the spot.
				if (trip.kind === 'pickup')
					placeParcel(2 * i, onSpot(trip.drop), trip.dropYaw, trip.livery);
				return;
			}
			const pose = tripPose(trip, t, spots);
			poses[i] = pose;
			const livery = DRONE_LIVERIES[trip.livery];
			_up.set(pose.tilt[0], 1, pose.tilt[1]).normalize();
			_q.setFromUnitVectors(_Y, _up).multiply(_qYaw.setFromAxisAngle(_Y, pose.heading));
			_body.compose(_v.set(...pose.position), _q, _ONE);
			bodies.setMatrixAt(i, _body);
			bodyLivery.setX(i, trip.livery);
			const step = Math.floor(rotorTime(trip, t) * DRONE_ROTOR_STEPS) * DRONE_ROTOR_STEP_ANGLE;
			MOTORS.forEach((m, k) => {
				_qSpin.setFromAxisAngle(_Y, (k % 2 ? -1 : 1) * step + k);
				_local.compose(_v.set(m[0], ROTOR_Y, m[2]), _qSpin, _ONE);
				rotors.setMatrixAt(4 * i + k, _m.multiplyMatrices(_body, _local));
				rotors.setColorAt(4 * i + k, _c.setHex(livery.caps));
			});
			const strobe = (t + trip.phase) % DRONE_STROBE_PERIOD < DRONE_STROBE_ON;
			LIGHTS.forEach((l, k) => {
				if (k === 2 && !strobe) return lights.setMatrixAt(LIGHTS.length * i + k, _ZERO);
				_local.makeTranslation(l.at[0], l.at[1], l.at[2]);
				lights.setMatrixAt(LIGHTS.length * i + k, _m.multiplyMatrices(_body, _local));
			});
			// Hovering over its spot at night, it lights the ground it works on.
			const drop = spots[trip.drop].pos;
			const height = pose.position[1] - drop[1];
			const near = Math.hypot(pose.position[0] - drop[0], pose.position[2] - drop[2]);
			const on = THREE.MathUtils.clamp(3 - near, 0, 1) * THREE.MathUtils.clamp(12 - height, 0, 1);
			if (on > 0.01) {
				const w = DRONE_BEAM_R * (height / DRONE_HOVER_H) * on;
				_v.set(pose.position[0], pose.position[1] - DRONE_BELLY, pose.position[2]);
				beams.setMatrixAt(i, _m.compose(_v, _qSpin.identity(), _s.set(w, height * on, w)));
			} else beams.setMatrixAt(i, _ZERO);
			// The parcel turns with the drone (and sits square on the spot when down).
			const yaw = pose.dropped ? trip.dropYaw : pose.heading;
			placeParcel(2 * i, pose.parcel, yaw, trip.livery);
			const hook = 2 * n + DRONE_WAITING_MAX + i;
			parcels.setMatrixAt(hook, _ZERO);
			if (pose.tether > 0.01) {
				// The line runs from the belly to the parcel's top, or straight down when empty.
				const [x, y, z] = pose.position;
				const top = _up.set(x, y - DRONE_BELLY, z);
				const end = pose.dropped
					? _v.set(x, top.y - pose.tether, z)
					: _v.set(pose.parcel[0], pose.parcel[1] + DRONE_PARCEL_H / 2, pose.parcel[2]);
				_qSpin.setFromAxisAngle(_Y, pose.heading);
				_mid.set(end.x, end.y + HOOK_W / 2, end.z);
				parcels.setMatrixAt(hook, _m.compose(_mid, _qSpin, _s.set(HOOK_W, HOOK_W, HOOK_W)));
				const length = Math.max(0.01, top.distanceTo(end));
				const mid = _mid.addVectors(top, end).multiplyScalar(0.5);
				_qYaw.setFromUnitVectors(_Y, top.sub(end).normalize());
				parcels.setMatrixAt(2 * i + 1, _m.compose(mid, _qYaw, _s.set(LINE_W, length, LINE_W)));
			} else {
				parcels.setMatrixAt(2 * i + 1, _ZERO);
			}
		});
		for (let k = 0; k < DRONE_WAITING_MAX; k++) {
			const w = waiting[k];
			if (w) placeParcel(2 * n + k, onSpot(w.spot), w.yaw, w.livery);
			else parcels.setMatrixAt(2 * n + k, _ZERO);
		}
		const inUse = new Set(waiting.map((w) => w.spot));
		flyers.forEach((f, i) => {
			if (poses[i] && f.trip) inUse.add(f.trip.drop);
		});
		pads.light(t, inUse);
		for (const mesh of [bodies, rotors, parcels, lights, beams])
			mesh.instanceMatrix.needsUpdate = true;
		for (const mesh of [rotors, parcels])
			if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
		bodyLivery.needsUpdate = band.needsUpdate = true;
	};
	const state = (): DroneState[] =>
		flyers.map((f, i) => ({
			visible: poses[i] !== null,
			kind: f.trip?.kind ?? 'idle',
			drop: f.trip?.drop ?? -1,
			takeoff: f.trip?.takeoff ?? -1,
			livery: f.trip?.livery ?? 0,
			position: poses[i]?.position ?? [0, 0, 0],
			dropped: poses[i]?.dropped ?? false
		}));
	const setNight = (level: number): void => {
		lights.visible = level > 0;
		lightMaterial.color.setScalar(level);
		beams.visible = level > 0;
		pads.setNight(level);
		capsuleNight.value = level;
		beamMaterial.color.setRGB(1, 0.86, 0.62).multiplyScalar(level * DRONE_BEAM_LEVEL);
	};
	const dispose = (): void => {
		for (const mesh of [bodies, rotors, parcels, lights, beams, pads.mesh]) {
			mesh.geometry.dispose();
			(mesh.material as THREE.Material).dispose();
			mesh.dispose();
		}
		liveryMap.dispose();
		object.clear();
	};
	return {
		object,
		update,
		state,
		waiting: () => waiting.map((w) => ({ ...w })),
		thin(share) {
			flying = Math.ceil(n * share);
		},
		setNight,
		dispose
	};
}

function dist(a: Vec3, b: Vec3): number {
	return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}
