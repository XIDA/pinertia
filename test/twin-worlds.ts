// The same random game twice: in a 2D world, and by hand in a 3D world, where each number that is missing in 2D is written down. After each step, every
// digit must be the same. Here, a layer by hand is 1,000 mm high, and its walls reach 400 mm up and down.
import assert from 'node:assert/strict'
import { createWorld } from '../src/index.ts'
import type {
  Ball2D,
  Motion,
  Motion2D,
  NewBall2D,
  Sensor,
  Sensor2D,
  Shape,
  Shape2D,
  Solid,
  Solid2D,
  World,
  World2D,
  XY,
  XYZ,
} from '../src/index.ts'
import type { CrowdWay } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { Watch } from '../src/testing.ts'
import { box } from './pushed-shapes.ts'
import { dice } from './support.ts'

type Dice = ReturnType<typeof dice>
const APART = 1000
const REACH = 400

const cut = ([x, y]: XYZ): XY => [x, y]
const heightOf = (layer: number): number => layer * APART
const up = ([x, y]: XY, layer = 0): XYZ => [x, y, heightOf(layer)]

function shapesByHand(shape: Shape2D, layer: Solid2D['layer'], motion: Motion2D | undefined, isSensor: boolean): Shape[] {
  // In 3D, only a crate and a sensor are filled. The same outline as a wall gives the same hits.
  const like: Shape2D =
    shape.is === 'block' && motion?.is !== 'pushed' && !isSensor
      ? { is: 'wall', path: [...shape.corners, shape.corners[0]!], thick: 2 * shape.round }
      : shape
  const layers = layer === undefined ? [[-99, 99]] : [layer].flat().map((one) => [one, one])
  return layers.map(([low, high]) => ({ ...like, bottom: heightOf(low!) - REACH, top: heightOf(high!) + REACH }) as Shape)
}

function motionByHand(motion: Motion2D): Motion {
  if (motion.is === 'slide') return { ...motion, along: [...motion.along, 0] }
  if (motion.is === 'pushed') return { ...motion, brake: 0, at: up(motion.at) }
  return { ...motion, at: up(motion.at) }
}

export function solidByHand({ layer, shapes, motion, ...solid }: Solid2D | Sensor2D): Solid | Sensor {
  const { decide } = solid as Solid2D
  return {
    ...solid,
    shapes: shapes.flatMap((shape) => shapesByHand(shape, layer, motion, solid.sensor === true)),
    ...(motion && { motion: motionByHand(motion) }),
    ...(decide && { decide: (hit, ball) => decide({ ...hit, place: cut(hit.place), away: cut(hit.away) }, ballByHand(ball)) }),
  } as Solid | Sensor
}

type Ball3D = NonNullable<ReturnType<World['ball']>>
const ballByHand = ({ z, vz, sx, sy, sz, gravity, ...ball }: Ball3D): Ball2D => {
  assert.deepEqual([vz + 0, sx + 0, sy + 0, (z % APART) + 0], [0, 0, 0, 0], 'it is flat by hand')
  return { ...ball, spin: sz, layer: z / APART, gravity: gravity && cut(gravity) }
}
const eventByHand = <T extends object>(event: T): object => {
  const { place, away, at, ...rest } = event as { place: XYZ; away?: XYZ; at?: XYZ }
  return { ...rest, place: cut(place), ...(away && { away: cut(away) }), ...(at && { at: cut(at) }) }
}

/** Runs each call in both worlds and compares what they answer. */
export class Twins {
  readonly flat: World2D
  readonly hand: World
  constructor(gravity: XY, more: { readonly crowds?: CrowdWay } = {}) {
    this.flat = createWorld({ gravity, ...more })
    this.hand = createWorld({ gravity: up(gravity), ...more })
  }

  /** What `call` gives, or the kind of its error, which must be the same in both. */
  both<T, U>(name: string, flat: () => T, hand: () => U, byHand: (answer: U) => unknown = (answer) => answer): T | undefined {
    const [one, other] = [flat, hand].map((call) => {
      try {
        return { answer: call() as unknown }
      } catch (error) {
        return { error: (error as { code: string }).code ?? error }
      }
    }) as [{ answer?: T }, { answer?: U }]
    assert.deepStrictEqual(one, 'answer' in other ? { answer: byHand(other.answer as U) } : other, name)
    return one.answer
  }

  put(solid: Solid2D | Sensor2D): boolean {
    this.both(`put ${solid.id}`, () => this.flat.put(solid), () => this.hand.put(solidByHand(solid))) // prettier-ignore
    return this.flat.solids.some(({ id }) => id === solid.id)
  }

