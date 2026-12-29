# Abraham Padua · Paper Brain

[Compare the grooves](grooves.png) · [Inspect the paper](finish.png) · [Pull three sheets out](paper-pull.mp4) · [Open Visual attention](paper-attention.mp4) · [Fold the strip back in](paper-return.mp4) · [Edit the model in Blender](../../assets/sculpture/Paper-Brain.blend)

Drag the edge of a white sheet, hold it by one corner, then change direction. The far edge lags behind. Release it to see the sheet return to its fold. On a touch screen, start horizontally. With a keyboard, tab to **Pull a sheet**, press Space, choose a nearby sheet with an arrow key and press Escape to put it back.

Click an orange bookmark to follow it to its page. Hovering opens a preview. Leaving the area restores the selected entry. In Visual attention, three printed poses expand to fill the first strip of eight on desktop before the paper turns white and the rest of the article appears.

## Motion in Chrome

| Interaction | Capture |
| --- | --- |
| First visit | [Desktop](paper-assembly.mp4) · [Portrait phone](paper-assembly-phone.mp4) |
| Individual leaves | [Drag and release](paper-pull.mp4) · [Local riffle at detail scale](paper-detail.mp4) |
| Printed sheets | [Audiosweep](paper-audiosweep.mp4) · [Music](paper-music.mp4) · [Visual attention](paper-attention.mp4) |
| Browsing | [Move between bookmarks and align the cat](paper-motion.mp4) · [Touch and swipe](paper-phone.mp4) |
| Return home | [Visual attention](paper-return.mp4) |

The [capture script](../../tests/record.mjs) runs the production build in installed Google Chrome. It steps the browser clock to sample 30 frames per second and draws a small pointer for the desktop recordings. The desktop arrival, drag, Audiosweep and Music recordings use SwiftShader after timeouts on the default path. The close-up and touch recordings also use SwiftShader. These clips show the intended timing. They cannot measure a visitor’s frame rate.

## Visual checks

| Screen | Approved study | Chrome |
| --- | --- | --- |
| Opening | [Design E](../../discovery/concepts/name-only/E-Paper-brain-footnote.png), before the name filled the width | [1586 × 992](home-desktop.png) |
| Opening on a phone | [Close crop](../../discovery/concepts/name-only/E-Paper-brain-mobile.png), before the name filled the width | [390 × 844](home-phone.png) |
| Open bookmark | [Contact strip](../../discovery/concepts/name-only/E-Paper-brain-open.png) | [Three poses](attention-bookmark.png) |
| Visual attention | [Two strips](../../discovery/concepts/name-only/E-Paper-brain-visual-attention.png) | [1586 × 992](attention-desktop.png) |
| Visual attention on a phone | [Mobile study](../../discovery/concepts/name-only/E-Paper-brain-visual-attention-mobile.png) | [390 × 844](attention-phone.png) |

The Blender renders show the [front](blender-front.png) and [three-quarter view](blender-side.png) under studio lights. Open the [model guide](../../assets/sculpture/README.md) for sheet numbers, shape keys and export instructions. Chrome uses the exported contours, its own lighting and the printed illustrations.

## The main groove

The [three views](grooves.png) put the original picture, the earlier interactive model and the revised sculpture under the same camera. Follow the bright ridge from the bottom of the orange leaf diagonally up and right. In the earlier model, long stripes cut across that line. The new ridge rolls in front of the darker bank behind it, with shorter folds branching above and below. The upper and lower halves of the small fan now meet along a V.

The [browser test](../../tests/browser.mjs) also checks whether the grooves still line up. It compares the green channel after blurring at two scales, equivalent to 9 and 40 pixels in the original. Subtracting those views suppresses individual cut edges and the broad lighting gradient. The cosine similarity over the central area was 0.874 in Chrome, above the test threshold of 0.70. This is a regression check on the arrangement of light and shadow. It does not measure anatomical accuracy. The top of the printed sheet and the sweep of the fan still differ from the illustration.

## Five changes after inspection

