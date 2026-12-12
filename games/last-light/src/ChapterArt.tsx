import { memo, useId } from 'react';

// Small, self-contained landscape prints. No renderer or texture downloads on the menu.
const skies = [
  ['#854757', '#ffb565', '#ffebaa', '#8c4831', '#402438'],
  ['#153953', '#59a6a0', '#d7e6b0', '#1e5754', '#0d333b'],
  ['#624574', '#e48778', '#ffdd9c', '#824668', '#392950'],
  ['#151948', '#5558a0', '#f1bcbb', '#433974', '#211d4c'],
  ['#111d39', '#496883', '#edbe82', '#373956', '#152134'],
];

export const ChapterArt = memo(function ChapterArt({ id }: {id: number}) {
  const key = useId(), [sky, haze, sun, rock, ink] = skies[id];
  const sx = [199, 115, 164, 180, 202][id], sy = [48, 51, 58, 30, 49][id];
  return <svg className="chapter-art" viewBox="0 0 280 152" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id={key} x2="0" y2="1">
        <stop stopColor={sky}/><stop offset=".41" stopColor={haze}/><stop offset=".56" stopColor={sun}/><stop offset="1" stopColor={ink}/>
      </linearGradient>
      <radialGradient id={key+'halo'}><stop stopColor={sun} stopOpacity=".9"/><stop offset="1" stopColor={sun} stopOpacity="0"/></radialGradient>
      <path id={key+'tree'} d="M-3 0L0-21 -12-34 -26-35Q-35-38 -18-42Q-7-50 10-45Q34-41 26-36L15-35 3-23 4 0ZM1-25L10-35H-9Z" fillRule="evenodd"/>
    </defs>
    <path fill={'url(#'+key+')'} d="M0 0H280V152H0Z"/>
    <circle cx={sx} cy={sy} r={id===3?32:81} fill={'url(#'+key+'halo)'}/>
    {id!==4 && <circle cx={sx} cy={sy} r={[17,9,14,10][id]} fill={id===3?'#ffefd7':sun}/>}
    {id===3 && Array.from({length:36},(_,i)=><circle key={i} cx={(i*71)%280} cy={i*i%53} r={i%5===0?.95:.55} fill="white"/>)}
    {id===4 && <path d="M185 0L168 22 176 21 158 42 162 40 149 64 168 38 163 39 184 17 174 19 196 0Z" fill="#e5f9ff"/>}
    <path fill={rock} opacity=".48" d="M0 49L39 33 54 39 80 56 102 53 140 70 185 60 211 61 249 47 280 35V152H0Z"/>
    <path fill={rock} d={id===3?'M0 31L51 53 77 32 87 33 117 61 127 58 151 77 215 42 242 47 280 17V152H0Z':'M0 51L62 62 106 74 124 69 156 78 202 70 245 57 280 58V152H0Z'}/>
    <g fill={ink}>
      {id===0 && <>
        <use href={'#'+key+'tree'} transform="translate(81 90) scale(1.4 1.12)"/>
        <use href={'#'+key+'tree'} transform="translate(35 89) scale(.67)"/>
        <use href={'#'+key+'tree'} transform="translate(244 85) scale(.66)"/>
        <path d="M0 78Q44 72 140 97L280 72V152H0Z"/>
        <path d="M152 75Q222 80 147 94T174 152H102Q66 108 145 91T152 75" fill={haze}/>
      </>}
      {id===1 && <>
        {[0,1].map(n=><g key={n} transform={n?'translate(280) scale(-1 1)':''}>
          <path d="M0 8Q68 14 76 41Q115 47 119 72L151 91 0 155Z"/>
          {Array.from({length:15},(_,i)=><circle key={i} cx={i*8} cy={14+i*4+(i*i%13)} r={12+i*11%8}/>)}
          <path d="M52 119L63 16H77L73 44 107 22 78 53 76 117Z"/>
          <ellipse cx="70" cy="18" rx="48" ry="13"/>
        </g>)}
        <path d="M0 75Q61 109 164 85T280 64V152H0Z"/>
      </>}
      {id===2 && <>
        <path d="M0 76H280V152H0Z" fill={haze}/>
        <path d="M140 78H185L155 83 198 86 130 88 177 92 104 97 140 91 122 86 155 82Z" fill={sun}/>
        <path d="M0 60L57 74 98 94 0 109ZM280 59L213 81 191 99 280 116Z"/>
        <path d="M47 72L250 65M53 65L243 58M104 63V91M197 60V91M83 64L96 70 108 63 123 69 138 63 152 68 166 62 183 67 196 60 215 66" stroke={ink} strokeWidth="3" fill="none"/>
      </>}
      {id===3 && <path d="M0 55L86 81 115 76 128 88 150 92 212 71 242 55 280 52V152H0Z"/>}
      {id===4 && <>
        <path d="M0 38L93 79 162 91 280 59V152H0ZM162 80V57L207 56V80ZM149 59L184 44 221 58Z"/>
        <path stroke={sun} strokeWidth="3" d="M171 63V71M178 63V71M193 63V71M200 63V71"/>
        <path fill={sun} d="M181 48h3v3h3v3h-3v3h-3v-3h-3v-3h3z"/>
      </>}
    </g>
    {(id===1 || id===4) && <path stroke="#c4faff" opacity=".27" strokeDasharray="10 27" d={Array.from({length:45},(_,i)=>'M'+i*7+' '+(-30-i*i%35)+'l-31 161').join(' ')}/>}
    {id===3 && Array.from({length:38},(_,i)=><circle key={i} cx={94+3*i} cy={71+Math.sin(i*.38)*6+i%5} r={i%4===0?1.5:.83} fill="#ffc884"/>)}
    {id===0 && <path d="M116 30q5-1 8 3q2-6 9-5M139 38q4-2 6 1q2-4 6-4M146 23q3-1 5 2q2-4 5-3" stroke={ink} fill="none"/>}
  </svg>;
});
