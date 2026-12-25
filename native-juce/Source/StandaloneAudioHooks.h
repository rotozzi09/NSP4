#pragma once

#include <juce_audio_devices/juce_audio_devices.h>

namespace nord {

struct StandaloneAudioHooks {
    bool (*isAvailable)() = nullptr;
    juce::AudioDeviceManager* (*getDeviceManager)() = nullptr;
    void (*showNativeSettingsDialog)() = nullptr;
    void (*saveSettings)() = nullptr;
};

inline StandaloneAudioHooks& getStandaloneAudioHooks() noexcept {
    static StandaloneAudioHooks hooks;
    return hooks;
}

} // namespace nord
