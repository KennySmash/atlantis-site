import { CityHeroScene } from '../../src/lib/city/CityHeroScene.ts';
import { QUALITY_LEVELS, SLOW_FRAME_S, stepsDown } from '../../src/lib/city/quality.ts';
import { record, type Summary } from './measure.ts';

type Snapshot = { id: string; data(): Record<string, unknown> | undefined };
type Db = {
	doc(path: string): { set(data: object): Promise<void> };
	collection(path: string): {
		onSnapshot(next: (s: { docs: Snapshot[] }) => void, error?: (e: unknown) => void): () => void;
	};
};
declare global {
	interface Window {
		claude?: { use(name: string): Promise<unknown> };
	}
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const local = {
	get(key: string): string {
		try {
			return localStorage.getItem(key) ?? '';
		} catch {
			return '';
		}
	},
	set(key: string, value: string): void {
		try {
			localStorage.setItem(key, value);
		} catch {
			// No storage: the name has to be typed again next time.
		}
	}
};

// The hosted page may not fetch blob: addresses, which is how three.js reads the pictures inside a model.
const blobs = new Map<string, Blob>();
const createUrl = URL.createObjectURL.bind(URL);
const revokeUrl = URL.revokeObjectURL.bind(URL);
const plainFetch = window.fetch.bind(window);
URL.createObjectURL = (o: Blob | MediaSource): string => {
	const url = createUrl(o);
	if (o instanceof Blob) blobs.set(url, o);
	return url;
};
URL.revokeObjectURL = (url: string): void => {
	blobs.delete(url);
	revokeUrl(url);
};
window.fetch = (input, init) => {
	const url = input instanceof Request ? input.url : String(input);
	const blob = blobs.get(url);
	return blob ? Promise.resolve(new Response(blob)) : plainFetch(input, init);
};

const mobile = matchMedia('(pointer: coarse)').matches;
const result: Record<string, unknown> = {};
const stages: Record<string, Summary> = {};
const events: string[] = [];
const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

let db: Db | null = null;
let saving = false;
let again = false;
let started = false;

/** One write at a time; changes made meanwhile go in the next. */
async function save(): Promise<void> {
	if (!db || !started) return;
	if (saving) {
		again = true;
		return;
	}
	saving = true;
	try {
		do {
			again = false;
			await db.doc(`runs/${runId}`).set(JSON.parse(JSON.stringify(result)));
		} while (again);
		$('saved').textContent = 'Results saved.';
	} catch (err) {
		$('saved').textContent =
			`Not saved (${(err as { code?: string }).code ?? err}). Copy the results instead.`;
	}
	saving = false;
}

function note(text: string): void {
	if (events.length >= 40) return;
	events.push(`${(performance.now() / 1000).toFixed(1)}s ${text}`.slice(0, 300));
	void save();
}
addEventListener('error', (e) => note(`error: ${e.message}`));
addEventListener('unhandledrejection', (e) => note(`rejected: ${e.reason?.message ?? e.reason}`));
addEventListener('securitypolicyviolation', (e) =>
	note(`blocked: ${e.violatedDirective} ${e.blockedURI.slice(0, 80)}`)
);
document.addEventListener('visibilitychange', () => note(`page ${document.visibilityState}`));
const plainWarn = console.warn.bind(console);
console.warn = (...args: unknown[]): void => {
	plainWarn(...args);
	note(`warning: ${args.map(String).join(' ')}`);
};

function guessDevice(): string {
	const ua = navigator.userAgent;
	if (/iPhone/.test(ua)) return 'iPhone';
	if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
	const android = /Android [^;]*; ([^);]+)/.exec(ua)?.[1];
	if (android) return android === 'K' ? 'Android phone' : android;
	return /Windows/.test(ua) ? 'Windows computer' : /Mac/.test(ua) ? 'Mac' : 'Linux computer';
}

function graphics(): Record<string, unknown> {
	const gl = document.createElement('canvas').getContext('webgl2');
	if (!gl) return { webgl2: false };
	const info = gl.getExtension('WEBGL_debug_renderer_info');
	const found = {
		webgl2: true,
		gpu: String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
		maxSamples: Number(gl.getParameter(gl.MAX_SAMPLES)),
		maxTexture: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE))
	};
	gl.getExtension('WEBGL_lose_context')?.loseContext();
	return found;
}

async function device(): Promise<Record<string, unknown>> {
	const nav = navigator as Navigator & {
		deviceMemory?: number;
		userAgentData?: { getHighEntropyValues(k: string[]): Promise<Record<string, unknown>> };
	};
	const more = await nav.userAgentData
		?.getHighEntropyValues(['model', 'platform', 'platformVersion'])
		.catch(() => undefined);
	return {
		userAgent: nav.userAgent,
		model: more?.model ?? null,
		platform: more ? `${more.platform} ${more.platformVersion}` : null,
		cores: nav.hardwareConcurrency ?? null,
		memoryGb: nav.deviceMemory ?? null,
		screen: [screen.width, screen.height],
		view: [document.documentElement.clientWidth, innerHeight],
		pixelRatio: devicePixelRatio,
		touch: mobile,
		reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
		...graphics()
	};
}

