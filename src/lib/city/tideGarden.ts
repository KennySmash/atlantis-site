// The tide garden round the well (generators/well.py), drawn in its materials'
// own shaders so it needs no pictures: the blue mosaic of the shaft and the
// pools, the mended marble of the lip, the plaza's paving, the clear water that
// runs over the lip and down the tiles, the falls, and the sea at the bottom.
// Everything moves on the scene clock, so it stops for reduced motion.

import * as THREE from 'three';
import { KINTSUGI_GLSL } from './lettering.ts';
import { makeWaterMaterial } from './water.ts';

/** Material names of the garden's special meshes. */
export const GARDEN_TILE = 'HERO_MAT_BK_WellTile';
export const GARDEN_WATER = 'HERO_MAT_BK_WellWater';
export const GARDEN_FALL = 'HERO_MAT_BK_WellFall';
/** The model's sizes (m from the axis, m above the street), the same as in well.py. */
export const GARDEN = {
	LIP_R: 4.2,
	INNER_R0: 4.62,
	INNER_R1: 5.92,
	OUTER_R0: 5.98,
	OUTER_R1: 7.26,
	RIM_R: 7.66,
	COLLAR_H: -3.1,
	SEA_H: -15.35,
	DECK: 8.62
} as const;

export type TideGarden = {
	/** The clear pools and the falls: they cast no shadow, so keep them out of the shadow map. */
	clear: THREE.Mesh[];
	/** Pool water: takes the same lights, night and time as the sea (water.ts). */
	water: THREE.Material | null;
	setNight(night: number): void;
	setTime(t: number): void;
	dispose(): void;
};

const f = (n: number): string => n.toFixed(3);

const VERTEX_PARS = /* glsl */ `
varying vec3 vGarden;
varying vec3 vGardenN;
uniform vec3 gardenAt;
`;
const VERTEX_MAIN = /* glsl */ `
#include <project_vertex>
vGarden = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz - gardenAt;
vGardenN = normalize( mat3( modelMatrix ) * objectNormal );
`;

/** The noise table's side: the pattern is lettering.ts's own within half of this from the axis, then repeats. */
const NOISE_SIZE = 256;

/** lettering.ts's textHash().x at every whole point, so that its noise takes one look-up instead of four hashes. */
export function noiseTable(): Uint16Array {
	const f32 = Math.fround;
	const fract = (n: number): number => f32(n - Math.floor(n));
	const table = new Uint16Array(NOISE_SIZE * NOISE_SIZE);
	for (let j = 0; j < NOISE_SIZE; j++)
		for (let i = 0; i < NOISE_SIZE; i++) {
			const x = i < NOISE_SIZE / 2 ? i : i - NOISE_SIZE;
			const y = j < NOISE_SIZE / 2 ? j : j - NOISE_SIZE;
			const q = [fract(f32(x * 0.1031)), fract(f32(y * 0.103)), fract(f32(x * 0.0973))];
			const d = f32(q[0] * (q[1] + 33.33) + q[1] * (q[2] + 33.33) + q[2] * (q[0] + 33.33));
			table[j * NOISE_SIZE + i] = THREE.DataUtils.toHalfFloat(
				fract(f32(f32(q[0] + d + q[1] + d) * f32(q[2] + d)))
			);
		}
	return table;
}

function noiseTexture(): THREE.DataTexture {
	const t = new THREE.DataTexture(
		noiseTable(),
		NOISE_SIZE,
		NOISE_SIZE,
		THREE.RedFormat,
		THREE.HalfFloatType
	);
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.magFilter = t.minFilter = THREE.LinearFilter;
	t.needsUpdate = true;
	return t;
}

const GARDEN_NOISE_GLSL = KINTSUGI_GLSL.replace(
	/float textNoise\( vec2 p \) \{[^}]*\}/,
	`float textNoise( vec2 p ) {
	vec2 i = floor( p ), f = fract( p );
	return texture2D( gardenNoise, ( i + f * f * ( 3.0 - 2.0 * f ) + 0.5 ) / ${NOISE_SIZE}.0 ).r;
}`
);

