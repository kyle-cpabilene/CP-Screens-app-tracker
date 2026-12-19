# CP Screens

The church's own presentation app for the booth Mac. It runs three screens through the Blackmagic DeckLink Duo 2:

| Screen | Output | What it shows |
|---|---|---|
| **Audience** | DeckLink SDI | Lyrics, sermon slides and announcements over backgrounds, plus the logo |
| **Stage** | DeckLink SDI | Confidence monitor: lyrics with chords, the next slide, sermon notes, a timer, the clock and messages from the booth |
| **Livestream** | DeckLink SDI → ATEM | Lower thirds and a lyric bar on a solid key color (green by default) for the ATEM chroma keyer |

It pulls services from **Planning Center**, imports the existing **ProPresenter** library, and lets **Claude** build services from a chat. Volunteers get **Simple Mode**: one service, big buttons, nothing they can break. Full Mode is PIN-locked.

- **Setting it up at church:** [docs/03-morning-setup.md](docs/03-morning-setup.md)
- **Requirements and decisions:** [docs/01-requirements-checklist-and-interview.md](docs/01-requirements-checklist-and-interview.md)
- **ProPresenter import:** [docs/02-propresenter-import-instructions.md](docs/02-propresenter-import-instructions.md)

## Running the show

**Show** tab: choose the service, then click any slide, or use the keys below.

| Key | Action |
|---|---|
| Space, → , ↓, Page Down | Next slide (moves on to the next item at the end) |
| ←, ↑, Page Up | Previous slide |
| F1 | Clear words (the background stays) |
| F2 | Clear background |
| F3 | Clear all |
| F4 | Logo |
| B | Black |

A wireless presenter clicker works too, because it sends Page Up and Page Down.

The stage message box sends a red banner to the stage screen only. The timer counts down on the stage screen.

## Where things live

- **Library:** `~/Documents/CP Screens` holds songs, presentations, services, `media-catalog.json` and `settings.json`, all as JSON files. Back up this folder. To use a different folder, set the `CP_SCREENS_LIBRARY` environment variable.
- **Songs** are ChordPro text: `[G]Amazing [C]grace`, section names on their own line, and a blank line between slides. Chords show only on the stage screen. Songs are transposed to the key set for each service.
- **Media** stays wherever it already is, such as the ProPresenter media bin. CP Screens only links to it.
- **The library is not in git**, because song lyrics are CCLI-licensed.

## Claude connector

Claude can read and edit the library through a local MCP server:

- It can list, create and edit services, songs and presentations.
- It can search the media catalog.
- It can import Planning Center plans.

Every change Claude makes appears in the app with a yellow **Review** bar and a "Looks good" button. Claude can never change what is on screen. It is also blocked from editing the service that is on air, meaning the service a slide has been taken from.

**Claude Desktop:** in Settings → Developer → Edit Config, add this to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "cp-screens": {
      "command": "/opt/homebrew/bin/node",
      "args": ["/Users/<you>/CP-Screens-app-tracker/dist/main/mcp/stdio.js"]
    }
  }
}
```

Use the output of `which node` for `command` and your real clone path in `args`. Restart Claude Desktop afterwards.

**Claude Code**, run in the clone folder:

```bash
claude mcp add cp-screens -- node "$PWD/dist/main/mcp/stdio.js"
```

Things you can ask Claude:

- "Import this Sunday's plan from Planning Center and tell me what's missing."
- "Make the sermon slides for 'Open Doors' from these notes, with a lower third for Pastor Mike."
- "Do Way Maker in A, and end with the chorus twice."

## Development

```bash
npm install          # on a Mac this also builds the DeckLink module
npm start            # build and run
npm test             # unit tests
npm run typecheck
npm run package:mac  # build a .app into release/
```

The code is laid out like this:

| Folder | Contents |
|---|---|
| `src/core` | Models, ChordPro, the show logic (`deck.ts`), the library store, the Planning Center client and the ProPresenter importer. Plain TypeScript, unit-tested. |
| `src/main` | The Electron main process: windows, IPC, outputs and DeckLink output through [macadam](https://github.com/Streampunk/macadam). |
| `src/renderer` | The React operator UI (`operator.html`) and the output screens (`output.html?screen=audience`, `stage` and `livestream`). |
| `src/mcp` | The Claude connector. |
| `proto/` | ProPresenter 7 protobuf definitions (MIT, from the community ProPresenter7-Proto project). |

How DeckLink output works: each screen renders in an offscreen Electron window at the output resolution. Every painted frame, in BGRA, is sent to its DeckLink output with macadam's `displayFrame`. If macadam isn't built, or a device can't be opened, that screen opens as a normal window instead, and Settings shows why.

`npm install` runs `scripts/build-decklink.js`, which fixes a compile error in macadam 2.0.18 with current Node and Electron headers and then rebuilds it for Electron. Run it again with `npm run rebuild:decklink`.
