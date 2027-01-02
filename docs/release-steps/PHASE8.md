# Phase 8. Legal, licenses, and trust pages

Do this before public paid download. Closed beta can use a short tester
agreement and the privacy note from Phase 1.

This is not legal advice. Have a lawyer review customer-facing terms before
charging money.

Parent index: [ROAD_TO_RELEASE.md](ROAD_TO_RELEASE.md).
Previous: [PHASE7.md](PHASE7.md).
Next: [PHASE9.md](PHASE9.md).

## 8.1 Product legal pages

- [ ] Privacy policy: what the desktop app stores locally, what the website
      collects (waitlist email, analytics), no sale of sample libraries,
      contact for deletion of waitlist data. State that the desktop app does
      not send usage telemetry.
- [ ] Terms of use / EULA for the desktop app: license grant, one-time
      purchase terms, allowed machines, no reverse engineering beyond what
      law allows, no warranty beyond what you can stand behind, limitation
      of liability.
- [ ] Refund policy: window, how to request, what happens to the license.
- [ ] Website terms.
- [ ] Cookie or analytics notice if the site uses trackers.
- [ ] Support and legal contact on every policy page.
- [ ] Have a lawyer review the EULA and privacy policy before charging
      money.

## 8.2 Third-party and platform rights

- [ ] Inventory shipped third-party code and models: Tauri, ONNX Runtime,
      CLAP weights, classifier heads, fonts, icons.
- [ ] Confirm CLAP and other model licenses allow commercial redistribution
      inside the app. ADR 10 records CLAP weights as Apache 2.0; re-check
      the files you actually ship.
- [ ] Add a third-party notices file in the app or on the site.
- [ ] Confirm you have rights to every screenshot, demo sample, and piece
      of music used in marketing. Prefer your own recordings and libraries
      you are allowed to show.
- [ ] Write Splice language carefully: SampleGraph can read a local Splice
      catalog the user already has. It is not affiliated with, endorsed by,
      or part of Splice. Do not use Splice logos without permission.
- [ ] Keep drag-in plus local analysis as a full path if Splice changes
      `sounds.db` or objects to the integration.
- [ ] Do not market the app as a way to keep Splice files after a
      subscription ends unless the optional audio cache from ADR 07 is
      actually shipped and you have reviewed the legal implications.

## 8.3 Brand protection

- [ ] Run a trademark search for SampleGraph in software and music-related
      classes.
- [ ] Decide whether to file a trademark now or after launch cash exists.
- [ ] Keep dated evidence of first public use: site, posts, invoices.
- [ ] Add a simple copyright line on the site and in the app about box.

## 8.4 Tester and customer agreements

- [ ] Closed-beta terms: free, as-is, may break, feedback may be used to
      improve the product, testers should not redistribute builds.
- [ ] Decide whether beta testers get a free launch license, a discount,
      or nothing. Write that promise down and keep it.
- [ ] If you collect crash reports later, say so in the privacy policy and
      make them opt-in.
