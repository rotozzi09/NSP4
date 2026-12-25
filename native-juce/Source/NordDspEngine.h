#pragma once

#include "NordState.h"
#include "Sf2Engine.h"
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_dsp/juce_dsp.h>
#include <array>
#include <atomic>

namespace nord {

struct SectionFxParams {
    bool fxOn = true;

    bool mod1On = false;
    int mod1Type = 1; // 0=RM, 1=TREM, 2=A-PAN, 3=A-WAH, 4=WAH, 5=PUMP
    float mod1Rate = 0.42f;
    float mod1Amt = 0.35f;

    bool mod2On = false;
    int mod2Type = 0; // 0=CHOR, 1=FLANG, 2=PHAS, 3=VIBE, 4=ENS, 5=SPIN
    float mod2Rate = 0.32f;
    float mod2Amt = 0.40f;

    bool ampOn = false;
    int ampModel = 3; // 0=SMALL, 1=JC, 2=TWIN, 3=ROTARY, 4=LP, 5=HP
    float ampDrive = 0.25f;
    float ampBass = 0.5f;
    float ampMid = 0.5f;
    float ampTreble = 0.5f;
    float ampMidFreq = 0.5f;

    bool delayOn = false;
    float delayMs = 340.0f;
    float delayFb = 0.30f;
    float delayWet = 0.22f;
    bool delayPingPong = true;
    int delayFilter = 0; // 0=off, 1=hp, 2=lp, 3=bp
    bool delayAnalog = false;

    bool compOn = false;
    float compAmt = 0.28f;
    bool compFast = false;

    bool reverbOn = false;
    int reverbType = 3; // 0=ROOM, 1=BOOTH, 2=SPRING, 3=STAGE, 4=HALL, 5=CATH
    float reverbWet = 0.28f;
    bool reverbBright = true;
};

struct LiveParamsSnapshot {
    float masterLevel = 0.85f;
    float bpm = 112.0f;

    // Organ
    bool organOn = false;
    bool organHasSample = false;
    float organLevel = 0.86f;
    int organModel = 0;
    std::array<float, 9> drawbars { 8.f, 8.f, 8.f, 0.f, 0.f, 0.f, 0.f, 0.f, 4.f };
    int percussion = 2; // 0=off, 1=2nd, 2=3rd
    bool percSoft = false;
    bool percFast = true;
    int organVibrato = 0; // 0=off, 1..6=V1,V2,V3,C1,C2,C3
    bool rotaryOn = false;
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
    int pianoTouch = 1; // 0=heavy, 1=medium, 2=light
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
    bool synthFilterOn = true;
    int synthFilterType = 0; // 0=lp12, 1=lp24, 2=hp, 3=bp
    float cutoff = 0.65f;
    float resonance = 0.16f;
    float filterEnv = 0.35f;
    float attack = 0.04f;
    float decay = 0.40f;
    float release = 0.35f;
    float unison = 0.45f;
    bool arpOn = false;

    // Legacy flat Effects (focused section / DAW automation / factory programs)
    bool mod1On = false;
    int mod1Type = 1; // 0=RM, 1=TREM, 2=A-PAN, 3=A-WAH, 4=WAH, 5=PUMP
    float mod1Rate = 0.42f;
    float mod1Amt = 0.35f;

    bool mod2On = false;
    int mod2Type = 0; // 0=CHOR, 1=FLANG, 2=PHAS, 3=VIBE, 4=ENS, 5=SPIN
    float mod2Rate = 0.32f;
    float mod2Amt = 0.40f;

    bool ampOn = false;
    int ampModel = 3; // 0=SMALL, 1=JC, 2=TWIN, 3=ROTARY, 4=LP, 5=HP
    float ampDrive = 0.25f;
    float ampBass = 0.5f;
    float ampMid = 0.5f;
    float ampTreble = 0.5f;
    float ampMidFreq = 0.5f;

    bool delayOn = false;
    float delayMs = 340.0f;
    float delayFb = 0.30f;
    float delayWet = 0.22f;
    bool delayPingPong = true;
    int delayFilter = 0; // 0=off, 1=hp, 2=lp, 3=bp
    bool delayAnalog = false;

    bool compOn = false;
    float compAmt = 0.28f;
    bool compFast = false;

    bool reverbOn = false;
    int reverbType = 3; // 0=ROOM, 1=BOOTH, 2=SPRING, 3=STAGE, 4=HALL, 5=CATH
    float reverbWet = 0.28f;
    bool reverbBright = true;

    // Independent per-section Layer FX chains: 0=Organ, 1=Piano, 2=Synth
    std::array<SectionFxParams, 3> sectionFx {};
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

struct EqBiquad {
    float b0 = 1.0f, b1 = 0.0f, b2 = 0.0f, a1 = 0.0f, a2 = 0.0f;
    float z1 = 0.0f, z2 = 0.0f;

    void reset() noexcept { z1 = 0.0f; z2 = 0.0f; }

    float process(float x) noexcept {
        const float y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        return y;
    }
};

struct SectionFxChain {
    // Mod 1 & Mod 2 phases & filter states
    double mod1Phase = 0.0;
    double pumpPhase = 0.0;
    double mod2Phase = 0.0;
    float wahEnv = 0.0f;
    float wahZ1L = 0.0f, wahZ2L = 0.0f;
    float wahZ1R = 0.0f, wahZ2R = 0.0f;
    std::array<float, 4> phaserApL {};
    std::array<float, 4> phaserApR {};

    // Amp/EQ 3-band filters & Delay feedback filters
    EqBiquad eqBassL, eqBassR, eqMidL, eqMidR, eqTrebleL, eqTrebleR;
    float ampFiltZ1L = 0.0f, ampFiltZ2L = 0.0f;
    float ampFiltZ1R = 0.0f, ampFiltZ2R = 0.0f;
    float delayLpL = 0.0f, delayLpR = 0.0f;
    float delayHpL = 0.0f, delayHpR = 0.0f;

    // Stereo Delay Lines (max 2 seconds)
    juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Linear> delayL { 192000 };
    juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Linear> delayR { 192000 };

    // Mod 2 Chorus DSP (also supports Flanger / Ensemble delay timing)
    juce::dsp::Chorus<float> chorus;

    // Compressor & Reverb
    juce::dsp::Compressor<float> compressor;
    juce::dsp::Reverb reverb;

    // Per-section stereo scratch buffer
    juce::AudioBuffer<float> buf;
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
    void processSectionFx(SectionFxChain& fx,
                          juce::AudioBuffer<float>& secBuf,
                          int numSamples,
                          const SectionFxParams& p,
                          float bpm);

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

    // Rotary speaker + Organ scanner vibrato LFO phase
    double rotaryLfoPhase_ = 0.0;
    float rotaryCurrentHz_ = 6.2f;
    double organVibPhase_ = 0.0;

    // 3 independent Layer FX chains (0=Organ, 1=Piano, 2=Synth)
    std::array<SectionFxChain, 3> fxChains_ {};

    // Arpeggiator state
    std::array<bool, 128> arpHeldNotes_ {};
    int arpStepSamples_ = 0;
    int arpCursor_ = 0;
    int currentArpMidi_ = -1;
};

} // namespace nord