1. **Depth.** Blender now holds 192 separate numbered meshes. The WebGL renderer builds 192 indexed surfaces and batches them while bound. The depth test identifies the actual leaf and point under the pointer. Dragging removes that one object from the batch.
2. **Edges.** The lower fan initially looked like parallel slats. The 28 sheets now gather along a recessed crease. Compare the [resting fan](fan-rest.png) and [opened cut](fan-turn.png). Only the sheets around the contact separate.
3. **Paper.** Pale faces lost their grain under direct light, and the close crop looked too dark. A broader highlight, warm reflected light between sheets and fibre detail anchored to the surface keep the stock consistent through a turn. The [earlier picture](../../assets/plates/brain.webp) is a test reference outside the public site.
4. **Bookmarks.** Neighboring sheets could cross the foot of the orange Audiosweep page. The cut now follows the depth of the binding through the tip. The printed strip and bookmark share material coordinates as the sheet bends.
5. **Timing.** The first frame is black. The moving tip uses a small crop of the orange sheet while WebGL starts. The full sculpture assembles from the sides and above. Entering an article and returning both use the bookmark’s position and print, with the typography held back until the paper settles.

## Light on the cut edge

[Compare the picture with a fresh Chrome render at the same size](finish.png). Look for a broad band of light as a page bends and the thin highlight on its cut edge. In the lower pair, one source pixel occupies one image pixel.

The [browser test](../../tests/browser.mjs) samples matching crops of the picture and the live sculpture, excluding the black background and orange ink. The numbers are the 10th, 50th and 95th percentiles of the green channel on a 0–255 scale. They describe the distribution of light on the paper. The contours and folds differ from the photograph.

| Crop | Earlier picture | Chrome with software WebGL |
| --- | --- | --- |
| Desktop | 42 / 122 / 220 | 41 / 124 / 220 |
| Phone | 45 / 140 / 224 | 39 / 136 / 224 |

The phone crop has slightly darker midtones. At full size, the earlier picture measures 42 / 123 / 221 and the new WebGL render measures 38 / 127 / 226 on this machine. The bright areas retain fine texture in both views. The test also checks the color of the loose pages against the bound stack during flight. When WebGL starts on time, the sculpture draws entirely from its 3D surfaces. For reduced motion, data saving or a missing renderer, a still taken from the same model keeps all three links available.

## Where the paper moves

- [Geometry](../../tests/geometry.mjs) checks each sheet’s grip, front and back, pose and identity on desktop and phone. The model has 126 sheets in the main stack, 27 in the stem, 28 in the lower fan, three illustrated inserts and eight flyleaves. The browser reconstructs them from 379,784 bytes of contours and lighting data.
- [Pulling](../../tests/pull.mjs) tests eight desktop grips, including adjacent white cuts and all three printed sheets, plus a horizontal touch drag. The checks track the pin on the sheet during bending, a stationary hold, keyboard selection, cancellation and the spring on release. A stationary finger opens a fold without adding sideways velocity.
- [Presses](../../tests/edges.mjs) at ten locations keep the camera still. The farthest changed pixel was 69–84 CSS pixels from the contact using a six-level grayscale threshold. No changes crossed the sampled stack boundaries. Each release restored the initial grayscale image exactly.
- [Ridge checks](../../tests/ridges.mjs) locate the two actual edges on either side of the finger. The gaps widened from 27 to 45 pixels in the fan, 15 to 26 just above it, 14 to 26 on the stem and 15 to 28 across a central fold. The captures use 1.5 device pixels per CSS pixel.
- [Ink checks](../../tests/ink.mjs) read each frame twice, once with the local bend disabled and once with it enabled. The corners tucked under the orange hook stay seated during a local turn. Direct pulls still work. There was no increase in the blue channel at any of the 6,116,204 sampled orange pixels across 286 software-rendered draws. The default Chrome graphics path also passed with 1,093,010 samples in 50 draws. A white sheet moving over the ink would raise this channel.
- [Bookmark checks](../../tests/chapters.mjs) test pointer travel, dismissal, short passes, all three click targets and Back. The center of the sculpture traveled 33.6 CSS pixels between the left and right margins and 2.2 pixels between two ordinary folds. All 3,594 sampled points hit their intended link.
- [Print checks](../../tests/page-turn.mjs) compare each pose in the unrolled strip with the subsequent live article. The largest mean absolute difference across individual poses was 1.21 out of 255 for the eight desktop frames, 1.62 for the four tablet frames and 1.53 for the three phone frames. This samples every third CSS pixel in the green channel, excluding the playhead and outer edge.

