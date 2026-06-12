// Post chain: render -> N8AO -> bloom -> grain/vignette -> output (ACES applied by renderer).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { N8AOPass } from 'n8ao';

const GrainVignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    grain: { value: 0.045 },
    vignette: { value: 0.55 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float time, grain, vignette;
    varying vec2 vUv;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7)) + time * 13.0) * 43758.5453);
    }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float n = (hash(vUv * vec2(1920.0, 1080.0)) - 0.5) * grain;
      c.rgb += n;
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - vignette * dot(d, d) * 1.6;
      gl_FragColor = c;
    }`,
};

export function createPost(renderer, scene, camera) {
  const w = window.innerWidth, h = window.innerHeight;
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const n8ao = new N8AOPass(scene, camera, w, h);
  n8ao.configuration.aoRadius = 0.8;
  n8ao.configuration.distanceFalloff = 1.6;
  n8ao.configuration.intensity = 3.0;
  n8ao.configuration.halfRes = true;
  composer.addPass(n8ao);

  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.55, 0.5, 0.82);
  composer.addPass(bloom);

  const grain = new ShaderPass(GrainVignetteShader);
  composer.addPass(grain);

  composer.addPass(new OutputPass());

  function resize() {
    const W = window.innerWidth, H = window.innerHeight;
    composer.setSize(W, H);
    n8ao.setSize(W, H);
    bloom.setSize(W, H);
  }
  function update(t) {
    grain.uniforms.time.value = t % 100;
  }
  return { composer, resize, update };
}
