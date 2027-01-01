import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";

type Props = { children: ReactNode; ambient: number; sun: number; shine?: boolean; wide?: number };

// pulls the camera back if the column is too narrow for the model
function Fit({ wide }: { wide: number }) {
  const { camera, size, invalidate } = useThree();
  useEffect(() => {
    const t = Math.tan(THREE.MathUtils.degToRad(14));
    camera.position.z = Math.max(2.4, wide / (2 * t * (size.width / size.height)));
    invalidate();
  }, [wide, camera, size.width, size.height, invalidate]);
  return null;
}

// one centred, draggable 3D item; children should be about 1 unit tall
export default function ModelStage({ children, ambient, sun, shine, wide = 0.9 }: Props) {
  const group = useRef<THREE.Group>(null);
  const last = useRef<number | null>(null);
  const redraw = useRef<() => void>(() => {});

  return (
    <div
      aria-hidden="true"
      style={{ width: "100%", height: "clamp(360px, min(86dvh, 100vw), 860px)", flexShrink: 0, touchAction: "pan-y", cursor: "grab" }}
      onPointerDown={(e) => {
        last.current = e.clientX;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (last.current === null || !group.current) return;
        group.current.rotation.y += (e.clientX - last.current) * 0.01;
        last.current = e.clientX;
        redraw.current();
      }}
      onPointerUp={() => (last.current = null)}
      onPointerCancel={() => (last.current = null)}
    >
      <Canvas resize={{ offsetSize: true }} flat frameloop="demand" dpr={[1, 1.5]} gl={{ alpha: true, antialias: true }} camera={{ fov: 28, position: [0, 0, 2.4] }} onCreated={(s) => { redraw.current = s.invalidate; }}>
        <Fit wide={wide} />
        <ambientLight intensity={ambient} />
        <directionalLight position={[-1.5, 2, 4]} intensity={sun} />
        {shine && (
          <Environment resolution={128}>
            <Lightformer form="rect" intensity={0.4} position={[0, 0, 8]} scale={[12, 12, 1]} />
            <Lightformer form="rect" intensity={4} position={[-6, 3, 6]} rotation-y={Math.PI / 4} scale={[3, 9, 1]} />
            <Lightformer form="rect" intensity={4} position={[6, -3, 6]} rotation-y={-Math.PI / 4} scale={[3, 9, 1]} />
          </Environment>
        )}
        <group ref={group}>
          <Suspense fallback={null}>{children}</Suspense>
        </group>
      </Canvas>
    </div>
  );
}