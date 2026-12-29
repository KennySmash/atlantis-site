// Sun shadow casters merged into one depth-only mesh. Every caster costs a
// draw call in the shadow pass (about 110 near the plaza), which put the
// desktop frame over the 300-call budget. The city is static (the glb's only
// animation is the camera) and every material is opaque, so the casters'
// positions, baked into world space, cast the same shadow in one call.
//
// The proxy sits on PROXY_LAYER, which the camera sees only while the shadow
// map renders (installShadowLayer), so the main pass never draws it.

import * as THREE from 'three';

/** Layer of the shadow proxy: visible to the shadow pass only. */
export const SHADOW_PROXY_LAYER = 31;

/** Where the shadow map looks: a square of half-size `half` round `centre`, for a light from any of `dirs`. */
export type ShadowView = {
	centre: THREE.Vector3;
	half: number;
	/** Unit vectors towards the light (the sun's, the moon's). */
	dirs: THREE.Vector3[];
	/** Smallest area (m2) a triangle may cover in the shadow map. */
	minArea: number;
};

const _sphere = new THREE.Sphere();
const _matrix = new THREE.Matrix4();
const _instance = new THREE.Matrix4();
const _v = new THREE.Vector3();

/**
 * Bake every mesh under `root` (and every instance of an InstancedMesh) whose
 * world bounding sphere meets `within` into one position-only, indexed mesh.
 * Returns the proxy and the meshes it replaces, or null when nothing meets `within`.
 * Triangles under `minArea` (m2, in world space) are left out: leaves, glazing bars
 * and rail bars smaller than a shadow-map texel cost a vertex pass and show nothing.
 * With `view`, so are those that every light in it sees edge-on or outside its map.
 * `include` picks the meshes; without it, all of them.
 */
export function buildShadowProxy(
	root: THREE.Object3D,
	within: THREE.Sphere,
	side: THREE.Side = THREE.DoubleSide,
	minArea = 0,
	view?: ShadowView,
	include: (mesh: THREE.Mesh) => boolean = () => true
): { proxy: THREE.Mesh; casters: THREE.Mesh[] } | null {
	root.updateMatrixWorld(true);
	const parts: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }[] = [];
	const casters: THREE.Mesh[] = [];

	root.traverse((obj) => {
		const mesh = obj as THREE.Mesh;
		if (!mesh.isMesh || !mesh.geometry.getAttribute('position') || !include(mesh)) return;
		const geometry = mesh.geometry;
		if (!geometry.boundingSphere) geometry.computeBoundingSphere();
		const local = geometry.boundingSphere!;
		const instanced = mesh as THREE.InstancedMesh;
		let used = false;
		if (instanced.isInstancedMesh) {
			for (let i = 0; i < instanced.count; i++) {
				instanced.getMatrixAt(i, _instance);
				_matrix.multiplyMatrices(mesh.matrixWorld, _instance);
				if (!_sphere.copy(local).applyMatrix4(_matrix).intersectsSphere(within)) continue;
				parts.push({ geometry, matrix: _matrix.clone() });
				used = true;
			}
		} else if (_sphere.copy(local).applyMatrix4(mesh.matrixWorld).intersectsSphere(within)) {
			parts.push({ geometry, matrix: mesh.matrixWorld.clone() });
			used = true;
		}
		if (used) casters.push(mesh);
	});
	if (!parts.length) return null;

	let vertices = 0;
	let indices = 0;
	for (const { geometry } of parts) {
		const count = geometry.getAttribute('position').count;
		vertices += count;
		indices += geometry.index ? geometry.index.count : count;
	}
	const positions = new Float32Array(vertices * 3);
	const index = new Uint32Array(indices);
	const maps = view?.dirs.map((dir) => mapPlane(dir, view.centre)) ?? [];
	const shows = (a: number, b: number, c: number): boolean =>
		!view || maps.some((m) => showsInMap(positions, m, a, b, c, view));
	let v = 0;
	let k = 0;
	for (const { geometry, matrix } of parts) {
		const pos = geometry.getAttribute('position');
		// three.js turns the front of a mirrored mesh round; baked in, its triangles have to turn themselves.
		const [second, third] = matrix.determinant() < 0 ? [2, 1] : [1, 2];
		for (let i = 0; i < pos.count; i++) {
			_v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
			positions[(v + i) * 3] = _v.x;
			positions[(v + i) * 3 + 1] = _v.y;
			positions[(v + i) * 3 + 2] = _v.z;
		}
		if (geometry.index) {
			const src = geometry.index;
			for (let i = 0; i + 2 < src.count; i += 3) {
				k = addTriangle(
					positions,
					index,
					k,
					src.getX(i) + v,
					src.getX(i + second) + v,
					src.getX(i + third) + v,
					minArea,
					shows
				);
			}
		} else {
			for (let i = 0; i + 2 < pos.count; i += 3) {
				k = addTriangle(positions, index, k, v + i, v + i + second, v + i + third, minArea, shows);
			}
		}
		v += pos.count;
	}

	const merged = new THREE.BufferGeometry();
	merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
	merged.setIndex(new THREE.BufferAttribute(k < indices ? index.slice(0, k) : index, 1));
	merged.computeBoundingSphere();

	// Never shaded: only the shadow pass's depth material reads it.
	const proxy = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ side }));
	proxy.name = 'ShadowProxy';
	proxy.castShadow = true;
	proxy.receiveShadow = false;
	proxy.layers.set(SHADOW_PROXY_LAYER);
	return { proxy, casters };
}

