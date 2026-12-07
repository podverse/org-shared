# Ship alpha: copy-paste prompts

Paste one prompt into a new agent window. 01, 02, and 03 can run at the same
time. 04 and 06 wait until 01 is on `develop`. 05 waits until 02 is on
`develop`.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read and execute .llm/plans/active/ship-alpha/01-podverse-release-notes.md from the org-shared checkout.

Follow that file and 00-INDEX.md in the same directory. Do not deploy and do not start a store build.
```

```text
Read and execute .llm/plans/active/ship-alpha/02-metaboost-release-notes.md from the org-shared checkout.

Follow that file and 00-INDEX.md in the same directory. Do not deploy.
```

03 is done. The file is `.llm/plans/completed/ship-alpha/03-pr-labeler.md`.

```text
Read and execute .llm/plans/active/ship-alpha/03-pr-labeler.md from the org-shared checkout.

Follow that file and 00-INDEX.md in the same directory. This does not gate the deploy.
```

```text
Read and execute .llm/plans/active/ship-alpha/04-podverse-alpha.md from the org-shared checkout.

Follow that file and 00-INDEX.md in the same directory. Plan 01 must already be on origin/develop. Do not build or submit the mobile app.
```

```text
Read and execute .llm/plans/active/ship-alpha/05-metaboost-alpha.md from the org-shared checkout.

Follow that file and 00-INDEX.md in the same directory. Plan 02 must already be on origin/develop.
```

```text
Read and execute .llm/plans/active/ship-alpha/06-podverse-stores.md from the org-shared checkout.

Follow that file and 00-INDEX.md in the same directory. Plan 01 must already be on origin/develop. Do not run the EAS commands yourself.
```
