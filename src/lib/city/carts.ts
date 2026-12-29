// Delivery carts on the hero avenue: slow, driverless, low on four fat wheels, with a curled prow, a ribbed shell of
// a canopy that is its own solar roof, and crates and flowers in the back. Drawn in code like the airships, all in
// one InstancedMesh (one draw call, one more in the shadow pass). On each side of the tram track they go round a
// long loop of the road, standing a while at the kiosks. Every place is a function of the scene clock.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { avenueHeight } from './cityLight.ts';
import { easedDistance, moveDuration } from './drones.ts';
import type { Avenue, Vec3 } from './props.ts';

/** Carts, desktop and mobile; they share the loops evenly. */
export const CART_COUNT = 4;
export const CART_COUNT_MOBILE = 2;
/** The loop on each side: its two lanes (m from the avenue's middle) and its ends (world z). */
export const CART_LANES: [number, number] = [6.3, 9.7];
export const CART_ENDS: [number, number] = [1172, 1040];
const CART_SPEED = 1.9;
const CART_ACCEL = 0.6;
/** They stand this long (s) at each stop: world z of the stops on the outer (kiosk) lane, then on the inner one. */
const CART_WAIT_S = 9;
const CART_STOPS: [number, number][] = [
	[1, 1151],
	[1, 1110],
	[0, 1090],
	[0, 1158]
];
const WHEEL_R = 0.27;
/** Canopy and trim colours, one per cart (sRGB hex). */
const PAINTS = [0xe2674f, 0x2a9d9b, 0xe9b44c, 0x7a6bc4];

const WHITE = 0xf1ece0;
const TEAL = 0x1d6f78;
const BRASS = 0xc99a3f;
const DARK = 0x2b2d31;
const WOOD = 0xa8703f;
const SOLAR = 0x24407e;

type Loop = { points: Vec3[]; at: number[]; length: number };

/** The loop on side `side` (−1, 1): out along the kiosk lane, round, and back along the inner one. */
export function cartLoop(side: number, avenue: Avenue): Loop {
	const [inner, outer] = CART_LANES;
	const [near, far] = CART_ENDS;
	const r = (outer - inner) / 2;
	const mid = (inner + outer) / 2;
	const flat: [number, number][] = [];
	for (let z = near; z > far; z -= 6) flat.push([outer, z]);
	for (let k = 0; k <= 10; k++) {
		const a = (k / 10) * Math.PI;
		flat.push([mid + r * Math.cos(a), far - r * Math.sin(a)]);
	}
	for (let z = far + 6; z < near; z += 6) flat.push([inner, z]);
	for (let k = 0; k <= 10; k++) {
		const a = (k / 10) * Math.PI;
		flat.push([mid - r * Math.cos(a), near + r * Math.sin(a)]);
	}
	const points = flat.map(([x, z]): Vec3 => [side * x, avenueHeight(avenue, z), z]);
	const at = [0];
	for (let k = 1; k < points.length; k++)
		at.push(at[k - 1] + Math.hypot(...points[k].map((v, i) => v - points[k - 1][i])));
	return { points, at, length: at[at.length - 1] };
}

/** World place and heading `s` m round the loop (wrapping). */
function placeOn(loop: Loop, s: number): { p: Vec3; dir: Vec3 } {
	const d = THREE.MathUtils.euclideanModulo(s, loop.length);
	let k = 1;
	while (k < loop.at.length - 1 && loop.at[k] < d) k++;
	const [a, b] = [loop.points[k - 1], loop.points[k]];
	const u = (d - loop.at[k - 1]) / (loop.at[k] - loop.at[k - 1] || 1);
	return {
		p: a.map((v, i) => v + (b[i] - v) * u) as Vec3,
		dir: a.map((v, i) => b[i] - v) as Vec3
	};
}

