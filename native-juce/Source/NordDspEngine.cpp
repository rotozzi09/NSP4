#include "NordDspEngine.h"
#include <cmath>
#include <algorithm>

namespace nord {

namespace {
constexpr double kTwoPi = 6.28318530717958647692;
constexpr std::array<double, 9> kDrawbarHarmonicRatios {
    0.5, 1.5, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 8.0
};

inline float fastTanh(float x) noexcept {
    return std::tanh(x);
}

inline double midiToHz(int midiNote) noexcept {
    return 440.0 * std::pow(2.0, (static_cast<double>(midiNote) - 69.0) / 12.0);
}

inline float applyPianoTouchCurve(float velocity, int touch) noexcept {
    const float v = std::clamp(velocity, 0.02f, 1.0f);
    if (touch == 0) return std::pow(v, 1.45f); // Heavy
    if (touch == 2) return std::pow(v, 0.65f); // Light
    return v;                                  // Medium
}

inline void makeLowShelf(EqBiquad& bq, double sampleRate, float freqHz, float gainDb) noexcept {
    if (std::abs(gainDb) < 0.05f) {
        bq.b0 = 1.0f; bq.b1 = 0.0f; bq.b2 = 0.0f; bq.a1 = 0.0f; bq.a2 = 0.0f;
        return;
    }
    const double A = std::pow(10.0, static_cast<double>(gainDb) / 40.0);
    const double w0 = kTwoPi * static_cast<double>(freqHz) / sampleRate;
    const double cosW = std::cos(w0);
    const double sinW = std::sin(w0);
    const double alpha = sinW * 0.70710678;
    const double sqA = std::sqrt(A);
    const double b0 = A * ((A + 1.0) - (A - 1.0) * cosW + 2.0 * sqA * alpha);
    const double b1 = 2.0 * A * ((A - 1.0) - (A + 1.0) * cosW);
    const double b2 = A * ((A + 1.0) - (A - 1.0) * cosW - 2.0 * sqA * alpha);
    const double a0 = (A + 1.0) + (A - 1.0) * cosW + 2.0 * sqA * alpha;
    const double a1 = -2.0 * ((A - 1.0) + (A + 1.0) * cosW);
    const double a2 = (A + 1.0) + (A - 1.0) * cosW - 2.0 * sqA * alpha;
    const double invA0 = 1.0 / a0;
    bq.b0 = static_cast<float>(b0 * invA0);
    bq.b1 = static_cast<float>(b1 * invA0);
    bq.b2 = static_cast<float>(b2 * invA0);
    bq.a1 = static_cast<float>(a1 * invA0);
    bq.a2 = static_cast<float>(a2 * invA0);
}

inline void makeHighShelf(EqBiquad& bq, double sampleRate, float freqHz, float gainDb) noexcept {
    if (std::abs(gainDb) < 0.05f) {
        bq.b0 = 1.0f; bq.b1 = 0.0f; bq.b2 = 0.0f; bq.a1 = 0.0f; bq.a2 = 0.0f;
        return;
    }
    const double A = std::pow(10.0, static_cast<double>(gainDb) / 40.0);
    const double w0 = kTwoPi * static_cast<double>(freqHz) / sampleRate;
    const double cosW = std::cos(w0);
    const double sinW = std::sin(w0);
    const double alpha = sinW * 0.70710678;
    const double sqA = std::sqrt(A);
    const double b0 = A * ((A + 1.0) + (A - 1.0) * cosW + 2.0 * sqA * alpha);
    const double b1 = -2.0 * A * ((A - 1.0) + (A + 1.0) * cosW);
    const double b2 = A * ((A + 1.0) + (A - 1.0) * cosW - 2.0 * sqA * alpha);
    const double a0 = (A + 1.0) - (A - 1.0) * cosW + 2.0 * sqA * alpha;
    const double a1 = 2.0 * ((A - 1.0) - (A + 1.0) * cosW);
    const double a2 = (A + 1.0) - (A - 1.0) * cosW - 2.0 * sqA * alpha;
    const double invA0 = 1.0 / a0;
    bq.b0 = static_cast<float>(b0 * invA0);
    bq.b1 = static_cast<float>(b1 * invA0);
    bq.b2 = static_cast<float>(b2 * invA0);
    bq.a1 = static_cast<float>(a1 * invA0);
    bq.a2 = static_cast<float>(a2 * invA0);
}

inline void makePeakingEq(EqBiquad& bq, double sampleRate, float freqHz, float gainDb, float q = 1.0f) noexcept {
    if (std::abs(gainDb) < 0.05f) {
        bq.b0 = 1.0f; bq.b1 = 0.0f; bq.b2 = 0.0f; bq.a1 = 0.0f; bq.a2 = 0.0f;
        return;
    }
    const double A = std::pow(10.0, static_cast<double>(gainDb) / 40.0);
    const double w0 = kTwoPi * std::clamp(static_cast<double>(freqHz), 40.0, sampleRate * 0.42) / sampleRate;
    const double cosW = std::cos(w0);
    const double sinW = std::sin(w0);
    const double alpha = sinW / (2.0 * std::max(0.25, static_cast<double>(q)));
    const double b0 = 1.0 + alpha * A;
    const double b1 = -2.0 * cosW;
    const double b2 = 1.0 - alpha * A;
    const double a0 = 1.0 + alpha / A;
    const double a1 = -2.0 * cosW;
    const double a2 = 1.0 - alpha / A;
    const double invA0 = 1.0 / a0;
    bq.b0 = static_cast<float>(b0 * invA0);
    bq.b1 = static_cast<float>(b1 * invA0);
    bq.b2 = static_cast<float>(b2 * invA0);
    bq.a1 = static_cast<float>(a1 * invA0);
    bq.a2 = static_cast<float>(a2 * invA0);
}

inline void copyBiquadCoeffs(const EqBiquad& src, EqBiquad& dst) noexcept {
    dst.b0 = src.b0;
    dst.b1 = src.b1;
    dst.b2 = src.b2;
    dst.a1 = src.a1;
    dst.a2 = src.a2;
}
} // namespace

void NordDspEngine::prepare(double sampleRate, int maxBlockSize) {
    sampleRate_ = std::max(8000.0, sampleRate);

    juce::dsp::ProcessSpec spec;
    spec.sampleRate = sampleRate_;
    spec.maximumBlockSize = static_cast<juce::uint32>(std::max(1, maxBlockSize));
    spec.numChannels = 2;

    delayL_.prepare(spec);
    delayR_.prepare(spec);
    delayL_.setMaximumDelayInSamples(static_cast<int>(sampleRate_ * 2.0));
    delayR_.setMaximumDelayInSamples(static_cast<int>(sampleRate_ * 2.0));

    chorus_.prepare(spec);
    chorus_.setCentreDelay(7.0f);
    chorus_.setFeedback(0.22f);
    chorus_.setMix(0.5f);

    compressor_.prepare(spec);
    compressor_.setThreshold(-14.0f);
    compressor_.setRatio(3.5f);
    compressor_.setAttack(10.0f);
    compressor_.setRelease(140.0f);

    reverb_.prepare(spec);

    const size_t bufCap = static_cast<size_t>(std::max(256, maxBlockSize));
    sf2OrganL_.assign(bufCap, 0.0f);
    sf2OrganR_.assign(bufCap, 0.0f);
    sf2PianoL_.assign(bufCap, 0.0f);
    sf2PianoR_.assign(bufCap, 0.0f);
    sf2SynthL_.assign(bufCap, 0.0f);
    sf2SynthR_.assign(bufCap, 0.0f);

    reset();
}

void NordDspEngine::reset() {
    for (auto& v : voices_) {
        v = Voice {};
    }
    sf2Pool_.reset();
    sustainPedalDown_ = false;
    pitchBendRatio_ = 1.0f;
    arpHeldNotes_.fill(false);
    arpStepSamples_ = 0;
    arpCursor_ = 0;
    currentArpMidi_ = -1;
    organVibPhase_ = 0.0;
    mod1Phase_ = 0.0;
    pumpPhase_ = 0.0;
    mod2Phase_ = 0.0;
    wahEnv_ = 0.0f;
    wahZ1L_ = wahZ2L_ = wahZ1R_ = wahZ2R_ = 0.0f;
    phaserApL_.fill(0.0f);
    phaserApR_.fill(0.0f);
    eqBassL_.reset(); eqBassR_.reset();
    eqMidL_.reset(); eqMidR_.reset();
    eqTrebleL_.reset(); eqTrebleR_.reset();
    ampFiltZ1L_ = ampFiltZ2L_ = ampFiltZ1R_ = ampFiltZ2R_ = 0.0f;
    delayLpL_ = delayLpR_ = delayHpL_ = delayHpR_ = 0.0f;
    delayL_.reset();
    delayR_.reset();
    chorus_.reset();
    compressor_.reset();
    reverb_.reset();
}

void NordDspEngine::setSf2Target(Sf2SectionKind section,
                                 std::shared_ptr<const Sf2Bank> bank,
                                 int bankNum,
                                 int presetNum) {
    const size_t idx = static_cast<size_t>(section);
    if (idx >= sf2Targets_.size())
        return;
    const juce::ScopedLock lock(sf2TargetLock_);
    sf2Targets_[idx].bankPtr = std::move(bank);
    sf2Targets_[idx].bankNum = bankNum;
    sf2Targets_[idx].presetNum = presetNum;
}

Voice* NordDspEngine::allocateVoice(int midiNote) {
    for (auto& v : voices_) {
        if (v.active && v.midiNote == midiNote)
            return &v;
    }
    for (auto& v : voices_) {
        if (!v.active)
            return &v;
    }
    // Voice stealing: pick quietest voice
    Voice* quietest = &voices_[0];
    float minScore = 999.0f;
    for (auto& v : voices_) {
        float score = v.pianoEnv + v.synthEnv + (v.held ? 2.0f : 0.0f);
        if (score < minScore) {
            minScore = score;
            quietest = &v;
        }
    }
    return quietest;
}

void NordDspEngine::noteOn(int midiNote, float velocity, const LiveParamsSnapshot& params) {
    auto* v = allocateVoice(midiNote);
    v->active = true;
    v->held = true;
    v->midiNote = midiNote;
    v->velocity = std::clamp(velocity, 0.05f, 1.0f);

    v->percEnv = 1.0f;
    v->pianoEnv = 1.0f;
    v->pianoHammerEnv = 1.0f;
    v->pianoReleasing = false;

    v->synthStage = 1; // Attack
    if (v->synthEnv < 0.01f) {
        v->synthFilterZ1 = 0.0f;
        v->synthFilterZ2 = 0.0f;
    }

    if (params.organOn && audioSf2Targets_[5].bankPtr) {
        sf2Pool_.triggerNote(Sf2SectionKind::Organ,
                             audioSf2Targets_[5].bankPtr,
                             audioSf2Targets_[5].bankNum,
                             audioSf2Targets_[5].presetNum,
                             midiNote,
                             velocity);
    }

    if (params.pianoOn) {
        const float pianoVel = applyPianoTouchCurve(velocity, params.pianoTouch);
        if (params.pianoLayerA && audioSf2Targets_[0].bankPtr) {
            sf2Pool_.triggerNote(Sf2SectionKind::PianoA,
                                 audioSf2Targets_[0].bankPtr,
                                 audioSf2Targets_[0].bankNum,
                                 audioSf2Targets_[0].presetNum,
                                 midiNote,
                                 pianoVel);
        }
        if (params.pianoLayerB && audioSf2Targets_[1].bankPtr) {
            sf2Pool_.triggerNote(Sf2SectionKind::PianoB,
                                 audioSf2Targets_[1].bankPtr,
                                 audioSf2Targets_[1].bankNum,
                                 audioSf2Targets_[1].presetNum,
                                 midiNote,
                                 pianoVel);
        }
    }

    if (params.synthOn) {
        if (params.synthLayerA && params.synthSamplesA && audioSf2Targets_[2].bankPtr) {
            sf2Pool_.triggerNote(Sf2SectionKind::SynthA,
                                 audioSf2Targets_[2].bankPtr,
                                 audioSf2Targets_[2].bankNum,
                                 audioSf2Targets_[2].presetNum,
                                 midiNote,
                                 velocity);
        }
        if (params.synthLayerB && params.synthSamplesB && audioSf2Targets_[3].bankPtr) {
            sf2Pool_.triggerNote(Sf2SectionKind::SynthB,
                                 audioSf2Targets_[3].bankPtr,
                                 audioSf2Targets_[3].bankNum,
                                 audioSf2Targets_[3].presetNum,
                                 midiNote,
                                 velocity);
        }
        if (params.synthLayerC && params.synthSamplesC && audioSf2Targets_[4].bankPtr) {
            sf2Pool_.triggerNote(Sf2SectionKind::SynthC,
                                 audioSf2Targets_[4].bankPtr,
                                 audioSf2Targets_[4].bankNum,
                                 audioSf2Targets_[4].presetNum,
                                 midiNote,
                                 velocity);
        }
    }
}

void NordDspEngine::noteOff(int midiNote) {
    for (auto& v : voices_) {
        if (v.active && v.midiNote == midiNote) {
            v.held = false;
            if (!sustainPedalDown_) {
                v.pianoReleasing = true;
                v.synthStage = 3; // Release
            }
        }
    }
    sf2Pool_.releaseNote(midiNote, sustainPedalDown_);
}

void NordDspEngine::handleMidiMessage(const juce::MidiMessage& msg) {
    if (msg.isNoteOn()) {
        const int note = std::clamp(msg.getNoteNumber(), 0, 127);
        arpHeldNotes_[static_cast<size_t>(note)] = true;
        noteOn(note, msg.getFloatVelocity(), lastSnapshot_);
    } else if (msg.isNoteOff()) {
        const int note = std::clamp(msg.getNoteNumber(), 0, 127);
        arpHeldNotes_[static_cast<size_t>(note)] = false;
        noteOff(note);
    } else if (msg.isSustainPedalOn()) {
        sustainPedalDown_ = true;
    } else if (msg.isSustainPedalOff()) {
        sustainPedalDown_ = false;
        for (auto& v : voices_) {
            if (v.active && !v.held) {
                v.pianoReleasing = true;
                v.synthStage = 3;
            }
        }
        sf2Pool_.releaseSustained();
    } else if (msg.isPitchWheel()) {
        const float norm = (static_cast<float>(msg.getPitchWheelValue()) - 8192.0f) / 8192.0f;
        pitchBendRatio_ = std::pow(2.0f, (norm * 2.0f) / 12.0f);
    } else if (msg.isAllNotesOff() || msg.isAllSoundOff()) {
        reset();
    }
}

void NordDspEngine::updateArpeggiator(int numSamples, const LiveParamsSnapshot& params) {
    if (!params.arpOn || !params.synthOn) {
        if (currentArpMidi_ >= 0) {
            noteOff(currentArpMidi_);
            currentArpMidi_ = -1;
        }
        return;
    }

    const double beatsPerSec = std::max(40.0, static_cast<double>(params.bpm)) / 60.0;
    const int stepLenSamples = std::max(1024, static_cast<int>(sampleRate_ / (beatsPerSec * 4.0)));

    arpStepSamples_ += numSamples;
    if (arpStepSamples_ < stepLenSamples)
        return;
    arpStepSamples_ %= stepLenSamples;

    std::array<int, 32> activeList {};
    int count = 0;
    for (int n = 0; n < 128 && count < 32; ++n) {
        if (arpHeldNotes_[static_cast<size_t>(n)]) {
            activeList[static_cast<size_t>(count++)] = n;
        }
    }

    if (currentArpMidi_ >= 0) {
        noteOff(currentArpMidi_);
        currentArpMidi_ = -1;
    }

    if (count > 0) {
        const int nextNote = activeList[static_cast<size_t>(arpCursor_ % count)];
        arpCursor_ = (arpCursor_ + 1) % count;
        noteOn(nextNote, 0.85f, params);
        currentArpMidi_ = nextNote;
    }
}

void NordDspEngine::process(juce::AudioBuffer<float>& buffer,
                            juce::MidiBuffer& midiMessages,
                            const LiveParamsSnapshot& params) {
    const int numSamples = buffer.getNumSamples();
    const int numChannels = buffer.getNumChannels();
    buffer.clear();

    lastSnapshot_ = params;
    {
        const juce::ScopedTryLock trySf2(sf2TargetLock_);
        if (trySf2.isLocked()) {
            audioSf2Targets_ = sf2Targets_;
        }
    }

    for (const auto metadata : midiMessages) {
        handleMidiMessage(metadata.getMessage());
    }

    updateArpeggiator(numSamples, params);

    const bool organSf2Active = params.organOn && audioSf2Targets_[5].bankPtr != nullptr;
    const bool needOrganSynth = params.organOn && !params.organHasSample && !organSf2Active;

    const bool pianoSf2A = params.pianoOn && params.pianoLayerA && audioSf2Targets_[0].bankPtr != nullptr;
    const bool pianoSf2B = params.pianoOn && params.pianoLayerB && audioSf2Targets_[1].bankPtr != nullptr;
    const bool pianoExpectA = params.pianoLayerA && params.pianoHasSampleA;
    const bool pianoExpectB = params.pianoLayerB && params.pianoHasSampleB;
    const bool needPianoFallback = params.pianoOn &&
                                   ((params.pianoLayerA && !pianoExpectA && !pianoSf2A) ||
                                    (params.pianoLayerB && !pianoExpectB && !pianoSf2B));
    const float pianoFallbackLevel = params.pianoOn
        ? ((params.pianoLayerA && !pianoExpectA && !pianoSf2A ? params.pianoLevelA : 0.0f) +
           (params.pianoLayerB && !pianoExpectB && !pianoSf2B ? params.pianoLevelB : 0.0f))
        : 0.0f;

    const bool synthSf2A = params.synthOn && params.synthLayerA && params.synthSamplesA && audioSf2Targets_[2].bankPtr != nullptr;
    const bool synthSf2B = params.synthOn && params.synthLayerB && params.synthSamplesB && audioSf2Targets_[3].bankPtr != nullptr;
    const bool synthSf2C = params.synthOn && params.synthLayerC && params.synthSamplesC && audioSf2Targets_[4].bankPtr != nullptr;
    const bool synthExpectA = params.synthLayerA && params.synthSamplesA && params.synthHasSampleA;
    const bool synthExpectB = params.synthLayerB && params.synthSamplesB && params.synthHasSampleB;
    const bool synthExpectC = params.synthLayerC && params.synthSamplesC && params.synthHasSampleC;
    const bool needSynthFallback = params.synthOn &&
                                   ((params.synthLayerA && !synthExpectA && !synthSf2A) ||
                                    (params.synthLayerB && !synthExpectB && !synthSf2B) ||
                                    (params.synthLayerC && !synthExpectC && !synthSf2C));
    const float synthFallbackLevel = params.synthOn
        ? ((params.synthLayerA && !synthExpectA && !synthSf2A ? params.synthLevelA : 0.0f) +
           (params.synthLayerB && !synthExpectB && !synthSf2B ? params.synthLevelB : 0.0f) +
           (params.synthLayerC && !synthExpectC && !synthSf2C ? params.synthLevelC : 0.0f))
        : 0.0f;

    if (static_cast<size_t>(numSamples) > sf2PianoL_.size()) {
        // Fallback safety only; prepare preallocates maxBlockSize
        sf2OrganL_.resize(static_cast<size_t>(numSamples), 0.0f);
        sf2OrganR_.resize(static_cast<size_t>(numSamples), 0.0f);
        sf2PianoL_.resize(static_cast<size_t>(numSamples), 0.0f);
        sf2PianoR_.resize(static_cast<size_t>(numSamples), 0.0f);
        sf2SynthL_.resize(static_cast<size_t>(numSamples), 0.0f);
        sf2SynthR_.resize(static_cast<size_t>(numSamples), 0.0f);
    } else {
        std::fill_n(sf2OrganL_.data(), numSamples, 0.0f);
        std::fill_n(sf2OrganR_.data(), numSamples, 0.0f);
        std::fill_n(sf2PianoL_.data(), numSamples, 0.0f);
        std::fill_n(sf2PianoR_.data(), numSamples, 0.0f);
        std::fill_n(sf2SynthL_.data(), numSamples, 0.0f);
        std::fill_n(sf2SynthR_.data(), numSamples, 0.0f);
    }

    sf2Pool_.render(
        sf2OrganL_.data(),
        sf2OrganR_.data(),
        sf2PianoL_.data(),
        sf2PianoR_.data(),
        sf2SynthL_.data(),
        sf2SynthR_.data(),
        numSamples,
        sampleRate_,
        pitchBendRatio_,
        organSf2Active ? params.organLevel : 0.0f,
        params.pianoOn && params.pianoLayerA ? params.pianoLevelA : 0.0f,
        params.pianoOn && params.pianoLayerB ? params.pianoLevelB : 0.0f,
        params.pianoBright,
        params.pianoSoftRelease,
        params.synthOn && params.synthLayerA ? params.synthLevelA : 0.0f,
        params.synthOn && params.synthLayerB ? params.synthLevelB : 0.0f,
        params.synthOn && params.synthLayerC ? params.synthLevelC : 0.0f,
        params.synthFilterOn ? params.cutoff : 1.0f,
        params.attack,
        params.release);

    float* outL = buffer.getWritePointer(0);
    float* outR = numChannels > 1 ? buffer.getWritePointer(1) : outL;

    const float invSr = 1.0f / static_cast<float>(sampleRate_);
    const float synthAtkRate = invSr / std::max(0.002f, 0.003f + params.attack * 1.4f);
    const float synthDecRate = invSr / std::max(0.02f, 0.05f + params.decay * 2.2f);
    const float synthRelRate = invSr / std::max(0.015f, 0.02f + params.release * 2.8f);

    const float pianoDecayRate = invSr / 1.85f;
    const float pianoRelRate = invSr / (params.pianoCat == 2 ? 0.14f : (params.pianoSoftRelease ? 0.55f : 0.28f));
    const float percDecayRate = invSr / (params.percFast ? 0.11f : 0.30f);
    const float percGainScale = params.percSoft ? 0.13f : 0.24f;

    // Rotary speaker speed inertia & organ scanner vibrato rate (~6.8 Hz B3 scanner)
    const float targetRotHz = (params.rotarySpeed == 2) ? 6.6f : (params.rotarySpeed == 1 ? 0.85f : 0.0f);
    const double organVibInc = 6.85 / sampleRate_;
    const float organVibDepth = (params.organVibrato >= 1)
        ? (0.0018f + static_cast<float>((params.organVibrato - 1) % 3) * 0.0014f)
        : 0.0f;
    const bool organChorusMode = (params.organVibrato >= 4);

    // Mod1 / Pump increments
    const double mod1Inc = (0.4 + static_cast<double>(params.mod1Rate) * 9.0) / sampleRate_;
    const double pumpBeatsPerSec = std::clamp(static_cast<double>(params.bpm), 40.0, 240.0) / 60.0;
    const double pumpMult = params.mod1Rate >= 0.72f ? 2.0 : (params.mod1Rate <= 0.25f ? 0.5 : 1.0);
    const double pumpInc = (pumpBeatsPerSec * pumpMult) / sampleRate_;

    // Precompute drawbar gains (0..8 -> linear)
    std::array<float, 9> dbGains {};
    for (int i = 0; i < 9; ++i) {
        dbGains[static_cast<size_t>(i)] = std::clamp(params.drawbars[static_cast<size_t>(i)], 0.0f, 8.0f) / 8.0f;
    }

    // Precompute Amp / EQ 3-band coefficients (+-15 dB)
    const float eqBassDb = (std::clamp(params.ampBass, 0.0f, 1.0f) - 0.5f) * 30.0f;
    const float eqMidDb = (std::clamp(params.ampMid, 0.0f, 1.0f) - 0.5f) * 30.0f;
    const float eqTrebleDb = (std::clamp(params.ampTreble, 0.0f, 1.0f) - 0.5f) * 30.0f;
    const float midFreqHz = 200.0f * std::pow(40.0f, std::clamp(params.ampMidFreq, 0.0f, 1.0f));
    const bool isAmpFilterMode = params.ampOn && (params.ampModel == 4 || params.ampModel == 5);
    if (params.ampOn && !isAmpFilterMode) {
        makeLowShelf(eqBassL_, sampleRate_, 110.0f, eqBassDb);
        copyBiquadCoeffs(eqBassL_, eqBassR_);
        makePeakingEq(eqMidL_, sampleRate_, midFreqHz, eqMidDb, 1.0f);
        copyBiquadCoeffs(eqMidL_, eqMidR_);
        makeHighShelf(eqTrebleL_, sampleRate_, 4000.0f, eqTrebleDb);
        copyBiquadCoeffs(eqTrebleL_, eqTrebleR_);
    }

    // Delay samples (20..1500 ms)
    const float delaySamples = std::clamp(params.delayMs * 0.001f * static_cast<float>(sampleRate_),
                                          1.0f, static_cast<float>(sampleRate_ * 1.9));
    const float delayFb = std::clamp(params.delayFb, 0.0f, 0.88f);
    const float delayWet = params.delayOn ? std::clamp(params.delayWet, 0.0f, 0.9f) : 0.0f;

    for (int s = 0; s < numSamples; ++s) {
        float organSample = 0.0f;
        float pianoSample = 0.0f;
        float synthSampleL = 0.0f;
        float synthSampleR = 0.0f;

        for (auto& v : voices_) {
            if (!v.active)
                continue;

            const double baseHz = midiToHz(v.midiNote);

        // --- 1. ORGAN SECTION (built-in drawbars only when no Organ SF2 is active/configured) ---
            if (needOrganSynth) {
                organVibPhase_ += organVibInc / static_cast<double>(std::max(1, static_cast<int>(voices_.size())));
                if (organVibPhase_ >= 1.0) organVibPhase_ -= 1.0;
                const float vibMod = organVibDepth * static_cast<float>(std::sin(kTwoPi * organVibPhase_));
                const double vibRatio = 1.0 + static_cast<double>(vibMod);

                float orgSum = 0.0f;
                for (int d = 0; d < 9; ++d) {
                    const float g = dbGains[static_cast<size_t>(d)];
                    if (g <= 0.001f)
                        continue;

                    const double freq = baseHz * kDrawbarHarmonicRatios[static_cast<size_t>(d)] * vibRatio;
                    if (freq < sampleRate_ * 0.45) {
                        v.organPhases[static_cast<size_t>(d)] += freq / sampleRate_;
                        if (v.organPhases[static_cast<size_t>(d)] >= 1.0)
                            v.organPhases[static_cast<size_t>(d)] -= 1.0;

                        const double ph = v.organPhases[static_cast<size_t>(d)];
                        float wave = static_cast<float>(std::sin(kTwoPi * ph));
                        if (params.organModel == 1 || params.organModel == 2) {
                            // Vox / Farfisa brighter odd harmonics
                            wave += 0.28f * static_cast<float>(std::sin(kTwoPi * 3.0 * ph));
                        } else if (params.organModel == 3 || params.organModel == 4) {
                            // Pipe organ gentle 2nd/3rd flute shimmer
                            wave += 0.14f * static_cast<float>(std::sin(kTwoPi * 2.0 * ph));
                        } else if (params.organModel == 5 && d <= 2) {
                            // B3 Bass emphasis on lower 16'/5⅓'/8' footages
                            wave *= 1.18f;
                        }
                        if (organChorusMode) {
                            wave = 0.65f * wave + 0.35f * static_cast<float>(std::sin(kTwoPi * ph + 0.45));
                        }
                        orgSum += wave * g * 0.16f;
                    }
                }

                // Percussion (2nd / 3rd harmonic transient with Soft/Fast hardware timing)
                if (params.percussion > 0 && v.percEnv > 0.001f) {
                    const double pMult = (params.percussion == 2) ? 3.0 : 2.0;
                    v.percPhase += (baseHz * pMult) / sampleRate_;
                    if (v.percPhase >= 1.0) v.percPhase -= 1.0;
                    orgSum += static_cast<float>(std::sin(kTwoPi * v.percPhase)) * v.percEnv * percGainScale;
                    v.percEnv = std::max(0.0f, v.percEnv - percDecayRate);
                }

                if (v.held || sustainPedalDown_) {
                    organSample += orgSum * v.velocity;
                }
            }

            // --- 2. PIANO SECTION (built-in synth fallback for active layers without SF2) ---
            if (needPianoFallback && v.pianoEnv > 0.0005f) {
                float pnoSum = 0.0f;
                const float touchVel = applyPianoTouchCurve(v.velocity, params.pianoTouch);
                const float bright = 0.25f + params.pianoBright * 0.75f;
                const bool isEp = (params.pianoCat == 2);

                const std::array<double, 4> pRatios = isEp
                    ? std::array<double, 4>{ 1.0, 2.0, 3.0, 7.0 }
                    : std::array<double, 4>{ 1.0, 2.001, 3.003, 4.005 };
                const std::array<float, 4> pWeights = isEp
                    ? std::array<float, 4>{ 0.65f, 0.24f * bright, 0.08f, 0.14f * v.pianoHammerEnv }
                    : std::array<float, 4>{ 0.56f, 0.28f * bright, 0.14f * bright, 0.08f * bright };

                for (size_t h = 0; h < 4; ++h) {
                    v.pianoPhases[h] += (baseHz * pRatios[h]) / sampleRate_;
                    if (v.pianoPhases[h] >= 1.0) v.pianoPhases[h] -= 1.0;
                    pnoSum += static_cast<float>(std::sin(kTwoPi * v.pianoPhases[h])) * pWeights[h];
                }

                pnoSum += (pnoSum * pnoSum * pnoSum) * 0.08f * v.pianoHammerEnv;
                pianoSample += pnoSum * v.pianoEnv * touchVel * 0.45f;

                v.pianoHammerEnv = std::max(0.0f, v.pianoHammerEnv - invSr * 16.0f);
                v.pianoEnv = std::max(0.0f, v.pianoEnv - (v.pianoReleasing ? pianoRelRate : pianoDecayRate));
            }

            // --- 3. SYNTH SECTION (built-in synth fallback for active layers not using SF2) ---
            if (needSynthFallback) {
                if (v.synthStage == 1) {
                    v.synthEnv += synthAtkRate;
                    if (v.synthEnv >= 1.0f) {
                        v.synthEnv = 1.0f;
                        v.synthStage = 2;
                    }
                } else if (v.synthStage == 2) {
                    v.synthEnv = std::max(0.65f, v.synthEnv - synthDecRate);
                } else if (v.synthStage == 3) {
                    v.synthEnv = std::max(0.0f, v.synthEnv - synthRelRate);
                    if (v.synthEnv <= 0.0005f) {
                        v.synthStage = 0;
                    }
                }

                if (v.synthEnv > 0.0005f) {
                    float oscL = 0.0f;
                    float oscR = 0.0f;
                    const float detuneSpread = 0.001f + params.unison * 0.014f;
                    const std::array<float, 4> detunes { -1.5f * detuneSpread, -0.5f * detuneSpread, 0.5f * detuneSpread, 1.5f * detuneSpread };

                    for (size_t u = 0; u < 4; ++u) {
                        const double f = baseHz * (1.0 + static_cast<double>(detunes[u]));
                        v.synthPhases[u] += f / sampleRate_;
                        if (v.synthPhases[u] >= 1.0) v.synthPhases[u] -= 1.0;

                        const float p = static_cast<float>(v.synthPhases[u]);
                        float w = 0.0f;
                        if (params.synthWave == 2) {
                            w = (p < 0.5f) ? 0.8f : -0.8f; // Square
                        } else if (params.synthWave == 3) {
                            w = 4.0f * std::abs(p - 0.5f) - 1.0f; // Triangle
                        } else if (params.synthWave == 4) {
                            w = static_cast<float>(std::sin(kTwoPi * p + 1.4 * std::sin(kTwoPi * 3.0 * p))); // FM Bell
                        } else {
                            w = 2.0f * p - 1.0f; // Saw / Supersaw / WarmPad
                        }

                        const float pan = (u % 2 == 0) ? 0.72f : 0.28f;
                        oscL += w * pan * 0.25f;
                        oscR += w * (1.0f - pan) * 0.25f;
                    }

                    const float monoOsc = (oscL + oscR) * 0.5f;
                    float filtered = monoOsc;
                    if (params.synthFilterOn) {
                        const float envMod = params.filterEnv * v.synthEnv * 0.55f;
                        const float normCut = std::clamp(params.cutoff + envMod, 0.03f, 0.98f);
                        const float fc = 90.0f * std::pow(180.0f, normCut);
                        const float g = std::clamp(static_cast<float>(kTwoPi) * fc * invSr, 0.01f, 0.85f);
                        const float res = std::clamp(params.resonance * 0.85f, 0.0f, 0.85f);

                        const float hp = monoOsc - (1.0f - res) * v.synthFilterZ1 - v.synthFilterZ2;
                        v.synthFilterZ1 = std::clamp(v.synthFilterZ1 + g * hp, -4.0f, 4.0f);
                        v.synthFilterZ2 = std::clamp(v.synthFilterZ2 + g * v.synthFilterZ1, -4.0f, 4.0f);
                        if (params.synthFilterType == 2) {
                            filtered = hp; // HP
                        } else if (params.synthFilterType == 3) {
                            filtered = v.synthFilterZ1; // BP
                        } else {
                            filtered = v.synthFilterZ2; // LP12 / LP24
                        }
                    }

                    const float stereoDiff = (oscL - oscR) * 0.5f;
                    synthSampleL += (filtered + stereoDiff) * v.synthEnv * v.velocity * 0.42f;
                    synthSampleR += (filtered - stereoDiff) * v.synthEnv * v.velocity * 0.42f;
                }
            }

            const bool pianoActive = needPianoFallback && v.pianoEnv > 0.0005f;
            const bool synthActive = needSynthFallback && v.synthEnv > 0.0005f;
            if (!v.held && !sustainPedalDown_ && !pianoActive && !synthActive) {
                v.active = false;
                v.pianoEnv = 0.0f;
                v.synthEnv = 0.0f;
                v.synthStage = 0;
            }
        }

        // Rotary speaker modulation on Organ
        rotaryCurrentHz_ += (targetRotHz - rotaryCurrentHz_) * invSr * 2.5f;
        rotaryLfoPhase_ += static_cast<double>(rotaryCurrentHz_) / sampleRate_;
        if (rotaryLfoPhase_ >= 1.0) rotaryLfoPhase_ -= 1.0;

        float orgL = organSf2Active
            ? sf2OrganL_[static_cast<size_t>(s)]
            : (needOrganSynth ? organSample * params.organLevel : 0.0f);
        float orgR = organSf2Active
            ? sf2OrganR_[static_cast<size_t>(s)]
            : (needOrganSynth ? organSample * params.organLevel : 0.0f);
        if (params.rotaryOn && params.organOn) {
            const float driveGain = 1.0f + params.rotaryDrive * 2.8f;
            orgL = fastTanh(orgL * driveGain) / std::max(1.0f, driveGain * 0.55f);
            orgR = fastTanh(orgR * driveGain) / std::max(1.0f, driveGain * 0.55f);

            const float rotSin = static_cast<float>(std::sin(kTwoPi * rotaryLfoPhase_));
            orgL *= (0.78f + 0.22f * rotSin);
            orgR *= (0.78f - 0.22f * rotSin);
        }

        const float fbPnoGain = needPianoFallback ? pianoFallbackLevel : 0.0f;
        const float fbSynGain = needSynthFallback ? synthFallbackLevel : 0.0f;
        float pnoL = pianoSample * fbPnoGain + sf2PianoL_[static_cast<size_t>(s)];
        float pnoR = pianoSample * fbPnoGain + sf2PianoR_[static_cast<size_t>(s)];
        float synL = synthSampleL * fbSynGain + sf2SynthL_[static_cast<size_t>(s)];
        float synR = synthSampleR * fbSynGain + sf2SynthR_[static_cast<size_t>(s)];

        float mixL = orgL + pnoL + synL;
        float mixR = orgR + pnoR + synR;

        // Layer Effects: Mod 1 (0=RM, 1=TREM, 2=A-PAN, 3=A-WAH, 4=WAH, 5=PUMP)
        mod1Phase_ += mod1Inc;
        if (mod1Phase_ >= 1.0) mod1Phase_ -= 1.0;
        pumpPhase_ += pumpInc;
        if (pumpPhase_ >= 1.0) pumpPhase_ -= 1.0;

        if (params.mod1On) {
            const float lfo = static_cast<float>(std::sin(kTwoPi * mod1Phase_));
            const float amt = std::clamp(params.mod1Amt, 0.0f, 1.0f);
            if (params.mod1Type == 0) {
                // Ring Mod
                mixL = mixL * (1.0f - amt) + (mixL * lfo) * amt;
                mixR = mixR * (1.0f - amt) + (mixR * lfo) * amt;
            } else if (params.mod1Type == 2) {
                // Auto-Pan
                mixL *= (1.0f - amt * 0.45f * (1.0f - lfo));
                mixR *= (1.0f - amt * 0.45f * (1.0f + lfo));
            } else if (params.mod1Type == 3 || params.mod1Type == 4) {
                // Auto-Wah (envelope) / Wah (LFO / Pedal sweep) via resonant SVF bandpass blend
                const float monoLevel = 0.5f * (std::abs(mixL) + std::abs(mixR));
                const float envCoeff = (monoLevel > wahEnv_) ? 0.015f : 0.0008f;
                wahEnv_ += (monoLevel - wahEnv_) * envCoeff;
                const float sweep = (params.mod1Type == 3)
                    ? std::clamp(wahEnv_ * (2.2f + params.mod1Rate * 6.0f), 0.0f, 1.0f)
                    : (0.5f + 0.5f * lfo);
                const float wahHz = 260.0f + sweep * (400.0f + amt * 2600.0f);
                const float wg = std::clamp(static_cast<float>(kTwoPi) * wahHz * invSr, 0.02f, 0.85f);
                const float damp = 0.35f;

                const float hpL = mixL - damp * wahZ1L_ - wahZ2L_;
                wahZ1L_ = std::clamp(wahZ1L_ + wg * hpL, -4.0f, 4.0f);
                wahZ2L_ = std::clamp(wahZ2L_ + wg * wahZ1L_, -4.0f, 4.0f);

                const float hpR = mixR - damp * wahZ1R_ - wahZ2R_;
                wahZ1R_ = std::clamp(wahZ1R_ + wg * hpR, -4.0f, 4.0f);
                wahZ2R_ = std::clamp(wahZ2R_ + wg * wahZ1R_, -4.0f, 4.0f);

                mixL = mixL * (1.0f - 0.7f * amt) + (wahZ1L_ * 0.85f + wahZ2L_ * 0.45f) * amt;
                mixR = mixR * (1.0f - 0.7f * amt) + (wahZ1R_ * 0.85f + wahZ2R_ * 0.45f) * amt;
            } else if (params.mod1Type == 5) {
                // Sidechain Pump synchronized to BPM (sharp duck on downbeat, smooth release)
                const float ph = static_cast<float>(pumpPhase_);
                const float duckShape = (ph < 0.12f)
                    ? (1.0f - ph / 0.12f)
                    : std::max(0.0f, 1.0f - (ph - 0.12f) / 0.75f);
                const float gainPump = 1.0f - amt * 0.85f * duckShape;
                mixL *= gainPump;
                mixR *= gainPump;
            } else {
                // Tremolo
                const float gainMod = 1.0f - amt * 0.55f * (0.5f + 0.5f * lfo);
                mixL *= gainMod;
                mixR *= gainMod;
            }
        }

        // Layer Effects: Amp Sim / 3-Band EQ / LP24-HP24 Filter
        if (params.ampOn) {
            if (isAmpFilterMode) {
                const float fc = 80.0f * std::pow(200.0f, std::clamp(params.ampMidFreq, 0.0f, 1.0f));
                const float fg = std::clamp(static_cast<float>(kTwoPi) * fc * invSr, 0.01f, 0.85f);
                const float damp = std::clamp(1.1f - params.ampMid * 0.9f, 0.18f, 1.1f);
                const float hpL = mixL - damp * ampFiltZ1L_ - ampFiltZ2L_;
                ampFiltZ1L_ = std::clamp(ampFiltZ1L_ + fg * hpL, -4.0f, 4.0f);
                ampFiltZ2L_ = std::clamp(ampFiltZ2L_ + fg * ampFiltZ1L_, -4.0f, 4.0f);

                const float hpR = mixR - damp * ampFiltZ1R_ - ampFiltZ2R_;
                ampFiltZ1R_ = std::clamp(ampFiltZ1R_ + fg * hpR, -4.0f, 4.0f);
                ampFiltZ2R_ = std::clamp(ampFiltZ2R_ + fg * ampFiltZ1R_, -4.0f, 4.0f);

                if (params.ampModel == 4) {
                    mixL = ampFiltZ2L_;
                    mixR = ampFiltZ2R_;
                } else {
                    mixL = hpL;
                    mixR = hpR;
                }
            } else {
                mixL = eqBassL_.process(mixL);
                mixL = eqMidL_.process(mixL);
                mixL = eqTrebleL_.process(mixL);
                mixR = eqBassR_.process(mixR);
                mixR = eqMidR_.process(mixR);
                mixR = eqTrebleR_.process(mixR);

                const float drv = 1.0f + params.ampDrive * 3.5f;
                mixL = fastTanh(mixL * drv) / std::sqrt(drv);
                mixR = fastTanh(mixR * drv) / std::sqrt(drv);
            }
        }

        // Layer Effects: Stereo Delay / Ping-Pong / Analog / Feedback Filter
        if (params.delayOn) {
            float dReadL = delayL_.popSample(0, delaySamples);
            float dReadR = delayR_.popSample(1, delaySamples);

            if (params.delayAnalog || params.delayFilter == 2 || params.delayFilter == 3) {
                const float lpCoeff = params.delayAnalog ? 0.38f : 0.45f;
                delayLpL_ += (dReadL - delayLpL_) * lpCoeff;
                delayLpR_ += (dReadR - delayLpR_) * lpCoeff;
                dReadL = delayLpL_;
                dReadR = delayLpR_;
            }
            if (params.delayFilter == 1 || params.delayFilter == 3) {
                delayHpL_ += (dReadL - delayHpL_) * 0.08f;
                delayHpR_ += (dReadR - delayHpR_) * 0.08f;
                dReadL -= delayHpL_;
                dReadR -= delayHpR_;
            }

            if (params.delayPingPong) {
                delayL_.pushSample(0, mixL + dReadR * delayFb);
                delayR_.pushSample(1, mixR * 0.35f + dReadL * delayFb);
            } else {
                delayL_.pushSample(0, mixL + dReadL * delayFb);
                delayR_.pushSample(1, mixR + dReadR * delayFb);
            }
            mixL += dReadL * delayWet;
            mixR += dReadR * delayWet;
        }

        outL[s] = mixL;
        outR[s] = mixR;
    }

    // Block DSP: Mod 2 (0=CHOR, 1=FLANG, 2=PHAS, 3=VIBE, 4=ENS, 5=SPIN)
    if (params.mod2On) {
        const float rate = 0.25f + params.mod2Rate * 3.8f;
        const float amt = std::clamp(params.mod2Amt, 0.0f, 1.0f);
        if (params.mod2Type == 2 || params.mod2Type == 3 || params.mod2Type == 5) {
            // 4-stage Allpass Phaser (PHAS=2) / Vibe-Spin 2-stage sweep (3/5)
            const double phInc = static_cast<double>(rate) / sampleRate_;
            const float wetMix = (params.mod2Type == 2) ? (0.35f + amt * 0.45f) : (0.5f + amt * 0.45f);
            const float feedback = (params.mod2Type == 2) ? (0.35f * amt) : 0.1f;
            for (int s = 0; s < numSamples; ++s) {
                mod2Phase_ += phInc;
                if (mod2Phase_ >= 1.0) mod2Phase_ -= 1.0;
                const float lfoL = 0.5f + 0.5f * static_cast<float>(std::sin(kTwoPi * mod2Phase_));
                const float lfoR = 0.5f + 0.5f * static_cast<float>(std::cos(kTwoPi * mod2Phase_));
                const float minHz = 240.0f;
                const float maxHz = 2600.0f;
                const float fcL = minHz + lfoL * (maxHz - minHz);
                const float fcR = minHz + lfoR * (maxHz - minHz);
                const float kL = std::clamp(static_cast<float>(kTwoPi) * fcL * invSr, 0.02f, 0.9f);
                const float kR = std::clamp(static_cast<float>(kTwoPi) * fcR * invSr, 0.02f, 0.9f);
                const float cL = (1.0f - kL) / (1.0f + kL);
                const float cR = (1.0f - kR) / (1.0f + kR);

                const int stages = (params.mod2Type == 2) ? 4 : 2;
                float xL = outL[s] + phaserApL_[static_cast<size_t>(stages - 1)] * feedback;
                float xR = outR[s] + phaserApR_[static_cast<size_t>(stages - 1)] * feedback;
                for (int st = 0; st < stages; ++st) {
                    const float yL = -cL * xL + phaserApL_[static_cast<size_t>(st)];
                    phaserApL_[static_cast<size_t>(st)] = xL + cL * yL;
                    xL = yL;
                    const float yR = -cR * xR + phaserApR_[static_cast<size_t>(st)];
                    phaserApR_[static_cast<size_t>(st)] = xR + cR * yR;
                    xR = yR;
                }
                if (params.mod2Type == 2) {
                    outL[s] = outL[s] * (1.0f - wetMix * 0.5f) + xL * (wetMix * 0.5f);
                    outR[s] = outR[s] * (1.0f - wetMix * 0.5f) + xR * (wetMix * 0.5f);
                } else {
                    outL[s] = outL[s] * (1.0f - amt * 0.35f) + xL * amt;
                    outR[s] = outR[s] * (1.0f - amt * 0.35f) + xR * amt;
                }
            }
        } else {
            // Chorus (0), Flanger (1), Ensemble (4)
            if (params.mod2Type == 1) {
                chorus_.setCentreDelay(1.8f);
                chorus_.setFeedback(0.45f + amt * 0.35f);
                chorus_.setRate(rate * 0.7f);
                chorus_.setDepth(0.25f + amt * 0.65f);
                chorus_.setMix(0.35f + amt * 0.35f);
            } else if (params.mod2Type == 4) {
                chorus_.setCentreDelay(11.0f);
                chorus_.setFeedback(0.30f);
                chorus_.setRate(rate * 1.15f);
                chorus_.setDepth(0.30f + amt * 0.65f);
                chorus_.setMix(0.38f + amt * 0.42f);
            } else {
                chorus_.setCentreDelay(7.0f);
                chorus_.setFeedback(0.22f);
                chorus_.setRate(rate);
                chorus_.setDepth(0.15f + amt * 0.65f);
                chorus_.setMix(0.25f + amt * 0.45f);
            }
            juce::dsp::AudioBlock<float> block(buffer);
            juce::dsp::ProcessContextReplacing<float> ctx(block);
            chorus_.process(ctx);
        }
    }

    // Block DSP: Compressor
    if (params.compOn) {
        compressor_.setAttack(params.compFast ? 2.5f : 16.0f);
        compressor_.setThreshold(-6.0f - params.compAmt * 22.0f);
        compressor_.setRatio(2.0f + params.compAmt * 5.0f);
        juce::dsp::AudioBlock<float> block(buffer);
        juce::dsp::ProcessContextReplacing<float> ctx(block);
        compressor_.process(ctx);
    }

    // Block DSP: Reverb (0=ROOM, 1=BOOTH, 2=SPRING, 3=STAGE, 4=HALL, 5=CATH)
    if (params.reverbOn) {
        static constexpr std::array<float, 6> kRevRoomSize { 0.44f, 0.28f, 0.54f, 0.68f, 0.84f, 0.95f };
        static constexpr std::array<float, 6> kRevDamping  { 0.52f, 0.62f, 0.24f, 0.42f, 0.34f, 0.22f };
        const size_t rIdx = static_cast<size_t>(std::clamp(params.reverbType, 0, 5));
        juce::dsp::Reverb::Parameters rParams;
        rParams.roomSize = kRevRoomSize[rIdx];
        rParams.damping = std::clamp(kRevDamping[rIdx] * (params.reverbBright ? 0.68f : 1.25f), 0.08f, 0.92f);
        rParams.wetLevel = params.reverbWet * 0.68f;
        rParams.dryLevel = 1.0f;
        rParams.width = (params.reverbType == 1) ? 0.65f : 0.96f;
        reverb_.setParameters(rParams);

        juce::dsp::AudioBlock<float> block(buffer);
        juce::dsp::ProcessContextReplacing<float> ctx(block);
        reverb_.process(ctx);
    }

    // Master output limiter & level
    const float masterGain = std::clamp(params.masterLevel, 0.0f, 1.0f);
    for (int ch = 0; ch < numChannels; ++ch) {
        float* ptr = buffer.getWritePointer(ch);
        for (int s = 0; s < numSamples; ++s) {
            ptr[s] = fastTanh(ptr[s] * masterGain);
        }
    }
}

} // namespace nord
