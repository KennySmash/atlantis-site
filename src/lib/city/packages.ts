// The city comes in packages (hero_packages.json, written by hero_glb.mjs), nearest first. The page either waits for
// all of them ("preload") or opens on the first and lets the rest fade in ("stream"): the same files either way.

import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** Switch between waiting for the whole city and opening on its first package. */
export const DEFAULT_LOADING: Loading = 'preload';

export type Loading = 'preload' | 'stream';

/** In the order they are brought in: what the opening shows, then outwards, then what moves. */
export const PACKAGES = ['well', 'avenue', 'core', 'skyline', 'people', 'traffic'] as const;
export type PackageName = (typeof PACKAGES)[number];

export type PackageFile = { url: string; bytes: number };
export type Packages = Record<PackageName, PackageFile[]>;

export type Progress = {
	/** Share of the city's bytes that have arrived, 0 to 1. */
	fraction: number;
	/** Packages standing in the scene. */
	ready: PackageName[];
};

/** Fetch and validate hero_packages.json. */
export async function loadPackages(url: string, fetcher: typeof fetch = fetch): Promise<Packages> {
	const res = await fetcher(url);
	if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
	const raw = (await res.json()) as Partial<Packages>;
	for (const name of PACKAGES) {
		const files = raw[name];
		if (!Array.isArray(files) || !files.length) throw new Error(`${url}: no files for "${name}"`);
		for (const f of files)
			if (typeof f.url !== 'string' || !(f.bytes > 0))
				throw new Error(`${url}: bad file in "${name}"`);
	}
	return raw as Packages;
}

export type GlbLoader = { loadAsync(url: string): Promise<GLTF> };

/** Loads glbs and reports the share of `packages`' bytes that have arrived. */
export function createGlbLoader(
	packages: Packages,
	onFraction: (fraction: number) => void,
	fetcher: typeof fetch = fetch
): GlbLoader {
	const gltf = new GLTFLoader();
	gltf.setMeshoptDecoder(MeshoptDecoder);
	const sizes = new Map(PACKAGES.flatMap((n) => packages[n].map((f) => [f.url, f.bytes])));
	const total = [...sizes.values()].reduce((a, b) => a + b, 0);
	const got = new Map<string, number>();
	const report = (url: string, bytes: number): void => {
		const size = sizes.get(url);
		if (size === undefined) return;
		got.set(url, Math.min(bytes, size));
		onFraction([...got.values()].reduce((a, b) => a + b, 0) / total);
	};
	return {
		async loadAsync(url) {
			const buffer = await fetchBytes(url, (bytes) => report(url, bytes), fetcher);
			report(url, Infinity);
			return gltf.parseAsync(buffer, '');
		}
	};
}

/** The body of `url`, telling `onBytes` how much has arrived. */
export async function fetchBytes(
	url: string,
	onBytes: (bytes: number) => void,
	fetcher: typeof fetch = fetch
): Promise<ArrayBuffer> {
	const res = await fetcher(url);
	if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
	if (!res.body) return res.arrayBuffer();
	const chunks: Uint8Array[] = [];
	let bytes = 0;
	const reader = res.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		bytes += value.length;
		onBytes(bytes);
	}
	const out = new Uint8Array(bytes);
	let at = 0;
	for (const c of chunks) {
		out.set(c, at);
		at += c.length;
	}
	return out.buffer;
}