const PARS = /* glsl */ `
varying vec3 vGarden;
varying vec3 vGardenN;
uniform float gardenNight;
uniform float gardenTime;
uniform sampler2D gardenNoise;
${GARDEN_NOISE_GLSL}
// 1 inside a line of half width w (m) at distance d, softened over a pixel.
float gardenLine( float d, float w, float px ) {
	return 1.0 - smoothstep( w - 0.5 * px, w + 0.5 * px + 1e-4, abs( d ) );
}
// A course of tiles: q in tiles, size in metres. x = joint, yz = the tile's own random numbers.
vec3 gardenTiles( vec2 q, vec2 size, float joint, float px, float around ) {
	float row = floor( q.y );
	q.x += 0.5 * mod( row, 2.0 );
	vec2 e = ( 0.5 - abs( fract( q ) - 0.5 ) ) * size;
	float line = gardenLine( min( e.x, e.y ), joint, px );
	// Once the joints are thinner than a pixel they only darken a little.
	line = mix( line, 2.0 * joint * ( 1.0 / size.x + 1.0 / size.y ), smoothstep( 0.05, 0.16, px / min( size.x, size.y ) * 0.3 ) );
	return vec3( line, textHash( vec2( mod( floor( q.x ), around ), row ) + 3.7 ) );
}
// Sunlight thrown by moving water.
float gardenCaustic( vec2 p ) {
	float t = gardenTime * 0.55;
	vec2 bend = vec2( textNoise( p * 0.8 + t * 0.35 ), textNoise( p * 0.8 + 9.0 - t * 0.3 ) );
	float a = textNoise( p * 1.5 + bend * 1.8 + t * 0.4 ), b = textNoise( p * 1.9 - bend * 1.7 - t * 0.33 + 5.0 );
	return pow( 1.0 - abs( a - b ), 14.0 );
}
`;

