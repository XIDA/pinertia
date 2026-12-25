// The interface of a 2D world: the same calls as in api.ts, and the last number of each place, speed, and direction is missing. Only types.
import type {
  Ahead,
  Answer,
  Ball,
  BallHit,
  BallSize,
  Crossing,
  Hit,
  OwnValues,
  PushedHit,
  Sensor,
  Solid,
  World,
  WorldOptions,
} from './api.ts'
import type { Acceleration, Degrees, Mm, Speed, XY } from './units.ts'

/** What lies above something else, as a bridge above a road: a whole number from -99 to 99. What has no layer in common never touches. */
export type Layer = number

/** Who asks, and where, in a question such as `isFree`. */
export interface Asking {
  /** Without it, the layer of the ball, or 0. */
  readonly layer?: Layer
  /** The id of the ball that asks. It is not in its own way. */
  readonly ball?: number
}

/** For `fit`: where, and what grew there. */
export interface Growing {
  /** Normally 0. */
  readonly layer?: Layer
  /** The radius of the ball before. Without it, it did not grow. */
  readonly from?: Mm
}

/** A shape of a 2D world, see `Shape`. It has no heights: its `layer` stands at the solid. */
export type Shape2D =
  /** A line with round ends. One point is a post. `thickEnd` is for a flipper that gets thinner: only the last piece of the path does. */
  | {
      readonly is: 'wall'
      /** One or more points. */
      readonly path: readonly XY[]
      /** Its whole thickness, more than 0: `path` is its middle line. Of a post, its diameter. */
      readonly thick: Mm
      /** The same at the last point. Without it, `thick`. */
      readonly thickEnd?: Mm
      /** Only in 3D: a 2D world has no heights. */
      readonly bottom?: undefined
      /** Only in 3D: a 2D world has no heights. */
      readonly top?: undefined
    }
  /** Exactly round, with round ends like a wall. `sweep` 360 is a full circle. */
  | {
      readonly is: 'arc'
      /** The middle of its circle. */
      readonly at: XY
      /** From there to the middle of its thickness, more than half of `thick`. */
      readonly radius: Mm
      /** Angle of its first end. */
      readonly start: Degrees
      /** How far it goes on from there, to the left. More than 0, up to 360. */
      readonly sweep: Degrees
      /** Its whole thickness, more than 0. */
      readonly thick: Mm
      /** Only in 3D: a 2D world has no heights. */
      readonly bottom?: undefined
      /** Only in 3D: a 2D world has no heights. */
      readonly top?: undefined
    }
  /**
   * Filled: everything nearer than `round` to the area between the `corners`. No ball gets into it, and nothing starts in it. It stands still, slides, or is
   * 'pushed'. Only one that stands still or slides may have dents or cross itself, and that of a sensor may not. It fills all that its outline goes around, so a star has
   * no hole.
   */
  | {
      readonly is: 'block'
      /** One or more points, at least 0.01 mm apart, in the order of the edge. */
      readonly corners: readonly XY[]
      /** How far the body goes around them, more than 0. */
      readonly round: Mm
      /** Only in 3D: a 2D world has no heights. */
      readonly bottom?: undefined
      /** Only in 3D: a 2D world has no heights. */
      readonly top?: undefined
    }

