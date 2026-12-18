#include "PluginEditor.h"
#include "NordState.h"

namespace {
void drawSectionPanel(juce::Graphics& g,
                      juce::Rectangle<int> bounds,
                      const juce::String& title,
                      const juce::String& subtitle) {
    auto r = bounds.toFloat();
    g.setColour(juce::Colour(0xff1c1f25));
    g.fillRoundedRectangle(r, 6.0f);

    g.setColour(juce::Colour(0xff383d47));
    g.drawRoundedRectangle(r, 6.0f, 1.0f);

    // Brushed aluminum header bar
    auto hdr = r.removeFromTop(24.0f);
    juce::ColourGradient hdrGrad(juce::Colour(0xffd2d6de), hdr.getX(), hdr.getY(),
                                 juce::Colour(0xffaeb4be), hdr.getX(), hdr.getBottom(), false);
    g.setGradientFill(hdrGrad);
    g.fillRoundedRectangle(hdr.getX(), hdr.getY(), hdr.getWidth(), hdr.getHeight(), 5.0f);

    g.setColour(juce::Colour(0xff14171c));
    g.setFont(juce::FontOptions(12.5f, juce::Font::bold));
    g.drawText(title + "  " + subtitle, hdr.toNearestInt().reduced(8, 0), juce::Justification::centredLeft);
}
} // namespace

NordStage4Editor::NordStage4Editor(NordStage4Processor& p)
    : AudioProcessorEditor(&p),
      processorRef_(p),
      keyboard_(p.getKeyboardState(), juce::MidiKeyboardComponent::horizontalKeyboard) {
    setLookAndFeel(&lookAndFeel_);

    // Program preset buttons
    const auto& programs = nord::getFactoryPrograms();
    for (size_t i = 0; i < programButtons_.size() && i < programs.size(); ++i) {
        auto& btn = programButtons_[i];
        btn.setButtonText(programs[i].code + " " + programs[i].name);
        btn.setClickingTogglesState(false);
        btn.onClick = [this, idx = static_cast<int>(i)]() {
            processorRef_.loadFactoryProgram(idx);
            repaint();
        };
        addAndMakeVisible(btn);
    }

    // Master
    setupKnob(masterLevelKnob_, "MASTER", "masterLevel");

    // Organ
    setupToggle(organOnBtn_, "ORGAN ON", "organOn");
    setupToggle(rotaryOnBtn_, "ROTARY", "rotaryOn");
    setupFader(organLevelFader_, "LEVEL", "organLevel");
    setupKnob(rotaryDriveKnob_, "DRIVE", "rotaryDrive");
    for (int i = 0; i < 9; ++i) {
        static const char* dbLabels[9] = { "16'", "5 1/3'", "8'", "4'", "2 2/3'", "2'", "1 3/5'", "1 1/3'", "1'" };
        setupFader(drawbars_[static_cast<size_t>(i)], dbLabels[i], "drawbar" + juce::String(i));
    }

    // Piano
    setupToggle(pianoOnBtn_, "PIANO ON", "pianoOn");
    setupToggle(stringResBtn_, "STR RES", "stringRes");
    setupFader(pianoLevelFader_, "LEVEL", "pianoLevel");
    setupKnob(pianoBrightKnob_, "TIMBRE", "pianoBright");

    // Synth
    setupToggle(synthOnBtn_, "SYNTH ON", "synthOn");
    setupToggle(arpOnBtn_, "ARP RUN", "arpOn");
    setupFader(synthLevelFader_, "LEVEL", "synthLevel");
    setupKnob(cutoffKnob_, "FREQ", "cutoff");
    setupKnob(resKnob_, "RES", "resonance");
    setupKnob(filterEnvKnob_, "ENV AMT", "filterEnv");
    setupKnob(attackKnob_, "ATTACK", "attack");
    setupKnob(releaseKnob_, "RELEASE", "release");
    setupKnob(unisonKnob_, "UNISON", "unison");

    // Layer Effects
    setupToggle(mod1OnBtn_, "MOD 1", "mod1On");
    setupToggle(mod2OnBtn_, "MOD 2", "mod2On");
    setupToggle(ampOnBtn_, "AMP SIM", "ampOn");
    setupToggle(delayOnBtn_, "DELAY", "delayOn");
    setupToggle(compOnBtn_, "COMP", "compOn");
    setupToggle(reverbOnBtn_, "REVERB", "reverbOn");

    setupKnob(mod1RateKnob_, "M1 RATE", "mod1Rate");
    setupKnob(mod1AmtKnob_, "M1 AMT", "mod1Amt");
    setupKnob(mod2AmtKnob_, "M2 AMT", "mod2Amt");
    setupKnob(ampDriveKnob_, "DRIVE", "ampDrive");
    setupKnob(delayMsKnob_, "TEMPO", "delayMs");
    setupKnob(delayWetKnob_, "DLY WET", "delayWet");
    setupKnob(compAmtKnob_, "COMP", "compAmt");
    setupKnob(reverbWetKnob_, "REV WET", "reverbWet");

    // Playable 73-key Compact Keybed (E1=28 .. E7=100)
    keyboard_.setAvailableRange(28, 100);
    keyboard_.setKeyWidth(24.0f);
    keyboard_.setOctaveForMiddleC(4);
    addAndMakeVisible(keyboard_);

    setResizable(true, true);
    setResizeLimits(1060, 520, 2400, 1200);
    setSize(1340, 620);
}

