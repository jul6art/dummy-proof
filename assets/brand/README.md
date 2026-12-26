# Brand assets

The mark is the yellow-and-black target of a crash-test dummy: Dummy-Proof is the tool that takes the
impact, not a comment on whoever uses it.

Every file here is generated. To change one, change the generator and run it again; do not edit its
output by hand.

## Colours

| Name   | Value     | Where                                               |
| ------ | --------- | --------------------------------------------------- |
| Yellow | `#FFC400` | The mark, the primary button, what is done          |
| Ink    | `#101418` | The dark quarters, text on yellow, the light theme  |
| Night  | `#0F1317` | The background of the dark theme                    |

Yellow never carries text on a light background: ink does, and yellow sits behind it.

## Files

| File                                    | Use                                                             |
| --------------------------------------- | --------------------------------------------------------------- |
| `logo.svg`                              | The mark on a light background (ink ring)                       |
| `logo-dark.svg`                         | The mark on a dark background (yellow ring)                     |
| `logo-mono.svg`                         | One colour (`currentColor`): print, engraving, menu bars        |
| `png/logo-*.png`, `png/logo-dark-*.png` | The same marks from 64 to 1024 px, transparent                  |
| `wordmark.png`, `wordmark-dark.png`     | The mark and the name, set in Archivo 800, transparent, 2×      |
| `app/icon.svg`                          | Application icon, full bleed (Windows, Linux)                   |
| `app/icon-macos.svg`                    | Application icon on the macOS grid (824 px tile in 1024)        |
| `app/icon.icns`                         | macOS                                                           |
| `app/icon.ico`                          | Windows (16 to 256 px)                                          |
| `app/icons/*.png`, `app/icon.png`       | Linux, and anything that wants a single PNG                     |
| `favicon/favicon.svg`                   | Favicon; its ring follows the browser's colour scheme           |
| `favicon/favicon.ico`                   | Favicon for browsers that do not read SVG (16, 32, 48 px)       |
| `favicon/apple-touch-icon.png`          | 180 px, opaque                                                  |
| `favicon/icon-192.png`, `icon-512.png`  | Web app manifest                                                |
| `tray/trayTemplate.png`, `@2x`          | macOS menu bar: black and alpha only, tinted by the system      |
| `tray/tray.png`, `@2x`                  | Windows and Linux notification area                             |

The logo of the README, the avatar and the social preview are in [`.github/assets`](../../.github/assets).

## Rules

- Keep a clear space of a quarter of the mark's width around it.
- Do not recolour the mark, rotate it, outline it or set it on a photograph. Use `logo-mono.svg` when
  one colour is all there is.
- The name is written **Dummy-Proof**, with a hyphen and two capitals.
