import json,time
from playwright.sync_api import sync_playwright as P
with P() as p:
 b=p.chromium.launch();g=b.new_page();g.on('pageerror',lambda x:print('RES pageerror',x))
 for i in range(60):
  try:g.goto('http://localhost:8765/');break
  except Exception:time.sleep(2)
 g.wait_for_timeout(9000);g.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());set.web=true;0")
 for a in json.load(open('cmp/ask.json',encoding='utf-8')):
  t=time.time();g.evaluate("t=>{window._d=0;Promise.resolve(send(t)).then(()=>window._d=1,e=>window._d='err '+e)}",a);asked=[]
  while time.time()-t<260:
   s=g.evaluate("[window._d,Act.asking?Act.asking.question:'']")
   if s[1] and s[1] not in asked: asked.append(s[1]);g.evaluate("Act.answer('yes')")
   if s[0]: break
   g.wait_for_timeout(200)
  m=g.evaluate("(()=>{const m=cur.m.at(-1);return [(m.acts||[]).map(e=>'{'+(e.line||e.r.slice(0,160))+'}').join(' '),m.c||m.err||'',(m.pics||[]).length]})()")
  print('RES SAGI',f'{time.time()-t:.1f}s',s[0],'|',a[:70],'=>',('{asks yes: '+asked[0][:60]+'} ' if asked else '')+m[0],m[1].replace('\n',' ')[:600],'pics',m[2],flush=True)
  if s[0]==0: g.evaluate("job?.ctl.abort()");g.wait_for_timeout(800)
