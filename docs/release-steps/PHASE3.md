# Phase 3. Wave 1: friends of friends

Goal: 8 to 12 producers who use the app without you in the room.

Parent index: [ROAD_TO_RELEASE.md](ROAD_TO_RELEASE.md).
Previous: [PHASE2.md](PHASE2.md).
Next: [PHASE4.md](PHASE4.md).

## 3.1 Build the list

- [ ] Ask each Wave 0 tester: who else makes music on a Mac and has a pile
      of samples?
- [ ] Add producers from your own circle. Warm intros beat cold posts.
- [ ] Qualify each person before sending a build:
      Apple Silicon, macOS 13.4+, weekly producer, willing to spend 20
      minutes, Splice preferred for now.
- [ ] Aim for a mix of Ableton and Logic. Add other Mac DAWs if they show up.
- [ ] Cap Wave 1 at about 12 active testers so you can still follow up.

## 3.2 Run the wave

- [ ] Send invites in small batches of 3 to 4, not all at once.
- [ ] After each batch, wait until at least half have shown a populated graph
      before sending the next batch.
- [ ] Hold one optional group office hour, or offer 15-minute calls to anyone
      stuck.
- [ ] Collect recordings, screenshots, and form answers in the sheet.
- [ ] After a useful session, ask for one referral.
- [ ] Send a short changelog when you ship a tester build.
- [ ] Thank people by name for specific bugs or workflow notes.

## 3.3 Wave 1 exit criteria

- [ ] Most invited people can install without a Gatekeeper workaround.
- [ ] Splice users get a populated graph without a manual database copy.
- [ ] Playback and drag-to-DAW work on the DAWs those testers actually use.
- [ ] No single first-run bug is hitting most machines.
- [ ] You have at least three recordings of real use, even if rough.
- [ ] Folder drag either works or is still clearly out of scope for this
      wave.

If Wave 1 is noisy, stay here. Do not open Wave 2 to feel momentum.

## Decision: verifying a populated graph without telemetry

Question: Without telemetry, does "verify they have a graph populated" come
from the usage video?

Answer: Yes. With no telemetry, proof comes from what the tester sends you,
not from the app reporting home.

A first-session recording is the best evidence: you can see install, first
graph, playback, and drag-to-DAW. A screenshot of the populated graph plus
the five-question form is enough when a video is too much to ask. A short
reply such as "imported 1,200 Splice samples, dragged a kick into Live" is
weaker, but still usable if you follow up.

Use this rule:

- Ask every serious tester for one screen recording of a first session.
- If they will not record, ask for a screenshot of the graph and the form.
- Mark `first graph` on the sheet only after you have seen or been shown
  that evidence.
- Treat silence as unknown, not as success. Day 3 and day 10 follow-ups are
  how you learn what happened.
- Do not add analytics, crash telemetry, or library-size reporting to make
  the sheet easier. The local-first promise is worth the extra messages.

Website download counts, if you add them later, only show that a DMG was
fetched. They do not show that a graph appeared.
