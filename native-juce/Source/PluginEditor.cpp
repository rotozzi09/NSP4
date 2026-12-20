#include "PluginEditor.h"
#include "BinaryData.h"
#include <cstddef>
#include <cstring>
#include <vector>

namespace {
juce::String normalizeResourcePath(const juce::String& rawUrl) {
    juce::String path = rawUrl;

    // Strip query string and hash fragment
    const int qIdx = path.indexOfChar('?');
    if (qIdx >= 0) path = path.substring(0, qIdx);
    const int hIdx = path.indexOfChar('#');
    if (hIdx >= 0) path = path.substring(0, hIdx);

    // Strip leading slashes and normalize Windows separators
    path = path.replaceCharacter('\\', '/');
    while (path.startsWithChar('/'))
        path = path.substring(1);

    if (path.isEmpty())
        path = "index.html";

    return path;
}
} // namespace

NordStage4Editor::NordStage4Editor(NordStage4Processor& p)
    : AudioProcessorEditor(&p),
      processorRef_(p) {
    initWebUiArchive();

    webBrowser_ = std::make_unique<juce::WebBrowserComponent>(createWebBrowserOptions());
    addAndMakeVisible(*webBrowser_);

    processorRef_.getPluginHostRack().setStateCallback([this](const juce::var& state) {
        if (webBrowser_) {
            webBrowser_->emitEventIfBrowserIsVisible("vst3State", state);
        }
    });
    processorRef_.setSf2StatusCallback([this](const juce::var& status) {
        if (webBrowser_) {
            webBrowser_->emitEventIfBrowserIsVisible("sf2Status", status);
        }
    });

    webBrowser_->goToURL(juce::WebBrowserComponent::getResourceProviderRoot() + "index.html");

    setResizable(true, true);
    setResizeLimits(960, 520, 2560, 1440);
    setSize(1440, 820);
    startTimerHz(30);
}

NordStage4Editor::~NordStage4Editor() {
    stopTimer();
    processorRef_.setSf2StatusCallback(nullptr);
    processorRef_.getPluginHostRack().setStateCallback(nullptr);
    webBrowser_.reset();
    const juce::ScopedLock lock(zipLock_);
    webUiZip_.reset();
    zipStream_.reset();
}

void NordStage4Editor::timerCallback() {
    if (!webBrowser_) return;
    int ch = 0;
    int cc = 0;
    int value = 0;
    int sent = 0;
    while (sent < 16 && processorRef_.popMidiCcEvent(ch, cc, value)) {
        auto* obj = new juce::DynamicObject();
        obj->setProperty("channel", ch);
        obj->setProperty("cc", cc);
        obj->setProperty("value", value);
        webBrowser_->emitEventIfBrowserIsVisible("midiCc", juce::var(obj));
        sent++;
    }
}

void NordStage4Editor::initWebUiArchive() {
    const juce::ScopedLock lock(zipLock_);
    zipStream_ = std::make_unique<juce::MemoryInputStream>(
        WebUiData::webui_zip,
        static_cast<size_t>(WebUiData::webui_zipSize),
        false);
    webUiZip_ = std::make_unique<juce::ZipFile>(zipStream_.get(), false);

    zipEntryIndex_.clear();
    const int numEntries = webUiZip_->getNumEntries();
    for (int i = 0; i < numEntries; ++i) {
        if (const auto* entry = webUiZip_->getEntry(i)) {
            const auto norm = normalizeResourcePath(entry->filename);
            zipEntryIndex_[norm.toStdString()] = i;
        }
    }
}

