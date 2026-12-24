// Plays one scene with one version of the engine and prints its times as JSON. compare.ts starts it, each time as a new process:
// node --expose-gc bench/measure.ts <folder of the version> <scene> [plays]
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { World } from '../src/index.ts'
import { scenes, type Create } from './scenes.ts'

/** The browser has not warmed up yet: the first shot of a game. */
const COLD_STEPS = 200
const STEPS_OF_A_PICTURE = 4

const [folder = '.', name = 'one ball', plays = ''] = process.argv.slice(2)
const { createWorld } = (await import(pathToFileURL(join(folder, 'src/index.ts')).href)) as { createWorld: Create }
const scene = scenes[name]
if (!scene) throw new Error(`There is no scene ${name}. Use one of: ${Object.keys(scenes).join(', ')}`)

const timeOf = (work: () => void): number => {
  const start = performance.now()
  work()
  return performance.now() - start
}

/** Changes when one bit of one number changes. */
let hash = 0x811c9dc5
const number = new Float64Array(1)
const bytes = new Uint8Array(number.buffer)
function add(...numbers: readonly number[]): void {
  for (const one of numbers) {
    number[0] = one
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193)
  }
}
function look(world: World): void {
  for (const { id, x, y, z, vx, vy, vz, sx, sy, sz } of world.balls) add(id, x, y, z, vx, vy, vz, sx, sy, sz)
  for (const { ball, speed, at, place, away } of world.hits) add(ball, speed, at, ...place, ...away)
  for (const { ball, other, speed, at, place } of world.ballHits) add(ball, other, speed, at, ...place)
  for (const { speed, at, place, away } of world.touches) add(speed, at, ...place, ...away)
  if (world.strained) add(...world.strained.at)
}

const times: number[] = []
/** The shortest time of each step counts: other work of the computer only makes it longer. */
function playOnce(counts: boolean, looks: boolean): World {
  const world = scene!.build(createWorld)
  for (let step = 0; step < scene!.steps; step++) {
    scene!.play(world, step)
    const time = timeOf(() => world.step())
    if (counts) times[step] = Math.min(times[step] ?? Infinity, time)
    if (looks) look(world)
  }
  return world
}

let first!: World
const build = timeOf(() => (first = scene.build(createWorld)))
let cold = 0
for (let step = 0; step < Math.min(COLD_STEPS, scene.steps); step++) {
  scene.play(first, step)
  cold += timeOf(() => first.step())
}
const played = playOnce(false, true)
/** Enough plays that the longest step is a slow one of the engine, and not one in which the computer was busy. */
const LONG_ENOUGH = 700
const [LEAST_PLAYS, MOST_PLAYS] = [3, 12]
const start = performance.now()
for (let i = 0; plays ? i < Number(plays) : i < LEAST_PLAYS || (i < MOST_PLAYS && performance.now() - start < LONG_ENOUGH); i++)
  playOnce(true, false)

/** Of the same steps, played in one piece without the garbage collector. */
function garbage(): number {
  const world = scene!.build(createWorld)
  const half = scene!.steps >> 1
  for (let step = 0; step < half; step++) {
    scene!.play(world, step)
    world.step()
  }
  let sum = 0
  const count = Math.min(200, half)
  for (let step = half; step < half + count; step++) {
    scene!.play(world, step)
    if (step % 20 === 0) globalThis.gc!()
    const before = process.memoryUsage().heapUsed
    world.step()
    sum += process.memoryUsage().heapUsed - before
  }
  return sum / count
}
const bytesOfStep = garbage()

let save = Infinity
let load = Infinity
let builds = Infinity
for (let i = 0; i < 12; i++) {
  let data!: ReturnType<World['save']>
  save = Math.min(save, timeOf(() => (data = played.save())))
  load = Math.min(load, timeOf(() => played.load(data)))
  if (i < 6) builds = Math.min(builds, timeOf(() => void scene.build(createWorld)))
}
look(played)

const pictures = times.flatMap((_, i) =>
  i % STEPS_OF_A_PICTURE === 0 ? [times.slice(i, i + STEPS_OF_A_PICTURE).reduce((sum, time) => sum + time, 0)] : [],
)
const at = (list: readonly number[], share: number): number => list.toSorted((a, b) => a - b)[Math.floor(share * (list.length - 1))]!
const mean = times.reduce((sum, time) => sum + time, 0) / times.length
// prettier-ignore
console.log(JSON.stringify({
  mean, slow: at(times, 0.99), worst: at(times, 1), slowPicture: at(pictures, 0.99), worstPicture: at(pictures, 1),
  bytes: bytesOfStep, cold, firstBuild: build, build: builds, save, load, bits: hash >>> 0,
}))