/** World space to a light's shadow-map plane, in metres from its middle: rows of (x, y), as three.js aims the light. */
type MapPlane = { x: THREE.Vector3; y: THREE.Vector3; ox: number; oy: number };

function mapPlane(dir: THREE.Vector3, centre: THREE.Vector3): MapPlane {
	const m = new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
	const x = new THREE.Vector3().setFromMatrixColumn(m, 0);
	const y = new THREE.Vector3().setFromMatrixColumn(m, 1);
	return { x, y, ox: x.dot(centre), oy: y.dot(centre) };
}

/** Whether triangle a, b, c covers at least view.minArea of the map and is not wholly past one of its sides. */
function showsInMap(
	p: Float32Array,
	{ x, y, ox, oy }: MapPlane,
	a: number,
	b: number,
	c: number,
	{ half, minArea }: ShadowView
): boolean {
	const u = (i: number): number => p[i * 3] * x.x + p[i * 3 + 1] * x.y + p[i * 3 + 2] * x.z - ox;
	const w = (i: number): number => p[i * 3] * y.x + p[i * 3 + 1] * y.y + p[i * 3 + 2] * y.z - oy;
	const [ua, ub, uc, wa, wb, wc] = [u(a), u(b), u(c), w(a), w(b), w(c)];
	if (Math.min(ua, ub, uc) > half || Math.max(ua, ub, uc) < -half) return false;
	if (Math.min(wa, wb, wc) > half || Math.max(wa, wb, wc) < -half) return false;
	return Math.abs((ub - ua) * (wc - wa) - (uc - ua) * (wb - wa)) / 2 >= minArea;
}

/** Append triangle a, b, c to `index` at `k` unless it is smaller than `minArea` or doesn't show; returns the next free place. */
function addTriangle(
	p: Float32Array,
	index: Uint32Array,
	k: number,
	a: number,
	b: number,
	c: number,
	minArea: number,
	shows: (a: number, b: number, c: number) => boolean
): number {
	if (!shows(a, b, c)) return k;
	if (minArea > 0) {
		const [i, j, l] = [a * 3, b * 3, c * 3];
		const ux = p[j] - p[i];
		const uy = p[j + 1] - p[i + 1];
		const uz = p[j + 2] - p[i + 2];
		const wx = p[l] - p[i];
		const wy = p[l + 1] - p[i + 1];
		const wz = p[l + 2] - p[i + 2];
		if (Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2 < minArea) return k;
	}
	index[k] = a;
	index[k + 1] = b;
	index[k + 2] = c;
	return k + 3;
}

/**
 * Let the camera see SHADOW_PROXY_LAYER only while the shadow map renders.
 * three.js tests shadow casters against the *main* camera's layers, after the
 * main pass has already been projected, so this hides the proxy from the
 * main pass without hiding it from the shadow pass. Returns an uninstaller.
 */
export function installShadowLayer(renderer: THREE.WebGLRenderer): () => void {
	const shadowMap = renderer.shadowMap;
	const render = shadowMap.render;
	shadowMap.render = function (lights, scene, camera) {
		const had = camera.layers.isEnabled(SHADOW_PROXY_LAYER);
		camera.layers.enable(SHADOW_PROXY_LAYER);
		try {
			render.call(this, lights, scene, camera);
		} finally {
			if (!had) camera.layers.disable(SHADOW_PROXY_LAYER);
		}
	};
	return () => {
		shadowMap.render = render;
	};
}
