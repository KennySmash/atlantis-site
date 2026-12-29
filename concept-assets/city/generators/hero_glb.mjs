// Post-process export_hero.py's raw glb for the web: dedup, GPU instancing, weld, prune, quantize, meshopt.
// Writes one glb per package (hero-well.glb, hero-avenue.glb, ...) and hero_packages.json, the list the page loads them by
// (src/lib/city/packages.ts), copies hero_props.json beside them and prints sizes, triangles and the draw-call estimate.
//   node hero_glb.mjs [in=build/hero/hero_raw.glb] [outDir=../../../static/city]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO, PropertyType } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { cloneDocument, compactPrimitive, dedup, instance, joinPrimitives, weld, prune, quantize, meshopt } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_IN = path.join(HERE, "build", "hero", "hero_raw.glb");
const DEFAULT_OUT = path.join(HERE, "..", "..", "..", "static", "city");
export const LIST = "hero_packages.json";
const PROPS = "hero_props.json";
const INSTANCE_MIN = 5; // meshes used by at least this many nodes become one EXT_mesh_gpu_instancing node
const MESHOPT_LEVEL = "medium";
const POSITION_BITS = 16; // a joined tile is 430 m across: 14 bits would move its railings by up to 1.3 cm, 16 by 0.3
// Materials are left out of dedup: NIGHT_* twins and HERO_* materials are found by name on the page, and
// two NIGHT_ materials with the same colour (Lantern cyan, well ring) must stay distinct for night_nodes.
const DEDUP_TYPES = [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.TEXTURE];
const TREE_CARDS = "HERO_TreeCards"; // the far trees' cards: cut out, not blended
const INSTANCING = "EXT_mesh_gpu_instancing";

// instance() refuses any document with animations. The only animation is HeroCamera's, on a node with no
// mesh, so lift the animations out, instance, and put them back exactly as they were.
function instanceStatic(min) {
	const inner = instance({ min });
	return async (doc, ctx) => {
		const saved = doc.getRoot().listAnimations().map((a) => ({
			name: a.getName(), extras: a.getExtras(),
			channels: a.listChannels().map((c) => {
				const s = c.getSampler();
				if (c.getTargetNode()?.getMesh()) throw new Error(`animated mesh node ${c.getTargetNode().getName()}`);
				return { node: c.getTargetNode(), path: c.getTargetPath(), input: s.getInput(), output: s.getOutput(), interp: s.getInterpolation() };
			}),
		}));
		for (const a of doc.getRoot().listAnimations()) a.dispose();
		await inner(doc, ctx);
		for (const { name, extras, channels } of saved) {
			const anim = doc.createAnimation(name).setExtras(extras);
			for (const { node, path: target, input, output, interp } of channels) {
				const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation(interp);
				anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(target).setSampler(sampler));
			}
		}
	};
}

// export_hero.py joins each tile's surfaces by roughness and metalness (HERO_PAL_R80_M0, ...), one draw call each. Join
// those of a tile into one HERO_PAL mesh and keep the pair per vertex in _RM; src/lib/city/palette.ts reads it.
const PALETTE = /^(HERO_.+?)_HERO_PAL_R(\d+)_M(\d+)$/;
export function joinPalettes(doc) {
	const tiles = new Map();
	for (const node of doc.getRoot().listNodes()) {
		const [, tile, rough, metal] = PALETTE.exec(node.getName()) ?? [];
		const prims = node.getMesh()?.listPrimitives() ?? [];
		if (!tile || prims.length !== 1) continue;
		if (!node.getMatrix().every((x, i) => x === (i % 5 ? 0 : 1))) throw new Error(`${node.getName()}: moved`);
		if (!tiles.has(tile)) tiles.set(tile, []);
		tiles.get(tile).push({ node, prim: prims[0], rm: [rough, metal].map((v) => Math.round((v / 100) * 255)) });
	}
	if (!tiles.size) return;
	const buffer = doc.getRoot().listBuffers()[0];
	const material = doc.createMaterial("HERO_PAL").setRoughnessFactor(1).setMetallicFactor(1);
	for (const [tile, parts] of tiles) {
		for (const { prim, rm } of parts) {
			const n = prim.getAttribute("POSITION").getCount(), data = new Uint8Array(n * 4);
			for (let i = 0; i < n; i++) data.set(rm, i * 4);
			prim.setAttribute("_RM", doc.createAccessor().setType("VEC4").setArray(data).setNormalized(true).setBuffer(buffer));
			prim.setMaterial(material);
		}
		const [{ node }] = parts;
		const joined = parts.length > 1 ? joinPrimitives(parts.map((p) => p.prim)) : parts[0].prim;
		for (const p of parts.slice(1)) p.node.dispose();
		const name = `${tile}_HERO_PAL`;
		node.setName(name).setMesh(doc.createMesh(name).addPrimitive(joined));
	}
}

// The package of each node, by name; what matches nothing (lamps, bulb strings, banners, trees) stands on the avenue.
const PACKAGE_OF = [
	["well", /^(HeroCamera|Text|WELL_|HERO_well_)/],
	["core", /^(HERO_lantern_|LANTERN_|HERO_mid_)/],
	["skyline", /^HERO_(far|sky)_/],
	["traffic", /^HERO_tram_/],
	["avenue", /^/],
];
export const PACKAGES = PACKAGE_OF.map(([name]) => name);
/** The files the page already has for its people, listed so that progress counts them. */
const PEOPLE_FILES = ["robot.glb"];

