// The scenes of the bench: from one ball on a normal table to a hundred in one pile. Each one plays itself, and always in the same way.
import type { createWorld, NewBall, Sensor, Solid, World, XY, XYZ } from '../src/index.ts'
import { box, pushed } from '../test/pushed-shapes.ts'
import { dice, flipper, floor, post, R, SLOPE, sensor, solid, state, wall } from '../test/support.ts'

export type Create = typeof createWorld

export interface Scene {
  /** How many steps one play has. */
  readonly steps: number
  /** Builds the world, with everything in it. */
  readonly build: (create: Create) => World
  /** Before each step: what the game does. */
  readonly play: (world: World, step: number) => void
  /** The time of `play` counts, and not that of the step. */
  readonly timesCalls?: true
}

function open(create: Create, solids: readonly (Solid | Sensor)[], gravity: XYZ = SLOPE): World {
  const world = create()
  world.gravity = gravity
  for (const one of solids) world.put(one)
  return world
}

/** Balls at random free places. */
function scatter(
  world: World,
  count: number,
  [left, low, right, high]: readonly [number, number, number, number],
  speed: number,
): void {
  const d = dice(count)
  for (let i = 0, tries = 0; i < count; tries++) {
    if (tries > 200_000) throw new Error('There is no more room.')
    const at: XYZ = [d.between(left, right), d.between(low, high), R + 0.01]
    if (!world.isFree(at, R)) continue
    world.add(state(at, [d.between(-speed, speed), d.between(-speed, speed), 0]))
    i++
  }
}

/** A curve through these angles, in short straight pieces. */
const bow = (x: number, y: number, radius: number, from: number, to: number, pieces: number): XY[] =>
  Array.from({ length: pieces + 1 }, (_, i): XY => {
    const angle = ((from + ((to - from) * i) / pieces) * Math.PI) / 180
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)]
  })

/** A pinball table with about 90 solids: lanes, posts, bumpers, targets, a ramp, gates, a disc, sensors, and two flippers. */
function tableSolids(): (Solid | Sensor)[] {
  const kick = (away: number) =>
    ({ decide: ({ speed }: { speed: number }) => (speed > 0.15 ? away + speed / 2 : 'bounce') }) as const
  const mirrored = (id: string, path: readonly XY[], more: Partial<Solid> = {}, r = 4): Solid[] => [
    solid(`${id} left`, wall(path, r), more),
    solid(`${id} right`, wall(path.map(([x, y]): XY => [-x, y]).reverse(), r), more),
  ]
  const at = (count: number, make: (i: number) => Solid | Sensor): (Solid | Sensor)[] =>
    Array.from({ length: count }, (_, i) => make(i))
  return [
    floor(-280, -120, 280, 1100),
    ...mirrored('side', [[-260, -60], [-260, 760]], {}, 5), // prettier-ignore
    solid('top', { is: 'arc', at: [0, 760], radius: 260, start: 0, sweep: 180, thick: 10, bottom: 0, top: 60 }),
    ...mirrored('lane', [[-222, 330], [-222, 185], [-100, 118]]), // prettier-ignore
    ...mirrored('sling', [[-180, 330], [-180, 235], [-125, 200], [-180, 330]], { bounce: { slow: 0.8, fast: 0.5 }, ...kick(1.5) }), // prettier-ignore
    ...mirrored('guide', bow(-200, 560, 60, -80, 80, 12), { bounce: 0.6 }),
    flipper('left', -92, 100, 1),
    flipper('right', 92, 100, -1),
    ...at(3, (i) => solid(`bumper${i}`, post([-70, 70, 0][i]!, [760, 760, 660][i]!, 28), kick(1.2))),
    ...at(5, (i) => solid(`top post${i}`, post(-120 + i * 60, 900, 6), { bounce: 0.7 })),
    ...at(12, (i) =>
      solid(`peg${i}`, post(-150 + (i % 6) * 60, 430 + Math.floor(i / 6) * 70 + (i % 2) * 20, 5), { bounce: 0.75 }),
    ),
    ...at(
      10,
      (i) =>
      solid(`target${i}`, wall([[-248 + (i % 2) * 496, 380 + i * 32], [-248 + (i % 2) * 496, 404 + i * 32]], 3), { decide: () => 'bounce' }), // prettier-ignore
    ),
    ...at(4, (i) => solid(`gate${i}`, wall([[-120 + i * 60 + 8, 860], [-60 + i * 60 - 8, 860]], 1.5), { decide: ({ away }) => (away[1] > 0 ? 'pass' : 'bounce') })), // prettier-ignore
    solid('ramp', { is: 'road', width: 44, side: 22, path: bow(120, 560, 90, -60, 80, 14).map(([x, y], i): XYZ => [x, y, Math.min(60, i * 6)]) }), // prettier-ignore
    solid('spinner', wall([[-30, 580], [30, 580]], 2), { motion: { is: 'turn', at: [0, 580, 0] } }), // prettier-ignore
    solid('swing', wall([[-215, 660], [-160, 660]], 2), { motion: { is: 'hinge', at: [-215, 660, 0], stops: [-60, 60], tipMass: 0.1 } }), // prettier-ignore
    solid('lift', wall([[150, 700], [190, 700]], 3), { motion: { is: 'slide', along: [0, 0, 1] } }), // prettier-ignore
    ...at(24, (i) => sensor(`light${i}`, post(-200 + (i % 8) * 57, 300 + Math.floor(i / 8) * 230, 12))),
    sensor('drain', wall([[-250, -80], [250, -80]], 5)), // prettier-ignore
  ]
}

