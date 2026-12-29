import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import {
	FACADE_PREFIX,
	LIGHT_CELL_M,
	LIGHT_REACH_M,
	avenueHeight,
	buildLightMap,
	falloff,
	patchMaterial,
	medianLights,
	rearLights,
	ringLights,
	steadyShadows,
	streetLights,
	walkwayLights
} from './cityLight.ts';
import type { Avenue } from './props.ts';

const AVENUE: Avenue = {
	half_width: 24,
	paved: [900, 1200],
	profile: [
		[1200, 9],
		[1100, 11],
		[900, 15]
	]
};

test('falloff is 1 at the lamp, falls steadily and is 0 from the reach on', () => {
	assert.equal(falloff(0, 10), 1);
	let last = 1;
	for (let d = 1; d < 10; d++) {
		const f = falloff(d, 10);
		assert.ok(f < last && f > 0);
		last = f;
	}
	assert.equal(falloff(10, 10), 0);
	assert.equal(falloff(50, 10), 0);
});

test('avenueHeight is linear between profile points and held past the ends', () => {
	assert.equal(avenueHeight(AVENUE, 1200), 9);
	assert.equal(avenueHeight(AVENUE, 1150), 10);
	assert.equal(avenueHeight(AVENUE, 1000), 13);
	assert.equal(avenueHeight(AVENUE, 5000), 9);
	assert.equal(avenueHeight(AVENUE, 0), 15);
});

test('streetLights finds every lamp instance and clusters shop rooms', () => {
	const night = (name: string) => {
		const m = new THREE.MeshStandardMaterial();
		m.name = name;
		m.userData = { night_emissive: [1, 1, 1, 1] };
		return m;
	};
	const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), night('NIGHT_Lamp'), 2);
	lamps.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-12, 16, 1150));
	lamps.setMatrixAt(1, new THREE.Matrix4().makeTranslation(12, 16, 1150));
	const room = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), night('NIGHT_MAT_BK_Room'));
	room.position.set(26, 11, 1102);
	const plain = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), night('NIGHT_MAT_AP_Void'));
	const root = new THREE.Group().add(lamps, room, plain);
	const lights = streetLights(root);
	assert.deepEqual(
		lights.slice(0, 2).map((l) => l.position),
		[
			[-12, 16, 1150],
			[12, 16, 1150]
		]
	);
	assert.ok(lights.length > 2);
	for (const l of lights.slice(2)) assert.ok(Math.abs(l.position[0] - 26) <= 0.5);
});

test('buildLightMap is brightest under a lamp, dark beyond its reach, and holds the ground height', () => {
	const lamp = {
		position: [0, 16, 1100] as [number, number, number],
		color: [1, 0.5, 0.25] as [number, number, number],
		reach: LIGHT_REACH_M
	};
	const map = buildLightMap([lamp], AVENUE);
	const at = (x: number, z: number, c: number) =>
		map.data[
			(Math.floor((z - map.origin[1]) / LIGHT_CELL_M) * map.nx +
				Math.floor((x - map.origin[0]) / LIGHT_CELL_M)) *
				4 +
				c
		];
	assert.ok(at(0, 1100, 0) > 0.95);
	assert.ok(Math.abs(at(0, 1100, 1) / at(0, 1100, 0) - 0.5) < 1e-6);
	assert.equal(at(0, 1100 + LIGHT_REACH_M + 1, 0), 0);
	assert.ok(Math.abs(at(0, 1150, 3) - 10) < 0.05);
	assert.ok(map.data.length === map.nx * map.nz * 4);
	const high = buildLightMap([{ ...lamp, position: [0, 40, 1100] }], AVENUE);
	assert.ok(
		high.data.every((v, i) => i % 4 === 3 || v === 0),
		'a light far above the street does not reach it'
	);
});

test('walkwayLights line both sides of the paved stretch', () => {
	const lights = walkwayLights(AVENUE);
	assert.ok(lights.length > 20);
	assert.equal(lights.filter((l) => l.position[0] < 0).length, lights.length / 2);
	assert.ok(lights.every((l) => l.position[2] > 900 && l.position[2] < 1200));
});

