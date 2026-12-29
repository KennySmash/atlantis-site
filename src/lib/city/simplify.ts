/**
 * A lighter version of a small model for far away: points slide along an edge into a neighbour, the shortest and
 * flattest edges first. Points on a seam or an outline stay, so a painted texture keeps its place. Only the index
 * changes: both versions can share their points.
 */
export function simplify(
	index: ArrayLike<number>,
	position: ArrayLike<number>,
	uv: ArrayLike<number>,
	share: number
): number[] {
	const faces: ([number, number, number] | null)[] = [];
	for (let k = 0; k < index.length; k += 3) faces.push([index[k], index[k + 1], index[k + 2]]);
	const goal = Math.ceil(faces.length * share);
	const around = new Map<number, Set<number>>();
	const edges = new Map<string, number>();
	const name = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);
	faces.forEach((f, n) => {
		f!.forEach((v, i) => {
			if (!around.has(v)) around.set(v, new Set());
			around.get(v)!.add(n);
			const key = name(v, f![(i + 1) % 3]);
			edges.set(key, (edges.get(key) ?? 0) + 1);
		});
	});
	// An edge with a face on one side only is a seam or an outline; one with three or more is a fold.
	const fixed = new Set<number>();
	for (const [key, count] of edges) if (count !== 2) for (const v of key.split(',')) fixed.add(+v);

	/** What it costs to slide `from` into `to`; Infinity where it would turn a face over. */
	const cost = (from: number, to: number): number => {
		const at = (v: number, k: number): number => position[v * 3 + k];
		let bent = 0;
		for (const n of around.get(from)!) {
			const [a, b, c] = faces[n]!;
			if (a === to || b === to || c === to) continue;
			// The two corners that stay, in order after `from`.
			const [p, q] = a === from ? [b, c] : b === from ? [c, a] : [a, b];
			const [ex, ey, ez] = [at(q, 0) - at(p, 0), at(q, 1) - at(p, 1), at(q, 2) - at(p, 2)];
			const [ux, uy, uz] = [at(from, 0) - at(p, 0), at(from, 1) - at(p, 1), at(from, 2) - at(p, 2)];
			const [vx, vy, vz] = [at(to, 0) - at(p, 0), at(to, 1) - at(p, 1), at(to, 2) - at(p, 2)];
			const [nx, ny, nz] = [ey * uz - ez * uy, ez * ux - ex * uz, ex * uy - ey * ux];
			const [mx, my, mz] = [ey * vz - ez * vy, ez * vx - ex * vz, ex * vy - ey * vx];
			const size = Math.sqrt((nx * nx + ny * ny + nz * nz) * (mx * mx + my * my + mz * mz));
			const same = size > 0 ? (nx * mx + ny * my + nz * mz) / size : 0;
			if (same < 0.5) return Infinity;
			const [s, t] = [uv[q * 2] - uv[p * 2], uv[q * 2 + 1] - uv[p * 2 + 1]];
			const side = (v: number): number =>
				s * (uv[v * 2 + 1] - uv[p * 2 + 1]) - t * (uv[v * 2] - uv[p * 2]);
			if (side(from) * side(to) <= 0) return Infinity;
			bent = Math.max(bent, 1 - same);
		}
		const length = Math.hypot(
			at(to, 0) - at(from, 0),
			at(to, 1) - at(from, 1),
			at(to, 2) - at(from, 2)
		);
		return length * (0.05 + bent);
	};
	/** Each free point's cheapest slide, until something near it changes. */
	const known = new Map<number, [cost: number, from: number, to: number]>();
	let left = faces.length;
	while (left > goal) {
		// Rounds of the cheapest slides that don't touch each other.
		const slides: [number, number, number][] = [];
		for (const [v, near] of around) {
			if (fixed.has(v)) continue;
			let best = known.get(v);
			if (!best) {
				best = [Infinity, v, v];
				for (const n of near)
					for (const to of faces[n]!) {
						if (to === v) continue;
						const c = cost(v, to);
						if (c < best[0]) best = [c, v, to];
					}
				known.set(v, best);
			}
			if (best[0] < Infinity) slides.push(best);
		}
		if (!slides.length) break;
		slides.sort((a, b) => a[0] - b[0]);
		const busy = new Set<number>();
		for (const [, from, to] of slides.slice(0, Math.max(8, slides.length >> 2))) {
			if (left <= goal) break;
			const near = [...around.get(from)!];
			const ring = near.flatMap((n) => faces[n]!);
			if (ring.some((v) => busy.has(v))) continue;
			for (const v of ring) {
				busy.add(v);
				known.delete(v);
			}
			for (const n of near) {
				const f = faces[n]!;
				if (f.includes(to)) {
					for (const v of f) around.get(v)!.delete(n);
					faces[n] = null;
					left--;
				} else {
					f[f.indexOf(from)] = to;
					around.get(to)!.add(n);
				}
			}
			around.delete(from);
		}
	}
	return faces.flatMap((f) => f ?? []);
}
