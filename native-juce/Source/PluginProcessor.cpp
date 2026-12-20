#include "PluginProcessor.h"
#include "PluginEditor.h"
#include <cmath>
#include <algorithm>

namespace {
inline void setParamNormalized(juce::AudioProcessorValueTreeState& apvts,
                               const juce::String& paramId,
                               float rawValue) {
    if (auto* param = apvts.getParameter(paramId)) {
        param->setValueNotifyingHost(juce::jlimit(0.0f, 1.0f, param->convertTo0to1(rawValue)));
    }
}
} // namespace

NordStage4Processor::NordStage4Processor()
    : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      apvts_(*this, nullptr, "NORD_STAGE_4_STATE", createParameterLayout()) {
    loadFactoryProgram(0);
}

NordStage4Processor::~NordStage4Processor() {
    aliveFlag_->store(false);
    std::vector<Sf2WorkerTask> toJoin;
    {
        const juce::ScopedLock lock(sf2WorkerLock_);
        toJoin = std::move(sf2WorkerThreads_);
    }
    for (auto& task : toJoin) {
        if (task.thread.joinable())
            task.thread.join();
    }
}

juce::AudioProcessorValueTreeState::ParameterLayout NordStage4Processor::createParameterLayout() {
    std::vector<std::unique_ptr<juce::RangedAudioParameter>> params;

    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("masterLevel", 1), "Master Level", 0.0f, 1.0f, 0.85f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("bpm", 1), "Master BPM", 40.0f, 220.0f, 112.0f));

    // Organ
    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("organOn", 1), "Organ On", true));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("organLevel", 1), "Organ Level", 0.0f, 1.0f, 0.86f));
    params.push_back(std::make_unique<juce::AudioParameterInt>(
        juce::ParameterID("organModel", 1), "Organ Model", 0, 4, 0));
    params.push_back(std::make_unique<juce::AudioParameterInt>(
        juce::ParameterID("percussion", 1), "Organ Percussion", 0, 2, 2));
    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("rotaryOn", 1), "Rotary On", true));
    params.push_back(std::make_unique<juce::AudioParameterInt>(
        juce::ParameterID("rotarySpeed", 1), "Rotary Speed", 0, 2, 2));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("rotaryDrive", 1), "Rotary Drive", 0.0f, 1.0f, 0.24f));

    for (int i = 0; i < 9; ++i) {
        const float def = (i < 3) ? 8.0f : (i == 8 ? 4.0f : 0.0f);
        params.push_back(std::make_unique<juce::AudioParameterFloat>(
            juce::ParameterID("drawbar" + juce::String(i), 1),
            "Drawbar " + juce::String(i + 1),
            0.0f, 8.0f, def));
    }

    // Piano
    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("pianoOn", 1), "Piano On", false));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("pianoLevel", 1), "Piano Level", 0.0f, 1.0f, 0.72f));
    params.push_back(std::make_unique<juce::AudioParameterInt>(
        juce::ParameterID("pianoCat", 1), "Piano Category", 0, 4, 0));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("pianoBright", 1), "Piano Brightness", 0.0f, 1.0f, 0.55f));
    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("stringRes", 1), "String Resonance", true));

    // Synth
    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("synthOn", 1), "Synth On", false));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("synthLevel", 1), "Synth Level", 0.0f, 1.0f, 0.65f));
    params.push_back(std::make_unique<juce::AudioParameterInt>(
        juce::ParameterID("synthWave", 1), "Synth Waveform", 0, 5, 0));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("cutoff", 1), "Filter Freq", 0.0f, 1.0f, 0.65f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("resonance", 1), "Filter Res", 0.0f, 1.0f, 0.16f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("filterEnv", 1), "Filter Env", 0.0f, 1.0f, 0.35f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("attack", 1), "Synth Attack", 0.0f, 1.0f, 0.04f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("decay", 1), "Synth Decay", 0.0f, 1.0f, 0.40f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("release", 1), "Synth Release", 0.0f, 1.0f, 0.35f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("unison", 1), "Synth Unison", 0.0f, 1.0f, 0.45f));
    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("arpOn", 1), "Arpeggiator On", false));

    // Effects
    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("mod1On", 1), "Mod 1 On", false));
    params.push_back(std::make_unique<juce::AudioParameterInt>(
        juce::ParameterID("mod1Type", 1), "Mod 1 Type", 0, 3, 1));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("mod1Rate", 1), "Mod 1 Rate", 0.0f, 1.0f, 0.42f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("mod1Amt", 1), "Mod 1 Amount", 0.0f, 1.0f, 0.35f));

    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("mod2On", 1), "Mod 2 On", false));
    params.push_back(std::make_unique<juce::AudioParameterInt>(
        juce::ParameterID("mod2Type", 1), "Mod 2 Type", 0, 3, 0));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("mod2Rate", 1), "Mod 2 Rate", 0.0f, 1.0f, 0.32f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("mod2Amt", 1), "Mod 2 Amount", 0.0f, 1.0f, 0.40f));

    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("ampOn", 1), "Amp Sim On", true));
    params.push_back(std::make_unique<juce::AudioParameterInt>(
        juce::ParameterID("ampModel", 1), "Amp Model", 0, 5, 3));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("ampDrive", 1), "Amp Drive", 0.0f, 1.0f, 0.25f));

    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("delayOn", 1), "Delay On", false));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("delayMs", 1), "Delay Tempo Ms", 60.0f, 1000.0f, 340.0f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("delayFb", 1), "Delay Feedback", 0.0f, 0.85f, 0.30f));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("delayWet", 1), "Delay Amount", 0.0f, 1.0f, 0.22f));
    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("delayPingPong", 1), "Delay PingPong", true));

    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("compOn", 1), "Compressor On", true));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("compAmt", 1), "Compressor Amount", 0.0f, 1.0f, 0.28f));

    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID("reverbOn", 1), "Reverb On", true));
    params.push_back(std::make_unique<juce::AudioParameterInt>(
        juce::ParameterID("reverbType", 1), "Reverb Type", 0, 5, 3));
    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID("reverbWet", 1), "Reverb Amount", 0.0f, 1.0f, 0.28f));

    return { params.begin(), params.end() };
}

