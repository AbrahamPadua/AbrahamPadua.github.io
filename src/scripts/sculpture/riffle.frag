uniform sampler2D uPaper;
varying vec2 vUv;
varying vec3 vFace;
varying vec2 vLight;
void main() {
  float s = vFace.x;
  float turn = vFace.y;
  float curl = vFace.z;
  float alpha = smoothstep(.006,.33,vLight.x);
  if(alpha<.003) discard;
  vec3 paper = texture2D(uPaper,vUv,-.56).rgb;
  if(paper.r<.02) discard;
  float occlusion = .29 * s*s * curl;
  float glint = .12 * (1.-s)*(1.-s) * curl;
  paper *= 1. - occlusion - .043*vLight.y*turn*.1;
  paper += vec3(1.,.961,.92) * glint;
  gl_FragColor = vec4(paper,alpha);
}
