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

## Not brought over

ProPresenter macros and looks don't come over. Set those up again in CP Screens (Show, Looks, and the macro
panel), or ask Claude to build them from a list.

## Rules

- Song lyrics are covered by the church's CCLI license. The library lives in `~/Documents/CP Screens` on the Mac,
  not in this repository.
- Never commit media files.

## If something doesn't import

Start a Claude Code session on this Mac. Send the summary and the name of one `.pro` file that didn't come over.