test('patchMaterial keeps an earlier patch, applies once and separates facade programs', () => {
	const calls: string[] = [];
	const m = new THREE.MeshStandardMaterial();
	m.onBeforeCompile = () => void calls.push('first');
	m.customProgramCacheKey = () => 'mine';
	patchMaterial(m, {});
	const once = m.onBeforeCompile;
	patchMaterial(m, {});
	assert.equal(m.onBeforeCompile, once);
	const shader = {
		uniforms: {},
		vertexShader: '#include <project_vertex>',
		fragmentShader: '#include <color_fragment>\n#include <emissivemap_fragment>'
	};
	m.onBeforeCompile(shader as never, null as never);
	assert.deepEqual(calls, ['first']);
	assert.match(shader.vertexShader, /vCityPos =/);
	assert.match(shader.fragmentShader, /totalEmissiveRadiance \+=/);
	assert.ok(m.customProgramCacheKey().startsWith('mine|'));
	const f = new THREE.MeshStandardMaterial();
	f.name = FACADE_PREFIX;
	const plain = new THREE.MeshStandardMaterial();
	patchMaterial(f, {});
	patchMaterial(plain, {});
	assert.notEqual(f.customProgramCacheKey(), plain.customProgramCacheKey());
});

test('ringLights: an even ring at the well, all of it near the ground', () => {
	const lights = ringLights([2, 9, 1205]);
	const r = lights.map((l) => Math.hypot(l.position[0] - 2, l.position[2] - 1205));
	assert.ok(lights.length > 8 && r.every((d) => Math.abs(d - r[0]) < 1e-9));
	assert.ok(lights.every((l) => l.position[1] === 9 && l.color[2] > l.color[0]));
});

test('the patched shaders keep every preprocessor line to itself', () => {
	for (const name of ['HERO_FACADE', 'HERO_MAT_AP_LeafA', 'HERO_PAL_R50_M0']) {
		const m = new THREE.MeshStandardMaterial();
		m.name = name;
		patchMaterial(m, {});
		const shader = {
			uniforms: {},
			vertexShader: THREE.ShaderLib.standard.vertexShader,
			fragmentShader: THREE.ShaderLib.standard.fragmentShader
		} as unknown as THREE.WebGLProgramParametersWithUniforms;
		m.onBeforeCompile(shader, null as unknown as THREE.WebGLRenderer);
		for (const line of (shader.vertexShader + '\n' + shader.fragmentShader).split('\n')) {
			if (!line.includes('#')) continue;
			assert.match(line, /^\s*#/, line);
			assert.doesNotMatch(line, /#(endif|else)\s+[^\s/]/, line);
		}
	}
});

test('the shadow filter still finds its place in the three.js in use', () => {
	const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
	const steady = steadyShadows(chunk);
	assert.notEqual(steady, chunk);
	assert.match(steady, /spanX = dFdx\( shadowCoord\.xy \)/);
	const count = (s: string, c: string) => s.split(c).length;
	for (const pair of ['{}', '()'])
		assert.equal(
			count(steady, pair[0]) - count(steady, pair[1]),
			count(chunk, pair[0]) - count(chunk, pair[1])
		);
	assert.equal(steadyShadows('something else'), 'something else');
});

test('the lamps behind the camera are dimmer than the street lamps and stay behind the well', () => {
	const well: [number, number, number] = [0, 9, 1200];
	const lights = rearLights(well);
	assert.ok(lights.length >= 2);
	for (const l of lights) {
		assert.ok(l.position[2] > well[2] + 16);
		assert.ok(l.color[0] < 0.6);
	}
	const map = buildLightMap(lights, AVENUE);
	const at = (x: number, z: number) => {
		const i = Math.floor((x - map.origin[0]) / LIGHT_CELL_M);
		const j = Math.floor((z - map.origin[1]) / LIGHT_CELL_M);
		return map.data[(j * map.nx + i) * 4];
	};
	assert.ok(at(0, 1216) > at(0, 1205) && at(0, 1205) > at(0, 1195));
});

test('the lamps in the median light its beds and leave the side pavements alone', () => {
	const lights = medianLights([0, 9, 1200]);
	assert.ok(lights.length >= 5);
	for (const l of lights) {
		assert.equal(l.position[0], 0);
		assert.ok(l.position[2] < 1200 - 20);
		assert.ok(l.reach < 17);
	}
});
