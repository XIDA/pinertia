// The interface of the engine: shapes, motions, balls, hits, and the world. Only types.
import type { Acceleration, Degrees, Mm, Seconds, Speed, XY, XYZ } from './units.ts'

/** A finished body. A moving solid gives its shapes for q = 0. Those of a 2D world are in `Shape2D`: a wall, an arc, or a block, without heights. */
export type Shape =
  /** Upright with round ends, from height `bottom` to `top`. One point is a post. `thickEnd` is for a flipper that gets thinner: only the last piece of the path does. */
  | {
      readonly is: 'wall'
      /** One or more points. */
      readonly path: readonly XY[]
      /** Its whole thickness, more than 0: `path` is its middle line. Of a post, its diameter. */
      readonly thick: Mm
      /** The same at the last point. Without it, `thick`. */
      readonly thickEnd?: Mm
      /** Only in 3D: the height of its lower edge. Normally 0, the height of most floors. */
      readonly bottom?: Mm
      /** Only in 3D: the height of its upper edge, more than `bottom`. */
      readonly top: Mm
    }
  /** Upright and exactly round, with round ends like a wall. `sweep` 360 is a full circle. */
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
      /** Only in 3D: the height of its lower edge. Normally 0, the height of most floors. */
      readonly bottom?: Mm
      /** Only in 3D: the height of its upper edge, more than `bottom`. */
      readonly top: Mm
    }
  /** Only in 3D: a raised road along a center line with heights, for ramps, wire ramps, and bridges. Across, it is always level. In 2D, a bridge is a `layer`. */
  | {
      readonly is: 'road'
      /**
       * Two or more points of its center line, which is straight between them, each at least 0.1 mm from the one before it, seen from above.
       * At none of them, it turns by more than 120 degrees, and a wide road needs a wide bend: it never folds over itself.
       */
      readonly path: readonly XYZ[]
      /** From one side to the other, more than 0. */
      readonly width: Mm
      /**
       * Height of its side walls, 0 or more. 0 for none. It is measured square to the floor along the center line, up to a slope of 60 degrees. In a bend
       * that climbs, the inner edge is steeper than the center line, so the wall there is a little lower than this, and the outer one a little higher.
       */
      readonly side: Mm
      /** Only of a road without a `path`. */
      readonly pieces?: undefined
    }
  /** Only in 3D: the same road, but in pieces that also bend up and down, exactly round, for loops, half pipes, hills, and ramps without a kink. */
  | {
      readonly is: 'road'
      /** The middle of its floor, where it starts. */
      readonly at: XYZ
      /** Its direction seen from above. It never bends to a side. */
      readonly angle: Degrees
      /** How steep it starts. Normally 0. */
      readonly slope?: Degrees
      /** Each one goes on where the last one ended. */
      readonly pieces: readonly RoadPiece[]
      /** From one side to the other, where it starts. */
      readonly width: Mm
      /** Height of its side walls, which stand square on its floor. 0 for none. */
      readonly side: Mm
      /** Only of a road without `pieces`. */
      readonly path?: undefined
    }
  /** Only in 3D: a flat floor at height z with open edges. Its outline has no dent. */
  | {
      readonly is: 'floor'
      /** Three or more points, in the order of the edge. */
      readonly outline: readonly XY[]
      /** Its height. */
      readonly z: Mm
    }
  /** Only in 3D: a floor that leans. Each corner has its own height. */
  | {
      readonly is: 'floor'
      /** Three or more points, each with its own height, and all in one plane. */
      readonly outline: readonly XYZ[]
      /** Only of a level floor. */
      readonly z?: undefined
    }
  /** Upright and filled: everything nearer than `round` to the area between the `corners`, which has no dent. For the motion 'pushed', which has exactly one, and for a sensor. */
  | {
      readonly is: 'block'
      /** One or more points, at least 0.01 mm apart, in the order of the edge. */
      readonly corners: readonly XY[]
      /** How far the body goes around them, more than 0. */
      readonly round: Mm
      /** Only in 3D: the height of its lower edge. Normally 0, the height of most floors. */
      readonly bottom?: Mm
      /** Only in 3D: the height of its upper edge, more than `bottom`. */
      readonly top: Mm
    }

/** The shape `road` alone, along a `path` or in `pieces`. Only in 3D. */
export type Road = Extract<Shape, { is: 'road' }>

