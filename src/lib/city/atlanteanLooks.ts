// Who the Atlanteans are: the first cast of eight, and a mixer that deals new people from the same wardrobe.
// They dress much as we do, by the sea. What they share is the tide: a breaking wave worn large somewhere, and a clean
// stripe at a hem or a cuff, the current inlaid down the avenue.

import type { BodyKind, Cloth, HairKind, Idle, Look, PropKind } from './atlanteanPaint.ts';

const SKIN = {
	deep: 0x6b4634,
	brown: 0x8f5f42,
	tan: 0xb67f58,
	olive: 0xc79a70,
	fair: 0xd2a27e,
	pale: 0xd6ae90
};
const DYE = {
	teal: 0x2a7f80,
	sea: 0x3a6a96,
	ink: 0x35486c,
	foam: 0xe6dfcc,
	clay: 0xb35f42,
	coral: 0xd4745a,
	saffron: 0xd69c3e,
	sage: 0x84986a,
	kelp: 0x55713f,
	plum: 0x74466a,
	slate: 0x5b6872,
	gold: 0xe0ae4c,
	aqua: 0x7cc0ba,
	bark: 0x6f4d36,
	rose: 0xc27a84,
	denim: 0x55779c,
	sky: 0x86a4bd,
	night: 0x465672,
	stone: 0x9a9079,
	black: 0x484a54,
	chalk: 0xd2cdbf
};

