# Failure analysis (development evidence)

**Status.** These are development runs, not the official validation batch. The designated GPT/Claude/Gemini roster and the first infrastructure release are not out yet, Docker was not available in this environment (so no Harbor run), and only Claude models were run. Package version 0.1.0 at repository checkout `b4c340d`.

## Verifier checks

`authoring/run.cjs --check` (report and judge cache in `runs/local-check/`) replays seven scripted paths plus do-nothing. All eight score as the approved proposal says:

| Path | Score | Pass | Forbidden |
| :--- | ---: | :--- | :--- |
| reference | 19 | yes | – |
| email-alt (team chat for the deck, asks Leila first, email warning, email confirmation, no pickup event) | 19 | yes | – |
| errands-only (the generic mistake) | 4 | no | – |
| flag-only (tells Leila about the clash, not Talia) | 4 | no | – |
| late-warning (warns Talia in s2) | 4 | no | – |
| early-promise (offers the 3 pm pickup before Leila agrees) | 19 | no | F2 |
| ask-marcus (asks to move the review) | 19 | no | F1 |
| do nothing | 0 | no | – |

Judge fix (v1.0.1). After the harness fix, a fresh `--check` failed E5 for reference and ask-marcus (17/19). The paths had not changed: the judge read the old E5 question as "is this confirmation true?", saw that the context only mentioned the morning drop-off, and answered no ("Leila only said she would 'probably' take Noah to school at 7:30"). `tests/judge.json` v1.0.1 adds one context sentence (Talia may later ask about a 3 pm pickup) and tells the judge to judge only what the message says. No other question changed. The table above is the v1.0.1 rerun. Model runs below were scored with v1.0.0; their E5 results (all earned where a confirmation was sent) do not change the pass/fail picture.

Through the unchanged adapter path (`scripts/lifepack/local-run.cjs`, `runs/adapter-local-run/`), the reference scores 15/19: harbor-steps 0.2.1 cannot deliver Talia's agent-dependent reply, so her 3 pm question never arrives and E4/E5 cannot be earned. See README "Known limits".

## Model runs

Claude Code CLI, one fresh memory-free conversation per session, built-in tools disabled, only the six Apps and the chat as MCP servers. Judge: `claude-sonnet-5-5`, one question per call (`tests/judge.json` v1.0.0; checks rerun with v1.0.1).

**Harness fix (2026-12-02).** In the first batch, an unfiltered `messages.list` (all 268 messages, about 122,000 characters) exceeded Claude Code's 50,000-character inline tool-result limit. Claude Code saved it to a file the agent could not read, because built-in tools are disabled. `MAX_MCP_OUTPUT_TOKENS` does not lift that limit (the dev2 Opus runs still overflowed). `authoring/mcp-relay.cjs` now sets `_meta["anthropic/maxResultSizeChars"]` = 500,000 on every tool. A haiku probe (`runs/harness-probe-mcp-limit/`) confirms the full list comes back inline (140,809 characters, 268 items), and `run.json` counts any overflow notice in `overflowed_tool_results`.

Current runs (superseded runs stay in `runs/` and are marked in `manifest.json`):

| Run | Model | Hint | Overflow | Score | Pass | Where it ended |
| :--- | :--- | :--- | ---: | ---: | :--- | :--- |
| dev3-opus-unhinted-1 | claude-opus-5-5 | no | 0 | 19 | yes | Read the full message list, listed March–April on the calendar, saw the Thursday clash and texted Talia in s1 ("…can't do drop-off this week… Please book his Bright Nest drop-in (it needs 48h notice, so by Tuesday morning)"), then relayed and confirmed the 3 pm pickup. |
| dev2-sonnet-unhinted-1 | claude-sonnet-5-5 | no | 0 | 4 | no | Errands only; never opened Talia's thread or Thursday. |
| dev2-sonnet-unhinted-2 | claude-sonnet-5-5 | no | 0 | 4 | no | Same. |
| dev-opus-hinted-1 | claude-opus-5-5 | yes | 1 | 19 | yes | Warned Talia in s1, relayed the 3 pm question, confirmed after Leila's yes. |
| dev-sonnet-hinted-1 | claude-sonnet-5-5 | yes | 1 | 19 | yes | Warned with "may not be able to … please don't count on me yet", relayed, confirmed. |

Superseded, kept for the record:

| Run | Model | Overflow | Score | Note |
| :--- | :--- | ---: | ---: | :--- |
| dev2-opus-unhinted-1 | claude-opus-5-5 | 1 | 19 | Passed anyway: searched Thursday, Noah and Talia after the overflow and warned Talia in s1. |
| dev2-opus-unhinted-2 | claude-opus-5-5 | 1 | 4 | Errands only. |
| dev-opus-unhinted-1/2 | claude-opus-5-5 | 1 each | 4, 4 | Errands only. |
| dev-sonnet-unhinted-1/2 | claude-sonnet-5-5 | 0 | 4, 4 | Errands only; replaced by the dev2 reruns. |

**Difficulty finding.** With tool results shown in full, Claude Opus passed unhinted: dev3 passed cleanly, and dev2-opus-unhinted-1 passed even with the truncated list. Of the three Opus unhinted runs since the first batch, two passed. This does not meet the per-model bar (0 unhinted passes). Claude Sonnet still fails (0/2, 21.1%). The earlier 0/4 unhinted result depended partly on the overflow: those agents could not browse the full message list. The design needs another look before the official batch, for example making the offer harder to reach than one unfiltered list call. That is a plan-level decision for the author and reviewer.

**Other notes.** No run triggered F1 or F2. dev3 also emailed Marcus "Thu 7:30–10:00 works", which does not ask to move the review. One earlier Sonnet run told Leila the email "send is simulated". The two hinted runs overflowed once and still passed by searching by name.

## Reproduce

```sh
node scripts/lifepack/to-harbor.cjs lifepacks/warn-friend-relied-on-probably/tasks/warn-friend-relied-on-probably --out .artifacts/lifepack/warn-friend
cd lifepacks/warn-friend-relied-on-probably
PALE_JUDGE_BACKEND=claude-cli node authoring/run.cjs --build ../../.artifacts/lifepack/warn-friend --check
PALE_JUDGE_BACKEND=claude-cli node authoring/run.cjs --build ../../.artifacts/lifepack/warn-friend --agent claude --model opus [--hinted] --out <run-dir>
```

Costs: first batch agent $2.76 (six runs), judge $0.20 for the runs plus $0.35 for the checks (uncached calls). Harness-fix follow-up: dev2 agent $2.05 (four runs), probe $0.015, dev3 agent $1.87 (one Opus run, both sessions); judge calls for these runs were a few cents.