nord::LiveParamsSnapshot NordStage4Processor::readParamsSnapshot() const {
    nord::LiveParamsSnapshot s;
    auto getF = [this](const char* id) { return apvts_.getRawParameterValue(id)->load(); };
    auto getB = [this](const char* id) { return apvts_.getRawParameterValue(id)->load() > 0.5f; };
    auto getI = [this](const char* id) { return static_cast<int>(std::lround(apvts_.getRawParameterValue(id)->load())); };

    s.masterLevel = getF("masterLevel");
    s.bpm = getF("bpm");

    s.organOn = getB("organOn");
    s.organLevel = getF("organLevel");
    s.organModel = getI("organModel");
    s.percussion = getI("percussion");
    s.rotaryOn = getB("rotaryOn");
    s.rotarySpeed = getI("rotarySpeed");
    s.rotaryDrive = getF("rotaryDrive");
    for (int i = 0; i < 9; ++i) {
        const juce::String dbId = "drawbar" + juce::String(i);
        s.drawbars[static_cast<size_t>(i)] = apvts_.getRawParameterValue(dbId)->load();
    }

    s.pianoOn = getB("pianoOn");
    s.pianoLayerA = pianoLayerA_.load();
    s.pianoLayerB = pianoLayerB_.load();
    s.pianoLevel = getF("pianoLevel");
    s.pianoLevelA = pianoLevelA_.load();
    s.pianoLevelB = pianoLevelB_.load();
    s.pianoCat = getI("pianoCat");
    s.pianoBright = getF("pianoBright");
    s.stringRes = getB("stringRes");
    s.pianoSoftRelease = pianoSoftRelease_.load();

    s.synthOn = getB("synthOn");
    s.synthLayerA = synthLayerA_.load();
    s.synthLayerB = synthLayerB_.load();
    s.synthLayerC = synthLayerC_.load();
    s.synthLevel = getF("synthLevel");
    s.synthLevelA = synthLevelA_.load();
    s.synthLevelB = synthLevelB_.load();
    s.synthLevelC = synthLevelC_.load();
    s.synthSamplesA = synthSamplesA_.load();
    s.synthSamplesB = synthSamplesB_.load();
    s.synthSamplesC = synthSamplesC_.load();
    s.synthWave = getI("synthWave");
    s.cutoff = getF("cutoff");
    s.resonance = getF("resonance");
    s.filterEnv = getF("filterEnv");
    s.attack = getF("attack");
    s.decay = getF("decay");
    s.release = getF("release");
    s.unison = getF("unison");
    s.arpOn = getB("arpOn");

    s.mod1On = getB("mod1On");
    s.mod1Type = getI("mod1Type");
    s.mod1Rate = getF("mod1Rate");
    s.mod1Amt = getF("mod1Amt");

    s.mod2On = getB("mod2On");
    s.mod2Type = getI("mod2Type");
    s.mod2Rate = getF("mod2Rate");
    s.mod2Amt = getF("mod2Amt");

    s.ampOn = getB("ampOn");
    s.ampModel = getI("ampModel");
    s.ampDrive = getF("ampDrive");

    s.delayOn = getB("delayOn");
    s.delayMs = getF("delayMs");
    s.delayFb = getF("delayFb");
    s.delayWet = getF("delayWet");
    s.delayPingPong = getB("delayPingPong");

    s.compOn = getB("compOn");
    s.compAmt = getF("compAmt");

    s.reverbOn = getB("reverbOn");
    s.reverbType = getI("reverbType");
    s.reverbWet = getF("reverbWet");

    return s;
}

