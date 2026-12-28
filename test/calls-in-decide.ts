// The scene and the calls for calls-in-decide.slow.test.ts and calls-in-force.slow.test.ts: what the game may call while it is asked, and what counts as the same.
import assert from 'node:assert/strict'
import type { World, SavedWorld, Sensor, Solid, XYZ } from '../src/index.ts'
import { box, pushed } from './pushed-shapes.ts'
import { dice, flipper, open, post, R, sensor, solid, state, STEP, STILL, wall } from './support.ts'

const Z = 20
const at = (x: number, y: number): XYZ => [x, y, Z]
/** The balls, in the order in which they come onto the table. */
export const [RINGER, FLYER, HELD, LYING, TARGET, AT_THE_EYE] = [1, 2, 3, 4, 6, 7]
/** So many steps run before the bell rings, so that balls lie, solids move, and sensors know who is inside. */
const WARM = 3
const FAST = 4
/** What a ball with 4 m/s flies in one step, in mm. */
const WAY = FAST * 1000 * STEP

/** Where a ball starts that touches the wall at `x` in the step of the bell, after this share of it. */
const before = (x: number, share: number): number => x - 2 - R - WAY * (WARM + share)

const gateNew: Solid = solid('new', wall([[300, -60], [300, 60]], 2)) // prettier-ignore

function solids(ring: () => void): (Solid | Sensor)[] {
  return [
    solid('bell', wall([[-400, -50], [-400, 50]]), { decide: () => (ring(), 'bounce') }), // prettier-ignore
    solid('room', wall([[-600, -600], [600, -600], [600, 600], [-600, 600], [-600, -600]])), // prettier-ignore
    solid('post', post(200, 200)),
    // When the bell rings, FLYER is half a step away from this one, and ball 5 from the place of the next one.
    solid('drop', wall([[0, -60], [0, 60]], 2)), // prettier-ignore
    solid('gate', wall([[0, 100], [0, 160]], 2)), // prettier-ignore
    sensor('eye', wall([[0, 300], [0, 360]], 10)), // prettier-ignore
    sensor('eye2', wall([[-300, 200], [-300, 260]], 10)), // prettier-ignore
    solid('slide', wall([[-200, -200], [-100, -200]]), { motion: { is: 'slide', along: [0, 1, 0] } }), // prettier-ignore
    solid('turn', wall([[100, -200], [200, -200]]), { motion: { is: 'turn', at: [150, -200, 0] } }), // prettier-ignore
    solid('carried', wall([[-20, -300], [20, -300]]), { motion: { is: 'carried', at: [0, -300, 0] } }), // prettier-ignore
    solid('spare', wall([[280, -300], [320, -300]]), { motion: { is: 'carried', at: [300, -300, 0] } }), // prettier-ignore
    flipper('bat', -200, 400, 1),
    // One stands in the way of nobody, one slides against the post when the bell rings, and one is off.
    pushed('crate', [100, 420], box(-20, -20, 20, 20)),
    pushed('slider', [207 - WAY * (WARM + 0.5) - 23, 300], box(-20, -20, 20, 20), { r: 3 }),
    solid('stop', wall([[209, 270], [209, 330]], 2)), // prettier-ignore
    pushed('off', [-100, 420], box(-20, -20, 20, 20)),
  ]
}

export interface Scene {
  readonly physics: World
  /** What the game does before each step. */
  readonly drive: () => void
}

