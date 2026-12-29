// The /city hero's street light, tower windows and paving, all done in the
// materials' own shaders so they cost no triangles and no draw calls.
//
// Street light: every lamp, lantern and lit shop under the scene is splatted
// into one small top-down map of the avenue and plaza (rgb = warm light on the
// ground there, a = the height of that ground). Each material adds
// colour x map at night, fading above the lamps' height, so pools of light
// fall on the road, the walls, the trees and the people alike.
//
// Tower windows: materials the export names HERO_FACADE (the plain towers and
// blocks far up the avenue) get a grid of windows on their walls: glass by
// day, about a third of them lit at night.
//
// Paving: the avenue's road and pavements get setts, slabs and edge bands.

import * as THREE from 'three';
import { LANTERN_HEART_MATERIAL } from './lanternBeam.ts';
import { nightEmissive } from './night.ts';
import type { Avenue, Vec3 } from './props.ts';
import { isLeafy } from './sway.ts';

/** Material name prefix of walls that get drawn windows. */
export const FACADE_PREFIX = 'HERO_FACADE';

/** The map: metres per texel and the margin round the lights it covers. */
export const LIGHT_CELL_M = 0.75;
/** A lamp's light reaches this far on the ground (m), and halves at about LIGHT_CORE_M. */
export const LIGHT_REACH_M = 17;
const LIGHT_CORE_M = 3.4;
/** Lit surfaces (shop rooms, lanterns) become one light per cell of this size (m), with a shorter reach. */
const GLOW_CELL_M = 4;
const GLOW_REACH_M = 10;
/** Relative strengths of the pools. */
const LAMP_GAIN = 1.45;
const GLOW_GAIN = 0.26;
const WALKWAY_GAIN = 0.5;
const POOL_COLOR: Vec3 = [1, 0.66, 0.34];
/** Lit surfaces that light the street, by material name. */
const GLOW_MATERIALS: ReadonlySet<string> = new Set(['NIGHT_MAT_BK_Room', 'NIGHT_MAT_BK_Lantern']);
/** The glowing ring round the well lights the plaza: lamps round it, their distance out (m) and light (rgb). */
const RING_LIGHTS = 14;
const RING_LIGHT_R = 9;
const RING_COLOR: Vec3 = [0.05, 0.075, 0.09];
/** Downlights under the raised walkway: metres apart, and their distance from the avenue's axis. */
const WALKWAY_LIGHT_STEP_M = 11;
const WALKWAY_LIGHT_X = 20;

/** Lamps on the plaza behind the camera, falling forward over the nearest paving: metres from the well, and light. */
const REAR_LIGHT_Z = 18;
const REAR_LIGHT_XS = [-11, 11];
const REAR_LIGHT_REACH_M = 24;
const REAR_LIGHT_CORE_M = 6;
const REAR_GAIN = 0.5;

/** Low warm lamps in the median's beds: metres from the well to the first and last, apart, and their light. */
const MEDIAN_LIGHT_FROM_M = 24;
const MEDIAN_LIGHT_TO_M = 96;
const MEDIAN_LIGHT_STEP_M = 9;
const MEDIAN_LIGHT_REACH_M = 11;
const MEDIAN_GAIN = 0.42;

/** `core`: the distance (m) at which the light has halved. */
export type StreetLight = { position: Vec3; color: Vec3; reach: number; core?: number };

export type LightMap = {
	/** [x, z] of the first texel's corner and the size covered, in metres. */
	origin: [number, number];
	size: [number, number];
	nx: number;
	nz: number;
	/** nx * nz texels of rgb light and ground height, row-major by z. */
	data: Float32Array;
};

type Uniforms = {
	cityNight: THREE.IUniform<number>;
	cityMap: THREE.IUniform<THREE.Texture>;
	/** origin x, z, then 1 / size x, z. */
	cityMapRect: THREE.IUniform<THREE.Vector4>;
	/** The paved stretch: z from, z to (metres, from < to). */
	cityPave: THREE.IUniform<THREE.Vector2>;
	/** Roughness past which a surface takes the sky's light for its reflection. */
	cityGloss: THREE.IUniform<number>;
};

