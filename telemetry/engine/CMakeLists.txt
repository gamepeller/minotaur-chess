cmake_minimum_required(VERSION 3.22)
project(minotaur_telemetry VERSION 0.3.0 LANGUAGES C CXX)

if(NOT EMSCRIPTEN)
    message(FATAL_ERROR "minotaur_telemetry builds as standalone WASM via Emscripten. Run: emcmake cmake --preset wasm")
endif()

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(yyjson_c STATIC
    third_party/yyjson/yyjson.c
)
target_include_directories(yyjson_c PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}/third_party/yyjson
)
target_compile_definitions(yyjson_c PRIVATE
    YYJSON_DISABLE_READER=1
    YYJSON_DISABLE_UTILS=1
)
target_compile_options(yyjson_c PRIVATE
    -O3
    -flto
    -ffunction-sections
    -fdata-sections
)

add_executable(minotaur_telemetry_wasm
    src/board_geom.cpp
    src/see.cpp
    src/preview_diff.cpp
    src/tactics_1ply.cpp
    src/hce_arasan.cpp
    src/telemetry_extensions.cpp
    src/telemetry_core.cpp
    src/telemetry_api.cpp
)
target_include_directories(minotaur_telemetry_wasm PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/include
    ${CMAKE_CURRENT_SOURCE_DIR}/src
    ${CMAKE_CURRENT_SOURCE_DIR}/third_party/chess-library/include
    ${CMAKE_CURRENT_SOURCE_DIR}/third_party/arasan
)
target_link_libraries(minotaur_telemetry_wasm PRIVATE yyjson_c)
target_compile_definitions(minotaur_telemetry_wasm PRIVATE
    CHESS_NO_EXCEPTIONS=1
)
target_compile_options(minotaur_telemetry_wasm PRIVATE
    -O3
    -flto
    -ffunction-sections
    -fdata-sections
    -fno-exceptions
    -fno-rtti
)
set_target_properties(minotaur_telemetry_wasm PROPERTIES
    OUTPUT_NAME "minotaur_telemetry"
    SUFFIX ".wasm"
)
target_link_options(minotaur_telemetry_wasm PRIVATE
    -O3
    -flto
    -Wl,--gc-sections
    -sSTANDALONE_WASM=1
    --no-entry
    -sALLOW_MEMORY_GROWTH=1
    "-sEXPORTED_FUNCTIONS=['_telemetry_version','_telemetry_term_ids','_telemetry_alloc','_telemetry_analyze','_telemetry_analyze_fen','_telemetry_preview_move','_telemetry_free']"
)
