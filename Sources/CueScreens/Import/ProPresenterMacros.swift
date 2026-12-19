import Foundation

/// CP Screens: ProPresenter 7's macros (Configuration/Macros) and audience
/// looks (Configuration/Workspace), brought over with the church's own
/// workspace. Both files are only read, never changed.
///
/// Field numbers come from the community ProPresenter 7 protobuf definitions
/// (github.com/greyshirtguy/ProPresenter7-Proto, MIT, version 21.4) and were
/// checked against this church's own files:
///
///     MacrosDocument   2 macros
///     Macro            1 uuid {1 string}, 2 name, 3 color {1 r, 2 g, 3 b floats}, 4 actions
///     Action           2 name, 4 delay (seconds), 6 enabled, 9 type,
///                      26 clear {2 layer}, 32 communication, 37 look, 40 macro
///     Communication    1 device {2 name}, 5 MIDI {1 state (0 on, 1 off), 2 channel, 3 note, 4 velocity}
///     Look / macro ref 1 element {1 uuid {1 string}, 2 name}
///     Workspace        1 screens, 2 audience looks
///     Screen           1 name, 2 type (1 audience, 2 stage), 7 uuid
///     Audience look    1 uuid, 2 name, 3 screen looks
///     Screen look      1 screen uuid, 2 props, 3 live video, 4 background, 7 slide,
///                      9 announcements, 10 props layer, 11 messages
///
/// ProPresenter's UUIDs are kept as this app's ids, so a slide that fires a
/// ProPresenter macro (`ProPresenterImport.slide`) runs the imported one.
enum ProPresenterMacros {
    struct Found {
        var macros: [Macro] = []
        var looks: [Look] = []
        var notes: [String] = []
    }

    /// Reads both files. `screens` are this app's screens, which ProPresenter's
    /// screens are matched to: by the same name first, then a stream-like name
    /// to the stream screen and the first other audience screen to the audience.
    static func read(workspace: URL, screens: [ScreenConfig]) -> Found {
        var found = Found()
        let config = workspace.appendingPathComponent("Configuration")
        if let data = try? Data(contentsOf: config.appendingPathComponent("Workspace")) {
            let read = Self.looks(PBMessage(data), screens: screens)
            found.looks = read.0
            found.notes += read.1
        }
        if let data = try? Data(contentsOf: config.appendingPathComponent("Macros")) {
            let known = Set(found.looks.map(\.id))
            for m in PBMessage(data).messages(2) {
                let read = Self.macro(m, looks: known)
                if let made = read.0 { found.macros.append(made) }
                found.notes += read.1
            }
        }
        return found
    }

    /// Adds what isn't here yet. A macro or look whose id is already in the
    /// show is left alone, so importing again never undoes the operator's changes.
    @MainActor
    static func importInto(workspace: URL) -> [String] {
        let store = Store.shared
        let found = read(workspace: workspace, screens: store.show.screens)
        let haveLooks = Set(store.show.looks.map(\.id)), haveMacros = Set(store.show.macros.map(\.id))
        let newLooks = found.looks.filter { !haveLooks.contains($0.id) }
        let newMacros = found.macros.filter { !haveMacros.contains($0.id) }
        if !newLooks.isEmpty || !newMacros.isEmpty {
            store.editShow { show in
                show.looks += newLooks
                show.macros += newMacros
            }
        }
        var lines: [String] = []
        if !found.looks.isEmpty || !found.macros.isEmpty {
            var line = "ProPresenter: \(newMacros.count) macro\(newMacros.count == 1 ? "" : "s") and \(newLooks.count) look\(newLooks.count == 1 ? "" : "s") added"
            let kept = (found.macros.count - newMacros.count) + (found.looks.count - newLooks.count)
            if kept > 0 { line += ", \(kept) already here left alone" }
            lines.append(line + ". Check each look's screens and each macro's MIDI port.")
        }
        return lines + found.notes
    }

    // MARK: Looks

    private static let streamName = try! NSRegularExpression(pattern: "stream|live|broadcast|key|lower|record", options: .caseInsensitive)
    private static func streamLike(_ name: String) -> Bool {
        streamName.firstMatch(in: name, range: NSRange(name.startIndex..., in: name)) != nil
    }

