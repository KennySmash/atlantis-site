// Paints an Atlantean's texture: skin, face, hair and clothes on 256 x 256 pixels, in the manner of an old console game.
// The body (atlanteans.ts) is one of four shared shapes; everything that makes a person who they are is painted here,
// or is a small thing they carry. All bodies share one layout, so any texture fits any body.
//
// The outer layers (coat, skirt, collar, hair) are cut to shape by leaving pixels see-through, so the same thin shell
// round the body is a cropped jacket on one person and a hoodie on the next.

export const TEXTURE_SIZE = 256;

/** Where each part sits in the texture: x, y, width, height (texels). */
export const RECTS = {
	torso: [0, 0, 128, 58],
	coat: [0, 58, 128, 72],
	skirt: [0, 130, 128, 76],
	collar: [0, 206, 56, 50],
	hat: [56, 206, 36, 50],
	brim: [92, 206, 36, 26],
	bun: [92, 232, 36, 24],
	head: [128, 0, 128, 72],
	leg: [128, 72, 64, 96],
	arm: [192, 72, 64, 68],
	hand: [192, 140, 32, 28],
	foot: [224, 140, 32, 28],
	hair: [128, 168, 128, 48],
	back: [128, 216, 64, 40],
	prop: [192, 216, 64, 40]
} as const;
export type Part = keyof typeof RECTS;

/** The heights (m, on the 1.735 m rest figure) each part's texture runs between. */
export const SPANS = {
	torso: [0.985, 1.53],
	coat: [0.8, 1.475],
	skirt: [0.09, 1.04],
	collar: [0, 1],
	hat: [0, 1],
	brim: [0, 1],
	bun: [0, 1],
	head: [1.485, 1.74],
	leg: [0.07, 1.04],
	arm: [0.885, 1.415],
	hand: [0.7, 0.89],
	foot: [0, 1],
	hair: [1.46, 1.765],
	back: [1.2, 1.64],
	prop: [0, 1]
} as const satisfies Record<Part, readonly [number, number]>;

export type HairKind =
	| 'short'
	| 'parted'
	| 'curls'
	| 'bob'
	| 'long'
	| 'locs'
	| 'braid'
	| 'tied'
	| 'bun'
	| 'wrap'
	| 'bald';
export type Cloth = 'plain' | 'linen' | 'knit' | 'denim' | 'stripe' | 'check' | 'canvas' | 'scales';
type Garment = { color: number; cloth?: Cloth; second?: number };
export type PropKind =
	| 'pack'
	| 'tube'
	| 'lute'
	| 'basket'
	| 'pouch'
	| 'satchel'
	| 'phones'
	| 'cane'
	| 'towel'
	| 'gauge'
	| 'bow';
export type Idle =
	| 'easy'
	| 'clasp'
	| 'sling'
	| 'towel'
	| 'folded'
	| 'strap'
	| 'gaze'
	| 'belt'
	| 'cane'
	| 'basket'
	| 'hips'
	| 'pouch';

export type Look = {
	id: string;
	name: string;
	about: string;
	body: BodyKind;
	/** Height against the body's own. */
	tall?: number;
	seed: number;
	skin: number;
	/** `shape` picks one of four heads and their features; `smile` is 0 to 1; a `grin` shows teeth. */
	face: {
		age: number;
		shape?: number;
		smile?: number;
		grin?: boolean;
		freckles?: boolean;
		lips?: number;
		beard?: 'full' | 'stubble' | 'moustache';
		eyes?: number;
		/** What makes the face this person's: the brow's slant (added), the eyes' height (m), the mouth's width (a share),
		 * heavy lids (0 to 1), and a smile that goes up more on one side. */
		brow?: number;
		raise?: number;
		wide?: number;
		lids?: number;
		/** How wide the eyes open, as a share. */
		open?: number;
		/** The nose: its size as a share, a bump on the bridge and a bend to one side (m). */
		nose?: number;
		hook?: number;
		bend?: number;
		/** One eyebrow higher than the other (m). */
		cock?: number;
		crook?: number;
	};
	hair: { kind: HairKind; color: number };
	top: Garment & {
		neck: 'crew' | 'vee' | 'collar' | 'high';
		sleeve: 'none' | 'short' | 'rolled' | 'long';
		/** Hangs over the trousers. */
		loose?: boolean;
		/** A breaking wave across the chest, or the back. */
		wave?: number;
		waveBack?: number;
	};
	legs: Garment & { cuff?: number; wide?: boolean; cargo?: boolean; stripe?: boolean };
	coat?: Garment & {
		hem: number;
		sleeves: boolean;
		/** How far open, in radians each side of the middle; 0 is done up. */
		gap: number;
		style: 'lapel' | 'zip' | 'cardigan' | 'vest';
		block?: number;
		waveBack?: number;
		/** A tide chart printed over the tails. */
		chart?: number;
		/** Rings of rank at the cuff. */
		rings?: number;
	};
	skirt?: Garment & { hem: number };
	apron?: Garment & { hem: number };
	/** The front of a pair of dungarees; the rest is the legs. */
	bib?: boolean;
	collar?: Garment & { kind: 'hood' | 'stand' | 'scarf' };
	belt?: number;
	necklace?: number;
	lanyard?: number;
	hat?: { color: number; kind: 'straw' | 'cap' | 'captain' };
	glasses?: { color: number; dark?: boolean };
	props?: readonly { kind: PropKind; color: number; second?: number }[];
	idle?: Idle;
	shoes: { color: number; kind: 'sandal' | 'shoe' | 'boot' | 'trainer' };
	/** The tide line's colour. */
	tide: number;
};
export type BodyKind = 'slight' | 'lean' | 'broad' | 'full';

/** The layers a body can wear. Some are two shapes for one part of the texture. */
export type Layer =
	| 'coat'
	| 'skirt'
	| 'wide'
	| 'stand'
	| 'hood'
	| 'hair'
	| 'puff'
	| 'quiff'
	| 'tips'
	| 'knot'
	| 'locs'
	| 'back'
	| 'bun'
	| 'captain'
	| 'brim'
	| 'peak';

export function wears(look: Look, layer: Layer): boolean {
	const { hair, hat, coat, top, collar } = look;
	switch (layer) {
		case 'coat':
			return Boolean(coat || top.loose);
		case 'skirt':
			return Boolean(look.skirt || look.apron || (coat && coat.hem < 0.82));
		case 'wide':
			return Boolean(look.legs.wide);
		case 'stand':
			return collar?.kind === 'stand';
		case 'hood':
			return collar?.kind === 'hood' || collar?.kind === 'scarf';
		case 'hair':
			return hair.kind !== 'bald' && !(hair.kind === 'curls' && !hat);
		case 'puff':
			return hair.kind === 'curls' && !hat;
		case 'quiff':
			return (hair.kind === 'short' || hair.kind === 'parted') && !hat;
		case 'tips':
			return hair.kind === 'bob';
		case 'knot':
			return hair.kind === 'wrap' && !hat;
		case 'locs':
			return hair.kind === 'locs';
		case 'back':
			return ['long', 'braid', 'tied'].includes(hair.kind);
		case 'bun':
			return hair.kind === 'bun';
		case 'captain':
			return hat?.kind === 'captain';
		case 'brim':
			return hat?.kind === 'straw';
		case 'peak':
			return hat !== undefined && hat.kind !== 'straw';
	}
}

/** The head's texture gives the face more room than the back: `t` across it (-1 to 1) to the angle there. */
export const headTurn = (t: number): number => Math.PI * (0.55 * t + 0.45 * t ** 3);

type Rgb = [number, number, number];
type Texel = { c: Rgb; a: number };
const NOTHING: Texel = { c: [0, 0, 0], a: 0 };

const rgb = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const blend = (a: Rgb, b: Rgb, t: number): Rgb => [
	mix(a[0], b[0], t),
	mix(a[1], b[1], t),
	mix(a[2], b[2], t)
];
const times = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
/** Darker and warmer: shade that keeps its colour. */
const shade = (c: Rgb, k: number): Rgb => {
	// Pale cloth would look dirty with as much.
	if (k < 1) k = mix(k, 1, 0.75 * smooth(165, 215, (c[0] + c[1] + c[2]) / 3));
	return [c[0] * mix(1, k, 0.92), c[1] * k, c[2] * mix(1, k, 0.96)];
};
export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
export const smooth = (a: number, b: number, x: number): number => {
	const t = clamp01((x - a) / (b - a));
	return t * t * (3 - 2 * t);
};
/** 1 at `at`, falling to 0 `wide` away. */
const near = (x: number, at: number, wide: number): number => clamp01(1 - Math.abs(x - at) / wide);
/** 1 inside an ellipse, with a soft edge. */
const spot = (
	x: number,
	y: number,
	cx: number,
	cy: number,
	rx: number,
	ry: number,
	soft = 0.35
): number => 1 - smooth(1 - soft, 1 + soft, Math.hypot((x - cx) / rx, (y - cy) / ry));
const within = (x: number, a: number, b: number): boolean => x > a && x < b;
const part1 = (x: number): number => x - Math.floor(x);

