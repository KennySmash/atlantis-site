import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mixLook } from './atlanteanLooks.ts';
import { paced, strideOf, walkOf } from './atlanteanMotion.ts';
import { LIGHT_M, createAtlanteans, makeCast } from './atlanteanCrowd.ts';
import {
	BONE_FLOATS,
	boneRows,
	figurePose,
	makeFigure,
	poseFigure,
	type Doing
} from './atlanteans.ts';
import { simplify } from './simplify.ts';
import { BOT_ROOM, GIVE_WAY_M } from './people.ts';
import type { Vec3 } from './props.ts';
import { LOOKOUTS } from './streetLife.ts';

const path: Vec3[] = [
	[0, 0, 0],
	[0, 0, 200]
];
const cast = await makeCast(12);
const crowd = () => createAtlanteans([path], { perPath: 12, speed: [0.9, 1.5] }, cast);

test('the bones sent to the graphics chip put the body where poseFigure does', () => {
	for (const seed of [0, 5, 10]) {
		const figure = makeFigure(mixLook(seed));
		const { rest, pulls } = figure;
		const at = figure.geometry.getAttribute('position').array;
		const rows = new Float32Array(BONE_FLOATS);
		for (const doing of ['stand', 'walk', 'talk', 'sit', 'lean', 'rail'] satisfies Doing[]) {
			const pose = figurePose(figure, doing, 2.2, seed);
			boneRows(figure, pose, rows);
			poseFigure(figure, pose);
			for (let i = 0; i < figure.solid; i++) {
				const p = [0, 0, 0];
				for (let k = pulls.starts[i]; k < pulls.starts[i + 1]; k++)
					for (let r = 0; r < 3; r++) {
						const n = pulls.bones[k] * 12 + r * 4;
						const [x, y, z] = rest.subarray(i * 3, i * 3 + 3);
						p[r] +=
							pulls.weights[k] * (rows[n] * x + rows[n + 1] * y + rows[n + 2] * z + rows[n + 3]);
					}
				const off = Math.hypot(p[0] - at[i * 3], p[1] - at[i * 3 + 1], p[2] - at[i * 3 + 2]);
				assert.ok(off < 0.004, `${doing}: ${off} m apart`);
			}
		}
	}
});

test('every passer-by gets a walk of their own, and paced() changes its speed and nothing else', () => {
	const walks = Array.from({ length: 40 }, (_, seed) => walkOf('easy', 0, seed, true)[1]);
	assert.equal(new Set(walks.map((g) => JSON.stringify(g))).size, 40);
	for (const g of walks) {
		const quick = paced(g, 1.2);
		assert.ok(Math.abs(strideOf(quick) * quick.rate - 1.2) < 1e-9);
		assert.ok(quick.rate > 0.55 && quick.rate < 1.7, `${quick.rate} strides a second`);
		assert.equal(quick.lean, g.lean);
	}
});

test('a walker takes exactly the ground of each stride, so no foot slides', () => {
	const people = crowd();
	const [mesh] = people.meshes;
	const figures = cast.figures;
	const matrix = new THREE.Matrix4();
	for (const [k, w] of people.walkers!.entries()) {
		const figure = figures[w.variant];
		const [, own] = walkOf(figure.look.idle ?? 'easy', 0, 100 + k, true);
		const g = paced(own, w.speed / (figure.scale * w.scale));
		const travel = strideOf(g) * g.rate * figure.scale * w.scale;
		assert.ok(Math.abs(travel - w.speed) < 1e-6, `${travel} against ${w.speed}`);
		mesh.getMatrixAt(k, matrix);
		assert.ok(Math.abs(matrix.elements[13]) < 1e-6);
	}
	mesh.dispose();
});

test('looks go round in turn, and the far ones are drawn lighter', () => {
	const people = crowd();
	const [mesh] = people.meshes;
	assert.equal(new Set(people.walkers!.map((w) => w.variant)).size, 12);
	const eye = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
	eye.position.set(0, 1.5, -5);
	eye.lookAt(0, 1, 50);
	people.update(1, eye);
	const matrix = new THREE.Matrix4();
	people.walkers!.forEach((w, k) => {
		mesh.getMatrixAt(k, matrix);
		const far = Math.hypot(matrix.elements[12], matrix.elements[14] + 5);
		if (Math.abs(far - LIGHT_M) < 1) return;
		const triangles = mesh.getGeometryRangeAt(mesh.getGeometryIdAt(k))!.count / 3;
		const full = cast.figures[w.variant].geometry.index!.count / 3;
		assert.equal(triangles < 0.6 * full, far > LIGHT_M, `${far} m: ${triangles} of ${full}`);
	});
	people.thin!(0.5);
	people.update(1.1, eye);
	const seen = people.walkers!.filter((_, k) => mesh.getVisibleAt(k)).length;
	assert.equal(seen, 6);
	mesh.dispose();
});

