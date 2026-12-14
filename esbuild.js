// Builds two independent bundles:
//   dist/extension.js       – Extension Host (Node, CommonJS, `vscode` provided at runtime)
//   dist/webview/main.js    – Webview (browser IIFE, all deps bundled locally, no CDN)
//   dist/webview/main.css   – Webview styles, emitted from CSS imported by main.ts
const esbuild = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

/** @type {import('esbuild').Plugin} */
const logPlugin = {
  name: 'log',
  setup(build) {
    build.onEnd((result) => {
      for (const { text, location } of result.errors) {
        console.error(`✘ [ERROR] ${text}`);
        if (location) console.error(`    ${location.file}:${location.line}:${location.column}`);
      }
      console.log(`[build] ${build.initialOptions.outfile} – ${result.errors.length} error(s)`);
    });
  },
};

/** @type {import('esbuild').BuildOptions} */
const shared = {
  bundle: true,
  minify: production,
  sourcemap: !production,
  logLevel: 'silent',
  plugins: [logPlugin],
};

/** @type {import('esbuild').BuildOptions} */
const extensionConfig = {
  ...shared,
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode'],
};

/** @type {import('esbuild').BuildOptions} */
const webviewConfig = {
  ...shared,
  entryPoints: ['webview/src/main.ts'],
  outfile: 'dist/webview/main.js',
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  loader: { '.css': 'css' },
};

async function main() {
  // Start from a clean dist so production builds never ship stale dev sourcemaps.
  if (!watch) fs.rmSync(path.join(__dirname, 'dist'), { recursive: true, force: true });
  if (watch) {
    const contexts = await Promise.all([esbuild.context(extensionConfig), esbuild.context(webviewConfig)]);
    await Promise.all(contexts.map((ctx) => ctx.watch()));
    console.log('[watch] watching for changes…');
    return;
  }
  await Promise.all([esbuild.build(extensionConfig), esbuild.build(webviewConfig)]);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
