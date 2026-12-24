// The size of what a game loads. Every byte is a wait on a slow phone.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { importsOf, ROOT } from './files.ts'

/** Bytes after gzip, of all files without comments. A bundler that shortens the names makes it about a quarter smaller. */
const MOST_BYTES = 67_000

test(`all files of the main entry are smaller than ${MOST_BYTES} bytes`, () => {
  const texts = new Map<string, string>()
  const load = (name: string): void => {
    if (texts.has(name)) return
    const text = readFileSync(join(ROOT, name), 'utf8')
    texts.set(name, text)
    importsOf({ name, text }).forEach(load)
  }
  load('dist/index.js')
  assert.ok(![...texts.keys()].some((name) => name.includes('testing')), 'the help for tests is not in the main entry')
  const code = [...texts.values()].join('\n').replace(/\/\*[^]*?\*\/|^\s*\/\/.*$/gm, '')
  const size = gzipSync(code.replace(/^\s+/gm, '')).length
  assert.ok(size > 1000, 'the files were found')
  assert.ok(
    size <= MOST_BYTES,
    `It has ${size} bytes.\nFix: make it smaller. Only raise the number for something that games need.`,
  )
})
