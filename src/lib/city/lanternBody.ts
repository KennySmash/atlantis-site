// The Lantern's body on the /city page (concept-assets/city/generators/lantern.py):
// the heart's light on the ribs, collars and crown round it, warm floodlights up
// the stonework at night, and the tide rings: three gilded bands that ride the
// cage of ribs, slowly drawing together and apart like the tide they feed on.

import * as THREE from 'three';
import type { HeartBounds } from './lanternBeam.ts';

/** Name prefix of the body's materials (LANTERN_PAL in export_hero.py). */
export const LANTERN_BODY_PREFIX = 'HERO_LANTERN';

export const RINGS = 3;
/** Seconds for one rise and fall of a ring, and how far it moves, as a fraction of the heart's height. */
export const RING_PERIOD_S = 46;
export const RING_TRAVEL = 0.08;
/** A ring's height and thickness, and its gap to the ribs (m). */
const RING_HEIGHT = 5.2;
const RING_THICK = 1.7;
const RING_GAP = 0.9;
const RING_SEGMENTS = 72;
/** The ribs' outer radius up the cage, foot to top (m): LINE in lantern.py. */
const CAGE: readonly (readonly [number, number])[] = [
	[0, 40.5],
	[0.175, 41],
	[0.4, 39.6],
	[0.625, 37],
	[0.825, 34],
	[1, 31]
];

/** Outer radius of the cage of ribs at u (0 = the heart's foot, 1 = its top). */
export function cageRadius(u: number): number {
	const t = THREE.MathUtils.clamp(u, 0, 1);
	const i = Math.max(
		1,
		CAGE.findIndex(([v]) => v >= t)
	);
	const [u0, r0] = CAGE[i - 1];
	const [u1, r1] = CAGE[i];
	return r0 + ((r1 - r0) * (t - u0)) / (u1 - u0);
}

/** Where ring k hangs at time t (s): 0 = the heart's foot, 1 = its top. The rings never meet. */
export function ringHeight(k: number, t: number): number {
	return (
		(k + 1) / (RINGS + 1) + RING_TRAVEL * Math.sin((2 * Math.PI * t) / RING_PERIOD_S + k * 0.6)
	);
}

const PARS = /* glsl */ `
varying vec3 vLanternP;
varying vec3 vLanternN;
`;

/** Light the body from its own heart (day: a hint; night: the main light) and, at night, from floodlights at its foot, terraces and collars. */
export function patchLanternBody(
	material: THREE.Material,
	b: HeartBounds,
	night: THREE.IUniform<number>
): void {
	const heart = { value: new THREE.Vector4(b.centre[0], b.centre[2], b.bottom, b.top) };
	const radius = { value: b.radius };
	material.onBeforeCompile = (shader) => {
		shader.uniforms.uHeart = heart;
		shader.uniforms.uHeartR = radius;
		shader.uniforms.uLanternNight = night;
		shader.vertexShader =
			PARS +
			shader.vertexShader.replace(
				'#include <project_vertex>',
				`#include <project_vertex>
vLanternP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vLanternN = inverseTransformDirection( transformedNormal, viewMatrix );`
			);
		shader.fragmentShader =
			PARS +
			'uniform vec4 uHeart;\nuniform float uHeartR;\nuniform float uLanternNight;\n' +
			shader.fragmentShader.replace(
				'#include <emissivemap_fragment>',
				`#include <emissivemap_fragment>
{
	vec3 n = normalize( vLanternN );
	// The nearest point of the glass: a lit column, so light falls off with distance rather than its square.
	vec3 q = vec3( uHeart.x, clamp( vLanternP.y, uHeart.z + 8.0, uHeart.w - 8.0 ), uHeart.y );
	vec3 to = q - vLanternP;
	float d = max( length( to ) - uHeartR, 0.0 );
	float face = clamp( dot( n, normalize( to ) ) * 0.6 + 0.4, 0.0, 1.0 );
	vec3 light = vec3( 0.16, 0.78, 0.86 ) * ( face * face / ( 1.0 + d * d / 260.0 ) ) * mix( 0.16, 1.5, uLanternNight );
	// Floodlights: brightest just above each ledge that carries them.
	float h = vLanternP.y - uHeart.z + 200.0;
	float up = exp( - h / 26.0 ) + step( 61.0, h ) * step( h, 200.0 ) * exp( - ( h - 61.0 ) / 60.0 );
	up += step( 200.5, h ) * step( h, 408.0 ) * 0.75 * exp( - ( h - 200.5 ) / 70.0 );
	up += step( 408.5, h ) * step( h, 434.0 ) * exp( - ( h - 408.5 ) / 40.0 );
	light += vec3( 1.0, 0.66, 0.36 ) * ( up * ( 0.7 - 0.3 * n.y ) * 0.42 * uLanternNight );
	// The exchanger lights the crown's vanes from below, spent two thirds of the way up.
	light += vec3( 0.12, 0.85, 0.95 ) * ( step( 434.0, h ) * ( 1.0 - smoothstep( 436.0, 468.0, h ) ) * mix( 0.1, 1.0, uLanternNight ) )
		* smoothstep( 0.3, 0.8, diffuseColor.b / max( diffuseColor.r, 0.01 ) ); // cyan on gilding would only turn it olive
	// What the heart spills down the shaft under it, spent before the hall.
	light += vec3( 0.03, 0.5, 0.6 ) * ( step( h, 200.0 ) * exp( - ( 200.0 - h ) / 58.0 ) * 0.75 * uLanternNight );
	light += vec3( 0.03, 0.05, 0.075 ) * uLanternNight;
	totalEmissiveRadiance += diffuseColor.rgb * light;
}`
			);
	};
	material.customProgramCacheKey = () => 'lantern-body';
	material.needsUpdate = true;
}

