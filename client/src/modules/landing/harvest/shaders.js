// Colours are authored in display space; the canvas runs without tone mapping.
const noise = /* glsl */ `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

// 1 where the mower has already passed. uCut is the mower's world position, so
// crops, ground and tractor always agree. The edge trails off beside the deck.
const harvested = /* glsl */ `
uniform float uCut;
float harvested(vec2 p){
  float edge = uCut - abs(p.y + .4) * .32 + sin(p.y * 9. + p.x) * .1;
  float strip = smoothstep(-4.9, -4.6, p.y) * (1. - smoothstep(2.7, 2.95, p.y));
  return strip * (1. - smoothstep(edge - .45, edge + .1, p.x));
}`;

export const cropVertex = /* glsl */ `
attribute vec4 aPlace; // x phase, z, recycling span, random
uniform float uTime, uCamera, uTractor;
varying vec3 vColor;
${noise}
${harvested}
void main(){
  float span = aPlace.z, z = aPlace.y, rnd = aPlace.w;
  // Plants recycle around the camera; their look depends only on world position.
  float x = mod(aPlace.x * span - uCamera + span * .5, span) + uCamera - span * .5;
  float cut = harvested(vec2(x, z));
  float t = position.y;
  float far = smoothstep(0., -80., z);
  float height = mix(.62 + rnd * .2, .13 + rnd * .07, cut) * (1. + far * .9);
  float turn = rnd * 6.283;
  vec2 side = vec2(cos(turn), sin(turn)) * position.x * mix(1., .75, cut) * (1. + far * 7.);
  vec2 lean = vec2(cos(turn * 3.), sin(turn * 5.)) * position.z * t * t * (1. - cut * .85);
  float gust = noise(vec2(x * .22 - uTime * .85, z * .3));
  float sway = (gust - .35) * .34 + sin(uTime * 2.4 + x * 1.7 + z) * .025;
  lean.x += sway * t * t * (1. - cut);
  vec3 p = vec3(x + side.x + lean.x, t * height, z + side.y * .5 + lean.y);
  vec3 deep = vec3(.075, .17, .045), leaf = vec3(.30, .47, .10), tip = vec3(.76, .79, .33);
  vec3 green = mix(mix(deep, leaf, smoothstep(0., .6, t)), tip, smoothstep(.55, 1., t) * (.42 + gust * .55));
  green *= .82 + rnd * .3;
  green = mix(green, vec3(.57, .63, .17) * (.86 + gust * .34), smoothstep(0., .75, far) * .85);
  vec3 straw = mix(vec3(.38, .24, .10), vec3(.90, .72, .38), t) * (.78 + rnd * .34);
  vColor = mix(green, straw, cut);
  float shade = smoothstep(4.3, 2.4, abs(x - uTractor)) * smoothstep(-2.8, -.6, z) * smoothstep(1.3, .2, z);
  vColor *= 1. - shade * .5;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
export const cropFragment = /* glsl */ `
varying vec3 vColor;
void main(){ gl_FragColor = vec4(vColor, 1.); }`;

export const groundVertex = /* glsl */ `
varying vec2 vPlace;
void main(){
  vec4 world = modelMatrix * vec4(position, 1.);
  vPlace = world.xz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
export const groundFragment = /* glsl */ `
varying vec2 vPlace;
uniform float uTractor;
${noise}
${harvested}
void main(){
  vec2 p = vPlace;
  float far = smoothstep(-6., -60., p.y);
  float grain = noise(p * vec2(9., 16.)) * .6 + noise(p * 31.) * .4;
  float row = .5 + .5 * cos(p.y * 6.283 / .36);
  vec3 soil = mix(vec3(.23, .145, .085), vec3(.42, .285, .165), grain);
  float litter = smoothstep(.56, .8, noise(p * vec2(6., 40.)) * .65 + noise(p * vec2(38., 9.)) * .45);
  vec3 stubble = mix(soil, vec3(.78, .60, .31), row * .42 + litter * .6);
  vec3 under = mix(vec3(.09, .16, .04), vec3(.20, .30, .07), grain);
  under = mix(under, vec3(.50, .58, .15) * (.9 + noise(p * vec2(.12, .35)) * .2), far);
  vec3 color = mix(under, stubble, harvested(p));
  // Contact shadow. The sun sits behind and to the right of the tractor.
  vec2 d = (p - vec2(uTractor - .5, .15)) / vec2(4.1, 1.25);
  color *= 1. - .62 * smoothstep(1.15, .25, length(d));
  gl_FragColor = vec4(color, 1.);
}`;

export const skyVertex = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
export const skyFragment = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uMap;
uniform float uTime;
void main(){
  // Clouds slide with height, so the hills below the skyline stay put.
  float drift = uTime * .0011 * smoothstep(.76, 1., vUv.y);
  vec3 color = texture2D(uMap, vec2(vUv.x - drift, vUv.y)).rgb;
  float sun = 1. - smoothstep(0., .62, distance(vUv * vec2(1.777, 1.), vec2(1.72, .93)));
  color += vec3(.30, .19, .06) * sun * sun * (.85 + .15 * sin(uTime * .35));
  gl_FragColor = vec4(color, 1.);
}`;

export const chaffVertex = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime, uSource, uSpeed, uPixel;
varying float vAlpha;
varying float vSoft;
void main(){
  float life = fract(uTime * (.55 + aSeed.x * .5) + aSeed.y);
  vSoft = step(.86, aSeed.w);
  vec3 p = vec3(
    uSource - 1.2 - life * (1.2 + aSeed.z * 3.4) * (.4 + uSpeed * .6),
    .18 + aSeed.w * .35 + life * (1.5 * aSeed.x + .5) - life * life * 1.35,
    (aSeed.y - .5) * 3.4 + (aSeed.z - .5) * life * 2.2
  );
  p.y = max(p.y, .05);
  vAlpha = uSpeed * smoothstep(0., .12, life) * (1. - life) * mix(.9, .07, vSoft);
  vec4 view = viewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * view;
  gl_PointSize = uPixel * mix(.022 + aSeed.x * .035, 1.7, vSoft) / -view.z;
}`;
export const chaffFragment = /* glsl */ `
varying float vAlpha;
varying float vSoft;
void main(){
  float d = length(gl_PointCoord - .5);
  float shape = mix(step(d, .45), smoothstep(.5, 0., d), vSoft);
  gl_FragColor = vec4(mix(vec3(.93, .78, .42), vec3(.86, .74, .55), vSoft), shape * vAlpha);
}`;

export const wheelFragment = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uMap;
uniform vec2 uCenter, uRadius;
void main(){
  vec2 p = vUv * 2. - 1.;
  float d = length(p);
  vec4 color = texture2D(uMap, uCenter + p * uRadius);
  gl_FragColor = vec4(color.rgb, color.a * (1. - smoothstep(.93, .985, d)));
}`;
