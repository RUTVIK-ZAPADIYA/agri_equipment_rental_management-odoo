import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { photo } from '../catalog';
import * as glsl from './shaders';

// Tractor photograph measurements, in pixels of the 1100 × 550 source.
const PHOTO = { width: 1100, height: 550, ground: 508, hitch: 404 };
const LENGTH = 7.6;
const METRE = LENGTH / PHOTO.width;
const WHEELS = [
  { x: 548, y: 373, r: 137 },
  { x: 938, y: 408, r: 101 },
];
const CUT_OFFSET = (320 - PHOTO.width / 2) * METRE; // front edge of the mower
const FOV = 32;
const HALF_VIEW = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const toX = (px) => (px - PHOTO.width / 2) * METRE;
const toY = (py) => (PHOTO.ground - py) * METRE;

function seeded(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** Camera distance that keeps the whole tractor in frame on narrow screens. */
const distanceFor = (aspect) => Math.max(17.5, 9.6 / (2 * HALF_VIEW * aspect));

function cropGeometry(count, aspect, nearest) {
  const random = seeded(71);
  const geometry = new THREE.InstancedBufferGeometry();
  const vertices = [];
  const index = [];
  // Leaves and bearded ears. x: half width, y: height, z: lean.
  const leaf = [0.022, 0.026, 0.019, 0.002];
  const ear = [0.007, 0.007, 0.03, 0.003];
  const heights = [0, 0.45, 0.72, 1];
  for (const [shape, lean, offset, scale] of [
    [leaf, 0.34, -0.05, 0.78],
    [ear, 0.12, 0.02, 1],
    [leaf, -0.28, 0.06, 0.7],
    [ear, -0.16, -0.07, 0.92],
    [leaf, 0.12, 0.1, 0.86],
  ]) {
    const base = vertices.length / 3;
    heights.forEach((h, i) => {
      vertices.push(offset - shape[i], h * scale, lean);
      vertices.push(offset + shape[i], h * scale, lean);
      if (i) {
        const a = base + i * 2;
        index.push(a - 2, a - 1, a, a - 1, a + 1, a);
      }
    });
  }
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.setIndex(index);
  const place = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const near = random() < 0.64;
    const depth = near
      ? random() ** 0.9 * (nearest + 8)
      : nearest + 8 + random() ** 1.5 * 74;
    const z = nearest - depth;
    const row = 0.36;
    place[i * 4] = random();
    place[i * 4 + 1] =
      Math.round(z / row) * row + (random() - 0.5) * (near ? 0.14 : 0.4);
    place[i * 4 + 2] = (nearest + 15 - z) * HALF_VIEW * 2 * aspect * 1.12 + 3;
    place[i * 4 + 3] = random();
  }
  geometry.setAttribute('aPlace', new THREE.InstancedBufferAttribute(place, 4));
  geometry.instanceCount = count;
  return geometry;
}

function chaffGeometry(count) {
  const random = seeded(19);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(count * 3), 3),
  );
  geometry.setAttribute(
    'aSeed',
    new THREE.BufferAttribute(
      Float32Array.from({ length: count * 4 }, random),
      4,
    ),
  );
  return geometry;
}

/** Part of the tractor photograph, positioned around its own pivot. */
function slice(from, to, pivotX, pivotY) {
  const width = (to - from) * METRE;
  const height = PHOTO.height * METRE;
  const geometry = new THREE.PlaneGeometry(width, height);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setX(i, (from + uv.getX(i) * (to - from)) / PHOTO.width);
  geometry.translate(
    toX((from + to) / 2) - toX(pivotX),
    toY(PHOTO.height / 2) - toY(pivotY),
    0,
  );
  return geometry;
}

