# Monatsansicht und Vorhaben. Vorher: node tests/start.mjs, dann python3 tests/monat.py
import http.server, threading, functools, os, sys, datetime as dt
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); API='https://lange-leitung-proxy.jamie-lee-riedel.workers.dev'; B='http://localhost:8790/'
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('localhost',8790),functools.partial(Q,directory=ROOT)); threading.Thread(target=srv.serve_forever,daemon=True).start()
ok=bad=0; er=[]
def t(n,c,x=''):
    global ok,bad
    if c: ok+=1
    else: bad+=1; print('FAIL',n,str(x)[:800])
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--no-proxy-server'])
    def page(name,w=390,s='light'):
        c=b.new_context(viewport={'width':w,'height':844},device_scale_factor=2,color_scheme=s,service_workers='block',locale='de-DE',timezone_id='Europe/Berlin')
        c.route(API+'/**',lambda route,req:route.fulfill(response=route.fetch(url=req.url.replace(API,'http://localhost:8788')))); p=c.new_page(); p.clock.set_system_time(dt.datetime(2026,12,29,11,30,tzinfo=dt.timezone.utc)); p.on('pageerror',lambda e:er.append(f'{name}: {e}')); p.on('console',lambda m:er.append(f'{name}: {m.text}') if m.type=='error' and 'Failed to load resource' not in m.text else None)
        p.add_init_script("try{localStorage.setItem('fs2.tour','1');localStorage.setItem('fs2.pushTipp','1')}catch(e){}"); return p
    W=lambda p,ms=500:p.wait_for_timeout(ms)
    def bild(p,n): p.evaluate("$('toast').classList.remove('show')"); W(p,250); p.screenshot(path=f'/tmp/g_{n}.png')
    a=page('a'); a.goto(B); a.click('#gtabNew'); a.fill('#newGroupName','Freunde'); a.click('text=Gruppe anlegen'); a.wait_for_selector('#appWrap .maintabs'); W(a,900); link=a.url
    a.evaluate("localStorage.setItem('fs2.name','Jamie')")
    a.evaluate("""(async()=>{const T=(d,h,m=0)=>+new Date(2026,11,28+d,h,m),f=(v,b,land)=>({tage:Object.fromEntries([1,2,3,4,5].map(x=>[x,[v,b]])),land}),busy=[];for(let w=0;w<5;w++){for(const d of [0,1])busy.push([T(w*7+d,6),T(w*7+d,14),0,'Frühdienst']);for(const d of [2,3])busy.push([T(w*7+d,14),T(w*7+d,22),0,'Spätdienst'])}busy.push([T(12,8),T(12,16),0,'Frühdienst']);
      members=[{id:'m1',name:'Jamie',color:'#a',calendars:[],fest:f('08:30','17:30','NW'),updatedAt:1},{id:'m2',name:'Vivi',color:'#b',calendars:[{id:'c2',src:'link',label:'Plan',busy,fetchedAt:Date.now()}],updatedAt:2},{id:'m3',name:'Tom',color:'#c',calendars:[],fest:f('09:00','17:00',''),updatedAt:3}];await saveMembers();
      events=[{id:'e1',title:'Silvester',start:T(3,19),end:T(4,1),by:'Tom',at:1}];await saveKey('events',events);
      entries=[{id:'u1',memberId:'m3',person:'Tom',type:'urlaub',title:'Urlaub',start:T(14,0),end:T(19,0),allDay:true,by:'Tom',at:1}];await saveKey('entries',entries);renderAll()})()"""); W(a,900)
    t('Reiter heißen neu',[x.strip() for x in a.locator('.mtab').all_inner_texts()][1:3]==['Kalender','Vorhaben'],a.locator('.mtab').all_inner_texts())
    a.click('.mtab[data-tab=wanna]'); 
    for x in ('Bowling','Wanderung <b>am</b> Rhein','Spieleabend'): a.fill('#wannaInput',x); a.click('text=Rein damit'); W(a,500)
    a.click('.mtab[data-tab=week]'); W(a,200); t('startet in der Woche',a.is_visible('#weekList') and not a.is_visible('#moBox') and a.locator('.wk-day').count()>4); a.click('#wkSeg button >> nth=2'); W(a,300); t('Monat',a.is_visible('.mo-k') and not a.is_visible('#weekList') and a.inner_text('.mo-h h2')=='Dezember 2026')
    lab=lambda p,d:p.locator(f'.mo-p:not([inert]) .mo-d:not(.a)[data-mo-d="{d}"]').get_attribute('aria-label')
    t('Dezember','Silvester' in lab(a,'2026-12-31') and 'Vivi' in lab(a,'2026-12-30') and 'belegt' in lab(a,'2026-12-30'),lab(a,'2026-12-31')); a.click('[data-mo-m="1"]'); W(a,900); x={d:lab(a,f'2027-01-{d}') for d in ('01','02','05','06','12','30')}
    t('Januar','abends alle frei' in x['02'] and 'abends alle frei' in x['05'] and 'alle frei' not in x['06'] and 'Tom: Urlaub' in x['12'] and 'alle frei' not in x['30'] and 'Silvester' not in x['01'],x); t('Plan endet','Von Vivi ist der Plan bis 28. Januar bekannt' in a.inner_text('.mo-leg'),a.inner_text('.mo-leg')); bild(a,'monat')
    a.click('.mo-p:not([inert]) [data-mo-d="2027-01-12"]:not(.a)'); W(a,150); t('Tag unten','Urlaub' in a.inner_text('#moTag') and 'Frühdienst' in a.inner_text('#moTag'),a.inner_text('#moTag'))
    a.evaluate("(()=>{const t=document.querySelector('.mo-tr');t.scrollTo({left:3*t.clientWidth,behavior:'instant'})})()"); W(a,400); t('wischen',a.inner_text('.mo-h h2')=='Februar 2027' and 'alle frei' not in a.inner_text('#moTag').lower(),a.inner_text('#moTag')); a.click('[data-mo-heute]'); W(a,1200); t('heute',a.inner_text('.mo-h h2')=='Dezember 2026')
    # Vorhaben → Termin
    t('Vorhaben, fremder Text bleibt Text',a.locator('.mo-vl button').count()==3 and '<b>am</b>' in a.inner_text('.mo-vl')); a.click('.mo-vl button >> nth=0'); W(a,300); x=a.inner_text('.mo-such'); t('Vorschläge','Bowling' in x and 'Noch 3' in x and 'Da können alle' in x and a.locator('.mo-tl button').count()==4,x); a.click('[data-mo-wann=tag]'); W(a,300); y=a.locator('.mo-tl button').evaluate_all('l=>l.map(x=>x.dataset.moD)'); t('tagsüber',y[:3]==['2027-01-02','2027-01-03','2027-01-10'],y); a.click('[data-mo-m="1"]'); W(a,900); t('Raster','3 von 3 können' in lab(a,'2027-01-02') and '2 von 3 können' in lab(a,'2027-01-09'),[lab(a,'2027-01-02'),lab(a,'2027-01-09')]); bild(a,'suche')
    a.click('.mo-p:not([inert]) [data-mo-d="2027-01-09"]:not(.a)'); W(a,200); t('sagt, wer nicht kann','Nicht frei: Vivi (Frühdienst 08:00–16:00)' in a.inner_text('#slotWhen'),a.inner_text('#slotWhen')); a.click('#slotSheet .close-x'); a.click('.mo-tl button >> nth=0'); W(a,200); t('vorbelegt',a.input_value('#slotTitle')=='Bowling' and a.input_value('#slotFrom')=='09:00' and a.input_value('#slotTo')=='12:00'); bild(a,'fest'); a.locator('#slotSheet .btn-main').first.click(); W(a,1000); e=a.evaluate("events.find(e=>e.vh)"); t('Treffen angelegt',e and e['title']=='Bowling' and a.evaluate("wannados.find(w=>w.text==='Bowling').id")==e['vh'],e); a.evaluate('sheetZu()'); W(a,200); t('weiter mit dem nächsten','Wanderung' in a.inner_text('.mo-such h3') and 'Bowling' in lab(a,'2027-01-02'),a.inner_text('.mo-such')); a.click('[data-mo-zu]')
    v=page('v',320,'dark'); v.goto(link); W(v,900); v.evaluate("localStorage.setItem('fs2.name','Vivi')"); v.click('.mtab[data-tab=wanna]'); x=v.inner_text('#wannaList'); t('Liste zeigt den Termin','09:00 Uhr' in x and x.count('Termin finden')==2,x); bild(v,'liste'); v.locator('.plan:has-text("Termin finden")').first.click(); W(v,400); t('springt in den Kalender',v.is_visible('.mo-such') and v.evaluate('document.documentElement.scrollWidth')<=320); bild(v,'suche320')
    v.evaluate("events=events.filter(e=>!e.vh);saveKey('events',events)"); W(v,600); v.evaluate('renderAll()'); t('wieder offen',v.evaluate('vhOffen().length')==3); a.click('#wkSeg button >> nth=0'); W(a,200); t('zurück zur Woche',a.is_visible('#weekList') and not a.is_visible('#moBox')); bild(a,'woche')
    t('nur Übliches im Terminreiter',a.evaluate("switchMain('plan');plannedTitle")=='')
    b.close()
t('keine Fehler',not er,er[:4]); print('monat ok',ok,'bad',bad)
