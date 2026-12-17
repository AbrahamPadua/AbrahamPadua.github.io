uniform sampler2D uPaper;
varying vec2 vUv;
varying vec3 vFace;
varying vec2 vLight;
varying float vBank;
void main() {
  if (vBank > .0001 && vBank < .9999) discard;
  float turn = vFace.y;
  float curl = vFace.z;
  float alpha = smoothstep(.005,.23,vLight.x);
  if(alpha<.003) discard;
  // The traced mesh already ends at the silhouette. Preserve black ink
  // in the clefts, or the unmoved surface shows through while turning.
  vec3 paper = texture2D(uPaper,vUv,-.72).rgb;
  // Measure the local paper tone at the width of this fold. Light catches
  // the moving crest while the small occluded face below it gets darker.
  float local = textureLod(uPaper,vUv,log2(1.6*vFace.x)).g;
  float contrast = paper.g-local;
  float glint = .104 * smoothstep(.025,.28,contrast);
  float occlusion = .43 * smoothstep(-.02,.22,-contrast);
  paper *= 1. - occlusion*curl - .042*vLight.y*turn*.1;
  paper += vec3(1.,.961,.92) * (glint*curl);
  gl_FragColor = vec4(paper,alpha);
}