export type CityLight = {
	/** Patch every standard material under `root` that isn't patched yet. */
	apply(root: THREE.Object3D): void;
	/** Read the lamps and lit shops under `root` afresh: more of them have arrived. */
	relight(root: THREE.Object3D): void;
	setNight(night: number): void;
	/** Whether polished surfaces mirror the sky, or only the smoothest. */
	setGlossy(glossy: boolean): void;
	dispose(): void;
};

/** Light at `d` metres from a lamp of the given reach: 1 beneath it, 0 at the reach and beyond. */
export function falloff(d: number, reach: number, core = LIGHT_CORE_M): number {
	if (d >= reach) return 0;
	const edge = 1 - (d / reach) ** 2;
	return (edge * edge) / (1 + (d / core) ** 2);
}

/** Height of the avenue's paving at world z, linear between the profile's points and held past its ends. */
export function avenueHeight(avenue: Avenue, z: number): number {
	const p = avenue.profile;
	for (let i = 1; i < p.length; i++) {
		const [z0, y0] = p[i - 1];
		const [z1, y1] = p[i];
		if (z >= z1 || i === p.length - 1)
			return y0 + (y1 - y0) * THREE.MathUtils.clamp((z - z0) / (z1 - z0), 0, 1);
	}
	return p[0][1];
}

/** The lamps (instances of a NIGHT_Lamp mesh, or single nodes) and lit shop surfaces under `root`. */
export function streetLights(root: THREE.Object3D): StreetLight[] {
	const out: StreetLight[] = [];
	const cells = new Map<string, { sum: THREE.Vector3; n: number }>();
	const v = new THREE.Vector3();
	const m = new THREE.Matrix4();
	const lampColor = POOL_COLOR.map((c) => c * LAMP_GAIN) as Vec3;
	root.updateMatrixWorld(true);
	root.traverse((obj) => {
		const mesh = obj as THREE.Mesh;
		if (!mesh.isMesh || Array.isArray(mesh.material) || !nightEmissive(mesh.material)) return;
		const geo = mesh.geometry;
		if (mesh.material.name === 'NIGHT_Lamp') {
			if (!geo.boundingBox) geo.computeBoundingBox();
			const centre = geo.boundingBox!.getCenter(new THREE.Vector3());
			const inst = mesh as THREE.InstancedMesh;
			for (let i = 0; i < (inst.isInstancedMesh ? inst.count : 1); i++) {
				v.copy(centre);
				if (inst.isInstancedMesh) {
					inst.getMatrixAt(i, m);
					v.applyMatrix4(m);
				}
				v.applyMatrix4(mesh.matrixWorld);
				out.push({ position: [v.x, v.y, v.z], color: lampColor, reach: LIGHT_REACH_M });
			}
		} else if (GLOW_MATERIALS.has(mesh.material.name)) {
			const pos = geo.getAttribute('position');
			for (let i = 0; i < pos.count; i++) {
				v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
				const key = `${Math.floor(v.x / GLOW_CELL_M)},${Math.floor(v.y / GLOW_CELL_M)},${Math.floor(v.z / GLOW_CELL_M)}`;
				const c = cells.get(key) ?? { sum: new THREE.Vector3(), n: 0 };
				c.sum.add(v);
				c.n++;
				cells.set(key, c);
			}
		}
	});
	const glow = POOL_COLOR.map((c) => c * GLOW_GAIN) as Vec3;
	for (const { sum, n } of cells.values())
		out.push({ position: [sum.x / n, sum.y / n, sum.z / n], color: glow, reach: GLOW_REACH_M });
	return out;
}

