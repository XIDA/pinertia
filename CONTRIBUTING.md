# Contributing

Questions, bug reports, and pull requests are welcome in the [issues](https://github.com/XIDA/pinertia/issues) and [pull requests](https://github.com/XIDA/pinertia/pulls). They are public, so leave out anything private. Security problems go [another way](SECURITY.md).

What you send us for inclusion comes under the [MIT License](LICENSE), and you confirm that you have the right to give it.

**A good bug report** has the version, the solids and the ball as code, what you saw, and what you expected. A save from just before the step helps a lot.

**A change:**

1. You need Node 22.18 or newer. Run `npm install` once.
2. Read [AGENTS.md](AGENTS.md). Its rules count for people and for AI agents.
3. Write a test that fails without your change.
4. Run `npm run types` and `npm test`, which has the fast tests. `npm run test:all` runs all of them, and `npm run test:long` plays many more scenes. A slow file is called `*.slow.test.ts`.
5. Say in the pull request what was wrong, and why your change is right.

If you want to add something larger, please open an issue first.

**A release** is a commit and a tag such as `v0.2.0`, and a released file is never replaced. Texts, the website, and tests need none. The number says what changed:

- **Patch**, 0.2.1: repairs and speed. The same calls give the same bits, so recordings and saves still fit.
- **Minor**, 0.3.0: something new, a changed name, or a new `behavior`.

Give the new number a heading in the [changelog](CHANGELOG.md), commit it, and run `npm version patch` or `npm version minor`. This writes the number everywhere, and makes the commit and the tag.
