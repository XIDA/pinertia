// Two versions of the engine side by side: the source of an older one, both measured in turns, and a table with the chance of each number.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { scenes } from './scenes.ts'

export const ROOT = join(import.meta.dirname, '..')
export type Result = Readonly<Record<string, number>>
export type Column = readonly [key: string, title: string, digits: number]

/** The folder of a version, seen from ROOT. Git ignores it. Without a commit, there is none. */
export function unpack(commit: string): string | null {
  if (!commit) return null
  const git = (...words: readonly string[]): Buffer => execFileSync('git', words, { cwd: ROOT, maxBuffer: 1e8 })
  const folder = `bench/versions/${git('rev-parse', '--short', commit).toString().trim()}`
  if (!existsSync(join(ROOT, folder))) {
    // Under its own name only when it is complete, because another run may wait for it.
    const part = join(ROOT, `${folder}-${process.pid}`)
    mkdirSync(part, { recursive: true })
    execFileSync('tar', ['-xf', '-'], { cwd: part, input: git('archive', commit, 'src') })
    if (!existsSync(join(ROOT, folder))) renameSync(part, join(ROOT, folder))
  }
  return folder
}

/** A copy of the source as it is now, so that work can go on while it is measured. It is gone at the end. */
function copyOfNow(): string {
  const folder = `bench/versions/now-${process.pid}`
  cpSync(join(ROOT, 'src'), join(ROOT, folder, 'src'), { recursive: true })
  process.on('exit', () => rmSync(join(ROOT, folder), { recursive: true, force: true }))
  return folder
}
const NOW = copyOfNow()

export function namesOf(chosen: string, normal = Object.keys(scenes)): readonly string[] {
  const names = chosen ? chosen.split(',') : normal
  for (const name of names) if (!scenes[name]) throw new Error(`There is no scene "${name}". Use: ${Object.keys(scenes).join(', ')}`)
  return names
}

const middle = (list: readonly number[]): number => {
  const sorted = list.toSorted((a, b) => a - b)
  return (sorted[(sorted.length - 1) >> 1]! + sorted[sorted.length >> 1]!) / 2
}
const line = (cells: readonly string[]): void => console.log(cells.map((cell, i) => (i ? cell.padStart(14) : cell.padEnd(16))).join(''))
export const head = (first: string, columns: readonly Column[]): void => line([first, ...columns.map(([, title]) => title)])

/** One scene: this version alone, or in turns with the old one (A B B A), so that a computer that gets slower is no advantage. */
export async function compare(
  name: string,
  old: string | null,
  rounds: number,
  columns: readonly Column[],
  measure: (folder: string) => Result | Promise<Result>,
): Promise<void> {
  const before: Result[] = []
  const after: Result[] = []
  for (let round = 0; round < rounds; round++) {
    if (old) before.push(await measure(old))
    after.push(await measure(NOW))
    if (!old) continue
    after.push(await measure(NOW))
    before.push(await measure(old))
  }
  const of = (results: readonly Result[], key: string): number[] => results.map((result) => result[key]!)
  const show = (title: string, results: readonly Result[]): void =>
    line([title, ...columns.map(([key, , digits]) => middle(of(results, key)).toFixed(digits))])
  if (!old) return show(name, after)
  show(name, before)
  show('  now', after)
  // How far a measurement is from the middle one of its version, on average.
  const chanceOf = (key: string): number => {
    const away = [before, after].flatMap((results) => of(results, key).map((one) => Math.abs(one / middle(of(results, key)) - 1)))
    return away.reduce((sum, one) => sum + one, 0) / away.length
  }
  const change = (key: string): number => middle(of(after, key)) / middle(of(before, key)) - 1
  line(['  change', ...columns.map(([key]) => `${(100 * change(key)).toFixed(0)}% ±${(100 * chanceOf(key)).toFixed(0)}`)])
  if (new Set([...before, ...after].map(({ bits }) => bits)).size > 1) {
    console.log(`  ${name}: the two versions play ANOTHER GAME`)
    process.exitCode = 1
  }
}
