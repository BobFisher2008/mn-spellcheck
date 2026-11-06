# Hunspell 1.7.3 (vendored, unmodified)

- Source: https://github.com/hunspell/hunspell, tag `v1.7.3`, commit `c5f98152a274e25b5107101104bef632b83a0cc9`
  (the same commit `@farscrl/hunspell-wasm` 1.0.1 pins in `native/vendor/hunspell`, so the desktop
  add-in and the browser/Office engines give identical results).
- Copied: `src/hunspell/*.cxx|*.hxx|hunspell.h|hunvisapi.h` and the licence files. No changes.
- Licence: tri-licensed MPL 1.1 / GPL 2.0 / LGPL 2.1 (see `COPYING*`, `license.hunspell`, `license.myspell`).
  We use it under MPL 1.1 / LGPL 2.1 as a separate DLL (`libhunspell.dll`), unmodified.
- Built by `build/build-desktop.mjs` with MSVC (`/MT`, x64 and x86).
