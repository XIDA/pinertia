// Runs code of the guide against the source, so that a test can play with it.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from './files.ts'

export const guide = readFileSync(join(ROOT, 'docs/guide.md'), 'utf8')

const blocksOf = (text: string): string[] => [...text.matchAll(/^```js\n([^]*?)^```/gm)].map(([, code]) => code!)

/** All code of the part with this title. */
export const partOf = (title: string): string =>
  blocksOf(new RegExp(`^## ${title}\\n([^]*?)^## `, 'm').exec(guide)![1]!).join('\n')

/** The piece of code that has this text in it. */
export const pieceWith = (text: string): string => blocksOf(guide).find((code) => code.includes(text))!

/** All code of the guide: one program. */
export const wholeCode = blocksOf(guide).join('\n')

/** Runs the code, and gives what it names. */
export async function read<T>(code: string, ...names: string[]): Promise<T> {
  const from = (name: string): string => `from '${new URL(`../src/${name}.ts`, import.meta.url).href}'`
  const head = `import { behavior, cos, createWorld, lineOf, PinertiaError, sin, slope, STEPS_PER_SECOND, version } ${from('index')}
import { crowds } ${from('crowds')}
import { debugLines } ${from('debug')}
import { Play } ${from('play')}
import { Stuck, Watch } ${from('testing')}
const console = { log() {} }
`
  const text = head + code.replace(/^import .*\n/gm, '') + `\nexport { ${names.join(', ')} }`
  return (await import(`data:text/javascript,${encodeURIComponent(text)}`)) as T
}
