# Changelog

## 0.8.0

What the engine can do:

- Balls in 3D that roll, spin, bounce, and hit each other, of any weight and with a radius from 0.5 mm on. The moment of each hit is worked out inside of a step.
- Solids from walls, arcs, roads, floors, and blocks, with bounce, rubber, grip, and brakes.
- Roads that bend up and down exactly round: loops, half pipes, ramps, and hills, with a floor that can get wider or narrower on its way. `lineOf` gives the finished line of each road, to draw it. Floors that lean.
- Flippers and gates that balls push back, with presses at an exact time.
- Solids that a game moves: turning, sliding, or anywhere.
- Solids that balls push around.
- Sensors, grounds such as sand and ice, one-way walls, and bumpers.
- Own gravity, forces, held balls, and balls that go through each other.
- Hits with their time, place, and speed.
- Questions: free places, free space, and what is ahead.
- Saves that go on exactly, and recordings that stay valid for the same `behavior`.
- `pinertia/testing`: judges that find a ball inside of a solid, or one that got stuck, for tests of games.

Since 0.1.0-dev.4:

- The side walls of a road with a `path` are as high as `side` where the road is steep, too: it is measured square to the floor along the center line, and until now straight up. Balls move in another way only at the upper edge of such a wall.
- `behavior` is 2, so recordings and saved games from before do not fit any more. What moves in another way:
  - Two balls that hit each other keep 0.92 of their speed and grip each other with 0.15, as measured with steel balls. For duller balls, as before, set `world.ballBounce = 0.5` and `world.ballGrip = 0.2`.
  - A ball falls exactly as far as the formula says. Before, it fell 20 mm too far in one second.
  - A light gate at its stop between two balls does not add energy any more.
  - Balls that lie on each other do not jump any more when a press comes at the very start or end of a step.
  - A solid that you move and that starts at once hits the ball that lies on it, with its `bounce`. A plunger at 2.4 m/s with `bounce: 0.8` shoots it with 4.3 m/s. Until now, that was so only for a ball that touched nothing else, and one that also lay on the floor left with 2.4 m/s.
  - The `brake` of a pushed solid gives no energy back when the solid turns around at the border of its area.
  - A new ball gets nothing from a removed one. It felt the `force` that had pulled that ball, if the game took the force away after it.
  - An `axis` or `along` with a few digits, such as `[0.707, 0.707, 0]`, is made exactly 1 long. A ball got faster or slower at each bounce on such a solid, and `room` was wrong by up to 0.5 mm.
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
    **Warning:** a game in JavaScript that only reads `hits` hears nothing of its drains and lanes now, and gets no error. This gives one list by time again: `[...world.hits, ...world.crossings].sort((a, b) => a.after - b.after)`.
- `pinertia/play` is a third entry, for a game that draws. `Play` does the steps that are due, and says where each ball and solid is between the last two of them, and how a ball is turned.
- A ball at rest that `decide` kicks away is in `hits`. It was silent.
- `world.solids`, `world.isOn(id)`, `world.isPowered(id)`, and `world.ball(id)` are new.
- The type `AnySolid` is a solid or a sensor, as in `world.solids`, and `const { decide, bounce } = solid` works with it.
- `new Watch(world)` is enough: it reads by itself which solids there are and which are on, so a drop target that is down is no fault any more. All else is one object: `new Watch(world, { solids, deep, inside })`. It does not ask `force` for a held ball, as a step does not.
- `Stuck` in `pinertia/testing` finds a ball that stays at one place for 10 s.
- `Watch` and `insideStep` take a `World`, and `PlayingWorld` is gone. An own object around a world passed the types, and failed only when it ran.
- `slope(6.5)` gives the gravity of a table that leans by 6.5 degrees, with the same bits in every browser.
- Three mistakes that nobody heard of are errors now: `world.step(1 / 60)`, `world.gravity[1] = -5`, and a wrong name such as `world.ballbounce = 0.9`. So nothing can be added to a world, also no other function in place of a method.
- `switch`, `power`, and `hold` take only true or false, `isFree`, `room`, and `fit` refuse a place or a radius that is not a number, and `load` refuses a save with another format or a missing part. All of them were silent.
- Wrong values of plain JavaScript are errors now, in place of an odd game: a number as text, `true`, or a list where one number belongs, an unknown option of `createWorld` or `load`, a `force` or `decide` that is no function, a `decide` that answers nothing, and more than a place, speed, and spin for `place`.
- `world.change` takes a `tag`, too. An error about a wrong name lists all names that there are: `bounce`, `grip`, and `ignores` of a ball were missing.
- `isFree`, `room`, and `ahead` take the ball that asks as `ball`, with one meaning: itself, and what it passes now, are not in its way. So `place` can give a ball a new speed inside of a gate that lets it pass. It was an error.
- `kick` of a solid makes a bumper without a function: `kick: 1.6`, or `kick: { speed: 1.6, above: 0.15 }`. So a table with bumpers can be plain data.
- A sensor has no `bounce`, `grip`, `kick`, or `decide` any more: they did nothing. In TypeScript, it has the own type `Sensor`.
- The guide is in the package, as `docs/guide.md`, and no text of the package links to a file that is not in it.
- The guide has a whole table with its rules and sizes, as plain data to copy, and says how far a flipper shoots. Its ramp and its loop were traps for a slow ball, and it shows how to close them now.
- The guide has numbers to start with for four materials, and says how many points a bend needs.
- `tipWeight` is 0.2 if you leave it out, and `down` of `tipSpeed` is half of `up`.
- `world.room` at a place inside of several solids gives the depth in the deepest one, in whatever order they came.
- `world.put` throws `place-taken` while a ball is in the way, as `add` does. It returned false, and a table could miss a wall without a word.
- In the examples, no flipper stays up when the window loses the focus, and the page in 3D says it in words if there is no WebGL or Three.js does not load.
- A save fits every world with the same solids, also if others were removed before, or if they or their fields were written in another order. It was refused. Numbers that differ
  only by their last digit are the same: `Math.sin` may give another one in each browser.
