# Podverse org repos to archive

Checked 2026-12-06 against every repository in the
[podverse](https://github.com/podverse) organization.
The first batch was archived the same day. GitHub archive is reversible, and it leaves tags,
clones, and published npm versions in place.

A repository is on the archive list when it has sat unused for a long time and the live apps do
not install it. v4 (current production) stays until v5 is in production. That includes the v4
apps and the libraries those apps still install.

Last activity is the commit date on the branch that matters, which is usually the default branch.
`pushed_at` is called out when a later push only moved another branch.

Archiving the repos left DNS as it was. `blog.podverse.fm` and `chat.podverse.fm` are still in
the ansible DNS file. v4 mobile still depends on the npm packages `react-native-carplay` and
`transcriptator`, and on `lovegaoshi-react-native-track-player` in the keep list.

## Still open: split-era v5, replaced by the monorepo

These are the pre-monorepo v5 split. They are not v4. v4 workers run inside `podverse-api`.
Ansible clones `podverse` and `podverse-ops` only. `k.podcastdj.com` does not point at this set.
The monorepo is the tree that has moved since.

The last product commits are the `5.1.28` version bumps on 2026-01-23, plus one workers env
commit on 2026-01-26. That is about ten months idle, and it lines up with the monorepo taking
over. `podverse-ops` docs on `v5-develop` still link here for that old local setup.

`podverse-qa` also has Dependabot branches. The last push of the repo is 2026-03-03, from those
branches. The last commit on `v5-develop` is 2026-01-23.

| Repo | Last commit on `v5-develop` |
| --- | --- |
| [podverse-orm](https://github.com/podverse/podverse-orm) | 2026-01-23 |
| [podverse-parser](https://github.com/podverse/podverse-parser) | 2026-01-23 |
| [podverse-external-services](https://github.com/podverse/podverse-external-services) | 2026-01-23 |
| [podverse-mq](https://github.com/podverse/podverse-mq) | 2026-01-23 |
| [podverse-helpers](https://github.com/podverse/podverse-helpers) | 2026-01-23 |
| [podverse-notifications](https://github.com/podverse/podverse-notifications) | 2026-01-23 |
| [podverse-management-api](https://github.com/podverse/podverse-management-api) | 2026-01-23 |
| [podverse-management-web](https://github.com/podverse/podverse-management-web) | 2026-01-23 |
| [podverse-qa](https://github.com/podverse/podverse-qa) | 2026-01-23 |
| [podverse-workers](https://github.com/podverse/podverse-workers) | 2026-01-26 |

## Keep until v5 is in production

| Repo | Last v4 commit | Why it stays |
| --- | --- | --- |
| [podverse-api](https://github.com/podverse/podverse-api) | `develop` 2025-01-31, `master` 2024-06-15 | Production API. GitHub's default branch is `v5-develop`, which was pushed 2026-11-16. v4 is `develop` and `master`. |
| [podverse-web](https://github.com/podverse/podverse-web) | `develop` 2025-01-30 | Production web. |
| [podverse-rn](https://github.com/podverse/podverse-rn) | `develop` 2025-04-14 | Production mobile. |
| [podverse-fdroid](https://github.com/podverse/podverse-fdroid) | 2024-07-08 | F-Droid still builds `com.podverse.fdroid` from this repo. The listing stays here until it points at the monorepo. |
| [podverse-shared](https://github.com/podverse/podverse-shared) | 2024-04-29 | v4 web and API depend on `podverse-shared` 4.15.2. v4 mobile depends on 4.16.1. |
| [podverse-ops](https://github.com/podverse/podverse-ops) | pushed 2026-11-16 | Ansible still clones this for production Compose. |
| [podverse-ansible](https://github.com/podverse/podverse-ansible) | 2026-11-29 | Current infra for the v4 hosts. |
| [podcast-feed-parser](https://github.com/podverse/podcast-feed-parser) | 2023-10-20 | Fork of jbierfeldt/podcast-feed-parser, 54 commits ahead. v4 mobile depends on `@podverse/podcast-feed-parser`. |
| [react-dropdown-select](https://github.com/podverse/react-dropdown-select) | 2022-12-14 | Fork of sanusart/react-dropdown-select, 7 commits ahead. Published as `@podverse/react-dropdown-select@4.8.4-beta.2`, which v4 web depends on. |
| [react-show-more-text](https://github.com/podverse/react-show-more-text) | 2022-04-20 | Fork of devzonetech/react-show-more-text, 5 commits ahead. Published as `@podverse/react-show-more-text@1.5.1-beta.2`, which v4 web depends on. |
| [webln-v4v](https://github.com/podverse/webln-v4v) | 2024-08-06 | Owned library. v4 web depends on `webln-v4v@1.0.0-beta.34`. The monorepo does not. |
| [lovegaoshi-react-native-track-player](https://github.com/podverse/lovegaoshi-react-native-track-player) | 2024-08-09 | v4 mobile installs `github:podverse/lovegaoshi-react-native-track-player#dev-android-auto`. That branch is 112 commits ahead of this fork's `main`. |

npm already has the published versions of `react-dropdown-select`, `react-show-more-text`,
`webln-v4v`, and `podcast-feed-parser`. Archiving those four would keep installs working and
would drop the patch history. The track-player dependency is a git branch, so that fork stays
for as long as v4 mobile installs it.

## Left in place

Still pushed, or idle for too short a time to treat as unused.

| Repo | Last push | Why it stays |
| --- | --- | --- |
| [podverse](https://github.com/podverse/podverse) | 2026-12-06 | v5 monorepo. |
| [metaboost](https://github.com/podverse/metaboost) | 2026-12-06 | Active product. |
| [org-shared](https://github.com/podverse/org-shared) | 2026-12-06 | This repo. |
| [agent-tools](https://github.com/podverse/agent-tools) | 2026-12-06 | Shared operator programs. |
| [renovate-config](https://github.com/podverse/renovate-config) | 2026-12-06 | Renovate config in use. |
| [partytime](https://github.com/podverse/partytime) | 2026-12-02 | RSS parser the monorepo uses. |
| [k.podcastdj.com](https://github.com/podverse/k.podcastdj.com) | 2026-12-02 | GitOps. |
| [pv-nixos-flake](https://github.com/podverse/pv-nixos-flake) | 2026-11-14 | Host config, still pushed. |
| [metaboost-registry](https://github.com/podverse/metaboost-registry) | 2026-04-17 | Registry repo, still checked out locally. |
| [boilerplate](https://github.com/podverse/boilerplate) | 2026-05-25 | Earlier value-payment service. Last commit is May 2026, and a monorepo doc still links to its k8s render notes. |
| [boilerplate-ansible](https://github.com/podverse/boilerplate-ansible) | 2026-03-19 | Infra for boilerplate. Initial commit. Keep it with boilerplate. |
| [boostbox](https://github.com/podverse/boostbox) | 2026-02-20 | Fork of noblepayne/boostbox with 0 commits ahead. Last sync is February 2026, so it is a mirror with a short idle time. |
| [podverse-feed-examples](https://github.com/podverse/podverse-feed-examples) | 2025-11-13 | Sample Podcasting 2.0 feeds. Last addition is November 2025. |

## Already archived

Left as they are. Included so a later pass does not reopen them. The last 21 rows were archived
on 2026-12-06.

| Repo | Last push before archive |
| --- | --- |
| [podcast-db](https://github.com/podverse/podcast-db) | 2019-03-11 |
| [podverse-ios](https://github.com/podverse/podverse-ios) | 2018-08-20 |
| [node-rss](https://github.com/podverse/node-rss) | 2017-04-12 |
| [node-podcast](https://github.com/podverse/node-podcast) | 2017-04-12 |
| [StreamingKit](https://github.com/podverse/StreamingKit) | 2018-04-15 |
| [podverse-web-react](https://github.com/podverse/podverse-web-react) | 2018-05-16 |
| [podverse-ui](https://github.com/podverse/podverse-ui) | 2022-02-10 |
| [podverse-admin-old](https://github.com/podverse/podverse-admin-old) | 2021-09-22 |
| [podverse-admin](https://github.com/podverse/podverse-admin) | 2025-07-23 |
| [podverse-internal](https://github.com/podverse/podverse-internal) | archived |
| [llm-guidance](https://github.com/podverse/llm-guidance) | moved into org-shared |
| [podverse-mcp](https://github.com/podverse/podverse-mcp) | 2026-11-24 |
| [org-dev-env](https://github.com/podverse/org-dev-env) | moved into org-shared `dev-env/` |
| [sandbox](https://github.com/podverse/sandbox) | 2020-10-21 |
| [podverse-blog](https://github.com/podverse/podverse-blog) | 2021-05-16 |
| [v4v-wallet-browser-extension](https://github.com/podverse/v4v-wallet-browser-extension) | 2022-01-03 |
| [info](https://github.com/podverse/info) | 2023-07-26 |
| [user-agents](https://github.com/podverse/user-agents) | 2020-08-31 |
| [docs-api](https://github.com/podverse/docs-api) | 2020-09-14 |
| [database](https://github.com/podverse/database) | 2022-05-23 |
| [podcast-namespace](https://github.com/podverse/podcast-namespace) | 2022-06-24 |
| [react-native-video-test](https://github.com/podverse/react-native-video-test) | 2022-04-05 |
| [converse.js](https://github.com/podverse/converse.js) | 2022-04-08 |
| [community-plugins](https://github.com/podverse/community-plugins) | 2022-04-08 |
| [react-native-carplay](https://github.com/podverse/react-native-carplay) | 2022-11-02 |
| [web-ui](https://github.com/podverse/web-ui) | 2023-01-02 |
| [v4v-info.github.io](https://github.com/podverse/v4v-info.github.io) | 2023-01-16 |
| [SwiftAudioEx](https://github.com/podverse/SwiftAudioEx) | 2023-03-13 |
| [transcriptator](https://github.com/podverse/transcriptator) | 2023-03-17 |
| [KotlinAudio](https://github.com/podverse/KotlinAudio) | 2023-03-19 |
| [mastodon](https://github.com/podverse/mastodon) | 2023-03-20 |
| [react-native-track-player](https://github.com/podverse/react-native-track-player) | 2023-04-16 |
| [podverse-serverless](https://github.com/podverse/podverse-serverless) | 2023-12-17 |
| [snikket-server](https://github.com/podverse/snikket-server) | 2022-04-05 |
