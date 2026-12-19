#pragma once

#include "NordDspEngine.h"
#include "NordState.h"
#include "PluginHostRack.h"
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_audio_utils/juce_audio_utils.h>
#include <atomic>

class NordStage4Processor : public juce::AudioProcessor {
public:
    NordStage4Processor();
    ~NordStage4Processor() override = default;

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

private:
    static juce::AudioProcessorValueTreeState::ParameterLayout createParameterLayout();
    nord::LiveParamsSnapshot readParamsSnapshot() const;

    juce::AudioProcessorValueTreeState apvts_;
    juce::MidiKeyboardState keyboardState_;
    nord::NordDspEngine dspEngine_;
    nord::PluginHostRack pluginHostRack_;
    std::atomic<int> pendingSustainEvent_ { -1 };
    int currentProgramIndex_ = 0;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(NordStage4Processor)
};
