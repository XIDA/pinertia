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

Known limits:

- A pushed solid with a `brake` can gain a little energy when it turns around at the border of its area and hits another one in the same
  step: 0.001 J, once in 180 long scenes. `test/pushed-braked.slow.test.ts` plays this scene.
- A light gate at its stop between two balls can add energy: if one ball knocks it off its stop, it can hit the other one in the same moment much too
  hard. With a gate that weighs 0.05 balls, a ball at rest left with 11.5 m/s after a hit of 3.3 m/s, in 5 of 69 random queues at such a gate.
- Three or more balls that lie on each other can jump when a press has a time less than 0.03 ms after the start of a step or before its end: 3 balls
  with 0.05 m/s, 8 balls on a strong slope with 0.44 m/s. Balls that still fall into a pile then get energy, too.
- Eight balls that fall together into a lane hardly wider than one ball can need more than 200 contacts in one step. The busiest one then waits for the
  rest of this step, and `strained` names it.
- Eight balls that a `force` of 60 m/s² or more presses to one post tremble and do not come to rest.
- A ball that rolls around the round end of a very light gate, here 0.02 balls, can have up to 4% too much energy for a few steps.
- The same solids in another order, or the whole table turned by 90 degrees, can play differently after a while: hits at the same moment then come in
  another order, and a round post is 0.001 mm longer in x than in y.
- Balls that jam at one end of a table can move a pile that lies still at the other end, by up to 0.2 mm.
