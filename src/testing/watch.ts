// Watches a running world with its own geometry (reference.ts) and says when a ball is inside of something, or went through it.
// It follows each ball along the exact way that the solver tells about the inside of the step (inside-step.ts), and also checks that this way
// can be true (honest.ts). watch-blind.test.ts plays broken solvers that it must find.
import type { AnySolid2D, Ball2D, Layers, World2D } from '../base/api-2d.ts'
import type { AnySolid, Ball, Solid, World } from '../base/api.ts'
import type { XY, XYZ } from '../base/units.ts'
import { lieAbout, ROUNDED } from './honest.ts'
import { type MomentInStep, type MomentInStep2D, wayInStep } from './inside-step.ts'
import { no } from '../base/errors.ts'
import { checkWorld } from '../base/world.ts'
import { checkOptions } from './options.ts'
import { gapTo, standing } from './reference.ts'
import { STEP } from '../base/limits.ts'
import { copyOfSolid } from '../world/copy.ts'
import { throughPushed, type Through } from './through-pushed.ts'
import { outsideOf, portionOf, reachOf } from './watch-bounds.ts'

/** Steps in which the solver may give up in one scene. Everything stands still for 4 ms then, which nobody sees. */
export const MOST_STRAINED = 5

/** Deeper than this is a fault, in mm. A ball may be put 0.01 deep, see `isFree`, and two geometries never agree to the last digit. */
const DEEP = 0.0105
/** A ball that passed a solid has left it when it is this far away, in mm. From then on, the solid is there again. The solver uses 0.1, and
 * two geometries differ a little. With much more, a ball that comes back from a rail close behind a gate would not be seen. */
const LEFT = 0.105
/** A ball that turns is at most this far from what it touches, in mm. */
const TOUCHES = 0.05
/** Between two touches, a ball that lies on a solid that can move hops up to this high, in mm. The solver solves all balls on such a solid together, also
 * one that is in the air just now, see `LIES_ON` in solver/motor.ts. And a flipper that reaches its stop gives its speed to such a ball. */
const LIES = 0.1
/** Chosen: the hops of a fast ball in a small round wall get so high, in mm. Seen: 0.2 with 3.7 m/s and a radius of 55 mm. */
const HOPS = 0.3
/** So long after its last touch, in seconds, the push of a coil may still be made right, see `portionOf`. */
const MADE_RIGHT = 0.0006
/** To feel in which direction a surface lies, in mm. */
const APART = 1e-3
/** Turns slower than this need no reason, besides gravity, in mm per second. */
const TURNS = 0.01
/** Chosen: a ball may get the energy for so much height from nothing, in mm. Seen: 0.3 for one that rolls to and fro in a corner or an arc, with up to 20 m/s². */
const HEIGHT = 0.5
/** And this share of its speed squared. The most in 40,000 games with fast balls in wedges was half of it. */
const SHARE = 1.5e-3
/** The way is looked at at least this often, in mm. */
const STRIDE = 0.5
/** Chosen: along a wall, so many looks are 500 m in one step. Who asks for more gets an answer, and no test that never ends. */
const MOST_LOOKS = 1e6
/** Chosen: so often is it asked in one step if two solids are in each other. For a crate of 30 mm, that is a way of 15 m. */
const MOST_PLACES = 1000

interface Watched {
  /** As the world or the options have it. */
  readonly given: AnySolid | AnySolid2D
  /** The same, or for one of a 2D world, one that stands up high. */
  readonly solid: Solid
  /** Is it on this layer? In a 3D world, everything is on layer 0. */
  readonly isOn: (layer: number) => boolean
  /** Distance from the solid that stands at q. `middle` is where a 'carried' or 'pushed' one is. */
  readonly gap: (point: XYZ, q: number, middle?: XY) => number
  readonly reach: number
  readonly outside: (point: XYZ) => number
  /** Of a flipper with a coil, see `portionOf`. */
  readonly portion: (point: XYZ, speed: number, turning: number) => number
}

