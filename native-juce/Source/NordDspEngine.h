#pragma once

#include "NordState.h"
#include "Sf2Engine.h"
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_dsp/juce_dsp.h>
#include <array>
#include <atomic>

namespace nord {

struct LiveParamsSnapshot {
    float masterLevel = 0.85f;
    float bpm = 112.0f;

    // Organ
    bool organOn = true;
    bool organHasSample = false;
    float organLevel = 0.86f;
    int organModel = 0;
    std::array<float, 9> drawbars { 8.f, 8.f, 8.f, 0.f, 0.f, 0.f, 0.f, 0.f, 4.f };
    int percussion = 2; // 0=off, 1=2nd, 2=3rd
    bool rotaryOn = true;
    int rotarySpeed = 2; // 0=stop, 1=slow, 2=fast
    float rotaryDrive = 0.24f;

    // Piano
    bool pianoOn = false;
    bool pianoLayerA = true;
    bool pianoLayerB = false;
    bool pianoHasSampleA = false;
    bool pianoHasSampleB = false;
    float pianoLevel = 0.72f;
    float pianoLevelA = 0.72f;
    float pianoLevelB = 0.72f;
    int pianoCat = 0;
    float pianoBright = 0.55f;
    bool stringRes = true;
    bool pianoSoftRelease = false;

    // Synth
    bool synthOn = false;
    bool synthLayerA = true;
    bool synthLayerB = false;
    bool synthLayerC = false;
    bool synthHasSampleA = false;
    bool synthHasSampleB = false;
    bool synthHasSampleC = false;
    float synthLevel = 0.65f;
    float synthLevelA = 0.65f;
    float synthLevelB = 0.65f;
    float synthLevelC = 0.65f;
    bool synthSamplesA = false;
    bool synthSamplesB = false;
    bool synthSamplesC = false;
    int synthWave = 0;
    float cutoff = 0.65f;
    float resonance = 0.16f;
    float filterEnv = 0.35f;
    float attack = 0.04f;
    float decay = 0.40f;
    float release = 0.35f;
    float unison = 0.45f;
    bool arpOn = false;

    // Effects
    bool mod1On = false;
    int mod1Type = 1;
    float mod1Rate = 0.42f;
    float mod1Amt = 0.35f;

    bool mod2On = false;
    int mod2Type = 0;
    float mod2Rate = 0.32f;
    float mod2Amt = 0.40f;

    bool ampOn = true;
    int ampModel = 3;
    float ampDrive = 0.25f;

    bool delayOn = false;
    float delayMs = 340.0f;
    float delayFb = 0.30f;
    float delayWet = 0.22f;
    bool delayPingPong = true;

    bool compOn = true;
    float compAmt = 0.28f;

    bool reverbOn = true;
    int reverbType = 3;
    float reverbWet = 0.28f;
};

struct Voice {
    bool active = false;
    bool held = false;
    int midiNote = 60;
    float velocity = 0.8f;

    // Organ phases for 9 drawbars + percussion
    std::array<double, 9> organPhases {};
    double percPhase = 0.0;
    float percEnv = 0.0f;

    // Piano phases + envelope
    std::array<double, 4> pianoPhases {};
    float pianoEnv = 0.0f;
    float pianoHammerEnv = 0.0f;
    bool pianoReleasing = false;

    // Synth phases (4 unison saws/waves) + ADSR + Filter
    std::array<double, 4> synthPhases {};
    float synthEnv = 0.0f;
    int synthStage = 0; // 0=idle, 1=attack, 2=decay, 3=release
    float synthFilterZ1 = 0.0f;
    float synthFilterZ2 = 0.0f;
};

class NordDspEngine {
public:
    static constexpr int kMaxVoices = 24;

    NordDspEngine() = default;

    void prepare(double sampleRate, int maxBlockSize);
    void reset();

    void setSf2Target(Sf2SectionKind section,
                      std::shared_ptr<const Sf2Bank> bank,
                      int bankNum,
                      int presetNum);

    void handleMidiMessage(const juce::MidiMessage& msg);
    void process(juce::AudioBuffer<float>& buffer,
                 juce::MidiBuffer& midiMessages,
                 const LiveParamsSnapshot& params);

private:
    Voice* allocateVoice(int midiNote);
    void noteOn(int midiNote, float velocity, const LiveParamsSnapshot& params);
    void noteOff(int midiNote);
    void updateArpeggiator(int numSamples, const LiveParamsSnapshot& params);

    double sampleRate_ = 44100.0;
    std::array<Voice, kMaxVoices> voices_ {};
    bool sustainPedalDown_ = false;
    float pitchBendRatio_ = 1.0f;

    // SoundFont 2 multi-layer sample targets & voice pool (PianoA/B, SynthA/B/C, Organ)
    juce::CriticalSection sf2TargetLock_;
    std::array<Sf2LayerTarget, 6> sf2Targets_ {};
    std::array<Sf2LayerTarget, 6> audioSf2Targets_ {};
    Sf2VoicePool sf2Pool_;
    std::vector<float> sf2OrganL_, sf2OrganR_, sf2PianoL_, sf2PianoR_, sf2SynthL_, sf2SynthR_;
    LiveParamsSnapshot lastSnapshot_ {};

    // Rotary speaker LFO phase
    double rotaryLfoPhase_ = 0.0;
    float rotaryCurrentHz_ = 6.2f;

    // Mod 1 & Mod 2 LFO phases
    double mod1Phase_ = 0.0;
    double mod2Phase_ = 0.0;

    // Stereo Delay Lines (max 2 seconds)
    juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Linear> delayL_ { 192000 };
    juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Linear> delayR_ { 192000 };

    // Mod 2 Chorus DSP
    juce::dsp::Chorus<float> chorus_;

    // Compressor & Reverb
    juce::dsp::Compressor<float> compressor_;
    juce::dsp::Reverb reverb_;

    // Arpeggiator state
    std::array<bool, 128> arpHeldNotes_ {};
    int arpStepSamples_ = 0;
    int arpCursor_ = 0;
    int currentArpMidi_ = -1;
};

} // namespace nord
