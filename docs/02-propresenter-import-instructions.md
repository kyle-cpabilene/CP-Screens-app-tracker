# ProPresenter Library Import: Instructions for the Mac Session

These instructions are for a Claude Code session running **on the booth Mac** (Mac.Lytle), where the ProPresenter folder can be read directly. The result is pushed to this repository so the CP Screens work can continue from it.

## Rules

- **Read only on ProPresenter.** Never write, move, rename or delete anything in the ProPresenter folder or in `~/Library/Application Support/RenewedVision`. Copy files out before working on them.
- **No media files in git.** Videos, images and audio stay on the Mac. Only catalog them.
- Song lyrics are licensed through the church's CCLI license. They go only into this private repository.
- Use the `propresenter` skill, if installed, for decoding ProPresenter 7 `.pro`, playlist, theme and media files (protobuf).
- Work on branch `claude/gifted-curie-f5hgpu` and push there.

## Steps

1. **Find the library.** Locate the ProPresenter folder (often `~/Documents/ProPresenter`), with its Libraries, Playlists, Themes, Media and Configuration folders. Report the ProPresenter version if it can be found.
2. **Inventory.** Count the presentations per library, the playlists, themes, stage layouts, props, macros and media files. Write this to `import/propresenter/inventory.md`.
3. **Keep the originals.** Copy the `.pro` presentation files, playlists and themes (not media) into `import/propresenter/raw/`, keeping their folder structure.
4. **Convert songs.** For every presentation that is a song, write:
   - `library/songs/<slug>.chordpro`: title, artist, key, tempo and CCLI number as ChordPro directives (`{title: }`, `{artist: }`, `{key: }`, `{ccli: }`, `{copyright: }`), then each section as `{start_of_verse: Verse 1}` ... `{end_of_verse}` (chorus, bridge and others the same way), with lyric lines as they appear on the slides. Put chords inline (`[G]Amazing [C]grace`) where ProPresenter stores them. Put a blank line between slides so slide breaks are kept.
   - `library/songs/<slug>.json`: `{ "title", "artist", "copyright", "ccli", "key", "arrangements": [{ "name", "order": ["Verse 1", "Chorus", ...] }], "source": { "file", "uuid", "library" }, "media": [paths of backgrounds used], "notes": [anything not converted] }`.
5. **Convert other presentations** (sermons, announcements, countdowns) to `library/presentations/<slug>.json`: slides in order, with each slide's text, notes, media reference and theme name.
6. **Convert playlists** to `library/services/<slug>.json`: the items in order (song or presentation slug, the arrangement used, headers, media items).
7. **Catalog media.** Write `library/media-catalog.json` with one entry per media bin file: playlist or bin folder, file name, full path on the Mac, type, size, duration and resolution (use `mdls` or `ffprobe` if available), and which presentations use it.
8. **Themes and looks.** Write `library/themes-report.md`: each theme or look, its fonts, sizes, colors, text box positions and backgrounds, and whether it maps cleanly to a simple lyric/lower-third/stage style.
9. **Report.** In `import/propresenter/report.md`, list what converted, what didn't and why, songs with no chords, and any errors.
10. **Commit and push** to `claude/gifted-curie-f5hgpu`. Check that no file over 50 MB and no media file is staged.
