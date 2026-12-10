# Third-Party Permissive Licenses (`telemetry/engine/third_party/`)

All code vendored into `telemetry/engine/third_party/` must carry an OSI-permissive license (MIT / MIT-0 / BSD / Apache-2.0 / Public Domain) with verified clean-room provenance. Never copy CC BY-SA Chess Programming Wiki snippets verbatim or link GPL/AGPL code here.

## Vendored Dependencies

| Directory | Library | Version / Commit | License | Upstream URL | Provenance Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `chess-library` | `Disservin/chess-library` | `v0.9.12` (`e6ef6b7a54a38534864f4cdafe8354162cd3e23e`) | MIT | https://github.com/Disservin/chess-library | Header-only C++17/20 bitboard movegen, FEN/UCI/SAN (`include/chess.hpp` + `LICENSE`) |
| `yyjson` | `ibireme/yyjson` | `be9bd74bb3c96e00006c2075c330a6b8b90123dc` | MIT | https://github.com/ibireme/yyjson | Single-file C JSON serializer (`yyjson.h`, `yyjson.c`, `LICENSE`) |
| `arasan` | `jdart1/arasan-chess` | `v22.3.0` (`2dbc0649dc6d4f726f041b4c359308e76ffa5795`) | MIT | https://github.com/jdart1/arasan-chess | Clean-room MIT Texel-tuned HCE parameter tables (107/113 tuned params + 7 fixed constants) extracted verbatim from `src/params.cpp`/`src/scoring.cpp`/`src/material.cpp` (`arasan_params.h` + `LICENSE`) |

## Optional / Future Candidates

| Library | Version / Commit | License | Upstream URL | Provenance Notes |
| :--- | :--- | :--- | :--- | :--- |
| *(Planned: `Fathom`)* | — | MIT | See `docs/sources.md` | Permissive Syzygy C prober |