function watchedOf(given: AnySolid | AnySolid2D): Watched {
  const solid = standing(given) as Solid
  const { layer } = given as Layers
  return {
    given,
    solid,
    isOn: (one) => layer === undefined || [layer].flat().includes(one),
    gap: gapTo(solid),
    reach: reachOf(solid),
    outside: outsideOf(solid),
    portion: portionOf(solid),
  }
}

/** The balls of a 2D world are at the height 0. The solids stand up high there. */
const placeOf = ({ x, y, z = 0 }: Pick<Ball, 'x' | 'y'> & { readonly z?: number }): XYZ => [x, y, z]
const withHeight = (all: ReadonlyMap<number, XY | XYZ>): ReadonlyMap<number, XYZ> =>
  new Map(Array.from(all, ([id, [x, y, z = 0]]) => [id, [x, y, z]]))
const layerOf = (ball: object): number => ('layer' in ball ? (ball.layer as number) : 0)

/** For `Watch`. For a 2D world, its type is `WatchOptions<World2D>`. */
export interface WatchOptions<W extends World | World2D = World> {
  /** What the judge believes to stand there, in place of `world.solids`. To try the judge: a solid that only it knows must give a fault. */
  readonly solids?: W['solids']
  /** How far a ball may be inside of something, in mm. Normally 0.0105. */
  readonly deep?: number
  /** How it does a step and looks into it. Normally `insideStep`. What the game does belongs before the step: a push in here is a fault of the solver. */
  readonly inside?: (world: W) => readonly (W extends World2D ? MomentInStep2D : MomentInStep)[]
}

/**
 * Judges a world with its own geometry: it finds a ball that is inside of a solid or of another ball, or that went through one, and a moving solid that goes through a pushed one. It
 * also finds a ball that gets energy from nothing. It follows each ball inside of each step, so it is slow, and only for tests. Give it what `createWorld` returned, and use one for the whole game.
 */
export class Watch<W extends World | World2D = World> {
  /** Read as a 3D world. What a 2D world does not have is 0 here, see `placeOf`. */
  private readonly world: World
  private readonly deep: number
  private readonly inside: () => readonly MomentInStep[]
  /** Given by the options, so the world may not know them. */
  private readonly own: readonly (AnySolid | AnySolid2D)[] | undefined
  /** The list that `all` was made from. */
  private seen: readonly (AnySolid | AnySolid2D)[] = []
  private all: readonly Watched[] = []
  private intoPushed: readonly Through[] = []
  /** Those of them that are switched on. */
  private watched: readonly Watched[] = []
  /** Balls that a solid lets through, until they have left it. */
  private readonly passing = new Set<string>()
  /** The energy of each ball after the last step, and the least since something could give it any, see `getsEnergy`. */
  private readonly energies = new Map<number, { readonly last: number; readonly least: number; readonly doubt: number }>()
  /** Two balls that go through each other, until they are apart, as `pairOf` names them. */
  private readonly through = new Set<string>()
  /** The way inside of the step before. */
  private before: readonly MomentInStep[] = []
  /** The deepest place at the end of a step so far, in mm. */
  deepest = 0
  /** Steps in which the solver gave up. */
  strained = 0

  /** It asks the world itself which solids there are, and which of them are on. */
  constructor(world: W, options: WatchOptions<NoInfer<W>> = {}) {
    checkWorld('Watch', world)
    if (Array.isArray(options))
      no('bad-input', 'Watch', 'it got a list', 'leave the solids out, because it reads `world.solids`: `new Watch(world)`')
    checkOptions('Watch', options, ['solids', 'deep', 'inside'])
    const { solids, deep = DEEP, inside } = options
    this.world = world as World
    this.deep = deep
    this.inside = () => {
      const moments = (inside ?? wayInStep)(world) as readonly MomentInStep[]
      if (!inside || !world.is2D) return moments
      return moments.map((one) => ({ ...one, balls: withHeight(one.balls), velocities: withHeight(one.velocities) }))
    }
    // As the world does it: the game may use its lists again.
    this.own = solids?.map((solid) => copyOfSolid(solid))
    this.seeThrough()
  }

