// The little tram on the hero avenue's grassed track. The export keeps it as
// nodes named HERO_tram_*, standing where it was modelled; this groups them and
// runs them up and down the track, easing in and out of each end and waiting there.

import * as THREE from 'three';
import { avenueHeight } from './cityLight.ts';
import type { Avenue } from './props.ts';

export const TRAM_PREFIX = 'HERO_tram';
/** World z of the two ends of the run: just short of the crossing by the plaza, and short of the ring avenue. */
export const TRAM_NEAR_Z = 1153;
export const TRAM_FAR_Z = 965;
const TRAM_TRAVEL_S = 34;
const TRAM_WAIT_S = 9;
/** Half the tram's length (m): the track's slope is taken over it. */
const TRAM_HALF_M = 5;

export type Tram = { object: THREE.Group; update(t: number): void };

/** World z of the tram's middle at time t (s): wait at the near stop, run out, wait, run back. */
export function tramZ(t: number): number {
	const leg = TRAM_TRAVEL_S + TRAM_WAIT_S;
	const u = THREE.MathUtils.euclideanModulo(t, 2 * leg);
	const out = u < leg;
	const k = THREE.MathUtils.smootherstep((out ? u : u - leg) - TRAM_WAIT_S, 0, TRAM_TRAVEL_S);
	return THREE.MathUtils.lerp(TRAM_NEAR_Z, TRAM_FAR_Z, out ? k : 1 - k);
}

/** Group the tram's nodes under `root` so they can move; null when the export has none. */
export function createTram(root: THREE.Object3D, avenue: Avenue): Tram | null {
	const parts: THREE.Object3D[] = [];
	root.updateMatrixWorld(true);
	root.traverse((o) => {
		if (o.name.startsWith(TRAM_PREFIX) && !o.parent?.name.startsWith(TRAM_PREFIX)) parts.push(o);
	});
	if (!parts.length) return null;
	const box = new THREE.Box3();
	for (const p of parts) box.expandByObject(p);
	const home = box.getCenter(new THREE.Vector3());
	home.y = avenueHeight(avenue, home.z);
	const object = new THREE.Group();
	object.name = 'Tram';
	object.position.copy(home);
	root.add(object);
	object.updateMatrixWorld(true);
	for (const p of parts) object.attach(p);
	return {
		object,
		update(t) {
			const z = tramZ(t);
			object.position.set(home.x, avenueHeight(avenue, z), z);
			const rise = avenueHeight(avenue, z - TRAM_HALF_M) - avenueHeight(avenue, z + TRAM_HALF_M);
			object.rotation.x = Math.atan2(rise, 2 * TRAM_HALF_M);
		}
	};
}
