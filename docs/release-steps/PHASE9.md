# Phase 9. Pricing, checkout, and delivery

Do this after legal pages exist and the company bank account can receive
payouts. Direct download is the right channel: the app reads local library
paths and Splice data outside a Mac App Store sandbox.

Parent index: [ROAD_TO_RELEASE.md](ROAD_TO_RELEASE.md).
Previous: [PHASE8.md](PHASE8.md).
Next: [PHASE10.md](PHASE10.md).

## 9.1 Offer

- [ ] Choose the launch offer: one-time license, not a subscription.
- [ ] Set a price in the range you can defend. Earlier planning put a
      focused Mac v1 around $49 as an easy buy and $69 to $79 once
      first-run feels solid.
- [ ] Decide what the license includes: current major version, 1.x updates,
      one or more machines. If Windows ships at public launch, say whether
      one license covers both platforms.
- [ ] Decide paid major upgrades later, versus free lifetime updates.
      Write the customer-facing promise in one sentence.
- [ ] Create a beta-tester or launch discount if you promised one.
- [ ] Write a 14-day or 30-day refund window you can honor.

## 9.2 Payments

- [ ] Choose a merchant of record or checkout stack that can handle cards,
      receipts, refunds, and sales-tax complexity for downloadable software.
      Common options include Paddle, Lemon Squeezy, Gumroad, or Stripe with
      your own tax process.
- [ ] Open the seller account in the LLC name.
- [ ] Connect payouts to the business bank account.
- [ ] Complete identity and business verification.
- [ ] Add the product, price, license terms, and refund policy.
- [ ] Buy the product yourself with a real card in test or live mode and
      walk the full path: pay, receipt, download, install.
- [ ] Confirm refunds work.
- [ ] Save processor fee notes for bookkeeping.

## 9.3 License and download delivery

- [ ] Decide whether launch needs license keys or a simple paid download
      is enough. Keys help if you care about casual sharing; they also add
      support load.
- [ ] If you use keys, implement activation or a clear honor-system license
      and write down how lost keys are recovered.
- [ ] After payment, send a receipt and a download link that does not
      depend on a DM you have to write by hand.
- [ ] Keep the paid build signed and notarized, same pipeline as beta.
- [ ] Put version, checksum, and system requirements on the download page.

## 9.4 Updates without a subscription

- [ ] Decide the update channel: manual download from the site, or an
      in-app "update available" check against a static URL.
- [ ] If you add an update check, keep it optional and privacy-light. The
      app must keep working offline. Do not turn the update check into
      usage telemetry.
- [ ] Write release notes for every public build.
- [ ] Keep models inside the installer, or document a manual model download
      if you later shrink the DMG.
- [ ] Plan how a customer on last year's build hears about a security or
      install-breaking fix.

Beta update delivery stays manual. See the decision in [PHASE1.md](PHASE1.md).

## 9.5 Tax and compliance after the first sale

- [ ] Learn whether your merchant of record collects sales tax or VAT for
      you. If not, ask the CPA what you must collect.
- [ ] Save monthly payout reports.
- [ ] Reconcile processor payouts to the bank account.
- [ ] Calendar quarterly estimated taxes if that applies to you.
