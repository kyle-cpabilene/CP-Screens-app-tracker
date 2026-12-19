# CP Screens

Our church's presentation app for the booth Mac. It shows lyrics, scripture, sermon slides, media and
announcements on three screens: audience, stage confidence monitor and livestream. All three go out of a
Blackmagic DeckLink Duo 2.

CP Screens is a modified version of Churchfront Screens (Apache License 2.0; see [NOTICE](NOTICE)). Churchfront
LLC doesn't make, endorse or support it. Our changes are listed in [CHANGELOG.md](CHANGELOG.md) under
"CP Screens". The main change: our build includes DeckLink output.

## Booth

| | |
|---|---|
| Mac | M4 Mac mini, 16 GB, macOS Tahoe 26 |
| Card | DeckLink Duo 2 in a Thunderbolt PCIe chassis |
| SDI out 1 | Audience screen |
| SDI out 2 | Stage confidence monitor: chords, lyrics, sermon notes, clock |
| SDI out 3 | Livestream lower thirds, into the ATEM |
| SDI out 4 | Optional: the livestream's key signal, if the ATEM uses fill and key instead of a chroma key |

To set it up, follow [docs/03-morning-setup.md](docs/03-morning-setup.md) step by step.

## What it does

- **Services:** songs, sermons, scripture and announcements in a service order, with arrangements, chord charts
  and notes. Planning Center plans import directly, and the KJV Bible is built in.
- **Screens and looks:** each screen shows its own layers (media, slide, announcements, overlays, messages). A
  look decides what each screen shows. For example, the stream gets lower thirds while the room gets full-screen
  lyrics.
- **Stage display:** the current and next slide, chords, notes, clock and timers, for the band and the pastor.
- **Outputs:** the DeckLink Duo 2 (fill and key included), plus displays and NDI.
- **Show mode for volunteers:** a simple panel for Sunday. Edit mode is for building the service during the week.
  Setup mode is where the patch bay lives.
- **Macros and MIDI:** buttons that run several commands, a MIDI note map, Lightkey, OSC, RossTalk and HTTP
  control, and a web remote for phones.
- **Claude:** a connector lets Claude build a Sunday (songs, sermon slides from the pastor's notes, the service
  order, looks) and run the screens when asked. Every change can be undone.
- **Bringing the old library over:** imports ProPresenter 7 and 6 libraries and playlists, Keynote, SongSelect,
  ChordPro and plain text. See [docs/02-propresenter-import-instructions.md](docs/02-propresenter-import-instructions.md).

## Building on the Mac

This needs Xcode 26 from the App Store. Open it once to accept the license. The app can't be built on Linux or
Windows.

1. **DeckLink SDK headers.** Download the **Desktop Video SDK** from
   [blackmagicdesign.com/developer](https://www.blackmagicdesign.com/developer/) (it asks you to fill in a short form)
   and unzip it. Then run this with the folder you unzipped:

   ```bash
   Tools/install_decklink_sdk.sh ~/Downloads/"Blackmagic DeckLink SDK 15.0"
   ```

   The headers belong to Blackmagic, so git ignores them.
2. **Desktop Video driver.** Install it from [blackmagicdesign.com/support](https://www.blackmagicdesign.com/support/),
   allow its system extension in System Settings > Privacy & Security, then restart.
3. **Build:**

   ```bash
   Tools/make_app.sh release
   ```

   This makes `Release/CP Screens.app`. Drag it to Applications.

Without the SDK headers the app still builds and runs, but DeckLink screens say output isn't built in.

To try changes on a throwaway library, so the real one is never touched:

```bash
CUESCREENS_LIBRARY=/tmp/screens-test "$(swift build --show-bin-path)/CueScreens"
```

Self-tests are in `Tools/dev/run_selftests.sh`. The GitHub build (`.github/workflows/build.yml`) runs only when it's
started by hand from the Actions tab, because macOS runners use a lot of Actions minutes.

## Library

The library lives in `~/Documents/CP Screens`; to use another folder, pick it in Settings > Library and Backups.
Song lyrics are covered by the church's CCLI license, so the library stays on the Mac and out of this repository.
Media files are never committed.

## Connecting Claude

The connector (`cuescreens-mcp`) is a small local server. It passes Claude's requests to the running app on the
same Mac and never talks to other computers.

- **Claude desktop:** in CP Screens, go to Settings > Connections > Add to Claude. Or run `Tools/make_mcpb.sh` and
  open `Connector/CueScreens.mcpb`.
- **Claude Code:** build it with the command below, then add the binary as a stdio server named `cp-screens`.

  ```bash
  swift build -c release --product cuescreens-mcp
  ```

Before deleting anything, starting a stream, or letting a macro or slide send to a new device or web address, the
app asks the operator first.

## Project layout

| Folder | What |
|---|---|
| `Sources/CueScreens` | The app (SwiftUI and AppKit): Model, Engine, Render, Output, Control, Sync, Import, Assistant, UI. |
| `Sources/CueScreens/SelfTests` | Self-tests, compiled into debug builds only. |
| `Sources/CueScreensMCP` | The Claude connector. |
| `Sources/DeckLinkBridge` | Blackmagic output, built when the SDK headers are in `Vendor/DeckLinkSDK/include`. |
| `Sources/NDIBridge` | NDI in and out, loaded at run time. |
| `Tools` | Build and packaging scripts ([Tools/README.md](Tools/README.md)). |
| `docs` | Our requirements, import and booth setup notes. |

The module and executable are still named `CueScreens`, the upstream working name. Keeping it makes later
upstream fixes easier to bring in.

## License

Apache 2.0. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). Churchfront is a registered trademark of Churchfront
LLC, and ProPresenter is a registered trademark of Renewed Vision, LLC. Blackmagic Design, DeckLink and ATEM are
trademarks of Blackmagic Design, and Planning Center and CCLI are trademarks of their owners. They are named only
to say what CP Screens works with.
