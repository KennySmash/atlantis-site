import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createSway, isLeafy } from './sway.ts';

test('only leaves, blossom and fruit move', () => {
	for (const n of ['HERO_MAT_AP_LeafA', 'HERO_MAT_AP_Flower2', 'HERO_MAT_AP_Fruit'])
		assert.ok(isLeafy(n), n);
	for (const n of ['HERO_MAT_AP_Bark', 'HERO_TreeCards', 'HERO_PAL_R70_M0', ''])
		assert.ok(!isLeafy(n), n);
});

test('the foliage shader gets the clock and still projects its vertices', () => {
	const leaf = new THREE.MeshStandardMaterial({ name: 'HERO_MAT_AP_LeafB' });
	const bark = new THREE.MeshStandardMaterial({ name: 'HERO_MAT_AP_Bark' });
	const root = new THREE.Group();
	for (const m of [leaf, leaf, bark]) root.add(new THREE.Mesh(new THREE.BoxGeometry(), m));
	const before = bark.onBeforeCompile;
	const sway = createSway(root);
	assert.equal(bark.onBeforeCompile, before);
	const shader = {
		uniforms: {} as Record<string, THREE.IUniform>,
		vertexShader: THREE.ShaderLib.standard.vertexShader,
		fragmentShader: ''
	};
	leaf.onBeforeCompile(shader as never, null as never);
	sway.setTime(3.5);
	assert.equal(shader.uniforms.swayTime.value, 3.5);
	assert.ok(shader.vertexShader.startsWith('uniform float swayTime;'));
	// The include stays, so the street light can still add its own part after it.
	assert.equal(shader.vertexShader.split('#include <project_vertex>').length, 2);
	assert.ok(shader.vertexShader.includes('gl_Position = projectionMatrix * mvPosition;'));
});
