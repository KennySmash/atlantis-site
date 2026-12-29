// The city's airships, built in code: a ribbed, fish-shaped envelope with solar
// scales along its back and coloured gores down its sides, tail fins like a
// ray's, ducted propellers on outriggers, and a boat of a gondola with lit
// windows and a hanging garden. Everything is in one geometry with vertex
// colours; `tint` marks what takes the ship's own colour, `glow` what lights up
// at night, and `spin` the propellers, which turn in the vertex shader.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Half-width of the envelope along its length: [share of the length from the nose, share of the radius]. */
const PROFILE: [number, number][] = [
	[0, 0],
	[0.012, 0.2],
	[0.05, 0.46],
	[0.12, 0.72],
	[0.22, 0.92],
	[0.36, 1],
	[0.5, 0.97],
	[0.64, 0.83],
	[0.78, 0.6],
	[0.9, 0.34],
	[0.97, 0.16],
	[1, 0]
];
/** Gores round the envelope; their middles bulge past the seams by this share. */
const GORES = 12;
const GORE_BULGE = 0.045;
/** Turns a second of the propellers. */
const PROP_RATE = 1.6;

const C = {
	cream: 0xf3ead6,
	rib: 0xd9b566,
	solar: 0x1f4a86,
	solarLight: 0x2f66a6,
	timber: 0xa9774a,
	white: 0xf6f3ea,
	window: 0x31506a,
	leaf: 0x5c9443,
	leafDark: 0x3f7440,
	bloom: 0xf0a3b9
} as const;
const WARM: [number, number, number] = [1, 0.58, 0.22];
const SEA: [number, number, number] = [0.1, 0.75, 0.85];

type Look = {
	colour: number;
	/** 1: multiplied by the ship's colour. */
	tint?: number;
	glow?: [number, number, number];
	/** Height and depth of the propeller shaft this turns about (it runs along x). */
	shaft?: [number, number];
};

const _c = new THREE.Color();

/** `g` with its look as attributes; flat shaded unless it brings its own normals (`smooth`). */
function dressed(g: THREE.BufferGeometry, look: Look, smooth = false): THREE.BufferGeometry {
	const flat = g.index ? g.toNonIndexed() : g;
	flat.deleteAttribute('uv');
	if (!smooth) flat.computeVertexNormals();
	const n = flat.getAttribute('position').count;
	const fill = (values: number[]): THREE.Float32BufferAttribute => {
		const a = new Float32Array(n * values.length);
		for (let i = 0; i < n; i++) a.set(values, i * values.length);
		return new THREE.Float32BufferAttribute(a, values.length);
	};
	_c.setHex(look.colour);
	flat.setAttribute('color', fill([_c.r, _c.g, _c.b]));
	flat.setAttribute('tint', fill([look.tint ?? 0]));
	flat.setAttribute('glow', fill(look.glow ?? [0, 0, 0]));
	flat.setAttribute('spin', fill(look.shaft ? [...look.shaft, 1] : [0, 0, 0]));
	return flat;
}

function triangles(points: THREE.Vector3[]): THREE.BufferGeometry {
	return new THREE.BufferGeometry().setFromPoints(points);
}

/** A slab with the outline `pts` in the plane of `u` and `v`, `t` thick, from `at`. */
function plate(
	pts: [number, number][],
	at: THREE.Vector3,
	u: THREE.Vector3,
	v: THREE.Vector3,
	t: number
): THREE.BufferGeometry {
	const n = new THREE.Vector3().crossVectors(u, v).normalize();
	const p = (k: number, side: number): THREE.Vector3 =>
		at
			.clone()
			.addScaledVector(u, pts[k][0])
			.addScaledVector(v, pts[k][1])
			.addScaledVector(n, (side * t) / 2);
	const out: THREE.Vector3[] = [];
	const area = pts.reduce((s, [x, y], k) => {
		const [x1, y1] = pts[(k + 1) % pts.length];
		return s + x * y1 - x1 * y;
	}, 0);
	const faces = THREE.ShapeUtils.triangulateShape(
		pts.map((q) => new THREE.Vector2(...q)),
		[]
	);
	for (const [a, b, c] of faces) {
		const [d, e] = area > 0 ? [b, c] : [c, b];
		out.push(p(a, 1), p(d, 1), p(e, 1), p(a, -1), p(e, -1), p(d, -1));
	}
	for (let k = 0; k < pts.length; k++) {
		const j = (k + 1) % pts.length;
		const [a, b] = area > 0 ? [k, j] : [j, k];
		out.push(p(a, -1), p(b, -1), p(b, 1), p(a, -1), p(b, 1), p(a, 1));
	}
	return triangles(out);
}