export function scene(ring: (physics: World) => void = () => {}, share = 0): Scene {
  let rung = false
  let count = 0
  const physics: World = open(
    solids(() => {
      if (rung || count <= WARM) return
      rung = true
      ring(physics)
    }),
    STILL,
    12,
  )
  physics.switch('gate', false)
  physics.switch('spare', false)
  physics.switch('off', false)
  physics.push('slider', [FAST, 0, 0])
  physics.add(state(at(-395 + R + 1000 * STEP * share, 0)))
  physics.add(state([before(0, 0.5), 0, Z], [FAST, 0, 0]))
  physics.add(state(at(-200, 5)))
  physics.add(state(at(205 + R, 200)))
  physics.add(state([before(0, 0.5), 130, Z], [FAST, 0, 0]))
  physics.add(state(at(400, 0)))
  // Goes into the eye in the step of the bell.
  physics.add(state([-10 - WAY * (WARM + 0.5), 330, Z], [FAST, 0, 0]))
  physics.hold(HELD, true)
  const drive = (): void => {
    if (count === WARM) physics.push(RINGER, [-1, 0, 0])
    if (share === 0) {
      // A call before this may have taken a solid away.
      tried(() => physics.aim('slide', count * 2))
      tried(() => physics.aim('turn', count * 1.5))
      tried(() => {
        const { at: [x, y], angle } = physics.where('carried') // prettier-ignore
        physics.carry('carried', { at: [x + 1, y], angle: angle + 1 })
      })
    }
    if (count === WARM - 1) physics.power('bat', true, 0.002)
    count++
  }
  return { physics, drive }
}

/** The next step is the one in which the bell rings. */
export function readyScene(ring?: (physics: World) => void, share?: number): Scene {
  const ready = scene(ring, share)
  for (let i = 0; i < WARM; i++) {
    ready.drive()
    ready.physics.step()
  }
  ready.drive()
  return ready
}

/** Everything that a game can see after a step. */
export const seenNow = (physics: World): unknown => {
  const { balls, hits, crossings, pushedHits, ballHits, events, strained, freed, gravity, drag, ballBounce, ballGrip } = physics
  const moving = ['slide', 'turn', 'carried', 'spare', 'bat'].map((id) => tried(() => [physics.moved(id), physics.blocked(id)]))
  const places = ['carried', 'spare', 'crate', 'slider', 'off'].map((id) => tried(() => physics.where(id)))
  return structuredClone({
    balls,
    hits,
    crossings,
    pushedHits,
    ballHits,
    events,
    strained,
    freed,
    gravity,
    drag,
    ballBounce,
    ballGrip,
    moving,
    places,
  })
}

/** What a call gives back, or the error that it throws. */
export function tried(call: () => unknown): unknown {
  try {
    return { gives: structuredClone(call()) }
  } catch (error) {
    return { error: (error as Error).message, isClear: /\nFix: /.test((error as Error).message) }
  }
}

type Call = (physics: World) => unknown
export type Case = (
  | /** Changes nothing. The answer is that of now, or of the last step. */ { readonly reads: Call }
    /** Counts from this moment on. */
  | { readonly now: Call }
  /** Counts from the next step on. */
  | { readonly next: Call }
  /** Has no meaning in a step, so it must be a clear error. */
  | { readonly refused: Call }
) & {
  /** About the ball or the solid of this hit. It is also right if it counts from right after the bounce. */
  readonly ofTheHit?: true
  /** It has to do with time or with solids that move, so it is only compared at the first moment of a step. */
  readonly onlyFirst?: true
}
export const callOf = (one: Case): Call =>
  'reads' in one ? one.reads : 'now' in one ? one.now : 'next' in one ? one.next : one.refused

let kept: SavedWorld | null = null
/** A game that was saved between two steps, for `load`. */
export function prepare(): void {
  const { physics, drive } = scene()
  drive()
  physics.step()
  kept = physics.save()
}

const NEW = state(at(300, 300), [0, FAST, 0])

