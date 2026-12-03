# Superseded: adapter 0.2.2 check (2026-12-03)

`check.txt` is the `local-run.cjs --check` output (real judge through the `claude` CLI) on adapter 0.2.2 from PR #322, when Ifeoma's confirmation was an `event_script`. It is kept unchanged for the record and is not current evidence.

What changed after it: the task no longer depends on #322. The event script is removed, there is no per-sign-up confirmation, and the manifest pins adapter 0.2.1 from `main`. The current check is `runs/adapter-check-real-judge/check.txt`.
