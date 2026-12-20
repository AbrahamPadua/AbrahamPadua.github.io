// Every turn acts on the actual sheet and dies away before the far side.
// Each edge has a contact in its own material coordinates.
uniform vec4 uHand;
uniform vec2 uRun;
uniform vec2 uAxis;
uniform sampler2D uContacts;
float riffle(inout vec3 p, float depth, float stack, float index) {
  if (uHand.w<.001 || abs(stack-uHand.z)>.1 || depth>97.) return 0.;
  vec4 edge=texelFetch(uContacts,ivec2(int(piece),0),0);
  if(edge.w<.5) return 0.;
  vec2 center=vec2(793.,496.)+(modelMatrix*vec4(p,1.)).xy*vec2(1.,-1.);
  vec2 offset=center-uHand.xy;
  vec2 axis=uAxis;
  float along=dot(vec2(-axis.y,axis.x),offset);
  float across=dot(axis,offset);
  float reach=1.-smoothstep(.07,1.,length(vec2(across/71.,along/100.)));
  float force=uHand.w*reach*(1.-smoothstep(.0,97.,depth));
  float amount=force;
  if(stack==0.) {
    vec3 guard=1.-smoothstep(vec3(.45),vec3(2.65),abs(vec3(index+.5)-uChapters));
    amount*=1.-min(1.,dot(guard,smoothstep(vec3(.0),vec3(.1),uOpen)));
  }
  float d=dot(axis,edge.xy-uHand.xy)-uRun.x+.24*sin(3.72*piece);
  float pulse=exp(-d*d/288.);
  float turn=amount*(9.3*tanh(.118*d)-5.15*uRun.y*pulse);
  p.xy+=axis*turn*vec2(1.,-1.);
  p.z+=amount*(13.+12.*pulse);
  return amount*(.5+.5*pulse);
}
