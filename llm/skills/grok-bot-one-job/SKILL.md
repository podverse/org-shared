---
name: grok-bot-one-job
description: Use when creating or editing a Grok bot routine. One bot per job, and the files in /workspace stay at the copied version.
---

# One bot per job

Each job gets its own bot, its own routine, and its own directory under `/workspace`. The
triage bot only triages alerts. The alpha sim bot only runs the simulated listeners. Do not
add one job's routine to another bot.

When the reply tells the operator to create a bot, give the name. The name is
`<Product> <env> <job>`, matching `Podverse alpha triage` and `Podverse alpha sim`. The
product's default bot stays named `Grok Bot`.

Grok Bot runs every bot on one Cursor account on one cloud computer. Keep each job's files
and secrets in that job's directory. Do not tell a bot to read another job's directory. A
production job that must be isolated runs under a separate Cursor account, or on Cursor
Automations.

## Scripts stay at the copied version

The files in `/workspace` are the version that runs. A routine does not download or replace
them from GitHub, raw file URLs, or `develop`.

When a reviewed change to those files is on the branch the bot was set up from, the operator
sends one prompt to replace those files and leave the state file in place. That prompt is not
part of the schedule. A local edit on the bot, such as a paused account, is replaced only when
the operator intends that.
