# Paper Brain

[Paper-Brain.blend](Paper-Brain.blend) is the editable source. Open it in Blender 5.3. The website only ships the exported measurements. Running or deploying Astro does not require Blender.

## Try a sheet

Select a numbered mesh under Cortex, Brainstem or Cerebellum. In Object Data Properties, move **Pull out** from 0 to 1. The object comes forward and opens into the same cut of paper used in Chrome. Reset it to zero for the homepage. The other bookmark collections are hidden in the opening pose. Unhide them in the Outliner to inspect them.

Blender shows the folded form, two cameras, the paper material and studio lights. The browser adds the prints, user interaction, spring motion and responsive lighting. The **Pull out** shape key is an inspection pose. The full movement depends on the point you catch, how far you pull, the direction and the speed.

| Sheet IDs | Part |
| --- | --- |
| 000–125 | Cortex |
| 126–152 | Brainstem |
| 153–180 | Cerebellum |
| 181 | Audiosweep |
| 182–186 | Music and four flyleaves |
| 187–191 | Visual attention and four flyleaves |

## Inspect the paper

Use F12 for the lit front view. The saved Three quarters camera shows the distance between the leading and trailing edges. The uncoated stock uses a Principled BSDF with roughness 0.78 and Specular IOR Level 0.19. The shader mixes in 11.5% translucent paper to soften the light along a rim.

The browser computes the reflected light, tooth and ink in [leaves.frag](../../src/scripts/sculpture/leaves.frag). Blender material changes stay in the studio file. When changing the finish, compare the open face, the narrow cut and the shadow below it against the [reference](../plates/brain.webp) at desktop width and in the phone crop. Regenerate the stills below after a web material change.

## Change a contour

1. Work on a copy. Choose the **Bound** shape key and edit the **Fore-edge** vertex group with proportional editing. The **Back** row sets the return depth. Leave at least eight model units (8 mm) between front and back.
2. Keep the object IDs, transforms' axes, vertex order and quad counts intact. View the result in the Front and Three quarters cameras. Save the file.
3. From the repository root, run the commands below. If Blender is outside your shell path, substitute its executable path. Use the edited file in the first command.

```sh
blender --background --factory-startup --disable-autoexec assets/sculpture/Paper-Brain.blend --python-exit-code 1 --python scripts/paper_studio.py -- --export
node scripts/sculpt-paper.mjs --from-blender
npm run build
node scripts/render-stills.mjs
node scripts/render-tip.mjs
npm test
```

The exporter reads the coordinates of the outer edges and the depth to the opposite ones. The three inserts provide their path across the page. Each group of flyleaves uses its insert's curve. This gives 184 profiles for 192 independent surfaces. The web converter derives the envelope normals and ambient occlusion from those profiles. It recomputes the depth of the orange leaf against the nearby sheets. Changes to materials, cameras, modifiers or interior vertices alone stay in the studio file.

The compressed web data stores the first four values in sixteenths of a model unit and the remaining four as a normal and a fraction of visible sky. The browser reconstructs the interior ribs from those measurements. The printed sheet uses a finer grid so the cat sequence stays sharp when it becomes the width of the window.

## Rebuild a working copy from the web data

Generate a fresh working file from the shipped curves with these commands. This writes a separate file in the ignored build directory.

```sh
node --experimental-strip-types scripts/studio.mjs
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/paper_studio.py -- --build .impeccable/build/working.blend
```

## How the grooves were drawn

The [guide curves](../../scripts/sculpt-paper.mjs) follow the branching ridges in the [original picture](../plates/brain.webp). One bank recedes and the other rolls forward. At the ends, a handful of sheets turn to expose their faces. The cerebellum uses two sets of fourteen sheets that meet along a V.

For a new sculpt, `node scripts/sculpt-paper.mjs --base` replaces the web data with the starting guides. The [offline study](../../scripts/contour-study.mjs) estimates the direction of the cuts and the broad relief of [the unprinted plate](../plates/paper.png). Up to three optional positional arguments after `--base` accept successive front-view renders at 1586 × 992. These help refine the depth under the key light. The first adjusts the rough folds, the second the banks and the third the final surface. Rebuild the Blender packet after fitting.

Use the shipped Blender file and `--from-blender` to reproduce the finished sculpture. The file contains the fitted vertices. Export requires neither the study images nor the optional proof captures. The former `--carve` pass was specific to the earlier, flatter guides and should be left off.