  /** Does one step, in place of that of the world. Returns the first fault as a text, or undefined. */
  step(): string | undefined {
    const { world } = this
    this.lookAround()
    // The game has done something with this ball, or with the gravity.
    for (const ball of world.balls) if (this.energies.get(ball.id)?.last !== energyOf(ball, world)) this.energies.delete(ball.id)
    for (const { ball, solid } of world.freed) this.passing.add(`${ball} ${solid}`)
    this.seeThrough()
    // The first and the last moment come from the interface, so the way must begin and end where everybody sees the ball.
    const start = this.now(0)
    // Asked before the step, as the solver does: the force may depend on the speed of the ball. Copied, because a game may answer with the same list for each ball.
    // What is no list is a fault that the world tells.
    const forces = new Map(
      world.balls.map((ball) => [ball.id, ball.held ? null : (world.force?.(ball)?.slice?.() as XYZ | undefined)]),
    )
    const trail = [start, ...this.inside(), this.now(STEP)]
    const end = trail[trail.length - 1]!
    if (world.strained) this.strained++
    for (const id of start.balls.keys()) if (!world.balls.some((ball) => ball.id === id)) return `ball ${id} is gone`
    for (const ball of world.balls) {
      const { id } = ball
      const now = end.balls.get(id)!
      if (!now.every(Number.isFinite)) return `ball ${id} is nowhere`
      const fault = lieAbout(id, trail)
      if (fault) return fault
    }
    const wayOf = (id: number): number =>
      trail.slice(1).reduce((sum, { balls }, i) => sum + distance(balls.get(id)!, trail[i]!.balls.get(id)!), 0)
    // Only now is every ball known at every moment, and one may be compared with another.
    for (const ball of world.balls) {
      const { id } = ball
      const now = end.balls.get(id)!
      const length = wayOf(id)
      // Exact distances are slow, so far solids are left out.
      // Written so that a solid whose place is no number counts as near.
      const layer = layerOf(ball)
      // On another layer, it has left what let it pass.
      if (this.passing.size > 0)
        for (const { solid, isOn } of this.watched) if (!isOn(layer)) this.passing.delete(`${id} ${solid.id}`)
      const near = this.watched.filter(({ isOn, outside }) => isOn(layer) && !(outside(now) > length + ball.radius + LEFT))
      // Solids go through a held ball, see `hold`.
      for (const watched of ball.held ? [] : near) {
        const bad = this.follow(ball, watched, trail)
        if (bad) return bad
      }
      const lost = world.strained ? undefined : this.turnsAlone(ball, near, trail, forces.get(id) ?? [0, 0, 0])
      if (lost) return lost
      const more = this.getsEnergy(ball, near, length, forces.get(id), wayOf)
      if (more) return more
    }
    this.before = trail
    return this.betweenBalls(trail) ?? this.betweenSolids(trail)
  }

  /** Is a pushed solid in one that never pushes it, at the end of the step or on the way there? */
  private betweenSolids(trail: readonly MomentInStep[]): string | undefined {
    const isThere = (one: Solid): boolean => this.watched.some(({ solid }) => solid === one)
    const pair = this.intoPushed.find(
      (one) => isThere(one.pushed) && isThere(one.mover) && placesOf(one, trail).some(([q, middle]) => one.areIn(q, middle)),
    )
    return pair && `${pair.mover.id} went into ${pair.pushed.id}: only walls and arcs that move level push a 'pushed' solid`
  }

  /** What stands there in the next step. Between two steps, a game may put, remove, and switch solids. */
  private lookAround(): void {
    const { world, own = world.solids } = this
    if (own !== this.seen) {
      const known = new Map(this.all.map((watched) => [watched.given, watched]))
      this.all = own.filter(({ sensor }) => !sensor).map((given) => known.get(given) ?? watchedOf(given))
      this.intoPushed = throughPushed(this.all.map(({ solid }) => solid))
      this.seen = own
    }
    const isThere = (id: string): boolean => (this.own && !world.solids.some((solid) => solid.id === id)) || world.isOn(id)
    this.watched = this.all.filter(({ solid }) => isThere(solid.id))
  }

