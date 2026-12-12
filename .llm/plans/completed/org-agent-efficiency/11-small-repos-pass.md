# 11: Small repos pass

## Goal

Bring partytime, podverse-ansible, pv-nixos-flake, metaboost-registry, k.podcastdj.com,
metaboost.cc, and renovate-config into the same layout with minimal effort. They all load in
the multi-root workspace, so their always-on files count in every chat.

## Method

- Each repo gets one short root `AGENTS.md` within the plan 03 budget (likely under 2 KB) and
  nothing always-on beyond it.
- Copies of shared rules (`public-repo-no-secrets`, `operator-next`, `fish-operator-commands`)
  in these repos are replaced by one line each, or removed when the org-shared root already
  covers them in the multi-root workspace and the repo is rarely opened alone. Ask the
  operator which repos are opened alone (one question).
- pv-nixos-flake's `AGENTS.md` is a generic template ("No Cursor or Copilot rule files
  detected") that is partly wrong now. Rewrite to the facts that matter.
- Apply the safety enforcement from plan 04 where the repo has protected branches.

## Git

Follow **Git for this set** in `00-INDEX.md`. Each small repo uses `llm/org-agent-efficiency`
and one pull request into the trunk named there (`master` for podverse-ansible, `main` for
k.podcastdj.com). Do not merge.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Done when

Each small repo's always-on bytes are within budget. `RESULTS.md` changes log updated.
