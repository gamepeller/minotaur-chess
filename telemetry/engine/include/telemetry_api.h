/* PROVENANCE: CONTRACT_ABI
 * C ABI exported by standalone minotaur_telemetry.wasm (v0.3.0).
 */
#ifndef CHESS_TELEMETRY_API_H
#define CHESS_TELEMETRY_API_H

#include <stddef.h>
#include <stdint.h>

#if defined(__EMSCRIPTEN__)
  #include <emscripten/emscripten.h>
  #define CHESS_TELEMETRY_API EMSCRIPTEN_KEEPALIVE
#else
  #define CHESS_TELEMETRY_API
#endif

/* Bitflags for telemetry_analyze(fen, flags). */
#define TELEMETRY_FLAG_INCLUDE_MOVES  (1u << 0)
#define TELEMETRY_FLAG_RAW_MGEG       (1u << 1)
#define TELEMETRY_FLAGS_DEFAULT       TELEMETRY_FLAG_INCLUDE_MOVES

#ifdef __cplusplus
extern "C" {
#endif

/** Returns pointer to static UTF-8 telemetry contract version string (do not free). */
CHESS_TELEMETRY_API const char* telemetry_version(void);

/**
 * Returns pointer to static UTF-8 JSON array of closed term descriptors
 * ({id, scope, in_tev, provenance}) matching telemetry/contracts/terms.json 1:1.
 * Do not free.
 */
CHESS_TELEMETRY_API const char* telemetry_term_ids(void);

/** Allocates a byte buffer inside WASM linear memory for passing input strings. */
CHESS_TELEMETRY_API char* telemetry_alloc(size_t size);

/**
 * Analyzes a NUL-terminated UTF-8 FEN string and returns a heap-allocated UTF-8 JSON
 * string conforming to telemetry/contracts/telemetry.schema.json.
 * On invalid FEN, returns a JSON error object ({schema_version, error:{code,message}}).
 * Returns NULL only on allocation failure (OOM).
 * Caller must release the returned pointer using telemetry_free().
 */
CHESS_TELEMETRY_API char* telemetry_analyze(const char* fen, uint32_t flags);

/**
 * Migration alias equivalent to telemetry_analyze(fen, TELEMETRY_FLAGS_DEFAULT).
 * Caller must release the returned pointer using telemetry_free().
 */
CHESS_TELEMETRY_API char* telemetry_analyze_fen(const char* fen);

/**
 * Computes a drag-preview move diff for a candidate UCI move on a FEN, returning
 * a heap-allocated UTF-8 JSON string conforming to telemetry/contracts/preview.schema.json.
 * On invalid FEN or malformed UCI, returns a JSON error object.
 * Returns NULL only on allocation failure (OOM).
 * Caller must release the returned pointer using telemetry_free().
 */
CHESS_TELEMETRY_API char* telemetry_preview_move(const char* fen, const char* uci);

/** Releases a buffer allocated by telemetry_alloc/analyze/preview_move. Safe on NULL. */
CHESS_TELEMETRY_API void telemetry_free(char* ptr);

#ifdef __cplusplus
}
#endif

#endif // CHESS_TELEMETRY_API_H