  add({ at, velocity = [0, 0], spin = 0, layer = 0, gravity, ...more }: NewBall2D): number | undefined {
    const given = { at, velocity, spin, layer, ...more, ...(gravity && { gravity }) }
    const byHand = {
      at: up(at, layer),
      velocity: up(velocity),
      spin: [0, 0, spin] as const,
      ...more,
      ...(gravity && { gravity: up(gravity) }),
    }
    return this.both('add', () => this.flat.add(given), () => this.hand.add(byHand)) // prettier-ignore
  }

  /** Every number that both worlds tell. */
  compare(when: string): void {
    const { flat, hand } = this
    const all = [
      [flat.balls, hand.balls.map(ballByHand)],
      [flat.hits, hand.hits.map(eventByHand)],
      [flat.crossings, hand.crossings.map(eventByHand)],
      [flat.pushedHits, hand.pushedHits.map(eventByHand)],
      [flat.ballHits, hand.ballHits.map(eventByHand)],
      [flat.freed, hand.freed],
      [flat.strained, hand.strained && { ...hand.strained, at: cut(hand.strained.at) }],
    ]
    for (const [one, other] of all) assert.deepStrictEqual(one, other, when)
    for (const { id, motion } of flat.solids) {
      assert.equal(flat.isOn(id), hand.isOn(id))
      if (!motion) continue
      assert.deepStrictEqual([flat.moved(id), flat.blocked(id)], [hand.moved(id), hand.blocked(id)], `${when}: ${id}`)
      if (motion.is === 'carried' || motion.is === 'pushed') assert.deepStrictEqual(flat.where(id), hand.where(id), when)
    }
    for (const { id } of flat.balls) assert.deepStrictEqual(flat.touching(id), hand.touching(id), when)
  }
}

const around = ([x, y]: XY, angle: number, far: number): XY => [x + Math.cos(angle) * far, y + Math.sin(angle) * far]
const KINDS = ['post', 'line', 'arc', 'ring', 'bumper', 'gate', 'bat', 'flap', 'spinner', 'slide', 'disc', 'ghost', 'crate', 'box', 'island', 'door', 'lane', 'eye', 'zone', 'scan', 'radar'] as const // prettier-ignore
type Kind = (typeof KINDS)[number]
/** What must have happened in the games of a test. */
export const ALL = ['outline', ...KINDS, 'ball', 'pass', 'enter', 'leave', 'crates', 'other layer', 'load'] as const

function randomSolid(kind: Kind, d: Dice, at: XY, layers: Solid2D['layer'][]): Solid2D | Sensor2D {
  const angle = d.between(0, 6.28)
  const end = around(at, angle, d.between(20, 70))
  const line = (path: readonly XY[], thick = d.between(2, 20)): Shape2D[] => [{ is: 'wall', path, thick }]
  // What is pushed has one layer or none.
  const layer = d.pick(['crate', 'box'].includes(kind) ? layers.filter((one) => !Array.isArray(one)) : layers)
  const where = layer === undefined ? {} : { layer }
  const make = (shapes: Shape2D[], more: Partial<Solid2D> = {}): Solid2D =>
    ({ id: kind, shapes, bounce: d.pick([0, 0.5, 1, { slow: 0.8, fast: 0.5 }]), grip: d.pick([0, 0.2, 0.8]), ...where, ...more }) // prettier-ignore
  const eye = (shapes: Shape2D[], motion?: Motion2D): Sensor2D => ({ id: kind, sensor: true, shapes, ...where, ...(motion && { motion }) }) // prettier-ignore
  const slide: Motion2D = { is: 'slide', along: [Math.cos(angle), Math.sin(angle)] }
  // A star with a dent at each second corner.
  const star = Array.from({ length: 8 }, (_, i) => around(at, (i * Math.PI) / 4, i % 2 === 0 ? 38 : 15))
  switch (kind) {
    case 'post':
      return make(line([at], d.between(5, 60)))
    case 'line':
      return make([{ is: 'wall', path: [at, end, around(end, angle + d.between(-2.8, 2.8), 50)], thick: 9, thickEnd: d.between(2, 30) }]) // prettier-ignore
    case 'arc':
    case 'ring':
      return make([{ is: 'arc', at, radius: d.between(15, 65), start: d.between(0, 360), sweep: kind === 'ring' ? 360 : d.between(30, 300), thick: d.between(1, 9) }]) // prettier-ignore
    case 'bumper':
      return make(line([at], 50), { kick: d.pick([2.5, { speed: 4, above: 0.3 }]) })
    case 'gate':
      return make(line([at, end]), {
        decide: ({ away, place }, { vx, layer: own }) => (away[0] > 0.3 ? 'pass' : away[1] > 0 ? Math.min(3, Math.abs(vx + own) + Math.abs(place[0]) / 100) : 'bounce'), // prettier-ignore
      })
    case 'bat':
      return make(line([at, end]), { motion: { is: 'hinge', at, stops: d.pick([[-25, 25], [40, -30]]), tipSpeed: { up: d.between(2, 12) } } }) // prettier-ignore
    case 'flap':
      return make(line([at, end]), { motion: { is: 'hinge', at, stops: [0, 80], tipBrake: d.pick([0, 0.1]) } })
    case 'spinner':
      return make(line([around(at, angle + Math.PI, 40), end]), { motion: { is: 'hinge', at, tipMass: d.between(0.05, 2) } })
    case 'slide':
      return make(line([at, end]), { motion: slide })
    case 'disc':
      return make([...line([at, end]), ...line([around(at, angle, -50), at])], { motion: { is: 'turn', at } })
    case 'ghost':
      return make(line([around(at, angle + 2, 30), at, end]), { motion: { is: 'carried', at } })
    case 'crate':
    case 'box':
      return make([{ is: 'block', corners: box(at[0] - 15, at[1] - 10, at[0] + 20, at[1] + 10), round: 2 }], {
        motion: { is: 'pushed', at, mass: d.between(0.2, 5), within: box(-180, -180, 180, 180) },
      })
    case 'island':
      return make([{ is: 'block', corners: star, round: 2 }])
    case 'door':
      return make([{ is: 'block', corners: box(at[0], at[1], at[0] + 40, at[1] + 12), round: 1 }], { motion: slide })
    case 'lane':
      return eye(line([at, end], 14))
    case 'eye':
      return eye([{ is: 'arc', at, radius: 40, start: 0, sweep: 360, thick: 12 }])
    case 'zone':
      return eye([{ is: 'block', corners: box(at[0] - 60, at[1] - 30, at[0] + 60, at[1] + 40), round: 5 }])
    case 'scan':
      return eye(line([at, end], 30), slide)
    case 'radar':
      return eye([...line([at, end], 10), ...line([around(at, 1, 60)], 30)], { is: 'turn', at })
  }
}