NordStage4Editor::~NordStage4Editor() {
    setLookAndFeel(nullptr);
}

void NordStage4Editor::setupKnob(juce::Slider& s, const juce::String& labelText, const juce::String& paramId) {
    s.setSliderStyle(juce::Slider::RotaryHorizontalVerticalDrag);
    s.setTextBoxStyle(juce::Slider::NoTextBox, false, 0, 0);
    addAndMakeVisible(s);
    sliderAttachments_.push_back(std::make_unique<SliderAttachment>(processorRef_.getApvts(), paramId, s));

    auto lbl = std::make_unique<juce::Label>(juce::String(), labelText);
    lbl->setJustificationType(juce::Justification::centred);
    lbl->setFont(juce::FontOptions(10.0f, juce::Font::bold));
    lbl->setColour(juce::Label::textColourId, juce::Colour(0xffcbd5e1));
    lbl->attachToComponent(&s, false);
    addAndMakeVisible(*lbl);
    labels_.push_back(std::move(lbl));
}

void NordStage4Editor::setupFader(juce::Slider& s, const juce::String& labelText, const juce::String& paramId) {
    s.setSliderStyle(juce::Slider::LinearVertical);
    s.setTextBoxStyle(juce::Slider::NoTextBox, false, 0, 0);
    addAndMakeVisible(s);
    sliderAttachments_.push_back(std::make_unique<SliderAttachment>(processorRef_.getApvts(), paramId, s));

    auto lbl = std::make_unique<juce::Label>(juce::String(), labelText);
    lbl->setJustificationType(juce::Justification::centred);
    lbl->setFont(juce::FontOptions(9.5f, juce::Font::bold));
    lbl->setColour(juce::Label::textColourId, juce::Colour(0xffcbd5e1));
    lbl->attachToComponent(&s, false);
    addAndMakeVisible(*lbl);
    labels_.push_back(std::move(lbl));
}

void NordStage4Editor::setupToggle(juce::TextButton& b, const juce::String& text, const juce::String& paramId) {
    b.setButtonText(text);
    b.setClickingTogglesState(true);
    addAndMakeVisible(b);
    buttonAttachments_.push_back(std::make_unique<ButtonAttachment>(processorRef_.getApvts(), paramId, b));
}