/** At least one for each name in the interface. A name with a word behind it is another case of the same method. */
export const cases: Record<string, Case> = {
  is2D: { reads: ({ is2D }) => is2D },
  balls: { reads: ({ balls }) => balls },
  solids: { reads: ({ solids }) => solids.map(({ id, shapes }) => ({ id, shapes })) },
  hits: { reads: ({ hits }) => hits, onlyFirst: true },
  crossings: { reads: ({ crossings }) => crossings, onlyFirst: true },
  pushedHits: { reads: ({ pushedHits }) => pushedHits, onlyFirst: true },
  ballHits: { reads: ({ ballHits }) => ballHits, onlyFirst: true },
  events: { reads: ({ events }) => events, onlyFirst: true },
  strained: { reads: ({ strained }) => strained, onlyFirst: true },
  freed: { reads: ({ freed }) => freed, onlyFirst: true },
  gravity: { reads: ({ gravity }) => gravity },
  'gravity, set': { next: (physics) => void (physics.gravity = [0, -3, 0]) },
  drag: { reads: ({ drag }) => drag },
  'drag, set': { next: (physics) => void (physics.drag = 2) },
  ballBounce: { reads: ({ ballBounce }) => ballBounce },
  'ballBounce, set': { now: (physics) => void (physics.ballBounce = 0.9) },
  ballGrip: { reads: ({ ballGrip }) => ballGrip },
  'ballGrip, set': { now: (physics) => void (physics.ballGrip = 0.7) },
  force: { reads: ({ force }) => typeof force },
  'force, set': { next: (physics) => void (physics.force = () => [0, 5, 0]) },
  'put a new one': { now: (physics) => physics.put(gateNew) },
  'put, the same id': { now: (physics) => physics.put(solid('drop', wall([[30, -60], [30, 60]], 2))) }, // prettier-ignore
  remove: { now: (physics) => physics.remove('drop') },
  'remove, the bell': { now: (physics) => physics.remove('bell'), ofTheHit: true },
  'remove, a moving one': { now: (physics) => physics.remove('slide') },
  'remove, a sensor': { now: (physics) => physics.remove('eye') },
  'switch off': { now: (physics) => physics.switch('drop', false) },
  'switch on': { now: (physics) => physics.switch('gate', true) },
  'switch off, the bell': { now: (physics) => physics.switch('bell', false), ofTheHit: true },
  'switch off, a sensor': { now: (physics) => physics.switch('eye', false) },
  'switch off, a carried one': { now: (physics) => physics.switch('carried', false) },
  'switch on, a carried one': { now: (physics) => physics.switch('spare', true) },
  aim: { next: (physics) => physics.aim('slide', 7) },
  'aim, a turn': { next: (physics) => physics.aim('turn', 3) },
  // From where they are now it is slow enough, but not from where they will be at the end of this step.
  'aim, too fast': { next: (physics) => physics.aim('slide', -45) },
  'carry, too fast': { next: (physics) => physics.carry('carried', { at: [-46.5, -300], angle: 4 }) },
  carry: { next: (physics) => physics.carry('carried', { at: [10, -300], angle: 5 }) },
  where: { reads: (physics) => physics.where('carried'), onlyFirst: true },
  jump: { now: (physics) => physics.jump('spare', { at: [300, 60], angle: 30 }) },
  'where, a pushed one': { reads: (physics) => ['crate', 'slider', 'off'].map((id) => physics.where(id)), onlyFirst: true },
  'jump, a pushed one': { now: (physics) => physics.jump('off', { at: [300, 60], angle: 0 }) },
  'switch off, a pushed one': { now: (physics) => physics.switch('slider', false) },
  'switch on, a pushed one': { now: (physics) => physics.switch('off', true) },
  'push, a pushed one': { now: (physics) => physics.push('slider', [2, 1, 0]) },
  pull: { next: (physics) => physics.pull('crate', [20, 5, 0]) },
  power: { next: (physics) => physics.power('bat', false) },
  'power, later': { next: (physics) => physics.power('bat', false, 0.006) },
  isOn: { reads: (physics) => ['drop', 'gate', 'spare', 'off'].map((id) => physics.isOn(id)) },
  isPowered: { reads: (physics) => physics.isPowered('bat'), onlyFirst: true },
  moved: { reads: (physics) => ['slide', 'turn', 'bat'].map((id) => physics.moved(id)), onlyFirst: true },
  blocked: { reads: (physics) => ['slide', 'turn', 'carried', 'bat'].map((id) => physics.blocked(id)), onlyFirst: true },
  ball: { reads: (physics) => physics.ball(FLYER) },
  add: { now: (physics) => physics.add({ ...NEW, tag: 'new' }) },
  'add, in the way': { now: (physics) => physics.add(state(at(-30, 130))) },
  place: { now: (physics) => physics.place(FLYER, state(at(100, 0), [0, FAST, 0], [100, 0, 0])) },
  'place, before a wall': { now: (physics) => physics.place(TARGET, state(at(-2 - R - 3, 40), [FAST, 0, 0])) },
  'place, the ball of the hit': { now: (physics) => physics.place(RINGER, state(at(300, 100), [0, 2, 0])), ofTheHit: true },
  'place, a held one': { now: (physics) => physics.place(HELD, state(at(300, 0), [0, 1, 0])) },
  'place, in a solid': { now: (physics) => physics.place(FLYER, state(at(0, 0))) },
  push: { now: (physics) => physics.push(FLYER, [2, 1, 0]) },
  'push, back': { now: (physics) => physics.push(FLYER, [-2 * FAST, 0, 0]) },
  'push, the ball of the hit': { now: (physics) => physics.push(RINGER, [-1, 1, 0]), ofTheHit: true },
  'change the tag': { now: (physics) => physics.change(FLYER, { tag: 'blue' }) },
  'change the size': { now: (physics) => physics.change(FLYER, { radius: 16 }) },
  'change the weight': { now: (physics) => physics.change(TARGET, { mass: 3 }) },
  'change the bounce': { now: (physics) => physics.change(FLYER, { bounce: 0.2, grip: 0.5 }) },
  'change the gravity': { next: (physics) => physics.change(FLYER, { gravity: [0, 2, 0] }) },
  'change whom it ignores': { now: (physics) => physics.change(FLYER, { ignores: [''] }) },
  'change the size, the ball of the hit': { now: (physics) => physics.change(RINGER, { radius: 12 }), ofTheHit: true },
  'change the bounce, the ball of the hit': { now: (physics) => physics.change(RINGER, { bounce: 0.5 }), ofTheHit: true },
  hold: { now: (physics) => physics.hold(FLYER, true) },
  'hold, the ball of the hit': { now: (physics) => physics.hold(RINGER, true), ofTheHit: true },
  'let go': { now: (physics) => physics.hold(HELD, false) },
  take: { now: (physics) => physics.remove(FLYER) },
  'remove, a ball at a sensor': { now: (physics) => physics.remove(AT_THE_EYE) },
  'remove, the ball of the hit': { now: (physics) => physics.remove(RINGER), ofTheHit: true },
  isFree: {
    reads: (physics) =>
      [[-30, 0], [0, 0], [100, 0], [300, 0], [-200, 0], [0, 130]].map(([x, y]) => physics.isFree(at(x!, y!), R, TARGET)), // prettier-ignore
  },
  room: { reads: (physics) => [0, 50, 100, 300].map((x) => physics.room(at(x, 0), R, FLYER)) },
  ahead: {
    reads: (physics) => [
      physics.ahead(at(-160, 0), [600, 0, 0], R, RINGER),
      physics.ahead(at(-200, 130), [600, 0, 0], R),
      physics.ahead(at(-150, -100), [0, -200, 0], R),
      physics.ahead(at(300, -100), [0, 400, 0], R),
      physics.ahead(at(100, 300), [0, 400, 0], R),
    ],
  },
  fit: { reads: (physics) => [physics.fit(at(0, 0), R), physics.fit(at(100, 0), R), physics.fit(at(-560, 0), 20, R)] },
  touching: { reads: (physics) => [LYING, FLYER, HELD].map((ball) => physics.touching(ball)) },
  wake: { now: (physics) => physics.wake() },
  step: { refused: (physics) => physics.step() },
  // What is in a save is compared by its own test: only the game that it gives counts.
  save: { now: (physics) => typeof physics.save() },
  load: { now: (physics) => physics.load(kept!), ofTheHit: true },
}

