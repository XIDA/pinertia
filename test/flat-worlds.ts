// Random flat tables, seen from above: gravity in the plane, no floor, upright walls. After each step, each ball has exactly its height.
import assert from 'node:assert/strict'
import type { Ball, Mm, Motion, Shape, Solid, World, XY, XYZ } from '../src/index.ts'
import { box, pushed } from './pushed-shapes.ts'
import { dice, isPut, open, solid } from './support.ts'

type Dice = ReturnType<typeof dice>

/** Not one bit beside its height, and no speed or spin that could take it away from there. Only -0 is as good as 0. */
export function checkFlat({ id, z, vz, sx, sy }: Ball, height: Mm, when: string): void {
  const isFlat = Object.is(z + 0, height + 0) && Object.is(vz + 0, 0) && Object.is(sx + 0, 0) && Object.is(sy + 0, 0)
  assert.ok(isFlat, `${when}: ball ${id} left the height ${height}. z ${z}, vz ${vz}, sx ${sx}, sy ${sy}`)
}

/** The outline of the table goes around it with dents, and each of the others gets a place of its own. */
const KINDS = [
  'post',
  'line',
  'arc',
  'ring',
  'bumper',
  'gate',
  'bat',
  'flap',
  'spinner',
  'slide',
  'disc',
  'ghost',
  'crate',
] as const
/** What a ball of these worlds can meet. */
export const ALL = ['outline', ...KINDS, 'ball', 'pass'] as const
const PLACES = [-150, 0, 150].flatMap((x) => [-150, 0, 150].map((y): XY => [x, y]))
const UP: XYZ = [0, 0, 1]
const DOWN: XYZ = [0, 0, -1]

const around = ([x, y]: XY, angle: number, far: Mm): XY => [x + Math.cos(angle) * far, y + Math.sin(angle) * far]

/** Seen from above, all the same at each height: `flat` says how it looks at one of them. */
function randomSolid(
  kind: (typeof KINDS)[number],
  d: Dice,
  at: XY,
  flat: (shape: 'wall' | 'arc', more: object) => Shape[],
): Solid {
  const angle = d.between(0, 6.28)
  const end = around(at, angle, d.between(20, 70))
  const line = (path: readonly XY[], more = {}): Shape[] => flat('wall', { path, thick: d.between(2, 20), ...more })
  const middle: XYZ = [...at, 0]
  const axis = d.pick([UP, DOWN])
  const make = (shapes: Shape[], more: Partial<Solid> = {}): Solid =>
    solid(kind, shapes, { bounce: d.pick([0, 0.5, 1, { slow: 0.8, fast: 0.5 }]), grip: d.pick([0, 0.2, 0.8]), ...more })
  const moved = (motion: Motion, shapes = line([at, end])): Solid => make(shapes, { motion })
  switch (kind) {
    case 'post':
      return make(line([at], { thick: d.between(5, 60) }))
    case 'line':
      return make(line([at, end, around(end, angle + d.between(-2.8, 2.8), 50)], { thickEnd: d.between(2, 30) }))
    case 'arc':
    case 'ring':
      return make(
        flat('arc', { at, radius: d.between(15, 65), start: d.between(0, 360), sweep: kind === 'ring' ? 360 : d.between(30, 300), thick: d.between(1, 9) }), // prettier-ignore
      )
    case 'bumper':
      return make(line([at], { thick: 50 }), { kick: d.pick([2.5, { speed: 4, above: 0.3 }]) })
    case 'gate':
      return make(line([at, end]), { decide: ({ away }) => (away[0] > 0.3 ? 'pass' : away[1] > 0 ? 3 : 'bounce') })
    case 'bat':
      return moved({ is: 'hinge', at: middle, axis, stops: d.pick([[-25, 25], [40, -30]]), tipSpeed: { up: d.between(2, 12) } }, line([at, end], { thickEnd: 5 })) // prettier-ignore
    case 'flap':
      return moved({ is: 'hinge', at: middle, axis, stops: [0, 80], tipBrake: d.pick([0, 0.1]) })
    case 'spinner':
      return moved({ is: 'hinge', at: middle, axis, tipMass: d.between(0.05, 2) }, line([around(at, angle + Math.PI, 40), end]))
    case 'slide':
      return moved({ is: 'slide', along: [Math.cos(angle), Math.sin(angle), 0] })
    case 'disc':
      return moved({ is: 'turn', at: middle, axis })
    case 'ghost':
      return moved({ is: 'carried', at: middle }, line([around(at, angle + 2, 30), at, end]))
    case 'crate':
      throw new Error('it is one block for all heights')
  }
}