void NordStage4Processor::prepareToPlay(double sampleRate, int samplesPerBlock) {
    dspEngine_.prepare(sampleRate, samplesPerBlock);
    pluginHostRack_.prepare(sampleRate, samplesPerBlock);
}

void NordStage4Processor::releaseResources() {
    dspEngine_.reset();
    pluginHostRack_.release();
}

bool NordStage4Processor::isBusesLayoutSupported(const BusesLayout& layouts) const {
    return layouts.getMainOutputChannelSet() == juce::AudioChannelSet::stereo();
}

void NordStage4Processor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midiMessages) {
    juce::ScopedNoDenormals noDenormals;

    const int sustainState = pendingSustainEvent_.exchange(-1, std::memory_order_acq_rel);
    if (sustainState >= 0) {
        midiMessages.addEvent(juce::MidiMessage::controllerEvent(1, 64, sustainState ? 127 : 0), 0);
    }

    // Forward incoming physical MIDI CC messages to lock-free ring buffer for WebView MIDI Learn
    for (const auto metadata : midiMessages) {
        const auto msg = metadata.getMessage();
        if (msg.isController()) {
            const size_t w = midiCcWrite_.load(std::memory_order_relaxed);
            const size_t r = midiCcRead_.load(std::memory_order_acquire);
            if (w - r < kMidiCcRingSize) {
                const uint32_t packed =
                    (static_cast<uint32_t>(msg.getChannel() & 0x1f) << 16) |
                    (static_cast<uint32_t>(msg.getControllerNumber() & 0x7f) << 8) |
                    static_cast<uint32_t>(msg.getControllerValue() & 0x7f);
                midiCcRing_[w % kMidiCcRingSize].store(packed, std::memory_order_relaxed);
                midiCcWrite_.store(w + 1, std::memory_order_release);
            }
        }
    }

    keyboardState_.processNextMidiBuffer(midiMessages, 0, buffer.getNumSamples(), true);
    const auto snapshot = readParamsSnapshot();
    dspEngine_.process(buffer, midiMessages, snapshot);
    pluginHostRack_.process(buffer, midiMessages);
}

