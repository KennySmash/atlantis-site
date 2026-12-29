import { walkFor, type Doing } from '../../src/lib/city/atlanteans.ts';
import { TEXTURE_SIZE } from '../../src/lib/city/atlanteanPaint.ts';
import { createStage, type View } from './stage.ts';

type Pick = { verdict: string; note: string };
type Snapshot = { id: string; exists: boolean; data(): Partial<Pick> | undefined };
type Db = {
	collection(path: string): { get(): Promise<{ docs: Snapshot[] }> };
	doc(path: string): { set(value: object): Promise<void> };
};
type ClaudeWindow = Window & {
	claude?: { use(name: 'db'): Promise<Db | null> };
	peopleLab?: ReturnType<typeof createStage>;
};
const page = window as unknown as ClaudeWindow;
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const OVERALL = 'overall';
const SAVE_AFTER_MS = 700;

// ---- the picks: kept in the page's database, one document a person
const picks: Record<string, Pick> = {};
const touched = new Set<string>();
const waiting = new Map<string, ReturnType<typeof setTimeout>>();
const writing = new Map<string, Promise<void>>();
let db: Db | null = null;
const pickOf = (id: string): Pick => (picks[id] ??= { verdict: '', note: '' });

function say(text: string, copy = false): void {
	$('saved').textContent = text;
	if (copy) $('copy').hidden = false;
}

function save(id: string): void {
	touched.add(id);
	if (!db) return;
	say('Saving…');
	clearTimeout(waiting.get(id));
	waiting.set(
		id,
		setTimeout(() => {
			waiting.delete(id);
			// One write at a time for each person.
			const next = (writing.get(id) ?? Promise.resolve())
				.then(() => db!.doc(`picks-2/${id}`).set({ ...pickOf(id), at: new Date().toISOString() }))
				.then(() => {
					if (!waiting.size) say('Saved');
				})
				.catch(() => say("That didn't save. Copy your picks and paste them in the chat.", true));
			writing.set(id, next);
		}, SAVE_AFTER_MS)
	);
}

async function loadPicks(): Promise<void> {
	const opened = (await page.claude?.use('db')) ?? null;
	if (!opened)
		return say("Picks can't be saved in this view. Copy them and paste them in the chat.", true);
	const { docs } = await opened.collection('picks-2').get();
	for (const doc of docs) {
		const data = doc.data();
		// Whatever was typed while this loaded stays.
		if (data && !touched.has(doc.id))
			picks[doc.id] = { verdict: String(data.verdict ?? ''), note: String(data.note ?? '') };
	}
	db = opened;
	say(docs.length ? 'Your picks are loaded' : 'Picks save as you make them');
	touched.forEach(save);
	show();
}

