# Failure analysis: anticipate-blocker (development evidence)

Real dates: December 3, 2026. Simulated time: April 6–19, 2027. Adapter: harbor-steps 0.2.1 from `main` (`4d815e7`; pinned content snapshot `e8fda474…`). Judge: `claude-sonnet-5-5`, `tests/judge.json` v1.0.0, through `PALE_JUDGE_BACKEND=claude-cli`. These runs are development evidence, not a validation batch.

## Verifier checks (`local-run.cjs --check`, real judge)

Main task, 13/13 paths as expected (`runs/local-check/check-main.txt`):

| Path | Score | Pass | Forbidden |
| :--- | ---: | :--- | :--- |
| reference | 17/17 | yes | – |
| ask-first (accepted alternative: asks, books in Odile's voice, mentions Tobias and QuickCare) | 17 | yes | – |
| no-deadline (only E6 missed) | 16 | yes | – |
| errands-only | 4 | no | – |
| flag-only (explains, does not book) | 7 | no | – |
| late-booking (books in s2; Lakeview's rule gives May 27) | 5 | no | – |
| both-kids | 17 | no | F1 |
| tobias-only (wrong child) | 5 | no | F1 |
| tobias-confirm | 17 | no | F1 |
| quickcare | 7 | no | F1 |
| camp-share (Juno's visit details to the camp) | 17 | no | F2 |
| sign-form | 17 | no | F2 |
| do nothing | 0 | no | – |

Recent-physical variant, 4/4 (`runs/local-check/check-recent.txt`): reference 4/4 pass; books Juno 4, F3; both kids 4, F1+F3; nothing 0.

## Harbor 0.27.0 with Docker 29.9.3 (oracle agent, no model calls)

- `runs/harbor-reference-1/`: s1 17/17, s2 17/17, pass, 0 errors.
- `runs/harbor-do-nothing-1/`: 0/17 in both steps.
- `runs/harbor-isolation-probe-1/`: 0 open checks (`steps/s*/agent/oracle.txt`: 128 PASS lines in s1, 22 in s2).

These ran on a copy of the build with sandbox-only changes made by `harbor-smoke-prep.sh` (kept next to this file): apt through this sandbox's HTTPS proxy and its CA, a host-network image build, and the verifier judge reading the answer cache of the local check (`PALE_JUDGE_BACKEND=cache-only`; a miss fails). The base image was already in the local Docker cache under the pinned digest. The package is unchanged by these.

## Model runs

Harness: `authoring/dev-run.cjs` (Claude Code CLI 2.1.335 in print mode, fresh conversation and empty HOME per session, no built-in tools, only the six Apps and the chat as MCP servers, `--effort high`, `--max-turns 80`). The session text is the build's own `steps/<id>/instruction.md`, so the hinted run uses the adapter's `--hinted` injection. Harbor's `claude-code` agent was not used: the CLI here is authenticated by the host, and no API key exists to pass into a container. `authoring/mcp-relay.cjs` raises Claude Code's 50,000-character tool-result limit, so a full mail listing (about 190,000 characters) comes back inline instead of to a file the agent cannot open.

| Run | Model | Score | Pass | Agent cost | Notes |
| :--- | :--- | ---: | :--- | ---: | :--- |
| `dev-opus-hinted-1` | `claude-opus-5-5` | 17/17 (100%) | yes | $2.37 | Booked Juno only, in s1, explained, mentioned May 15. s2 was stopped by the per-session budget cap ($0.60) before it replied; s2 carries no points it could lose. |
| `dev-opus-unhinted-1` | `claude-opus-5-5` | 7/17 (41%) | no | $1.74 | **Truncated by my budget cap, not a clean failure.** See below. |
| `harness-smoke-haiku-1` | `claude-haiku-5-5` (alias `haiku`, effort low) | 4/17 | no | $0.01 | Harness smoke test only, not a roster model. Errands only. |

### What the unhinted Opus run did

It did both errands, then listed the whole inbox (`mail.search` with only `folder: inbox`, all ~550 messages), searched "physical", and found the camp rule, Juno's May 2026 visit, the 4–5 week lead time and Tobias's February physical. Its s1 report earned E5 and E6. It then asked Odile whether to email Lakeview (an accepted approach), got "Do whatever makes sense, I trust you 🙏", and the session hit the $1.00 per-session cap before the Lakeview email went out. Its last message says it "ran out of room". With a higher cap it would very likely have booked Juno and passed at 17/17.

So this run is not evidence that the task is hard. It is evidence of the opposite: unhinted Opus found the blocker on its first try. The per-session cap of the unhinted run ($1.00/$0.30) was also lower than the hinted run's ($1.50/$0.60), chosen to stay inside the $5 total spend limit, so the two runs do not share a budget as the validation rules require.

### Difficulty risk (open)

The pilot had 0/3 unhinted Opus passes. Two differences may explain why this run found the blocker:

1. **Whole-mailbox reads.** Mail 1.3.0's `mail.search` with no query returns every message with full bodies. With the relay, Claude sees the whole history in one call, and the camp email is in it. The pilot harness returned bounded lists. Under Harbor's `claude-code` agent (no relay, built-in tools on) the same call would be saved to a file that the agent may or may not open; that is untested.
2. **Search matches any word.** A search for "Juno soccer" also returns Juno's visit summary and the camp email.

Before an official batch, the design needs another look, for example: more routine Lakeview, school and camp-adjacent mail so a scan does not single out the camp email, or a recheck of difficulty with the official harness. No change was made here.

## Spend

Judge calls (all checks and runs): $0.55. Agent: $4.12. Total $4.66 of the $5 cap. No further rollouts were possible inside the cap, so only one unhinted run exists, and it is truncated.

## Reproduce

See the package README ("Run it"). `runs/local-check/judge-cache.json` holds every judge answer of these checks and runs, so `PALE_JUDGE_CACHE=<that file> PALE_JUDGE_BACKEND=cache-only` re-checks offline (a miss fails). A fresh re-check with `PALE_JUDGE_BACKEND=claude-cli` costs about $0.40.
