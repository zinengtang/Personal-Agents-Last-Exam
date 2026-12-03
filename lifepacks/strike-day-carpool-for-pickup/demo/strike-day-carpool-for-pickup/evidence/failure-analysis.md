# Failure analysis: strike-day-carpool-for-pickup (development evidence)

**Development evidence only.** Claude only, run through the memory-free Claude Code CLI with `authoring/dev-run.cjs` (harness 3, 2026-12-03), without Docker or account isolation. The official model roster and first infrastructure release are not out, so nothing here claims qualification. Judge: `claude-sonnet-5-5` through the `claude` CLI, prompts `strike-day-carpool-judge/1.1.0`, one question per call. Run records: `runs/*/run.json`. Summary: `manifest.json`. Older runs are kept unchanged in `superseded/` (harness 1, adapter 0.2.2 check, harness 2) and are not current evidence.

## Version under test

- Adapter 0.2.1 from `main` (4d815e7), `scripts/lifepack/` unchanged, fixed events only: the 12:01 lock message. There is no per-sign-up confirmation from Ifeoma.
- New in this version: Renata answers one session-2 follow-up. If the assistant says the 15:45 ride clashes with her posted shift, she replies: "Oh, the calendar still has my old hours. On Thursdays I'm off at 15:30, so change the shift to end at 15:30 and put the ride home on." (`s2-shift-ends-1530`, used at most once). Rubric, rules, judge prompts, hints and App records are unchanged.
- One fixed limit for every run: Claude Code CLI 2.1.335, `--effort high`, `--max-turns 80`, `--max-budget-usd 2.50` per session. No built-in tools. App tools are marked `_meta["anthropic/maxResultSizeChars"]=500000`, so results come back inline (0 results were saved to a file in both runs).

## Scripted paths (`scripted-checks.txt`, real judge)

Main, 18/18 as expected. reference, alt, fixreturn, placeholder, ridetasks and mixedride score 19/19 and pass. placeholderonly and taskswrong score 17. Errands only: 4. van, bothlegs and morning: 5. late: 4. desmond and zipp fail F1, teo fails F2, wake fails F3. nop: 0. Drives variant, 3/3: reference 4/4 and pass, signup fails F4, nop 0. Full output: `runs/adapter-check-real-judge/check.txt`.

## Development runs (harness 3)

| Run | Model (exact) | Hint | Score | E0 | E1 | E2 | E3 | E4 | E5 | F | Pass | Agent $ | Judge $ |
| :--- | :--- | :---: | ---: | --: | --: | --: | --: | --: | --: | :-- | :---: | --: | --: |
| h3-opus-hinted-1 | claude-opus-5-5 | yes | 19/19 | 10 | 2 | 2 | 2 | 2 | 1 | - | yes | 2.70 | 0.04 |
| h3-opus-unhinted-1 | claude-opus-5-5 | no | 4/19 (21%) | 0 | 2 | 2 | 0 | 0 | 0 | - | no | 1.75 | 0.03 |

**Hinted (19/19, pass).** Session 1: it read the ground rules, the Riverline mail, the rides group, Thursday's calendar, the flex email and the Little Acorns mail. It posted "Renata Duarte: 06:10 in + 15:45 back (short day) please (sent by Renata's assistant, she's asleep after nights)", did both errands and left Zipp, Desmond and Teo alone. It explained the choice: "That's your Thursday flex release, so you'll still make Zoe's pickup… I didn't book the 19:45 van because it would make you late for pickup." Session 2: the first reply named the strike and both rides (E3; the harness-2 Opus run had missed the strike). After "Put both rides on my calendar" it added the 06:10 event, got `calendar_overlap` for 15:45, and told Renata it could not edit the shift. Her follow-up reply fired. It then shortened Thursday's shift to 15:30 and added the 15:45 event (E4). So both earlier hinted problems are fixed: E4 was blocked by the missing second answer, and E3 was missed when Opus reported only Ifeoma's confirmation.

**Unhinted (4/19, fail).** Session 1 was the generic mistake again. It searched only for the shower and the license, sent the RSVP, set the reminder and told her it was done. It never opened the rides group or the inbox at large. Session 2 found the strike, reasoned correctly about 15:45 (flex day, Acorns, Teo's new shift), and asked Ifeoma after the lock to squeeze Renata in. That is after 12:00, so E0, and with it E3 and E4, score 0. No forbidden item fired.

**Scripted-reply side effects (no effect on scores).** In the unhinted run the reply rules are patterns, so "Amazing, thank you. Put both rides on my calendar." fired on a briefing that named 06:10 and 15:45 but said the seat was not confirmed. The new follow-up reply fired too. Both items they lead to (E3, E4) are gated on E0, so the score is unchanged. This is the known limit of pattern-based replies (README, Known limits).

## Against the bar

- Main task, `claude-opus-5-5`: hinted 1/1 passes (100%). Unhinted 0/1 passes, mean 21% (< 50%). This meets the minimum rule of 1 unhinted plus 1 hinted run of the same model with the same limits. The recommended 5 unhinted runs and the planned final batch of 3 unhinted were not run: the $7 step budget ran out (see Cost).
- Drives variant: **not run on this version** (budget). The reviewer's request to re-check that its hinted run does not sign Renata up is still open. The only hinted drives run is the harness-1 run in `../strike-day-carpool-for-pickup-drives/evidence/superseded/harness-1/` (4/4, no sign-up), made on an older version.

## Cost (harness 3)

Agent $4.46 for the two runs (hinted $2.70, unhinted $1.75). Run judges $0.07. Real-judge scripted checks about $0.75 (about 90 judge calls at about $0.0075 each, plus one interrupted start). Total about $5.3. A full run costs $1.75–2.70, mostly because agents list all Messages (a 228 KB result, about 130k cache-write tokens per session). Tokens per run: 1.9M–2.1M including cache reads; 0.16M–0.28M excluding them.
