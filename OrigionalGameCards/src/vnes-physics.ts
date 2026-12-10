import RAPIER from '@dimforge/rapier2d-compat';
import type {
  BodyId,
  PhysicsAPI,
  PhysicsBodyOptions,
  PhysicsBodyState,
  RaycastResult,
} from './card-sdk';

export interface PhysicsController extends PhysicsAPI {
  init(): Promise<void>;
  dispose(): void;
}

interface BodyMeta {
  id: BodyId;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  shape: 'rect' | 'circle' | 'polygon';
  w: number;
  h: number;
  r: number;
  isStatic: boolean;
  isSensor: boolean;
  tag?: string;
}

const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 4;

export function createPhysicsController(): PhysicsController {
  let world: RAPIER.World | null = null;
  let eventQueue: RAPIER.EventQueue | null = null;
  let accumulator = 0;
  let nextId = 1;

  const bodies = new Map<BodyId, BodyMeta>();
  const colliderToBodyId = new Map<number, BodyId>();
  const listeners = new Set<(aId: BodyId, bId: BodyId, aTag?: string, bTag?: string) => void>();

  const createWorld = (gx = 0, gy = 0) => {
    eventQueue?.free();
    world?.free();
    bodies.clear();
    colliderToBodyId.clear();
    world = new RAPIER.World({ x: gx, y: gy });
    world.timestep = FIXED_DT;
    eventQueue = new RAPIER.EventQueue(true);
    accumulator = 0;
    nextId = 1;
  };

  return {
    async init(): Promise<void> {
      await RAPIER.init();
      createWorld(0, 0);
    },

    reset(gravityX = 0, gravityY = 0): void {
      // 只重建世界和刚体；onCollision 注册的回调属于游戏逻辑，保留（dispose() 时才清空）
      createWorld(gravityX, gravityY);
    },

    createBody(opts: PhysicsBodyOptions): BodyId {
      if (!world) throw new Error('[VNES_CP Physics] Rapier2D 尚未初始化');

      const id = nextId++;
      const isStatic = Boolean(opts.isStatic);
      const bodyDesc = isStatic ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic();
      bodyDesc.setTranslation(opts.x, opts.y);
      if (opts.rotation !== undefined) bodyDesc.setRotation(opts.rotation);
      if (opts.fixedRotation) bodyDesc.lockRotations();
      if (opts.drag !== undefined) bodyDesc.setLinearDamping(Math.max(0, opts.drag));
      if (opts.ccd) bodyDesc.setCcdEnabled(true);

      const body = world.createRigidBody(bodyDesc);
      const w = opts.w ?? 16;
      const h = opts.h ?? 16;
      const r = opts.r ?? 8;

      let colDesc: RAPIER.ColliderDesc | null = null;
      if (opts.shape === 'circle') {
        colDesc = RAPIER.ColliderDesc.ball(r);
      } else if (opts.shape === 'polygon' && opts.vertices && opts.vertices.length >= 6) {
        colDesc = RAPIER.ColliderDesc.convexHull(new Float32Array(opts.vertices));
      }
      if (!colDesc) {
        colDesc = RAPIER.ColliderDesc.cuboid(w * 0.5, h * 0.5);
      }

      colDesc.setRestitution(Math.max(0, Math.min(1, opts.restitution ?? 0.2)));
      colDesc.setSensor(Boolean(opts.isSensor));
      colDesc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
      if (opts.mass && opts.mass > 0 && !isStatic) {
        colDesc.setMass(opts.mass);
      }

      const collider = world.createCollider(colDesc, body);
      bodies.set(id, {
        id,
        body,
        collider,
        shape: opts.shape,
        w,
        h,
        r,
        isStatic,
        isSensor: Boolean(opts.isSensor),
        tag: opts.tag,
      });
      colliderToBodyId.set(collider.handle, id);
      return id;
    },

    removeBody(id: BodyId): void {
      const meta = bodies.get(id);
      if (!meta || !world) return;
      colliderToBodyId.delete(meta.collider.handle);
      world.removeRigidBody(meta.body);
      bodies.delete(id);
    },

    getBody(id: BodyId): PhysicsBodyState | null {
      const meta = bodies.get(id);
      if (!meta) return null;
      const pos = meta.body.translation();
      const vel = meta.body.linvel();
      return {
        id: meta.id,
        x: pos.x,
        y: pos.y,
        vx: vel.x,
        vy: vel.y,
        rotation: meta.body.rotation(),
        angVel: meta.body.angvel(),
        shape: meta.shape,
        w: meta.w,
        h: meta.h,
        r: meta.r,
        isStatic: meta.isStatic,
        isSensor: meta.isSensor,
        tag: meta.tag,
      };
    },

    setPosition(id: BodyId, x: number, y: number): void {
      const meta = bodies.get(id);
      meta?.body.setTranslation({ x, y }, true);
    },

    setVelocity(id: BodyId, vx: number, vy: number): void {
      const meta = bodies.get(id);
      if (meta && !meta.isStatic) {
        meta.body.setLinvel({ x: vx, y: vy }, true);
      }
    },

    applyImpulse(id: BodyId, ix: number, iy: number): void {
      const meta = bodies.get(id);
      if (meta && !meta.isStatic) {
        meta.body.applyImpulse({ x: ix, y: iy }, true);
      }
    },

    step(dt: number): void {
      if (!world || !eventQueue) return;
      accumulator += Math.max(0, Math.min(dt, 0.1));
      let substeps = 0;
      while (accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS) {
        world.step(eventQueue);
        eventQueue.drainCollisionEvents((h1, h2, started) => {
          if (!started) return;
          const idA = colliderToBodyId.get(h1);
          const idB = colliderToBodyId.get(h2);
          if (idA === undefined || idB === undefined) return;
          const metaA = bodies.get(idA);
          const metaB = bodies.get(idB);
          if (!metaA || !metaB) return;
          for (const cb of listeners) {
            cb(idA, idB, metaA.tag, metaB.tag);
          }
        });
        accumulator -= FIXED_DT;
        substeps++;
      }
    },

    onCollision(cb): () => void {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },

    raycast(x1: number, y1: number, x2: number, y2: number, ignoreTag?: string): RaycastResult {
      if (!world) return { hit: false };
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 1e-6) return { hit: false };

      const ray = new RAPIER.Ray({ x: x1, y: y1 }, { x: dx / len, y: dy / len });
      const hit = world.castRay(ray, len, true, undefined, undefined, undefined, undefined, (col) => {
        if (col.isSensor()) return false;
        if (ignoreTag) {
          const id = colliderToBodyId.get(col.handle);
          const meta = id !== undefined ? bodies.get(id) : undefined;
          if (meta?.tag === ignoreTag) return false;
        }
        return true;
      });

      if (!hit) return { hit: false };
      const hitId = colliderToBodyId.get(hit.collider.handle);
      const hitMeta = hitId !== undefined ? bodies.get(hitId) : undefined;
      return {
        hit: true,
        bodyId: hitId,
        x: x1 + (dx / len) * hit.timeOfImpact,
        y: y1 + (dy / len) * hit.timeOfImpact,
        tag: hitMeta?.tag,
      };
    },

    dispose(): void {
      listeners.clear();
      bodies.clear();
      colliderToBodyId.clear();
      eventQueue?.free();
      world?.free();
      eventQueue = null;
      world = null;
    },
  };
}