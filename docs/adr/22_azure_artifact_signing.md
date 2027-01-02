# ADR 22: Windows Authenticode via Azure Artifact Signing

## Status

Accepted, not implemented

## Context

Windows beta builds ship as unsigned NSIS `setup.exe` files (ADR 21). Friends and
public users see Microsoft Defender SmartScreen warnings until the installer is
signed with a trusted publisher certificate.

macOS release builds already use Developer ID signing and notarization via `make
build`. Windows has no signing step in the repo today: Tauri's default
`signtool` integration only runs on Windows hosts, while the maintainer path
cross-compiles from macOS (`cargo-xwin`, `make build-windows`).

Signing does not instantly remove all SmartScreen prompts. Since 2024, EV
certificates no longer receive automatic reputation bypass; OV, EV, and cloud
signing all build publisher reputation over time. Signing still identifies the
publisher in the installer UI instead of an anonymous unknown app.

## Decision

When we implement Windows signing, use **Azure Artifact Signing** (formerly Azure
Trusted Signing / Azure Code Signing), not a traditional USB-token OV/EV cert.

- Sign **`SampleGraph.exe`** and the NSIS **`setup.exe`** with RFC 3161 timestamping.
- Wire signing through Tauri `bundle.windows.signCommand` (for example
  `artifact-signing-cli` with `%1` as the file path) so Mac cross-compile can
  sign without Windows-only `signtool`.
- Keep **`make build-windows`** unsigned for local iteration until credentials
  exist; add a separate signed ship target when implementation lands.
- Set **`bundle.publisher`** to the legal identity Microsoft validates for the
  signing account.

Implementation waits until an Azure Artifact Signing account and Entra app
registration credentials are in place. No Makefile, `.env`, or `tauri.conf.json`
signing fields are required until that work starts.

## Rationale

- Microsoft's recommended non-Store code signing path for new desktop apps.
- No hardware token; fits CI and the current Mac-first maintainer workflow.
- Lower ongoing cost than typical OV/EV CA certificates.
- Same SmartScreen reputation model as OV certs for first-download warnings.

## Constraints at implementation time

- Identity verification through Microsoft before certificates issue.
- Geographic eligibility: organizations in US, Canada, EU, and UK; individual
  developers currently limited to US and Canada.
- Entra app registration secrets (`AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`,
  `AZURE_TENANT_ID`) plus Artifact Signing endpoint, account, and certificate
  profile configuration.
- SmartScreen reputation still accumulates over downloads; plan tester
  communication accordingly.

## Alternatives considered

- **OV certificate from a public CA** (DigiCert, Sectigo, SSL.com): worldwide and
  well understood, but HSM/token requirements and higher cost. Fallback if Azure
  eligibility blocks this project.
- **EV certificate**: no longer justified solely for SmartScreen bypass.
- **Microsoft Store**: avoids SmartScreen for Store installs but changes
  distribution model; deferred.

## Consequences

- ADR 21 remains the current shipping path: unsigned NSIS to `release/windows/`.
- [DEVELOPMENT_ROADMAP.md](../DEVELOPMENT_ROADMAP.md) Windows signing stays open
  until a signed `setup.exe` is verified on a clean Windows machine.
- Future work: `.env.example` Azure vars, `make build-windows-signed` (or extend
  `make build`), [DISTRIBUTION.md](../DISTRIBUTION.md) and
  [WINDOWS_VERIFY.md](../WINDOWS_VERIFY.md) updates, Authenticode verify steps.