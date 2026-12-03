# Superseded: harness 2 (2026-12-02 and 2026-12-03)

These development runs (`runs/h2-*`), the real-judge check (`adapter-check-real-judge/`), `scripted-checks.txt`, `failure-analysis.md` and `manifest.json` are kept unchanged for the record. They are not current evidence.

What changed after them:
- The runs were made with the earlier custom responder, so the agent saw Ifeoma's per-sign-up confirmation. The task now runs on adapter 0.2.1 from `main` with fixed events only; there is no confirmation.
- Renata had one scripted session-2 answer. When the calendar refused the 15:45 ride (it overlaps the posted 07:00-19:30 shift), agents asked her what to do and got no answer, so E4 was out of reach. She now answers that follow-up once (`s2-shift-ends-1530` in `context/user/script.json`).
- The dev runner had no budget or turn limit and used the default effort. Harness 3 fixes one limit for every run: effort `high`, 80 turns and $2.50 per session.
