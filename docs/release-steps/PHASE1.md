# Phase 1. Lock the private-beta story

Do this before inviting more people. Early testers are already receiving
builds; the job is to make the offer honest and supportable.

Parent index: [ROAD_TO_RELEASE.md](ROAD_TO_RELEASE.md).

## 1.1 Product gates still open

- [ ] Finish the clean-Mac verification list in
      [DEVELOPMENT_ROADMAP.md](../DEVELOPMENT_ROADMAP.md): Splice first-run,
      force layout, filters, presets, playback, drag-to-DAW, sonic similarity,
      and data location under Application Support.
- [ ] Implement folder drag-in, or keep non-Splice users out of the beta until
      it works. [BUGS.md](../BUGS.md) currently lists folder drop as broken.
- [ ] Confirm a signed DMG installs on a Mac that has never had the dev
      environment. Use [DISTRIBUTION.md](../DISTRIBUTION.md) verify steps:
      `codesign` and `spctl`.
- [ ] Confirm first-run WelcomeFlow, Splice opt-in, empty-library state, and
      import progress on that clean Mac.
- [ ] Confirm the release database path is
      `~/Library/Application Support/SampleGraph/samplegraph.db`.
- [ ] Decide the beta similarity path and write it down for testers: when
      embeddings exist, how to open projection mode and the similar-neighbors
      list.
- [ ] Align [README.md](../../README.md) with shipped behavior. Remove or
      clearly mark unshipped claims.
- [ ] Write a short known-issues list and keep it next to every invite.
- [ ] Decide which roadmap polish items are beta blockers versus launch
      polish: Cmd+F, nearest-sound preview, waveform on selection, arrow-key
      preview. Treat anything that breaks first-run or drag-to-DAW as a
      blocker.

## 1.2 Tester operations kit

- [ ] Create a tester sheet (spreadsheet is enough). Columns:
      name, relationship, contact, Apple Silicon yes/no, macOS version, DAW,
      Splice yes/no, library size, invite date, version sent, installed,
      first graph, used on a track, feedback, follow-up date, notes.
- [ ] Create a one-page tester brief:
      requirements, install steps, what to try, known issues, how to send a
      screenshot or screen recording, where logs live, and your contact.
- [ ] Create a five-question feedback form:
      Did install work? Did a graph appear? Did playback work? Did drag-to-DAW
      work? What almost made you quit?
- [ ] Ask every serious tester for one screen recording of a first session.
- [ ] Set a follow-up rule: day 3 if no install, day 10 if no real session.
- [ ] Keep a private folder of tester builds named by version and date.
- [ ] Write a short privacy note for testers: the app is local-first, samples
      stay on disk, Splice import is opt-in, you will not ask them to upload
      their library.
- [ ] Write the invite you will actually send. Suggested shape: closed Mac
      beta, Apple Silicon required, Splice is the smoothest path, 20 minutes
      on one session, you will send the build and checklist.

## 1.3 Support basics

- [ ] Pick one support channel you can check daily (email is enough).
- [ ] Create a simple bug intake: version, Mac model, Splice or drag-in,
      steps, screenshot.
- [ ] Decide what you will not support in beta: Intel Macs, Windows, pirated
      sample libraries, DAW plugin hosting.
- [ ] Keep Developer ID certificate, notarization API key, and `.env` signing
      values backed up somewhere that is not only the laptop.

## 1.4 Getting new builds to current testers

- [ ] Before inviting a larger wave, send current testers the corrected build
      and a short changelog.
- [ ] Keep a private latest-DMG link or a dated file you can resend. Do not
      make testers hunt through old DMs for the current version.
- [ ] Ask Wave 0 testers to retry the same first-run task on the new build.

## Decision: update delivery for beta

Question: Should there be an in-app "update available" flow that downloads
and installs a new version before sending builds to more people?

Answer: Get new builds to current testers before expanding the list. Do that
with a private download link and a short note, not with an auto-installer.

An in-app updater is useful later. It is the wrong gate for Wave 0. Auto
download-and-install adds signing, hosting, rollback, and failure cases while
the first-run path is still being proven. Testers already have a direct line
to you. A message that says "0.1.3 is up, here is the DMG, here is what
changed" is enough, and it keeps version tracking on the sheet.

Use this beta rule:

- Wave 0 and Wave 1: manual update. Email or message the new signed DMG,
  version, and changelog. Record the version sent on the tester sheet.
- Wave 2: same method, plus a private latest-download page if the list is
  getting hard to message one by one.
- Public launch: optional in-app "update available" check against a static
  URL, as already planned in [PHASE9.md](PHASE9.md). Keep the app working
  offline. Auto-install can wait until paid customers exist and a bad update
  would be expensive to unwind by hand.

Do not block more invites on building an updater. Do block more invites on
getting the current testers onto a build that actually works.
