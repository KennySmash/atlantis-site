import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
	BOT_ROOM,
	CONVO_SIZE,
	GIVE_WAY_FAR,
	GIVE_WAY_M,
	IDLE_GAP,
	LEAN_FWD_TOLERANCE,
	SIT_DROP_TOLERANCE,
	convoShare,
	createPeople,
	giveWay,
	idlerPose,
	makeRoom,
	mulberry32,
	pathPlace,
	pickBotSlots,
	planConvos,
	planIdlers,
	planWalkers,
	walkerPose,
	weightedPick
} from './people.ts';
import type { IdleSpot, TalkSpot, Vec3 } from './props.ts';

/** A closed 10 m square (first point == last point): perimeter 40 m. */
const SQUARE: Vec3[] = [
	[0, 0, 0],
	[10, 0, 0],
	[10, 0, 10],
	[0, 0, 10],
	[0, 0, 0]
];
/** An open 100 m line along +X, raised to y = 2. */
const LINE: Vec3[] = [
	[0, 2, 0],
	[40, 2, 0],
	[100, 2, 0]
];

function close(a: number[], b: number[], eps = 1e-9): void {
	assert.equal(a.length, b.length);
	a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < eps, `[${k}] ${v} vs ${b[k]}`));
}

test('on a closed loop, s = 0 and s = perimeter give the same position', () => {
	close(walkerPose(SQUARE, 0).position, walkerPose(SQUARE, 40).position);
	close(walkerPose(SQUARE, 13).position, walkerPose(SQUARE, 53).position);
	close(walkerPose(SQUARE, -3).position, walkerPose(SQUARE, 37).position);
	close(walkerPose(SQUARE, 15).position, [10, 0, 5]);
});

test('on an open 100 m line, s = 150 sits at the 50 m point (ping-pong)', () => {
	close(walkerPose(LINE, 150).position, [50, 2, 0]);
	close(walkerPose(LINE, 50).position, [50, 2, 0]);
	close(walkerPose(LINE, 200).position, [0, 2, 0]);
	close(walkerPose(LINE, 230).position, [30, 2, 0]);
});

test('heading points along the segment direction', () => {
	// heading is a yaw about +Y: local +Z turns to (sin h, 0, cos h).
	const dir = (h: number): number[] => [Math.sin(h), Math.cos(h)];
	close(dir(walkerPose(SQUARE, 5).heading), [1, 0]); // +X
	close(dir(walkerPose(SQUARE, 15).heading), [0, 1]); // +Z
	close(dir(walkerPose(SQUARE, 25).heading), [-1, 0]); // −X
	close(dir(walkerPose(SQUARE, 35).heading), [0, -1]); // −Z
	// Ping-pong: walking back the heading turns round.
	close(dir(walkerPose(LINE, 50).heading), [1, 0]);
	close(dir(walkerPose(LINE, 150).heading), [-1, 0]);
});

test('mulberry32 is deterministic and in [0, 1)', () => {
	const a = mulberry32(7);
	const b = mulberry32(7);
	for (let k = 0; k < 100; k++) {
		const v = a();
		assert.equal(v, b());
		assert.ok(v >= 0 && v < 1);
	}
	assert.notEqual(mulberry32(1)(), mulberry32(2)());
});

const OPTS = { perPath: 40, speed: [1, 1.5] as [number, number] };

test('the same seed gives the same layout', () => {
	const a = planWalkers([SQUARE, LINE], OPTS);
	const b = planWalkers([SQUARE, LINE], OPTS);
	assert.equal(a.length, 80);
	assert.deepEqual(a, b);
	for (const w of a) assert.ok(w.speed >= 1 && w.speed <= 1.5, `speed ${w.speed}`);
	// Keyed by path index: the square's walkers don't depend on the paths after it.
	assert.deepEqual(planWalkers([SQUARE], OPTS), a.slice(0, 40));
	// And two paths at different indices get different layouts.
	const twice = planWalkers([SQUARE, SQUARE], OPTS);
	assert.notDeepEqual(
		twice.slice(0, 40).map((w) => w.s0),
		twice.slice(40).map((w) => w.s0)
	);
});

test('createPeople builds one instanced mesh that update() moves the same way every load', () => {
	const one = createPeople([SQUARE, LINE], OPTS);
	const two = createPeople([SQUARE, LINE], OPTS);
	assert.equal(one.meshes.length, 1);
	const [mesh] = one.meshes;
	assert.ok(mesh instanceof THREE.InstancedMesh);
	assert.equal(mesh.count, 80);
	assert.ok(mesh.instanceColor, 'instance colours');
	one.update(12.5);
	two.update(12.5);
	assert.deepEqual([...mesh.instanceMatrix.array], [...two.meshes[0].instanceMatrix.array]);
	const before = [...mesh.instanceMatrix.array];
	one.update(13.5);
	assert.notDeepEqual([...mesh.instanceMatrix.array], before);
	// Figures are about 1.75 m tall.
	mesh.geometry.computeBoundingBox();
	const h = mesh.geometry.boundingBox!.max.y - mesh.geometry.boundingBox!.min.y;
	assert.ok(Math.abs(h - 1.75) < 0.01, `height ${h}`);
	one.dispose();
	two.dispose();
});