const TILE_MAIN = /* glsl */ `
#include <color_fragment>
float gR = length( vGarden.xz ), gH = vGarden.y;
float gA = atan( vGarden.x, - vGarden.z );
float gPx = max( length( fwidth( vGarden ) ), 1e-4 );
vec3 gAO = diffuseColor.rgb / max( diffuse, vec3( 1e-3 ) );
vec3 gCol = vec3( 0.5 );
float gRough = 0.3, gMetal = 0.0, gGlow = 0.0, gWet = 0.0;
const vec3 gGold = vec3( 0.83, 0.52, 0.16 );
if ( gH < -0.3 && gR < ${f(GARDEN.INNER_R0 - 0.06)} || gH < -0.6 ) {
	// The shaft: small tiles down to its foot, broad ones where it opens out. Pale by the light, deep by the sea.
	bool foot = gH < ${f(GARDEN.COLLAR_H - 0.02)};
	float run = foot ? ( gR - ${f(GARDEN.LIP_R)} ) * 0.8 + ( ${f(GARDEN.COLLAR_H)} - gH ) : - gH;
	float deep = clamp( - gH / 15.0, 0.0, 1.0 );
	vec2 size = foot ? vec2( 6.2831853 * gR / 144.0, 0.42 ) : vec2( 6.2831853 * ${f(GARDEN.LIP_R)} / 144.0, 0.17 );
	vec3 t = gardenTiles( vec2( gA / 6.2831853 * 144.0, run / size.y ), size, foot ? 0.012 : 0.008, gPx, 144.0 );
	vec3 hue = foot ? mix( vec3( 0.025, 0.17, 0.27 ), vec3( 0.05, 0.31, 0.38 ), smoothstep( 0.35, 1.0, deep ) )
		: mix( vec3( 0.2, 0.55, 0.55 ), vec3( 0.03, 0.2, 0.32 ), smoothstep( 0.2, 2.7, run + 0.5 * ( t.y - 0.5 ) ) );
	gCol = hue * ( 0.72 + 0.56 * t.z );
	if ( ! foot ) {
		// The avenue's current, inlaid round the shaft.
		float wave = run - 1.5 - 0.17 * sin( gA * 12.0 );
		gCol = mix( gCol, vec3( 0.74, 0.76, 0.7 ) * ( 0.85 + 0.3 * t.z ), gardenLine( wave, 0.13, gPx ) );
		gCol = mix( gCol, vec3( 0.03, 0.1, 0.27 ), gardenLine( wave - 0.3, 0.1, gPx ) );
		gMetal = gardenLine( wave + 0.2, 0.022, gPx );
	}
	gMetal = max( gMetal, step( 0.982, t.z ) );
	gCol = mix( gCol, gGold, gMetal );
	gCol = mix( gCol, foot ? vec3( 0.04, 0.13, 0.17 ) : vec3( 0.32, 0.42, 0.42 ), t.x * 0.75 * ( 1.0 - gMetal ) );
	// Water runs down it in sheets that part and join.
	float sheet = textNoise( vec2( gA * 5.0, 0.12 * run ) + 3.0 );
	float streak = textNoise( vec2( gA * 46.0, run * 0.9 - gardenTime * 1.7 ) ) * textNoise( vec2( gA * 21.0 + 7.0, run * 0.5 - gardenTime * 1.1 ) );
	gWet = smoothstep( 0.42, 0.6, sheet ) * smoothstep( 0.24, 0.55, streak ) * ( foot ? 0.5 : 0.8 ) * ( 1.0 - 0.8 * gardenNight ); // by night only the falls carry light
	gCol = mix( gCol, vec3( 0.55, 0.78, 0.8 ), 0.4 * gWet );
	gRough = mix( 0.3, 0.12, gWet );
	gCol += vec3( 0.12, 0.4, 0.42 ) * gardenCaustic( vec2( gA * 7.0, gH * 0.8 ) ) * smoothstep( 6.0, 14.5, - gH );
	gGlow = 0.85 * exp( - 0.9 * abs( gH - ${f(GARDEN.COLLAR_H)} ) ) + 0.1 * exp( - 0.35 * ( gH + 15.35 ) );
} else if ( gH > -0.315 && ( gR > 4.75 && gR < 5.88 || gR > 6.1 && gR < 7.22 ) ) {
	// The stepping stones: dressed slate-green stone, a mended seam here and there, dark where they are wet.
	bool top = vGardenN.y > 0.5;
	// Its sides take the pattern along the face, so it doesn't smear down them.
	vec2 p = top ? vGarden.xz : vec2( dot( vGarden.xz, normalize( vec2( - vGardenN.z, vGardenN.x ) + 1e-4 ) ), gH * 1.6 ) + 5.0;
	vec2 bend = vec2( textFbm( vGarden.xz * 1.3 ), textFbm( vGarden.xz * 1.3 + 31.0 ) ) - 0.5;
	float seam = textCrack( ( vGarden.xz + 0.5 * bend ) / 1.7 + 14.0 ) * 1.7;
	// Split slate: a few long, soft beds and crystals in it, each facet very slightly its own tone.
	float bed = textFbm( p * vec2( 1.3, 5.5 ) + 2.6 * bend );
	float ridge = smoothstep( 0.34, 0.68, bed );
	float grain = textHash( floor( p * 85.0 ) ).x;
	float fine = 1.0 - smoothstep( 0.006, 0.014, gPx );
	gCol = mix( vec3( 0.365, 0.405, 0.39 ), vec3( 0.475, 0.495, 0.455 ), ridge ) * ( 0.97 + 0.06 * textFbm( p * 14.0 ) );
	gCol *= 1.0 + fine * ( 0.13 * step( 0.93, grain ) - 0.13 * step( grain, 0.07 ) );
	gCol *= 0.97 + 0.06 * textHash( floor( vGardenN.xz * 7.0 ) + 2.0 ).x;
	gMetal = gardenLine( seam, 0.014 * ( 0.5 + textNoise( p * 2.3 ) ), gPx );
	if ( ! top ) {
		// A crack that runs along a side instead of across it would fill it with gold.
		vec2 along = 0.07 * normalize( vec2( - vGardenN.z, vGardenN.x ) + 1e-4 );
		vec2 at = ( vGarden.xz + 0.5 * bend ) / 1.7 + 14.0;
		gMetal *= smoothstep( 0.045, 0.06, 1.7 * max( textCrack( at + along / 1.7 ), textCrack( at - along / 1.7 ) ) );
	}
	gCol = mix( gCol, gGold, gMetal );
	float level = gR < 5.95 ? -0.18 : -0.07;
	gWet = 1.0 - smoothstep( level + 0.04, level + 0.052, gH + 0.012 * textNoise( p * 9.0 ) );
	gCol *= 1.0 - 0.62 * gWet;
	gRough = mix( 0.6, 0.2, gWet );
	gGlow = 0.12 * gWet;
} else if ( gR < ${f(GARDEN.INNER_R0 + 0.01)} && ( gR < ${f(GARDEN.INNER_R0 - 0.02)} || vGardenN.y > 0.5 ) ) {
	// The lip: pale marble mended with gold, under the running water.
	vec2 p = vGarden.xz + 0.6 * vGarden.y;
	vec2 bend = vec2( textFbm( p * 1.3 ), textFbm( p * 1.3 + 31.0 ) ) - 0.5;
	float seam = textCrack( ( p + 0.5 * bend ) / 0.8 ) * 0.8;
	float vein = pow( 1.0 - abs( 2.0 * textFbm( p * vec2( 1.1, 1.9 ) + 1.6 * bend + 3.0 ) - 1.0 ), 9.0 );
	gMetal = gardenLine( seam, 0.02 * ( 0.6 + 0.8 * textNoise( p * 2.3 ) ), gPx );
	gCol = mix( mix( vec3( 0.86, 0.85, 0.81 ), vec3( 0.4, 0.46, 0.5 ), 0.5 * vein ), gGold, gMetal );
	gGlow = 0.12;
} else if ( gR < ${f(GARDEN.OUTER_R1 + 0.005)} ) {
	// The pools: rings of glazed tiles, paler outwards, with light playing on them.
	float rows = ( gR - gH ) / 0.17; // the height carries the rows on up the walls
	float n = floor( 6.2831853 * ( abs( vGardenN.y ) > 0.5 ? floor( rows ) + 0.5 : gR / 0.17 ) * 0.17 / 0.24 );
	vec3 t = gardenTiles( vec2( gA / 6.2831853 * n, rows ), vec2( 0.24, 0.17 ), 0.008, gPx, n );
	float k = clamp( ( gR - ${f(GARDEN.INNER_R0)} ) / 2.64, 0.0, 1.0 );
	gCol = mix( vec3( 0.03, 0.3, 0.38 ), vec3( 0.13, 0.5, 0.5 ), k + 0.45 * ( t.y - 0.5 ) ) * ( 0.75 + 0.5 * t.z );
	gCol = mix( gCol, vec3( 0.5, 0.62, 0.6 ), 0.5 * t.x );
	float side = min( min( abs( gR - ${f(GARDEN.INNER_R0)} ), abs( gR - ${f(GARDEN.INNER_R1)} ) ), min( abs( gR - ${f(GARDEN.OUTER_R0)} ), abs( gR - ${f(GARDEN.OUTER_R1)} ) ) );
	gCol *= mix( 0.62, 1.0, smoothstep( 0.0, 0.16, side ) );
	gCol += vec3( 0.3, 0.42, 0.36 ) * gardenCaustic( vGarden.xz * 1.5 + vec2( 1.1, 0.8 ) * gH );
	gRough = 0.6;
	gGlow = 0.34 + 0.5 * gardenCaustic( vGarden.xz * 1.5 + vec2( 1.1, 0.8 ) * gH );
} else {
	// The street round it: rings of slabs out to 12 m, straight courses beyond.
	bool ring = gR < 12.0;
	float rows = ring ? ( gR - ${f(GARDEN.RIM_R)} ) / 0.62 : vGarden.z / 0.6;
	float n = floor( 6.2831853 * ( ( floor( rows ) + 0.5 ) * 0.62 + ${f(GARDEN.RIM_R)} ) / 1.05 );
	vec3 t = gardenTiles( vec2( ring ? gA / 6.2831853 * n : vGarden.x / 1.05, rows ), vec2( 1.05, 0.62 ), 0.009, gPx, ring ? n : 4096.0 );
	gCol = mix( vec3( 0.36, 0.318, 0.27 ), vec3( 0.45, 0.41, 0.355 ), t.y ) * ( 0.94 + 0.12 * t.z );
	gCol *= 0.94 + 0.12 * textFbm( vGarden.xz * 3.0 );
	gCol *= 1.0 - 0.42 * t.x;
	gRough = 0.72;
	// The avenue's two currents run in and close round the garden.
	float w = gR - 9.15 - 0.2 * sin( gA * 14.0 );
	float band = ring ? w : abs( vGarden.x ) - 8.0 - 1.1 * sin( ( vGarden.z + gardenAt.z ) * 0.3 );
	vec3 g = gardenTiles( vec2( ring ? gA / 6.2831853 * 214.0 : vGarden.z / 0.27, band / 0.09 ), vec2( 0.27, 0.09 ), 0.005, gPx, ring ? 214.0 : 4096.0 );
	float teal = gardenLine( band, 0.135, gPx ), blue = gardenLine( band - 0.34, 0.07, gPx ), gold = gardenLine( band + 0.24, 0.018, gPx );
	gCol = mix( gCol, mix( vec3( 0.03, 0.3, 0.33 ), vec3( 0.07, 0.42, 0.42 ), g.y ) * ( 1.0 - 0.3 * g.x ), teal );
	gCol = mix( gCol, vec3( 0.04, 0.12, 0.3 ) * ( 0.8 + 0.5 * g.z ), blue );
	gCol = mix( gCol, gGold, gold );
	gMetal = gold;
	// The pools' edge: a course of pale stone between two thin lines of tile, wet where the water laps.
	float edge = 1.0 - smoothstep( ${f(GARDEN.RIM_R + 0.02)} - gPx, ${f(GARDEN.RIM_R + 0.02)} + gPx, gR );
	vec3 e = gardenTiles( vec2( gA / 6.2831853 * 72.0, 0.5 ), vec2( 0.65, 9.0 ), 0.006, gPx, 72.0 );
	gCol = mix( gCol, vec3( 0.6, 0.56, 0.49 ) * ( 0.92 + 0.14 * e.y ) * ( 1.0 - 0.35 * e.x ), edge );
	gCol = mix( gCol, vec3( 0.03, 0.24, 0.32 ), gardenLine( gR - ${f(GARDEN.RIM_R + 0.04)}, 0.035, gPx ) );
	gWet = 0.5 * ( 1.0 - smoothstep( 0.0, 0.16, gR - ${f(GARDEN.OUTER_R1)} ) );
	gRough = mix( mix( gRough, 0.3, teal + blue + gold ), 0.25, gWet );
	gCol *= 1.0 - 0.3 * gWet;
	gGlow = 0.1 * exp( - 1.6 * max( gR - ${f(GARDEN.OUTER_R1)}, 0.0 ) );
}
diffuseColor.rgb = gCol * gAO;
`;

