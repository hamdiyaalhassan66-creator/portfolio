import * as THREE from "three";

// where a 3D object sits on the screen, in px
export function screenRect(obj: THREE.Object3D, camera: THREE.Camera, canvas: HTMLElement) {
  camera.updateMatrixWorld();
  obj.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(obj);
  const view = canvas.getBoundingClientRect();
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < 8; i++) {
    const v = new THREE.Vector3(
      i & 1 ? box.max.x : box.min.x,
      i & 2 ? box.max.y : box.min.y,
      i & 4 ? box.max.z : box.min.z
    ).project(camera);
    xs.push(view.left + ((v.x + 1) / 2) * view.width);
    ys.push(view.top + ((1 - v.y) / 2) * view.height);
  }
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return new DOMRect(x, y, Math.max(...xs) - x, Math.max(...ys) - y);
}