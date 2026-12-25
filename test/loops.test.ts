// Roads in pieces: loops, half pipes, hills, and ramps that are exactly round. A ball needs the speed of theory, loses nothing where two pieces meet, and
// never gets through. LONG=1 fires many more shots.
import assert from 'node:assert/strict'
import test from 'node:test'
import { lineOf, type Road, type RoadPiece, type Shape, type Solid, type World, type XYZ } from '../src/index.ts'
import { Play } from '../src/play.ts'
import { gapTo, sectionsOf } from '../src/testing/reference.ts'
import { Watch } from '../src/testing/watch.ts'
import { ballOf, dice, energyOf, open, R, solid, state, STEP, STILL } from './support.ts'

const SHOTS = process.env['LONG'] ? 1500 : 120
const G = 9.81
const DOWN: XYZ = [0, 0, -G]
const DEGREES = 180 / Math.PI

type PieceRoad = Extract<Road, { pieces: readonly RoadPiece[] }>

/** Starts at the origin and goes to larger y. */
const road = (pieces: readonly RoadPiece[], more: Partial<PieceRoad> = {}): PieceRoad => ({
  is: 'road',
  at: [0, 0, 0],
  angle: 90,
  width: 60,
  side: 0,
  pieces,
  ...more,
})
const steel = (shapes: Shape | readonly Shape[], more: Partial<Solid> = {}): Solid =>
  solid('loop', shapes, { bounce: 0.2, grip: 0, ...more })
/** Spin of a ball that rolls on a level floor with this speed to larger y. */
const rolling = (v: number): XYZ => [((-v * 1000) / R) * DEGREES, 0, 0]

const LOOP = 150
/** For the middle of the ball, in meters. */
const WAY = (LOOP - R) / 1000

/** Rolls or slides into most of a loop. How far is it from the wall at most, how high does it come, and does it get around? */
function goAround(v: number, grip: number): { off: number; high: number; isAround: boolean } {
  const physics = open([steel(road([{ go: 100 }, { up: 300, radius: LOOP }]), { grip })], DOWN)
  physics.add(state([0, 60, R], [0, v, 0], grip ? rolling(v) : undefined))
  let [off, high] = [0, 0]
  for (let i = 0; i < 1500; i++) {
    physics.step()
    const { y, z } = ballOf(physics)
    if (y < 100 && high < LOOP) continue
    high = Math.max(high, z)
    off = Math.max(off, LOOP - R - Math.hypot(y - 100, z - LOOP))
    const isAround = y < 100 && z < LOOP
    if (isAround || off > 20) return { off, high, isAround }
  }
  return { off, high, isAround: false }
}

for (const [name, grip, factor] of [
  // At the top it needs v² = g · way, and energy tells the speed below. A rolling ball also has 2/5 of that in its spin.
  ['slides', 0, 5],
  ['rolls', 1, 27 / 7],
] as const)
  test(`a ball that ${name} needs the speed of theory for a loop, and falls off below it`, () => {
    const theory = Math.sqrt(factor * G * WAY)
    const enough = goAround(theory * 1.01, grip)
    assert.ok(enough.isAround && enough.off < 0.6, `${enough.off} mm off the wall`)
    // A little too slow, it leaves the wall just before the top, and lands on it again behind.
    const less = goAround(theory * 0.99, grip).off
    assert.ok(less > 2, `only ${less} mm off the wall`)
    assert.ok(!goAround(theory * 0.93, grip).isAround)
  })

test('a ball that is too slow for a loop falls off where theory says', () => {
  for (const share of [0.75, 0.85, 0.93]) {
    const v = Math.sqrt(5 * G * WAY) * share
    // It leaves where the wall no longer has to push: v² - 2g · way · (1 - cos a) = -g · way · cos a. Then it flies.
    const cosine = (2 - (v * v) / (G * WAY)) / 3
    const rises = (-G * WAY * cosine * (1 - cosine * cosine)) / (2 * G)
    const theory = R + (WAY * (1 - cosine) + rises) * 1000
    const { high } = goAround(v, 0)
    assert.ok(Math.abs(high - theory) < 1, `${high} instead of ${theory} mm`)
  }
})

