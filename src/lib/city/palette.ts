// The buildings' surfaces share one material: hero_glb.mjs joins a tile's surfaces into one HERO_PAL mesh whose _RM
// attribute holds each vertex's roughness and metalness, so a tile costs one draw call instead of one per finish.

import * as THREE from 'three';

export const PALETTE_MATERIAL = 'HERO_PAL';
/** The glb's _RM, as GLTFLoader names it. */
const ATTRIBUTE = '_rm';

/** Read roughness and metalness from the meshes' own vertices. Call it before the street light patches the material. */
export function applyPalette(root: THREE.Object3D): void {
	const done = new Set<THREE.Material>();
	root.traverse((obj) => {
		const mesh = obj as THREE.Mesh;
		if (!mesh.isMesh || !mesh.geometry.getAttribute(ATTRIBUTE)) return;
		for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
			if (m.name !== PALETTE_MATERIAL || done.has(m)) continue;
			done.add(m);
			patch(m);
		}
	});
}

function patch(material: THREE.Material): void {
	material.onBeforeCompile = (shader) => {
		shader.vertexShader =
			`attribute vec4 ${ATTRIBUTE};\nvarying vec2 vRoughMetal;\n` +
			shader.vertexShader.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>\nvRoughMetal = ${ATTRIBUTE}.xy;`
			);
		shader.fragmentShader =
			'varying vec2 vRoughMetal;\n' +
			shader.fragmentShader
				.replace(
					'#include <roughnessmap_fragment>',
					'float roughnessFactor = roughness * vRoughMetal.x;'
				)
				.replace(
					'#include <metalnessmap_fragment>',
					'float metalnessFactor = metalness * vRoughMetal.y;'
				);
	};
	material.customProgramCacheKey = () => 'palette';
	material.needsUpdate = true;
}
