# Abraham Padua

A personal archive about the brain, perception and consciousness. The paper brain unfolds at one of three illustrated bookmarks. Audiosweep, Music and Visual attention lead to individual entries. Four short reading paths connect the work to courses and research.

[Design E](discovery/README.md) · [Design system](DESIGN.md) · [Browser review](docs/review/README.md) · [Reading history](docs/reading.md)

## Run locally

Use Node.js 22.12 or newer and npm. The project uses Astro and TypeScript with locally hosted fonts. The sculpture loads Three.js and GSAP on demand.

```sh
npm ci
npm run dev
```

Open the local address Astro prints. The default is [localhost on port 4321](http://localhost:4321/).

## Edit the archive

| What changes | File |
| --- | --- |
| Name, role, affiliation, links, footnote and three subject destinations | [profile.ts](src/content/profile.ts) |
| Date and contents of Currently | [current.ts](src/content/current.ts) |
| Course dates, providers, status, featured selection and links | [courses.ts](src/content/courses.ts) |
| Books, edition jackets, personal notes and reading events | [books.ts](src/content/books.ts) |
| Article text, project credits, dates and “See also” links | [entries.ts](src/content/entries.ts) |
| Order of each “Follow a thought” path | [trails.ts](src/content/trails.ts) |
| Research appointments, interests and toolbox | [experience.ts](src/content/experience.ts) |

Keep existing slugs stable. Each related entry is an explicit choice. Add the return link to the second entry if the connection should work both ways. Selected project order lives in [Works.astro](src/components/Works.astro). Changes to research text and credentials should come from Abraham’s materials.

The [reading guide](docs/reading.md) explains how to review private Audible and Kindle activity locally. Add reviewed dates and editions to the book index. Never copy raw exports into the site.

## Verify and build

```sh
npm run check
npm test
npm run preview
```

The tests build the static site, start a temporary server and use Playwright with installed Google Chrome. Set `BROWSER_CHANNEL` to select another installed Chromium channel. The graphics tests require WebGL 2 and enable software rendering for the test process. Reports and test frames go into the ignored `.impeccable/review/` folder.

Run `npm run build` for the static files alone. Set `SITE_URL` to the actual site origin before a public build to include canonical URLs and the social preview image. Publish only `dist/` at the domain root. Review the [CV](public/abraham-padua-cv.pdf), public links, submission statuses and current term before publishing. The design studies and review films stay outside the build.

## Paper artwork

The opening works from a still image with ordinary links. When motion is enabled, [opening.ts](src/scripts/opening.ts) checks visibility, data saving and WebGL support. [scene.ts](src/scripts/sculpture/scene.ts) handles the camera, scroll and page turns. [spread.ts](src/scripts/sculpture/spread.ts) places the folds for both rendering and picking. [leaf-motion.ts](src/scripts/sculpture/leaf-motion.ts) handles the local turn.

The homepage sends the live camera, open crease and light to the next document for an illustrated bookmark visit. [geometry.ts](src/scripts/sculpture/geometry.ts) builds the 126 main sheets, three bookmarks and eight flyleaves. Each gets an independent transform in [pieces.ts](src/scripts/sculpture/pieces.ts). [receive-paper.ts](src/scripts/receive-paper.ts) measures the illustration in its actual layout. [unfold.ts](src/scripts/sculpture/unfold.ts) uses GSAP to drive the curved surface in [unfold.vert](src/scripts/sculpture/unfold.vert). The upper film uses the same cat atlas in WebGL and CSS. Keep the first visible frame and cell width in [alignment.css](src/styles/alignment.css) in sync with the eight-pose sprite sheet.

On a fresh homepage visit, [folds.ts](src/scripts/sculpture/folds.ts) splits the binding along valleys measured in the original paper plate. The 126 main folds, 27 stem leaves, 28 fan blades, three bookmarks and eight flyleaves give the shot 192 moving pieces. The front of each piece keeps the texture coordinates and depth of the original surface. Each exposed side tapers toward its own tips.

The first frame is black. The browser moves a small crop of the orange leaf in from above while loading the renderer. [Arrival timing](src/scripts/sculpture/arrival.ts) measures its position on the paint that hands the motion to WebGL. The 3D flight lasts 3.32 seconds. All sheets enter through the top, left or right edge. [Assembly](src/scripts/sculpture/assembly.ts) supplies each piece with its own pivot, wind direction and landing time. The [vertex shader](src/scripts/sculpture/assembly.vert) bends free edges in flight. Hidden backs leave the draw list as the sheets land. The same trimmed faces remain in the scene during hover and scroll. The 1,387 traced edge segments in `edges.bin` guide the local riffle. Several segments can belong to one sheet.

A fresh visit or reload plays the entrance. Back, links within the site, fragment and subject URLs, data saving and reduced motion skip it. Press, tap, scroll or use the keyboard to finish immediately.

An illustrated bookmark opens into the article. For a link home or browser Back, the outgoing article saves the visible print bounds and film crop. The incoming page uses a cross-document view transition to fade the article around that print. The same surface rolls back into the selected stack, then the homepage text appears. Session data expires after five seconds and applies only to the exact destination. The browser owns navigation, focus and scroll restoration. Input cancels either direction and releases the temporary canvas. Unavailable storage or WebGL, reduced motion and data saving leave the document usable.

The source plates and generated web assets are versioned. A normal build needs no image generation. If the paper plate changes, recalibrate the binding, boundaries and links, then rebuild the relief and traces.

```sh
node scripts/prepare-art.mjs
node scripts/measure-paper.mjs
node --experimental-strip-types scripts/measure-folds.mjs
node scripts/trace-leaves.mjs --inspect
```

After changing the resting material or page geometry, run `node scripts/render-stills.mjs` with `TEST_URL` set to the dev server address Astro prints. It captures all three subjects for the fallback images. If the orange leaf or its starting pose changes, run `npm run build` and `node scripts/render-tip.mjs` to update the small leading crop from the actual shader. Rebuild and rerun the browser tests afterward.