/** At most this far in one step, so that a solid that had to wait does not come too fast. */
const toward = (now: number, goal: number, most: number): number => now + Math.max(-most, Math.min(most, goal - now))

/** One game. `other` is the second layer of its table. Counts in `met` what happened. */
export function playTwins(seed: number, steps: number, other: number, met: Map<string, number>): void {
  const d = dice(seed)
  // The judge does the same step, and takes much longer.
  const isJudged = seed % 5 === 0
  const meets = (what: string): void => void met.set(what, (met.get(what) ?? 0) + 1)
  const turn = d.between(0, 6.28)
  const pull = d.pick([0, d.between(0.5, 10)])
  const twins = new Twins([pull * Math.cos(turn), pull * Math.sin(turn)])
  const { flat, hand } = twins
  const outline = Array.from({ length: 13 }, (_, i) => around([0, 0], (i * 2 * Math.PI) / 13, i % 13 === 0 ? 280 : d.between(280, 380))) // prettier-ignore
  twins.put({ id: 'outline', shapes: [{ is: 'wall', path: [...outline, outline[0]!], thick: d.between(2, 20) }], bounce: d.pick([0.5, 1]), grip: 0.3 }) // prettier-ignore
  // On all layers, on one, or on both of this table by name. Those far apart are two bodies.
  const layers: Solid2D['layer'][] = [undefined, 0, other, [0, other], [other]]
  const places = new Map<string, XY>()
  for (const x of [-160, 0, 160])
    for (const y of [-160, 0, 160]) {
      const kind = d.pick(KINDS.filter((one) => !places.has(one)))
      if (twins.put(randomSolid(kind, d, [x, y], layers))) places.set(kind, [x, y])
    }

  const throwBall = (): void => {
    const at: XY = [d.between(-200, 200), d.between(-200, 200)]
    const [layer, radius] = [d.pick([0, other]), d.pick([0.5, 13.5, d.between(2, 20)])]
    if (!flat.isFree(at, radius, { layer })) return
    assert.ok(hand.isFree(up(at, layer), radius), 'what is free in 2D is free by hand')
    twins.add({
      at,
      radius,
      layer,
      mass: d.between(0.1, 3),
      velocity: [d.between(-6, 6), d.between(-6, 6)],
      spin: d.between(-8000, 8000),
      ...(d.next() < 0.2 && { gravity: [d.between(-9, 9), d.between(-9, 9)] as const }),
      ...(d.next() < 0.2 && { tag: 'ghost', ignores: ['ghost'] }),
    })
  }
  for (let i = d.pick([1, 12, 25]); i > 0; i--) throwBall()
  const drag = d.pick([0, 0.5, 5])
  if (drag > 0) {
    flat.force = ({ vx, vy, layer, spin }) => (layer === 0 || spin > 0 ? [-drag * vx, -drag * vy] : null)
    hand.force = ({ vx, vy, z, sz }) => (z === 0 || sz > 0 ? [-drag * vx, -drag * vy, 0] : null)
  }

  const watch = isJudged ? new Watch(flat) : null
  for (let step = 0; step < steps; step++) {
    const when = `seed ${seed}, step ${step}`
    const wave = Math.sin(step / 15)
    for (const id of ['bat'].filter((one) => places.has(one) && step % 20 === 0)) {
      const [on, after] = [d.next() < 0.5, d.between(0, 0.06)]
      for (const world of [flat, hand]) world.power(id, on, after)
    }
    for (const [id, goal] of [
      ['slide', 40],
      ['door', 30],
      ['scan', 50],
    ] as const)
      // prettier-ignore
      if (places.has(id)) for (const world of [flat, hand]) world.aim(id, toward(world.moved(id), goal * wave, 4))
    for (const id of ['disc', 'radar'].filter((one) => places.has(one)))
      for (const world of [flat, hand]) world.aim(id, world.moved(id) + 3 * wave)
    const home = places.get('ghost')
    if (home)
      for (const world of [flat, hand]) {
        const { at, angle } = world.where('ghost')
        world.carry('ghost', { at: [toward(at[0], home[0] + 40 * wave, 4), toward(at[1], home[1] + 30, 1)], angle: angle + 2 })
      }
    for (const id of ['crate', 'box'].filter((one) => places.has(one))) {
      const by: XY = [d.between(-12, 12), d.between(-12, 12)]
      flat.pull(id, by)
      hand.pull(id, up(by))
      if (step % 50 === 0) twins.both('push', () => flat.push(id, by), () => hand.push(id, up(by))) // prettier-ignore
    }
    const some = flat.balls.length > 0 ? d.pick(flat.balls) : null
    const act = d.next()
    if (act < 0.02) throwBall()
    else if (some) {
      const { id, x, y, layer } = some
      if (act < 0.03)
        twins.both('remove', () => flat.remove(id), () => hand.remove(id)) // prettier-ignore
      else if (act < 0.05) {
        const by: XY = [d.between(-4, 4), d.between(-4, 4)]
        twins.both('push', () => flat.push(id, by), () => hand.push(id, up(by))) // prettier-ignore
      } else if (act < 0.07)
        twins.both('hold', () => flat.hold(id, !some.held), () => hand.hold(id, !some.held)) // prettier-ignore
      else if (act < 0.09)
        twins.both('change', () => flat.change(id, { mass: 2, radius: 5 }), () => hand.change(id, { mass: 2, radius: 5 })) // prettier-ignore
      else if (act < 0.12) {
        const to = layer === 0 ? other : 0
        // Whether there is room, only the 2D world knows in a filled solid.
        if (flat.isFree([x, y], some.radius - 0.02, { layer: to })) {
          const byHand = hand as RunningWorld
          if (twins.both('layer', () => flat.change(id, { layer: to }), () => byHand['changeAt'](id, {}, heightOf(to)))) meets('other layer') // prettier-ignore
        }
      } else if (act < 0.14) {
        const at: XY = [d.between(-200, 200), d.between(-200, 200)]
        if (flat.isFree(at, some.radius, id))
          twins.both('place', () => flat.place(id, { at, velocity: [1, 2], spin: 90 }), () => hand.place(id, { at: up(at, layer), velocity: [1, 2, 0], spin: [0, 0, 90] })) // prettier-ignore
      } else if (act < 0.16) {
        const saves = [flat, hand].map((world) => JSON.parse(JSON.stringify(world.save())) as ReturnType<World['save']>)
        for (const world of [flat, hand]) world.step()
        // The way of the judge would begin elsewhere.
        flat.load(saves[0]!)
        hand.load(saves[1]!)
        meets('load')
      } else if (act < 0.2) {
        const by: XY = [d.between(-300, 300), d.between(-300, 300)]
        // The way of a ball that passes a filled solid begins inside of it.
        if (flat.isFree([x, y], some.radius - 0.02, { layer }))
          twins.both('ahead', () => flat.ahead([x, y], by, some.radius, id), () => hand.ahead(up([x, y], layer), up(by), some.radius, id), (one) => one && eventByHand(one)) // prettier-ignore
      } else if (act < 0.22) {
        const id = d.pick([...places.keys()])
        const on = !flat.isOn(id)
        // The filled ones say no if a ball is in them.
        if (!on || !['island', 'door'].includes(id)) twins.both('switch', () => flat.switch(id, on), () => hand.switch(id, on)) // prettier-ignore
      }
    }
    if (watch) assert.equal(watch.step(), undefined, when)
    else flat.step()
    hand.step()
    twins.compare(when)
    for (const { solid } of flat.hits) meets(solid)
    for (const { what, solid } of flat.crossings) {
      meets(what)
      if (what !== 'pass') meets(solid)
    }
    for (const _ of flat.ballHits) meets('ball')
    for (const _ of flat.pushedHits) meets('crates')
  }
}
