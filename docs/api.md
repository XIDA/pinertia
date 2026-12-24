# API

Each public name once. How to use them is in the [guide](guide.md). Your editor shows the same words, because the types come with the package.

- [`pinertia`](#pinertia)
- [`World`](#world)
- [Solids](#solids)
- [Balls](#balls)
- [What happened](#what-happened)
- [Small types](#small-types)
- [`pinertia/play`](#pinertiaplay)
- [`pinertia/testing`](#pinertiatesting)

A `?` marks a field that you may leave out. Lengths are in mm, speeds in m/s, accelerations in m/s², angles in degrees, times in seconds, and weights in steel balls.

## `pinertia`

| Name | What it is |
| --- | --- |
| `createWorld(options?)` | Opens an empty `World`, with the gravity of a level floor on Earth: `[0, 0, -9.81]` |
| `slope(degrees)` | The gravity of a table that leans by so many degrees toward the player, for `world.gravity`. A pinball table has about 6.5, and 0 is a level floor. It has the same bits in every browser |
| `STEPS_PER_SECOND` | 240. So often `step` has to be called for one second of play |
| `limits` | `solidSpeed` 12: no solid moves faster by itself. `thrownSpeed` 25: in a world with a `carried` solid, no bounce of a moving solid makes a ball faster than this, or than it was. `restSpeed` 0.05: slower than this, nothing bounces or is reported |
| `behavior` | A number that goes up when the same calls give another result. Recordings and saves belong to one of them |
| `version` | The version of the package |
| `lineOf(road, off?)` | The finished line of a `Road` as a list of `RoadPoint`, to draw it, and to go on where it ends. Straight lines between the points are nowhere farther than `off` mm from the true road, normally 0.1 |
| `PinertiaError` | Every error that the engine throws on purpose. Its `code` is an `ErrorCode`, and its `message` ends with a repair |
| `ErrorCode` | The type of these codes. The [guide](guide.md#errors) has all of them with their repair |

### `WorldOptions`

| Field | What it is |
| --- | --- |
| `maxBalls?` | One ball more is an error. Without it, there is no limit |

## `World`

| Name | What it does |
| --- | --- |
| `step()` | Goes on by exactly 1/240 s, and takes no other time |
| `gravity` | For the whole world, in m/s², `[0, 0, -9.81]` at the start. `slope(6.5)` is that of a table that leans by 6.5 degrees. Set all three at once: the list that it gives is frozen |
| `ballBounce` | The share of the speed that two balls keep when they hit each other, 0 to 1. Normally 0.5 |
| `ballGrip` | How well two balls grip each other, 0 to 1. Normally 0.2 |
| `force` | A function that gets a `Ball` and returns an extra acceleration, or null: magnets, wind. It is asked at least once in each step, so it may only ask the world, and not count. Nobody asks it for a ball that the game holds |
| `put(solid)` | Adds a `Solid` or a `Sensor`, or replaces the one with the same `id`. An error, and nothing changes, if a ball or a `pushed` solid is in its place. For a solid that comes and goes during the game, use `switch` |
| `remove(id)` | Takes a solid or a ball out of the world. The id of a solid is a text, and that of a ball is a number |
| `switch(id, on)` | Switches a solid on or off. Returns false, and it stays off, while something is in its place |
| `power(id, on, after?)` | Switches the coil of a `hinge`, `after` this time since the start of the next step |
| `isOn(id)` | Is this solid switched on? |
| `isPowered(id)` | What `power` said last for this `hinge`, also while that press still waits for its step or its `after` |
| `aim(id, q)` | For `turn` and `slide`: be at `q` at the end of the next step. It waits if it would squeeze a ball |
| `carry(id, to)` | For `carried`: be at this `Pose` at the end of the next step. It waits if it would squeeze a ball |
| `pull(id, by)` | For `pushed`: this acceleration in the next step. All calls before the step add up. Only x and y count |
| `jump(id, to)` | Puts a `carried` or `pushed` solid somewhere else at once, only while it is switched off |
| `moved(id)` | Where a moving solid is now: degrees, or mm for `slide` |
| `where(id)` | Where a `carried` or `pushed` solid is now, as `PoseNow` |
| `blocked(id)` | True if a moving solid had to wait in the last step, or if a `pushed` one was squeezed |
| `add(ball)` | Puts a `NewBall` into the world and returns its id, which no other ball of this world had since the last `load`. An error if its place is taken |
| `place(ball, to)` | Puts a ball somewhere else, where it lies still or gets a new speed and spin. An error if its place is taken |
| `push(what, by)` | Adds to the speed of a ball, or of a `pushed` solid, where only x and y count |
| `hold(ball, on)` | Holds a ball, or lets it go. Solids go through a held ball, and balls bounce off it. Returns false, and still holds it, if it shall go while something is in its place |
| `change(ball, to)` | Gives a ball another size, weight, or other `OwnValues`. One that grows comes out of what it touches, and stays on its side of every wall. Returns false and changes nothing if it finds no free place, if another ball is there, or if the ball grows while it passes a solid |
| `tag(ball, tag)` | Gives a ball another tag |
| `ball(id)` | The ball with this id as it is now, or null if it is not in the world, for example because it was taken out |
| `balls` | All balls as they are now |
| `solids` | All solids and sensors as they were put, in this order, also those that are switched off. For a picture of the table, or for a `Watch`. A frozen list, and the same one until `put` or `remove` |
| `hits` | What balls bounced from in the last step, as a list of `Hit`, by time. A touch slower than `limits.restSpeed` is silent, unless `kick` or `decide` sends the ball away faster |
| `crossings` | Balls that went into or out of a sensor, or through a solid that let them pass, in the last step, as a list of `Crossing`, by time |
| `ballHits` | Hits between two balls in the last step, by time. Balls that lie on each other are silent |
| `touches` | Touches of `pushed` solids in the last step, by time |
| `freed` | Balls that a `carried` solid lets pass from now on, because it squeezed them for too long: a list of `{ ball, solid }` |
| `strained` | Normally null. The place of a ball that had too many contacts in the last step and waited for the rest of it: `{ ball, at }`. Without `ball`, it was a `pushed` solid |
| `isFree(at, radius, but?)` | Is this place free for a ball of this size? `but` is a ball that does not count |
| `room(at, radius, ball?)` | Free space around a ball of this size, up to the nearest solid. Below 0, a solid is there. With `ball`, solids that this ball passes now do not count |
| `ahead(from, by, radius, but?)` | What a ball of this size hits first on the straight way `by`, as `Ahead`, or null. Everything stands still, and gravity does not count |
| `fit(at, radius, from?, except?)` | The nearest free place for a ball that grew here from the radius `from`, on its side of every wall, or null. Only solids that never move count, without those in `except`. No ball counts |
| `touching(ball)` | The ids of the solids that a ball touches now |
| `save()` | The exact state, as a `SavedWorld` |
| `load(saved)` | Goes back to a save. The world needs the same solids, put in the same order. A save holds no events, so `hits`, `crossings`, `touches`, `ballHits`, and `freed` are empty until the next step, `strained` is null, and `blocked` is false |

## Solids

### `Solid`

| Field | What it is |
| --- | --- |
| `id` | Its unique name. Saves and the order of hits at the same moment depend on it |
| `shapes` | One or more of `Shape` |
| `motion?` | How it moves, see `Motion`. Without it, it never moves |
| `bounce` | What it gives back of a hit, see `Bounce` |
| `grip` | Friction, 0 to 1 |
| `brake?` | How much a ball slows down that rolls there, 0 to 1. Normally 0. Not for `hinge`, `carried`, and `pushed` |
| `spinBrake?` | How fast a ball stops turning on the spot there, 0 to 1. Normally 0. Not for `hinge`, `carried`, and `pushed` |
| `sensor?` | Never true: that is a `Sensor` |
| `tag?` | Free for your game. A `pushed` solid that touches this one hears it |
| `kick?` | Kicks away each ball that hits it, see `Kick`. Not together with `decide` |
| `decide?` | A function that gets the `Hit` and the `Ball` at the moment of a hit, and returns an `Answer` |

### `Sensor`

It stops no ball, and only reports `enter` and `leave` in `crossings`. So it has no `bounce`, `grip`, `kick`, or `decide`. With a `brake` and only floors, it is a ground, such as sand or ice: it reports nothing, and changes the floor of the same height.

| Field | What it is |
| --- | --- |
| `id` | Its unique name |
| `sensor` | Always true |
| `shapes` | One or more. Only `wall` and `arc`, or for a ground, only `floor` |
| `motion?` | Only `turn` and `slide`. Not for a ground |
| `brake?` | Makes it a ground: how much a ball slows down that rolls there, 0 to 1 |
| `spinBrake?` | Only for a ground: how fast a ball stops turning on the spot there, 0 to 1. Without it, as the floor under it |
| `tag?` | Free for your game |

### `Shape`

For a solid with a `motion`, the shapes are given as they stand for `q` = 0.

| Value of `is` | Its other fields |
| --- | --- |
| `wall` | `path`: points `[x, y]`, one or more. `thick`: its whole thickness, or the diameter of a post. `thickEnd?`: the same at the last point. `bottom?`, `top`: heights. `bottom` is normally 0 |
| `arc` | `at`: the middle `[x, y]`. `radius`: to the middle of its thickness. `start`, `sweep`: angles, up to 360. `thick`: its whole thickness. `bottom?`, `top`: heights |
| `road` | `path`: two or more points `[x, y, z]`. `width`. `side`: the height of its side walls, which stand upright, 0 for none |
| `road` | Without a `path`, in pieces. `at`: where the middle of its floor starts, `[x, y, z]`. `angle`: its direction seen from above. `slope?`: how steep it starts, normally 0. `pieces`: a list of `RoadPiece`. `width`. `side`: the height of its side walls, which stand square on the floor, 0 for none |
| `floor` | `outline`: three or more points `[x, y]` without a dent. `z`: its height |
| `floor` | Without `z`, it leans. `outline`: three or more points `[x, y, z]` in one plane, or up to 0.1 mm beside it, without a dent |
| `block` | `corners`: points `[x, y]` without a dent. `round`: how far the body goes around them, more than 0. `bottom?`, `top`: heights. Only for the motion `pushed`, which has exactly one |

### `Road`

The type of the shape `road` alone.

### `RoadPiece`

| Kind | Its other fields |
| --- | --- |
| `go`: straight on, in mm | `width?`: that at its end, normally the same as at its start |
| `up`: a bend by these degrees, from -360 for down to 360 | `radius`: that of its floor. `shift?`: how far it goes to the left on its way, below 0 to the right. `width?`: as for `go` |

### `RoadPoint`

| Field | What it is |
| --- | --- |
| `at` | The middle of the floor there, `[x, y, z]` |
| `angle` | The way on, seen from above. The next road starts with it |
| `slope` | How steep it goes on there. After a loop, this is 360 more |
| `width` | From one edge to the other. Where a `path` turns, this is more than the `width` of the road |
| `along` | `angle` and `slope` as a direction in space of length 1 |
| `left` | The direction across to the left edge, of length 1. It is always level |
| `up` | The direction of the side walls, of length 1: upright along a `path`, and square on the floor of `pieces` |

### `Motion`

| Value of `is` | Its other fields |
| --- | --- |
| `hinge` | `at`: a point `[x, y, z]` of its axis. `axis?`: the direction of the axis, normally straight up. `stops`: rest and end in degrees. `tipSpeed?`: `{ up, down? }`, the speed of its far end when it arrives without a ball, with the coil on and off. `down` is normally half of `up`. `tipWeight?`: how hard it is to push back, felt at its far end. Normally 0.2 |
| `turn` | `at`: a point of its axis. `axis?`: as for `hinge` |
| `slide` | `along`: its direction `[x, y, z]`, of length 1 |
| `carried` | `at`: its middle `[x, y, z]`. `letsGo?`: with false, it never lets a ball pass that it squeezes. Only for the shape `wall` |
| `pushed` | `at`: its middle `[x, y, z]`. `weight`. `brake`: how strongly it slows down by itself, 0 to 1. `within`: corners of an area without a dent that it never leaves |

### `Bounce`

The share of the speed that a ball gets back, 0 to 1. A number is the same share at each speed. `{ slow, fast }` is rubber: `slow` up to 1 m/s, `fast` at 10 m/s, and in between and above, 1 / share grows evenly with the speed. `fast` is at least a fifth of `slow`, and at most `slow`.

### `Kick`

The speed in m/s with which a ball leaves, straight away from the surface. A number kicks after each hit faster than `limits.restSpeed`, 0.05 m/s: these are all hits that `hits` reports, and a ball that only lies there is not kicked. `{ speed, above? }` kicks only after a hit faster than `above`, which is normally 0.05, too. A slower one bounces normally.

### `Answer`

What `decide` returns: `'bounce'`, `'pass'`, or the speed with which the ball leaves. After `'pass'`, the ball is free of the whole solid until it has left all of its shapes.

### `Pose`

| Field | What it is |
| --- | --- |
| `at` | The middle of a `carried` or `pushed` solid, `[x, y]` |
| `angle` | How far it is turned from its shapes as given. 0 for `pushed` |

### `PoseNow`

A `Pose`, and:

| Field | What it is |
| --- | --- |
| `velocity` | How fast its middle was in the last step, `[x, y]` |

## Balls

### `Ball`

Read only. `place`, `push`, `tag`, `change`, and `hold` act on it.

| Field | What it is |
| --- | --- |
| `id` | Its number |
| `tag` | Free for your game. Normally `''` |
| `x` | Its middle |
| `y` | Its middle |
| `z` | Its middle |
| `vx` | Its speed |
| `vy` | Its speed |
| `vz` | Its speed |
| `sx` | Its turning speed around x, in degrees per second |
| `sy` | The same around y |
| `sz` | The same around z |
| `radius` | Its size |
| `mass` | Its weight |
| `held` | True while `hold` holds it |
| `gravity` | Its own gravity, or null for that of the world |
| `bounce` | Its own share, see `OwnValues` |
| `grip` | Its own share, see `OwnValues` |
| `ignores` | Tags of the balls that it goes through |

### `BallState`

| Field | What it is |
| --- | --- |
| `at` | The middle of the ball, `[x, y, z]` |
| `velocity?` | Its speed, `[x, y, z]`. Without it, it has none |
| `spin?` | Its turning speed around x, y, and z, in degrees per second. Without it, it does not turn |

### `BallSize`

| Field | What it is |
| --- | --- |
| `radius?` | At least 0.5. A steel ball has 13.5 |
| `mass?` | More than 0. A steel ball has 1 |

### `OwnValues`

| Field | What it is |
| --- | --- |
| `gravity?` | Its own gravity in place of that of the world. Null: it follows the world |
| `bounce?` | Share of what each solid gives back, 0 to 1. Normally 1 |
| `grip?` | Share of the `grip` of each solid, 0 to 1. Normally 1 |
| `ignores?` | Tags of the balls that it goes through, and `''` for balls without a tag. One of the two is enough |

### `NewBall`

A `BallState` with a `BallSize` and `OwnValues`, and:

| Field | What it is |
| --- | --- |
| `tag?` | Free for your game |

## What happened

### `Hit`

A ball bounced from a solid.

| Field | What it is |
| --- | --- |
| `ball` | The id of the ball |
| `solid` | The id of the solid |
| `speed` | Speed toward the solid just before the hit |
| `after` | Time since the start of the step |
| `place` | Where it was, `[x, y, z]` |
| `away` | Direction away from the solid, of length 1 |

### `Crossing`

A ball went into a sensor, out of it, or through a solid.

| Field | What it is |
| --- | --- |
| `what` | `'enter'` or `'leave'` for a sensor, and `'pass'` for a solid whose `decide` answered `'pass'` |
| `ball` | The id of the ball |
| `solid` | The id of the sensor or the solid |
| `speed` | The speed of the ball. For `'pass'`: its speed toward the solid, as in a hit |
| `after` | Time since the start of the step |
| `place` | Where it was, `[x, y, z]` |
| `away` | Of length 1. For `'enter'` and `'pass'`: where the ball comes from. For `'leave'`: where it goes. `[0, 0, 0]` if it lies still |

### `BallHit`

| Field | What it is |
| --- | --- |
| `ball` | The smaller id of the two balls |
| `other` | The larger id |
| `speed` | Speed toward each other just before the hit |
| `after` | Time since the start of the step |
| `place` | Where it was |

### `Touch`

Two solids touched, and at least one of them is `pushed`. Each of the two hears it on its own, so one touch gives two entries.

| Field | What it is |
| --- | --- |
| `solid` | The one that hears it |
| `other` | The other one |
| `by` | The `tag` of the other one, or `''` |
| `speed` | Speed toward each other just before the touch |
| `after` | Time since the start of the step |
| `place` | Where it was |
| `away` | Direction away from the other one, of length 1 |

### `Ahead`

| Field | What it is |
| --- | --- |
| `solid` | The id of the solid in the way, or null |
| `ball` | The id of the ball in the way, or null |
| `share` | Where on the way: 0 at its start, 1 at its end |
| `at` | The middle of the ball at the moment of the hit |
| `place` | The point where they touch |
| `away` | Direction away from the thing, of length 1 |

### `SavedWorld`

Plain data that JSON can hold.

| Field | What it is |
| --- | --- |
| `behavior` | It fits only an engine with the same one |
| `format` | How `data` is built |
| `data` | Only for `load` |

## Small types

| Name | What it is |
| --- | --- |
| `Mm` | A length |
| `Degrees` | An angle |
| `Speed` | m/s |
| `Acceleration` | m/s² |
| `Seconds` | A time |
| `XY` | A point seen from above, `[x, y]` |
| `XYZ` | A point with its height, or a direction, speed, or acceleration, `[x, y, z]` |

## `pinertia/play`

For a game that draws. The guide [shows it](guide.md#draw-between-two-steps).

| Name | What it does |
| --- | --- |
| `Play` | `new Play(world)` runs a world in real time and says what to draw |
| `Quaternion` | The type of `turned`: four numbers `[x, y, z, w]`, as most 3D libraries take them |

### `Play`

| Call | What it does |
| --- | --- |
| `go(seconds, each?)` | Does all steps that are due after this time, and keeps the rest for the next call. `each(step)` is called once for each of them and must call `step()` exactly once. A negative time counts as 0 |
| `after(seconds)` | The `after` for `power`, for something that happened so long after the last `go` |
| `ball(id)` | Where to draw a ball: `at`, its middle, and `turned`, a `Quaternion`. Null if it is not in the world. `turned` is not in a save, and through the steps between two pictures, the ball turns evenly |
| `moved(id)` | Where to draw a `hinge`, a `turn`, or a `slide`: degrees, or mm |
| `pose(id)` | Where to draw something `carried` or `pushed`, as a `Pose` |

## `pinertia/testing`

For tests, and not for a game: it is slow.

| Name | What it does |
| --- | --- |
| `Watch` | `new Watch(world, solids)` judges a world with its own geometry. Its `step()` does one step and returns the first fault as a text, or undefined. `solids` are all that you put. `deepest` is the deepest place so far in mm, and `strained` counts the steps in which a ball had too many contacts |
| `insideStep(world)` | Does one step and returns the moments on the way, as a list of `MomentInStep` |
| `gapTo(solid)` | Returns a function that gets a point, and for a moving solid its `q` and middle, and returns the distance from the solid. Below 0, the point is inside |

### `PlayingWorld`

The type of world that `Watch` and `insideStep` take: a `World`, also if your game has put its own `save` and `load` in place of those of the world.

### `MomentInStep`

| Field | What it is |
| --- | --- |
| `after` | Time since the start of the step |
| `balls` | A map from the id of each ball to its middle |
| `velocities` | A map from the id of each ball to the speed with which it came here, in mm per second |
| `q` | A map from the id of each moving solid to its `q` |
| `middles?` | A map from the id of each `carried` or `pushed` solid to its middle |
| `speeds?` | A map from these ids to the speed of the middle, in mm per second |