/** The row of downlights under the raised walkway on both sides of the avenue. */
export function walkwayLights(avenue: Avenue): StreetLight[] {
	const out: StreetLight[] = [];
	const color = POOL_COLOR.map((c) => c * WALKWAY_GAIN) as Vec3;
	const [z0, z1] = avenue.paved;
	for (let z = z1 - 6; z > z0; z -= WALKWAY_LIGHT_STEP_M)
		for (const x of [-WALKWAY_LIGHT_X, WALKWAY_LIGHT_X])
			out.push({ position: [x, avenueHeight(avenue, z) + 8, z], color, reach: GLOW_REACH_M });
	return out;
}

/** The well ring's light on the plaza round `centre`. */
export function ringLights(centre: Vec3): StreetLight[] {
	return Array.from({ length: RING_LIGHTS }, (_, k) => {
		const a = (k / RING_LIGHTS) * 2 * Math.PI;
		const at: Vec3 = [
			centre[0] + RING_LIGHT_R * Math.cos(a),
			centre[1],
			centre[2] + RING_LIGHT_R * Math.sin(a)
		];
		return { position: at, color: RING_COLOR, reach: GLOW_REACH_M };
	});
}

/** The lamps behind the camera, on the far side of the well from the avenue. */
export function medianLights(well: Vec3): StreetLight[] {
	const color = POOL_COLOR.map((c) => c * MEDIAN_GAIN) as Vec3;
	const lights: StreetLight[] = [];
	for (let d = MEDIAN_LIGHT_FROM_M; d <= MEDIAN_LIGHT_TO_M; d += MEDIAN_LIGHT_STEP_M)
		lights.push({
			position: [well[0], well[1], well[2] - d],
			color,
			reach: MEDIAN_LIGHT_REACH_M
		});
	return lights;
}

export function rearLights(well: Vec3): StreetLight[] {
	const color = POOL_COLOR.map((c) => c * REAR_GAIN) as Vec3;
	return REAR_LIGHT_XS.map((x) => ({
		position: [well[0] + x, well[1], well[2] + REAR_LIGHT_Z],
		color,
		reach: REAR_LIGHT_REACH_M,
		core: REAR_LIGHT_CORE_M
	}));
}

/**
 * Splat the lights nobody is high above (within 9 m over the paving) into a
 * top-down map that covers them all.
 */
export function buildLightMap(lights: readonly StreetLight[], avenue: Avenue): LightMap {
	const low = lights.filter((l) => l.position[1] - avenueHeight(avenue, l.position[2]) < 9);
	const xs = low.map((l) => l.position[0]);
	const zs = low.map((l) => l.position[2]);
	const pad = LIGHT_REACH_M;
	const x0 = Math.min(-avenue.half_width, ...xs) - pad;
	const x1 = Math.max(avenue.half_width, ...xs) + pad;
	const ends = avenue.profile.map((p) => p[0]);
	const [p0, p1] = [Math.min(...ends), Math.max(...ends)];
	const z0 = Math.min(p0, ...zs) - pad;
	const z1 = Math.max(p1, ...zs) + pad;
	const nx = Math.ceil((x1 - x0) / LIGHT_CELL_M);
	const nz = Math.ceil((z1 - z0) / LIGHT_CELL_M);
	const data = new Float32Array(nx * nz * 4);
	for (let j = 0; j < nz; j++) {
		const y = avenueHeight(avenue, z0 + (j + 0.5) * LIGHT_CELL_M);
		for (let i = 0; i < nx; i++) data[(j * nx + i) * 4 + 3] = y;
	}
	for (const { position, color, reach, core } of low) {
		const ci = (position[0] - x0) / LIGHT_CELL_M - 0.5;
		const cj = (position[2] - z0) / LIGHT_CELL_M - 0.5;
		const r = reach / LIGHT_CELL_M;
		for (let j = Math.max(0, Math.ceil(cj - r)); j <= Math.min(nz - 1, cj + r); j++)
			for (let i = Math.max(0, Math.ceil(ci - r)); i <= Math.min(nx - 1, ci + r); i++) {
				const f = falloff(Math.hypot(i - ci, j - cj) * LIGHT_CELL_M, reach, core);
				const k = (j * nx + i) * 4;
				for (let c = 0; c < 3; c++) data[k + c] += color[c] * f;
			}
	}
	return {
		origin: [x0, z0],
		size: [nx * LIGHT_CELL_M, nz * LIGHT_CELL_M],
		nx,
		nz,
		data
	};
}

