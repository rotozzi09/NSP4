#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_audio_utils/juce_audio_utils.h>
#include <array>
#include <atomic>
#include <functional>
#include <memory>
#include <thread>

namespace nord {

class PluginHostRack {
public:
    static constexpr int kNumSlots = 3;

    using StateCallback = std::function<void(const juce::var&)>;

    PluginHostRack();
    ~PluginHostRack();

    void prepare(double sampleRate, int maxBlockSize);
    void release();
    void process(juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midiMessages);

    void setStateCallback(StateCallback cb);
    juce::var buildStateVar() const;

    // Scanner actions
    void startScan(bool clearExisting);
    void clearCache();
    void browseAndLoadFile(int slotIndex);

    // Slot actions
    void loadPluginByIdentifier(int slotIndex, const juce::String& identifier);
    void unloadSlot(int slotIndex);
    void setSlotPower(int slotIndex, bool isOn);
    void openSlotEditor(int slotIndex);
    void closeSlotEditor(int slotIndex);

    // DAW state persistence
    std::unique_ptr<juce::XmlElement> saveStateToXml() const;
    void restoreStateFromXml(const juce::XmlElement& xml);

private:
    class PluginEditorWindow : public juce::DocumentWindow {
    public:
        PluginEditorWindow(const juce::String& title,
                           juce::AudioProcessor& processor,
                           std::function<void()> onClose);
        ~PluginEditorWindow() override;

        void closeButtonPressed() override;

    private:
        std::function<void()> onClose_;
        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(PluginEditorWindow)
    };

    struct Slot {
        int index = 0;
        juce::CriticalSection audioLock;
        std::unique_ptr<juce::AudioPluginInstance> instance;
        juce::PluginDescription description;
        bool hasDescription = false;
        std::atomic<bool> isOn { true };
        std::atomic<bool> loading { false };
        juce::String lastError;
        std::unique_ptr<PluginEditorWindow> editorWindow;
        juce::AudioBuffer<float> scratchBuffer;
        juce::MidiBuffer scratchMidi;
    };

    juce::File getAppDataDir() const;
    juce::File getPluginCacheFile() const;
    juce::File getDeadMansPedalFile() const;
    void loadCachedPlugins();
    void saveCachedPlugins() const;
    void notifyStateChanged();
    bool isSelfPlugin(const juce::PluginDescription& desc) const;
    void instantiateIntoSlot(int slotIndex,
                             const juce::PluginDescription& desc,
                             const juce::MemoryBlock* stateToRestore = nullptr);
    void loadPluginFromFile(int slotIndex, const juce::File& file);
    void ensureScratchBufferCapacity(Slot& slot, int numChannels, int numSamples);

    juce::AudioPluginFormatManager formatManager_;

    mutable juce::CriticalSection catalogLock_;
    juce::KnownPluginList knownPlugins_;

    std::array<Slot, kNumSlots> slots_;

    std::atomic<double> sampleRate_ { 44100.0 };
    std::atomic<int> maxBlockSize_ { 512 };

    std::atomic<bool> scanning_ { false };
    std::atomic<bool> cancelScan_ { false };
    std::atomic<float> scanProgress_ { 0.0f };
    juce::CriticalSection statusLock_;
    juce::String currentScanPlugin_;
    juce::String lastGlobalError_;
    std::thread scanThread_;

    std::unique_ptr<juce::FileChooser> activeChooser_;

    juce::CriticalSection callbackLock_;
    StateCallback onStateChanged_;

    std::shared_ptr<std::atomic<bool>> alive_ = std::make_shared<std::atomic<bool>>(true);

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(PluginHostRack)
};

} // namespace nord
