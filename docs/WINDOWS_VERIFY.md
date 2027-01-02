# Windows install verification

Run this checklist on a Windows PC **before** sending a friends build. Use an account
that has never had this repo's dev environment installed.

Artifact: `release/windows/SampleGraph_<version>_x64-setup.exe`

## Install and launch

- [ ] SmartScreen warning (if unsigned): More info, Run anyway, installer completes.
- [ ] SampleGraph launches without a console error dialog.
- [ ] About/version matches the file you built.

## First run and data path

- [ ] WelcomeFlow appears on an empty library.
- [ ] `samplegraph.db` is created under `%APPDATA%\SampleGraph\`.

## Library population

- [ ] **Splice** (if installed): Search finds
      `%LOCALAPPDATA%\SpliceSettings\users\default\*\sounds.db`.
- [ ] Splice import finishes with a populated graph and sonic similarity layout.
- [ ] **Drag-in**: Drop a folder of WAV/AIFF from File Explorer; import completes.
- [ ] Classifier-colored nodes appear when ONNX models shipped correctly.

## Core loops

- [ ] Click a node to audition playback.
- [ ] Filters and presets change the graph.
- [ ] Drag a sample from the graph into your DAW (Ableton, FL Studio, or similar).
- [ ] Quit and relaunch: library persists.

## Uninstall

- [ ] Uninstall removes the app from Settings/Apps.
- [ ] Optional: note whether `%APPDATA%\SampleGraph\` remains for manual cleanup.

Record blockers with Windows version, DAW, and steps to reproduce before sending the
build to friends.