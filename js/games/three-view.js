// Shared 3D view: one WebGL renderer for the whole app, drawn into the engine's 2D canvas.
import { text, W } from '../engine.js';

const NO_3D = '3D is not available on this device';
let lib = null;
let renderer = null;
let lost = false;
let latest = null; // the only view whose scene is alive

const loadThree = () => (lib ||= import('../vendor/three.min.js'));

function getRenderer(THREE) {
  if (renderer && !lost) return renderer;
  renderer?.dispose();
  renderer = null;
  lost = false;
  // Ask for the context ourselves: three.js logs a console error when it cannot get one.
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
  if (!context) throw new Error(NO_3D);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (renderer?.domElement === canvas) lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { if (renderer?.domElement === canvas) lost = false; });
  renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
  return renderer;
}

function release(scene) {
  scene?.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material].flat()) m?.dispose();
  });
  scene?.clear();
  renderer?.renderLists.dispose();
}

/**
 * build(THREE, scene, camera) creates the meshes and returns the function that syncs them to the game.
 * The engine has no destroy hook, so a scene is released when the next 3D game is created.
 */
export function createView(build) {
  release(latest?.scene);
  let sync = null;
  let failed = '';
  let down = 0;
  let size = '';
  const view = {
    scene: null,
    camera: null,
    THREE: null,
    get ready() { return !!sync && !failed && !lost; },
    /** Call first in update(). Returns true while the game must wait; a broken 3D view ends in a draw. */
    blocked(api, dt) {
      if (view.ready) { down = 0; return false; }
      down += dt;
      if (failed || down > (lost ? 4 : 20)) api.end(-1, failed || NO_3D);
      return true;
    },
    draw(g, H) {
      if (!view.ready) {
        const msg = failed || (lost ? 'Restoring 3D...' : 'Loading 3D...');
        text(g, msg, W / 2, H / 2 + 20, 15);
        text(g, msg, W / 2, H / 2 - 20, 15, '#fff', Math.PI);
        return false;
      }
      const ratio = Math.min(2, Math.max(1, g.getTransform().a || 1));
      if (size !== `${H} ${ratio}`) {
        size = `${H} ${ratio}`;
        renderer.setPixelRatio(ratio);
        renderer.setSize(W, H, false);
        view.camera.aspect = W / H;
        view.camera.updateProjectionMatrix();
      }
      sync(H);
      renderer.render(view.scene, view.camera);
      g.drawImage(renderer.domElement, 0, 0, W, H);
      return true;
    },
    /** Canvas coordinates of a mesh or point in the world, lifted by `up` world units. */
    project(at, H, up = 0) {
      const v = at.isObject3D ? at.getWorldPosition(new view.THREE.Vector3()) : new view.THREE.Vector3(...at);
      v.y += up;
      v.project(view.camera);
      return [(v.x + 1) * W / 2, (1 - v.y) * H / 2];
    },
    /** First of the objects under the canvas point, or null. */
    pick(x, y, H, objects) {
      const ray = new view.THREE.Raycaster();
      ray.setFromCamera({ x: (x / W) * 2 - 1, y: 1 - (y / H) * 2 }, view.camera);
      return ray.intersectObjects(objects, false)[0]?.object || null;
    },
  };
  latest = view;
  loadThree().then((THREE) => {
    if (latest !== view) return;
    getRenderer(THREE);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1c2150');
    scene.add(new THREE.HemisphereLight('#ffffff', '#6a6f9c', 1.8));
    const sun = new THREE.DirectionalLight('#fff4dd', 2.2);
    sun.position.set(5, 7, 2.5);
    scene.add(sun);
    Object.assign(view, { THREE, scene, camera: new THREE.PerspectiveCamera(45, 1, 0.1, 200) });
    sync = build(THREE, scene, view.camera);
  }).catch(() => {
    lib = null; // let the next game try again
    failed = NO_3D;
  });
  return view;
}

export const mat = (THREE, color, extra) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
