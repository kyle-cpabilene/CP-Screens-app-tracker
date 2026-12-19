# Setting Up CP Screens on the Booth Mac

Do these steps in order. Steps 1 to 4 are mostly downloads and take about 45 minutes, since Xcode is large.
ProPresenter can stay installed, but only one app can use the DeckLink outputs at a time, so quit ProPresenter
before step 5.

## 1. Install the tools (once)

- [ ] **Xcode 26** from the App Store. Open it once and accept the license. Then check it in Terminal:

  ```bash
  xcode-select -p
  ```

  The path should be inside `Xcode.app`. If it isn't, run this:

  ```bash
  sudo xcode-select -s /Applications/Xcode.app
  ```

- [ ] **Blackmagic Desktop Video** (DeckLink family) from blackmagicdesign.com/support. Restart the Mac when it
  asks. If macOS asks, allow the system extension in System Settings > Privacy & Security.
- [ ] **Blackmagic Desktop Video SDK** from blackmagicdesign.com/developer. It's a short form, then a zip. Unzip it
  in Downloads.

## 2. Set up the DeckLink Duo 2

- [ ] Open **Blackmagic Desktop Video Setup**. The Duo 2 shows as four devices, one per SDI connector.
- [ ] Make the cabled connectors **outputs**: audience, stage, and stream. If you'll use fill and key for the
  stream, make the fourth one an output too (see step 6).
- [ ] Write down which connector feeds which cable.
- [ ] Use the same video format as the ATEM, for example 1080p29.97. If it doesn't match, the ATEM shows no signal.

## 3. Get the code

```bash
git clone https://github.com/kyle-cpabilene/CP-Screens-app-tracker.git ~/CP-Screens-app-tracker
```

```bash
cd ~/CP-Screens-app-tracker && git checkout claude/gifted-curie-f5hgpu
```

If the old Electron version of CP Screens was ever run on this Mac, rename its folder `~/Documents/CP Screens`
(to `CP Screens old`, say) before step 4. The new app keeps its library in a folder with the same name.

## 4. Build the app with DeckLink

Use the SDK folder name you actually unzipped:

```bash
Tools/install_decklink_sdk.sh ~/Downloads/"Blackmagic DeckLink SDK 15.0"
```

```bash
Tools/make_app.sh release
```

The first build takes a few minutes. When it's done, drag `Release/CP Screens.app` to Applications and open it.
The library folder `~/Documents/CP Screens` is created on first launch.

If the build fails, start a Claude Code session on this Mac in `~/CP-Screens-app-tracker` and give it the last 40
lines of the output.

## 5. Patch the three screens

In **Setup** mode, open the screens:

- [ ] **Audience**: DeckLink, the connector cabled to the projector or LED processor.
- [ ] **Stage**: DeckLink, the connector cabled to the stage monitor. Give it a stage layout with current and next
  slide, chords and the clock.
- [ ] **Livestream**: DeckLink, the connector cabled to the ATEM.
- [ ] Set each to the ATEM's format (1080p29.97 unless the ATEM says otherwise).

The DeckLink list names every connector. If it says output isn't built in, step 4 didn't find the headers, so
run `Tools/install_decklink_sdk.sh` again and rebuild. If it says the driver isn't installed, repeat step 1.

## 6. Key the livestream on the ATEM

Pick one way:

**A. Chroma key (three cables, the way you do it now)**
- [ ] Give the livestream screen a look with only the slide and overlay layers, and a lower third theme.
- [ ] In Setup, set that screen's **Background** to **Key green**. The stream then stays green when nothing is up, instead of going black.
- [ ] On the ATEM, set an upstream key to Chroma, with the CP Screens input as both fill and key, then sample
  the green.

**B. Fill and key (four cables, cleaner edges, no green spill)**
- [ ] Cable the fourth Duo 2 connector to a second ATEM input.
- [ ] Send the livestream screen as **Fill and key on two outputs**: fill on connector 3, key on connector 4.
- [ ] On the ATEM, set an upstream key to **Luma**, with fill from input 3 and key from input 4, and turn
  **Pre Multiplied** on.

Either way, take a song slide and a sermon lower third, and check that they sit cleanly over the cameras.

## 7. Connect Planning Center

- [ ] Create a Personal Access Token at api.planningcenteronline.com/oauth/applications.
- [ ] In **Settings > Planning Center**, paste the Application ID and Secret. They're kept in this Mac's keychain.
- [ ] Import this Sunday's plan. Songs are matched to the library by name.

## 8. Bring over the ProPresenter library

See [02-propresenter-import-instructions.md](02-propresenter-import-instructions.md). Then import the Planning
Center plan again so it links to the imported songs.

## 9. Check Sunday's service

- [ ] Every item has slides. Songs have their key and section order.
- [ ] In **Show** mode, step through the whole service once while watching all three screens.
- [ ] Check that the stage screen's chords are in the worship leader's key.

## 10. Set up Show mode for volunteers

- [ ] In Show mode, click **Customize Show**. Set each part to open, locked or hidden. Next, Previous and Clear
  always work.
- [ ] Put the macros volunteers need on the Show panel.

Show mode has no PIN in this version. Volunteers can switch to Edit mode from the mode switch.

## 11. MIDI to lighting

- [ ] **A lighting app on this Mac:** open Audio MIDI Setup > Window > Show MIDI Studio, double-click **IAC
  Driver**, and tick **Device is online**. Pick the same IAC bus in the lighting app.
- [ ] **A console or another computer:** use a USB MIDI interface, or a network MIDI session in Audio MIDI Setup.
- [ ] In **Setup** mode, under MIDI, choose the output. Make a test macro with a MIDI note and run it.
- [ ] The ProPresenter lighting macros (PRE SERVICE, SONG 1 to 4, SERMON Lights, video, Next light Cue) come over
  with the library and send to a MIDI port named **LightKey**. Run one and check that LightKey reacts. If the port
  has another name on this Mac, the log says "no destination named LightKey": change the port in each macro.
- [ ] Open each imported look and check the screens, especially Sermon. In ProPresenter, Sermon showed only media
  on Main Audience and only the slide on Livestream.

## 12. Connect Claude (optional)

In CP Screens, go to **Settings > Connections > Add to Claude**. See the [README](../README.md) for more.

## If something goes wrong during a service

| Problem | Fix |
|---|---|
| An output window closed | **Screens > Reopen Output Windows** |
| The operator window closed | **Window > CP Screens** |
| DeckLink outputs won't come up | Quit ProPresenter and any other app using the DeckLink, then patch the screen again in Setup. |
| Lights don't respond | Check the MIDI output in Setup, and that the IAC Driver is online. |