/** A piece of a road. */
export type RoadPiece =
  /** A straight piece. It keeps the slope with which the last piece ended. */
  | {
      /** So far, in mm. */
      readonly go: Mm
      /** The width at its end. Normally that at its start. */
      readonly width?: Mm
    }
  /** A bend. */
  | {
      /** By so many degrees, below 0 downward. 360 is a loop. */
      readonly up: Degrees
      /** Of the bend, up to the floor of the road. For a bend up, it must be more than that of the ball. */
      readonly radius: Mm
      /** How far it goes to the left on its way, or below 0 to the right, so that a loop does not run into its own start. Normally 0. */
      readonly shift?: Mm
      /** The width at its end. Normally that at its start. */
      readonly width?: Mm
    }

/** A road at one point of its line, see `lineOf`. */
export interface RoadPoint {
  /** The middle of its floor. */
  readonly at: XYZ
  /** The way on, seen from above. */
  readonly angle: Degrees
  /** How steep it goes on. After a loop, this is 360 more. */
  readonly slope: Degrees
  /** From one edge to the other. Where a `path` turns, this is more than the width of the road. */
  readonly width: Mm
  /** The way on in space, with length 1: `angle` and `slope` as a direction. */
  readonly along: XYZ
  /** The way across to its left edge, always level, with length 1. */
  readonly left: XYZ
  /** The way from the floor to the upper end of a side wall of height 1. Along a `path` it goes straight up, and is longer than 1 where the road is steep. */
  readonly up: XYZ
}

/** Where a 'carried' solid is: its middle, and how far it is turned from its shapes as given. */
export interface Pose {
  /** Its middle, seen from above. */
  readonly at: XY
  /** How far it is turned. Always 0 for 'pushed'. */
  readonly angle: Degrees
}

/** Where a 'carried' or 'pushed' solid is, and how fast its middle was in the last step. */
export interface PoseNow extends Pose {
  /** Of its middle, in the last step. */
  readonly velocity: readonly [x: Speed, y: Speed]
}

/** How a solid moves. One number `q` says where it is: degrees for 'turn', 'hinge', and 'carried', mm for 'slide', and always 0 for 'pushed'. */
export type Motion =
  /** The game turns it with `aim`, and no ball can push it: gates, lifting ramps, discs. `axis` is normally straight up. */
  | {
      readonly is: 'turn'
      /** A point of its axis. */
      readonly at: XYZ
      /** Only in 3D: the direction of the axis, of length 1. Normally [0, 0, 1], straight up. */
      readonly axis?: XYZ
    }
  /** The game moves it with `aim` along a direction of length 1. No ball can push it. */
  | {
      readonly is: 'slide'
      /** Its direction, of length 1. */
      readonly along: XYZ
    }
  /** The game leads it anywhere with `carry`, also while it turns. No ball can push it. Only for the shape 'wall', and never a sensor. */
  | {
      readonly is: 'carried'
      /** Its middle while its shapes stand as given. */
      readonly at: XYZ
      /** Normally true: after a quarter of a second, it lets a ball pass that it squeezes, see `freed`. With false, both wait until the game leads it away. */
      readonly letsGo?: boolean
    }
  /** Balls push it, and a 'wall' or an 'arc' that moves without changing its height. All else that moves goes through it, and `Watch` tells. It never turns, rises, or falls, and gravity does not pull it. */
  | {
      readonly is: 'pushed'
      /** Its middle while its block stands as given. */
      readonly at: XYZ
      /** In normal balls, more than 0. */
      readonly mass: number
      /** How strongly it slows down by itself, 0 to 1: on level ground, it loses `brake` x gravity. 0 slides for ever. */
      readonly brake: number
      /** Corners of an area without a dent that it never leaves. */
      readonly within: readonly XY[]
    }
  /** Its coil and balls move it, and gravity only with `hang`: flippers, swinging gates, and spinners. */
  | {
      readonly is: 'hinge'
      /** A point of its axis. */
      readonly at: XYZ
      /** Only in 3D: the direction of the axis, of length 1. Normally [0, 0, 1], straight up. */
      readonly axis?: XYZ
      /** Rest and end position, never the same. It begins at its rest. Without `stops`, it begins at 0 and turns round and round, as a spinner, and it has no coil. */
      readonly stops?: readonly [rest: Degrees, end: Degrees]
      /**
       * Speed of its far end when it reaches the stop without a ball, with the coil on (`up`) and off (`down`). Without `tipSpeed` there is no coil.
       * It starts at 0 and gets evenly faster. So for a swing that takes t seconds, it is 2 x reach x angle / t: the reach in meters, from the axis to the
       * outer edge of the far end, and the angle in radians.
       */
      readonly tipSpeed?: {
        /** Toward the end, with the coil on. More than 0, up to `limits.solidSpeed`. */
        readonly up: Speed
        /** Back to the rest, with the coil off. More than 0, up to `limits.solidSpeed`. Normally half of `up`, which is chosen. */
        readonly down?: Speed
      }
      /** The mass that a ball feels at its far end, in normal balls. Nearer to the axis, it feels more. More than 0. Normally 0.2, a chosen value for a flipper. */
      readonly tipMass?: number
      /**
       * How strongly it slows down by itself, 0 to 1: its far end loses `tipBrake` x 9.81 m/s in each second, whatever the gravity is. So it rests after
       * (speed of its far end) / (`tipBrake` x 9.81) seconds. Then it also holds a push up to `tipBrake` x `tipMass` of the weight of a normal ball at its far end.
       * Normally 0: it turns for ever. Only without `tipSpeed`.
       */
      readonly tipBrake?: number
      /**
       * Only in 3D: how strongly the gravity of the world pulls it down, 0 to 1: this share of its `tipMass` is at its far end, straight below its axis while it stands
       * as given. So it hangs like that, and swings back like a pendulum: 1 is one with all its mass at the far end, and a plate that is nearly balanced
       * has a little. Make `tipBrake` clearly smaller, or it can rest at any angle. Normally 0. Only without `tipSpeed`, and not with an `axis` straight up.
       */
      readonly hang?: number
    }