void NordStage4Editor::paint(juce::Graphics& g) {
    const auto full = getLocalBounds();

    // Nord Crimson Chassis Background
    juce::ColourGradient chassisGrad(juce::Colour(0xffae1219), 0.0f, 0.0f,
                                     juce::Colour(0xff78080e), 0.0f, static_cast<float>(full.getHeight()), false);
    g.setGradientFill(chassisGrad);
    g.fillAll();

    // Left & Right Crimson Wood End Cheeks
    g.setColour(juce::Colour(0xff520509));
    g.fillRect(0, 0, 22, full.getHeight());
    g.fillRect(full.getWidth() - 22, 0, 22, full.getHeight());

    // Top bar strip
    g.setColour(juce::Colour(0xff13151a));
    g.fillRect(22, 0, full.getWidth() - 44, 40);

    g.setColour(juce::Colours::white);
    g.setFont(juce::FontOptions(15.0f, juce::Font::bold));
    g.drawText("NORD STAGE 4  NATIVE (C++ / JUCE)", 34, 0, 290, 40, juce::Justification::centredLeft);

    const int panelTop = 48;
    const int panelH = full.getHeight() - 188;
    const int innerW = full.getWidth() - 56;
    const int startX = 28;

    const int organW = static_cast<int>(innerW * 0.30f);
    const int pianoW = static_cast<int>(innerW * 0.14f);
    const int progW = static_cast<int>(innerW * 0.16f);
    const int synthW = static_cast<int>(innerW * 0.20f);
    const int fxW = innerW - organW - pianoW - progW - synthW - 24;

    int x = startX;
    drawSectionPanel(g, { x, panelTop, organW, panelH }, "ORGAN", "B3 / DRAWBARS");
    x += organW + 6;
    drawSectionPanel(g, { x, panelTop, pianoW, panelH }, "PIANO", "SECTION");
    x += pianoW + 6;
    drawSectionPanel(g, { x, panelTop, progW, panelH }, "PROGRAM", "OLED");

    // Draw Program OLED inside Program bay
    auto oledRect = juce::Rectangle<int>(x + 12, panelTop + 36, progW - 24, 92);
    g.setColour(juce::Colour(0xff05070a));
    g.fillRoundedRectangle(oledRect.toFloat(), 5.0f);
    g.setColour(juce::Colour(0xff3b4252));
    g.drawRoundedRectangle(oledRect.toFloat(), 5.0f, 1.2f);

    const auto& progs = nord::getFactoryPrograms();
    const int progIdx = juce::jlimit(0, static_cast<int>(progs.size()) - 1, processorRef_.getCurrentProgram());
    const auto& activeProg = progs[static_cast<size_t>(progIdx)];

    g.setColour(juce::Colour(0xffe2f1ff));
    g.setFont(juce::FontOptions(17.0f, juce::Font::bold));
    g.drawText(activeProg.code + " " + activeProg.name, oledRect.reduced(10, 8), juce::Justification::topLeft);

    g.setColour(juce::Colour(0xff95bfe0));
    g.setFont(juce::FontOptions(11.5f));
    g.drawText("CoreAudio / ASIO Native Engine\nZero-Web Hardware Mode", oledRect.reduced(10, 38), juce::Justification::topLeft);

    x += progW + 6;
    drawSectionPanel(g, { x, panelTop, synthW, panelH }, "SYNTH", "SECTION");
    x += synthW + 6;
    drawSectionPanel(g, { x, panelTop, fxW, panelH }, "LAYER EFFECTS", "FX");
}

