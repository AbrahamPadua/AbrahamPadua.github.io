# Abraham Padua

[abrahampadua.me](https://abrahampadua.me/)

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
| Name, role, affiliation, links and three subject destinations | [profile.ts](src/content/profile.ts) |
| Letters of the large name on the homepage | [Wordmark.astro](src/components/Wordmark.astro) |
| Date and contents of Currently | [current.ts](src/content/current.ts) |
| Course dates, providers, status, featured selection and links | [courses.ts](src/content/courses.ts) |
| Books, the years they were finished, editions and personal notes | [books.ts](src/content/books.ts) |
| Article text, project credits, dates and “See also” links | [entries.ts](src/content/entries.ts) |
| Order of each “Follow a thought” path | [trails.ts](src/content/trails.ts) |
| Research appointments, interests and toolbox | [experience.ts](src/content/experience.ts) |

Keep existing slugs stable. Each related entry is an explicit choice. Add the return link to the second entry if the connection should work both ways. Selected project order lives in [Works.astro](src/components/Works.astro). Changes to research text and credentials should come from Abraham’s materials.

After adding a book, run `npm run covers`. It looks for the jacket of each new book at the publisher and Open Library, saves it to `public/covers`, and packs all of them for the bookcase. Look at the edition it chose. To use another, replace that file and run it again. A book without a jacket gets a plain paper wrapper. When the books by the lamp change, run `npm run library` instead. It does the same, then builds the site and photographs the nightstand again.

The [reading guide](docs/reading.md) explains how to review private Audible and Kindle activity locally. Add reviewed dates and editions to the book index. Never copy raw exports into the site.

## Verify and build

```sh
npm run check
npm test
npm run preview
```

The tests build the static site, start a temporary server and use Playwright with installed Google Chrome. Set `BROWSER_CHANNEL` to select another installed Chromium channel. The motion tests use WebGL 2. Set `SOFTWARE_GL=1` to force software rendering for that test process. Reports and test frames go into the ignored `.impeccable/review/` folder.

Run `npm run build` for the static files alone. Set `SITE_URL` to the site origin to include canonical URLs and the social preview image. The paths assume the site sits at the root of its domain.

Printed pages and PDFs show dark text on white, without the 3D scenes, menus and buttons ([print.css](src/styles/print.css)).

## Keep it fast

- After changing `assets/sculpture/relief.bin`, run `node --experimental-strip-types scripts/relief.mjs`. It writes the file for each device to `public/art`. The other sculpture scripts do this themselves.
- Newsreader is cut to weights from 360 to 480 and sizes from 10 px, and Instrument Sans to widths from 90%. To use anything outside that, change the ranges in [fonts.py](scripts/fonts.py) and run it.
- Styles are written into each page, and [preload.mjs](scripts/preload.mjs) lists every module a page starts with. It also gives the homepage the names of the 3D modules, so a first visit can ask for all of them at once. None of this needs any care.
- On a fresh visit to the homepage, the sections after the archive's first page are laid out while the paper loads, one in each pause ([opening.css](src/styles/opening.css)). On a simulated phone this nearly halves the layout work before the first script. Any press, key or scroll ends the wait. A reload never waits, because it may return to a place further down.

## Publish

[The workflow](.github/workflows/site.yml) runs the type check, the reading import test and all three test suites on every pull request. A push to `master` runs them again, then builds with the public address and deploys `dist/` to GitHub Pages. If a test fails, the live site stays as it was. A newer push cancels the run before it, so only the latest version is deployed. The tests run on macOS because the rendering ones need a GPU and the Linux runners have none.

Before merging, review the [CV](public/abraham-padua-cv.pdf), public links, submission statuses and current term. The design studies and review films stay outside the build.

## The paper brain

[Open the Blender model](assets/sculpture/Paper-Brain.blend) · [Edit and export a sheet](assets/sculpture/README.md) · [Review the browser captures](docs/review/README.md)

The 184 individual sheets comprise 126 across the cortex, 27 in the stem, 28 in the cerebellum and three printed bookmarks. Together they form a whole brain with two hemispheres, folded on every face. Each white sheet is a complete section from the left side to the right. [The sculptor](scripts/solid_brain.py) cuts the sections and [the mesh builder](src/scripts/sculpture/sections.ts) constructs each two-sided surface from their outlines in `assets/sculpture/relief.bin`. [The packer](scripts/relief.mjs) sends each device only the numbers it reads, `public/art/relief.bin` to a desktop and `relief-small.bin` to a phone, and the paper comes out identical. Every sheet has its own grid of triangles, coordinates on the paper, identity and pivot. The resting surfaces share a vertex buffer and a single draw call.

On a fresh visit a folded note blows in from the left while the [homepage](src/pages/index.astro) loads the sculpture. It arrives blank, then “Good things come to those who wait” is written in connected pen strokes, with separate dots and crossbars. The [wind animation](src/scripts/sculpture/note.js) bends the paper and its lettering together. Once the quote is complete and the graphics driver finishes the first frame, the note blows off to the right and [the entrance](src/scripts/sculpture/arrival.ts) picks up the moving orange bookmark. The name appears as the sheets land. Airborne sheets flex along two axes as they arrive through the sides and top. The animation lasts 3.32 seconds and yields to a press, tap, key or scroll. Back, site links and direct links to a subject or section skip it.

- Move across a fold to riffle that stack. [The contact calculation](src/scripts/sculpture/leaf-motion.ts) follows the actual 3D edges in the current camera pose.
- Drag a sheet to lift it. On a phone start horizontally so a vertical gesture can still scroll. The [picker](src/scripts/sculpture/sheet-interaction.ts) reads a single depth-tested pixel for the sheet number and pin location. That sheet leaves the batch, [slides out of its own slot](src/scripts/sculpture/pull.glsl), bends around the pin and springs back on release. A stationary hold stops drawing.
- Tab to **Pull a sheet**. Press Space or Enter, use the arrow keys to move through nearby leaves and press Escape to put one back.
- Scroll past the middle of the hero to release the sheets. [The cascade](src/scripts/sculpture/cascade.ts) runs on its own clock and never holds the scroll. The hero stays pinned for `--stage` in [archive.css](src/styles/archive.css), so the fall can be seen on a fast scroll. A single jump of several screens still passes it. [One sheet](src/scripts/sculpture/falling-leaf.ts) is drawn by the same renderer above the page. It waits in the air until its place is in view, then lies exactly on the real figure in the archive. If nobody scrolls for a few seconds during that wait, it holds still and the scene stops drawing until the next scroll. Anchors, Back and a restored position show it at rest.
- Pause over an orange bookmark to open it. [The seating code](src/scripts/sculpture/insert.ts) fits each one into the measured gap between its two neighbours. `tests/clearance.mjs` counts the places where it cuts through a white page, from closed to open.
- Click an orange insert or use its ordinary link. The next document receives the camera pose, opening and light. [The unroll](src/scripts/sculpture/unfold.vert) carries the print to the bounds measured in [the article](src/scripts/receive-paper.ts). The cat strip grows from three positions into the full visible upper row. The orange falls away before the rest of the page appears. A return with a visible print reverses the motion in browsers with cross-document view transitions.

The entrance, Utak and trident use pages 42, 31 and 22 of the model respectively. The entrance embeds a landscape swatch of the same paper for the first paint. [loose-pages.mjs](scripts/loose-pages.mjs) writes those outlines and bakes the paper. [pencil.py](scripts/pencil.py) draws the symbols, and needs Python 3 with NumPy, SciPy and Pillow. Pull page 31 or 22 out of the brain by hand and it has the same drawing, which [drawings.ts](src/scripts/sculpture/drawings.ts) copies from the page at the first press. The trident follows [an outline](scripts/trident.txt) traced from the UC San Diego logo.

```sh
node --experimental-strip-types scripts/loose-pages.mjs
python scripts/pencil.py
```

The cats are Pierre, in the library, and Tommy, above the email address. [cats.py](scripts/cats.py) models them in Blender: a skeleton wrapped in smooth volumes, then covered in hair. [cats.mjs](scripts/cats.mjs) renders their poses and packs each cat into one transparent WebP sheet. The page uses `public/art/pierre.webp` and loads no 3D model. The modeled Tommy is no longer on the site. Pierre's two sides are not alike, so every pose in profile is rendered twice. For him it also writes [the places of his eyes, ears, tail and feet](src/scripts/library/frames.json). The library uses them to move him between frames and to keep his feet still while they carry him, which `tests/leap.mjs` checks. A full render takes about 25 minutes.

Pierre is played from films instead where there is memory for them. This is the desktop version. Eight sheets, `public/art/pierre-*.webp`, hold the frames, and [moves.ts](src/scripts/library/pierre/moves.ts) lists what he does, 60 ticks to a second. The sheets are 7 MB to download and about 370 MB in graphics memory, so computers that report less than 8 GB of memory keep the model, and so do wide windows with room for only two shelves. So does any page where a sheet fails to load. `tests/pierre.mjs` checks the lists.

Phones and other upright windows play a smaller set, `public/art/small-pierre-*.webp`: 232 pictures instead of 623, at the size a phone shows them. It is a 1.9 MB download and about 70 MB in graphics memory. There he sits in his box or on top of a bookcase, and [phone.ts](src/scripts/library/pierre/phone.ts) lists his moves. Phones that report less than 4 GB of memory keep the model. After a change to the films or to those moves, cut the set again with `node scripts/pierre-phone.mjs`.

Tommy is played from films at every size. Each of his six actions is one sheet, `public/art/tommy-*.webp`: a whole first picture, then only the parts of him that moved. [tommy.json](src/components/tommy.json) says where each part goes and when. An action opens on the picture that the one before it ended on. The sheets are 4.9 MB together. The page fetches them near the foot of the page, one action ahead, and closes the ones he is done with, which keeps them under about 125 MB of memory.

```sh
BLENDER=/path/to/blender node scripts/cats.mjs          # both cats
BLENDER=/path/to/blender node scripts/cats.mjs pierre --draft
node scripts/cats.mjs --pack                            # only pack the last render again
npm run library                                         # photograph the library again
```

Normal WebGL startup requires no full-brain photograph. The illustrated cat strip uses the same small atlas as the article. Reduced motion, data saving, disabled scripting and unavailable WebGL have a static edition with the same links. A visible tab also shows this fallback after 15 seconds without a completed loading or rendering step. A background tab waits for its first visible frame. The archive fonts and paper texture wait until the sculpture assets arrive or the visitor skips the entrance.
