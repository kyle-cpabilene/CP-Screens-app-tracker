# ProPresenter Library Import

The importer is now part of CP Screens. You don't need to convert anything by hand.

## In the app

**Import** tab → **Choose ProPresenter folder…** → pick the ProPresenter folder. CP Screens suggests `~/Documents/ProPresenter` or `~/Library/Application Support/RenewedVision/ProPresenter` if one exists.

## From Terminal

```bash
npm run import:propresenter -- "$HOME/Documents/ProPresenter"
```

Either way you get:

- **Songs**, with lyrics, chords (where ProPresenter has them), sections, arrangements, key, CCLI number and background.
- **Presentations** (sermons, announcements, countdowns), with slide text, speaker notes and media.
- **Services**, one for each ProPresenter playlist.
- **A media catalog** of the media bin. Files stay where they are and are not copied.
- **A report**, `import-report.md` in the library folder, listing songs without chords and anything that didn't convert.

Running the import again updates what it imported before, matched by ProPresenter's IDs. It does not make duplicates. Your Planning Center links and the backgrounds you chose are kept.

## Rules

- The importer only reads ProPresenter's files. It never writes, moves or deletes anything there.
- Media files stay on the Mac. They are never copied into git.
- Song lyrics are covered by the church's CCLI license. The library lives in `~/Documents/CP Screens` on the Mac, not in this repository.

## If something doesn't import

Send the import report and one sample `.pro` file that didn't convert to a Claude Code session. The decoder (`src/core/propresenter.ts`) was built from the community ProPresenter 7 protobuf definitions (version 21.4, in `proto/`) and tested on generated files. It has not yet been tested on this church's real files.