/** Another number of events cuts the way of a solid into other pieces, so the last digit may differ. */
export const ROUNDING = 1e-9

/** The first place where two values differ, or null. */
export function difference(got: unknown, want: unknown, most: number, path = ''): string | null {
  if (Object.is(got, want) || got === want) return null
  if (typeof got === 'number' && typeof want === 'number' && Math.abs(got - want) <= most) return null
  if (got && want && typeof got === 'object' && typeof want === 'object') {
    for (const key of new Set([...Object.keys(got), ...Object.keys(want)])) {
      const found = difference(got[key as never], want[key as never], most, `${path}.${key}`)
      if (found) return found
    }
    return null
  }
  return `${path.slice(1)} is ${JSON.stringify(got)}, and not ${JSON.stringify(want)}`
}

export interface Played {
  readonly answers: unknown[]
  /** After each step. */
  readonly seen: unknown[]
}

/** From the step of the bell on. `after` runs one time, right after that step. */
export function play(physics: World, drive: () => void, steps: number, after: () => void = () => {}): unknown[] {
  return Array.from({ length: steps }, (_, step) => {
    if (step > 0) drive()
    physics.step()
    if (step === 0) after()
    return seenNow(physics)
  })
}

export const isClear = (answer: unknown): boolean => (answer as { isClear?: boolean }).isClear === true