/** How a solid of a 2D world moves, see `Motion`. Whatever turns goes to the left if its angle grows, or clockwise if y points down. */
export type Motion2D =
  /** The game turns it with `aim`, and no ball can push it. */
  | {
      readonly is: 'turn'
      /** The place around which it turns. */
      readonly at: XY
    }
  /** The game moves it with `aim` along a direction of length 1. No ball can push it. */
  | {
      readonly is: 'slide'
      /** Its direction, of length 1. */
      readonly along: XY
    }
  /** The game leads it anywhere with `carry`, also while it turns. Only for the shape 'wall', and never a sensor. */
  | {
      readonly is: 'carried'
      /** Its middle while its shapes stand as given. */
      readonly at: XY
      /** Normally true: after a quarter of a second, it lets a ball pass that it squeezes, see `freed`. With false, both wait until the game leads it away. */
      readonly letsGo?: boolean
    }
  /** Balls push it, and what moves: a 'wall', an 'arc', and a 'block' that slides. It has exactly one `block`, without a dent, and one `layer` or none. It never turns, and gravity does not pull it. */
  | {
      readonly is: 'pushed'
      /** Its middle while its block stands as given. */
      readonly at: XY
      /** In normal balls, more than 0. */
      readonly mass: number
      /** Never more than 0, because it slides on nothing. Slow it with `pull`. */
      readonly brake?: 0
      /** Corners of an area without a dent that it never leaves. */
      readonly within: readonly XY[]
    }
  /** Its coil and balls move it: flippers, gates, and spinners. Gravity does not. */
  | {
      readonly is: 'hinge'
      /** The place around which it turns. */
      readonly at: XY
      /** Rest and end position, never the same. Without `stops`, it turns round and round, as a spinner, and it has no coil. */
      readonly stops?: readonly [rest: Degrees, end: Degrees]
      /** Speed of its far end when it reaches the stop without a ball, see `Motion`. Without `tipSpeed` there is no coil. */
      readonly tipSpeed?: {
        /** Toward the end, with the coil on. More than 0, up to `limits.solidSpeed`. */
        readonly up: Speed
        /** Back to the rest, with the coil off. Normally half of `up`. */
        readonly down?: Speed
      }
      /** The mass that a ball feels at its far end, in normal balls. More than 0. Normally 0.2. */
      readonly tipMass?: number
      /** How strongly it slows down by itself, 0 to 1: its far end loses `tipBrake` x 9.81 m/s in each second. Normally 0. Only without `tipSpeed`. */
      readonly tipBrake?: number
    }

/** On which layers a solid or a sensor of a 2D world is. */
export interface Layers {
  /** One layer, or a list of them. Without it, it is on all layers. */
  readonly layer?: Layer | readonly Layer[]
}

/** One solid of a 2D world. It stops balls. Its `brake` slows a ball that rolls along it, as on the ground of a side view. */
export interface Solid2D extends Omit<Solid, 'shapes' | 'motion' | 'spinBrake' | 'decide'>, Layers {
  /** One or more. They may overlap, and together they are one solid. */
  readonly shapes: readonly Shape2D[]
  /** Without it, the solid never moves. */
  readonly motion?: Motion2D
  /** As in `Solid`: asked at the moment of the hit, and quick. Without it: 'bounce'. */
  readonly decide?: (hit: Hit2D, ball: Ball2D) => Answer
}

/** A sensor of a 2D world, see `Sensor`. It reports a ball on one of its layers. */
export interface Sensor2D extends Omit<Sensor, 'shapes' | 'motion' | 'brake' | 'spinBrake'>, Layers {
  /** One or more. Its blocks have no dent. */
  readonly shapes: readonly Shape2D[]
  /** Only 'turn' and 'slide'. Without it, the sensor never moves. */
  readonly motion?: Motion2D
}

type Missing<T> = T & { readonly isMissing: never }

/** A solid or a sensor, as in `World2D.solids`. What only a `Solid2D` has can be read from it, and is undefined for a sensor. */
export type AnySolid2D =
  Solid2D | (Sensor2D & { readonly [Name in Exclude<keyof Solid2D, keyof Sensor2D>]?: Missing<Solid2D[Name]> })

/** A ball of a 2D world at one moment, read only, see `Ball`. */
export interface Ball2D extends Omit<Ball, 'z' | 'vz' | 'sx' | 'sy' | 'sz' | 'gravity'> {
  /** On which layer it is. */
  readonly layer: Layer
  /** How fast it turns, in degrees per second, to the left. As `add` and `place` take it. */
  readonly spin: number
  /** Its own gravity, or null: that of the world. */
  readonly gravity: XY | null
}

