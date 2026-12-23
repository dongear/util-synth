cmake_minimum_required(VERSION 3.22)
project(Util02 VERSION 0.1.0 LANGUAGES C CXX)
if(NOT APPLE)
  message(FATAL_ERROR "This first VST3 target is for macOS (WKWebView). The platform-neutral DSP test can be built with g++.")
endif()
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED TRUE)
include(FetchContent)
FetchContent_Declare(JUCE GIT_REPOSITORY https://github.com/juce-framework/JUCE.git GIT_TAG 8.0.6 GIT_SHALLOW TRUE)
FetchContent_MakeAvailable(JUCE)
juce_add_binary_data(UtilAssets SOURCES assets/ui.html assets/defaults.json)
juce_add_plugin(Util02
  COMPANY_NAME "UTIL"
  BUNDLE_ID "io.dongear.util02"
  PLUGIN_MANUFACTURER_CODE Utll
  PLUGIN_CODE Ut02
  FORMATS VST3
  PRODUCT_NAME "UTIL 02"
  IS_SYNTH TRUE
  NEEDS_MIDI_INPUT TRUE
  NEEDS_MIDI_OUTPUT FALSE
  IS_MIDI_EFFECT FALSE
  EDITOR_WANTS_KEYBOARD_FOCUS TRUE
  NEEDS_WEB_BROWSER TRUE
  COPY_PLUGIN_AFTER_BUILD FALSE
  VST3_CATEGORIES Instrument Synth
)
target_sources(Util02 PRIVATE src/Plugin.cpp)
target_link_libraries(Util02 PRIVATE UtilAssets juce::juce_audio_utils juce::juce_gui_extra juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
target_compile_definitions(Util02 PUBLIC JUCE_WEB_BROWSER=1 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0)