function hash(x: number, y: number, seed: number): number {
	let h =
		Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
	h = Math.imul(h ^ (h >>> 13), 1103515245);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number, seed: number): number {
	const [i, j] = [Math.floor(x), Math.floor(y)];
	const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, y - j)];
	return mix(
		mix(hash(i, j, seed), hash(i + 1, j, seed), u),
		mix(hash(i, j + 1, seed), hash(i + 1, j + 1, seed), u),
		v
	);
}
/** Folds in three flat values: a lit ridge, the cloth, a shaded hollow. `k` is how strong. */
function folds(x: number, y: number, seed: number, k: number): number {
	const n = 0.75 * noise(x, y, seed) + 0.25 * noise(x * 2.2, y * 2.2, seed + 7);
	return n > 0.63 ? 1 + 0.13 * k : n < 0.3 ? 1 - 0.27 * k : n < 0.4 ? 1 - 0.13 * k : 1;
}

// The city's mark, a breaking wave: # water, o foam. The large one is worn on a back or a chest, the small one runs
// along a hem.
const WAVE = [
	'........oooooo............',
	'.....ooo######ooo.........',
	'....o############oo.......',
	'...o###############o......',
	'..o#################o.....',
	'..#######oooo########o....',
	'.o######o....oo######o....',
	'.######o.......o#####o....',
	'.######.........o###o.....',
	'o#####o........o.o#o......',
	'######..........o.o.......',
	'######o.................oo',
	'#######o............oooo##',
	'########oo.....ooooo######',
	'##########ooooo###########',
	'##########################'
];
const RIPPLE = [
	'...oooo.....',
	'..o####o....',
	'.o##oo##o...',
	'.###...oo...',
	'o##o........',
	'####o....ooo',
	'#####oooo###',
	'############'
];
/** Reads a mark in a unit box: 0 is nothing, 1 the water, 2 the foam along its crest. */
function mark(rows: readonly string[], u: number, v: number): number {
	if (u < 0 || u >= 1 || v < 0 || v >= 1) return 0;
	const row = rows[rows.length - 1 - Math.floor(v * rows.length)];
	return '.#o'.indexOf(row[Math.floor(u * row.length)]);
}
const FOAM: Rgb = [240, 236, 222];

/** The cloth itself at x across and y up (m). */
function weave(
	{ color, cloth = 'plain', second }: Garment,
	x: number,
	y: number,
	seed: number
): Rgb {
	const base = rgb(color);
	const other = second === undefined ? times(base, 0.72) : rgb(second);
	if (cloth === 'stripe') return part1(y * 21) < 0.36 ? other : base;
	if (cloth === 'check') {
		const t = (part1(x * 11) < 0.42 ? 0.45 : 0) + (part1(y * 11) < 0.42 ? 0.45 : 0);
		return blend(base, other, t);
	}
	// A cable knit: broad ribs, each a little lit on one side.
	if (cloth === 'knit') return times(base, [1.07, 1, 0.87][Math.floor(part1(x * 26) * 3)]);
	if (cloth === 'denim')
		return times(base, 0.98 + 0.08 * (hash(Math.round(x * 130), Math.round(y * 60), seed) - 0.5));
	if (cloth === 'linen')
		return times(base, 0.985 + 0.05 * (hash(Math.round(x * 120), Math.round(y * 26), seed) - 0.5));
	if (cloth === 'scales') {
		// Rows of scallops, each lying over the one below, in three sea colours.
		const [w, h] = [0.125, 0.118];
		let row = Math.floor(y / h);
		const across = (n: number): number => part1(x / w + (Math.abs(n) % 2) / 2) - 0.5;
		const lip = (n: number): number => 0.62 - 0.62 * Math.sqrt(1 - 4 * across(n) ** 2);
		let v = y / h - row;
		if (v < lip(row)) {
			row -= 1;
			v += 1;
		}
		const tone = row % 2 ? base : other;
		return v - lip(row) < 0.13 ? [228, 232, 216] : tone;
	}
	return base;
}

/** The current inlaid down the avenue: dark edge, then a clean stripe, over a hem. */
const TEXEL = 0.0095;
function edged(c: Rgb, up: number, tide: Rgb, stripe = true): Rgb {
	const rows = Math.floor(up / TEXEL);
	if (rows < 1) return shade(c, 0.68);
	return stripe && within(rows, 1, 4) ? tide : c;
}

const SLEEVE_END = { none: 1.5, short: 1.21, rolled: 1.1, long: 0.91 } as const;
const YOKE = 1.325;

/** The features that go with each of the four heads (HEADS in atlanteans.ts). */
const FACES = [
	// Heart-shaped: big bright eyes, high arched brows, a small full mouth.
	{
		eye: [0.0165, 0.0108, 0.08],
		brow: [0.0075, 0.13, 0.003],
		nose: 0.0095,
		mouth: [0.024, 1.35],
		jaw: 0.04
	},
	// Round: short round eyes set wide, low soft brows, a broad nose, a wide mouth.
	{
		eye: [0.0135, 0.0098, -0.1],
		brow: [0, 0.05, 0.0045],
		nose: 0.022,
		mouth: [0.032, 1],
		jaw: 0.06
	},
	// Long: narrow tilted eyes, straight fine brows, a slim nose.
	{
		eye: [0.0205, 0.0062, 0.2],
		brow: [-0.003, 0.2, 0.0032],
		nose: 0.0105,
		mouth: [0.0275, 1.2],
		jaw: 0.14
	},
	// Square: small deep-set eyes under a heavy brow, a broad flat mouth.
	{
		eye: [0.0148, 0.0068, -0.02],
		brow: [-0.0045, 0.02, 0.006],
		nose: 0.0175,
		mouth: [0.031, 0.8],
		jaw: 0.2
	}
] as const;

/** Whether hair this colour is white or grey. */
const silver = (color: number): boolean => rgb(color)[2] > 165;

/** A face can be painted at rest, saying "ah" or "oh", or with its eyes shut. */
export type Mouth = 'rest' | 'ah' | 'oh' | 'blink';

class Painter {
	private readonly l: Look;
	private readonly skin: Rgb;
	private readonly tide: Rgb;
	private readonly s: number;

	private readonly saying: Mouth;

	constructor(look: Look, saying: Mouth = 'rest') {
		this.l = look;
		this.saying = saying;
		this.skin = rgb(look.skin);
		this.tide = rgb(look.tide);
		this.s = look.seed * 31 + 5;
	}

	/** Neck to waist: a from the front (0) round to the back, + to the person's left. */
	torso(a: number, y: number): Texel {
		const { top, apron, necklace, skirt, legs, bib, lanyard, belt } = this.l;
		const x = a * 0.15;
		const across = Math.abs(a);
		const front = across < Math.PI / 2;
		const line = this.neckline(a);
		let c: Rgb;
		if (y > line) {
			c = this.chest(a, y, line);
			if (necklace !== undefined && front) {
				const at = 1.37 + 0.1 * across * across + 0.03 * across;
				if (Math.abs(y - at) < 0.006) c = rgb(necklace);
				if (across < 0.12 && within(y, at - 0.028, at)) c = times(rgb(necklace), 1.1);
			}
			return { c, a: 1 };
		}
		c = weave(top, x, y, this.s);
		c = shade(c, this.drape(a, y));
		c = this.placket(c, a, y, line);
		if (skirt && y < 1.05) c = weave(skirt, x, y, this.s + 2);
		if (skirt && belt !== undefined && within(y, 1.03, 1.062))
			c = across < 0.14 ? [214, 180, 104] : rgb(belt);
		if (bib) {
			// The bib narrows upwards in one straight line, with a strap from each corner.
			const edge = mix(0.86, 0.6, clamp01((y - 1.06) / 0.26));
			const round = front ? across : Math.PI - across;
			const strapAt = front ? 0.5 : mix(0.2, 0.66, clamp01((y - 1.16) / 0.26));
			const panel = mix(1.1, 0.24, clamp01((y - 1.06) / 0.12));
			if (front ? y < 1.31 && across < edge : y < 1.06 || (y < 1.18 && round < panel)) {
				c = shade(weave(legs, x, y, this.s + 1), folds(a * 1.4, y * 7, this.s + 22, 0.5));
				if (!front && (y > 1.168 || (y > 1.06 && round > panel - 0.06))) c = times(c, 1.2);
				if (front) {
					if (y > 1.298 || across > edge - 0.05) c = times(c, 1.2);
					const hit = mark(WAVE, 0.5 + a / 0.95, (y - 1.12) / 0.15);
					if (hit) c = hit === 2 ? FOAM : this.tide;
				}
			} else if (Math.abs(round - strapAt) < 0.085)
				c = times(rgb(legs.color), Math.abs(round - strapAt) > 0.05 ? 0.8 : 1.02);
			if (
				front
					? Math.abs(across - 0.5) < 0.06 && within(y, 1.288, 1.312)
					: Math.abs(round - 0.2) < 0.055 && within(y, 1.148, 1.17)
			)
				c = [226, 194, 116];
		}
		if (apron) {
			const edge = mix(0.92, 0.55, clamp01((y - 1.05) / 0.27));
			if (front && y < 1.325 && across < edge) {
				c = weave(apron, x, y, this.s + 3);
				if (y > 1.3 || across > edge - 0.06) c = rgb(apron.color);
			} else if (front ? Math.abs(across - 0.5) < 0.05 && y > 1.3 : false) c = rgb(apron.color);
			if (within(y, 1.03, 1.062)) c = rgb(apron.color);
			// Straps crossed behind.
			if (!front) {
				const strap = mix(0.12, 0.86, clamp01((y - 1.06) / 0.36));
				if (y > 1.06 && Math.abs(Math.PI - across - strap) < 0.07) c = rgb(apron.color);
			}
		}
		if (lanyard !== undefined && front) c = this.pass(c, across, y, lanyard);
		return { c, a: 1 };
	}

