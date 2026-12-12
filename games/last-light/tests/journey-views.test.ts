import { describe, expect, it } from 'vitest';
import { Mesh, PerspectiveCamera, Vector3 } from 'three';
import { MISSIONS, missionVariant } from '../src/missions';
import { worldHeight } from '../src/routes';
import { OPENING_BEATS, OPENING_DURATION } from '../src/opening-story';
import { frameTruck, frameVista, vistaStation } from '../src/cinematography';
import { routeLandmarks } from '../src/landmarks';
import { disposeArt } from '../src/art';
import { CameraRig } from '../src/camera-rig';

describe('delivery cinematography', () => {
  it.each(MISSIONS)('keeps the $title preview above terrain on both roads', original => {
    for (const variant of [0,1]) {
      const m = missionVariant(original,variant);
      const eye = new Vector3(), aim = new Vector3();
      expect(vistaStation(m)).toBeGreaterThan(0);
      expect(vistaStation(m)).toBeLessThan(m.length);
      for (let time = OPENING_BEATS.road; time <= OPENING_BEATS.kit; time += .25) {
        frameVista(m,time,eye,aim);
        expect(eye.y - worldHeight(m,eye.x,eye.z)).toBeGreaterThan(1.5);
        expect(eye.distanceTo(aim)).toBeGreaterThan(5);
      }
    }
  });

  it.each(MISSIONS)('batches the $title landmarks into a small number of finite meshes', m => {
    try {
      const group = routeLandmarks(m);
      expect(group.children.length).toBeGreaterThan(0);
      expect(group.children.length).toBeLessThanOrEqual(7);
      for (const child of group.children) {
        const {geometry} = child as Mesh;
        geometry.computeBoundingSphere();
        expect(Number.isFinite(geometry.boundingSphere!.radius)).toBe(true);
      }
    } finally {
      disposeArt();
    }
  });

  it('lands on the chase camera before input and allows a higher angle', () => {
    const truck = new Vector3(0,1,0), forward = new Vector3(0,0,1);
    for (const portrait of [false,true]) {
      const rig = new CameraRig(), camera = new PerspectiveCamera();
      const eye = new Vector3(), aim = new Vector3();
      frameTruck(0, OPENING_DURATION, portrait, truck, forward, eye, aim);
      rig.finishIntro();
      const input = {dt:1/60, position:truck, heading:0, speed01:0, lookAhead:aim, portrait,
        reducedMotion:false, roadPulse:0, impact:0, phase:'ready', groundAt:()=>0};
      rig.update(input,camera);
      expect(camera.position.distanceTo(eye)).toBeLessThan(.001);
      for(let i=0; i<90;i++) rig.update({...input,highCamera:true},camera);
      expect(camera.position.y).toBeGreaterThan(eye.y+3);
    }
  });
});
