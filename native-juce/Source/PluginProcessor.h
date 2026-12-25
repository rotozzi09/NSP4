#pragma once

#include "NordDspEngine.h"
#include "NordState.h"
#include "PluginHostRack.h"
#include "Sf2Engine.h"
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_audio_utils/juce_audio_utils.h>
#include <array>
#include <atomic>
#include <functional>
#include <memory>
#include <string>
#include <thread>
#include <unordered_map>
#include <unordered_set>
#include <vector>

class NordStage4Processor : public juce::AudioProcessor {
public:
    NordStage4Processor();
    ~NordStage4Processor() override;

    void prepareToPlay(double sampleRate, int samplesPerBlock) override;
    void releaseResources() override;

    bool isBusesLayoutSupported(const BusesLayout& layouts) const override;
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return "Nord Stage 4 Native"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 2.5; }

    int getNumPrograms() override;
    int getCurrentProgram() override;
    void setCurrentProgram(int index) override;
    const juce::String getProgramName(int index) override;
    void changeProgramName(int index, const juce::String& newName) override;

    void getStateInformation(juce::MemoryBlock& destData) override;
    void setStateInformation(const void* data, int sizeInBytes) override;

    juce::AudioProcessorValueTreeState& getApvts() { return apvts_; }
    juce::MidiKeyboardState& getKeyboardState() { return keyboardState_; }
    nord::PluginHostRack& getPluginHostRack() { return pluginHostRack_; }
    void loadFactoryProgram(int index);
    void applyStateFromVar(const juce::var& payload);
    void setSustainPedal(bool down);
    void triggerPanic();

    // SoundFont / Nord Bank chunked upload, cancellation, direct disk loading & registry
    using Sf2StatusCallback = std::function<void(const juce::var&)>;
    void setSf2StatusCallback(Sf2StatusCallback cb);
    void sf2UploadBegin(const juce::String& sourceId, int totalBytes);
    void sf2UploadChunk(const juce::String& sourceId, const juce::String& base64Chunk);
    void sf2UploadCommit(const juce::String& sourceId);
    void sf2UploadCancel(const juce::String& sourceId);
    void sf2LoadNativeFile(const juce::String& sourceId, const juce::String& filePath);

    // Lock-free MIDI CC queue so physical controller CCs reach WebView MIDI Learn
    bool popMidiCcEvent(int& channel, int& cc, int& value);

private:
    struct DesiredSf2Assignment {
        std::string sourceId;
        int bank = 0;
        int preset = 0;
    };

    static juce::AudioProcessorValueTreeState::ParameterLayout createParameterLayout();
    nord::LiveParamsSnapshot readParamsSnapshot() const;
    void refreshSf2LayerBindings();

    juce::AudioProcessorValueTreeState apvts_;
    juce::MidiKeyboardState keyboardState_;
    nord::NordDspEngine dspEngine_;
    nord::PluginHostRack pluginHostRack_;
    std::atomic<int> pendingSustainEvent_ { -1 };
    std::atomic<bool> pendingPanicEvent_ { false };
    int currentProgramIndex_ = 0;

    // Layer enables/levels/sample assignments synced directly from WebView
    std::atomic<bool> organHasSample_ { false };

    std::atomic<bool> pianoLayerA_ { true };
    std::atomic<bool> pianoLayerB_ { false };
    std::atomic<bool> pianoHasSampleA_ { false };
    std::atomic<bool> pianoHasSampleB_ { false };
    std::atomic<float> pianoLevelA_ { 0.72f };
    std::atomic<float> pianoLevelB_ { 0.72f };
    std::atomic<bool> pianoSoftRelease_ { false };

    std::atomic<bool> synthLayerA_ { true };
    std::atomic<bool> synthLayerB_ { false };
    std::atomic<bool> synthLayerC_ { false };
    std::atomic<bool> synthHasSampleA_ { false };
    std::atomic<bool> synthHasSampleB_ { false };
    std::atomic<bool> synthHasSampleC_ { false };
    std::atomic<float> synthLevelA_ { 0.65f };
    std::atomic<float> synthLevelB_ { 0.65f };
    std::atomic<float> synthLevelC_ { 0.65f };
    std::atomic<bool> synthSamplesA_ { false };
    std::atomic<bool> synthSamplesB_ { false };
    std::atomic<bool> synthSamplesC_ { false };

    // Independent per-section Layer FX state synced from WebView (0=Organ, 1=Piano, 2=Synth)
    std::atomic<bool> hasPerSectionFx_ { false };
    mutable juce::CriticalSection sectionFxLock_;
    std::array<nord::SectionFxParams, 3> sectionFxState_ {};
    mutable std::array<nord::SectionFxParams, 3> audioSectionFxCache_ {};

    // SF2/NPNO/NSMP storage + async parser state (message thread + worker)
    struct Sf2WorkerTask {
        std::thread thread;
        std::shared_ptr<std::atomic<bool>> done;
    };
    static constexpr size_t kMaxCachedSf2Banks = 8;
    static constexpr size_t kMaxCachedSf2Bytes = 1200ULL * 1024ULL * 1024ULL; // 1.2 GB decoded PCM ceiling
    void emitSf2Status(const std::string& sourceId,
                       const char* status,
                       const char* reason = nullptr,
                       size_t presetsCount = 0,
                       size_t zonesCount = 0);
    void touchSf2LruLocked(const std::string& key);
    void evictSf2LruLocked(std::vector<std::string>& evictedOut);
    void launchAsyncParseTask(const std::string& key, juce::MemoryBlock rawData);

    juce::CriticalSection sf2StatusLock_;
    Sf2StatusCallback sf2StatusCallback_;
    std::shared_ptr<std::atomic<bool>> aliveFlag_ = std::make_shared<std::atomic<bool>>(true);
    juce::CriticalSection sf2RegistryLock_;
    std::unordered_map<std::string, juce::MemoryBlock> sf2PendingUploads_;
    std::unordered_map<std::string, size_t> sf2ExpectedSizes_;
    std::unordered_set<std::string> sf2CorruptUploads_;
    std::unordered_set<std::string> sf2ParsingIds_;
    std::unordered_map<std::string, std::shared_ptr<const nord::Sf2Bank>> sf2Registry_;
    std::vector<std::string> sf2LruOrder_;
    std::array<DesiredSf2Assignment, 6> desiredSf2Slots_ {};
    juce::CriticalSection sf2WorkerLock_;
    std::vector<Sf2WorkerTask> sf2WorkerThreads_;

    static constexpr size_t kMidiCcRingSize = 64;
    std::array<std::atomic<uint32_t>, kMidiCcRingSize> midiCcRing_ {};
    std::atomic<size_t> midiCcWrite_ { 0 };
    std::atomic<size_t> midiCcRead_ { 0 };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(NordStage4Processor)
};
