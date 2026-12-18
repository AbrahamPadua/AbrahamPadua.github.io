# Paper Brain review

[Watch the local riffle, 10 seconds](paper-detail.mp4) · [Watch the whole opening, 22 seconds](paper-motion.mp4) · [Jump to the cat](paper-motion.mp4#t=15.5) · [Phone, 7 seconds](paper-phone.mp4) · [View the traced folds](traced-edges.png)

The recordings show the production build in Chrome. The close-up follows the pointer across the fan, the fold above it and the stem. The wider view crosses the margins and the fan, then opens and dismisses Music and Audiosweep. At 17 seconds the Visual attention bookmark opens. The cat’s leap unrolls into the upper strip. Once the paper turns white, the rest of the article fades in and the pointer drags the lower strip into alignment. The phone clip follows a touch from the subject name to the bookmark, then swipes the lower strip.

The recorder adds a pointer to the desktop captures for visibility. It advances Chrome’s clock in steps and samples the rendered page at 30 frames per second. The recordings show the intended timing. They cannot measure performance on a reader’s device.

## Design comparison

| Screen | Selected concept | Browser capture |
| --- | --- | --- |
| Opening, desktop | [Design E](../../discovery/concepts/name-only/E-Paper-brain-footnote.png) | [1586 × 992](home-desktop.png) |
| Opening, phone | [Close crop](../../discovery/concepts/name-only/E-Paper-brain-mobile.png) | [390 × 844](home-phone.png) |
| Visual attention, desktop | [Film strips](../../discovery/concepts/name-only/E-Paper-brain-visual-attention.png) | [1586 × 992](attention-desktop.png) |
| Visual attention, phone | [Three frames](../../discovery/concepts/name-only/E-Paper-brain-visual-attention-mobile.png) | [390 × 844](attention-phone.png) |

The first browser pass compared the opening and interior layouts against Design E. The second checked the moving paper at a fixed camera position. I then checked the curls, shadows and printed figures at a series of fixed times through each opening. After giving the sheets separate 3D geometry, the resting homepage matched the previous Chrome render pixel for pixel at both sizes above. On the phone, the upper strip starts at the third frame to keep the three poses on the bookmark in view.

## Five changes after inspection

1. **Fold direction.** A uniform wave crossed the lower fan at the wrong angle. The sculpture now uses 1,387 traced edge segments with 31,298 measured points. Each segment has its own contact point and turn timing. The [trace](traced-edges.png) shows the main stack in white, the fan in orange and the stem in blue-green. A visible sheet can have several segments where folds obscure each other.
2. **Movement.** The old motion pulled too much paper at once. A single arrival wave settles, and the hand opens a small group of folds. The hinge stays seated. Smoothing the edge near the silhouette and preserving the darkest shadows removed streaks and pinholes. Compare the [resting fan](fan-rest.png) and [lifted edges](fan-turn.png).
3. **Hit detection.** Music moved the fan far enough for one touch to miss. Rendering and picking now share the page positions, including the camera angle. The illustrated bookmarks open on a short pause and keep their links reachable as the picture changes. The phone crop follows the same subject in both renderers.
4. **Reading and typography.** Adjusted the name, navigation spacing and phone line breaks against the selected layouts. The chapter controls now appear above the entry. On small screens there is room for both arrows and the current step.
5. **Access to content.** Repaired the shelf’s accessible names and reading-page contrast. Subject links, full course listings, book links and ordinary cross-references remain available without JavaScript. Reduced motion uses stills of the same sculpture.

## Checks

The December 17, 2026 review used Chrome 158.0.8127.108. The production build contains 12 content pages and a custom error page. I checked the canonical URLs and social images with a temporary origin, then rebuilt without one. The error page has a noindex directive and no canonical URL.

- `npm run check` checks the Astro and TypeScript sources. `npm test` builds the site and runs the Chrome interaction, paper and accessibility suites.
- The 22 [browser interaction tests](../../tests/browser.mjs) cover keyboard access, touch, native scrolling, URLs, browser history, motion changes, WebGL context loss, idle rendering, data saving, filters, the three library views, the four trails, illustration controls, audio state and contact.
- [Geometry checks](../../tests/geometry.mjs) cover all three openings on desktop and phone. There are 126 main sheets, three illustrated bookmarks and eight loose leaves. Each of the 137 pieces has depth, its own vertices and a separate transform. The tests compare their gathered edges with the homepage and check that no triangle joins two sheets.
- [Paper checks](../../tests/edges.mjs) hold the camera still. They compare the image at rest with ten separate presses and check that the image returns to its starting state after each release. A pixel counts as changed when its grayscale value differs by six or more on a 0–255 scale. Boundary checks sample the adjacent stack within the gesture radius.
- In the 1586 × 992 fixed-camera test, the furthest changed pixel was 62–72 CSS pixels from the contact point across ten presses. No sampled pixel changed across either stack boundary. All ten releases restored the starting grayscale image exactly.
- [Edge measurements](../../tests/ridges.mjs) locate the two bright crests on either side of the touch. The gap widened from 16 to 31 capture pixels in the fan, 13 to 27 above it, 13 to 24 in the stem and 15 to 27 in the central fold. The captures use 1.5 device pixels per CSS pixel.
- [Audiosweep checks](../../tests/ink.mjs) read the same frame immediately before and after each local riffle. Across 113 draws and 1,478,673 orange samples, no pale paper crossed the bookmark.
- [Chapter checks](../../tests/chapters.mjs) measure the paper silhouette at 1440 × 900. Moving across the margins shifted its center by 29.4 CSS pixels. Moving between two unlinked folds shifted it by 2.2 pixels. In the production run, all 3,805 sampled orange points on the three expanded bookmarks hit the right link. The checks also exercise dismissal, deliberate selections, quick passes, clicks and Back.
- [Unfolding checks](../../tests/page-turn.mjs) read the live WebGL output at both ends of the color change. All four corners must be covered, every visible pose must contain ink, and the page must stay hidden until the paper has changed color. The tests compare the flattened cat poses against the upper strip in the finished page. Separate visits exercise delayed CSS, stalled geometry, interrupted motion, a real resize, a duplicate resize event, blocked storage, reduced motion and history navigation.
- The cat comparison samples every third CSS pixel across the upper strip, excluding the outer margin and the orange playhead. The largest mean absolute difference for any one pose was 1.23 at 1440 × 900, 1.68 at 820 × 1180 and 1.37 at 390 × 844, measured in the green channel on a 0–255 scale. The three layouts show eight, four and three poses respectively.
- [Page checks](../../tests/audit.mjs) inspect 13 built pages and nine views with an active trail at 12 widths from 320 to 1920 px. They also check internal links, IDs, imagery and metadata. Automated axe checks run at 390 and 1440 px.
- `python -B tests/reading_history.py` checks synthetic data and privacy safeguards. Actual Amazon exports have yet to be supplied.

## Loading and limits

The browser handles navigation through [cross-document view transitions](https://developer.chrome.com/docs/web-platform/view-transitions/cross-document). On `pageswap`, the homepage saves the camera position, selected crease, light and scroll state. The next document measures the printed figure in its actual layout and rebuilds the 3D scene with that pose. The browser holds the outgoing view until the renderer is ready. The surrounding leaves turn outwards and the chosen sheet opens over 1.12 seconds. Its color changes over 360 ms. The final 560 ms bring in the masthead, text and controls.

Input dismisses the effect immediately. If the browser lacks the required APIs, the visitor prefers reduced motion or the renderer misses a two-second setup deadline, the document opens normally.

The desktop still is 206,082 bytes. The optional renderer, scene and motion scripts total 679,912 bytes before compression and 195,347 bytes when individually gzipped. The additional unfolding module is 11,759 bytes, or 5,359 gzipped. The two textures and two geometry files add 493,164 bytes before compression. These are local artifact sizes. Actual transfer sizes and frame times depend on hosting and hardware. The browser checks observed no 3D fetches in reduced motion or data-saving mode and no continuing draw calls after the scene settled or left the screen.

The browser checks use installed Chrome with software WebGL and emulated touch. Native phone GPUs, Safari, Firefox, screen-reader use and the audible character of the sound example still need direct evaluation. There was no deployment test.

## Reproduce the captures

After a production build, run `node tests/record.mjs` with FFmpeg on the path. Add `--detail` for the close-up or `--phone` for the touch version. For a still, use `node tests/screens.mjs home / 1586x992 390x844` against the local dev server. Set `TEST_URL` to the address Astro prints. Set `THREE=1` and `SETTLE=4450` to wait for the arrival wave to finish. The capture tools write to `.impeccable/review/`. Only reviewed examples are copied here.
