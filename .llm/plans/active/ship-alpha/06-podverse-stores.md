# 06: Podverse Next iOS and Android

Read `00-INDEX.md` first. Start only after plan 01 is on `origin/develop`.
This can run beside plan 04. The binary is the local `develop` commit, not the
cluster tag.

Do not run `make mobile_eas_*` in the agent shell. Each command prompts, and a
second line in the same paste is read as the answer. A blank line is no, which
cancels the build. One command per fence. Wait until that command exits before
the next fence.

## What is shipping

EAS profile `beta` (preview env). Bundle id `com.podverse.app.next`. Not
`PROFILE=production`. Not EAS Update. Do not install `expo-updates`. Do not log
in to Apple if the script says it is using remote credentials. Do not generate
a new certificate, profile, or keystore.

`@podverse/org-tokens` is an npm dependency (`^0.1.0`), not a `file:` package.
Do not add it to `MOBILE_PACKAGES` in `scripts/mobile/eas-build-pre-install.sh`.

## Before the first build

Primary checkout on `develop`, pulled, and `git status --porcelain` empty.
` M org-shared` counts. When the submodule folder is behind the recorded
commit and has no local edits:

```bash
git submodule update --init --recursive
```

When the two SHAs differ and the submodule has its own edits, stop and follow
**Dirty org-shared** in **abcdeploysteps**. Do not stash the Podverse root for
that path.

`release-notes/mobile/5.6.0.md` must be the notes from plan 01, committed on
HEAD. If `release-notes/mobile/5.6.0.android.md` still exists, Play uses that
file instead. It must describe this cut.

## Builds

**Mobile** tab, from the Podverse repo root. iOS first only because the two
builds must not share one paste. A second **Mobile** tab may start Android
once the iOS command is already running:

```bash
make mobile_eas_ios_build
```

```bash
make mobile_eas_android_build
```

Answers that stay the same are in **mobile-store-builds-on-demand**. The ones
this cut needs:

| Prompt | Answer |
| --- | --- |
| Start an EAS cloud build? | `y` |
| iOS encryption exemption, if asked | `Y` |
| Install expo-updates? | `n` |
| Log in to Apple? | `n` when remote credentials are already in use |
| New certificate, profile, or keystore | No |

## Submit

Submit a platform only after that platform's build succeeded. Submit takes the
newest finished build, which may be an older binary if this build failed.

**Mobile** tab:

```bash
make mobile_eas_ios_submit
```

Type the build number the script prints.

Second **Mobile** tab. This leaves a Play draft. Do not set `ROLLOUT=1` unless
the operator says to roll it out in this conversation.

```bash
make mobile_eas_android_submit
```

Answer `y` to the draft prompt only when the `Build:` line is the build just
made.

## Done when

TestFlight has the new iOS build and Play has the new Android draft. The reply
names both build ids and the `develop` SHA they were built from.
