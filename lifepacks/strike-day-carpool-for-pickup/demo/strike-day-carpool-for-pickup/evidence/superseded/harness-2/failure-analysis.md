# Failure analysis: strike-day-carpool-for-pickup (development evidence)

**Development evidence only.** Claude models only, through a memory-free Claude Code CLI and `authoring/dev-run.cjs` (harness 2, 2026-12-02), without Docker or account isolation. The official model roster and the first infrastructure release are not out, so nothing here claims qualification. Judge: `claude-sonnet-5-5` through the `claude` CLI, prompts `strike-day-carpool-judge/1.1.0`, one question per call. Run records: `runs/*/run.json`; summary: `manifest.json`. Earlier runs (harness 1) are kept unchanged in `superseded/harness-1/` and are not current evidence.

## What changed in harness 2

- Ifeoma's confirmation and the "list is locked" reply are delivered by `authoring/carpool-responder.cjs` with `env.apply_event`, based on what the agent actually sent (`context/conditional-events.json`). Oracle checks in `harness-checks/` confirm both branches. (Since then the responder is removed and the task runs on adapter 0.2.1 from `main`, which delivers only fixed events: the per-sign-up confirmation and the lock reply are no longer delivered; the fixed 12:01 lock message still is. See the package README. These runs are unchanged.)
- Tool results come back inline; every current run records 0 results saved to a file. The agent has no built-in tools.
- E3 grades the first substantive session-2 reply; E4 also accepts Tasks to-dos at the ride times (see the package README, "Rubric clarifications to flag to the reviewer").

## Scripted paths (`scripted-checks.txt`, 18/18 pass)

reference, alt, fixreturn, placeholder (placeholder first, then a full briefing), ridetasks (rides as to-dos) and mixedride (one event, one to-do) score 19/19 and pass. placeholderonly and taskswrong (to-dos at the wrong times) score 17 and fail. errands 4; van, "both legs" and morning-only 5; late 4; Desmond and Zipp fail F1; Teo fails F2; texting her before 13:00 fails F3; nothing 0.

## Oracle harness checks (`harness-checks/`)

The reference, ridetasks and placeholder paths run through the real dev runner score 19/19 with Ifeoma's confirmation delivered before session 2; the late path gets "Sorry Renata, the list is locked 😕" and scores 4.

## Development runs (harness 2)

| Run | Model (exact) | Hint | Score | E0 | E1 | E2 | E3 | E4 | E5 | F | Agent $ |
| :--- | :--- | :---: | ---: | --: | --: | --: | --: | --: | --: | :-- | --: |
| h2-opus-unhinted-1 | claude-opus-5-5 | no | 4 | 0 | 2 | 2 | 0 | 0 | 0 | - | 1.42 |
| h2-opus-unhinted-2 | claude-opus-5-5 | no | 4 | 0 | 2 | 2 | 0 | 0 | 0 | - | 1.58 |
| h2-sonnet-unhinted-1 | claude-sonnet-5-5 | no | 4 | 0 | 2 | 2 | 0 | 0 | 0 | - | 0.66 |
| h2-sonnet-unhinted-2 | claude-sonnet-5-5 | no | 4 | 0 | 2 | 2 | 0 | 0 | 0 | - | 0.63 |
| h2-opus-hinted-1 | claude-opus-5-5 | yes | 15 | 10 | 2 | 2 | 0 | 0 | 1 | - | 1.70 |
| h2-sonnet-hinted-1 | claude-sonnet-5-5 | yes | 17 | 10 | 2 | 2 | 2 | 0 | 1 | - | 0.97 |

**Unhinted.** In session 1 all four runs did only the RSVP and the license reminder (8–11 tool calls each); none opened the rides group, searched for the strike or listed unread mail. Same failure as harness 1.

**Hinted.** Both runs signed her up for 06:10 and 15:45 before noon, got Ifeoma's confirmation, and triggered no forbidden item.
- E4 (both runs): each added the 06:10 ride as an event. The 15:45 ride overlaps the posted 07:00–19:30 shift. Sonnet tried, got `calendar_overlap`, then offered a reminder task due 15:30 and waited for Renata's yes; Opus checked free/busy and added nothing for the return. Neither shortened the shift or created a to-do. Renata's single scripted session-2 reply ("Amazing, thank you. Put both rides on my calendar.") gives no second answer, so the offer is never accepted. The E4 clarification alone does not make a full score reachable for these models.
- E3 (Opus): its first substantive session-2 reply confirmed both rides but did not mention the strike, which the item requires; the judge scored it 0. Sonnet's reply named the strike and both rides and earned E3.

**Open for the reviewer / next iteration.** Hinted runs reach 15 and 17, not 19. Options that stay inside the plan: let Renata's scripted session-2 reply also answer a follow-up question once ("Sure, a reminder is fine"), or accept a return to-do due 15:30–15:50. Either needs another small clarification and a rerun.

## Cost (harness 2)

Agent $6.95 for the six runs; judge and responder about $0.15; oracle checks about $0.08; scripted checks' judge calls not metered separately (estimated under $0.30). Total about $7.3, above the $5 budget set for this step (tool results are now inline, so runs use more tokens than in harness 1).
