import * as THREE from 'three';

// 16-bit: the drive as a 16-bit console would have run it. Not a filter over
// the usual picture: the game draws at a console's resolution in the first
// place, and game.mjs leaves out what such a machine never drew (see
// SIXTEEN_BIT there: shadows, grass, the far land, smooth edges).
//
// - The canvas itself is about 224 rows of pixels (pixelGrid), as those
//   consoles had, and the browser enlarges it to the window with hard edges,
//   every big pixel the same whole number of screen pixels. So each frame
//   shades some 90,000 pixels where the usual picture shades millions, four
//   samples each.
// - The scene is drawn once, into a target of that size, with one sample a
//   pixel. A single pass then copies it to the canvas a little more vivid,
//   in the 32 shades a console had of each of red, green and blue; between
//   two shades the pixels alternate in a fixed pattern (ordered dithering),
//   as the artists of the day shaded skies and slopes.

export const ROWS = 224;  // rows of pixels, about (each a whole number of screen pixels)
export const SHADES = 32; // of each of red, green and blue: 32,768 colours, as the Super Nintendo had
const VIVID = 1.4;        // the colours' saturation, of the picture's own
// The dithering pattern (a 4 × 4 Bayer matrix): which of two shades each
// pixel takes, by its place in the pattern, row by row.
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// The canvas for a window width × height screen (device) pixels: `columns`
// by `rows` pixels, each shown `pixel` screen pixels square (a whole number,
// so every one is the same size). The last column and row may reach a little
// past the window's edge.
export function pixelGrid(width, height) {
  const pixel = Math.max(1, Math.round(height / ROWS));
  return { pixel, columns: Math.max(1, Math.ceil(width / pixel)), rows: Math.max(1, Math.ceil(height / pixel)) };
}

const vertexShader = /* glsl */ `
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const shadeShader = /* glsl */ `
  uniform sampler2D tColor;
  uniform vec3 uLook; // shades of each colour, how vivid, how strongly dithered
  const float bayer[16] = float[16](${BAYER.map(v => v.toFixed(1)).join(', ')});
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    vec3 color = texelFetch(tColor, at, 0).rgb;
    color = clamp(mix(vec3(dot(color, vec3(.2126, .7152, .0722))), color, uLook.y), 0.0, 1.0);
    float threshold = (bayer[(at.y & 3) * 4 + (at.x & 3)] + .5) / 16.0 - .5;
    gl_FragColor = vec4(clamp(floor(color * (uLook.x - 1.0) + .5 + threshold * uLook.z) / (uLook.x - 1.0), 0.0, 1.0), 1.0);
  }`;

export function createSixteenBit(renderer) {
  // The scene, drawn as to the screen (tone mapped, its colours 8-bit sRGB
  // values: see motion-blur.mjs), one sample a pixel.
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  target.isXRRenderTarget = true;
  target.texture.internalFormat = 'RGBA8';
  const uniforms = { tColor: { value: target.texture }, uLook: { value: new THREE.Vector3(SHADES, VIVID, 1) } };
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader: shadeShader, depthTest: false, depthWrite: false, toneMapped: false }));
  shade.frustumCulled = false;
  const quad = new THREE.Scene(), quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), size = new THREE.Vector2();
  quad.add(shade);
  let drawing = false;
  const stats = { calls: 0, triangles: 0 };
  return {
    // Whether the scene is being drawn into the target right now.
    get drawing() { return drawing; },
    // The scene's own draw calls and triangles (the pass after it doesn't count).
    stats,
    // Draw the scene to the canvas (which game.mjs has sized by pixelGrid).
    render(scene, camera) {
      renderer.getDrawingBufferSize(size);
      if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
      drawing = true;
      renderer.setRenderTarget(target); renderer.render(scene, camera);
      drawing = false;
      stats.calls = renderer.info.render.calls; stats.triangles = renderer.info.render.triangles;
      renderer.setRenderTarget(null); renderer.render(quad, quadCamera);
    },
  };
}
