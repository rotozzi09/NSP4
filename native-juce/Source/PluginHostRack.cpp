#include "PluginHostRack.h"
#include <algorithm>
#include <optional>
#include <vector>

namespace nord {

namespace {
constexpr const char* kSelfPluginName = "Nord Stage 4 Native";
constexpr const char* kSelfBundleId   = "com.stage4native.nordstage4";
constexpr int         kSelfUniqueId   = 0x4e733461; // 'Ns4a'

juce::String guessCategory(const juce::PluginDescription& desc) {
    if (desc.isInstrument)
        return "Synth";

    const auto haystack = (desc.category + " " + desc.name).toLowerCase();
    if (haystack.contains("reverb") || haystack.contains("hall") || haystack.contains("room") ||
        haystack.contains("plate") || haystack.contains("shimmer") || haystack.contains("space") ||
        haystack.contains("spring") || haystack.contains("blackhole") || haystack.contains("bigsky")) {
        return "Reverb";
    }
    if (haystack.contains("delay") || haystack.contains("echo") || haystack.contains("tape") ||
        haystack.contains("timeline") || haystack.contains("repeater")) {
        return "Delay";
    }
    if (haystack.contains("eq") || haystack.contains("comp") || haystack.contains("limiter") ||
        haystack.contains("gate") || haystack.contains("filter") || haystack.contains("dynamic") ||
        haystack.contains("pro-q") || haystack.contains("1176") || haystack.contains("la-2a")) {
        return "EQ/Comp";
    }
    if (haystack.contains("synth") || haystack.contains("piano") || haystack.contains("organ") ||
        haystack.contains("serum") || haystack.contains("omni") || haystack.contains("diva") ||
        haystack.contains("kontakt")) {
        return "Synth";
    }
    return "FX";
}

juce::FileSearchPath getDefaultPluginSearchPathsForFormat(const juce::String& formatName) {
    juce::FileSearchPath paths;

   #if JUCE_MAC
    const auto userHome = juce::File::getSpecialLocation(juce::File::userHomeDirectory);
    if (formatName.containsIgnoreCase("VST3")) {
        paths.add(juce::File("/Library/Audio/Plug-Ins/VST3"));
        paths.add(userHome.getChildFile("Library/Audio/Plug-Ins/VST3"));
    } else if (formatName.containsIgnoreCase("AudioUnit")) {
        paths.add(juce::File("/Library/Audio/Plug-Ins/Components"));
        paths.add(userHome.getChildFile("Library/Audio/Plug-Ins/Components"));
    }
   #elif JUCE_WINDOWS
    if (formatName.containsIgnoreCase("VST3")) {
        paths.add(juce::File("C:\\Program Files\\Common Files\\VST3"));
        const auto localAppData = juce::SystemStats::getEnvironmentVariable("LOCALAPPDATA", {});
        if (localAppData.isNotEmpty())
            paths.add(juce::File(localAppData).getChildFile("Programs\\Common\\VST3"));
    }
   #else
    if (formatName.containsIgnoreCase("VST3")) {
        paths.add(juce::File("/usr/lib/vst3"));
        paths.add(juce::File("/usr/local/lib/vst3"));
        paths.add(juce::File::getSpecialLocation(juce::File::userHomeDirectory).getChildFile(".vst3"));
    }
   #endif

    return paths;
}

#if JUCE_MAC
juce::String normalizePluginMatchKey(const juce::String& text) {
    return text.toLowerCase().retainCharacters("abcdefghijklmnopqrstuvwxyz0123456789");
}

struct AuComponentCode {
    juce::String type;
    juce::String subtype;
    juce::String manufacturer;
};

struct ComponentBundleInfo {
    juce::String bundleName;
    juce::Array<AuComponentCode> codes;
};

ComponentBundleInfo readComponentBundleInfo(const juce::File& componentBundle) {
    ComponentBundleInfo info;
    info.bundleName = componentBundle.getFileNameWithoutExtension();

    const auto plistFile = componentBundle.getChildFile("Contents/Info.plist");
    if (!plistFile.existsAsFile())
        return info;

    auto xml = juce::parseXML(plistFile);
    if (!xml)
        return info;

    auto* dict = xml->getChildByName("dict");
    if (!dict)
        return info;

    juce::String currentKey;
    for (auto* child : dict->getChildIterator()) {
        if (child->hasTagName("key")) {
            currentKey = child->getAllSubText().trim();
        } else {
            if (currentKey == "CFBundleName" || currentKey == "CFBundleDisplayName") {
                const auto val = child->getAllSubText().trim();
                if (val.isNotEmpty() && info.bundleName == componentBundle.getFileNameWithoutExtension())
                    info.bundleName = val;
            } else if (currentKey == "AudioComponents" && child->hasTagName("array")) {
                for (auto* compDict : child->getChildIterator()) {
                    if (!compDict->hasTagName("dict"))
                        continue;
                    AuComponentCode code;
                    juce::String ck;
                    for (auto* entry : compDict->getChildIterator()) {
                        if (entry->hasTagName("key")) {
                            ck = entry->getAllSubText().trim();
                        } else {
                            const auto val = entry->getAllSubText().trim();
                            if (ck == "type")
                                code.type = val;
                            else if (ck == "subtype")
                                code.subtype = val;
                            else if (ck == "manufacturer")
                                code.manufacturer = val;
                            ck.clear();
                        }
                    }
                    if (code.type.isNotEmpty() && code.subtype.isNotEmpty() && code.manufacturer.isNotEmpty()) {
                        info.codes.add(code);
                    }
                }
            }
            currentKey.clear();
        }
    }

    return info;
}

bool descriptionMatchesComponentInfo(const juce::PluginDescription& desc,
                                     const ComponentBundleInfo& info,
                                     const juce::String& fileKey) {
    if (!desc.pluginFormatName.containsIgnoreCase("AudioUnit"))
        return false;

    for (const auto& code : info.codes) {
        const auto needle = code.type + "," + code.subtype + "," + code.manufacturer;
        if (desc.fileOrIdentifier.contains(needle))
            return true;
    }

    const auto nameKey = normalizePluginMatchKey(desc.name);
    const auto bundleKey = normalizePluginMatchKey(info.bundleName);
    if (nameKey.isNotEmpty() && (nameKey == fileKey || nameKey == bundleKey))
        return true;

    return false;
}
#endif
} // namespace

// =============================================================================
// PluginEditorWindow
// =============================================================================

PluginHostRack::PluginEditorWindow::PluginEditorWindow(const juce::String& title,
                                                       juce::AudioProcessor& processor,
                                                       std::function<void()> onClose)
    : DocumentWindow(title,
                     juce::Colour(0xff14171c),
                     DocumentWindow::closeButton | DocumentWindow::minimiseButton),
      onClose_(std::move(onClose)) {
    setUsingNativeTitleBar(true);
    setAlwaysOnTop(true);

    std::unique_ptr<juce::AudioProcessorEditor> editor(processor.createEditorIfNeeded());
    if (!editor) {
        editor = std::make_unique<juce::GenericAudioProcessorEditor>(processor);
    }

    const bool resizable = editor->isResizable();
    setContentOwned(editor.release(), true);
    setResizable(resizable, resizable);
    centreWithSize(getWidth(), getHeight());
    setVisible(true);
    toFront(true);
}

PluginHostRack::PluginEditorWindow::~PluginEditorWindow() {
    clearContentComponent();
}

void PluginHostRack::PluginEditorWindow::closeButtonPressed() {
    if (onClose_)
        onClose_();
}

// =============================================================================
// PluginHostRack
// =============================================================================

PluginHostRack::PluginHostRack() {
    for (int i = 0; i < kNumSlots; ++i) {
        slots_[static_cast<size_t>(i)].index = i;
    }

    // JUCE 8 helper replaces deprecated AudioPluginFormatManager::addDefaultFormats()
    juce::addDefaultFormatsToManager(formatManager_);

    loadCachedPlugins();
}

PluginHostRack::~PluginHostRack() {
    alive_->store(false);
    cancelScan_.store(true);
    if (scanThread_.joinable()) {
        scanThread_.join();
    }

    activeChooser_.reset();

    for (auto& slot : slots_) {
        slot.editorWindow.reset();
        const juce::ScopedLock lock(slot.audioLock);
        if (slot.instance) {
            slot.instance->releaseResources();
            slot.instance.reset();
        }
    }
}

juce::File PluginHostRack::getAppDataDir() const {
    auto dir = juce::File::getSpecialLocation(juce::File::userApplicationDataDirectory)
                   .getChildFile("NordStage4Native");
    if (!dir.exists())
        dir.createDirectory();
    return dir;
}

juce::File PluginHostRack::getPluginCacheFile() const {
    return getAppDataDir().getChildFile("known_plugins.xml");
}

juce::File PluginHostRack::getDeadMansPedalFile() const {
    return getAppDataDir().getChildFile("deadmans_pedal.txt");
}

void PluginHostRack::loadCachedPlugins() {
    const auto file = getPluginCacheFile();
    if (!file.existsAsFile())
        return;

    if (auto xml = juce::parseXML(file)) {
        const juce::ScopedLock lock(catalogLock_);
        knownPlugins_.recreateFromXml(*xml);
    }
}

void PluginHostRack::saveCachedPlugins() const {
    std::unique_ptr<juce::XmlElement> xml;
    {
        const juce::ScopedLock lock(catalogLock_);
        xml = knownPlugins_.createXml();
    }
    if (xml) {
        xml->writeTo(getPluginCacheFile());
    }
}

bool PluginHostRack::isSelfPlugin(const juce::PluginDescription& desc) const {
    if (desc.name.equalsIgnoreCase(kSelfPluginName))
        return true;
    if (desc.uniqueId == kSelfUniqueId || desc.deprecatedUid == kSelfUniqueId)
        return true;
    if (desc.fileOrIdentifier.containsIgnoreCase(kSelfBundleId))
        return true;
    if (desc.fileOrIdentifier.containsIgnoreCase(kSelfPluginName))
        return true;
    return false;
}

void PluginHostRack::setStateCallback(StateCallback cb) {
    const juce::ScopedLock lock(callbackLock_);
    onStateChanged_ = std::move(cb);
}

void PluginHostRack::notifyStateChanged() {
    auto aliveFlag = alive_;
    juce::MessageManager::callAsync([this, aliveFlag]() {
        if (!aliveFlag->load())
            return;

        StateCallback cb;
        {
            const juce::ScopedLock lock(callbackLock_);
            cb = onStateChanged_;
        }
        if (cb) {
            cb(buildStateVar());
        }
    });
}

void PluginHostRack::prepare(double sampleRate, int maxBlockSize) {
    const double sr = std::max(8000.0, sampleRate);
    const int bs = std::max(32, maxBlockSize);
    sampleRate_.store(sr);
    maxBlockSize_.store(bs);

    for (auto& slot : slots_) {
        const juce::ScopedLock lock(slot.audioLock);
        ensureScratchBufferCapacity(slot, 2, bs);
        slot.scratchMidi.ensureSize(2048);
        if (slot.instance) {
            slot.instance->setRateAndBufferSizeDetails(sr, bs);
            slot.instance->prepareToPlay(sr, bs);
        }
    }
}

void PluginHostRack::release() {
    for (auto& slot : slots_) {
        const juce::ScopedLock lock(slot.audioLock);
        if (slot.instance) {
            slot.instance->releaseResources();
        }
    }
}

void PluginHostRack::ensureScratchBufferCapacity(Slot& slot, int numChannels, int numSamples) {
    if (slot.scratchBuffer.getNumChannels() < numChannels ||
        slot.scratchBuffer.getNumSamples() < numSamples) {
        slot.scratchBuffer.setSize(
            std::max(slot.scratchBuffer.getNumChannels(), numChannels),
            std::max(slot.scratchBuffer.getNumSamples(), numSamples),
            false, false, true);
    }
}

void PluginHostRack::process(juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midiMessages) {
    const int numChannels = buffer.getNumChannels();
    const int numSamples = buffer.getNumSamples();
    if (numChannels <= 0 || numSamples <= 0)
        return;

    for (auto& slot : slots_) {
        if (!slot.isOn.load())
            continue;

        const juce::ScopedTryLock tryLock(slot.audioLock);
        if (!tryLock.isLocked() || !slot.instance)
            continue;

        auto& plugin = *slot.instance;
        const int reqIn  = plugin.getTotalNumInputChannels();
        const int reqOut = plugin.getTotalNumOutputChannels();
        const int neededCh = std::max({ numChannels, reqIn, reqOut });

        if (slot.hasDescription && slot.description.isInstrument) {
            if (slot.scratchBuffer.getNumChannels() >= neededCh &&
                slot.scratchBuffer.getNumSamples() >= numSamples) {
                juce::AudioBuffer<float> instView(slot.scratchBuffer.getArrayOfWritePointers(),
                                                  neededCh,
                                                  numSamples);
                instView.clear();

                slot.scratchMidi.clear();
                slot.scratchMidi.addEvents(midiMessages, 0, numSamples, 0);

                plugin.processBlock(instView, slot.scratchMidi);

                const int mixCh = std::min(numChannels, std::max(1, reqOut));
                for (int ch = 0; ch < mixCh; ++ch) {
                    buffer.addFrom(ch, 0, instView, ch, 0, numSamples);
                }
                if (reqOut == 1 && numChannels > 1) {
                    buffer.addFrom(1, 0, instView, 0, 0, numSamples);
                }
            }
        } else {
            // Audio Effect: process in-place stereo when channel count matches, otherwise via scratch view
            if (neededCh <= numChannels) {
                slot.scratchMidi.clear();
                slot.scratchMidi.addEvents(midiMessages, 0, numSamples, 0);
                plugin.processBlock(buffer, slot.scratchMidi);
            } else if (slot.scratchBuffer.getNumChannels() >= neededCh &&
                       slot.scratchBuffer.getNumSamples() >= numSamples) {
                juce::AudioBuffer<float> fxView(slot.scratchBuffer.getArrayOfWritePointers(),
                                                neededCh,
                                                numSamples);
                fxView.clear();
                for (int ch = 0; ch < numChannels; ++ch) {
                    fxView.copyFrom(ch, 0, buffer, ch, 0, numSamples);
                }

                slot.scratchMidi.clear();
                slot.scratchMidi.addEvents(midiMessages, 0, numSamples, 0);
                plugin.processBlock(fxView, slot.scratchMidi);

                for (int ch = 0; ch < numChannels; ++ch) {
                    buffer.copyFrom(ch, 0, fxView, ch, 0, numSamples);
                }
            }
        }
    }
}

void PluginHostRack::startScan(bool clearExisting) {
    if (scanning_.load())
        return;

    if (scanThread_.joinable()) {
        scanThread_.join();
    }

    if (clearExisting) {
        const juce::ScopedLock lock(catalogLock_);
        knownPlugins_.clear();
        getDeadMansPedalFile().deleteFile();
    }

    {
        const juce::ScopedLock lock(statusLock_);
        currentScanPlugin_ = "Iniciando busca...";
        lastGlobalError_.clear();
    }

    scanning_.store(true);
    cancelScan_.store(false);
    scanProgress_.store(0.0f);
    notifyStateChanged();

    auto aliveFlag = alive_;
    scanThread_ = std::thread([this, aliveFlag, clearExisting]() {
        const auto deadMansFile = getDeadMansPedalFile();
        const int numFormats = formatManager_.getNumFormats();

        juce::KnownPluginList workingList;
        if (!clearExisting) {
            const juce::ScopedLock cLock(catalogLock_);
            if (auto xml = knownPlugins_.createXml()) {
                workingList.recreateFromXml(*xml);
            }
        }

        for (int fIdx = 0; fIdx < numFormats && !cancelScan_.load(); ++fIdx) {
            auto* format = formatManager_.getFormat(fIdx);
            if (!format)
                continue;

            const auto formatName = format->getName();
            auto searchPaths = getDefaultPluginSearchPathsForFormat(formatName);
           #if JUCE_MAC
            const bool isAu = formatName.containsIgnoreCase("AudioUnit");
            if (isAu) {
                searchPaths = format->getDefaultLocationsToSearch();
            }
           #endif

            if (searchPaths.getNumPaths() == 0)
                continue;

            juce::PluginDirectoryScanner scanner(
                workingList,
                *format,
                searchPaths,
                true,
                deadMansFile,
                true);

            juce::String pluginBeingScanned;
            while (!cancelScan_.load()) {
                {
                    const juce::ScopedLock sLock(statusLock_);
                    currentScanPlugin_ = formatName + " · " + scanner.getNextPluginFileThatWillBeScanned();
                }

                const bool hasMore = scanner.scanNextFile(true, pluginBeingScanned);

                // Sync discovered plugins briefly under lock so UI never stalls during scanning
                {
                    const auto snapshotXml = workingList.createXml();
                    if (snapshotXml) {
                        const juce::ScopedLock cLock(catalogLock_);
                        knownPlugins_.recreateFromXml(*snapshotXml);
                        const auto types = knownPlugins_.getTypes();
                        for (const auto& t : types) {
                            if (isSelfPlugin(t)) {
                                knownPlugins_.removeType(t);
                            }
                        }
                        knownPlugins_.sort(juce::KnownPluginList::sortAlphabetically, true);
                    }
                }

                const float base = static_cast<float>(fIdx) / static_cast<float>(std::max(1, numFormats));
                const float span = 1.0f / static_cast<float>(std::max(1, numFormats));
                scanProgress_.store(std::clamp(base + scanner.getProgress() * span, 0.0f, 1.0f));
                notifyStateChanged();

                if (!hasMore)
                    break;
            }
        }

        // Final cleanup + persistent cache write
        {
            const juce::ScopedLock cLock(catalogLock_);
            const auto types = knownPlugins_.getTypes();
            for (const auto& t : types) {
                if (isSelfPlugin(t)) {
                    knownPlugins_.removeType(t);
                }
            }
            knownPlugins_.sort(juce::KnownPluginList::sortAlphabetically, true);
        }

        saveCachedPlugins();

        {
            const juce::ScopedLock sLock(statusLock_);
            currentScanPlugin_.clear();
        }
        scanProgress_.store(1.0f);
        scanning_.store(false);

        if (aliveFlag->load()) {
            notifyStateChanged();
        }
    });
}

void PluginHostRack::clearCache() {
    if (scanning_.load()) {
        cancelScan_.store(true);
        if (scanThread_.joinable()) {
            scanThread_.join();
        }
    }

    {
        const juce::ScopedLock lock(catalogLock_);
        knownPlugins_.clear();
    }
    getPluginCacheFile().deleteFile();
    getDeadMansPedalFile().deleteFile();
    notifyStateChanged();
}

void PluginHostRack::browseAndLoadFile(int slotIndex) {
    if (slotIndex < 0 || slotIndex >= kNumSlots)
        return;

    const auto initialDir =
       #if JUCE_MAC
        juce::File("/Library/Audio/Plug-Ins");
       #elif JUCE_WINDOWS
        juce::File("C:\\Program Files\\Common Files\\VST3");
       #else
        juce::File::getSpecialLocation(juce::File::userHomeDirectory);
       #endif

    const auto patterns =
       #if JUCE_MAC
        "*.vst3;*.component";
       #else
        "*.vst3";
       #endif

    activeChooser_ = std::make_unique<juce::FileChooser>(
        "Selecionar plugin VST3 / AUv2",
        initialDir.exists() ? initialDir : juce::File::getSpecialLocation(juce::File::userHomeDirectory),
        patterns);

    const int flags = juce::FileBrowserComponent::openMode |
                      juce::FileBrowserComponent::canSelectFiles |
                      juce::FileBrowserComponent::canSelectDirectories;

    auto aliveFlag = alive_;
    activeChooser_->launchAsync(flags, [this, aliveFlag, slotIndex](const juce::FileChooser& fc) {
        if (!aliveFlag->load())
            return;
        const auto result = fc.getResult();
        if (result.exists()) {
            loadPluginFromFile(slotIndex, result);
        }
    });
}

void PluginHostRack::loadPluginFromFile(int slotIndex, const juce::File& file) {
    if (slotIndex < 0 || slotIndex >= kNumSlots)
        return;

    juce::OwnedArray<juce::PluginDescription> found;
    const auto fullPath = file.getFullPathName();

   #if JUCE_MAC
    if (file.hasFileExtension(".component")) {
        const auto info = readComponentBundleInfo(file);
        const auto fileKey = normalizePluginMatchKey(file.getFileNameWithoutExtension());

        // 1) Instant lookup against already-scanned AUv2 catalog
        {
            const juce::ScopedLock lock(catalogLock_);
            for (const auto& desc : knownPlugins_.getTypes()) {
                if (descriptionMatchesComponentInfo(desc, info, fileKey)) {
                    found.add(new juce::PluginDescription(desc));
                    break;
                }
            }
        }

        // 2) Fallback: match registered AudioComponent identifiers directly via AudioUnitPluginFormat
        if (found.isEmpty()) {
            for (int i = 0; i < formatManager_.getNumFormats(); ++i) {
                auto* format = formatManager_.getFormat(i);
                if (!format || !format->getName().containsIgnoreCase("AudioUnit"))
                    continue;

                const auto auIds = format->searchPathsForPlugins(
                    format->getDefaultLocationsToSearch(), true, true);

                juce::StringArray candidates;
                for (const auto& id : auIds) {
                    bool matchedCode = false;
                    for (const auto& code : info.codes) {
                        if (id.contains(code.type + "," + code.subtype + "," + code.manufacturer)) {
                            matchedCode = true;
                            break;
                        }
                    }
                    if (matchedCode) {
                        candidates.insert(0, id);
                    }
                }

                for (const auto& candidate : candidates) {
                    format->findAllTypesForFile(found, candidate);
                    if (!found.isEmpty())
                        break;
                }

                if (found.isEmpty()) {
                    const auto bundleKey = normalizePluginMatchKey(info.bundleName);
                    for (const auto& id : auIds) {
                        const auto idKey = normalizePluginMatchKey(id);
                        if ((fileKey.isNotEmpty() && idKey.contains(fileKey)) ||
                            (bundleKey.isNotEmpty() && idKey.contains(bundleKey))) {
                            format->findAllTypesForFile(found, id);
                            if (!found.isEmpty())
                                break;
                        }
                    }
                }
                break;
            }
        }

        if (found.isEmpty()) {
            slots_[static_cast<size_t>(slotIndex)].lastError =
                "AUv2 não encontrado no registro do macOS. Clique em \"Escanear VST3 / AUv2\" primeiro: " +
                file.getFileName();
            notifyStateChanged();
            return;
        }
    }
   #endif

    if (found.isEmpty()) {
        for (int i = 0; i < formatManager_.getNumFormats(); ++i) {
            auto* format = formatManager_.getFormat(i);
            if (!format)
                continue;
            // Raw .component bundles must be resolved via AudioComponent identifiers above
            if (format->getName().containsIgnoreCase("AudioUnit"))
                continue;
            if (format->fileMightContainThisPluginType(fullPath)) {
                format->findAllTypesForFile(found, fullPath);
                if (!found.isEmpty())
                    break;
            }
        }
    }

    if (found.isEmpty()) {
        slots_[static_cast<size_t>(slotIndex)].lastError =
            "Arquivo não reconhecido como plugin VST3/AUv2 válido: " + file.getFileName();
        notifyStateChanged();
        return;
    }

    const auto desc = *found[0];
    if (isSelfPlugin(desc)) {
        slots_[static_cast<size_t>(slotIndex)].lastError =
            "Não é possível carregar o próprio Nord Stage 4 dentro dele mesmo.";
        notifyStateChanged();
        return;
    }

    {
        const juce::ScopedLock lock(catalogLock_);
        knownPlugins_.addType(desc);
        knownPlugins_.sort(juce::KnownPluginList::sortAlphabetically, true);
    }
    saveCachedPlugins();

    instantiateIntoSlot(slotIndex, desc, nullptr);
}

void PluginHostRack::loadPluginByIdentifier(int slotIndex, const juce::String& identifier) {
    if (slotIndex < 0 || slotIndex >= kNumSlots)
        return;

    std::unique_ptr<juce::PluginDescription> targetDesc;
    {
        const juce::ScopedLock lock(catalogLock_);
        targetDesc = knownPlugins_.getTypeForIdentifierString(identifier);
        if (!targetDesc) {
            targetDesc = knownPlugins_.getTypeForFile(identifier);
        }
    }

    if (!targetDesc) {
        slots_[static_cast<size_t>(slotIndex)].lastError = "Plugin não encontrado na lista escaneada.";
        notifyStateChanged();
        return;
    }

    instantiateIntoSlot(slotIndex, *targetDesc, nullptr);
}

void PluginHostRack::instantiateIntoSlot(int slotIndex,
                                         const juce::PluginDescription& desc,
                                         const juce::MemoryBlock* stateToRestore) {
    if (slotIndex < 0 || slotIndex >= kNumSlots)
        return;

    auto& slot = slots_[static_cast<size_t>(slotIndex)];
    slot.lastError.clear();
    slot.loading.store(true);
    notifyStateChanged();

    std::optional<juce::MemoryBlock> stateCopy;
    if (stateToRestore && stateToRestore->getSize() > 0) {
        stateCopy = *stateToRestore;
    }

    const double sr = sampleRate_.load();
    const int bs = maxBlockSize_.load();
    auto aliveFlag = alive_;

    formatManager_.createPluginInstanceAsync(
        desc,
        sr,
        bs,
        [this, aliveFlag, slotIndex, desc, sr, bs, stateCopy = std::move(stateCopy)](
            std::unique_ptr<juce::AudioPluginInstance> newInstance,
            const juce::String& error) {
            if (!aliveFlag->load())
                return;

            auto& target = slots_[static_cast<size_t>(slotIndex)];
            target.loading.store(false);

            if (!newInstance) {
                target.lastError = error.isNotEmpty()
                    ? error
                    : ("Falha ao carregar " + desc.name);
                notifyStateChanged();
                return;
            }

            // Close any previous editor window on message thread before replacing instance
            target.editorWindow.reset();

            newInstance->setRateAndBufferSizeDetails(sr, bs);
            newInstance->prepareToPlay(sr, bs);

            if (stateCopy.has_value() && stateCopy->getSize() > 0) {
                newInstance->setStateInformation(stateCopy->getData(),
                                                 static_cast<int>(stateCopy->getSize()));
            }

            const int neededCh = std::max({ 2,
                                            newInstance->getTotalNumInputChannels(),
                                            newInstance->getTotalNumOutputChannels() });

            std::unique_ptr<juce::AudioPluginInstance> oldInstance;
            {
                const juce::ScopedLock lock(target.audioLock);
                ensureScratchBufferCapacity(target, neededCh, std::max(bs, 512));
                oldInstance = std::move(target.instance);
                target.instance = std::move(newInstance);
                target.description = desc;
                target.hasDescription = true;
                target.lastError.clear();
            }

            if (oldInstance) {
                oldInstance->releaseResources();
                oldInstance.reset();
            }

            notifyStateChanged();
        });
}

void PluginHostRack::unloadSlot(int slotIndex) {
    if (slotIndex < 0 || slotIndex >= kNumSlots)
        return;

    auto& slot = slots_[static_cast<size_t>(slotIndex)];
    slot.editorWindow.reset();
    slot.loading.store(false);

    std::unique_ptr<juce::AudioPluginInstance> oldInstance;
    {
        const juce::ScopedLock lock(slot.audioLock);
        oldInstance = std::move(slot.instance);
        slot.description = {};
        slot.hasDescription = false;
        slot.lastError.clear();
    }

    if (oldInstance) {
        oldInstance->releaseResources();
        oldInstance.reset();
    }

    notifyStateChanged();
}

void PluginHostRack::setSlotPower(int slotIndex, bool isOn) {
    if (slotIndex < 0 || slotIndex >= kNumSlots)
        return;

    slots_[static_cast<size_t>(slotIndex)].isOn.store(isOn);
    notifyStateChanged();
}

void PluginHostRack::openSlotEditor(int slotIndex) {
    if (slotIndex < 0 || slotIndex >= kNumSlots)
        return;

    auto& slot = slots_[static_cast<size_t>(slotIndex)];
    if (!slot.instance)
        return;

    if (slot.editorWindow) {
        slot.editorWindow->setVisible(true);
        slot.editorWindow->toFront(true);
        return;
    }

    const auto fmtLabel = slot.description.pluginFormatName.containsIgnoreCase("AudioUnit")
        ? juce::String("AUv2")
        : slot.description.pluginFormatName;
    const auto title = "Slot " + juce::String(slotIndex + 1) + " · " + slot.description.name +
                       " (" + fmtLabel + ")";

    auto aliveFlag = alive_;
    slot.editorWindow = std::make_unique<PluginEditorWindow>(
        title,
        *slot.instance,
        [this, aliveFlag, slotIndex]() {
            juce::MessageManager::callAsync([this, aliveFlag, slotIndex]() {
                if (!aliveFlag->load())
                    return;
                closeSlotEditor(slotIndex);
            });
        });

    notifyStateChanged();
}

void PluginHostRack::closeSlotEditor(int slotIndex) {
    if (slotIndex < 0 || slotIndex >= kNumSlots)
        return;

    auto& slot = slots_[static_cast<size_t>(slotIndex)];
    if (slot.editorWindow) {
        slot.editorWindow.reset();
        notifyStateChanged();
    }
}

std::unique_ptr<juce::XmlElement> PluginHostRack::saveStateToXml() const {
    auto root = std::make_unique<juce::XmlElement>("VST3_RACK_STATE");

    for (int i = 0; i < kNumSlots; ++i) {
        const auto& slot = slots_[static_cast<size_t>(i)];
        auto* slotXml = root->createNewChildElement("SLOT");
        slotXml->setAttribute("index", i);
        slotXml->setAttribute("isOn", slot.isOn.load());

        const juce::ScopedLock lock(slot.audioLock);
        if (slot.instance && slot.hasDescription) {
            if (auto descXml = slot.description.createXml()) {
                slotXml->addChildElement(descXml.release());
            }
            juce::MemoryBlock stateBlock;
            slot.instance->getStateInformation(stateBlock);
            if (stateBlock.getSize() > 0) {
                auto* dataXml = slotXml->createNewChildElement("PLUGIN_STATE");
                dataXml->addTextElement(stateBlock.toBase64Encoding());
            }
        }
    }

    return root;
}

void PluginHostRack::restoreStateFromXml(const juce::XmlElement& xml) {
    if (!xml.hasTagName("VST3_RACK_STATE"))
        return;

    for (auto* slotXml : xml.getChildIterator()) {
        if (!slotXml->hasTagName("SLOT"))
            continue;

        const int idx = slotXml->getIntAttribute("index", -1);
        if (idx < 0 || idx >= kNumSlots)
            continue;

        const bool isOn = slotXml->getBoolAttribute("isOn", true);
        slots_[static_cast<size_t>(idx)].isOn.store(isOn);

        if (auto* descXml = slotXml->getChildByName("PLUGIN")) {
            juce::PluginDescription desc;
            if (desc.loadFromXml(*descXml) && !isSelfPlugin(desc)) {
                juce::MemoryBlock stateBlock;
                if (auto* dataXml = slotXml->getChildByName("PLUGIN_STATE")) {
                    stateBlock.fromBase64Encoding(dataXml->getAllSubText());
                }
                instantiateIntoSlot(idx, desc, stateBlock.getSize() > 0 ? &stateBlock : nullptr);
            }
        }
    }
}

juce::var PluginHostRack::buildStateVar() const {
    auto* root = new juce::DynamicObject();
    root->setProperty("isNativeHost", true);
    root->setProperty("scanning", scanning_.load());
    root->setProperty("progress", static_cast<double>(scanProgress_.load()));
    root->setProperty("sampleRate", sampleRate_.load());

    {
        const juce::ScopedLock lock(statusLock_);
        root->setProperty("currentScanPlugin", currentScanPlugin_);
        root->setProperty("lastError", lastGlobalError_);
    }

    juce::Array<juce::var> pluginsArr;
    {
        const juce::ScopedLock lock(catalogLock_);
        for (const auto& desc : knownPlugins_.getTypes()) {
            auto* obj = new juce::DynamicObject();
            obj->setProperty("identifier", desc.createIdentifierString());
            obj->setProperty("name", desc.name);
            obj->setProperty("format", desc.pluginFormatName);
            obj->setProperty("manufacturer", desc.manufacturerName);
            obj->setProperty("category", guessCategory(desc));
            obj->setProperty("isInstrument", desc.isInstrument);
            obj->setProperty("fileName", juce::File(desc.fileOrIdentifier).getFileName());
            pluginsArr.add(juce::var(obj));
        }
    }
    root->setProperty("plugins", pluginsArr);

    juce::Array<juce::var> slotsArr;
    for (int i = 0; i < kNumSlots; ++i) {
        const auto& slot = slots_[static_cast<size_t>(i)];
        auto* obj = new juce::DynamicObject();
        obj->setProperty("id", i + 1);
        obj->setProperty("slotLabel", "SLOT " + juce::String(i + 1));
        obj->setProperty("isOn", slot.isOn.load());
        obj->setProperty("loading", slot.loading.load());
        obj->setProperty("editorOpen", slot.editorWindow != nullptr);
        obj->setProperty("error", slot.lastError);

        const juce::ScopedLock lock(slot.audioLock);
        const bool loaded = (slot.instance != nullptr) && slot.hasDescription;
        obj->setProperty("loaded", loaded);
        if (loaded) {
            obj->setProperty("identifier", slot.description.createIdentifierString());
            obj->setProperty("name", slot.description.name);
            obj->setProperty("format", slot.description.pluginFormatName);
            obj->setProperty("manufacturer", slot.description.manufacturerName);
            obj->setProperty("category", guessCategory(slot.description));
            obj->setProperty("isInstrument", slot.description.isInstrument);
            obj->setProperty("fileName", juce::File(slot.description.fileOrIdentifier).getFileName());
        } else {
            obj->setProperty("identifier", "");
            obj->setProperty("name", "");
            obj->setProperty("format", "");
            obj->setProperty("manufacturer", "");
            obj->setProperty("category", "FX");
            obj->setProperty("isInstrument", false);
            obj->setProperty("fileName", "");
        }
        slotsArr.add(juce::var(obj));
    }
    root->setProperty("slots", slotsArr);

    return juce::var(root);
}

} // namespace nord
