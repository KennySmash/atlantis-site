import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import {
	LANTERN_BODY_PREFIX,
	RINGS,
	RING_PERIOD_S,
	cageRadius,
	createLanternBody,
	ringHeight
} from './lanternBody.ts';
import type { HeartBounds } from './lanternBeam.ts';

const HEART: HeartBounds = { centre: [0, 384, -1168], bottom: 285, top: 483, radius: 26.6 };

test('the rings stay on the cage and never meet', () => {
	for (let t = 0; t < RING_PERIOD_S * 2; t += 0.5) {
		const at = Array.from({ length: RINGS }, (_, k) => ringHeight(k, t));
		assert.ok(at[0] > 0.1 && at[RINGS - 1] < 0.9);
		for (let k = 1; k < RINGS; k++) assert.ok((at[k] - at[k - 1]) * 198 > 39, `at ${t} s`);
	}
});

test('cageRadius follows the ribs and holds at its ends', () => {
	assert.equal(cageRadius(0), 40.5);
	assert.equal(cageRadius(-1), 40.5);
	assert.equal(cageRadius(1), 31);
	assert.equal(cageRadius(2), 31);
	assert.equal(cageRadius(0.4), 39.6);
	assert.ok(cageRadius(0.3) < 41 && cageRadius(0.3) > 39.6);
});

test('only the body is lit by the heart; the rings are one draw call round it', () => {
	const mat = (name: string) => Object.assign(new THREE.MeshStandardMaterial(), { name });
	const body = new THREE.Mesh(new THREE.BoxGeometry(), mat(LANTERN_BODY_PREFIX));
	const other = new THREE.Mesh(new THREE.BoxGeometry(), mat('HERO_PAL_R70_M0'));
	const before = other.material.onBeforeCompile;
	const root = new THREE.Group().add(body, other);
	const lantern = createLanternBody(root, HEART);
	assert.equal(other.material.onBeforeCompile, before);
	const shader = {
		uniforms: {} as Record<string, THREE.IUniform>,
		vertexShader: '#include <project_vertex>',
		fragmentShader: '#include <emissivemap_fragment>'
	};
	body.material.onBeforeCompile(shader as never, null as never);
	assert.deepEqual((shader.uniforms.uHeart.value as THREE.Vector4).toArray(), [0, -1168, 285, 483]);
	lantern.setNight(2);
	assert.equal(shader.uniforms.uLanternNight.value, 1);
	const rings = lantern.object as THREE.InstancedMesh;
	assert.equal(rings.count, RINGS);
	const m = new THREE.Matrix4();
	const at = (t: number) => {
		lantern.update(t);
		rings.getMatrixAt(1, m);
		return m.elements[13];
	};
	assert.equal(at(3), at(3), 'a pure function of time');
	assert.notEqual(at(3), at(12));
	assert.ok(rings.geometry.getAttribute('position').count / 3 < 1300);
	lantern.dispose();
});
