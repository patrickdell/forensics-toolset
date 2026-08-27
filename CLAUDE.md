# Forensics Toolset — CLAUDE.md

## What this is

A privacy-first visual verification tool for Globe and Mail editorial staff, evaluating images
from external sources (wire services, freelancers, social media, reader tips) before publication.
Every operation runs entirely in the user's browser — nothing is uploaded to any server except
where a tool explicitly says otherwise (Reverse Image Search). Built as a single-page app using
vanilla ES modules, no bundler, no build step.

Source: **https://github.com/patrickdell/forensics-toolset**

---

## Running locally

Open `index.html` directly in a browser, or serve with any static file server:

```
npx serve .
# or
python -m http.server
```

There is no build step, no install step, and no `node_modules`. The `package.json`
exists only to name the project.

---

## Git

Single remote — `forensics-toolset`:

```
git push forensics-toolset master
```

---

## Tech stack

| Layer | Choice |
|-------|--------|
| Modules | Native ES modules (`type="module"`) |
| Bundler | None |
| Metadata parsing | ExifReader — vendored locally in `vendor/exif-reader.min.js` |
| Metadata injection | piexifjs — vendored locally in `vendor/piexif.js` |
| Image processing | Canvas API + Web Workers |
| File saving | File System Access API + fallback |
| Hashing | Web Crypto API (`crypto.subtle.digest`) |
| CSS | Single `style.css`, custom properties, Globe & Mail editorial design system |
| Fonts | GM Sans / Pratt, loaded from theglobeandmail.com |
| Favicon | `favicon.svg` — SVG linked from `<head>` |

Both third-party scripts are vendored (not loaded from a CDN) so the tool works from a static
Globe-internal deployment without an external network dependency at load time.

---

## File structure

```
index.html              Single HTML file; all panels live here as <section> elements
style.css               All styles; CSS custom properties define the design system
app.js                  Tab routing (incl. Home panel), image load, shared state, about modal
favicon.svg             SVG favicon — magnifying glass over image grid
README.md               User-facing tool overview

── Tool modules (each exports one init* function called from app.js) ──
metadata.js             EXIF/IPTC/XMP extraction + forensic flag checks
ela.js                  Error Level Analysis (re-encode diff + false-colour heatmap)
clone.js                Clone detection coordinator + result rendering
clone.worker.js         Web Worker — block feature extraction + K-nearest-neighbour match
strip.js                Metadata stripping with keep-date / keep-copyright options
noise.js                Noise residual analyzer (median filter comparison)
shadow.js               Shadow & light vector plotter (interactive vector drawing)
sunsolve.js             Sun position solver — checks shadow vectors against claimed location/time
watermark.js            AI watermark / provenance signal checks (C2PA, IPTC DigitalSourceType, etc.)
revsearch.js            Reverse image search link-out (Google Lens, TinEye, Yandex, Baidu) — the
                        only tool that sends image data externally, on explicit user click

── Present but not currently wired into a tab ──
redactor.js             Redaction reversibility checker (blur/pixelation/swirl detection) — no
                        panel or nav entry currently references it; left in place, not deleted,
                        in case it's reinstated

── Utilities ──
utils.js                setupDropzone, setActiveChip, saveFile, setProgress,
                        formatBytes, sha256, escapeHtml, flattenExif, falseColorLUT, debounce

── Vendored third-party libraries ──
vendor/exif-reader.min.js   ExifReader, vendored (no CDN dependency)
vendor/piexif.js            piexifjs, vendored (no CDN dependency)

── Deployment ──
package.json            { "name": "forensics-toolset", "private": true }
_headers                Cloudflare Pages response headers
_redirects              Cloudflare Pages routing stub
CLAUDE.md               This file
```

---

## Design system

Globe and Mail editorial design system (light theme) — GM Sans / Pratt typefaces, red accent,
newspaper-style rules and serif headings. See `style.css` custom properties (`--globe-red`,
`--near-black`, `--rule-grey`, etc.) for the full token set.

---

## Navigation

`app.js` always starts at the **Home** panel (a 30-second gut-check + 5-minute process guide for
editorial staff) unless the URL hash names another tab. Loading an image switches away from Home
to Metadata automatically. Link-out tabs with no relationship to the loaded image (`verify`) hide
the persistent image loader bar via the `NO_LOADER_TABS` set in `app.js`.

Guided Analysis (wizard mode) is currently commented out in both `app.js` and `index.html`
pending a rework — do not re-enable without checking why it was disabled.

---

## Adding a new tool

1. Create `mytool.js` exporting `export function initMyTool() { … }`.
2. Add the panel `<section id="panel-mytool">…</section>` in `index.html`.
3. Add a tab button `<button class="tab-btn" data-tab="mytool">…</button>` in the nav
   (and a matching `.nav-drawer-item` in the mobile drawer).
