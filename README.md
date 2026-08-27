# Forensics Toolset

A privacy-first visual verification resource for Globe and Mail editorial staff. Use it when evaluating images from external sources — wire services, freelancers, social media, or reader tips — before publication.

**Every analysis runs entirely in your browser. No image, file, or metadata is ever uploaded to any server.**

---

## Tools

| Tab | What it does |
|-----|-------------|
| **Metadata** | Extracts EXIF, IPTC, and XMP metadata; flags AI generation signatures, editing software, GPS anomalies, and timestamp inconsistencies |
| **ELA** | Error Level Analysis — re-encodes the image and maps compression differences to surface edited or composited regions |
| **Clone Detection** | Detects copy-move forgery by finding similar image blocks at different positions |
| **Noise** | Noise residual analyzer — identifies uneven compression patterns using a median filter |
| **Shadows** | Interactive light vector plotter for checking perspective and shadow consistency |
| **AI Watermarks** | Checks for AI provenance signals and watermarking indicators |
| **Strip** | Strips metadata from an image before sharing, with options to keep date or copyright fields |
| **Verify Elsewhere ↗** | Links out to AI providers' own verification tools (SynthID, Content Credentials, and others) |
| **Weather History ↗** | Links out to historical weather data for cross-referencing image conditions |
| **SunCalc ↗** | Links out to SunCalc for verifying sun position, shadow angles, and time of day |

---

## Privacy

All processing uses browser-native APIs: Canvas, Web Crypto, File System Access, and Web Workers. Nothing leaves your machine. This design is intentional — it allows the tool to be used safely with sensitive or unpublished images in line with the Globe's AI and data policies.

---

## Usage

No installation or build step required. Open `index.html` directly in a browser, or serve locally:

```
npx serve .
```

Drop or browse an image to begin. The Home panel includes a 30-second gut check and a 5-minute verification process to guide analysis.

---

## Feedback

Have a suggestion to improve or add to this tool? Email [newsroomai@globeandmail.com](mailto:newsroomai@globeandmail.com).

---

## Tech stack

Vanilla ES modules, no bundler, no framework. Two dependencies are loaded at runtime from the jsDelivr CDN — a network request is made when the page first loads, but no image data is ever sent externally:

- [ExifReader](https://github.com/mattiasw/ExifReader) — metadata extraction
- [piexifjs](https://github.com/hMatoba/piexifjs) — metadata injection for the Strip tool

All image processing uses browser-native APIs (Canvas, Web Crypto, Web Workers) and runs entirely locally.

---

## Disclaimer

This tool is intended to assist forensic analysis, not replace it. No automated tool can substitute for editorial judgement and verification through human sources. Findings should always be reviewed by the journalist and editor responsible for the story.
