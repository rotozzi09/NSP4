cmake_minimum_required(VERSION 3.22)

if(APPLE)
    set(CMAKE_OSX_ARCHITECTURES "arm64;x86_64" CACHE STRING "Build Universal Binary for Apple Silicon & Intel" FORCE)
    set(CMAKE_OSX_DEPLOYMENT_TARGET "12.0" CACHE STRING "Minimum macOS deployment target" FORCE)
endif()

project(NordStage4Native VERSION 1.0.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

include(FetchContent)

FetchContent_Declare(
    JUCE
    GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
    GIT_TAG        8.0.13
    GIT_SHALLOW    TRUE
)

FetchContent_Declare(
    stb
    GIT_REPOSITORY https://github.com/nothings/stb.git
    GIT_TAG        master
    GIT_SHALLOW    TRUE
)

FetchContent_MakeAvailable(JUCE stb)

set(WEB_UI_ZIP "${CMAKE_CURRENT_SOURCE_DIR}/webui.zip")
if(NOT EXISTS "${WEB_UI_ZIP}")
    message(FATAL_ERROR "Missing ${WEB_UI_ZIP}. Run 'npm run build' and package dist/ into native-juce/webui.zip first.")
endif()

juce_add_binary_data(NordWebUiData
    NAMESPACE WebUiData
    HEADER_NAME BinaryData.h
    SOURCES "${WEB_UI_ZIP}"
)
set_target_properties(NordWebUiData PROPERTIES POSITION_INDEPENDENT_CODE TRUE)

set(NORD_FORMATS Standalone VST3)
if(APPLE)
    list(APPEND NORD_FORMATS AU)
endif()

set(NORD_WEBVIEW2_FLAG FALSE)
if(WIN32)
    set(NORD_WEBVIEW2_FLAG TRUE)
endif()

juce_add_plugin(NordStage4Native
    COMPANY_NAME                "Stage4Native"
    BUNDLE_ID                   "com.stage4native.nordstage4"
    IS_SYNTH                    TRUE
    NEEDS_MIDI_INPUT            TRUE
    NEEDS_MIDI_OUTPUT           FALSE
    IS_MIDI_EFFECT              FALSE
    NEEDS_WEB_BROWSER           TRUE
    NEEDS_WEBVIEW2              ${NORD_WEBVIEW2_FLAG}
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    COPY_PLUGIN_AFTER_BUILD     FALSE
    PLUGIN_MANUFACTURER_CODE    "Ns4n"
    PLUGIN_CODE                 "Ns4a"
    FORMATS                     ${NORD_FORMATS}
    ICON_BIG                    "${CMAKE_CURRENT_SOURCE_DIR}/Resources/icon_big.png"
    ICON_SMALL                  "${CMAKE_CURRENT_SOURCE_DIR}/Resources/icon_small.png"
    PRODUCT_NAME                "Nord Stage 4 Native"
)

target_sources(NordStage4Native
    PRIVATE
        Source/NordState.h
        Source/NordDspEngine.h
        Source/NordDspEngine.cpp
        Source/Sf2Engine.h
        Source/Sf2Engine.cpp
        Source/NordBankDecoder.h
        Source/NordBankDecoder.cpp
        Source/StbVorbisImpl.c
        Source/PluginHostRack.h
        Source/PluginHostRack.cpp
        Source/PluginProcessor.h
        Source/PluginProcessor.cpp
        Source/StandaloneAudioHooks.h
        Source/PluginEditor.h
        Source/PluginEditor.cpp
)

target_compile_definitions(NordStage4Native
    PUBLIC
        JUCE_WEB_BROWSER=1
        JUCE_USE_CURL=0
        JUCE_VST3_CAN_REPLACE_VST2=0
        JUCE_PLUGINHOST_VST3=1
        JUCE_MODAL_LOOPS_PERMITTED=1
        NORD_HAS_STB_VORBIS=1
)

target_include_directories(NordStage4Native PRIVATE "${stb_SOURCE_DIR}")

if(APPLE)
    target_compile_definitions(NordStage4Native
        PUBLIC
            JUCE_PLUGINHOST_AU=1
    )
endif()

if(WIN32)
    target_compile_definitions(NordStage4Native
        PUBLIC
            JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1
    )
endif()

target_link_libraries(NordStage4Native
    PRIVATE
        NordWebUiData
        juce::juce_audio_utils
        juce::juce_dsp
        juce::juce_gui_basics
        juce::juce_gui_extra
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_lto_flags
        juce::juce_recommended_warning_flags
)

if(TARGET NordStage4Native_Standalone)
    target_sources(NordStage4Native_Standalone PRIVATE Source/StandaloneAudioBridge.cpp)
    target_link_libraries(NordStage4Native_Standalone
        PRIVATE
            juce::juce_audio_devices
            juce::juce_audio_utils
    )
endif()
