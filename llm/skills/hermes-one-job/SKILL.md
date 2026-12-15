---
name: hermes-one-job
description: Use when creating or editing a Hermes agent job. One profile and one Element room per job, and the copied runner files stay at that version.
---

# One job per room

Each job gets its own Hermes profile, its own Element room, and its own directory
on the computer that runs it. The triage job only triages alerts. The alpha
listener job only runs the simulated listeners. Do not add one job's work to
another profile.

The room is a Matrix room in Element. The space names the app. The room title is
the job. A profile name stays prefixed with the app, because a profile is not
inside a space.

When the reply tells the operator to add a job, give the room title and the
profile name.

## Scripts stay at the copied version

The runner files on that computer are the version that runs. A schedule does not
download or replace them from GitHub.

When a reviewed change to those files is on the branch the job was set up from,
the operator replaces those files and leaves the state file in place. That
replace is not part of the schedule. A local edit, such as a paused account, is
replaced only when the operator intends that.