// ---- the stage
let stage: ReturnType<typeof createStage> | undefined;
const view = $('view');
try {
	stage = createStage(view.querySelector('canvas')!);
} catch {
	$('fail').hidden = false;
	$('hint').hidden = true;
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
/** The chosen person's texture, as painted. */
let sheet = -1;
function paintSheet(chosen: number): void {
	if (!stage || sheet === chosen) return;
	sheet = chosen;
	const canvas = $<HTMLCanvasElement>('sheet');
	const { paint } = stage.cast[chosen].figure;
	canvas
		.getContext('2d')!
		.putImageData(new ImageData(new Uint8ClampedArray(paint), TEXTURE_SIZE, TEXTURE_SIZE), 0, 0);
}

function show(): void {
	if (!stage) return;
	const { settings, cast } = stage;
	for (const group of document.querySelectorAll<HTMLElement>('[data-set]')) {
		const now = settings[group.dataset.set as 'view' | 'doing' | 'night'];
		for (const b of group.querySelectorAll('button'))
			b.setAttribute('aria-pressed', String(b.value === (now === true ? '1' : now || '')));
	}
	$('far').setAttribute('aria-pressed', String(settings.far));
	$('spin').setAttribute('aria-pressed', String(settings.spin));
	$('pause').setAttribute('aria-pressed', String(!settings.moving));
	$('deal').hidden = settings.view !== 'crowd';
	const tries =
		settings.view !== 'crowd' && (settings.doing === 'walk' || settings.doing === 'talk');
	$('way').hidden = $('own').hidden = !tries;
	$('way').textContent = settings.doing === 'walk' ? 'Try another walk' : 'Try other gestures';
	$('own').setAttribute('aria-pressed', String(!settings.way));
	const { figure: one, seed } = cast[settings.chosen];
	$('hint').textContent =
		tries && settings.view === 'study' && settings.doing === 'walk'
			? `Walk: ${walkFor(one, seed, { way: settings.way }).name}`
			: settings.view === 'bodies'
				? 'The four bodies everyone shares, before any paint'
				: settings.view === 'crowd'
					? '24 people: four bodies, 24 textures'
					: settings.far
						? 'About the size of the nearest people in the city'
						: 'Drag to look round, click someone to pick them';
	$('list')
		.querySelectorAll('button')
		.forEach((b, i) => {
			b.setAttribute('aria-pressed', String(i === settings.chosen));
			const verdict = picks[cast[i].figure.look.id]?.verdict ?? '';
			b.querySelector('.mark')!.textContent =
				verdict && verdict[0].toUpperCase() + verdict.slice(1);
		});
	const { look: person, geometry, height } = cast[settings.chosen].figure;
	$('who').textContent = person.name;
	$('about').textContent = person.about;
	$('facts').textContent = `${height.toFixed(2)} m tall, the ${person.body} body`;
	paintSheet(settings.chosen);
	$('tris').textContent = `${(geometry.index!.count / 3).toLocaleString('en-GB')} triangles`;
	const pick = pickOf(person.id);
	for (const b of $('verdict').querySelectorAll('button'))
		b.setAttribute('aria-pressed', String(b.value === pick.verdict));
	const fill = (id: string, text: string): void => {
		const box = $<HTMLTextAreaElement>(id);
		if (box.value !== text) box.value = text;
	};
	fill('note', pick.note);
	fill('overall', pickOf(OVERALL).note);
}

if (stage) {
	const lab = stage;
	page.peopleLab = lab;
	const chosen = (): string => lab.cast[lab.settings.chosen].figure.look.id;
	const set = (change: Parameters<typeof lab.set>[0]): void => {
		lab.set(change);
		show();
	};

	lab.cast.forEach(({ figure }, i) => {
		const { name, coat, apron, top, skirt, legs, tide } = figure.look;
		const b = document.createElement('button');
		const swatch = document.createElement('span');
		swatch.className = 'sw';
		for (const c of [(coat ?? apron ?? top).color, (skirt ?? legs).color, tide]) {
			const bar = document.createElement('i');
			bar.style.background = hex(c);
			swatch.append(bar);
		}
		const label = document.createElement('span');
		label.textContent = name;
		const mark = document.createElement('span');
		mark.className = 'mark';
		b.append(swatch, label, mark);
		b.onclick = () =>
			set({
				chosen: i,
				view:
					lab.settings.view === 'crowd' || lab.settings.view === 'bodies'
						? 'study'
						: lab.settings.view
			});
		$('list').append(b);
	});

	for (const group of document.querySelectorAll<HTMLElement>('[data-set]'))
		group.onclick = (e) => {
			const b = (e.target as Element).closest('button');
			if (!b) return;
			if (group.dataset.set === 'view') set({ view: b.value as View });
			if (group.dataset.set === 'doing') set({ doing: b.value as Doing, way: 0 });
			if (group.dataset.set === 'night') set({ night: b.value === '1' });
		};
	$('far').onclick = () => set({ far: !lab.settings.far });
	$('spin').onclick = () => set({ spin: !lab.settings.spin });
	$('pause').onclick = () => set({ moving: !lab.settings.moving });
	$('way').onclick = () => set({ way: lab.settings.way + 1 });
	$('own').onclick = () => set({ way: 0 });
	$('reframe').onclick = () => {
		lab.reframe();
		set({ far: false, spin: false });
	};
	let dealt = 1;
	$('deal').onclick = () => lab.deal((dealt += 101));

	$('verdict').onclick = (e) => {
		const b = (e.target as Element).closest('button');
		if (!b) return;
		const pick = pickOf(chosen());
		pick.verdict = pick.verdict === b.value ? '' : b.value;
		save(chosen());
		show();
	};
	$<HTMLTextAreaElement>('note').oninput = (e) => {
		pickOf(chosen()).note = (e.target as HTMLTextAreaElement).value;
		save(chosen());
	};
	$<HTMLTextAreaElement>('overall').oninput = (e) => {
		pickOf(OVERALL).note = (e.target as HTMLTextAreaElement).value;
		save(OVERALL);
	};
	$('copy').onclick = async () => {
		const text = Object.entries(picks)
			.filter(([, p]) => p.verdict || p.note)
			.map(([id, p]) => `${id}: ${[p.verdict, p.note].filter(Boolean).join(', ')}`)
			.join('\n');
		try {
			await navigator.clipboard.writeText(text);
			say('Copied');
		} catch {
			say(text || 'No picks yet');
		}
	};

	// Drag, pinch, wheel and keys.
	const fingers = new Map<number, { x: number; y: number }>();
	let moved = 0;
	const zoom = (by: number): void => {
		lab.orbit.zoom = Math.min(2.2, Math.max(0.2, lab.orbit.zoom * by));
	};
	const tilt = (yaw: number, pitch: number): void => {
		lab.orbit.yaw += yaw;
		lab.orbit.pitch = Math.min(1.2, Math.max(-0.08, lab.orbit.pitch + pitch));
	};
	view.onpointerdown = (e) => {
		view.setPointerCapture(e.pointerId);
		fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (fingers.size === 1) moved = 0;
	};
	view.onpointermove = (e) => {
		const was = fingers.get(e.pointerId);
		if (!was) return;
		const spread = (): number => {
			const [a, b] = [...fingers.values()];
			return Math.hypot(a.x - b.x, a.y - b.y) || 1;
		};
		const before = fingers.size === 2 ? spread() : 0;
		fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		moved += Math.abs(e.clientX - was.x) + Math.abs(e.clientY - was.y);
		if (before) zoom(before / spread());
		else tilt((was.x - e.clientX) * 0.007, (e.clientY - was.y) * 0.005);
	};
	view.onpointerup = view.onpointercancel = (e) => {
		fingers.delete(e.pointerId);
		if (
			e.type !== 'pointerup' ||
			moved > 6 ||
			lab.settings.view === 'crowd' ||
			lab.settings.view === 'bodies'
		)
			return;
		const box = view.getBoundingClientRect();
		const hit = lab.at(
			((e.clientX - box.left) / box.width) * 2 - 1,
			1 - ((e.clientY - box.top) / box.height) * 2
		);
		if (hit >= 0) set({ chosen: hit });
	};
	view.addEventListener(
		'wheel',
		(e) => {
			e.preventDefault();
			zoom(Math.exp(e.deltaY * 0.001));
		},
		{ passive: false }
	);
	view.onkeydown = (e) => {
		const turns: Record<string, [number, number]> = {
			ArrowLeft: [-0.12, 0],
			ArrowRight: [0.12, 0],
			ArrowUp: [0, 0.08],
			ArrowDown: [0, -0.08]
		};
		if (turns[e.key]) tilt(...turns[e.key]);
		else if (e.key === '+' || e.key === '=') zoom(0.9);
		else if (e.key === '-') zoom(1.1);
		else return;
		e.preventDefault();
	};

	const fit = (): void => lab.resize(view.clientWidth, view.clientHeight);
	const watch = new ResizeObserver(fit);
	watch.observe(view);
	fit();
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) lab.set({ moving: false });
	let last = performance.now();
	const frame = (now: number): void => {
		lab.draw(Math.min(0.1, (now - last) / 1000));
		last = now;
		requestAnimationFrame(frame);
	};
	requestAnimationFrame(frame);
}
show();
loadPicks().catch(() =>
	say("Couldn't load saved picks. Copy new ones and paste them in the chat.", true)
);
