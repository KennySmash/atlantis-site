import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { defineConfig, type Plugin } from 'vite';

const dir = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(dir, '../..');
const out = path.join(dir, 'dist');

/** The site serves the city from /city/; a page hosted elsewhere needs it beside itself. */
function besideThePage(): Plugin {
	return {
		name: 'city-beside-the-page',
		enforce: 'pre',
		transform(code, id) {
			if (id.includes('/src/lib/city/')) return code.replaceAll("'/city/", "'./city/");
		},
		async closeBundle() {
			const from = path.join(repo, 'static/city');
			const to = path.join(out, 'city');
			await mkdir(to, { recursive: true });
			const packages = await readFile(path.join(from, 'hero_packages.json'), 'utf8');
			await writeFile(
				path.join(to, 'hero_packages.json'),
				packages.replaceAll('"/city/', '"./city/')
			);
			const urls = [...packages.matchAll(/"\/city\/([^"]+)"/g)].map((m) => m[1]);
			const others = [
				'hero_props.json',
				'robot_meta.json',
				'moon.webp',
				'still-avenue.webp',
				'still-avenue-tall.webp'
			];
			for (const f of [...urls, ...others]) await cp(path.join(from, f), path.join(to, f));
		}
	};
}

export default defineConfig({
	root: dir,
	base: './',
	publicDir: false,
	plugins: [besideThePage()],
	resolve: { alias: { three: path.join(repo, 'node_modules/three') } },
	build: {
		outDir: out,
		emptyOutDir: true,
		minify: false,
		modulePreload: false,
		chunkSizeWarningLimit: 3000,
		rollupOptions: { output: { entryFileNames: 'main.js', assetFileNames: '[name][extname]' } }
	}
});
