# Paper Brain review

[Watch the entrance on desktop](paper-assembly.mp4) · [Watch the entrance on a phone](paper-assembly-phone.mp4) · [Return from Visual Attention](paper-return.mp4)

The four-second entrance clips start on black. The orange tip crosses the top edge first. Loose sheets sweep in from the left, right and above. The stem arrives from the left and the lower fan from the right. The camera lands in the normal desktop or phone layout. Pressing a key, tapping or scrolling finishes the motion immediately.

The return clip follows the upper cat strip from the article back to the Visual Attention bookmark. The words and lower strip fade first. The page turns orange behind the print, curls inward and takes its place in the brain before the homepage lettering appears.

### Earlier interaction studies

[Local riffle, 10 seconds](paper-detail.mp4) · [Hover and open, 22 seconds](paper-motion.mp4) · [Jump to the cat](paper-motion.mp4#t=15.5) · [Touch, 7 seconds](paper-phone.mp4) · [Traced folds](traced-edges.png)

These clips predate the new entrance and show the interactions after arrival in Chrome. The close-up follows the pointer across the fan, the fold above it and the stem. The wider view crosses the margins and the fan, then opens and dismisses Music and Audiosweep. At 17 seconds the Visual attention bookmark opens. The cat’s leap unrolls into the upper strip. Once the paper turns white, the rest of the article fades in and the pointer drags the lower strip into alignment. The phone clip follows a touch from the subject name to the bookmark, then swipes the lower strip.

The interaction studies include a pointer on desktop. The recorder uses Chrome with software WebGL. It advances Chrome’s clock in steps and samples the rendered page at 30 frames per second. The recordings show the intended timing. They cannot measure performance on a reader’s device.

## Design comparison

| Screen | Selected concept | Browser capture |
| --- | --- | --- |
| Opening, desktop | [Design E](../../discovery/concepts/name-only/E-Paper-brain-footnote.png) | [1586 × 992](home-desktop.png) |
| Opening, phone | [Close crop](../../discovery/concepts/name-only/E-Paper-brain-mobile.png) | [390 × 844](home-phone.png) |
| Visual attention, desktop | [Film strips](../../discovery/concepts/name-only/E-Paper-brain-visual-attention.png) | [1586 × 992](attention-desktop.png) |
| Visual attention, phone | [Three frames](../../discovery/concepts/name-only/E-Paper-brain-visual-attention-mobile.png) | [390 × 844](attention-phone.png) |

The first browser pass compared the opening and interior layouts against Design E. The second checked the moving paper at a fixed camera position. I then checked the curls, shadows and printed figures at a series of fixed times through each opening. For the entrance I compared the moving tip immediately before and after WebGL took over and the gathered sculpture to a direct visit to Audiosweep on the homepage. The screenshot tests check the hue of the orange ink and the warmth of the stock at comparable brightness. On the phone, the upper strip starts at the third frame to keep the three poses on the bookmark in view.

## Five changes after inspection

1. **Fold direction.** A uniform wave crossed the lower fan at the wrong angle. The sculpture now uses 1,387 traced edge segments with 31,298 measured points. Each segment has its own contact point and turn timing. The [trace](traced-edges.png) shows the main stack in white, the fan in orange and the stem in blue-green. A visible sheet can have several segments where folds obscure each other.
2. **Movement.** The first entrance prototype used even strips. The new cuts follow the valleys in the original plate. Once the sheets settle, a touch opens a small group of folds. The hinge stays seated. Smoothing the edge near the silhouette and preserving the darkest shadows removed streaks and pinholes. Compare the [resting fan](fan-rest.png) and [lifted edges](fan-turn.png).
3. **Hit detection.** Music moved the fan far enough for one touch to miss. Rendering and picking now share the page positions, including the camera angle. The illustrated bookmarks open on a short pause and keep their links reachable as the picture changes. The phone crop follows the same subject in both renderers.
4. **Reading and typography.** Adjusted the name, navigation spacing and phone line breaks against the selected layouts. The chapter controls now appear above the entry. On small screens there is room for both arrows and the current step.
5. **Access to content.** Repaired the shelf’s accessible names and reading-page contrast. Subject links, full course listings, book links and ordinary cross-references remain available without JavaScript. Reduced motion uses stills of the same sculpture.

## Checks

The December 19, 2026 review used Chrome 158.0.8127.108. The production build contains 12 content pages and a custom error page. A separate check on December 17 covered canonical URLs and social images with a temporary origin. The current build omits an origin. The error page has a noindex directive and no canonical URL.

- `npm run check` checks the Astro and TypeScript sources. `npm test` builds the site and runs the Chrome interaction, paper and accessibility suites.
- The 32 [browser interaction tests](../../tests/browser.mjs) cover keyboard access, touch, native scrolling, URLs, browser history, motion changes, WebGL context loss, idle rendering, data saving, filters, the three library views, the four trails, illustration controls, audio state and contact.
- Desktop and phone captures start with a black frame. In both recordings the orange tip enters on frame two at 30 fps. In the SwiftShader check at 420 ms the mean grayscale change as the moving tip passed to WebGL was 0.010 on desktop and 0.017 on phone (0–255 scale). The settled brain matched a direct visit to the same bookmark to three decimal places in both crops. Each comparison resizes the image to 180 px wide.
- [Geometry checks](../../tests/geometry.mjs) sample 121 poses on each mesh. The entrance separates 126 main folds, 27 stem leaves, 28 blades in the lower fan, three bookmarks and eight flyleaves. The tests check that each of the 192 pieces has a connected surface, travels independently and returns to its resting position. The first measured positions cover the left, top and right. All 192 start at or above the height of their binding pivot. The tests also check coverage in each original binding cell. The largest absolute error in normalized cell area was below 0.000005.
- The return tests read the live shader on all three subjects. They check the original illustration bounds, the mobile crop, the orange and white phases, the return of the neighboring sheets and the final closed position. Additional checks cover the homepage name link, Back, Escape and reduced motion. A forced SwiftShader pass exposed orange flecks in the returning film. The fragment shader now recovers the integer sheet ID before applying the ink. The return test samples the strip for gaps with both renderers.
- The three transitions into articles retain the 137-piece binding, with the stem and fan moving with the adjacent main sheets. Tests check depth, separate transforms and the positions of the gathered edges on desktop and phone.
- [Paper checks](../../tests/edges.mjs) hold the camera still. They compare the image at rest with ten separate presses and check that the image returns to its starting state after each release. A pixel counts as changed when its grayscale value differs by six or more on a 0–255 scale. Boundary checks sample the adjacent stack within the gesture radius.
- In the 1586 × 992 fixed-camera test, the furthest changed pixel was 62–72 CSS pixels from the contact point across ten presses. No sampled pixel changed across either stack boundary. All ten releases restored the starting grayscale image exactly.
- [Edge measurements](../../tests/ridges.mjs) locate the two bright crests on either side of the touch. The gap widened from 16 to 31 capture pixels in the fan, 13 to 27 above it, 13 to 24 in the stem and 15 to 27 in the central fold. The captures use 1.5 device pixels per CSS pixel.
- [Audiosweep checks](../../tests/ink.mjs) read the same frame immediately before and after each local riffle. Across 33 draws and 607,279 orange samples, no pale paper crossed the bookmark.
- [Chapter checks](../../tests/chapters.mjs) measure the paper silhouette at 1440 × 900. The local riffle shader starts compiling during idle time. These checks measure the silhouette after the last draw. Moving across the margins shifted its center by 29.4 CSS pixels. Moving between two unlinked folds shifted it by 2.2 pixels. In the software-rendered run all 3,848 sampled orange points hit the right link (1,242 on Audiosweep, 1,086 on Music and 1,520 on Visual attention). The test samples every pixel at the narrow end of the cat bookmark. The checks also exercise dismissal, deliberate selections, quick passes, clicks and Back.
- [Unfolding checks](../../tests/page-turn.mjs) read the live WebGL output at both ends of the color change. All four corners must be covered, every visible pose must contain ink, and the page must stay hidden until the paper has changed color. The tests compare the flattened cat poses against the upper strip in the finished page. Separate visits exercise delayed CSS, stalled geometry, interrupted motion, a real resize, a duplicate resize event, blocked storage, reduced motion and history navigation.
- The cat comparison samples every third CSS pixel across the upper strip, excluding the outer margin and the orange playhead. The largest mean absolute difference for any one pose was 1.22 at 1440 × 900, 1.61 at 820 × 1180 and 1.56 at 390 × 844, measured in the green channel on a 0–255 scale. The three layouts show eight, four and three poses respectively.
- [Page checks](../../tests/audit.mjs) inspect 13 built pages and nine views with an active trail at 12 widths from 320 to 1920 px. They also check internal links, IDs, imagery and metadata. Automated axe checks run at 390 and 1440 px.
- `python -B tests/reading_history.py` checks synthetic data and privacy safeguards. Actual Amazon exports have yet to be supplied.

## Loading and limits

The browser handles navigation through [cross-document view transitions](https://developer.chrome.com/docs/web-platform/view-transitions/cross-document). On `pageswap`, the homepage saves the camera position, selected crease, light and scroll state. The next document measures the printed figure in its actual layout and rebuilds the 3D scene with that pose. The browser holds the outgoing view until the renderer is ready. The surrounding leaves turn outwards and the chosen sheet opens over 1.12 seconds. Its color changes over 360 ms. The final 560 ms bring in the masthead, text and controls.

On return, the article supplies the print bounds and the number of visible film frames. The article recedes over 240 ms. The sheet takes 260 ms to recover its orange color, then folds back over 960 ms. The homepage text fades in over 380 ms. Returns to a saved reading position or from an entry without visible artwork use a short native dissolve.

Input dismisses the effect immediately. The homepage gives the initial script and the paper asset requests separate 1.65-second deadlines. Creating the GPU context is outside those download timers. Opening an article has a two-second setup budget and returning home has 1.8 seconds. Visitors who prefer reduced motion or lack the required APIs can navigate normally.

The desktop still is 206,082 bytes. The optional renderer, scene and motion scripts total 696,018 bytes before compression and 202,460 bytes when individually gzipped. The additional unfolding module is 11,914 bytes, or 5,383 gzipped.

The two textures and three measurement files add 616,362 bytes before compression. Each interactive homepage visit uses the same 123,198-byte fold measurements so the 192 cuts line up on fresh visits, direct links and returns. The leading tip is a 5,652-byte WebP crop of the WebGL leaf, inlined in the homepage stylesheet. These are local file sizes. Actual transfer sizes and frame times depend on hosting and hardware. The browser checks observed no 3D fetches in reduced motion or data-saving mode and no continuing draw calls after the scene settled or left the screen.

In a normal-clock Chrome run, both cold load and reload played the full flight. The median interval between submitted WebGL draws was 33 ms for the incoming sheets and 17 ms for the return. The first tip moves on the compositor before those draws. The homepage defers initialization of its interactive renderer while the temporary return renderer is active. These timings describe one local run.

The browser checks use installed Chrome with WebGL and emulated touch. The final checks used SwiftShader after the default Chrome process stalled. The interaction suite passed 31 of 32 checks together. The tablet check and the separate Audiosweep ink check passed on rerun after switching to a controlled animation clock for framebuffer sampling. Native phone GPUs, Safari, Firefox, screen-reader use and the audible character of the sound example still need direct evaluation. There was no deployment test.

## Reproduce the captures

After a production build, run `node tests/record.mjs --arrival` with FFmpeg on the path. Add `--phone` to record the portrait entrance. Run `node tests/record.mjs --return` for the journey back. Set `SOFTWARE_GL=1` to force SwiftShader when recording or running the browser interaction tests. The recordings sample Chrome at 30 frames per second with a controlled clock. The entrance clips allow 200 ms of tip travel before handoff. Actual startup time depends on the device. Omit `--arrival` to start on the gathered brain and record the interactions. Use `--detail` for the close-up. For a still, use `node tests/screens.mjs home / 1586x992 390x844` against the local dev server. Set `TEST_URL` to the address Astro prints. Set `THREE=1` to wait for the assembly to finish. The capture tools write to `.impeccable/review/`. Only reviewed examples are copied here.
