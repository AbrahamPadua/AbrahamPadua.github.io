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

The light on the bound pages is traced once in Blender by [light-paper.mjs](../../scripts/light-paper.mjs), which follows it as it bounces between two sheets and shines through them. The result is `public/art/light.webp`, and `leaves.frag` looks it up in `tracedLight`. The picture holds two layers, the main lamp with the sky above and the side lamp below, so the shader can shift the balance as the brain tilts. Each layer has 17 tiles with one column per sheet: 16 depths from the cut to the middle of the page, then the cut edge.

The trace describes the closed stack at rest. When the sheets spread, `parted` reads it from nearer the cut, because light then runs further in. A sheet that has left the stack is lit on its own. `develop` turns the light into a tone and a colour, and `public/art/fibre.webp` is the texture of the stock.

Change exposure or warmth in `develop`. To change the lamps, edit `KEY_SHARE`, `SIDE_SHARE` and `SKY_SHARE` in [light_paper.py](../../scripts/light_paper.py), run `node scripts/light-paper.mjs` and copy the `LAMPS` value it prints into `leaves.frag`. Any change to the shape of a page needs a new trace too, or the shadows stay where the old folds were.

## Change a contour

1. Work on a copy. Choose the **Bound** shape key. Four vertex groups hold the cut: **Fore-edge** (left side), **Far edge** (right side), **Crown** and **Base**. Edit them with proportional editing. Keep at least eight model units (8 mm) between the left and right cuts at every height.
2. Keep the object IDs, transforms' axes, vertex order and quad counts intact. View the result from every camera. Save the file.
3. From the repository root, run the commands below. If Blender is outside your shell path, substitute its executable path. Use the edited file in the first command.

```sh
blender --background --factory-startup --disable-autoexec assets/sculpture/Paper-Brain.blend --python-exit-code 1 --python scripts/paper_studio.py -- --export
node scripts/sculpt-paper.mjs --from-blender
node scripts/light-paper.mjs
npm run build
node scripts/render-stills.mjs
node scripts/render-tip.mjs
npm test
```

The exporter reads the four cuts of the 181 white sheets. The stations across the crown and base stay evenly placed between the two sides, so only their height and their position along the brain are used. The three inserts follow the gap between their neighbours, which `scripts/fit-sections.mjs` keeps at least 4.85 units wide. `sculpt-paper.mjs` runs it on every export. It takes about five minutes. The web converter derives the normals and ambient occlusion of all four faces. Changes to materials, cameras, modifiers or interior vertices alone stay in the studio file.

The compressed web data stores positions in sixteenths of a model unit, then a normal and a fraction of visible sky. The [mesh builder](../../src/scripts/sculpture/sections.ts) fills each page between its cuts. The printed sheet uses a finer grid so the cat sequence stays sharp when it becomes the width of the window.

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

The temporal pole stands clear of the frontal lobe. `overlap` drops the surface by `GAP` units in front of the lateral sulcus and starts the pole at full height behind it. The step is steeper than a page leans, so one page there shows its whole face. Raise `GAP` to part them further. The step follows the first line of `SIDE`, and `hemisphere` cuts the notch in the outline below it. A change to `SIDE` or `lower` also moves the small sulci that `spurs` and `grow` add, even at the back of the brain.

Each line starts with how firmly it holds the surface down and how much deeper its floor is cut. `inflate` then blows the cortex up between the lines, like a quilt between its seams, so every gyrus is a full roll and neighbours meet in a narrow crease. Leave 80 to 110 units between named sulci. `spurs` adds short side branches and `grow` fills bare areas over the crest.

The front pages lean back further than the homepage tilts. Stand them upright and black shows between them, so the forehead looks like a comb. The lean is written twice, as `slope` here and `vee` in the mesh builder, and both must match. `tests/coverage.mjs` counts the black between the front pages at six tilts.

To change the design itself, edit those lists and run:

```sh
python scripts/solid_brain.py
node scripts/sculpt-paper.mjs --base
node scripts/light-paper.mjs
```

This replaces the web data. Rebuild the Blender file from it with the two commands above. Contours edited by hand in Blender are not kept by this route.

The previous sculpture was a relief for the side view alone. It is kept in `backup-2026-12-21-side-view/` with its scripts and web data.
