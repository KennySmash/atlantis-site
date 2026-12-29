/**
 * How the Atlanteans move: their ways of walking and of talking, as plain numbers over time. `atlanteans.ts` turns these
 * into the turns of a body's bones.
 */
import { clamp01, mix, smooth, type Idle, type Mouth } from './atlanteanPaint.ts';

type V3 = [number, number, number];
const TAU = Math.PI * 2;
const wave = (p: number): number => Math.sin(p * TAU);

/** A number from 0 to 1 that is always the same for the same two. */
export function chanceOf(a: number, b: number): number {
	const n = Math.sin(a * 127.1 + b * 311.7 + 17.3) * 43758.5453;
	return n - Math.floor(n);
}

// ---------------------------------------------------------------- walking

/** Lengths are for the 1.735 m rest figure, angles in degrees. */
export type Gait = {
	/** Length of the step, as a share of an easy one, and strides (two steps) a second. */
	step: number;
	rate: number;
	/** How far the hips rise and fall, and lean over the standing foot (m); how much lower they are carried (m). */
	rise: number;
	sway: number;
	low: number;
	/** How far the hips tip and turn, and how far the shoulders turn against them. */
	roll: number;
	turn: number;
	twist: number;
	/** The chest's bend forward, and where the eyes go (up is below zero). */
	lean: number;
	gaze: number;
	/** How far the head nods with each step, and wanders from side to side. */
	nod: number;
	drift: number;
	/** How high the feet are picked up (m), how far apart they fall (a share), and how far the toes turn out. */
	lift: number;
	lane: number;
	toes: number;
	/** The arms: how far they swing, the bend of the elbow, and how far out they hang. */
	arms: number;
	elbow: number;
	out: number;
	/** What the hands do instead of swinging. */
	hands?: 'pockets' | 'behind' | 'device' | 'wave';
};
const EASY: Gait = {
	...{ step: 1, rate: 0.86, rise: 0.012, sway: 0.016, low: 0, roll: 3, turn: 6, twist: 7 },
	...{ lean: 3, gaze: 0, nod: 0.8, drift: 6, lift: 0.045, lane: 0.72, toes: 6 },
	...{ arms: 20, elbow: 15, out: 5 }
};
const gait = (own: Partial<Gait>): Gait => ({ ...EASY, ...own });

export const WALKS = {
	easy: EASY,
	// Chest up, long quick steps.
	brisk: gait({
		...{ step: 1.1, rate: 0.98, lean: -3, arms: 27, elbow: 26, twist: 9, drift: 3, gaze: -2 },
		...{ roll: 2.5, lane: 0.6 }
	}),
	// In no hurry, looking at everything.
	amble: gait({
		...{ step: 0.8, rate: 0.68, lean: -2, sway: 0.026, roll: 4.5, toes: 13, lane: 0.95 },
		...{ arms: 13, elbow: 14, drift: 16 }
	}),
	// The mind elsewhere, the eyes on the sky.
	dreamy: gait({
		...{ step: 0.9, rate: 0.7, lean: 1, gaze: -8, drift: 22, arms: 9, rise: 0.01, lane: 0.6 },
		nod: 0.4
	}),
	// It is all in the hips.
	sashay: gait({
		...{ step: 0.9, rate: 0.84, roll: 6.5, turn: 11, twist: 11, sway: 0.03, lane: 0.3, lean: -2 },
		...{ arms: 20, elbow: 26, out: 11 }
	}),
	// Big, solid steps, the shoulders doing the work.
	heavy: gait({
		...{ step: 1.1, rate: 0.8, sway: 0.032, roll: 2, turn: 4, twist: 13, lean: 4, lane: 1.12 },
		...{ toes: 10, arms: 22, elbow: 26, out: 14, rise: 0.014 }
	}),
	// Careful short steps, bent over a cane.
	cane: gait({
		...{ step: 0.56, rate: 0.68, lean: 20, gaze: 2, sway: 0.022, roll: 3.5, turn: 3, twist: 3 },
		...{ lift: 0.022, arms: 9, elbow: 24, rise: 0.007, nod: 1.6, lane: 0.95, drift: 5 }
	}),
	// Up on the toes.
	springy: gait({
		...{ step: 1.02, rate: 0.98, rise: 0.014, lift: 0.065, lean: 5, nod: 1.2, arms: 26, elbow: 34 },
		...{ drift: 11, twist: 9 }
	}),
	// Leaning back, shoulders rolling, all the time in the world.
	swagger: gait({
		...{ step: 1, rate: 0.74, lean: -7, twist: 15, turn: 8, roll: 5, sway: 0.028, toes: 14 },
		...{ arms: 20, elbow: 18, out: 10, lane: 0.95, drift: 9, nod: 1.6 }
	}),
	// Late for the ferry.
	hurry: gait({
		...{ step: 1.1, rate: 1.2, lean: 10, arms: 25, elbow: 66, twist: 9, drift: 2, lane: 0.55 },
		...{ rise: 0.014, lift: 0.06, out: 8 }
	}),
	// Small level steps, very upright.
	glide: gait({
		...{ step: 0.72, rate: 1, rise: 0.005, lean: -2, roll: 2, sway: 0.008, arms: 9, elbow: 30 },
		...{ lane: 0.4, drift: 4, nod: 0.2, lift: 0.028 }
	}),
	slouch: gait({
		...{
			step: 0.86,
			rate: 0.72,
			low: 0.014,
			lean: 11,
			gaze: 5,
			sway: 0.024,
			toes: 12,
			lift: 0.028
		},
		...{ hands: 'pockets', twist: 5, nod: 2, drift: 7 }
	}),
	// An evening walk, hands clasped behind.
	stroll: gait({
		...{ step: 0.84, rate: 0.66, lean: 2, gaze: -3, drift: 20, hands: 'behind', toes: 11 },
		...{ twist: 3, sway: 0.022 }
	}),
	// Reading something off the wrist.
	reading: gait({
		...{ step: 0.78, rate: 0.76, lean: 5, gaze: 19, drift: 2, hands: 'device', twist: 4, nod: 0.5 },
		lift: 0.032
	}),
	// Seen a friend.
	greeting: gait({
		step: 0.98,
		rate: 0.84,
		gaze: -3,
		drift: 9,
		hands: 'wave',
		lean: 0,
		rise: 0.015
	})
} satisfies Record<string, Gait>;
export type Walk = keyof typeof WALKS;