let scene: CityHeroScene | undefined;
const say = (text: string, share?: number): void => {
	$('status').textContent = text;
	if (share !== undefined) $('bar').style.width = `${Math.round(share * 100)}%`;
};

async function stage(
	name: string,
	text: string,
	ms: number,
	each?: (share: number) => void
): Promise<Summary> {
	say(text);
	const summary = await record(ms, (share) => {
		$('bar').style.width = `${Math.round(share * 100)}%`;
		each?.(share);
	});
	stages[name] = summary;
	const drawn = scene?.stats();
	const canvas = $<HTMLCanvasElement>('city');
	result.drawn = { ...drawn, pixels: [canvas.width, canvas.height] };
	void save();
	return summary;
}

const SMOOTHING = [0, 2, 4];
/** What the page itself starts with (CityHeroScene.ts). */
const OWN_SMOOTHING = mobile ? 2 : 4;
/** Marks which build of the city a result is for. */
const BUILD = 5;
/** Slower than this (ms a frame) and the page itself would step down. */
const TOO_SLOW_MS = SLOW_FRAME_S * 1000;

async function run(): Promise<void> {
	started = true;
	const name = $<HTMLInputElement>('device').value.trim() || guessDevice();
	local.set('device', name);
	document.body.dataset.view = 'running';
	Object.assign(result, {
		name,
		build: BUILD,
		startedAt: new Date().toISOString(),
		state: 'loading',
		stages,
		events
	});
	result.device = await device();
	void save();
	(navigator as { wakeLock?: { request(t: 'screen'): Promise<unknown> } }).wakeLock
		?.request('screen')
		.catch(() => note('the screen may go to sleep'));

	// What the screen can do with nothing to draw: 60, 120, or 30 when saving battery.
	result.screenHz = (await record(1500)).fps;

	const canvas = $<HTMLCanvasElement>('city');
	canvas.addEventListener('webglcontextlost', () => {
		result.state = 'graphics lost';
		note('the browser dropped the graphics (often: out of memory)');
		say('The browser gave up on the graphics. That is a result too, and it is saved.');
	});
	const from = performance.now();
	scene = new CityHeroScene(canvas, { reducedMotion: false, mobile, quality: 0 });
	const size = (): void => scene!.resize(document.documentElement.clientWidth, innerHeight);
	size();
	addEventListener('resize', size);
	scene.setScroll(0, 0);
	scene.setMode('day');
	let downloaded = 0;
	await scene.load('./city/hero_packages.json', './city/hero_props.json', {
		loading: 'preload',
		onProgress: ({ fraction }) => {
			say('Loading the city', fraction);
			if (fraction >= 1 && !downloaded) downloaded = performance.now() - from;
		}
	});
	result.loadMs = {
		downloaded: Math.round(downloaded),
		ready: Math.round(performance.now() - from)
	};
	size();
	// What the page times behind its loading picture, to pick the level it opens at.
	const trial = scene.timeFrame();
	result.trial = { ms: Math.round(trial * 1000), levelsDown: stepsDown(trial) };
	result.state = 'testing';
	await stage('settle', 'Settling', 3000);

	const s = scene;
	const RIDE_MS = 14000;
	await stage('rideDay', 'Down the avenue by day', RIDE_MS, (t) =>
		s.setScroll(Math.min(1, t / 0.8), 0)
	);
	s.setMode('night');
	await stage('dusk', 'Night falls', 3500);
	await stage('rideNight', 'And back by night', RIDE_MS, (t) =>
		s.setScroll(1 - Math.min(1, t / 0.8), 0)
	);

	s.setScroll(1, 0);
	for (const mode of ['night', 'day'] as const) {
		s.setMode(mode);
		await wait(mode === 'night' ? 4000 : 3500);
		for (const samples of SMOOTHING) {
			s.setSmoothing(samples);
			await wait(900);
			await stage(
				`${mode}Smooth${samples}`,
				`Edge smoothing ${samples || 'off'}, by ${mode}`,
				4000
			);
		}
	}

	s.setSmoothing(OWN_SMOOTHING);
	let now = stages[`nightSmooth${OWN_SMOOTHING}`];
	if (now.fps && 1000 / now.fps > TOO_SLOW_MS) {
		// Where a slow device's time goes: without the occluders, then with next to no pixels to colour.
		const occluders: { visible: boolean }[] = [];
		s.root?.traverse((o) => {
			if (o.name === 'Occluder') occluders.push(o);
		});
		s.setSmoothing(0);
		for (const o of occluders) o.visible = false;
		await wait(900);
		await stage('noOccluders', 'Without the hidden-surface trick', 3000);
		for (const o of occluders) o.visible = true;
		const ratio = s.webglRenderer.getPixelRatio();
		s.setPixelRatio(ratio * 0.1);
		await wait(900);
		await stage('fewPixels', 'With hardly any pixels', 3000);
		s.setPixelRatio(ratio);
		s.setSmoothing(OWN_SMOOTHING);

		// Only a device that can't keep up goes on to the lighter levels.
		s.setMode('night');
		await wait(3500);
		for (let level = 1; level < QUALITY_LEVELS.length && 1000 / now.fps > TOO_SLOW_MS; level++) {
			s.setQuality(level);
			await wait(1200);
			now = await stage(`level${level}`, `Lighter mode, step ${level}`, 4000);
			result.levelNeeded = level;
		}
	} else result.levelNeeded = 0;
	if (result.levelNeeded) {
		s.setMode('day');
		await wait(3500);
		await stage('lightestDay', 'The same level by day', 4000);
		await stage('lightestRide', 'And back to the well', 8000, (t) => s.setScroll(1 - t, 0));
	}
	result.levelHolds30 = 1000 / now.fps <= TOO_SLOW_MS;

	result.state = 'done';
	await save();
	finish();
}