/** How a ball of a 2D world lies or flies. */
export interface BallState2D {
  /** Its middle. */
  readonly at: XY
  /** Without it, the ball has no speed. */
  readonly velocity?: XY
  /** In degrees per second, to the left. Without it, the ball does not turn. */
  readonly spin?: number
  /** Without it, a new ball is on layer 0, and `place` leaves a ball on its own. */
  readonly layer?: Layer
}

/** What a ball of a 2D world brings with it wherever it goes, see `OwnValues`. */
export interface OwnValues2D extends Omit<OwnValues, 'gravity'> {
  /** Its own gravity in place of that of the world, in m/s². Null, the normal value: it follows the world. */
  readonly gravity?: XY | null
}

/** A new ball of a 2D world. With only a place, it is a normal steel ball that lies still on layer 0. */
export interface NewBall2D extends BallState2D, BallSize, OwnValues2D {}

/** Where something happened in a 2D world. */
interface PlaceAndWay2D {
  /** Where it was. */
  readonly place: XY
  /** Direction away from the other thing, length 1. For 'enter' and 'pass', where the ball comes from, and for 'leave', where it goes: [0, 0] if it lies still. */
  readonly away: XY
}

/** A ball bounced from a solid in the last step, see `Hit`. */
export interface Hit2D extends Omit<Hit, 'place' | 'away'>, PlaceAndWay2D {}
/** A ball went into a sensor, out of it, or through a solid in the last step, see `Crossing`. */
export interface Crossing2D extends Omit<Crossing, 'place' | 'away'>, PlaceAndWay2D {}
/** Two solids hit each other in the last step, see `PushedHit`. */
export interface PushedHit2D extends Omit<PushedHit, 'place' | 'away'>, PlaceAndWay2D {}
/** Two balls hit each other in the last step, see `BallHit`. */
export interface BallHit2D extends Omit<BallHit, 'place' | 'away'>, PlaceAndWay2D {}

/** The first thing in the way of a ball, see `Ahead`. Either `solid` or `ball` is null. */
export interface Ahead2D extends Omit<Ahead, 'at' | 'place' | 'away'>, PlaceAndWay2D {
  /** The middle of the ball at the moment of the hit. */
  readonly at: XY
}

/** What `createWorld` takes for a 2D world: `is2D`, or a gravity of two numbers. */
export type WorldOptions2D = Omit<WorldOptions, 'gravity' | 'is2D'> &
  (
    | {
        /** For a game seen from above without gravity. One with gravity says it with its two numbers. */
        readonly is2D: true
        /** Without it, [0, 0]. */
        readonly gravity?: readonly [Acceleration, Acceleration] | undefined
      }
    | {
        /** Two numbers make a 2D world: [0, -0.79] is a table that leans by 6.5 degrees, for the way of a ball that rolls there, and [0, -9.81] a view from the side. It stays 2D for ever. */
        readonly gravity: readonly [Acceleration, Acceleration]
        /** Not needed beside two numbers. */
        readonly is2D?: true
      }
  )

type Other =
  | ('is2D' | 'balls' | 'solids' | 'hits' | 'crossings' | 'pushedHits' | 'ballHits' | 'events' | 'strained' | 'gravity' | 'force')
  | ('put' | 'pull' | 'ball' | 'add' | 'place' | 'push' | 'change' | 'isFree' | 'room' | 'ahead' | 'fit')

/**
 * A world without heights. Its calls are those of `World`, and each place, speed, and direction has two numbers in place of three. A third one is
 * refused, also a 0. `spin` is one number, a wall has no `bottom` and `top`, and `layer` says what lies above something else.
 */
