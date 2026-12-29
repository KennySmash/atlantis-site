import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { PALETTE_MATERIAL, applyPalette } from './palette.ts';

function mesh(name: string, rm: boolean): THREE.Mesh {
	const geometry = new THREE.BoxGeometry();
	const count = geometry.getAttribute('position').count;
	if (rm)
		geometry.setAttribute('_rm', new THREE.BufferAttribute(new Uint8Array(count * 4), 4, true));
	const material = new THREE.MeshStandardMaterial();
	material.name = name;
	return new THREE.Mesh(geometry, material);
}

test('the palette reads its finish from the vertices; three.js still has the chunks it replaces', () => {
	const palette = mesh(PALETTE_MATERIAL, true);
	const other = mesh('HERO_FACADE', false);
	const plain = (other.material as THREE.Material).onBeforeCompile;
	applyPalette(new THREE.Group().add(palette, other));
	const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
	const shader = { vertexShader, fragmentShader, uniforms: {} };
	(palette.material as THREE.Material).onBeforeCompile(shader as never, null as never);
	assert.match(shader.vertexShader, /vRoughMetal = _rm\.xy/);
	assert.match(shader.fragmentShader, /roughness \* vRoughMetal\.x/);
	assert.match(shader.fragmentShader, /metalness \* vRoughMetal\.y/);
	assert.equal((other.material as THREE.Material).onBeforeCompile, plain);
});

test('a palette mesh without the attribute keeps the plain material', () => {
	const old = mesh(PALETTE_MATERIAL, false);
	const before = (old.material as THREE.Material).onBeforeCompile;
	applyPalette(old);
	assert.equal((old.material as THREE.Material).onBeforeCompile, before);
});