juce::String NordStage4Editor::getMimeTypeForPath(const juce::String& path) {
    const auto lower = path.toLowerCase();
    if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html; charset=utf-8";
    if (lower.endsWith(".js") || lower.endsWith(".mjs"))   return "text/javascript; charset=utf-8";
    if (lower.endsWith(".css"))                            return "text/css; charset=utf-8";
    if (lower.endsWith(".json"))                           return "application/json; charset=utf-8";
    if (lower.endsWith(".svg"))                            return "image/svg+xml";
    if (lower.endsWith(".png"))                            return "image/png";
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    if (lower.endsWith(".webp"))                           return "image/webp";
    if (lower.endsWith(".gif"))                            return "image/gif";
    if (lower.endsWith(".ico"))                            return "image/x-icon";
    if (lower.endsWith(".woff2"))                          return "font/woff2";
    if (lower.endsWith(".woff"))                           return "font/woff";
    if (lower.endsWith(".ttf"))                            return "font/ttf";
    if (lower.endsWith(".wasm"))                           return "application/wasm";
    if (lower.endsWith(".mp3"))                            return "audio/mpeg";
    if (lower.endsWith(".wav"))                            return "audio/wav";
    return "application/octet-stream";
}

std::optional<juce::WebBrowserComponent::Resource> NordStage4Editor::getResource(const juce::String& url) {
    const auto norm = normalizeResourcePath(url);

    const juce::ScopedLock lock(zipLock_);
    if (!webUiZip_)
        return std::nullopt;

    auto it = zipEntryIndex_.find(norm.toStdString());
    if (it == zipEntryIndex_.end()) {
        // SPA fallback only for extensionless routes
        if (!norm.containsChar('.')) {
            it = zipEntryIndex_.find("index.html");
        }
    }
    if (it == zipEntryIndex_.end())
        return std::nullopt;

    std::unique_ptr<juce::InputStream> stream(webUiZip_->createStreamForEntry(it->second));
    if (!stream)
        return std::nullopt;

    juce::MemoryBlock mb;
    stream->readIntoMemoryBlock(mb);

    std::vector<std::byte> bytes(mb.getSize());
    if (mb.getSize() > 0)
        std::memcpy(bytes.data(), mb.getData(), mb.getSize());

    return juce::WebBrowserComponent::Resource{
        std::move(bytes),
        getMimeTypeForPath(juce::String(it->first))
    };
}