export interface World2D extends Omit<World, Other> {
  /** True: this world has no heights. It never changes. */
  readonly is2D: true
  /** All balls as they are now. */
  readonly balls: readonly Ball2D[]
  /** All solids and sensors as they were put, see `World.solids`. */
  readonly solids: readonly AnySolid2D[]
  /** What balls bounced from in the last step, see `World.hits`. */
  readonly hits: readonly Hit2D[]
  /** Balls that went into or out of a sensor, or through a solid that let them pass, in the last step. */
  readonly crossings: readonly Crossing2D[]
  /** Hits of pushed solids with other solids in the last step, one entry for each of the two. */
  readonly pushedHits: readonly PushedHit2D[]
  /** Hits between two balls in the last step. */
  readonly ballHits: readonly BallHit2D[]
  /** The four lists above in one, by time, see `World.events`. */
  readonly events: readonly (Hit2D | Crossing2D | BallHit2D | PushedHit2D)[]
  /** Normally null, see `World.strained`. */
  readonly strained: {
    /** The id of the ball. */
    readonly ball?: number
    /** Where it waited. */
    readonly at: XY
  } | null
  /** For the whole world. Set both numbers at once: the list that it gives is frozen. */
  gravity: readonly [Acceleration, Acceleration]
  /** Extra acceleration for one ball: magnets, wind. See `World.force`. */
  force: ((ball: Ball2D) => XY | null) | null
  /**
   * Adds a solid or a sensor, or replaces the one with the same id, see `World.put`.
   * @throws `place-taken` if a ball or a 'pushed' solid is in its place, and `bad-input` if a field is wrong or missing. Then nothing changes.
   * @example
   * ```js
   * world.put({
   *   id: 'left',
   *   shapes: [{ is: 'wall', path: [[-95, 90], [-25, 90]], thick: 18, thickEnd: 12 }],
   *   motion: { is: 'hinge', at: [-95, 90], stops: [-25, 25], tipSpeed: { up: 7 } }, // a flipper
   *   bounce: 0.6,
   *   grip: 0.4,
   *   layer: 0, // without it, it is on all layers
   * })
   * ```
   */
  put(solid: Solid2D | Sensor2D): void
  /** For 'pushed': this acceleration in the next step, in m/s². All calls before the step add up. */
  pull(id: string, by: readonly [x: Acceleration, y: Acceleration]): void
  /** The ball with this id as it is now, or null if it is not in the world. */
  ball(id: number): Ball2D | null
  /**
   * Puts a new ball into the world and returns its id, see `World.add`.
   * @throws `place-taken` if a solid or a ball is in its place, and `too-many-balls` if the world has `maxBalls` already. Then there is no new ball.
   * @example
   * ```js
   * const puck = world.add({ at: [0, 500], velocity: [0, 1], spin: 90 }) // a steel ball that goes up, and turns to the left
   * world.change(puck, { layer: 1 }) // on a bridge now, with the same speed and spin
   * ```
   */
  add(ball: NewBall2D): number
  /** Puts a ball somewhere else, where it lies still or gets a new speed and spin. An error if its place is taken, see `isFree`. */
  place(ball: number, to: BallState2D): void
  /** Adds to the speed of a ball at once, in m/s. Or to that of a 'pushed' solid. */
  push(what: number | string, by: readonly [x: Speed, y: Speed]): void
  /**
   * Gives a ball another layer, size, mass, tag, or other own values, see `World.change`. It keeps its speed and its spin, also on another layer. With another
   * size, its edge keeps its speed: with twice the radius, it turns half as fast.
   * Returns false and changes nothing if there is no room for it.
   */
  change(ball: number, to: BallSize & OwnValues2D & { readonly layer?: Layer }): boolean
  /** Is this place free for a ball of this size? For a ball, on its layer and without itself: the answer is that of `place`. Or for `{ layer: 1 }`. Without both, on layer 0. */
  isFree(at: XY, radius: Mm, ball?: number | Asking): boolean
  /** Free space around a ball of this size, up to the nearest solid on its layer, see `World.room`. */
  room(at: XY, radius: Mm, ball?: number | Asking): Mm
  /** What a ball of this size hits first on its layer if it goes straight from `from` by `by`, or null, see `World.ahead`. */
  ahead(from: XY, by: XY, radius: Mm, ball?: number | Asking): Ahead2D | null
  /** Where a ball of this size can lie, see `World.fit`. Null if it finds none. `from` is the radius of the ball before it grew, or `{ layer: 1, from: 5 }` for another layer than 0. */
  fit(at: XY, radius: Mm, from?: Mm | Growing, except?: readonly string[]): XY | null
}
