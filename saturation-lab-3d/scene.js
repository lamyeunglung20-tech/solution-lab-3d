import * as THREE from './three.module.js';
import { DOSE, MAX_ADDED, SAMPLES } from './model.js';

const WATER_HEIGHT = 1.73;
const GLASS_HEIGHT = 2.62;
const DOSE_GRAINS = 70;
const SEDIMENT_GRAINS = 400;
const MAX_RESIDUE = MAX_ADDED - Math.min(...SAMPLES.map(({ capacity }) => capacity));
const TWO_PI = Math.PI * 2;
const clamp = THREE.MathUtils.clamp;

const PALETTES = [
  { water: 0x72b9ce, waterBack: 0x377c9d, edge: 0x24536b, surface: 0xaadce9, glow: 0xe9fbff },
  { water: 0xe3ae59, waterBack: 0xa96329, edge: 0x884720, surface: 0xf0c87d, glow: 0xfff5da },
];

function random(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function basic(color, opacity, side = THREE.FrontSide) {
  return new THREE.MeshBasicMaterial({
    color, opacity, side, transparent: opacity < 1, depthWrite: opacity === 1,
  });
}

function mesh(parent, geometry, material, y = 0, order = 0) {
  const item = new THREE.Mesh(geometry, material);
  item.position.y = y;
  item.renderOrder = order;
  parent.add(item);
  return item;
}

function flat(parent, geometry, material, y, order) {
  const item = mesh(parent, geometry, material, y, order);
  item.rotation.x = -Math.PI / 2;
  return item;
}

function arc(parent, radius, y, start, length, thickness, material, order, lip = false) {
  const points = Array.from({ length: 65 }, (_, index) => {
    const theta = start + length * index / 64;
    const width = lip ? radius + .19 * Math.exp(-Math.pow((theta - Math.PI) / .177, 2)) : radius;
    return new THREE.Vector3(width * Math.cos(theta), y, width * Math.sin(theta));
  });
  const curve = new THREE.CatmullRomCurve3(points);
  return mesh(parent, new THREE.TubeGeometry(curve, 64, thickness, 8), material, 0, order);
}

function glassBody(radius, inner) {
  const rings = [
    [1.009, .12], [1.045, .24], [1.079, .55], [1.12, 1.62],
    [1.15, 2.32], [radius, 2.53], [radius, GLASS_HEIGHT],
  ];
  const positions = [];
  const indices = [];
  const segments = 96;
  for (const [width, y] of rings) {
    for (let index = 0; index <= segments; index++) {
      const theta = index / segments * TWO_PI;
      const spout = .19 * Math.exp(-Math.pow((theta - Math.PI) / .177, 2)) *
        Math.pow(clamp((y - 2.18) / .44, 0, 1), 1.3);
      positions.push((width - inner + spout) * Math.cos(theta), y,
        (width - inner + spout) * Math.sin(theta));
    }
  }
  for (let row = 0; row < rings.length - 1; row++) {
    for (let column = 0; column < segments; column++) {
      const a = row * (segments + 1) + column;
      const b = a + segments + 1;
      if (inner) indices.push(a, a + 1, b, a + 1, b + 1, b);
      else indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function glassMaterial(palette) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tint: { value: new THREE.Color(palette.glow) },
      edge: { value: new THREE.Color(palette.edge) },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 viewNormal;
      void main() {
        viewNormal = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      uniform vec3 edge;
      varying vec3 viewNormal;
      void main() {
        float facing = abs(normalize(viewNormal).z);
        float outline = 1.0 - smoothstep(0.02, 0.34, facing);
        vec3 color = mix(tint, edge, outline * 0.88);
        gl_FragColor = vec4(color, mix(0.24, 0.94, outline));
        #include <colorspace_fragment>
      }
    `,
  });
}

function makeGraduations(group, palette) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const context = canvas.getContext('2d');
  context.strokeStyle = '#fffffff2';
  context.lineWidth = 5;
  context.shadowColor = '#' + palette.edge.toString(16).padStart(6, '0');
  context.shadowBlur = 2;
  context.shadowOffsetY = 2;

  for (let line = 0; line < 7; line++) {
    const y = 35 + line * 43;
    const major = line % 2 === 0;
    context.beginPath();
    context.moveTo(120, y);
    context.lineTo(major ? 194 : 165, y);
    context.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
  const curve = new THREE.CylinderGeometry(1.156, 1.096, 1.52, 40, 1, true, -.18, .98);
  mesh(group, curve, material, 1.37, 9);

  const highlight = basic(palette.glow, .67);
  for (const angle of [1.01, 2.3]) {
    const points = [.36, .71, 1.24, 1.78, 2.28].map(y => {
      const radius = 1.058 + y * .043;
      return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    });
    mesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 26, .018, 6), highlight, 0, 9);
  }
}

function makeShadow(group) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const context = canvas.getContext('2d');
  const shade = context.createRadialGradient(48, 48, 18, 48, 48, 48);
  shade.addColorStop(0, '#324a4066');
  shade.addColorStop(.57, '#40554a40');
  shade.addColorStop(1, '#40554a00');
  context.fillStyle = shade;
  context.fillRect(0, 0, 96, 96);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const shadow = flat(group, new THREE.PlaneGeometry(4.1, 2.92),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }), -.03, -2);
  shadow.position.set(.2, -.03, -.12);
  return shadow;
}

function makeSugarPacket(parent) {
  const packet = new THREE.Group();
  parent.add(packet);
  const shadow = makeShadow(packet);
  shadow.position.x = .04;
  shadow.scale.set(.36, .31, 1);

  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 224;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  function paintWrapper() {
    const paper = context.createLinearGradient(0, 0, 0, canvas.height);
    paper.addColorStop(0, '#fff5dc');
    paper.addColorStop(.48, '#fff8e7');
    paper.addColorStop(1, '#dbb68c');
    context.fillStyle = paper;
    context.fillRect(0, 0, canvas.width, canvas.height);

    const label = context.createLinearGradient(0, 37, 0, 193);
    label.addColorStop(0, '#bd4544');
    label.addColorStop(1, '#902938');
    context.fillStyle = label;
    context.fillRect(42, 36, 300, 148);
    context.strokeStyle = '#f7c78d';
    context.lineWidth = 4;
    context.strokeRect(51, 45, 282, 130);
    context.fillStyle = '#fff8e1';
    context.font = '76px "Fusion Pixel HK", sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('砂糖', 192, 112);

    for (const x of [0, 348]) {
      context.fillStyle = '#ba916743';
      for (let seam = 4; seam <= 34; seam += 5) {
        context.fillRect(x + seam, 0, 2, canvas.height);
      }
    }
    texture.needsUpdate = true;
  }

  paintWrapper();
  document.fonts?.load('76px "Fusion Pixel HK"', '砂糖').then(paintWrapper, () => {});
  const face = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
  const seam = new THREE.MeshStandardMaterial({ color: 0xd6b485, roughness: .82 });
  const wrapper = mesh(packet, new THREE.BoxGeometry(1.06, .60, .13),
    [seam, seam, seam, seam, face, seam], .32);
  wrapper.rotation.set(-.28, -.22, -.08);
  return packet;
}

function makeSample(parent, palette, warm) {
  const model = new THREE.Group();
  parent.add(model);
  makeShadow(model);

  const glassRadius = 1.172;
  mesh(model, glassBody(glassRadius, .035), basic(palette.glow, .22), 0, -1);
  mesh(model, glassBody(glassRadius, 0), glassMaterial(palette), 0, 7);
  flat(model, new THREE.CircleGeometry(1.045, 96), basic(palette.waterBack, .72), .10, 1);
  arc(model, 1.043, .122, 0, TWO_PI, .045, basic(palette.edge, .84), 8);
  arc(model, 1.055, .141, .17, Math.PI - .34, .025, basic(palette.glow, .89), 9);
  arc(model, glassRadius, GLASS_HEIGHT, 0, TWO_PI, .043, basic(palette.edge, .86), 8, true);
  arc(model, glassRadius + .008, GLASS_HEIGHT + .029, .20, 2.74, .020, basic(palette.glow, .94), 9, true);

  // The far wall mutes the restaurant behind the liquid while the nearer wall is clear enough to see the sugar.
  const waterWall = new THREE.CylinderGeometry(1.083, .992, WATER_HEIGHT - .15, 96, 1, true);
  const waterCenter = (WATER_HEIGHT + .15) / 2;
  mesh(model, waterWall, basic(palette.waterBack, .85, THREE.BackSide), waterCenter, 0);
  mesh(model, waterWall, basic(palette.water, .25), waterCenter, 3);
  const surface = flat(model, new THREE.CircleGeometry(1.085, 96), basic(palette.surface, .79), WATER_HEIGHT, 4);
  arc(model, 1.078, WATER_HEIGHT, 0, TWO_PI, .025, basic(palette.glow, .94), 5);
  makeGraduations(model, palette);

  const sugarGeo = new THREE.IcosahedronGeometry(1, 0);
  const sugarMaterial = new THREE.MeshStandardMaterial({ color: 0xfffbee, roughness: .68 });
  const settled = new THREE.InstancedMesh(sugarGeo, sugarMaterial, SEDIMENT_GRAINS);
  settled.frustumCulled = false;
  settled.renderOrder = 2;
  model.add(settled);
  const falling = new THREE.InstancedMesh(sugarGeo, sugarMaterial, DOSE_GRAINS);
  falling.frustumCulled = false;
  falling.renderOrder = 2;
  falling.count = 0;
  model.add(falling);

  const rng = random(warm ? 639 : 238);
  const layout = Array.from({ length: SEDIMENT_GRAINS }, () => ({
    angle: rng() * TWO_PI,
    radius: Math.sqrt(rng()),
    size: .037 + rng() * .046,
    twist: rng() * TWO_PI,
    lift: rng(),
  }));
  const grains = Array.from({ length: DOSE_GRAINS }, (_, index) => ({
    delay: index / DOSE_GRAINS * .30,
    origin: (rng() - .5) * .46,
    angle: rng() * TWO_PI,
    radius: .27 + rng() * .62,
    size: .046 + rng() * .045,
    twist: rng() * TWO_PI,
  }));
  const ripple = flat(model, new THREE.RingGeometry(.93, 1, 64), basic(palette.glow, .3), WATER_HEIGHT + .01, 6);
  ripple.visible = false;

  const steam = new THREE.Group();
  if (warm) {
    for (let j = 0; j < 3; j++) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(.07, .25, 0),
        new THREE.Vector3(-.075, .51, .04), new THREE.Vector3(-.02, .69, 0),
      ]);
      const strand = mesh(steam, new THREE.TubeGeometry(curve, 32, .032, 7),
        basic(0xffffff, .47), 0, 10);
      strand.position.set((j - 1) * .38, GLASS_HEIGHT - .02, -.28 + j * .17);
    }
    model.add(steam);
  }
  return { model, settled, falling, layout, grains, ripple, surface, steam };
}

const matrix = new THREE.Object3D();
function grainMesh(batch, index, x, y, z, size, twist) {
  matrix.position.set(x, y, z);
  matrix.scale.set(size, size * .78, size * .91);
  matrix.rotation.set(twist, twist * .68, twist * .53);
  matrix.updateMatrix();
  batch.setMatrixAt(index, matrix.matrix);
}

function showSediment(sample, mass) {
  const amount = clamp(mass / MAX_RESIDUE, 0, 1);
  const count = Math.round(SEDIMENT_GRAINS * amount);
  for (let i = 0; i < count; i++) {
    const { angle, radius, size, twist, lift } = sample.layout[i];
    const spread = radius * (.66 + amount * .30);
    const depth = .055 + amount * .24 * (1 - spread * .80);
    grainMesh(sample.settled, i, Math.cos(angle) * spread,
      .16 + lift * depth, Math.sin(angle) * spread, size, twist);
  }
  sample.settled.count = count;
  sample.settled.instanceMatrix.needsUpdate = true;
}

function animatePour(sample, change, progress) {
  const { falling, ripple, surface } = sample;
  const newSolid = change.after.solid - change.before.solid;
  const settlingStart = .59;
  const settle = clamp((progress - settlingStart) / (1 - settlingStart), 0, 1);
  showSediment(sample, change.before.solid + newSolid * settle);
  let active = 0;

  for (const [index, grain] of sample.grains.entries()) {
    const time = (progress - grain.delay) / .61;
    if (time <= 0 || time >= 1) continue;
    const lands = index < DOSE_GRAINS * newSolid / DOSE;
    const sink = clamp((time - .42) / .58, 0, 1);
    const scatter = Math.sin(sink * Math.PI / 2);
    const y = time < .42
      ? THREE.MathUtils.lerp(3.43, WATER_HEIGHT, Math.pow(time / .42, 1.45))
      : THREE.MathUtils.lerp(WATER_HEIGHT, lands ? .22 : .64, sink);
    const fade = lands ? 1 - Math.pow(sink, 6) : 1 - Math.pow(sink, 1.22);
    grainMesh(falling, active++, grain.origin * (1 - scatter) + Math.cos(grain.angle) * grain.radius * scatter,
      y, Math.sin(grain.angle) * grain.radius * scatter, grain.size * fade, grain.twist + time * 4);
  }

  falling.count = active;
  falling.instanceMatrix.needsUpdate = true;
  const response = clamp((progress - .22) / .66, 0, 1);
  ripple.visible = response > 0 && response < 1;
  const size = .18 + response * .86;
  ripple.scale.set(size, size, 1);
  ripple.material.opacity = Math.sin(response * Math.PI) * .7;
  surface.position.y = WATER_HEIGHT + Math.sin(response * TWO_PI * 2) * .015 * (1 - response);
}

export function createScene(mount, reducedMotion, onLoss) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  mount.append(renderer.domElement);
  const world = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 35);
  camera.position.set(0, 6.2, 11);
  camera.lookAt(0, 1.65, 0);

  world.add(new THREE.HemisphereLight(0xf6fdff, 0xd7c4a3, 2.25));
  const light = new THREE.DirectionalLight(0xffffff, 2.3);
  light.position.set(-3, 7, 6);
  world.add(light);
  const examples = PALETTES.map((palette, index) => makeSample(world, palette, index === 1));
  const sugarPacket = makeSugarPacket(world);

  let targetAngle = 0;
  let angle = 0;
  let running;
  let pointer;
  let frame;
  let previousTime;
  let width;
  let height;
  let selectedView = 'both';

  function layoutSamples() {
    const showBoth = selectedView === 'both';
    examples.forEach(({ model }, index) => {
      model.visible = showBoth || SAMPLES[index].id === selectedView;
      model.position.x = showBoth ? camera.right * (index === 0 ? -.5 : .5) : 0;
    });
    const packetScale = showBoth ? clamp((camera.right - 2.2) / 1.1, .75, 1) : 1;
    sugarPacket.scale.setScalar(packetScale);
    const packetX = showBoth ? Math.min(0, 1.78 - camera.right / 2) : 1.68;
    sugarPacket.position.set(packetX, 0, 1.2);
  }

  function size() {
    width = mount.clientWidth;
    height = mount.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    const halfHeight = Math.max(2.22, 2.9 / aspect);
    const halfWidth = halfHeight * aspect;
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    layoutSamples();
    renderer.setSize(width, height, false);
  }

  function finish(residue) {
    const active = running;
    running = undefined;
    examples.forEach((sample, index) => {
      showSediment(sample, residue[index]);
      sample.falling.count = 0;
      sample.ripple.visible = false;
      sample.surface.position.y = WATER_HEIGHT;
    });
    active?.resolve();
  }

  function draw(time) {
    frame = requestAnimationFrame(draw);
    const elapsed = previousTime ? time - previousTime : 16;
    previousTime = time;
    angle = reducedMotion.matches ? targetAngle :
      THREE.MathUtils.lerp(angle, targetAngle, 1 - Math.exp(-elapsed / 80));

    if (running) {
      const progress = clamp((time - running.start) / 1550, 0, 1);
      if (progress >= 1 || reducedMotion.matches) finish(running.changes.map(({ after }) => after.solid));
      else examples.forEach((sample, index) => animatePour(sample, running.changes[index], progress));
    }

    examples.forEach(({ model, steam }) => {
      model.rotation.y = angle;
      steam.children.forEach((strand, index) => {
        const phase = reducedMotion.matches ? .45 : (time / 4100 + index / 3) % 1;
        strand.position.y = GLASS_HEIGHT - .12 + phase * .5;
        strand.scale.setScalar(.85 + phase * .18);
        strand.material.opacity = Math.sin(phase * Math.PI) * .56;
      });
    });
    if (width && height) renderer.render(world, camera);
  }

  const resize = new ResizeObserver(size);
  resize.observe(mount);
  size();
  frame = requestAnimationFrame(draw);
  mount.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX, origin: targetAngle };
    mount.setPointerCapture(event.pointerId);
    mount.classList.add('dragging');
  });
  mount.addEventListener('pointermove', event => {
    if (pointer?.id === event.pointerId) targetAngle = pointer.origin + (event.clientX - pointer.x) * .014;
  });
  mount.addEventListener('lostpointercapture', () => {
    pointer = undefined;
    mount.classList.remove('dragging');
  });
  renderer.domElement.addEventListener('webglcontextlost', () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    renderer.domElement.remove();
    if (running) finish(running.changes.map(({ after }) => after.solid));
    onLoss();
  }, { once: true });

  return {
    resetView() { targetAngle = 0; },
    setView(view) {
      selectedView = view;
      layoutSamples();
    },
    setResidue: finish,
    pour(changes) {
      return new Promise(resolve => { running = { changes, start: performance.now(), resolve }; });
    },
  };
}