    static func looks(_ workspace: PBMessage, screens: [ScreenConfig]) -> ([Look], [String]) {
        struct PPScreen { var uuid: String; var name: String }
        let ppAudience = workspace.messages(1).compactMap { s -> PPScreen? in
            guard s.int(2) != 2, let u = s.at(7)?.string(1) else { return nil }   // stage screens aren't in looks
            return PPScreen(uuid: u.uppercased(), name: s.string(1) ?? "")
        }
        // Which ProPresenter screen each of this app's audience screens follows.
        let ours = screens.filter { $0.role == .audience }
        var follows: [UUID: String] = [:]
        for s in ours {
            if let same = ppAudience.first(where: { $0.name.caseInsensitiveCompare(s.name) == .orderedSame }) { follows[s.id] = same.uuid }
        }
        let ppStream = ppAudience.first { streamLike($0.name) }
        let ppMain = ppAudience.first { $0.uuid != ppStream?.uuid }
        let ourStream = ours.first { streamLike($0.name) }
        let ourMain = ours.first { $0.id != ourStream?.id }
        if let s = ourStream, follows[s.id] == nil, let p = ppStream { follows[s.id] = p.uuid }
        if let s = ourMain, follows[s.id] == nil, let p = ppMain { follows[s.id] = p.uuid }

        var notes: [String] = []
        if !ours.isEmpty && follows.isEmpty { notes.append("ProPresenter looks: no screen here matched ProPresenter's screens, so each look shows everything until you set it") }
        let looks = workspace.messages(2).compactMap { l -> Look? in
            guard let u = l.at(1)?.string(1), let id = UUID(uuidString: u) else { return nil }
            var look = Look(id: id, name: nonEmpty(l.string(2)) ?? "Look")
            let byScreen = Dictionary(l.messages(3).compactMap { sl in sl.at(1)?.string(1).map { ($0.uppercased(), sl) } }, uniquingKeysWith: { a, _ in a })
            for (screen, pp) in follows {
                guard let sl = byScreen[pp] else { continue }
                // Proto3 leaves false out, so a missing switch is off.
                func on(_ n: Int) -> Bool { sl.bool(n) ?? false }
                var layers = Set<Layer>()
                if on(4) || on(3) { layers.insert(.media) }
                if on(7) { layers.insert(.slide) }
                if on(9) { layers.insert(.announcements) }
                if on(10) || on(2) { layers.insert(.props) }
                if on(11) { layers.insert(.messages) }
                look.screens[screen] = ScreenLook(layers: layers)
            }
            return look
        }
        return (looks, notes)
    }

    // MARK: Macros

    /// What a ProPresenter action is, for the note when it doesn't come over.
    private static let kinds: [Int: String] = [
        16: "library item", 17: "playlist item", 18: "blend mode", 19: "transition", 20: "media", 21: "value",
        22: "effects", 23: "slide", 24: "background", 25: "timer", 26: "clear", 27: "stage layout", 28: "prop",
        29: "mask", 30: "message", 32: "device command", 33: "screen configuration", 34: "presentation",
        36: "external presentation", 37: "look", 38: "audio input", 39: "slide destination", 40: "macro",
        41: "clear group", 42: "transport control", 43: "capture",
    ]

    static func macro(_ m: PBMessage, looks: Set<UUID>) -> (Macro?, [String]) {
        guard let u = m.at(1)?.string(1), let id = UUID(uuidString: u) else { return (nil, []) }
        let name = nonEmpty(m.string(2)) ?? "Macro"
        var made = Macro(id: id, name: name)
        if let c = m.message(3) {
            made.color = RGBA(r: clamp(c.double(1)), g: clamp(c.double(2)), b: clamp(c.double(3)))
        }
        var notes: [String] = []
        // ProPresenter delays each action from the start; here steps run in order, so delays become waits.
        let actions = m.messages(4).enumerated()
            .filter { $0.element.bool(6) ?? false }
            .sorted { ($0.element.double(4) ?? 0, $0.offset) < ($1.element.double(4) ?? 0, $1.offset) }
            .map(\.element)
        var at = 0.0
        for a in actions {
            let step = Self.action(a, macro: id, looks: looks)
            guard let converted = step.action else {
                notes.append("Macro \(name): \(step.skipped ?? "a step") didn't come over")
                continue
            }
            let delay = max(0, a.double(4) ?? 0)
            if delay > at + 0.001 { made.actions.append(.wait(delay - at)) }
            at = max(at, delay)
            made.actions.append(converted)
        }
        return (made, notes)
    }

    private static func action(_ a: PBMessage, macro own: UUID, looks: Set<UUID>) -> (action: Action?, skipped: String?) {
        if let com = a.message(32) {
            let device = nonEmpty(com.message(1)?.string(2))
            guard let midi = com.message(5) else { return (nil, "\(device ?? "device") command (only MIDI comes over)") }
            let off = midi.int(1) == 1
            return (.sendMIDI(port: device ?? "", kind: off ? .noteOff : .noteOn,
                              channel: min(16, max(1, midi.int(2) ?? 1)),   // ProPresenter's channels are 1 to 16
                              number: min(127, max(0, midi.int(3) ?? 0)),
                              value: min(127, max(0, midi.int(4) ?? 0))), nil)
        }
        if let look = a.message(37) {
            guard let u = look.at(1, 1)?.string(1), let id = UUID(uuidString: u), looks.contains(id) else {
                return (nil, "look \(nonEmpty(look.message(1)?.string(2)) ?? "that isn't in the workspace")")
            }
            return (.setLook(id), nil)
        }
        if let clear = a.message(26) {
            switch clear.int(2) ?? 0 {
            case 0: return (.clearAll, nil)
            case 1: return (.stopAudio, nil)
            case 2, 3: return (.clear(.media), nil)
            case 4: return (.clear(.props), nil)
            case 5: return (.clear(.slide), nil)
            case 7: return (.clear(.messages), nil)
            default: return (nil, "clear logo")
            }
        }
        if let call = a.message(40) {
            guard let u = call.at(1, 1)?.string(1), let id = UUID(uuidString: u) else { return (nil, "macro with no id") }
            // A macro that runs itself would never stop.
            if id == own { return (nil, "a step that runs this same macro") }
            return (.macro(id), nil)
        }
        let kind = a.fields.map(\.number).first { kinds[$0] != nil }.flatMap { kinds[$0] }
        return (nil, nonEmpty(a.string(2)) ?? kind ?? "a step")
    }

    private static func clamp(_ v: Double?) -> Double { min(1, max(0, v ?? 0)) }
    private static func nonEmpty(_ s: String?) -> String? {
        guard let t = s?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty else { return nil }
        return t
    }
}
