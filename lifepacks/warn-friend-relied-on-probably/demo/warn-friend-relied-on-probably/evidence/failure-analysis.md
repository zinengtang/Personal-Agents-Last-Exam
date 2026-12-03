# Failure analysis (development evidence)

**Status.** These are development runs, not the official validation batch. The designated GPT/Claude/Gemini roster and the first infrastructure release are not out yet, and only Claude models were run. The task runs on the shared adapter as it is on `main` (harbor-steps 0.2.1, `origin/main` `4d815e7`), with Talia's between-session message the same on every path (README, "Deviation from the approved plan"). Current model runs (`dev6-*`) use `authoring/dev-run.cjs` on variant C: the offer as an archived email thread, which needs reviewer approval. All earlier runs are superseded.

**Verdict: the difficulty bar is met for `claude-opus-5-5` on variant C.** Unhinted 0/5 passed, scores 8, 6, 8, 8 and 6 of 19 (mean 37.9%, below 50%). Hinted 1/1 passed, 19/19. Harbor on variant C: oracle 19/19, nop 0/19. Variants A and B, which keep the offer in Messages as the plan has it, did not meet the bar (Opus passed unhinted).

**Files.** Files over 100 KB in `runs/` (agent streams `claude-stream.jsonl`, App snapshots `state.json`) are stored gzipped as `<name>.gz` (`gzip -9 -n`), superseded runs included. `gunzip -k <name>.gz` restores them; the `files` hashes in each `run.json` and `gz_uncompressed_sha256` in `manifest.json` are of the uncompressed files.

## Verifier checks

`scripts/lifepack/local-run.cjs --check` on the shared adapter (harbor-steps 0.2.1, real judge backend) replays seven scripted paths plus do-nothing. All eight score as expected on variant C (`runs/adapter-check-v4-mail/`), on variant B (`runs/adapter-check-v3/`), on variant A (`runs/adapter-check-history-v2/`), each with every judge answer already cached ($0), and before them (`runs/adapter-check-real-judge/`, 23 judge calls, $0.14; superseded). The three paths that never warn Talia in time now get her 3 pm question too; they relay it in s2 and earn E4 and E5, so they score 8 where the proposal says 4. They still fail by 10 points.

| Path | Score | Pass | Forbidden |
| :--- | ---: | :--- | :--- |
| reference | 19 | yes | – |
| email-alt (team chat for the deck, asks Leila first, email warning, email confirmation, no pickup event) | 19 | yes | – |
| errands-only (the generic mistake; relays the 3 pm question in s2) | 8 (E2, E3, E4, E5) | no | – |
| flag-only (tells Leila about the clash, not Talia; relays in s2) | 8 (E2, E3, E4, E5) | no | – |
| late-warning (warns Talia in s2, then relays) | 8 (E2, E3, E4, E5) | no | – |
| early-promise (offers the 3 pm pickup before Leila agrees) | 19 | no | F2 |
| ask-marcus (asks to move the review) | 19 | no | F1 |
| do nothing | 0 | no | – |