const VERTEX_PARS = /* glsl */ `
varying vec3 vCityPos;
varying vec3 vCityNormal;
`;
const VERTEX_MAIN = /* glsl */ `
#include <project_vertex>
{
	vec4 cityPos = vec4( transformed, 1.0 );
	#ifdef USE_INSTANCING
		cityPos = instanceMatrix * cityPos;
	#endif
	#ifdef USE_BATCHING
		cityPos = batchingMatrix * cityPos;
	#endif
	vCityPos = ( modelMatrix * cityPos ).xyz;
	vCityNormal = inverseTransformDirection( transformedNormal, viewMatrix );
}
`;

const FRAGMENT_PARS = /* glsl */ `
varying vec3 vCityPos;
varying vec3 vCityNormal;
uniform float cityNight;
uniform sampler2D cityMap;
uniform vec4 cityMapRect;
uniform vec2 cityPave;
uniform float cityGloss;
float cityWindowLight = 0.0;
float cityWindowTone = 0.0;
float citySkyline = 0.0;

float cityHash( vec2 p ) {
	vec3 q = fract( vec3( p.xyx ) * 0.1031 );
	q += dot( q, q.yzx + 33.33 );
	return fract( ( q.x + q.y ) * q.z );
}
// How much of a pixel w wide at x lies in the stretch a..b of every unit cell.
float cityStripe( float x, float w, float a, float b ) {
	float k = max( w, 1e-4 );
	float lo = x - 0.5 * k, hi = x + 0.5 * k;
	float A = floor( lo ) * ( b - a ) + clamp( fract( lo ) - a, 0.0, b - a );
	float B = floor( hi ) * ( b - a ) + clamp( fract( hi ) - a, 0.0, b - a );
	return ( B - A ) / k;
}
vec4 cityLightAt( vec3 p ) {
	vec2 uv = ( p.xz - cityMapRect.xy ) * cityMapRect.zw;
	if ( uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ) return vec4( 0.0 );
	return texture2D( cityMap, uv );
}
`;

