// The size of what a game loads. Every byte is a wait on a slow phone.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { loadedBy } from './files.ts'

/** Bytes after gzip, of all files together, as they are published. A bundler that shortens the names makes it about a quarter smaller. */
const MOST_BYTES = 72_300

test(`all files of the main entry are smaller than ${MOST_BYTES} bytes`, () => {
  const files = [...loadedBy('dist/index.js').values()]
  assert.ok(!files.some(({ name }) => name.includes('testing')), 'the help for tests is not in the main entry')
  const size = gzipSync(files.map(({ text }) => text).join('\n')).length
  assert.ok(size > 1000, 'the files were found')
  assert.ok(
    size <= MOST_BYTES,
    `It has ${size} bytes.\nFix: make it smaller. Only raise the number for something that games need.`,
  )
})
