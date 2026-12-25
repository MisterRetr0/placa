/**
 * El carro que se ve: cáscara, ejes, motores, ruedas y centro de masa, más el contorno ideal : )
 *
 * Todo va en las coordenadas del chasis del modelo: x adelante, y arriba, z a la derecha y el
 * origen en el eje motriz.
 */
import { SUSPENSION, TRACK_WIDTH, WHEEL_RADIUS } from '@placa/physics';
import { FILM_GLSL, RadiographicMaterial } from '@placa/render';
import {
  BufferGeometry,
  CylinderGeometry,
  EdgesGeometry,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  LineSegments,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { LabStage } from '../../lab.js';

/** Radio de las ruedas locas, en m. */
const CASTER = 0.07;
/** Centro de la cáscara respecto al eje: va de −0.06 a 0.24 m. */
const SHELL_Y = 0.09;
/** Altura del eje sobre el suelo en reposo, para el contorno ideal. */
export const RIDE = SUSPENSION - 0.02;

const LINE_VERTEX = /* glsl */ `
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const LINE_FRAGMENT = /* glsl */ `
${FILM_GLSL}
uniform float uLight;
void main() { gl_FragColor = expose(uLight, 0.0); }
`;

export function lineMaterial(stage: LabStage, light: number): ShaderMaterial {
  const material = new ShaderMaterial({
    vertexShader: LINE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    uniforms: { ...stage.film.uniforms, uLight: { value: light } },
  });
  stage.film.adopt(material);
  return material;
}

export interface Wheel {
  /** Se mueve con la suspensión. */
  readonly group: Group;
  /** Gira con la rueda. */
  readonly spin: Group;
  /** Tiñe la rueda, de 0 a 1. */
  setDye(level: number): void;
}

export interface Car {
  readonly root: Group;
  /** Las motrices, izquierda y derecha. */
  readonly wheels: readonly [Wheel, Wheel];
  /** Coloca ruedas según cuánto se comprimió cada apoyo (m), en el orden del modelo. */
  suspend(travel: readonly [number, number, number, number]): void;
  /** Lleva la marca del centro de masa a su sitio; `drop` es su altura sobre el suelo (m). */
  balance(forward: number, height: number, mass: number, drop: number, up: Group): void;
  dispose(): void;
}

export function createCar(stage: LabStage): Car {
  const owned: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(resource: T): T => {
    owned.push(resource);
    return resource;
  };
  const skin = (options: ConstructorParameters<typeof RadiographicMaterial>[1]) =>
    keep(new RadiographicMaterial(stage.film, options));

  const root = new Group();
  const shell = keep(new RoundedBoxGeometry(1, 0.3, 0.52, 4, 0.11));
  const body = stage.createBody({
    geometry: shell,
    layers: [],
    core: 0,
    shell: { base: 0.035, rim: 0.75 },
  });
  body.position.y = SHELL_Y;
  root.add(body);

  // Lo de adentro: el eje, un motor por rueda y la electrónica.
  const bone = skin({ base: 0.09, rim: 0.55, power: 2 });
  const axle = keep(new CylinderGeometry(0.02, 0.02, TRACK_WIDTH, 12).rotateX(Math.PI / 2));
  const motor = keep(new CylinderGeometry(0.065, 0.065, 0.17, 20).rotateX(Math.PI / 2));
  const pack = keep(new RoundedBoxGeometry(0.3, 0.09, 0.2, 3, 0.035));
  root.add(new Mesh(axle, bone));
  for (const side of [-1, 1]) {
    const mesh = new Mesh(motor, bone);
    mesh.position.z = side * 0.14;
    root.add(mesh);
  }
  const battery = new Mesh(pack, bone);
  battery.position.set(-0.22, 0.04, 0);
  // Una lucecita al frente, para saber hacia dónde mira : )
  const nose = new Mesh(keep(new SphereGeometry(0.035, 16, 12)), skin({ base: 0.5, rim: 0.4 }));
  nose.position.set(0.43, 0.1, 0);
  root.add(battery, nose);

  const tire = keep(new TorusGeometry(WHEEL_RADIUS - 0.04, 0.04, 14, 48));
  const stain = keep(new TorusGeometry(WHEEL_RADIUS - 0.04, 0.03, 10, 48));
  const spoke = keep(new CylinderGeometry(0.012, 0.012, 2 * (WHEEL_RADIUS - 0.06), 8));
  const hub = keep(new SphereGeometry(0.045, 16, 12));
  const rubber = (): RadiographicMaterial => skin({ base: 0.1, rim: 0.85 });

  function createWheel(side: number): Wheel {
    const group = new Group();
    const spin = new Group();
    const wall = rubber();
    const ink = skin({ base: 0, rim: 0, power: 1.4, pigment: true });
    const color = new Mesh(stain, ink);
    color.renderOrder = 2;
    color.visible = false;
    spin.add(new Mesh(tire, wall), new Mesh(hub, bone), color);
    for (let i = 0; i < 3; i++) {
      const bar = new Mesh(spoke, bone);
      bar.rotation.z = (i * Math.PI) / 3;
      spin.add(bar);
    }
    group.position.z = (side * TRACK_WIDTH) / 2;
    group.add(spin);
    root.add(group);
    return {
      group,
      spin,
      setDye(level) {
        wall.dye = level;
        ink.dye = level;
        for (const [name, share] of [
          ['uBase', 0.55],
          ['uRim', 0.35],
        ] as const) {
          const uniform = ink.uniforms[name];
          if (uniform) uniform.value = share * level;
        }
        color.visible = level > 0;
      },
    };
  }
  const wheels = [createWheel(-1), createWheel(1)] as const;

  const roller = keep(new SphereGeometry(CASTER, 20, 14));
  const stem = keep(new CylinderGeometry(0.014, 0.014, 1, 8));
  function createCaster(x: number): { ball: Mesh; leg: Mesh } {
    const ball = new Mesh(roller, bone);
    const leg = new Mesh(stem, bone);
    ball.position.x = leg.position.x = x;
    root.add(ball, leg);
    return { ball, leg };
  }
  const casters = [createCaster(0.45), createCaster(-0.45)] as const;

  // Centro de masa: la esfera dentro del carro y la plomada hasta el suelo.
  const weight = new Mesh(
    keep(new SphereGeometry(1, 24, 16)),
    skin({ base: 0.5, rim: 0.45, power: 1.6 }),
  );
  const mast = new Mesh(stem, bone);
  root.add(weight, mast);
  const plumbPoints = keep(new BufferGeometry());
  const plumb = new Float32BufferAttribute(new Float32Array(6), 3);
  plumbPoints.setAttribute('position', plumb);
  const thread = new LineSegments(plumbPoints, keep(lineMaterial(stage, 0.45)));
  thread.frustumCulled = false;

  return {
    root,
    wheels,
    suspend([left, right, front, rear]) {
      wheels[0].group.position.y = -(SUSPENSION - left) + WHEEL_RADIUS;
      wheels[1].group.position.y = -(SUSPENSION - right) + WHEEL_RADIUS;
      for (const [{ ball, leg }, travel] of [
        [casters[0], front],
        [casters[1], rear],
      ] as const) {
        const y = -(SUSPENSION - travel) + CASTER;
        ball.position.y = y;
        const top = SHELL_Y - 0.12;
        leg.position.y = (top + y) / 2;
        leg.scale.y = Math.max(0.01, top - y);
      }
    },
    balance(forward, height, mass, drop, up) {
      // El volumen crece con la masa, así que el radio va con la raíz cúbica.
      weight.scale.setScalar(0.04 * Math.cbrt(mass / 10) + 0.012);
      weight.position.set(forward, height, 0);
      mast.position.set(forward, height / 2, 0);
      mast.scale.y = Math.max(0.001, Math.abs(height));
      const at = weight.getWorldPosition(up.position);
      plumb.setXYZ(0, at.x, at.y, at.z);
      plumb.setXYZ(1, at.x, at.y - Math.max(0, drop), at.z);
      plumb.needsUpdate = true;
      if (thread.parent !== root.parent) root.parent?.add(thread);
    },
    dispose() {
      body.dispose();
      root.removeFromParent();
      thread.removeFromParent();
      for (const resource of owned) resource.dispose();
    },
  };
}

export interface Ghost {
  readonly lines: LineSegments;
  dispose(): void;
}

/** El contorno de la cinemática ideal: solo aristas, tenue y sin interior. */
export function createGhost(stage: LabStage): Ghost {
  const points: number[] = [];
  const push = (geometry: BufferGeometry, y: number, z = 0): void => {
    const edges = new EdgesGeometry(geometry, 20);
    const at = edges.getAttribute('position');
    for (let i = 0; i < at.count; i++) points.push(at.getX(i), at.getY(i) + y, at.getZ(i) + z);
    edges.dispose();
    geometry.dispose();
  };
  push(new BoxGeometry(1, 0.3, 0.52), SHELL_Y);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 32; i++) {
      for (const k of [i, i + 1]) {
        const angle = (k / 32) * Math.PI * 2;
        points.push(
          Math.cos(angle) * WHEEL_RADIUS,
          WHEEL_RADIUS - RIDE + Math.sin(angle) * WHEEL_RADIUS,
          (side * TRACK_WIDTH) / 2,
        );
      }
    }
  }
  // Una flecha en la tapa: hacia dónde debería ir.
  const top = SHELL_Y + 0.15;
  points.push(0.15, top, -0.12, 0.38, top, 0, 0.38, top, 0, 0.15, top, 0.12);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  const material = lineMaterial(stage, 0.3);
  const lines = new LineSegments(geometry, material);
  return {
    lines,
    dispose() {
      lines.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