function buildWorld(field, tractor, count, aspect, nearest) {
  for (const texture of [field, tractor]) {
    texture.colorSpace = THREE.NoColorSpace;
    texture.anisotropy = 8;
  }
  const shared = {
    uTime: { value: 0 },
    uCut: { value: -100 },
    uCamera: { value: 0 },
    uTractor: { value: -100 },
    uSource: { value: 0 },
    uSpeed: { value: 0 },
    uPixel: { value: 1 },
  };
  const shader = (vertexShader, fragmentShader, options = {}) =>
    new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      ...options,
      uniforms: { ...shared, ...options.uniforms },
    });
  const root = new THREE.Group();
  const add = (parent, geometry, material, order = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    parent.add(mesh);
    return mesh;
  };
  const sky = add(
    root,
    new THREE.PlaneGeometry(1, 1),
    shader(glsl.skyVertex, glsl.skyFragment, {
      uniforms: { uMap: { value: field } },
    }),
  );
  const ground = add(
    root,
    new THREE.PlaneGeometry(320, 130),
    shader(glsl.groundVertex, glsl.groundFragment),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = -25;
  const crops = add(
    root,
    cropGeometry(count, aspect, nearest),
    shader(glsl.cropVertex, glsl.cropFragment, { side: THREE.DoubleSide }),
  );
  const chaff = new THREE.Points(
    chaffGeometry(460),
    shader(glsl.chaffVertex, glsl.chaffFragment, {
      transparent: true,
      depthWrite: false,
    }),
  );
  chaff.frustumCulled = false;
  chaff.renderOrder = 5;
  root.add(chaff);

  const rig = new THREE.Group();
  root.add(rig);
  const paint = new THREE.MeshBasicMaterial({
    map: tractor,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const mower = add(rig, slice(0, PHOTO.hitch, PHOTO.hitch, 380), paint, 2);
  mower.position.set(toX(PHOTO.hitch), toY(380), 0);
  const body = add(
    rig,
    slice(PHOTO.hitch, PHOTO.width, PHOTO.width / 2, PHOTO.ground),
    paint,
    2,
  );
  const wheels = WHEELS.map(({ x, y, r }) => {
    const wheel = add(
      rig,
      new THREE.PlaneGeometry(r * 2 * METRE, r * 2 * METRE),
      shader(glsl.skyVertex, glsl.wheelFragment, {
        transparent: true,
        depthWrite: false,
        uniforms: {
          uMap: { value: tractor },
          uCenter: {
            value: new THREE.Vector2(x / PHOTO.width, 1 - y / PHOTO.height),
          },
          uRadius: {
            value: new THREE.Vector2(r / PHOTO.width, r / PHOTO.height),
          },
        },
      }),
      3,
    );
    wheel.position.set(toX(x), toY(y), 0.01);
    return { mesh: wheel, radius: r * METRE };
  });
  return {
    root,
    shared,
    sky,
    crops,
    rig,
    mower,
    body,
    wheels,
    dispose() {
      root.traverse((object) => {
        object.geometry?.dispose();
        object.material?.dispose();
      });
    },
  };
}

/** Draws one frame of the run. Everything derives from the timeline state. */
function draw(world, camera, state, time, size, dpr) {
  const { shared, rig, mower, body, wheels, sky } = world;
  const aspect = size.width / size.height;
  const portrait = aspect < 1.05;
  const { x, follow, wide, deck, speed } = state;
  const base = distanceFor(aspect);
  const distance = base - Math.sin(follow * Math.PI) * 1.6 + wide * 3.6;
  const halfWidth = distance * HALF_VIEW * aspect;
  const lead = THREE.MathUtils.lerp(
    halfWidth + 4.4,
    portrait ? 0 : -halfWidth * THREE.MathUtils.lerp(0.4, 0.3, wide),
    follow,
  );
  const cameraX = x + lead;
  const height = 4.1 + wide * 1.1 + Math.sin(time * 0.35) * 0.04;
  camera.position.set(cameraX, height, distance);
  const pitch = portrait ? -0.025 : 0.035;
  camera.rotation.set(-pitch - wide * 0.025, 0, 0);

  const travelled = x + 13;
  wheels.forEach(({ mesh, radius }) => {
    mesh.rotation.z = -travelled / radius;
  });
  const shake = speed * 0.012;
  rig.position.x = x;
  body.position.y = Math.sin(time * 23) * shake * 0.45;
  mower.rotation.z = (1 - deck) * -0.13 + Math.sin(time * 31) * shake * 0.4;

  const skyDepth = 88;
  const skyWidth = Math.max(
    112,
    (distance + skyDepth) * HALF_VIEW * 2 * aspect * 1.16,
  );
  const skyHeight = (skyWidth * 941) / 1672;
  sky.scale.set(skyWidth, skyHeight, 1);
  // The photograph's field line meets the far edge of the ground plane.
  sky.position.set(
    cameraX - (x - 8) * 0.14,
    skyHeight * 0.075 - 0.6,
    -skyDepth,
  );

  shared.uTime.value = time;
  shared.uCamera.value = cameraX;
  shared.uTractor.value = x;
  shared.uCut.value = deck > 0.75 ? x + CUT_OFFSET : -100;
  shared.uSource.value = x + CUT_OFFSET;
  shared.uSpeed.value = speed * deck;
  shared.uPixel.value = (size.height * dpr) / (2 * HALF_VIEW);
}

function Field({ run, count, onReady }) {
  const [field, tractor] = useLoader(THREE.TextureLoader, [
    photo('field'),
    photo('mower'),
  ]);
  const { size, viewport, camera } = useThree();
  // Only rebuild crops for a material change of shape, not every resize step.
  const aspect = Math.ceil((size.width / size.height) * 2) / 2;
  const nearest = Math.round(distanceFor(size.width / size.height) - 8.5);
  const world = useMemo(
    () => buildWorld(field, tractor, count, aspect, nearest),
    [field, tractor, count, aspect, nearest],
  );
  const drawn = useRef(null);
  useEffect(() => {
    drawn.current = world;
    return () => world.dispose();
  }, [world]);
  const frames = useRef({ count: 0, time: 0, clock: 0 });
  useFrame((_, delta) => {
    const current = drawn.current;
    if (!current) return;
    const f = frames.current;
    const step = Math.min(delta, 0.05);
    f.clock += step;
    draw(current, camera, run.state, f.clock, size, viewport.dpr);
    f.count++;
    if (f.count === 2) onReady();
    // Thin the crop on slower devices. Plants are shuffled, so it thins evenly.
    if (f.count > 20) f.time += delta;
    if (f.count === 80) {
      const { geometry } = current.crops;
      if (f.time / 60 > 1 / 38 && geometry.instanceCount > 4000)
        geometry.instanceCount = Math.round(geometry.instanceCount * 0.62);
      f.count = 20;
      f.time = 0;
    }
  });
  return <primitive object={world.root} />;
}

export default function HarvestScene({ run, active, light, onReady, onLost }) {
  return (
    <Canvas
      flat
      linear
      dpr={[1, light ? 1.25 : 1.6]}
      frameloop={active ? 'always' : 'never'}
      camera={{ fov: FOV, near: 1, far: 260 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', onLost, {
          once: true,
        });
      }}
    >
      <Field run={run} count={light ? 13000 : 34000} onReady={onReady} />
    </Canvas>
  );
}