test('simplify() keeps outlines and never leaves a hole', () => {
	// A bumpy sheet of 10 by 10 squares.
	const [position, uv, index]: number[][] = [[], [], []];
	for (let j = 0; j <= 10; j++)
		for (let i = 0; i <= 10; i++) {
			position.push(i, j, 0.1 * Math.sin(i * 2 + j));
			uv.push(i / 10, j / 10);
			if (i < 10 && j < 10) {
				const a = j * 11 + i;
				index.push(a, a + 1, a + 12, a, a + 12, a + 11);
			}
		}
	const light = simplify(index, position, uv, 0.5);
	assert.ok(light.length <= index.length * 0.55 && light.length % 3 === 0);
	let area = 0;
	for (let k = 0; k < light.length; k += 3) {
		const [a, b, c] = light.slice(k, k + 3);
		const part =
			(uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) -
			(uv[c * 2] - uv[a * 2]) * (uv[b * 2 + 1] - uv[a * 2 + 1]);
		assert.ok(part > 0, 'turned over');
		area += part / 2;
	}
	assert.ok(Math.abs(area - 1) < 1e-9, `covers ${area}`);
});

test('walkers step aside for a minibot, and turn to where they step', () => {
	const people = crowd();
	const [mesh] = people.meshes;
	const bot = { path: 0, along: 100, side: 0.6 };
	const matrix = new THREE.Matrix4();
	const places = () =>
		people.walkers!.map((_, k) => {
			mesh.getMatrixAt(k, matrix);
			return matrix.elements.slice();
		});
	people.update(5);
	const before = places();
	people.giveWayTo!(() => [bot]);
	let passed = 0;
	for (let t = 5; t < 160; t += 0.25) {
		people.update(t);
		const now = places();
		if (t === 5)
			assert.ok(now.some((m, k) => m[12] !== before[k][12] || Math.abs(m[14] - 100) > 4));
		for (const m of now) {
			if (Math.abs(m[14] - bot.along) > 1) continue;
			passed++;
			assert.ok(Math.abs(m[12] - bot.side) >= GIVE_WAY_M - 1e-6, `${m[12]}`);
		}
	}
	assert.ok(passed > 20, `${passed} moments beside it`);
	mesh.dispose();
});

test('the skywalks: two different people lean on the railings and look out over the avenue', () => {
	const people = createAtlanteans([], { perPath: 0, speed: [1, 1], lookouts: LOOKOUTS }, cast);
	const [mesh] = people.meshes;
	assert.equal(mesh.instanceCount, 2);
	assert.notEqual(mesh.getGeometryIdAt(0), mesh.getGeometryIdAt(1));
	const matrix = new THREE.Matrix4();
	LOOKOUTS.forEach(({ pos }, k) => {
		mesh.getMatrixAt(k, matrix);
		const { elements: m } = matrix;
		const size = Math.hypot(m[0], m[1], m[2]);
		assert.ok(Math.abs(m[12]) > Math.abs(pos[0]) && Math.abs(m[12]) < 18, 'behind the railing');
		assert.ok((m[8] / size) * Math.sign(pos[0]) < -0.99, 'facing the avenue');
		assert.ok(size <= 1.06 + 1e-6, 'no giant');
	});
	mesh.dispose();
});

test('a minibot takes a place in a conversation, with room for its arms', () => {
	const talkSpots = [0, 20, 40].map((x) => ({ pos: [x, 0, -30] as Vec3, radius: 2.2 }));
	const make = (botSlots: number) =>
		createAtlanteans([], { perPath: 0, speed: [1, 1], convos: 3, talkSpots, botSlots }, cast);
	const [all, some] = [make(0), make(2)];
	const count = (p: typeof all) => p.meshes[0].instanceCount;
	assert.equal(count(some), count(all) - 2);
	assert.equal(some.slots!.length, 2);
	const matrix = new THREE.Matrix4();
	for (const { position } of some.slots!)
		for (let k = 0; k < count(some); k++) {
			some.meshes[0].getMatrixAt(k, matrix);
			const { elements: m } = matrix;
			assert.ok(Math.hypot(m[12] - position[0], m[14] - position[2]) >= BOT_ROOM - 1e-4);
		}
	for (const p of [all, some]) p.meshes[0].dispose();
});