bool NordStage4Processor::popMidiCcEvent(int& channel, int& cc, int& value) {
    const size_t r = midiCcRead_.load(std::memory_order_relaxed);
    const size_t w = midiCcWrite_.load(std::memory_order_acquire);
    if (r == w) return false;
    const uint32_t packed = midiCcRing_[r % kMidiCcRingSize].load(std::memory_order_relaxed);
    midiCcRead_.store(r + 1, std::memory_order_release);
    channel = static_cast<int>((packed >> 16) & 0x1f);
    cc = static_cast<int>((packed >> 8) & 0x7f);
    value = static_cast<int>(packed & 0x7f);
    return true;
}

juce::AudioProcessorEditor* NordStage4Processor::createEditor() {
    return new NordStage4Editor(*this);
}

int NordStage4Processor::getNumPrograms() {
    return static_cast<int>(nord::getFactoryPrograms().size());
}

int NordStage4Processor::getCurrentProgram() {
    return currentProgramIndex_;
}

void NordStage4Processor::setCurrentProgram(int index) {
    loadFactoryProgram(index);
}

const juce::String NordStage4Processor::getProgramName(int index) {
    const auto& list = nord::getFactoryPrograms();
    if (index >= 0 && index < static_cast<int>(list.size()))
        return list[static_cast<size_t>(index)].code + " " + list[static_cast<size_t>(index)].name;
    return {};
}

void NordStage4Processor::changeProgramName(int, const juce::String&) {}

void NordStage4Processor::loadFactoryProgram(int index) {
    const auto& list = nord::getFactoryPrograms();
    if (list.empty()) return;

    currentProgramIndex_ = std::clamp(index, 0, static_cast<int>(list.size()) - 1);
    const auto& p = list[static_cast<size_t>(currentProgramIndex_)];

    setParamNormalized(apvts_, "organOn", p.organOn ? 1.f : 0.f);
    setParamNormalized(apvts_, "organLevel", p.organLevel);
    setParamNormalized(apvts_, "organModel", static_cast<float>(p.organModel));
    setParamNormalized(apvts_, "percussion", static_cast<float>(p.percussion));
    setParamNormalized(apvts_, "rotaryOn", p.rotaryOn ? 1.f : 0.f);
    setParamNormalized(apvts_, "rotarySpeed", static_cast<float>(p.rotarySpeed));
    setParamNormalized(apvts_, "rotaryDrive", p.rotaryDrive);
    for (int i = 0; i < 9; ++i) {
        setParamNormalized(apvts_, "drawbar" + juce::String(i), static_cast<float>(p.drawbars[static_cast<size_t>(i)]));
    }

    setParamNormalized(apvts_, "pianoOn", p.pianoOn ? 1.f : 0.f);
    setParamNormalized(apvts_, "pianoLevel", p.pianoLevel);
    setParamNormalized(apvts_, "pianoCat", static_cast<float>(p.pianoCat));
    setParamNormalized(apvts_, "pianoBright", p.pianoBrightness);
    setParamNormalized(apvts_, "stringRes", p.stringRes ? 1.f : 0.f);

    setParamNormalized(apvts_, "synthOn", p.synthOn ? 1.f : 0.f);
    setParamNormalized(apvts_, "synthLevel", p.synthLevel);
    setParamNormalized(apvts_, "synthWave", static_cast<float>(p.synthWave));
    setParamNormalized(apvts_, "cutoff", p.cutoff);
    setParamNormalized(apvts_, "resonance", p.resonance);
    setParamNormalized(apvts_, "filterEnv", p.filterEnv);
    setParamNormalized(apvts_, "attack", p.attack);
    setParamNormalized(apvts_, "decay", p.decay);
    setParamNormalized(apvts_, "release", p.release);
    setParamNormalized(apvts_, "unison", p.unison);
    setParamNormalized(apvts_, "arpOn", p.arpOn ? 1.f : 0.f);

    setParamNormalized(apvts_, "mod1On", p.mod1On ? 1.f : 0.f);
    setParamNormalized(apvts_, "mod1Type", static_cast<float>(p.mod1Type));
    setParamNormalized(apvts_, "mod1Rate", p.mod1Rate);
    setParamNormalized(apvts_, "mod1Amt", p.mod1Amt);

    setParamNormalized(apvts_, "mod2On", p.mod2On ? 1.f : 0.f);
    setParamNormalized(apvts_, "mod2Type", static_cast<float>(p.mod2Type));
    setParamNormalized(apvts_, "mod2Rate", p.mod2Rate);
    setParamNormalized(apvts_, "mod2Amt", p.mod2Amt);

    setParamNormalized(apvts_, "ampOn", p.ampOn ? 1.f : 0.f);
    setParamNormalized(apvts_, "ampModel", static_cast<float>(p.ampModel));
    setParamNormalized(apvts_, "ampDrive", p.ampDrive);

    setParamNormalized(apvts_, "delayOn", p.delayOn ? 1.f : 0.f);
    setParamNormalized(apvts_, "delayMs", p.delayMs);
    setParamNormalized(apvts_, "delayFb", p.delayFb);
    setParamNormalized(apvts_, "delayWet", p.delayWet);
    setParamNormalized(apvts_, "delayPingPong", p.delayPingPong ? 1.f : 0.f);

    setParamNormalized(apvts_, "compOn", p.compOn ? 1.f : 0.f);
    setParamNormalized(apvts_, "compAmt", p.compAmt);

    setParamNormalized(apvts_, "reverbOn", p.reverbOn ? 1.f : 0.f);
    setParamNormalized(apvts_, "reverbType", static_cast<float>(p.reverbType));
    setParamNormalized(apvts_, "reverbWet", p.reverbWet);
}

