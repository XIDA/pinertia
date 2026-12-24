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
- Hits with their time, place, and speed, also of a ball at rest that `decide` kicks away.
- Questions: free places, free space, and what is ahead.
- Saves that go on exactly, and recordings that stay valid for the same `behavior`.
- `pinertia/testing`: a judge that finds a ball inside of a solid, for tests of games.

Known limits:

- A pushed solid with a `brake` can gain a little energy when it turns around at the border of its area and hits another one in the same
  step: 0.001 J, once in 180 long scenes. `test/pushed-braked.slow.test.ts` plays this scene.