/** At most this far in one step, so that a solid that had to wait does not come too fast. */
const toward = (now: number, goal: number, most: number): number => now + Math.max(-most, Math.min(most, goal - now))

/** What the player and the game do before a step. */
function act(world: World, places: ReadonlyMap<string, XY>, step: number, d: Dice): void {
  const wave = Math.sin(step / 15)
  if (places.has('bat') && step % 20 === 0) world.power('bat', d.next() < 0.5, d.between(0, 0.06))
  if (places.has('slide')) world.aim('slide', toward(world.moved('slide'), 40 * wave, 4))
  if (places.has('disc')) world.aim('disc', world.moved('disc') + 3 * wave)
  const home = places.get('ghost')
  if (!home) return
  const { at, angle } = world.where('ghost')
  world.carry('ghost', { at: [toward(at[0], home[0] + 40 * wave, 4), toward(at[1], home[1] + 30, 1)], angle: angle + 2 })
}

/** One table with one or two layers, for so many steps. Counts in `met` what the balls hit. */
export function playFlat(seed: number, steps: number, met: Map<string, number>): void {
  const d = dice(seed)
  // Whole and half mm. A few other numbers come back from the world with another last bit, already before a step: the engine counts in meters.
  const low = d.pick([0, 13.5, Math.round(d.between(-120, 120)) / 2])
  const heights = d.pick([[low], [low, low + Math.round(d.between(100, 180)) / 2]])
  // 1 mm past the middle is enough, and less than 29 mm away from the other layer, so also farther than one radius.
  const reach = (): Mm => d.pick([1, d.between(1, 29)])
  const flat = (is: 'wall' | 'arc', more: object): Shape[] =>
    heights.map((height) => ({ is, bottom: height - reach(), top: height + reach(), ...more }) as Shape)

  const turn = d.between(0, 6.28)
  const pull = d.pick([0, d.between(0.5, 10)])
  const world = open([], [pull * Math.cos(turn), pull * Math.sin(turn), 0], 10)
  const corners = d.pick([5, 8, 13])
  const outline = Array.from({ length: corners }, (_, i) =>
    around([0, 0], turn + (i * 2 * Math.PI) / corners, d.between(200, 340)),
  )
  world.put(
    solid('outline', flat('wall', { path: [...outline, outline[0]], thick: d.between(2, 20) }), { bounce: d.pick([0.5, 1]) }),
  )
  const places = new Map<string, XY>()
  for (const at of PLACES) {
    const kind = d.pick(KINDS.filter((one) => !places.has(one)))
    const crate = (): Solid =>
      pushed(kind, at, box(-15, -10, 20, 10), {
        from: low - reach(),
        to: heights.at(-1)! + reach(),
        mass: d.between(0.2, 5),
        brake: 0.3,
      })
    if (isPut(world, kind === 'crate' ? crate() : randomSolid(kind, d, at, flat))) places.set(kind, at)
  }

  const heightOf = new Map<number, Mm>()
  for (let tries = d.pick([1, 60, 60]); tries > 0 && heightOf.size < 10; tries--) {
    const height = d.pick(heights)
    const [at, radius]: [XYZ, Mm] = [[d.between(-180, 180), d.between(-180, 180), height], d.pick([0.5, 13.5, d.between(2, 20)])]
    if (!world.isFree(at, radius)) continue
    const velocity: XYZ = [d.between(-5, 5), d.between(-5, 5), 0]
    heightOf.set(world.add({ at, radius, mass: d.between(0.1, 3), velocity, spin: [0, 0, d.between(-8000, 8000)] }), height)
  }
  // Air that slows the balls down, as a game writes it: also along the height.
  const drag = d.pick([0, 0.5, 5])
  if (drag > 0) world.force = ({ vx, vy, vz }) => [-drag * vx, -drag * vy, -drag * vz]

  const meets = (what: string): void => void met.set(what, (met.get(what) ?? 0) + 1)
  for (let step = 0; step < steps; step++) {
    act(world, places, step, d)
    world.step()
    for (const ball of world.balls) checkFlat(ball, heightOf.get(ball.id)!, `seed ${seed}, step ${step}`)
    for (const { solid: id } of world.hits) meets(id)
    for (const { what } of world.crossings) meets(what)
    for (const { ball, other } of world.ballHits) {
      assert.equal(heightOf.get(ball), heightOf.get(other), `seed ${seed}, step ${step}: two layers met`)
      meets('ball')
    }
  }
}
