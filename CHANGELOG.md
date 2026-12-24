# Changelog

## 0.1.0

In work, and not released yet. The first version:

- Balls in 3D that roll, spin, bounce, and hit each other, of any weight and with a radius from 0.5 mm on. The moment of each hit is worked out inside of a step.
- Solids from walls, arcs, roads, floors, and blocks, with bounce, rubber, grip, and brakes.
- Flippers and gates that balls push back, with presses at an exact time.
- Solids that a game moves: turning, sliding, or anywhere.
- Solids that balls push around.
- Sensors, grounds such as sand and ice, one-way walls, and bumpers.
- Own gravity, forces, held balls, and balls that go through each other.
- Hits with their time, place, and speed.
- Questions: free places, free space, and what is ahead.
- Saves that go on exactly, and recordings that stay valid for the same `behavior`.
- `pinertia/testing`: a judge that finds a ball inside of a solid, for tests of games.

Since 0.1.0-dev.4:

- `behavior` is 2, so recordings and saved games from before do not fit any more. What moves in another way:
  - Two balls that hit each other keep 0.92 of their speed and grip each other with 0.15, as measured with steel balls. For duller balls, as before, set `world.ballBounce = 0.5` and `world.ballGrip = 0.2`.
  - A ball falls exactly as far as the formula says. Before, it fell 20 mm too far in one second.
  - A light gate at its stop between two balls does not add energy any more.
  - Balls that lie on each other do not jump any more when a press comes at the very start or end of a step.
  - The `brake` of a pushed solid gives no energy back when the solid turns around at the border of its area.
- Many names are new, so a table from before needs these changes. The names alone move nothing in another way.
  - `wall` and `arc`: `thick` in place of `r`, and it is the whole thickness, so twice as large. The same for `thickEnd` in place of `rEnd`.
  - `block`: `round` in place of `r`, with the same value.
  - `wall`, `arc`, and `block`: `bottom` and `top` in place of `from` and `to`. `bottom` is 0 if you leave it out.
  - The time in `hits`, `touches`, `ballHits`, and the moments of `pinertia/testing`: `after` in place of `at`.
  - The motion `carried` in place of `led`, and `world.carry` in place of `world.lead`.
  - `world.moved(id)` in place of `world.q(id)`, and `world.ballGrip` in place of `world.ballFriction`.
  - `world.remove` takes balls, too, in place of `world.take`.
  - The types `Pose` and `PoseNow` in place of `Place` and `PlaceNow`.
  - `world.hits` has only bounces. `enter` and `leave` of a sensor are in the new list `world.crossings`, and a ball that `decide` lets through is there as `pass`. A `Hit` has no `what` and no `passed` any more.
- `pinertia/play` is a third entry, for a game that draws. `Play` does the steps that are due, and says where each ball and solid is between the last two of them, and how a ball is turned.
- A ball at rest that `decide` kicks away is in `hits`. It was silent.
- `world.solids`, `world.isOn(id)`, `world.isPowered(id)`, and `world.ball(id)` are new.
- `slope(6.5)` gives the gravity of a table that leans by 6.5 degrees, with the same bits in every browser.
- Three mistakes that nobody heard of are errors now: `world.step(1 / 60)`, `world.gravity[1] = -5`, and a wrong name such as `world.ballbounce = 0.9`. So nothing can be added to a world, also no other function in place of a method.
- `switch`, `power`, and `hold` take only true or false, `isFree`, `room`, and `fit` refuse a place or a radius that is not a number, and `load` refuses a save with another format or a missing part. All of them were silent.
- `kick` of a solid makes a bumper without a function: `kick: 1.6`, or `kick: { speed: 1.6, above: 0.15 }`. So a table with bumpers can be plain data.
- A sensor has no `bounce`, `grip`, `kick`, or `decide` any more: they did nothing. In TypeScript, it has the own type `Sensor`.
- The guide has numbers to start with for four materials, and says how many points a bend needs.
- `tipWeight` is 0.2 if you leave it out, and `down` of `tipSpeed` is half of `up`.
- `world.room` at a place inside of several solids gives the depth in the deepest one, in whatever order they came.
- `world.put` throws `place-taken` while a ball is in the way, as `add` does. It returned false, and a table could miss a wall without a word.
- In the examples, no flipper stays up when the window loses the focus, and the page in 3D says it in words if there is no WebGL or Three.js does not load.
- `world.free` is gone. It released nothing that JavaScript does not release by itself, and a step after it crashed.

Known limits:

- Eight balls that fall together into a lane hardly wider than one ball can need more than 200 contacts in one step. The busiest one then waits for the
  rest of this step, and `strained` names it.
- Eight balls that a `force` of 60 m/s² or more presses to one post tremble and do not come to rest.
- A ball that rolls around the round end of a very light gate, here 0.02 balls, can have up to 4% too much energy for a few steps.
- The same solids in another order, or the whole table turned by 90 degrees, can play differently after a while: hits at the same moment then come in
  another order, and a round post is 0.001 mm longer in x than in y.
- A ball that touched something in a step shows its speed without the last half step of gravity: up to 0.002 m/s on a slope of 6.5 degrees. Its place
  is exact. One that lay on a solid and is set free is faster by as much.
- While a `force` pulls a ball, the ball moves with the speed at the end of the step. So with 1 m/s² it is 2 mm too far after a second.
- Balls that jam at one end of a table can move a pile that lies still at the other end, by up to 0.2 mm.