/**
 * An airship `len` long along +X (nose) with an envelope of radius `r`, centred on the envelope's middle.
 * `near` false: the same ship for far off, without its small parts.
 */
export function airshipGeometry(len: number, r: number, near: boolean): THREE.BufferGeometry {
	const parts: THREE.BufferGeometry[] = [];
	const add = (g: THREE.BufferGeometry, look: Look, smooth = false): void => {
		parts.push(dressed(g, look, smooth));
	};
	const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
	/** A square bar between two points. */
	const bar = (p: THREE.Vector3, q: THREE.Vector3, w: number, look: Look): void => {
		const d = q.clone().sub(p);
		const g = new THREE.BoxGeometry(w, d.length(), w);
		g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()));
		g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
		add(g, look);
	};
	// ---- envelope: smooth along the ship and across each gore, creased at the seams like sewn cloth
	const stations: [number, number][] = near
		? new THREE.SplineCurve(PROFILE.map((q) => new THREE.Vector2(...q)))
				.getPoints(2 * (PROFILE.length - 1))
				.map((q) => [q.x, Math.min(1, Math.max(0, q.y))])
		: PROFILE.filter((_, k) => k % 2 === 1 || k === 0 || k === 11);
	const half = near ? 2 : 1;
	const ring = GORES * half;
	const angle = (k: number): number => ((k - 0.5 * half) / ring) * 2 * Math.PI; // gore 0 is centred on the top
	const at = ([s, w]: [number, number], k: number): THREE.Vector3 => {
		const bulge = near && ((k % 2) + 2) % 2 === 1 ? 1 : 1 - GORE_BULGE;
		// Exactly r wide at the widest, whichever facet lies there.
		const a = angle(k);
		return V(len / 2 - s * len, Math.cos(a) * r * w * bulge, Math.sin(a) * r * w * bulge);
	};
	/** How fast the envelope widens at station i, going aft. */
	const slope = (i: number): number => {
		const [a, b] = [stations[Math.max(i - 1, 0)], stations[Math.min(i + 1, stations.length - 1)]];
		return ((b[1] - a[1]) * r) / ((b[0] - a[0]) * len);
	};
	for (let gore = 0; gore < GORES; gore++) {
		const fromTop = Math.min(gore, GORES - gore);
		const middle = angle(gore * half + half / 2);
		for (let i = 0; i + 1 < stations.length; i++) {
			const pts: THREE.Vector3[] = [];
			const normals: number[] = [];
			const put = (j: number, k: number): void => {
				pts.push(at(stations[j], k));
				const a = middle + (angle(k) - middle) * 1.5; // rounder than it is: the seams crease
				const n = V(THREE.MathUtils.clamp(slope(j), -3, 3), Math.cos(a), Math.sin(a)).normalize();
				normals.push(n.x, n.y, n.z);
			};
			for (let h = 0; h < half; h++) {
				const k = gore * half + h;
				if (stations[i][1] > 0) {
					put(i, k);
					put(i, k + 1);
					put(i + 1, k + 1);
				}
				if (stations[i + 1][1] > 0) {
					put(i, k);
					put(i + 1, k + 1);
					put(i + 1, k);
				}
			}
			if (!pts.length) continue;
			const s = (stations[i][0] + stations[i + 1][0]) / 2;
			const solar = fromTop <= 1 && s > 0.16 && s < 0.8;
			const band = fromTop === 3 || s < 0.05;
			const g = triangles(pts);
			g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
			const panel = near ? i >> 1 : i;
			add(
				g,
				{
					colour: solar ? ((panel + gore) % 2 ? C.solar : C.solarLight) : band ? 0xffffff : C.cream,
					tint: band && !solar ? 1 : 0,
					// The cloth lets the light inside through, like a paper lantern's, most of all underneath.
					glow: solar
						? undefined
						: band
							? [0.3, 0.16, 0.08]
							: fromTop > 3
								? [0.42, 0.25, 0.11]
								: [0.2, 0.12, 0.055]
				},
				true
			);
		}
	}
	// ---- four fins like a ray's wings: one swept leading edge, a hollow trailing edge, two brass battens
	const fin: [number, number][] = [
		[0.0, 0],
		[-0.035, 0.36],
		[-0.075, 0.64],
		[-0.125, 0.87],
		[-0.18, 1],
		[-0.225, 1.03],
		[-0.215, 0.84],
		[-0.195, 0.56],
		[-0.185, 0.28],
		[-0.19, 0]
	];
	const X = V(len, 0, 0);
	for (let k = 0; k < 4; k++) {
		const a = (k * Math.PI) / 2 + Math.PI / 4;
		const out = V(0, Math.cos(a) * r, Math.sin(a) * r);
		const root = out
			.clone()
			.multiplyScalar(0.3)
			.setX(-0.27 * len);
		add(plate(fin, root, X, out, 0.05 * r), {
			colour: 0xffffff,
			tint: 1,
			glow: [0.05, 0.03, 0.015]
		});
		if (!near) continue;
		const inset: [number, number][] = [
			[-0.075, 0.42],
			[-0.135, 0.8],
			[-0.195, 0.94],
			[-0.178, 0.5]
		];
		add(plate(inset, root, X, out, 0.065 * r), { colour: C.solarLight });
		for (const [p, q] of [
			[
				[-0.05, 0.12],
				[-0.2, 0.96]
			],
			[
				[-0.12, 0.12],
				[-0.188, 0.6]
			]
		])
			add(
				plate(
					[
						[p[0], p[1]],
						[p[0] - 0.007, p[1]],
						[q[0] - 0.004, q[1]],
						[q[0], q[1]]
					],
					root,
					X,
					out,
					0.09 * r
				),
				{ colour: C.rib }
			);
	}
	// ---- gondola: a boat with a row of windows, under the forward half
	const deck = -1.42 * r;
	const boat: [number, number][] = [
		[0.17, 0],
		[0.2, 0.2],
		[0.185, 0.27],
		[-0.08, 0.27],
		[-0.09, 0.05],
		[-0.05, 0]
	];
	const Y = new THREE.Vector3(0, r, 0);
	const keel = new THREE.Vector3(0.02 * len, deck - 0.27 * r, 0);
	add(plate(boat, keel, X, Y, 0.5 * r), { colour: C.timber, glow: [0.07, 0.035, 0.014] });
	const cabin = (x0: number, x1: number, y0: number, y1: number, w: number): THREE.BufferGeometry =>
		new THREE.BoxGeometry((x1 - x0) * len, (y1 - y0) * r, w * r).translate(
			(0.02 + (x0 + x1) / 2) * len,
			deck + ((y0 + y1) / 2) * r,
			0
		);
	add(cabin(-0.03, 0.155, 0, 0.2, 0.44), { colour: C.window, glow: WARM });
	add(cabin(-0.045, 0.17, 0.2, 0.25, 0.54), { colour: C.white });
	add(cabin(-0.095, 0.2, -0.1, -0.075, 0.52), {
		colour: 0xffffff,
		tint: 1,
		glow: [1.1, 0.62, 0.26]
	});
	if (near) {
		for (let k = 0; k <= 7; k++) {
			const x = -0.03 + (0.185 * k) / 7;
			add(cabin(x - 0.0025, x + 0.0025, 0, 0.2, 0.47), { colour: C.white });
		}
		// the garden on the open stern, trailing over the side
		const leaves = [C.leaf, C.leafDark, C.bloom, C.leaf, C.leafDark, C.leaf, C.bloom, C.leafDark];
		leaves.forEach((colour, k) => {
			const g = new THREE.IcosahedronGeometry((0.1 + 0.03 * (k % 3)) * r, 0);
			g.rotateY(k * 1.7);
			g.translate(
				(-0.06 + 0.012 * (k % 4)) * len,
				deck + (k % 2 ? 0.05 : -0.04) * r,
				(k < 4 ? 1 : -1) * (0.12 + 0.045 * (k % 3)) * r
			);
			add(g, { colour });
		});
		// brass bands round the envelope, following its facets
		for (const s of [1, 4, 6, 8]) {
			const [x, w] = PROFILE[s];
			const [next, nextW] = PROFILE[s + 1];
			const share = 0.006 / (next - x);
			const pts: THREE.Vector3[] = [];
			for (let k = 0; k < ring; k++) {
				const edge = (at1: [number, number], j: number, out: number): THREE.Vector3 => {
					const p = at(at1, j);
					return p.setY(p.y * out).setZ(p.z * out);
				};
				const back: [number, number] = [x + 0.006, w + (nextW - w) * share];
				const front: [number, number] = [x, w];
				const [a, b] = [edge(front, k, 1.02), edge(front, k + 1, 1.02)];
				const [c, d] = [edge(back, k + 1, 1.02), edge(back, k, 1.02)];
				const [e, f] = [edge(front, k, 0.99), edge(front, k + 1, 0.99)];
				pts.push(a, b, c, a, c, d, e, f, b, e, b, a);
			}
			add(triangles(pts), { colour: C.rib });
		}
	}
	// ---- a keel rail along the belly, lit at night, and pairs of struts from it to the gondola's roof
	const belly = -0.985 * r;
	bar(V(-0.09 * len, belly, 0), V(0.16 * len, belly, 0), 0.07 * r, {
		colour: C.rib,
		glow: [0.9, 0.5, 0.2]
	});
	for (const x of near ? [-0.035, 0.05, 0.135] : [0.05])
		for (const side of [-1, 1])
			for (const lean of near ? [-0.018, 0.018] : [0])
				bar(
					V((0.02 + x + lean) * len, belly, 0),
					V((0.02 + x) * len, deck + 0.24 * r, side * 0.21 * r),
					0.035 * r,
					{ colour: C.white }
				);
	// ---- propellers in ducts on outriggers, one each side amidships
	for (const side of [-1, 1]) {
		const y = -0.72 * r;
		const z = side * 1.02 * r;
		const x = -0.1 * len;
		add(
			new THREE.BoxGeometry(0.03 * len, 0.11 * r, 0.62 * r).translate(
				x,
				y + 0.06 * r,
				side * 0.72 * r
			),
			{
				colour: C.white
			}
		);
		const duct = new THREE.CylinderGeometry(
			0.32 * r,
			0.29 * r,
			0.034 * len,
			near ? 14 : 6,
			1,
			true
		);
		const inner = duct.clone().scale(-0.93, 1, 0.93);
		for (const g of [duct, inner])
			add(g.rotateZ(Math.PI / 2).translate(x, y, z), { colour: 0xffffff, tint: 1 });
		if (!near) continue;
		add(new THREE.ConeGeometry(0.07 * r, 0.06 * len, 6).rotateZ(-Math.PI / 2).translate(x, y, z), {
			colour: C.rib
		});
		for (let k = 0; k < 3; k++) {
			const blade = new THREE.BoxGeometry(0.005 * len, 0.24 * r, 0.1 * r);
			blade.rotateY(0.5).translate(0, 0.15 * r, 0);
			blade.rotateX((k * 2 * Math.PI) / 3).translate(x, y, z);
			add(blade, { colour: C.rib, shaft: [y, z] });
		}
	}
	// ---- lights: one at the nose, one at the tail
	for (const x of [0.497, -0.495]) {
		const g = new THREE.OctahedronGeometry(0.05 * r, 0).translate(x * len, 0, 0);
		// Never past the envelope's own ends, so the ship is exactly len long.
		const pos = g.getAttribute('position');
		for (let k = 0; k < pos.count; k++)
			pos.setX(k, THREE.MathUtils.clamp(pos.getX(k), -len / 2, len / 2));
		add(g, { colour: C.white, glow: x > 0 ? [3, 2.4, 1.6] : SEA });
	}
	const merged = mergeGeometries(parts);
	for (const p of parts) p.dispose();
	if (!merged) throw new Error('airship: could not merge its parts');
	return merged;
}

