import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { TEXT_MATERIAL, createLettering } from './lettering.ts';

test('no lettering without its material', () => {
	const root = new THREE.Group();
	root.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
	assert.equal(createLettering(root), null);
});

test('the lettering shader takes every part, keeps the includes others patch, and follows the night', () => {
	const material = new THREE.MeshStandardMaterial({ name: TEXT_MATERIAL });
	const root = new THREE.Group();
	root.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
	const lettering = createLettering(root);
	assert.ok(lettering);
	const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
	const shader = {
		uniforms: {} as Record<string, THREE.IUniform>,
		vertexShader,
		fragmentShader
	};
	material.onBeforeCompile(shader as never, null as never);
	lettering.setNight(0.5);
	lettering.setTime(2);
	assert.equal(shader.uniforms.textNight.value, 0.5);
	assert.equal(shader.uniforms.textTime.value, 2);
	for (const part of [
		'float textGold =',
		'roughnessFactor = mix(',
		'metalnessFactor = 0.5',
		'normal = normalize( abs( det )',
		'float shimmer ='
	])
		assert.ok(shader.fragmentShader.includes(part), part);
	for (const chunk of ['color_fragment', 'emissivemap_fragment'])
		assert.equal(shader.fragmentShader.split(`#include <${chunk}>`).length, 2, chunk);
	assert.equal(shader.vertexShader.split('#include <project_vertex>').length, 2);
});
