/**
 * The Atlanteans in the city. Everybody walks, talks, sits and leans in their own way, worked out live (atlanteans.ts)
 * as a set of bones; the graphics chip bends the bodies by them. The whole crowd is one draw call: a BatchedMesh, one
 * geometry for each look, all looks painted on one sheet. Where people go is planned by people.ts.
 */
import * as THREE from 'three';
import { FIRST_CAST, mixLook } from './atlanteanLooks.ts';
import { GESTURES, paced, strideOf, walkOf, type Gait } from './atlanteanMotion.ts';
import type { Look } from './atlanteanPaint.ts';
import { simplify } from './simplify.ts';
import {
	BONES,
	BONE_FLOATS,
	boneRows,
	figurePose,
	makeFigure,
	makeMaterial,
	poseFigure,
	smaller,
	type Doing,
	type Figure
} from './atlanteans.ts';
import {
	convoShare,
	giveWay,
	idlerPose,
	isIndoors,
	leanFwdScale,
	makeRoom,
	mulberry32,
	pathPlace,
	pickBotSlots,
	planConvos,
	planIdlers,
	planRouteWalkers,
	planWalkers,
	walkerPose,
	type Passer,
	type People,
	type PeopleOptions,
	type PoseBody,
	type Walker
} from './people.ts';
import type { Vec3 } from './props.ts';

/** Different people, desktop and mobile: the first eight, and mixed ones. */
export const LOOKS = 32;
export const LOOKS_MOBILE = 20;
/** Which mixed looks the city uses. */
const FIRST_MIX = 0;
const LOOK_SEED = 0xa71a;
/** Sheets of paint side by side. */
const ACROSS = 8;
/** Give the page back after working this long (ms). */
const SLICE_MS = 12;
/** Up to this far (m) a person moves every frame; then every second one, and every fourth. */
const NEAR_M = 45;
const FAR_M = 95;
/** From this far (m) a person is about 70 pixels tall and has this share of their triangles. */
export const LIGHT_M = 26;
const LIGHT_SHARE = 0.42;
/** Seats higher or lower than this (m) would leave the feet in the air or in the ground. */
const SEAT: [number, number] = [0.37, 0.475];

export type AtlanteanCast = {
	figures: Figure[];
	/** The triangles of each one's lighter version. */
	light: number[][];
	/** Where each sits and leans (m), for planIdlers. */
	bodies: PoseBody[];
	/** Who can sit on a ledge: nobody whose skirts would go through it. */
	seated: number[];
	map: THREE.DataTexture;
};

const nextTask = (): Promise<void> => new Promise((done) => setTimeout(done));

/** Shape and paint the cast, a little at a time so that the page stays alive. */
export async function makeCast(count: number, pause = nextTask): Promise<AtlanteanCast> {
	let since = performance.now();
	const rest = async (): Promise<void> => {
		if (performance.now() - since < SLICE_MS) return;
		await pause();
		since = performance.now();
	};
	const looks: Look[] = Array.from({ length: count }, (_, i) =>
		i < FIRST_CAST.length ? FIRST_CAST[i] : mixLook(FIRST_MIX + i)
	);
	const down = Math.ceil(count / ACROSS);
	const levels = [256, 128, 64, 32].map((size) => ({
		data: new Uint8Array(size * ACROSS * size * down * 4),
		width: size * ACROSS,
		height: size * down
	}));
	const cast: Omit<AtlanteanCast, 'map'> = { figures: [], light: [], bodies: [], seated: [] };
	for (const [i, look] of looks.entries()) {
		const figure = makeFigure(look);
		await rest();
		const [column, row] = [i % ACROSS, Math.floor(i / ACROSS)];
		smaller(figure.paint).forEach(({ data, width }, n) => {
			const sheet = levels[n];
			for (let y = 0; y < width; y++)
				sheet.data.set(
					data.subarray(y * width * 4, (y + 1) * width * 4),
					((row * width + y) * sheet.width + column * width) * 4
				);
		});
		await rest();
		cast.figures.push(figure);
		const { index: full, attributes } = figure.geometry;
		cast.light.push(simplify(full!.array, figure.rest, attributes.uv.array, LIGHT_SHARE));
		await rest();
		cast.bodies.push(measure(figure));
		const cloth = look.skirt || look.apron || (look.coat && look.coat.hem < 0.82);
		const seat = cast.bodies[i].seatH;
		cast.seated.push(cloth || seat < SEAT[0] || seat > SEAT[1] ? 0 : 1);
		await rest();
	}
	// Every place a hand goes in talking is worked out now, once for each body, and not in the middle of a sentence.
	const bodies = new Map(cast.figures.map((figure) => [figure.look.body, figure]));
	for (const figure of bodies.values())
		for (const way of Object.keys(GESTURES).keys()) {
			figurePose(figure, 'talk', way * 2.1, 0, { way: 1 });
			await rest();
		}
	const map = new THREE.DataTexture(levels[0].data, levels[0].width, levels[0].height);
	map.colorSpace = THREE.SRGBColorSpace;
	map.magFilter = THREE.NearestFilter;
	map.minFilter = THREE.LinearMipmapLinearFilter;
	map.mipmaps = levels;
	map.generateMipmaps = false;
	map.anisotropy = 8;
	map.needsUpdate = true;
	return { ...cast, map };
}

