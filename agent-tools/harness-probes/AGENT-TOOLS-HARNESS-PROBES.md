# Harness probes

Canary files in a throwaway git repo, then one question to Cursor and one to OpenCode: which
of those strings are already in context? The answers are the evidence for the guidance layout.
Plan 14 can rerun this after the layout changes.

The scratch repo is created under the system temp directory, with its own `git init`, so a
harness that walks to the project root does not pick up the org-shared checkout around
`.artifacts/`. Cursor is asked with project settings only (`settingSources: ['project']`), so
user rules are not part of the result. OpenCode still loads its global config. The command is
`opencode run --standalone`, the same one `agent-bench` measures. OpenCode `run` uses the `PWD`
environment variable when it is set, and ignores the process working directory. The probe
sets `PWD` to the scratch repo. OpenCode runs one at a time. One run leaves standalone off
so it uses the shared server the terminal UI uses. The server log records the directory that
standalone process booted.

A hit is the model copying a token that was planted in that fixture. A run that calls a tool
on a no-tool prompt is not evidence of always-on context.

From the org-shared root, in the Nix shell:

```bash
node agent-tools/harness-probes/probe.mjs --self-test
node --test agent-tools/harness-probes/test/probe.test.mjs
node agent-tools/harness-probes/probe.mjs
```

`--only cursor-root,opencode-root` runs a subset. `--keep` leaves the scratch repos in the temp
directory. Reports go to `.artifacts/agent-efficiency/probes/<timestamp>/`, which is gitignored.
The live run spends model tokens. The self-test does not.