const TILE_GLOW = /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance += ( gCol + 0.05 ) * vec3( 0.25, 0.85, 1.0 ) * ( gGlow * gardenNight );
`;

/** Pool water: clear from above, sky at a low angle, white where it steps down. */
const POOL_COLOR = /* glsl */ `
#include <color_fragment>
float gSlope = 1.0 - smoothstep( 0.55, 0.95, vGardenN.y );
float gA = atan( vGarden.x, - vGarden.z );
float gR = length( vGarden.xz );
float gFoam = gSlope * mix( 0.25, 0.75, textNoise( vec2( gA * 26.0, vGarden.y * 3.0 + gardenTime * 1.6 ) ) );
// Foam drifts off below the step.
gFoam = max( gFoam, 0.55 * ( 1.0 - smoothstep( 0.0, 0.22, ${f(GARDEN.INNER_R1 - 0.03)} - gR ) ) * step( gR, ${f(GARDEN.INNER_R1)} )
	* smoothstep( 0.45, 0.7, textNoise( vec2( gA * 34.0, gR * 9.0 + gardenTime * 0.8 ) ) ) );
diffuseColor.rgb = mix( vec3( 0.03, 0.27, 0.32 ), vec3( 0.75, 0.86, 0.87 ), gFoam );
`;
const POOL_OUT = /* glsl */ `
{
	float up = clamp( dot( normalize( vViewPosition ), normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ), 0.0, 1.0 );
	diffuseColor.a = clamp( max( 0.16 + 0.24 * pow( 1.0 - up, 3.0 ), 0.75 * gFoam ), 0.0, 0.94 );
	// The sky it mirrors takes the pool's own colour, so the tiles still read at a low angle.
	float sky = dot( outgoingLight, vec3( 0.3333 ) );
	outgoingLight = mix( outgoingLight, vec3( 0.12, 1.15, 1.45 ) * sky, 0.75 * ( 1.0 - gFoam ) ) * mix( 0.5, 0.9, gFoam );
	outgoingLight = min( outgoingLight, vec3( 0.9 ) );
	outgoingLight += vec3( 0.02, 0.2, 0.26 ) * ( gardenNight * ( 0.35 + gFoam ) );
}
#include <opaque_fragment>
`;

const FALL_COLOR = /* glsl */ `
#include <color_fragment>
float gA = atan( vGarden.x, - vGarden.z );
float gDrop = - vGarden.y;
float gB = abs( degrees( gA ) );
// Two falls a side. Each draws together as it drops, tears into strands of its own length, and ends as spray.
bool gWide = gB < 114.5;
float gW = gWide ? 7.0 : 3.5;
float gAcross = ( gB - ( gWide ? 105.0 : 120.5 ) ) / gW;
float gPull = mix( 1.0, 0.5, smoothstep( 0.0, 9.0, gDrop ) );
float gX = gAcross / gPull + 0.16 * ( textNoise( vec2( gDrop * 0.9 - gardenTime * 2.4, gWide ? 1.0 : 5.0 ) ) - 0.5 ) * smoothstep( 0.4, 5.0, gDrop );
float gRun = sqrt( gDrop + 0.2 ) * 4.0 - gardenTime * 3.2;
float gSide = gW * gX + ( vGarden.x > 0.0 ? 0.0 : 40.0 );
// Broad strands beside narrow ones.
gSide += 2.2 * textNoise( vec2( gSide * 0.6, 7.0 ) );
float gVeil = 0.58 * textNoise( vec2( gSide * 0.4, gRun * 0.5 ) ) + 0.32 * textNoise( vec2( gSide * 1.0, gRun * 1.3 ) ) + 0.1 * textNoise( vec2( gSide * 2.6, gRun * 3.0 ) );
float gTear = smoothstep( 1.5, 8.5, gDrop + 3.0 * ( textNoise( vec2( gSide * 1.3, 2.0 ) ) - 0.5 ) );
// Clumps of water with gaps between them, further apart the longer they have fallen.
float gClump = smoothstep( 0.3, 0.62, textNoise( vec2( gSide * 0.9, gRun * 1.5 + 3.0 ) ) );
float gSheet = smoothstep( 0.18, 0.62, gVeil );
float gDrops = smoothstep( 0.62, 0.8, textNoise( vec2( gSide * 3.4, gRun * 5.0 ) ) );
float gBody = mix( gSheet, max( smoothstep( 0.45, 0.72, gVeil ) * gClump, 0.8 * gDrops * smoothstep( 0.3, 0.5, gVeil ) ), gTear );
float gEdge = 1.0 - smoothstep( 0.72, 1.0, abs( gX ) + 0.3 * ( textNoise( vec2( gRun * 1.6, gSide > 20.0 ? 3.0 : 8.0 ) ) - 0.5 ) * gTear );
// The street's light map ends just below the lip: at night the falls glow by themselves instead.
diffuseColor.rgb = mix( vec3( 0.62, 0.84, 0.88 ), vec3( 0.93, 0.97, 0.98 ), gBody ) * ( 1.0 - 0.8 * gardenNight );
// By night the thin veil between the strands goes, so they stand out against the lit mosaic as well as the dark sea.
float gStrand = mix( gBody, smoothstep( 0.3, 0.95, gBody ), gardenNight );
// Fine threads run down inside each strand, or it looks painted on.
// Each size of thread goes before it is finer than a pixel can show.
float gStep = fwidth( gSide );
float gThread = smoothstep( 0.25, 0.75, 0.5 + 0.65 * ( textNoise( vec2( gSide * 5.0, gRun * 0.7 ) ) - 0.5 ) * ( 1.0 - smoothstep( 0.09, 0.18, gStep ) ) + 0.45 * ( textNoise( vec2( gSide * 11.0, gRun * 1.6 ) ) - 0.5 ) * ( 1.0 - smoothstep( 0.04, 0.08, gStep ) ) );
diffuseColor.a = clamp( gEdge * gStrand * mix( 0.72, 0.5, gTear ) * mix( 1.0, 0.75 + 0.55 * gThread, gardenNight ), 0.0, 1.0 );
`;
const FALL_GLOW = /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance += mix( vec3( 0.06, 0.24, 0.3 ), vec3( 0.26, 0.55, 0.6 ), gStrand * ( 0.25 + 0.75 * gThread ) ) * ( gardenNight * mix( 1.15, 0.85, smoothstep( 1.5, 5.0, gDrop ) ) );
`;