/** Distance round the loop at time `t`: from stop to stop, easing in and out, waiting at each. */
export function cartSchedule(loop: Loop): { period: number; distance(t: number): number } {
	const stops = CART_STOPS.map(([outer, z]) => {
		const x = CART_LANES[outer];
		let best = 0;
		loop.points.forEach((p, k) => {
			const q = loop.points[best];
			if (Math.hypot(Math.abs(p[0]) - x, p[2] - z) < Math.hypot(Math.abs(q[0]) - x, q[2] - z))
				best = k;
		});
		return loop.at[best];
	}).sort((a, b) => a - b);
	const legs = stops.map((from, k) => {
		const to = k + 1 < stops.length ? stops[k + 1] : stops[0] + loop.length;
		return { from, len: to - from, dur: moveDuration(to - from, CART_SPEED, CART_ACCEL) };
	});
	const period = legs.reduce((sum, l) => sum + l.dur + CART_WAIT_S, 0);
	return {
		period,
		distance(t) {
			let u = THREE.MathUtils.euclideanModulo(t, period);
			for (const l of legs) {
				if (u < CART_WAIT_S) return l.from;
				u -= CART_WAIT_S;
				if (u < l.dur) return l.from + easedDistance(u, l.len, CART_SPEED, CART_ACCEL);
				u -= l.dur;
			}
			return legs[0].from;
		}
	};
}

const _c = new THREE.Color();

/** Give `g` one flat colour; `paint`: it takes the cart's own colour instead; `glow`: how much it shines at night. */
function piece(g: THREE.BufferGeometry, hex: number, paint = 0, glow = 0): THREE.BufferGeometry {
	const flat = g.index ? g.toNonIndexed() : g;
	flat.deleteAttribute('uv');
	flat.computeVertexNormals();
	const n = flat.getAttribute('position').count;
	_c.setHex(paint ? 0xffffff : hex);
	const colour = new Float32Array(n * 3);
	for (let i = 0; i < n; i++) _c.toArray(colour, i * 3);
	flat.setAttribute('color', new THREE.BufferAttribute(colour, 3));
	const look = new Float32Array(n * 2);
	for (let i = 0; i < n; i++) look.set([paint, glow], i * 2);
	flat.setAttribute('cartLook', new THREE.BufferAttribute(look, 2));
	return flat;
}

function box(
	w: number,
	h: number,
	l: number,
	x: number,
	y: number,
	z: number
): THREE.BufferGeometry {
	return new THREE.BoxGeometry(w, h, l).translate(x, y, z);
}

/** A skin over cross-sections of equally many points each, closed round when `loop`. */
function loft(rings: Vec3[][], loop: boolean): THREE.BufferGeometry {
	const pos: number[] = [];
	const n = rings[0].length;
	for (let i = 0; i + 1 < rings.length; i++)
		for (let k = 0; k < (loop ? n : n - 1); k++) {
			const [a, b] = [rings[i][k], rings[i][(k + 1) % n]];
			const [c, d] = [rings[i + 1][k], rings[i + 1][(k + 1) % n]];
			pos.push(...a, ...b, ...c, ...b, ...d, ...c);
		}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	return g;
}

