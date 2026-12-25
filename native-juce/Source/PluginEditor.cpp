#include "PluginEditor.h"
#include "BinaryData.h"
#include "StandaloneAudioHooks.h"
#include <algorithm>
#include <cctype>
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

bool isSupportedTimbreExtension(const juce::File& f) {
    const auto ext = f.getFileExtension().toLowerCase();
    return ext == ".npno" || ext == ".nsmp4" || ext == ".nsmp3" || ext == ".nsmp" ||
           ext == ".sf2" || ext == ".sf3" || ext == ".sfz" ||
           ext == ".ns4p" || ext == ".ns4l" || ext == ".ns4y" || ext == ".ns4n" || ext == ".ns4o";
}

juce::String slugifyAscii(const juce::String& input) {
    juce::String out;
    for (int i = 0; i < input.length(); ++i) {
        const auto c = input[i];
        if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) {
            out += c;
        } else if (c >= 'A' && c <= 'Z') {
            out += static_cast<juce::juce_wchar>(c + 32);
        } else {
            out += '_';
        }
    }
    return out;
}

std::string readFixedAsciiSpan(const uint8_t* p, size_t maxLen) {
    size_t len = 0;
    while (len < maxLen && p[len] != 0) ++len;
    std::string out;
    out.reserve(len);
    for (size_t i = 0; i < len; ++i) {
        if (p[i] >= 32 && p[i] <= 126)
            out.push_back(static_cast<char>(p[i]));
    }
    while (!out.empty() && out.back() == ' ') out.pop_back();
    return out;
}

uint16_t readU16LeBytes(const uint8_t* p) noexcept {
    return static_cast<uint16_t>(p[0]) | (static_cast<uint16_t>(p[1]) << 8);
}

uint32_t readU32LeBytes(const uint8_t* p) noexcept {
    return static_cast<uint32_t>(p[0]) |
           (static_cast<uint32_t>(p[1]) << 8) |
           (static_cast<uint32_t>(p[2]) << 16) |
           (static_cast<uint32_t>(p[3]) << 24);
}

struct QuickSf2HeaderInfo {
    std::string bankName;
    bool isCompressedSf3 = false;
    struct PresetInfo { int bank; int preset; std::string name; };
    std::vector<PresetInfo> presets;
};

