import { readFileSync } from 'node:fs';
const M = await import(process.cwd()+'/src/model.js');
const data = JSON.parse(readFileSync('data/unmet.json','utf8'));
console.log(Object.keys(data), JSON.stringify(data.meta), Object.keys(data.countries).length, JSON.stringify(data.countries.COD), JSON.stringify(data.needs.water));
for (const id of ['COD','IND','BRA','NGA','USA']) {
  const s = M.summarize(data,id,2026);
  console.log(id, s.list.map(a=>`${a.need}:${a.state}/${a.reason} v=${a.value?.toFixed?.(1)} y=${a.year} ppl=${a.people} arr=${a.arrival}`).join(' | '));
}
console.log(JSON.stringify(M.peers(data,'electricity','COD')));
console.log(JSON.stringify(M.world(data,'electricity',2026)));
