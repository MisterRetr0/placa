/**
 * El freno de destellos: cuánto deja cambiar a la luz donde ya va y viene demasiado.
 *
 * Una película no ve un parpadeo rápido: ve su promedio, como las aspas de un ventilador en una
 * foto. Aquí igual. La escena se dibuja aparte y se parte en celdas de 8 px; cada celda lleva la
 * cuenta de sus vueltas de luminancia de casi 0.1, que es como cuenta los destellos WCAG 2.3.1.
 * Mientras son pocas, la imagen pasa intacta. Cuando se acercan a tres destellos por segundo,
 * esa zona se dibuja sobre su propio promedio: los cuerpos siguen nítidos y con su matiz, pero su
 * luz ya no se aparta lo bastante como para destellar :D
 *
 * Cuesta un dibujo aparte y cuatro pasadas: dos diminutas, de un punto por celda (la cuenta y la
 * zona que se frena), el promedio a media resolución y la copia al lienzo.
 *
 * Aproximaciones: el promedio es en los valores que van a la pantalla, no en luz lineal, igual que
 * en la película; y la luminancia usa la potencia 2.2 en vez de la curva sRGB exacta. Solo mira la
 * luminancia, no el destello rojo saturado. Es una defensa medida con
 * `scripts/measure-flashes.mjs`, no una garantía médica :C
 */
import {
  HalfFloatType,
  LinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';

/** Lado de una celda, en píxeles de CSS. */
const CELL = 8;
/** Tope de la cuenta: sin él, una zona muy agitada tardaría en volver a verse intacta. */
const MOST = 9;
/** Cuánto matiz conserva lo que se frena, de 0 a 1: el tinte se ve aunque su luz no cambie. */
const HUE = 0.5;

/**
 * Los límites del freno. Las vueltas son por segundo, y tres destellos son seis vueltas; los
 * márgenes son luminancia relativa, y un destello necesita 0.1.
 */
export const FLASH_BRAKE = {
  /** Luminancia que cuenta como una vuelta. */
  turn: 0.08,
  /** Vueltas desde las que una zona empieza a frenar. */
  calm: 2.5,
  /** Vueltas con las que ya frena del todo. */
  busy: 4.5,
  /** Cuánto se aparta de su promedio una zona frenada, hacia el cuerpo y hacia el fondo. */
  towardBody: 0.062,
  towardBackground: 0.015,
  /**
   * Segundos que tarda el promedio en ir hacia el cuerpo y en volver al fondo. Se limpia antes
   * de lo que se carga: así lo que pasa se ve pasar y no queda una mancha.
   */
  stain: 2,
  clear: 0.6,
} as const;

/** Un número escrito como lo quiere GLSL, siempre con punto. */
const glsl = (value: number): string => value.toFixed(3);

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Guarda por celda: último extremo bajo, último extremo alto, rumbo y vueltas recientes. */
const COUNT = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tCount;
uniform vec2 uCell; // tamaño de una celda, de 0 a 1
uniform float uDt;
varying vec2 vUv;

void main() {
  vec3 sum = vec3(0.0);
  for (int y = 0; y < 4; y++) {
    for (int x = 0; x < 4; x++) {
      sum += texture2D(tScene, vUv + ((vec2(x, y) + 0.5) / 4.0 - 0.5) * uCell).rgb;
    }
  }
  float light = dot(pow(sum / 16.0, vec3(2.2)), vec3(0.2126, 0.7152, 0.0722));

  vec4 last = texture2D(tCount, vUv);
  float low = last.r;
  float top = last.g;
  float heading = last.b;
  float turns = last.a * exp(-uDt);
  if (heading <= 0.0) low = min(low, light);
  if (heading >= 0.0) top = max(top, light);
  // Un poco menos de 0.1: la celda con que se mide no cae justo sobre esta : )
  if (heading <= 0.0 && light - low >= ${glsl(FLASH_BRAKE.turn)}) {
    heading = 1.0;
    top = light;
    turns += 1.0;
  } else if (heading >= 0.0 && top - light >= ${glsl(FLASH_BRAKE.turn)}) {
    heading = -1.0;
    low = light;
    turns += 1.0;
  }
  gl_FragColor = vec4(low, top, heading, min(turns, ${glsl(MOST)}));
}
`;

/** Cuánto se frena cada zona, de 0 a 1, con la orilla difuminada para que no se vean celdas. */
const ZONE = /* glsl */ `
uniform sampler2D tCount;
uniform vec2 uCell;
varying vec2 vUv;

void main() {
  float sum = 0.0;
  float total = 0.0;
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      float weight = exp(-0.35 * float(x * x + y * y));
      float turns = texture2D(tCount, vUv + vec2(x, y) * uCell).a;
      sum += weight * smoothstep(${glsl(FLASH_BRAKE.calm)}, ${glsl(FLASH_BRAKE.busy)}, turns);
      total += weight;
    }
  }
  gl_FragColor = vec4(min(1.0, 1.8 * sum / total), 0.0, 0.0, 1.0);
}
`;

/** Lo que comparten las dos últimas pasadas: luminancia, y hacia qué lado están los cuerpos. */
const COMMON = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tVeil;
uniform bool uEmissive;
varying vec2 vUv;
float light(vec3 color) { return dot(pow(color, vec3(2.2)), vec3(0.2126, 0.7152, 0.0722)); }
bool towardBody(float gap) { return uEmissive ? gap > 0.0 : gap < 0.0; }
`;