QuickSf2HeaderInfo inspectSf2HeaderStream(const juce::File& file) {
    QuickSf2HeaderInfo info;
    std::unique_ptr<juce::FileInputStream> in(file.createInputStream());
    if (!in || !in->openedOk()) return info;

    const int64_t fileSize = in->getTotalLength();
    if (fileSize < 24) return info;

    uint8_t head[12] {};
    if (in->read(head, 12) != 12) return info;
    if (std::memcmp(head, "RIFF", 4) != 0 || std::memcmp(head + 8, "sfbk", 4) != 0)
        return info;

    int64_t cursor = 12;
    int guard = 0;
    while (cursor + 8 <= fileSize && guard++ < 64) {
        in->setPosition(cursor);
        uint8_t hdr[12] {};
        const int readN = in->read(hdr, static_cast<int>(std::min<int64_t>(12, fileSize - cursor)));
        if (readN < 8) break;

        const uint32_t size = readU32LeBytes(hdr + 4);
        const int64_t payloadStart = cursor + 8;
        const int64_t payloadEnd = std::min(fileSize, payloadStart + static_cast<int64_t>(size));

        if (std::memcmp(hdr, "LIST", 4) == 0 && readN >= 12) {
            if (std::memcmp(hdr + 8, "INFO", 4) == 0 && size <= 1024u * 1024u) {
                const int infoLen = static_cast<int>(std::max<int64_t>(0, payloadEnd - (payloadStart + 4)));
                if (infoLen > 0) {
                    std::vector<uint8_t> buf(static_cast<size_t>(infoLen));
                    in->setPosition(payloadStart + 4);
                    if (in->read(buf.data(), infoLen) == infoLen) {
                        size_t sub = 0;
                        while (sub + 8 <= buf.size()) {
                            const uint32_t subSz = readU32LeBytes(buf.data() + sub + 4);
                            if (std::memcmp(buf.data() + sub, "INAM", 4) == 0 && sub + 8 + subSz <= buf.size()) {
                                info.bankName = readFixedAsciiSpan(buf.data() + sub + 8, subSz);
                            } else if (std::memcmp(buf.data() + sub, "ifil", 4) == 0 && subSz >= 2 && sub + 10 <= buf.size()) {
                                if (readU16LeBytes(buf.data() + sub + 8) >= 3)
                                    info.isCompressedSf3 = true;
                            }
                            const size_t adv = 8u + static_cast<size_t>(subSz) + (subSz & 1u);
                            if (adv == 0) break;
                            sub += adv;
                        }
                    }
                }
            } else if (std::memcmp(hdr + 8, "sdta", 4) == 0) {
                int64_t sub = payloadStart + 4;
                int subGuard = 0;
                while (sub + 8 <= payloadEnd && subGuard++ < 16) {
                    in->setPosition(sub);
                    uint8_t sh[12] {};
                    const int sRead = in->read(sh, static_cast<int>(std::min<int64_t>(12, payloadEnd - sub)));
                    if (sRead < 8) break;
                    const uint32_t subSz = readU32LeBytes(sh + 4);
                    if (std::memcmp(sh, "smpl", 4) == 0) {
                        if (sRead >= 12 && std::memcmp(sh + 8, "OggS", 4) == 0)
                            info.isCompressedSf3 = true;
                        break;
                    }
                    const int64_t adv = 8 + static_cast<int64_t>(subSz) + (subSz & 1u);
                    if (adv <= 8) break;
                    sub += adv;
                }
            } else if (std::memcmp(hdr + 8, "pdta", 4) == 0) {
                int64_t sub = payloadStart + 4;
                int subGuard = 0;
                while (sub + 8 <= payloadEnd && subGuard++ < 32) {
                    in->setPosition(sub);
                    uint8_t sh[8] {};
                    if (in->read(sh, 8) != 8) break;
                    const uint32_t subSz = readU32LeBytes(sh + 4);
                    if (std::memcmp(sh, "phdr", 4) == 0 && subSz >= 38u && subSz <= 2u * 1024u * 1024u) {
                        std::vector<uint8_t> phdr(subSz);
                        if (in->read(phdr.data(), static_cast<int>(subSz)) == static_cast<int>(subSz)) {
                            const size_t cnt = phdr.size() / 38u;
                            for (size_t i = 0; i + 1 < cnt; ++i) {
                                const uint8_t* p = phdr.data() + i * 38u;
                                const auto pName = readFixedAsciiSpan(p, 20);
                                if (pName.empty() || pName == "EOP") continue;
                                const int preset = static_cast<int>(readU16LeBytes(p + 20));
                                const int bank = static_cast<int>(readU16LeBytes(p + 22));
                                info.presets.push_back({ bank, preset, pName });
                            }
                        }
                        break;
                    }
                    const int64_t adv = 8 + static_cast<int64_t>(subSz) + (subSz & 1u);
                    if (adv <= 8) break;
                    sub += adv;
                }
            }
        }

        const int64_t adv = 8 + static_cast<int64_t>(size) + (size & 1u);
        if (adv <= 8) break;
        cursor += adv;
    }

    std::sort(info.presets.begin(), info.presets.end(), [](const auto& a, const auto& b) {
        return a.bank != b.bank ? a.bank < b.bank : a.preset < b.preset;
    });
    return info;
}

size_t countSfzRegionsQuick(const juce::File& file) {
    if (file.getSize() > 4 * 1024 * 1024) return 0;
    const auto text = file.loadFileAsString().toLowerCase();
    size_t count = 0;
    int pos = 0;
    while ((pos = text.indexOf(pos, "<region>")) >= 0) {
        ++count;
        pos += 8;
    }
    return count;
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

    attachStandaloneAudioListener();

    webBrowser_->goToURL(juce::WebBrowserComponent::getResourceProviderRoot() + "index.html");

    setResizable(true, true);
    setResizeLimits(960, 520, 2560, 1440);
    setSize(1440, 820);
    startTimerHz(30);
}