const START: readonly XYZ[] = [0, 1, 2, 3, 4, 5].map((i): XYZ => [-125 + i * 50, 960 - Math.abs(i - 2.5) * 12, R + 0.01])
const ballAt = (at: XYZ, step: number): NewBall => state(at, [0.9 - (step % 7) * 0.3, -0.4 - (step % 5) * 0.4, 0])

function table(balls: number, steps: number): Scene {
  /** The step of the last press. Of each world its own, so that several games can run in turns. */
  const pressedAt = new WeakMap<World, number>()
  return {
    steps,
    build(create) {
      const world = open(create, tableSolids())
      for (let i = 0; i < balls; i++) world.add(ballAt(START[i]!, i))
      return world
    },
    play(world, step) {
      const pressed = pressedAt.get(world) ?? 0
      const mustPress = world.balls.some(({ y, x, vy }) => y < 150 && y > 60 && vy < 0.2 && Math.abs(x) < 95)
      if (mustPress && step > pressed + 40) {
        pressedAt.set(world, step)
        world.power('left', true, 0.0007)
        world.power('right', true, 0.0021)
      }
      if (step === pressed + 24) {
        world.power('left', false)
        world.power('right', false)
      }
      world.aim('spinner', world.moved('spinner') + 2)
      if (step % 480 < 60) world.aim('lift', Math.min(50, world.moved('lift') + 2))
      else if (step % 480 >= 240) world.aim('lift', Math.max(0, world.moved('lift') - 2))
      for (const { id, y, vx, vy } of world.balls) {
        // Nothing may stay in a corner of the table, because that costs less than a game.
        if (step % 60 === 0 && Math.abs(vx) + Math.abs(vy) < 0.05) world.push(id, [0.4, 1.5, 0])
        if (y > -70) continue
        const at = START.find((place) => world.isFree(place, R))
        if (at) world.place(id, ballAt(at, step))
      }
    },
  }
}

/** A closed room with two flippers. spread: on a level floor. pile: on a slope, and the balls come to rest. shaken: the same, but all of them get pushes again and again. */
/**
 * How the balls of one fall come to lie is chance, and so is what it costs: the last digit of a number makes another pile. So a scene can play many
 * games, one after the other, and each one but the first begins with other small pushes. An odd number, so that measure.ts finds the middle of a game
 * in the middle of the play.
 */
function crowd(balls: number, steps: number, kind: 'spread' | 'pile' | 'shaken', games = 1): Scene {
  const isPile = kind === 'pile'
  const fill = (world: World): void => scatter(world, balls, [-220, isPile ? 20 : 200, 220, isPile ? 600 : 970], isPile ? 0.1 : 2)
  return {
    steps: steps * games,
    build(create) {
      const world = open(create, [
        floor(-300, -50, 300, 1050),
        solid('room', wall([...box(-250, 0, 250, 1000), [-250, 0]], 5, 0, 80), { bounce: 0.6 }),
        flipper('left', -100, 150, 1),
        flipper('right', 100, 150, -1),
        ...[-160, 0, 160].map((x, i) => solid(`post${i}`, post(x, 700, 25), { bounce: 0.9 })),
      ])
      world.gravity = kind === 'spread' ? [0, 0, -9.81] : SLOPE
      fill(world)
      return world
    },
    play(world, step) {
      if (step > 0 && step % steps === 0) {
        for (const { id } of world.balls) world.remove(id)
        fill(world)
        const d = dice(step)
        for (const { id } of world.balls) world.push(id, [d.between(-0.1, 0.1), d.between(-0.1, 0.1), 0])
      }
      if (isPile) return
      if (step % 48 === 0) for (const side of ['left', 'right']) world.power(side, step % 96 === 0)
      if (step % 120 !== 0) return
      const each = dice(step + 1)
      for (const { id } of world.balls)
        world.push(id, [each.between(-2, 2), kind === 'spread' ? each.between(-2, 2) : each.between(0, 4), 0])
    },
  }
}

