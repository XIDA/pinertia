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

`npm run dev` builds after each change, for a project that has this folder as a link. Stop it before `npm run build` or `npm test`, because both delete `dist`.

If you want to add something larger, please open an issue first.
