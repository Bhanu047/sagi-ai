import json,subprocess,sys,time,threading,queue,os
q=queue.Queue();p=subprocess.Popen([sys.executable,'-m','engine','--data-dir',os.environ['RUNNER_TEMP']+'/nxdata'],cwd=sys.argv[1],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=open('nexus.err','w'),text=True,encoding='utf-8',env={**os.environ,'PYTHONIOENCODING':'utf-8','PYTHONUTF8':'1'})
def rd():
    for l in p.stdout:
        try:q.put(json.loads(l))
        except Exception:pass
threading.Thread(target=rd,daemon=True).start();n=0
def send(c,**k):
    global n;n+=1;p.stdin.write(json.dumps({'id':str(n),'command':c,**k})+'\n');p.stdin.flush();return str(n)
def reply(i,t=60):
    end=time.time()+t
    while time.time()<end:
        try:m=q.get(timeout=1)
        except queue.Empty:continue
        if m.get('id')==i:return m
    return None
print('RES set',reply(send('settings.update',values={'use_local_model':True,'allow_cloud_fallback':False,'local_model':sys.argv[2],'local_timeout_seconds':120,'voice_output':False,'setup_complete':True})),flush=True)
for a in json.load(open('cmp/ask.json',encoding='utf-8')):
    t=time.time();r=reply(send('submit',text=a,conversation_id='c1'));out=[];st='';first=None
    end=time.time()+260
    while time.time()<end:
        try:m=q.get(timeout=1)
        except queue.Empty:continue
        e=m.get('event',m);k=e.get('type');pl=e.get('payload') or {}
        if k=='message' and pl.get('role')=='assistant': out.append(str(pl.get('text')));first=first or time.time()
        elif k in('step.completed','step.failed','diagnostic'): out.append('{'+k+' '+str(pl.get('label') or pl.get('message') or pl.get('name') or pl)[:160]+'}')
        elif k=='approval.requested': out.append('{asks yes: '+str(pl.get('title'))+'}');send('respond',task_id=e['task_id'],request_id=pl['request_id'],value=True)
        elif k=='input.requested': send('respond',task_id=e['task_id'],request_id=pl['request_id'],value='yes')
        elif k=='task.finished': st=pl.get('status');break
    print('RES NEXUS',f'{time.time()-t:.1f}s',st,'|',a[:70],'=>',' / '.join(out).replace('\n',' ')[:700],flush=True)
    if r is None or 'error' in r: print('RES    ',r,flush=True)