	private neckline(a: number): number {
		const across = Math.abs(a);
		const front = across < Math.PI / 2;
		return {
			crew: front ? 1.428 + 0.012 * smooth(0, 1.4, across) : 1.444,
			vee: front ? Math.min(1.444, 1.33 + 0.15 * across) : 1.444,
			collar: front ? Math.min(1.424, 1.398 + 0.03 * across) : 1.426,
			high: 1.482
		}[this.l.top.neck];
	}

	/** Bare neck and collarbones. */
	private chest(a: number, y: number, line: number): Rgb {
		const across = Math.abs(a);
		let c = shade(this.skin, 1 - 0.14 * smooth(1.45, 1.5, y));
		if (across < 1.5) {
			// Collarbones, and the hollow between.
			if (Math.abs(y - 1.418 - 0.02 * across) < 0.006 && across > 0.14) c = times(c, 1.09);
			if (across < 0.12 && within(y, 1.405, 1.43)) c = shade(c, 0.86);
		}
		return y < line + 0.01 ? shade(c, 0.94) : c;
	}

	/** How a shirt or coat hangs on the chest and back. */
	private drape(a: number, y: number): number {
		const across = Math.abs(a);
		let k = 1;
		// Pulled from the armpit, gathered at the waist.
		k *= folds(a * 2 + y * 6, y * 9 - across * 3, this.s, 0.7 * smooth(1.2, 1.08, y));
		k *= 1 - 0.14 * near(across, Math.PI / 2, 0.4) * smooth(1.0, 1.2, y) * smooth(1.31, 1.24, y);
		if (across > 2.2) {
			// The spine, and the blades either side.
			k *= 1 - 0.12 * near(across, Math.PI, 0.14) * smooth(1.4, 1.3, y);
			k *= 1 + 0.07 * spot(Math.PI - across, y, 0.5, 1.31, 0.32, 0.05, 0.6);
		}
		return k;
	}

	/** Collar points, a button band and a chest pocket, for a shirt with a collar; a ribbed neck for the rest. */
	private placket(c: Rgb, a: number, y: number, line: number): Rgb {
		const { top, bib, apron } = this.l;
		const across = Math.abs(a);
		if (top.neck !== 'collar') return y > line - 0.016 ? shade(c, 0.82) : c;
		if (across < 1.1 && y > line - 0.05) return times(rgb(top.color), y < line - 0.04 ? 0.66 : 1.1);
		if (bib || apron) return c;
		if (Math.abs(a) < 0.03 && within(part1(y * 13), 0.4, 0.62)) return times(c, 0.45);
		if (Math.abs(a - 0.12) < 0.025) return shade(c, 0.8);
		if (within(a, 0.42, 0.9) && within(y, 1.225, 1.305))
			if (a < 0.47 || a > 0.85 || y < 1.235 || y > 1.29) return shade(c, 0.78);
		return c;
	}

	private pass(c: Rgb, across: number, y: number, color: number): Rgb {
		const at = 0.05 + 0.45 * clamp01((y - 1.2) / 0.24);
		if (y > 1.2 && Math.abs(across - at) < 0.035) return rgb(color);
		if (across < 0.16 && within(y, 1.12, 1.2)) return y > 1.178 ? this.tide : [236, 232, 220];
		return c;
	}

	/** The shell worn over the chest and hips: a coat, or a shirt left out. */
	coat(a: number, y: number): Texel {
		const { coat, top, collar, props, bib } = this.l;
		if (!coat && !top.loose) return NOTHING;
		const x = a * 0.16;
		const across = Math.abs(a);
		const front = across < Math.PI / 2;
		const back = Math.PI - across;
		const behind = (a > 0 ? 1 : -1) * back;
		const g = coat ?? top;
		const tails = coat !== undefined && coat.hem < 0.82;
		const hem = coat ? (tails ? 0.8 : coat.hem) : collar?.kind === 'hood' ? 0.885 : 0.875;
		if (y < hem || (y > 1.448 && !(coat && !front))) return NOTHING;
		if (!coat) {
			const line = this.neckline(a);
			if (y > line) return NOTHING;
		}
		const gap = coat?.gap ?? 0;
		// Open coats part in a straight line, a little wider at the collar.
		const edge = gap + (coat?.style === 'lapel' ? 0.3 * clamp01((y - 1.22) / 0.2) : 0);
		if (gap && across < edge) return NOTHING;
		const block = coat?.block !== undefined && y > YOKE;
		let c = weave(block ? { ...g, color: coat.block! } : g, x, y, this.s + 4);
		c = shade(c, tails ? mix(1, this.drape(a, y), smooth(0.93, 1.04, y)) : this.drape(a, y));
		if (coat?.block !== undefined && within(y, YOKE - 0.019, YOKE)) c = this.tide;
		const wave = coat ? coat.waveBack : top.waveBack;
		if (wave !== undefined && !front) {
			const hit = mark(WAVE, 0.5 - behind / 2.2, (y - 1.02) / 0.29);
			if (hit) c = hit === 2 ? FOAM : rgb(wave);
		}
		if (!coat && top.wave !== undefined && front) {
			const hit = mark(WAVE, 0.5 + a / 1.55, (y - 1.105) / 0.185);
			if (hit) c = hit === 2 ? FOAM : rgb(top.wave);
		}
		if (coat) {
			if (coat.style === 'zip') {
				if (across < edge + 0.05) c = shade(c, 0.62);
				else if (across < edge + 0.09) c = times(c, 1.15);
			} else if (coat.style === 'cardigan') {
				if (across < edge + 0.17) c = times(rgb(coat.color), across > edge + 0.12 ? 0.7 : 1.12);
				if (within(a, edge + 0.03, edge + 0.1) && within(part1(y * 10), 0.4, 0.6))
					c = [244, 232, 205];
			} else if (coat.style === 'lapel' && front) {
				const wide = edge + 0.3 * clamp01((y - 1.19) / 0.12);
				if (y > 1.2 && across < wide) c = times(rgb(coat.color), across > wide - 0.06 ? 0.8 : 1.22);
				else if (across < edge + 0.05) c = times(c, 1.18);
			} else if (coat.style === 'vest') {
				// Reflective tape: two uprights and a belt of it.
				if (
					Math.abs(across - 0.98) < 0.1 ||
					Math.abs(back - 1.12) < 0.09 ||
					within(y, 0.955, 0.985)
				)
					c = [226, 224, 204];
				if (across < edge + 0.05) c = shade(c, 0.7);
			}
			if (front && coat.style !== 'vest' && within(across, 0.85, 1.35)) {
				// A welt pocket.
				if (within(y, 1.0, 1.01)) c = shade(c, 0.6);
				else if (within(y, 1.01, 1.02)) c = times(c, 1.12);
			}
			if (!front && tails && back < 0.03 && y < 1.0) c = shade(c, 0.6);
		} else if (collar?.kind === 'hood') {
			if (front && Math.abs(across - 0.14) < 0.035 && within(y, 1.3, 1.4))
				c = y < 1.315 ? this.tide : [238, 232, 216];
			// The pouch.
			const side = 0.85 - 0.3 * clamp01((y - 1.0) / 0.075);
			if (front && within(y, 0.945, 1.085) && across < side)
				c = across > side - 0.06 || y > 1.073 ? shade(c, 0.66) : times(c, 1.04);
		} else {
			c = this.placket(c, a, y, this.neckline(a));
			if (bib) c = rgb(this.l.legs.color);
		}
		if (props?.some(({ kind }) => kind === 'pack')) {
			const strap = props.find(({ kind }) => kind === 'pack')!;
			if (front && Math.abs(across - 0.82) < 0.1 && y > 1.09)
				c = times(rgb(strap.color), Math.abs(across - 0.82) > 0.065 ? 0.72 : 1.05);
		}
		if (tails) return { c, a: 1 };
		// A ribbed band on anything that zips or pulls on; a stripe on the rest.
		const ribbed = collar?.kind === 'hood' || (coat?.style === 'zip' && coat.hem > 0.88);
		if (ribbed && y < hem + 0.045) {
			c = times(rgb(g.color), part1(x * 34) < 0.5 ? 0.8 : 1);
			if (within(y, hem + 0.018, hem + 0.036)) c = this.tide;
			return { c, a: 1 };
		}
		return { c: edged(c, y - hem, this.tide, coat !== undefined), a: 1 };
	}