const SEA_GLOW = /* glsl */ `
#include <emissivemap_fragment>
{
	// The words as the first camera sees them against the sea, and a letter's height round them, stay dark.
	vec2 off = max( abs( vGarden.xz - vec2( 0.0, -7.7 ) ) - vec2( 6.2, 4.2 ), 0.0 );
	float clearing = smoothstep( 0.6, 2.4, length( off ) );
	// The ring's light, broken by the swell into short arcs that follow it.
	float r = length( vGarden.xz ), a = atan( vGarden.x, - vGarden.z );
	float swell = r * 3.2 + 1.8 * textFbm( vGarden.xz * 0.7 + 0.1 * gardenTime ) - 0.25 * gardenTime;
	clearing *= smoothstep( 3.5, 7.0, max( abs( vGarden.x ), - vGarden.z - 6.0 ) ); // none scattered in front of the words
	float arc = pow( 0.5 + 0.5 * sin( swell * 3.1 ), 9.0 ) * smoothstep( 0.5, 0.72, textNoise( vec2( a * 13.0 + 3.0 * floor( swell * 0.4934 + 0.25 ), 2.0 * floor( swell * 0.4934 + 0.25 ) + 0.12 * gardenTime ) ) );
	totalEmissiveRadiance += vec3( 0.012, 0.11, 0.135 ) * ( gardenNight * clearing * arc );
}
`;

