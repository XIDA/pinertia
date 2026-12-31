# Guide

Everything that Pinertia can do, with short pieces of code. Each name with all of its fields is in the [API](https://xida.github.io/pinertia/api/).

All pieces of code of this page, one after the other, are one program that runs in Node. A test does that.

- [Units and axes](#units-and-axes)
- [The world and its steps](#the-world-and-its-steps)
- [Draw between two steps](#draw-between-two-steps)
- [Solids and their shapes](#solids-and-their-shapes)
- [Moving solids](#moving-solids)
- [Materials](#materials)
- [What happened](#what-happened)
- [Rules of a solid](#rules-of-a-solid)
- [Balls](#balls)
- [Ask the world](#ask-the-world)
- [A whole table](#a-whole-table)
- [A 2D world](#a-2d-world)
- [What says no, and how](#what-says-no-and-how)
- [Save, load, and record](#save-load-and-record)
- [Errors](#errors)
- [When something looks wrong](#when-something-looks-wrong)
- [See what the engine knows](#see-what-the-engine-knows)
- [Test your game](#test-your-game)
- [Known limits](#known-limits)

## Units and axes

| What | Unit |
| --- | --- |
| Length | mm. A steel ball has a radius of 13.5 |
| Speed | m/s. 1 m/s moves a ball by 1 mm in 1 ms. A hard shot has 3 m/s, so 2000 is meant in mm/s |
| Acceleration | m/s² |
| Angle | Degrees. 0 points right, 90 up the table, and turning to the left is positive |
| Turning speed of a ball | Degrees per second |
| Time | Seconds |
| Mass | Steel balls. 1 is a normal steel ball |

A [2D world](#a-2d-world) has no z, and all else here is true for it, too. In a 3D world, x points right, y up the table, away from the player, and z up from the floor. A place is the middle of a ball, so a steel ball that lies on a floor of height 0 has z = 13.5.

## The world and its steps

```js
import { createWorld, PinertiaError, slope, STEPS_PER_SECOND } from 'pinertia'

const world = createWorld({ gravity: slope(6.5) })
```

A new world is empty. Without a `gravity`, it is `[0, 0, -9.81]`, as on a level floor, and `world.gravity` changes it at any time. The floor of a table stays level here too, and its slope is part of the gravity. `slope(6.5)` gives the gravity of a table that leans by 6.5 degrees: `[0, -1.11, -9.75]`, with all digits, and the same bits in every browser. If you write your own and one direction must have none, write a plain 0: `Math.cos(Math.PI / 2)` is 6e-16, and that slowly pulls a ball out of its plane.

`world.step()` goes on by exactly 1/240 of a second. Call it 240 times for each second of play, however many frames your game draws. Read the events, `blocked` and `world.strained` after the step. The next step clears them before it asks a rule. Inside `decide` and `force`, `world.strained` is always `null`, with or without a load. Store any results your rules need before you start the next step. Everything that you read afterwards, such as `world.balls` and `world.hits`, belongs to the end of this step.

The engine is deterministic: the same calls give the same game, to the last bit. [A recording](#save-load-and-record) says what must be the same for that. By default, it works out the moment of each hit inside the step. This is called continuous collision detection, and it keeps a fast ball from tunneling through a thin wall.

For a game that draws, [`Play`](#draw-between-two-steps) makes these calls.

A press of a button can have its exact time. The third number says how long after the start of the next step it happens. It may also be longer than a step:

```js
const flipper = (id, x, side) => ({
  id,
  shapes: [{ is: 'wall', path: [[x, 100], [x + 70 * side, 100]], thick: 18, thickEnd: 12, bottom: 3, top: 30 }],
  motion: {
    is: 'hinge',
    at: [x, 100, 0],
    stops: [-25 * side, 25 * side],
    tipSpeed: { up: 8 },
  },
  bounce: 0.5,
  grip: 0.4,
})
world.put(flipper('left', -100, 1))
world.put(flipper('right', 100, -1))

world.power('left', true, 0.002) // the button goes down 2 ms after now
world.power('left', false, 0.1) // and up again after 100 ms
world.step()
world.isPowered('left') // true: the coil is on now, and `power` counts from the next step on
```

A time below 0 is an error, so take two moments from each other with `Math.max(0, moment - now)`. For a clock of your own, count steps: one that adds `1 / 240` again and again is a microsecond wrong after some hours, and much sooner if it begins with a large number, such as the seconds of a date.

Hardly any game notices the rest. Two calls for one flipper that are about a microsecond apart or less are for one moment: only the last call counts, also if there are steps between the two. What comes in the last microsecond of a step counts as the start of the next one. Presses of two flippers that are less than a nanosecond apart can come at once.

## Draw between two steps

A screen does not show 240 frames in a second, and often not a whole number of steps for each frame. `pinertia/play` does the steps that are due and says where everything is between the last two of them. It is an entry of its own, so a game that does not draw loads nothing of it.

```js
import { Play } from 'pinertia/play'

const play = new Play(world)
let last = 0 // the time of the last frame, in ms
const since = (now) => Math.min((now - last) / 1000, 0.1) // after a pause, the game goes on without a rush

function frame(now, draw) {
  play.go(since(now), (step) => {
    // Here, a game moves its solids.
    step()
    for (const { solid } of world.hits) console.log(solid) // and here, it counts points
  })
  last = now
  for (const { id } of world.balls) {
    const { at, turned } = play.ball(id)
    draw(id, at, turned)
  }
  draw('left', play.moved('left'))
}

frame(1000 / 60, () => {})
```

- **Your function is called once for each step**, and it calls `step` exactly once. A slow phone may need 12 steps for one frame, and a fast screen sometimes none. `hits` and all other events hold only the last step, so read them in this function, and never beside `go`. A game that needs no events leaves it out.
- **`play.ball(id)`** gives `at`, the place, and `turned`, for a ball with a pattern. In Three.js, that is `mesh.position.set(...at)` and `mesh.quaternion.set(...turned)`. **`play.moved(id)`** is for a `hinge`, a `turn`, and a `slide`, and **`play.pose(id)`** for something `carried` or `pushed`.
- **A solid is drawn as you gave it, and then moved.** A `hinge` and a `turn`: turned by `play.moved(id)` degrees around their `at`. A `slide`: pushed by `play.moved(id)` mm along its `along`. Something `pushed`: pushed by the way from its `at` to that of `play.pose(id)`. Something `carried`: the same, and turned by the `angle` of the pose around its new `at`.
- What your game puts somewhere else with `place`, `jump`, or `load` is drawn there at once, and never on the way.
- `go` has no limit: `go(60)` plays a minute. So limit the time yourself, as `since` does. Slow motion is a smaller time, such as `0.2 * since(now)`, for `go` and for `after`. A pause is no `go` at all.
- `play.go(1 / STEPS_PER_SECOND)` is always exactly one step, for a test or to go on step by step.
- Your function cannot end `go` early. If the game is over in one of the steps, remember it, and act on it after `go`.

A press keeps its exact time with `play.after`. Give it the same `since`, or the flipper goes up late after a pause:

```js
const press = (id, on, event) => world.power(id, on, play.after(since(event.timeStamp)))

press('left', true, { timeStamp: 20 }) // here in place of the event of a key
```

**In a worker**, `Play` stays beside the world, because it asks the world directly. The page can then ask for each frame with a message, and draws it one message late. If the page shall not wait, let the worker send the places of each step, and mix them in the page.

## Solids and their shapes

A solid has a name, one or more shapes, and a material:

```js
const at = (points) => ({ is: 'floor', outline: points, z: 0 })
world.put({
  id: 'floor',
  shapes: [at([[-250, 0], [250, 0], [250, 1000], [-250, 1000]])],
  bounce: 0.3,
  grip: 0.2,
})
world.put({
  id: 'sides',
  shapes: [
    { is: 'wall', path: [[-250, 0], [-250, 750]], thick: 10, top: 40 },
    { is: 'wall', path: [[250, 0], [250, 750]], thick: 10, top: 40 },
    { is: 'arc', at: [0, 750], radius: 250, start: 0, sweep: 180, thick: 10, top: 40 },
  ],
  bounce: 0.5,
  grip: 0.2,
})
world.put({
  id: 'ramp',
  shapes: [
    { is: 'road', path: [[-180, 350, 0], [-180, 550, 60], [-180, 700, 60]], width: 45, side: 25 },
    { is: 'wall', path: [[-204, 445], [-180, 469], [-156, 445]], thick: 6, top: 26 }, // under it, see below
  ],
  bounce: 0.3,
  grip: 0.2,
})
```

In TypeScript, a shape is a `Shape`, and the whole is a `Solid`. In a 2D world, they are `Shape2D` and `Solid2D`.

| Shape | What it is |
| --- | --- |
| `wall` | Upright along a line, with round ends, from height `bottom`, normally 0, to `top`. `thick` is its whole thickness, half of it on each side of the line. A line of one point is a post, and `thick` is its diameter. With `thickEnd`, its last piece gets thinner or thicker, as for a flipper |
| `arc` | Upright and exactly round. It starts at the angle `start` and goes on to the left for `sweep` degrees. 360 is a ring |
| `road` | A ramp or bridge. It is level across and has side walls that are `side` high. It goes along a `path` of points with heights, or in `pieces` that also bend up and down, exactly round: loops, half pipes, hills, see [below](#loops-half-pipes-and-round-hills) |
| `floor` | A flat floor at the height `z`. Its outline has no dent: build an L from two floors. Without `z`, each corner is `[x, y, z]`, and the floor leans. Several around a hole are a funnel |
| `block` | Filled, with rounded corners and without a dent. For a solid that balls push around, see [Moving solids](#moving-solids), and for a [sensor](#what-happened) that covers a whole area. In a [2D world](#a-2d-world), a solid that stands still or slides may have one, too, also with dents |

**`side` is measured square to the floor along the center line.** In a bend that climbs, the wall on the inside is a little lower: 3% on a road that is 45 mm wide and climbs with 20 degrees around a radius of 120 mm, and 37% in a bend that is as tight as the road is wide and climbs with 45 degrees. Take a wider bend or a higher `side` there. On a `path` steeper than 60 degrees, both walls get lower: at 75 degrees, they have half of their height. A road in `pieces` has no such end.

**A bend to a side** in a `path` is made of straight pieces, and a ball loses speed at each corner. So give it a point at least every 15 degrees. For a wall, `arc` is exactly round and even better. A steel ball rolled with 1.5 m/s through a road that turns by 90 degrees with a radius of 120 mm, `bounce` 0.3, and `grip` 0.2:

| Degrees between two points | Share of the speed that is left |
| --- | --- |
| 45 | 0.50 |
| 15 | 0.60 |
| 1 | 0.64 |

**The start of a road** must look at the tip of a flipper, or hardly a shot gets up.

In TypeScript, give a helper such as `at` its type, `(points: XY[]): Shape`, and one that makes a whole solid `: Solid`. Otherwise `is` is only a `string`, and `put` does not take it.

**A road that bends** needs three things, or a ball stops on it:

- **One road for the whole way.** It is as wide in a bend as elsewhere. Where two roads meet at an angle `a`, a ball finds only `width * (1 + cos(a)) / 2`. Two roads of 35 mm stop every ball of 27 mm from 57 degrees on, and two of 28 mm from 22 degrees on.
- **A bend that is not too tight.** `put` refuses a road that folds over itself: the middle line needs a radius of more than half the width. A turn of 90 degrees with a radius of 1 ball leaves about half of the speed, with 3 balls about two thirds.
- **A slope everywhere.** With a `spinBrake` of 0.002, a ball that leans on the side wall lies still where the corner of floor and wall falls by less than 0.2 degrees. In a bend, that corner can be more level than the middle of the road. So give each piece at least 1 degree, also at its highest place, and seen on the tilted table.

For a road made from a path, each section uses the shorter diagonal. When the lengths differ by less than 0.0001 mm, the direction of the bend decides.

**The space under a road** is a trap where it is lower than a ball, 27 mm for a steel ball: one that rolls down the table from behind gets wedged there. So close it with a wall like that of `ramp` above. Its tip points up the table, so a ball rolls off to both sides: a level wall is a shelf, and one with its tip down is a bag. Its two ends reach both edges of the road, and stand where the road is as high as a ball. And its `top` stays below the road. If you close the long sides of a road instead, for example in a bend, close it across its upper end, too, where it is about as high as two balls. Otherwise, a ball comes in there and stays.

Two shapes may overlap, and it is the normal way to build a corner. A world has no edges: a ball that leaves the floor falls for ever, so look for it and take it back. A glass over the table is a `floor` above everything, such as one at `z: 110`: a floor stops balls from both sides. Make a floor only as large as the table. One of 1 x 1 m costs a world 0.24 MB, and one of 10 x 10 m costs it 8 MB, and about 5 ms more at its first step.

`put` replaces a solid with the same `id`. So if a list has the same `id` twice, only the last of the two stands. If a ball is in the way, it is an error and nothing changes. `world.remove(id)` takes a solid away. `world.switch(id, false)` only switches it off, as for a drop target that sinks, and `world.switch(id, true)` brings it back, or returns `false` while something is in its place. `world.isOn(id)` says which of the two it is.

Do not `put` a solid in every frame to move it: that is what `aim` and `carry` are for. After a `put`, the engine prepares the whole table again. On [the whole table](#a-whole-table) with one ball, a step takes about 0.005 ms on a desktop PC, and a `put` of one bumper with the step after it 0.06 ms.

`world.solids` has all solids as you put them, in the same order. A drawing can start from it, so your game needs no list of its own.

### Loops, half pipes, and round hills

A `road` in `pieces` starts `at` the middle of its floor and goes to one `angle`, never to a side. Each piece goes on where the last one ended: `go` is straight on, and `up` is a bend by so many degrees, or down if it is below 0. A ball feels no edge between them.

```js
world.put({
  id: 'loop',
  shapes: [
    {
      is: 'road',
      at: [120, 100, 0],
      angle: 90, // to larger y
      width: 40,
      side: 20,
      pieces: [{ go: 60 }, { up: 280, radius: 80, shift: 60 }, { up: 70, radius: 35 }],
    },
    { is: 'wall', path: [[80, 215], [110, 245], [140, 215]], thick: 6, top: 26 }, // under it, as with a ramp
  ],
  bounce: 0.3,
  grip: 0.2,
})
```

- **A loop** needs a `shift` to one side, at least as wide as the road, or it comes down on its own start. If it is made of several bends, give the `shift` to the one at the top: the two ways must be beside each other already where they cross. A ball that rolls already gets around if it is faster than `sqrt(27 / 7 * 9.81 * r)`, with `r = (radius - 13.5) / 1000` for a steel ball: 1.6 m/s here. One that only got a `velocity` slides first and needs 1.4 times as much. Below that, it falls off as a real one does. The side walls lead it to the side, and rubbing on them costs speed, so shoot a little harder or give them a low `grip`. **End it with a bend that still falls**, as here. An end that is level goes uphill on a table that leans, so a slow ball rolls back into the loop and stays there.
- **A ramp** without a kink is `[{ up: 20, radius: 300 }, { go: 200 }, { up: -20, radius: 300 }]`.
- **A half pipe** starts with `slope: -90` and has `{ up: 180, radius }`, or a `go` between two bends of 90. Its `at` is its upper edge, so for the lowest place at height 0 it is `[x, y, radius]`.
- **A hill** is a bend up, one down of twice as much, and one up. On its top, a ball that is faster than `sqrt(9.81 * r)` flies off, with `r = (radius + 13.5) / 1000`.
- The `radius` of a bend up must be larger than that of the ball, or the ball does not fit in and stops there.
- `width` in a piece is that at its end, so a road can get narrow. It works in bends, too.
- To go on with a bend to a side, end the road level and start another one there, along a `path`. `lineOf` says where, see [below](#draw-a-road). In the same solid, a ball feels no edge there.
- The lower side is as solid as the upper side. Open ends and edges have no thickness.
- It may move with `turn`, `slide`, and `hinge`. A `pushed` solid cannot stand on a bend, so `put` says no if its `within` reaches one, or if a road with a bend moves in the same world.

**A funnel** is a ring of floors that lean. Their corners may be rounded to a tenth of a mm. At each edge between two floors, a ball loses a little, so take many of them. A ball that starts here with 0.8 m/s circles for 19 s, and for 3 s with 6 floors:

```js
import { cos, sin } from 'pinertia' // in degrees

const FLOORS = 24
const corner = (i, radius, z) => {
  const angle = (i * 360) / FLOORS
  return [700 + radius * cos(angle), 400 + radius * sin(angle), z]
}
world.put({
  id: 'funnel',
  shapes: Array.from({ length: FLOORS }, (_, i) => ({
    is: 'floor',
    outline: [corner(i, 200, 80), corner(i + 1, 200, 80), corner(i + 1, 30, 0), corner(i, 30, 0)],
  })),
  bounce: 0.3,
  grip: 0.2,
})
```

### Draw a road

`lineOf(road)` gives the finished line of any road, also along a `path`: points from its start to its end, so close together that straight lines between them are nowhere farther than 0.1 mm from the road on which the balls roll. For another distance, give it as the second number.

```js
import { lineOf } from 'pinertia'

const side = 20
const edges = lineOf({ is: 'road', at: [120, 100, 0], angle: 90, width: 40, side, pieces: [{ go: 60 }, { up: 30, radius: 200 }] }).map(
  ({ at, width, left, up }) => {
    const corner = (across, high) => at.map((x, i) => x + left[i] * across + up[i] * high)
    const half = width / 2
    return { left: corner(half, 0), right: corner(-half, 0), leftTop: corner(half, side), rightTop: corner(-half, side) }
  },
)
```

Draw a road that lies on a floor 0.5 mm higher, or the two flicker. For a scene in Three.js, [this file](https://github.com/XIDA/pinertia/blob/main/website/src/table/mesh.ts) makes a mesh of each shape.

The last point is where the next road starts: `const { at, angle, slope, width } = lineOf(first).at(-1)`, and then `{ is: 'road', at, angle, slope, width, side, pieces }`.

## Moving solids

| `motion` | What moves it | For |
| --- | --- | --- |
| `hinge` | A coil, and balls push it back | Flippers, swinging gates, spinners |
| `turn` | Your game, with `aim` | Spinning discs, lifting ramps |
| `slide` | Your game, with `aim` | Plungers, doors, elevators |
| `carried` | Your game, with `carry`: anywhere, also while it turns | Things that hunt or patrol |
| `pushed` | Balls, and solids that move level | A puck, a crate |

**A flipper** is a `hinge`. Its shapes stand where they are for the angle 0, and `stops` are its rest and its end as angles from there. The left one goes from -25 to 25, and the right one, whose shape points left, from 25 to -25. `tipSpeed` is the speed of its far end when it arrives without a ball. It starts at 0 and gets evenly faster, so if you know how long the swing takes, `tipSpeed = 2 * reach * angle / seconds`. The `reach` goes from the axis to the outer edge of the far end, in meters, and the `angle` is in radians: 76 mm and 50 degrees in 19 ms are 7 m/s. Normally, it goes back half as fast (`tipSpeed.down`), and a ball at its far end feels the mass of a fifth of a ball (`tipMass` 0.2). So a light ball slows it down less, and flies off faster than a steel ball. Without `tipSpeed`, it has no coil and swings freely, for example as a gate.

The best shot of a ball that rolls along a flipper leaves it with about 0.4 times `tipSpeed`, and half of all shots stay below 0.3 times. Its length and its swing hardly count. So far does the best shot go up a table that leans by 6.5 degrees:

| `tipSpeed.up` | 5 | 6 | 7 | 8 |
| --- | --- | --- | --- | --- |
| `tipMass` 0.2 | 1.3 m | 1.9 m | 2.6 m | 3.3 m |
| `tipMass` 0.5 | 2.7 m | 3.8 m | 4.8 m | 5.9 m |

In a [2D world](#a-2d-world), take about 3/4 of these speeds: the ball does not have to start to roll there, so the same flipper shoots almost twice as far.

**One shot, one sound, one count.** A flipper that swings can hit the same ball several times, a few milliseconds apart, and the first hit is not always the hardest. A ball that lies on it gets a push and mostly no hit at all. So for sounds and points, tell each ball once in a swing, as loud as the flipper is fast there:

```js
/** Calls `tell(ball, speed, isShot)` once for each ball that a swing throws, and for each hit while it does not swing. `reach`: from its axis to its far end, in mm. */
function shotsOf({ id, motion: { at, stops, tipSpeed } }, reach, tell) {
  const struck = new Set() // whom this swing has thrown already
  let isSwinging = false
  return {
    power(on) {
      world.power(id, on)
      struck.clear()
      isSwinging = on
    },
    afterStep() {
      const hits = new Map()
      for (const { ball, solid, speed } of world.hits) {
        if (solid === id) hits.set(ball, speed)
        else if (solid !== 'floor') struck.delete(ball) // when it comes back from there, it is a new shot
      }
      if (!isSwinging) return hits.forEach((speed, ball) => tell(ball, speed, false))
      const angle = (world.moved(id) * Math.PI) / 180
      for (const { id: ball, x, y } of world.balls) {
        const [right, up] = [x - at[0], y - at[1]]
        const isAbove = Math.cos(angle) * up > Math.sin(angle) * right
        if (struck.has(ball) || !(hits.has(ball) || (isAbove && world.touching(ball).includes(id)))) continue
        struck.add(ball)
        const speed = tipSpeed.up * Math.min(1, Math.hypot(right, up) / reach)
        tell(ball, Math.max(speed, hits.get(ball) ?? 0), true)
      }
      isSwinging = world.moved(id) !== stops[1]
    },
  }
}
```

Give it the solid of a flipper, on the left or on the right, call its `power` in place of `world.power`, and `afterStep` after each step. Without the word `'floor'`, a ball that hops on its floor in the swing would count twice: put the `id` of yours there. It keeps its own `isSwinging`, because `isPowered` stays false until the next `step` after a press. A very short tap sounds as loud as a whole swing. A ball that only another ball pushes is no shot of the flipper: it is in `world.ballHits`.

**A spinner** is a `hinge` without `tipSpeed` and without `stops`: a ball turns it, both ways, round and round. Its `tipBrake` lets it come to rest. Its far end loses `tipBrake * 9.81` m/s in each second, so with 0.1 it rests about a second after a push that gave it 1 m/s, and three seconds after one with 3 m/s. Half of the `tipBrake` gives twice the time and twice the turns, and twice the speed gives four times the turns. Its `hang` lets the gravity of the world pull it down again, so that it comes to rest upright and the next ball meets it.

```js
const spinner = {
  id: 'spinner',
  shapes: [{ is: 'wall', path: [[-18, 700], [18, 700]], thick: 2, bottom: 6, top: 54 }],
  motion: { is: 'hinge', at: [0, 700, 30], axis: [1, 0, 0], tipMass: 0.1, tipBrake: 0.1, hang: 0.5 },
  bounce: 0.3,
  grip: 0.1,
}
world.put(spinner)
const halfTurns = () => Math.floor(world.moved('spinner') / 180 + 0.5) // the plate hangs in the middle of each one
let spins = 0
function spin() {
  const before = halfTurns()
  world.step()
  spins += Math.abs(halfTurns() - before) // points, and a tick for each one
}
world.add({ at: [5, 600, 13.5], velocity: [0, 2, 0] })
for (let step = 0; step < 5 * STEPS_PER_SECOND; step++) spin()
console.log(spins)
```

`hang` is the share of the `tipMass` that sits at the far end, straight below the axis while the solid stands as you gave it. The rest is balanced. With 1, it swings like a pendulum with all its mass at the end, and a real spinner is nearly balanced, so it has less. Without `hang`, gravity never pulls a `hinge`.

- **Make `tipBrake` clearly smaller than `hang`.** The plate can rest wherever the brake is stronger than the pull: up to 12 degrees from hanging with 0.1 and 0.5, up to 6 with 0.1 and 1, and anywhere if both are the same. With a `tipBrake` of 0.05, it turns and swings about twice as long.
- **Keep it light.** A lighter plate (`tipMass`) takes less speed from the ball. A heavy one stops a slow ball: on a table that leans by 6.5 degrees, one with 0.2 and a `hang` of 1 can hold a ball that comes with 0.6 m/s.
- **A flap** is the same between two `stops`, such as `[0, 80]`: a ball pushes it open, and then it falls back to 0, where it hangs.
- Neither goes with a coil: `tipSpeed` already says how fast a flipper arrives and falls back.

**`turn` and `slide`** go where `aim` says, by the end of the next step. An `aim` counts for one step only, so call it before each step, with a new value each time, and start from `world.moved(id)`: a solid that would squeeze a ball waits instead, and then `world.blocked(id)` is true. When the ball can move again, the solid goes on. But friction alone can lock a ball for ever, as in reality, above all under a solid that leans more than 55 degrees over the ball, like a doorstop. And with a `grip` of 0.3 or more, it can creep after a jam. Give it less grip, or let it lean less. If it starts at once under a ball that lies on it, that is a hit, and its `bounce` counts: a plunger at 2 m/s with `bounce: 0.3` shoots the ball with 2.6 m/s. For a lift, raise its speed little by little, and the ball stays on it. A value that changes only once per frame makes the solid jerk: with 4 steps in a frame, a door of 0.5 m/s stands for three of them and goes with 2 m/s in the fourth. So with `bounce: 0.5`, it throws a ball with 3 m/s in place of 0.75.

```js
world.put({
  id: 'disc',
  shapes: [{ is: 'wall', path: [[60, 700], [140, 700]], thick: 8, top: 40 }],
  motion: { is: 'turn', at: [100, 700, 0] },
  bounce: 0.5,
  grip: 0.2,
})
for (let step = 0; step < 60; step++) {
  world.aim('disc', world.moved('disc') + 180 / STEPS_PER_SECOND) // 180 degrees in a second
  world.step()
}
```

A solid that moves goes through all others, and only meets balls and what is `pushed`. **It pushes only with a `wall` or an `arc` that keeps its height:** a `slide` whose `along` has a height of 0, or a `turn` or `hinge` with an upright `axis`. A lift, a gate that swings up, and a `floor` or `road` that moves go through a `pushed` solid, and `Watch` [tells you](#test-your-game). A coil, `aim`, and `carry` move no solid faster than `limits.solidSpeed`, which is 12 m/s. That is 50 mm in one step.

**`carried`** is for something that goes anywhere. `world.where(id)` says where it is, and `carry` where it shall be after the next step:

```js
world.put({
  id: 'ghost',
  shapes: [{ is: 'wall', path: [[0, 600]], thick: 30, top: 40 }],
  motion: { is: 'carried', at: [0, 600, 0] },
  bounce: 0.8,
  grip: 0.2,
})
const ghost = world.where('ghost')
world.carry('ghost', { at: [ghost.at[0] + 0.5, ghost.at[1]], angle: ghost.angle })
world.step()
```

The 50 mm of a step are for the way and the turn together: the way of `at`, plus the turn, the short way round and in radians, times the distance from its axis through `at` to the farthest point of its shapes. For something that hunts, choose a slower pace of your own, and go so far from `where` in each step. Then it does not jump at a ball after it had to wait. A round shell is a `wall` with a point every 1 to 3 degrees, because `carried` takes no `arc`.

If it presses a ball against something, both wait for a quarter of a second, and then it lets the ball pass. `world.freed` names these balls. When the way is free again long before that, it pushes them on. But it needs some steps to start again, and friction can still hold the balls: of 370 random jams that ended 5 steps before, it let a ball pass in 131, and of those that ended 20 steps before, in 32.

**`pushed`** is a filled block that balls push over the table. It keeps its height, never turns, and gravity does not pull it down the table:

```js
world.put({
  id: 'crate',
  shapes: [{ is: 'block', corners: [[40, 400], [80, 400], [80, 430], [60, 440], [40, 430]], round: 2, top: 30 }],
  motion: {
    is: 'pushed',
    at: [60, 420, 0],
    mass: 2,
    brake: 0.3,
    within: [[-100, 300], [200, 300], [200, 500], [-100, 500]],
  },
  bounce: 0.5,
  grip: 0.2,
})
```

It bounces from other solids, also from roads, and from the edge of the area `within`, which is in no list. Its whole block stays inside. `world.push(id, by)` gives it a speed at once, and `world.pull(id, by)` an acceleration for the next step.

A ball comes to rest on the side of a crate that looks up the table if this side is level, and between two crates. So give it a point there, as this one has, and `push` a ball that rests for some seconds.

This puts a crate back to its start, where it stands still. Without the `jump`, it goes on with its old speed:

```js
world.switch('crate', false)
world.jump('crate', { at: [60, 420], angle: 0 })
const isBack = world.switch('crate', true) // false while something is there: then try again after the next step
```

## Materials

| Field | What it does |
| --- | --- |
| `bounce` | The share of the speed that a ball gets back, 0 to 1. Rubber gives back less of a fast hit: `{ slow: 0.8, fast: 0.5 }` is 0.8 up to 1 m/s and 0.5 at 10 m/s |
| `grip` | Friction, 0 to 1. With 0, a ball slides and never starts to roll |
| `brake` | How much a rolling ball slows down there. On a level floor it loses `brake * 9.81` m/s in each second |
| `spinBrake` | How fast a ball stops turning on the spot |

Numbers to start with. They are chosen, not measured, so change them until it feels right:

| Material | `bounce` | `grip` |
| --- | --- | --- |
| Plastic, such as a wall | 0.5 | 0.2 |
| Rubber, such as a flipper or a slingshot | `{ slow: 0.8, fast: 0.5 }` | 0.4 |
| Metal, such as a rail | 0.4 | 0.2 |
| Wood, such as the floor | 0.3 | 0.2 |

A rolling ball hops at a wall, because its spin climbs it: 17 mm high at 2 m/s, and 37 mm at 3 m/s. If that is too much, let the wall begin above the middle of the ball, as the cushion of a billiard table does. With a `bottom` of 1.2 times the radius, which is 16.2 mm for a steel ball, its edge holds the ball down. Up to 5 m/s, and from whatever side it comes, the ball hops less than 1 mm, if it rolls without a spin to the side, and floor and wall have a `grip` of 0.2 and bounce by 0.3 and 0.5. With 1.1 times, it still hops 10 mm at 3 m/s, and with 1.4 times 4 mm. Or give the wall less `grip`: with 0.1, it is 10 mm at 3 m/s.

On a flipper, `bounce` counts only while the ball hits it. A ball that lies there is carried by it, so its shot changes with `tipSpeed`, and hardly with `bounce`.

Two balls leave each other with the share `world.ballBounce` of the speed with which they met, times the own `bounce` of both, and grip each other with `world.ballGrip`. The normal values, 0.92 and 0.15, were measured with steel balls. Set your own if your balls should feel duller:

```js
world.ballBounce = 0.5
world.ballGrip = 0.2
```

**A ground** changes how a floor brakes, without an edge that a ball could feel: sand, grass, or ice. It is a sensor with a `brake`, made only of floors, at the height of the floor under it:

```js
world.put({
  id: 'grass',
  shapes: [at([[-240, 200], [-150, 200], [-150, 300], [-240, 300]])],
  sensor: true,
  brake: 0.05,
})
```

If a `brake` is too strong for the slope, a ball stops there for ever: on a table that leans by 6.5 degrees from 0.082 on, which is `5 / 7 * tan(6.5 degrees)`.

## What happened

After each step, `world.hits` says what the balls bounced from, in the order of time. Use it for points, lights, and sounds:

```js
const ball = world.add({ at: [24, 250, 13.5] })
let points = 0
for (let step = 0; step < STEPS_PER_SECOND; step++) {
  world.step()
  for (const { solid } of world.hits) if (solid === 'right') points += 10
}
console.log(points)
```

`speed` is the speed toward the solid just before the hit, so it fits the loudness of a sound. A hit slower than `limits.restSpeed`, 0.05 m/s, is silent, so a ball that lies or rolls makes no hits. A ball that `kick` or `decide` sends away faster than that is always reported: one that lay there and was kicked has a `speed` of nearly 0. `after` is the time since the start of the step, and `place` is where it was. The floor is a solid like all others, and a ball that hops hits it, too. So leave it out for lights and sounds.

If a ball rattles in a narrow gap, each side gets a true hit every few milliseconds. If your points and sounds count hits, let the same solid and ball count at most once in 50 ms, but not for a flipper that swings: for that one, use [`shotsOf`](#moving-solids).

A solid with `sensor: true` stops nothing. It only reports in `world.crossings` when the middle of a ball goes in and out, for lanes, holes, and drains. So the middle must pass between its `bottom` and `top`: that of a steel ball is 13.5 mm above its floor. It sees only balls: for a crate, compare `world.where(id).at` after each step. It has no `bounce` and no `grip`. In TypeScript, it has the type `Sensor`, and a list of a whole table is an `AnySolid[]`:

```js
world.put({
  id: 'drain',
  shapes: [{ is: 'wall', path: [[-250, 20], [250, 20]], thick: 20, top: 40 }],
  sensor: true,
})
world.step()
for (const { what, solid } of world.crossings) if (what === 'enter' && solid === 'drain') console.log('The ball is lost.')
```

**A wide area** is one thick wall, or several side by side that overlap. A step costs almost nothing for a ball that stays inside of one of them, so a few thick ones are better than many thin ones. An `arc` has no such short way.

`what` is `'enter'` or `'leave'` for a sensor, and `'pass'` for a ball that went through a solid because its [`decide`](#rules-of-a-solid) let it. A ball that you `remove` inside of a sensor gives no `leave`, and neither does a sensor that you switch off. A held ball gives neither of the two: what changed is told when you let it go. Crossings are reported at any speed, and none of them is in `hits`.

`world.ballHits` has the hits between two balls, where `away` points from `other` to `ball`, and `world.pushedHits` those of `pushed` solids with other solids. `speed` is how fast the two came together just before the hit. How fast each one was, you see only before and after the step, and both can be wrong if the ball met something else in the same step.

**When the order counts,** read `world.events` in place of these lists: everything in one list by time, and `what` tells the kind of each. It is `'hit'`, `'enter'`, `'leave'`, `'pass'`, `'ballHit'`, or `'pushedHit'`. At the same moment, they come in the order `hits`, `crossings`, `ballHits`, `pushedHits`. A ball that falls into a hole counts nothing after that, but the step goes on, and the lists still tell what it met. So stop at the hole:

```js
function lookAtStep() {
  const gone = new Set()
  for (const event of world.events) {
    if (event.what === 'pushedHit' || gone.has(event.ball)) continue
    if (event.what === 'enter' && event.solid === 'hole') gone.add(event.ball)
    else if (event.what === 'hit') points += 10
    // For a 'ballHit', also look whether `gone` has its `other`.
  }
  for (const ball of gone) world.remove(ball)
}
```

`hits` has only the fastest hit of a ball on each side of a solid in a step, and `ballHits` only the fastest of two balls. So a slower one before it is missing in `events`, too.

In a pile, trust that a ball which suddenly gets faster has a hit in the list, but do not count touches there: some slower than 0.2 m/s are missing.

## Rules of a solid

**A `kick`** sends a ball straight away from the surface with this speed in m/s, however fast it came. Only `grip` changes its speed along the surface. This is a bumper or a slingshot:

```js
world.put({
  id: 'bumper',
  shapes: [{ is: 'wall', path: [[0, 800]], thick: 50, top: 40 }],
  bounce: 0.5,
  grip: 0.2,
  kick: 2.5,
})
```

It kicks after each hit that `world.hits` reports, so faster than `limits.restSpeed`, 0.05 m/s. A ball that only lies there is not kicked. A smaller value of `above` is an error. If it should need a harder hit, say how hard: `kick: { speed: 2.5, above: 0.2 }`. A slower one bounces normally.

A bumper beside a round or a parallel wall can play a ball back and forth for ever, because the same hit always gives the same way. So look for a ball that has been away from the flippers for too long, and `push` it a little, as a real table does. `Stuck` does not see it, because the ball moves.

**`decide`** is for all other rules. It is a function of a solid, in place of `kick`. The engine asks it at the moment of a hit, before the bounce, and again in each step while a ball rolls or lies there. So it must be quick, and it is no place to count hits. It answers with one of three things:

| Answer | What happens |
| --- | --- |
| `'bounce'` | A normal bounce. The same as without `decide` |
| `'pass'` | The ball goes through until it has left the solid |
| A number | The ball leaves with this speed in m/s, straight away from the surface |

So a one-way gate is one line. `away` points from the solid to the ball:

```js
world.put({
  id: 'gate', // open from below, closed from above
  shapes: [{ is: 'wall', path: [[-240, 750], [-120, 720]], thick: 4, top: 40 }],
  bounce: 0.3,
  grip: 0.2,
  decide: ({ away }) => (away[1] < 0 ? 'pass' : 'bounce'),
})
```

It falls away from the side wall. A level one would be a shelf: a ball that comes down on it lies there for ever.

The number may be more than the ball brought, but give it an upper limit. Between two close walls, a ball hits many times in one step: with `({ speed }) => speed + 3` on both, one step made 304 m/s out of 1 m/s. With `Math.min(speed + 3, 10)`, it stays at 10. A limit that your game sets only after the step comes too late.

**A slingshot that throws hardest in its middle,** as the rubber band of a real one, looks at the `place`. This one is 120 mm wide, and gives 2 m/s in the middle and 0.4 m/s at its ends. It leans, too, so that no ball can lie behind it:

```js
world.put({
  id: 'band',
  shapes: [{ is: 'wall', path: [[-60, 960], [60, 930]], thick: 6, top: 40 }],
  bounce: 0.5,
  grip: 0.2,
  decide: ({ place, speed }) => (speed < 0.3 ? 'bounce' : 2 - (1.6 * Math.abs(place[0])) / 60),
})
```

A bumper that lets some balls pass has a `decide` in place of its `kick`. For the others, it answers `speed > 0.05 ? 2.5 : 'bounce'`, or it also throws a ball that only lies there.

`ahead`, `isFree`, and `room` do not ask `decide`. For them, the solid is in the way, until a ball is passing through it and you name that ball.

`decide` may ask the world, but not change it: that is an error. Count points and switch things after the step, from `world.hits`, or from `world.crossings` for a ball that passed.

Without `decide`, a solid is plain data, also with a `kick`: JSON and `structuredClone` keep all of it. A function is no data, so a table with `decide` cannot be stored as JSON.

## Balls

`add` returns the number of the new ball. Without a `velocity` and a `spin`, it lies still. All balls are in `world.balls`, and `world.ball(id)` is one of them, or null if it is not in the world any more. Read it again after each step, because it only says how the ball was at that moment:

```js
world.place(ball, { at: [100, 500, 13.5], velocity: [0, 1, 0] }) // somewhere else, at once, and with only `at` it lies still there
world.push(ball, [0.5, 0, 0]) // adds to its speed

world.hold(ball, true) // it stays where it is, as in a hole
world.step()
world.hold(ball, false)

world.change(ball, { radius: 10, mass: 0.5 }) // another size and mass
world.change(ball, { radius: 13.5, mass: 1, tag: 'silver' }) // also another tag

const other = world.add({ at: [150, 600, 13.5], tag: 'ghost', gravity: [0, 0, -9.81] })
world.change(ball, { ignores: ['ghost'] }) // the two go through each other. A tag that no ball has is no error, so look at its spelling
world.change(ball, { ignores: [] }) // and now no more, as soon as they are apart
world.remove(other)
```

`ignores` is only for balls. The id of a solid in it does nothing. To let a ball through solids, use [a `layer`](#a-game-that-is-no-table) in a 2D world, or [`decide`](#rules-of-a-solid) in 3D, or if the ball shall still hit other balls.

A ball that grows comes out of what it touches: to the nearest free place, at most three times as far as its radius grows, and never to the other side of a wall. On a table, it can come to lie on top of two low walls if it does not fit between them any more. Where nothing is above or below it, as in [a 2D world](#a-2d-world), it only goes to the side. Without room, `change` returns `false`, and nothing changes.

A held ball stays where it is, whatever hits it. Other balls bounce off it, a `pushed` solid stops at it, and all other solids go through it. A `push` still adds to its speed, and it flies off with that speed when you let it go. So give it the speed that you want with `place` before. `hold(ball, false)` returns `false`, and the ball stays held, while something is in its place. This is a hole that holds a ball for a second:

```js
const inHole = [-200, 650, 13.5]
world.put({ id: 'hole', shapes: [{ is: 'wall', path: [[-200, 650]], thick: 20, top: 20 }], sensor: true })
const held = new Map() // each ball in the hole, and for how many steps
function holeStep() {
  world.step()
  const falls = new Set()
  for (const { what, solid, ball } of world.crossings) {
    if (solid !== 'hole') continue
    if (what === 'enter') falls.add(ball)
    else falls.delete(ball) // it only passed the edge
  }
  for (const ball of falls) {
    if (!world.isFree(inHole, 13.5, ball)) continue
    world.place(ball, { at: inHole, velocity: [0.3, -1, 0] }) // with the speed for later
    world.hold(ball, true)
    held.set(ball, STEPS_PER_SECOND)
  }
  for (const [ball, steps] of held) {
    if (steps > 0) held.set(ball, steps - 1)
    else if (world.hold(ball, false)) held.delete(ball) // it is still inside, and that is no new 'enter'
  }
}
```

**`world.drag = 0.6`** is air, or the cloth of a table seen from above: each ball loses 0.6 times its speed in each second. That leaves 55% after one second and 30% after two. A free ball with 2 m/s comes 2 / 0.6 = 3.3 m far, and one that falls gets no faster than gravity / `drag`. The speed that you read there is higher by half a step of gravity, so by 0.02 m/s with 9.81 m/s²: that is 0.1% with a `drag` of 0.6, and 10% with 50. It does not slow the spin, and nothing `pushed`. In a 3D world, a ball that rolls on a floor feels 5/7 of it, because its spin drives it on. An engine that takes 1% of the speed in each of 60 steps a second has a `drag` of 0.6. For the air of one area or one ball, use `force`.

`force` is asked for each ball that is not held in each step, and its answer in m/s² comes on top of gravity. This is a magnet that catches a ball. Without its `brake`, the ball swings around it for a long time:

```js
const magnet = { x: 0, y: 500, reach: 100, pull: 5, brake: 4 }
world.force = ({ x, y, vx, vy }) => {
  const way = [magnet.x - x, magnet.y - y]
  const far = Math.sqrt(way[0] * way[0] + way[1] * way[1])
  if (far > magnet.reach) return null
  const pull = far < 1 ? 0 : magnet.pull / far
  return [way[0] * pull - vx * magnet.brake, way[1] * pull - vy * magnet.brake, 0]
}
world.step()
world.force = null
```

It is asked once in a step, for the place where the ball is then. A ball with 10 m/s goes 42 mm in a step, so it jumped over a strip of wind of 10 mm in 76 of 100 tries. A sensor misses none.

`force` belongs to your game, so a save does not hold it. Use the same one when you load.

**To shake the table**, push all balls with `force`, and call `world.wake()` before each step until the table stands still again. The engine takes the speed of a ball that rolls to and fro in one place for half a second, less than 2 mm to a side, or some would never lie still. And a shaking looks like such a swing. In a test that shook a table 14 times by 2.4 mm out and back, a ball lay 28 mm beside its place at the end, and with `wake` exactly on it. This is one push:

```js
const pushes = [...Array(6).fill(3), ...Array(12).fill(-3), ...Array(6).fill(3)] // in m/s², one for each step: out, and back
for (const push of pushes) {
  world.force = () => [push, 0, 0]
  world.wake()
  world.step()
}
world.force = null
```

### Large piles of balls

By default, each touch has its exact moment, also in a pile, and each one solves the whole pile again. So 100 balls that fall into a box cost much more than 100 balls that fly. For such a game there are **crowds**: a pile of more than 20 balls that moves is then solved four times in a step, and not at each touch. A game asks for them when it opens the world:

```js
import { crowds } from 'pinertia/crowds'

const pit = createWorld({ gravity: [0, -9.81], crowds })
```

**Leave crowds off in narrow tubes. Balls can pass each other or escape through a wall.** In a tube 1.2 ball diameters wide, a heavy ball hit a column of 69 balls. The heaviest balls had 20 times the mass of the lightest. Two balls escaped through the side wall. With crowds off, no ball changed order or escaped in the same test.

| What moves in one pile | Time with crowds |
| --- | --- |
| Up to 20 balls | the same, and to the last bit |
| 40 balls that flippers shake | 10 to 20% less |
| 100 balls that fall into a box | about a third less, and the slowest steps half as long |
| 200 balls that fall into a box | about three quarters less |
| 100 balls spread over 30 flippers, in many small piles | **about 7% more** |

Consider crowds for open spaces where 40 or more balls often move in one pile. A game with a few balls, or with many that are spread, leaves them out: it then also loads 11 kB less. Measured on a PC, not on a phone.

What else to know:

- **The game plays in another way** as soon as a crowd forms: balls are about 0.02 mm deep in each other for a moment, and up to 0.25 mm if a high pile falls hard, in place of 0.01 mm. Balls of uneven sizes and masses that are hit fast go deeper: two crowds that fly at each other up to 2 mm, and rows that lie against a wall and are hit by a heavy ball up to 6 mm, for up to a second. So keep the heaviest ball at most about 3 times as heavy as the lightest one, or leave crowds off. The order of two hits at nearly the same time can differ.
- **A hit between two balls of crowds comes up to 1 ms early**, a quarter of a step, also if two crowds fly at each other. The balls can turn that much too early: with 4 m/s each, up to 8 mm before they touch, and with 12 m/s up to 24 mm.
- An early turn can send a ball into a wall it would have missed. If the wall's `decide` rule awards points, the game can count a hit that should have missed.
- A group of balls can lose most of its energy when it hits a wall head-on. In a test with 40 balls and full bounce, only 2.5% of the energy remained.
- **What a crowd leaves in each other never becomes speed.** In a world without gravity, balls that have come to rest may stay up to about 0.03 mm deep in each other. They part by place when there is room, and nothing starts to move by it.
- **Two crowds at the same time change each other's last digits**, also far apart. A game with the same calls still has the same bits on each device. But what happens in one box is not the same as if the other box were empty.
- A pile that lies still, or that has a gate, a `pushed` solid, a held ball, or a ball with more than 20 times the mass of another one in it, keeps the exact way, and costs as much as without crowds.
- **A save fits only a world of the same kind.** `load` throws `wrong-save` if only one of the two has crowds. A recording needs the same, too.
- Take `crowds` from the same version as `createWorld`. A page without a bundler adds `"pinertia/crowds": "./node_modules/pinertia/dist/crowds.js"` to its import map.

How it works, and all measurements: [Crowds](https://github.com/XIDA/pinertia/blob/main/docs/crowds.md).

## Ask the world

These calls change nothing. They also work inside of `decide` and `force`.

```js
world.isFree([0, 300, 13.5], 13.5) // is there room for a new ball?
world.isFree([0, 300, 13.5], 13.5, ball) // the same for this ball, which is not in its own way
world.room([0, 300, 13.5], 13.5) // how much, in mm, up to the nearest solid
world.touching(ball) // the solids that a ball touches now
world.ahead([0, 300, 13.5], [0, 400, 0], 13.5) // what a ball hits first on a straight way, or null
world.fit([-240, 600, 13.5], 13.5, 5) // the nearest free place for a ball that grew there from a radius of 5
```

A place counts as free if the ball is less than 0.01 mm deep in something, so a ball that lies or leans there may ask, too. `add`, `place`, `put`, and `switch` measure the same way.

## A whole table

A small table as it stands on the floor of an arcade: two flippers, slingshots, lanes on both sides, bumpers, drop targets, a ramp, and a plunger. All of it is plain data, so copy it, and change it piece by piece. In a test, a simple player plays hundreds of games on it: no ball gets into a wall, and none gets stuck.

```js
const plastic = { bounce: 0.5, grip: 0.2 }
const rubber = { bounce: { slow: 0.8, fast: 0.5 }, grip: 0.4 }
const wall = (path, thick = 6, top = 40) => ({ is: 'wall', path, thick, top })
const bumper = (id, x, y) => ({ id, shapes: [wall([[x, y]], 50)], ...plastic, kick: 2 })
const target = (id, y) => ({ id, shapes: [wall([[-236, y], [-236, y + 30]], 8)], ...plastic })

/** What is at the bottom of the left side (-1) and of the right side (1). */
const bottom = (name, side) => {
  const at = (points) => points.map(([x, y]) => [x * side, y])
  const posts = at([[160, 255], [160, 182], [112, 159]])
  return [
    {
      id: `${name} flipper`,
      shapes: [{ is: 'wall', path: at([[95, 90], [25, 90]]), thick: 18, thickEnd: 12, bottom: 3, top: 30 }],
      motion: { is: 'hinge', at: [95 * side, 90, 0], stops: [25 * side, -25 * side], tipSpeed: { up: 7 } },
      ...rubber,
    },
    // Between the outlane and the inlane. It ends a little higher than the flipper, or a ball lies still between the two.
    { id: `${name} rail`, shapes: [wall(at([[205, 260], [205, 152], [107, 106]]), 4)], ...plastic },
    // Only the side to the middle kicks.
    // A plate lies on it, or a ball from the ramp could lie in the hole behind the slingshot.
    { id: `${name} post`, shapes: [wall(posts), { is: 'floor', outline: posts, z: 40 }], ...plastic },
    { id: `${name} slingshot`, shapes: [wall(at([[156, 245], [116, 170]]))], ...rubber, kick: { speed: 2, above: 0.3 } },
  ]
}

const table = [
  { id: 'floor', shapes: [{ is: 'floor', outline: [[-250, -60], [294, -60], [294, 980], [-250, 980]], z: 0 }], bounce: 0.3, grip: 0.2 },
  {
    id: 'sides',
    shapes: [
      // As high as the glass of a real table: a fast ball flies off the ramp and higher than 40 mm.
      wall([[-250, -60], [-250, 700]], 10, 150),
      wall([[294, -60], [294, 700]], 10, 150),
      { is: 'arc', at: [22, 700], radius: 272, start: 0, sweep: 180, thick: 10, top: 150 },
      wall([[250, -60], [250, 640]], 10), // the plunger is on the right of it
      wall([[-250, 580], [-215, 510], [-250, 440]], 6, 150), // these two keep balls away from the outlanes
      wall([[250, 360], [222, 300], [250, 240]], 6, 150),
    ],
    ...plastic,
  },
  { id: 'plunger', shapes: [wall([[262, 40], [282, 40]], 10)], motion: { is: 'slide', along: [0, 1, 0] }, bounce: 0, grip: 0.2 },
  ...bottom('left', -1),
  ...bottom('right', 1),
  ...[bumper('bumper 1', -70, 700), bumper('bumper 2', 70, 700), bumper('bumper 3', 0, 600)],
  ...[target('target 1', 320), target('target 2', 360), target('target 3', 400)],
  {
    id: 'ramp',
    shapes: [
      { is: 'road', path: [[130, 400, 0], [195, 570, 60], [222, 640, 60]], width: 50, side: 20 },
      wall([[245, 560], [139, 507], [126, 472]], 6, 34), // closes the space under it where a ball does not fit
    ],
    ...plastic,
  },
  { id: 'ramp top', shapes: [{ is: 'wall', path: [[185, 625], [240, 605]], thick: 6, bottom: 60, top: 100 }], sensor: true },
  { id: 'drain', shapes: [wall([[-245, -20], [245, -20]])], sensor: true },
]
```

And its rules. A page gives `stepTable` to [`play.go`](#draw-between-two-steps), and sets `game.isPulled` while the player pulls the plunger:

```js
const arcade = createWorld({ gravity: slope(6.5) })
for (const solid of table) arcade.put(solid)

const start = { at: [272, 58.5, 13.5] } // on the plunger
const game = { ball: arcade.add(start), balls: 3, points: 0, isPulled: false, speed: 0 }
const targets = ['target 1', 'target 2', 'target 3']
const POINTS = { 'bumper 1': 10, 'bumper 2': 10, 'bumper 3': 10, 'left slingshot': 5, 'right slingshot': 5, 'ramp top': 200, drain: 0 }

function stepTable(step = () => arcade.step()) {
  // It goes back by 60 mm in half a second. From there, it shoots with 3.3 m/s, and from half of the way with half of that.
  const moved = arcade.moved('plunger')
  if (game.isPulled) game.speed = (3.3 * moved) / -60
  arcade.aim('plunger', game.isPulled ? Math.max(-60, moved - 0.5) : Math.min(0, moved + (game.speed * 1000) / STEPS_PER_SECOND))

  step()
  for (const { solid } of arcade.hits) {
    game.points += POINTS[solid] ?? 0
    if (targets.includes(solid)) arcade.switch(solid, false)
  }
  if (targets.every((id) => !arcade.isOn(id))) {
    game.points += 100
    for (const id of targets) arcade.switch(id, true)
  }
  for (const { what, solid } of arcade.crossings) {
    if (what !== 'enter') continue
    game.points += POINTS[solid]
    if (solid === 'drain' && --game.balls > 0) arcade.place(game.ball, start)
  }
}

for (let step = 0; step < 4 * STEPS_PER_SECOND; step++) {
  game.isPulled = step < 120
  stepTable()
}
console.log(game.points)
```

**The first second is the slowest,** because the browser has not prepared the code of the engine yet. So play a hidden second of the table while the game loads, with what the player does first: what the hidden second leaves out is still slow. In Node on a PC, that took 50 ms. The first second of the real game then took 16 ms in place of 29, and its slowest frame 1 ms in place of 7:

```js
function warmUp(solids, ball, play) {
  const hidden = createWorld({ gravity: slope(6.5) })
  for (const solid of solids) hidden.put(solid)
  hidden.add(ball)
  for (let step = 0; step < STEPS_PER_SECOND; step++) {
    play(hidden, step)
    hidden.step()
  }
}
// Here, the plunger goes back under the ball for half a second, and shoots.
warmUp(table, { at: [272, 58.5, 13.5] }, (hidden, step) => {
  hidden.aim('plunger', step < 120 ? -step / 2 : Math.min(0, hidden.moved('plunger') + 10))
})
```

The sizes of this table fit a steel ball, which is 27 mm wide:

| What | Size here |
| --- | --- |
| Outlane, inlane, and the lane of the plunger | 34 to 40 mm between the walls. Below 27, no ball gets in |
| Flipper | 76 mm from its axis to its end. Its swing is 50 degrees |
| Between the two flippers | 51 mm while both are down. A wider gap is harder |
| Slingshot | 85 mm long, and kicks with 2 m/s |
| Bumper | 50 mm wide, and at least 70 mm from the next one |
| Ramp | 50 mm wide, and 60 mm high, so a ball fits under its upper end. Its start looks about at the tip of the left flipper |

## A 2D world

`createWorld` with two numbers of gravity opens a world without heights, for a table seen from above without ramps, or for a game seen from the side. The calls are the same as in 3D, and the last number of each place, speed, and direction is missing:

| | 3D | 2D |
| --- | --- | --- |
| Open a table that leans | `createWorld({ gravity: slope(6.5) })` | `createWorld({ gravity: [0, -0.79] })` |
| A shape | `{ is: 'wall', path, thick: 10, top: 40 }` | `{ is: 'wall', path, thick: 10 }` |
| A motion | `{ is: 'hinge', at: [0, 100, 0], stops }` | `{ is: 'hinge', at: [0, 100], stops }` |
| A new ball | `add({ at: [0, 300, 13.5], velocity: [0, 2, 0], spin: [0, 0, 90] })` | `add({ at: [0, 300], velocity: [0, 2], spin: 90 })` |
| A push | `push(ball, [0, 1, 0])` | `push(ball, [0, 1])` |
| A question | `isFree([0, 300, 13.5], 13.5, ball)` | `isFree([0, 300], 13.5, ball)` |
| Read a ball | `x, y, z, vx, vy, vz, sx, sy, sz` | `x, y, vx, vy, spin`, and its `layer` |
| An event | `place` and `away` with three numbers | `place` and `away` with two numbers |
| Draw a ball | `turned` is a quaternion | `turned` is one angle, in radians |

A world stays what it is, and `world.is2D` tells which. A number too many is an error, also a 0.

**Which gravity?** One with two numbers makes the world 2D by itself. Only a game seen from above without gravity needs `is2D: true`:

```js
const fromSide = createWorld({ gravity: [0, -9.81] }) // seen from the side
const fromAbove = createWorld({ is2D: true }) // seen from above, and nothing pulls the balls
```

- **A view from the side needs its gravity**, or the balls hang still. It pulls only balls: what is `pushed`, a gate, and a spinner stay where they are.
- **A table that leans has no floor here**, on which a ball would roll. Rolling takes a share of the pull, so on a real table a ball gets only 5/7 of it. For the way that it takes on a floor with `slope(6.5)`, write `[0, -0.79]`, and for a ball that slides there without any grip, `[0, slope(6.5)[1]]`, which is about -1.11.
- **y may point down**, as on a screen: write the gravity with a plus. Then all angles, turns, and spins go clockwise, and nothing else changes. And 1 px can be 1 mm: then a speed in m/s is one in px per ms.

**Layers** say what lies above something else. A layer is a whole number from -99 to 99, and a new ball is on layer 0. A solid names one with `layer: 1`, or some with `layer: [0, 1]`, and without `layer` it is on all of them. A new ball after the drain needs its `layer: 0` in `place`, because without it, it stays on its own. Layers beside each other, such as `[1, 2]`, are one body, and `[1, 3]` are two, one on each layer, that belong to one solid. What has no layer in common never touches. So a bridge is two rails on layer 1, and a sensor just inside of each end. A ball that leaves it toward the bridge goes up, and one that leaves it to the other side goes down. So also a slow ball that rolls back out of the bridge comes down again:

```js
const screen = createWorld({ gravity: [0, 1.5] }) // y points down
const steel = { bounce: 0.5, grip: 0.2 }
const line = (path, thick = 10) => ({ is: 'wall', path, thick })

screen.put({ id: 'outline', shapes: [line([[0, 0], [400, 0], [400, 600], [0, 600], [0, 0]])], ...steel }) // on all layers
screen.put({ id: 'street', shapes: [line([[100, 300], [300, 300]])], ...steel, layer: 0 })
screen.put({ id: 'rails', shapes: [line([[180, 200], [180, 400]]), line([[230, 200], [230, 400]])], ...steel, layer: 1 })
screen.put({ id: 'high end', shapes: [line([[180, 215], [230, 215]])], sensor: true }) // on both layers, and between the rails
screen.put({ id: 'low end', shapes: [line([[180, 385], [230, 385]])], sensor: true })
const one = screen.add({ at: [205, 100] })

function stepBridge() {
  screen.step()
  for (const { what, ball, solid, away } of screen.crossings) {
    if (what !== 'leave' || !solid.endsWith('end')) continue
    const isOnBridge = solid === 'high end' ? away[1] > 0 : away[1] < 0 // for 'leave', `away` is where the ball goes
    screen.change(ball, { layer: isOnBridge ? 1 : 0 }) // false if it does not fit between the rails: it stays below
  }
}
for (let step = 0; step < STEPS_PER_SECOND; step++) stepBridge()
screen.ball(one).y // more than 400: it went over the street
```

- **A ball keeps its speed and its spin** when `change` gives it another layer, and it goes on along a wall that is on both.
- **A question** asks on the layer of the ball that it names, or on layer 0. For another one, give an object: `isFree(at, radius, { layer: 1 })`, and also `{ layer: 1, ball }`. `fit` has no ball, and takes `{ layer: 1, from: 5 }`.
- **The shapes** are `wall`, `arc`, and `block`. A `block` is filled here, for islands and walls of any form, and nothing starts inside of it. One that stands still or slides may have dents, and its outline may cross itself, as real drawings do: all that it goes around is filled, so a star has no hole. One that is `pushed`, or a sensor, has no dents. A solid that turns or is `carried` takes no block: build it from walls. A block that slides pushes balls and crates, as walls do. A closed outline made of thin walls is hollow: `isFree` says true in it, and a ball that starts there never comes out.
- **What needs a height is not there**, and an error says so: `floor`, `road`, `bottom`, `top`, `axis`, `hang`, and `spinBrake`. Everything turns around the axis that points out of the screen, so a spinner over a lane, whose axis lies level, is a sensor here that your game counts and draws. Neither is the `brake` of something `pushed`, because it slides on nothing. Slow it with `pull`, against its `velocity` in `where`. The `brake` of a solid slows a ball that rolls along it, as on the ground in a view from the side.
- **A ball of another size** needs its own mass, because `mass` is 1 without it: `mass: (radius / 13.5) ** 3` is the same steel. The smallest radius is 0.5 mm. If `change` gives a ball twice the radius, its edge keeps its speed, so it turns half as fast.
- **A sensor asks for the middle of a ball**, not for its edge. Make it larger by one radius if the edge shall count.
- **Without gravity**, seen from above, a ball never stops by itself: nothing presses it on the table. `screen.drag = 0.3` slows all balls, as air does.
- **A save** fits only a world of its own kind.
- **In TypeScript**, `Play`, `Watch`, and `Stuck` find out the kind by themselves in `new Play(screen)`. Where you write the type, it is `Play<World2D>`. The types of what goes in and comes out are called `Solid2D`, `Ball2D`, `Hit2D`, and so on.

**A whole table** with a bridge, a gate, and an island, in one page that draws it on a canvas: [table-2d.html](https://github.com/XIDA/pinertia/blob/main/examples/table-2d.html).

It is the same engine with the same hits, because a layer is a height that nothing ever leaves. More about that is in [2D](https://github.com/XIDA/pinertia/blob/main/docs/2d.md).

### A game that is no table

An arena seen from above. The player, the enemies, and the shots are all balls, so the game needs no second copy of its walls. The layer says who meets whom:

```js
const arena = createWorld({ is2D: true })
const smooth = { bounce: 1, grip: 0 }
arena.put({ id: 'edge', shapes: [line([[0, 0], [600, 0], [600, 400], [0, 400], [0, 0]])], ...smooth }) // on all layers: it holds everything
arena.put({ id: 'inner', shapes: [line([[300, 100], [300, 300]])], ...smooth, layer: [0, 1] }) // nothing on layer 2 meets it
const player = arena.add({ at: [100, 200], radius: 12, tag: 'player', layer: 1, bounce: 0 })
const enemy = arena.add({ at: [500, 100], radius: 14, tag: 'enemy' })
const shot = arena.add({ at: [400, 200], radius: 6, mass: 0.1, velocity: [0.5, 0.3] })

const stick = { x: 0, y: 0 } // what the player wants, up to 1
const reach = (ball, vx, vy) => [(vx - ball.vx) * 40, (vy - ball.vy) * 40] // a larger number is quicker
/** With the speed of the player, and more the farther it is. With one speed for the whole way, it could circle around the player for ever. */
function toPlayer(ball, most) {
  const { x, y, vx, vy } = arena.ball(player)
  const goal = [vx + (x - ball.x) * 0.01, vy + (y - ball.y) * 0.01]
  const less = Math.min(1, most / Math.sqrt(goal[0] * goal[0] + goal[1] * goal[1]))
  return reach(ball, goal[0] * less, goal[1] * less)
}
arena.force = (ball) => {
  if (ball.id === player) return reach(ball, stick.x * 0.3, stick.y * 0.3)
  if (ball.tag === 'enemy') return toPlayer(ball, 0.1) // straight on, also against a wall
  return ball.layer === 2 ? toPlayer(ball, 1) : null
}
arena.change(shot, { layer: 2 }) // it comes home, through the inner wall and the enemies

/** Where a shot would go from here, in mm: the start, and up to four places where it bounces, or fewer and the end. It also ends at the first ball. `ball`: the shot, if it is in the world. Else on layer 0. */
function aimLine(from, way, radius, ball) {
  const places = [from]
  while (places.length < 5) {
    const hit = arena.ahead(from, way, radius, ball)
    from = hit ? hit.at : [from[0] + way[0], from[1] + way[1]]
    places.push(from)
    if (!hit || hit.ball !== null) break
    const [x, y] = hit.away
    const into = 2 * (way[0] * x + way[1] * y)
    way = [(way[0] - into * x) * (1 - hit.share), (way[1] - into * y) * (1 - hit.share)]
  }
  return places
}

/** A free place on layer 0 near this one, not always the nearest. Or null: then try again after some steps. */
function freeNear([x, y], radius) {
  for (let i = 0; i < 100; i++) {
    const far = Math.sqrt(i) * radius
    const at = [x + cos(i * 137.5) * far, y + sin(i * 137.5) * far]
    const isInside = at[0] > 0 && at[0] < 600 && at[1] > 0 && at[1] < 400 // it is also free outside of the edge
    if (isInside && arena.isFree(at, radius)) return at
  }
  return null
}
```

- **Balls on two layers never hit each other.** So the game asks itself, after each step, if an enemy or a shot has come close enough to the player.
- **Each solid that a shot shall pass needs its `layer`**, also one that comes later. Without it, it is on all layers and stops the shot. And `change` back to layer 0 answers `false` while the shot is still in a wall or a ball.
- **The aim line** is right for `bounce: 1` without `grip`, `kick`, `decide`, `force`, and `drag`, and while nothing in its way moves. A hit slower than `limits.restSpeed` does not bounce at all. For all else, `load` a save into a second world with the same solids and a `force` that reads that world, and `step` it.

## What says no, and how

| Call | If it cannot | Why |
| --- | --- | --- |
| `switch` | It returns `false` while a ball or a `pushed` solid is in the way, and nothing changes | It is normal in play: a drop target comes up while a ball lies there. Try again after the next step |
| `hold(ball, false)`, `change` | They return `false`, and nothing changes | The same: the ball has no room now, and may have it in a moment |
| `aim`, `carry` | The solid waits, and `blocked` is true after the step | The same: it goes on when the ball is gone |
| `add`, `place`, `put` | An error with the code `place-taken`, and nothing changes | Your game counts on this ball or solid. If nobody looked at a `false`, it would be missing. Ask `isFree` before `add` and `place` if something may be there. For a solid that comes and goes, use `switch` |
| `ahead`, `fit` | They return `null` | It is an answer: nothing is in the way, or no place is free |
| Every call with a wrong value or name | An error | It is a mistake in the code, and it would be the same after each step |

## Save, load, and record

```js
const saved = JSON.stringify(world.save())
world.step()
world.load(JSON.parse(saved)) // back to the moment of the save
```

A save holds the state of the balls and the solids, but not the solids themselves. So first `put` the same solids, in any order. The order of their fields does not count, but `brake: 0` is not the same as no `brake`. Everything goes on exactly as it would have without the save, to the last bit. Only `turned` of `play.ball` is not in a save, because the engine does not need it. If a replay shall also look the same, your game keeps it. After `load`, `hits` and `events` are empty until the next `step`. Read them before saving. Between steps, `blocked` normally keeps its answer across a load. The next step clears it before asking any rule.

With `solidsMayDiffer: true`, the same solids still load normally. If the solids actually differ, a `pushed` solid with the same id and motion forgets its old squeeze. Its `blocked` flag stays false until the engine detects a squeeze again.

A new world has each `pushed` solid at its start. If your game has put something else there since then, `put` throws `place-taken`. So put the `pushed` ones first, and switch them off. `load` switches them on again, where they were:

```js
function worldFor(solids) {
  const made = createWorld()
  const isPushed = ({ motion }) => motion?.is === 'pushed'
  for (const solid of solids.filter(isPushed)) {
    made.put(solid)
    made.switch(solid.id, false)
  }
  for (const solid of solids) if (!isPushed(solid)) made.put(solid)
  return made
}

worldFor(world.solids).load(world.save())
```

Buttons are in the save, too. A flipper that was held is still up after `load`, also if nobody presses its key any more. So call `power(id, false)` for each of them. A press that still waits for its `after` is in the save as well. It comes later than that, unless the two are for the same moment.

If one solid is not as it was, `load` throws `wrong-save`: the game could not go on exactly, and a ball could be inside of a wall. But while you try out a table, you want just that: change a number, and the ball flies on. So build a second world with the changed solids, and let it take over the game:

```js
const next = worldFor(world.solids.map((solid) => (solid.id === 'left' ? { ...solid, bounce: 0.6 } : solid)))
next.load(world.save(), { solidsMayDiffer: true })
next.gravity = slope(7) // the save brings its own, so a new one comes after `load`
```

A changed solid with the same id and the same kind of motion goes on as it was: where it stands, how fast, its coil, and the presses that wait. Its shapes, pivot, stops, and bounce are the new ones. The game goes on from there, but not always with the same bits, also if only the `tag` has changed. All other solids start as they are in `next`: as after `put`, or switched and moved as you did it there, with the presses that wait there. So after `worldFor`, switch a new `pushed` one on yourself. A ball that is now a little inside of a solid comes out of it in the next steps. If the middle of a ball is inside, nobody knows on which side it belongs: `load` throws `place-taken`, and `next` stays as it was. The same goes for a `pushed` solid that is inside of another solid now, or outside of its new `within`. Then go on with the old world.

`load` does not know the way from the old to the new place. A wall that jumps over a ball leaves it on the other side, and a floor that rises above the middle of a ball lets it fall. So this is for tools, not a way to bring the save of a player into a new version of your game. Gravity, `ballBounce`, and `ballGrip` always come from the save.

**A recording** needs even less: the start, and what the player did in which step. Play the same calls again, and you get the same game. Three things must be the same:

- The solids, in the same order, and the calls between the steps.
- The answers of `decide` and `force`. They may not use the clock or `Math.random`. And if a recording goes to another browser, use no `Math.sin`, `Math.hypot`, or `**` there or for the numbers of a call, also not for the points of a solid: their last digit may differ. `+ - * /`, `Math.sqrt`, `Math.abs`, and the `sin` and `cos` of `pinertia`, which take degrees, have one exact result, and so has the magnet in [Balls](#balls).
- The `behavior` of the engine. It is a number that goes up when the same calls give another result. Store it with each recording:

```js
import { behavior, version } from 'pinertia'

const recording = { behavior, version, presses: [{ step: 72, id: 'left', on: true, after: 0.002 }] }
const isPlayable = recording.behavior === behavior
```

The save format also identifies how corners and ends of moving bars are numbered. A save knows its `behavior` itself, and `load` refuses one that does not fit. The `version` alone says nothing about it.

## Errors

A wrong call throws a `PinertiaError`. Its `message` names the solid or the ball, says what is wrong, and ends with a line that starts with `Fix:`. Its `code` is for a program:

```js
try {
  world.power('ramp', true)
} catch (error) {
  if (!(error instanceof PinertiaError)) throw error
  console.log(error.code) // 'wrong-motion'
}
```

A page that loads two copies of Pinertia, such as the package and the one file, has two of these classes. There, ask for `error.name === 'PinertiaError'`.

| Code | What happened | Repair |
| --- | --- | --- |
| `bad-input` | A field has a wrong name, is missing, or holds something that does not work | The message names the field and what fits |
| `unknown-id` | No ball or solid has this id | Use an id that `add` returned, or that a solid has. One that was removed is gone |
| `place-taken` | A solid or a ball is in this place | Choose another place, or ask `isFree` until it is free |
| `too-many-balls` | The world has as many balls as `maxBalls` allows | Remove one, or raise `maxBalls` |
| `too-fast` | `aim` or `carry` goes too far for one step | Go in smaller pieces, and start from `moved` or `where` each time |
| `wrong-motion` | The solid has another motion than this call needs | `power` is for a `hinge` with `tipSpeed`, `aim` for `turn` and `slide`, `carry` for `carried`, `pull` for `pushed` |
| `not-off` | `jump` was called while the solid is on | Switch it off, let it jump, and switch it on |
| `change-in-step` | `decide` or `force` called something that changes the world | Remember it, and do it after `step` |
| `bad-answer` | `decide` or `force` gave an answer that does not work | Answer as the types say. A speed is 0 or more |
| `unfinished-step` | An earlier error in `decide` or `force` stopped a step in the middle | Load a save, or start with a new world |
| `wrong-save` | The save is broken, or belongs to other solids, to another `behavior`, or to a world with `crowds` and this one has none | Put the solids of the save, or load with `{ solidsMayDiffer: true }`, use the version that saved it, and open the world with the same options |
| `lost-number` | A place or speed is not a number any more | If you pulled a solid extremely hard, pull less. Otherwise it is our fault: please report it with a save from before the step |

## When something looks wrong

| What you see | What to check first |
| --- | --- |
| A ball hardly moves, or flies off at once | Places are in mm, but speeds in m/s and gravity in m/s². 500 mm/s is a speed of 0.5, and a 2D game seen from the side has `gravity: [0, -9.81]` |
| Points or sounds are missing | `hits` and all other lists hold only the last step. Read them in the function that you give to `play.go`, not once for each picture |
| A sensor misses a fast ball | Count `'enter'`. A fast ball enters and leaves in the same step, so after it, it is not inside any more. And a sensor sees only the middle of a ball, so look at its `bottom` and `top` |
| A drop target stays down | `switch(id, true)` answers false while a ball is in its place. Try again after the next step |
| A one-way gate stops all balls | Did the table go through JSON? It drops functions, so give the gate its `decide` again |
| A ball lies still in a corner for ever | A wall that is level in the table is a shelf. Let it fall a little. [`Stuck`](#test-your-game) finds such places |
| A ball hops at a wall | Its spin climbs it, see [Materials](#materials) |
| A recording plays another game elsewhere | `Math.sin` and others may differ in the last digit. Use `sin` and `cos` of `pinertia`, see [Save, load, and record](#save-load-and-record) |
| The first pictures are slow | Play a hidden second while the game loads, see [A whole table](#a-whole-table) |

## See what the engine knows

`pinertia/debug` gives you lines to draw over your game: the edges of all solids as the engine has them, the axes of those that move, each ball with its speed, and where something touches or was hit. So you see at once that a picture stands 5 mm beside its wall, or how far a flipper goes. It is an entry of its own, so a game without it loads nothing of it. This is a whole page in 2D:

```html
<!doctype html>
<meta charset="utf-8">
<canvas width="400" height="600"></canvas>
<script type="importmap">
  {
    "imports": {
      "pinertia": "./node_modules/pinertia/dist/pinertia.min.js",
      "pinertia/play": "./node_modules/pinertia/dist/pinertia.min.js",
      "pinertia/debug": "./node_modules/pinertia/dist/debug.js"
    }
  }
</script>
<script type="module">
  import { createWorld } from 'pinertia'
  import { Play } from 'pinertia/play'
  import { debugLines } from 'pinertia/debug'

  const world = createWorld({ gravity: [0, -0.79] })
  const wall = (path, thick) => ({ is: 'wall', path, thick })
  const rubber = { bounce: 0.7, grip: 0.4 }
  world.put({ id: 'walls', shapes: [wall([[10, 0], [10, 590], [390, 590], [390, 0]], 10)], ...rubber })
  world.put({ id: 'bumper', shapes: [wall([[230, 400]], 50)], ...rubber, kick: 1.5 })
  const hinge = { is: 'hinge', at: [150, 100], stops: [-25, 25], tipSpeed: { up: 7 } }
  world.put({ id: 'flipper', shapes: [wall([[150, 100], [240, 100]], 18)], motion: hinge, ...rubber })
  const start = { at: [220, 500], velocity: [0.2, 0] }
  const ball = world.add(start)
  for (const [name, on] of [['keydown', true], ['keyup', false]])
    addEventListener(name, ({ key }) => key === ' ' && world.power('flipper', on))

  const play = new Play(world)
  debugLines(play) // the first call takes longer

  const COLORS = {
    still: '#64748b', moving: '#0d9488', off: '#cbd5e1', sensor: '#a855f7', axis: '#eab308', ball: '#0f172a',
    held: '#2563eb', strained: '#dc2626', speed: '#16a34a', contact: '#ea580c', hit: '#dc2626',
  }
  const pen = document.querySelector('canvas').getContext('2d')
  pen.setTransform(1, 0, 0, -1, 0, 600) // y points up on the table, and down on a canvas
  function draw() {
    pen.clearRect(0, 0, 400, 600)
    for (const { kind, points } of debugLines(play)) {
      pen.strokeStyle = COLORS[kind]
      pen.beginPath()
      for (let i = 0; i < points.length; i += 4) {
        pen.moveTo(points[i], points[i + 1])
        pen.lineTo(points[i + 2], points[i + 3])
      }
      pen.stroke()
    }
  }

  let last = performance.now()
  requestAnimationFrame(function frame(now) {
    play.go(Math.min((now - last) / 1000, 0.1))
    last = now
    if (world.ball(ball).y < -50) world.place(ball, start)
    draw()
    requestAnimationFrame(frame)
  })
</script>
```

In a 3D world, each point has three numbers. Then a view from above goes in steps of 6, from `points[i], points[i + 1]` to `points[i + 3], points[i + 4]`. In Three.js, all lines together are one object with one color for each point. So this page draws them with one call to the graphics card:

```html
<!doctype html>
<meta charset="utf-8">
<canvas width="800" height="600"></canvas>
<script type="importmap">
  {
    "imports": {
      "pinertia": "./node_modules/pinertia/dist/pinertia.min.js",
      "pinertia/play": "./node_modules/pinertia/dist/pinertia.min.js",
      "pinertia/debug": "./node_modules/pinertia/dist/debug.js",
      "three": "https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js"
    }
  }
</script>
<script type="module">
  import * as THREE from 'three'
  import { createWorld, slope } from 'pinertia'
  import { Play } from 'pinertia/play'
  import { debugLines } from 'pinertia/debug'

  const world = createWorld({ gravity: slope(6.5) })
  const steel = { bounce: 0.6, grip: 0.2 }
  const outline = [[0, 0], [400, 0], [400, 600], [0, 600]]
  world.put({ id: 'floor', shapes: [{ is: 'floor', outline, z: 0 }], ...steel })
  world.put({ id: 'walls', shapes: [{ is: 'wall', path: [...outline, outline[0]], thick: 10, top: 40 }], ...steel })
  world.put({ id: 'ramp', shapes: [{ is: 'road', path: [[300, 100, 0], [300, 400, 60]], width: 50, side: 20 }], ...steel })
  const spinner = { is: 'turn', at: [150, 300, 0] }
  world.put({ id: 'spinner', shapes: [{ is: 'wall', path: [[100, 300], [200, 300]], thick: 12, top: 40 }], motion: spinner, ...steel })
  for (const x of [80, 150, 220]) world.add({ at: [x, 500, 13.5] })
  const play = new Play(world)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(50, 800 / 600, 10, 5000)
  camera.position.set(200, -350, 550)
  camera.up.set(0, 0, 1)
  camera.lookAt(200, 260, 0)
  const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas'), antialias: true })

  const COLORS = {
    still: 0x64748b, moving: 0x2dd4bf, off: 0x334155, sensor: 0xc084fc, axis: 0xfacc15, ball: 0xf8fafc,
    held: 0x60a5fa, strained: 0xef4444, speed: 0x4ade80, contact: 0xfb923c, hit: 0xef4444,
  }
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true }))
  lines.frustumCulled = false // or Three.js hides it, because it looks for its size only once
  scene.add(lines)
  let room = 0
  const color = new THREE.Color()
  function draw() {
    const all = debugLines(play)
    const size = all.reduce((sum, { points }) => sum + points.length, 0)
    if (size > room) {
      room = 2 * size
      lines.geometry.dispose()
      lines.geometry = new THREE.BufferGeometry()
      for (const name of ['position', 'color']) lines.geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(room), 3))
    }
    const { position, color: shades } = lines.geometry.attributes
    let at = 0
    for (const { kind, points } of all) {
      position.array.set(points, at)
      color.set(COLORS[kind])
      for (let i = 0; i < points.length; i += 3) color.toArray(shades.array, at + i)
      at += points.length
    }
    position.needsUpdate = shades.needsUpdate = true
    lines.geometry.setDrawRange(0, at / 3)
    renderer.render(scene, camera)
  }

  let last = performance.now()
  requestAnimationFrame(function frame(now) {
    play.go(Math.min((now - last) / 1000, 0.1), (step) => {
      world.aim('spinner', world.moved('spinner') + 0.7)
      step()
    })
    last = now
    draw()
    requestAnimationFrame(frame)
  })
</script>
```

Each entry of the list is one solid, ball, contact, or hit. `solid` and `ball` are its ids, `points` has two points for each line, and `kind` says what it shows:

| Kind | What it shows |
| --- | --- |
| `still`, `moving` | A solid without and with a `motion` |
| `off` | A solid that is switched off |
| `sensor` | A sensor, or a ground: a sensor with a `brake` |
| `axis` | The axis of a `hinge` or a `turn`, and between two stops the arc that it swings. For a `slide`, a piece of its way |
| `ball` | A ball, and how it is turned. `held` in its place while the game holds it |
| `strained` | In place of `ball` or `moving`, for 0.25 s: a ball that was squeezed or gave the engine trouble, or a solid that had to wait for something in its way |
| `speed` | How a ball flies, 20 mm long for each m/s |
| `contact` | Where a ball or something `pushed` touches something now, 10 mm long, toward the ball, or without one, toward its `solid`. A held ball has one only with what presses on it |
| `hit` | A hit of the last 0.25 s, 20 mm long for each m/s. As `away` of its event, it goes from its place away from what was hit |

- **Give it your `Play`**, and the lines stand where you draw everything else. If you give it the world, they stand where everything is after its last step.
- **Call it once after you have built the table.** The first call makes the lines of all solids, and takes much longer than the next ones. What stands still is made only once: `moves` is false, and its `points` stay the same until you `put` this solid again, also after `load` and in a new `Play`.
- **The list and all that is in it are used again.** They are valid until the next call for the same `Play` or world, also if it asks for other kinds. So draw or copy them at once, and do not ask twice for two lists, see below.
- **Two solids that hit each other give one line**, and not two as in `pushedHits`. Its `solid` is the `pushed` one, and the line goes toward it, away from the other one. If both are `pushed`, `solid` is the one whose id is sorted first.
- **Some kinds** are `debugLines(play, ['still', 'moving', 'hit'])`.
- **It changes nothing in the game**, which plays the same with it to the last bit. While you ask, the world notes its hits for you, so also those between two frames are there. It begins with the first call, and ends when nobody asked for 1 s of the game. Inside of `decide` and `force`, it is an error, because a step is only half done there.
- **Some lines are inside of a filled shape**, where no ball gets. They show the pieces that the engine has: the triangles of a floor, the inner sides of the edges of a `block`, and the joints of a wall.
- **`pinertia.min.js` does not have it.** The maps of the two pages show how it goes beside that file: the browser then loads 43 more files of the package, and your finished game none of them. Take both from the same version of the package.

Two calls give no two lists:

```js
import { debugLines } from 'pinertia/debug'

// Wrong: the second call fills the same list again, so both show only the balls.
const wrongSolids = debugLines(screen, ['still'])
const wrongBalls = debugLines(screen, ['ball'])
console.log(wrongSolids === wrongBalls) // true

// Right: ask once, and sort by the kind.
const lines = debugLines(screen, ['still', 'ball'])
const onlySolids = lines.filter(({ kind }) => kind === 'still')
const onlyBalls = lines.filter(({ kind }) => kind === 'ball')
console.log(onlySolids.length, onlyBalls.length)
```

In a 2D world, `layer` is the layer of a ball or the layers of a solid. Without it, the solid is on all of them. So this is what a ball on layer 1 meets, for a view with only one layer or with a color for each:

```js
const onLayer = (layer) => debugLines(screen).filter((one) => one.layer === undefined || [one.layer].flat().includes(layer))

console.log(onLayer(1).map(({ solid }) => solid)) // the outline, the rails, and the sensor at their end
```

## Test your game

A table needs no screen, so a test can play it in Node, much faster than a player. `pinertia/testing` has two judges for it. It is an entry of its own, so your game does not load it.

```js
import { Stuck, Watch } from 'pinertia/testing'

const post = {
  id: 'post',
  shapes: [{ is: 'wall', path: [[0, 0]], thick: 20, top: 40 }],
  bounce: 0.8,
  grip: 0.2,
}
const trial = createWorld()
trial.put(post)
trial.add({ at: [0, 200, 13.5], velocity: [0, -20, 0] })
const watch = new Watch(trial)
const stuck = new Stuck(trial)
for (let step = 0; step < 100; step++) {
  const fault = watch.step() ?? stuck.look() // in place of trial.step()
  if (fault) throw new Error(fault)
}
```

- **`Watch`** follows each ball inside of each step with its own geometry, and returns a text if a ball is inside of a solid or of another ball, or if a moving solid goes through a `pushed` one. It also tells a ball that gets energy from nothing, enough for 0.5 mm of height or more, while only solids that stand still are near it: a `force`, a `push`, a `kick`, a `decide`, a moving solid, or another ball may give it some. It does not tell a ball that hangs somewhere, because friction may hold it: that is for `Stuck`. It takes 5 to 10 times as long as the steps alone, so let it judge some games, and give each of them a last step.
- **`Stuck`** returns a text if a ball stayed at one place for 10 s, for example under a ramp. It is fast, so let it look at hundreds of games. If a ball may wait somewhere, say so: `new Stuck(world, { mayRest: ({ x, y }) => x > 250 && y < 100 })`.

Both take the world itself, and see what your game puts, removes, and switches. If it has its own object around the world, let that object take the step from outside, as in `game.step(() => watch.step())`. `insideStep` does a step and gives you the places on the way, and `gapTo` tells how far a point is from a solid.

A world needs no end. Forget it, and JavaScript takes its memory back.

## Known limits

What this version cannot do exactly. The first ones can be met in a normal game:

- If you switch off a squeezed `pushed` solid before saving, `blocked` can change from true to false on load. If the game needs that answer, keep it in the game state before switching the solid off.

- When loading an edited table, call `aim` for a new slide after `load`. A goal set on that slide before loading is lost.
- A newly added flipper at its stop can have a different internal `atStop` flag in a save immediately after an edited load. In the resting and powered cases tested, the flags agree after one step and the motion is the same.
- Where two separate walls meet, a ball can gain or lose speed as it rolls over their ends. Use one straight wall for a continuous straight rail.
- A flipper press partway through a step can shift the path of a distant ball. In a four-second test, a press 2 m away changed the position by up to 0.16 mm.
- Pressing one flipper can change how a ball bounces off the other, even when that flipper stays up. In 40 drops with a press two steps before impact, the direction changed by up to 9.2 degrees.
- With [crowds](#large-piles-of-balls), a ball can trigger a wall rule early, a group can lose most of its bounce, and balls in a narrow tube can change order or escape through a wall.
- **A press that comes 0.1 ms later** should move the shot of a flipper by about 0.4 mm, half a meter up the table. It moves it by -1.5 to +2.2 mm, because the coil works in small ticks.
- **What moves goes through a `pushed` solid**, except a `wall` or an `arc` that keeps its height, see [Moving solids](#moving-solids). `Watch` tells it, also if a fast one goes through between two steps.
- **A road bends exactly round only up and down.** To a side, it turns at the points of its `path`. A `pushed` solid cannot be where one bends up or down.
- **The same solids in another order**, or the whole table turned by 90 degrees, play another game after a while: hits at the same moment can be handled in another order.
- **A ball with a `force`** moves with the speed at the end of the step, so after a second with 1 m/s² it is 2 mm too far. With gravity, its place is exact.
- **A ball that lies over the gap between two walls** can rock there for a long time: 6 of 1,000 random ones still did after 20 s, by up to 0.06 mm with 0.012 m/s. A game that waits until all balls rest should count one below 0.02 m/s as at rest, or wait only for so many seconds.
- **A slow ball that slides from a level wall to a slope** can come back a little faster than it came if the two are different solids: 9 of 1,500 random ones did, with less than 0.3 m/s and slopes of 5 to 30 degrees, by up to 0.01 m/s. As one solid, 0 of 1,000 did.
- **A ball that touches something** shows its speed without the last half step of gravity: up to 0.0023 m/s on a slope of 6.5 degrees. Its place is exact. If you take away what it lies on, it falls faster by as much.
- **A fast ball that hits a pile** leaves only about half of the energy in it that steel balls would keep: 12% of its own after 3 steps, and with stiff springs as the judge 24%. Steel balls press each other all at the same time. Here one hit comes after the other, and each takes its share. This impact loses energy even with [crowds](#large-piles-of-balls) off.
- **Many balls that come to rest in a pile** cost much time. 40 of them that fall into a box take about 1 ms of a frame (four steps) on a PC, and the slowest 1 of 100 frames 2 to 4 ms. If a game has larger piles, see [Large piles of balls](#large-piles-of-balls).

And these need a scene that is made for them:

- A slow ball that rolls from one wall to the next one in the same line gets a little speed there if they are two solids, or not equally thick or high: 0.05 m/s become 0.0501. Inside of one solid, walls that are equal in both feel like one.
- A ball that rolls off an edge falls from the edge on, with an error of up to 1.2 mm where it lands 60 mm lower, with 4 m/s. Three cases stay less exact, with up to 0.02 m/s: off a flipper while it swings, off a plate that a hinge or balls move, and over the outside of an `arc` or along a wall that turns away, when the ball is nearly fast enough to lift off by itself.
- A ball in a bowl made of straight sides can swing over its lowest corner without end, by up to 2 mm to a side. In 4 minutes, none came more than 0.013 mm higher than it began. An `arc` is exact.
- A pile of more than six equal balls in a narrow upright tray, with the full 9.81 m/s², can tremble without end: 6 of 310 such piles did. One ball goes to and fro by 0.06 mm with 0.011 m/s, which nobody sees. On the slope of a table, none did. In the worst of 2,000 tables with arcs and slanting walls, ten of 36 balls without any `ballGrip`, wedged between an arc and a wall, go up and down by up to 0.7 mm. A game that waits until all balls rest should count a ball below 0.02 m/s as at rest, or wait only for so many seconds.
- Many balls of very different sizes that fall into a narrow upright cup can jam, and a few such piles never come to rest. Of 390 piles of 28 balls with radii from 4 to 60 mm, with the full 9.81 m/s², 7 were jammed after 6 seconds, and 3 still after 26. The pile stands still, and now and then a small ball hangs in it between two larger ones that only touch it from above. Each step then costs 2 to 3 ms on a PC. On the slope of a table, 3 of 390 jammed, and of 300 random tables with equal balls none.
- A pile in which one ball has more than 1000 times the mass of those below it can tremble without end, with up to 0.2 m/s, and then costs 2 to 8 ms in each step on a PC. Seen with a ball of 50 mm on sixty of 3 mm.
- A ball in a bent channel exactly as wide as the ball gets wedged by rounding, and stops. With 0.01 mm of room, it rolls through, but with a `grip` of 1 it can lose up to a quarter of its speed in half a circle. With 0.05 mm, a fast ball loses up to 4% more than along the outer wall alone, and from 0.1 mm on nothing more.
- An opening that is a hair too narrow does not hold a ball, because the ball may lie up to 0.008 mm deep in each side: of 5,143 random openings between two walls or posts, balls passed some that were up to 0.016 mm too narrow, and none that was more. So make an opening that must hold a ball at least 0.05 mm narrower than the ball.
- A wall and a `pushed` solid can launch a ball if the gap between them is just too narrow. In 941 random gaps the highest rise was 10 mm. With no room for the solid to move, all 12 tests with gaps 0.005 to 0.1 mm too narrow threw the ball up. In the 0.005 mm case a resting ball rose 976 mm. Leave room for the solid to move.
- Two touching balls that roll from a straight wall into a bend one behind the other can tap each other there once, with up to 0.56 m/s. Many rounds of a small loop can end in such a tap, too.
- A ball with more than 200 contacts in one step waits for the rest of the step, and `world.strained` names it. If it waits in two steps in a row, it loses its whole speed, also the part along a narrow channel. Seen only between walls that leave the ball a hair of room, in jams of many balls under a press, and seldom where a gate runs into a row of balls.
- A row of balls on a floor that a gate presses tight against a post can buckle, also after the gate stands still. Two of the balls then get up to 0.16 m/s from nothing. Of 12,645 random rows of 2 to 14 balls, 1,450 got more than 0.25 mJ, and none more than 3.03.
- Eight balls that a `force` of 60 m/s² or more presses to one post tremble and do not come to rest.
- A ball without any friction that swings up and down between two high walls with an arc under them loses a third of its height in a minute.
- A loose solid that was pressed together with a ball can creep on for some seconds, by less than 0.001 mm. 2 of 90 such scenes did.
- A plate with a `hang` that is very short for its gravity turns without end: one of 0.5 mm at 300 m/s², or of 10 mm at 2000 m/s².
