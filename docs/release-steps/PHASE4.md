# Phase 4. Website, domain, and waitlist

Start this during Wave 1. The site is the home for invites, the latest DMG,
known issues, and later the paid download. One page is enough to begin.

Parent index: [ROAD_TO_RELEASE.md](ROAD_TO_RELEASE.md).
Previous: [PHASE3.md](PHASE3.md).
Next: [PHASE5.md](PHASE5.md).

## 4.1 Name, domain, and accounts

- [ ] Confirm the public product name: SampleGraph.
- [ ] Search the web, social handles, and trademark databases for collisions.
- [ ] Register a domain you can say out loud. Turn on registrar lock and
      two-factor authentication.
- [ ] Create a company or product email on that domain
      (`hello@`, `support@`, `beta@`).
- [ ] Create or reserve handles on the platforms you will actually use.
      Skip platforms you will not post on.
- [ ] Put domain, email, and hosting logins in a password manager.

## 4.2 Site contents for beta

- [ ] Hero: one sentence and a short clip of the 3D graph.
- [ ] What it does: map the library, filter, preview, drag to DAW.
- [ ] Requirements: Apple Silicon, macOS 13.4+, DAW that accepts file drops.
- [ ] Local-first privacy line: samples and library data stay on the machine.
- [ ] Splice line: optional import of the local catalog, not a Splice
      partnership.
- [ ] Closed-beta status and a waitlist form.
- [ ] Waitlist fields: email, Apple Silicon yes/no, DAW, Splice yes/no,
      approximate library size.
- [ ] Direct download path for invited testers, or a private link you can
      rotate.
- [ ] Known issues and current version.
- [ ] Support email.
- [ ] Footer placeholders for privacy policy and terms, even if the full
      legal pages come later.

## 4.3 Hosting and download

- [ ] Host the site on a simple static host.
- [ ] Store DMGs on object storage or the same host, with a stable URL
      such as `/download/latest`.
- [ ] Keep old versions available privately in case a tester needs to roll
      back.
- [ ] Add a checksum or version string next to the download.
- [ ] Confirm the signed DMG downloads and opens from the site on a clean
      Mac.
- [ ] Add basic uptime awareness: you should know if the download link dies.
- [ ] Add privacy-respecting analytics only if you will actually read them.
      Page views and download clicks are enough. Do not add in-app telemetry.

## 4.4 Waitlist operations

- [ ] Connect the form to email you check.
- [ ] Write a waitlist confirmation: thanks, closed beta, what happens next.
- [ ] Invite from the waitlist only after Wave 1 exit criteria are met.
- [ ] Prefer waitlist people who match the current supported path.