/** The sea in the shaft's foot: deep in the middle, clear green at the wall, foam at the tiles and under the falls. */
const SEA_COLOR = /* glsl */ `
#include <color_fragment>
{
	float r = length( vGarden.xz ), a = atan( vGarden.x, - vGarden.z ), b = abs( degrees( a ) );
	float k = clamp( r / 13.1, 0.0, 1.0 );
	vec3 sea = mix( vec3( 0.006, 0.07, 0.17 ), vec3( 0.012, 0.21, 0.31 ), smoothstep( 0.15, 0.75, k ) );
	sea = mix( sea, vec3( 0.07, 0.46, 0.46 ), smoothstep( 0.7, 1.0, k ) );
	// A line of foam laps the wall, a thinner one runs back from it.
	float wash = textFbm( vec2( a * 11.0, 0.22 * gardenTime ) );
	float off = 13.09 - r, lap = 0.1 + 0.42 * wash;
	float aa = max( fwidth( r ), 0.01 );
	float foam = 0.95 * ( 1.0 - smoothstep( lap - 0.05 - aa, lap + 0.05 + aa, off ) );
	float back = abs( off - lap - 0.35 - 0.5 * textFbm( vec2( a * 7.0 + 4.0, 0.15 * gardenTime ) ) );
	foam = max( foam, 0.45 * ( 1.0 - smoothstep( 0.02, 0.05 + aa, back ) ) );
	// Where the two falls on each side come down: churned white, and rings running out.
	vec2 fall = vec2( min( abs( b - 105.0 ) / 7.0, abs( b - 120.5 ) / 3.5 ), ( r - 3.82 ) / 0.45 );
	float d = length( max( abs( fall ) - vec2( 0.8, 0.0 ), 0.0 ) );
	foam = max( foam, ( 1.0 - smoothstep( 0.3, 1.5, d ) ) * smoothstep( 0.25, 0.6, textFbm( vGarden.xz * 4.0 - gardenTime * 1.3 ) ) );
	foam = max( foam, 0.5 * exp( - 0.35 * d ) * smoothstep( 0.6, 0.97, sin( d * 4.2 + 2.6 * textNoise( vec2( d * 0.9 - gardenTime * 0.6, 3.0 ) ) + 1.6 * textFbm( vGarden.xz * 0.9 ) - gardenTime * 2.6 ) ) * smoothstep( 0.38, 0.62, textFbm( vGarden.xz * 1.1 + 0.2 * gardenTime ) ) );
	diffuseColor.rgb = mix( sea, vec3( 0.7, 0.84, 0.85 ), 0.75 * foam );
}
`;

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

