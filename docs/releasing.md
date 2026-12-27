# Releasing Pinertia

Pushing a version tag to XIDA/pinertia authorizes publication. Use the exact version in package.json with a leading `v`. Put the release notes under the matching version heading in CHANGELOG.md without the `v`.

The trusted publisher on npm must allow direct `npm publish` for XIDA/pinertia and `publish.yml`, with no environment. No npm token or separate approval is needed.

The [workflow](../.github/workflows/publish.yml) checks the tag and notes, installs from the lock file, runs the type checks and full test suite, and packs the tested build once. GitHub and npm each verify the tag and checksums before using that tarball. The GitHub release includes the notes and tarball. The npm job publishes the same bytes.

If one job fails, rerun only the failed job while the artifact is available. The other job can finish independently. A full rerun compares its build with the earlier artifact when available. A missing GitHub asset can be added on retry. If the tag moved or the bytes differ, stop and investigate. Never replace an existing asset or version. Only a registry response of 404 permits a new publish.
