# Paper Brain review

[Watch the local riffle, 10 seconds](paper-detail.mp4) · [Watch the whole opening, 16 seconds](paper-motion.mp4) · [View the traced folds](traced-edges.png)

Both recordings show the production site in Chrome. The first follows the pointer across the fan, the fold above it and the stem. The second includes the opening wave, the three bookmarks and a click into Visual attention. The recorder adds the pointer to the capture and samples the browser clock at 30 frames per second. Playback speed cannot establish frame rate on other devices.

## Design comparison

| Screen | Selected concept | Browser capture |
| --- | --- | --- |
| Opening, desktop | [Design E](../../discovery/concepts/name-only/E-Paper-brain-footnote.png) | [1586 × 992](home-desktop.png) |
| Opening, phone | [Close crop](../../discovery/concepts/name-only/E-Paper-brain-mobile.png) | [390 × 844](home-phone.png) |
| Visual attention, desktop | [Film strips](../../discovery/concepts/name-only/E-Paper-brain-visual-attention.png) | [1586 × 992](attention-desktop.png) |
| Visual attention, phone | [Three frames](../../discovery/concepts/name-only/E-Paper-brain-visual-attention-mobile.png) | [390 × 844](attention-phone.png) |

The first browser pass compared the opening and interior layouts against Design E. The second checked the moving paper at a fixed camera position. A final close-up inspected the shadows during a turn. Each review used a fresh browser render.

## Five changes after inspection

1. **Fold direction.** A uniform wave crossed the lower fan at the wrong angle. The sculpture now uses 1,387 traced edge segments with 31,298 measured points. Each segment has its own contact point and turn timing. The [trace](traced-edges.png) shows the main stack in white, the fan in orange and the stem in blue-green. A visible sheet can have several segments where folds obscure each other.
2. **Movement.** The old motion pulled too much paper at once. A single arrival wave settles, and the hand opens a small group of folds. The hinge stays seated. Smoothing the edge near the silhouette and preserving the darkest shadows removed streaks and pinholes. Compare the [resting fan](fan-rest.png) and [lifted edges](fan-turn.png).
3. **Hit detection.** Music moved the fan far enough for one touch to miss. Rendering and picking now share the page positions, including the camera angle. The illustrated bookmarks open on a short pause and keep their links reachable as the picture changes. The phone crop follows the same subject in both renderers.
4. **Reading and typography.** Adjusted the name, navigation spacing and phone line breaks against the selected layouts. The chapter controls now appear above the entry. On small screens there is room for both arrows and the current step.
5. **Access to content.** Repaired the shelf’s accessible names and reading-page contrast. Subject links, full course listings, book links and ordinary cross-references remain available without JavaScript. Reduced motion uses stills of the same sculpture.

## Checks

The December 17, 2026 review used Chrome 158.0.8127.108. The production build contains 12 content pages and a custom error page. I checked the canonical URLs and social images with a temporary origin, then rebuilt without one. The error page has a noindex directive and no canonical URL.

- `npm run check` checks the Astro and TypeScript sources. `npm test` builds the site and runs the Chrome interaction, paper and accessibility suites.
- [Browser interactions](../../tests/browser.mjs) cover keyboard access, touch, native scrolling, URLs, browser history, motion changes, WebGL context loss, idle rendering, data saving, filters, the three library views, the four trails, illustration controls, audio state and contact.
- [Paper checks](../../tests/edges.mjs) hold the camera still. They compare the image at rest with ten separate presses and check that the image returns to its starting state after each release. A pixel counts as changed when its grayscale value differs by six or more on a 0–255 scale. Boundary checks sample the adjacent stack within the gesture radius.
- In the 1586 × 992 fixed-camera test, the furthest changed pixel was 62–72 CSS pixels from the contact point across ten presses. No sampled pixel changed across either stack boundary. All ten releases restored the starting grayscale image exactly.
- [Edge measurements](../../tests/ridges.mjs) locate the two bright crests on either side of the touch. The gap widened from 16 to 31 capture pixels in the fan, 13 to 27 above it, 13 to 24 in the stem and 15 to 27 in the central fold. The captures use 1.5 device pixels per CSS pixel.
- [Chapter checks](../../tests/chapters.mjs) exercise the hover, click, Back and quick-pass behavior at screen coordinates.
- [Page checks](../../tests/audit.mjs) inspect 13 built pages and nine views with an active trail at 12 widths from 320 to 1920 px. They also check internal links, IDs, imagery and metadata. Automated axe checks run at 390 and 1440 px.
- `python -B tests/reading_history.py` checks synthetic data and privacy safeguards. Actual Amazon exports have yet to be supplied.

## Loading and limits

The desktop still is 206,082 bytes. The optional renderer, scene and motion scripts total 674,423 bytes before compression and 192,857 bytes when individually gzipped. The two textures and two geometry files add 493,164 bytes before compression. These are local artifact sizes. Actual transfer sizes and frame times depend on hosting and hardware. The browser checks observed no 3D fetches in reduced motion or data-saving mode and no continuing draw calls after the scene settled or left the screen.

The browser checks use installed Chrome with software WebGL and emulated touch. Native phone GPUs, Safari, Firefox, screen-reader use and the audible character of the sound example still need direct evaluation. There was no deployment test.

## Reproduce the captures

After a production build, use `node tests/record.mjs --detail` and `node tests/record.mjs` with FFmpeg on the path. For a still, use `node tests/screens.mjs home / 1586x992 390x844` against the local dev server. Set `THREE=1` and `SETTLE=4300` to wait for the arrival wave to finish. The capture tools write to `.impeccable/review/`. Only reviewed examples are copied here.