/** Give `m` the garden's position and clock and replace shader chunks, after any patch it already has. */
function patch(
	m: THREE.Material,
	uniforms: Record<string, THREE.IUniform>,
	key: string,
	chunks: Record<string, string>
): void {
	const before = m.onBeforeCompile;
	m.onBeforeCompile = (shader: Shader, renderer) => {
		before.call(m, shader, renderer);
		Object.assign(shader.uniforms, uniforms);
		shader.vertexShader =
			VERTEX_PARS + shader.vertexShader.replace('#include <project_vertex>', VERTEX_MAIN);
		let text = shader.fragmentShader;
		for (const [chunk, code] of Object.entries(chunks))
			text = text.replace(`#include <${chunk}>`, code);
		shader.fragmentShader = 'uniform vec3 gardenAt;\n' + PARS + text;
	};
	m.customProgramCacheKey = () => key;
	m.needsUpdate = true;
}

/**
 * Draw the garden's materials under `root`, round `centre` (the well's axis), and its sea; null when the export has
 * none. Call before the street light.
 */
export function createTideGarden(
	root: THREE.Object3D,
	centre: { x: number; z: number },
	sea: THREE.Material | null
): TideGarden | null {
	const uniforms = {
		gardenAt: { value: new THREE.Vector3(centre.x, GARDEN.DECK, centre.z) },
		gardenNight: { value: 0 },
		gardenTime: { value: 0 },
		gardenNoise: { value: noiseTexture() }
	};
	const clear: THREE.Mesh[] = [];
	let tiles = false;
	let water: THREE.Material | null = null;
	root.traverse((obj) => {
		const mesh = obj as THREE.Mesh;
		const m = mesh.material as THREE.MeshStandardMaterial | undefined;
		if (!mesh.isMesh || !m || Array.isArray(m) || !m.isMeshStandardMaterial) return;
		if (m.name === GARDEN_TILE) {
			tiles = true;
			patch(m, uniforms, 'gardenTile', {
				color_fragment: TILE_MAIN,
				roughnessmap_fragment:
					'#include <roughnessmap_fragment>\nroughnessFactor = mix( gRough, 0.28, gMetal );',
				metalnessmap_fragment: '#include <metalnessmap_fragment>\nmetalnessFactor = 0.7 * gMetal;',
				emissivemap_fragment: TILE_GLOW
			});
		} else if (m.name === GARDEN_WATER) {
			const pool = makeWaterMaterial(m);
			pool.roughness = 0.16;
			pool.transparent = true;
			pool.depthWrite = false;
			patch(pool, uniforms, 'gardenPool', {
				color_fragment: POOL_COLOR,
				opaque_fragment: POOL_OUT
			});
			mesh.material = pool;
			mesh.renderOrder = 1;
			water = pool;
			clear.push(mesh);
		} else if (m.name === GARDEN_FALL) {
			m.transparent = true;
			m.depthWrite = false;
			m.side = THREE.DoubleSide;
			patch(m, uniforms, 'gardenFall', {
				color_fragment: FALL_COLOR,
				emissivemap_fragment: FALL_GLOW
			});
			mesh.renderOrder = 2;
			clear.push(mesh);
		}
	});
	if (!tiles) return null;
	if (sea)
		patch(sea, uniforms, 'gardenSea', {
			color_fragment: SEA_COLOR,
			// A rougher sea at night, or it mirrors every star as a speck.
			roughnessmap_fragment:
				'#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.45, gardenNight );',
			emissivemap_fragment: SEA_GLOW
		});
	return {
		clear,
		water,
		setNight(night) {
			uniforms.gardenNight.value = night;
		},
		setTime(t) {
			uniforms.gardenTime.value = t;
		},
		dispose() {
			uniforms.gardenNoise.value.dispose();
		}
	};
}