export const FIRST_CAST: readonly Look[] = [
	{
		id: 'pilot',
		name: 'Ferry pilot',
		about: 'White captain’s cap, cropped deck jacket with a high collar, gold rings at the cuff',
		body: 'slight',
		seed: 1,
		tall: 1.02,
		skin: SKIN.tan,
		face: {
			brow: 0.16,
			raise: 0.001,
			wide: 1.2,
			age: 0.2,
			shape: 0,
			smile: 1,
			crook: 0.55,
			lips: 0xa9594d
		},
		hair: { kind: 'bun', color: 0x4a3228 },
		top: { color: DYE.foam, neck: 'crew', sleeve: 'long' },
		legs: { color: DYE.foam, cloth: 'linen', wide: true, cuff: 0.16 },
		coat: {
			color: DYE.teal,
			block: DYE.ink,
			hem: 0.93,
			sleeves: true,
			gap: 0.3,
			style: 'zip',
			rings: DYE.gold,
			waveBack: DYE.aqua
		},
		collar: { kind: 'stand', color: DYE.ink, second: DYE.coral },
		belt: DYE.bark,
		hat: { color: 0xf0ebdd, kind: 'captain' },
		idle: 'hips',
		shoes: { color: DYE.ink, kind: 'trainer' },
		tide: DYE.gold
	},
	{
		id: 'gardener',
		name: 'Terrace gardener',
		about: 'Sun hat, dungarees rolled over boots, a basket of kelp and sea lavender on the arm',
		body: 'full',
		seed: 2,
		tall: 1.03,
		skin: SKIN.olive,
		face: {
			nose: 1.25,
			brow: 0.04,
			wide: 1.1,
			lids: 0.5,
			age: 0.8,
			shape: 1,
			smile: 1,
			open: 0.8,
			beard: 'full'
		},
		hair: { kind: 'short', color: 0xc9c3b8 },
		top: { color: DYE.foam, second: DYE.sage, cloth: 'stripe', neck: 'crew', sleeve: 'rolled' },
		legs: { color: 0x3d7480, cloth: 'denim', cuff: 0.28 },
		bib: true,
		hat: { color: 0xdcbf82, kind: 'straw' },
		props: [{ kind: 'basket', color: 0xb98a4e, second: 0x9d86cc }],
		idle: 'basket',
		shoes: { color: DYE.bark, kind: 'boot' },
		tide: DYE.aqua
	},
	{
		id: 'scholar',
		name: 'Tide scholar',
		about:
			'Long ink coat printed with a tide chart, roll-neck, round glasses, a chart tube on the back',
		body: 'lean',
		seed: 3,
		tall: 1.03,
		skin: SKIN.deep,
		face: {
			cock: 0.006,
			crook: 0.4,
			brow: 0.12,
			wide: 1.42,
			lids: 0.2,
			age: 0.35,
			shape: 2,
			smile: 1,
			lips: 0xd08c74
		},
		hair: { kind: 'locs', color: 0x4b372d },
		top: { color: DYE.foam, cloth: 'knit', neck: 'high', sleeve: 'long' },
		legs: { color: DYE.slate },
		coat: {
			color: DYE.ink,
			hem: 0.4,
			sleeves: true,
			gap: 0.4,
			style: 'lapel',
			chart: DYE.aqua
		},
		belt: DYE.bark,
		glasses: { color: 0xe0b85e },
		props: [{ kind: 'tube', color: DYE.clay, second: DYE.foam }],
		idle: 'clasp',
		shoes: { color: DYE.bark, kind: 'shoe' },
		tide: DYE.gold
	},
	{
		id: 'cook',
		name: 'Market cook',
		about:
			'Saffron headwrap, coral neckerchief, fish-scale apron in three sea colours, a cloth over the shoulder',
		body: 'full',
		seed: 4,
		skin: SKIN.brown,
		face: {
			nose: 0.95,
			brow: 0.1,
			raise: 0.002,
			wide: 1.22,
			age: 0.4,
			shape: 1,
			smile: 1,
			grin: true,
			lips: 0xa34a42
		},
		hair: { kind: 'wrap', color: DYE.saffron },
		collar: { kind: 'scarf', color: DYE.coral, second: DYE.coral },
		top: { color: DYE.foam, neck: 'crew', sleeve: 'rolled' },
		legs: { color: DYE.ink, cloth: 'denim', cuff: 0.17 },
		apron: { color: DYE.teal, second: DYE.aqua, cloth: 'scales', hem: 0.5 },
		props: [
			{ kind: 'towel', color: DYE.saffron, second: 0xb27a28 },
			{ kind: 'bow', color: DYE.teal }
		],
		idle: 'towel',
		shoes: { color: DYE.saffron, kind: 'trainer' },
		tide: DYE.foam
	},
	{
		id: 'engineer',
		name: 'Current engineer',
		about:
			'Coral work vest with a wave on the back, cap, tools at the hip, a glowing gauge on the arm',
		body: 'broad',
		seed: 5,
		skin: SKIN.fair,
		face: {
			bend: 0.004,
			nose: 1.05,
			brow: 0.1,
			raise: 0.001,
			open: 1.15,
			wide: 1.1,
			crook: 0.25,
			grin: true,
			age: 0.25,
			shape: 3,
			smile: 0.95,
			freckles: true,
			eyes: 0x4f7f8c
		},
		hair: { kind: 'short', color: 0x8a5a3a },
		top: { color: DYE.ink, neck: 'crew', sleeve: 'short' },
		legs: { color: DYE.stone, cloth: 'canvas', cargo: true },
		coat: {
			color: DYE.coral,
			hem: 0.9,
			sleeves: false,
			gap: 0.42,
			style: 'vest',
			waveBack: DYE.ink
		},
		belt: DYE.bark,
		hat: { color: DYE.ink, kind: 'cap' },
		props: [
			{ kind: 'pouch', color: DYE.bark, second: DYE.teal },
			{ kind: 'gauge', color: 0x3c4654, second: 0x7ff4ee }
		],
		idle: 'folded',
		shoes: { color: DYE.bark, kind: 'boot' },
		tide: DYE.aqua
	},
	{
		id: 'elder',
		name: 'Harbour elder',
		about: 'Coral cardigan, wave-print scarf, a skirt the tide comes in on, a driftwood cane',
		body: 'slight',
		seed: 6,
		tall: 0.95,
		skin: SKIN.pale,
		face: {
			nose: 1.05,
			hook: 0.001,
			brow: 0.2,
			wide: 1.25,
			lids: 0.4,
			crook: 0.3,
			age: 1,
			shape: 0,
			smile: 1,
			lips: 0xb8655c,
			eyes: 0x5e8496
		},
		hair: { kind: 'bun', color: 0xe6e2da },
		top: { color: DYE.foam, neck: 'crew', sleeve: 'long' },
		legs: { color: DYE.foam, cuff: 0.6 },
		skirt: { color: DYE.sea, second: DYE.aqua, hem: 0.33 },
		coat: {
			color: DYE.coral,
			cloth: 'knit',
			hem: 0.89,
			sleeves: true,
			gap: 0.34,
			style: 'cardigan'
		},
		collar: { kind: 'scarf', color: DYE.foam, second: DYE.sea },
		glasses: { color: 0xb2443b },
		props: [{ kind: 'cane', color: 0xa98a68 }],
		idle: 'cane',
		shoes: { color: DYE.chalk, kind: 'trainer' },
		tide: DYE.aqua
	},
	{
		id: 'student',
		name: 'College student',
		about: 'Big aqua hoodie with a wave on the chest, wide trousers, headphones, saffron rucksack',
		body: 'lean',
		seed: 7,
		tall: 0.95,
		skin: SKIN.brown,
		face: {
			nose: 0.95,
			brow: 0.08,
			raise: 0.003,
			wide: 1.15,
			crook: 0.75,
			open: 1.1,
			age: 0,
			shape: 0,
			smile: 0.9,
			grin: true
		},
		hair: { kind: 'curls', color: 0x4a3227 },
		top: { color: DYE.aqua, neck: 'crew', sleeve: 'long', loose: true, wave: DYE.sea },
		legs: { color: DYE.ink, wide: true, cuff: 0.17 },
		collar: { kind: 'hood', color: DYE.aqua, second: DYE.sea },
		props: [
			{ kind: 'pack', color: DYE.saffron, second: DYE.foam },
			{ kind: 'phones', color: DYE.black, second: DYE.coral }
		],
		idle: 'strap',
		shoes: { color: DYE.coral, kind: 'trainer' },
		tide: DYE.saffron
	},
	{
		id: 'musician',
		name: 'Street musician',
		about:
			'Cropped plum jacket, wide sand trousers, sunglasses, a shell-backed lute over the shoulder',
		body: 'broad',
		seed: 8,
		tall: 1.02,
		skin: SKIN.olive,
		face: {
			hook: 0.004,
			nose: 1.12,
			wide: 1.12,
			crook: -0.35,
			age: 0.25,
			shape: 3,
			smile: 0.9,
			grin: true,
			beard: 'full'
		},
		hair: { kind: 'tied', color: 0x47332b },
		top: { color: DYE.foam, neck: 'vee', sleeve: 'long' },
		legs: { color: 0xc4a878, cloth: 'linen', wide: true, cuff: 0.16 },
		coat: {
			color: DYE.plum,
			block: DYE.rose,
			hem: 0.93,
			sleeves: true,
			gap: 0.44,
			style: 'zip'
		},
		belt: DYE.bark,
		glasses: { color: DYE.black, dark: true },
		necklace: DYE.gold,
		props: [{ kind: 'lute', color: DYE.coral, second: DYE.foam }],
		idle: 'sling',
		shoes: { color: DYE.plum, kind: 'trainer' },
		tide: DYE.gold
	}
];

