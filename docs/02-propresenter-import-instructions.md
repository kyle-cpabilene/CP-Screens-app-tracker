# Bringing the ProPresenter Library Over

CP Screens reads ProPresenter's own files. It only reads them; it never writes, moves or deletes anything in
ProPresenter's folders.

## In the app

1. In Edit mode, click **Import...** and choose **Import a ProPresenter library**. Pick the ProPresenter folder,
   usually `~/Documents/ProPresenter`. If it isn't there, ProPresenter shows the folder under Settings, General,
   Library location.
2. Read the summary. It lists anything to check before the service.
3. To bring over ProPresenter's playlists, timers and messages too, choose **Bring over ProPresenter's playlists,
   timers and messages** on the same sheet. ProPresenter needs to be open for this, because it's read through
   ProPresenter's network API. Turn the API on in ProPresenter under Settings, Network.

You'll get songs and presentations with their groups, arrangements, slide text, notes, CCLI details and
background media, plus playlists. Media files stay where they are on the Mac.

## Macros and looks

Choose the whole ProPresenter folder (or its Libraries folder) and its macros and looks come over too, from
`Configuration/Macros` and `Configuration/Workspace`:

- **Looks:** which layers each screen shows. ProPresenter's "Main Audience" screen maps to CP Screens' first
  audience screen, and "Livestream" to the screen with "stream" in its name. A screen with the same name as a
  ProPresenter screen follows that one. Stage screens aren't part of a look. Lower third templates in a look don't
  come over; choose them in the look.
- **Macros:** look changes, MIDI notes (to LightKey, on the same channel and note), clears and macros that run other
  macros. Stage layout, slide destination and media steps don't come over; the import lists each one.
- **Slides that run a macro** keep that link, so a song slide still fires its lighting cue.

A macro or look already in CP Screens (from an earlier import) is left alone, so importing again never undoes your
changes. A macro that runs itself is skipped (ProPresenter's "SONG 3" did this), since it would never stop.

## Not brought over

Stage layouts, props and ProPresenter's screen setup. Set those up in CP Screens.

## Rules

- Song lyrics are covered by the church's CCLI license. The library lives in `~/Documents/CP Screens` on the Mac,
  not in this repository.
- Never commit media files.

## If something doesn't import

Start a Claude Code session on this Mac. Send the summary and the name of one `.pro` file that didn't come over.
