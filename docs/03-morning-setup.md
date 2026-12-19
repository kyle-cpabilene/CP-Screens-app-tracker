# Setting Up CP Screens on the Booth Mac

Work through this list in order. Steps 1–4 take about 20 minutes, mostly downloads. ProPresenter can stay installed and keep working alongside CP Screens. The two apps can't use the DeckLink outputs at the same time, so quit ProPresenter before step 5.

## 1. Install the tools (once)

- [ ] **Blackmagic Desktop Video**: install the latest version from blackmagicdesign.com/support (DeckLink family), then restart the Mac. If macOS asks, allow the system extension in System Settings → Privacy & Security.
- [ ] **Xcode command line tools**: run `xcode-select --install` in Terminal. They are needed to build the DeckLink module.
- [ ] **Node.js 22 LTS or newer**: use the macOS installer from nodejs.org, or run `brew install node`. Check it with `node -v`.
- [ ] **Git**: comes with the Xcode tools.

## 2. Set up the DeckLink Duo 2

- [ ] Open **Blackmagic Desktop Video Setup**. The Duo 2 shows up as four devices, *DeckLink Duo (1)* to *(4)*, one for each SDI connector.
- [ ] Under each device's **Connector mapping**, make sure the three connectors you have cabled are **outputs**.
- [ ] Note which device feeds which cable. In Settings, CP Screens lists the devices in the same order.
- [ ] Set the **video format** to match the ATEM. Most US setups use 1080p29.97. The ATEM's video standard must match, or the key input shows no signal.

## 3. Get the app

```bash
cd ~
git clone https://github.com/kyle-cpabilene/CP-Screens-app-tracker.git
```

```bash
cd ~/CP-Screens-app-tracker
git checkout claude/gifted-curie-f5hgpu
```

```bash
npm install
```

At the end of `npm install`, look for one of these lines:

- **`CP Screens: DeckLink module built for Electron.`** This is what you want.
- **`the DeckLink module did not build`**. The app still runs, but its screens open as windows. Copy the error output above that line into a Claude Code session on this Mac. The most common cause is missing Desktop Video or Xcode tools; fix it and run `npm run rebuild:decklink`.

## 4. Start it

```bash
npm start
```

The operator window opens. On first launch the library folder `~/Documents/CP Screens` is created.

## 5. Assign the outputs

In **Settings → Outputs**, set the following:

- [ ] **Audience**: DeckLink, the device cabled to the projector or LED processor
- [ ] **Stage**: DeckLink, the device cabled to the stage monitor
- [ ] **Livestream**: DeckLink, the device cabled to the ATEM
- [ ] **Video format**: the same as the ATEM, for example 1080p29.97
- [ ] Click **Restart outputs**. Each output should show *DeckLink device N, running*.

If a screen shows *window (…)*, the reason is in brackets. You can also run a screen as a window on an HDMI display for testing.

## 6. Key the livestream on the ATEM

- [ ] In **Settings → Look**, check the **Key color**. The default is pure green, `#00ff00`.
- [ ] On the ATEM, set an upstream key to **Chroma** (or Advanced Chroma), with the CP Screens input as both fill and key source. Then sample the green.
- [ ] Take a sermon slide that has a lower third, and a song slide. The lyric bar and lower third should sit cleanly over the cameras.
- [ ] If the edges fringe, try a darker bar color or raise the bar opacity in Settings, then adjust the ATEM's key settings.

## 7. Connect Planning Center

- [ ] Create a **Personal Access Token** at api.planningcenteronline.com/oauth/applications.
- [ ] In **Settings → Planning Center**, paste its **Application ID** and **Secret**, then click **Save**. The secret stays on this Mac and is never shown again.
- [ ] **Import** tab: pick **Sunday Service**, then the Dec 20 plan, then **Import**.

Song lyrics and chords come from the ProPresenter library (step 8). Planning Center's chord charts are mostly empty, so songs that aren't in ProPresenter come in flagged for review.

## 8. Import the ProPresenter library

- [ ] Quit ProPresenter. The import only reads its files, but this avoids catching a file mid-save.
- [ ] **Import** tab → **Choose ProPresenter folder…** → pick the ProPresenter folder. It's usually `~/Documents/ProPresenter`. If you can't find it, open ProPresenter → Settings → General → Library location.
- [ ] Read the summary, then open `~/Documents/CP Screens/import-report.md` for songs without chords and anything that didn't convert.
- [ ] Re-import the Planning Center plan (**Update from Planning Center**) so it links to the imported songs.

## 9. Check Sunday's service

- [ ] **Services** tab: every item should have slides. A warning means the song isn't in the library or isn't linked; choose it from the drop-down.
- [ ] Set each song's **key** and **section order** if Planning Center didn't have them.
- [ ] **Show** tab: step through the whole service once and watch all three screens.
- [ ] Check the stage screen chords in the worship leader's key.

## 10. Set up Simple Mode for volunteers

- [ ] **Settings → Simple Mode**: type a **New Full Mode PIN** and click **Set PIN**. Set **Open in Simple Mode** to Yes if volunteers will start the app.
- [ ] Click **Switch to Simple Mode**. To get back, use **Full Mode 🔒** and enter the PIN.
- [ ] The F-keys (F1 to F4) need **fn** on a Mac keyboard. Alternatively, turn on System Settings → Keyboard → "Use F1, F2, etc. keys as standard function keys". The on-screen buttons work either way.

## 11. Set up MIDI to lighting

- [ ] **A lighting app on the same Mac:** open Audio MIDI Setup → Window → Show MIDI Studio, double-click **IAC Driver**, and tick **Device is online**. In the lighting app, pick the same IAC bus as its MIDI input.
- [ ] **A lighting console or another computer:** use a USB MIDI interface, or a network MIDI session from Audio MIDI Setup → Network.
- [ ] In **Macros & Looks → MIDI**, choose the default output, then send a test note. The lighting app should see it, and the log shows what was sent.
- [ ] After the ProPresenter import, open each imported macro, for example "Lights: …", and check its MIDI steps. The output port name comes from ProPresenter's MIDI device name. If it doesn't match a port on this Mac, the default output is used and the log says so.
- [ ] Check the imported **looks**. ProPresenter's screen setup doesn't map one-to-one, so tick the layers you want on each screen.
- [ ] Mark the macros volunteers should have as **Button in Simple Mode**.

## 12. Connect Claude (optional)

See **Claude connector** in the [README](../README.md).

## If something goes wrong during a service

| Problem | Fix |
|---|---|
| A screen froze or went black | Menu **Outputs → Restart outputs**. The live slide comes back. |
| The app crashed | Run `npm start` again. The next upcoming service loads automatically. |
| DeckLink outputs won't come up | Quit ProPresenter and any other app that uses the DeckLink, then restart outputs. |
| Lights don't respond | Macros & Looks → MIDI: check that the port is listed and send a test note. Make sure the IAC Driver is online and that ProPresenter isn't also sending on the same notes. |
