import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Builds the lab into dist/: one page and one script, ready to go up as an artifact (see README.md).
const here = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
	root: here,
	base: './',
	publicDir: false,
	build: {
		outDir: 'dist',
		emptyOutDir: true,
		minify: false,
		chunkSizeWarningLimit: 3000,
		modulePreload: false,
		rollupOptions: { output: { entryFileNames: 'lab.js', assetFileNames: '[name][extname]' } }
	}
});
