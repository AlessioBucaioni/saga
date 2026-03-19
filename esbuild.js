const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

/**
 * @type {import('esbuild').Plugin}
 */
const esbuildProblemMatcherPlugin = {
  name: 'esbuild-problem-matcher',

  setup(build) {
    build.onStart(() => {
      console.log('[watch] build started');
    });
    build.onEnd((result) => {
      result.errors.forEach(({ text, location }) => {
        console.error(`✘ [ERROR] ${text}`);
        console.error(`    ${location.file}:${location.line}:${location.column}:`);
      });
      if (result.errors.length === 0) {
        copyPythonWrapper();
      }
      console.log('[watch] build finished');
    });
  },
};

function copyPythonWrapper() {
  const srcWrapper = path.join(
    __dirname,
    'src',
    'AdapterLayer',
    'python_runner',
    'self_healing_wrapper.py',
  );
  const distDir = path.join(__dirname, 'dist');
  const distWrapper = path.join(distDir, 'self_healing_wrapper.py');

  if (!fs.existsSync(srcWrapper)) {
    console.warn(`[watch] Python wrapper not found at ${srcWrapper}`);
    return;
  }

  fs.mkdirSync(distDir, { recursive: true });
  fs.copyFileSync(srcWrapper, distWrapper);
}

async function main() {
  const ctx = await esbuild.context({
    entryPoints: ['src/extension.ts'],
    bundle: true,
    format: 'cjs',
    minify: production,
    sourcemap: !production,
    sourcesContent: false,
    platform: 'node',
    outfile: 'dist/extension.js',
    external: ['vscode'],
    logLevel: 'silent',
    plugins: [
      /* add to the end of plugins array */
      esbuildProblemMatcherPlugin,
    ],
  });
  if (watch) {
    await ctx.watch();
  } else {
    await ctx.rebuild();
    await ctx.dispose();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