/** 120 things that balls push, on a level floor, as pins or crates. */
function pins(steps: number, isMoving: boolean): Scene {
  const within = box(-480, -480, 480, 980)
  return {
    steps,
    build(create) {
      const solids = [floor(-600, -600, 600, 1200), solid('room', wall([...box(-500, -500, 500, 1000), [-500, -500]], 5, 0, 60))]
      for (let i = 0; i < 120; i++) {
        const at: XY = [-385 + (i % 12) * 70, 100 + Math.floor(i / 12) * 70]
        const [corners, r]: [XY[], number] =
          i % 3 === 0 ? [[[0, 0]], 15] : i % 3 === 1 ? [box(-12, -8, 12, 8), 4] : [bow(0, 0, 14, 0, 240, 2), 5]
        solids.push(pushed(`pin${i}`, at, corners, { r, mass: 0.6, brake: 0.05, within }))
      }
      const world = open(create, solids, [0, 0, -9.81])
      for (let i = 0; i < 3; i++)
        world.add(state([-200 + i * 190, -100, R + 0.01], isMoving ? [0.2 - i * 0.15, 4, 0] : [0, 0, 0]))
      return world
    },
    play(world, step) {
      if (!isMoving || step % 160 !== 0) return
      const each = dice(step + 1)
      for (let i = 0; i < 120; i++) world.push(`pin${i}`, [each.between(-1.5, 1.5), each.between(-1.5, 1.5), 0])
      for (const { id } of world.balls) world.push(id, [each.between(-3, 3), each.between(-3, 3), 0])
    },
  }
}

/** 24 carried walls that go around in circles, and a disc that turns under the balls. */
const CARRIED = 24
const MIDDLE = (i: number): XY => [-250 + (i % 6) * 100, 150 + Math.floor(i / 6) * 180]
const carried: Scene = {
  steps: 960,
  build(create) {
    const parts = Array.from({ length: CARRIED }, (_, i) => {
      const [x, y] = MIDDLE(i)
      const path: XY[] = i % 2 ? [[x - 15, y], [x + 15, y]] : [[x - 12, y - 8], [x, y + 8], [x + 12, y - 8]] // prettier-ignore
      return solid(`carried${i}`, wall(path, 4), { motion: { is: 'carried', at: [x, y, 0] } })
    })
    const disc = bow(0, 420, 330, 0, 345, 23)
    const world = open(create, [
      solid('disc', { is: 'floor', z: 0, outline: disc }, { motion: { is: 'turn', at: [0, 420, 0] } }),
      floor(-1000, -1000, 1000, 1800),
      solid('room', wall([...box(-330, 90, 330, 750), [-330, 90]], 5, 0, 60), { bounce: 0.7 }),
      ...parts,
    ].map((one) => (one.id === 'floor' ? { ...one, shapes: [{ is: 'floor', z: -2, outline: box(-1000, -1000, 1000, 1800) }] } : one)) as Solid[]) // prettier-ignore
    scatter(world, 10, [-250, 170, 250, 700], 1.5)
    return world
  },
  play(world, step) {
    world.aim('disc', world.moved('disc') + 0.4)
    for (let i = 0; i < CARRIED; i++) {
      const [x, y] = MIDDLE(i)
      const angle = (step * (1.5 + (i % 4) * 0.5) * Math.PI) / 180
      const { at, angle: turned } = world.where(`carried${i}`)
      const to: XY = [x + 25 * Math.sin(angle), y + 25 * (1 - Math.cos(angle))]
      const way: XY = [to[0] - at[0], to[1] - at[1]]
      const share = Math.min(1, 4 / Math.max(1e-9, Math.hypot(...way)))
      world.carry(`carried${i}`, { at: [at[0] + way[0] * share, at[1] + way[1] * share], angle: turned + (i % 3) - 1 })
    }
    if (step % 120 !== 0) return
    const each = dice(step + 1)
    for (const { id } of world.balls) world.push(id, [each.between(-2, 2), each.between(-2, 2), 0])
  },
}