test('a ball leaves a round hill at 48 degrees', () => {
  const physics = open([steel(road([{ go: 50 }, { up: -90, radius: 300 }]))], DOWN)
  physics.add(state([0, 49.9, R], [0, 0.01, 0]))
  // It leaves where the cosine is 2/3, and flies on with v² = g · way · 2/3.
  const [way, cosine, sine] = [(300 + R) / 1000, 2 / 3, Math.sqrt(5) / 3]
  const [v, low] = [Math.sqrt(G * way * cosine), -290]
  const falls = way * cosine - (low + 300) / 1000
  const seconds = (Math.sqrt((v * sine) ** 2 + 2 * G * falls) - v * sine) / G
  const theory = 50 + (way * sine + v * cosine * seconds) * 1000
  let before = ballOf(physics)
  for (let i = 0; i < 2000 && ballOf(physics).z > low; i++) {
    before = { ...ballOf(physics) }
    physics.step()
  }
  const { y, z } = ballOf(physics)
  const found = before.y + ((y - before.y) * (before.z - low)) / (before.z - z)
  assert.ok(Math.abs(found - theory) < 3, `it comes down at ${found} instead of ${theory} mm`)
})

test('a ball swings in a half pipe, and loses nothing', () => {
  const pipe = steel(road([{ up: 90, radius: 200 }, { go: 300 }, { up: 90, radius: 200 }], { at: [0, 0, 200], slope: -90 }), { grip: 1 }) // prettier-ignore
  const floorAt = lineOf({ ...(pipe.shapes[0] as PieceRoad), pieces: [{ up: 90, radius: 200 }] }).at(-1)!
  assert.ok(Math.abs(floorAt.at[2]) < 1e-9 && Math.abs(floorAt.slope) < 1e-9)
  const physics = open([pipe], DOWN)
  physics.add(state([0, 350, R], [0, 1.2, 0], rolling(1.2)))
  const before = energyOf(physics, DOWN)
  let [low, high] = [Infinity, -Infinity]
  for (let i = 0; i < 20 / STEP; i++) {
    physics.step()
    low = Math.min(low, ballOf(physics).y)
    high = Math.max(high, ballOf(physics).y)
  }
  assert.ok(low < 100 && high > 600, `from ${low} to ${high}`)
  assert.ok(Math.abs(energyOf(physics, DOWN) / before - 1) < 0.003, `${energyOf(physics, DOWN) / before}`)
})

test('no ball feels the place where two pieces meet', () => {
  const d = dice(5)
  for (let i = 0; i < SHOTS; i++) {
    const v = d.pick([d.between(0.3, 3), d.between(3, 25)])
    const grip = d.pick([0, 0.6])
    // Only bends that press the ball on, without gravity. So it touches all the way, and only a fault can cost energy.
    const pieces = Array.from({ length: 3 }, (): RoadPiece => {
      const [up, radius] = [d.between(5, 70), d.between(40, 400)]
      const more = d.pick([{}, { width: d.between(60, 90) }])
      return d.next() < 0.3 ? { go: d.between(5, 90), ...more } : { up, radius, ...(up * radius > 3000 && more) }
    })
    const it = road([{ go: 100 }, ...pieces, { go: 100 }])
    const physics = open([steel(it, { grip })])
    physics.add(state([d.between(-15, 15), d.between(5, 95), R], [0, v, 0], grip ? rolling(v) : undefined))
    const before = energyOf(physics, STILL)
    const end = lineOf(it).at(-1)!
    const way = [0, Math.cos(end.slope / DEGREES), Math.sin(end.slope / DEGREES)] as const
    let isThrough = false
    for (let k = 0; k < 6000 && !isThrough; k++) {
      physics.step()
      const { y, z } = ballOf(physics)
      isThrough = (y - end.at[1]) * way[1] + (z - end.at[2]) * way[2] > 0 && Math.hypot(y - end.at[1], z - end.at[2]) < v * 5 + 20
    }
    const what = `ball ${i} with ${v} m/s on ${JSON.stringify(it)}`
    assert.ok(isThrough, `${what} did not come out`)
    const loss = 1 - energyOf(physics, STILL) / before
    assert.ok(Math.abs(loss) < 5e-4, `${what} lost ${loss}`)
  }
})