/** One cart, nose towards +z, standing on y = 0. */
export function cartGeometry(): THREE.BufferGeometry {
	const parts: THREE.BufferGeometry[] = [];
	// Hull: a shallow boat; each section is [z, half width at the top, bottom, top].
	const hull: [number, number, number, number][] = [
		[-1.42, 0.5, 0.42, 0.78],
		[-1.2, 0.62, 0.26, 0.76],
		[0.55, 0.64, 0.24, 0.7],
		[1.1, 0.5, 0.3, 0.76],
		[1.45, 0.2, 0.5, 0.98]
	];
	const section = ([z, w, y0, y1]: (typeof hull)[number], lo: number, hi: number): Vec3[] => {
		const at = (u: number): [number, number] => [w * (0.72 + 0.28 * u), y0 + (y1 - y0) * u];
		const [a, b] = [at(lo), at(hi)];
		return [
			[-b[0], b[1], z],
			[-a[0], a[1], z],
			[a[0], a[1], z],
			[b[0], b[1], z]
		];
	};
	parts.push(
		piece(
			loft(
				hull.map((s) => section(s, 0, 0.55)),
				false
			),
			TEAL
		)
	);
	for (const side of [-1, 1]) {
		const band = hull.map((s): Vec3[] => {
			const q = section(s, 0.55, 1);
			return side < 0 ? [q[0], q[1]] : [q[2], q[3]];
		});
		parts.push(piece(loft(band, false), WHITE));
		const rail = hull.map(([z, w, , y1]): Vec3[] =>
			[
				[0.03, 0],
				[0, 0.03],
				[-0.03, 0],
				[0, -0.03]
			].map(([dx, dy]): Vec3 => [side * w + dx, y1 + dy, z])
		);
		parts.push(piece(loft(rail, true), BRASS));
	}
	const deck = hull.map(([z, w, , y1]): Vec3[] => [
		[w, y1 - 0.12, z],
		[-w, y1 - 0.12, z]
	]);
	parts.push(piece(loft(deck, false), WOOD));
	parts.push(piece(box(0.98, 0.34, 0.03, 0, 0.6, -1.42), WHITE));
	// The prow curls up and back over itself.
	const curl: Vec3[][] = [];
	for (let k = 0; k <= 8; k++) {
		const a = -0.5 + (k / 8) * 4.1;
		const r = 0.2 - 0.013 * k;
		const w = 0.085 - 0.006 * k;
		const [y, z] = [1.13 - r * Math.cos(a), 1.4 + r * Math.sin(a)];
		curl.push([
			[-w, y, z],
			[0, y + w * Math.cos(a), z - w * Math.sin(a)],
			[w, y, z],
			[0, y - w * Math.cos(a), z + w * Math.sin(a)]
		]);
	}
	parts.push(piece(loft(curl, true), BRASS));
	// Wheels: dark tyres, a pale hub, a guard in the cart's colour.
	for (const x of [-0.62, 0.62])
		for (const z of [-0.88, 0.72]) {
			const tyre = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.17, 12).rotateZ(Math.PI / 2);
			parts.push(piece(tyre.translate(x, WHEEL_R, z), DARK));
			const hub = new THREE.CylinderGeometry(0.15, 0.15, 0.19, 8).rotateZ(Math.PI / 2);
			parts.push(piece(hub.translate(x, WHEEL_R, z), BRASS));
			const guard: Vec3[][] = [];
			for (let k = 0; k <= 5; k++) {
				const a = 0.25 + (k / 5) * (Math.PI - 0.5);
				const [y, q] = [WHEEL_R + 0.33 * Math.sin(a), z + 0.33 * Math.cos(a)];
				guard.push([
					[x + 0.13, y, q],
					[x - 0.13, y, q]
				]);
			}
			parts.push(piece(loft(guard, false), 0, 1));
		}
	// Canopy: a scalloped shell, ribbed from back to front, solar cells down its middle, on four thin posts.
	const ribs = 8;
	const shell = (lift: number, from: number, to: number, scallop: number): Vec3[][] =>
		[-1.35, -0.9, -0.3, 0.3, 0.72].map((z, i): Vec3[] => {
			const ring: Vec3[] = [];
			const half = 0.78 - 0.03 * Math.abs(i - 2);
			const rise = 0.3 - 0.05 * Math.abs(i - 1.6);
			for (let k = from; k <= to; k++) {
				const u = (k / ribs) * 2 - 1;
				const out = i === 0 || i === 4 ? scallop * (k % 2 ? 0.1 : 0) * (i ? 1 : -1) : 0;
				ring.push([half * u, 1.72 + lift + rise * (1 - u * u) - (k % 2 ? 0 : 0.035), z + out]);
			}
			return ring;
		});
	parts.push(piece(loft(shell(0, 0, ribs, 1), false), 0, 1));
	parts.push(piece(loft(shell(0.025, 3, 5, 0).slice(1, 4), false), SOLAR));
	for (const x of [-0.58, 0.58])
		for (const [z, top] of [
			[-1.1, 1.82],
			[0.5, 1.82]
		])
			parts.push(piece(box(0.045, top - 0.68, 0.045, x, (top + 0.68) / 2, z), BRASS));
	// The load: crates, a jar and flowers.
	parts.push(piece(box(0.5, 0.36, 0.46, -0.28, 0.82, -1.02), WOOD));
	parts.push(piece(box(0.42, 0.28, 0.42, -0.26, 1.14, -1.0), WHITE));
	parts.push(piece(box(0.44, 0.06, 0.44, -0.26, 1.16, -1.0), 0, 1));
	parts.push(piece(box(0.46, 0.4, 0.5, 0.3, 0.84, -0.98), 0x3b8c8a));
	const jar = new THREE.LatheGeometry(
		[
			[0.01, 0],
			[0.13, 0.02],
			[0.2, 0.2],
			[0.16, 0.36],
			[0.08, 0.42],
			[0.12, 0.5]
		].map(([r, y]) => new THREE.Vector2(r, y)),
		8
	);
	parts.push(piece(jar.translate(-0.3, 0.62, -0.38), 0xc9734d));
	parts.push(piece(box(0.5, 0.2, 0.62, 0.28, 0.72, -0.34), WOOD));
	for (const [x, y, z, r, hex] of [
		[0.16, 0.92, -0.48, 0.15, 0x4f9a3f],
		[0.36, 0.95, -0.4, 0.16, 0xe78fb0],
		[0.2, 0.96, -0.2, 0.15, 0xf0c94d],
		[0.42, 0.9, -0.16, 0.14, 0x6fb04a]
	])
		parts.push(piece(new THREE.IcosahedronGeometry(r, 0).translate(x, y, z), hex));
	// Eyes at the front, a lantern under the canopy, a light at the back.
	for (const x of [-0.3, 0.3])
		parts.push(piece(box(0.13, 0.09, 0.05, x, 0.68, 1.22), 0xfff0cf, 0, 1));
	parts.push(piece(new THREE.OctahedronGeometry(0.09, 0).translate(0, 1.78, 0.45), 0xffdf9a, 0, 1));
	parts.push(piece(box(0.5, 0.05, 0.03, 0, 0.72, -1.45), 0xff8a5c, 0, 0.6));
	const merged = mergeGeometries(parts);
	for (const g of parts) g.dispose();
	return merged;
}