void NordStage4Editor::resized() {
    const auto full = getLocalBounds();
    const int panelTop = 48;
    const int panelH = full.getHeight() - 188;
    const int innerW = full.getWidth() - 56;
    const int startX = 28;

    // Top bar Master Knob
    masterLevelKnob_.setBounds(full.getWidth() - 92, 4, 58, 34);

    // Layout 5 modules
    const int organW = static_cast<int>(innerW * 0.30f);
    const int pianoW = static_cast<int>(innerW * 0.14f);
    const int progW = static_cast<int>(innerW * 0.16f);
    const int synthW = static_cast<int>(innerW * 0.20f);
    const int fxW = innerW - organW - pianoW - progW - synthW - 24;

    int x = startX;

    // 1. Organ
    organOnBtn_.setBounds(x + 10, panelTop + 34, 78, 22);
    rotaryOnBtn_.setBounds(x + 10, panelTop + 64, 78, 22);
    rotaryDriveKnob_.setBounds(x + 18, panelTop + 104, 62, 62);
    organLevelFader_.setBounds(x + 28, panelTop + 188, 42, panelH - 200);

    const int dbAreaX = x + 98;
    const int dbSlotW = (organW - 108) / 9;
    for (int i = 0; i < 9; ++i) {
        drawbars_[static_cast<size_t>(i)].setBounds(dbAreaX + i * dbSlotW, panelTop + 56, dbSlotW - 2, panelH - 72);
    }

    // 2. Piano
    x += organW + 6;
    pianoOnBtn_.setBounds(x + 12, panelTop + 34, pianoW - 24, 24);
    stringResBtn_.setBounds(x + 12, panelTop + 66, pianoW - 24, 24);
    pianoBrightKnob_.setBounds(x + (pianoW - 64) / 2, panelTop + 114, 64, 64);
    pianoLevelFader_.setBounds(x + (pianoW - 44) / 2, panelTop + 200, 44, panelH - 212);

    // 3. Program OLED & Preset Buttons
    x += pianoW + 6;
    const int btnTop = panelTop + 142;
    const int btnH = 26;
    for (size_t i = 0; i < programButtons_.size(); ++i) {
        programButtons_[i].setBounds(x + 12, btnTop + static_cast<int>(i) * (btnH + 6), progW - 24, btnH);
    }

    // 4. Synth
    x += progW + 6;
    synthOnBtn_.setBounds(x + 10, panelTop + 34, 82, 24);
    arpOnBtn_.setBounds(x + 100, panelTop + 34, 82, 24);
    synthLevelFader_.setBounds(x + 14, panelTop + 88, 44, panelH - 104);

    const int synKnobX = x + 70;
    const int kw = (synthW - 80) / 3;
    cutoffKnob_.setBounds(synKnobX, panelTop + 82, kw, 62);
    resKnob_.setBounds(synKnobX + kw, panelTop + 82, kw, 62);
    filterEnvKnob_.setBounds(synKnobX + kw * 2, panelTop + 82, kw, 62);
    attackKnob_.setBounds(synKnobX, panelTop + 174, kw, 62);
    releaseKnob_.setBounds(synKnobX + kw, panelTop + 174, kw, 62);
    unisonKnob_.setBounds(synKnobX + kw * 2, panelTop + 174, kw, 62);

    // 5. Layer Effects
    x += synthW + 6;
    const int fxColW = (fxW - 20) / 4;
    mod1OnBtn_.setBounds(x + 10, panelTop + 34, fxColW - 4, 22);
    mod2OnBtn_.setBounds(x + 10 + fxColW, panelTop + 34, fxColW - 4, 22);
    ampOnBtn_.setBounds(x + 10 + fxColW * 2, panelTop + 34, fxColW - 4, 22);
    delayOnBtn_.setBounds(x + 10 + fxColW * 3, panelTop + 34, fxColW - 4, 22);

    mod1RateKnob_.setBounds(x + 10, panelTop + 80, fxColW - 4, 60);
    mod2AmtKnob_.setBounds(x + 10 + fxColW, panelTop + 80, fxColW - 4, 60);
    ampDriveKnob_.setBounds(x + 10 + fxColW * 2, panelTop + 80, fxColW - 4, 60);
    delayMsKnob_.setBounds(x + 10 + fxColW * 3, panelTop + 80, fxColW - 4, 60);

    mod1AmtKnob_.setBounds(x + 10, panelTop + 168, fxColW - 4, 60);
    compOnBtn_.setBounds(x + 10 + fxColW, panelTop + 148, fxColW - 4, 22);
    compAmtKnob_.setBounds(x + 10 + fxColW, panelTop + 186, fxColW - 4, 60);

    reverbOnBtn_.setBounds(x + 10 + fxColW * 2, panelTop + 148, fxColW - 4, 22);
    reverbWetKnob_.setBounds(x + 10 + fxColW * 2, panelTop + 186, fxColW - 4, 60);
    delayWetKnob_.setBounds(x + 10 + fxColW * 3, panelTop + 168, fxColW - 4, 60);

    // Bottom 73-Key Keybed
    keyboard_.setBounds(24, full.getHeight() - 134, full.getWidth() - 48, 128);
}