	/** Below the waist: a skirt, an apron, the tails of a long coat. */
	skirt(a: number, y: number): Texel {
		const { coat, skirt, apron } = this.l;
		const x = a * 0.19;
		const across = Math.abs(a);
		const hang = (g: Garment, seed: number, pleats: number): Rgb => {
			// Pleats run straight down, deeper towards the hem.
			const w = Math.sin(a * pleats + 0.8 * noise(a * 2, 1, seed));
			const deep = smooth(1.0, 0.65, y);
			return shade(
				weave(g, x, y, seed),
				w > 0.55 ? 1 + 0.12 * deep : w < -0.6 ? 1 - 0.26 * deep : 1
			);
		};
		if (coat && coat.hem < 0.82 && across > coat.gap && y > coat.hem && y < 0.92) {
			let c = hang(coat, this.s + 4, 5);
			const up = (y - coat.hem) / 0.3;
			if (coat.chart !== undefined && up < 1) {
				// Depth lines: three clean swells, wider apart as they climb.
				const swell = 0.05 * Math.sin(a * 4) + 0.03 * Math.sin(a * 2 + 1);
				if ([0.2, 0.36, 0.58].some((at, i) => Math.abs(up - at - swell * (1 + 0.5 * i)) < 0.026))
					c = rgb(coat.chart);
			}
			if (across < coat.gap + 0.05) c = times(c, 1.18);
			if (Math.PI - across < 0.035) c = shade(c, 0.55);
			return { c: edged(c, (y - coat.hem) * 0.75, this.tide), a: 1 };
		}
		if (apron && across < 1.3 && y > apron.hem) {
			let c = hang(apron, this.s + 3, 4);
			if (across > 1.25) c = shade(c, 0.7);
			// A pocket across the front.
			if (across < 0.5 && within(y, 0.83, 0.95))
				c = across > 0.44 || y > 0.935 || y < 0.844 ? this.tide : shade(rgb(apron.color), 0.92);
			return { c: edged(c, (y - apron.hem) * 0.75, this.tide), a: 1 };
		}
		if (!skirt || y < skirt.hem) return NOTHING;
		const c = hang(skirt, this.s + 2, 7);
		const up = (y - skirt.hem) / 0.14;
		if (skirt.second !== undefined && skirt.cloth === undefined) {
			// The tide comes in along the hem.
			const hit = mark(RIPPLE, part1((a / Math.PI) * 5 + 5), up);
			if (hit) return { c: hit === 2 ? FOAM : rgb(skirt.second), a: 1 };
		}
		return { c: edged(c, (y - skirt.hem) * 0.75, this.tide), a: 1 };
	}

	/** Trousers up to the waistband, or a bare leg, and a boot. The two legs meet at -45 degrees, front and back. */
	leg(a: number, y: number): Texel {
		const { legs, shoes, belt, bib, skirt } = this.l;
		const x = a * 0.07;
		const cuff = legs.cuff ?? 0.075;
		// Boots go over narrow trousers and up inside wide ones.
		if (shoes.kind === 'boot' && y < (legs.wide ? cuff : 0.27)) {
			let c = shade(rgb(shoes.color), folds(a * 1.2, y * 22, this.s + 3, 0.6));
			if (legs.wide) return { c, a: 1 };
			if (y > 0.248) c = this.tide;
			else if (y > 0.238) c = shade(c, 0.6);
			else if (Math.abs(a) < 0.34 && part1(y * 32) < 0.4) c = [226, 214, 188];
			return { c, a: 1 };
		}
		if (y < cuff) {
			let c = shade(
				this.skin,
				1 - 0.13 * near(Math.abs(a), Math.PI, 1.1) - 0.22 * near(y, cuff, 0.02)
			);
			if (Math.abs(a) < 0.9 && within(y, 0.45, 0.462)) c = shade(c, 0.85);
			if (shoes.kind === 'sandal' && Math.abs(y - 0.115) < 0.009) c = rgb(shoes.color);
			else if (shoes.kind === 'trainer' && (y < 0.125 || cuff < 0.2))
				// White socks, coloured ones, or none to be seen.
				c = [
					[232, 228, 216] as Rgb,
					cuff > 0.2 && y < 0.112 ? ([232, 228, 216] as Rgb) : this.tide,
					y < 0.1 ? shade(rgb(shoes.color), 0.8) : c
				][this.l.seed % 3];
			return { c, a: 1 };
		}
		const g = legs;
		let c = weave(g, x, y, this.s + 1);
		// Creased behind the knee, at the ankle and from the crotch; a pressed light down the shin.
		const bend = Math.max(
			near(y, 0.47, 0.12),
			0.9 * near(y, cuff + 0.04, 0.1),
			0.8 * near(y, 0.84, 0.08)
		);
		c = shade(c, folds(a * 1.1, y * 15 + a * 1.4, this.s + 6, bend > 0.35 ? 0.6 * bend : 0));
		// One fold at the knee, on some.
		if (
			hash(this.s, 3, 5) > 0.45 &&
			within(a, -0.35, 0.4) &&
			Math.abs(y - 0.468 - 0.012 * a) < 0.0035
		)
			c = shade(c, 0.88);
		const lit = near(a, 0.2, 0.75);
		if (legs.cloth === 'denim') c = blend(c, [206, 216, 222], 0.2 * lit * near(y, 0.66, 0.24));
		else c = times(c, 1 + 0.07 * lit);
		c = shade(c, 1 - 0.2 * near(a, -1.57, 0.9) * smooth(0.2, 0.7, y) * smooth(0.92, 0.82, y));
		if (legs.stripe && Math.abs(a - 1.57) < 0.2) c = this.tide;
		else if (Math.abs(a - 1.57) < 0.06) c = shade(c, 0.78);
		if (legs.cargo && within(a, 0.9, 2.25) && within(y, 0.54, 0.68)) {
			const rim = a < 1.0 || a > 2.15 || y < 0.551 || y > 0.668 || within(y, 0.632, 0.642);
			c = rim ? shade(c, 0.66) : times(c, 1.08);
		}
		if (!bib && !skirt) {
			// The fly, a slanted pocket, a patch pocket behind.
			if (y > 0.88 && within(a, -0.82, -0.72)) c = shade(c, 0.74);
			if (within(a, 0.25, 1.3) && Math.abs(y - 0.995 + 0.05 * (a - 0.25)) < 0.006)
				c = shade(c, 0.68);
			const [p, q] = [Math.abs(Math.abs(a) - 2.75), within(y, 0.875, 0.955)];
			if (Math.abs(a) > 2.3 && a > 0 && q && p < 0.4 && (p > 0.31 || y > 0.945 || y < 0.885))
				c = shade(c, 0.7);
			if (y > 1.002) {
				c = belt === undefined ? times(rgb(g.color), y > 1.03 ? 0.72 : 0.9) : rgb(belt);
				if (belt !== undefined && within(a, -0.85, -0.45)) c = [222, 188, 110];
			}
		}
		const up = y - cuff;
		if (cuff > 0.2 || legs.wide) c = edged(c, up, this.tide);
		else if (up < 0.03 && legs.cuff !== undefined) c = up < 0.022 ? times(c, 1.25) : shade(c, 0.65);
		else if (up < 0.01) c = shade(c, 0.7);
		return { c, a: 1 };
	}