  private now(at: number): MomentInStep {
    const { world, watched } = this
    const { balls } = world
    const moving = watched.filter(({ solid }) => solid.motion)
    return {
      after: at,
      balls: new Map(balls.map((ball) => [ball.id, placeOf(ball)])),
      velocities: new Map(balls.map(({ id }) => [id, [0, 0, 0]])),
      q: new Map(moving.map(({ solid: { id } }) => [id, world.moved(id)])),
      middles: new Map(moving.filter(roams).map(({ solid: { id } }) => [id, world.where(id).at])),
    }
  }

  /** Jumps along the way, as far as the free space allows. A solid that lets the ball through is there again when the ball has left it. */
  private follow({ id, radius }: Ball, { solid, gap, reach }: Watched, trail: readonly MomentInStep[]): string | undefined {
    const pair = `${id} ${solid.id}`
    const passes = this.world.crossings
      .filter(({ what, ball, solid: by }) => what === 'pass' && ball === id && by === solid.id)
      .map(({ after: at }) => at)
    // At least so far from the solid. After a way of 1 mm it is at most 1 mm less, so most places need no exact distance.
    let free = -Infinity
    let isExact = false
    for (const [i, end] of trail.entries()) {
      const start = trail[i - 1]
      if (!start) continue
      const [from, to] = [start.balls.get(id)!, end.balls.get(id)!]
      const [q0, q1] = [start.q.get(solid.id) ?? 0, end.q.get(solid.id) ?? 0]
      const [middle0, middle1] = [start.middles?.get(solid.id), end.middles?.get(solid.id)]
      const wayOfMiddle = middle0 && middle1 ? Math.hypot(middle1[0] - middle0[0], middle1[1] - middle0[1]) : 0
      if (passes.some((at) => Math.abs(at - start.after) < 1e-9)) this.passing.add(pair)
      const length = distance(from, to) + Math.abs(q1 - q0) * reach + wayOfMiddle
      for (let done = 0, looks = 0; ; looks++) {
        if (!isExact && free <= LEFT) {
          const share = length > 0 ? done / length : 1
          const middle: XY | undefined = middle0 &&
            middle1 && [middle0[0] + (middle1[0] - middle0[0]) * share, middle0[1] + (middle1[1] - middle0[1]) * share]
          free = gap(mix(from, to, share), q0 + (q1 - q0) * share, middle) - radius
          isExact = true
        }
        if (!Number.isFinite(free + length)) return `nobody knows how far ball ${id} is from ${solid.id}`
        if (looks > MOST_LOOKS) return `ball ${id} goes too far to follow it along ${solid.id}`
        if (free > LEFT) this.passing.delete(pair)
        if (!this.passing.has(pair)) {
          if (end === trail[trail.length - 1] && done >= length) this.deepest = Math.max(this.deepest, -free)
          if (-free > this.deep) return `ball ${id} is ${(-free).toFixed(4)} mm inside of ${solid.id}`
        }
        if (done >= length) break
        const next = Math.min(length, done + Math.max(STRIDE, free))
        free -= next - done
        isExact = false
        done = next
      }
    }
    return undefined
  }

