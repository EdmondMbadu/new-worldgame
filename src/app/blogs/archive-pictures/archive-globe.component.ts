import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  AfterViewInit,
  inject,
  viewChild,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { geoEquirectangular, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';

// Representative points for the places in archivePictures.countries, not photo locations.
const places = [
  [-4, 40],
  [2, 47],
  [10, 51],
  [-1, 52],
  [-8, 53],
  [20, 52],
  [44, 42],
  [24, 55],
  [31, 49],
  [35, -6],
  [8, 9],
  [-1, 7],
  [12, 5],
  [30, 15],
  [31, 7],
  [-14, 14],
  [-6, 7],
  [38, 0],
  [32, 1],
  [30, -19],
  [25, -30],
  [23, -3],
  [15, -1],
  [36, -17],
  [12, -1],
  [1, 9],
  [-72, 19],
  [-106, 56],
  [-102, 23],
  [-86, 15],
  [-66, 7],
  [105, 35],
  [114, 22],
  [108, 16],
  [104, 1],
  [101, 15],
  [138, 36],
  [174, -41],
  [134, -25],
  [79, 22],
  [69, 30],
  [90, 24],
  [35, 32],
  [54, 24],
  [45, 24],
  [84, 28],
  [35, 39],
  [-98, 39],
];

const rad = Math.PI / 180;
function point([lon, lat]: number[]) {
  const r = Math.cos(lat * rad);
  return [r * Math.sin(lon * rad), Math.sin(lat * rad), r * Math.cos(lon * rad)];
}

// Rasterize the Lab's existing map once. Only rotate the sampled points per frame.
async function landPoints(signal: AbortSignal) {
  const response = await fetch('/assets/maps/countries-50m.json', { signal });
  const topology: Topology = await response.json();
  const mask = document.createElement('canvas');
  mask.width = 720;
  mask.height = 360;
  const ctx = mask.getContext('2d')!;
  const projection = geoEquirectangular()
    .translate([360, 180])
    .scale(360 / Math.PI);
  geoPath(projection, ctx)(feature(topology, topology.objects['countries']));
  ctx.fill();
  const pixels = ctx.getImageData(0, 0, 720, 360).data;
  const dots: number[][] = [];
  for (let lat = -84; lat <= 84; lat += 1.5) {
    for (let lon = -180; lon < 180; lon += 1.5 / Math.cos(lat * rad)) {
      const offset = (180 - lat * 2) * 720 + Math.floor(360 + lon * 2);
      if (pixels[offset * 4 + 3] > 100) dots.push(point([lon, lat]));
    }
  }
  return dots;
}

@Component({
  selector: 'app-archive-globe',
  imports: [TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <canvas #earth width="900" height="900" aria-hidden="true"></canvas>
    <button
      type="button"
      (click)="toggle()"
      [attr.aria-label]="(paused ? 'archivePictures.rotate' : 'archivePictures.pause') | translate"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        @if (paused) {
          <path d="M6 4 20 12 6 20Z" />
        } @else {
          <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
        }
      </svg>
    </button>
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      aspect-ratio: 1;
    }
    canvas {
      width: 100%;
      height: 100%;
      border-radius: 50%;
      touch-action: pan-y;
      cursor: grab;
      background: radial-gradient(circle at 32% 27%, #24635e, #0f4244 48%, #082327 79%);
      box-shadow:
        inset 1px 1px 3px #9eecdc88,
        inset -14px -18px 50px #02191b99,
        0 0 70px #61d8bf26;
    }
    canvas:active {
      cursor: grabbing;
    }
    button {
      position: absolute;
      bottom: 0;
      left: 6%;
      background: #092f31bb;
      border: 1px solid #ffffff50;
      color: white;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      display: grid;
      place-items: center;
    }
    button:hover {
      background: #18625b;
    }
    button:focus-visible {
      outline-color: white;
    }
    svg {
      width: 16px;
      height: 16px;
      fill: currentColor;
    }
  `,
})
export class ArchiveGlobeComponent implements AfterViewInit, OnDestroy {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('earth');
  private readonly zone = inject(NgZone);
  private readonly abort = new AbortController();
  private readonly pins = places.map(point);
  private land: number[][] = [];
  private observer?: IntersectionObserver;
  private visible = false;
  private rotation = -12 * rad;
  private dragX?: number;
  private frame = 0;
  paused = matchMedia('(prefers-reduced-motion: reduce)').matches;

  ngAfterViewInit() {
    this.zone.runOutsideAngular(() => {
      const el = this.canvas().nativeElement;
      const signal = this.abort.signal;
      this.observer = new IntersectionObserver(([entry]) => {
        this.visible = entry.isIntersecting;
        this.animate();
      });
      this.observer.observe(el);
      el.addEventListener(
        'pointerdown',
        (e) => {
          el.setPointerCapture(e.pointerId);
          this.dragX = e.clientX;
          cancelAnimationFrame(this.frame);
        },
        { signal },
      );
      el.addEventListener(
        'pointermove',
        (e) => {
          if (this.dragX === undefined) return;
          this.rotation += ((e.clientX - this.dragX) * 3) / el.clientWidth;
          this.dragX = e.clientX;
          this.draw();
        },
        { signal },
      );
      el.addEventListener(
        'lostpointercapture',
        () => {
          this.dragX = undefined;
          this.animate();
        },
        { signal },
      );
      this.draw();
      landPoints(signal)
        .then((points) => {
          if (!signal.aborted) {
            this.land = points;
            this.draw();
          }
        })
        .catch(() => {
          /* Keep the graticule and participant markers if offline. */
        });
    });
  }

  toggle() {
    this.paused = !this.paused;
    this.zone.runOutsideAngular(() => this.animate());
  }

  private animate() {
    cancelAnimationFrame(this.frame);
    if (this.paused || !this.visible || this.dragX !== undefined || this.abort.signal.aborted) return;
    let time = performance.now();
    const step = (now: number) => {
      if (now - time >= 32) {
        this.rotation -= Math.min(now - time, 80) * 0.000055;
        time = now;
        this.draw();
      }
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  private draw() {
    const ctx = this.canvas().nativeElement.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 450, 450);
    ctx.clearRect(-450, -450, 900, 900);
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = '#b1fbea21';
    for (let i = -4; i <= 4; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.abs(Math.sin(this.rotation + (i * Math.PI) / 9)) * 449, 449, 0, 0, 2 * Math.PI);
      ctx.stroke();
      const y = Math.sin((i * Math.PI) / 10) * 449;
      const x = Math.cos((i * Math.PI) / 10) * 449;
      ctx.beginPath();
      ctx.moveTo(-x, y);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    const c = Math.cos(this.rotation),
      s = Math.sin(this.rotation);
    for (const points of [this.land, this.pins]) {
      const marker = points === this.pins;
      ctx.fillStyle = marker ? '#ffd990' : '#88d7c5';
      ctx.beginPath();
      for (const [x, y, z] of points) {
        const depth = z * c - x * s;
        if (depth <= 0) continue;
        const u = (x * c + z * s) * 447;
        const v = -y * 447;
        const r = marker ? 6 : 1.9 + depth * 1.8;
        ctx.moveTo(u + r, v);
        ctx.arc(u, v, r, 0, Math.PI * 2);
      }
      if (marker) {
        ctx.strokeStyle = '#ffd27542';
        ctx.lineWidth = 16;
        ctx.stroke();
      }
      ctx.fill();
    }
  }

  ngOnDestroy() {
    this.abort.abort();
    this.observer?.disconnect();
    cancelAnimationFrame(this.frame);
  }
}
