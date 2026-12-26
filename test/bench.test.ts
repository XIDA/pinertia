// The page of `npm run bench:browser` loads the scenes and the helpers of the tests, so nothing of Node may be in them.
import assert from 'node:assert/strict'
import { readFileSync, rmSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { join } from 'node:path'
import { test } from 'node:test'
import { copyThatCounts } from '../bench/hard.ts'
import { importsOf, ROOT } from './files.ts'

test('all that the page of the bench loads can run in a browser', () => {
  const loaded = new Set(['bench/page.ts'])
  for (const name of loaded)
    // Imports of types are gone here, as in the page.
    for (const from of importsOf({ name, text: stripTypeScriptTypes(readFileSync(join(ROOT, name), 'utf8')) })) {
      assert.ok(from.endsWith('.ts'), `${name} loads ${from}, which a browser does not have.`)
      loaded.add(from)
    }
  assert.ok(loaded.has('test/support.ts') && loaded.has('bench/scenes.ts'), 'the files were found')
})

test('the bench finds each place in the engine where it counts the work', () => {
  const folder = join(ROOT, 'bench/versions', `test-${process.pid}`)
  try {
    copyThatCounts(join(ROOT, 'src'), folder)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