juce::WebBrowserComponent::Options NordStage4Editor::createWebBrowserOptions() {
    auto options = juce::WebBrowserComponent::Options{}
        .withNativeIntegrationEnabled()
        .withResourceProvider([this](const juce::String& url) {
            return getResource(url);
        })
        .withEventListener("noteOn", [this](const juce::var& payload) {
            const int note = static_cast<int>(payload.getProperty("note", -1));
            const float vel = static_cast<float>(payload.getProperty("velocity", 0.85));
            if (note >= 0 && note <= 127)
                processorRef_.getKeyboardState().noteOn(1, note, juce::jlimit(0.01f, 1.0f, vel));
        })
        .withEventListener("noteOff", [this](const juce::var& payload) {
            const int note = static_cast<int>(payload.getProperty("note", -1));
            if (note >= 0 && note <= 127)
                processorRef_.getKeyboardState().noteOff(1, note, 0.0f);
        })
        .withEventListener("panic", [this](const juce::var&) {
            processorRef_.getKeyboardState().allNotesOff(0);
        })
        .withEventListener("sustain", [this](const juce::var& payload) {
            const bool down = static_cast<bool>(payload.getProperty("down", false));
            processorRef_.setSustainPedal(down);
        })
        .withEventListener("syncNordState", [this](const juce::var& payload) {
            processorRef_.applyStateFromVar(payload);
        })
        .withEventListener("sf2UploadBegin", [this](const juce::var& payload) {
            const auto sourceId = payload.getProperty("sourceId", "").toString();
            const int totalBytes = static_cast<int>(payload.getProperty("totalBytes", 0));
            processorRef_.sf2UploadBegin(sourceId, totalBytes);
        })
        .withEventListener("sf2UploadChunk", [this](const juce::var& payload) {
            const auto sourceId = payload.getProperty("sourceId", "").toString();
            const auto b64 = payload.getProperty("b64", "").toString();
            processorRef_.sf2UploadChunk(sourceId, b64);
        })
        .withEventListener("sf2UploadCommit", [this](const juce::var& payload) {
            const auto sourceId = payload.getProperty("sourceId", "").toString();
            processorRef_.sf2UploadCommit(sourceId);
        })
        .withEventListener("setParam", [this](const juce::var& payload) {
            const auto id = payload.getProperty("id", "").toString();
            if (id.isEmpty()) return;
            if (auto* param = processorRef_.getApvts().getParameter(id)) {
                const float value = static_cast<float>(payload.getProperty("value", 0.0));
                param->setValueNotifyingHost(juce::jlimit(0.0f, 1.0f, value));
            }
        })
        .withEventListener("vst3RequestState", [this](const juce::var&) {
            if (webBrowser_) {
                webBrowser_->emitEventIfBrowserIsVisible(
                    "vst3State",
                    processorRef_.getPluginHostRack().buildStateVar());
            }
        })
        .withEventListener("vst3Scan", [this](const juce::var& payload) {
            const bool rescan = static_cast<bool>(payload.getProperty("rescan", false));
            processorRef_.getPluginHostRack().startScan(rescan);
        })
        .withEventListener("vst3ClearCache", [this](const juce::var&) {
            processorRef_.getPluginHostRack().clearCache();
        })
        .withEventListener("vst3BrowseFile", [this](const juce::var& payload) {
            const int slotIndex = static_cast<int>(payload.getProperty("slotIndex", -1));
            processorRef_.getPluginHostRack().browseAndLoadFile(slotIndex);
        })
        .withEventListener("vst3Load", [this](const juce::var& payload) {
            const int slotIndex = static_cast<int>(payload.getProperty("slotIndex", -1));
            const auto identifier = payload.getProperty("identifier", "").toString();
            processorRef_.getPluginHostRack().loadPluginByIdentifier(slotIndex, identifier);
        })
        .withEventListener("vst3Unload", [this](const juce::var& payload) {
            const int slotIndex = static_cast<int>(payload.getProperty("slotIndex", -1));
            processorRef_.getPluginHostRack().unloadSlot(slotIndex);
        })
        .withEventListener("vst3TogglePower", [this](const juce::var& payload) {
            const int slotIndex = static_cast<int>(payload.getProperty("slotIndex", -1));
            const bool isOn = static_cast<bool>(payload.getProperty("isOn", true));
            processorRef_.getPluginHostRack().setSlotPower(slotIndex, isOn);
        })
        .withEventListener("vst3OpenEditor", [this](const juce::var& payload) {
            const int slotIndex = static_cast<int>(payload.getProperty("slotIndex", -1));
            processorRef_.getPluginHostRack().openSlotEditor(slotIndex);
        })
        .withEventListener("vst3CloseEditor", [this](const juce::var& payload) {
            const int slotIndex = static_cast<int>(payload.getProperty("slotIndex", -1));
            processorRef_.getPluginHostRack().closeSlotEditor(slotIndex);
        });

   #if JUCE_WINDOWS
    options = options
        .withBackend(juce::WebBrowserComponent::Options::Backend::webview2)
        .withWinWebView2Options(
            juce::WebBrowserComponent::Options::WinWebView2{}
                .withUserDataFolder(
                    juce::File::getSpecialLocation(juce::File::tempDirectory)
                        .getChildFile("NordStage4Native_WebView2"))
                .withStatusBarDisabled()
                .withBuiltInErrorPageDisabled());
   #endif

    return options;
}

void NordStage4Editor::paint(juce::Graphics& g) {
    g.fillAll(juce::Colour(0xff0d0e11));
}

void NordStage4Editor::resized() {
    if (webBrowser_)
        webBrowser_->setBounds(getLocalBounds());
}