/** Shine of the lights at full night. */
const CART_GLOW = 2.2;

export type Carts = {
	mesh: THREE.InstancedMesh;
	update(t: number): void;
	setNight(level: number): void;
	dispose(): void;
};

export function createCarts(avenue: Avenue, opts: { shadows: boolean; count: number }): Carts {
	const night = { value: 0 };
	const material = new THREE.MeshStandardMaterial({
		vertexColors: true,
		roughness: 0.7,
		side: THREE.DoubleSide
	});
	material.onBeforeCompile = (shader) => {
		shader.uniforms.cartNight = night;
		shader.vertexShader =
			'attribute vec2 cartLook;\nvarying float vCartGlow;\n' +
			shader.vertexShader.replace(
				'#include <color_vertex>',
				/* glsl */ `
	vColor = vec4( mix( color.rgb, instanceColor.rgb, cartLook.x ), 1.0 );
	vCartGlow = cartLook.y;
`
			);
		shader.fragmentShader =
			'uniform float cartNight;\nvarying float vCartGlow;\n' +
			shader.fragmentShader.replace(
				'#include <emissivemap_fragment>',
				'#include <emissivemap_fragment>\n	totalEmissiveRadiance += diffuseColor.rgb * ( vCartGlow * cartNight );'
			);
	};
	material.customProgramCacheKey = () => 'cart';
	const mesh = new THREE.InstancedMesh(cartGeometry(), material, opts.count);
	mesh.name = 'Carts';
	mesh.frustumCulled = false;
	mesh.castShadow = mesh.receiveShadow = opts.shadows;
	const loops = [cartLoop(-1, avenue), cartLoop(1, avenue)].map((loop) => ({
		loop,
		...cartSchedule(loop)
	}));
	for (let i = 0; i < opts.count; i++) mesh.setColorAt(i, _c.setHex(PAINTS[i % PAINTS.length]));

	const m = new THREE.Matrix4();
	const nose = new THREE.Vector3();
	const at = new THREE.Vector3();
	const zero = new THREE.Vector3();
	const up = new THREE.Vector3(0, 1, 0);
	const update = (t: number): void => {
		for (let i = 0; i < opts.count; i++) {
			const { loop, period, distance } = loops[i % 2];
			// Those on one loop keep half a round apart; the two sides are out of step.
			const share = Math.floor(i / 2) / Math.ceil(opts.count / 2) + 0.17 * (i % 2);
			const s = distance(t + (share + 0.08) * period);
			const { p } = placeOn(loop, s);
			const [a, b] = [placeOn(loop, s - 0.7).p, placeOn(loop, s + 0.7).p];
			nose.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
			// Matrix4.lookAt points +z from the target to the eye.
			m.lookAt(nose, zero, up).setPosition(at.set(...p));
			mesh.setMatrixAt(i, m);
		}
		mesh.instanceMatrix.needsUpdate = true;
	};
	update(0);
	return {
		mesh,
		update,
		setNight(level) {
			night.value = CART_GLOW * level;
		},
		dispose() {
			mesh.geometry.dispose();
			material.dispose();
			mesh.dispose();
		}
	};
}
