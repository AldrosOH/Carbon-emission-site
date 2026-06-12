/**
 * EcoTrace — 3D Tree Renderer (Three.js)
 * Procedurally generates a tree that grows with eco score.
 * Supports multiple growth stages with smooth transitions.
 */

'use strict';

const Tree3D = (() => {
  let renderer, scene, camera, animId, autoRotate = true;

  /**
   * Initialize a Three.js tree on a canvas.
   * @param {HTMLCanvasElement} canvas
   * @param {number} score - 0 to 100
   * @param {Object} opts - { mini: bool }
   */
  const init = (canvas, score = 0, opts = {}) => {
    if (!canvas || typeof THREE === 'undefined') return;

    // Dispose of previous renderer if any (for reuse on same canvas)
    if (canvas._treeRenderer) {
      canvas._treeRenderer.dispose();
      if (canvas._treeAnimId) cancelAnimationFrame(canvas._treeAnimId);
    }

    const mini = opts.mini || false;
    const W = canvas.clientWidth  || canvas.width  || 400;
    const H = canvas.clientHeight || canvas.height || 400;

    const _renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    _renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    _renderer.setSize(W, H, false);
    _renderer.setClearColor(0x000000, 0);
    _renderer.shadowMap.enabled = !mini;
    canvas._treeRenderer = _renderer;

    const _scene = new THREE.Scene();

    // Camera
    const _camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 100);
    _camera.position.set(0, mini ? 2.5 : 3.5, mini ? 4 : 6);
    _camera.lookAt(0, mini ? 1.5 : 2, 0);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0x90e090, 0.6);
    _scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xfff5e0, 1.2);
    sunLight.position.set(5, 10, 5);
    if (!mini) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
    }
    _scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0x00e676, 0.3);
    fillLight.position.set(-5, 2, -5);
    _scene.add(fillLight);

    if (!mini) {
      const hemi = new THREE.HemisphereLight(0x0a2a0a, 0x030b03, 0.5);
      _scene.add(hemi);
    }

    // Ground
    const groundGeo = new THREE.CircleGeometry(mini ? 1.5 : 3, 32);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x1a3a1a,
      roughness: 0.9,
      metalness: 0.1,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.01;
    if (!mini) ground.receiveShadow = true;
    _scene.add(ground);

    // Build tree group
    const treeGroup = buildTree(score, mini);
    _scene.add(treeGroup);

    // Particles (eco particles floating around tree)
    if (!mini && score > 10) {
      const particles = buildParticles(score);
      _scene.add(particles);
    }

    // Store refs on canvas
    canvas._treeScene  = _scene;
    canvas._treeCamera = _camera;
    canvas._treeGroup  = treeGroup;

    // Mouse orbit (for full-size only)
    let isDragging = false, prevX = 0;
    if (!mini) {
      canvas.addEventListener('mousedown', e => { isDragging = true; prevX = e.clientX; });
      canvas.addEventListener('mousemove', e => {
        if (!isDragging) return;
        const dx = e.clientX - prevX;
        treeGroup.rotation.y += dx * 0.01;
        prevX = e.clientX;
      });
      canvas.addEventListener('mouseup',    () => { isDragging = false; });
      canvas.addEventListener('mouseleave', () => { isDragging = false; });
      canvas.addEventListener('touchstart', e => { isDragging = true; prevX = e.touches[0].clientX; });
      canvas.addEventListener('touchmove',  e => {
        if (!isDragging) return;
        const dx = e.touches[0].clientX - prevX;
        treeGroup.rotation.y += dx * 0.01;
        prevX = e.touches[0].clientX;
      });
      canvas.addEventListener('touchend',   () => { isDragging = false; });
    }

    // Animate
    let frame = 0;
    const animate = () => {
      const animId = requestAnimationFrame(animate);
      canvas._treeAnimId = animId;
      frame++;

      if (autoRotate && !isDragging) {
        treeGroup.rotation.y += mini ? 0.005 : 0.003;
      }

      // Sway trunk
      if (treeGroup.userData.trunk) {
        treeGroup.userData.trunk.rotation.z = Math.sin(frame * 0.015) * 0.015;
      }

      // Animate particles
      if (treeGroup.userData.particles) {
        treeGroup.userData.particles.rotation.y += 0.002;
      }

      _renderer.render(_scene, _camera);
    };
    animate();

    // Responsive resize
    const ro = new ResizeObserver(() => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w && h) {
        _renderer.setSize(w, h, false);
        _camera.aspect = w / h;
        _camera.updateProjectionMatrix();
      }
    });
    ro.observe(canvas);
    canvas._treeRO = ro;
  };

  /**
   * Procedurally build a 3D tree from score (0–100).
   */
  const buildTree = (score, mini) => {
    const group = new THREE.Group();
    const stage = getStage(score);
    const sf = mini ? 0.6 : 1.0; // Scale factor

    // Materials
    const barkMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(lerp(0x3d2b1f, 0x6b4226, score / 100)),
      roughness: 0.9, metalness: 0.1,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(lerp(0x2d5a27, 0x00c853, score / 100)),
      roughness: 0.8, metalness: 0,
    });
    const leafMat2 = new THREE.MeshStandardMaterial({
      color: new THREE.Color(lerp(0x388e3c, 0x69ff47, score / 100)),
      roughness: 0.7, metalness: 0.05,
    });

    // Trunk
    const trunkH = (0.3 + stage * 0.55) * sf;
    const trunkR = (0.05 + stage * 0.025) * sf;
    const trunkGeo = new THREE.CylinderGeometry(trunkR * 0.5, trunkR, trunkH, 8, 4);
    const trunk = new THREE.Mesh(trunkGeo, barkMat);
    trunk.position.y = trunkH / 2;
    trunk.castShadow = true;
    group.add(trunk);
    group.userData.trunk = trunk;

    const trunkTop = trunkH;

    // For early stages, just show sprout
    if (stage < 0.5) {
      // Just a small sprout leaf
      const sproutGeo = new THREE.ConeGeometry(0.12 * sf, 0.3 * sf, 6);
      const sprout = new THREE.Mesh(sproutGeo, leafMat);
      sprout.position.y = trunkTop + 0.1 * sf;
      group.add(sprout);
      return group;
    }

    // Crown layers
    const layers = Math.max(1, Math.floor(stage * 3));
    const crownRadius = (0.3 + stage * 0.55) * sf;

    for (let l = 0; l < layers; l++) {
      const t = l / layers;
      const r = crownRadius * (1 - t * 0.35);
      const h = crownRadius * 0.85 * (1 - t * 0.2);
      const y = trunkTop + l * crownRadius * 0.45 * sf;

      const geo = new THREE.ConeGeometry(r, h, Math.floor(7 + stage * 2), 3);
      const mat = l % 2 === 0 ? leafMat : leafMat2;
      const crown = new THREE.Mesh(geo, mat);
      crown.position.y = y + h / 2;
      crown.rotation.y = l * 0.4;
      crown.castShadow = true;
      group.add(crown);
    }

    // Additional branches for higher scores
    if (stage > 2) {
      const branchCount = Math.floor(stage * 2);
      for (let b = 0; b < branchCount; b++) {
        const angle = (b / branchCount) * Math.PI * 2;
        const branchLen = (0.3 + stage * 0.08) * sf;
        const branchH   = (trunkTop * 0.5) + (b / branchCount) * trunkTop * 0.4;

        const branchGeo = new THREE.CylinderGeometry(0.015 * sf, 0.025 * sf, branchLen, 5);
        const branch = new THREE.Mesh(branchGeo, barkMat);
        branch.position.set(
          Math.cos(angle) * branchLen * 0.4,
          branchH,
          Math.sin(angle) * branchLen * 0.4
        );
        branch.rotation.z = (Math.PI / 2 - 0.7) * Math.sign(Math.cos(angle));
        branch.rotation.y = angle;
        branch.castShadow = true;
        group.add(branch);

        // Leaf cluster on branch
        const leafGeo = new THREE.SphereGeometry(0.08 * sf + stage * 0.025 * sf, 6, 5);
        const leaf = new THREE.Mesh(leafGeo, leafMat2);
        leaf.position.set(
          Math.cos(angle) * (branchLen * 0.85),
          branchH + branchLen * 0.2,
          Math.sin(angle) * (branchLen * 0.85)
        );
        leaf.castShadow = true;
        group.add(leaf);
      }
    }

    // Fruit / flowers for high scores
    if (stage > 3 && score > 75) {
      const fruitCount = Math.floor((score - 70) / 5);
      for (let f = 0; f < Math.min(fruitCount, 8); f++) {
        const angle = (f / fruitCount) * Math.PI * 2;
        const r = crownRadius * 0.7;
        const fruitGeo = new THREE.SphereGeometry(0.04 * sf, 6, 6);
        const fruitMat = new THREE.MeshStandardMaterial({
          color: f % 2 === 0 ? 0xff6b35 : 0xffb300,
          roughness: 0.5, metalness: 0.2,
          emissive: f % 2 === 0 ? 0x441100 : 0x442200,
        });
        const fruit = new THREE.Mesh(fruitGeo, fruitMat);
        fruit.position.set(
          Math.cos(angle) * r,
          trunkTop + crownRadius * 0.6,
          Math.sin(angle) * r
        );
        group.add(fruit);
      }
    }

    // Glowing aura for top-tier trees
    if (score > 80 && !mini) {
      const auraMat = new THREE.MeshStandardMaterial({
        color: 0x00e676,
        transparent: true,
        opacity: 0.06,
        side: THREE.BackSide,
        emissive: 0x00e676,
        emissiveIntensity: 0.5,
      });
      const auraGeo = new THREE.SphereGeometry(crownRadius * 1.4 * sf, 16, 16);
      const aura = new THREE.Mesh(auraGeo, auraMat);
      aura.position.y = trunkTop + crownRadius * 0.5;
      group.add(aura);
    }

    return group;
  };

  /**
   * Floating eco particles around the tree.
   */
  const buildParticles = (score) => {
    const count = Math.floor(score * 0.8);
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const colors    = new Float32Array(count * 3);

    const colorPalette = [
      new THREE.Color(0x00e676),
      new THREE.Color(0x69ff47),
      new THREE.Color(0x1de9b6),
      new THREE.Color(0x40c4ff),
    ];

    for (let i = 0; i < count; i++) {
      const r = 2 + Math.random() * 2;
      const theta = Math.random() * Math.PI * 2;
      const phi   = Math.random() * Math.PI;
      positions[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = 0.5 + Math.random() * 4;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const c = colorPalette[Math.floor(Math.random() * colorPalette.length)];
      colors[i * 3]     = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.04,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });

    return new THREE.Points(geo, mat);
  };

  // Map score 0-100 → stage 0-4
  const getStage = (score) => {
    return score / 25; // 0→0, 25→1, 50→2, 75→3, 100→4
  };

  // Linear interpolation between two hex colors
  const lerp = (c1, c2, t) => {
    const r1 = (c1 >> 16) & 0xff, g1 = (c1 >> 8) & 0xff, b1 = c1 & 0xff;
    const r2 = (c2 >> 16) & 0xff, g2 = (c2 >> 8) & 0xff, b2 = c2 & 0xff;
    const r = Math.round(r1 + (r2 - r1) * t);
    const g = Math.round(g1 + (g2 - g1) * t);
    const b = Math.round(b1 + (b2 - b1) * t);
    return (r << 16) | (g << 8) | b;
  };

  // Update tree score (reinit the tree group)
  const updateScore = (canvas, score) => {
    if (!canvas._treeScene || !canvas._treeGroup) return;
    canvas._treeScene.remove(canvas._treeGroup);
    const newGroup = buildTree(score, canvas.clientWidth < 250);
    canvas._treeScene.add(newGroup);
    canvas._treeGroup = newGroup;
  };

  const setAutoRotate = (val) => { autoRotate = val; };

  const resetCamera = (canvas) => {
    if (!canvas._treeGroup) return;
    canvas._treeGroup.rotation.y = 0;
  };

  const dispose = (canvas) => {
    if (canvas._treeRenderer) canvas._treeRenderer.dispose();
    if (canvas._treeAnimId)   cancelAnimationFrame(canvas._treeAnimId);
    if (canvas._treeRO)       canvas._treeRO.disconnect();
  };

  return { init, updateScore, setAutoRotate, resetCamera, dispose };
})();
