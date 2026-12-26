# Many balls

What one step of 1/240 s costs, in µs: the mean, and in brackets the slowest of 100 steps. At 60 frames a second, a frame has four steps, and 16,667 µs for all that a game does.

Measured in Node 25 on one desktop PC that also did other work, so a difference of less than 10% means nothing. Each scene ran three times with each version, in turns, and the shortest time counts. A phone takes several times as long.

```sh
node bench/hard.ts level,flippers,lies,upright
node bench/hard.ts level-300,lies-6    # any number of balls
node bench/many-2d.ts
```

What makes many balls cheap costs one ball a little: with a pause before each frame, as in a real game, its step takes 1 to 2% longer than in 0.14.0. That was measured on its own, with both versions in turns.

## Spread out

The balls roll on a level floor in a room, and hit each other and the walls. All of them get a push four times in a second. The room grows with the number of balls. These are the scenes `level`.

| Balls | 0.12.0 | 0.14.0 | 0.15.0 |
|---|---|---|---|
| 1 | 1.8 (4.4) | 1.6 (4.2) | 1.7 (4.6) |
| 6 | 5.3 (10) | 6.5 (13) | 5.5 (12) |
| 40 | 74 (115) | 63 (93) | 59 (94) |
| 100 | 303 (407) | 234 (304) | 186 (280) |
| 300 | 1,871 (2,324) | 1,378 (2,122) | 717 (1,040) |
| 1,000 | 19,102 (23,823) | 11,098 (14,546) | 3,872 (5,087) |

## Among 30 flippers

All flippers are pressed in turns, on a table that leans. These are the scenes `flippers`.

| Balls | 0.12.0 | 0.14.0 | 0.15.0 |
|---|---|---|---|
| 1 | 11 (14) | 7.1 (11) | 7.3 (11) |
| 6 | 21 (29) | 16 (25) | 15 (22) |
| 40 | 408 (1,200) | 269 (808) | 236 (576) |
| 100 | 1,819 (3,778) | 761 (1,459) | 720 (1,312) |
| 300 | 7,391 (14,010) | 3,712 (6,054) | 2,168 (2,965) |
| 1,000 | 46,684 (93,303) | 24,214 (41,298) | 10,774 (19,789) |

## In 2D

The same kind of room, in 3D and in 2D, all three in one run of `bench/many-2d.ts`.

| Balls | 3D, on a floor | 2D, from above | 2D, from the side |
|---|---|---|---|
| 1 | 8.0 (30) | 3.5 (15) | 4.3 (14) |
| 6 | 20 (43) | 6.3 (19) | 9.2 (53) |
| 40 | 66 (111) | 18 (35) | 95 (351) |
| 100 | 158 (221) | 48 (71) | 1,463 (6,311) |
| 300 | 581 (803) | 209 (306) | 35,568 (111,048) |
| 1,000 | 4,058 (5,946) | 1,665 (2,548) | not measured |

From above, a step takes less than half of the time, because no ball touches a floor. From the side, all balls fall on one heap, and each push shakes it. So this is a pile, and it costs as much as one in 3D.

## In a pile

A pile that lies still in an upright cup, only the mean. These are the scenes `lies`.

| Balls | 0.12.0 | 0.14.0 | 0.15.0 |
|---|---|---|---|
| 1 | 1.2 | 1.3 | 1.3 |
| 6 | 8.1 | 8.0 | 6.1 |
| 40 | 55 | 32 | 30 |
| 100 | still moves after 3 s | 99 | 106 |

A pile that falls together. These are the scenes `upright`.

| Balls | 0.12.0 | 0.14.0 | 0.15.0 |
|---|---|---|---|
| 6 | 28 (101) | 28 (104) | 29 (112) |
| 40 | 712 (4,497) | 478 (3,294) | 527 (3,190) |
| 100 | 8,230 (35,199) | 1,861 (13,694) | 1,794 (13,746) |
| 300 | not measured | 130,391 (163,277) | 128,590 (157,184) |

A pile is what costs most: each push goes on to all balls that touch, and is solved again until all of them agree. So 300 balls that fall on one heap are far too slow for a game today, and 300 that roll are not.