4. Register the panel in `app.js` `panels` map: `mytool: 'panel-mytool'`.
5. Import and call `initMyTool()` from `app.js`.
6. In `initMyTool`, register `fts:loaded` listener and wire any button/chip listeners.
   **All addEventListener calls go in init*, not inside the fts:loaded handler** —
   the fts:loaded handler fires on every image load and would stack duplicate listeners.
7. If the tool sends data externally (unlike everything else here), say so explicitly in the
   "About this tool" explainer and in a visible notice — see `revsearch.js` / its panel copy.

---

## Key patterns

### Shared image state (app.js)

```js
export const img = {
  file:        null,   // original File
  arrayBuffer: null,   // for EXIF + SHA-256
  bitmap:      null,   // ImageBitmap for canvas ops
  name:        null,
  type:        null,   // MIME type
  isJpeg:      false,
};

export const results = {
  meta: null, ela: null, noise: null, clone: null, strip: null, watermark: null,
};
```

### Image load event

```js
document.dispatchEvent(new CustomEvent('fts:loaded', { detail: img }));
```

Each tool module listens for this event. The handler should only reset UI state and
trigger analysis — **not** register new event listeners (those go in `init*`).

### init* structure

```js
export function initMyTool() {
  // Wire all persistent listeners here — runs once at page load
  document.getElementById('my-btn').addEventListener('click', doSomething);
  document.getElementById('my-chips').querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => { … });
  });
  // Register image-load handler last
  document.addEventListener('fts:loaded', setupMyTool);
}

async function setupMyTool() {
  // Reset UI state and run analysis — called on every new image
  if (!img.bitmap) return;
  …
}
```

### File saves

`saveFile(blob, filename, mimeType)` in `utils.js` — tries the File System Access
API first (shows a native save dialog), falls back to a hidden `<a download>` click.

### Dropzones

`setupDropzone(el, filter, handler)` in `utils.js` — handles drag-and-drop and
`<input type="file">` for a given drop target element. `filter` is a function that
returns true for accepted files (e.g. `f => f.type.startsWith('image/')`).

### Chip groups

`setActiveChip(container, activeBtn)` in `utils.js` — removes `.active` from all
chips in the container and adds it to `activeBtn`.

### Utility functions in utils.js

| Function | Signature | Purpose |
|----------|-----------|---------|
| `setupDropzone` | `(el, filter, handler)` | Drag-and-drop + browse |
| `setActiveChip` | `(container, activeBtn)` | Chip group selection |
| `saveFile` | `(blob, name, mime)` | Download a Blob |
| `setProgress` | `(barEl, labelEl, pct, text)` | Progress bar update |
| `formatBytes` | `(bytes)` | Human-readable file size |
| `sha256` | `(arrayBuffer)` → hex string | SHA-256 digest |
| `escapeHtml` | `(text)` | Escape HTML special chars (cached div) |
| `flattenExif` | `(exifData)` | Flatten ExifReader's expanded-mode output to dot-path keys |
| `falseColorLUT` | `(intensity 0–255)` → `[r,g,b]` | Blue→green→yellow→red heatmap lookup |
| `debounce` | `(fn, ms)` | Debounced function wrapper |

### Web Workers

`clone.worker.js` runs block matching off the main thread to avoid UI freezing.
Use `postMessage` with a transferred ArrayBuffer for zero-copy image data:

```js
worker.postMessage({ pixels, width, height, … }, [imageData.data.buffer]);
```

Progress is reported via `{ type: 'progress', progress: 0–100 }` messages.
Results arrive as `{ type: 'result', matches: […] }`.

### Canvas heatmaps

ELA and noise analyses store data URLs / results for potential reuse:

```js
results.ela.canvas = canvas.toDataURL();
```

---

## Forensic tools overview

### Metadata (metadata.js)

- Extracts EXIF, IPTC, XMP using vendored ExifReader
- Computes SHA-256 via Web Crypto
- Displays forensically relevant fields by default; "Show all fields" toggle for extended view
- Flags:
  - **Red**: AI generation tools detected, GPS 0°0°, DateTime inconsistencies
  - **Yellow**: Editing software, missing device info, embedded thumbnails
  - **Green**: GPS location detected

### ELA (ela.js)

- Re-encodes image as JPEG and compares per-pixel differences
- Heatmap: dark blue (0) → green (50) → yellow (150) → red (255+)
- Quality chips: 75 (default), 90, 95
- Amplification chips: 5×, 10×, 15× (default), 20×
- Display modes: ELA only, side-by-side with original, overlay at 70%
- Non-JPEG warning shown; ELA still runs for reference

### Clone Detection (clone.js + clone.worker.js)

- Detects copy-move forgery by finding similar image regions at different positions
- Algorithm: Y-channel greyscale → overlapping 16×16 blocks → row/column feature
  vectors → lexicographic sort → K-nearest-neighbour L2 distance comparison
