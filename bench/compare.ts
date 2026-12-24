// How fast is the engine, and is it faster than an older version? One line for each scene, and the same scenes again for large and rare costs.
// npm run bench                         this version alone
// npm run bench -- <commit> [scene,scene] [rounds]    against that commit, in turns (A B B A), each time in a new process
// The computer does other things, too. So only compare two versions that ran in turns, and believe no change that is smaller than its chance.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { scenes } from './scenes.ts'

const ROOT = join(import.meta.dirname, '..')
const [commit = '', chosen = '', rounds = '2'] = process.argv.slice(2)
const names = chosen ? chosen.split(',') : Object.keys(scenes)
for (const name of names) if (!scenes[name]) throw new Error(`There is no scene "${name}". Use: ${Object.keys(scenes).join(', ')}`)

const git = (...words: readonly string[]): string => execFileSync('git', words, { cwd: ROOT, encoding: 'utf8' }).trim()

/** The source of an old version, beside this file. Git ignores it. */
function unpack(ref: string): string {
  const id = git('rev-parse', '--short', ref)
  const folder = join(ROOT, 'bench/versions', id)
  if (!existsSync(folder)) {
    mkdirSync(folder, { recursive: true })
    const archive = execFileSync('git', ['archive', ref, 'src'], { cwd: ROOT, maxBuffer: 1e8 })
    execFileSync('tar', ['-xf', '-'], { cwd: folder, input: archive })
  }
  return folder
}

type Result = Record<string, number>
function measure(folder: string, scene: string): Result {
  const node = ['--expose-gc', '--max-semi-space-size=64', join(import.meta.dirname, 'measure.ts'), folder, scene]
  return JSON.parse(execFileSync(process.execPath, node, { encoding: 'utf8', cwd: ROOT })) as Result
}

const COLUMNS: readonly (readonly [key: string, title: string, digits: number])[] = [
  ['mean', 'step ms', 4],
  ['slow', '1 of 100', 3],
  ['worst', 'worst', 3],
  ['slowPicture', 'picture 1/100', 3],
  ['worstPicture', 'worst', 3],
  ['bytes', 'bytes', 0],
  ['cold', 'first 200', 1],
  ['build', 'build', 2],
  ['save', 'save', 3],
  ['load', 'load', 3],
]
const middle = (list: readonly number[]): number => {
  const sorted = list.toSorted((a, b) => a - b)
  return (sorted[(sorted.length - 1) >> 1]! + sorted[sorted.length >> 1]!) / 2
}
const line = (cells: readonly string[]): void => console.log(cells.map((cell, i) => (i ? cell.padStart(15) : cell.padEnd(14))).join(''))

line(['', ...COLUMNS.map(([, title]) => title)])
const old = commit && unpack(commit)
for (const name of names) {
  if (!old) {
    const result = measure(ROOT, name)
    line([name, ...COLUMNS.map(([key, , digits]) => result[key]!.toFixed(digits))])
    continue
  }
  const before: Result[] = []
  const after: Result[] = []
  for (let round = 0; round < Number(rounds); round++) {
    before.push(measure(old, name))
    after.push(measure(ROOT, name), measure(ROOT, name))
    before.push(measure(old, name))
  }
  const of = (results: readonly Result[], key: string): number[] => results.map((result) => result[key]!)
  line([name, ...COLUMNS.map(([key, , digits]) => middle(of(before, key)).toFixed(digits))])
  line(['  now', ...COLUMNS.map(([key, , digits]) => middle(of(after, key)).toFixed(digits))])
  // How far the same version is from itself, on average, for both versions together.
  const chanceOf = (key: string): number => {
    const away = [before, after].flatMap((results) => of(results, key).map((one) => Math.abs(one / middle(of(results, key)) - 1)))
    return away.reduce((sum, one) => sum + one, 0) / away.length
  }
  const change = (key: string): number => middle(of(after, key)) / middle(of(before, key)) - 1
  line(['  change', ...COLUMNS.map(([key]) => `${(100 * change(key)).toFixed(0)}% ±${(100 * chanceOf(key)).toFixed(0)}`)])
  if (new Set([...before, ...after].map(({ bits }) => bits)).size > 1) {
    console.log(`  ${name}: the two versions play ANOTHER GAME`)
    process.exitCode = 1
  }
}