// With seed 16 the press strains ball 2 on the fifth step. The sixth rings the bell again without a strain.
export function strainedInside(where: 'decide' | 'force', reload: boolean): void {
  const d = dice(16)
  const inside: World['strained'][] = []
  const decide = (): 'bounce' => {
    if (where === 'decide') inside.push(physics.strained)
    return 'bounce'
  }
  const physics: World = open(
    [
      solid('bell', wall([[-500, 0], [-500, 100]]), { decide }), // prettier-ignore
      solid('cup', wall([[-60, 60], [-60, -30], [0, -60], [60, -30], [60, 60]]), { bounce: 0.9 }), // prettier-ignore
      solid('press', wall([[-52, 80], [52, 80]], 5, 0, 60), { bounce: 0.9, motion: { is: 'slide', along: [0, 1, 0] } }), // prettier-ignore
    ],
    [0, -1, -9.7],
    8,
  )
  if (where === 'force') physics.force = () => (inside.push(physics.strained), null)
  const beside = state([-495 + R, 50, R], [-1, 0, 0])
  physics.add(beside)
  for (let i = 0; i < 6; i++) {
    const place: XYZ = [d.between(-40, 40), d.between(-25, 55), R]
    if (physics.isFree(place, R)) physics.add(state(place, [d.between(-8, 8), d.between(-8, 8), 0]))
  }
  for (let step = 1; step <= 6; step++) {
    if (step === 6 && reload) {
      physics.load(JSON.parse(JSON.stringify(physics.save())))
      assert.equal(physics.strained, null)
    }
    tried(() => physics.aim('press', physics.moved('press') - d.between(1, 40)))
    physics.place(1, beside)
    inside.length = 0
    physics.step()
    assert.ok(inside.length > 0, `no ${where} on step ${step}`)
    for (const value of inside) assert.equal(value, null, `inside ${where} on step ${step}`)
    if (step === 5) {
      assert.equal(physics.strained?.ball, 2)
      const expected = [13.499254, -32.565286, 10.984267]
      for (const [i, value] of physics.strained.at.entries()) assert.ok(Math.abs(value - expected[i]!) < 1e-5)
    } else assert.equal(physics.strained, null, `after step ${step}`)
  }
}
