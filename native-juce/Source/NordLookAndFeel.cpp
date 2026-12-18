#include "NordLookAndFeel.h"
#include <cmath>
#include <algorithm>

namespace nord {

NordLookAndFeel::NordLookAndFeel() {
    setColour(juce::ResizableWindow::backgroundColourId, juce::Colour(0xff101216));
    setColour(juce::TextButton::buttonColourId, juce::Colour(0xff23272e));
    setColour(juce::TextButton::buttonOnColourId, juce::Colour(0xffb8141c));
    setColour(juce::TextButton::textColourOffId, juce::Colour(0xffe6eaf0));
    setColour(juce::TextButton::textColourOnId, juce::Colours::white);
}

void NordLookAndFeel::drawRotarySlider(juce::Graphics& g,
                                       int x, int y, int width, int height,
                                       float sliderPosProportional,
                                       float rotaryStartAngle,
                                       float rotaryEndAngle,
                                       juce::Slider& slider) {
    const float radius = static_cast<float>(juce::jmin(width, height)) * 0.40f;
    const float cx = static_cast<float>(x) + static_cast<float>(width) * 0.5f;
    const float cy = static_cast<float>(y) + static_cast<float>(height) * 0.5f;
    const float angle = rotaryStartAngle + sliderPosProportional * (rotaryEndAngle - rotaryStartAngle);

    // Outer tick ring
    for (int i = 0; i <= 10; ++i) {
        const float a = rotaryStartAngle + (static_cast<float>(i) / 10.0f) * (rotaryEndAngle - rotaryStartAngle);
        const float r1 = radius + 2.5f;
        const float r2 = radius + 5.0f;
        const float x1 = cx + std::sin(a) * r1;
        const float y1 = cy - std::cos(a) * r1;
        const float x2 = cx + std::sin(a) * r2;
        const float y2 = cy - std::cos(a) * r2;
        g.setColour(i <= static_cast<int>(sliderPosProportional * 10.0f)
                        ? juce::Colour(0xffff3b30)
                        : juce::Colour(0xff6b7280));
        g.drawLine(x1, y1, x2, y2, 1.3f);
    }

    // Shadow & Dark Knob Skirt
    g.setColour(juce::Colour(0xaa000000));
    g.fillEllipse(cx - radius, cy - radius + 2.0f, radius * 2.0f, radius * 2.0f);

    juce::ColourGradient grad(juce::Colour(0xff383c45), cx, cy - radius,
                              juce::Colour(0xff14161a), cx, cy + radius, false);
    g.setGradientFill(grad);
    g.fillEllipse(cx - radius, cy - radius, radius * 2.0f, radius * 2.0f);

    g.setColour(slider.isMouseOver() ? juce::Colour(0xff9ca3af) : juce::Colour(0xff4b5563));
    g.drawEllipse(cx - radius, cy - radius, radius * 2.0f, radius * 2.0f, 1.2f);

    // Top brushed cap
    const float capR = radius * 0.72f;
    g.setColour(juce::Colour(0xff1f2329));
    g.fillEllipse(cx - capR, cy - capR, capR * 2.0f, capR * 2.0f);

    // White pointer indicator
    juce::Path p;
    p.addRoundedRectangle(-1.3f, -radius + 2.5f, 2.6f, radius * 0.55f, 1.0f);
    p.applyTransform(juce::AffineTransform::rotation(angle).translated(cx, cy));
    g.setColour(juce::Colour(0xfff3f4f6));
    g.fillPath(p);
}

void NordLookAndFeel::drawLinearSlider(juce::Graphics& g,
                                       int x, int y, int width, int height,
                                       float sliderPos,
                                       float, float,
                                       juce::Slider::SliderStyle style,
                                       juce::Slider&) {
    if (style != juce::Slider::LinearVertical)
        return;

    const float cx = static_cast<float>(x) + static_cast<float>(width) * 0.5f;
    const float trackW = 4.0f;
    const float topY = static_cast<float>(y) + 6.0f;
    const float botY = static_cast<float>(y + height) - 6.0f;

    g.setColour(juce::Colour(0xff090a0d));
    g.fillRoundedRectangle(cx - trackW * 0.5f, topY, trackW, botY - topY, 2.0f);

    // Active red LED bar segment
    g.setColour(juce::Colour(0xffe11d24));
    g.fillRoundedRectangle(cx - 1.5f, sliderPos, 3.0f, std::max(0.0f, botY - sliderPos), 1.5f);

    // Hardware slider cap
    const float capW = std::min(static_cast<float>(width) - 4.0f, 20.0f);
    const float capH = 14.0f;
    const float capY = juce::jlimit(topY, botY - capH, sliderPos - capH * 0.5f);

    g.setColour(juce::Colour(0xffe5e7eb));
    g.fillRoundedRectangle(cx - capW * 0.5f, capY, capW, capH, 2.5f);
    g.setColour(juce::Colour(0xff111827));
    g.drawLine(cx - capW * 0.35f, capY + capH * 0.5f, cx + capW * 0.35f, capY + capH * 0.5f, 1.5f);
}

void NordLookAndFeel::drawButtonBackground(juce::Graphics& g,
                                           juce::Button& button,
                                           const juce::Colour&,
                                           bool shouldDrawButtonAsHighlighted,
                                           bool shouldDrawButtonAsDown) {
    auto bounds = button.getLocalBounds().toFloat().reduced(1.0f);
    const bool isOn = button.getToggleState();

    juce::Colour base = isOn ? juce::Colour(0xffb8141c) : juce::Colour(0xff262a33);
    if (shouldDrawButtonAsDown)
        base = base.darker(0.25f);
    else if (shouldDrawButtonAsHighlighted)
        base = base.brighter(0.14f);

    g.setColour(base);
    g.fillRoundedRectangle(bounds, 4.0f);

    g.setColour(isOn ? juce::Colour(0xffff5252) : juce::Colour(0xff464c59));
    g.drawRoundedRectangle(bounds, 4.0f, 1.0f);
}

void NordLookAndFeel::drawButtonText(juce::Graphics& g,
                                     juce::TextButton& button,
                                     bool, bool) {
    g.setFont(juce::FontOptions(11.5f, juce::Font::bold));
    g.setColour(button.getToggleState() ? juce::Colours::white : juce::Colour(0xffd4dae2));
    g.drawFittedText(button.getButtonText(), button.getLocalBounds().reduced(3, 1),
                     juce::Justification::centred, 1);
}

} // namespace nord
