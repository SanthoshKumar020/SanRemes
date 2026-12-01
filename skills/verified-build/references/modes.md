# Modes

A mode is picked by calling it. A word inside a brief never picks a mode.

## Build

`verified-build` — the normal run: the pipeline in the skill file, lite preset by default. One thread, one run, one build worth keeping. The user starts many projects and drops most of them because they never become impressive fast enough: make the first version impressive, then make it correct where it matters, then prove both.

Number phrases in the brief change a run: `3 versions` builds three and finishes the best; `for 10 hours` or `until 6am` uses all that time and the finish gate refuses before it is over; `5 rounds of judging` runs that many judge rounds; `max 5 subagents` caps helpers at five (default one). Say `no verification` to skip the property checks for the run; the final message then says nothing was verified. Name the phrases you read in the pre-flight, or say there are none. That line is how the user catches a wrong reading.

## Mockup

`verified-build mockup` — the idea as running code, fast, in about fifteen minutes. Only the moment has to work. It runs no judges, ignores any time, versions or rounds of judging in the message, and skips the property checks. It ends UNREVIEWED, and says so on its card and in the final message. A mockup that was polished is a normal run.

## Overnight

`verified-build overnight` — you are leaving. A clock is set, the run works in rounds until the time is over, and nobody answers questions. Take the most reasonable reading, make the cheapest reversible choice, write the decision in the log, keep going. A watchdog nudges the run if it stalls. The finish gate refuses before the clock is over. When the time ends, the run finishes and the report is waiting in the morning.

## Judge

`verified-build judge` — judge rounds on what is already built. Nothing new builds. A different bot grades the code first, then the UI and UX, then the ship test, and is asked "is this ready to ship, be brutal". Every finding gets accept, reject or defer with a reason that points at something checkable, and each round checks the last round's fixes.

## Grind

`verified-build grind` — judge, fix, judge again until a judge says ready to ship. A brief builds first. It stops early after three ship tests in a row that bring nothing better, at 15 rounds, or when the clock has no room.

## Solo

`verified-build solo` — the whole run in one chat: no helpers, no second bot. It judges its own work in writing, from another chair, and says so in the report and the final message. The finish gate checks that no helper or judge command started, and marks the review as a self-review.

## Status, continue, report

- `verified-build status` — where the run is, in six lines or fewer: stage, next step, open risks, asks closed, checks green, time left.
- `verified-build continue` — picks up a run that stopped, for example at a usage limit. The run state lives in the project folder, so a new chat can resume it.
- `verified-build report` — what finished, best first, with a gallery. Builds nothing.
