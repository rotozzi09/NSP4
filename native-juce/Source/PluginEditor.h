#pragma once

#include "PluginProcessor.h"
#include <juce_audio_utils/juce_audio_utils.h>
#include <juce_gui_extra/juce_gui_extra.h>
#include <memory>
#include <optional>
#include <string>
#include <unordered_map>

class NordStage4Editor : public juce::AudioProcessorEditor, private juce::Timer {
public:
    explicit NordStage4Editor(NordStage4Processor&);
    ~NordStage4Editor() override;

    void paint(juce::Graphics&) override;
    void resized() override;

private:
    void timerCallback() override;
    juce::WebBrowserComponent::Options createWebBrowserOptions();
    std::optional<juce::WebBrowserComponent::Resource> getResource(const juce::String& url);
    static juce::String getMimeTypeForPath(const juce::String& path);
    void initWebUiArchive();

    NordStage4Processor& processorRef_;

    // Embedded React/Vite production UI archive (webui.zip in BinaryData)
    juce::CriticalSection zipLock_;
    std::unique_ptr<juce::MemoryInputStream> zipStream_;
    std::unique_ptr<juce::ZipFile> webUiZip_;
    std::unordered_map<std::string, int> zipEntryIndex_;

    std::unique_ptr<juce::WebBrowserComponent> webBrowser_;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(NordStage4Editor)
};