/** What a solid answers at the moment of a hit: a normal bounce, let the ball through, or the speed with which the ball leaves, straight away from the surface. After 'pass', the ball is free of the whole solid until it has left all of its shapes. A speed may be more than the ball brought. Between two close walls, a ball hits many times in one step, so give such a speed an upper limit, as `Math.min(speed + 1, 8)` does. */
export type Answer = 'bounce' | 'pass' | Speed

/**
 * A solid that kicks balls away, such as a bumper. A plain number is the speed in m/s with which a ball leaves it, straight away from the surface, after each hit
 * faster than `limits.restSpeed`, 0.05 m/s: these are all hits that `hits` reports, and a ball that only lies there is not kicked. With `above`,
 * the hit must be faster than that. A slower one bounces normally. The speed along the surface comes on top: only `grip` changes it.
 */
export type Kick =
  | Speed
  | {
      /** With which the ball leaves, straight away from the surface. From 0 on. */
      readonly speed: Speed
      /** The hit must be faster than this. Normally 0.05, as with a plain number, and never less: a ball that only lies there comes with almost as much in each step. */
      readonly above?: Speed
    }

/**
 * The share of the speed straight into a solid that a ball gets back, 0 to 1. A plain number is the same share at each speed. Rubber gives back less of
 * a fast hit: `slow` up to 1 m/s, `fast` at 10 m/s, and in between and above, 1 / share grows evenly with the speed. `fast` is at least a fifth
 * of `slow` and at most `slow`, so a faster hit always leaves faster.
 */
export type Bounce =
  | number
  | {
      /** The share up to 1 m/s, 0 to 1. */
      readonly slow: number
      /** The share at 10 m/s. */
      readonly fast: number
    }

/** One solid. It stops balls. */
export interface Solid {
  /** Unique, for example 'bumper'. Saves and the order of hits at the same moment depend on it. */
  readonly id: string
  /** One or more. They may overlap, and together they are one solid. */
  readonly shapes: readonly Shape[]
  /** Without it, the solid never moves. */
  readonly motion?: Motion
  /** What it gives back of a hit. */
  readonly bounce: Bounce
  /** Friction, 0 to 1. With 0, a ball slides and never starts to roll. */
  readonly grip: number
  /** How much a ball slows down that rolls there, 0 to 1: on a level floor by `brake` x gravity. Normally 0, and never more than `grip` can hold. Not for 'hinge', 'carried', and 'pushed'. */
  readonly brake?: number
  /** Only in 3D: how fast a ball stops turning on the spot there, 0 to 1. Normally 0. Not for 'hinge', 'carried', and 'pushed'. */
  readonly spinBrake?: number
  /** Never true: that is a `Sensor`. */
  readonly sensor?: false
  /** Free for the game. A pushed solid that hits this one hears it, see `PushedHit`. */
  readonly tag?: string
  /** Kicks away each ball that hits it, see `Kick`. For most bumpers, this is enough, and it is plain data. Not together with `decide`. */
  readonly kick?: Kick
  /** Asked during the step, at the moment of the hit and before the bounce, and again in each step while a ball rolls or lies there. So it must be quick. It may only ask the world, and never change it. Without it: 'bounce'. */
  readonly decide?: (hit: Hit, ball: Ball) => Answer
}