/** El promedio de cada punto. */
const VEIL = /* glsl */ `
${COMMON}
uniform float uDt;
void main() {
  vec3 now = texture2D(tScene, vUv).rgb;
  vec3 veil = texture2D(tVeil, vUv).rgb;
  float time = towardBody(light(now) - light(veil)) ? ${glsl(FLASH_BRAKE.stain)} : ${glsl(FLASH_BRAKE.clear)};
  gl_FragColor = vec4(mix(veil, now, 1.0 - exp(-uDt / time)), 1.0);
}
`;

/** Lo que se ve. */
const SHOW = /* glsl */ `
${COMMON}
uniform sampler2D tCount;
void main() {
  vec3 now = texture2D(tScene, vUv).rgb;
  float busy = texture2D(tCount, vUv).r;
  if (busy > 0.0) {
    // El cuerpo sigue nítido sobre su velo, pero sin apartarse más de lo permitido : )
    vec3 veil = texture2D(tVeil, vUv).rgb;
    float base = light(veil);
    float gap = light(now) - base;
    bool body = towardBody(gap);
    float room = body ? ${glsl(FLASH_BRAKE.towardBody)} : ${glsl(FLASH_BRAKE.towardBackground)};
    float share = min(1.0, room / max(abs(gap), 1e-4));
    float target = base + share * gap;
    // El matiz se queda aunque la luz se frene: así se ve quién cruzó el umbral :D
    // Al oscurecer, el color baja con la luz; al aclarar no crece, o el pardo de un cuerpo
    // cualquiera se volvería naranja y parecería teñido :o
    float before = pow(max(base + gap, 1e-4), 1.0 / 2.2);
    float gray = pow(target, 1.0 / 2.2);
    vec3 tinted = max(vec3(gray) + (now - before) * min(1.0, gray / before), 0.0);
    // Un rojo puro no llega a ser tan claro: se le mezcla el gris justo para que quepa : )
    float peak = max(tinted.r, max(tinted.g, tinted.b));
    if (peak > 1.0) tinted = mix(vec3(gray), tinted, (1.0 - gray) / (peak - gray));
    vec3 calm = mix(mix(veil, now, share), tinted, body ? ${glsl(HUE)} : 0.0);
    calm *= pow(target / max(light(calm), 1e-4), 1.0 / 2.2);
    now = mix(now, calm, busy);
  }
  gl_FragColor = vec4(now, 1.0);
}
`;

// Medio flotante: con ocho bits, un cambio lento se atasca a medio camino :o
const createTarget = (): WebGLRenderTarget =>
  new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    depthBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
  });

