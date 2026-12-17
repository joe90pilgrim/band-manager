"""Write tools/vocal-listen.html: a plain listening page for the vocal bank (not part of the game).

    python3 tools/make_vocal_listen.py     then open tools/vocal-listen.html in a browser

Reads bank/rm-vocals-1/bank.json and plays the bank's own files (Opus, or MP3 where Opus is not supported).
"""
import json, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1]
b = json.loads((ROOT / 'bank' / 'rm-vocals-1' / 'bank.json').read_text())
data = {'ref': b['ref'], 'shifts': b['shifts'], 'dir': '../bank/rm-vocals-1/',
        'voices': [{**v, 'items': [{'id': i['id'], 'cut': i['cut'], 'kind': i['kind'], 'sec': i['durationSeconds'], 'loop': i['loop'],
                                    'files': {s: {'opus': f['opus']['path'], 'mp3': f['mp3']['path']} for s, f in i['files'].items()}}
                                   for i in b['items'] if i['voice'] == v['voice']]} for v in b['voices']]}
html = '''<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vocal bank listening page</title>
<style>
body{font:16px system-ui,sans-serif;margin:0;padding:12px;max-width:640px;margin-inline:auto;background:#fafafa;color:#222}
h1{font-size:20px;margin:4px 0}h2{font-size:17px;margin:20px 0 2px}p{margin:2px 0;color:#555;font-size:14px}
.row{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
button{min-height:44px;min-width:44px;padding:0 12px;font:inherit;border:1px solid #999;border-radius:8px;background:#fff}
button.on{background:#222;color:#fff}.item{border-top:1px solid #ddd;padding:6px 0}
.name{font-weight:600}.sub{color:#666;font-size:13px}
</style></head><body>
<h1>Vocal bank</h1><p id="ref"></p>
<p>Pick a pitch shift (in semitones), then tap an item. 0 is the original pitch. "All shifts" plays -3 up to +3 in a row.</p>
<div class="row" id="shifts"></div><div id="list"></div>
<script>
const D=__DATA__;let shift=0,cur=null,seq=0;
document.getElementById('ref').textContent=D.ref;
const probe=document.createElement('audio');const fmt=probe.canPlayType('audio/ogg; codecs=opus')?'opus':'mp3';
const sb=document.getElementById('shifts');
D.shifts.forEach(s=>{const b=document.createElement('button');b.textContent=(s>0?'+':'')+s;b.onclick=()=>{shift=s;mark()};b.dataset.s=s;sb.appendChild(b)});
function mark(){[...sb.children].forEach(b=>b.classList.toggle('on',+b.dataset.s===shift))}mark();
function stop(){seq++;if(cur){cur.pause();cur=null}}
function play(it,s,done){stop();const my=seq;const a=new Audio(D.dir+it.files[s][fmt]);a.loop=!!it.loop&&!done;cur=a;
 if(done)a.onended=()=>{if(my===seq)done()};a.play()}
function playAll(it){const list=D.shifts.slice();const step=()=>{if(!list.length)return;const s=list.shift();shift=s;mark();const my=seq;play(it,s,()=>setTimeout(()=>{if(my===seq)step()},300));seq=my}; step()}
const L=document.getElementById('list');
D.voices.forEach(v=>{const h=document.createElement('h2');h.textContent=v.voice;L.appendChild(h);
 const p=document.createElement('p');p.textContent=`${v.kind}, key ${v.keyCentre} ${v.tonality}, suits ${v.genres.join(', ')}${v.bpm?', '+v.bpm+' BPM':''}`;L.appendChild(p);
 v.items.forEach(it=>{const d=document.createElement('div');d.className='item row';
  const b=document.createElement('button');b.textContent='Play';b.onclick=()=>play(it,shift);
  const c=document.createElement('button');c.textContent='All shifts';c.onclick=()=>playAll(it);
  const t=document.createElement('div');t.innerHTML=`<div class="name">${it.cut}</div><div class="sub">${it.sec.toFixed(2)} s${it.loop?', loops':''}</div>`;t.style.flex='1';t.style.minWidth='90px';
  d.append(t,b,c);L.appendChild(d)})});
const s=document.createElement('button');s.textContent='Stop';s.style.cssText='position:fixed;right:12px;bottom:12px';s.onclick=stop;document.body.appendChild(s);
</script></body></html>'''
(ROOT / 'tools' / 'vocal-listen.html').write_text(html.replace('__DATA__', json.dumps(data)), encoding='utf8', newline='\n')
print('wrote tools/vocal-listen.html')