NordStage4Editor::~NordStage4Editor() {
    aliveFlag_->store(false);
    stopTimer();
    detachStandaloneAudioListener();
    timbreChooser_.reset();
    for (auto& t : scanThreads_) {
        if (t.joinable()) t.join();
    }
    scanThreads_.clear();
    processorRef_.setSf2StatusCallback(nullptr);
    processorRef_.getPluginHostRack().setStateCallback(nullptr);
    webBrowser_.reset();
    const juce::ScopedLock lock(zipLock_);
    webUiZip_.reset();
    zipStream_.reset();
}

void NordStage4Editor::attachStandaloneAudioListener() {
    if (attachedDeviceManager_ != nullptr)
        return;
    const auto& hooks = nord::getStandaloneAudioHooks();
    if (hooks.isAvailable != nullptr && hooks.isAvailable() && hooks.getDeviceManager != nullptr) {
        if (auto* dm = hooks.getDeviceManager()) {
            dm->addChangeListener(this);
            attachedDeviceManager_ = dm;
        }
    }
}

void NordStage4Editor::detachStandaloneAudioListener() {
    if (attachedDeviceManager_ != nullptr) {
        attachedDeviceManager_->removeChangeListener(this);
        attachedDeviceManager_ = nullptr;
    }
}

void NordStage4Editor::changeListenerCallback(juce::ChangeBroadcaster* source) {
    if (source == attachedDeviceManager_) {
        auto alive = aliveFlag_;
        juce::MessageManager::callAsync([this, alive]() {
            if (!alive->load()) return;
            emitNativeAudioState({}, false);
        });
    }
}

juce::var NordStage4Editor::buildNativeAudioStateVar(const juce::String& errorMsg, bool rescanDevices) {
    auto* root = new juce::DynamicObject();
    if (attachedDeviceManager_ == nullptr)
        attachStandaloneAudioListener();

    if (attachedDeviceManager_ != nullptr) {
        auto* dm = attachedDeviceManager_;
        root->setProperty("isStandalone", true);

        const auto currentType = dm->getCurrentAudioDeviceType();
        root->setProperty("deviceType", currentType);

        juce::Array<juce::var> deviceTypesArr;
        for (auto* t : dm->getAvailableDeviceTypes()) {
            if (t != nullptr)
                deviceTypesArr.add(t->getTypeName());
        }
        root->setProperty("deviceTypes", deviceTypesArr);

        const auto setup = dm->getAudioDeviceSetup();
        root->setProperty("outputDeviceName", setup.outputDeviceName);
        root->setProperty("inputDeviceName", setup.inputDeviceName);

        juce::Array<juce::var> outDevicesArr;
        if (auto* typeObj = dm->getCurrentDeviceTypeObject()) {
            if (rescanDevices || !audioDevicesScanned_) {
                typeObj->scanForDevices();
                audioDevicesScanned_ = true;
            }
            const auto outNames = typeObj->getDeviceNames(false);
            for (const auto& name : outNames)
                outDevicesArr.add(name);
        }
        if (outDevicesArr.isEmpty() && setup.outputDeviceName.isNotEmpty())
            outDevicesArr.add(setup.outputDeviceName);
        root->setProperty("outputDevices", outDevicesArr);

        double curSr = setup.sampleRate;
        int curBuf = setup.bufferSize;
        juce::Array<juce::var> ratesArr;
        juce::Array<juce::var> buffersArr;

        if (auto* dev = dm->getCurrentAudioDevice()) {
            if (dev->getCurrentSampleRate() > 0.0)
                curSr = dev->getCurrentSampleRate();
            if (dev->getCurrentBufferSizeSamples() > 0)
                curBuf = dev->getCurrentBufferSizeSamples();
            for (const double r : dev->getAvailableSampleRates()) {
                if (r > 0.0)
                    ratesArr.add(static_cast<int>(std::lround(r)));
            }
            for (const int b : dev->getAvailableBufferSizes()) {
                if (b > 0)
                    buffersArr.add(b);
            }
        }

        if (curSr <= 0.0) curSr = processorRef_.getSampleRate() > 0.0 ? processorRef_.getSampleRate() : 48000.0;
        if (curBuf <= 0) curBuf = processorRef_.getBlockSize() > 0 ? processorRef_.getBlockSize() : 256;
        if (ratesArr.isEmpty()) ratesArr.add(static_cast<int>(std::lround(curSr)));
        if (buffersArr.isEmpty()) buffersArr.add(curBuf);

        root->setProperty("sampleRate", static_cast<int>(std::lround(curSr)));
        root->setProperty("sampleRates", ratesArr);
        root->setProperty("bufferSize", curBuf);
        root->setProperty("bufferSizes", buffersArr);
    } else {
        const double dawSr = processorRef_.getSampleRate() > 0.0 ? processorRef_.getSampleRate() : 48000.0;
        const int dawBuf = processorRef_.getBlockSize() > 0 ? processorRef_.getBlockSize() : 256;
        const int dawSrInt = static_cast<int>(std::lround(dawSr));

        root->setProperty("isStandalone", false);
        root->setProperty("deviceType", "DAW");
        juce::Array<juce::var> typesArr;
        typesArr.add("DAW");
        root->setProperty("deviceTypes", typesArr);
        root->setProperty("outputDeviceName", "Controlado pela DAW");
        root->setProperty("inputDeviceName", "");
        juce::Array<juce::var> devsArr;
        devsArr.add("Controlado pela DAW");
        root->setProperty("outputDevices", devsArr);
        root->setProperty("sampleRate", dawSrInt);
        juce::Array<juce::var> ratesArr;
        ratesArr.add(dawSrInt);
        root->setProperty("sampleRates", ratesArr);
        root->setProperty("bufferSize", dawBuf);
        juce::Array<juce::var> bufsArr;
        bufsArr.add(dawBuf);
        root->setProperty("bufferSizes", bufsArr);
    }

    if (errorMsg.isNotEmpty())
        root->setProperty("error", errorMsg);

    return juce::var(root);
}

