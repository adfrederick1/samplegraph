# Phase 10. Launch readiness

This is the freeze before a public release motion. Feature work that is not
required for the launch definition waits.

Parent index: [ROAD_TO_RELEASE.md](ROAD_TO_RELEASE.md).
Previous: [PHASE9.md](PHASE9.md).
Next: [PHASE11.md](PHASE11.md).

## 10.1 Product freeze list

- [ ] Close every beta-blocker in
      [DEVELOPMENT_ROADMAP.md](../DEVELOPMENT_ROADMAP.md) and
      [BUGS.md](../BUGS.md).
- [ ] Folder drag-in works, including recursive folders, or the site says
      Splice is required.
- [ ] Clean-Mac install, Splice path, and drag-in path are both documented
      and verified.
- [ ] If Windows is in the public launch, verify install, first-run, and
      drag-to-DAW on a clean Windows machine as well.
- [ ] Drag-to-DAW verified on the DAWs named on the site.
- [ ] Import of a few thousand samples finishes with understandable progress
      and error reporting.
- [ ] App does not claim semantic search, hover preview, or other unshipped
      features in UI, README, or site copy.
- [ ] About box shows version, copyright, and third-party notices.
- [ ] Crash on launch is treated as a ship blocker.
- [ ] Decide whether Cmd+F, waveform-on-selection, and arrow-key preview
      ship in 1.0 or 1.0.x. Write that down.

## 10.2 Support and docs

- [ ] Public install guide for a non-developer.
- [ ] Public first-run guide: Splice opt-in and drag-in.
- [ ] Public FAQ: system requirements, Splice optional or required, where
      data lives, offline use, refunds, updates.
- [ ] Support inbox templates: install failed, graph empty, drag failed,
      refund request.
- [ ] Known-issues page.
- [ ] Changelog page.
- [ ] Uninstall notes: app removal plus optional deletion of Application
      Support data.

## 10.3 Site for paid launch

- [ ] Replace closed-beta language with buy and download.
- [ ] Keep the demo clip above the fold.
- [ ] Requirements, price, license summary, refund policy, privacy, terms.
- [ ] System-status or "current version" line.
- [ ] Press kit folder: icon, screenshots, 30-second clip, one-paragraph
      description, founder contact.
- [ ] Confirm checkout, receipt, download, and install on a clean machine
      from a fresh browser.

## 10.4 Launch audience

- [ ] Export the waitlist and tester list. Separate people who already have
      a free beta license promise.
- [ ] Write the launch email to testers.
- [ ] Write the launch email to the waitlist.
- [ ] Write posts for the communities that allowed beta posts.
- [ ] Line up any producer who agreed to show the tool on launch week.
- [ ] Prepare a short personal note for people who helped.

## 10.5 Operational freeze

- [ ] Tag the release in git.
- [ ] Archive the signed DMG, checksum, and release notes.
- [ ] Confirm you can build a hotfix from a clean machine using
      [DISTRIBUTION.md](../DISTRIBUTION.md).
- [ ] Confirm signing certificates will not expire during launch month.
- [ ] Set a launch date with a buffer after the last verification build.
- [ ] Tell current testers the date and what happens to their builds.
