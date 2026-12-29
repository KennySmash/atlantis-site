import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarise } from './measure.ts';

test('a steady 50 frames a second', () => {
	const s = summarise(Array(150).fill(20));
	assert.equal(s.fps, 50);
	assert.equal(s.slow, 0);
	assert.deepEqual(s.perSecond, [50, 50, 50]);
});

test('slow frames show, gaps are counted apart', () => {
	const s = summarise([...Array(90).fill(10), ...Array(10).fill(50), 4000]);
	assert.equal(s.slow, 0.1);
	assert.equal(s.p95, 50);
	assert.equal(s.worst, 50);
	assert.equal(s.gaps, 1);
	assert.equal(s.longestGap, 4000);
});

test('nothing recorded', () => assert.equal(summarise([]).fps, 0));
