import * as THREE from 'three';
import {
	figurePose,
	makeFigure,
	makeMaterial,
	makeTexture,
	poseFigure,
	type Doing,
	type Figure
} from '../../src/lib/city/atlanteans.ts';
import { FIRST_CAST, mixLook } from '../../src/lib/city/atlanteanLooks.ts';
import { faceAt } from '../../src/lib/city/atlanteanMotion.ts';
import type { BodyKind, Look, Mouth } from '../../src/lib/city/atlanteanPaint.ts';

export type View = 'lineup' | 'study' | 'bodies' | 'crowd';
type Someone = { figure: Figure; mesh: THREE.Mesh; bench: THREE.Mesh; seed: number };

const SPACING = 0.95;
const CROWD = 24;

/** The people on a strip of paving, lit much as the city is. Drag turns the view, wheel or pinch zooms. */
/** How many stand together, group by group. */
const GROUPS = [3, 1, 2, 2, 3, 1, 1, 3, 2, 1, 3, 2];
/** How far each group steps aside (m), worked out so that few are hidden from the front. */
const SHIFTS = [-0.2, -0.38, -0.54, 0.13, -0.02, 0.5, -0.64, -0.49, 1.55, -0.55, 0.7, 0.77];
function groupOf(i: number): [group: number, at: number] {
	let group = 0;
	while (i >= GROUPS[group]) i -= GROUPS[group++];
	return [group, i];
}

