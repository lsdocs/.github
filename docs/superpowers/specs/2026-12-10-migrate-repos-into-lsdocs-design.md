# Migrating redist-icons, fontsource-downloader and img-gen into the lsdocs organization

## Intent

`2bndy5/redist-icons` (Rust/Python redistributions of icon npm packages),
`2bndy5/fontsource-downloader` (a Fontsource API client with a Python
binding) and `2bndy5/img-gen` (an image generator with a Python binding)
move into the lsdocs organization. Once there, they should work like the other lsdocs
repositories: the organization's reusable CI workflows, its Renovate preset
in place of Dependabot, its release GitHub App in place of personal access
tokens, `<crate>/v<version>` tags, and trusted publishing from a `release`
environment.

Two things keep this from being a copy of the lsdocs setup:

- redist-icons' crate versions **are** the upstream npm packages' versions
  (`common/houseKeeping.ts` copies them into each `Cargo.toml`), so
  release-plz (Conventional-Commits bumps) cannot drive its releases.
- img-gen's Python binding is the `img-gen` crate itself (`cdylib` and a
  `pyo3` feature), so the PyPI package's version is locked to the crate's
  (img-gen issue #9). fontsource-downloader has the same shape: one root
  crate, `fontsource_downloader`, that is also the Python extension.

## Decisions made with the maintainer

- **Bindings are versioned separately from the crates they bind.** They
  may often align, but each has its own version. This is the
  organization's policy, and it differs from what `docs/releasing.md`
  says today (`version_group`) (part C).
- **fontsource-downloader joins the migration** (added by the maintainer
  after the first draft). Its binding is split out the same way as
  img-gen's (Claude's call, following the versioning decision above).