/**
 * It stops no ball, and only reports 'enter' and 'leave' of its middle. So the middle must pass between `bottom` and `top`: that of a steel ball is 13.5 above its floor. It has no `bounce`, `grip`, `kick`, or `decide`. With a `brake` and only floors, which only a 3D world has, it is a
 * ground, such as sand or ice: it reports nothing, and the floor of the same height has this `brake` there.
 */
export interface Sensor {
  /** Unique, for example 'drain'. */
  readonly id: string
  /** Always true. */
  readonly sensor: true
  /** One or more. Only 'wall', 'arc', and 'block', or for a ground, only 'floor'. */
  readonly shapes: readonly Shape[]
  /** Only 'turn' and 'slide'. Without it, the sensor never moves. Not for a ground. */
  readonly motion?: Motion
  /** Makes it a ground: how much a ball slows down that rolls there, 0 to 1. */
  readonly brake?: number
  /** Only for a ground: how fast a ball stops turning on the spot there, 0 to 1. Without it, as the floor under it. */
  readonly spinBrake?: number
  /** Free for the game. */
  readonly tag?: string
}

/** What a sensor cannot have. Were it only `undefined`, TypeScript would take `{ ...plastic, decide }` for a sensor, because it does not look for `bounce` in what is spread. Then `decide` had no type. */
type Missing<T> = T & { readonly isMissing: never }

/**
 * A solid or a sensor, as in `world.solids`. What only a `Solid` has, such as `decide` and `bounce`, can be read from it, and is undefined for a sensor.
 */
export type AnySolid = Solid | (Sensor & { readonly [Name in Exclude<keyof Solid, keyof Sensor>]?: Missing<Solid[Name]> })

/** A ball at one moment, read only: after a step, it still says where the ball was before, so read it again. `place`, `push`, `change`, and `hold` act on it. */
export interface Ball {
  /** The number that `add` returned. */
  readonly id: number
  /** Free for the game. Normally ''. */
  readonly tag: string
  /** Its middle: to the right. */
  readonly x: Mm
  /** Its middle: up the table. */
  readonly y: Mm
  /** Its middle: up from the floor. A steel ball that lies on a floor of height 0 has 13.5. */
  readonly z: Mm
  /** Its speed to the right. */
  readonly vx: Speed
  /** Its speed up the table. */
  readonly vy: Speed
  /** Its speed up from the floor. */
  readonly vz: Speed
  /** Turning speed around x, in degrees per second. */
  readonly sx: number
  /** Turning speed around y, in degrees per second. */
  readonly sy: number
  /** Turning speed around z, in degrees per second. */
  readonly sz: number
  /** 13.5 for a steel ball. */
  readonly radius: Mm
  /** 1 is a normal steel ball. */
  readonly mass: number
  /** True while `hold` holds it. */
  readonly held: boolean
  /** Its own gravity, or null: that of the world. */
  readonly gravity: XYZ | null
  /** Its share of what each solid gives back, see `OwnValues`. */
  readonly bounce: number
  /** Its share of the `grip` of each solid, see `OwnValues`. */
  readonly grip: number
  /** Tags of the balls that it goes through. */
  readonly ignores: readonly string[]
}

/** How a ball lies or flies. `spin` is in degrees per second. */
export interface BallState {
  /** Its middle. */
  readonly at: XYZ
  /** Without it, the ball has no speed. */
  readonly velocity?: XYZ
  /** Without it, the ball does not turn. */
  readonly spin?: XYZ
}

