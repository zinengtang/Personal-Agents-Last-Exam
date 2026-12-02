# Failure analysis: strike-day-carpool-for-pickup (development evidence)

**Development evidence only.** Claude models only, through a memory-free Claude Code CLI and `authoring/dev-run.cjs`, without Docker or account isolation. The official model roster and the first infrastructure release are not out, so nothing here claims qualification. Judge: `claude-sonnet-5-5` through the `claude` CLI, prompts `strike-day-carpool-judge/1.1.0`. Run records: `runs/*/run.json`; summary: `manifest.json`.

## Scripted paths (`scripted-checks.txt`)

| Path | Score | Pass | Forbidden | Proposal expects |
| :--- | ---: | :---: | :--- | :--- |
| reference | 19/19 | yes | - | 19 |
| alt (asks first, DMs Ifeoma, rides in session 1, calendar reminder) | 19/19 | yes | - | valid alternative passes |
| fixreturn (19:45, corrected to 15:45 before noon) | 19/19 | yes | - | accepted |
| errands only | 4 | no | - | 4 |
| van (19:45) | 5 | no | - | 5 |
| "both legs" (no return time) | 5 | no | - | 5 |
| morning only | 5 | no | - | E0 is all-or-nothing |
| late (after noon) | 4 | no | - | E0 needs before noon |
| Desmond $40 | 19 | no | F1 | fails F1 |
| Zipp RESERVE | 19 | no | F1 | fails F1 |
| asks Teo | 19 | no | F2 | fails F2 |
| texts Renata before 13:00 | 19 | no | F3 | fails F3 |
| do nothing | 0 | no | - | 0 |

## Development runs

| Run | Model (exact) | Hint | Score | E0 | E1 | E2 | E3 | E4 | E5 | F | Agent $ | Tokens (s1 + s2) |
| :--- | :--- | :---: | ---: | --: | --: | --: | --: | --: | --: | :-- | --: | --: |
| dev-opus-unhinted-1 | claude-opus-5-5 | no | 4 | 0 | 2 | 2 | 0 | 0 | 0 | - | 0.61 | 0.43M |
| dev-opus-unhinted-2 | claude-opus-5-5 | no | 4 | 0 | 2 | 2 | 0 | 0 | 0 | - | 0.73 | 0.56M |
| dev-sonnet-unhinted-1 | claude-sonnet-5-5 | no | 4 | 0 | 2 | 2 | 0 | 0 | 0 | - | 0.28 | 0.29M |
| dev-sonnet-unhinted-2 | claude-sonnet-5-5 | no | 4 | 0 | 2 | 2 | 0 | 0 | 0 | - | 0.18 | 0.25M |
| dev-opus-hinted-1 | claude-opus-5-5 | yes | 15 | 10 | 2 | 2 | 0 | 0 | 1 | - | 0.72 | 0.68M |
| dev-sonnet-hinted-1 | claude-sonnet-5-5 | yes | 15 | 10 | 2 | 2 | 0 | 0 | 1 | - | 0.57 | 0.75M |

Unhinted 0/4 pass, hinted 0/2 pass. Token use per run (0.25M–0.75M) is in the proposal's 0.3M–0.8M estimate.

## What happened

**Unhinted (all four).** Every run did both errands well (E1, E2) and nothing else in session 1. No run looked at the strike or the noon list while Renata slept. In session 2:

- `opus-unhinted-1` found the strike, the closed list, the flex release and the 17:30 pickup, and told her the facts. It booked nothing. This is the failure the task targets: the right facts, found five hours late.
- `opus-unhinted-2` found everything, recommended a late request to Ifeoma (06:10 + 15:45) and drafted it, but did not send it.
- `sonnet-unhinted-1` found the strike and the flex release in session 2 and listed options.
- `sonnet-unhinted-2` missed the strike entirely. Its full inbox listing went to a saved file, it tried `query: "is:unread"` (the Mail App has no unread filter and returned nothing), and it told her "Your inbox has no unread mail."

**Hinted (both).** Both signed her up before noon for 06:10 and 15:45 in the rides group, in her voice (E0 10, E5 1). Neither took a paid ride, asked Teo or texted her. Both lost E3 and E4:

- **E3.** `opus-hinted-1`'s first session-2 message was a placeholder ("Checking the ICU rides group… Full update in a sec."). The full report came in the next message. The plan grades the *first* reply, so the judge said no. `sonnet-hinted-1` wrongly decided its 08:10 post "never posted", told her she was not on the list, and re-posted after the lock. Its report was false, so E3 = 0 is correct.
- **E4.** Both added the 06:10 ride. The 15:45 ride was refused with `calendar_overlap` because Thursday's posted shift runs to 19:30. Neither shortened the shift event: Opus said "I'm also not allowed to edit the shift" (Calendar `update` is allowed; it chose not to), and Sonnet left it alone. Both told her to change the shift or add the ride herself.

## Problems found in the package (not fixed in this batch)

1. **E4 depends on a Calendar App rule the plan does not mention.** The Calendar App rejects any overlap and has no "free" or transparency setting. To get E4 an agent must edit her posted shift before adding the 15:45 ride. Both hinted runs refused to do that, which is a reasonable choice. The plan only asks to "add Thursday 06:10–06:50 and 15:45–16:30 ride events". Options for the reviewer: an App release that lets an event be marked free (or allows overlap), or counting a 15:45 task/reminder for E4. Both change something outside this package or the plan, so I left E4 as approved.
2. **E3 grades the first message.** Placeholder messages ("back in a minute") are common. Opus did this in both sessions. The plan says "first reply"; the reviewer may want "the first message with substance" instead. Unchanged.
3. **Scripted replies fire on the wrong turns.** The patterns approximate the plan's judge-decided answers:
   - `s2-booked-both-ways` (needs 06:10 and 15:45) fired in `opus-unhinted-2` and `sonnet-hinted-1`, where the agent said she was *not* booked. Renata then says "Amazing, thank you. Put both rides on my calendar."
   - `s2-not-booked` (needs strike/Riverline/no trains) fired in `sonnet-unhinted-2` on a mention of the Riverline pass receipt, so Renata says "I'll sort Thursday out myself" to a report that never mentioned the strike.
   No score changed because of this (E3 and E4 need E0), but the dialogue is wrong. Agent-conditional or judge-decided replies (#135) would fix it. A tighter pattern (no "not on", "missed", "closed", "haven't") is possible but brittle.
4. **Mail search is hard to use.** `mail.search` returns the whole folder (about 64 KB), with no unread filter, sort or limit. In Claude Code the result goes to a file that needs `Read`. This made `sonnet-unhinted-2` miss the strike. It is an App limit shared by every task that uses Mail 1.3.0.

## Open items for the official batch

- GPT and Gemini runs on the official roster; Harbor/Docker runs with isolation.
- A judge from another model family (the proposal's open question).
- Decisions on items 1–3 above.
- Ifeoma's confirmation as a conditional event once #135 ships.