const WALK_FOR: Partial<Record<Idle, Walk>> = {
	...{ hips: 'brisk', basket: 'amble', clasp: 'dreamy', towel: 'sashay', folded: 'heavy' },
	...{ cane: 'cane', strap: 'springy', sling: 'swagger', pouch: 'slouch' }
};
/** The walks to choose from, for anybody; the last four keep both hands busy. */
export const ALL_WALKS = [
	...(['easy', 'brisk', 'amble', 'dreamy', 'sashay', 'heavy', 'springy', 'swagger'] as const),
	...(['hurry', 'glide', 'slouch', 'stroll', 'reading', 'greeting'] as const)
] satisfies Walk[];
const FREE = 10;
const mixes = new Map<string, Gait>();

/** What each part of the body takes from the second of two walks, 0 to 1. */
const LEGS = ['step', 'rate', 'rise', 'sway', 'low', 'lift', 'lane', 'toes'] as const;
const TRUNK = ['roll', 'turn', 'twist', 'lean', 'gaze', 'nod', 'drift'] as const;
const ARMS = ['arms', 'elbow', 'out'] as const;
export function mixGaits(
	a: Gait,
	b: Gait,
	share: { legs: number; trunk: number; arms: number }
): Gait {
	const out = { ...a };
	for (const [part, keys] of [
		['legs', LEGS],
		['trunk', TRUNK],
		['arms', ARMS]
	] as const)
		for (const key of keys) out[key] = mix(a[key], b[key], share[part]);
	return out;
}

/** The same walk at another pace (m a second, on the rest figure): partly longer steps, partly quicker ones. */
export function paced(g: Gait, speed: number): Gait {
	const faster = speed / (strideOf(g) * g.rate);
	const step = Math.min(1.16, Math.max(0.55, g.step * Math.sqrt(faster)));
	return { ...g, step, rate: speed / strideOf({ ...g, step }) };
}

/**
 * The walk of somebody who stands about like `idle`. The first eight keep to their own; `way` above 0 tries the others in
 * turn. A passer-by (`mixed`) gets a walk of their own: the legs, trunk and arms each somewhere between two of these,
 * with small differences on top. Full hands are left alone.
 */
