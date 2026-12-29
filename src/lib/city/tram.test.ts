import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { TRAM_FAR_Z, TRAM_NEAR_Z, createTram, tramZ } from './tram.ts';
import type { Avenue } from './props.ts';

const AVENUE: Avenue = {
	half_width: 24,
	paved: [900, 1200],
	profile: [
		[1200, 10],
		[900, 16]
	]
};

test('tramZ starts at the near stop, reaches the far one, returns, and never jumps', () => {
	assert.equal(tramZ(0), TRAM_NEAR_Z);
	let min = Infinity;
	for (let t = 0; t < 140; t += 0.1) {
		const z = tramZ(t);
		min = Math.min(min, z);
		assert.ok(z <= TRAM_NEAR_Z && z >= TRAM_FAR_Z);
		assert.ok(Math.abs(tramZ(t + 0.1) - z) < 1.2);
	}
	assert.ok(Math.abs(min - TRAM_FAR_Z) < 1e-6);
});

test('createTram groups the tram nodes and keeps them on the sloping track', () => {
	const root = new THREE.Group();
	const body = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 10), new THREE.MeshStandardMaterial());
	body.name = 'HERO_tram_body';
	body.position.set(0, 13.5, 1100);
	const other = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
	other.name = 'HERO_near_0';
	root.add(body, other);
	const tram = createTram(root, AVENUE)!;
	assert.equal(tram.object.children.length, 1);
	assert.equal(other.parent, root);
	tram.update(0);
	const p = body.getWorldPosition(new THREE.Vector3());
	assert.ok(Math.abs(p.z - TRAM_NEAR_Z) < 0.1);
	assert.ok(Math.abs(p.y - (10 + ((1200 - TRAM_NEAR_Z) / 300) * 6 + 1.5)) < 0.05);
	assert.ok(tram.object.rotation.x > 0, 'nose (-z) up the rising avenue');
	assert.equal(createTram(new THREE.Group(), AVENUE), null);
});
