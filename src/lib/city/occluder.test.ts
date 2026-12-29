import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildOccluders } from './occluder.ts';

function wall(name: string, side: THREE.Side = THREE.DoubleSide, size = 4): THREE.Mesh {
	const material = new THREE.MeshStandardMaterial({ side });
	material.name = name;
	return new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
}

const triangles = (m: THREE.Mesh): number => m.geometry.index!.count / 3;

test('the big still surfaces go in, one mesh for each way of facing', () => {
	const root = new THREE.Group();
	root.add(wall('HERO_PAL', THREE.FrontSide), wall('HERO_FACADE'), wall('HERO_MAT_BK_WellTile'));
	const built = buildOccluders(root);
	assert.deepEqual(
		built.map((m) => [(m.material as THREE.Material).side, triangles(m)]),
		[
			[THREE.FrontSide, 2],
			[THREE.DoubleSide, 4]
		]
	);
	for (const m of built) {
		const mat = m.material as THREE.Material;
		assert.equal(mat.colorWrite, false);
		assert.ok(mat.polygonOffset && mat.polygonOffsetFactor > 0 && mat.polygonOffsetUnits > 0);
		assert.ok(m.renderOrder < 0, 'drawn before everything');
		assert.equal(m.castShadow, false);
		assert.ok(m.layers.isEnabled(0));
	}
});

test('what is clear, cut away, moving or hidden hides nothing', () => {
	const root = new THREE.Group();
	const clear = wall('HERO_PAL');
	(clear.material as THREE.Material).transparent = true;
	const cut = wall('HERO_LANTERN');
	(cut.material as THREE.Material).userData.cutAway = true;
	const hidden = wall('HERO_PAL');
	hidden.visible = false;
	root.add(clear, cut, hidden, wall('HERO_MAT_AP_LeafA'), wall('HERO_TreeCards'));
	assert.deepEqual(buildOccluders(root), []);
});

test('small triangles are left out, and so are the corners only they used', () => {
	const root = new THREE.Group();
	root.add(wall('HERO_PAL', THREE.DoubleSide, 4), wall('HERO_PAL', THREE.DoubleSide, 0.1));
	const [built] = buildOccluders(root);
	assert.equal(triangles(built), 2);
	assert.equal(built.geometry.getAttribute('position').count, 4);
	assert.ok(built.geometry.boundingSphere!.radius > 2);
});

test('a mirrored one-sided wall keeps facing the way it is drawn', () => {
	const root = new THREE.Group();
	const mesh = wall('HERO_PAL', THREE.FrontSide);
	mesh.scale.x = -1;
	root.add(mesh);
	const [built] = buildOccluders(root);
	const pos = built.geometry.getAttribute('position');
	const [a, b, c] = [0, 1, 2].map((k) =>
		new THREE.Vector3().fromBufferAttribute(
			pos as THREE.BufferAttribute,
			built.geometry.index!.getX(k)
		)
	);
	// three.js turns the front round for a mirrored mesh, so it still faces +z.
	assert.ok(b.sub(a).cross(c.sub(a)).z > 0);
});
