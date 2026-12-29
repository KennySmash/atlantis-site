import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import {
	GARDEN,
	GARDEN_FALL,
	GARDEN_TILE,
	GARDEN_WATER,
	createTideGarden,
	noiseTable
} from './tideGarden.ts';

const mesh = (name: string): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> =>
	new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name }));

function compile(material: THREE.Material) {
	const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
	const shader = {
		uniforms: {} as Record<string, THREE.IUniform>,
		vertexShader,
		fragmentShader
	};
	material.onBeforeCompile(shader as never, null as never);
	return shader;
}

test('no garden without its tiles', () => {
	const root = new THREE.Group().add(mesh('HERO_PAL_R80_M0'));
	assert.equal(createTideGarden(root, { x: 0, z: 1210 }, null), null);
});

test('the clear water is kept out of the shadows and every material follows the clock and the night', () => {
	const parts = [GARDEN_TILE, GARDEN_WATER, GARDEN_FALL].map(mesh);
	const sea = new THREE.MeshStandardMaterial();
	const garden = createTideGarden(new THREE.Group().add(...parts), { x: 1, z: 1210 }, sea);
	assert.ok(garden);
	assert.deepEqual(garden.clear, parts.slice(1));
	garden.setNight(0.5);
	garden.setTime(3);
	for (const m of [...parts.map((p) => p.material), sea]) {
		const shader = compile(m);
		assert.equal(shader.uniforms.gardenNight.value, 0.5);
		assert.equal(shader.uniforms.gardenTime.value, 3);
		assert.equal(shader.uniforms.gardenAt.value.x, 1);
		// The street light patches these afterwards.
		for (const chunk of ['color_fragment', 'emissivemap_fragment', 'opaque_fragment'])
			assert.equal(shader.fragmentShader.split(`#include <${chunk}>`).length, 2, chunk);
		assert.equal(shader.vertexShader.split('#include <project_vertex>').length, 2);
		// No left-over template text, and every bracket closed.
		assert.doesNotMatch(shader.fragmentShader, /GARDEN\.|\$\{|undefined|NaN/);
		for (const [open, close] of ['{}', '()'])
			assert.equal(
				shader.fragmentShader.split(open).length,
				shader.fragmentShader.split(close).length,
				`${open}${close}`
			);
	}
	assert.ok(parts[1].material.transparent && parts[2].material.transparent);
	assert.equal(garden.water, parts[1].material);
});

test("the sizes are the model's (well.py)", () => {
	const text = readFileSync(
		new URL('../../../concept-assets/city/generators/well.py', import.meta.url),
		'utf8'
	);
	const model: Record<string, number> = {};
	for (const [, names, values] of text.matchAll(
		/^([A-Z_0-9, ]+?) *= *([-\d., ()]+?)(?: *#.*)?$/gm
	)) {
		const numbers = values.match(/-?[\d.]+/g)!.map(Number);
		const keys = names.split(',').map((k) => k.trim());
		keys.forEach((k, i) => (model[k] = numbers[numbers.length - keys.length + i]));
	}
	for (const [key, value] of Object.entries(GARDEN)) assert.equal(model[key], value, key);
});

test('the noise table holds even, repeatable numbers from 0 to 1', () => {
	const at = [...noiseTable()].map(THREE.DataUtils.fromHalfFloat);
	assert.equal(at.length, 256 * 256);
	assert.ok(at.every((n) => n >= 0 && n <= 1));
	assert.ok(Math.abs(at.reduce((a, b) => a + b, 0) / at.length - 0.5) < 0.02);
	assert.equal(at[0], 0); // textHash( vec2( 0.0 ) ).x
});
