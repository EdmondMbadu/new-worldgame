import * as T from 'three';
import { batch, box, cylinder, material, mesh } from './art';
import { random, type Mission } from './missions';
import { routePoint, roadWidth } from './routes';
import { vistaStation } from './cinematography';

/** Static scenery. Sample both the road and the shoulder in world space before
 * batching so every piece stays grounded on both route variants. */
export function routeLandmarks(m: Mission) {
  const group = new T.Group();
  const rng = random(m.seed + 182);
  const wood = material('#663922'), metal = material('#38434a', .54, .42);
  const lamp = material('#ffda85');
  lamp.emissive.set('#ff992f');
  lamp.emissiveIntensity = 2.8;
  const point = (station: number, offset: number, height = 0) => {
    const p = routePoint(m, station, false, offset);
    return new T.Vector3(p.x, p.y + height, p.z);
  };
  const up = new T.Vector3(0, 1, 0);
  function beam(a: T.Vector3, b: T.Vector3, width: number, mat: T.Material) {
    const c = a.clone().lerp(b, .5);
    const bar = box(group, mat, c.x, c.y, c.z, width, a.distanceTo(b), width);
    bar.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
  }
  const station = vistaStation(m);
  if (m.id === 0) {
    // Market colours on the departure road and at the trading post.
    const cloth = ['#f35c2e', '#ffbe37', '#18a99a', '#ffedbc'].map(c => material(c));
    for (const mat of cloth) mat.side = T.DoubleSide;
    for (const z of [24, 37, station - 12, station + 7, station + 23]) {
      const half = roadWidth(m, z) + 1.9;
      const a = point(z, -half), b = point(z, half);
      const top = Math.max(a.y, b.y, point(z, 0).y) + 6.3;
      for (const p of [a,b]) {
        beam(p.clone().setY(p.y - .8), p.clone().setY(top + .25), .15, wood);
        box(group, lamp, p.x, top + .28, p.z, .19, .28, .19);
      }
      const line = (u: number) => a.clone().lerp(b,u).setY(top - 3.8 * u * (1-u));
      for (let i = 0; i < 20; i++) {
        const p = line(i/20), q = line((i+1)/20);
        beam(p,q,.032,wood);
        const tip = p.clone().lerp(q,.6);
        tip.y -= .58 + rng() * .21;
        tip.z += rng() * .32;
        const flag = new T.BufferGeometry().setFromPoints([p, q, tip]);
        flag.computeVertexNormals();
        mesh(flag,cloth[i % 4],group);
      }
    }
  } else if (m.id === 1) {
    // Feathery crowns arching over the track at the edge of the rain forest.
    const leaves = [material('#386d38'), material('#76a33a'), material('#195846')];
    for (const leaf of leaves) leaf.side = T.DoubleSide;
    for (const z of [22, 31, 50, 95, 215, station - 12, station - 6, station + 8, 927]) {
      for (const sign of [-1,1]) {
        const p = point(z + rng() * 4, sign * (roadWidth(m,z) + 3 + rng() * 2));
        const h = 10 + rng() * 6;
        const crown = p.clone().add(new T.Vector3(-sign * 1.8,h,0));
        const stem = cylinder(group,wood,p.x-sign*.9,p.y+h*.5-1,p.z,.21,.39,h+2);
        stem.rotation.z = sign * Math.atan2(1.8,h);
        for (let i=0; i<14; i++) {
          const angle = i * 2.4, r = 4.5 + rng()*2, fall = rng()*4;
          const dx = Math.cos(angle), dz = Math.sin(angle);
          const pts: T.Vector3[] = [];
          for (let j=0; j<9; j++) {
            const t = j/9;
            const mid = (u: number) => new T.Vector3(crown.x + r*u*dx,
              crown.y + 1.8 * Math.sin(Math.PI*u) - fall*u*u, crown.z + r*u*dz);
            for (const dir of [-1,1]) {
              const w = Math.sin((t+.05)*Math.PI)*dir*.77;
              pts.push(mid(t),mid(t+1/9),mid(t+.16).add(new T.Vector3(dz*w,-.38,-dx*w)));
            }
          }
          const frond = new T.BufferGeometry().setFromPoints(pts);
          frond.computeVertexNormals();
          mesh(frond, leaves[i%3], group);
        }
      }
    }
  } else if (m.id === 2 && m.bridge) {
    const [start,end] = m.bridge;
    const ochre = material('#b04925');
    // Suspension ropes follow the actual plank deck, even on a curved approach.
    for (const z of m.bridge) {
      const deck = point(z,0);
      for (const sign of [-1,1]) {
        const x = deck.x + sign * 2.62;
        box(group,ochre,x,deck.y+1,z,.36,15,.42);
        box(group,lamp,x,deck.y+8.6,z,.34,.28,.34);
      }
      box(group,ochre,deck.x,deck.y+7.9,z,5.6,.52,.44);
    }
    for (const sign of [-1,1]) {
      let prev: T.Vector3 | undefined;
      for (let i=0;i<=30;i++) {
        const u=i/30;
        const deck=point(start+(end-start)*u,0,1.3);
        deck.x += sign*2.52;
        const cable=deck.clone().addScaledVector(up,1.2+5.6*(2*u-1)**2);
        if (prev) beam(prev,cable,.104,metal);
        if (i%2===0) beam(deck,cable,.045,metal);
        prev=cable;
      }
    }
  } else {
    // Highland relay beacons and the last line of pylons before the hospital.
    const relay = m.id === 3;
    if (relay) {
      // A chain of amber reflectors defines the outer lip in the fog.
      for (const ridge of m.ridges) {
        for (let delta=-62;delta<=62;delta+=5) {
          const s = ridge + delta;
          const p = point(s, -roadWidth(m,s) - .35);
          box(group, metal, p.x,p.y+.43,p.z,.105,1.22,.105);
          box(group, lamp, p.x,p.y+1.12,p.z,.18,.23,.18);
        }
      }
    }
    const paint = material(relay ? '#c64e34' : '#637382');
    const white = material('#e4ddc9');
    const sites = relay ? [92, m.ridges[1] + 4, 1080] : [58, 142, station, station+75];
    let previous: T.Vector3 | undefined;
    for (const z of sites) {
      const base = point(z, relay ? 29 : -25);
      const at = (h: number, dx=0, dz=0) => new T.Vector3(base.x+dx,base.y+h,base.z+dz);
      const h = relay ? 42 : 28;
      for (let i=0; i<7;i++) {
        const w = 2.7 - i*.33, y = i*h/7;
        const finish = i%2 && relay ? white : paint;
        for (const side of [-1,1]) {
          for (const d of [-1,1]) {
            const foot=at(y || -5,side*w,d*w);
            beam(foot, at(y+h/7,side*(w-.33),d*(w-.33)),.23,finish);
            beam(foot, at(y+h/7,-side*(w-.33),d*(w-.33)),.11,finish);
            beam(foot, at(y+h/7,side*(w-.33),-d*(w-.33)),.11,finish);
          }
        }
      }
      if (relay) {
        beam(at(h-1),at(h+5),.25,metal);
        box(group,lamp,base.x,base.y+h+5,base.z,.65,.9,.65);
        for (const d of [-1,1]) box(group,white,base.x+d*1.2,base.y+h-3,base.z,.46,3,.6);
      } else {
        for (const level of [h,h-5]) beam(at(level,-6),at(level,6),.48,metal);
        if (previous) {
          for (const dx of [-5,5]) {
            const a = previous.clone().add(new T.Vector3(dx,h,0));
            const b = at(h,dx);
            let p = a;
            for (let i=1;i<=14;i++) {
              const u=i/14, q=a.clone().lerp(b,u).addScaledVector(up,-18*u*(1-u));
              beam(p,q,.08,metal);
              p=q;
            }
          }
        }
        previous=base;
      }
    }
  }
  return batch(group);
}
