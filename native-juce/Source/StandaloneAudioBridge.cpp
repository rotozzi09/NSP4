#include "StandaloneAudioHooks.h"
#include <juce_audio_devices/juce_audio_devices.h>
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_audio_utils/juce_audio_utils.h>
#include <juce_audio_plugin_client/juce_audio_plugin_client.h>
#include <juce_audio_plugin_client/Standalone/juce_StandaloneFilterWindow.h>

namespace {

bool standaloneIsAvailable() {
    return juce::JUCEApplicationBase::isStandaloneApp() &&
           juce::StandalonePluginHolder::getInstance() != nullptr;
}

juce::AudioDeviceManager* standaloneGetDeviceManager() {
    if (auto* holder = juce::StandalonePluginHolder::getInstance())
        return &holder->deviceManager;
    return nullptr;
}

void standaloneShowNativeSettingsDialog() {
    if (auto* holder = juce::StandalonePluginHolder::getInstance())
        holder->showAudioSettingsDialog();
}

void standaloneSaveSettings() {
    if (auto* holder = juce::StandalonePluginHolder::getInstance())
        holder->saveAudioDeviceState();
}

struct StandaloneAudioHookRegistrar {
    StandaloneAudioHookRegistrar() {
        auto& hooks = nord::getStandaloneAudioHooks();
        hooks.isAvailable = &standaloneIsAvailable;
        hooks.getDeviceManager = &standaloneGetDeviceManager;
        hooks.showNativeSettingsDialog = &standaloneShowNativeSettingsDialog;
        hooks.saveSettings = &standaloneSaveSettings;
    }
};

static StandaloneAudioHookRegistrar gStandaloneAudioHookRegistrar;

} // namespace