/** Loops beside each other and with walls, waves, a pipe that gets narrow, and a hill. */
const PARK: Solid[] = [
  steel(road([{ go: 80 }, { up: 360, radius: 120, shift: 70 }, { go: 80 }, { up: -40, radius: 100 }], { side: 25 })),
  solid('wave', road([{ up: 40, radius: 90 }, { up: -80, radius: 90, shift: 40 }, { up: 40, radius: 90, width: 30 }], { at: [250, 0, 0], side: 20 })), // prettier-ignore
  solid('pipe', road([{ up: 90, radius: 80, width: 90 }, { go: 60 }, { up: 100, radius: 60, width: 50 }], { at: [-250, 0, 90], slope: -90 })), // prettier-ignore
  solid('round', road([{ up: 360, radius: 70 }], { at: [120, 300, 0], angle: 0, width: 80, side: 10 })),
  solid('funnel', [0, 1, 2, 3, 4, 5].map((i): Shape => {
    const corner = (k: number, r: number, z: number): XYZ => [-50 + Math.cos((k * Math.PI) / 3) * r, 350 + Math.sin((k * Math.PI) / 3) * r, z]
    return { is: 'floor', outline: [corner(i, 90, 50), corner(i + 1, 90, 50), corner(i + 1, 20, 0), corner(i, 20, 0)] }
  })),
] // prettier-ignore

