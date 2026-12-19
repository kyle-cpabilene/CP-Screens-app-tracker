# CP Screens: Requirements Checklist and Interview Form

CP Screens is a church presentation app of our own. It works the way ProPresenter and Churchfront-style screen tools work, but it has its own name, look and code. It drives three outputs through a Blackmagic DeckLink Duo, and it pulls service plans, songs, lyrics and chords from Planning Center.

This document has two parts:

1. **Checklist**: what I need from you (hardware, accounts, files) and what gets built, in order.
2. **Interview form**: questions whose answers change what gets built. Fill it in and send it back, or answer in chat.

---

## Part 1: Checklist

### A. What I need from you

**Hardware and the booth computer**
- [ ] The exact DeckLink model: **DeckLink Duo 2** (4 SDI connectors) or the **original DeckLink Duo** (2 SDI). This decides how many outputs we get and whether a key+fill pair is possible.
- [ ] The booth computer: Mac or Windows, model, CPU, GPU, RAM, OS version, and whether it is Intel or Apple Silicon.
- [ ] Blackmagic **Desktop Video** drivers installed, and the version number.
- [ ] What each SDI output plugs into (projector or TV through a converter, video switcher, stage TV, streaming encoder).
- [ ] Output resolution and frame rate for each screen (for example 1080p29.97, 1080p59.94, 1080i59.94).
- [ ] Remote access to that computer during development (Claude Code's Remote Control or another way) so I can test real DeckLink output. This cloud session cannot see your hardware.

**Planning Center**
- [ ] A Planning Center **Personal Access Token**, or permission to register an **OAuth app** (needed if more than one person will sign in).
- [ ] The Services service types we use (for example "Sunday 9am", "Sunday 11am", "Youth").
- [ ] One or two real sample plans to test with.
- [ ] Where your chords and lyrics live today: arrangement lyrics/chord charts in PCO, ChordPro files, PDFs, OnSong, SongSelect, or ProPresenter files.

**Content samples**
- [ ] 5 to 10 songs in their current format (lyrics and chords).
- [ ] One sermon slide deck in the format your pastor uses (Keynote, PowerPoint, Google Slides, PDF, or notes).
- [ ] Your current lower-third designs, logos, fonts and brand colors.
- [ ] Photos or screenshots of what your screens look like today, including the stage screen.
- [ ] Your CCLI license number (shown on lyric slides, and used for usage reporting).
- [ ] Which Bible translations you need, and whether you hold licenses for them.

### B. What gets built (phased)

**Phase 0: Foundations**
- [ ] Pick the app platform (my recommendation: Electron + TypeScript + React, with a native DeckLink module), confirmed by your answers below.
- [ ] Project setup, build, tests, auto-update and crash logging.
- [ ] Local library database (songs, presentations, media, themes, plans).

**Phase 1: Outputs (the hardest part, so it goes first)**
- [ ] DeckLink output module: list devices, pick an output per screen, set the video mode, send frames with steady timing.
- [ ] Three screen renderers: **Audience**, **Livestream**, **Stage**.
- [ ] Key+fill (alpha) output for livestream lower thirds, if your hardware and switcher support it, otherwise a fallback (chroma background, NDI with alpha, or a clean graphics feed).
- [ ] Fallback outputs to the computer's own HDMI/DisplayPort for testing without the DeckLink.
- [ ] Output health indicator (frame drops, device missing).

**Phase 2: The operator screen**
- [ ] Main window: library, service plan, slide grid, live preview of each output.
- [ ] Click or arrow-key to go live; Clear buttons per layer (slides, media, props/overlays, audio, messages).
- [ ] Layers: background media, slide text, lower thirds/props, messages, and a "logo" or blank look.
- [ ] "Looks" (presets that say what each screen shows: audience gets lyrics over video, livestream gets lyrics as a lower third, stage gets chords).
- [ ] Transitions (cut, fade, and a few more).
- [ ] Keyboard shortcuts and a "panic/clear all" button.

**Phase 3: Songs, lyrics and chords**
- [ ] Song editor with sections (Verse 1, Chorus, Bridge, Tag) and an arrangement order.
- [ ] One song source, several renderings: lyrics only for audience/livestream, chords over lyrics for stage.
- [ ] Importers: plain text, ChordPro, Planning Center arrangements, and any of OnSong / SongSelect / OpenLyrics / ProPresenter files you use.
- [ ] Automatic slide splitting (lines per slide), transpose and capo for the stage view.
- [ ] Copyright and CCLI line on the last or first slide.

**Phase 4: Planning Center**
- [ ] Sign in to Planning Center.
- [ ] Browse service types and upcoming plans.
- [ ] Import a plan as a service playlist: songs (with the chosen arrangement and key), headers, items, notes, media attachments.
- [ ] Match PCO songs to the local library, and create local songs from PCO lyrics/chord charts when missing.
- [ ] Re-sync when the plan changes, and show what changed.
- [ ] Optional: write back (for example, mark a song as used for CCLI reporting).

**Phase 5: Stage screen (confidence monitor)**
- [ ] Layouts: current slide, next slide, chords, section name, clock, countdown/service timers, notes, and a message line from the booth.
- [ ] Sermon mode: current point and next point, speaker notes, elapsed and remaining time.
- [ ] Layout editor so you can arrange these blocks.

**Phase 6: Livestream lower thirds**
- [ ] Lower-third templates (lyrics bar, speaker name and title, scripture reference, announcement).
- [ ] Animated in and out, using your brand.
- [ ] Separate timing from the audience screen when needed.

**Phase 7: Sermons, Bible, media, announcements**
- [ ] Sermon slide import (PDF/PowerPoint/Keynote export), and quick text slides.
- [ ] Scripture lookup and slides for licensed translations.
- [ ] Media playback: video backgrounds, countdown videos, announcements loop, audio cues.

**Phase 8: Control and integration**
- [ ] Remote control from a phone or tablet on the church network.
- [ ] Stream Deck (through Bitfocus Companion) and MIDI control.
- [ ] Optional: control of an ATEM switcher or other gear.

**Phase 9: Rehearsal and go-live**
- [ ] A full rehearsal on the real hardware with a real Sunday plan.
- [ ] A backup plan if the app or the computer fails during a service.
- [ ] A short operator guide for volunteers.

---

## Part 2: Interview form

Answer whatever you can; "not sure" is a fine answer. Questions are in order of how much they change the build.

### 1. Why and who

1. What is making you want your own app instead of ProPresenter or another existing tool? (Cost, missing features, workflow, something else?)
2. Who will run it on Sunday: staff, trained volunteers, or brand-new volunteers? How many different operators?
3. What would make this a failure even if it technically works? (For example: "a volunteer can't figure it out", "it ever drops the stage screen mid-song".)
4. Is this only for your church, or might other churches use it later?
5. Is there a date you need it running by? Would you run it alongside your current software for a few weeks first?

### 2. Hardware and outputs

6. Which DeckLink: **Duo 2** or the **original Duo**? Any other Blackmagic gear (ATEM switcher, converters, HyperDeck)?
7. Booth computer: Mac or Windows? Model and year?
8. **Audience screen**: what displays it (projector, LED wall, TVs)? Resolution? Does it get SDI from the DeckLink through a converter, or could it come straight from the computer's HDMI?
9. **Livestream screen**: where does this output go?
   - [ ] Into a video switcher (which one?) that keys it over the camera
   - [ ] Into streaming software (OBS, vMix, Resi, BoxCast, other?)
   - [ ] Straight to an encoder
10. For lower thirds, does your switcher take **key + fill** (two SDI signals), or do you use a green/black background, or NDI?
11. **Stage screen**: what displays it (TV on the floor, TV at the back of the room, a tablet)? How far from the band and pastor?
12. Do you need more outputs later (lobby TVs, a second stage screen, a kids' room)?
13. What frame rate does the rest of your video system run at?

### 3. Running a service

14. Walk me through a typical Sunday from the booth: what's on each screen before service, during worship, announcements, sermon, and the close?
15. During worship, should the livestream show the same lyrics as the audience screen but styled as a lower third, or sometimes something different?
16. Do you use video or motion backgrounds behind lyrics? Where do you get them?
17. Do you use countdown timers, walk-in loops, announcement slides?
18. Do you trigger anything else from slides (lights, audio, the switcher, recordings)?
19. Do you need to send a quick message to the stage screen ("2 minutes", "repeat chorus")?
20. Do you ever run two services at once or have more than one campus?

### 4. Songs, lyrics and chords

21. Where do your songs live today, and in what format? (Attach a few examples.)
22. Who maintains songs: the worship leader, a tech person, both?
23. Should the stage screen show chords **over the lyrics** (chord chart style), a number chart, or lyrics only with a chord row?
24. Do musicians need transposing or capo on the stage screen? Different keys per service?
25. How many lines of lyrics per slide do you like for audience and for livestream?
26. Should the arrangement (verse/chorus order) come from Planning Center, or be set in the app?
27. Do you use CCLI SongSelect? Do you want the app to help with CCLI usage reporting?

### 5. Planning Center

28. Which Planning Center products do you use? (Services for sure; anything else?)
29. Should the app only **read** from Planning Center, or also **write** back (song usage, notes, attachments)?
30. Who should be able to sign in: one shared church account, or each operator?
31. Do your PCO plans carry song keys, arrangements, chord charts, and media attachments today?
32. If someone changes the plan Sunday morning, should the app update automatically or ask first?

### 6. Sermons and scripture

33. How does your pastor give you sermon content (slides file, notes doc, PCO item notes, email)?
34. Does the pastor want their notes, the next point, and a timer on the stage screen?
35. Which Bible translations do you show?

### 7. Look and feel

36. Share your logo, fonts, colors, and any existing lower-third designs.
37. Show me two or three screen setups (from any church or app) you love, and one you dislike.
38. Light or dark operator interface? Any accessibility needs for operators (large text, color-blind-safe)?

### 8. Control and reliability

39. Do you want to control slides from a phone or tablet? From a Stream Deck? From MIDI (a keyboard player advancing slides)?
40. Is the booth computer on the internet during service? On a church network with other devices?
41. What should happen if something fails mid-service (app crash, DeckLink unplugged)? How fast must it recover?
42. Do you need multiple operator computers sharing the same library, or one machine?

### 9. Scope check

43. Of everything above, which three things must work on day one? Which can wait?
44. Anything ProPresenter or similar tools do that you *don't* want, because it confuses volunteers?

---

## Notes and early findings

- **Hardware access:** DeckLink output can only be tested on the computer with the card in it. I'll write and unit-test the code here; real output testing needs your booth machine connected (or you running test builds).
- **DeckLink Duo 2 vs Duo:** the Duo 2 has four independent SDI connectors, so Audience + Stage + Livestream fill + Livestream key all fit on one card. The original Duo has two, so one screen would need to come from the computer's HDMI or a second card.
- **SDI only:** the DeckLink outputs SDI, not HDMI. Projectors and TVs usually need an SDI-to-HDMI converter (for example, Blackmagic Micro Converter).
- **Planning Center:** the Services API exposes service types, plans, items, songs and arrangements (including lyrics, chord charts and sequence), and attachments. That covers schedule import and lyric/chord import.
- **Original, not a copy:** CP Screens will work the way these apps work, but it won't reuse their names, icons, artwork or exact screen designs.

---

## Answers so far

- **Video card:** Blackmagic DeckLink Duo 2, in a Thunderbolt PCIe chassis.
- **Booth computer:** Mac mini, M4 chip, 16 GB RAM, 512 GB SSD (Mac only, Apple Silicon).
- **SDI outputs:** three are used: Audience screen, Stage display, Livestream. The fourth connector is free.
- **Livestream:** the Livestream SDI goes into an ATEM switcher, which chroma keys it over the cameras. The app draws lower thirds on a solid key color (color to be set in the app). Key+fill on the free 4th connector stays a later option.
- **Why build it:** to save the cost of commercial presentation software, and to customize it to fit our church's specific needs.
- **Main pain point:** our current software is a juggernaut to train volunteers on. Ease of training is the top customization goal.

## What ProPresenter reviewers complain about (to design against)

From a web review of Capterra, G2, Software Advice and forum posts (December 2026). Overall ratings are high (about 4.6/5), so these are the minority complaints, but they line up with our own pain point.

1. **Crashes and instability**, sometimes mid-service, and updates that broke things. The most common complaint.
2. **Slow and heavy**: lag, slow loading, high resource use.
3. **Hard to learn**: overwhelming for new volunteers; version 7 moved and renamed features; the shared library is hard to find things in.
4. **Subscription cost**: too expensive for smaller churches; people prefer paying once.
5. **Weak collaboration**: several people editing a playlist can conflict.
6. **Features lost between versions** (for example, drawing on slides).

Design responses: a simple Sunday "operator mode" separate from the full editing mode; stability first (outputs keep running even if the editor has a problem); no forced update right before service; one place to find things (the service plan from Planning Center); no subscription.

## Claude integration (requested)

- **Ask:** program each service by chatting with Claude in plain language ("build Sunday's service from Planning Center, use the blue lyric theme, add the baptism video after the second song").
- **Proposed approach (to confirm):** the app includes a built-in **MCP connector**, so Claude (in the Claude desktop app on the booth Mac, or Claude Code) can read and edit the app's library, songs, themes and service playlists. It runs on your existing Claude plan, so there's no separate API bill.
- **Later option:** a chat panel inside the app that calls the Claude API directly, for volunteers who don't use the Claude app. Needs an Anthropic API account and is billed per use.
- **Safety rule:** Claude changes the plan being prepared, never what's live on screen. Changes show up as a draft you approve before service.
- **Note:** Claude already has Planning Center access in this workspace, so it can read the plan and songs straight from PCO when building a service.

## Two modes (decided)

- **Full Mode** (staff, during the week): edit and build slides, songs, themes, looks and service plans. Import from Planning Center. Program by chatting with Claude.
- **Simple Mode** (Sunday volunteer): click through a ready plan. No editing.

Proposed Simple Mode details (to confirm):
- Shows only today's service: the plan down the left, big slide thumbnails in the middle, a preview of the three screens, and large Clear buttons.
- Next/previous by click, arrow keys, spacebar or a clicker.
- Allowed: jump to any item, skip an item, send a short message to the stage screen, clear or blank the screens.
- Not allowed: editing text, changing themes, deleting anything.
- Switching to Full Mode needs a PIN. The app can open in Simple Mode on Sunday mornings.

## Starting library: import from ProPresenter (requested)

- **Ask:** bring the current ProPresenter library (songs, presentations, playlists, media bin, themes) in as the starting library, to keep building on.
- **Songs and presentations** (`.pro` files) get converted to CP Screens' own open song format: sections, arrangement order, lyrics, and chords where ProPresenter has them. Missing chords can come from Planning Center chord charts.
- **Media bin:** video and image files stay on the Mac (too large for git). The import builds a catalog of them (folders, names, length, location) and links them to the slides that use them.
- **Playlists** become services; **themes and looks** are converted where they map cleanly and listed where they don't.
- The repository is private. Song lyrics are covered by your CCLI license and must stay private.
- **Getting the files here (to choose):** share the ProPresenter folder from the booth Mac through Remote Control (preferred), or zip the non-media files and upload them.

## Build status (Dec 19, 2026)

Built and tested off-site:

- Three outputs (Audience, Stage, Livestream), with DeckLink output and a window fallback.
- Full Mode and PIN-locked Simple Mode.
- Song, presentation and service editors.
- Planning Center import and re-sync.
- ProPresenter importer.
- Claude connector, with edits held for review and the on-air service locked.
- Looks, macros and MIDI out (Dec 19): macros run from buttons, service items, song sections and slides, and ProPresenter macros and looks are imported.

Still to check at church: DeckLink output on the real Duo 2, MIDI to the lighting app, the ProPresenter import on the real library, live Planning Center calls, and the ATEM key. See [03-morning-setup.md](03-morning-setup.md).
