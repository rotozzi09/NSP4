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
        if (params.pianoLayerA && audioSf2Targets_[0].bankPtr) {
            sf2Pool_.triggerNote(Sf2SectionKind::PianoA,
                                 audioSf2Targets_[0].bankPtr,
                                 audioSf2Targets_[0].bankNum,
                                 audioSf2Targets_[0].presetNum,
                                 midiNote,
                                 velocity);
        }
        if (params.pianoLayerB && audioSf2Targets_[1].bankPtr) {
            sf2Pool_.triggerNote(Sf2SectionKind::PianoB,
                                 audioSf2Targets_[1].bankPtr,
                                 audioSf2Targets_[1].bankNum,
                                 audioSf2Targets_[1].presetNum,
                                 midiNote,
                                 velocity);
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
        params.cutoff,
        params.attack,
        params.release);

    float* outL = buffer.getWritePointer(0);
    float* outR = numChannels > 1 ? buffer.getWritePointer(1) : outL;

    const float invSr = 1.0f / static_cast<float>(sampleRate_);
    const float synthAtkRate = invSr / std::max(0.002f, 0.003f + params.attack * 1.4f);
    const float synthDecRate = invSr / std::max(0.02f, 0.05f + params.decay * 2.2f);
    const float synthRelRate = invSr / std::max(0.015f, 0.02f + params.release * 2.8f);

    const float pianoDecayRate = invSr / 1.85f;
    const float pianoRelRate = invSr / (params.pianoCat == 2 ? 0.14f : 0.28f);
    const float percDecayRate = invSr / 0.16f;

    // Rotary speaker speed inertia
    const float targetRotHz = (params.rotarySpeed == 2) ? 6.6f : (params.rotarySpeed == 1 ? 0.85f : 0.0f);

    // Mod1 / Mod2 increments
    const double mod1Inc = (0.4 + static_cast<double>(params.mod1Rate) * 9.0) / sampleRate_;

    // Precompute drawbar gains (0..8 -> linear)
    std::array<float, 9> dbGains {};
    for (int i = 0; i < 9; ++i) {
        dbGains[static_cast<size_t>(i)] = std::clamp(params.drawbars[static_cast<size_t>(i)], 0.0f, 8.0f) / 8.0f;
    }

    // Delay samples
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
                float orgSum = 0.0f;
                for (int d = 0; d < 9; ++d) {
                    const float g = dbGains[static_cast<size_t>(d)];
                    if (g <= 0.001f)
                        continue;

                    const double freq = baseHz * kDrawbarHarmonicRatios[static_cast<size_t>(d)];
                    if (freq < sampleRate_ * 0.45) {
                        v.organPhases[static_cast<size_t>(d)] += freq / sampleRate_;
                        if (v.organPhases[static_cast<size_t>(d)] >= 1.0)
                            v.organPhases[static_cast<size_t>(d)] -= 1.0;

                        const double ph = v.organPhases[static_cast<size_t>(d)];
                        float wave = static_cast<float>(std::sin(kTwoPi * ph));
                        if (params.organModel == 1 || params.organModel == 2) {
                            // Vox / Farfisa brighter odd harmonics
                            wave += 0.28f * static_cast<float>(std::sin(kTwoPi * 3.0 * ph));
                        }
                        orgSum += wave * g * 0.16f;
                    }
                }

                // Percussion (2nd / 3rd harmonic transient)
                if (params.percussion > 0 && v.percEnv > 0.001f) {
                    const double pMult = (params.percussion == 2) ? 3.0 : 2.0;
                    v.percPhase += (baseHz * pMult) / sampleRate_;
                    if (v.percPhase >= 1.0) v.percPhase -= 1.0;
                    orgSum += static_cast<float>(std::sin(kTwoPi * v.percPhase)) * v.percEnv * 0.22f;
                    v.percEnv = std::max(0.0f, v.percEnv - percDecayRate);
                }

                if (!v.held && !sustainPedalDown_) {
                    // Organ stops fast on release
                } else {
                    organSample += orgSum * v.velocity;
                }
            }

            // --- 2. PIANO SECTION (built-in synth fallback for active layers without SF2) ---
            if (needPianoFallback && v.pianoEnv > 0.0005f) {
                float pnoSum = 0.0f;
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
                pianoSample += pnoSum * v.pianoEnv * v.velocity * 0.45f;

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

                    // 2-pole SVF-style lowpass per voice
                    const float envMod = params.filterEnv * v.synthEnv * 0.55f;
                    const float normCut = std::clamp(params.cutoff + envMod, 0.03f, 0.98f);
                    const float fc = 90.0f * std::pow(180.0f, normCut);
                    const float g = std::clamp(static_cast<float>(kTwoPi) * fc * invSr, 0.01f, 0.85f);
                    const float res = std::clamp(params.resonance * 0.85f, 0.0f, 0.85f);

                    const float monoOsc = (oscL + oscR) * 0.5f;
                    const float hp = monoOsc - (1.0f - res) * v.synthFilterZ1 - v.synthFilterZ2;
                    v.synthFilterZ1 = std::clamp(v.synthFilterZ1 + g * hp, -4.0f, 4.0f);
                    v.synthFilterZ2 = std::clamp(v.synthFilterZ2 + g * v.synthFilterZ1, -4.0f, 4.0f);
                    const float filtered = v.synthFilterZ2;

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

        // Layer Effects: Mod 1 (Tremolo / Auto-Pan / RingMod)
        mod1Phase_ += mod1Inc;
        if (mod1Phase_ >= 1.0) mod1Phase_ -= 1.0;
        if (params.mod1On) {
            const float lfo = static_cast<float>(std::sin(kTwoPi * mod1Phase_));
            const float amt = params.mod1Amt;
            if (params.mod1Type == 0) {
                // Ring mod
                mixL = mixL * (1.0f - amt) + (mixL * lfo) * amt;
                mixR = mixR * (1.0f - amt) + (mixR * lfo) * amt;
            } else if (params.mod1Type == 2) {
                // Auto-Pan
                mixL *= (1.0f - amt * 0.45f * (1.0f - lfo));
                mixR *= (1.0f - amt * 0.45f * (1.0f + lfo));
            } else {
                // Tremolo / Auto-Wah energy
                const float gainMod = 1.0f - amt * 0.45f * (0.5f + 0.5f * lfo);
                mixL *= gainMod;
                mixR *= gainMod;
            }
        }

        // Layer Effects: Amp Drive
        if (params.ampOn) {
            const float drv = 1.0f + params.ampDrive * 3.5f;
            mixL = fastTanh(mixL * drv) / std::sqrt(drv);
            mixR = fastTanh(mixR * drv) / std::sqrt(drv);
        }

        // Layer Effects: Stereo Delay / Ping-Pong
        if (params.delayOn) {
            const float dReadL = delayL_.popSample(0, delaySamples);
            const float dReadR = delayR_.popSample(1, delaySamples);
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

    // Block DSP: Mod 2 Chorus
    if (params.mod2On) {
        chorus_.setRate(0.3f + params.mod2Rate * 3.5f);
        chorus_.setDepth(0.15f + params.mod2Amt * 0.65f);
        chorus_.setMix(0.25f + params.mod2Amt * 0.45f);
        juce::dsp::AudioBlock<float> block(buffer);
        juce::dsp::ProcessContextReplacing<float> ctx(block);
        chorus_.process(ctx);
    }

    // Block DSP: Compressor
    if (params.compOn) {
        compressor_.setThreshold(-6.0f - params.compAmt * 22.0f);
        compressor_.setRatio(2.0f + params.compAmt * 5.0f);
        juce::dsp::AudioBlock<float> block(buffer);
        juce::dsp::ProcessContextReplacing<float> ctx(block);
        compressor_.process(ctx);
    }

    // Block DSP: Reverb
    if (params.reverbOn) {
        juce::dsp::Reverb::Parameters rParams;
        rParams.roomSize = std::clamp(0.30f + static_cast<float>(params.reverbType) * 0.13f, 0.25f, 0.96f);
        rParams.damping = 0.42f;
        rParams.wetLevel = params.reverbWet * 0.65f;
        rParams.dryLevel = 1.0f;
        rParams.width = 0.95f;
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