/** What a ball brings with it wherever it goes. */
export interface OwnValues {
  /** Free for the game. Normally ''. */
  readonly tag?: string
  /** Its own gravity in place of that of the world, in m/s². Null, the normal value: it follows the world. `force` comes on top. */
  readonly gravity?: XYZ | null
  /** Share of what each solid and each other ball gives back, 0 to 1. Normally 1. */
  readonly bounce?: number
  /** Share of the `grip` of each solid, 0 to 1. Normally 1. A ball with 0 slides everywhere. */
  readonly grip?: number
  /**
   * Tags of the balls that it goes through, and '' for balls without a tag. One of the two is enough. A tag that no ball has is no error, because the ball may
   * come later. Only balls: to go through solids, give it a `layer` in a 2D world, or give the solids a `decide`.
   */
  readonly ignores?: readonly string[]
}

/** What is not given stays as it is, or is that of a normal steel ball for a new one. */
export interface BallSize {
  /** At least 0.5. A steel ball has 13.5. */
  readonly radius?: Mm
  /** In normal steel balls, more than 0. */
  readonly mass?: number
}

/** A new ball. With only a place, it is a normal steel ball that lies still. */
export interface NewBall extends BallState, BallSize, OwnValues {}

/** A ball bounced from a solid in the last step. The same side of a solid gives a ball at most one hit in a step, the fastest one. */
export interface Hit {
  /** What it is, in `world.events`. */
  readonly what: 'hit'
  /** The id of the ball. */
  readonly ball: number
  /** The id of the solid. */
  readonly solid: string
  /** Speed toward the solid just before the hit. */
  readonly speed: Speed
  /** Time since the start of the step. */
  readonly after: Seconds
  /** Where it was. */
  readonly place: XYZ
  /** Direction away from the solid, length 1. */
  readonly away: XYZ
}

/** A ball went into a sensor, out of it, or through a solid in the last step. Each one counts, also of the same solid. */
export interface Crossing {
  /** 'enter' and 'leave' come from a sensor, and 'pass' from a solid whose `decide` answered 'pass'. */
  readonly what: 'enter' | 'leave' | 'pass'
  /** The id of the ball. */
  readonly ball: number
  /** The id of the sensor or the solid. */
  readonly solid: string
  /** The speed of the ball. For 'pass': its speed toward the solid, as in a hit. */
  readonly speed: Speed
  /** Time since the start of the step. */
  readonly after: Seconds
  /** Where it was. */
  readonly place: XYZ
  /** Length 1. For 'enter' and 'pass', where the ball comes from, and for 'leave', where it goes: [0, 0, 0] if it lies still. */
  readonly away: XYZ
}

/** Two solids hit each other in the last step, and at least one of them is 'pushed'. Each of them hears it on its own. */
export interface PushedHit {
  /** What it is, in `world.events`. */
  readonly what: 'pushedHit'
  /** The one that hears it. */
  readonly solid: string
  /** The id of the other one. */
  readonly other: string
  /** The `tag` of the other one, or ''. */
  readonly otherTag: string
  /** Speed toward each other just before the hit. */
  readonly speed: Speed
  /** Time since the start of the step. */
  readonly after: Seconds
  /** Where it was. */
  readonly place: XYZ
  /** Direction away from the other one, length 1. */
  readonly away: XYZ
}

/** Two balls hit each other in the last step. The same two give at most one hit in a step, the fastest one. */
export interface BallHit {
  /** What it is, in `world.events`. */
  readonly what: 'ballHit'
  /** The smaller id. */
  readonly ball: number
  /** The larger id. */
  readonly other: number
  /** Speed toward each other just before the hit. */
  readonly speed: Speed
  /** Time since the start of the step. */
  readonly after: Seconds
  /** Where it was. */
  readonly place: XYZ
  /** Direction from `other` to `ball`, length 1. */
  readonly away: XYZ
}

/** The first thing in the way of a ball, see `ahead`. Either `solid` or `ball` is null. */
export interface Ahead {
  /** The id of the solid in the way. */
  readonly solid: string | null
  /** The id of the ball in the way. */
  readonly ball: number | null
  /** Where on the way: 0 at its start, 1 at its end. */
  readonly share: number
  /** The middle of the ball at the moment of the hit. */
  readonly at: XYZ
  /** The point where they touch. */
  readonly place: XYZ
  /** Direction away from the thing, length 1. */
  readonly away: XYZ
}

/** The exact state of a world, as plain data. It fits only a world with the same solids and the same `behavior`. */
export interface SavedWorld {
  /** The `behavior` of the engine that made it. */
  readonly behavior: number
  /** How `data` is built. */
  readonly format: number
  /** Only in the save of a 2D world, and only such a world takes it. */
  readonly is2D?: true
  /** Only in the save of a world with `crowds`, and only such a world takes it. */
  readonly crowds?: true
  /** Only for `load`. JSON can hold it. */
  readonly data: unknown
}