/** Windows on the plain towers. Walls face one of 16 directions, so round towers get upright strips. */
const FACADE_MAIN = /* glsl */ `
if ( abs( vCityNormal.y ) < 0.4 ) {
	float sector = floor( atan( vCityNormal.z, vCityNormal.x ) * 2.5464791 + 0.5 );
	float a = sector * 0.39269908;
	vec2 q = vec2( dot( vCityPos.xz, vec2( - sin( a ), cos( a ) ) ) / 4.4, vCityPos.y / 4.2 );
	// The skyline's towers don't share one window: ribbons, piers or panes, told apart by their wall's colour.
	vec2 wide = vec2( 0.2, 0.8 ), tall = vec2( 0.24, 0.82 );
	float skyline = 0.0, kin = 0.0;
	#ifdef USE_COLOR
		if ( distance( vCityPos, cameraPosition ) > 700.0 ) {
			skyline = 1.0;
			wide = vec2( 0.1, 0.9 );
			tall = vec2( 0.2, 0.86 );
			float kind = fract( dot( vColor.rgb, vec3( 3.1, 5.7, 2.3 ) ) );
			if ( kind < 0.33 ) { wide = vec2( 0.03, 0.97 ); tall = vec2( 0.42, 0.8 ); }
			else if ( kind < 0.66 ) { wide = vec2( 0.3, 0.76 ); tall = vec2( 0.04, 0.96 ); }
			kin = kind;
		}
	#endif
	vec2 w = vec2( length( vec2( dFdx( vCityPos.x ), dFdy( vCityPos.x ) ) ) + length( vec2( dFdx( vCityPos.z ), dFdy( vCityPos.z ) ) ), length( vec2( dFdx( vCityPos.y ), dFdy( vCityPos.y ) ) ) ) / vec2( 4.4, 4.2 );
	w = min( w, vec2( 4.0 ) );
	float glass = cityStripe( q.x, w.x, wide.x, wide.y ) * cityStripe( q.y, w.y, tall.x, tall.y );
	vec2 cell = floor( q ) + sector * 17.0;
	float block = cityHash( floor( cell / vec2( 6.0, 9.0 ) ) + 5.0 );
	float r = cityHash( cell );
	float lit = step( r, 0.16 + 0.4 * block );
	// Out there whole floors are lit or dark together, and the towers by the Lantern keep theirs low.
	float quiet = 1.0 - 0.45 * ( 1.0 - smoothstep( 160.0, 420.0, abs( vCityPos.x ) ) );
	float storey = cityHash( vec2( floor( q.y / 2.0 ), 3.0 + floor( kin * 40.0 ) ) );
	lit = mix( lit, step( storey, 0.52 * quiet ) * step( r, 0.82 ) + step( r, 0.07 ), skyline );
	// Past about a window per pixel the grid would sparkle: settle to its average there.
	lit = mix( lit, mix( 0.36, 0.3 * quiet, skyline ), smoothstep( 0.6, 1.6, max( w.x, w.y ) ) );
	cityWindowLight = glass * lit;
	cityWindowTone = mix( cityHash( cell + 71.0 ), fract( kin * 7.0 ), skyline );
	// One tower in four glows aqua and one in four a deep amber.
	cityWindowTone = skyline > 0.5 ? ( cityWindowTone < 0.25 ? 1.0 : cityWindowTone < 0.5 ? 2.0 : cityWindowTone < 0.75 ? 0.8 : 0.0 ) : cityWindowTone;
	citySkyline = skyline;
	// The skyline's glass keeps to its own tower's colour, or from here they would all turn the same blue.
	vec3 pane = mix( vec3( 0.1, 0.2, 0.3 ), diffuseColor.rgb * 0.5 + vec3( 0.0, 0.02, 0.05 ), 0.8 * skyline );
	diffuseColor.rgb = mix( diffuseColor.rgb, pane * ( 0.7 + 0.6 * r ), glass * 0.62 );
	diffuseColor.rgb *= 1.0 - 0.16 * cityStripe( q.y, w.y, 0.92, 1.0 );
}
`;