- `world.load` throws `wrong-save` if a solid is not the one of the save. It took every solid with the same name, also one that now stood on a ball, and
  a flipper that was moved turned around its old pivot. A save from before does not fit any more.
- `world.load(saved, { solidsMayDiffer: true })` lets a game go on in a table that you have changed: the ball flies on, and a held flipper stays up.
- A save is checked in full before a world takes anything of it. A broken one could leave a world with the gravity of the save and the balls of the old game, and a text in place of a number gave a ball without a place. `maxBalls` counts for a save, too.
- With `solidsMayDiffer`, a `load` that is refused leaves the world as it was, also its `hits`. A `pushed` solid that is outside of its new `within`, or inside of another solid, is an error, and a goal that is too far for the new form of a solid does not count.
- A save keeps the sign of a 0 through JSON.
- `world.isPowered` is the state after all presses, also those that wait. It changed by itself when a press with an earlier `after` was given last.
- `dist/pinertia.min.js` has the main entry and `pinertia/play` in one short file, for pages without a bundler: 1 file of 63 kB in place of 76 with 107 kB, after gzip.
- `room`, `isFree`, `fit`, and `add` answer for the place that they get, also if a game asks with the same list again after it wrote another place into it. At a road in `pieces`, they could answer for the place before. The points of `lineOf`, and `Watch` and `gapTo`, keep no list of the game either.
- A floor may have corners in the middle of its straight sides, or one of them twice. Such a floor was accepted, but a ball on it could stop the game with `lost-number`, and `Watch` never came back. `Watch` now always ends: it says so if nobody knows how far a ball is from a solid.
- `Watch` said "turned, where nothing is" about many balls that left a powered flipper over its tip. The game was right, and only the judge was wrong.
- A ball that rolls straight along the border of a sensor, or exactly at its upper edge, needed up to 4,000 looks in a step. For a sensor of walls it needs about 40 now, at the same moments of `enter` and `leave`.
- `world.free` is gone. It released nothing that JavaScript does not release by itself, and a step after it crashed.

Known limits:

- A road bends exactly round only up and down. To a side, it turns at the points of a `path`. A solid that balls push cannot be where one bends.
- Gravity acts once in each step. A ball that swings between two high walls without any friction loses a third of its height in a minute by that.
- Eight balls that fall together into a lane hardly wider than one ball can need more than 200 contacts in one step. The busiest one then waits for the
  rest of this step, and `strained` names it.
- Eight balls that a `force` of 60 m/s² or more presses to one post tremble and do not come to rest.
- A ball that rolls around the round end of a very light gate, here 0.02 balls, can have up to 4% too much energy for a few steps.
- The same solids in another order, or the whole table turned by 90 degrees, can play differently after a while: hits at the same moment then come in
  another order, and a round post is 0.001 mm longer in x than in y.
- A ball that touched something in a step shows its speed without the last half step of gravity: up to 0.002 m/s on a slope of 6.5 degrees. Its place
  is exact. One that lay on a solid and is set free is faster by as much.
- A `push` toward a wall that the ball already touches is lost if the ball also lies on a floor: it does not bounce. From 0.01 mm away, it does.
- While a `force` pulls a ball, the ball moves with the speed at the end of the step. So with 1 m/s² it is 2 mm too far after a second.
- Balls that jam at one end of a table can move a pile that lies still at the other end, by up to 0.2 mm.
