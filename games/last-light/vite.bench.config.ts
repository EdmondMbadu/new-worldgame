// Development-only: builds qa/bench.html as a self-contained folder for measuring on real devices.
import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config';
import { fileURLToPath } from 'node:url';
export default mergeConfig({ ...base, plugins: [] }, defineConfig({ base: './', build: { outDir: process.env.BENCH_OUT || '/tmp/last-light-bench', emptyOutDir: true, rollupOptions: { input: fileURLToPath(new URL('./qa/bench.html', import.meta.url)) } } }));