/** Dos lienzos que se turnan: uno se lee mientras el otro se escribe. */
class Pair {
  readonly targets: [WebGLRenderTarget, WebGLRenderTarget];
  constructor() {
    this.targets = [createTarget(), createTarget()];
  }
  get last(): Texture {
    return this.targets[0].texture;
  }
  swap(): void {
    this.targets.reverse();
  }
  setSize(width: number, height: number): void {
    for (const target of this.targets) target.setSize(width, height);
  }
  dispose(): void {
    for (const target of this.targets) target.dispose();
  }
}

/** Dibuja la escena cuidando que ninguna zona destelle de más. */
export class FlashGuard {
  private readonly scene: WebGLRenderTarget;
  private readonly count = new Pair();
  private readonly zone = createTarget();
  private readonly veil = new Pair();
  private fresh = true;
  /** Sin medio flotante no hay dónde llevar la cuenta. */
  private readonly able: boolean;
  private readonly camera = new OrthographicCamera();
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly uniforms = {
    tScene: { value: null as Texture | null },
    tCount: { value: null as Texture | null },
    tVeil: { value: null as Texture | null },
    uCell: { value: new Vector2(1, 1) },
    uDt: { value: 0 },
    uEmissive: { value: true },
  };
  private readonly counter = this.pass(COUNT);
  private readonly zoner = this.pass(ZONE);
  private readonly veiler = this.pass(VEIL);
  private readonly shower = this.pass(SHOW);

  constructor(
    private readonly renderer: WebGLRenderer,
    samples = 0,
  ) {
    this.scene = new WebGLRenderTarget(1, 1, { samples });
    this.quad.frustumCulled = false;
    this.able =
      renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float');
    // Es raro en WebGL2, pero mejor avisar que dejar la pantalla en negro :C
    if (!this.able) console.warn('Placa: esta gráfica no permite frenar los destellos.');
  }

  /** Tamaño en píxeles de CSS y cuántos píxeles reales vale cada uno. */
  resize(width: number, height: number, ratio: number): void {
    const wide = Math.floor(width * ratio);
    const high = Math.floor(height * ratio);
    this.scene.setSize(wide, high);
    // El promedio ya es borroso: a la mitad se ve igual y cuesta la cuarta parte : )
    this.veil.setSize(Math.ceil(wide / 2), Math.ceil(high / 2));
    const across = Math.ceil(width / CELL);
    const down = Math.ceil(height / CELL);
    this.count.setSize(across, down);
    this.zone.setSize(across, down);
    this.fresh = true;
    this.uniforms.uCell.value.set(1 / across, 1 / down);
  }

  /** Dibuja la escena en el lienzo. `dt` son los segundos de reloj desde el cuadro anterior. */
  render(scene: Scene, camera: Camera, dt: number): void {
    const { renderer, uniforms } = this;
    if (!this.able) {
      renderer.render(scene, camera);
      return;
    }
    uniforms.uDt.value = dt;
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);
    uniforms.tScene.value = this.scene.texture;
    uniforms.tCount.value = this.count.last;
    this.draw(this.counter, this.count.targets[1]);
    this.count.swap();
    uniforms.tCount.value = this.count.last;
    this.draw(this.zoner, this.zone);
    uniforms.tCount.value = this.zone.texture;
    // Sin pasado, la escena de ahora hace de promedio.
    uniforms.tVeil.value = this.fresh ? this.scene.texture : this.veil.last;
    this.fresh = false;
    this.draw(this.veiler, this.veil.targets[1]);
    this.veil.swap();
    uniforms.tVeil.value = this.veil.last;
    this.draw(this.shower, null);
  }

  /** Cambió la placa: el velo de la anterior ya no vale. `emissive`, si los cuerpos suman luz. */
  setPlate(emissive: boolean): void {
    this.uniforms.uEmissive.value = emissive;
    this.fresh = true;
  }

  dispose(): void {
    this.scene.dispose();
    this.count.dispose();
    this.zone.dispose();
    this.veil.dispose();
    this.quad.geometry.dispose();
    for (const material of [this.counter, this.zoner, this.veiler, this.shower]) material.dispose();
  }

  private pass(fragmentShader: string): ShaderMaterial {
    return new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader,
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    });
  }

  private draw(material: ShaderMaterial, target: WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.camera);
  }
}