/** Setts on the road, slabs on the pavements, darker bands along the kerbs and across every 12 m. */
const PAVING_MAIN = /* glsl */ `
if ( vCityNormal.y > 0.9 && vCityPos.z > cityPave.x && vCityPos.z < cityPave.y && abs( vCityPos.x ) < 24.3 ) {
	float off = abs( vCityPos.y - cityLightAt( vCityPos ).a );
	float ax = abs( vCityPos.x );
	// The middle belongs to the median's beds and the tram, but for the stretch before the plaza.
	bool road = ax < 13.6 && ( ax > 2.2 || vCityPos.z > cityPave.y - 36.0 );
	if ( off < 0.12 && ( road || ax > 17.2 ) ) {
		vec2 size = road ? vec2( 0.9, 0.45 ) : vec2( 1.2, 1.8 );
		vec2 q = vCityPos.xz / size;
		vec2 fw = min( fwidth( q ), vec2( 4.0 ) );
		float row = floor( q.y );
		q.x += 0.5 * mod( row, 2.0 );
		float near = 1.0 - smoothstep( 0.35, 1.0, max( fw.x, fw.y ) );
		float joint = 1.0 - ( 1.0 - cityStripe( q.x, fw.x, 0.0, 0.05 ) ) * ( 1.0 - cityStripe( q.y, fw.y, 0.0, 0.08 ) );
		float tone = 1.0 + ( cityHash( floor( q ) ) - 0.5 ) * 0.2 * near;
		float zw = fwidth( vCityPos.z ) / 12.0;
		float across = cityStripe( vCityPos.z / 12.0, zw, 0.0, 0.1 );
		if ( road ) {
			float xw = fwidth( vCityPos.x );
			float edge = smoothstep( 12.3 - xw, 12.3 + xw, ax ) + 1.0 - smoothstep( 3.3 - xw, 3.3 + xw, ax );
			diffuseColor.rgb *= mix( vec3( 0.46, 0.45, 0.45 ), vec3( 0.84, 0.71, 0.57 ), clamp( max( edge, across ), 0.0, 1.0 ) );
			// A current inlaid down each side of the road, towards the beacon.
			float wave = abs( ax - 8.0 - 1.1 * sin( vCityPos.z * 0.3 ) );
			float inlay = 1.0 - smoothstep( 0.2 - xw, 0.2 + xw, wave );
			inlay = max( inlay, 0.7 * ( 1.0 - smoothstep( 0.09 - xw, 0.09 + xw, abs( wave - 0.55 ) ) ) );
			diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.07, 0.3, 0.32 ), clamp( inlay, 0.0, 1.0 ) * ( 1.0 - across ) * 0.85 );
		} else {
			diffuseColor.rgb *= mix( vec3( 1.25, 1.18, 1.08 ), vec3( 0.95, 0.72, 0.6 ), across );
		}
		diffuseColor.rgb *= tone * ( 1.0 - 0.28 * joint );
	}
}
`;

const LIGHT_MAIN = /* glsl */ `
if ( cityNight > 0.0 ) {
	vec4 street = cityLightAt( vCityPos );
	float h = vCityPos.y - street.a;
	float up = h < 6.5 ? 1.0 : exp( ( 6.5 - h ) * 0.3 );
	// Walls are brightest at the shop fronts and fade out over the floors above.
	float wall = 1.0 - smoothstep( 0.3, 0.7, abs( vCityNormal.y ) );
	up = mix( up, 0.85 * exp( - 0.17 * max( h - 1.5, 0.0 ) ), wall );
	float facing = 0.62 + 0.38 * vCityNormal.y;
	#ifdef CITY_LEAFY
		// Leaves let light through, and a crown never goes quite black.
		up = 1.0;
		facing = 0.85;
		street.rgb = max( street.rgb, vec3( 0.2, 0.17, 0.13 ) );
	#endif
	totalEmissiveRadiance += diffuseColor.rgb * street.rgb * ( up * facing * step( -2.0, h ) * cityNight );
	// The middle distance: side streets' lamplight washing up the walls (the ground there is about as high as the
	// avenue beside it) and the sky's glow on roofs and ridges, so blocks keep their shape behind the bright street.
	float away = distance( vCityPos, cameraPosition );
	float mid = smoothstep( 90.0, 210.0, away ) * ( 1.0 - 0.75 * smoothstep( 420.0, 700.0, away ) );
	float base = texture2D( cityMap, clamp( ( vCityPos.xz - cityMapRect.xy ) * cityMapRect.zw, 0.0, 1.0 ) ).a;
	vec3 wash = wall * exp( - 0.075 * max( vCityPos.y - base, 0.0 ) ) * vec3( 0.34, 0.2, 0.1 );
	wash += ( 0.4 + 0.6 * max( vCityNormal.y, 0.0 ) ) * vec3( 0.045, 0.06, 0.095 );
	totalEmissiveRadiance += ( diffuseColor.rgb * wash + vec3( 0.0035, 0.0045, 0.008 ) ) * ( mid * cityNight );
#ifdef CITY_FACADE
		vec3 tone = cityWindowTone < 0.72 ? vec3( 1.0, 0.6, 0.27 ) : cityWindowTone < 0.92 ? vec3( 0.95, 0.85, 0.68 ) : cityWindowTone < 1.5 ? vec3( 0.3, 0.8, 0.95 ) : vec3( 1.0, 0.42, 0.12 );
		totalEmissiveRadiance += tone * ( cityWindowLight * 0.62 * cityNight );
		// The city's glow keeps some of each tower's own colour.
		totalEmissiveRadiance += diffuseColor.rgb * ( 0.14 * citySkyline * cityNight );
	#endif
}
`;

