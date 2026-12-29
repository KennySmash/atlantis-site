// The lighter mode. The page starts at full quality and steps down only when the device can't keep up: sharpness and
// smooth edges first, then shadows, then people and drones. The buildings and the Lantern are never touched.
//
// The order follows the speed test on real devices (tools/city-device-test, 28 Dec 2026): a slow one spends its time
// colouring pixels, so sharpness and smoothing buy the most and the crowd next to nothing.

export type Quality = {
	/** Share of the full pixel ratio. */
	sharpness: number;
	/** The most samples a pixel may take for smooth edges. */
	smoothing: number;
	/** Whether polished stone and metal mirror the sky; past this only water and glass do. */
	glossy: boolean;
	/** Whether what moves casts a shadow; the city's own shadows stay, drawn once instead of every frame. */
	liveShadows: boolean;
	/** Share of the people walking the pavements; those at the well, on benches and in conversation stay. */
	walkers: number;
	/** Share of the delivery drones. */
	drones: number;
};

export const QUALITY_LEVELS: readonly Quality[] = [
	{ sharpness: 1, smoothing: 4, glossy: true, liveShadows: true, walkers: 1, drones: 1 },
	{ sharpness: 0.8, smoothing: 2, glossy: true, liveShadows: true, walkers: 1, drones: 1 },
	{ sharpness: 0.8, smoothing: 0, glossy: true, liveShadows: true, walkers: 1, drones: 1 },
	{ sharpness: 0.65, smoothing: 0, glossy: false, liveShadows: false, walkers: 1, drones: 1 },
	{ sharpness: 0.5, smoothing: 0, glossy: false, liveShadows: false, walkers: 0.5, drones: 0.6 },
	{ sharpness: 0.42, smoothing: 0, glossy: false, liveShadows: false, walkers: 0.5, drones: 0.6 }
];

/** A frame slower than this (s) is too slow: the aim is 30 a second, and a device held at exactly 30 is fine. */
export const SLOW_FRAME_S = 0.0345;
/** It takes this many seconds of slow frames in a row to step down, so that a hiccup doesn't. */
export const SLOW_FOR_S = 2.5;
/** Nothing counts for this long (s) after the start, a step or a new package: shaders and textures are settling. */
export const SETTLE_S = 2;
/** A gap this long (s) is a hidden tab or a stall, not a frame rate. */
const GAP_S = 0.5;

/** How many levels to go down for frames that take this long (s): twice too slow is two at once, and so on. */
export const stepsDown = (frame: number): number => Math.floor(frame / SLOW_FRAME_S);

export type QualityMeter = {
	level: number;
	/** Feed the time since the last frame (s); true when the level has just gone down. */
	frame(delta: number): boolean;
	/** Start counting afresh: something heavy has just happened. */
	settle(): void;
};

export function createQualityMeter(): QualityMeter {
	let quiet = SETTLE_S;
	let time = 0;
	let frames = 0;
	const meter: QualityMeter = {
		level: 0,
		frame(delta) {
			if (!(delta > 0) || delta > GAP_S) return false;
			if (quiet > 0) {
				quiet -= delta;
				return false;
			}
			time += delta;
			frames++;
			if (time < SLOW_FOR_S) return false;
			const steps = stepsDown(time / frames);
			time = frames = 0;
			const next = Math.min(meter.level + steps, QUALITY_LEVELS.length - 1);
			if (next === meter.level) return false;
			meter.level = next;
			quiet = SETTLE_S;
			return true;
		},
		settle() {
			quiet = SETTLE_S;
			time = frames = 0;
		}
	};
	return meter;
}