	arm(a: number, y: number): Texel {
		const { top, coat, collar } = this.l;
		const x = a * 0.045;
		const sleeved = coat?.sleeves ?? false;
		const cover = sleeved ? coat! : top;
		const end = sleeved ? SLEEVE_END.long : SLEEVE_END[top.sleeve];
		const under = near(a, -1.57, 1.1);
		if (y < end) {
			let c = shade(this.skin, 1 - 0.16 * under - 0.2 * near(y, end, 0.018));
			if (Math.abs(y - 1.135) < 0.006 && Math.abs(a) < 0.6) c = shade(c, 0.85);
			return { c, a: 1 };
		}
		const block = sleeved && coat!.block !== undefined && y > YOKE;
		let c = weave(block ? { ...cover, color: coat!.block! } : cover, x, y, this.s + 4);
		const bend = Math.max(near(y, 1.135, 0.1), 0.7 * near(y, end + 0.05, 0.07));
		c = shade(c, folds(a * 1.3, y * 19 + a, this.s + 12, bend) * (1 - 0.16 * under));
		if (sleeved && coat!.block !== undefined && within(y, YOKE - 0.019, YOKE)) c = this.tide;
		const up = y - end;
		if (sleeved && coat!.rings !== undefined)
			return { c: up < 0.075 && Math.floor(up / 0.0095) % 3 === 1 ? rgb(coat!.rings) : c, a: 1 };
		const ribbed = collar?.kind === 'hood' || (sleeved && coat!.style === 'zip');
		if (ribbed && up < 0.04) {
			c = times(rgb(cover.color), part1(x * 55) < 0.5 ? 0.8 : 1);
			return { c: within(up, 0.018, 0.034) ? this.tide : c, a: 1 };
		}
		if (top.sleeve === 'rolled' && !sleeved)
			return { c: up < 0.045 ? times(c, up > 0.036 ? 0.62 : 1.1) : c, a: 1 };
		// The armhole of a vest, drawn on the shoulder where the two meet.
		if (coat?.style === 'vest' && y > 1.338)
			return { c: shade(rgb(coat.color), y < 1.348 ? 0.6 : 1), a: 1 };
		return { c: edged(c, up, this.tide, sleeved || top.sleeve === 'long'), a: 1 };
	}

	/** a runs from the thumb's edge (0) over the back of the hand to the little finger and round by the palm. */
	hand(a: number, y: number): Texel {
		let c = shade(this.skin, a < 0 ? 0.92 : 1);
		// Gaps between the fingers on both sides, knuckles over them.
		const at = Math.cos(a);
		if (y < 0.782 && [-0.5, 0.02, 0.54].some((k) => Math.abs(at - k) < 0.1)) c = shade(c, 0.85);
		else if (a > 0 && within(y, 0.782, 0.792)) c = times(c, 1.08);
		return { c, a: 1 };
	}

	/** u from heel to toe, v round from one side of the sole over the top to the other. */
	foot(u: number, v: number): Texel {
		const { shoes } = this.l;
		const over = near(v, 0.5, 0.5);
		const upper = times(rgb(shoes.color), 0.94 + 0.12 * near(v, 0.42, 0.2) * near(u, 0.72, 0.25));
		const laced = within(u, 0.44, 0.7) && over > 0.72 && part1(u * 13) < 0.45;
		if (shoes.kind === 'trainer') {
			if (over < 0.07) return { c: [120, 116, 108], a: 1 };
			if (over < 0.2) return { c: [238, 234, 222], a: 1 };
			if (laced) return { c: [240, 236, 224], a: 1 };
			if (over < 0.76 && Math.abs(u - 0.4 - (over - 0.5) * 0.35) < 0.05)
				return { c: this.tide, a: 1 };
			return { c: u > 0.84 || u < 0.12 ? shade(upper, 0.78) : upper, a: 1 };
		}
		if (over < 0.17) return { c: [82, 64, 50], a: 1 };
		if (shoes.kind === 'sandal') {
			const strap = Math.abs(u - 0.62) < 0.07 || Math.abs(u - 0.3) < 0.055;
			const toes = u > 0.88 && Math.abs(part1(v * 11) - 0.5) < 0.16;
			return { c: strap ? upper : shade(this.skin, toes ? 0.62 : 0.95), a: 1 };
		}
		if (laced) return { c: [226, 214, 188], a: 1 };
		return { c: Math.abs(u - 0.78) < 0.02 ? shade(upper, 0.62) : upper, a: 1 };
	}

	// ------------------------------------------------------------------ the head

	head(a: number, y: number): Texel {
		const { face, hair, glasses } = this.l;
		const kind = FACES[(face.shape ?? this.l.seed) % 4];
		const smile = face.smile ?? 0.6;
		// Metres across the face from its middle, on a flat front.
		const x = Math.sin(clamp01(Math.abs(a) / 1.57) * 1.57) * 0.082 * Math.sign(a);
		const ax = Math.abs(x);
		// Deep skins need a lighter front and stronger features to read across the avenue.
		const deep = 1 - smooth(230, 420, this.skin[0] + this.skin[1] + this.skin[2]);
		// Painted lighter under a brim, or its shadow swallows the eyes.
		const brim = this.l.hat ? 0.2 * smooth(1.578, 1.604, y) : 0;
		const skin = times(
			this.skin,
			(1 + (0.05 + 0.3 * deep) * smooth(1.25, 0.7, Math.abs(a))) * (1 + brim)
		);
		let c: Rgb = skin;
		const blood: Rgb = [skin[0] * 1.05, skin[1] * 0.78, skin[2] * 0.75];
		const roots = rgb(hair.kind === 'wrap' || hair.kind === 'bald' ? 0x33251f : hair.color);
		c = shade(c, 1 - 0.12 * smooth(1.52, 1.49, y));
		if (Math.abs(a) < 1.6) {
			// Cheeks: warm, with a light on the bone and a turn of shade under it.
			c = blend(c, blood, (0.6 - 0.25 * deep) * spot(ax, y, 0.043, 1.582, 0.021, 0.015, 0.6));
			c = times(c, 1 + 0.09 * spot(ax, y, 0.046, 1.6, 0.016, 0.008, 0.5));
			c = times(c, 1 + 0.06 * spot(ax, y, 0, 1.668, 0.04, 0.016, 0.7));
			c = shade(c, 1 - 0.17 * spot(ax, y, 0.031, 1.631, 0.021, 0.01, 0.6));
			c = shade(c, 1 - (0.02 + 0.5 * kind.jaw) * smooth(0.05, 0.076, ax) * smooth(1.595, 1.545, y));
			if (face.freckles && within(y, 1.578, 1.602) && ax < 0.056)
				if (hash(Math.round(x * 330), Math.round(y * 290), this.s) > 0.76) c = shade(c, 0.8);
			// The nose: shaded on one side only, a lit tip, two nostrils and the shadow it drops.
			const nose = kind.nose;
			if (within(y, 1.57, 1.612) && within(x, nose * 0.4, nose * (1.45 - (y - 1.57) * 14)))
				c = shade(c, 0.95);
			c = times(c, 1 + 0.14 * spot(x, y, -0.001, 1.581, 0.0075, 0.008, 0.6));
			if (within(y, 1.5645, 1.5705)) {
				if (within(ax, nose * 0.35, nose * 0.95)) c = shade(skin, 0.5);
				else if (ax < nose * 1.25) c = shade(c, 0.76);
			}
			if (face.age > 0.45) c = this.lines(c, ax, y, (face.age - 0.3) * 0.24);
			c = this.eye(c, x, ax, y, kind.eye, smile, skin);
			// Brows: up and outward.
			const [lift, slope, thick] = kind.brow;
			const brow =
				1.6455 +
				lift +
				(face.raise ?? 0) +
				(x > 0 ? (face.cock ?? 0) : 0) +
				(slope + (face.brow ?? 0)) * (Math.min(ax, 0.041) - 0.018) -
				0.25 * Math.max(0, ax - 0.041);
			if (
				within(ax, 0.014, 0.054) &&
				Math.abs(y - brow) < (thick + 0.0012) * (ax > 0.045 ? 0.6 : 1)
			)
				c = blend(c, times(roots, roots[0] > 150 ? 0.55 : deep > 0.5 ? 0.5 : 0.75), 0.95);
			if (glasses) {
				const lens = Math.hypot((ax - 0.0335) / 0.0235, (y - 1.6195 - (face.raise ?? 0)) / 0.0185);
				if (lens < 0.84 && glasses.dark) c = y > 1.6245 ? [92, 114, 126] : [44, 54, 66];
				else if (within(lens, 0.84, 1.1) || (ax < 0.013 && within(y, 1.622, 1.6262)))
					c = rgb(glasses.color);
			}
			if (face.beard) c = this.beard(c, a, ax, y, roots);
			c = this.mouth(c, x, y, kind.mouth, smile, deep);
		}
		if (glasses && within(Math.abs(a), 0.76, 1.62) && Math.abs(y - 1.624) < 0.0022)
			c = rgb(glasses.color);
		// Ears, painted where the head turns.
		if (spot(Math.abs(a), y, 1.68, 1.603, 0.17, 0.026, 0.1) > 0.5) {
			c = blend(this.skin, blood, 0.35);
			if (spot(Math.abs(a), y, 1.64, 1.605, 0.08, 0.014, 0.1) > 0.5) c = shade(c, 0.66);
		} else if (spot(Math.abs(a), y, 1.72, 1.601, 0.22, 0.031, 0.1) > 0.5) c = shade(c, 0.74);
		if (hair.kind === 'bald') {
			// A shaved head still shows where the hair grows, and shines on top.
			if (y > 1.685 - 0.075 * smooth(0.9, 1.5, Math.abs(a))) c = blend(c, roots, 0.13);
			if (spot(a, y, -0.5, 1.712, 0.34, 0.009, 0.3) > 0.5) c = times(c, 1.32);
		} else {
			// The roots, so the hair layer never shows bare scalp; then two soft pixels of hairline.
			const over = y - this.hairLine(a);
			if (over > 0.004) c = times(roots, 0.84);
			else if (over > -0.004) c = blend(c, roots, 0.6);
			else if (over > -0.01) c = shade(blend(c, roots, 0.18), 0.92);
		}
		return { c, a: 1 };
	}

