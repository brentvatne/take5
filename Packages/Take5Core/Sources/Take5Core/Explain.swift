/// Short sound-design descriptions. They describe what a route does in general terms and never claim more
/// than the stored values show: polyphony depends on the source, not on whether the instrument supports poly pressure.
public enum Explain {
    public static func route(_ r: ModulationRoute, schema: ParameterSchema = .bundled) -> String {
        guard r.isActive, let amount = r.amount else { return "Inactive: no source, no destination or zero amount." }
        let dest = r.destinationName(schema)
        let direction = amount > 0 ? "raises" : "lowers"
        let size = abs(amount) < 32 ? "slightly" : abs(amount) < 80 ? "moderately" : "strongly"
        return "\(sourceBehaviour(r.source ?? 0)) It \(size) \(direction) \(dest.lowercased()) (\(amount > 0 ? "+" : "")\(amount) of ±127). \(destinationEffect(r.destination ?? 0))"
    }

    static func sourceBehaviour(_ s: Int) -> String {
        switch s {
        case 1: "Oscillator 2's audio signal is the modulator, which adds audio-rate tone changes."
        case 2: "Noise is the modulator, which adds random, grainy movement."
        case 3: "LFO 1 moves the target in a repeating cycle."
        case 4: "LFO 2 moves the target in a repeating cycle."
        case 5: "Envelope 1 shapes the target over each note's lifetime."
        case 6: "Envelope 2 shapes the target over each note's lifetime."
        case 7: "Voice spread gives each voice a different fixed offset, which widens the sound."
        case 8: "The pitch bend wheel controls the target as you play."
        case 9: "The mod wheel controls the target as you play."
        case 10: "Pressure (aftertouch) controls the target while keys are held. Whether each voice responds separately depends on the controller and the Take 5 handling of the incoming pressure, not on this route."
        case 11: "Breath control (CC 2) drives the target."
        case 12: "The foot pedal (CC 4) drives the target."
        case 13: "The expression pedal (CC 11) drives the target."
        case 14: "Key velocity sets the target per note: harder playing gives more."
        case 15: "Note number sets the target per note: higher notes give more."
        case 16: "The filter output feeds back as a modulator."
        case 17: "A random value is the modulator."
        case 18: "DC is a constant offset."
        case 19: "The final audio output is the modulator."
        default: "Source \(s)."
        }
    }

    static func destinationEffect(_ d: Int) -> String {
        switch d {
        case 1...5: "Pitch modulation: vibrato, bends or intervals."
        case 6...8: "Shape modulation changes the waveform and its harmonics."
        case 9...14: "Level modulation changes the balance and loudness of the sound sources."
        case 15, 16: "Filter modulation changes brightness and emphasis."
        case 17: "Overdrive modulation changes the amount of distortion."
        case 18: "Panning modulation moves the sound in the stereo field."
        case 19...25: "Effect modulation changes the effect or reverb character."
        case 26...29: "This modulates another modulator."
        case 30...37: "Envelope modulation changes how notes start, decay or end."
        case 38...53: "This scales another modulation slot."
        case 55: "Vintage modulation changes the voice-to-voice variation."
        default: ""
        }
    }

    /// Whether the route's source varies per voice. nil when the guide does not say.
    public static func isPolyphonicSource(_ s: Int) -> Bool? {
        switch s {
        case 4, 5, 6, 14, 15: true  // The guide names LFO 2, envelopes, velocity and note number as poly.
        case 3, 8, 9: false  // The guide names LFO 1, pitch bend and mod wheel as mono.
        default: nil
        }
    }

    /// Sources that come from how the patch is played, for the Expression inspector.
    public static let expressionSources: Set<Int> = [8, 9, 10, 11, 12, 13, 14, 15]
}
