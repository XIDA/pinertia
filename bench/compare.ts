// How long does a step take, and is it faster than in an older version?
// npm run bench                                       this version alone
// npm run bench -- <commit> [scene,scene] [rounds]    against that commit, in turns, each time in a new process
// The computer does other things, too. So only compare two versions that ran in turns, and believe no change that is smaller than its chance.
// The number after ± is only how far one measurement is from the middle one. For a change of a few percent, use pair.ts.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { compare, head, namesOf, ROOT, unpack, type Column, type Result } from './report.ts'

const COLUMNS: readonly Column[] = [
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

function measure(folder: string, scene: string): Result {
  const node = ['--expose-gc', '--max-semi-space-size=64', join(import.meta.dirname, 'measure.ts'), folder, scene]
  return JSON.parse(execFileSync(process.execPath, node, { encoding: 'utf8', cwd: ROOT })) as Result
}

const [commit = '', chosen = '', rounds = '2'] = process.argv.slice(2)
const old = unpack(commit)
head('', COLUMNS)
for (const name of namesOf(chosen)) await compare(name, old, old ? Number(rounds) : 1, COLUMNS, (folder) => measure(folder, name))