	/** Laughter lines, crow's feet, a line across the brow. */
	private lines(c: Rgb, ax: number, y: number, k: number): Rgb {
		if (Math.abs(ax - 0.029 - (1.578 - y) * 0.45) < 0.0022 && within(y, 1.548, 1.578))
			return shade(c, 1 - k);
		if (Math.abs(ax - 0.055) < 0.004 && Math.abs(Math.abs(y - 1.622) - (ax - 0.051)) < 0.002)
			return shade(c, 1 - k);
		if (within(y, 1.667, 1.671) && ax < 0.034) return shade(c, 1 - k * 0.8);
		if (within(ax, 0.02, 0.044) && within(y, 1.603, 1.6065)) return shade(c, 1 - k * 0.8);
		return c;
	}

	/** A heavy upper lid, a warm white, a big iris with a glint, and a lower lid the smile pushes up. */
	private eye(
		c: Rgb,
		x: number,
		ax: number,
		y: number,
		shape: readonly number[],
		smile: number,
		skin: Rgb
	): Rgb {
		const { face } = this.l;
		const [half, tall, tilt] = [shape[0] * 1.16, shape[1] * 1.3 * (face.open ?? 1), shape[2]];
		const middle = 0.0325;
		const [ex, ey] = [ax - middle, y - 1.6195 - (face.raise ?? 0) - tilt * (ax - middle)];
		const open = tall * Math.sqrt(Math.max(0, 1 - (ex / half) ** 2)) * mix(1, 0.86, face.age);
		// A heavy lid comes down over the eye.
		const lid = open * (1 - 0.75 * (face.lids ?? 0));
		if (this.saying === 'blink') {
			// Shut: the lid all the way down, and the lashes along its edge.
			const edge = -0.3 * tall * Math.sqrt(Math.max(0, 1 - (ex / half) ** 2));
			if (Math.abs(ex) < half + 0.002 && Math.abs(ey - edge) < 0.0022) return [40, 28, 25];
			return Math.abs(ey) < open ? shade(skin, 0.9) : c;
		}
		if (face.lids && within(ey, lid + 0.003, open + 0.004)) return shade(skin, 0.86);
		if (ey < lid && ey > -open * mix(0.95, 0.6, smile)) {
			if (Math.hypot(x - Math.sign(x) * middle + 0.0032, ey - 0.0028) < 0.0021)
				return [250, 248, 240];
			if (Math.abs(ex + 0.0008) < 0.0072)
				return Math.abs(ex + 0.0008) < 0.0034 ? [26, 20, 18] : rgb(face.eyes ?? 0x5a3a22);
			return blend([228, 218, 204], skin, 0.2);
		}
		if (Math.abs(ex) < half + 0.003 && ey > 0 && ey < lid + 0.0062) return [40, 28, 25];
		if (Math.abs(ex) < half && ey < 0 && ey > -open - 0.003) return shade(c, 0.8);
		return c;
	}

	/** The corners go up; the lower lip catches the light; a grin shows teeth. */
	private mouth(
		c: Rgb,
		x: number,
		y: number,
		[wide, full]: readonly number[],
		smile: number,
		deep: number
	): Rgb {
		const { face } = this.l;
		const ax = Math.abs(x);
		const bearded = face.beard === 'full';
		const lip: Rgb =
			face.lips === undefined
				? deep > 0.5
					? [this.skin[0] * 0.98, this.skin[1] * 0.74, this.skin[2] * 0.76]
					: [this.skin[0] * 0.83, this.skin[1] * 0.68, this.skin[2] * 0.66]
				: rgb(face.lips);
		const reach = wide * (face.wide ?? 1) * (1 + 0.14 * smile) * (bearded ? 0.8 : 1);
		if (this.saying === 'ah' || this.saying === 'oh') {
			// Open: teeth above, a tongue below, the dark between.
			const [w, h, middle] =
				this.saying === 'ah' ? [reach * 0.86, 0.0125, 1.5415] : [reach * 0.52, 0.0115, 1.5405];
			const q = Math.hypot(x / w, (y - middle) / h);
			if (q < 1) {
				const at = (y - middle) / h;
				if (this.saying === 'ah' && at > 0.38) return [244, 238, 226];
				return at < -0.42 ? [168, 78, 74] : [54, 22, 24];
			}
			if (Math.hypot(x / (w + 0.0042), (y - middle) / (h + 0.0046)) < 1)
				return y > middle ? shade(lip, 0.88) : times(lip, 1.12);
			return c;
		}
		const up = 0.0155 * smile * (1 + (face.crook ?? 0) * Math.sign(x));
		if (ax > reach)
			return smile > 0.5 && !bearded && ax < reach + 0.004 && Math.abs(y - 1.544 - up) < 0.004
				? shade(c, 0.78)
				: c;
		const m = y - 1.5425 - up * (ax / reach) ** 2;
		const f = Math.sqrt(1 - (ax / reach) ** 2);
		if (face.grin) {
			const [top, low] = [0.0035, -0.0095 * f];
			if (within(m, low, top))
				return ax > reach * 0.82
					? shade(lip, 0.5)
					: m < low * 0.72
						? shade(lip, 0.6)
						: [244, 238, 226];
			if (within(m, top, top + 0.0042 * f)) return shade(lip, 0.92);
			if (within(m, low - (bearded ? 0.003 : 0.0058) * f, low))
				return times(lip, bearded ? 0.85 : 1.12);
			return c;
		}
		if (Math.abs(m) < 0.0026) return shade(lip, 0.36);
		if (within(m, 0, 0.006 * f * full)) return shade(lip, 0.9);
		if (within(m, -0.0088 * f * full, 0)) return times(lip, bearded ? 1.05 : 1.18);
		return !bearded && within(m, -0.0145, -0.0088) && ax < 0.013 ? shade(c, 0.84) : c;
	}

	/** A beard that curves down off the cheek, joins the moustache, and thins out at its edge. */
	private beard(c: Rgb, a: number, ax: number, y: number, roots: Rgb): Rgb {
		const { beard } = this.l.face;
		const cheek = 1.5655 + 17 * Math.max(0, ax - 0.032) ** 2;
		const lip = ax < 0.034 && within(y, 1.552, 1.5655 - ax * 0.1);
		if (beard === 'moustache') return lip ? times(roots, 0.95) : c;
		const inside = lip ? 0.02 : cheek - y;
		if (inside < 0) return c;
		if (beard === 'stubble') return blend(c, roots, inside < 0.006 ? 0.1 : 0.22);
		if (inside < 0.0075 && hash(Math.round(a * 26), Math.round(y * 290), 5) > inside * 120)
			return blend(c, roots, 0.45);
		// Combed downwards, in clumps.
		const clump = noise(a * 16, y * 30, this.s);
		return times(roots, clump > 0.62 ? 1.22 : clump < 0.35 ? 0.8 : 1);
	}

	/** The lower edge of the hair at angle a. */
	private hairLine(a: number): number {
		const [front, temple, side, nape] = {
			short: [1.688, 1.67, 1.636, 1.568],
			parted: [1.68, 1.664, 1.622, 1.53],
			curls: [1.69, 1.668, 1.6, 1.52],
			bob: [1.664, 1.64, 1.53, 1.505],
			long: [1.685, 1.66, 1.54, 1.47],
			locs: [1.692, 1.67, 1.6, 1.47],
			braid: [1.69, 1.668, 1.64, 1.53],
			tied: [1.692, 1.672, 1.64, 1.54],
			bun: [1.682, 1.664, 1.634, 1.56],
			wrap: [1.67, 1.665, 1.638, 1.56],
			bald: [2, 2, 2, 2]
		}[this.l.hair.kind];
		const b = Math.abs(a);
		const at =
			b < 0.75
				? mix(front, temple, smooth(0.25, 0.75, b))
				: b < 1.25
					? mix(temple, side, smooth(0.75, 1.2, b))
					: b < 1.9
						? side
						: mix(side, nape, smooth(1.9, 2.4, b));
		const { kind } = this.l.hair;
		// The brow shows higher where the hair is parted.
		return at + (kind === 'parted' || kind === 'bun' ? 0.014 * near(a, 0.4, 0.35) : 0);
	}

