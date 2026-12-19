#pragma once

#include "NordDspEngine.h"
#include "NordState.h"
#include "PluginHostRack.h"
#include "Sf2Engine.h"
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_audio_utils/juce_audio_utils.h>
#include <array>
#include <atomic>
#include <memory>
#include <string>
#include <thread>
#include <unordered_map>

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

    // SoundFont 2 chunked upload & registry
    void sf2UploadBegin(const juce::String& sourceId, int totalBytes);
    void sf2UploadChunk(const juce::String& sourceId, const juce::String& base64Chunk);
    void sf2UploadCommit(const juce::String& sourceId);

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
    int currentProgramIndex_ = 0;

    // Layer enables/levels synced directly from WebView
    std::atomic<bool> pianoLayerA_ { true };
    std::atomic<bool> pianoLayerB_ { false };
    std::atomic<float> pianoLevelA_ { 0.72f };
    std::atomic<float> pianoLevelB_ { 0.72f };
    std::atomic<bool> pianoSoftRelease_ { false };

    std::atomic<bool> synthLayerA_ { true };
    std::atomic<bool> synthLayerB_ { false };
    std::atomic<bool> synthLayerC_ { false };
    std::atomic<float> synthLevelA_ { 0.65f };
    std::atomic<float> synthLevelB_ { 0.65f };
    std::atomic<float> synthLevelC_ { 0.65f };
    std::atomic<bool> synthSamplesA_ { false };
    std::atomic<bool> synthSamplesB_ { false };
    std::atomic<bool> synthSamplesC_ { false };

    // SF2 storage + async parser state (message thread + worker)
    std::shared_ptr<std::atomic<bool>> aliveFlag_ = std::make_shared<std::atomic<bool>>(true);
    juce::CriticalSection sf2RegistryLock_;
    std::unordered_map<std::string, juce::MemoryBlock> sf2PendingUploads_;
    std::unordered_map<std::string, std::shared_ptr<const nord::Sf2Bank>> sf2Registry_;
    std::array<DesiredSf2Assignment, 5> desiredSf2Slots_ {};
    juce::CriticalSection sf2WorkerLock_;
    std::vector<std::thread> sf2WorkerThreads_;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(NordStage4Processor)
};