export type AirshipMaterial = {
	material: THREE.MeshStandardMaterial;
	setNight(level: number): void;
	setTime(t: number): void;
};

/** The airships' material: the ship's colour (instance colour) where `tint` says, the night glow, the turning propellers. */
export function airshipMaterial(): AirshipMaterial {
	const uniforms = { shipNight: { value: 0 }, shipTurn: { value: 0 } };
	const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
	material.name = 'Airship';
	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, uniforms);
		shader.vertexShader =
			'uniform float shipTurn;\nattribute float tint;\nattribute vec3 glow;\nattribute vec3 spin;\nvarying vec3 vShipGlow;\n' +
			shader.vertexShader
				.replace(
					'#include <color_vertex>',
					`vColor.rgb = color;
					#ifdef USE_INSTANCING_COLOR
						vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, tint );
					#endif
					vShipGlow = glow;`
				)
				.replace(
					'#include <begin_vertex>',
					`#include <begin_vertex>
					if ( spin.z > 0.5 ) {
						float c = cos( shipTurn ), s = sin( shipTurn );
						vec2 p = transformed.yz - spin.xy;
						transformed.yz = spin.xy + vec2( c * p.x - s * p.y, s * p.x + c * p.y );
					}`
				);
		shader.fragmentShader =
			'uniform float shipNight;\nvarying vec3 vShipGlow;\n' +
			shader.fragmentShader.replace(
				'#include <emissivemap_fragment>',
				'#include <emissivemap_fragment>\ntotalEmissiveRadiance += vShipGlow * shipNight;'
			);
	};
	material.customProgramCacheKey = () => 'airship';
	return {
		material,
		setNight(level) {
			uniforms.shipNight.value = level;
		},
		setTime(t) {
			uniforms.shipTurn.value = (t * PROP_RATE * 2 * Math.PI) % (2 * Math.PI);
		}
	};
}
