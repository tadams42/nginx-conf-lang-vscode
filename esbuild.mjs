import * as esbuild from 'esbuild';

const watch = process.argv.includes('--watch');
const minify = process.argv.includes('--minify');

const ctx = await esbuild.context({
  // The end-to-end tests are bundled next to the extension; .vscodeignore keeps them out of the
  // VSIX.
  entryPoints: ['src/extension.ts', 'src/test/extension.e2e.ts'],
  bundle: true,
  outdir: 'dist',
  outbase: 'src',
  external: ['vscode'],
  format: 'cjs',
  platform: 'node',
  sourcemap: !minify,
  minify,
});

if (watch) {
  await ctx.watch();
  console.log('watching...');
} else {
  await ctx.rebuild();
  await ctx.dispose();
}