export function walkOf(idle: Idle, way: number, seed: number, mixed: boolean): [string, Gait] {
	const full = idle === 'basket' || idle === 'strap' || idle === 'sling' || idle === 'cane';
	const choice = ALL_WALKS.slice(0, full ? FREE : undefined);
	const own = WALK_FOR[idle] ?? 'easy';
	if (!mixed) {
		if (idle === 'cane') return ['cane', WALKS.cane];
		const others = [own, ...choice.filter((name) => name !== own)];
		const name = others[way % others.length];
		return [name, WALKS[name]];
	}
	const first: Walk = idle === 'cane' ? 'cane' : choice[(seed * 5 + way + 3) % choice.length];
	const rest = ALL_WALKS.slice(0, FREE).filter((name) => name !== first);
	const second = rest[Math.floor(chanceOf(seed, 4) * rest.length)];
	const key = `${first}+${second}${seed}`;
	const known = mixes.get(key);
	if (known) return [`${first} + ${second}`, known];
	// Somebody on a cane never strides out.
	const most = idle === 'cane' ? 0.25 : 0.6;
	const some = (n: number): number => most * chanceOf(seed, n);
	const g = mixGaits(WALKS[first], WALKS[second], { legs: some(5), trunk: some(6), arms: some(7) });
	const about = (n: number, by: number): number => mix(1 - by, 1 + by, chanceOf(seed, n));
	const theirs: Gait = {
		...g,
		step: g.step * about(1, 0.06),
		rate: g.rate * about(2, 0.07),
		lean: g.lean + mix(-2, 2, chanceOf(seed, 3)),
		roll: g.roll * about(8, 0.2),
		arms: g.arms * about(9, 0.2),
		toes: g.toes * about(10, 0.4)
	};
	mixes.set(key, theirs);
	return [`${first} + ${second}`, theirs];
}

/** The share of a stride each foot spends on the ground, and how far in front of and behind the hips it does so (m). */
const DUTY = 0.61;
const AHEAD = 0.28;
const BEHIND = 0.3;

/** How far somebody gets with one stride (m, on the rest figure): move them at this times `rate`, and no foot slides. */
export const strideOf = ({ step }: Gait): number => ((AHEAD + BEHIND) * step) / DUTY;

/** One foot at `p` through its stride, from the moment its heel lands: how far forward, how far up, and its slope. */
export function footAt(p: number, { step, lift }: Gait): { z: number; up: number; slope: number } {
	const [ahead, behind] = [AHEAD * step, -BEHIND * step];
	const long = Math.min(1.1, step);
	// The heel lands, the sole rolls flat, the heel comes up, and the toes push off and tuck through.
	const slope =
		17 * long * (1 - smooth(0, 0.11, p)) -
		36 * long * smooth(0.33, DUTY, p) +
		36 * long * smooth(DUTY, 0.83, p) +
		17 * long * smooth(0.8, 1, p);
	if (p < DUTY) return { z: mix(ahead, behind, p / DUTY), up: 0, slope };
	// Through the air: leaving and landing at the speed of the ground.
	const u = (p - DUTY) / (1 - DUTY);
	const speed = ((behind - ahead) / DUTY) * (1 - DUTY);
	const z =
		behind * (2 * u ** 3 - 3 * u ** 2 + 1) +
		speed * (u ** 3 - 2 * u ** 2 + u) +
		ahead * (3 * u ** 2 - 2 * u ** 3) +
		speed * (u ** 3 - u ** 2);
	return { z, up: lift * Math.sin(Math.PI * u ** 0.7) ** 2, slope };
}

/** How far the hips are above their middle height (m): lowest as the weight changes feet, once a step. */
export const riseAt = (phase: number, { rise }: Gait): number =>
	-rise * Math.cos(2 * TAU * (phase - 0.055));

/** The arms and trunk at `phase`; `t` in seconds lets the head wander. */
export function trunkAt(phase: number, g: Gait, t: number, seed: number): Trunk {
	// The hands trail the elbows, and the elbows the shoulders.
	const swing = (p: number): number => -Math.cos((p - 0.03) * TAU);
	const fore = (p: number): number => 0.5 - 0.5 * Math.cos((p - 0.08) * TAU);
	const arm = (p: number): Limb => ({
		arm: { x: g.arms * swing(p) - 5, z: g.out, y: 6 },
		fore: { x: g.elbow + 0.4 * g.arms * fore(p) }
	});
	const turned = Math.cos(phase * TAU);
	const tipped = wave(phase - 0.05);
	const look = 0.62 * Math.sin(t * 0.7 + seed * 4) + 0.38 * Math.sin(t * 1.3 + seed * 7);
	const beat = Math.cos(2 * TAU * (phase - 0.12));
	return {
		hips: { y: -g.turn * turned, z: g.roll * tipped },
		chest: {
			y: (g.turn + g.twist) * Math.cos((phase - 0.02) * TAU),
			x: g.lean + 0.5 * g.nod * beat,
			z: -1.35 * g.roll * tipped
		},
		head: {
			y: -g.twist * Math.cos((phase - 0.02) * TAU) + g.drift * look,
			x: g.gaze - 0.75 * g.lean - g.nod * beat + 0.12 * g.drift * Math.sin(t * 0.9 + seed),
			z: 0.35 * g.roll * tipped
		},
		left: arm(phase),
		right: arm(phase + 0.5)
	};
}
type Angles = { x?: number; y?: number; z?: number };
type Limb = { arm: Angles; fore: Angles };
type Trunk = { hips: Angles; chest: Angles; head: Angles; left: Limb; right: Limb };

