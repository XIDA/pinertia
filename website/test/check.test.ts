// The check of the finished site finds what would be broken for a visitor. Each fault is put into a tiny site here.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

const GOOD = {
  // The documents of the repository link to these tables, and to the pages of the API and the examples.
  'index.html': '<a href="/pinertia/start/#here">Start</a><p id="shot"></p><p id="wall"></p><p id="tape"></p><p id="loop"></p>',
  'start/index.html': '<h2 id="here">Here</h2>',
  'api/index.html': '',
  'examples/index.html': '',
  'examples/one.html':
    '<script type="importmap">{ "imports": { "engine": "../dist/engine.js" } }</script><script type="module">import { a } from \'engine\'\nimport { b } from \'./help.js\'</script>',
  'examples/help.js': 'export const b = 1',
  'dist/engine.js': 'export const a = 1',
}

/** What the check says about a site with these files. */
function faultsOf(files: Readonly<Record<string, string>>): string {
  const folder = mkdtempSync(join(tmpdir(), 'pinertia-check-'))
  try {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(join(folder, dirname(name)), { recursive: true })
      writeFileSync(join(folder, name), text)
    }
    return spawnSync(process.execPath, [join(import.meta.dirname, '../build/check.ts'), folder], { encoding: 'utf8' }).stderr
  } finally {
    rmSync(folder, { recursive: true })
  }
}

test('a site without a fault', () => assert.equal(faultsOf(GOOD), ''))

for (const [what, change, says] of [
  ['a page that is not there', { 'index.html': '<a href="/pinertia/begin/">' }, /index\.html: \/pinertia\/begin\/ leads nowhere/],
  ['a place that is not there', { 'index.html': '<a href="/pinertia/start/#there">' }, /has no such place/],
  ['two places with the same name', { 'start/index.html': '<h2 id="here">Here</h2><h2 id="here">Here</h2>' }, /two things are called here/],
  ['something from another server', { 'index.html': '<img src="https://example.com/a.png">' }, /is loaded from another server/],
  ['another size of a picture from another server', { 'index.html': '<img src="/pinertia/examples/help.js" srcset="/pinertia/examples/help.js 1x, https://example.com/b.png 2x">' }, /b\.png is loaded from another server/],
  ['a file of this commit that is not there', { 'index.html': '<a target="_blank" href="https://github.com/XIDA/pinertia/blob/0123456789abcdef0123456789abcdef01234567/website/none.ts#L1">' }, /none\.ts.* is no file of the repository/],
  ['a link that takes the site away', { 'index.html': '<a href="https://example.com/">' }, /leaves the site, but not in a new tab/],
  ['a shared link that does not say of what it is', { 'start/index.html': '<meta property="og:title" content="First steps"/><h2 id="here">Here</h2>' }, /start\/index\.html: a shared link says only "First steps"/],
  ['a module that is not there', { 'examples/one.html': '<script type="module">import \'./other.js\'</script>' }, /the module \.\/other\.js is not there/],
  ['a name that nobody explains', { 'examples/one.html': '<script type="module">import \'engine\'</script>' }, /nobody says where the module engine is/],
  ['the same in a file of its own', { 'examples/help.js': 'import three from \'three\'' }, /examples\/help\.js: nobody says where the module three is/],
] as const)
  test(`the check finds ${what}`, () => assert.match(faultsOf({ ...GOOD, ...change }), says))