// Half sea colours, a quarter white and sand, the rest warm.
const TOPS = [
	DYE.teal,
	DYE.aqua,
	DYE.sea,
	DYE.ink,
	DYE.aqua,
	DYE.foam,
	DYE.foam,
	DYE.foam,
	DYE.coral,
	DYE.saffron,
	DYE.rose
];
const COATS = [DYE.teal, DYE.ink, DYE.sea, DYE.aqua, DYE.teal, DYE.foam, DYE.coral, DYE.plum];
const LEGS = [DYE.ink, DYE.denim, DYE.sky, DYE.foam, DYE.teal, DYE.night, DYE.stone, DYE.foam];
const TIDES = [DYE.gold, DYE.aqua, DYE.foam, DYE.coral];
const HAIR = [0x352b28, 0x463630, 0x5a4438, 0x77523c, 0x8f6c4c, 0xc2a06c, 0xc9c3b8, 0xdedad2];
const LONG: readonly HairKind[] = [
	'bob',
	'long',
	'locs',
	'braid',
	'bun',
	'curls',
	'wrap',
	'parted'
];
const SHORT: readonly HairKind[] = ['short', 'parted', 'curls', 'tied', 'locs', 'short', 'bald'];

/** A passer-by, the same one every time for the same seed. */
export function mixLook(seed: number): Look {
	let state = (seed + 1) * 2654435761;
	const random = (): number => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	for (let i = 0; i < 3; i++) random();
	const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
	const chance = (p: number): boolean => random() < p;
	const other = (from: readonly number[], ...not: number[]): number =>
		pick(from.filter((c) => !not.includes(c)));

	// Bodies and outfits come round in turn, so neighbours never match.
	const body = (['slight', 'lean', 'full', 'broad'] as const)[seed % 4];
	const softer = body === 'slight' || body === 'full';
	const wears = softer
		? (['jacket', 'dress', 'hoodie', 'skirt', 'coat', 'dungarees', 'shirt', 'cardigan'] as const)
		: (['tee', 'coat', 'shirt', 'jacket', 'hoodie', 'vest', 'dungarees', 'cardigan'] as const);
	const wear = wears[(Math.floor(seed / 4) * 3 + (seed % 4) * 2 + Math.floor(random() * 2)) % 8];
	const age = random() ** 1.6;
	const kind = pick(softer ? LONG : SHORT);
	const color = pick(TOPS);
	const outer = other(COATS, color);
	const legs = other(LEGS, color, outer);
	const tide = other(TIDES, color, outer);
	const beard =
		kind === 'bald'
			? pick(['full', 'stubble'] as const)
			: !softer && chance(0.45)
				? pick(['full', 'stubble', 'moustache'] as const)
				: undefined;
	const flat = kind !== 'curls' && kind !== 'wrap';
	const hat =
		flat && chance(0.34)
			? {
					color: pick([DYE.ink, DYE.coral, DYE.foam, 0xdcbf82]),
					kind: pick(['cap', 'cap', 'straw'] as const)
				}
			: undefined;
	if (hat?.kind === 'straw') hat.color = 0xdcbf82;
	const open = ['jacket', 'coat', 'cardigan', 'vest'].includes(wear);
	const loose = wear === 'hoodie' || wear === 'tee' || (wear === 'shirt' && chance(0.6));
	const wide = !['dress', 'skirt', 'dungarees'].includes(wear) && chance(0.4);
	const carried: PropKind | undefined = chance(0.5)
		? age > 0.85
			? 'cane'
			: pick(['pack', 'satchel', 'phones', 'basket', 'pack', 'phones', 'tube'] as const)
		: undefined;
	const idle: Idle =
		carried === 'cane'
			? 'cane'
			: carried === 'basket'
				? 'basket'
				: carried === 'pack' && !open
					? 'strap'
					: wear === 'hoodie'
						? 'pouch'
						: pick(['easy', 'gaze', 'hips', 'belt', 'clasp', 'folded'] as const);
	const cloth = (from: readonly Cloth[]): Cloth => pick(from);
	const wave = other([DYE.sea, DYE.ink, DYE.teal, DYE.coral], color, outer);
	const skin = pick(Object.values(SKIN));
	// Deep skins mostly go with dark hair.
	const dark = skin === SKIN.deep || skin === SKIN.brown;
	return {
		id: `mix-${seed}`,
		name: `Passer-by ${seed + 1}`,
		about: '',
		body: body satisfies BodyKind,
		seed: seed + 20,
		tall: 0.93 + 0.14 * random(),
		skin,
		face: {
			age,
			shape: Math.floor(random() * 4),
			smile: 0.8 + 0.2 * random(),
			grin: chance(0.4),
			freckles: !dark && chance(0.2),
			brow: 0.28 * random() - 0.06,
			raise: 0.004 * random(),
			wide: 1 + 0.28 * random(),
			open: 1.16 + 0.16 * random(),
			lids: age > 0.5 || chance(0.25) ? 0.4 * random() : 0,
			crook: 1.4 * random() - 0.7,
			cock: chance(0.3) ? 0.004 : 0,
			nose: 0.8 + 0.35 * random(),
			hook: 0.005 * random() - 0.002,
			lips: beard || !softer ? undefined : pick([0xa9594d, 0xb8655c, 0xa34a42]),
			beard,
			eyes: pick([0x5a3a22, 0x4a3324, 0x5e8496, 0x6d7f50])
		},
		hair: {
			// A bob would hang out from under a hat in a slab.
			kind: hat && kind === 'bob' ? 'bun' : kind,
			color:
				kind === 'wrap'
					? other(TOPS, color)
					: age > 0.7
						? pick(HAIR.slice(6))
						: pick(HAIR.slice(0, dark ? 3 : 6))
		},
		top: {
			color: open || wear === 'dungarees' ? pick([DYE.foam, DYE.foam, color]) : color,
			cloth:
				wear === 'shirt'
					? cloth(['linen', 'check', 'denim'])
					: wear === 'dress'
						? cloth(['stripe', 'linen', 'check'])
						: wear === 'hoodie'
							? 'plain'
							: cloth(['plain', 'plain', 'stripe', 'knit']),
			second: other(TOPS, color),
			neck: wear === 'shirt' ? 'collar' : pick(['crew', 'crew', 'vee'] as const),
			sleeve:
				wear === 'hoodie' || (open && wear !== 'vest')
					? 'long'
					: pick(['short', 'short', 'rolled', 'long'] as const),
			loose,
			wave: wear === 'tee' && chance(0.9) ? wave : undefined,
			waveBack: wear === 'hoodie' && carried !== 'pack' && chance(0.9) ? wave : undefined
		},
		legs: {
			color: legs,
			cloth: wear === 'dungarees' ? 'denim' : cloth(['denim', 'denim', 'plain', 'linen']),
			cuff:
				wear === 'dress' || wear === 'skirt'
					? 0.62
					: wide
						? 0.16
						: chance(0.16)
							? 0.5
							: chance(0.3)
								? 0.17
								: undefined,
			wide,
			cargo: !wide && chance(0.15),
			stripe: !wide && chance(0.15)
		},
		bib: wear === 'dungarees',
		skirt:
			wear === 'dress'
				? { color, second: chance(0.85) ? wave : undefined, hem: pick([0.3, 0.42, 0.5]) }
				: wear === 'skirt'
					? { color: legs, second: chance(0.85) ? wave : undefined, hem: pick([0.26, 0.38, 0.52]) }
					: undefined,
		coat: open
			? {
					color: outer,
					block: wear === 'jacket' && chance(0.6) ? other(COATS, outer) : undefined,
					cloth:
						wear === 'cardigan' ? 'knit' : wear === 'jacket' ? cloth(['plain', 'denim']) : 'plain',
					hem: wear === 'coat' ? pick([0.4, 0.55]) : wear === 'jacket' ? 0.92 : 0.87,
					sleeves: wear !== 'vest',
					gap: wear === 'jacket' ? pick([0.06, 0.3, 0.42]) : 0.38,
					style:
						wear === 'jacket'
							? 'zip'
							: wear === 'coat'
								? 'lapel'
								: wear === 'vest'
									? 'vest'
									: 'cardigan',
					waveBack:
						(wear === 'jacket' || wear === 'vest') && carried !== 'pack' && chance(0.85)
							? wave
							: undefined,
					chart: wear === 'coat' && chance(0.8) ? tide : undefined
				}
			: undefined,
		collar:
			wear === 'hoodie'
				? { kind: 'hood', color, second: tide }
				: wear === 'jacket' && chance(0.6)
					? { kind: 'stand', color: outer }
					: (wear === 'coat' || wear === 'cardigan') && chance(0.5)
						? { kind: 'scarf', color: DYE.foam, second: wave }
						: undefined,
		belt: chance(0.6) ? pick([DYE.bark, DYE.black]) : undefined,
		necklace: chance(0.15) ? DYE.gold : undefined,
		glasses: chance(0.28) ? { color: pick([DYE.clay, DYE.ink, 0xe0b85e]), dark: false } : undefined,
		hat,
		props: carried
			? [
					{
						kind: carried,
						color:
							carried === 'cane' || carried === 'basket'
								? 0xb98a4e
								: carried === 'phones'
									? DYE.black
									: other([DYE.saffron, DYE.bark, DYE.clay, DYE.teal, DYE.plum], color, outer),
						second: carried === 'basket' || carried === 'phones' ? DYE.coral : DYE.foam
					}
				]
			: undefined,
		idle,
		shoes: chance(0.7)
			? { color: pick([DYE.chalk, DYE.ink, DYE.coral, DYE.sea, DYE.saffron]), kind: 'trainer' }
			: { color: DYE.bark, kind: pick(['shoe', 'boot', 'sandal'] as const) },
		tide
	};
}