void NordStage4Processor::applyStateFromVar(const juce::var& payload) {
    auto* obj = payload.getDynamicObject();
    if (!obj)
        return;

    const auto& props = obj->getProperties();
    for (int i = 0; i < props.size(); ++i) {
        const auto key = props.getName(i).toString();
        const auto& val = props.getValueAt(i);
        if (val.isBool()) {
            setParamNormalized(apvts_, key, static_cast<bool>(val) ? 1.0f : 0.0f);
        } else if (val.isDouble() || val.isInt() || val.isInt64()) {
            const float f = static_cast<float>(val);
            if (std::isfinite(f))
                setParamNormalized(apvts_, key, f);
        }
    }

    auto readBool = [&obj](const char* name, bool defVal) {
        return obj->hasProperty(name) ? static_cast<bool>(obj->getProperty(name)) : defVal;
    };
    auto readFloat = [&obj](const char* name, float defVal) {
        return obj->hasProperty(name) ? static_cast<float>(obj->getProperty(name)) : defVal;
    };
    auto readInt = [&obj](const char* name, int defVal) {
        return obj->hasProperty(name) ? static_cast<int>(obj->getProperty(name)) : defVal;
    };
    auto readStr = [&obj](const char* name) -> std::string {
        return obj->hasProperty(name) ? obj->getProperty(name).toString().toStdString() : std::string();
    };

    pianoLayerA_.store(readBool("pianoLayerA", true));
    pianoLayerB_.store(readBool("pianoLayerB", false));
    pianoLevelA_.store(readFloat("pianoLevelA", 0.72f));
    pianoLevelB_.store(readFloat("pianoLevelB", 0.72f));
    pianoSoftRelease_.store(readBool("pianoSoftRelease", false));

    synthLayerA_.store(readBool("synthLayerA", true));
    synthLayerB_.store(readBool("synthLayerB", false));
    synthLayerC_.store(readBool("synthLayerC", false));
    synthLevelA_.store(readFloat("synthLevelA", 0.65f));
    synthLevelB_.store(readFloat("synthLevelB", 0.65f));
    synthLevelC_.store(readFloat("synthLevelC", 0.65f));
    synthSamplesA_.store(readBool("synthSamplesA", false));
    synthSamplesB_.store(readBool("synthSamplesB", false));
    synthSamplesC_.store(readBool("synthSamplesC", false));

    {
        const juce::ScopedLock lock(sf2RegistryLock_);
        desiredSf2Slots_[0] = { readStr("pianoSf2IdA"), readInt("pianoSf2BankA", 0), readInt("pianoSf2PresetA", 0) };
        desiredSf2Slots_[1] = { readStr("pianoSf2IdB"), readInt("pianoSf2BankB", 0), readInt("pianoSf2PresetB", 0) };
        desiredSf2Slots_[2] = { readStr("synthSf2IdA"), readInt("synthSf2BankA", 0), readInt("synthSf2PresetA", 0) };
        desiredSf2Slots_[3] = { readStr("synthSf2IdB"), readInt("synthSf2BankB", 0), readInt("synthSf2PresetB", 0) };
        desiredSf2Slots_[4] = { readStr("synthSf2IdC"), readInt("synthSf2BankC", 0), readInt("synthSf2PresetC", 0) };
        desiredSf2Slots_[5] = { readStr("organSf2Id"),  readInt("organSf2Bank", 0),  readInt("organSf2Preset", 0) };
    }
    refreshSf2LayerBindings();
}

