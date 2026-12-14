"""Drive a fresh, headless browser against our own local executable. No desktop capture."""
import os, json, time, sys, base64, tempfile, subprocess, shutil, urllib.request, contextlib
from pathlib import Path
import websocket
root=Path(__file__).resolve().parents[1]
tag=sys.argv[1]
app=root.parent/'0.7' if tag.startswith('before') else root
out=root/'bench'/tag
out.mkdir(parents=True,exist_ok=True)
chrome=Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
if not os.getenv('YAN_CHROME'):chrome=Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
def start(*cmd,**opts):
    return subprocess.Popen(cmd,creationflags=subprocess.CREATE_NO_WINDOW,**opts)
def end(p):
    if p.poll() is None:
        p.terminate()
        try:p.wait(timeout=3)
        except subprocess.TimeoutExpired:p.kill()
def call(method,**params):
    global seq
    seq+=1
    ws.send(json.dumps(dict(id=seq,method=method,params=params)))
    while True:
        v=json.loads(ws.recv())
        if v.get('id')==seq:
            if 'error' in v:raise RuntimeError(v['error'])
            return v['result']
        if v.get('method')=='Runtime.exceptionThrown':print(str(v)[:570],flush=True)
def js(code):
    r=call('Runtime.evaluate',expression=code,awaitPromise=True,returnByValue=True)
    if 'exceptionDetails' in r:raise RuntimeError(str(r['exceptionDetails'])[:800])
    return r['result'].get('value')
seq=0
with contextlib.ExitStack() as stack:
    viewer=start(app/'YanShan.exe','--check',stdout=subprocess.PIPE)
    stack.callback(end,viewer)
    url=viewer.stdout.readline().decode().strip()
    assert url.startswith('http://127.0.0.1:')
    profile=Path(stack.enter_context(tempfile.TemporaryDirectory(prefix='yan-test-',ignore_cleanup_errors=True)))
    log=stack.enter_context((out/'browser.txt').open('wb'))
    browser=start(chrome,'--headless=new','--disable-crashpad-for-testing','--disable-breakpad','--disable-crash-reporter','--no-first-run','--no-default-browser-check','--disable-background-networking',
       '--disable-extensions','--disable-sync','--disable-component-update','--window-size=960,630','--remote-debugging-port=0',
       '--user-data-dir='+str(profile),'about:blank',stderr=log)
    stack.callback(end,browser)
    for _ in range(160):
        if (profile/'DevToolsActivePort').exists():break
        if browser.poll() not in (None,0):raise RuntimeError('Chrome exit '+str(browser.returncode))
        time.sleep(.1)
    port=int((profile/'DevToolsActivePort').read_text().splitlines()[0])
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    pages=json.load(opener.open(f'http://127.0.0.1:{port}/json/list',timeout=4))
    target=next(i for i in pages if i['type']=='page')
    ws=websocket.create_connection(target['webSocketDebuggerUrl'],suppress_origin=True,timeout=150,http_no_proxy=['127.0.0.1'])
    stack.callback(ws.close)
    call('Runtime.enable')
    call('Emulation.setDeviceMetricsOverride',width=int(os.getenv('YAN_W',960)),height=int(os.getenv('YAN_H',540)),deviceScaleFactor=1,mobile=False)
    call('Page.navigate',url=url)
    for _ in range(240):
        time.sleep(.15)
        if js("document.body?.dataset.ready==='true'"):break
    else:raise RuntimeError(js("document.body?.innerText.slice(0,500)"))
    print(js("""(()=>{let g=map.painter.context.gl;return [document.title,g.getParameter(g.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL||g.RENDERER),map.getZoom()]})()"""),flush=True)
    if tag.startswith('before'):js((root/'web/bench.js').read_text(encoding='utf8')+';void 0')
    if len(sys.argv)>2:
        for mode in sys.argv[2:]:
            js("new Promise(r=>setTimeout(r,450))")
            if mode=='inspect':
                print(js('''(async()=>{
                await YanBench.scene('ridge');
                const t=map.transform,tm=map.terrain.tileManager.tileManager,tiles=tm.getRenderableIds().map(i=>tm.getTileByID(i));
                return {center:t.center,p:t.cameraPosition,size:t.worldSize,cam:t.getCameraLngLat(),camz:t.getCameraAltitude(),factor:pref.factor,
                    anchor:t.elevation,keys:tiles.slice(0,3).map(u=>[u.tileID.canonical,u.dem?.dim,u.dem?.data.byteLength]),count:tiles.length}
                })()'''))
            elif mode=='profile':
                call('Profiler.enable')
                call('Profiler.start')
                js("YanBench.run('standard').then(()=>true)")
                result=call('Profiler.stop')['profile']
                (out/'cpu.json').write_text(json.dumps(result))
            elif mode=='load':
                result=js((root/'tools/load.js').read_text(encoding='utf8'))
                (out/'load.json').write_text(json.dumps(result))
                print('load',sum(a['ms'] for a in result),sum(a['bytes'] for a in result))
            elif mode=='decode':
                result=js((root/'tools/decode.js').read_text(encoding='utf8'))
                (out/'decode.json').write_text(json.dumps(result))
                print('decode',result['time'],result['size'])
            elif mode=='ui':
                check=js('''(async()=>{
                  $('settings').click(); $('snap').click();
                  for(let i=0;i<80&&!$('snapshot').open;i++)await new Promise(r=>setTimeout(r,25));
                  if(!$('preview').src.startsWith('data:image/png'))throw Error('capture');
                  $('snapshot').close();
                  $('perf').click();$('standard').click();
                  for(let i=0;i<400&&!$('lab').open;i++)await new Promise(r=>setTimeout(r,40));
                  const stats=$('numbers').innerText;
                  if($('exportLog').hidden||!stats.includes('180'))throw Error(stats);
                  $('lab').close();return stats;
                })()''')
                print(check,flush=True)
                data=js("YanBench.scene('arrows')")
                (out/'arrows.png').write_bytes(base64.b64decode(data.split(',')[1]))
                print(js('''(async()=>{
                  if($('pinEdge').hidden||$('gpsEdge').hidden)throw Error('offscreen');
                  $('pinEdge').click();await new Promise(r=>setTimeout(r,900));
                  if(!$('pinEdge').hidden)throw Error('pin');
                  $('gpsEdge').click();await new Promise(r=>setTimeout(r,900));
                  if(!$('gpsEdge').hidden)throw Error('gps');
                  removePin();stopGPS();return 'edges ok'
                })()'''),flush=True)
            elif mode=='shots':
                for name in ['pass','behind','far','night']:
                    print('shot',name,flush=True)
                    data=js('YanBench.scene('+json.dumps(name)+')')
                    (out/(name+'.png')).write_bytes(base64.b64decode(data.split(',')[1]))
            else:
                result=js('YanBench.run('+json.dumps(mode)+')')
                (out/(mode+'.json')).write_text(json.dumps(result,indent=1,ensure_ascii=False),encoding='utf8')
                print(mode,result['summary'],flush=True)
    with contextlib.suppress(Exception):call('Browser.close')

