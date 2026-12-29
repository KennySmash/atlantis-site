// What hides what, settled before anything is coloured. Down the avenue most of the city stands behind something
// nearer, and graphics chips colour whatever comes first: up to three surfaces for every pixel seen, which was most of
// the frame on a tablet or a Chromebook. So the large still surfaces are drawn once beforehand into the depth buffer
// alone, merged and position-only, and the hidden ones behind them are then skipped.
//
// The merged corners round differently from the originals, so the occluders are set a hair further back: what they
// stand for always passes in front of them, and the picture stays the same.

import * as THREE from 'three';
import { buildShadowProxy } from './shadowProxy.ts';

/** The surfaces that hide the most: buildings, ground, the far towers, the well's shaft and the Lantern. */
const LARGE = /^(HERO_PAL|HERO_FACADE|HERO_LANTERN|NIGHT_FarBlocks|HERO_MAT_BK_WellTile)/;
/** Triangles smaller than this (m2) hide too little to be worth drawing twice. */
const MIN_AREA = 0.02;
const EVERYWHERE = new THREE.Sphere(new THREE.Vector3(), Infinity);

/** Set on a material that cuts part of itself away in its shader: it can't stand for what it would hide. */
export const CUT_AWAY = 'cutAway';

const hides = (m: THREE.Material): boolean =>
	LARGE.test(m.name) && !m.transparent && !(m.alphaTest > 0) && !m.userData[CUT_AWAY];

/** The occluders of the still meshes under `root`, in world space: at most one for each way of facing. */
export function buildOccluders(root: THREE.Object3D): THREE.Mesh[] {
	const out: THREE.Mesh[] = [];
	for (const side of [THREE.FrontSide, THREE.DoubleSide] as const) {
		const built = buildShadowProxy(root, EVERYWHERE, side, MIN_AREA, undefined, (mesh) => {
			const m = mesh.material;
			return mesh.visible && !Array.isArray(m) && m.side === side && hides(m);
		});
		if (!built) continue;
		const mesh = built.proxy;
		(mesh.material as THREE.Material).dispose();
		if (!compact(mesh.geometry)) continue;
		mesh.material = new THREE.MeshBasicMaterial({
			side,
			colorWrite: false,
			polygonOffset: true,
			polygonOffsetFactor: 1,
			polygonOffsetUnits: 4
		});
		mesh.name = 'Occluder';
		mesh.castShadow = false;
		mesh.layers.set(0);
		mesh.renderOrder = -1000;
		out.push(mesh);
	}
	return out;
}

/** Drop the corners no triangle uses. False when nothing is left. */
function compact(geometry: THREE.BufferGeometry): boolean {
	const index = geometry.index!.array as Uint32Array;
	const from = geometry.getAttribute('position').array as Float32Array;
	const place = new Uint32Array(from.length / 3);
	const to = new Float32Array(from.length);
	let n = 0;
	for (let i = 0; i < index.length; i++) {
		const v = index[i];
		if (!place[v]) {
			to.set(from.subarray(v * 3, v * 3 + 3), n * 3);
			place[v] = ++n;
		}
		index[i] = place[v] - 1;
	}
	geometry.setAttribute('position', new THREE.BufferAttribute(to.slice(0, n * 3), 3));
	geometry.computeBoundingSphere();
	return n > 0;
}