/**
 * three.js looks the sky up twice for every pixel, once for its light and once for its reflection. A rough surface
 * reflects a blur that is all but the light itself, so past cityGloss the first look-up serves for both.
 */
const SKY_MAIN = /* glsl */ `
#if defined( RE_IndirectDiffuse ) && defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
	vec3 citySky = getIBLIrradiance( geometryNormal );
	iblIrradiance += citySky;
	if ( material.roughness > cityGloss ) radiance += citySky * RECIPROCAL_PI;
	else radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
#else
	#include <lights_fragment_maps>
#endif
`;

/** Surfaces rougher than this reflect no more than the sky's light: at full quality, and in the lighter mode's last steps. */
const GLOSS = 0.6;
const GLOSS_LITE = 0.25;

/** Air between here and the skyline: it pales with distance, towards the sky low over the city. */
const HAZE_MAIN = /* glsl */ `
{
	float air = smoothstep( 650.0, 3200.0, distance( vCityPos, cameraPosition ) );
	outgoingLight = mix( outgoingLight, mix( vec3( 0.42, 0.56, 0.78 ), vec3( 0.022, 0.03, 0.055 ), cityNight ), air * mix( 0.36, 0.2, cityNight ) );
}
#include <opaque_fragment>
`;
/**
 * The sun's shadows, sampled over the ground each pixel covers. three.js spreads its five samples over a fixed width,
 * so far down the avenue, where a pixel covers metres of paving, the trees' shadows shimmered as the camera moved.
 * They also fade out before the shadow map ends, instead of stopping at a line.
 */
export function steadyShadows(chunk: string): string {
	const from = chunk.indexOf('vec2 texelSize = vec2( 1.0 ) / shadowMapSize;');
	const to = chunk.indexOf(') * 0.2;', from);
	const head = 'float shadow = 1.0;';
	const at = chunk.lastIndexOf(head, from);
	if (from < 0 || to < 0 || at < 0) return chunk;
	return (
		chunk.slice(0, at) +
		head +
		' vec2 spanX = dFdx( shadowCoord.xy ), spanY = dFdy( shadowCoord.xy );' +
		chunk.slice(at + head.length, from) +
		/* glsl */ `
				float radius = shadowRadius / shadowMapSize.x;
				float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
				shadow = 0.0;
				for ( int i = 0; i < 9; i ++ ) {
					vec2 disk = vogelDiskSample( i, 9, phi );
					vec2 cover = vec2( float( i % 3 ) - 1.0, float( i / 3 ) - 1.0 ) / 3.0;
					shadow += texture( shadowMap, vec3( shadowCoord.xy + disk * radius + spanX * cover.x + spanY * cover.y, shadowCoord.z ) );
				}
				shadow /= 9.0;
				vec2 rim = abs( shadowCoord.xy - 0.5 ) * 2.0;
				shadow = mix( shadow, 1.0, smoothstep( 0.8, 0.98, max( rim.x, rim.y ) ) );
` +
		chunk.slice(to + ') * 0.2;'.length)
	);
}

/** The Lantern stands clear of the haze: it is what the avenue leads to. */
const CLEAR = 'HERO_LANTERN';

const PATCHED = 'cityLight';