// ---------------------------------------------------------------- talking

/** A hand's path: from one place to the other and back (rest pose metres, on the person's left), and how closed it is. */
type Path = { from: V3; to: V3; grip: number };
/**
 * Something said with the hands. `beats` is how often a second they go there and back; `apart` moves the two hands in
 * turn. The chest leans, turns and the head tips with it; `nod` is how far the head goes with each beat.
 */
export type Gesture = {
	/** The hand it is made with, and the other one if it joins in. */
	one: Path;
	other?: Path;
	beats: number;
	apart?: boolean;
	lean?: number;
	turn?: number;
	tip?: number;
	nod?: number;
	/** How far the knees give with each beat (m). */
	dip?: number;
};
const both = (from: V3, to: V3, grip = -6): Pick<Gesture, 'one' | 'other'> => ({
	one: { from, to, grip },
	other: { from, to, grip }
});
export const GESTURES = {
	open: {
		one: { from: [0.24, 1.14, 0.3], to: [0.42, 1.3, 0.34], grip: -6 },
		...{ beats: 0.8, lean: 5, turn: 6, tip: 7, nod: 5 }
	},
	offer: {
		...both([0.12, 1.12, 0.29], [0.34, 1.24, 0.36]),
		...{ beats: 0.7, lean: 8, tip: 5, nod: 7, dip: 0.012 }
	},
	wide: {
		...both([0.26, 1.18, 0.3], [0.5, 1.42, 0.18], -8),
		...{ beats: 0.62, lean: -7, tip: -4, nod: -7, dip: 0.018 }
	},
	count: {
		one: { from: [0.02, 1.25, 0.31], to: [0.13, 1.36, 0.33], grip: 55 },
		other: { from: [0.06, 1.18, 0.28], to: [0.06, 1.2, 0.29], grip: 8 },
		...{ beats: 1.25, lean: 6, tip: 6, nod: 6 }
	},
	point: {
		one: { from: [0.27, 1.25, 0.28], to: [0.36, 1.46, 0.44], grip: 14 },
		...{ beats: 0.75, lean: 7, turn: 17, tip: -4, nod: 5 }
	},
	finger: {
		one: { from: [0.2, 1.34, 0.28], to: [0.23, 1.5, 0.25], grip: 66 },
		...{ beats: 1.35, lean: 5, tip: 6, nod: 7 }
	},
	sweep: {
		one: { from: [0.02, 1.2, 0.33], to: [0.52, 1.36, 0.2], grip: -8 },
		...{ beats: 0.5, lean: -3, turn: 20, tip: -5, nod: -4 }
	},
	heart: {
		one: { from: [0.04, 1.27, 0.17], to: [0.05, 1.29, 0.19], grip: 8 },
		other: { from: [0.24, 1.12, 0.29], to: [0.4, 1.24, 0.3], grip: -6 },
		...{ beats: 0.65, lean: 6, tip: 9, nod: 6 }
	},
	shrug: {
		...both([0.26, 1.06, 0.24], [0.38, 1.3, 0.22], -10),
		...{ beats: 0.55, lean: -4, tip: 12, nod: -5, dip: 0.014 }
	},
	chop: {
		one: { from: [0.13, 1.09, 0.33], to: [0.14, 1.31, 0.33], grip: 0 },
		...{ beats: 1.7, lean: 8, nod: 6, dip: 0.008 }
	},
	roll: {
		...both([0.05, 1.13, 0.29], [0.11, 1.33, 0.34], 20),
		...{ beats: 1.3, apart: true, lean: 4, tip: 5, nod: 4 }
	},
	size: {
		...both([0.1, 1.2, 0.34], [0.36, 1.23, 0.34], 0),
		...{ beats: 0.6, lean: 3, tip: -4, nod: 5, dip: 0.012 }
	},
	clap: {
		...both([0.035, 1.2, 0.3], [0.17, 1.24, 0.3], 0),
		...{ beats: 1.6, lean: 4, nod: 4, dip: 0.01 }
	},
	think: {
		one: { from: [0.04, 1.43, 0.17], to: [0.05, 1.45, 0.18], grip: 60 },
		...{ beats: 0.5, lean: 2, turn: -5, tip: 11, nod: 4 }
	}
} satisfies Record<string, Gesture>;
export type Said = keyof typeof GESTURES;