/** What a game asks for in each step, around 60 figures that it moves. The time of the calls counts, and not that of the step. */
const FIGURES = 60
const PLACE = (i: number): XY => [-270 + (i % 10) * 60, 100 + Math.floor(i / 10) * 90]
const figure = (i: number): Solid =>
  solid(`figure${i}`, wall([[PLACE(i)[0] - 9, PLACE(i)[1]], [PLACE(i)[0] + 9, PLACE(i)[1]]], 4), { motion: { is: 'carried', at: [...PLACE(i), 0] } }) // prettier-ignore
const calls = (build: (create: Create) => World, play: Scene['play']): Scene => ({ steps: 480, timesCalls: true, build, play })
const figures = (create: Create): World => {
  const world = open(create, [floor(-600, -600, 600, 1200), ...Array.from({ length: FIGURES }, (_, i) => figure(i))])
  for (let i = 0; i < 6; i++) world.add(state([-200 + i * 70, -100, R + 0.01]))
  return world
}

/** Three long ramps and four curves that are drawn with very many pieces. */
const RAMPS = 3
const START_OF = (i: number): XYZ => [-150 + i * 150, 20, R + 0.5]
const ramps: Scene = {
  steps: 1440,
  build(create) {
    const roads = Array.from({ length: RAMPS }, (_, i) => {
      const path = Array.from({ length: 90 }, (_, n): XYZ => {
        const share = n / 89
        return [-150 + i * 150 + 40 * Math.sin(share * 9), share * 900, 70 * Math.sin(share * Math.PI) ** 2]
      })
      return solid(`road${i}`, { is: 'road', path, width: 48, side: 25 })
    })
    const curves = Array.from({ length: 4 }, (_, i) =>
      solid(`curve${i}`, wall(bow(-225 + i * 150, 960, 70, 0, 180, 60), 3), { bounce: 0.4 }),
    )
    const world = open(create, [floor(-400, -300, 400, 1300), ...roads, ...curves])
    for (let i = 0; i < RAMPS; i++) world.add(state(START_OF(i), [0.3, 3, 0]))
    return world
  },
  play(world, step) {
    for (const { id, x, y } of world.balls) {
      if (step % 360 !== 0 && y > -100 && Math.abs(x) < 380) continue
      const at = START_OF((id + step) % RAMPS)
      if (world.isFree(at, R)) world.place(id, state(at, [0.3 - (step % 3) * 0.2, 2.6 + (step % 5) * 0.3, 0]))
    }
  },
}

/**
 * Curves that are exactly round, which the scenes above do not have: a loop, a round wall, a bent channel hardly wider than the ball, and a hill. On each of
 * them, a ball rolls again and again.
 */
const CHANNEL = 90
const channelSide = (radius: number): Solid =>
  solid(
    `channel${radius}`,
    { is: 'arc', at: [250, 300], radius, start: 0, sweep: 270, thick: 6, bottom: 0, top: 40 },
    { bounce: 0.3 },
  )
const ON_CURVES: readonly NewBall[] = [
  state([-250, 40, R + 0.6], [0, 3.6, 0]),
  state([0, 300 - 118 + R, R + 0.01], [2.6, 0, 0]),
  state([250 + CHANNEL, 300, R + 0.01], [0, 2.8, 0]),
  state([-120, 40, R + 0.6], [0, 2.7, 0]),
]
const curves: Scene = {
  steps: 1440,
  build(create) {
    const road = { is: 'road', angle: 90, width: 44, side: 20 } as const
    const world = open(create, [
      floor(-500, -300, 900, 1300),
      solid('loop', { ...road, at: [-250, 0, 0.5], pieces: [{ go: 150 }, { up: 360, radius: 80, shift: 55 }, { go: 250 }] }, { bounce: 0.3 }),
      solid('hill', { ...road, at: [-120, 0, 0.5], pieces: [{ go: 100 }, { up: 25, radius: 200 }, { up: -50, radius: 200 }, { up: 25, radius: 200 }, { go: 100 }] }, { bounce: 0.3 }),
      solid('round', { is: 'arc', at: [0, 300], radius: 121, start: 0, sweep: 360, thick: 6, bottom: 0, top: 40 }, { bounce: 0.5 }),
      channelSide(CHANNEL + R + 3.5),
      channelSide(CHANNEL - R - 3.5),
    ]) // prettier-ignore
    for (const one of ON_CURVES) world.add(one)
    return world
  },
  play(world, step) {
    // Each a little faster or slower than before, so that not one way decides for all.
    if (step % 120 !== 0) return
    const share = 1 + (((step / 120) % 5) - 2) * 0.04
    world.balls.forEach(({ id }, i) => {
      const { at, velocity } = ON_CURVES[i] as ReturnType<typeof state>
      world.place(id, state(at, [velocity[0] * share, velocity[1] * share, 0]))
    })
  },
}