	/** Hair in clumps of three values, with a broken band of light round the crown. */
	private lock(a: number, y: number): Rgb {
		const { kind, color } = this.l.hair;
		const c = rgb(color);
		if (kind === 'curls') {
			// Round clumps, each lit on top and dark underneath, never in rows.
			let [best, lit, tone] = [9, 9, 0];
			const [cu, cv] = [Math.floor(a * 4.2), Math.floor(y * 48)];
			for (let i = cu - 1; i <= cu + 1; i++)
				for (let j = cv - 1; j <= cv + 1; j++) {
					const at = [i + 1.2 * hash(i, j, this.s) - 0.1, j + 1.2 * hash(j, i, 9) - 0.1];
					const [dx, dy] = [a * 4.2 - at[0], y * 48 - at[1]];
					const d = Math.hypot(dx, dy);
					if (d < best) [best, lit, tone] = [d, Math.hypot(dx, dy - 0.22), hash(i, j, 4)];
				}
			return times(c, (lit < 0.3 ? 1.26 : best > 0.52 ? 0.74 : 1) * mix(0.94, 1.06, tone));
		}
		if (kind === 'locs') {
			const strand = Math.abs(part1(a * 4.2) - 0.5);
			return times(c, strand < 0.14 ? 1.28 : strand > 0.4 ? 0.62 : 1);
		}
		// A side parting.
		if ((kind === 'bob' || kind === 'bun') && y > 1.66 && Math.abs(a - 0.42) < 0.055)
			return times(c, kind === 'bun' ? 0.56 : 0.68);
		if (silver(color) && noise(a * 7, y * 5, this.s) < 0.4) return times(c, 0.83);
		const back = kind === 'bun' || kind === 'tied' || kind === 'braid';
		const n = noise(a * 7 + (back ? y * 30 : 0), y * 5, this.s);
		const shine = near(y, 1.708 + 0.008 * Math.sin(a * 3), 0.013) > 0.2 && n > 0.36;
		return blend(
			times(c, shine ? 1.3 : n > 0.62 ? 1.14 : n < 0.34 ? 0.74 : 1),
			[150, 150, 160],
			shine ? 0.16 : 0
		);
	}

	hair(a: number, y: number): Texel {
		const { hair, hat, tide } = this.l;
		if (hat?.kind === 'captain' && y > 1.71) return NOTHING;
		if (hat?.kind === 'cap' && y > 1.668 - 0.012 * smooth(1.2, 2.6, Math.abs(a))) {
			let c = rgb(hat.color);
			if (Math.abs(part1((a + 7) / (Math.PI / 3)) - 0.5) < 0.035) c = shade(c, 0.76);
			if (y < 1.678) c = rgb(tide);
			// Two lines of swell on the front.
			const swell = 0.0055 * Math.sin(a * 13);
			if (Math.abs(a) < 0.48 && [1.7, 1.716].some((at) => Math.abs(y - at - swell) < 0.0036))
				c = FOAM;
			return { c, a: 1 };
		}
		if (hat?.kind === 'straw' && y > 1.672) {
			const plait = (Math.floor(y * 150) + Math.floor(a * 9)) % 2;
			return { c: y < 1.706 ? rgb(tide) : times(rgb(hat.color), plait ? 1.05 : 0.88), a: 1 };
		}
		if (hair.kind === 'bald') return NOTHING;
		if (hair.kind === 'wrap') {
			// Wound cloth: broad bands crossing over the brow.
			const turn = part1((y - 1.6) * 15 + 0.55 * Math.abs(a) * (a > 0 ? 1 : -0.6));
			let c = times(rgb(hair.color), turn < 0.14 ? 0.76 : turn < 0.55 ? 1.08 : 1);
			if (Math.abs(y - 1.684 - 0.02 * a) < 0.009) c = rgb(tide);
			return { c, a: y > this.hairLine(a) ? 1 : 0 };
		}
		// A few broad points, not a saw.
		const chunk = Math.abs(part1(a * 1.9 + hash(1, 1, this.s)) - 0.5) - 0.25;
		const ragged = { bun: 0.034, bob: 0.008, short: 0.02, parted: 0.02, long: 0.02 } as const;
		const cut = this.hairLine(a) + chunk * (ragged[hair.kind as 'bob'] ?? 0.006);
		// Curls end in round bumps.
		const bumps = 0.02 - 0.03 * Math.abs(Math.sin(a * 3.4 + 0.7));
		const edge = hair.kind === 'curls' ? this.hairLine(a) + bumps : cut;
		// Loose strands at the temples.
		const strand = hair.kind === 'bun' && !hat && Math.abs(Math.abs(a) - 1.12) < 0.05 && y > 1.588;
		return { c: this.lock(a, y), a: y > edge || strand ? 1 : 0 };
	}

	/** Hair hanging behind: x from -1 to 1 across it. */
	back(x: number, y: number): Texel {
		const { kind } = this.l.hair;
		const ax = Math.abs(x);
		const c = this.lock(x * 1.6, y);
		if (kind === 'long')
			return {
				c,
				a: y > 1.27 + 0.05 * ax + 0.05 * Math.abs(part1(x * 2.5) - 0.5) && ax < 0.94 ? 1 : 0
			};
		if (kind === 'locs') {
			// Twisted ropes, a gold ring on some.
			if (within(y, 1.325, 1.348) || (within(y, 1.4, 1.42) && x > 0))
				return { c: [222, 188, 110], a: 1 };
			const twist = part1(y * 26 + x * 1.2);
			return {
				c: times(rgb(this.l.hair.color), twist < 0.25 ? 0.82 : twist < 0.6 ? 1.12 : 1),
				a: 1
			};
		}
		if (kind === 'braid') {
			const wide = 0.19 + 0.06 * Math.abs(Math.sin(y * 62));
			const plait = part1((y + ax * 0.09) * 20);
			if (y < 1.265) return { c: this.tide, a: ax < 0.15 && y > 1.24 ? 1 : 0 };
			return {
				c: times(rgb(this.l.hair.color), plait < 0.3 ? 0.68 : plait < 0.65 ? 1.4 : 1),
				a: ax < wide && y < 1.57 ? 1 : 0
			};
		}
		if (kind === 'tied') {
			if (within(y, 1.548, 1.572) && ax < 0.26) return { c: this.tide, a: 1 };
			return { c, a: ax < mix(0.08, 0.34, smooth(1.3, 1.48, y)) && within(y, 1.32, 1.6) ? 1 : 0 };
		}
		return NOTHING;
	}

	bun(u: number, v: number): Texel {
		if (this.l.hair.kind !== 'bun') return NOTHING;
		const turn = part1(u * 3 + v * 2);
		if (v < 0.12) return { c: this.tide, a: 1 };
		return {
			c: times(rgb(this.l.hair.color), turn < 0.25 ? 0.7 : turn < 0.5 ? 1.5 : 1),
			a: 1
		};
	}

	/** A captain's cap: v up the band and over the crown, u round it with the front in the middle. */
	hat(u: number, v: number): Texel {
		const { hat, tide } = this.l;
		if (hat?.kind !== 'captain') return NOTHING;
		const front = Math.abs(u - 0.5);
		if (v < 0.34) return { c: v > 0.27 || v < 0.04 ? rgb(tide) : [44, 58, 84], a: 1 };
		// A gold shell for a badge.
		if (Math.hypot((v - 0.5) / 0.115, front / 0.062) < 1)
			return { c: times(rgb(tide), Math.floor(u * 36) % 2 ? 1.08 : 0.78), a: 1 };
		return { c: times(rgb(hat.color), v < 0.42 ? 0.8 : v < 0.7 ? 0.95 : 1.02), a: 1 };
	}

	brim(u: number, v: number): Texel {
		const { hat, tide } = this.l;
		if (!hat) return NOTHING;
		if (hat.kind !== 'straw') {
			// Over the peak, round its lip and back underneath.
			const c = hat.kind === 'captain' ? ([44, 58, 84] as Rgb) : rgb(hat.color);
			if (v > 0.66) return { c: shade(c, 0.62), a: 1 };
			return { c: within(v, 0.24, 0.36) ? rgb(tide) : times(c, v < 0.24 ? 1.05 : 1.3), a: 1 };
		}
		const c = times(rgb(hat.color), (Math.floor(v * 13) + Math.floor(u * 36)) % 2 ? 1.02 : 0.86);
		return { c: v > 0.93 ? shade(c, 0.74) : c, a: 1 };
	}