## Opening a bookmark

A cross-document transition carries the current camera, light, fold and print to the new document. The article measures its actual illustration and reconstructs the selected sheet at the saved pose. The print unwinds on that surface for 1.48 seconds. The paper changes from orange to warm white over 360 ms. The lettering and controls fade in over the next 560 ms.

Returning from the article reverses the sequence. If the figure has scrolled out of view, a short dissolve preserves the reading position. A key, press or scroll dismisses the motion. Slow loads, disabled scripts and browsers without the transition APIs retain normal links.

On slow hardware the animated canvas can temporarily lose resolution while it moves. Both endpoints keep the original resolution. One [regression check](../../tests/browser.mjs) advances the browser clock in 680 ms jumps to verify that the white fade remains visible and the article still opens.

## Timing and limits

The first frame is black. The moving tip is a 172 × 410 px cutout of the orange sheet, 10,530 bytes with its transparency. It crosses the top on the compositor while the browser prepares WebGL. The [opening](../../src/scripts/sculpture/scene.ts) now waits for the graphics driver to finish the first hidden frame. The tip’s current position determines where the sheet starts. After 1.5 seconds of waiting, the type and links appear and the name fills in with the files. If 15 seconds pass in a visible tab without a file arriving or the renderer advancing, the visitor sees the rendered still. When the driver recovers, the interactive sculpture replaces the still without replaying the entrance.

A [real-time measurement](../../tests/timing.mjs) in installed Chrome recorded a 3.33 s repeat desktop entrance with 198 submitted draws, a median interval of 16.7 ms and a longest interval of 33.3 ms. The simulated 390 × 844 phone also took 3.33 s, with one 218.6 ms gap. A cold first visit waits longer for the graphics driver, then plays the full flight. Timings vary with the driver and machine load. The clips use a controlled clock.

The browser tests check the empty frame, tip handoff, stationary state, offscreen pause, context loss, input during assembly, reduced motion, data saving, no WebGL, disabled scripting, navigation, keyboard operation and touch. At the end of the flight, the sampled grayscale difference from a direct visit was 0.000 on desktop and phone.

## Verification

- Astro reported zero errors, warnings or hints in 46 files. The production build generated 13 pages.
- Chrome 158.0.8127.108 ran through Playwright. The full run used SwiftShader for reproducibility. All 36 browser tests passed, followed by the geometry, interaction and page audits. The default Chrome graphics path also ran the timing, bookmark clearance and visual checks. A separate first-draw test forced the driver to remain busy through the fallback deadline.
- The [site audit](../../tests/audit.mjs) covered 13 routes, nine trail variants, 12 widths from 320 to 1920 px and 57 internal links. Automated axe checks ran at 390 and 1440 px. The audit reported zero issues.
- Blender 5.3.1 reopened the saved file. Exporting the contours again reproduced the same web data. The browser never needs the studio file.
- Three reading-history tests used synthetic records. Actual Audible and Kindle exports are still pending.
- Phone and tablet tests used emulation. Physical phones, Safari, Firefox, assistive technology and a production host remain unverified.

## Reproduce

From the project root, use Node 22.12 or later, Google Chrome and FFmpeg. The tests start a temporary server. Set the environment variable `SOFTWARE_GL=1` to test with SwiftShader. Leave it unset for the normal graphics path. To create a three-column comparison, pass a previous full-size 1586 × 992 WebGL PNG as an argument to `node tests/compare-paper.mjs`. The recordings go to the ignored `.impeccable/review/` directory. Keep the reviewed files under `docs/review/` outside the published build.

```sh
npm run check
npm test
node tests/compare-paper.mjs
node tests/timing.mjs
python -B tests/reading_history.py
node tests/record.mjs --arrival
node tests/record.mjs --arrival --phone
node tests/record.mjs --pull
node tests/record.mjs --bookmark=audiosweep
node tests/record.mjs --bookmark=music
node tests/record.mjs --bookmark=attention
node tests/record.mjs --return
node tests/record.mjs --detail
node tests/record.mjs --phone
node tests/record.mjs
```

[Traced edges](traced-edges.png) documents the original picture study. The mesh uses the [Blender profiles](../../assets/sculpture/relief.bin).
