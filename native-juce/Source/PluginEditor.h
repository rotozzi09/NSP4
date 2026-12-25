#pragma once

#include "PluginProcessor.h"
#include "NordBankDecoder.h"
#include <juce_audio_utils/juce_audio_utils.h>
#include <juce_gui_extra/juce_gui_extra.h>
#include <atomic>
#include <memory>
#include <optional>
#include <string>
#include <thread>
#include <unordered_map>
#include <vector>

class NordStage4Editor : public juce::AudioProcessorEditor,
                         private juce::Timer,
                         private juce::ChangeListener {
public:
    explicit NordStage4Editor(NordStage4Processor&);
    ~NordStage4Editor() override;

    void paint(juce::Graphics&) override;
    void resized() override;

private:
    void timerCallback() override;
    void changeListenerCallback(juce::ChangeBroadcaster* source) override;
    void attachStandaloneAudioListener();
    void detachStandaloneAudioListener();
    juce::var buildNativeAudioStateVar(const juce::String& errorMsg, bool rescanDevices);
    void emitNativeAudioState(const juce::String& errorMsg = {}, bool rescanDevices = false);
    void applyNativeAudioConfig(const juce::var& payload);

    juce::WebBrowserComponent::Options createWebBrowserOptions();
    std::optional<juce::WebBrowserComponent::Resource> getResource(const juce::String& url);
    static juce::String getMimeTypeForPath(const juce::String& path);
    void initWebUiArchive();
    void browseTimbreSelection(bool folderMode, const juce::String& category);
    void scanAndEmitTimbres(std::vector<juce::File> targets, bool folderMode, const juce::String& category);

    NordStage4Processor& processorRef_;
    juce::AudioDeviceManager* attachedDeviceManager_ = nullptr;
    bool audioDevicesScanned_ = false;

    // Embedded React/Vite production UI archive (webui.zip in BinaryData)
    juce::CriticalSection zipLock_;
    std::unique_ptr<juce::MemoryInputStream> zipStream_;
    std::unique_ptr<juce::ZipFile> webUiZip_;
    std::unordered_map<std::string, int> zipEntryIndex_;

    std::unique_ptr<juce::WebBrowserComponent> webBrowser_;
    std::unique_ptr<juce::FileChooser> timbreChooser_;
    std::shared_ptr<std::atomic<bool>> aliveFlag_ = std::make_shared<std::atomic<bool>>(true);
    std::vector<std::thread> scanThreads_;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(NordStage4Editor)
};