void NordStage4Editor::emitNativeAudioState(const juce::String& errorMsg, bool rescanDevices) {
    if (!webBrowser_)
        return;
    webBrowser_->emitEventIfBrowserIsVisible("nativeAudioState", buildNativeAudioStateVar(errorMsg, rescanDevices));
}

void NordStage4Editor::applyNativeAudioConfig(const juce::var& payload) {
    if (attachedDeviceManager_ == nullptr)
        attachStandaloneAudioListener();

    if (attachedDeviceManager_ == nullptr) {
        emitNativeAudioState({}, false);
        return;
    }

    auto* dm = attachedDeviceManager_;
    juce::String err;
    bool typeChanged = false;

    if (payload.hasProperty("deviceType")) {
        const auto nextType = payload.getProperty("deviceType", "").toString();
        if (nextType.isNotEmpty() && nextType != dm->getCurrentAudioDeviceType()) {
            dm->setCurrentAudioDeviceType(nextType, true);
            audioDevicesScanned_ = false;
            typeChanged = true;
        }
    }

    const bool hasDeviceFields =
        payload.hasProperty("outputDeviceName") ||
        payload.hasProperty("sampleRate") ||
        payload.hasProperty("bufferSize");

    if (!typeChanged && hasDeviceFields) {
        auto setup = dm->getAudioDeviceSetup();
        if (payload.hasProperty("outputDeviceName")) {
            const auto nextOut = payload.getProperty("outputDeviceName", "").toString();
            if (nextOut.isNotEmpty())
                setup.outputDeviceName = nextOut;
        }
        if (payload.hasProperty("sampleRate")) {
            const double nextSr = static_cast<double>(payload.getProperty("sampleRate", setup.sampleRate));
            if (nextSr > 0.0)
                setup.sampleRate = nextSr;
        }
        if (payload.hasProperty("bufferSize")) {
            const int nextBuf = static_cast<int>(payload.getProperty("bufferSize", setup.bufferSize));
            if (nextBuf > 0)
                setup.bufferSize = nextBuf;
        }
        err = dm->setAudioDeviceSetup(setup, true);
    }

    if (err.isEmpty()) {
        const auto& hooks = nord::getStandaloneAudioHooks();
        if (hooks.saveSettings != nullptr)
            hooks.saveSettings();
    }

    emitNativeAudioState(err, typeChanged);
}

