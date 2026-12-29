// Airships for the /city hero (their look: airship.ts). `count` of them fly one
// slow circle round the Lantern far off, evenly spaced and gently bobbing (spec
// "Moving things"); the orbit (count, radius, altitude, period) and the size
// (len, r, from the plan's o.blimps) come from hero_props.json, chosen by
// export_hero.py so one is usually in the frame-1 view. Two more, FERRIES,
// cross the avenue closer by, on a flat oval over the roofs whose ends lie out
// of sight behind the houses. Each group is one InstancedMesh.

import * as THREE from 'three';
import { airshipGeometry, airshipMaterial } from './airship.ts';
import type { HeroProps, Vec3 } from './props.ts';

/** Bob amplitude (m) and period (s); each blimp's bob is offset by its index (radians). */
export const BLIMP_BOB_M = 4;
const BLIMP_BOB_PERIOD_S = 37;

/**
 * The near pair: the oval's middle (world), its half axes along x and z (m), the seconds a round takes and the
 * bob (m). A quarter round apart, they cross the avenue one at a time, above the Lantern's crown and the power flowers. It clears every roof under it (drone_sky, up to 62 m there) with the gondola.
 */
export const FERRIES = {
	count: 2,
	centre: [0, 115, 860] as Vec3,
	a: 150,
	b: 12,
	period_s: 240,
	bob: 1.2
};
/** The ships' own colours, in turn (linear multipliers of white). */
export const SHIP_COLOURS = [0xe8705a, 0x2f9ea3, 0xf0b84a, 0x8f7bc8, 0x5fae7c, 0xe58fa8];

export type Blimps = HeroProps['blimps'];
export type BlimpPose = { position: Vec3; yaw: number };

/**
 * Blimp `i` at time `t` (s). angle = 2π(i/count + t/period_s); position =
 * centre + radius·(cos, ·, sin) on the xz plane, at y = altitude + bob (altitude
 * is absolute, not relative to the centre). yaw (about +Y) turns the hull's nose,
 * +X, along the direction of travel.
 */
export function blimpPose(i: number, t: number, b: Blimps, centre: Vec3): BlimpPose {
	const angle = 2 * Math.PI * (i / b.count + t / b.period_s);
	const bob = BLIMP_BOB_M * Math.sin((2 * Math.PI * t) / BLIMP_BOB_PERIOD_S + i);
	return {
		position: [
			centre[0] + b.radius * Math.cos(angle),
			b.altitude + bob,
			centre[2] + b.radius * Math.sin(angle)
		],
		// Travel is d/dangle (cos, sin) = (−sin, cos); +X rotated by yaw about +Y is (cos yaw, −sin yaw).
		yaw: -angle - Math.PI / 2
	};
}

/** Ferry `i` at time `t` (s): round the oval, nose along its way. */
export function ferryPose(i: number, t: number): BlimpPose {
	const { count, centre, a, b, period_s, bob } = FERRIES;
	const angle = 2 * Math.PI * (i / (2 * count) + t / period_s);
	return {
		position: [
			centre[0] + a * Math.cos(angle),
			centre[1] + bob * Math.sin((2 * Math.PI * t) / BLIMP_BOB_PERIOD_S + i),
			centre[2] + b * Math.sin(angle)
		],
		yaw: Math.atan2(-b * Math.cos(angle), -a * Math.sin(angle))
	};
}

function fleet(
	geometry: THREE.BufferGeometry,
	material: THREE.Material,
	count: number,
	name: string
): THREE.InstancedMesh {
	const mesh = new THREE.InstancedMesh(geometry, material, count);
	mesh.name = name;
	// The instances move all over the sky; their bounds would need recomputing every frame.
	mesh.frustumCulled = false;
	for (let i = 0; i < count; i++)
		mesh.setColorAt(i, new THREE.Color(SHIP_COLOURS[i % SHIP_COLOURS.length]));
	return mesh;
}

export type Airships = {
	object: THREE.Group;
	/** The far circle, then the near pair. */
	far: THREE.InstancedMesh;
	near: THREE.InstancedMesh;
	update(t: number): void;
	/** `level`: how far the lights are up (mixMode's emissive). */
	setNight(level: number): void;
};

/** The far circle round `centre` and the ferries over the avenue: two draw calls. */
export function createBlimps(b: Blimps, centre: Vec3): Airships {
	const look = airshipMaterial();
	const object = new THREE.Group();
	object.name = 'Blimps';
	const far = fleet(airshipGeometry(b.len, b.r, false), look.material, b.count, 'BlimpsFar');
	const near = fleet(airshipGeometry(b.len, b.r, true), look.material, FERRIES.count, 'BlimpsNear');
	object.add(far, near);
	return {
		object,
		far,
		near,
		update(t) {
			place(far, (i) => blimpPose(i, t, b, centre));
			place(near, (i) => ferryPose(i, t));
			look.setTime(t);
		},
		setNight: look.setNight
	};
}

const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0);

/** Set every instance of `mesh` to its pose. */
function place(mesh: THREE.InstancedMesh, pose: (i: number) => BlimpPose): void {
	for (let i = 0; i < mesh.count; i++) {
		const { position, yaw } = pose(i);
		_position.set(position[0], position[1], position[2]);
		_quaternion.setFromAxisAngle(_up, yaw);
		mesh.setMatrixAt(i, _matrix.compose(_position, _quaternion, _scale));
	}
	mesh.instanceMatrix.needsUpdate = true;
}