// The opening looks down at the well, so everything within WELL_RADIUS (m) of its axis comes with it: cut it out of the
// near tiles. A triangle goes by its middle.
const WELL_NODE = "WELL_garden_tiles", WELL_RADIUS = 27;
export function cutWell(doc) {
	const root = doc.getRoot(), nodes = root.listNodes();
	const at = nodes.find((n) => n.getName() === WELL_NODE);
	if (!at) throw new Error(`no ${WELL_NODE}`);
	const pos = at.getMesh().listPrimitives()[0].getAttribute("POSITION"), lo = pos.getMin([]), hi = pos.getMax([]);
	const [cx, cz] = [0, 2].map((k) => (lo[k] + hi[k]) / 2);
	const scene = root.listScenes()[0], buffer = root.listBuffers()[0];
	for (const node of nodes) {
		if (!/^HERO_near_/.test(node.getName())) continue;
		for (const prim of node.getMesh().listPrimitives()) {
			const p = prim.getAttribute("POSITION").getArray(), index = prim.getIndices().getArray();
			const near = [], far = [];
			for (let i = 0; i < index.length; i += 3) {
				const t = [index[i], index[i + 1], index[i + 2]];
				const [x, z] = [0, 2].map((k) => (p[t[0] * 3 + k] + p[t[1] * 3 + k] + p[t[2] * 3 + k]) / 3);
				(Math.hypot(x - cx, z - cz) < WELL_RADIUS ? near : far).push(...t);
			}
			if (!near.length) continue;
			const indices = (list) => doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(list)).setBuffer(buffer);
			const name = node.getName().replace("HERO_near_", "HERO_well_");
			const part = prim.clone().setIndices(indices(near));
			scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(part)));
			if (far.length) prim.setIndices(indices(far));
			else node.dispose();
		}
	}
}

// Drop what the other packages hold. Meshes keep their own vertices only: compactPrimitive runs in prune().
function keepPackage(doc, name) {
	for (const node of doc.getRoot().listNodes()) {
		const of = PACKAGE_OF.find(([, test]) => test.test(node.getName()))[0];
		if (of !== name) node.dispose();
	}
	if (name !== "well") for (const a of doc.getRoot().listAnimations()) a.dispose();
}

export function stats(doc) {
	let triangles = 0, draws = 0;
	for (const n of doc.getRoot().listNodes()) {
		const mesh = n.getMesh();
		if (!mesh) continue;
		const batch = n.getExtension(INSTANCING);
		const count = batch ? batch.getAttribute("TRANSLATION").getCount() : 1;
		for (const p of mesh.listPrimitives()) {
			triangles += ((p.getIndices() || p.getAttribute("POSITION")).getCount() / 3) * count;
			draws += 1; // an instanced node draws each primitive once
		}
	}
	return { triangles, draws };
}

async function main(inPath = DEFAULT_IN, outDir = DEFAULT_OUT) {
	await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
	const io = new NodeIO()
		.registerExtensions(ALL_EXTENSIONS)
		.registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
	const whole = await io.read(inPath);
	for (const m of whole.getRoot().listMaterials())
		if (m.getName() === TREE_CARDS) m.setAlphaMode("MASK").setAlphaCutoff(0.4);
	await whole.transform(weld(), joinPalettes, cutWell);
	fs.mkdirSync(outDir, { recursive: true });

	const mb = (b) => (b / 1024 / 1024).toFixed(2);
	const files = {}, sum = { triangles: 0, draws: 0, bytes: 0 };
	for (const name of PACKAGES) {
		const doc = cloneDocument(whole);
		keepPackage(doc, name);
		await doc.transform(
			prune(),
			(d) => d.getRoot().listMeshes().forEach((m) => m.listPrimitives().forEach((p) => compactPrimitive(p))),
			dedup({ propertyTypes: DEDUP_TYPES }),
			instanceStatic(INSTANCE_MIN),
			prune(),
			quantize({ quantizePosition: POSITION_BITS, quantizeTexcoord: 14 }),
			meshopt({ encoder: MeshoptEncoder, level: MESHOPT_LEVEL, quantizePosition: POSITION_BITS, quantizeTexcoord: 14 }),
		);
		const file = `hero-${name}.glb`, out = path.join(outDir, file);
		await io.write(out, doc);
		const { triangles, draws } = stats(doc), bytes = fs.statSync(out).size;
		files[name] = [{ url: `/city/${file}`, bytes }];
		sum.triangles += triangles; sum.draws += draws; sum.bytes += bytes;
		console.log(`${file}: ${mb(bytes)} MB, ${triangles} triangles, draw calls ~${draws}`);
	}
	files.people = PEOPLE_FILES.map((f) => ({ url: `/city/${f}`, bytes: fs.statSync(path.join(DEFAULT_OUT, f)).size }));
	fs.writeFileSync(path.join(outDir, LIST), JSON.stringify(files, null, "\t") + "\n");
	fs.copyFileSync(path.join(path.dirname(inPath), PROPS), path.join(outDir, PROPS));

	const people = files.people.reduce((a, f) => a + f.bytes, 0);
	console.log(`city ${mb(sum.bytes)} MB, with people and robots ${mb(sum.bytes + people)} MB`);
	console.log(`triangles ${sum.triangles}, draw calls ~${sum.draws}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]))
	await main(...process.argv.slice(2).map((p) => path.resolve(p)));
