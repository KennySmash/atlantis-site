import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createPeople, isIndoors, walkerPose } from './people.ts';
import type { Avenue, Door } from './props.ts';
import { INDOORS_M, errandRoutes, strollRoute } from './streetLife.ts';

const AVENUE: Avenue = {
	half_width: 24,
	paved: [900, 1200],
	profile: [
		[1200, 9],
		[900, 15]
	]
};
const DOORS: Door[] = [
	{ pos: [24.5, 9.8, 1180], width: 1.2, deep: 0.7 },
	{ pos: [24.5, 9.9, 1165], width: 1.2, deep: 0.7 },
	{ pos: [-24.5, 9.9, 1170], width: 1.2, deep: 0.7 },
	{ pos: [-24.5, 10.5, 1140], width: 1.2, deep: 0.7 },
	{ pos: [24.5, 13, 1000], width: 1.2, deep: 0.7 }
];

test('strollers go in twos and threes, close together and at one pace', () => {
	const { walkers, path } = strollRoute(AVENUE, 6);
	assert.ok(walkers.length >= 12 && walkers.length <= 18);
	const paces = new Map<number, number>();
	for (const w of walkers) paces.set(w.speed, (paces.get(w.speed) ?? 0) + 1);
	assert.equal(paces.size, 6);
	assert.ok([...paces.values()].every((n) => n === 2 || n === 3));
	assert.ok(path.some(([x]) => x < -12) && path.some(([x]) => x > 12), 'they cross the avenue');
});

test('an errand joins two doors of one side, ending unseen indoors', () => {
	const routes = errandRoutes(DOORS, AVENUE);
	assert.equal(routes.length, 2);
	for (const { path, hide } of routes) {
		assert.equal(hide, INDOORS_M);
		assert.ok(path.every(([x]) => Math.sign(x) === Math.sign(path[0][0])));
		assert.ok(Math.abs(path[0][0]) > 24.5 + INDOORS_M);
		// Every point drawn is in the street or barely through a door.
		const w = {
			path: 0,
			s0: 0,
			speed: 1,
			direction: 1,
			offset: 0,
			scale: 1,
			color: 0,
			variant: 0,
			hide
		} as const;
		let seen = 0;
		for (let s = 0; s < 200; s += 0.25) {
			if (isIndoors(path, w, s)) continue;
			seen++;
			assert.ok(Math.abs(walkerPose(path, s).position[0]) < 24.5 + 0.8);
		}
		assert.ok(seen > 0);
	}
});

test('an errand walker indoors is not drawn', () => {
	const routes = errandRoutes(DOORS, AVENUE);
	const people = createPeople([], { perPath: 0, speed: [1, 1], routes });
	const m = new THREE.Matrix4();
	let hidden = 0;
	let shown = 0;
	for (let t = 0; t < 120; t++) {
		people.update(t);
		for (let i = 0; i < people.meshes[0].count; i++) {
			people.meshes[0].getMatrixAt(i, m);
			if (m.elements[0] === 0 && m.elements[5] === 0) hidden++;
			else shown++;
		}
	}
	assert.ok(hidden > 0 && shown > 0);
	people.dispose();
});