export function createStage(canvas: HTMLCanvasElement) {
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.shadowMap.enabled = true;
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
	const sky = new THREE.HemisphereLight(0xe9ebec, 0xc7a27c, 1.9);
	const sun = new THREE.DirectionalLight(0xffdfa8, 4.2);
	sun.position.set(6, 7, 6);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 6, bottom: -6 });
	sun.shadow.normalBias = 0.02;
	// The moon behind them, so dark heads stand out from the night.
	const moon = new THREE.DirectionalLight(0x9db8ff, 0);
	moon.position.set(-4, 5, -7);
	const lamps = [-2.6, 2.6].map((x) => {
		const lamp = new THREE.PointLight(0xffb765, 0, 14, 1.6);
		lamp.position.set(x, 3.2, 2.6);
		return lamp;
	});
	const floorMaterial = new THREE.MeshStandardMaterial({ color: 0xb8a68c, roughness: 0.9 });
	const floor = new THREE.Mesh(new THREE.CircleGeometry(110, 48), floorMaterial);
	floor.rotation.x = -Math.PI / 2;
	floor.receiveShadow = true;
	scene.add(sky, sun, moon, ...lamps, floor);
	const clay = new THREE.MeshStandardMaterial({
		color: 0xc9bfae,
		roughness: 0.9,
		flatShading: true
	});
	const wood = new THREE.MeshStandardMaterial({ color: 0x9a6238, roughness: 0.8 });
	const seat = new THREE.BoxGeometry(0.84, 0.08, 0.42);

	const settings = {
		view: 'lineup' as View,
		doing: 'stand' as Doing,
		chosen: 0,
		night: false,
		spin: false,
		moving: true,
		far: false,
		/** Which way of walking or talking to try; 0 is each person's own. */
		way: 0
	};
	const orbit = { yaw: 0, pitch: 0.07, zoom: 1 };
	let turn = 0;
	let size = { w: 1, h: 1 };

	const faces = new Map<Figure, Partial<Record<Mouth, THREE.Texture>>>();
	/** Each face is painted the first time it is needed. */
	function faceOf(figure: Figure, face: Mouth): THREE.Texture {
		const known = faces.get(figure) ?? {};
		faces.set(figure, known);
		return (known[face] ??= makeTexture(figure, face));
	}

	function add(look: Look, seed: number, painted = true): Someone {
		const figure = makeFigure(look);
		const material = painted ? makeMaterial(faceOf(figure, 'rest')) : clay;
		if (!painted) figure.geometry.setDrawRange(0, figure.body.solid.index);
		const mesh = new THREE.Mesh(figure.geometry, material);
		mesh.castShadow = mesh.receiveShadow = true;
		mesh.frustumCulled = false;
		const bench = new THREE.Mesh(seat, wood);
		bench.castShadow = bench.receiveShadow = true;
		scene.add(mesh, bench);
		return { figure, mesh, bench, seed };
	}
	function drop(someone: Someone): void {
		scene.remove(someone.mesh, someone.bench);
		someone.figure.geometry.dispose();
		const material = someone.mesh.material as THREE.MeshStandardMaterial;
		for (const map of Object.values(faces.get(someone.figure) ?? {})) map.dispose();
		faces.delete(someone.figure);
		material.dispose();
	}
	const cast = FIRST_CAST.map((look, i) => add(look, i));
	const kinds: BodyKind[] = ['slight', 'full', 'lean', 'broad'];
	const bodies = kinds.map((body, i) =>
		add(
			{
				...FIRST_CAST[0],
				body,
				tall: 1,
				coat: undefined,
				hat: undefined,
				props: undefined,
				idle: 'easy'
			},
			i,
			false
		)
	);
	let crowd: Someone[] = [];

	/** A new crowd from the same parts. */
	function deal(from: number): void {
		crowd.forEach(drop);
		crowd = Array.from({ length: CROWD }, (_, i) => add(mixLook(from + i), i));
	}

	function place(): void {
		const { view, chosen, doing } = settings;
		const narrow = size.w / size.h < 1.15;
		const put = (
			someone: Someone,
			visible: boolean,
			x: number,
			z: number,
			facing: number
		): void => {
			someone.mesh.visible = visible;
			someone.bench.visible = visible && doing === 'sit';
			someone.mesh.position.set(x, 0, z);
			someone.mesh.rotation.y = facing;
			someone.bench.rotation.y = facing;
			someone.bench.position.set(
				x + Math.sin(facing) * 0.07,
				(someone.figure.seatY ?? 0.45) - 0.04,
				z + Math.cos(facing) * 0.07
			);
		};
		const side = doing === 'walk' ? 0.75 : 0.22;
		cast.forEach((c, i) => {
			if (view === 'study') return put(c, i === chosen, 0, 0, side + turn);
			// Two rows of four on a narrow screen.
			const per = narrow ? 4 : cast.length;
			const x = ((i % per) - (per - 1) / 2) * SPACING;
			put(
				c,
				view === 'lineup',
				x + (narrow && i < per ? SPACING / 2 : 0),
				narrow && i < per ? -1.1 : 0,
				side + turn
			);
		});
		bodies.forEach((c, i) => put(c, view === 'bodies', (i - 1.5) * 1.05, 0, side + turn));
		crowd.forEach((c, i) => {
			// Alone, in pairs and in threes, turned to one another; out walking, each group goes its own way.
			const [group, at] = groupOf(i);
			const size = GROUPS[group];
			const [dx, dz] =
				size === 1
					? [0, 0]
					: (
							[
								[-0.4, 0],
								[0.4, 0.05],
								[0.02, -0.5]
							] as const
						)[at];
			const row = Math.floor(group / 4);
			const x = ((group % 4) - 1.5) * 2.1 + SHIFTS[group];
			// Side by side takes more room out walking.
			const wide = doing === 'walk' ? 1.7 : 1.55;
			const way = Math.sin(group * 12.9) * 0.8;
			const facing = size === 1 || doing === 'walk' ? way : Math.atan2(-dx, 0.24 - dz);
			put(c, view === 'crowd', x + dx * wide, 0.9 - row * 1.8 + dz * wide, facing + turn);
		});
	}

	function aim(): void {
		const { view, far } = settings;
		const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
		const narrow = size.w / size.h < 1.15;
		const [wide, tall, centre] =
			view === 'study'
				? [1.5, 2.15, 0.9]
				: view === 'bodies'
					? [4.6, 2.4, 0.9]
					: view === 'crowd'
						? [8.6, 2.9, 0.85]
						: narrow
							? [4.7, 3, 0.95]
							: [8.2, 2.5, 0.9];
		// Close in on the face, not the belt.
		const closer =
			view === 'study' && !far ? THREE.MathUtils.clamp((1 - orbit.zoom) * 1.7, 0, 1) : 0;
		const middle = THREE.MathUtils.lerp(centre, 1.5, closer);
		const near =
			Math.max(tall / (2 * tan), wide / (2 * tan * camera.aspect)) + (view === 'crowd' ? 1 : 0.4);
		// In the city's opening view the nearest people stand about 60 pixels tall on a 1080-line screen.
		const away = far
			? (size.h / (60 * 2 * tan)) * 1.72 * Math.min(1, 1080 / size.h)
			: near * orbit.zoom;
		const { yaw, pitch } = orbit;
		camera.position.set(
			Math.sin(yaw) * Math.cos(pitch) * away,
			Math.max(0.12, middle + Math.sin(pitch) * away),
			Math.cos(yaw) * Math.cos(pitch) * away
		);
		camera.lookAt(0, middle, 0);
	}

	function light(): void {
		const { night } = settings;
		scene.background = new THREE.Color(night ? 0x101a2e : 0x9cc3e0);
		scene.fog = new THREE.Fog(
			scene.background as THREE.Color,
			settings.far ? 50 : 22,
			settings.far ? 90 : 60
		);
		sky.intensity = night ? 0.5 : 1.9;
		sun.intensity = night ? 0.6 : 4.2;
		sun.color.set(night ? 0xb4c4ff : 0xffdfa8);
		moon.intensity = night ? 1.5 : 1;
		moon.color.set(night ? 0x9db8ff : 0xffeedb);
		for (const lamp of lamps) lamp.intensity = night ? 18 : 0;
	}

	let clock = 0;
	/** How much somebody in a group is the one talking just now. */
	function turnOf(t: number, group: number, at: number): number {
		const long = 6.5;
		const now = t / long + group * 0.37;
		const [turn, into] = [Math.floor(now), (now % 1) * long];
		const mine = (n: number): number => (n % GROUPS[group] === at ? 1 : 0);
		return THREE.MathUtils.lerp(
			mine(turn + GROUPS[group] - 1),
			mine(turn),
			THREE.MathUtils.smoothstep(into, 0, 0.7)
		);
	}
	function draw(seconds: number): void {
		if (settings.moving) clock += seconds;
		if (settings.spin) turn += seconds * 0.5;
		for (const { figure, mesh, seed } of [...cast, ...bodies, ...crowd]) {
			if (!mesh.visible) continue;
			// In a group that stands about, they take turns to talk.
			const i = settings.view === 'crowd' ? crowd.findIndex((c) => c.figure === figure) : -1;
			const [group, at] = groupOf(Math.max(0, i));
			const chat = i >= 0 && settings.doing === 'stand' && GROUPS[group] > 1;
			const say = chat ? turnOf(clock, group, at) : 1;
			const doing = chat ? 'talk' : settings.doing;
			const manner = { way: i < 0 ? settings.way : 0, mixed: i >= 0, say };
			poseFigure(figure, figurePose(figure, doing, clock + 1, seed, manner));
			if (mesh.material !== clay) {
				const speaks = doing === 'talk' && say > 0.5;
				const face = faceAt(clock + 1, seed, speaks, figure.look.idle, manner.way);
				(mesh.material as THREE.MeshStandardMaterial).map = faceOf(figure, face);
			}
			figure.geometry.getAttribute('position').needsUpdate = true;
			figure.geometry.getAttribute('normal').needsUpdate = true;
		}
		place();
		aim();
		renderer.render(scene, camera);
	}

	light();
	place();
	return {
		cast,
		settings,
		orbit,
		deal,
		draw,
		set(change: Partial<typeof settings>): void {
			Object.assign(settings, change);
			if (settings.view === 'crowd' && !crowd.length) deal(0);
			light();
			place();
		},
		resize(w: number, h: number): void {
			size = { w, h };
			renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
			renderer.setSize(w, h, false);
			camera.aspect = w / h;
			camera.updateProjectionMatrix();
		},
		reframe(): void {
			Object.assign(orbit, { yaw: 0, pitch: 0.07, zoom: 1 });
			turn = 0;
		},
		/** Which of the cast is under a point of the canvas (-1 to 1 each way), if any. */
		at(x: number, y: number): number {
			const ray = new THREE.Raycaster();
			ray.setFromCamera(new THREE.Vector2(x, y), camera);
			let [best, index] = [Infinity, -1];
			cast.forEach(({ mesh }, i) => {
				if (!mesh.visible) return;
				const middle = mesh.position.clone().setY(0.9);
				const reach = ray.ray.distanceToPoint(middle);
				const d = Math.abs(ray.ray.closestPointToPoint(middle, new THREE.Vector3()).x - middle.x);
				if (reach < 0.95 && d < 0.4 && d < best) [best, index] = [d, i];
			});
			return index;
		}
	};
}