void NordStage4Processor::setSf2StatusCallback(Sf2StatusCallback cb) {
    const juce::ScopedLock lock(sf2StatusLock_);
    sf2StatusCallback_ = std::move(cb);
}

void NordStage4Processor::emitSf2Status(const std::string& sourceId,
                                        const char* status,
                                        const char* reason,
                                        size_t presetsCount,
                                        size_t zonesCount) {
    Sf2StatusCallback cb;
    {
        const juce::ScopedLock lock(sf2StatusLock_);
        cb = sf2StatusCallback_;
    }
    if (!cb) return;
    auto* obj = new juce::DynamicObject();
    obj->setProperty("sourceId", juce::String(sourceId));
    obj->setProperty("status", juce::String(status));
    if (reason != nullptr && reason[0] != '\0')
        obj->setProperty("reason", juce::String(reason));
    if (presetsCount > 0)
        obj->setProperty("presets", static_cast<int>(presetsCount));
    if (zonesCount > 0)
        obj->setProperty("zones", static_cast<int>(zonesCount));
    cb(juce::var(obj));
}

void NordStage4Processor::touchSf2LruLocked(const std::string& key) {
    auto it = std::find(sf2LruOrder_.begin(), sf2LruOrder_.end(), key);
    if (it != sf2LruOrder_.end()) {
        sf2LruOrder_.erase(it);
    }
    sf2LruOrder_.push_back(key);
}

void NordStage4Processor::evictSf2LruLocked(std::vector<std::string>& evictedOut) {
    auto isSlotActive = [this](const std::string& key) {
        for (const auto& slot : desiredSf2Slots_) {
            if (slot.sourceId == key)
                return true;
        }
        return false;
    };

    size_t i = 0;
    while (sf2Registry_.size() > kMaxCachedSf2Banks && i < sf2LruOrder_.size()) {
        const std::string candidate = sf2LruOrder_[i];
        if (isSlotActive(candidate)) {
            ++i;
            continue;
        }
        sf2Registry_.erase(candidate);
        sf2LruOrder_.erase(sf2LruOrder_.begin() + static_cast<std::ptrdiff_t>(i));
        evictedOut.push_back(candidate);
    }
}

void NordStage4Processor::refreshSf2LayerBindings() {
    std::array<DesiredSf2Assignment, 6> desiredCopy;
    std::array<std::shared_ptr<const nord::Sf2Bank>, 6> resolvedBanks;
    std::vector<std::string> missingIds;
    {
        const juce::ScopedLock lock(sf2RegistryLock_);
        desiredCopy = desiredSf2Slots_;
        for (size_t i = 0; i < 6; ++i) {
            if (!desiredCopy[i].sourceId.empty()) {
                auto it = sf2Registry_.find(desiredCopy[i].sourceId);
                if (it != sf2Registry_.end()) {
                    resolvedBanks[i] = it->second;
                    touchSf2LruLocked(desiredCopy[i].sourceId);
                } else if (sf2PendingUploads_.find(desiredCopy[i].sourceId) == sf2PendingUploads_.end() &&
                           sf2ParsingIds_.find(desiredCopy[i].sourceId) == sf2ParsingIds_.end()) {
                    missingIds.push_back(desiredCopy[i].sourceId);
                }
            }
        }
    }

    for (size_t i = 0; i < 6; ++i) {
        dspEngine_.setSf2Target(
            static_cast<nord::Sf2SectionKind>(i),
            std::move(resolvedBanks[i]),
            desiredCopy[i].bank,
            desiredCopy[i].preset);
    }
    for (const auto& id : missingIds) {
        emitSf2Status(id, "missing");
    }
}