  /** A ball turns only where it touches something. Otherwise the solver told a way that is not true. */
  private turnsAlone(ball: Ball, near: readonly Watched[], trail: readonly MomentInStep[], force: XYZ): string | undefined {
    // A press cuts the step in two, and gravity, the force of the game, and the drag work again in the second piece.
    const still = Math.hypot(...(ball.gravity ?? this.world.gravity).map((pull, i) => pull + force[i]!)) * 1000 * STEP + TURNS
    let last: MomentInStep | undefined
    for (const [i, moment] of trail.entries()) {
      // Without time, nothing moves, and the speed says nothing.
      if (i === 0 || moment.after - trail[i - 1]!.after <= ROUNDED) continue
      const from = last && trail[i - 1]!
      const turn: XYZ = last ? minus(moment.velocities.get(ball.id)!, last.velocities.get(ball.id)!) : [0, 0, 0]
      const most = still + (last ? Math.hypot(...last.velocities.get(ball.id)!) * this.world.drag * STEP : 0)
      last = moment
      if (!from || Math.hypot(...turn) <= most) continue
      const { balls, q, middles } = from
      const place = balls.get(ball.id)!
      const isAt = (other: Ball): boolean =>
        other.id !== ball.id &&
        layerOf(other) === layerOf(ball) &&
        distance(balls.get(other.id)!, place) - other.radius - ball.radius < TOUCHES
      const before = [...trail].reverse().find(({ after: at }) => at < from.after - ROUNDED)
      const touches = ({ solid, gap }: Watched): boolean => {
        const most = arrives(solid, before?.q.get(solid.id), q.get(solid.id)) ? LIES : TOUCHES
        return gap(place, q.get(solid.id) ?? 0, middles?.get(solid.id)) - ball.radius < most
      }
      const hasReason =
        near.some(touches) ||
        this.world.balls.some(isAt) ||
        near.some((one) => this.hopsOn(ball, one, turn, most, from.after, trail)) ||
        this.isMadeRight(ball, near, turn, most, from.after, trail)
      if (!hasReason)
        return `ball ${ball.id} turned at ${place
          .slice(0, this.world.gravity.length)
          .map((x) => x.toFixed(2))
          .join(', ')}, where nothing is`
    }
    return undefined
  }

  /**
   * Solids that stand still, gravity, and drag give no ball energy. So while a ball meets nothing else, and the game does nothing with it, it never has
   * more than before. Without a ball, a moving solid, a `kick`, or a `decide` near it, nobody else can have given it.
   */
  private getsEnergy(
    ball: Ball,
    near: readonly Watched[],
    length: number,
    force: XYZ | null | undefined,
    lengths: (id: number) => number,
  ): string | undefined {
    const { id, held, radius } = ball
    const { world, energies } = this
    const before = energies.get(id)
    const now = energyOf(ball, world)
    const doubt = doubtOf(ball, world)
    const mayGet =
      held ||
      world.strained ||
      force?.some((x) => x !== 0) ||
      near.some(({ given }) => 'motion' in given && given.motion) ||
      near.some(({ given }) => ('kick' in given && given.kick) || ('decide' in given && given.decide)) ||
      world.balls.some(
        (other) =>
          other.id !== id &&
          layerOf(other) === layerOf(ball) &&
          distance(placeOf(other), placeOf(ball)) < other.radius + radius + length + LEFT + lengths(other.id),
      )
    if (!before || mayGet || now <= before.least) {
      energies.set(id, { last: now, least: now, doubt })
      return undefined
    }
    energies.set(id, { ...before, last: now })
    return now > before.least + doubt + before.doubt
      ? `ball ${id} got ${(now - before.least).toPrecision(2)} J/kg of energy from nothing`
      : undefined
  }

  /**
   * Does it only hop on this solid, which can move? Then it is near it now, and since a touch that turned it at least as much, it was never higher than a
   * hop, and is not after this push. And the solid can only push it away, and rub on it by no more than that.
   */
  private hopsOn(
    { id, radius }: Ball,
    { solid, gap }: Watched,
    turn: XYZ,
    most: number,
    now: number,
    trail: readonly MomentInStep[],
  ): boolean {
    if (!solid.motion) return false
    const size = Math.hypot(...turn)
    // Without time, the speed says nothing.
    const all = this.twoSteps(id, trail).filter(({ after }, i, list) => i === 0 || after - list[i - 1]!.after > ROUNDED)
    for (let i = all.length - 1; i > 0; i--) {
      const { after, balls, q, middles, velocities } = all[i]!
      const at = balls.get(id)!
      const far = (point: XYZ): number => gap(point, q.get(solid.id) ?? 0, middles?.get(solid.id))
      const free = far(at) - radius
      if (!(free < HOPS)) return false
      if (after > now + ROUNDED) continue
      if (after > now - ROUNDED) {
        if (!(free < LIES)) return false
        const [straight, side] = along(turn, awayFrom(far, at))
        if (side > Math.max(0, straight) + most) return false
      }
      if (free < TOUCHES && distance(all[i + 1]!.velocities.get(id)!, velocities.get(id)!) >= size) return true
    }
    return false
  }

