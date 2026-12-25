// Measures one scene with one version of the engine and prints it as JSON. compare.ts starts it, each time as a new process:
// node --expose-gc bench/measure.ts <folder of the version> <scene> [plays]
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { World } from '../src/index.ts'
import { withItsNames } from './old-names.ts'
import { at, Bits, COLD_STEPS, pictures, play, sumOf, timeOf } from './play.ts'
import { scenes, type Create } from './scenes.ts'

const [folder = '.', name = 'one ball', plays = ''] = process.argv.slice(2)
const { createWorld } = (await import(pathToFileURL(join(folder, 'src/index.ts')).href)) as { createWorld: Create }
withItsNames(createWorld)
const scene = scenes[name]!

/** Enough plays that the longest step is a slow one of the engine, and not one in which the computer was busy. */
const LONG_ENOUGH = 700
const [LEAST_PLAYS, MOST_PLAYS] = [3, 12]

let cold = 0
play(scene, createWorld, (_, time) => (cold += time), undefined, COLD_STEPS)
const bits = new Bits()
const played = play(scene, createWorld, () => {}, bits.look)

/** The shortest time of each step counts: other work of the computer only makes it longer. */
const times: number[] = []
const start = performance.now()
const isEnough = (count: number): boolean =>
  plays ? count >= Number(plays) : count >= LEAST_PLAYS && (count >= MOST_PLAYS || performance.now() - start > LONG_ENOUGH)
for (let i = 0; !isEnough(i); i++)
  play(scene, createWorld, (step, time) => (times[step] = Math.min(times[step] ?? Infinity, time)))

/** Of a step in the middle of the play. The garbage collector never runs in between. */
function garbage(): number {
  const COUNT = 200
  const world = play(scene, createWorld, () => {}, undefined, scene.steps >> 1)
  let sum = 0
  for (let i = 0; i < COUNT; i++) {
    scene.play(world, (scene.steps >> 1) + i)
    if (i % 20 === 0) globalThis.gc!()
    const before = process.memoryUsage().heapUsed
    world.step()
    sum += process.memoryUsage().heapUsed - before
  }
  return sum / COUNT
}
const bytes = garbage()

let save = Infinity
let load = Infinity
let build = Infinity
for (let i = 0; i < 12; i++) {
  let data!: ReturnType<World['save']>
  save = Math.min(save, timeOf(() => (data = played.save())))
  load = Math.min(load, timeOf(() => played.load(data)))
  if (i % 2 === 0) build = Math.min(build, timeOf(() => void scene.build(createWorld)))
}
bits.look(played)

const [mean, slow, worst] = [sumOf(times) / times.length, at(times, 0.99), at(times, 1)]
const [slowPicture, worstPicture] = [at(pictures(times), 0.99), at(pictures(times), 1)]
console.log(JSON.stringify({ mean, slow, worst, slowPicture, worstPicture, bytes, cold, build, save, load, bits: bits.value }))
