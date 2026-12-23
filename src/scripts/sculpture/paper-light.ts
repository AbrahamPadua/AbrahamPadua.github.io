import { LinearFilter, RepeatWrapping, type TextureLoader } from 'three';

// The traced light holds numbers, not a picture. It must reach the shader
// exactly as stored, so it has no mipmaps and is not flipped.
export async function loadPaperLight(loader: TextureLoader) {
  const [traced, fibre] = await Promise.all([
    loader.loadAsync('/art/light.webp'),
    loader.loadAsync('/art/fibre.webp'),
  ]);
  traced.flipY = false;
  traced.generateMipmaps = false;
  traced.minFilter = LinearFilter;
  fibre.wrapS = fibre.wrapT = RepeatWrapping;
  return {
    textures: [traced, fibre],
    uniforms: { uTraced: { value: traced }, uFibre: { value: fibre } },
  };
}
