import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import {
	CART_ENDS,
	CART_LANES,
	cartGeometry,
	cartLoop,
	cartSchedule,
	createCarts
} from './carts.ts';
import type { Avenue } from './props.ts';
import { STROLL_X } from './streetLife.ts';

const AVENUE: Avenue = {
	half_width: 24,
	paved: [900, 1200],
	profile: [
		[1200, 9],
		[900, 15]
	]
};

test('the loop is closed, keeps to its lanes and lies on the paving', () => {
	for (const side of [-1, 1]) {
		const { points } = cartLoop(side, AVENUE);
		const [a, b] = [points[0], points[points.length - 1]];
		assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) < 1e-6);
		for (const [x, y, z] of points) {
			assert.ok(side * x >= CART_LANES[0] - 1e-6 && side * x <= CART_LANES[1] + 1e-6);
			assert.ok(z <= CART_ENDS[0] + 2 && z >= CART_ENDS[1] - 2);
			assert.ok(Math.abs(y - (9 + (1200 - z) * 0.02)) < 1e-6);
		}
	}
	assert.ok(CART_LANES[1] + 0.8 < STROLL_X - 0.9, 'clear of the strollers');
});

test('the schedule goes once round per period, never backwards or faster than a brisk walk', () => {
	const loop = cartLoop(1, AVENUE);
	const { period, distance } = cartSchedule(loop);
	let still = 0;
	for (let t = 0; t < period - 0.1; t += 0.1) {
		const d = distance(t + 0.1) - distance(t);
		assert.ok(d >= -1e-9 && d < 0.2, `${d} at ${t}`);
		if (d < 1e-9) still++;
	}
	assert.ok(still * 0.1 > 30, 'stands at its stops');
	assert.ok(Math.abs(distance(period - 1e-6) - distance(0) - loop.length) < 0.01);
});

test('one cart stands on the ground, small, and carts never meet', () => {
	const g = cartGeometry();
	g.computeBoundingBox();
	const { min, max } = g.boundingBox!;
	assert.ok(Math.abs(min.y) < 0.02);
	assert.ok(max.y < 2.3 && max.x - min.x < 1.8 && max.z - min.z < 3.4);
	assert.ok(g.getAttribute('position').count / 3 < 1000);
	const carts = createCarts(AVENUE, { shadows: false, count: 4 });
	const m = new THREE.Matrix4();
	for (let t = 0; t < 400; t += 1) {
		carts.update(t);
		const at = [0, 1, 2, 3].map((i) => {
			carts.mesh.getMatrixAt(i, m);
			return new THREE.Vector3().setFromMatrixPosition(m);
		});
		for (let i = 0; i < 4; i++)
			for (let k = i + 1; k < 4; k++)
				// Side by side on the two lanes at the closest.
				assert.ok(at[i].distanceTo(at[k]) > 3.2, `carts ${i} and ${k} at ${t} s`);
	}
	carts.dispose();
});