- Variance filter (`MIN_BLOCK_VARIANCE = 80`) skips smooth/uniform regions (sky, walls)
- Sensitivity settings:

  | Setting | Stride | Threshold | K |
  |---------|--------|-----------|---|
  | Low (default) | 16px | 0.10 | 2 |
  | Medium | 8px | 0.07 | 3 |
  | High | 4px | 0.05 | 4 |

- Capped at 60 matches to avoid visual noise
- Size warning if > 2MP; option to analyse at 50% scale

### Metadata Stripper (strip.js)

- Strip all: canvas re-encode only, zero metadata
- Keep date/time: re-inject DateTimeOriginal via piexifjs after strip
- Keep copyright: strip GPS/device, preserve Artist/Copyright/IPTC fields
- JPEG quality slider: 70–100 (default 92)

### Noise Residual Analyzer (noise.js)

- Detects compression artifacts and noise patterns via median filter
- 3×3 median filter on greyscale image, per-pixel residual = |pixel − median|
- Amplification chips: 1× (default), 2×, 3×, 5×
- False-colour heatmap overlaid at 50% opacity on original image

### Shadow & Light Vector Plotter (shadow.js)

- Interactive canvas tool for drawing and measuring light vectors
- Draw vectors by clicking and dragging on the image canvas
- Each vector displays: angle (degrees), distance (pixels)
- `getVectors()` exposes the current vectors array read-only, for `sunsolve.js` to consume
- Export annotated canvas as PNG

### Sun Solver (sunsolve.js)

- Computes solar azimuth/altitude for a date/time/location entirely client-side (low-precision
  solar position formulas — no API call, no CDN dependency)
- Date/time, UTC offset, GPS, and camera heading auto-fill from EXIF (`DateTimeOriginal`,
  `OffsetTimeOriginal`, `gps.Latitude`/`Longitude`, `GPSImgDirection`) when present; all fields
  editable to test candidate locations/times
- Flags sun-below-horizon (altitude ≤ 0°) as a hard inconsistency — no direct shadow possible
- Optional consistency check: pick a vector from the Shadows tab (via `getVectors()` in
  `shadow.js`) + enter camera compass heading → derives a compass bearing for the shadow and
  compares it to the sun's predicted shadow bearing (azimuth + 180°)
- The in-frame-angle → compass-bearing conversion assumes the camera points at the entered
  heading toward top-centre of frame — an approximation that degrades at frame edges, with
  wide/fisheye lenses, or a tilted camera. Delta thresholds: ≤15° consistent, 15–30° borderline,
  >30° inconsistent
- Does not do landscape/building/skyline matching — only sun-vs-shadow consistency

### AI Watermarks & Provenance (watermark.js)

- Checks C2PA/Content Credentials presence, IPTC `DigitalSourceType`, and known AI generator
  fingerprints in metadata — all local, presence-only (no cryptographic signature verification)
- "Verify Elsewhere ↗" tab links out to each provider's own detector (SynthID, Content
  Authenticity Initiative, Adobe, OpenAI, Meta, TikTok) for signals that can't be checked locally

### Reverse Image Search (revsearch.js)

- Opens Google Lens, TinEye, Yandex, and Baidu in a new tab; user uploads the image manually
- **The only tool in this toolset that sends image data externally** — clearly flagged in its
  panel copy and explainer

---

## Licence

Free for personal, educational, and non-commercial use. This tool is intended to assist
forensic analysis, not replace it. Findings should always be reviewed by the journalist and
editor responsible for the story — see the Home panel's disclaimer.

---

## Verification checklist

1. Load → Home panel shows by default; loading an image switches to Metadata automatically
2. Drop a JPEG → loader bar shows filename + dimensions + file size, all tabs become active
3. Metadata tab: fields table, SHA-256 shown, relevant flags appear
4. ELA tab: heatmap renders, changing quality/amplification updates immediately
5. ELA tab: drop a PNG → non-JPEG warning appears, ELA still runs
6. Clone tab: click Analyse → progress bar runs, result shows on completion
7. Clone tab: large image (>2MP) → size warning appears
8. Noise tab: load image → heatmap renders automatically with amplification chips visible
9. Shadow tab: click and drag on canvas → vector drawn with arrowhead; Undo/Clear/Export work
10. Sun Solver tab: load image with EXIF GPS/date → fields auto-fill; azimuth/altitude/shadow bearing shown
11. Sun Solver tab: set date/time/location where sun is below horizon → daylight warning appears
12. Sun Solver tab: draw a shadow vector in Shadows tab, select it here, enter camera heading → derived bearing, delta, and consistency badge appear
13. AI Watermarks tab: results render; Verify Elsewhere tab lists provider links
14. Reverse Image Search tab: load image → 4 search buttons appear, each opens in a new tab
15. Strip tab: strip all → download JPEG, metadata reduced to zero; keep date/copyright options work
16. Resize to 480px → hamburger menu appears, nav drawer works, all tools visible
17. localStorage persistence: refresh → same tab active, explanation toggles same state