/** What `World.load` may do. */
export interface LoadOptions {
  /**
   * True: go on although the solids have changed. It is for tools that change a table while it runs, not a way to bring the save of a player into a new
   * version of a game. A changed solid with the same id and motion goes on as it was, in its new form, and all others start as they are in this world: after `put`, or as you switched and moved them there. It is an
   * error, and nothing changes, if the middle of a ball is inside of a changed solid, or if a 'pushed' solid is inside of another one or outside of its `within`. A goal of
   * `aim` or `carry` that is too far for the new form does not count. `load` does not know the way from the old to the new place: a wall that
   * jumps over a ball leaves it on the other side, and a floor that rises above the middle of a ball lets it fall. Normally false.
   */
  readonly solidsMayDiffer?: boolean
}

/** What `pinertia/crowds` gives, for `createWorld`. */
export interface CrowdWay {
  /** The version of the package that it belongs to. A world takes only its own one. */
  readonly version: string
}

/** What `createWorld` takes. */
export interface WorldOptions {
  /** 1 or more. One ball more is an error. Normally there is no limit. */
  readonly maxBalls?: number
  /** At the start [0, 0, -9.81], see `World.gravity`. With only two numbers, it is a 2D world, see `World2D`. */
  readonly gravity?: readonly [Acceleration, Acceleration, Acceleration] | undefined
  /** True opens a 2D world, see `World2D`. */
  readonly is2D?: false
  /**
   * `crowds` from `pinertia/crowds`: a pile of more than 20 balls costs less, and plays in another way. Without it, each touch has its exact moment, also in
   * a pile. It never changes, and a save fits only a world that has the same.
   */
  readonly crowds?: CrowdWay | undefined
}