void NordStage4Processor::sf2UploadBegin(const juce::String& sourceId, int totalBytes) {
    const auto key = sourceId.toStdString();
    if (key.empty()) return;

    const juce::ScopedLock lock(sf2RegistryLock_);
    if (sf2Registry_.find(key) != sf2Registry_.end()) {
        touchSf2LruLocked(key);
        return; // Already parsed and cached
    }
    if (sf2ParsingIds_.find(key) != sf2ParsingIds_.end())
        return; // Currently parsing in background worker

    juce::MemoryBlock mb;
    size_t expected = 0;
    if (totalBytes > 0 && static_cast<size_t>(totalBytes) <= 512ULL * 1024ULL * 1024ULL) {
        expected = static_cast<size_t>(totalBytes);
        mb.ensureSize(expected);
        mb.setSize(0);
    }
    sf2PendingUploads_[key] = std::move(mb);
    sf2ExpectedSizes_[key] = expected;
    sf2CorruptUploads_.erase(key);
}

void NordStage4Processor::sf2UploadChunk(const juce::String& sourceId, const juce::String& base64Chunk) {
    const auto key = sourceId.toStdString();
    if (key.empty() || base64Chunk.isEmpty()) return;

    juce::MemoryOutputStream decoded;
    if (!juce::Base64::convertFromBase64(decoded, base64Chunk)) {
        const juce::ScopedLock lock(sf2RegistryLock_);
        sf2CorruptUploads_.insert(key);
        sf2PendingUploads_.erase(key);
        return;
    }

    const juce::ScopedLock lock(sf2RegistryLock_);
    if (sf2CorruptUploads_.find(key) != sf2CorruptUploads_.end())
        return;
    auto it = sf2PendingUploads_.find(key);
    if (it != sf2PendingUploads_.end()) {
        it->second.append(decoded.getData(), decoded.getDataSize());
    }
}

