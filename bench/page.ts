// Runs in the page that browser.ts opens: measures one scene with one version of the engine.
import type { Result } from './report.ts'
import { withItsNames } from './old-names.ts'
import { at, Bits, COLD_STEPS, pictures, play, sumOf, timeOf } from './play.ts'
import { scenes, type Create } from './scenes.ts'

/** The slowed processor stops for moments. So here each time counts, and not the shortest one of several plays. */
export async function measure(folder: string, name: string, lasts: number): Promise<Result> {
  let createWorld!: Create
  const start = performance.now()
  createWorld = ((await import(`/${folder}/src/index.ts`)) as { createWorld: Create }).createWorld
  const loading = performance.now() - start
  withItsNames(createWorld)
  const scene = scenes[name]!
  const build = timeOf(() => void scene.build(createWorld))
  let cold = 0
  const bits = new Bits()
  play(scene, createWorld, (_, time) => (cold += time), bits.look, COLD_STEPS)
  const times: number[] = []
  const begin = performance.now()
  // A page that never rests would not hear the browser.
  while (performance.now() - begin < lasts) {
    play(scene, createWorld, (_, time) => times.push(time))
    await new Promise((done) => setTimeout(done))
  }
  const drawn = pictures(times)
  const late = drawn.filter((time) => time > 4).length / drawn.length
  // prettier-ignore
  return { loading, build, cold, mean: sumOf(times) / times.length, picture: at(drawn, 0.5), slow: at(drawn, 0.99), worst: at(drawn, 0.999), late: 100 * late, bits: bits.value }
}
