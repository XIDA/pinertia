# Releasing Pinertia

A version tag authorizes direct npm publication. Use a higher stable version in the form X.Y.Z. The trusted publisher must allow `npm publish` for XIDA/pinertia and `publish.yml` without an environment.

1. Run `npm version X.Y.Z --no-git-tag-version`. Rename `## Unreleased` in CHANGELOG.md to `## X.Y.Z` and check the notes.
2. Commit the changes, push main and wait for CI to pass on that commit.
3. Tag that exact commit with `git tag vX.Y.Z <commit>`. Push only that tag with `git push origin refs/tags/vX.Y.Z`. Never use `--tags`. Never move or delete a version tag.
4. Check `npm view pinertia@X.Y.Z version dist.integrity`, the README on npmjs.com and the GitHub release. Compare the attached `.tgz` with the npm integrity value.

The [workflow](../.github/workflows/publish.yml) tests and packs once. It announces the GitHub release only after npm accepts the package or already has the same bytes. Push one version tag at a time and, after a failure, rerun only the failed jobs within 30 days, never all jobs. If the bytes differ, stop and investigate.