/** Where this person meets a bench, a wall and a railing. */
function measure(figure: Figure): PoseBody {
	poseFigure(figure, figurePose(figure, 'sit', 0, 3));
	const seatH = figure.seatY!;
	const lean = figurePose(figure, 'lean', 0, 0);
	poseFigure(figure, lean);
	const at = figure.geometry.getAttribute('position').array;
	let back = 0;
	for (let i = 0; i < figure.solid; i++)
		if (at[i * 3 + 1] > 0.7 * figure.scale) back = Math.min(back, at[i * 3 + 2]);
	const rows = new Float32Array(BONE_FLOATS);
	boneRows(figure, figurePose(figure, 'rail', 0, 0), rows);
	const { x, y, z } = figure.body.joints.handR;
	const n = BONES.indexOf('foreR') * 12;
	const place = (row: number): number =>
		rows[n + row * 4] * x +
		rows[n + row * 4 + 1] * y +
		rows[n + row * 4 + 2] * z +
		rows[n + row * 4 + 3];
	return {
		seatH,
		sitEdge: 0.27 * figure.scale,
		leanBack: -back,
		// The railing passes under the middle of the forearm.
		fwdFront: place(2) - 0.17 * figure.scale,
		fwdTop: place(1) - 0.036 * figure.scale
	};
}

/** A person's geometry in the rest pose, with their part of the sheet and up to four bones for each point. */
function crowdGeometry(
	figure: Figure,
	index: number,
	down: number,
	light: number[]
): [full: THREE.BufferGeometry, light: THREE.BufferGeometry] {
	const { rest, normals, pulls, geometry } = figure;
	const points = rest.length / 3;
	const bones = new Uint8Array(points * 4);
	const weights = new Float32Array(points * 4);
	for (let i = 0; i < points; i++)
		for (let k = pulls.starts[i], n = 0; k < pulls.starts[i + 1] && n < 4; k++, n++) {
			bones[i * 4 + n] = pulls.bones[k];
			weights[i * 4 + n] = pulls.weights[k];
		}
	const uv = (geometry.getAttribute('uv').array as Float32Array).slice();
	const [column, row] = [index % ACROSS, Math.floor(index / ACROSS)];
	for (let i = 0; i < points; i++) {
		uv[i * 2] = (uv[i * 2] + column) / ACROSS;
		uv[i * 2 + 1] = (uv[i * 2 + 1] + row) / down;
	}
	const out = new THREE.BufferGeometry();
	out.setIndex(geometry.index);
	out.setAttribute('position', new THREE.BufferAttribute(rest, 3));
	out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
	out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
	out.setAttribute('crowdBone', new THREE.BufferAttribute(bones, 4));
	out.setAttribute('crowdPull', new THREE.BufferAttribute(weights, 4));
	// The light one has only the points it still uses.
	const places = new Map([...new Set(light)].map((v, at) => [v, at]));
	const less = new THREE.BufferGeometry();
	less.setIndex(light.map((v) => places.get(v)!));
	for (const [name, { array, itemSize }] of Object.entries(out.attributes)) {
		const kept = new (array.constructor as Float32ArrayConstructor)(places.size * itemSize);
		for (const [v, at] of places)
			for (let k = 0; k < itemSize; k++) kept[at * itemSize + k] = array[v * itemSize + k];
		less.setAttribute(name, new THREE.BufferAttribute(kept, itemSize));
	}
	return [out, less];
}

