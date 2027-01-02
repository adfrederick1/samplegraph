# Road to Release

Index for the admin, product, legal, and go-to-market work that takes
SampleGraph from the current signed-DMG beta to a public launch.

SampleGraph is a local-first desktop app: explore a Splice or drag-in sample
library as an interactive 3D graph, audition in place, and drag sounds into a
DAW. Closed beta is Apple Silicon Mac. Public launch should include Windows
once the Mac beta is stable. Sales are a one-time paid download from a small
website.

Engineering leftovers still live in
[DEVELOPMENT_ROADMAP.md](../DEVELOPMENT_ROADMAP.md). Signing and tester
install steps live in [DISTRIBUTION.md](../DISTRIBUTION.md). Known bugs live
in [BUGS.md](../BUGS.md).

This is not legal, tax, or financial advice. Formation, contracts, sales tax,
and trademark filings should be reviewed with a qualified professional in
your jurisdiction.

## How to use this list

Work the phase files in order. Later phases depend on earlier gates. A few
tracks can run in parallel once noted: company formation, website, and
content recording can overlap with Wave 1 testing.

Check items off as they finish. If a gate fails, stay in that phase. Growing
the tester list or spending on ads while install or first-run is broken only
multiplies the same support work.

Status of the product when this list was written:

- Signed, notarized macOS DMGs are already going to early testers.
- Closed-beta target machine is Apple Silicon, macOS 13.4+.
- Splice import is the smoother first-run path.
- Folder drag-in is still listed as broken in [BUGS.md](../BUGS.md).
- [README.md](../../README.md) still claims features the roadmap treats as
  unshipped (semantic text search, hover preview, runtime Essentia).
- There is no public website, waitlist, company entity, or paid checkout yet.

## Launch definition

A full launch means all of the following are true:

- A stranger can download a signed build, install it, populate a graph,
  preview sounds, and drag a sample into a DAW without a developer in the
  loop.
- Closed beta may stay Mac-only. Public launch should offer Windows as well,
  after the Mac path is stable.
- The public story matches shipped behavior.
- There is a stable download URL, support contact, privacy policy, and
  license.
- Money, if charged, lands in a company account with records that can support
  taxes and refunds.
- You can ship a bugfix build and tell customers how to get it.

Intel Macs, Mac App Store, vector-database scale work, and synth-patch
features stay after launch unless a later decision changes that.

## Weekly cadence

Use this loop every week until launch, then keep a lighter version after.

- Monday: update the tester sheet. Message anyone who was invited and has not
  installed, or installed and has not shown a graph.
- Midweek: ship or document one fix that came from tester feedback. Name the
  fix in a short note to current testers.
- Once a week: record one producing session with the app. Cut at least one
  short clip.
- Once a week: one outreach action (three personal messages, one community
  post, or one in-person demo). Stop there.
- Friday: write five lines: what shipped, who used it on a real beat, what
  broke, what you will do next week.

Measure progress with installs, first populated graphs, sessions where
someone used a sound on a track, and bugs that repeated across machines.
Those signals come from tester recordings, screenshots, forms, and replies.
Follower counts wait until public launch.

## Phases

| Phase | File | Job |
| --- | --- | --- |
| 1 | [PHASE1.md](PHASE1.md) | Lock the private-beta story, tester kit, and update delivery |
| 2 | [PHASE2.md](PHASE2.md) | Wave 0: 3 to 5 truth-telling testers |
| 3 | [PHASE3.md](PHASE3.md) | Wave 1: 8 to 12 friends of friends |
| 4 | [PHASE4.md](PHASE4.md) | Website, domain, and waitlist |
| 5 | [PHASE5.md](PHASE5.md) | Content engine |
| 6 | [PHASE6.md](PHASE6.md) | Wave 2: closed beta, 25 to 50 people |
| 7 | [PHASE7.md](PHASE7.md) | Company formation and money plumbing |
| 8 | [PHASE8.md](PHASE8.md) | Legal, licenses, and trust pages |
| 9 | [PHASE9.md](PHASE9.md) | Pricing, checkout, and delivery |
| 10 | [PHASE10.md](PHASE10.md) | Launch readiness |
| 11 | [PHASE11.md](PHASE11.md) | Launch week |
| 12 | [PHASE12.md](PHASE12.md) | First 90 days after launch |

## Decisions already made

**Tester updates.** Send current testers a new signed build and changelog
before inviting more people. Do that with a private download and a note.
Do not block beta expansion on an in-app auto-installer. Details:
[PHASE1.md](PHASE1.md).

**No telemetry.** Do not add usage reporting to learn whether a tester got a
populated graph. Ask for a first-session recording, or a screenshot plus the
feedback form. Details: [PHASE3.md](PHASE3.md).

## Deferred on purpose

Leave these until after a public launch unless a gate above forces the issue:

- Intel or universal macOS binary.
- Mac App Store distribution.
- Subscription billing.
- Qdrant or another vector database.
- Cosmograph or Sigma rendering.
- Alternative sample-provider integrations.
- Synth patch auditioning and VST hosting.
- Paid acquisition at beta scale.
- Live streaming as a growth plan.
- In-app auto-install of updates.

## Suggested order if time is short

If you can only do a few things this month:

1. Make the current tester loop honest: known issues, sheet, brief, Wave 0
   verification.
2. Fix folder drag or keep the beta Splice-only.
3. Align public claims with the app.
4. Stand up the one-page site and stable download.
5. Record one demo and cut one clip.
6. Start LLC and EIN paperwork so banking is ready before money.

Everything else in the phase files still matters. Those six items unblock
the rest.

## Related docs

- [DEVELOPMENT_ROADMAP.md](../DEVELOPMENT_ROADMAP.md) — remaining product work
- [DISTRIBUTION.md](../DISTRIBUTION.md) — signing, notarization, tester install
- [BUGS.md](../BUGS.md) — known defects
- [SETUP.md](../SETUP.md) — developer setup and Splice database paths
- [ADR 03](../adr/03_splice_db_direct_read.md) — local Splice catalog read
- [ADR 07](../adr/07_audio_file_preservation.md) — optional audio cache, not a
  launch claim unless it ships
- [ADR 18](../adr/18_first_run_onboarding_flow.md) — first-run WelcomeFlow
