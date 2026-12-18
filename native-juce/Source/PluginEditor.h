#pragma once

#include "NordLookAndFeel.h"
#include "PluginProcessor.h"
#include <juce_audio_utils/juce_audio_utils.h>
#include <array>
#include <memory>

class NordStage4Editor : public juce::AudioProcessorEditor {
public:
    explicit NordStage4Editor(NordStage4Processor&);
    ~NordStage4Editor() override;

    void paint(juce::Graphics&) override;
    void resized() override;

private:
    using SliderAttachment = juce::AudioProcessorValueTreeState::SliderAttachment;
    using ButtonAttachment = juce::AudioProcessorValueTreeState::ButtonAttachment;

    void setupKnob(juce::Slider& s, const juce::String& labelText, const juce::String& paramId);
    void setupFader(juce::Slider& s, const juce::String& labelText, const juce::String& paramId);
    void setupToggle(juce::TextButton& b, const juce::String& text, const juce::String& paramId);

    NordStage4Processor& processorRef_;
    nord::NordLookAndFeel lookAndFeel_;

    // Program Selector Buttons
    std::array<juce::TextButton, 5> programButtons_;

    // Master
    juce::Slider masterLevelKnob_;

    // Organ
    juce::TextButton organOnBtn_, rotaryOnBtn_;
    juce::Slider organLevelFader_, rotaryDriveKnob_;
    std::array<juce::Slider, 9> drawbars_;

    // Piano
    juce::TextButton pianoOnBtn_, stringResBtn_;
    juce::Slider pianoLevelFader_, pianoBrightKnob_;

    // Synth
    juce::TextButton synthOnBtn_, arpOnBtn_;
    juce::Slider synthLevelFader_, cutoffKnob_, resKnob_, filterEnvKnob_, attackKnob_, releaseKnob_, unisonKnob_;

    // Effects
    juce::TextButton mod1OnBtn_, mod2OnBtn_, ampOnBtn_, delayOnBtn_, compOnBtn_, reverbOnBtn_;
    juce::Slider mod1RateKnob_, mod1AmtKnob_, mod2AmtKnob_, ampDriveKnob_, delayMsKnob_, delayWetKnob_, compAmtKnob_, reverbWetKnob_;

    // Labels for controls
    std::vector<std::unique_ptr<juce::Label>> labels_;

    // Native 73-key hardware-accelerated keyboard
    juce::MidiKeyboardComponent keyboard_;

    // Attachments
    std::vector<std::unique_ptr<SliderAttachment>> sliderAttachments_;
    std::vector<std::unique_ptr<ButtonAttachment>> buttonAttachments_;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(NordStage4Editor)
};