const CROWD_PARS = /* glsl */ `
#include <batching_pars_vertex>
attribute vec4 crowdBone;
attribute vec4 crowdPull;
uniform highp sampler2D crowdBones;
mat4 crowdMatrix() {
	int who = int( getIndirectIndex( gl_DrawID ) );
	vec4 a = vec4( 0.0 ), b = vec4( 0.0 ), c = vec4( 0.0 );
	for ( int k = 0; k < 4; k ++ ) {
		float w = crowdPull[ k ];
		if ( w == 0.0 ) continue;
		int x = int( crowdBone[ k ] + 0.5 ) * 3;
		a += w * texelFetch( crowdBones, ivec2( x, who ), 0 );
		b += w * texelFetch( crowdBones, ivec2( x + 1, who ), 0 );
		c += w * texelFetch( crowdBones, ivec2( x + 2, who ), 0 );
	}
	return transpose( mat4( a, b, c, vec4( 0.0, 0.0, 0.0, 1.0 ) ) );
}
`;

/** Make a material bend the bodies by the bones in `bones`, before whatever else it already does. */
function bend(material: THREE.Material, bones: THREE.DataTexture): void {
	const before = material.onBeforeCompile;
	material.onBeforeCompile = (shader, renderer) => {
		before.call(material, shader, renderer);
		shader.uniforms.crowdBones = { value: bones };
		shader.vertexShader = shader.vertexShader
			.replace('#include <batching_pars_vertex>', CROWD_PARS)
			.replace(
				'#include <batching_vertex>',
				'#include <batching_vertex>\nmat4 crowdNow = crowdMatrix();'
			)
			.replace(
				'#include <beginnormal_vertex>',
				'#include <beginnormal_vertex>\nobjectNormal = normalize( mat3( crowdNow ) * objectNormal );'
			)
			.replace(
				'#include <begin_vertex>',
				'#include <begin_vertex>\ntransformed = ( crowdNow * vec4( transformed, 1.0 ) ).xyz;'
			);
	};
	material.customProgramCacheKey = () => 'atlanteans';
}

type Someone = {
	figure: Figure;
	seed: number;
	scale: number;
	doing: Doing;
	/** Walkers only. */
	walker?: Walker;
	gait?: Gait;
	/** In a conversation: how much they are the one talking. */
	says?: (t: number) => number;
	place?: { position: Vec3; heading: number };
};

/** People stepping aside look this far (s) ahead. */
const STEP_S = 0.2;

const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _size = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _eye = new THREE.Vector3();
const _sight = new THREE.Frustum();
const _view = new THREE.Matrix4();
const _ball = new THREE.Sphere();

/** How far to their right walker `w` keeps at this place on their path: their own offset, but for those they give way to. */
function offsetOf(w: Walker, along: number, back: boolean, passers: Passer[]): number {
	const way = back ? -1 : 1;
	const here = passers.filter((p) => p.path === w.path);
	return way * giveWay(way * w.offset, along, here);
}