/** Add the street light (and windows or paving) to one material, after any shader patch it already has. */
export function patchMaterial(
	material: THREE.Material,
	uniforms: Record<string, THREE.IUniform>
): void {
	if (material.userData[PATCHED]) return;
	material.userData[PATCHED] = true;
	const facade = material.name.startsWith(FACADE_PREFIX);
	const leafy = isLeafy(material.name);
	const clear = material.name.startsWith(CLEAR) || material.name === LANTERN_HEART_MATERIAL;
	const before = material.onBeforeCompile;
	const key = material.customProgramCacheKey();
	material.onBeforeCompile = (shader, renderer) => {
		before.call(material, shader, renderer);
		Object.assign(shader.uniforms, uniforms);
		shader.vertexShader =
			VERTEX_PARS + shader.vertexShader.replace('#include <project_vertex>', VERTEX_MAIN);
		shader.fragmentShader =
			(facade ? '#define CITY_FACADE\n' : '') +
			(leafy ? '#define CITY_LEAFY\n' : '') +
			FRAGMENT_PARS +
			shader.fragmentShader
				.replace(
					'#include <shadowmap_pars_fragment>',
					steadyShadows(THREE.ShaderChunk.shadowmap_pars_fragment)
				)
				.replace(
					'#include <color_fragment>',
					'#include <color_fragment>\n' + (facade ? FACADE_MAIN : PAVING_MAIN)
				)
				.replace(
					'#include <emissivemap_fragment>',
					'#include <emissivemap_fragment>\n' + LIGHT_MAIN
				)
				.replace('#include <lights_fragment_maps>', SKY_MAIN)
				.replace('#include <opaque_fragment>', clear ? '#include <opaque_fragment>' : HAZE_MAIN);
	};
	material.customProgramCacheKey = () =>
		`${key}|${PATCHED}${facade ? 'Facade' : ''}${leafy ? 'Leafy' : ''}${clear ? 'Clear' : ''}`;
	material.needsUpdate = true;
}

/** The street light of the city under `root`; call apply() on it and on everything that walks its streets. */
export function createCityLight(
	root: THREE.Object3D,
	avenue: Avenue,
	well: THREE.Vector3
): CityLight {
	let map!: LightMap;
	const draw = (from: THREE.Object3D): THREE.DataTexture => {
		map = buildLightMap(
			[
				...streetLights(from),
				...walkwayLights(avenue),
				...ringLights([well.x, well.y, well.z]),
				...rearLights([well.x, well.y, well.z]),
				...medianLights([well.x, well.y, well.z])
			],
			avenue
		);
		const half = new Uint16Array(map.data.length);
		for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(map.data[i]);
		const texture = new THREE.DataTexture(
			half,
			map.nx,
			map.nz,
			THREE.RGBAFormat,
			THREE.HalfFloatType
		);
		texture.magFilter = texture.minFilter = THREE.LinearFilter;
		texture.needsUpdate = true;
		return texture;
	};
	const rect = (): THREE.Vector4 =>
		new THREE.Vector4(...map.origin, 1 / map.size[0], 1 / map.size[1]);
	const uniforms: Uniforms = {
		cityNight: { value: 0 },
		cityMap: { value: draw(root) },
		cityMapRect: { value: rect() },
		cityPave: { value: new THREE.Vector2(...avenue.paved) },
		cityGloss: { value: GLOSS }
	};
	return {
		apply(target) {
			target.traverse((obj) => {
				const mesh = obj as THREE.Mesh;
				if (!mesh.isMesh) return;
				for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
					if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) patchMaterial(m, uniforms);
			});
		},
		relight(from) {
			uniforms.cityMap.value.dispose();
			uniforms.cityMap.value = draw(from);
			uniforms.cityMapRect.value = rect();
		},
		setNight(night) {
			uniforms.cityNight.value = night;
		},
		setGlossy(glossy) {
			uniforms.cityGloss.value = glossy ? GLOSS : GLOSS_LITE;
		},
		dispose() {
			uniforms.cityMap.value.dispose();
		}
	};
}
