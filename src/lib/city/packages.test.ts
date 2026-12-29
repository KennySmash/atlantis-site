import assert from 'node:assert/strict';
import test from 'node:test';
import { PACKAGES, fetchBytes, loadPackages, type Packages } from './packages.ts';

const SAMPLE = Object.fromEntries(
	PACKAGES.map((n) => [n, [{ url: `/city/${n}.glb`, bytes: 10 }]])
) as Packages;

const stub = (body: unknown, status = 200): typeof fetch =>
	(async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

test('loadPackages returns the list, and names what is wrong with a bad one', async () => {
	assert.deepEqual(await loadPackages('/p.json', stub(SAMPLE)), SAMPLE);
	await assert.rejects(loadPackages('/p.json', stub({}, 404)), /404/);
	await assert.rejects(loadPackages('/p.json', stub({ ...SAMPLE, core: [] })), /"core"/);
	await assert.rejects(
		loadPackages('/p.json', stub({ ...SAMPLE, well: [{ url: '/a.glb', bytes: 0 }] })),
		/"well"/
	);
});

test('the opening comes first and the things that move come last', () => {
	assert.equal(PACKAGES[0], 'well');
	assert.equal(PACKAGES.at(-1), 'traffic');
});

test('fetchBytes returns the whole body and counts it up', async () => {
	const data = new Uint8Array(5000).map((_, i) => i % 251);
	const body = new ReadableStream({
		start(c) {
			for (let i = 0; i < data.length; i += 1500) c.enqueue(data.slice(i, i + 1500));
			c.close();
		}
	});
	const seen: number[] = [];
	const got = await fetchBytes(
		'/a.glb',
		(n) => seen.push(n),
		(async () => new Response(body)) as typeof fetch
	);
	assert.deepEqual(new Uint8Array(got), data);
	assert.deepEqual(seen, [1500, 3000, 4500, 5000]);
	await assert.rejects(
		fetchBytes('/a.glb', () => {}, stub('', 500)),
		/500/
	);
});