- **Order:** redist-icons, then fontsource-downloader, then img-gen
  (img-gen depends on both). For img-gen, the migration and the Python
  binding refactor first; img-gen's
  Node.js binding (issue #6) comes after, on the new layout. It is not part
  of this work.
- **redist-icons regenerates sources on the Renovate PR** (as it does now
  on Dependabot PRs), so that PR CI checks what ships.

## Goals

- Both repositories under `lsdocs/`, with CI as short calls to
  `lsdocs/.github`'s reusable workflows, plus each repository's own jobs.
- Renovate (`extends: ["local>lsdocs/.github"]`) instead of Dependabot.
- No personal access tokens. Pushes and tags use the release GitHub App
  (`RELEASE_APP_CLIENT_ID` / `RELEASE_APP_PRIVATE_KEY`). Publishing uses
  trusted publishing from the `release` environment.
- img-gen's PyPI package `img-gen` versioned on its own (closes #9), and
  fontsource-downloader's PyPI package likewise.
- redist-icons releases a pack when a merged PR changes its version, with
  no manual step after the merge.

## Non-goals

- img-gen's Node.js binding (#6): next, separately.
- New icon packs (redist-icons #166, Lucide) or exposing aliases (#160).
- img-gen features (#10, #34) and its docs content (#7).
- Making redist-icons' generator itself different (`main.ts`,
  `common/*.ts`) beyond what the CI change needs.

## Anti-goals

- A redist-icons pack published with sources that were not regenerated
  from the npm version its `Cargo.toml` claims.
- A version on crates.io or PyPI going backwards or being reused: the new
  binding crate starts from the current PyPI version, not 0.1.0.
- Shared workflows in `lsdocs/.github` growing inputs only one repository
  needs. Repository quirks stay in that repository's workflows.

## Constraints

- The repository transfers, installing the Renovate and release Apps on
  the two repositories, the `release` environments and the trusted
  publishers (crates.io, PyPI) are the maintainer's to do in GitHub,
  crates.io and PyPI. The plan lists them as manual steps, in order.
- Existing trusted publishers name `2bndy5/<repo>` and the current
  workflow files. They must be re-added for `lsdocs/<repo>` and the new
  workflow file names before the first release after the transfer.
- The org's `build-wheels.yml` builds `abi3-py311` and `abi3t-py315`.
  All three repositories drop Python 3.10 (`requires-python = ">=3.11"`,
  maintainer's decision) rather than adding a 3.10 input to the shared
  workflow. Each `uv.lock` is regenerated for the new range. Dependency
  markers that the range makes always true (for example
  `pre-commit==4.6.2; python_version >= '3.11'`) are removed.
- img-gen depends on redist-icons' crates (`octicons-pack`,
  `simple-icons-pack`, ...) and on `fontsource_downloader`, all from
  crates.io. No migration blocks another, but img-gen goes last so the
  crates it depends on are already settled under the org.
- `fontsource_downloader` keeps its crate name (underscore). Renaming would
  start a new crates.io package.
- GitHub redirects the old repository URLs after a transfer. Manifests
  (`repository`, `homepage`, `[project.urls]`) are updated anyway.

## Approaches considered

### redist-icons: when sources are regenerated

1. **On the Renovate PR (chosen).** A workflow on the PR regenerates and
   pushes a commit to the Renovate branch with the release App's token.
   PR CI checks exactly what merges. Cost: Renovate stops rebasing a PR
   once another author has pushed to it. With one PR per icon package and
   generated files that don't overlap, that rarely matters.
2. After merge, on `main`: a job regenerates, commits to `main`, and tags.
   Renovate PRs stay untouched, but what ships is never checked in a PR,
   and the job must push past branch protection. Rejected.

### redist-icons: how a release starts

- **Tag on version change (chosen; Claude's call, presented with the
  approaches and not objected to).** On a push to `main`, a job compares
  each pack's `Cargo.toml` version with crates.io (or with existing tags).
  For each version not yet released, it pushes `<crate>/v<version>` with
  the App token. The tag runs `tag.yml`, which publishes. Merging the PR
  is the authorization, as in lsdocs.
- release-plz: rejected, because versions come from npm, not from commits.
- Keep the manual `tag-release.yml` dispatch: rejected, because it is
  the manual step this work removes.

### img-gen: where the Python binding lives

- **A separate, unpublished binding crate (chosen):** `bindings/python`,
  crate `img-gen-python` (`publish = false`), following the lsdocs
  layout (`bindings/python`, `bindings/node`). It has its own version, so
  release-plz versions and tags it independently.
- Keep the binding in the `img-gen` crate and give the pyproject a static
  version: decouples the version but leaves the extension code and
  `cdylib` in a crate that is published to crates.io. It also doesn't
  match the layout the Node binding will need. Rejected.

## Design

### A. redist-icons

**Repository layout** stays the same: `crates/{fontawesome,mdi,octicons,
simple-icons}`, each with `main.ts`, `package.json` (pinned upstream npm
version), `pyproject.toml`, and generated `src/`. The bun workspace in
`common/` stays.

**Tooling.** `.config/mise.toml` with `cargo:nur`, `uv`, and bun (mise's
`bun` tool, version pinned there so Renovate's mise manager updates it).
`rust-toolchain.toml` if not present. A root `nurfile` replaces
`.github/workflows/*.nu` and `.github/dyn-ci-matrix`, with at least:

- `nur ci`: what the org's `ci.yml` runs (lint, `cargo test`, the Python
  tests). Whether it covers every pack or only changed ones is the
  builder's call. All packs are simplest. Use the changed-only matrix only
  if a full run is too slow, and keep it in this repository.
- `nur gen [pack...]`: `bun run gen:<task>` for the given packs, or the
  packs whose `package.json` changed against a base ref.

**CI** (`.github/workflows/ci.yml`): calls `lsdocs/.github`'s `ci.yml`
and `deny.yml`. The old `rust.yml`, `python.yml` and `pre-commit.yml` go
away. Pre-commit hooks either move into `nur ci` or stay as a job of
this repository (builder's call; behaviour must be kept).

**Regeneration** (`.github/workflows/regen.yml`): on `pull_request` to
`main`, only for branches in this repository (`head.repo == repo`; forks
cannot get the token). Steps:

1. Mint the release App token (`actions/create-github-app-token`,
   `contents: write`).
2. Check out the PR head with that token.
3. Run `nur gen` for packs whose `package.json` changed.
4. Run the formatters (as today's pre-commit step), commit
   `build: regenerate <pack> sources`, and push.

The App's push starts a new CI run on the PR, which checks the regenerated
sources. The job must not loop: if regeneration changes nothing, it pushes
nothing. A guard on the commit's author or message is the builder's call.

**Releases** (`.github/workflows/release.yml`, on `push` to `main`, in
environment `release`): for each pack, if `<crate>/v<version>` does not
exist as a tag, push it with the App token. It publishes nothing itself.

**`.github/workflows/tag.yml`**, on `push: tags: ["*/v*"]`, for the
tagged crate:

- `cargo publish -p <crate>` with trusted publishing
  (`rust-lang/crates-io-auth-action`), environment `release`.
- `lsdocs/.github`'s `build-wheels.yml` with `working-directory:
  crates/<dir>`, then `uv publish` / `pypa/gh-action-pypi-publish` with
  trusted publishing.
- The GitHub release, via `lsdocs/.github`'s `create-release` action. There
  is no changelog, so the notes link the upstream package's release for that
  version (builder's call on the exact text).

**Tag names** change from the directory name (`octicons/v19.43.0`) to the
crate name (`octicons-pack/v19.43.0`), the org convention. Old tags stay.
The release job's "already released" check must look at the new tag form
**and** crates.io, so the switch doesn't re-release the current versions.

**Renovate** (`renovate.json`):

```json
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": ["local>lsdocs/.github"],
  "packageRules": [
    {
      "description": "Each redistributed icon package in a PR of its own, without delay: its merge releases the pack.",
      "matchPackageNames": ["@primer/octicons", "@mdi/svg", "@fortawesome/fontawesome-free", "simple-icons"],
      "groupName": null,
      "minimumReleaseAge": null,
      "rangeStrategy": "pin"
    }
  ]
}
```

The exact way to take these packages out of the preset's "npm
dependencies" group is the builder's to check: a later `packageRules`
entry setting `groupName` to null, or a narrower preset rule. Renovate must
keep updating both the `package.json` and `bun.lock` (bun manager). The
Dependabot daily schedule for bun goes. Renovate's own schedule (the
preset's default) applies.

**Python:** `requires-python = ">=3.11"` in each pack's `pyproject.toml`.
`[project.urls]` and the workspace `repository` point to
`https://github.com/lsdocs/redist-icons`.

**Removed:** `.github/dependabot.yml`, `tag-release.yml`/`.nu`,
`check-updates.yml`/`.nu`, `common.nu`, `dyn-ci-matrix/`, the secrets
`REDIST_ICONS_UPDATE` and the `regen-src` / `deploy` environments.

### B. img-gen

**Crates:**

- `crates/img-gen-spec`, `crates/img-gen-renderer`: unchanged, keeping
  their `pyo3` features (the binding uses their Python class wrappers).
- `crates/img-gen`: drops `[lib] crate-type`/`cdylib`, the `pyo3`
  feature, `src/python_binding.rs` and its `reqwest`/`tokio` optional
  dependencies. The binding crate depends on `img-gen` and enables
  `img-gen-spec/pyo3` and `img-gen-renderer/pyo3` itself. Its `exclude` of
  `tests/*.py` goes with the tests (below).
- `bindings/python` (new): crate `img-gen-python`, `publish = false`,
  `crate-type = ["cdylib"]`, depends on `img-gen` (path) with the
  `pyo3` features of spec and renderer. It holds the module code moved
  from `crates/img-gen/src/python_binding.rs`, the `pyproject.toml` (moved
  from the root, `[tool.maturin]` without `manifest-path`), `img_gen.pyi`,
  and the Python tests. Its version is the current PyPI version of
  `img-gen`, so the first release continues from there.
  The PyPI package name stays `img-gen`. Its import name stays `img_gen`.
- The workspace `members` adds `bindings/python`.
- `repository`/`homepage` move to `lsdocs/img-gen`. The homepage moves to
  the org's Pages URL only if docs move too (builder checks `pages.yml`).

**Versions and release-plz** (`.config/release-plz.toml`, as in the lsdocs
repositories): `git_tag_name = "{{ package }}/v{{ version }}"`,
`git_release_enable = false`, `release_always = false`, per-crate
`CHANGELOG.md`. `img-gen-python`: released (bumped, changelog, tagged), not
published to crates.io. **No `version_group`.** When `img-gen` (or what it
wraps) is bumped, `img-gen-python` gets at least a patch bump. The builder
must check that release-plz does this for a path dependency, and configure
it if not. The existing changelogs (`crates/*/CHANGELOG.md`) are kept. The
git-cliff config (`.config/cliff.toml`) is either kept as release-plz's
changelog config or dropped (builder's call; existing entries must keep
their format).

**Workflows:**

- `ci.yml`: `lsdocs/.github`'s `ci.yml` and `deny.yml`. `nur ci`
  is added to the nurfile (lint, Rust tests, Python binding tests).
- `release.yml`: `release-pr` (the org's `release-pr.yml`) and `release`
  jobs as in the lsdocs repositories.
- `release-check.yml`: on the release PR becoming ready, the org's
  `check-crates.yml`, and `build-wheels.yml` for `bindings/python`.
- `tag.yml`: the GitHub release (`create-release`); for
  `img-gen-python/v*`, `build-wheels.yml` (`working-directory:
  bindings/python`), then PyPI trusted publishing.
- `pages.yml` if the Sphinx docs are published today (builder checks).
- Removed: `bump-n-release.yml`/`.nu`, `rust.yml`, `python.yml`,
  `.github/common.nu` (where the nurfile still uses `run-cmd`, move it
  into the nurfile or `scripts/`), `dependabot.yml`, the
  `BUMP_N_RELEASE` secret and `staging-deployment` environment.

**Tooling:** `.config/mise.toml` (`cargo:nur`, `uv`), `.python-version`
(`3.15`, as in lsdocs' binding repositories), `rust-toolchain.toml`.
`requires-python = ">=3.11"`.

**Renovate:** `renovate.json` extending the preset, nothing more.

### D. fontsource-downloader

Same treatment as img-gen (B), for a repository that is a single crate
today:

- The root becomes a workspace. Where the library crate goes is the
  builder's call: it stays at the root as the workspace's root package,
  or moves to `crates/fontsource_downloader`. Keep the diff small unless
  the move simplifies the workflows.
- The library crate drops `cdylib` and its `#[pymodule]` function.
  It **keeps** its `pyo3` feature: the `#[pyclass]`/`#[pymethods]`
  attributes are on its own types, which the orphan rule keeps out of
  another crate (the same pattern img-gen-spec uses). Its `exclude` list
  drops the Python entries. The `reqwest` TLS choice stays with consumers,
  as today, with `reqwest/default-tls` still enabled by the `pyo3` feature.
- `bindings/python` (new): crate `fontsource-downloader-python`,
  `publish = false`, `cdylib`, holding the `#[pymodule]` (moved from
  `src/lib.rs`; `pyo3_log::init()` included), and depending on
  `fontsource_downloader` with its `pyo3` feature. It also holds `pyproject.toml`,
  `fontsource_downloader.pyi`, and `tests/test_binding.py`. Its version
  starts at the current PyPI version of `fontsource-downloader`. The
  PyPI name stays `fontsource-downloader`, and the import name stays
  `fontsource_downloader`.
- release-plz as in B (`fontsource_downloader` published to crates.io;
  the binding released and tagged, not published there; no
  `version_group`; the binding is bumped at least when the library is).
  The existing `CHANGELOG.md` and `.config/cliff.toml` are kept or
  converted as in B.
- Workflows as in B: `ci.yml` (org `ci.yml` and `deny.yml`, plus a
  `nur ci` task), `release.yml`, `release-check.yml`, `tag.yml`
  (`build-wheels.yml` for `bindings/python`, PyPI trusted publishing),
  `pages.yml` if the Sphinx docs are published today. Removed:
  `bump-n-release.yml`/`.nu`, `rust.yml`, `python.yml`,
  `pre-commit.yml` (its PR-title and spell checks move into `nur ci`
  or a job of this repository, builder's call),
  `.github/requirements.txt`, `dependabot.yml`, and the
  `deployment-staging` environment and its secrets.
- `.config/mise.toml`, `.python-version`, `rust-toolchain.toml`,
  `requires-python = ">=3.11"`, `renovate.json` extending the preset.
- `repository` moves to `lsdocs/fontsource-downloader`.

### C. Organization policy (`lsdocs/.github`, plus lsdocs-plugin-sdk and lsdocs-rst)

Bindings get their own versions across the organization:

- `docs/releasing.md`: the "binding crates share their wrapped crate's
  version (`version_group`)" paragraph is replaced with: each binding
  crate has its own version, bumped at least when the crate it wraps is.
- lsdocs-plugin-sdk and lsdocs-rst: remove `version_group` from
  `.config/release-plz.toml`. The binding crates keep their current
  version as their starting point.
- `docs/releasing.md` adds redist-icons, fontsource-downloader and
  img-gen to the releasing repositories, the trusted-publisher table
  (crates.io: the four packs, fontsource_downloader, img-gen-spec,
  img-gen-renderer, img-gen. PyPI: the four packs, fontsource-downloader,
  img-gen),
  and redist-icons' release flow (tag on version change, no release PR).
- `default.json`: img-gen's crates and the packs are the org's own now.
  The builder decides whether they join the "lsdocs packages" group
  (where lsdocs repositories depend on them) or stay third-party. Nothing
  in the org depends on them today.

Part C needs this session to have access to lsdocs-plugin-sdk and
lsdocs-rst (not yet attached).

### Maintainer's manual steps (in order)

1. Transfer `2bndy5/redist-icons`, `2bndy5/fontsource-downloader` and
   `2bndy5/img-gen` to `lsdocs`.
2. Install the release GitHub App and Renovate on all three. Make the org
   secrets `RELEASE_APP_*` available to them.
3. Create the `release` environment in each (deployment rules: `main`
   and tags `*/v*`).
4. Add trusted publishers for `lsdocs/<repo>`, environment `release`:
   crates.io (`tag.yml` for redist-icons' packs, `release.yml` for
   fontsource-downloader's and img-gen's crates); PyPI (`tag.yml`) for
   the packs, `fontsource-downloader` and `img-gen`.
   Remove the old `2bndy5/...` publishers after the first release.
5. Delete the old secrets and environments listed above.

## Left to the builder

- `nur ci`'s exact contents in each repository, and whether redist-icons
  keeps a changed-only test matrix.
- The regen workflow's loop guard.
- How the Renovate rule takes the icon packages out of the preset's npm
  group (verify with Renovate's config validator).
- Release notes text for redist-icons' tags.
- Whether release-plz bumps `img-gen-python` and
  `fontsource-downloader-python` on its own when `img-gen` is
  bumped, and the configuration if not.
- Where `run-cmd` and other `common.nu` helpers end up.
- fontsource-downloader: whether the library stays at the repository root.
