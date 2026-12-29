// Frame times, gathered and summed up.

export type Summary = {
	fps: number;
	/** Frame times (ms): the middle one, the slowest 5% and 1%, and the worst. */
	p50: number;
	p95: number;
	p99: number;
	worst: number;
	/** Share of frames slower than 36 ms, which is under 28 a second. */
	slow: number;
	frames: number;
	/** Gaps over half a second: a stall or a hidden page. They count in nothing else. */
	gaps: number;
	/** The longest of them (ms). */
	longestGap: number;
	/** Frames in each second. */
	perSecond: number[];
};

export const SLOW_MS = 36;
export const GAP_MS = 500;

const round = (n: number, places = 1): number => Number(n.toFixed(places));

export function summarise(deltas: readonly number[]): Summary {
	const kept = deltas.filter((d) => d <= GAP_MS);
	const sorted = [...kept].sort((a, b) => a - b);
	const at = (q: number): number =>
		sorted.length ? round(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]) : 0;
	const total = kept.reduce((a, b) => a + b, 0);
	const perSecond: number[] = [];
	let time = 0;
	let count = 0;
	for (const d of kept) {
		time += d;
		count++;
		if (time < 1000) continue;
		perSecond.push(round((count * 1000) / time));
		time = count = 0;
	}
	return {
		fps: total ? round((kept.length * 1000) / total) : 0,
		p50: at(0.5),
		p95: at(0.95),
		p99: at(0.99),
		worst: at(1),
		slow: kept.length ? round(kept.filter((d) => d > SLOW_MS).length / kept.length, 3) : 0,
		frames: kept.length,
		gaps: deltas.length - kept.length,
		longestGap: round(Math.max(0, ...deltas.filter((d) => d > GAP_MS)), 0),
		perSecond
	};
}

/** Time every frame for `ms`, calling `each` with how far through it is (0 to 1). */
export function record(ms: number, each?: (share: number) => void): Promise<Summary> {
	return new Promise((resolve) => {
		const deltas: number[] = [];
		let start = 0;
		let last = 0;
		const tick = (now: number): void => {
			if (!start) start = now;
			else deltas.push(now - last);
			last = now;
			const share = Math.min(1, (now - start) / ms);
			each?.(share);
			if (share < 1) requestAnimationFrame(tick);
			else resolve(summarise(deltas));
		};
		requestAnimationFrame(tick);
	});
}