void NordStage4Editor::timerCallback() {
    if (!webBrowser_) return;
    if (attachedDeviceManager_ == nullptr) {
        attachStandaloneAudioListener();
        if (attachedDeviceManager_ != nullptr) {
            emitNativeAudioState({}, false);
        }
    }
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
            processorRef_.triggerPanic();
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
        .withEventListener("sf2UploadCancel", [this](const juce::var& payload) {
            const auto sourceId = payload.getProperty("sourceId", "").toString();
            processorRef_.sf2UploadCancel(sourceId);
        })
        .withEventListener("sf2LoadNativeFile", [this](const juce::var& payload) {
            const auto sourceId = payload.getProperty("sourceId", "").toString();
            const auto filePath = payload.getProperty("filePath", "").toString();
            processorRef_.sf2LoadNativeFile(sourceId, filePath);
        })
        .withEventListener("timbreBrowseFiles", [this](const juce::var& payload) {
            const auto category = payload.getProperty("category", "pianos-acusticos").toString();
            browseTimbreSelection(false, category);
        })
        .withEventListener("timbreBrowseFolder", [this](const juce::var& payload) {
            const auto category = payload.getProperty("category", "pianos-acusticos").toString();
            browseTimbreSelection(true, category);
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
        })
        .withEventListener("audioRequestState", [this](const juce::var& payload) {
            const bool rescan = static_cast<bool>(payload.getProperty("rescan", true));
            emitNativeAudioState({}, rescan);
        })
        .withEventListener("audioSetConfig", [this](const juce::var& payload) {
            applyNativeAudioConfig(payload);
        })
        .withEventListener("audioOpenNativeDialog", [this](const juce::var&) {
            const auto& hooks = nord::getStandaloneAudioHooks();
            if (hooks.showNativeSettingsDialog != nullptr)
                hooks.showNativeSettingsDialog();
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

void NordStage4Editor::browseTimbreSelection(bool folderMode, const juce::String& category) {
    const auto initialDir = juce::File::getSpecialLocation(juce::File::userHomeDirectory);
    timbreChooser_ = std::make_unique<juce::FileChooser>(
        folderMode ? "Selecionar pasta de timbres (.npno, .nsmp4, .sf2, .sf3, .sfz)"
                   : "Selecionar arquivos de timbre (.npno, .nsmp4, .sf2, .sf3, .sfz)",
        initialDir,
        folderMode ? "" : "*.npno;*.nsmp4;*.nsmp3;*.nsmp;*.sf2;*.sf3;*.sfz;*.ns4p;*.ns4l;*.ns4y;*.ns4n;*.ns4o");

    const int flags = folderMode
        ? (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectDirectories)
        : (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles |
           juce::FileBrowserComponent::canSelectMultipleItems);

    auto alive = aliveFlag_;
    timbreChooser_->launchAsync(flags, [this, alive, folderMode, category](const juce::FileChooser& fc) {
        if (!alive->load())
            return;
        const auto results = fc.getResults();
        if (results.isEmpty())
            return;

        std::vector<juce::File> targets;
        targets.reserve(static_cast<size_t>(results.size()));
        for (const auto& f : results) {
            targets.push_back(f);
        }
        scanAndEmitTimbres(std::move(targets), folderMode, category);
    });
}

void NordStage4Editor::scanAndEmitTimbres(std::vector<juce::File> targets,
                                            bool folderMode,
                                            const juce::String& category) {
    auto alive = aliveFlag_;
    scanThreads_.emplace_back([this, alive, targets = std::move(targets), folderMode, category]() {
        std::vector<juce::File> timbreFiles;
        juce::File rootFolder;

        for (const auto& t : targets) {
            if (t.isDirectory()) {
                if (!rootFolder.exists()) rootFolder = t;
                const auto children = t.findChildFiles(juce::File::findFiles, true);
                for (const auto& child : children) {
                    if (isSupportedTimbreExtension(child))
                        timbreFiles.push_back(child);
                }
            } else if (t.existsAsFile() && isSupportedTimbreExtension(t)) {
                timbreFiles.push_back(t);
            }
        }

        std::sort(timbreFiles.begin(), timbreFiles.end(), [](const juce::File& a, const juce::File& b) {
            return a.getFileName().compareIgnoreCase(b.getFileName()) < 0;
        });

        juce::Array<juce::var> itemsVar;
        for (const auto& file : timbreFiles) {
            if (!alive->load()) return;

            const auto ext = file.getFileExtension().toLowerCase().substring(1); // without dot
            const auto baseName = file.getFileNameWithoutExtension();
            const int64_t sizeBytes = file.getSize();
            const int64_t mtime = file.getLastModificationTime().toMilliseconds();
            const auto fullPath = file.getFullPathName();
            const auto hashHex = juce::String::toHexString(fullPath.hashCode64());
            const auto sourceId = "native-" + slugifyAscii(baseName) + "-" +
                                  juce::String(sizeBytes) + "-" + hashHex;

            auto* item = new juce::DynamicObject();
            item->setProperty("fileName", file.getFileName());
            item->setProperty("baseName", baseName);
            item->setProperty("nativePath", fullPath);
            item->setProperty("relativePath",
                (folderMode && rootFolder.exists()) ? file.getRelativePathFrom(rootFolder).replaceCharacter('\\', '/')
                                                    : file.getFileName());
            item->setProperty("sizeBytes", static_cast<double>(sizeBytes));
            item->setProperty("lastModified", static_cast<double>(mtime));
            item->setProperty("format", ext);
            item->setProperty("sf2SourceId", sourceId);

            if (ext == "sf2" || ext == "sf3") {
                const auto hdr = inspectSf2HeaderStream(file);
                item->setProperty("format", hdr.isCompressedSf3 ? "sf3" : ext);
                if (!hdr.bankName.empty())
                    item->setProperty("bankName", juce::String(hdr.bankName));
                juce::Array<juce::var> presetsArr;
                for (const auto& pr : hdr.presets) {
                    auto* pObj = new juce::DynamicObject();
                    pObj->setProperty("bank", pr.bank);
                    pObj->setProperty("preset", pr.preset);
                    pObj->setProperty("name", juce::String(pr.name));
                    presetsArr.add(juce::var(pObj));
                }
                item->setProperty("presets", presetsArr);
            } else if (ext == "sfz") {
                const size_t zCount = countSfzRegionsQuick(file);
                if (zCount > 0)
                    item->setProperty("zonesCount", static_cast<int>(zCount));
            } else {
                // CBIN formats (.npno, .nsmp*, .ns4*) — read at most 4 KB header
                std::unique_ptr<juce::FileInputStream> in(file.createInputStream());
                if (in && in->openedOk()) {
                    const int toRead = static_cast<int>(std::min<int64_t>(4096, sizeBytes));
                    std::vector<uint8_t> headBuf(static_cast<size_t>(toRead));
                    if (toRead > 0 && in->read(headBuf.data(), toRead) == toRead) {
                        const auto meta = nord::NordBankDecoder::inspectCbinHeader(headBuf.data(), headBuf.size());
                        if (meta.valid) {
                            item->setProperty("cbinTag", juce::String(meta.formatTag));
                            if (!meta.bankLocation.empty())
                                item->setProperty("bank", juce::String(meta.bankLocation));
                            if (!meta.bankName.empty())
                                item->setProperty("bankName", juce::String(meta.bankName));
                            if (meta.zonesCount > 0)
                                item->setProperty("zonesCount", static_cast<int>(meta.zonesCount));
                        }
                    }
                }
            }

            itemsVar.add(juce::var(item));
        }

        if (!alive->load()) return;
        juce::MessageManager::callAsync([this, alive, category, itemsVar = std::move(itemsVar)]() {
            if (!alive->load() || !webBrowser_)
                return;
            auto* payload = new juce::DynamicObject();
            payload->setProperty("category", category);
            payload->setProperty("items", itemsVar);
            webBrowser_->emitEventIfBrowserIsVisible("nativeTimbresSelected", juce::var(payload));
        });
    });
}
