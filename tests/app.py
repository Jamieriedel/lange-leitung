# Oberfläche gegen den echten Server. Vorher: node tests/start.mjs, dann python3 tests/app.py
import http.server, threading, functools, os, datetime as dt, json, re
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); API='https://lange-leitung-proxy.jamie-lee-riedel.workers.dev'; B='http://localhost:8790/'
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('localhost',8790),functools.partial(Q,directory=ROOT)); threading.Thread(target=srv.serve_forever,daemon=True).start()
ok=bad=0; er=[]; urls=[]; netz={'aus':set()}
def t(n,c,x=''):
    global ok,bad
    if c: ok+=1
    else: bad+=1; print('FAIL',n,str(x)[:500])
iso=lambda n:(dt.date.today()+dt.timedelta(n)).isoformat()
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--no-proxy-server'])
    def page(name,w=390,s='light'):
        c=b.new_context(viewport={'width':w,'height':844},color_scheme=s,service_workers='block',locale='de-DE',timezone_id='Europe/Berlin',accept_downloads=True)
        def h(route,req):
            if name in netz['aus']: return route.abort()
            urls.append(req.url); r=route.fetch(url=req.url.replace(API,'http://localhost:8788')); route.fulfill(response=r)
        c.route(API+'/**',h); p=c.new_page(); p.on('request',lambda r:urls.append(r.url)); p.on('pageerror',lambda e:er.append(f'{name}: {e}')); p.on('console',lambda m:er.append(f'{name}: {m.text}') if m.type=='error' and 'Failed to load resource' not in m.text else None)
        p.add_init_script("try{localStorage.setItem('fs2.tour','1')}catch(e){}"); return p
    W=lambda p,ms=500:p.wait_for_timeout(ms)
    a=page('a'); a.goto(B); t('Rechtslinks am Eingang',a.locator('#groupGate .recht a').count()==3); a.click('#gtabNew'); a.screenshot(path='/tmp/f0.png'); a.fill('#newGroupName','C & Freunde'); a.click('text=Gruppe anlegen'); a.wait_for_selector('#appWrap .maintabs'); W(a,900)
    link=a.url; t('starker Code',re.search(r'#g=g-c-freunde-[a-z0-9]{8}~[a-z0-9]{14}$',link),link)
    v=page('v',320,'dark'); v.goto(link); W(v,900); t('drin','C & Freunde' in v.inner_text('#groupName')); 
    for p,n in ((a,'Jamie'),(v,'Vivi')): p.evaluate("n=>{localStorage.setItem('fs2.name',n);$('personName').value=n}",n)
    # feste Arbeitszeiten
    a.evaluate("switchMain('crew')"); a.click('text=Feste Arbeitszeiten'); a.select_option('#festL','NW'); a.fill('#festV','08:30'); a.fill('#festB','17:30'); a.screenshot(path='/tmp/f1.png'); a.click('#mausInhalt >> text=Speichern'); W(a,700); t('Chip','Mo bis Fr, 08:30–17:30' in a.inner_text('#memberList'),a.inner_text('#memberList'))
    v.evaluate('abgleich()'); W(v); v.evaluate("switchMain('week');weekSpan(2)"); W(v,200); t('Vivi sieht Arbeit','Arbeit' in v.inner_text('#weekList'),v.inner_text('#weekList')[:300]); n1=a.evaluate("festOf(myMember()).length")
    # Kalender per Link
    v.evaluate("switchMain('crew')"); v.fill('#urlInput','Mein Plan: http://localhost:8791/kal.ics'); v.check('#shareDetails'); v.click('#urlBtn'); W(v,1500); t('Kalender drin',v.evaluate("members.find(m=>m.name==='Vivi').calendars[0].busy[0][3]")=='Frühdienst',v.inner_text('#toast')); t('Link nie in einer Adresse',not any('8791' in u or 'kal.ics' in u for u in urls),[u for u in urls if '8791' in u]); t('Link nicht in den Gruppendaten',v.evaluate("!JSON.stringify(members).includes('8791')"))
    v.fill('#urlInput','https://localhost:1/x.ics'); v.click('#urlBtn'); W(v,1500); t('verständlicher Fehler','antwortet' in v.inner_text('#toast') or 'erreichbar' in v.inner_text('#toast'),v.inner_text('#toast'))
    # gleichzeitig: beide tippen, ohne vorher abzugleichen
    a.evaluate("switchMain('wanna')"); v.evaluate("switchMain('wanna')"); a.fill('#wannaInput','Bowling'); v.fill('#wannaInput','Kino')
    a.evaluate("wannados.push({id:uuid(),text:'Bowling',likes:[],done:false,at:1});window.x1=saveKey('wannados',wannados)"); v.evaluate("wannados.push({id:uuid(),text:'Kino',likes:[],done:false,at:2});window.x2=saveKey('wannados',wannados)"); W(a,800); a.evaluate('abgleich()'); v.evaluate('abgleich()'); W(a,600)
    t('beide Ideen da',sorted(a.evaluate("wannados.map(w=>w.text)"))==['Bowling','Kino']==sorted(v.evaluate("wannados.map(w=>w.text)")),(a.evaluate("wannados.map(w=>w.text)"),v.evaluate("wannados.map(w=>w.text)")))
    a.evaluate("wannados[0].likes.push(myId);saveKey('wannados',wannados)"); v.evaluate("wannados[0].likes.push(myId);saveKey('wannados',wannados)"); W(a,800); a.evaluate('abgleich()'); W(a); t('zwei Herzen gleichzeitig',a.evaluate("Math.max(...wannados.map(w=>w.likes.length))")==2 or a.evaluate("wannados.reduce((s,w)=>s+w.likes.length,0)")==2)
    # offline eintragen, neu laden, wieder online
    netz['aus'].add('v'); v.fill('#wannaInput','Offline-Idee'); v.click('text=Rein damit'); W(v,500); a.fill('#wannaInput','Währenddessen'); a.click('text=Rein damit'); W(a,700); v.reload(); W(v,800); t('offline bleibt sichtbar','Offline-Idee' in v.evaluate("JSON.stringify(wannados)")); netz['aus'].clear(); v.evaluate('abgleich()'); W(v,900); a.evaluate('abgleich()'); W(a,600)
    t('nachgereicht, nichts verloren',a.evaluate("wannados.map(w=>w.text).sort().join()")=='Bowling,Kino,Offline-Idee,Währenddessen',a.evaluate("wannados.map(w=>w.text)")); 
    a.evaluate("removeWanna(wannados.find(w=>w.text==='Kino').id)"); W(a,700); v.reload(); W(v,900); t('Gelöschtes kommt nicht zurück','Kino' not in v.evaluate("JSON.stringify(wannados)"))
    # Schnelleingabe
    a.evaluate("switchMain('week')"); a.click('#wkFab'); a.fill('#entSatz','übermorgen 19 Uhr Zahnarzt'); W(a,200); t('Satz gelesen','19:00 bis 20:00' in a.inner_text('#entSatzInfo') and a.input_value('#entTitle')=='Zahnarzt',a.inner_text('#entSatzInfo')); a.screenshot(path='/tmp/f2.png'); a.click('#entrySheet >> text=Speichern'); W(a,700); t('Termin gespeichert',a.evaluate("entries.some(e=>e.title==='Zahnarzt'&&new Date(e.start).getHours()===19)"))
    a.click('#wkFab'); a.fill('#entSatz','Urlaub von 1.3. bis 5.3.'); W(a,200); t('Zeitraum',a.is_checked('#entAllDay') and a.input_value('#entDateTo').endswith('-03-05') and 'Vivi' not in a.inner_text('#entSatzInfo'),a.inner_text('#entSatzInfo')); a.click('#entrySheet >> text=Speichern'); W(a,700); a.click('#wkFab'); a.fill('#entSatz','Vivi hat morgen Rufdienst'); W(a,200); t('Person erkannt',a.evaluate("$('entWho').selectedOptions[0].textContent")=='Vivi' and a.input_value('#entTitle')=='Rufdienst',(a.evaluate("$('entWho').selectedOptions[0].textContent"),a.input_value('#entTitle'))); a.click('#entrySheet .close-x')
    t('Urlaub hebt Arbeit auf',a.evaluate("festOf(myMember()).length")<n1)
    # Kosten
    a.evaluate("switchMain('cost')"); a.fill('#expWhat','Pizza'); a.fill('#expAmount','10.01'); a.click('#expBtn'); W(a,700); x=a.inner_text('#settleBox'); t('Hälfte','Vivi gibt Jamie' in x and ('5,00' in x or '5,01' in x),x)
    v.evaluate("abgleich()"); W(v,600); v.evaluate("switchMain('cost')"); v.fill('#expWhat','Taxi'); v.fill('#expAmount','20'); v.locator('#expFuer label:has-text("Vivi")').click(); t('nur Jamie',v.evaluate("[...expNicht].join()")=='Vivi'); v.click('#expBtn'); W(v,800); x=v.inner_text('#settleBox'); t('verrechnet','Jamie gibt Vivi' in x and ('15,00' in x or '14,99' in x or '15,01' in x),x); v.screenshot(path='/tmp/f3.png',full_page=True)
    v.click('#settleBox .row .btn'); W(v,800); t('quitt','Ihr seid quitt' in v.inner_text('#settleBox'),v.inner_text('#settleBox')); a.evaluate('abgleich()'); W(a,600); a.locator('#expList .ed:has-text("Pizza")').click(); a.fill('#expAmount','20'); a.click('#expBtn'); W(a,800); t('bearbeitet',a.evaluate("expenses.find(e=>e.what==='Pizza').amount")==20 and a.evaluate("expenses.length")==3)
    t('alte Ausgaben rechnen wie früher',a.evaluate("(()=>{const m=expenses;expenses=[{id:'1',who:'A',amount:30},{id:'2',who:'B',amount:10}];const r=JSON.stringify(ausgleich(bilanz()));expenses=m;return r})()")=='[["B","A",1000]]'); t('Cent gehen auf',a.evaluate("(()=>{const m=expenses;expenses=[...Array(40)].map((_,i)=>({id:'q'+i,who:'ABC'[i%3],amount:i*1.37+.01,fuer:['A','B','C']}));const s=Object.values(bilanz()).reduce((x,y)=>x+y,0);expenses=m;return s})()")==0)
    # Kalender entfernen
    v.evaluate("switchMain('crew')"); W(v,200); v.locator('#memberList .calchip.edit').first.click(); v.click('text=Kalender entfernen'); v.click('text=Wirklich entfernen?'); W(v,900); t('Kalender weg',v.evaluate("myMember().calendars.length")==0)
    # böse Daten
    a.evaluate("rememberGroup('boese-1234','X',\"');window.hacked=1;('\")"); a.evaluate("switchGroup()"); W(a,300); a.click('.gbtn >> nth=0'); W(a,900); t('Code wird nie ausgeführt',a.evaluate("window.hacked")==None and a.is_visible('#groupGate')); t('fremde Nummern fliegen raus',a.evaluate("rein('polls',[{id:\"x');alert(1)//\"},{id:'ok',options:[{id:'a b'},{id:'c'}]}]).map(p=>p.options.length).join()")=='1')
    a.goto('about:blank'); a.goto(link); W(a,900)
    # Sicherung
    a.evaluate("switchMain('crew')")
    with a.expect_download() as d: a.click('text=Daten als Datei sichern')
    j=json.load(open(d.value.path())); t('Sicherung',len(j['ideen'])==3 and len(j['kosten'])==3 and d.value.suggested_filename=='Friends-App C Freunde.json' or d.value.suggested_filename=='Friends-App C  Freunde.json',(d.value.suggested_filename,j.keys()))
    # neuer Link
    a.screenshot(path='/tmp/f4.png',full_page=True); a.click('text=Neuen Einladungs-Link erzeugen'); a.click('#mausInhalt >> text=Neuen Link erzeugen'); W(a,900); neu=a.url; t('neuer Link',neu!=link and neu.split('~')[0]==link.split('~')[0],neu); a.click('#mausInhalt >> text=Fertig >> nth=-1'); v.evaluate('abgleich()'); W(v,600); t('alter Link zu',v.is_visible('#codeInput')); v.fill('#codeInput',neu); v.click('text=Öffnen >> nth=0'); W(v,900); t('neuer Link als Code',v.is_visible('#mainTabs') and v.url==neu,v.url)
    # verlassen, löschen
    v.evaluate("switchMain('crew')"); v.click('text=Gruppe verlassen'); v.click('#mausInhalt >> text=Verlassen >> nth=-1'); W(v,1800); t('Vivi ist raus',v.is_visible('#groupGate')); a.evaluate('abgleich()'); W(a,600); t('Name weg, Kosten bleiben',a.evaluate("!members.some(m=>m.name==='Vivi') && expenses.some(e=>e.who==='Vivi')"))
    v.goto('about:blank'); v.goto(neu); W(v,900); a.click('text=Gruppe für alle löschen'); a.fill('#wegName','falsch'); a.click('text=Endgültig löschen'); t('falscher Name',a.is_visible('#wegName')); a.fill('#wegName','c & freunde'); a.click('text=Endgültig löschen'); W(a,900); t('gelöscht',a.is_visible('#groupGate') and a.locator('.gbtn:has-text("Freunde")').count()==0); v.evaluate('abgleich()'); W(v,700); t('Vivi erfährt es',v.is_visible('#groupGate') and 'gelöscht' in v.inner_text('#toast'),v.inner_text('#toast')); v.goto('about:blank'); v.goto(neu); W(v,900); t('kommt nicht wieder',v.is_visible('#groupGate'))
    # Altbestand mit kurzem Code
    o=page('o'); o.goto(B+'#g=altgruppe-abc123~1234'); W(o,1200); t('alte Gruppe offen','Alte Runde' in o.inner_text('#groupName') and o.evaluate('expenses.length')==1); o.evaluate("switchMain('crew')"); t('Hinweis auf kurzen Code',o.is_visible('#kurzCode')); o.screenshot(path='/tmp/f5.png')
    for w in (320,375,430):
        o.set_viewport_size({'width':w,'height':760})
        for tab in ('plan','week','wanna','poll','cost','crew'): o.evaluate("x=>switchMain(x)",tab); t(f'{tab} {w}',o.evaluate('document.documentElement.scrollWidth-innerWidth')<=0)
    for s in ('datenschutz','impressum','nutzung'):
        o.goto(B+s+'.html'); o.set_viewport_size({'width':320,'height':700}); t(s,o.locator('h2').count()>=3 and o.evaluate('document.documentElement.scrollWidth-innerWidth')<=0); o.screenshot(path=f'/tmp/f_{s}.png')
    fremd={u.split('/')[2] for u in urls if u.startswith('http')}-{'localhost:8790',API.split('/')[2]}; t('kein fremder Server',not fremd,fremd)
    b.close()
t('keine Fehler',not er,er[:5]); print('app ok',ok,'bad',bad)
