#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include <array>
#include <vector>

namespace nord {

enum class OrganModel : int { B3 = 0, Vox, Farfisa, Pipe1, Pipe2 };
enum class OrganPercussion : int { Off = 0, Second, Third };
enum class RotarySpeed : int { Stop = 0, Slow, Fast };

enum class PianoCategory : int { Grand = 0, Upright, Electric, Clav, Digital };
enum class SynthWave : int { Supersaw = 0, Saw, Square, Triangle, FmBell, WarmPad };
enum class SynthFilterType : int { Lp12 = 0, Lp24, Hp, Bp };
enum class ArpMode : int { Up = 0, Down, UpDown, Random };

enum class Mod1Type : int { Rm = 0, Trem, AutoPan, AutoWah, Wah, Pump };
enum class Mod2Type : int { Chorus = 0, Flanger, Phaser, Vibe, Ensemble, Spin };
enum class AmpModel : int { Small = 0, Jc, Twin, Rotary, Lp, Hp };
enum class ReverbType : int { Room = 0, Booth, Spring, Stage, Hall, Cath };

struct FactoryProgram {
    juce::String code;
    juce::String name;

    // Organ
    bool organOn;
    float organLevel;
    OrganModel organModel;
    std::array<int, 9> drawbars;
    OrganPercussion percussion;
    bool rotaryOn;
    RotarySpeed rotarySpeed;
    float rotaryDrive;

    // Piano
    bool pianoOn;
    float pianoLevel;
    PianoCategory pianoCat;
    juce::String pianoModel;
    float pianoBrightness;
    bool stringRes;

    // Synth
    bool synthOn;
    float synthLevel;
    SynthWave synthWave;
    float cutoff;
    float resonance;
    float filterEnv;
    float attack;
    float decay;
    float release;
    float unison;
    bool arpOn;
    ArpMode arpMode;

    // FX
    bool mod1On;
    Mod1Type mod1Type;
    float mod1Rate;
    float mod1Amt;

    bool mod2On;
    Mod2Type mod2Type;
    float mod2Rate;
    float mod2Amt;

    bool ampOn;
    AmpModel ampModel;
    float ampDrive;

    bool delayOn;
    float delayMs;
    float delayFb;
    float delayWet;
    bool delayPingPong;

    bool compOn;
    float compAmt;

    bool reverbOn;
    ReverbType reverbType;
    float reverbWet;
};

inline const std::vector<FactoryProgram>& getFactoryPrograms() {
    static const std::vector<FactoryProgram> list = {
        {
            "A:11", "B3 Soulful",
            false, 0.86f, OrganModel::B3, {8, 8, 8, 0, 0, 0, 0, 0, 4}, OrganPercussion::Third, false, RotarySpeed::Fast, 0.24f,
            false, 0.72f, PianoCategory::Grand, "White Grand", 0.55f, true,
            false, 0.65f, SynthWave::WarmPad, 0.62f, 0.14f, 0.25f, 0.08f, 0.45f, 0.45f, 0.35f, false, ArpMode::Up,
            false, Mod1Type::Trem, 0.42f, 0.35f,
            false, Mod2Type::Chorus, 0.32f, 0.40f,
            false, AmpModel::Rotary, 0.28f,
            false, 340.0f, 0.30f, 0.18f, true,
            false, 0.28f,
            false, ReverbType::Stage, 0.28f
        },
        {
            "A:12", "Royal Grand 3D",
            false, 0.55f, OrganModel::B3, {8, 6, 8, 4, 0, 0, 0, 0, 0}, OrganPercussion::Second, false, RotarySpeed::Slow, 0.15f,
            true, 0.92f, PianoCategory::Grand, "Royal Grand 3D", 0.62f, true,
            false, 0.45f, SynthWave::WarmPad, 0.52f, 0.12f, 0.15f, 0.22f, 0.55f, 0.60f, 0.40f, false, ArpMode::Up,
            false, Mod1Type::Trem, 0.30f, 0.20f,
            false, Mod2Type::Chorus, 0.25f, 0.25f,
            false, AmpModel::Small, 0.10f,
            false, 380.0f, 0.25f, 0.15f, true,
            true, 0.22f,
            true, ReverbType::Hall, 0.34f
        },
        {
            "A:13", "Velvet Suitcase EP",
            false, 0.50f, OrganModel::B3, {8, 4, 6, 2, 0, 0, 0, 0, 0}, OrganPercussion::Off, false, RotarySpeed::Slow, 0.10f,
            true, 0.90f, PianoCategory::Electric, "EP7 Tine", 0.48f, false,
            true, 0.42f, SynthWave::WarmPad, 0.46f, 0.16f, 0.20f, 0.32f, 0.55f, 0.65f, 0.45f, false, ArpMode::Up,
            true, Mod1Type::AutoPan, 0.36f, 0.58f,
            true, Mod2Type::Chorus, 0.28f, 0.44f,
            true, AmpModel::Twin, 0.30f,
            true, 410.0f, 0.34f, 0.22f, true,
            true, 0.25f,
            true, ReverbType::Stage, 0.30f
        },
        {
            "A:14", "Prophet Brass Lead",
            false, 0.40f, OrganModel::Vox, {6, 4, 8, 7, 5, 6, 4, 6, 4}, OrganPercussion::Off, false, RotarySpeed::Stop, 0.10f,
            false, 0.60f, PianoCategory::Grand, "White Grand", 0.50f, false,
            true, 0.92f, SynthWave::Supersaw, 0.72f, 0.26f, 0.64f, 0.04f, 0.38f, 0.32f, 0.72f, false, ArpMode::UpDown,
            false, Mod1Type::Trem, 0.40f, 0.30f,
            true, Mod2Type::Ensemble, 0.35f, 0.55f,
            false, AmpModel::Jc, 0.20f,
            true, 320.0f, 0.38f, 0.28f, true,
            true, 0.32f,
            true, ReverbType::Hall, 0.32f
        },
        {
            "A:15", "Tokyo Synth Arp",
            false, 0.30f, OrganModel::B3, {8, 8, 8, 0, 0, 0, 0, 0, 0}, OrganPercussion::Off, false, RotarySpeed::Stop, 0.0f,
            true, 0.58f, PianoCategory::Digital, "FM Layer Piano", 0.75f, false,
            true, 0.90f, SynthWave::FmBell, 0.80f, 0.22f, 0.55f, 0.005f, 0.32f, 0.28f, 0.45f, true, ArpMode::UpDown,
            true, Mod1Type::AutoPan, 0.48f, 0.40f,
            true, Mod2Type::Chorus, 0.40f, 0.50f,
            false, AmpModel::Jc, 0.15f,
            true, 280.0f, 0.42f, 0.32f, true,
            true, 0.30f,
            true, ReverbType::Cath, 0.38f
        }
    };
    return list;
}

} // namespace nord
