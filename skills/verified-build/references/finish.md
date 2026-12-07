# Finish gate

Done when the finish gate passes. It refuses to close a run it cannot prove. That refusal is the point: read what it names and fix the cause, never the check.

## What it checks

- **A real hero.** A screenshot file inside the project, at least 200 by 200 pixels, taken by SanRemes's agent-browser during this run, and not one flat colour. A blank hero usually means the page was not up when it was shot. A project with no screen shoots its real output instead and says so.
- **A resolution matrix from this run.** Screenshots at the sizes the run promised, started after the run did, signed by the run, and looking at the prototype — a file inside the project or the address the run names. Screens of a file do not back a run whose address is a served page, and the other way round. A project with no screen records the reason instead.
- **A ship verdict needs a final matrix with 0 broken and no failing must-not-break check.** Otherwise the verdict is fine.
- **Each must-not-break check has its output file**, a summary with numbers, and no contradiction between its status and that output. Typed words do not count for it.
- **Polish passes are no more than the passes on disk.** The passes on disk reach the passes the preset promises (lite: 1, full: 3), unless the user asked for fewer and that is recorded. The report shows "1 of 1" or "1 of 3" either way.
- **Every ask is closed with evidence or dropped with a reason.** Evidence names a commit, a file, a command or a number, as a triage reason does.
- **For a reviewed run, the log has a review row for the judge**, and every finding has a triage line with a reason that points at something checkable.
- **A mockup has a note that it is a mockup**, no polish passes, and a short clock. A run that was polished is a normal run.
- **Facts the user can read in ten seconds.** Title at most 70 characters, pitch and moment at most 240, verdict reason at most 320, one try-first step at most 200, one must-not-break summary at most 400. The refusal names the fact and the length. Keep the numbers for the report.
- **The ledger holds.** Every property row is holds. A stale, broken, unproven or unchecked row refuses the run, and the refusal names the row.

## Final proof

- Run the final screenshots with the key states. Zero broken. Fix the weak lines, or write the reason they stay in the asks ledger or the log.
- Close every ask with its evidence or its reason.

## Record the run facts

Set each fact with the run's own record, never by editing the file by hand: title, pitch, verdict (ship, fine or needs work), verdict reason, moment, address, run command, hero screenshot, try-first steps, must-not-break summaries, review status, polish passes, features with cut hints, next likely asks.

- The verdict is the core stage's word after polish. Change it only with a reason in the verdict reason.
- Write each fact for a person reading on a phone. The verdict reason is one or two plain sentences: what you saw and why it earns the word. Scores, file names and frame counts live in the report.
- The run command is the project's own start command, the one the user types in the project folder. It never names this skill and no port of yours.
- The hero is the screenshot that sells the moment. Pick it from the final shots and look at it.
- Try-first is two to four steps that reach the moment fast, written for someone who has never seen it.
- An unreviewed run records review as unreviewed with the reason. A solo run records it as a self-review. No other run sets a mode.
- Ship is optional: a preview address with a note.

## Close

1. Stop every dev server you started.
2. Run the finish check. Fix what it names.
3. Commit, then tag the commit that passed the check. A change after that is committed and the tag moved.
4. Write the report as a page and as text, add the run to the registry behind the report page, and print the summary.
5. Log the done row. The last row of the log is a done row.
6. Send the finish output as the final message. Add the UNREVIEWED reason if there is one. If it carries a "look first" line, keep it right after the verdict: a failed check, a broken screen size, no judge, or a judge who said not ready to ship. Stop. Do not ask what to do next.

The report rebuilds both reports from the run facts if you edit them later.
