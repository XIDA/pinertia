// Writes dist/pinertia.min.js, for pages without a bundler: the main entry and `play` in one short module. A page then loads one file in place of many.
import { build } from 'esbuild'
import { version } from '../src/base/version.ts'

await build({
  // Both in one file, so that they share `limits` and `PinertiaError`. `testing` is for tests, and stays outside.
  stdin: { contents: "export * from './index.js'\nexport * from './play.js'", resolveDir: 'dist' },
  bundle: true,
  minify: true,
  format: 'esm',
  // As in tsconfig.build.json. Without it, a shorter but newer syntax comes back.
  target: 'es2020',
  // Without a map: it would be larger than the code. Who looks for a fault loads dist/index.js.
  banner: { js: `/*! Pinertia ${version}, MIT license, https://github.com/XIDA/pinertia */` },
  outfile: 'dist/pinertia.min.js',
})