  /** The moments of the step before and of this one, counted from the start of this one. */
  private twoSteps(id: number, trail: readonly MomentInStep[]): readonly MomentInStep[] {
    return [...this.before.map((moment) => ({ ...moment, after: moment.after - STEP })), ...trail].filter(({ balls }) =>
      balls.has(id),
    )
  }

  /** Did it just leave a flipper with a coil? Then its last push may still be made right: straight to or from the flipper, and by no more than it can be wrong. */
  private isMadeRight(
    { id, radius }: Ball,
    near: readonly Watched[],
    turn: XYZ,
    most: number,
    now: number,
    trail: readonly MomentInStep[],
  ): boolean {
    const size = Math.hypot(...turn)
    const moments = this.twoSteps(id, trail).filter(({ after }) => after <= now && now - after < MADE_RIGHT)
    const speed = Math.max(...moments.map(({ velocities }) => Math.hypot(...velocities.get(id)!)))
    return near.some(({ solid, gap, portion }) => {
      const turning = fastestTurn(moments, solid.id)
      return moments.some(({ balls, q }) => {
        const at = balls.get(id)!
        const far = (point: XYZ): number => gap(point, q.get(solid.id) ?? 0)
        if (size > portion(at, speed, turning) + most || far(at) - radius >= TOUCHES) return false
        return along(turn, awayFrom(far, at))[1] <= most + 0.01 * size
      })
    })
  }

  /** Asked between two steps. Two that ignore each other no longer, but are still in each other, go on until they are apart. */
  private seeThrough(): void {
    for (const [one, two] of pairsOf(this.world.balls)) {
      const pair = pairOf(one, two)
      if (one.ignores.includes(two.tag) || two.ignores.includes(one.tag)) this.through.add(pair)
      else if (layerOf(one) !== layerOf(two) || distance(placeOf(one), placeOf(two)) >= one.radius + two.radius)
        this.through.delete(pair)
    }
  }

  private betweenBalls(trail: readonly MomentInStep[]): string | undefined {
    for (const [one, two] of pairsOf(this.world.balls)) {
      if (this.through.has(pairOf(one, two)) || layerOf(one) !== layerOf(two)) continue
      const apart = trail.map((moment) => minus(moment.balls.get(one.id)!, moment.balls.get(two.id)!))
      const nearest = Math.min(...apart.slice(1).map((end, i) => toMiddle(apart[i]!, end)))
      const deep = one.radius + two.radius - nearest
      if (deep > DEEP) return `ball ${one.id} is ${deep.toFixed(4)} mm inside of ball ${two.id}`
    }
    return undefined
  }
}

/** For each kilogram: of its motion, its spin, and its height. */
function energyOf(ball: Ball, world: World): number {
  // A ball of a 2D world turns by one angle.
  const { spin: turns = 0 } = ball as Ball & Partial<Ball2D>
  const { vx, vy, vz = 0, sx = 0, sy = 0, sz = turns, radius } = ball
  const spin = Math.hypot(sx, sy, sz) * (Math.PI / 180) * (radius / 1000)
  const height = placeOf(ball).reduce((sum, x, i) => sum - ((ball.gravity ?? world.gravity)[i] ?? 0) * (x / 1000), 0)
  return (vx * vx + vy * vy + vz * vz) / 2 + 0.2 * spin * spin + height
}

/** So much of its energy may be wrong. The speed of a ball that touches something does not have the last half step of gravity yet. */
function doubtOf(ball: Ball, world: World): number {
  const { vx, vy, vz = 0 } = ball
  const gravity = ball.gravity ?? world.gravity
  const pull = [vx, vy, vz].reduce((sum, v, i) => sum + v * (gravity[i] ?? 0), 0)
  return SHARE * (vx * vx + vy * vy + vz * vz) + (Math.abs(pull) * STEP) / 2 + (Math.hypot(...gravity) * HEIGHT) / 2000
}

/** The direction away from a solid, by its distance `far` around this place. */
const awayFrom = (far: (point: XYZ) => number, at: XYZ): XYZ =>
  at.map((_, axis) => {
    const [one, other] = [-APART, APART].map((by) => far(at.map((x, i) => (i === axis ? x + by : x)) as unknown as XYZ))
    return (other! - one!) / (2 * APART)
  }) as unknown as XYZ