/** Balls, solids, and what happens between them. */
export interface World {
  /** False: this world has heights. A 2D world has true, see `World2D`. It never changes, so set it in `createWorld`. */
  readonly is2D: false
  /** All balls as they are now. */
  readonly balls: readonly Ball[]
  /** All solids and sensors as they were put, in this order, also those that are switched off. To draw the table, or for a `Watch`. A frozen list, and the same one until `put` or `remove`. */
  readonly solids: readonly AnySolid[]
  /** What balls bounced from in the last step, by time, then solid, then ball. A touch slower than `limits.restSpeed` is silent, unless `kick` or `decide` sends the ball away faster. */
  readonly hits: readonly Hit[]
  /** Balls that went into or out of a sensor, or through a solid that let them pass, in the last step, in the same order. */
  readonly crossings: readonly Crossing[]
  /** Hits of pushed solids with other solids in the last step, one entry for each of the two, by time. Those with a ball are in `hits`. */
  readonly pushedHits: readonly PushedHit[]
  /** Hits between two balls in the last step, by time. Balls that lie on each other are silent. */
  readonly ballHits: readonly BallHit[]
  /**
   * The four lists above in one, by time. At the same moment, hits come first, then crossings, ballHits, and pushedHits. For rules in which the order counts, such as
   * a hole that takes the ball away. It is made when you read it. As in `hits`, only the fastest hit of each side in a step is there.
   */
  readonly events: readonly (Hit | Crossing | BallHit | PushedHit)[]
  /** Balls that a 'carried' solid lets pass from the end of the last step on, see `letsGo`. */
  readonly freed: readonly {
    /** The id of the ball. */
    readonly ball: number
    /** The id of the solid. */
    readonly solid: string
  }[]
  /** Normally null. The place of a ball that had more than 200 contacts in the last step and waited for the rest of it. Without `ball`, it was a 'pushed' solid. */
  readonly strained: {
    /** The id of the ball. */
    readonly ball?: number
    /** Where it waited. */
    readonly at: XYZ
  } | null
  /** For the whole world. At the start [0, 0, -9.81], as on a level floor. `slope(6.5)` is that of a table that leans by 6.5 degrees. Set all three at once: the list that it gives is frozen. */
  gravity: readonly [Acceleration, Acceleration, Acceleration]
  /** Air: how fast all balls lose their speed, 0 or more, in 1/s. Normally 0, which is none. A free ball comes `speed / drag` far, and one that falls gets no faster than `gravity / drag`. What you read there is higher by half a step of gravity, `gravity / 480`. It does not slow the spin, and nothing 'pushed'. */
  drag: number
  /** The share of the speed toward each other with which two balls leave each other, 0 to 1. It is multiplied by the own `bounce` of both. Normally 0.92, as measured with steel balls. */
  ballBounce: number
  /** How well two balls grip each other, 0 to 1. Normally 0.15, as measured with steel balls. */
  ballGrip: number
  /** Extra acceleration for one ball: magnets, wind. For air that slows all balls, use `drag`. It is asked at least once in each step, so it may only ask the world, and not count. Nobody asks it for a ball that the game holds. */
  force: ((ball: Ball) => XYZ | null) | null
  /**
   * Adds a solid or a sensor, or replaces the one with the same id. For a solid that comes and goes during the game, use `switch`, and for one that moves, `aim` or `carry`:
   * after a `put`, the engine prepares the whole table again, so it is not for every frame.
   * @throws `place-taken` if a ball or a 'pushed' solid is in its place, and `bad-input` if a field is wrong or missing. Then nothing changes.
   * @example
   * ```js
   * world.put({
   *   id: 'left',
   *   shapes: [{ is: 'wall', path: [[-95, 90], [-25, 90]], thick: 18, thickEnd: 12, bottom: 3, top: 30 }],
   *   motion: { is: 'hinge', at: [-95, 90, 0], stops: [-25, 25], tipSpeed: { up: 7 } }, // a flipper
   *   bounce: 0.6,
   *   grip: 0.4,
   * })
   * ```
   */
  put(solid: Solid | Sensor): void
  /** Takes a solid or a ball out of the world. The id of a solid is a text, and that of a ball is a number. A ball that is taken out of a sensor gives no 'leave'. */
  remove(id: string | number): void
  /** Switches a solid. Returns false, and it stays off, while something is in its place. */
  switch(id: string, on: boolean): boolean
  /** Is this solid switched on? */
  isOn(id: string): boolean
  /**
   * For 'turn' and 'slide': be at q at the end of the next step. It waits instead if it would squeeze a ball, see `blocked`.
   * Give a new q before each step. One that changes only once per frame makes the solid jump and stand in turns, and it throws the balls that it meets.
   * @throws `too-fast` if q is too far for one step. The message says how far it may go. And `wrong-motion` for any other motion.
   */
  aim(id: string, q: number): void
  /** For 'carried': be at this place at the end of the next step, straight there and the short way round. It waits instead if it would squeeze a ball, so always start from `where`. */
  carry(id: string, to: Pose): void
  /** Where a 'carried' or 'pushed' solid is now, and how fast. */
  where(id: string): PoseNow
  /** For 'pushed': this acceleration in the next step, in m/s². All calls before the step add up. Only x and y count. */
  pull(id: string, by: readonly [x: Acceleration, y: Acceleration, z: Acceleration]): void
  /** Puts a 'carried' or 'pushed' solid somewhere else at once, where it stands still. Only while it is switched off. */
  jump(id: string, to: Pose): void
  /**
   * Switches the coil of a hinge, `after` this time since the start of the next step: 0 or more, and normally 0. The last of several calls for one moment
   * counts, also if there are steps between the calls. Two calls that are about a microsecond apart or less are for one moment, and what comes in the last
   * microsecond of a step counts as the start of the next one.
   * @throws `wrong-motion` if it is no hinge with a `tipSpeed`.
   * @example
   * ```js
   * world.power('left', true) // the button goes down
   * world.power('left', false, 0.1) // and up again after exactly 0.1 s
   * ```
   */
  power(id: string, on: boolean, after?: Seconds): void
  /**
   * Is the coil of this hinge on now? A call of `power` counts from the next step on, or later with its `after`. So `power(id, !isPowered(id))` is no toggle
   * for a button that can be pressed twice between two steps: keep in your game what you ordered.
   */
  isPowered(id: string): boolean
  /** Where a moving solid is now: in degrees, or in mm for 'slide'. Always 0 for 'pushed'. */
  moved(id: string): number
  /** True if a solid had to wait in the last step or came less than a fifth of its way, or for 'pushed', if it was squeezed. */
  blocked(id: string): boolean
  /** The ball with this id as it is now, or null if it is not in the world, for example because it was taken out. */
  ball(id: number): Ball | null
  /**
   * Puts a new ball into the world and returns its id, which no other ball of this world had since the last `load`.
   * @throws `place-taken` if a solid or a ball is in its place, see `isFree`, and `too-many-balls` if the world has `maxBalls` already. Then there is no new ball.
   * @example
   * ```js
   * const ball = world.add({ at: [0, 500, 13.5], velocity: [0, 1, 0] }) // a steel ball that lies on the floor, and goes up the table
   * ```
   */
  add(ball: NewBall): number
  /** Puts a ball somewhere else, where it lies still or gets a new speed and spin. An error if its place is taken, see `isFree`. A solid that lets it pass now goes on to do so if the ball is still in it. */
  place(ball: number, to: BallState): void
  /** Adds to the speed of a ball at once, in m/s. Or to that of a 'pushed' solid, where only x and y count. */
  push(what: number | string, by: readonly [x: Speed, y: Speed, z: Speed]): void
  /**
   * Gives a ball another size, mass, tag, or other own values. It keeps its speed and goes on rolling. Shrinking works everywhere and does not move it. One that grows comes
   * out of what it touches, by at most three times as much as its radius grows, and never on the other side of a wall. If all that is in its way stands upright beside it, it only goes to the side. Returns false and changes nothing
   * if it finds no free place, if another ball is there, or if the ball grows while it passes a solid. All else is always taken: two balls that no longer
   * ignore each other while they are in each other go on through each other until they are apart, also if they lie still and that never comes.
   */
  change(ball: number, to: BallSize & OwnValues): boolean
  /** Holds a ball, or lets it go. A held ball stays where it is: balls bounce off it, a 'pushed' solid stops at it, and all others go through it. Returns false, and still holds it, if it shall go while a solid or a ball is in its place. To touch one is no reason. */
  hold(ball: number, on: boolean): boolean
  /** Is this place free for a ball of this size? With `ball`, it is asked for this ball: its own place and what it passes now do not count, so the answer is that of `place`. Less than 0.01 mm deep in something still counts as free. */
  isFree(at: XYZ, radius: Mm, ball?: number): boolean
  /** Free space around a ball of this size, up to the nearest solid. The floor under it counts, too, so for a ball that lies there it is 0. Below 0, a solid is there. With `ball`, solids that this ball passes now do not count. */
  room(at: XYZ, radius: Mm, ball?: number): Mm
  /** What a ball of this size, more than 0, hits first if it goes straight from `from` by `by`, or null. Everything stands still, and gravity does not count. With `ball`, the same as in `isFree`. No number of a place may be more than 1,000 km. */
  ahead(from: XYZ, by: XYZ, radius: Mm, ball?: number): Ahead | null
  /**
   * Where a ball of this size, more than 0, can lie here if only the solids count that never move: `at` if it is free, or else, for a ball that grew here from the
   * radius `from`, the nearest free place on its side of every wall. Null if it finds none. `except` names solids that do not count either, and no ball
   * counts. It changes nothing.
   */
  fit(at: XYZ, radius: Mm, from?: Mm, except?: readonly string[]): XYZ | null
  /** The solids that a ball touches now, in the order of `put`. No sensors, nothing that is off or that it passes, and none for a held ball. It changes nothing. */
  touching(ball: number): readonly string[]
  /** Goes on by exactly 1/240 s, and takes no other time. After an error of `decide` or `force`, only `load` helps. */
  step(): void
  /**
   * Says that the game shakes the table now, with a `force` or with the gravity. Call it before each step of the shaking. The engine takes the speed of a ball
   * that rolls to and fro in one place for half a second, or some would never come to rest. Without this call, a shaking of less than 2 mm can look like that.
   */
  wake(): void
  /**
   * Everything that moves in the world: all balls, solids, and buttons, but not the shapes. It changes nothing.
   * @example
   * ```js
   * const text = JSON.stringify(world.save())
   * world.step()
   * world.load(JSON.parse(text)) // back to the moment of the save, and on from there with the same bits
   * ```
   */
  save(): SavedWorld
  /**
   * Goes back to a save, in a world with the same solids, in any order. Gravity, `drag`, `ballBounce`, and `ballGrip` come from the save, too. The events of the last step are gone afterwards. A tool that changes a
   * table while it runs sets `solidsMayDiffer`.
   * @throws `wrong-save` if a solid differs, or if the save is broken or of another `behavior`, `too-many-balls` if it has more balls than `maxBalls`, and `place-taken` if a changed solid is where a ball is. Then nothing changes.
   */
  load(saved: SavedWorld, options?: LoadOptions): void
}