test('weightedPick follows the cumulative weights', () => {
	assert.equal(weightedPick(undefined, 0.7), 0);
	assert.equal(weightedPick([1, 1], 0.49), 0);
	assert.equal(weightedPick([1, 1], 0.5), 1);
	assert.equal(weightedPick([1, 0.5, 1], 0.45), 1);
	assert.equal(weightedPick([1, 0.5, 1], 0.6), 2);
	assert.equal(weightedPick([1, 1, 1], 0.9999999), 2);
});

const BODY = { seatH: 0.45, sitEdge: 0.3, leanBack: 0.2 };
const FWD_BODY = { ...BODY, fwdFront: 0.25, fwdTop: 1.1 };

/** `n` sit spots along x at z = 0 (facing −Z, drop 0.45) and `n` lean spots at z = 20 (facing +X), 1 m apart. */
function spots(n: number): IdleSpot[] {
	const out: IdleSpot[] = [];
	for (let k = 0; k < n; k++) {
		out.push({ pose: 'sit', pos: [k, 1, 0], heading: Math.PI, drop: 0.45 });
		out.push({ pose: 'lean', pos: [k, 0, 20], heading: Math.PI / 2 });
	}
	return out;
}

test('idlerPose: a sitter backs off the ledge edge, its seat on it; a leaner steps out from the wall', () => {
	// Facing +X (heading π/2), ledge top at y = 1.
	const sit = idlerPose({ pose: 'sit', pos: [5, 1, 3], heading: Math.PI / 2, drop: 0.45 }, BODY, 1);
	close(sit.position, [5 - 0.3, 1 - 0.45, 3]);
	assert.equal(sit.heading, Math.PI / 2);
	// Scaled: the measures scale with the figure.
	close(idlerPose({ pose: 'sit', pos: [0, 1, 0], heading: 0, drop: 0.5 }, BODY, 1.1).position, [
		0,
		1 - 0.495,
		-0.33
	]);
	// Facing −Z (heading π): the leaner's origin is lean_back out, in front of the wall foot.
	close(
		idlerPose({ pose: 'lean', pos: [2, 0, 4], heading: Math.PI }, BODY, 1).position,
		[2, 0, 3.8]
	);
});

test('planIdlers is seeded, takes the sit and lean counts asked for, keeps IDLE_GAP and fits the drops', () => {
	const bodies = [BODY, { ...BODY, seatH: 0.38 }, BODY];
	const all = spots(60);
	const a = planIdlers(all, { sit: 16, lean: 24 }, bodies, [1, 0.5, 1]);
	assert.deepEqual(a, planIdlers(all, { sit: 16, lean: 24 }, bodies, [1, 0.5, 1]));
	assert.equal(a.length, 40);
	assert.equal(a.filter((p) => p.pose === 'sit').length, 16);
	assert.equal(a.filter((p) => p.pose === 'lean').length, 24);
	a.forEach((p, i) => {
		assert.equal(p.pose, p.spot.pose);
		assert.ok(p.scale >= 0.92 && p.scale <= 1.06, `scale ${p.scale}`);
		if (p.pose === 'sit')
			assert.ok(Math.abs(p.spot.drop! - bodies[p.variant].seatH * p.scale) <= SIT_DROP_TOLERANCE);
		a.slice(i + 1).forEach((o) => {
			const d = Math.hypot(o.spot.pos[0] - p.spot.pos[0], o.spot.pos[2] - p.spot.pos[2]);
			assert.ok(d >= IDLE_GAP, `${d} m apart`);
		});
	});
	// Few sit spots: no leaners fill in for the missing sitters. A drop no seat fits: nobody sits there.
	const few = planIdlers(
		spots(60).filter((s) => s.pose === 'lean' || s.pos[0] < 3),
		{ sit: 8, lean: 3 },
		bodies
	);
	assert.ok(few.filter((p) => p.pose === 'sit').length <= 2);
	assert.equal(few.filter((p) => p.pose === 'lean').length, 3);
	const high = all.map((s) => (s.pose === 'sit' ? { ...s, drop: 1 } : s));
	assert.equal(
		planIdlers(high, { sit: 8, lean: 4 }, bodies).filter((p) => p.pose === 'sit').length,
		0
	);
	assert.deepEqual(planIdlers([], { sit: 8, lean: 4 }, bodies), []);
	// Fewer leaners don't change the sitters (they're only ever kept IDLE_GAP from each other).
	const sitters = (lean: number) =>
		planIdlers(all, { sit: 16, lean }, bodies, [1, 0.5, 1]).filter((p) => p.pose === 'sit');
	assert.deepEqual(sitters(3), sitters(24));
});

