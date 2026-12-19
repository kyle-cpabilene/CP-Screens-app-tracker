# CP Screens

CP Screens is our church's modified version of Churchfront Screens (Apache License 2.0). Keep LICENSE and NOTICE,
add a line to CHANGELOG.md under "CP Screens" for each change, and never use the Churchfront name, logo or
artwork as ours. Churchfront's other products (Tracks, Cues, Sync, Director, Lights, CueStack) are named only
where the app works with them.

Booth hardware: an M4 Mac mini with a Blackmagic DeckLink Duo 2 (Thunderbolt PCIe chassis). Three SDI outputs:
audience, stage confidence, and livestream into an ATEM that keys the lower thirds. DeckLink output needs the
SDK headers (`Tools/install_decklink_sdk.sh`, `Vendor/DeckLinkSDK/README.md`). This app builds only on macOS
with Xcode 26; it cannot be built on Linux.

Song lyrics are licensed (CCLI). Keep them out of tests and out of git. Never commit media. Never write into
ProPresenter's folders; import only reads them.

## Clean-room rule (read before any work)

This app is built only from its own ideas and public information. Build only from our own ideas and public information, so nothing in this app can be claimed as copied.

Never:
- Open, unpack, decompile, disassemble, class-dump or read files inside another company's app bundle (strings and localization files, nibs, assets, frameworks, plists), even when the app is installed on this Mac.
- Download, install, update or run a competitor's app to study it, or drive its window with UI scripting.
- Copy code, interface text, icons, images, layouts, sample content or documentation from a competitor, or from leaked or private sources.
- Get around a license check, encryption or DRM, or use content from a service (tracks, lyrics, charts, media) in a way its terms do not allow.
- Use a competitor's private or undocumented APIs.

Allowed:
- Public documentation, published API specs, help articles, product pages and public videos, to learn what a feature does. Describe the behavior in your own words, then design our own version.
- Official, documented integrations and APIs, used as their terms allow.
- Reading files the user created and owns (an exported presentation, a stem folder) to import them. Ask before starting new work that figures out an undocumented file format.
- Public-domain or properly licensed starter and test content. Never real song lyrics in tests.

If a task seems to need anything on the Never list, stop and ask. Note where outside knowledge came from (a doc URL, a user file) in a code comment or the commit message.

## Build and test

- `swift build` (SwiftPM, Swift 5 mode, macOS 14+). `Tools/make_app.sh [debug|release]` makes `Release/CP Screens.app`, ad hoc signed.
- Always test against a throwaway library: `CUESCREENS_LIBRARY=<folder>`. Set every screen's output to none in a test library, so no display gets taken over.
- `CUESCREENS_TOOLTEST=<calls.json>` runs `[[tool, input], ...]` through the assistant's tools without the API, writes `<calls.json>.out`, and quits.
- Self-tests live in `Sources/CueScreens/SelfTests` and compile into debug builds only. `Tools/dev/run_selftests.sh` runs the main suite on a throwaway library; add a check for every fix or feature.
- Comments say what the code does and why. No names, dates or ticket numbers. Record decisions in commit messages and `CHANGELOG.md`.

## Scope

Another company's app is supported only through what it publishes for that purpose:
- Importing a church's own files (`Sources/CueScreens/Import`).
- ProPresenter's published network API (renewedvision.com/propresenter/api, openapi.propresenter.com): following its live slide with GETs (`Sync/ProPresenterFollow.swift`, `Sync/ProPresenterMirror.swift`), and answering the same documented requests on a port of our own so apps built for that API can drive this app (`Control/PresentationAPI.swift`). Build only from the published documentation.
- The MIDI note map's default numbers follow the layout ProPresenter documents in its MIDI settings (`Control/MIDIMapRunner.swift`).

Never read another app's private data or databases (inside its app bundle or sandbox container), and never use undocumented protocols. Any new integration of this kind is off in a new library, reachable from another computer only through NetAccess, and never switched on by Claude (`ObjectTools.operatorOnlyControlKeys`). Ask before adding one.
