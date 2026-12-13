import { Component, Input } from '@angular/core';

const strokes = {
  publish: 'M13 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8 M9 15l1-4L19 2l3 3-9 9-4 1Zm8-11 3 3',
  fund: 'M2 8l10-5 10 5H2Zm3 3v6m4.7-6v6m4.6-6v6m4.7-6v6M2 21h20M4 19h16',
  partner: 'M2 7l4-3 5 2m11 1-4-3-5 1-5 5a2 2 0 0 0 3 2l3-2 6 6-5 5-6-1-7-7zM20 16l2-3V7m-5 12-4-4m1 6-4-4',
  reach: 'M15 21v-2a6 6 0 0 0-6-6H8a6 6 0 0 0-6 6v2 M12.5 6.5a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 3a4 4 0 0 1 0 7.5 M17 13a6 6 0 0 1 5 6v2',
  saved: 'M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-5-7 5z',
  arrow: 'M5 12h14m-6-6 6 6-6 6', back: 'M20 12H4m7-7-7 7 7 7', out: 'M6 18 18 6M7 6h11v11',
  close: 'M6 6l12 12M6 18 18 6', next: 'M9 5l7 7-7 7', plus: 'M5 12h14M12 5v14',
  lock: 'M6 10h12a1 1 0 0 1 1 1v9H5v-9a1 1 0 0 1 1-1Zm2 0V7a4 4 0 0 1 8 0v3m-4 4v2',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  web: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2q-9 10 0 20 9-10 0-20Z',
  pin: 'M12 22Q4 14 4 9a8 8 0 0 1 16 0q0 5-8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  copy: 'M9 9h12v12H9zM15 5V3H3v12h2', mail: 'M2 5h20v14H2zM2 6l10 7 10-7',
  doc: 'M14 3H5v18h14V8l-5-5Zm0 0v5h5M9 12h6m-6 4h6',
  share: 'M12 15V2m-5 5 5-5 5 5M5 11H3v10h18V11h-2', download: 'M12 16V3m-5 8 5 5 5-5M3 17v4h18v-4',
  calendar: 'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18m-14 5h3',
  check: 'M4 12l5 5L20 6', menu: 'M4 6h16M4 12h16M4 18h16',
  refresh: 'M20 5v6h-6M4 19v-6h6M4 9a8.5 8.5 0 0 1 16 2M4 13a8.5 8.5 0 0 0 16 2',
  send: 'm3 10 18-7-6 18-4-8-8-3Zm8 3 10-10',
};
@Component({
  selector: 'svg[launchIcon]', standalone: true,
  host: {'aria-hidden': 'true', viewBox: '0 0 24 24', fill:'none', stroke:'currentColor',
    'stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round',width:'19',height:'19'},
  template: '<svg:path [attr.d]="paths[launchIcon]"/>',
})
export class LaunchIcon {
  @Input({required:true}) launchIcon!: keyof typeof strokes;
  readonly paths = strokes;
}

@Component({
  selector: 'launch-sky', standalone: true, host: {'aria-hidden': 'true'},
  template: `
  <svg viewBox="0 0 520 220" preserveAspectRatio="xMaxYMid slice" width="100%" height="100%" fill="none">
    <defs>
      <linearGradient id="wing" x1="0" y1="0" x2=".6" y2="1">
        <stop stop-color="#36ab97"/><stop offset="1" stop-color="#007066"/>
      </linearGradient>
      <linearGradient id="earth" x1=".7" x2=".5" y1="0" y2=".65">
        <stop stop-color="#67baab" stop-opacity=".28"/><stop offset="1" stop-color="#67baab" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <circle cx="380" cy="93" r="59" fill="#f7d28b"/>
    <g transform="rotate(-12 365 372)" stroke="#3d998c" stroke-width=".9" stroke-opacity=".4">
      <circle cx="365" cy="372" r="247" fill="url(#earth)"/>
      <ellipse cx="365" cy="372" rx="230" ry="247"/>
      <ellipse cx="365" cy="372" rx="187" ry="247"/>
      <ellipse cx="365" cy="372" rx="121" ry="247"/>
      <ellipse cx="365" cy="372" rx="44" ry="247"/>
      <path d="M274 142q90 56 182 0M211 179q154 77 308 0M167 225q198 93 396 0"/>
    </g>
    <path d="M-14 193C65 204 189 134 153 104S72 148 162 150Q212 152 272 99"
      stroke="currentColor" stroke-width="1.8" stroke-dasharray="4 7" stroke-linecap="round"/>
    <g fill="currentColor">
      <circle cx="165" cy="150" r="4"/><circle cx="85" cy="72" r="2.6"/>
      <path d="m199 38 2 8 8 2-8 2-2 8-2-8-8-2 8-2Zm246 51 2 8 8 2-8 2-2 8-2-8-8-2 8-2Z"/>
    </g>
    <g fill="#fdf6e6" stroke="#288e80" stroke-width="2.4"><circle cx="220" cy="171" r="4.7"/><circle cx="459" cy="144" r="4.7"/></g>
    <path d="M228 66 397 25 319 108Z" fill="#fffdf5"/>
    <path d="M228 66 397 25 288 84Z" fill="url(#wing)"/>
    <path d="M288 84 397 25 289 133Z" fill="#95dbca"/>
    <path d="M289 133 303 91 397 25Z" fill="#074c45"/>
    <path d="M303 91 397 25 355 135Z" fill="url(#wing)"/>
    <path d="m303 91 52 44-42-48 84-62Z" fill="#4fc1a9"/>
  </svg>`,
})
export class LaunchSky {}