test('planIdlers: about LEAN_FWD_SHARE of the leaners lean forward, only on a rail top that fits', () => {
	const bodies = [FWD_BODY, { ...FWD_BODY, fwdTop: 0.95 }, FWD_BODY];
	// Half the lean spots are railings 1.127 m high, the rest walls too tall to lean over.
	const all = spots(60).map((s, k) =>
		s.pose === 'lean' ? { ...s, top: k % 4 === 1 ? 1.127 : null } : s
	);
	const a = planIdlers(all, { sit: 0, lean: 6 }, bodies, [1, 1, 1]);
	assert.deepEqual(a, planIdlers(all, { sit: 0, lean: 6 }, bodies, [1, 1, 1]));
	const fwd = a.filter((p) => p.pose === 'lean_fwd');
	assert.equal(fwd.length, 3);
	assert.equal(a.filter((p) => p.pose === 'lean').length, 3);
	for (const p of fwd) {
		assert.equal(p.spot.top, 1.127);
		assert.ok(p.scale >= 0.92 && p.scale <= 1.06, `scale ${p.scale}`);
		// The figure is scaled so its forearms land on the rail.
		assert.ok(Math.abs(bodies[p.variant].fwdTop! * p.scale - 1.127) <= LEAN_FWD_TOLERANCE);
	}
	// No rail tops (an old export) or no forward measures (an old bake): every leaner leans back.
	const tall = spots(60).map((s) => (s.pose === 'lean' ? { ...s, top: null } : s));
	assert.ok(planIdlers(tall, { sit: 0, lean: 6 }, bodies).every((p) => p.pose === 'lean'));
	assert.ok(
		planIdlers(all, { sit: 0, lean: 6 }, [BODY, BODY, BODY]).every((p) => p.pose === 'lean')
	);
});

test('idlerPose: a forward leaner faces the rail, its origin lean_fwd_front out from it', () => {
	// The spot faces away from the rail (+X); the forward leaner turns round to face it (−X).
	const p = idlerPose(
		{ pose: 'lean', pos: [2, 1, 4], heading: Math.PI / 2, top: 1.1 },
		FWD_BODY,
		1.1,
		true
	);
	close(p.position, [2 + 0.25 * 1.1, 1, 4]);
	close([Math.sin(p.heading), Math.cos(p.heading)], [-1, 0]);
});

/** Talk spots of radius 2.2 m on a line, 10 m apart. */
const TALK: TalkSpot[] = Array.from({ length: 6 }, (_, k) => ({
	pos: [k * 10, 0.5, -30] as Vec3,
	radius: 2.2
}));

test('planConvos: seeded groups of CONVO_SIZE people in a loose circle facing its centre', () => {
	const a = planConvos(TALK, 4, [1, 0.5, 1, 1, 1, 1]);
	assert.deepEqual(a, planConvos(TALK, 4, [1, 0.5, 1, 1, 1, 1]));
	assert.equal(a.length, 4);
	assert.equal(new Set(a.map((c) => c.spot)).size, 4, 'one group per spot');
	assert.ok(new Set(a.map((c) => c.members.length)).size > 1, 'sizes vary');
	for (const c of a) {
		const n = c.members.length;
		assert.ok(n >= CONVO_SIZE[0] && n <= CONVO_SIZE[1], `${n} people`);
		assert.equal(new Set(c.members.map((m) => m.variant)).size, n, 'different people');
		const [cx, cy, cz] = c.spot.pos;
		c.members.forEach((m, i) => {
			const [x, y, z] = m.position;
			assert.equal(y, cy);
			const r = Math.hypot(x - cx, z - cz);
			assert.ok(r >= 0.4 && r + 0.35 <= c.spot.radius, `r ${r}`);
			// Facing the centre, give or take a little.
			const facing = (Math.sin(m.heading) * (cx - x) + Math.cos(m.heading) * (cz - z)) / r;
			assert.ok(facing > Math.cos((25 * Math.PI) / 180), `facing ${facing}`);
			assert.ok(m.scale >= 0.92 && m.scale <= 1.06);
			c.members.slice(i + 1).forEach((o) => {
				const d = Math.hypot(o.position[0] - x, o.position[2] - z);
				assert.ok(d >= 0.6, `${d} m apart`);
			});
		});
	}
	// Fewer spots than groups: one group per spot.
	assert.equal(planConvos(TALK.slice(0, 2), 4).length, 2);
	assert.deepEqual(planConvos([], 4), []);
});