/** The room of a crowd with these sensors. */
function sensing(base: Scene, sensors: readonly Sensor[]): Scene {
  const build = (create: Create): World => {
    const world = base.build(create)
    for (const one of sensors) world.put(one)
    return world
  }
  return { ...base, build }
}

/** Small ones in rows, and a ball is in one now and then. */
const LIGHTS = Array.from({ length: 60 }, (_, i) =>
  sensor(`light${i}`, post(-225 + (i % 10) * 50, 100 + Math.floor(i / 10) * 160, 12)),
)
/** An area made of many bars side by side, over most of the room. */
const AREA = sensor('area', Array.from({ length: 40 }, (_, i) => wall([[-230, 200 + i * 15], [230, 200 + i * 15]], 15))) // prettier-ignore

/** Each kind of call alone, so that a slow one is not hidden behind the others. */
const CALLS: Readonly<Record<string, Scene>> = {
  'calls-carry': calls(figures, (world, step) => {
    for (let i = 0; i < 30; i++) {
      const [x, y] = PLACE(i)
      world.carry(`figure${i}`, { at: [x + (step % 9), y], angle: step % 7 })
    }
  }),
  'calls-jump': calls(figures, (world, step) => {
    for (let i = 30; i < 40; i++) {
      const [x, y] = PLACE(i)
      world.switch(`figure${i}`, false)
      world.jump(`figure${i}`, { at: [x + (step % 9), y], angle: step % 7 })
      world.switch(`figure${i}`, true)
    }
  }),
  'calls-balls': calls(figures, (world, step) => {
    for (let i = 0; i < 10; i++) {
      const id = world.add({ at: [220, -100, 60], velocity: [0, 0, 1], tag: 'extra' })
      world.place(id, state([220, -160, 60]))
      world.change(id, { mass: 1 + (step % 2) })
      world.push(id, [0, 0, 1])
      if (world.ball(id)!.id !== id) throw new Error('This is another ball.')
      world.remove(id)
    }
  }),
  'calls-look': calls(figures, (world) => {
    for (const { id } of world.balls) world.ball(id)
    for (let i = 0; i < FIGURES; i++) world.where(`figure${i}`)
    world.isFree([220, -100, 60], R)
  }),
  // With something in the world that balls push, each new solid is tried out first.
  'calls-put': calls(
    (create) => {
      const world = figures(create)
      world.put(pushed('crate', [0, -300], box(-9, -9, 9, 9), { mass: 1, brake: 0.05, within: box(-500, -500, 500, -200) }))
      return world
    },
    (world, step) => {
      world.remove(`figure${step % FIGURES}`)
      world.put(figure(step % FIGURES))
    },
  ),
}

export const scenes: Readonly<Record<string, Scene>> = {
  'one-ball': table(1, 2400),
  'six-balls': table(6, 1440),
  '40-spread': crowd(40, 720, 'spread'),
  '40-pile': crowd(40, 720, 'pile', 7),
  '40-shaken': crowd(40, 720, 'shaken'),
  '100-spread': crowd(100, 240, 'spread'),
  '100-pile': crowd(100, 240, 'pile'),
  '100-shaken': crowd(100, 240, 'shaken'),
  '100-lights': sensing(crowd(100, 240, 'spread'), LIGHTS),
  'one-in-area': sensing(crowd(1, 720, 'spread'), [AREA]),
  '100-in-area': sensing(crowd(100, 240, 'spread'), [AREA]),
  'pins-moving': pins(480, true),
  'pins-rest': pins(480, false),
  carried,
  ramps,
  curves,
  ...CALLS,
}