	/** A hood, a scarf or a standing collar: v from its outside foot over the top to the inside. */
	collar(u: number, v: number): Texel {
		const look = this.l;
		const { collar, coat } = look;
		if (!collar) return NOTHING;
		const a = (u - 0.5) * 2 * Math.PI;
		const across = Math.abs(a);
		if (collar.kind === 'stand') {
			const open = Math.max(0.42, coat?.gap ?? 0);
			if (across < open) return NOTHING;
			let c = v > 0.52 ? shade(rgb(collar.second ?? collar.color), 0.86) : rgb(collar.color);
			if (within(v, 0.4, 0.5)) c = this.tide;
			return { c, a: 1 };
		}
		if (collar.kind === 'scarf') {
			const band = part1(a * 1.3 + v * 1.4);
			const c = rgb(
				band < 0.36 ? (collar.second ?? look.tide) : band < 0.44 ? look.tide : collar.color
			);
			return { c: shade(c, part1(v * 3 + a * 0.35) < 0.2 ? 0.7 : v > 0.75 ? 0.75 : 1), a: 1 };
		}
		if (across < 0.2) return NOTHING;
		let c = weave(collar, a * 0.13, v * 0.16, this.s + 8);
		c = v > 0.7 ? shade(c, 0.62) : shade(c, folds(a * 1.7, v * 4, this.s + 8, 0.6));
		if (collar.second !== undefined && v > 0.7) c = rgb(collar.second);
		return { c: across < 0.27 ? shade(c, 0.7) : c, a: 1 };
	}

	// ------------------------------------------------------------------ what they carry

	/** Each thing has a share of the strip, in order: u and v are 0 to 1 within that share. */
	prop(s: number, v: number): Texel {
		const props = this.l.props ?? [];
		if (!props.length) return NOTHING;
		const i = Math.min(props.length - 1, Math.floor(s * props.length));
		const { kind, color, second } = props[i];
		let u = s * props.length - i;
		if (['satchel', 'tube', 'lute'].includes(kind)) {
			// The last of its share is the strap.
			if (u > 0.9) return { c: rgb(kind === 'satchel' ? color : 0x6f4d36), a: 1 };
			u /= 0.88;
		}
		const c = rgb(color);
		const other = second === undefined ? this.tide : rgb(second);
		const solid = (q: Rgb): Texel => ({ c: q, a: 1 });
		switch (kind) {
			case 'pack': {
				// u 0.5 is against the back, 0 and 1 the outside.
				const out = Math.min(u, 1 - u);
				if (v > 0.8) return solid(v > 0.92 ? shade(c, 0.7) : times(c, 1.12));
				if (within(v, 0.74, 0.8)) return solid(shade(c, 0.6));
				if (out < 0.035 && within(v, 0.5, 0.86)) return solid(other);
				if (out < 0.17 && within(v, 0.16, 0.5))
					return solid(out > 0.145 || v > 0.46 ? shade(c, 0.66) : times(c, 1.08));
				return solid(v < 0.1 ? shade(c, 0.66) : c);
			}
			case 'tube':
				if (v < 0.12 || v > 0.88) return solid(other);
				if (within(v, 0.14, 0.18) || within(v, 0.82, 0.86)) return solid([222, 188, 110]);
				return solid(shade(c, folds(u * 3, v * 3, this.s, 0.3)));
			case 'lute': {
				// u 0.25 is outwards: the ribs of a shell run up to the neck.
				if (v > 0.52)
					return solid(
						v > 0.89 ? [92, 62, 48] : part1(v * 16) < 0.16 ? [222, 188, 110] : [128, 88, 62]
					);
				const rib = part1(u * 12);
				const tone = rib < 0.22 ? 0.6 : rib < 0.6 ? 1.16 : 1;
				const ring = within(v, 0.36, 0.4) || within(v, 0.16, 0.185);
				return solid(ring ? other : times(c, tone));
			}
			case 'basket':
				if (v < 0.5) {
					const cane = (Math.floor(u * 16) + Math.floor(v * 18)) % 2;
					return solid(v > 0.43 ? shade(c, 0.66) : times(c, cane ? 1.1 : 0.74));
				}
				return this.fronds(u, (v - 0.5) / 0.5, other);
			case 'pouch': {
				if (v < 0.55) {
					const pocket = part1(u * 6);
					if (within(v, 0.36, 0.42)) return solid(other);
					return solid(pocket < 0.12 ? shade(c, 0.55) : c);
				}
				// Tool handles standing out of it.
				const t = (v - 0.55) / 0.45;
				const [n, p] = [Math.floor(u * 6), Math.abs(part1(u * 6) - 0.5)];
				const high = [0.75, 0.95, 0.6][n % 3];
				if (t > high || p > (t > high - 0.3 ? 0.36 : 0.18)) return NOTHING;
				return solid(n % 3 === 1 ? [226, 178, 74] : t > high - 0.3 ? [190, 194, 192] : other);
			}
			case 'satchel':
				if (v > 0.56) return solid(within(v, 0.56, 0.62) ? shade(c, 0.6) : times(c, 1.1));
				return solid(Math.abs(part1(u * 2) - 0.5) < 0.05 && v > 0.42 ? [222, 188, 110] : c);
			case 'phones':
				return solid(v > 0.8 ? other : v > 0.7 ? times(c, 1.9) : c);
			case 'cane':
				return solid(
					v > 0.86 ? c : v < 0.05 ? [70, 62, 56] : times(c, part1(v * 9) < 0.2 ? 0.8 : 1)
				);
			case 'towel':
				// A broad stripe at either end, and the shade of a fold.
				if ([0.1, 0.9].some((at) => Math.abs(v - at) < 0.045)) return solid(other);
				return solid(within(u, 0.36, 0.44) ? times(c, 0.84) : c);
			case 'bow':
				return solid(times(c, Math.abs(u - 0.5) > 0.36 ? 0.78 : v < 0.12 ? 0.7 : 1));
			case 'gauge':
				return solid(within(u, 0.5, 0.9) && within(v, 0.18, 0.82) ? other : c);
		}
	}

	/** Sea plants over the rim of a basket: ribbons of kelp and round coral blooms. */
	private fronds(u: number, v: number, bloom: Rgb): Texel {
		// Spikes of sea lavender between ribbons of kelp.
		for (const [cx, top, w] of [
			[0.2, 0.92, 0.085],
			[0.52, 1, 0.095],
			[0.83, 0.86, 0.08]
		]) {
			const up = v / top;
			if (up < 1 && up > 0.34 && Math.abs(u - cx) < w * (1.25 - up) * 1.7)
				return {
					c: times(bloom, (Math.floor(v * 17) + Math.floor(u * 22)) % 2 ? 1.22 : 0.86),
					a: 1
				};
		}
		const blade = part1(u * 6);
		const high = 0.5 + 0.4 * hash(Math.floor(u * 6), 3, this.s);
		const w = 0.42 * (1 - 0.6 * (v / high) ** 2);
		if (v < high && Math.abs(blade - 0.5 - 0.12 * Math.sin(v * 9)) < w)
			return { c: Math.abs(blade - 0.5) < 0.1 ? [128, 176, 132] : [56, 124, 104], a: 1 };
		return NOTHING;
	}
}

/** The whole texture, RGBA, top row first. */
export function paintLook(look: Look): Uint8Array {
	const out = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4);
	paintParts(new Painter(look), Object.keys(RECTS) as Part[], out);
	bleed(out);
	return out;
}

/** The same paint with another face on it. */
export function paintFace(look: Look, paint: Uint8Array, saying: Mouth): Uint8Array {
	const out = paint.slice();
	paintParts(new Painter(look, saying), ['head'], out);
	return out;
}

function paintParts(painter: Painter, parts: readonly Part[], out: Uint8Array): void {
	const flat: readonly Part[] = ['foot', 'bun', 'brim', 'hat', 'collar', 'prop'];
	for (const part of parts) {
		const [x0, y0, w, h] = RECTS[part];
		const [low, high] = SPANS[part];
		for (let j = 0; j < h; j++)
			for (let i = 0; i < w; i++) {
				const u = i / (w - 1);
				const v = 1 - j / (h - 1);
				const t = u * 2 - 1;
				const { c, a } = painter[part](
					flat.includes(part)
						? u
						: part === 'back'
							? t
							: part === 'head'
								? headTurn(t)
								: t * Math.PI,
					mix(low, high, v)
				);
				const at = ((y0 + j) * TEXTURE_SIZE + x0 + i) * 4;
				for (let k = 0; k < 3; k++)
					out[at + k] = Math.min(63, Math.max(0, Math.round((c[k] / 255) * 63))) * (255 / 63);
				out[at + 3] = a * 255;
			}
	}
}

/** Carry the paint a few pixels out under the see-through ones, so an edge never picks up a dark rim. */
function bleed(out: Uint8Array): void {
	const n = TEXTURE_SIZE;
	const painted = Uint8Array.from({ length: n * n }, (_, i) => (out[i * 4 + 3] ? 1 : 0));
	for (let pass = 0; pass < 3; pass++) {
		const now = painted.slice();
		for (let i = n; i < n * n - n; i++) {
			if (now[i]) continue;
			const from = [i - 1, i + 1, i - n, i + n].find((k) => now[k]);
			if (from === undefined) continue;
			out.copyWithin(i * 4, from * 4, from * 4 + 3);
			painted[i] = 1;
		}
	}
}
