// A light breeze in the /city hero's trees. The leaf, blossom and fruit
// materials move their vertices along a slow wave that travels across the
// avenue, plus a quicker flutter, so neighbouring trees never move together and
// a crown bends as one. Trunks and the far trees' cards stand still. It costs no
// draw calls, and stops with the scene clock (reduced motion).

import type * as THREE from 'three';

/** How far the crowns lean (m), and the leaves flutter. */
export const SWAY_M = 0.075;
export const FLUTTER_M = 0.028;
/** Materials that move, by the names the export gives them. */
const LEAFY = /^HERO_MAT_AP_(Leaf|Flower|Fruit)/;

export type Sway = { setTime(t: number): void };

const SWAY_MAIN = /* glsl */ `
#include <project_vertex>
{
	vec4 leaf = vec4( transformed, 1.0 );
	#ifdef USE_INSTANCING
		leaf = instanceMatrix * leaf;
	#endif
	leaf = modelMatrix * leaf;
	float wave = dot( leaf.xz, vec2( 0.11, 0.17 ) ) - 0.9 * swayTime;
	vec3 lean = vec3( 1.0, 0.0, 0.45 ) * ( sin( wave ) + 0.5 * sin( 2.3 * wave + 1.7 ) ) * ${SWAY_M.toFixed(3)};
	vec3 flutter = sin( leaf.yzx * vec3( 2.1, 2.7, 1.9 ) + swayTime * vec3( 2.6, 3.1, 2.2 ) ) * ${FLUTTER_M.toFixed(3)};
	mvPosition.xyz += mat3( viewMatrix ) * ( lean + flutter );
	gl_Position = projectionMatrix * mvPosition;
}
`;

/** Whether the export's material of this name is foliage that moves. */
export const isLeafy = (name: string): boolean => LEAFY.test(name);

/** Patch the foliage under `root`; call before anything else patches the same materials' shaders. */
export function createSway(root: THREE.Object3D): Sway {
	const time = { value: 0 };
	const seen = new Set<THREE.Material>();
	root.traverse((obj) => {
		const mesh = obj as THREE.Mesh;
		if (!mesh.isMesh) return;
		for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
			if (seen.has(m) || !isLeafy(m.name)) continue;
			seen.add(m);
			m.onBeforeCompile = (shader) => {
				shader.uniforms.swayTime = time;
				shader.vertexShader =
					'uniform float swayTime;\n' +
					shader.vertexShader.replace('#include <project_vertex>', SWAY_MAIN);
			};
			m.customProgramCacheKey = () => 'sway';
			m.needsUpdate = true;
		}
	});
	return {
		setTime(t) {
			time.value = t;
		}
	};
}