/** How much of it goes in this direction, and how much across. */
function along(turn: XYZ, away: XYZ): readonly [straight: number, side: number] {
  const straight = turn.reduce((sum, x, i) => sum + x * away[i]!, 0)
  return [straight, Math.hypot(...turn.map((x, i) => x - straight * away[i]!))]
}

/** Each two balls once. */
const pairsOf = (balls: readonly Ball[]): (readonly [Ball, Ball])[] =>
  balls.flatMap((one) => balls.filter((two) => two.id < one.id).map((two) => [one, two] as const))
const pairOf = (one: Ball, two: Ball): string => `${one.id} ${two.id}`

/** Has it a middle that goes anywhere? */
const roams = ({ solid: { motion } }: Watched): boolean => motion?.is === 'carried' || motion?.is === 'pushed'

/** Of this solid from one of these moments to the next, in radians per second. */
const fastestTurn = (moments: readonly MomentInStep[], solid: string): number =>
  moments.slice(1).reduce((most, { after, q }, i) => {
    const time = after - moments[i]!.after
    const way = ((q.get(solid) ?? 0) - (moments[i]!.q.get(solid) ?? 0)) * (Math.PI / 180)
    return time > ROUNDED ? Math.max(most, Math.abs(way / time)) : most
  }, 0)

/** Does a flipper reach one of its stops between these two places? */
const arrives = ({ motion }: Solid, before: number | undefined, now = 0): boolean =>
  motion?.is === 'hinge' &&
  before !== undefined &&
  before !== now &&
  (motion.stops ?? []).some((stop) => Math.abs(now - stop) < 1e-6)

/** Where the two are at the end of the step, and before it after each `stride` of their way to or through each other. */
function placesOf(
  { mover, pushed, reach, stride }: Through,
  trail: readonly MomentInStep[],
): (readonly [q: number, middle: XY])[] {
  const all = trail.flatMap(({ q, middles }) => {
    const [turn, middle] = [q.get(mover.id), middles?.get(pushed.id)]
    return turn === undefined || !middle ? [] : [[turn, middle] as const]
  })
  const lengths = all.slice(1).map(([q, [x, y]], i) => {
    const [q0, [x0, y0]] = all[i]!
    return Math.abs(q - q0) * reach + Math.hypot(x - x0, y - y0)
  })
  const each = Math.max(stride, lengths.reduce((sum, length) => sum + length, 0) / MOST_PLACES)
  const places = all.slice(-1)
  let left = each
  for (const [i, length] of lengths.entries()) {
    const [[q0, [x0, y0]], [q1, [x1, y1]]] = [all[i]!, all[i + 1]!]
    for (; left < length; left += each) {
      const share = left / length
      places.push([q0 + (q1 - q0) * share, [x0 + (x1 - x0) * share, y0 + (y1 - y0) * share]])
    }
    left -= length
  }
  return places
}

/** Runs the world and returns the first fault. */
export function watchFor(watch: Watch, seconds: number, before?: (step: number) => void): string | undefined {
  for (let k = 0; k < seconds / STEP; k++) {
    before?.(k)
    const fault = watch.step()
    if (fault) return `step ${k}: ${fault}`
  }
  return undefined
}

const minus = (a: XYZ, b: XYZ): XYZ => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const distance = (a: XYZ, b: XYZ): number => Math.hypot(...minus(a, b))
const mix = (a: XYZ, b: XYZ, share: number): XYZ => [
  a[0] + (b[0] - a[0]) * share,
  a[1] + (b[1] - a[1]) * share,
  a[2] + (b[2] - a[2]) * share,
]
/** From [0, 0, 0] to the nearest place on a straight line between two places. */
function toMiddle(from: XYZ, to: XYZ): number {
  const [x, y, z] = minus(to, from)
  const size = x * x + y * y + z * z
  const share = size > 0 ? -(from[0] * x + from[1] * y + from[2] * z) / size : 0
  return Math.hypot(...mix(from, to, Math.max(0, Math.min(1, share))))
}
