# Contributing

Questions, bug reports, and pull requests are welcome in the [issues](https://github.com/XIDA/pinertia/issues) and [pull requests](https://github.com/XIDA/pinertia/pulls). They are public, so leave out anything private. Security problems go [another way](SECURITY.md).

What you send us for inclusion comes under the [MIT License](LICENSE), and you confirm that you have the right to give it.

**A good bug report** has the version, the solids and the ball as code, what you saw, and what you expected. A save from just before the step helps a lot.

**A change:**

1. You need Node 22.18 or newer. Run `npm install` once.
2. Read [AGENTS.md](AGENTS.md). Its rules count for people and for AI agents, also the one for the version.
3. Write a test that fails without your change.
4. Run `npm run types` and `npm test`, which has the fast tests. `npm run test:all` runs all of them, and `npm run test:long` plays many more scenes. A slow file is called `*.slow.test.ts`.
5. Say in the pull request what was wrong, and why your change is right.

`npm run test:browsers` plays the same games in Node, Chromium, Firefox, and WebKit, and names the first step that is not the same. CI does it for each pull request, also on ARM. To run it yourself, get the browsers once with `npx playwright-core install chromium firefox webkit`.

`npm run dev` builds after each change, for a project that has this folder as a link. Stop it before `npm run build` or `npm test`, because both delete `dist`.

`npm run bench:hard` plays the hardest scenes, such as 400 balls in one pile, in about a minute and a half. It prints the counted work of a step beside its time. Before and after a change for more speed, compare the counts first: they are the same in each run, and a time is not.

If you want to add something larger, please open an issue first.

**Version 1.0.0 comes when all of this is true:**

- Two reviews in a row, each by new reviewers, find no serious fault: a ball that goes through something, a step that never ends, a number that is no number, another result for the same calls, or a guide that leads to a broken game. All tests pass, those of `npm run test:long` too.
- The public names are reviewed. After that, three releases with real changes, and a game by somebody who only had the guide, need no renamed or removed name. The guide says what a new version means for saves and recordings.
- A fresh install and all examples work on each supported Node version, and the results are the same in Chromium, Firefox, and WebKit.
- Whole games run on it, and the time of a step on a real phone is below a limit that was set before the measurement.
- It is decided and written down whether, and how, the engine supports games in 2D.

From then on, a change that breaks a name, or a new `behavior`, needs a new major version.