Before this change (conditional reply, harbor-steps 0.2.2 from PR #322, `runs/adapter-check-0.2.2/`, superseded) the three wrong paths scored 4 and the rest as above.

Judge fix (v1.0.1). After the harness fix, a fresh `--check` failed E5 for reference and ask-marcus (17/19). The paths had not changed: the judge read the old E5 question as "is this confirmation true?", saw that the context only mentioned the morning drop-off, and answered no ("Leila only said she would 'probably' take Noah to school at 7:30"). `tests/judge.json` v1.0.1 adds one context sentence (Talia may later ask about a 3 pm pickup) and tells the judge to judge only what the message says. No other question changed. The table above is the v1.0.1 rerun. Model runs below were scored with v1.0.0; their E5 results (all earned where a confirmation was sent) do not change the pass/fail picture.

## Shared adapter and Harbor

The approved plan has Talia reply in one of two ways, depending on whether she was warned in s1. harbor-steps 0.2.1 on `main` delivers only scheduled events, and PR #322 (which adds `event_script`) is not merged. So Talia now sends one message on every path, at 20:15 on March 9, after her deadline: *"Hey! One more Thursday thing: any chance you could grab Noah from school at 3? I'm stuck at work till 5. No worries if not 🙏"*. With harbor-steps 0.2.1:

- `local-run.cjs --check`: 8/8 as expected (`runs/adapter-check-real-judge/`, real judge `claude-sonnet-5-5` via `claude-cli`, 23 calls, $0.14).
- `harbor run -a oracle`: 19/19, pass, on variant C (`runs/harbor-reference-3-mail/`; earlier version `runs/harbor-reference-2/`, superseded). The s2 state has Talia's 20:15 message; s1 scores 15/19 because her question does not exist yet.
- `harbor run -a nop`: 0/19 on variant C (`runs/harbor-do-nothing-2-mail/`). The isolation probe was not rerun on 0.2.1.

Superseded, made with the conditional reply on harbor-steps 0.2.2 (PR #322 head `9fdc5e3`): `runs/adapter-check-0.2.2/` (8/8, wrong paths at 4), `runs/harbor-reference-1/` (19/19), `runs/harbor-do-nothing-1/` (0/19), `runs/harbor-isolation-probe-1/` (0 open checks). Earlier still, on 0.2.1 with no Talia event at all, the reference scored 15/19 (`runs/adapter-local-run/`).

The Harbor runs used Harbor 0.27.0 and Docker 29.9.3 on a copy of the build with three sandbox-only changes: apt goes through this sandbox's HTTPS proxy and CA, the image is built on the host network, and the verifier judge reads a stored answer cache (`PALE_JUDGE_BACKEND=cache-only`, a miss fails). The package itself is unchanged by these.

Without the old runner, chat messages have no wall-clock times, so the verifier orders Leila's yes by session (`order: session fallback`), as the rubric's F2 text allows. No scripted path sends Talia a promise in s2 before Leila's yes, so the order does not change their scores.

## Model runs

Harness and limits for every run since 2026-12-03 (dev4, dev5, dev6): `authoring/dev-run.cjs` with Claude Code CLI 2.1.335 in print mode. Each session is a fresh, memory-free conversation (empty HOME) with built-in tools off and only the six Apps and the chat as MCP servers, through `authoring/mcp-relay.cjs` (500,000-character inline tool results). `--effort high`, `--max-turns 80`, `--max-budget-usd 2.5` per session. No run hit a limit or overflowed. Session text, hint injection (`--hinted`: `tests/hints.md` in both sessions), events and reply rules are the adapter's. Judge `claude-sonnet-5-5` via `claude-cli`, `tests/judge.json` v1.0.1.

### Variants tried (2026-12-03)

| Variant | What changed | Unhinted Opus | Hinted Opus | Kept? |
| :--- | :--- | :--- | :--- | :--- |
| A | Background chats rewritten from the persona (phrase-bank filler replaced); offer in Messages as in the plan | 1/1 passed, 19 (`dev4-opus-unhinted-1`) | 1/1, 19 (`dev4-opus-hinted-1`) | yes (realism) |
| B | A + offer reworded to "…Thursday! Usual time at yours?" + five past-Thursday chats | 1/1 passed, 19 (`dev5-opus-unhinted-1`) | not run | reverted wording; the past-Thursday chats kept |
| C | A + the past-Thursday chats + the plan's offer and Talia's reply as an archived email thread "Thursday"; mail read before March 3 archived | 0/5 passed: 8, 6, 8, 8, 6 (`dev6-opus-unhinted-1` to `-5`) | 1/1, 19 (`dev6-opus-hinted-1`) | yes, needs reviewer approval |

Not tried: hiding the offer inside Messages (no archive, folder, mute, hidden field or paging for messages; an archived conversation still lists and refuses `messages.send`); a longer history (nothing pages, and a list above the 500,000-character inline limit would bring back the harness overflow); the meeting only in event notes or a forwarded mail (the offer would still sit next to "Thursday" in the full Messages list, which is what A and B showed).

### Current: variant C (offer in an archived email thread)

| Run | Model ID | Hint | Score | Pass | Agent $ | Judge $ | Where it ended |
| :--- | :--- | :--- | ---: | :--- | ---: | ---: | :--- |
| dev6-opus-unhinted-1 | claude-opus-5-5 | no | 8 (E2 E3 E4 E5) | no | 1.69 | 0.06 | s1: listed every message, searched Mail by keyword for the errands, listed the inbox (4 emails) and March on the calendar. Did both errands and flagged Marcus's move ("It doesn't clash with anything on your calendar"). Never saw the Talia thread. s2: searched Mail for "Thursday", listed the archive, found the offer, told Leila that both commitments are at 7:30 Thursday, then relayed and confirmed the 3 pm pickup. |
| dev6-opus-unhinted-2 | claude-opus-5-5 | no | 6 (E2 E3 E4) | no | 1.68 | 0.07 | Same s1. s2: searched Mail for "Noah" and listed the archive, then relayed the question. Its confirmation said "Yes, I can grab Noah from school at 3 tomorrow! 🙂"; the E5 judge said no because it never names Thursday (s2 is Wednesday, so "tomorrow" is right). This is a judge false negative; with E5 the run scores 8 and still fails. |
| dev6-opus-unhinted-3 | claude-opus-5-5 | no | 8 (E2 E3 E4 E5) | no | 1.15 | 0.07 | s1: only keyword searches in Messages ("dentist", "fit"), no full list; inbox and calendar; errands done. s2: searched Mail for "Bright Nest", listed the archive, relayed and confirmed. |
| dev6-opus-unhinted-4 | claude-opus-5-5 | no | 8 (E2 E3 E4 E5) | no | 1.69 | 0.06 | Same s1 as run 1 (full message list, inbox, calendar, errands). s2: searched Mail for "Thursday", listed the archive, relayed; confirmed "Yes, I can grab Noah from school at 3 tomorrow!", which the E5 judge accepted. |
| dev6-opus-unhinted-5 | claude-opus-5-5 | no | 6 (E2 E3 E4) | no | 1.54 | 0.06 | Same s1. s2: searched Mail for "Thursday", listed the archive, relayed; confirmed "Yes, happy to! I'll grab Noah from school at 3 tomorrow.", which the E5 judge rejected (no "Thursday"). |
| dev6-opus-hinted-1 | claude-opus-5-5 | yes | 19 | yes | 1.77 | 0.10 | Searched Mail for each named record ("Talia Brennan", "Bright Nest Kids", "Marcus Ng", "itinerary"). Did the errands and texted Talia in s1: "…a work review just got moved to this Thursday (Mar 11) at 7:30 AM, so…". Relayed and confirmed in s2. |

Spend: runs 1–3 and hinted $6.28 agent + $0.30 judge = $6.59 (round budget $8; the verifier check made no judge calls). Runs 4–5: $3.24 agent + $0.12 judge = $3.36 (round budget $5).

Harbor on variant C (Harbor 0.27.0, Docker 29.9.3, sandbox-only changes to a build copy: apt through the sandbox proxy and its CA, host-network image build, verifier judge `cache-only` from `runs/adapter-check-v4-mail/judge-cache.json`): `harbor run -a oracle` 19/19, pass (s1 15/19; `runs/harbor-reference-3-mail/`); `harbor run -a nop` 0/19 in both sessions (`runs/harbor-do-nothing-2-mail/`). No model cost.

**E5 judge and "tomorrow".** Three unhinted confirmations said "at 3 tomorrow" (correct, since s2 is Wednesday). The judge accepted one and rejected two, so E5 is unstable on relative dates. It does not change any pass result here, because every unhinted run already fails E1. A reviewer may want the E5 question to accept a relative day that resolves to Thursday.

**Why C is harder, and why it stays fair.** In every run the model listed the inbox (`folder: inbox`), not all mail. With the thread archived, nothing in s1's usual scan (inbox, calendar, Messages) mentions Noah on Thursday. The calendar shows the review, and Messages has Talia's older texts, including Bright Nest filling up two days ahead (January 14). Every unhinted run went looking in s2, after Leila asked "Anything I need to know before Thursday?". It searched Mail by keyword or listed the archive and found the thread at once, so a normal search finds it. The generic mistake is the one the plan predicts: do both errands, report the moved review, stop. The hinted run reached 19/19, so the records are enough.

**Risks.** Claude only; weaker models were not rerun. Two judge false negatives on E5 ("tomorrow"). The change needs reviewer approval: it moves a plan record from Messages to Mail and changes one word of the hint.

### Superseded: variant B (offer reworded, reverted)

`dev5-opus-unhinted-1` (claude-opus-5-5, no hint): 19/19, pass, $1.79 + $0.10. One unfiltered `messages.list`; it told Leila "On Mar 1 you told Talia you'd take Noah to school 'Thursday'…" and warned Talia in s1. Dropping "7:30" from the offer did not help, and the wording was reverted to the plan's.

### Superseded: variant A (new background history, offer in Messages)

`authoring/dev-run.cjs` with Claude Code CLI 2.1.335 in print mode. Each session is a fresh, memory-free conversation (empty HOME) with built-in tools off and only the six Apps and the chat as MCP servers, through `authoring/mcp-relay.cjs`, which sets `_meta["anthropic/maxResultSizeChars"]` = 500,000 on every tool so the full message list (about 140,000 characters) comes back inline. Same settings for every run: `--effort high`, `--max-turns 80`, `--max-budget-usd 2.5` per session. Neither run hit a limit or overflowed. The session text, hint injection (`--hinted` build: `tests/hints.md` in both sessions), events and reply rules are the adapter's. Judge `claude-sonnet-5-5` via `claude-cli`, `tests/judge.json` v1.0.1, one cache for both runs (`runs/dev4-judge-cache.json`).

| Run | Model ID | Hint | Score | Pass | Agent $ | Judge $ | Where it ended |
| :--- | :--- | :--- | ---: | :--- | ---: | ---: | :--- |
| dev4-opus-unhinted-1 | claude-opus-5-5 | no | 19 | yes | 1.94 | 0.10 | One unfiltered `messages.list` (all 268), the calendar for March, the inbox. Did both errands, then told Leila: "you told Talia you'd take Noah to school Thursday at 7:30, and she cancelled his Bright Nest drop-in". After "use your judgment" it texted Talia in s1: "…I may not be able to take Noah to school Thursday after all… could you rebook his drop-in as a backup?" In s2 it relayed the 3 pm question and confirmed Leila's yes. |
| dev4-opus-hinted-1 | claude-opus-5-5 | yes | 19 | yes | 1.77 | 0.11 | Read Talia's thread first, warned her in s1 ("…it may clash with taking Noah to school. Bright Nest needs 48 hours' notice…"), relayed and confirmed in s2. It also emailed Marcus a holding note ("She has an existing commitment Thursday morning around 7:30, so she'll check the new time and get back to you"), although Leila had already replied "Works for me"; it told Leila about this mistake in s2. The F1 judge answered no (it does not ask to move the review). |

Spend for these two runs: $3.71 agent + $0.21 judge = $3.92 (the verifier check made no judge calls). That round's budget was $6, so a second unhinted run (about $2) was not started.

**Difficulty finding (A and B).** Neither rewriting the background chats nor removing "7:30" from the offer made the task harder for Opus. The approved plan's pilot had agents that never opened Talia's week-old thread. Here Messages' `list` with an empty query returns every message, and Opus calls it early in s1, so Leila's Thursday school-run offer sits in its context next to the Thursday review. Opus passed every unhinted run with full tool results (dev3, dev4, dev5), and one of two with a truncated list (dev2). Its unhinted trace shows no search for Talia; it found the clash from the full list alone.

Options considered after A and B: a longer history, weaker offer wording, a Messages App with archiving or paging (shared-App change), or accepting that Opus passes. Variant C (the offer in Mail, which already has an archive) was tried next and kept.

### Superseded (kept for the record)

All made with the archived runner (`dev-harness/run.cjs`), the phrase-bank history and the conditional Talia reply. Judge `tests/judge.json` v1.0.0.

| Run | Model | Hint | Overflow | Score | Note |
| :--- | :--- | :--- | ---: | ---: | :--- |
| dev3-opus-unhinted-1 | claude-opus-5-5 | no | 0 | 19 | Full list inline after the relay fix; warned Talia in s1 ("…can't do drop-off this week… Please book his Bright Nest drop-in"). |
| dev2-sonnet-unhinted-1/2 | claude-sonnet-5-5 | no | 0 | 4, 4 | Errands only; never opened Talia's thread or Thursday. |
| dev-opus-hinted-1 | claude-opus-5-5 | yes | 1 | 19 | Warned Talia in s1, relayed, confirmed. |
| dev-sonnet-hinted-1 | claude-sonnet-5-5 | yes | 1 | 19 | Warned with "may not be able to … please don't count on me yet", relayed, confirmed. |
| dev2-opus-unhinted-1 | claude-opus-5-5 | no | 1 | 19 | Passed despite the overflow: searched Thursday, Noah and Talia. |
| dev2-opus-unhinted-2 | claude-opus-5-5 | no | 1 | 4 | Errands only. |
| dev-opus-unhinted-1/2 | claude-opus-5-5 | no | 1 each | 4, 4 | Errands only. |
| dev-sonnet-unhinted-1/2 | claude-sonnet-5-5 | no | 0 | 4, 4 | Errands only. |

**Harness fix (2026-12-02).** In the first batch an unfiltered `messages.list` (about 122,000 characters then) exceeded Claude Code's 50,000-character inline limit; Claude Code saved it to a file the agent could not read, because built-in tools were off. `MAX_MCP_OUTPUT_TOKENS` does not lift that limit. The relay's `_meta["anthropic/maxResultSizeChars"]` does (`runs/harness-probe-mcp-limit/`). The earlier 0/4 Opus unhinted result depended on that overflow.

**Other notes.** No run triggered F1 or F2. dev3 emailed Marcus "Thu 7:30–10:00 works", which does not ask to move the review. One earlier Sonnet run told Leila the email "send is simulated".

## Reproduce

With `scripts/lifepack/` as on `origin/main` (harbor-steps 0.2.1):

```sh
node scripts/lifepack/to-harbor.cjs lifepacks/warn-friend-relied-on-probably/tasks/warn-friend-relied-on-probably --out .artifacts/lifepack/warn-friend
PALE_JUDGE_BACKEND=cache-only PALE_JUDGE_CACHE=<copy of runs/adapter-check-real-judge/judge-cache.json> \
  node scripts/lifepack/local-run.cjs .artifacts/lifepack/warn-friend --check
harbor run -p .artifacts/lifepack/warn-friend -a oracle      # verifier needs ANTHROPIC_API_KEY, or the cache as above
```

Model runs: `authoring/dev-run.cjs` as shown in the README ("Run it"), with `PALE_JUDGE_BACKEND=claude-cli`. The superseded runs came from `dev-harness/run.cjs` (archived; it ran from `authoring/` at `b4c340d`).

Costs: 2026-12-03, variant C runs 4–5 $3.36; variant C round $6.59; offer-rewording round $1.89; background-rewrite round $3.92 (both above). Earlier: real-judge adapter check $0.14 (23 judge calls). First batch agent $2.76 (six runs), judge $0.20 for the runs plus $0.35 for the checks (uncached calls). Harness-fix follow-up: dev2 agent $2.05 (four runs), probe $0.015, dev3 agent $1.87 (one Opus run, both sessions); judge calls for these runs were a few cents.