/** Everybody on `paths`, on the routes, on benches, against walls and in conversation. */
export function createAtlanteans(
	paths: Vec3[][],
	opts: PeopleOptions,
	cast: AtlanteanCast
): People<THREE.BatchedMesh> {
	const { figures } = cast;
	const anyone = figures.map(() => 1);
	const planned = { ...opts, variantWeights: anyone };
	const walkers = [...planWalkers(paths, planned), ...planRouteWalkers(paths.length, planned)];
	paths = [...paths, ...(opts.routes ?? []).map((r) => r.path)];
	// Each look comes round once before any comes round again, so twins are never near each other.
	const rand = mulberry32(LOOK_SEED);
	const turns = figures.map((_, i) => i);
	for (let k = turns.length - 1; k > 0; k--) {
		const j = Math.floor(rand() * (k + 1));
		[turns[k], turns[j]] = [turns[j], turns[k]];
	}
	/** The look that has waited longest, among those `fits` allows. */
	const next = (fits: (look: number) => boolean = () => true): number => {
		const at = turns.findIndex(fits);
		if (at < 0) return turns[0];
		const [look] = turns.splice(at, 1);
		turns.push(look);
		return look;
	};

	const idlers =
		opts.idle && opts.idleSpots
			? planIdlers(opts.idleSpots, opts.idle, cast.bodies, cast.seated)
			: [];
	const convos =
		opts.convos && opts.talkSpots ? planConvos(opts.talkSpots, opts.convos, anyone) : [];
	// The skywalk's railing is high: whoever's arms come nearest to it, at their tallest if need be; nobody with a stick
	// or a bag that would go through it, and nobody who leans somewhere already.
	for (const spot of opts.lookouts ?? []) {
		const reach = cast.bodies.map((b) => leanFwdScale(spot, b, Infinity)!);
		const miss = cast.bodies.map((b, i) =>
			figures[i].look.props?.length || idlers.some((p) => p.variant === i && p.pose === 'lean_fwd')
				? Infinity
				: Math.abs(b.fwdTop! * reach[i] - spot.top!)
		);
		const variant = miss.indexOf(Math.min(...miss));
		idlers.push({ pose: 'lean_fwd', variant, scale: reach[variant], spot });
	}
	// A railing fits only some; benches a few more; then those who talk, near the well too; then everybody else.
	for (const p of idlers) if (p.pose === 'lean_fwd') next((look) => look === p.variant);
	for (const p of idlers) if (p.pose === 'sit') p.variant = next((look) => cast.seated[look] > 0);
	for (const p of idlers)
		if (p.pose === 'lean') p.variant = next((look) => !figures[look].look.props?.length);
	for (const c of convos) for (const m of c.members) m.variant = next();
	for (const w of walkers) w.variant = next();
	const botSlots = pickBotSlots(convos, opts.botSlots ?? 0);
	for (const s of botSlots) makeRoom(convos[s.convo], s.member);

	const still: Someone[] = idlers.map((p, k) => ({
		figure: figures[p.variant],
		seed: k + 3,
		scale: p.scale,
		doing: p.pose === 'sit' ? 'sit' : p.pose === 'lean' ? 'lean' : 'rail',
		place: idlerPose(p.spot, cast.bodies[p.variant], p.scale, p.pose === 'lean_fwd')
	}));
	convos.forEach((c, n) =>
		c.members.forEach((m, i) => {
			if (botSlots.some((s) => s.convo === n && s.member === i)) return;
			still.push({
				figure: figures[m.variant],
				seed: 40 + n * 7 + i,
				scale: m.scale,
				doing: 'talk',
				says: (t) => convoShare(c, i, t),
				place: m
			});
		})
	);
	const moving: Someone[] = walkers.map((walker, k) => {
		const figure = figures[walker.variant];
		const seed = 100 + k;
		const size = figure.scale * walker.scale;
		// Their own mixed walk, at the speed the street gives them.
		const [, own] = walkOf(figure.look.idle ?? 'easy', 0, seed, true);
		// People with their own natural pace meet the street's half way; those in a group keep together.
		if (walker.path < paths.length - (opts.routes?.length ?? 0))
			walker.speed = (walker.speed + strideOf(own) * own.rate * size) / 2;
		return {
			figure,
			seed,
			scale: walker.scale,
			doing: 'walk',
			walker,
			gait: paced(own, walker.speed / size)
		};
	});
	const everyone = [...still, ...moving];

	const bones = new THREE.DataTexture(
		new Float32Array(everyone.length * BONE_FLOATS),
		BONES.length * 3,
		everyone.length,
		THREE.RGBAFormat,
		THREE.FloatType
	);
	const rows = bones.image.data as Float32Array;
	const material = makeMaterial(cast.map);
	material.name = 'Atlanteans';
	bend(material, bones);
	const depth = new THREE.MeshDepthMaterial();
	bend(depth, bones);

	const used = figures.map((_, i) => everyone.some((p) => p.figure === figures[i]));
	const down = Math.ceil(figures.length / ACROSS);
	const shapes = figures.map((f, i) => (used[i] ? crowdGeometry(f, i, down, cast.light[i]) : []));
	const total = (of: (g: THREE.BufferGeometry) => number): number =>
		shapes.flat().reduce((sum, g) => sum + of(g), 0);
	const mesh = new THREE.BatchedMesh(
		everyone.length,
		total((g) => g.getAttribute('position').count),
		total((g) => g.index!.count),
		material
	);
	mesh.name = 'Atlanteans';
	mesh.sortObjects = false;
	mesh.frustumCulled = false;
	mesh.customDepthMaterial = depth;
	const ids = shapes.map((pair) => pair.map((g) => mesh.addGeometry(g)));
	const looks = everyone.map((p) => ids[figures.indexOf(p.figure)]);
	looks.forEach(([full]) => mesh.addInstance(full));
	const lit = new Uint8Array(everyone.length);
	const put = (k: number, position: Vec3, heading: number, scale: number): void => {
		_matrix.compose(
			_position.set(...position),
			_turn.setFromAxisAngle(_up, heading),
			_size.setScalar(scale)
		);
		mesh.setMatrixAt(k, _matrix);
	};
	still.forEach((p, k) => put(k, p.place!.position, p.place!.heading, p.scale));

	let passers: ((t: number) => Passer[]) | undefined;
	let kept = moving.length;
	let frame = 0;
	let last = NaN;
	const pose = (
		{ figure, seed, scale, doing, walker, gait, says }: Someone,
		k: number,
		t: number
	) => {
		const phase =
			walker && gait
				? ((walker.s0 + walker.speed * t) / (strideOf(gait) * figure.scale * scale)) % 1
				: undefined;
		const manner = { mixed: true, gait, phase, say: says?.(t) };
		boneRows(figure, figurePose(figure, doing, t + seed, seed, manner), rows, k * BONE_FLOATS);
	};
	const update = (t: number, eye?: THREE.Camera): void => {
		if (t === last) return;
		// After a jump in time nobody may lag behind.
		const jumped = !(Math.abs(t - last) < 0.5);
		last = t;
		frame++;
		if (eye) {
			eye.updateMatrixWorld();
			_view.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
			_sight.setFromProjectionMatrix(_view);
			_eye.setFromMatrixPosition(eye.matrixWorld);
		}
		// Those to give way to, now and in a moment: people turn a little to where they step.
		const [near, soon] = [passers?.(t) ?? [], passers?.(t + STEP_S) ?? []];
		everyone.forEach((p, k) => {
			const w = p.walker;
			let at = p.place?.position;
			if (w) {
				const s = w.s0 + w.direction * w.speed * t;
				const seen = k - still.length < kept && !isIndoors(paths[w.path], w, s);
				if (mesh.getVisibleAt(k) !== seen) mesh.setVisibleAt(k, seen);
				if (!seen) return;
				const { position, heading } = walkerPose(paths[w.path], s);
				const { along, back } = pathPlace(paths[w.path], s);
				const step = (back ? -1 : 1) * w.direction * w.speed * STEP_S;
				const offset = offsetOf(w, along, back, near);
				const then = offsetOf(w, along + step, back, soon);
				at = [
					position[0] + offset * Math.cos(heading),
					position[1],
					position[2] - offset * Math.sin(heading)
				];
				put(k, at, heading + Math.atan2(then - offset, w.speed * STEP_S), p.scale);
			}
			if (eye) {
				_ball.center.set(at![0], at![1] + 0.9, at![2]);
				_ball.radius = 1.3;
				const far = _ball.center.distanceTo(_eye);
				// A little slack, so that nobody flickers between the two.
				const light = far > LIGHT_M + (lit[k] ? -2 : 0) ? 1 : 0;
				if (light !== lit[k]) mesh.setGeometryIdAt(k, looks[k][(lit[k] = light)]);
				if (jumped) return pose(p, k, t);
				const every = !_sight.intersectsSphere(_ball) ? 8 : far < NEAR_M ? 1 : far < FAR_M ? 2 : 4;
				if ((frame + k) % every) return;
			}
			pose(p, k, t);
		});
		bones.needsUpdate = true;
	};
	update(0);
	for (const shape of shapes.flat()) shape.dispose();
	return {
		meshes: [mesh],
		update,
		walkers,
		slots: botSlots.map((s) => convos[s.convo].members[s.member]),
		thin(share) {
			kept = Math.ceil(moving.length * share);
			moving.forEach((_, k) => k >= kept && mesh.setVisibleAt(still.length + k, false));
		},
		giveWayTo(who) {
			passers = who;
			last = NaN;
		},
		dispose() {
			mesh.dispose();
			material.dispose();
			depth.dispose();
			bones.dispose();
			disposeAtlanteans(cast);
		}
	};
}

export function disposeAtlanteans({ figures, map }: AtlanteanCast): void {
	for (const { geometry } of figures) geometry.dispose();
	map.dispose();
}