void NordStage4Processor::sf2UploadCommit(const juce::String& sourceId) {
    const auto key = sourceId.toStdString();
    if (key.empty()) return;

    juce::MemoryBlock rawData;
    const char* failReason = nullptr;
    {
        const juce::ScopedLock lock(sf2RegistryLock_);
        if (sf2Registry_.find(key) != sf2Registry_.end()) {
            touchSf2LruLocked(key);
            sf2PendingUploads_.erase(key);
            sf2ExpectedSizes_.erase(key);
            sf2CorruptUploads_.erase(key);
            return;
        }
        if (sf2ParsingIds_.find(key) != sf2ParsingIds_.end()) {
            sf2PendingUploads_.erase(key);
            sf2ExpectedSizes_.erase(key);
            sf2CorruptUploads_.erase(key);
            return;
        }
        if (sf2CorruptUploads_.erase(key) > 0) {
            sf2PendingUploads_.erase(key);
            sf2ExpectedSizes_.erase(key);
            failReason = "base64";
        } else {
            auto it = sf2PendingUploads_.find(key);
            size_t expected = 0;
            if (auto expIt = sf2ExpectedSizes_.find(key); expIt != sf2ExpectedSizes_.end()) {
                expected = expIt->second;
                sf2ExpectedSizes_.erase(expIt);
            }
            if (it == sf2PendingUploads_.end()) {
                failReason = "missing_upload";
            } else if (it->second.getSize() < 24) {
                sf2PendingUploads_.erase(it);
                failReason = "too_small";
            } else if (expected > 0 && it->second.getSize() != expected) {
                sf2PendingUploads_.erase(it);
                failReason = "truncated";
            } else {
                rawData = std::move(it->second);
                sf2PendingUploads_.erase(it);
                sf2ParsingIds_.insert(key);
            }
        }
    }

    if (failReason != nullptr) {
        emitSf2Status(key, "failed", failReason);
        return;
    }

    auto alive = aliveFlag_;
    auto doneFlag = std::make_shared<std::atomic<bool>>(false);
    std::vector<Sf2WorkerTask> finished;
    {
        const juce::ScopedLock wLock(sf2WorkerLock_);
        for (auto it = sf2WorkerThreads_.begin(); it != sf2WorkerThreads_.end(); ) {
            if (it->done && it->done->load(std::memory_order_acquire)) {
                finished.push_back(std::move(*it));
                it = sf2WorkerThreads_.erase(it);
            } else {
                ++it;
            }
        }
    }
    for (auto& task : finished) {
        if (task.thread.joinable())
            task.thread.join();
    }

    Sf2WorkerTask newTask;
    newTask.done = doneFlag;
    newTask.thread = std::thread([this, alive, doneFlag, key, raw = std::move(rawData)]() {
        auto bank = nord::Sf2Bank::parseFromMemory(key, raw.getData(), raw.getSize());
        if (alive->load()) {
            if (bank) {
                const size_t presetCount = bank->getPresetCount();
                const size_t zoneCount = bank->getTotalZoneCount();
                std::vector<std::string> evicted;
                {
                    const juce::ScopedLock lock(sf2RegistryLock_);
                    sf2ParsingIds_.erase(key);
                    sf2Registry_[key] = std::move(bank);
                    touchSf2LruLocked(key);
                    evictSf2LruLocked(evicted);
                }

                juce::MessageManager::callAsync([this, alive, key, presetCount, zoneCount, evicted = std::move(evicted)]() {
                    if (!alive->load())
                        return;
                    refreshSf2LayerBindings();
                    emitSf2Status(key, "loaded", nullptr, presetCount, zoneCount);
                    for (const auto& ev : evicted) {
                        emitSf2Status(ev, "evicted");
                    }
                });
            } else {
                {
                    const juce::ScopedLock lock(sf2RegistryLock_);
                    sf2ParsingIds_.erase(key);
                }
                juce::MessageManager::callAsync([this, alive, key]() {
                    if (!alive->load())
                        return;
                    emitSf2Status(key, "failed", "parse_error");
                });
            }
        }
        doneFlag->store(true, std::memory_order_release);
    });

    const juce::ScopedLock wLock(sf2WorkerLock_);
    sf2WorkerThreads_.push_back(std::move(newTask));
}

void NordStage4Processor::setSustainPedal(bool down) {
    pendingSustainEvent_.store(down ? 1 : 0, std::memory_order_release);
}

void NordStage4Processor::getStateInformation(juce::MemoryBlock& destData) {
    auto state = apvts_.copyState();
    std::unique_ptr<juce::XmlElement> xml(state.createXml());
    if (xml) {
        if (auto rackXml = pluginHostRack_.saveStateToXml()) {
            if (auto* existing = xml->getChildByName("VST3_RACK_STATE")) {
                xml->removeChildElement(existing, true);
            }
            xml->addChildElement(rackXml.release());
        }
        copyXmlToBinary(*xml, destData);
    }
}

void NordStage4Processor::setStateInformation(const void* data, int sizeInBytes) {
    std::unique_ptr<juce::XmlElement> xmlState(getXmlFromBinary(data, sizeInBytes));
    if (xmlState && xmlState->hasTagName(apvts_.state.getType())) {
        if (auto* rackXml = xmlState->getChildByName("VST3_RACK_STATE")) {
            pluginHostRack_.restoreStateFromXml(*rackXml);
            xmlState->removeChildElement(rackXml, true);
        }
        apvts_.replaceState(juce::ValueTree::fromXml(*xmlState));
    }
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() {
    return new NordStage4Processor();
}