/** One ring of radius 1 (its band keeps its size: the instance scales x and z about it), gilded round a groove of light. */
function ringGeometry(): THREE.BufferGeometry {
	const h = RING_HEIGHT / 2;
	const t = RING_THICK / 45;
	const profile = [
		[1 - t, -h],
		[1 - t * 0.2, -h],
		[1, -h * 0.36],
		[1 - t * 0.35, -h * 0.3],
		[1 - t * 0.35, h * 0.3],
		[1, h * 0.36],
		[1 - t * 0.2, h],
		[1 - t, h],
		[1 - t, -h]
	];
	const parts: number[] = [];
	const colour: number[] = [];
	const gold = new THREE.Color(0xe09c00);
	const light = new THREE.Color(0xa86a00);
	const at = (p: number[], k: number) => {
		const a = (2 * Math.PI * k) / RING_SEGMENTS;
		return [p[0] * Math.cos(a), p[1], p[0] * Math.sin(a)];
	};
	for (let i = 0; i < profile.length - 1; i++) {
		const c = i === 3 || i === 7 ? light : gold;
		for (let k = 0; k < RING_SEGMENTS; k++) {
			const q = [at(profile[i], k), at(profile[i], k + 1), at(profile[i + 1], k + 1)];
			const s = [at(profile[i], k), at(profile[i + 1], k + 1), at(profile[i + 1], k)];
			for (const p of [q[0], q[2], q[1], s[0], s[2], s[1]]) {
				parts.push(...p);
				colour.push(c.r, c.g, c.b);
			}
		}
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(parts, 3));
	g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
	g.computeVertexNormals();
	return g;
}

export type LanternBody = {
	object: THREE.Object3D;
	update(t: number): void;
	setNight(t: number): void;
	dispose(): void;
};

/** Light every body material under `root` and hang the rings round the heart. */
export function createLanternBody(root: THREE.Object3D, b: HeartBounds): LanternBody {
	const night = { value: 0 };
	const seen = new Set<THREE.Material>();
	root.traverse((o) => {
		const mesh = o as THREE.Mesh;
		if (!mesh.isMesh) return;
		for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
			if (seen.has(m) || !m.name.startsWith(LANTERN_BODY_PREFIX)) continue;
			seen.add(m);
			patchLanternBody(m, b, night);
		}
	});

	const geometry = ringGeometry();
	const material = new THREE.MeshStandardMaterial({
		vertexColors: true,
		roughness: 0.55,
		metalness: 0.15
	});
	material.name = 'LanternRings';
	// The groove (the paler vertices) shines, softly; the gold only catches the heart's light.
	const glow = { value: 0 };
	material.onBeforeCompile = (shader) => {
		shader.uniforms.uRingGlow = glow;
		shader.fragmentShader =
			'uniform float uRingGlow;\n' +
			shader.fragmentShader.replace(
				'#include <emissivemap_fragment>',
				`#include <emissivemap_fragment>
{
	float groove = 1.0 - smoothstep( 0.42, 0.6, vColor.r );
	totalEmissiveRadiance += mix( vColor.rgb * mix( vec3( 0.14, 0.12, 0.0 ), vec3( 0.7, 0.6, 0.3 ), uRingGlow ), vec3( 1.0, 0.58, 0.14 ) * ( 0.6 * uRingGlow ), groove );
}`
			);
	};
	material.customProgramCacheKey = () => 'lantern-rings';
	const rings = new THREE.InstancedMesh(geometry, material, RINGS);
	rings.name = 'LanternTideRings';
	rings.position.set(b.centre[0], b.bottom, b.centre[2]);
	const height = b.top - b.bottom;
	rings.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), height * 0.6);

	const m = new THREE.Matrix4();
	const p = new THREE.Vector3();
	const s = new THREE.Vector3();
	const q = new THREE.Quaternion();
	const e = new THREE.Euler();
	const update = (t: number): void => {
		for (let k = 0; k < RINGS; k++) {
			const u = ringHeight(k, t);
			const r = cageRadius(u) + RING_GAP + RING_THICK;
			e.set(0.022 * Math.sin(t * 0.11 + k), 0, 0.022 * Math.cos(t * 0.09 + k * 2));
			rings.setMatrixAt(k, m.compose(p.set(0, u * height, 0), q.setFromEuler(e), s.set(r, 1, r)));
		}
		rings.instanceMatrix.needsUpdate = true;
	};
	update(0);
	return {
		object: rings,
		update,
		setNight(t) {
			night.value = glow.value = Math.min(1, Math.max(0, t));
		},
		dispose() {
			geometry.dispose();
			material.dispose();
			rings.dispose();
		}
	};
}
