import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

// ---------------------------------------------------------------------------
// Post pipeline: GTAO -> Bloom -> Output(ACES + sRGB) -> Vignette/Grain.
// Renderer toneMapping is ACES; OutputPass performs the conversion.
// ---------------------------------------------------------------------------

const GrainVignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    grain: { value: 0.05 },
    vignette: { value: 1.0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float time; uniform float grain; uniform float vignette;
    varying vec2 vUv;
    float rand(vec2 co){ return fract(sin(dot(co, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec4 col = texture2D(tDiffuse, vUv);
      // film grain (animated)
      float n = rand(vUv + fract(time)) - 0.5;
      col.rgb += n * grain;
      // vignette
      vec2 d = vUv - 0.5;
      float v = smoothstep(0.85, 0.25, length(d) * vignette);
      col.rgb *= mix(0.55, 1.0, v);
      // gentle warm/cool split toning for cohesion
      col.rgb = mix(col.rgb, col.rgb * vec3(1.03, 1.0, 0.96), 0.4);
      gl_FragColor = col;
    }
  `,
};

export function createPost(renderer, scene, camera) {
  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // GTAO — contact shadows / depth in the cramped interior
  const gtao = new GTAOPass(scene, camera, size.x, size.y);
  gtao.output = GTAOPass.OUTPUT.Default;
  // tune AO for interior scale
  const aoParams = {
    radius: 0.5,
    distanceExponent: 1.0,
    thickness: 1.0,
    scale: 1.0,
    samples: 16,
    distanceFallOff: 1.0,
    screenSpaceRadius: false,
  };
  const pdParams = { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, radiusExponent: 1, rings: 2, samples: 16 };
  gtao.updateGtaoMaterial(aoParams);
  gtao.updatePdMaterial(pdParams);
  gtao.blendIntensity = 1.0;
  composer.addPass(gtao);

  // Bloom — emissive strips / screens glow without blowing out
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.45, 0.6, 0.9);
  bloom.threshold = 0.9;
  bloom.strength = 0.42;
  bloom.radius = 0.6;
  composer.addPass(bloom);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const grainPass = new ShaderPass(GrainVignetteShader);
  composer.addPass(grainPass);

  function setSize(w, h) {
    composer.setSize(w, h);
    gtao.setSize(w, h);
    bloom.setSize(w, h);
  }

  function update(dt) {
    grainPass.uniforms.time.value += dt;
  }

  return { composer, update, setSize, bloom, gtao, grainPass };
}
