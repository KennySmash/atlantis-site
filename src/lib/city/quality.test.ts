import assert from 'node:assert/strict';
import test from 'node:test';
import { QUALITY_LEVELS, createQualityMeter, stepsDown, type QualityMeter } from './quality.ts';

/** Run `seconds` of frames at `fps`; the levels stepped to. */
function run(meter: QualityMeter, fps: number, seconds: number): number[] {
	const steps: number[] = [];
	for (let t = 0; t < seconds; t += 1 / fps) if (meter.frame(1 / fps)) steps.push(meter.level);
	return steps;
}

test('each level is lighter than the last: sharpness and edges, then shadows, then people', () => {
	const changed = QUALITY_LEVELS.slice(1).map((q, i) =>
		(['sharpness', 'smoothing', 'glossy', 'liveShadows', 'walkers', 'drones'] as const).filter(
			(k) => q[k] !== QUALITY_LEVELS[i][k]
		)
	);
	assert.deepEqual(changed, [
		['sharpness', 'smoothing'],
		['smoothing'],
		['sharpness', 'glossy', 'liveShadows'],
		['sharpness', 'walkers', 'drones'],
		['sharpness']
	]);
	for (const [i, q] of QUALITY_LEVELS.slice(1).entries())
		for (const k of ['sharpness', 'smoothing', 'walkers', 'drones'] as const)
			assert.ok(q[k] <= QUALITY_LEVELS[i][k]);
	assert.equal(QUALITY_LEVELS[0].sharpness, 1);
});

test('a device at 60, or held at 30, keeps full quality', () => {
	assert.deepEqual(run(createQualityMeter(), 60, 60), []);
	assert.deepEqual(run(createQualityMeter(), 30, 60), []);
});

test('just under 30 is too slow', () => {
	assert.deepEqual(run(createQualityMeter(), 28, 5), [1]);
});

test('a slow device steps down one level at a time, and stops at the last', () => {
	assert.deepEqual(run(createQualityMeter(), 20, 60), [1, 2, 3, 4, 5]);
});

test('it stops stepping once the frames are fast enough', () => {
	const meter = createQualityMeter();
	assert.deepEqual(run(meter, 22, 6), [1]);
	assert.deepEqual(run(meter, 40, 60), []);
});

test('hiccups, hidden tabs and settling do not count', () => {
	const meter = createQualityMeter();
	run(meter, 60, 5);
	for (let i = 0; i < 20; i++) {
		assert.equal(meter.frame(5), false);
		assert.deepEqual(run(meter, 10, 0.3), []);
		assert.deepEqual(run(meter, 60, 4), []);
	}
	const busy = createQualityMeter();
	for (let i = 0; i < 20; i++) {
		busy.settle();
		assert.deepEqual(run(busy, 10, 1.9), []);
	}
});

test('the slower the device, the further down it goes at once', () => {
	assert.deepEqual(run(createQualityMeter(), 13, 60), [2, 4, 5]); // 2 at a time, then what is left
	assert.deepEqual(run(createQualityMeter(), 8, 60), [3, 5]);
	assert.deepEqual(run(createQualityMeter(), 4, 60), [5]);
});

test('a timed frame says how far down to start', () => {
	assert.equal(stepsDown(1 / 60), 0);
	assert.equal(stepsDown(1 / 30), 0);
	assert.equal(stepsDown(0.05), 1);
	assert.equal(stepsDown(0.19), 5);
});