test('pickBotSlots: seeded, one slot per group, groups of three or more first', () => {
	const convos = planConvos(TALK, 4, [1, 1, 1, 1, 1, 1]);
	const a = pickBotSlots(convos, 2);
	assert.deepEqual(a, pickBotSlots(convos, 2));
	assert.equal(a.length, 2);
	assert.equal(new Set(a.map((s) => s.convo)).size, 2, 'different groups');
	const big = convos.filter((c) => c.members.length >= 3).length;
	for (const s of a.slice(0, big)) assert.ok(convos[s.convo].members.length >= 3);
	for (const s of a) assert.ok(s.member >= 0 && s.member < convos[s.convo].members.length);
	// More slots than groups: one each.
	assert.equal(pickBotSlots(convos, 10).length, convos.length);
	assert.deepEqual(pickBotSlots(convos, 0), []);
	assert.deepEqual(pickBotSlots([], 2), []);
});

test('pickBotSlots: the roomiest place in its group (its nearest neighbour furthest off)', () => {
	const convos = planConvos(TALK, 6, [1, 1, 1, 1, 1, 1]);
	const room = (c: (typeof convos)[number], k: number) =>
		Math.min(
			...c.members
				.filter((_, j) => j !== k)
				.map((m) =>
					Math.hypot(
						m.position[0] - c.members[k].position[0],
						m.position[2] - c.members[k].position[2]
					)
				)
		);
	const slots = pickBotSlots(convos, 6);
	assert.ok(
		slots.some((s) => convos[s.convo].members.length >= 4),
		'a big group is in the test'
	);
	for (const s of slots) {
		const c = convos[s.convo];
		const best = Math.max(...c.members.map((_, k) => room(c, k)));
		assert.ok(room(c, s.member) >= best - 1e-9, `convo ${s.convo}: member ${s.member}`);
	}
});

test('convoShare: at most two talk at once, everyone gets a turn, and turns fade into each other', () => {
	const [c] = planConvos(TALK, 4, [1, 1, 1, 1, 1, 1]).filter((g) => g.members.length >= 3);
	assert.ok(c, 'a group of three or more');
	const most = c.members.map(() => 0);
	let last = c.members.map((_, k) => convoShare(c, k, 0));
	for (let t = 0; t < c.period * 1.5; t += 0.05) {
		const now = c.members.map((_, k) => convoShare(c, k, t));
		assert.ok(now.reduce((a, b) => a + b) <= 2 + 1e-9, `t ${t}: ${now}`);
		now.forEach((v, k) => {
			assert.ok(Math.abs(v - last[k]) < 0.2, `t ${t}: member ${k} jumps`);
			most[k] = Math.max(most[k], v);
		});
		last = now;
	}
	assert.ok(
		most.every((v) => v === 1),
		`${most}`
	);
});

test('makeRoom: the minibot in a group gets its room, inside the spot, and everyone still faces the middle', () => {
	for (const c of planConvos(TALK, 6, [1, 1, 1, 1, 1, 1])) {
		const facing = c.members.map((m) => m.heading);
		makeRoom(c, 0);
		const [bot, ...others] = c.members.map((m) => m.position);
		for (const p of others)
			assert.ok(Math.hypot(p[0] - bot[0], p[2] - bot[2]) >= BOT_ROOM - 1e-9, `${c.members.length}`);
		for (const { position: p } of c.members)
			assert.ok(
				Math.hypot(p[0] - c.spot.pos[0], p[2] - c.spot.pos[2]) <= c.spot.radius - 0.35 + 1e-9
			);
		assert.deepEqual(
			c.members.map((m) => m.heading),
			facing
		);
	}
});

test('pathPlace: ping-pong on an open path (back on the way back), wrapping on a loop', () => {
	assert.deepEqual(pathPlace(LINE, 30), { along: 30, back: false });
	assert.deepEqual(pathPlace(LINE, 130), { along: 70, back: true });
	assert.deepEqual(pathPlace(LINE, -30), { along: 30, back: true });
	assert.deepEqual(pathPlace(SQUARE, 45), { along: 5, back: false });
});

test('giveWay: a walker passes a minibot with room to spare, and eases there and back', () => {
	for (const edge of [0.6, -0.6])
		for (let side = -0.6; side <= 0.6; side += 0.1) {
			const bot = [{ path: 0, along: 50, side: edge }];
			assert.equal(giveWay(side, 50 - GIVE_WAY_FAR, bot), side);
			assert.ok(Math.abs(giveWay(side, 50, bot) - edge) >= GIVE_WAY_M - 1e-9);
			let last = side;
			for (let along = 45; along < 55; along += 0.05) {
				const now = giveWay(side, along, bot);
				assert.ok(Math.abs(now - last) < 0.035, `${last} -> ${now}`);
				// Never further out than the others walk anyway.
				assert.ok(Math.abs(now) <= 0.6 + 1e-9);
				last = now;
			}
		}
});