test('hard shots at every edge and every place where two pieces meet', () => {
  const d = dice(31)
  const physics = open(PARK, DOWN)
  const faults: string[] = []
  const roads = PARK.flatMap(({ shapes }) => shapes).filter(
    (shape): shape is PieceRoad => shape.is === 'road' && shape.pieces !== undefined,
  )
  let count = 0
  for (let i = 0; i < SHOTS * 6; i++) {
    const [left, right, leftTop, rightTop] = d.pick(sectionsOf(d.pick(roads)))(d.pick([0, 1, d.next(), d.next()]))
    const [a, b] = d.pick([[left, right], [left, leftTop], [right, rightTop]] as const) // prettier-ignore
    const share = d.pick([0, 1, d.next()])
    const [way, far, speed] = [d.direction(), d.between(30, 80), d.between(0.5, 25)]
    const at = a.map((from, k) => from + (b[k]! - from) * share + d.between(-13, 13) - way[k]! * far) as unknown as XYZ
    for (const { id } of physics.balls) physics.remove(id)
    if (physics.room(at, R) < 0) continue
    physics.add(state(at, way.map((x) => x * speed) as unknown as XYZ)) // prettier-ignore
    const watch = new Watch(physics, PARK)
    const before = energyOf(physics, DOWN)
    for (let k = 0; k < 30; k++) {
      const fault = watch.step() ?? (physics.strained ? 'the solver gave up' : undefined)
      if (fault) faults.push(`shot ${i}, step ${k}: ${fault}`)
      if (energyOf(physics, DOWN) > before + 0.001) faults.push(`shot ${i}, step ${k}: energy from nothing`)
      if (fault) break
    }
    count++
  }
  assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${count} shots`)
  assert.ok(count > SHOTS * 4)
})

/** Balls that once were found too late: in a round bend that is hardly wider than the ball, the nearest place of an edge jumps. */
const NARROW: [PieceRoad, number, XYZ, XYZ][] = [
  [
    road([{ up: 360, radius: 49.68574971985072, shift: 77.92855617016797 }], {
      angle: 48.36123492568731,
      width: 74.36282838694751,
      side: 16.915990063920617,
    }),
    R,
    [-9.56926323964, 1.72111219671, 27.07036906629],
    [43.52438397615, -25.16838336554, -20.38498707608],
  ],
  [
    road([{ up: 338.29666785430163, radius: 13.5, shift: -5.512795219908992, width: 55.994801479391754 }], {
      angle: 193.33604350686073,
      slope: 72.55860689096153,
      width: 77.2591186966747,
    }),
    9.725498631363735,
    [-2.25831320821, 46.16602115904, 5.78181020205],
    [3.01529761054, -0.94484576753, -0.9806587323],
  ],
]

test('no ball gets into the edge of a narrow bend that also goes to a side', () => {
  for (const [shape, radius, at, velocity] of NARROW) {
    const solids = [steel(shape, { bounce: 0.5 })]
    const physics = open(solids, [0, 0, 0])
    physics.add({ ...state(at, velocity), radius })
    const watch = new Watch(physics, solids)
    for (let k = 0; k < 10; k++) assert.equal(watch.step(), undefined, `step ${k}`)
  }
})

test('40 balls go through a loop at once', () => {
  const solids = [
    steel(road([{ go: 1100 }, { up: 360, radius: 150, shift: 90 }, { go: 1500 }], { width: 80, side: 60 }), { grip: 0.2 }),
  ]
  const physics = open(solids, DOWN, 40)
  for (let i = 0; i < 40; i++)
    physics.add(state([i % 2 ? 18 : -18, 1050 - Math.floor(i / 2) * 50, R], [0, 6 + (i % 7) / 10, 0], rolling(6)))
  const gap = gapTo(solids[0]!)
  for (let k = 0; k < 1.2 / STEP; k++) {
    physics.step()
    assert.ok(!physics.strained, `step ${k}: the solver gave up`)
    for (const ball of physics.balls) {
      const deep = R - gap([ball.x, ball.y, ball.z])
      assert.ok(deep < 0.01, `step ${k}: ${deep} mm inside`)
      for (const other of physics.balls)
        if (other !== ball)
          assert.ok(Math.hypot(ball.x - other.x, ball.y - other.y, ball.z - other.z) > 2 * R - 0.01, `step ${k}`)
    }
  }
  const through = physics.balls.filter(({ x, y }) => x < -30 && y > 1100).length
  assert.ok(through > 20, `only ${through} came through`)
})

test('balls pile up in a round pipe and come to rest', () => {
  const solids = [
    solid('pipe', road([{ up: 180, radius: 90 }], { at: [0, 0, 90], slope: -90, width: 90, side: 0 }), { bounce: 0.3, grip: 0.4 }), // prettier-ignore
    ...[-45, 45].map(
      (x, i) =>
      solid(`end ${i}`, { is: 'floor', outline: [[x, -10, -10], [x, 190, -10], [x, 190, 200], [x, -10, 200]] }), // prettier-ignore
    ),
  ]
  const physics = open(solids, DOWN, 12)
  for (let i = 0; i < 12; i++) physics.add(state([((i % 3) - 1) * 28, 60 + (i % 4) * 15, 40 + i * 29]))
  const watch = new Watch(physics, solids)
  for (let k = 0; k < 4 / STEP; k++) assert.equal(watch.step(), undefined, `step ${k}`)
  assert.equal(physics.balls.filter(({ z }) => z > 0).length, 12)
  for (const { vx, vy, vz } of physics.balls) assert.ok(Math.hypot(vx, vy, vz) < 0.02)
})

const BLOCK: Shape = { is: 'block', corners: [[-300, 0]], round: 10, bottom: 0, top: 20 }

/** Everything that a game can see of these steps. */
function story(physics: World, steps: number): string[] {
  return Array.from({ length: steps }, () => (physics.step(), JSON.stringify([physics.balls, physics.hits])))
}

test('a game that is saved in the middle of a loop goes on with the same bits, and questions change nothing', () => {
  const start = (solids: readonly Solid[]): World => {
    const physics = open(solids, DOWN, 3)
    for (const [x, y, v] of [[0, 10, 4], [4, 75, 6], [-2, 42, 5]] as const) physics.add(state([x, y, R], [0.1, v, 0], rolling(v))) // prettier-ignore
    return physics
  }
  const [one, other] = [start(PARK), start(PARK)]
  story(one, 20)
  story(other, 20)
  for (let k = 0; k < 40; k++) {
    const saved = JSON.parse(JSON.stringify(one.save()))
    other.load(saved)
    other.room([10, 200, 60], R)
    other.ahead([0, 10, R], [0, 900, 0], R)
    assert.deepEqual(story(other, 3), story(one, 3), `saved at step ${20 + k * 3}`)
  }
})

test('a road that moves carries its balls', () => {
  const swing: Solid = steel(road([{ up: 180, radius: 100 }], { at: [0, 0, 100], slope: -90, width: 80, side: 30 }), {
    grip: 0.5,
    motion: { is: 'turn', at: [0, 100, 0], axis: [0, 0, 1] },
  })
  const physics = open([swing], DOWN)
  physics.add(state([0, 100, R + 0.01]))
  const watch = new Watch(physics, [swing])
  for (let k = 0; k < 480; k++) {
    physics.aim('loop', k / 4)
    assert.equal(watch.step(), undefined, `step ${k}`)
  }
  assert.ok(Math.hypot(ballOf(physics).x, ballOf(physics).y - 100) < 60)
})

test('Play draws a ball that rolls through a loop where it is, and turned as far as it rolled', () => {
  const physics = open([steel(road([{ go: 100 }, { up: 330, radius: LOOP }]), { grip: 1 })], DOWN)
  const v = 4
  const id = physics.add(state([0, 60, R], [0, v, 0], rolling(v)))
  const play = new Play(physics)
  const room = LOOP - R
  // Between two steps, it is drawn on the straight line, and the wall bends away from that by the first number. The engine itself lets the ball
  // follow a bend in short hops, up to the second one.
  const most = ((v * 1000) / 240) ** 2 / (8 * room) + 0.07
  let [rounds, last, drawn] = [0, 0, 0]
  for (let picture = 0; picture < 400; picture++) {
    // A little more often than steps, so that Play sees each of them. It only guesses the turning of a step that it did not see.
    play.go(0.0037)
    const { at, turned } = play.ball(id)!
    const [, y, z] = at
    if (y < 100 && z < LOOP && last < 180) continue
    const place = (Math.atan2(y - 100, LOOP - z) * DEGREES + 360) % 360
    if (place > 325 || place < last) break
    last = place
    const off = room - Math.hypot(y - 100, z - LOOP)
    assert.ok(off > -0.01 && off < most, `${off} mm off its way at ${place} degrees`)
    // Without slipping, it turns as far as its middle goes. The engine lets it slip by less than a thousandth of the way in a bend.
    const rolled = ((40 + (room * place) / DEGREES) / R) * DEGREES
    const turn = -2 * Math.atan2(turned[0], turned[3]) * DEGREES
    const wrong = Math.abs(((turn - rolled + 180 + 3600) % 360) - 180)
    assert.ok(wrong < 0.5 + rolled / 1000, `turned by ${turn} instead of ${rolled} degrees at ${place}`)
    rounds = Math.max(rounds, rolled / 360)
    drawn++
  }
  assert.ok(drawn > 15 && rounds > 9, `only ${drawn} pictures and ${rounds} turns`)
})

test('the last point of its line says where the next road starts', () => {
  const up = road([{ go: 100 }, { up: 30, radius: 200 }, { go: 50, width: 40 }])
  const end = lineOf(up).at(-1)!
  assert.deepEqual([end.slope, end.width], [30, 40])
  const [y, z] = [100 + 200 * 0.5 + 50 * Math.cos(30 / DEGREES), 200 * (1 - Math.cos(30 / DEGREES)) + 25]
  assert.ok(Math.hypot(end.at[0], end.at[1] - y, end.at[2] - z) < 1e-9, `${end.at}`)
  // A road from there is the same surface as one more straight piece.
  const far: XYZ = [0, end.at[1] + 100 * Math.cos(30 / DEGREES), end.at[2] + 50]
  const physics = open([steel([up, { is: 'road', path: [end.at, far], width: 40, side: 0 }])])
  physics.add(state([0, 50, R], [0, 4, 0]))
  const before = energyOf(physics, STILL)
  for (let k = 0; k < 17; k++) physics.step()
  assert.ok(ballOf(physics).y > end.at[1], `only at ${ballOf(physics).y}`)
  assert.ok(Math.abs(energyOf(physics, STILL) / before - 1) < 2e-4)
})

test('a ball rolls down a funnel into its hole', () => {
  const physics = open(PARK.slice(-1), DOWN)
  physics.add(state([20, 350, 60 + R], [0, 0.4, 0]))
  let k = 0
  while (ballOf(physics).z > -50 && k++ < 2000) physics.step()
  const { x, y, z } = ballOf(physics)
  assert.ok(z <= -50 && Math.hypot(x + 50, y - 350) < 30, `${x}, ${y}, ${z}`)
})

const wrong: Record<string, [Shape, RegExp]> = {
  'no pieces': [road([]), /pieces/],
  'a piece of no kind': [road([{} as RoadPiece]), /piece 0.*two kinds/],
  'a piece of both kinds': [road([{ go: 5, up: 5, radius: 5 } as RoadPiece]), /two kinds/],
  'an unknown field': [road([{ go: 5, shift: 5 } as RoadPiece]), /shift/],
  'a way back': [road([{ go: -5 }]), /go of piece 0.* is -5/],
  'no bend': [road([{ up: 0, radius: 50 }]), /piece 0.* too short/],
  'more than a loop': [road([{ up: 400, radius: 50 }]), /360/],
  'a radius below 0': [road([{ up: -90, radius: -50 }]), /radius/],
  'walls that meet': [road([{ up: 90, radius: 50 }], { side: 50 }), /piece 0.* too tight[^]*less `side`/],
  'a loop that runs into itself': [road([{ up: 360, radius: 150, shift: 30 }]), /runs into itself[^]*more `shift`[^]*60 mm/],
  'a loop without a shift in a road': [
    road([{ go: 100 }, { up: 360, radius: 150 }, { go: 100 }]),
    /runs into itself at \[0, 100, 0\]/,
  ],
  'two halves of a loop with too little shift': [
    road([{ go: 100 }, { up: 180, radius: 150, shift: 10 }, { up: 180, radius: 150, shift: 10 }, { go: 100 }]),
    /runs into itself[^]*more `shift`[^]*60 mm/,
  ],
  'a loop that ends a little too early': [road([{ go: 100 }, { up: 359.9, radius: 150 }, { go: 100 }]), /runs into itself/],
  'a loop like a drop, which crosses itself away from its ends': [
    road([{ go: 100 }, { up: 90, radius: 100 }, { up: 180, radius: 60 }, { up: 90, radius: 100 }, { go: 200 }]),
    /runs into itself/,
  ],
  'a flat loop': [road([{ go: 100 }, { up: 180, radius: 80 }, { go: 50 }, { up: 180, radius: 80 }, { go: 200 }]), /runs into itself/], // prettier-ignore
  'a loop with too little shift where it crosses itself': [
    road([{ go: 100 }, { up: 90, radius: 100, shift: 60 }, { up: 180, radius: 60 }, { up: 90, radius: 100 }, { go: 200 }]),
    /runs into itself/,
  ],
  'two loops that go through each other': [
    road([{ go: 60 }, { up: 360, radius: 80, shift: 65 }, { go: 60 }, { up: 360, radius: 80, shift: -65 }, { go: 60 }]),
    /runs into itself/,
  ],
  'two rounds on each other': [
    road([
      { up: 360, radius: 150 },
      { up: 360, radius: 150 },
    ]),
    /runs into itself/,
  ],
  'a list in place of a number': [road([{ go: [5] as unknown as number }]), /go of piece 0.* is .*[^]*use a number/],
  'an object in place of a number': [road([{ go: {} as number }]), /go of piece 0.* is .*[^]*use a number/],
  'yes in place of a number': [road([{ go: true as unknown as number }]), /go of piece 0.* is .*[^]*use a number/],
  'a list as its slope': [road([{ go: 5 }], { slope: [3, 4] as unknown as number }), /slope of the road is 3,4/],
  'a list as its width': [road([{ go: 5 }], { width: [50] as unknown as number }), /width of the road is 50[^]*use a number/],
  'a list in its place': [road([{ go: 5 }], { at: [[0], 0, 0] as unknown as XYZ }), /"at" needs 3 numbers/],
  'longer than the numbers are exact': [road([{ go: 1e12 }]), /go of piece 0.* 1000000000000[^]*to 1000000/],
  'too far away': [road([{ go: 5 }], { at: [0, -1e12, 0] }), /a number of at is -1000000000000/],
  'hardly there': [road([{ go: 1e-300 }]), /go of piece 0.* is 1e-300/],
  'hardly a bend': [road([{ up: 1e-9, radius: 50 }]), /piece 0.* too short/],
  'hardly wide': [road([{ go: 5 }], { width: 1e-9 }), /width/],
  'walls that nobody sees': [road([{ go: 5 }], { side: 1e-9 }), /side/],
  'a floor that is higher than numbers are exact': [{ is: 'floor', outline: [[0, 0, 1e160], [9, 0, 0], [0, 9, 0]] }, /a number of outline is 1e\+160/], // prettier-ignore
  'too far to a side': [
    road([{ up: 20, radius: 50, shift: 100 }]),
    /piece 0.* too short or too tight: its edges go 100 mm to a side, and 8\.727 is too little/,
  ],
  'no width': [road([{ go: 50 }], { width: 0 }), /width/],
  'a piece without width': [road([{ go: 50, width: 0 }]), /width of piece 0.* is 0/],
  'text instead of a number': [road([{ go: '5' as unknown as number }]), /go/],
  'a floor without heights': [{ is: 'floor', outline: [[0, 0], [9, 0], [0, 9]] } as unknown as Shape, /"outline" needs 3 numbers[^]*x, y, z/], // prettier-ignore
  'a floor with one height too many': [{ is: 'floor', z: 0, outline: [[0, 0, 5], [9, 0, 0], [0, 9, 0]] } as unknown as Shape, /outline/], // prettier-ignore
  'a leaning floor with a fold': [{ is: 'floor', outline: [[0, 0, 0], [90, 0, 0], [90, 90, 0], [10, 1, 90]] }, /not flat/], // prettier-ignore
  'a floor that is not flat': [{ is: 'floor', outline: [[0, 0, 0], [90, 0, 0], [90, 90, 5], [0, 90, 0]] }, /not flat/], // prettier-ignore
  'a leaning floor with corners on one line': [{ is: 'floor', outline: [[0, 0, 0], [45, 0, 45], [90, 0, 90]] }, /on one line/], // prettier-ignore
  'a leaning floor of two corners': [{ is: 'floor', outline: [[0, 0, 0], [45, 0, 45]] }, /on one line/], // prettier-ignore
  'a leaning floor with a dent': [{ is: 'floor', outline: [[90, 0, 90], [20, 20, 20], [0, 90, 0], [0, 0, 0]] }, /dent/], // prettier-ignore
}
for (const [name, [shape, message]] of Object.entries(wrong))
  test(`refused, with a repair: ${name}`, () => {
    assert.throws(
      () => open([steel(shape)]),
      (error: Error) => message.test(error.message) && /\nFix: /.test(error.message),
    )
  })

test('a floor that leans may have rounded corners, and corners on a side', () => {
  const floor = (...outline: XYZ[]): Solid => steel({ is: 'floor', outline })
  open([floor([0, 0, 0], [50, 0, 5], [90, 0, 9], [90, 90, 9], [0, 90, 0])])
  open([floor([50, 0, 5], [90, 0, 9], [90, 90, 9], [0, 90, 0], [0, 0, 0])])
  open([floor([0, 0, 0], [90, 0, 0], [90, 90, 0.15], [0, 90, 0])])
  assert.throws(() => open([floor([0, 0, 0], [90, 0, 0], [90, 90, 0.5], [0, 90, 0])]), /not flat/)
})

test('a road may pass beside, over, and under itself', () => {
  for (const pieces of [
    // A drop with its shift at the top, a flat loop that ends before its start, and an S that never comes back.
    [{ go: 100 }, { up: 90, radius: 100 }, { up: 180, radius: 60, shift: 60 }, { up: 90, radius: 100 }, { go: 200 }],
    [{ go: 100 }, { up: 180, radius: 80 }, { go: 400 }, { up: 180, radius: 80 }, { go: 100 }],
    [{ go: 100 }, { up: 180, radius: 80 }, { go: 100 }, { up: -180, radius: 80 }, { go: 100 }],
    [{ go: 200 }, { up: 30, radius: 100 }, { up: -210, radius: 60 }, { go: 300 }],
    [
      { up: 180, radius: 40 },
      { up: 180, radius: 40 },
    ],
    [
      { up: 360, radius: 80, shift: 60 },
      { up: 360, radius: 80, shift: 60 },
    ],
  ] satisfies RoadPiece[][])
    open([steel(road(pieces))])
})

test('what an error says as a repair works', () => {
  const narrow = (shift: number): Solid => steel(road([{ up: 90, radius: 60, shift, width: 60 }], { width: 20 }))
  let most = 0
  assert.throws(
    () => open([narrow(50)]),
    (error: Error) => (most = Number(/and ([\d.]+) is too little/.exec(error.message)![1]) - 20) > 0,
  )
  open([narrow(most - 0.01)])
  assert.throws(() => open([narrow(most + 0.01)]))
  const loop = (shift: number): Solid => steel(road([{ go: 100 }, { up: 360, radius: 150, shift }, { go: 100 }]))
  open([loop(60)])
  open([loop(-60)])
  assert.throws(() => open([loop(-59.9)]))
})

test('roads that only seem to run into themselves are taken', () => {
  // A closed drum, in one piece or in many, and a tube.
  open([steel(road([{ up: 360, radius: 50 }]))])
  open([steel(road([{ go: 90 }, { up: 180, radius: 50 }, { go: 90 }, { up: 90, radius: 50 }, { up: 90, radius: 50 }]))])
  // Its last piece is so short that the one before ends almost at the start.
  open([
    steel(
      road([
        { up: 0.1, radius: 50 },
        { up: 359.8, radius: 50 },
        { up: 0.1, radius: 50 },
      ]),
    ),
  ])
  // Waves come to the same height again and again.
  open([steel(road([{ go: 50 }, { up: 20, radius: 300 }, { up: -40, radius: 300 }, { up: 20, radius: 300 }, { go: 50 }]))])
  // Two rounds beside each other, and one that comes back above itself.
  open([
    steel(
      road([
        { up: 360, radius: 80, shift: 60 },
        { up: 360, radius: 80, shift: 60 },
      ]),
    ),
  ])
  open([steel(road([{ go: 300 }, { up: 180, radius: 50 }, { go: 300 }]))])
})

test('a funnel whose corners are rounded to whole tenths of a mm holds a ball', () => {
  const [count, round] = [8, (x: number): number => Math.round(x * 10) / 10]
  const corner = (i: number, radius: number, z: number): XYZ => {
    const angle = (i * 2 * Math.PI) / count
    return [round(Math.cos(angle) * radius), round(Math.sin(angle) * radius), z]
  }
  const shapes = Array.from({ length: count }, (_, i): Shape => ({
    is: 'floor',
    outline: [corner(i, 200, 100), corner(i + 1, 200, 100), corner(i + 1, 30, 40), corner(i, 30, 40)],
  }))
  const physics = open([steel(shapes, { grip: 0.2 })], DOWN)
  physics.add({ at: [120, 0, 110], velocity: [0, 0.6, 0] })
  let k = 0
  while (ballOf(physics).z > 0 && k++ < 4000) {
    physics.step()
    const { x, y, z } = ballOf(physics)
    // The narrowest place of the funnel at this height, without its hole.
    const inside = Math.cos(Math.PI / count) * (30 + ((z - 40) / 60) * 170)
    assert.ok(Math.hypot(x, y) < inside || z < 60, `step ${k}: through the wall at ${[x, y, z]}`)
  }
  assert.ok(ballOf(physics).z <= 0 && k > 100, `after ${k} steps at ${ballOf(physics).z}`)
})

test('a pushed solid may not reach a bend, whichever comes first', () => {
  const block: Solid = solid('block', BLOCK, {
    motion: { is: 'pushed', at: [-300, 0, 0], weight: 1, brake: 0.3, within: [[-400, -100], [10, -100], [10, 200], [-400, 200]] },
  }) // prettier-ignore
  const ramp = steel(road([{ go: 80 }, { up: 30, radius: 200 }]))
  assert.throws(() => open([block, ramp]), /pushed against a bend[^]*Fix: /)
  assert.throws(() => open([ramp, block]), /pushed against a bend[^]*Fix: /)
  // Beside it, above it, and against a straight piece.
  open([block, steel(road([{ go: 80 }, { up: 30, radius: 200 }], { at: [100, 0, 0] }))])
  open([block, steel(road([{ go: 80 }, { up: 30, radius: 200 }], { at: [0, 0, 30] }))])
  open([block, steel(road([{ go: 80 }]))])
  // Under the back of a loop, up to where the floor bends up. The loop comes down beside the area.
  const loop = road([{ go: 260 }, { up: 360, radius: 80, shift: -120 }, { go: 100 }], { at: [-20, -59.5, 0] })
  open([block, steel(loop)])
  assert.throws(() => open([block, steel({ ...loop, at: [-20, -61, 0] } as Shape)]), /pushed against a bend/)
  // Nobody knows where one that moves will be.
  const turning = steel(road([{ up: 30, radius: 200 }], { at: [900, 0, 0] }), { motion: { is: 'turn', at: [0, 0, 0] } })
  assert.throws(() => open([block, turning]), /pushed against a bend[^]*build this road along a `path`/)
  assert.throws(() => open([turning, block]), /pushed against a bend[^]*build this road along a `path`/)
})
