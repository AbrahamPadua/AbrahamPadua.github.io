# Paper Brain

[Paper-Brain.blend](Paper-Brain.blend) is the editable source. Open it in Blender 5.3. The website only ships the exported measurements. Running or deploying Astro does not require Blender.

The brain is a whole solid. Each of the 126 sheets in the cortex is a complete section through both hemispheres, so its cut edge follows the folds on the left, over the crown, down the right side and along the base. The homepage looks at the left side.

## Try a sheet

Select a numbered mesh under Cortex, Brainstem or Cerebellum. In Object Data Properties, move **Pull out** from 0 to 1. The object comes forward and opens into the same cut of paper used in Chrome. Reset it to zero for the homepage. Music and Visual attention start closed. Raise **Open bookmark** to see their printed pages.

Blender shows the folded form, seven cameras, the paper material and studio lights. The browser adds the prints, user interaction, spring motion and responsive lighting. The **Pull out** shape key is an inspection pose. The full movement depends on the point you catch, how far you pull, the direction and the speed.

| Sheet IDs | Part |
| --- | --- |
| 000–125 | Cortex |
| 126–152 | Brainstem |
| 153–180 | Cerebellum |
| 181 | Audiosweep |
| 182 | Music |
| 183 | Visual attention |

## Inspect the paper

Use F12 for the lit front view, which matches the homepage. The Three quarters, Right side, Forehead, Back of head, Crown and Base cameras show the other faces. Check all of them after a change. The uncoated stock uses a Principled BSDF with roughness 0.78 and Specular IOR Level 0.19. The shader mixes in 11.5% translucent paper to soften the light along a rim.

The browser computes the reflected light, tooth and ink in [leaves.frag](../../src/scripts/sculpture/leaves.frag). Blender material changes stay in the studio file. When changing the finish, compare the open face, the narrow cut and the shadow below it against the [reference](../plates/brain.webp) at desktop width and in the phone crop. Regenerate the stills below after a web material change.

In `leaves.frag` the white paper is lit at three scales. `bank` is the lamp, above and to the left, so the upper bank of a gyrus is bright and the lower bank turns away. `well` comes from the visible sky that `shelter` stores in [sculpt-paper.mjs](../../scripts/sculpt-paper.mjs) and takes the light out of a sulcus. Keep that reach short. A wide band of shade around every sulcus makes the gyri look thin and the brain look shrunken. `slot` darkens the gap between two pages, and `cut` draws the edge of the stock as a thin bright line. The sum is in linear light and becomes a tone at `pow(light,.4545)`. Adjust the lighting before that line or the grooves turn grey.

## Change a contour

1. Work on a copy. Choose the **Bound** shape key. Four vertex groups hold the cut: **Fore-edge** (left side), **Far edge** (right side), **Crown** and **Base**. Edit them with proportional editing. Keep at least eight model units (8 mm) between the left and right cuts at every height.
2. Keep the object IDs, transforms' axes, vertex order and quad counts intact. View the result from every camera. Save the file.
3. From the repository root, run the commands below. If Blender is outside your shell path, substitute its executable path. Use the edited file in the first command.

```sh
blender --background --factory-startup --disable-autoexec assets/sculpture/Paper-Brain.blend --python-exit-code 1 --python scripts/paper_studio.py -- --export
node scripts/sculpt-paper.mjs --from-blender
npm run build
node scripts/render-stills.mjs
node scripts/render-tip.mjs
npm test
```

The exporter reads the four cuts of the 181 white sheets. The stations across the crown and base stay evenly placed between the two sides, so only their height and their position along the brain are used. The three inserts follow the gap between their neighbours, which `scripts/fit-sections.mjs` keeps at least 4.85 units wide. `sculpt-paper.mjs` runs it on every export. It takes about five minutes. The web converter derives the normals and ambient occlusion of all four faces. Changes to materials, cameras, modifiers or interior vertices alone stay in the studio file.

The compressed web data stores positions in sixteenths of a model unit, then a normal and a fraction of visible sky. The [mesh builder](../../src/scripts/sculpture/geometry.ts) fills each page between its cuts. The printed sheet uses a finer grid so the cat sequence stays sharp when it becomes the width of the window.

## Rebuild a working copy from the web data

Generate a fresh working file from the shipped curves with these commands. This writes a separate file in the ignored build directory.

```sh
node --experimental-strip-types scripts/studio.mjs
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/paper_studio.py -- --build .impeccable/build/working.blend
```

## How the grooves were drawn

[solid_brain.py](../../scripts/solid_brain.py) describes the whole form. It needs Python 3 and NumPy. The outline from the side, the width from above and the cleft between the hemispheres define a smooth hull. Grooves are lines drawn on it:

| List | Face |
| --- | --- |
| `SIDE` | The named sulci of the lateral surface, in plate coordinates: lateral, central, precentral, postcentral, frontal, temporal, intraparietal and occipital. Used on both sides. The right side varies a little so it is never an exact mirror. |
| `ABOVE` | Where the frontal, central, parietal and parieto-occipital sulci carry on over the crown |
| `AHEAD`, `BEHIND` | The forehead and the back of the head |
| `BELOW` | Orbital and temporal folds |

The side view follows the anatomy closely enough to name its parts. Keep these true when you move a line: the central sulcus reaches the crown just behind the middle and stops short of the lateral sulcus, the lateral sulcus is the deepest and ends blind, the supramarginal gyrus caps its tip, and the angular gyrus caps the tip of the superior temporal sulcus. A carved groove looks 10 to 25 units closer to mid-height than its line, so `on_side` starts it further out.

Each line starts with how firmly it holds the surface down and how much deeper its floor is cut. `inflate` then blows the cortex up between the lines, like a quilt between its seams, so every gyrus is a full roll and neighbours meet in a narrow crease. Leave 80 to 110 units between named sulci. `spurs` adds short side branches and `grow` fills bare areas over the crest.

The front pages lean back further than the homepage tilts. Stand them upright and black shows between them, so the forehead looks like a comb. The lean is written twice, as `slope` here and `vee` in the mesh builder, and both must match. `tests/coverage.mjs` counts the black between the front pages at six tilts.

To change the design itself, edit those lists and run:

```sh
python scripts/solid_brain.py
node scripts/sculpt-paper.mjs --base
```

This replaces the web data. Rebuild the Blender file from it with the two commands above. Contours edited by hand in Blender are not kept by this route.

The previous sculpture was a relief for the side view alone. It is kept in `backup-2026-12-21-side-view/` with its scripts and web data.