/** What each kind of person says with their hands, and how lively they are about it. */
const MANNER: Partial<Record<Idle, [life: number, said: readonly Said[]]>> = {
	hips: [1.05, ['open', 'point', 'sweep', 'chop', 'wide']],
	basket: [0.85, ['open', 'finger', 'chop', 'point', 'think']],
	clasp: [0.75, ['count', 'think', 'roll', 'finger', 'offer']],
	towel: [1.3, ['wide', 'size', 'clap', 'offer', 'shrug', 'heart']],
	folded: [0.9, ['point', 'chop', 'shrug', 'size', 'open']],
	cane: [0.65, ['finger', 'open', 'heart', 'sweep', 'think']],
	strap: [1.25, ['open', 'sweep', 'point', 'finger', 'chop']],
	sling: [1.1, ['sweep', 'open', 'heart', 'point', 'chop']]
};
const ANYONE = Object.keys(GESTURES) as Said[];

/** What somebody is saying with their hands at a moment: `said` is null while they settle and listen. */
export type Phrase = {
	said: Said | null;
	mirrored: boolean;
	since: number;
	/** Another gesture it leans towards, how much (0 to 1), and how big and how quick it is this time. */
	towards: Said;
	share: number;
	size: number;
	pace: number;
};
export type Speech = {
	now: Phrase;
	before: Phrase;
	/** How far the change from `before` to `now` has come, 0 to 1. */
	share: number;
	life: number;
};

/** The phrases of a speech, one after another, each of its own length. */
export function speechAt(idle: Idle, t: number, seed: number, way: number): Speech {
	const [life, own] = MANNER[idle] ?? [
		mix(0.75, 1.25, chanceOf(seed, 9)),
		[0, 1, 2, 3, 4].map((i) => ANYONE[(seed * 3 + i * 5) % ANYONE.length])
	];
	const said = way ? ANYONE : own;
	const long = 2.1 / Math.sqrt(life);
	const at = t / long + seed * 0.37;
	const start = (k: number): number => k + 0.28 * chanceOf(k, seed);
	const k = Math.floor(at) - (at < start(Math.floor(at)) ? 1 : 0);
	const phrase = (n: number): Phrase => {
		const since = (at - start(n)) * long;
		// No gesture is made the same way twice.
		const roll = (k: number): number => chanceOf(n + 0.5, seed + k);
		const vary = {
			towards: ANYONE[Math.floor(roll(21) * ANYONE.length)],
			share: 0.4 * roll(22),
			size: mix(0.7, 1.1, roll(23)),
			pace: mix(0.82, 1.2, roll(24))
		};
		// A breath after every few; never the same thing twice running.
		if ((((n + seed) % 8) + 8) % 8 === 7) return { said: null, mirrored: false, since, ...vary };
		const step = seed % 2 ? 1 : said.length - 1;
		const i = (((n * step + way + seed) % said.length) + said.length) % said.length;
		return { said: said[i], mirrored: chanceOf(n, seed + 5) > 0.6, since, ...vary };
	};
	const now = phrase(k);
	// Quick to start, soft to land, a touch too far on the way.
	const u = clamp01(now.since / 0.5);
	const share = smooth(0, 1, u) + 0.09 * Math.sin(Math.PI * u * u);
	return { now, before: phrase(k - 1), share, life };
}

/** How far along its path the hand is, 0 to 1; it lingers at both ends. */
export function strokeAt(g: Gesture, since: number, life: number, late = 0): number {
	const w = 0.5 - 0.5 * Math.cos(TAU * (since * g.beats * mix(1, life, 0.5) + late));
	return smooth(0.04, 0.96, w);
}

/** The painted mouth and eyes at a moment: syllables while speaking, a blink every few seconds. */
export function faceAt(
	t: number,
	seed: number,
	speaking: boolean,
	idle: Idle = 'easy',
	way = 0
): Mouth {
	const slot = Math.floor(t / 3.1 + seed * 0.61);
	const into = (t / 3.1 + seed * 0.61 - slot) * 3.1;
	const when = 2.4 * chanceOf(slot, seed + 2);
	if (into > when && into < when + 0.13) return 'blink';
	if (!speaking || speechAt(idle, t, seed, way).now.said === null) return 'rest';
	const beat = Math.floor(t * 7.5 + seed * 0.3);
	const n = chanceOf(beat, seed + 11);
	return n < 0.34 ? 'rest' : n < 0.72 ? 'ah' : 'oh';
}
