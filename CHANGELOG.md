# Changelog

## 0.1.0

In work, and not released yet. The first version:

- Balls in 3D that roll, spin, bounce, and hit each other, of any weight and with a radius from 0.5 mm on. The moment of each hit is worked out inside of a step.
- Two balls that hit each other keep 0.92 of their speed and grip each other with 0.15, as measured with steel balls. For duller balls, as in the first versions, set `world.ballBounce = 0.5` and `world.ballFriction = 0.2`.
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
