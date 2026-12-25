# Kitties

Two cats, drawn from photos: `moustache` is mostly white, `tuxedo` is mostly black. Open [demo.html](demo.html) to see them.

## Use the sprites

Copy [public/kitties](../../public/kitties) into any project. It holds one image per cat and a small stylesheet.

```html
<link rel="stylesheet" href="/kitties/kitties.css">
<span class="kitty tuxedo walk" role="img" aria-label="A tuxedo cat walking"></span>
```

The actions are `sit` (the default), `walk` and `sleep`. A walking cat faces right unless you add `left`. Set the size with `--kitty`. Each frame is 256 px, so 128 px is the largest size that stays sharp on a 2x screen. If the cat is only decoration, use `aria-hidden="true"` in place of the role and label. With reduced motion the cats hold still.

A browser downloads a sheet only when a cat that uses it is on the page.

## Change the cats

Colors, markings, parts and poses are all in [kitties.py](../../scripts/kitties.py). Run this to draw everything again:

```sh
node scripts/kitties.mjs
```

It needs Blender 5.3 on the path or in `BLENDER`. It overwrites the `.blend` and `.glb` files here, so save edits made by hand in Blender under another name.

The `.glb` files are for 3D apps and games, and need a loader with Draco support. All three actions are on one timeline at 12 frames a second: sit is frames 1 to 12, walk 13 to 24 and sleep 25 to 36. Keep them off ordinary web pages.
