// Plays the same scenes in Node, Chromium, Firefox, and WebKit, and names the first step after which one of them says something else.
// node test/same-bits.ts [--save <file>] [browser ...]     plays here, and all must be the same
// node test/same-bits.ts --compare <file> <file> ...       compares what several computers saved
// It stores no numbers in the repository, so a new `behavior` needs no change here.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import type { Played } from './same-scenes.ts'

/** What each program gave for each scene. */
export type Plays = Record<string, Record<string, Played>>

/** Everything in which the others differ from the first program, and each scene that did not come to its end. */
export function differencesIn(plays: Plays): string[] {
  const [[first, right] = ['', {}], ...others] = Object.entries(plays)
  if (Object.keys(right).length === 0 || others.length === 0) return ['There is nothing to compare.']
  const broken = Object.entries(right).flatMap(([scene, { marks, error }]) => {
    if (error !== undefined) return [`${first}: "${scene}" ended with an error: ${error}`]
    return marks.length > 1 ? [] : [`${first}: "${scene}" has no step.`]
  })
  return broken.concat(
    others.flatMap(([program, played]) =>
      [...new Set([...Object.keys(right), ...Object.keys(played)])].flatMap((scene) => {
        const [a, b] = [right[scene], played[scene]]
        if (!a || !b) return [`${a ? program : first} did not play "${scene}".`]
        const longest = a.marks.length > b.marks.length ? a : b
        const step = longest.marks.findIndex((_, i) => a.marks[i] !== b.marks[i])
        if (step < 0 && a.error === b.error) return []
        const when = step < 0 ? 'at its end' : step === 0 ? 'before its first step' : `from step ${step} on`
        return [`${program}: "${scene}" is not as in ${first} ${when}.${b.error ? ` It ended with ${b.error}` : ''}`]
      }),
    ),
  )
}

/** What several computers saved. Two that call themselves the same would hide each other. */
export function together(all: readonly Plays[]): Plays {
  const programs = all.flatMap((plays) => Object.entries(plays))
  const names = programs.map(([program]) => program)
  const twice = names.find((name, i) => names.indexOf(name) !== i)
  if (twice) throw new Error(`Two files have "${twice}".\nFix: give files of different systems, processors, or versions.`)
  return Object.fromEntries(programs)
}

/** What is used of it here. Its own types need all those of a page, which this repository leaves out. */
interface Browser {
  version(): string
  newPage(): Promise<{ evaluate(code: string): Promise<unknown> }>
  close(): Promise<void>
}
type Playwright = Readonly<Record<string, { launch(): Promise<Browser> }>>

/** One text for all of them, so that they differ in nothing but the program that runs it. */
async function codeOfScenes(): Promise<string> {
  // Only here, so that `--compare` needs no installed package.
  const { build } = await import('esbuild')
  const { outputFiles } = await build({
    entryPoints: [join(import.meta.dirname, 'same-scenes.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'scenes',
    target: 'es2022',
    alias: { 'node:util': join(import.meta.dirname, 'plain-equal.ts') },
    define: { 'process.env': '{}' },
  })
  return `(() => { ${outputFiles[0]!.text}; return JSON.stringify(scenes.playAll()) })()`
}

async function playHere(browsers: readonly string[]): Promise<Plays> {
  const code = await codeOfScenes()
  const plays: Plays = {}
  const play = async (program: string, run: () => unknown): Promise<void> => {
    const start = performance.now()
    plays[`${program} (${process.platform} ${process.arch})`] = JSON.parse((await run()) as string)
    console.log(`${program}: ${((performance.now() - start) / 1000).toFixed(0)} s`)
  }
  await play(`Node ${process.versions.node}`, () => (0, eval)(code))
  const playwright = (await import('playwright-core' as string)) as Playwright
  for (const name of browsers) {
    const browser = await playwright[name]!.launch()
    try {
      const page = await browser.newPage()
      await play(`${name} ${browser.version()}`, () => page.evaluate(code))
    } finally {
      await browser.close()
    }
  }
  return plays
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { save: { type: 'string' }, compare: { type: 'boolean' } } }) // prettier-ignore
  const plays: Plays = values.compare
    ? together(positionals.map((file) => JSON.parse(readFileSync(file, 'utf8')) as Plays))
    : await playHere(positionals.length > 0 ? positionals : ['chromium', 'firefox', 'webkit'])
  if (values.save) writeFileSync(values.save, JSON.stringify(plays))
  const differences = differencesIn(plays)
  if (differences.length > 0) {
    console.error(differences.join('\n'))
    console.error('Fix: the engine and the scenes may only use math with one exact result, see test/exact.test.ts. Or an engine of JavaScript has a fault.') // prettier-ignore
    process.exitCode = 1
  } else {
    const scenes = Object.values(Object.values(plays)[0]!)
    const steps = scenes.reduce((sum, { marks }) => sum + marks.length - 1, 0)
    console.log(`${scenes.length} scenes with ${steps} steps are the same in ${Object.keys(plays).join(', ')}.`)
  }
}