const fps = (name: string): string => (stages[name] ? String(Math.round(stages[name].fps)) : '–');

function finish(): void {
	document.body.dataset.view = 'done';
	$('dayFps').textContent = fps('rideDay');
	$('nightFps').textContent = fps('rideNight');
	$('smoothFps').textContent = fps('nightSmooth4');
	if (!db)
		$('saved').textContent = 'Not saved: open this page signed in to Claude, or copy the results.';
	setLook('mode', scene!.getMode());
	setLook('smooth', String(OWN_SMOOTHING));
}

function setLook(kind: 'mode' | 'smooth', value: string): void {
	for (const b of document.querySelectorAll<HTMLButtonElement>(`[data-${kind}]`))
		b.setAttribute('aria-pressed', String(b.dataset[kind] === value));
}

async function endure(): Promise<void> {
	const button = $<HTMLButtonElement>('endure');
	button.disabled = true;
	const rounds: number[] = [];
	result.endurance = rounds;
	for (let i = 0; i < 12; i++) {
		scene!.setMode(i % 2 ? 'day' : 'night');
		const summary = await record(15000, (t) => {
			scene!.setScroll(i % 2 ? 1 - t : t, 0);
			button.textContent = `${Math.ceil(180 - (i + t) * 15)} s to go`;
		});
		rounds.push(summary.fps);
		void save();
	}
	button.textContent = 'Long run saved';
}

const field = $<HTMLInputElement>('device');
field.value = local.get('device') || guessDevice();
field.addEventListener('input', () => local.set('device', field.value));
const notes = $<HTMLTextAreaElement>('notes');
notes.value = local.get('notes');
notes.addEventListener('input', () => local.set('notes', notes.value));

$('start').addEventListener('click', () => {
	run().catch((err) => {
		result.state = 'failed';
		note(`failed: ${err?.message ?? err}`);
		say(`It stopped: ${err?.message ?? err}. The part before that is saved.`);
	});
});
$('endure').addEventListener('click', () => void endure());
$('place').addEventListener('input', (e) =>
	scene?.setScroll(Number((e.target as HTMLInputElement).value) / 100, 0)
);
$('done').addEventListener('click', (e) => {
	const b = (e.target as HTMLElement).closest('button');
	if (b?.dataset.mode) {
		scene?.setMode(b.dataset.mode as 'day' | 'night');
		setLook('mode', b.dataset.mode);
	} else if (b?.dataset.smooth) {
		scene?.setSmoothing(Number(b.dataset.smooth));
		setLook('smooth', b.dataset.smooth);
	}
});
$('send').addEventListener('click', () => {
	result.notes = notes.value.trim();
	result.preferredSmoothing =
		document.querySelector<HTMLElement>('[data-smooth][aria-pressed=true]')?.dataset.smooth ?? null;
	local.set('notes', '');
	$('send').textContent = db ? 'Sent' : 'Kept for the copy';
	void save();
});
$('copy').addEventListener('click', async () => {
	const text = JSON.stringify(result);
	try {
		await navigator.clipboard.writeText(text);
		$('copy').textContent = 'Copied';
	} catch {
		notes.value = text;
		notes.select();
		$('copy').textContent = 'Copy it from the box above';
	}
});

function showRuns(docs: Snapshot[]): void {
	const rows = docs
		.map((d) => d.data() ?? {})
		.sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
		.slice(0, 8)
		.map((r) => {
			const li = document.createElement('li');
			const s = (r.stages ?? {}) as Record<string, Summary>;
			const title = document.createElement('b');
			title.textContent = String(r.name ?? 'Unnamed');
			const speeds =
				s.rideDay && s.rideNight
					? `${Math.round(s.rideDay.fps)} by day, ${Math.round(s.rideNight.fps)} by night`
					: `stopped while ${String(r.state)}`;
			li.append(title, ` ${speeds}`);
			return li;
		});
	$('runs').replaceChildren(...rows);
	$('tested').hidden = rows.length === 0;
}

void (async () => {
	db = ((await window.claude?.use('db').catch(() => null)) ?? null) as Db | null;
	$('storage').textContent = db
		? 'Results save by themselves.'
		: 'Results can’t save here. Sign in to Claude and reopen this page, or copy them at the end.';
	if (!db) return;
	void save();
	db.collection('runs').onSnapshot(
		(s) => showRuns(s.docs),
		() => {}
	);
})();
