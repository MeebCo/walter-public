// Turn Bailey's motions into three.js animation clips for one Meebit model.
//
// Each motion frame says how far each listed bone has turned from the T-pose, in the Meebit's own space (glTF axes,
// already converted by tools/build_motions.mjs). To pose a bone: its rest orientation in model space, turned by the
// motion's rotation, then made local to its posed parent. Bones the motion doesn't list keep their rest pose
// relative to their parent. This is meebits-kit's motion.py, in three.js.
import {
  AnimationClip,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
} from '../vendor/three/build/three.module.min.js';

const ARM_LENGTH = { female: 0.336, male: 0.37, visitor: 0.652 }; // shoulder to wrist, metres

// The model must not have a parent yet, so its world space is its model space.
export function bodyType(model) {
  model.updateMatrixWorld(true);
  const shoulder = model.getObjectByName('upperarm_l');
  const hand = model.getObjectByName('hand_l');
  if (!shoulder || !hand) return 'male';
  const arm = new Vector3()
    .setFromMatrixPosition(shoulder.matrixWorld)
    .distanceTo(new Vector3().setFromMatrixPosition(hand.matrixWorld));
  let best = 'male';
  for (const type of Object.keys(ARM_LENGTH)) {
    if (Math.abs(ARM_LENGTH[type] - arm) < Math.abs(ARM_LENGTH[best] - arm)) best = type;
  }
  return best;
}

export function buildClips(model, pack) {
  model.updateMatrixWorld(true);
  const rest = new Map();
  model.traverse((o) => rest.set(o, o.getWorldQuaternion(new Quaternion())));

  const bones = pack.bones.map((name) => {
    const bone = model.getObjectByName(name);
    if (!bone) throw new Error(`The model has no bone called ${name}`);
    return bone;
  });
  const index = new Map(bones.map((b, i) => [b, i]));
  const pelvis = model.getObjectByName('pelvis');
  const pelvisRest = new Vector3().setFromMatrixPosition(pelvis.matrixWorld);
  const pelvisParentInverse = pelvis.parent.matrixWorld.clone().invert();

  const clips = {};
  const info = {};
  for (const [name, clip] of Object.entries(pack.clips)) {
    const n = clip.frames;
    const times = new Float32Array(n);
    for (let f = 0; f < n; f++) times[f] = f / clip.fps;
    const rot = bones.map(() => new Float32Array(n * 4));
    const pos = new Float32Array(n * 3);
    const motion = new Quaternion();
    const local = new Quaternion();
    const point = new Vector3();

    for (let f = 0; f < n; f++) {
      const posed = new Map();
      const poseOf = (o) => {
        if (!o || !rest.has(o)) return new Quaternion();
        if (posed.has(o)) return posed.get(o);
        let q;
        const i = index.get(o);
        if (i !== undefined) {
          const k = (f * bones.length + i) * 4;
          motion.set(clip.q[k], clip.q[k + 1], clip.q[k + 2], clip.q[k + 3]).normalize();
          q = motion.clone().multiply(rest.get(o));
        } else if (o.parent && rest.has(o.parent)) {
          q = poseOf(o.parent).clone().multiply(rest.get(o.parent).clone().invert()).multiply(rest.get(o));
        } else {
          q = rest.get(o).clone();
        }
        posed.set(o, q);
        return q;
      };
      bones.forEach((bone, i) => {
        const parent = bone.parent && rest.has(bone.parent) ? poseOf(bone.parent) : new Quaternion();
        local.copy(parent).invert().multiply(poseOf(bone));
        const out = rot[i];
        const o = f * 4;
        if (f > 0) {
          const dot = out[o - 4] * local.x + out[o - 3] * local.y + out[o - 2] * local.z + out[o - 1] * local.w;
          if (dot < 0) local.set(-local.x, -local.y, -local.z, -local.w);
        }
        out[o] = local.x;
        out[o + 1] = local.y;
        out[o + 2] = local.z;
        out[o + 3] = local.w;
      });
      point.set(clip.p[f * 3], clip.p[f * 3 + 1], clip.p[f * 3 + 2]).add(pelvisRest).applyMatrix4(pelvisParentInverse);
      pos.set([point.x, point.y, point.z], f * 3);
    }

    const tracks = bones.map((bone, i) => new QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, rot[i]));
    tracks.push(new VectorKeyframeTrack(`${pelvis.name}.position`, times, pos));
    clips[name] = new AnimationClip(name, (n - 1) / clip.fps, tracks);
    info[name] = { loop: clip.loop, travel: clip.travel, speed: clip.speed };
  }
  return { clips, info };
}
