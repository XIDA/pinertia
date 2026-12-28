// A table with 90 solids and 6 balls that plays itself, in 3D and the same in 2D without all that has a height: each motion, sensors, layers, and `decide`.
import { createWorld, slope } from '../src/index.ts'
import type { AnySolid, AnySolid2D, World, World2D, XY, XYZ } from '../src/index.ts'
import { sin } from '../src/base/math.ts'
import { box } from './pushed-shapes.ts'
import { R } from './support.ts'

const COUNT = 90
const within = box(60, 220, 230, 340)
const mirrored = (path: readonly XY[]): XY[] => path.map(([x, y]) => [-x, y])

/** `more` still posts stand beside it. */
export function table90(is2D: boolean, more = 0, create = createWorld): World | World2D {
  const world = is2D ? create({ gravity: [0, -1.11] }) : create({ gravity: slope(6.5) })
  const high = is2D ? {} : { bottom: 0, top: 30 }
  const at = (x: number, y: number): XYZ => (is2D ? [x, y] : [x, y, 0]) as unknown as XYZ
  let count = 0
  const put = (id: string, shape: object, others: object = {}): void => {
    const own = 'sensor' in others ? {} : { bounce: 0.6, grip: 0.2 }
    ;(world as World).put({ id, shapes: [shape], ...own, ...others } as AnySolid & AnySolid2D)
    count++
  }
  const wall = (id: string, path: readonly XY[], thick: number, others = {}, own = {}): void =>
    put(id, { is: 'wall', path, thick, ...high, ...own }, others)
  const bat: XY[] = [[-95, 105], [-25, 105]] // prettier-ignore
  const hinge = { is: 'hinge', tipSpeed: { up: 7 } }
  if (is2D)
    put('rock', { is: 'block', corners: [[-40, 480], [40, 480], [40, 520], [0, 495], [-40, 520]], round: 4 }) // prettier-ignore
  else {
    put('floor', { is: 'floor', outline: box(-260, -40, 260, 1000), z: 0 }, { brake: 0.01 })
    put('ramp', { is: 'road', path: [[-180, 350, 0], [-180, 500, 40], [-150, 620, 60], [-60, 680, 60]], width: 40, side: 15 }) // prettier-ignore
    put('loop', { is: 'road', at: [170, 350, 0], angle: 90, width: 40, side: 12, pieces: [{ go: 60 }, { up: 360, radius: 70, shift: 45 }, { go: 60 }] }) // prettier-ignore
  }
  wall('left side', [[-250, 0], [-250, 750]], 10) // prettier-ignore
  wall('right side', [[250, 750], [250, 0]], 10) // prettier-ignore
  put('top', { is: 'arc', at: [0, 750], radius: 250, start: 0, sweep: 180, thick: 10, ...high })
  wall('left lane', [[-250, 200], [-110, 118]], 10) // prettier-ignore
  wall('right lane', [[250, 200], [110, 118]], 10) // prettier-ignore
  wall('left', bat, 18, { motion: { ...hinge, at: at(-95, 105), stops: [-25, 25] } }, { thickEnd: 12 })
  wall('right', mirrored(bat), 18, { motion: { ...hinge, at: at(95, 105), stops: [25, -25] } }, { thickEnd: 12 })
  wall('gate', [[-20, 960], [20, 960]], 3, { motion: { is: 'hinge', at: at(-20, 960), tipBrake: 0.05 } }) // prettier-ignore
  wall('wheel', [[-30, 600], [30, 600]], 6, { motion: { is: 'turn', at: at(0, 600) } }) // prettier-ignore
  wall('lift', [[-200, 300], [-150, 300]], 10, { motion: { is: 'slide', along: at(0, 1) } }) // prettier-ignore
  wall('arm', [[60, 440], [90, 440]], 8, { motion: { is: 'carried', at: at(75, 440) } }) // prettier-ignore
  const brake = is2D ? {} : { brake: 0.2 }
  put('boat', { is: 'block', corners: box(130, 290, 170, 310), round: 5, ...high }, { motion: { is: 'pushed', at: at(150, 300), mass: 3, within, ...brake } }) // prettier-ignore
  const x = (i: number): number => -220 + i * 38
  for (let i = 0; i < 12; i++) wall(`light ${i}`, [[x(i), 860], [x(i) + 20, 860]], 6, { sensor: true }) // prettier-ignore
  const decide = ({ speed }: { speed: number }): number | 'bounce' => (speed > 0.3 ? 1 : 'bounce')
  for (let i = 0; i < 15; i++) wall(`target ${i}`, [[-240, 230 + i * 16], [-240, 242 + i * 16]], 3, { decide }) // prettier-ignore
  for (let i = 0; count < COUNT; i++) wall(`post ${i}`, [[-190 + (i % 9) * 47, 770 + Math.floor(i / 9) * 30 - (i % 2) * 15]], 8) // prettier-ignore
  for (let i = 0; i < more; i++) wall(`more ${i}`, [[-240 + (i % 20) * 25, 1100 + Math.floor(i / 20) * 25]], 8) // prettier-ignore
  world.switch('target 3', false)
  for (let i = 0; i < 6; i++) again(world, i)
  return world
}

/** A new ball, or the same one, at a free place on top. */
function again(world: World | World2D, k: number, id?: number): void {
  const [x, y] = [-190 + ((k * 53) % 380), 710]
  const [at, velocity] = world.is2D ? [[x, y], [0.6 - (k % 6) * 0.2, 1]] : [[x, y, R], [0.6 - (k % 6) * 0.2, 1, 0]] // prettier-ignore
  const one = world as World
  if (id === undefined) one.add({ at, velocity } as unknown as { at: XYZ; velocity: XYZ })
  else if (one.isFree(at as unknown as XYZ, R)) one.place(id, { at, velocity } as unknown as { at: XYZ; velocity: XYZ })
}

/** What the game does before step `k`. */
export function steer(world: World | World2D, k: number): void {
  if (k % 90 === 0) world.power('left', true)
  if (k % 90 === 20) world.power('left', false)
  if (k % 90 === 60) world.power('right', true)
  if (k % 90 === 80) world.power('right', false)
  world.aim('wheel', world.moved('wheel') + 0.5)
  // Whole degrees, because a fraction for a function leaves garbage, and garbage.test.ts counts what the engine leaves.
  world.aim('lift', 30 * sin(Math.floor(k * 0.955)))
  world.carry('arm', { at: [75 + 20 * sin(Math.floor(k * 0.637)), 440], angle: k / 3 })
  if (k % 240 === 100) world.push('boat', (world.is2D ? [0.3, 0.1] : [0.3, 0.1, 0]) as unknown as XY & XYZ)
  if (k % 8 === 0) for (const { id, y } of world.balls) if (y < 40) again(world, k / 8, id)
}
