// grpc lesson: contents rail with studied sections, demos and quiz.
// Ported from prototype/site/grpc-lesson.html (the same lesson as the claude.ai
// artifact). mount() runs when the lesson opens: `lessonRoot` is the element
// that holds the lesson's markup, and LSN is the lesson kit (./kit.js). The
// code is the original's, kept as close as possible so the lesson behaves the
// same; only document lookups, timers and window listeners go through LSN.
import './grpc.css';

export default function mount(lessonRoot, LSN) {
  const $=id=>LSN.byId(id);
  const esc=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  const RX=/(\/\/[^\n]*|#[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`[^`]*`)|(\b(?:const|let|return|if|require|new|func|package|import|interface|error|nil)\b)|(\b\d+\b|\btrue\b|\bfalse\b|\bnull\b)/g;
  function hl(src){let out='',last=0;src.replace(RX,(m,c,s,k,n,i)=>{out+=esc(src.slice(last,i));out+='<span class="'+(c?'c':s?'s':k?'k':'num')+'">'+esc(m)+'</span>';last=i+m.length;return m});return out+esc(src.slice(last))}
  lessonRoot.querySelectorAll('pre[data-lang] code').forEach(c=>c.innerHTML=hl(c.textContent));

  // ---------- toc + progress ----------
  const sections=[...lessonRoot.querySelectorAll('main section')],toc=$('toc');
  let done={};try{done=JSON.parse(localStorage.getItem('grpc-done')||'{}')}catch(e){}
  sections.forEach(s=>{const li=document.createElement('li');li.innerHTML='<a href="#'+s.id+'"><span class="tick"></span>'+s.dataset.title+'</a>';toc.appendChild(li);
    const b=s.querySelector('.done-btn');if(b)b.onclick=()=>{done[s.id]=!done[s.id];try{localStorage.setItem('grpc-done',JSON.stringify(done))}catch(e){}render()}});
  function render(){let n=0;sections.forEach(s=>{const on=!!done[s.id];if(on)n++;toc.querySelector('a[href="#'+s.id+'"]').classList.toggle('done',on);const b=s.querySelector('.done-btn');if(b){b.setAttribute('aria-pressed',on);b.textContent=on?'✓ Studied':'Mark as studied'}});
    const p=Math.round(n/sections.length*100);$('pct').textContent=p;$('barfill').style.width=p+'%'}
  render();

  // ---------- proto explorer ----------
  const TIPS={
    syntax:['syntax = "proto3"','Says which version of the Protobuf language this file uses. proto3 is the current default: every field is optional and missing fields read as their default value (empty string, 0, false).'],
    package:['package','A namespace, like a folder name. It becomes part of the method path on the wire: <code>/bookstore.Bookstore/GetBook</code>, and prevents name clashes between teams.'],
    message:['message','A data shape, like a class or a TypeScript interface. Code generators turn each message into a real class or struct in your language.'],
    scalar:['string (a scalar type)','Built-in types include <code>string</code>, <code>bytes</code>, <code>bool</code>, <code>int32</code>, <code>int64</code>, <code>double</code>, <code>float</code> and enums. Types are fixed: sending a number where a string is expected fails at compile time, not in production.'],
    tag:['= 1 (the field number)','The field number is what actually travels on the wire, not the name <code>id</code>. That makes messages small, and it means: never change or reuse a number once clients use it. Numbers 1–15 encode in one byte, so give them to your most frequent fields.'],
    bool:['bool','Encoded as a varint: true is <code>01</code>. False is the default, so in proto3 a false field isn\'t sent at all. Try it in the next section.'],
    repeated:['repeated','A list. <code>repeated Book books</code> is an array of Book messages, like <code>Book[]</code>.'],
    service:['service','A group of callable methods: the gRPC equivalent of a REST controller. The generator creates a client stub you call and a server interface you implement.'],
    unary:['Unary RPC','One request, one response. The everyday case, like a REST GET or POST.'],
    sstream:['Server streaming · returns (stream Book)','The client sends one request and the server sends back many Book messages over time, then ends the stream. Good for large result sets or live feeds.'],
    cstream:['Client streaming · (stream Book)','The client sends many messages, then the server replies once. Good for uploads and batch inserts.'],
    bidi:['Bidirectional streaming','Both sides send messages independently on the same call until they\'re done. Good for chat, live collaboration and real-time control.']
  };
  lessonRoot.querySelectorAll('#protoSrc [data-tip]').forEach(el=>{
    el.tabIndex=0;el.setAttribute('role','button');
    const go=()=>{lessonRoot.querySelectorAll('#protoSrc .on').forEach(x=>x.classList.remove('on'));el.classList.add('on');const t=TIPS[el.dataset.tip];$('explain').innerHTML='<b>'+t[0]+'</b>'+t[1]};
    el.addEventListener('click',go);el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}});
  });

  // ---------- protobuf encoder ----------
  const te=new TextEncoder();
  function varint(n){const o=[];n=Math.max(0,Math.floor(n));while(n>127){o.push((n&127)|128);n=Math.floor(n/128)}o.push(n);return o}
  function enc(){
    const id=$('w-id').value,title=$('w-title').value,author=$('w-author').value,year=parseInt($('w-year').value||'0',10)||0,stockRaw=$('w-stock').value.trim().toLowerCase(),stock=stockRaw==='true'||stockRaw==='1';
    const segs=[]; // {cls, bytes, label}
    const str=(num,name,v)=>{if(!v)return;const b=[...te.encode(v)];segs.push({k:'t',b:[(num<<3)|2],l:name+' tag'});segs.push({k:'l',b:varint(b.length),l:'length '+b.length});segs.push({k:'v',b,l:name})};
    str(1,'id',id);str(2,'title',title);str(3,'author',author);
    if(year){segs.push({k:'t',b:[(4<<3)|0],l:'year tag'});segs.push({k:'v',b:varint(year),l:'year varint'})}
    if(stock){segs.push({k:'t',b:[(5<<3)|0],l:'in_stock tag'});segs.push({k:'v',b:[1],l:'true'})}
    const pb=segs.reduce((a,s)=>a+s.b.length,0);
    const obj={};if(id)obj.id=id;obj.title=title;obj.author=author;obj.year=year;obj.inStock=stock;
    const full={id:id,title:title,author:author,year:year,inStock:stock};
    const js=JSON.stringify(full),jb=te.encode(js).length;
    $('jsonOut').textContent=js;$('jsonSize').textContent=jb;$('pbSize').textContent=pb;
    $('pbPct').textContent=jb?Math.round((1-pb/jb)*100)+'%':'—';
    $('jsonBar').style.width='100%';$('pbBar').style.width=(jb?pb/jb*100:0)+'%';
    const col={t:'background:var(--accent);color:var(--on-fill)',l:'background:var(--c3);color:var(--on-fill)',v:''};
    $('bytes').innerHTML=segs.length?segs.map(s=>s.b.map(x=>'<span class="'+(s.k==='t'?'t':'')+'" style="'+col[s.k]+'" title="'+esc(s.l)+'">'+x.toString(16).padStart(2,'0')+'</span>').join('')).join(''):'<span>(empty message: 0 bytes)</span>';
  }
  ['w-id','w-title','w-author','w-year','w-stock'].forEach(i=>$(i).addEventListener('input',enc));enc();

  // ---------- call type simulator ----------
  const CALLS={
    unary:{name:'Unary',cls:'p1',color:'var(--c1)',desc:'<b>One request, one response.</b> The client waits for a single reply, exactly like a function call.',use:'Use for: fetch a book, create an order, check a status.',
      ev:[['c','GetBookRequest {id:"1"}'],['s','Book {title:"gRPC Fundamentals"}'],['end','status OK']]},
    sstream:{name:'Server streaming',cls:'p2',color:'var(--c2)',desc:'<b>One request, many responses.</b> The server keeps writing messages until it closes the stream.',use:'Use for: big result lists, live price feeds, log tailing.',
      ev:[['c','ListBooks {}'],['s','Book #1 gRPC Fundamentals'],['s','Book #2 Protobuf in Practice'],['s','Book #3 Streaming APIs'],['end','status OK (stream closed)']]},
    cstream:{name:'Client streaming',cls:'p3',color:'var(--c3)',desc:'<b>Many requests, one response.</b> The client streams messages, says it\'s done, and the server answers once.',use:'Use for: file upload in chunks, batch inserts, sensor readings.',
      ev:[['c','Book #1'],['c','Book #2'],['c','Book #3'],['c','(client done)'],['s','BookList {count: 3}'],['end','status OK']]},
    bidi:{name:'Bidirectional',cls:'p4',color:'var(--c4)',desc:'<b>Both sides stream independently</b> on one call. Neither has to wait for the other.',use:'Use for: chat, multiplayer, live collaboration, control channels.',
      ev:[['c','Chat: "Draft Book"'],['s','ack "Draft Book"'],['c','Chat: "Another Draft"'],['s','typing…'],['s','ack "Another Draft"'],['c','(client done)'],['end','status OK']]}
  };
  let cur='unary',timer=null;
  const ct=$('ctabs');
  Object.keys(CALLS).forEach(k=>{const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.textContent=CALLS[k].name;b.onclick=()=>{cur=k;showCall(false)};ct.appendChild(b)});
  function lane(n,color){
    const ev=CALLS[cur].ev;
    let s='<defs><marker id="cm" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="'+color+'"/></marker></defs>';
    s+='<text x="110" y="22" text-anchor="middle" font-weight="700">Client</text><text x="530" y="22" text-anchor="middle" font-weight="700">Server</text>';
    s+='<line x1="110" y1="32" x2="110" y2="292" class="ln"/><line x1="530" y1="32" x2="530" y2="292" class="ln"/>';
    const step=Math.min(40,250/ev.length);
    ev.slice(0,n).forEach((e,i)=>{const y=52+i*step;
      if(e[0]==='end'){s+='<text x="320" y="'+(y+4)+'" text-anchor="middle" font-size="12" font-weight="700" fill="var(--c2)">'+esc(e[1])+'</text>';return}
      const x1=e[0]==='c'?110:530,x2=e[0]==='c'?526:114;
      s+='<line x1="'+x1+'" y1="'+y+'" x2="'+x2+'" y2="'+y+'" stroke="'+color+'" stroke-width="2" marker-end="url(#cm)"/>';
      s+='<rect x="'+(320-110)+'" y="'+(y-16)+'" width="220" height="15" fill="var(--paper)"/><text x="320" y="'+(y-5)+'" text-anchor="middle" font-size="12" class="mono">'+esc(e[1])+'</text>';
    });
    $('lane').innerHTML=s;
  }
  function showCall(run){
    clearInterval(timer);const c=CALLS[cur];
    [...ct.children].forEach(b=>b.setAttribute('aria-selected',b.textContent===c.name));
    $('cdesc').innerHTML='<span class="pill '+c.cls+'">'+c.name+'</span> '+c.desc;$('cuse').textContent=c.use;
    if(!run){lane(c.ev.length,c.color);$('clog').textContent='Press Run to replay the call.';return}
    let n=0;$('clog').textContent='';lane(0,c.color);
    timer=LSN.setInterval(()=>{n++;lane(n,c.color);const e=c.ev[n-1];$('clog').textContent+=(e[0]==='c'?'client → server  ':e[0]==='s'?'server → client  ':'                  ')+e[1]+'\n';if(n>=c.ev.length)clearInterval(timer)},650);
  }
  $('crun').onclick=()=>showCall(true);showCall(false);

  // ---------- deadline sim ----------
  function dsim(){
    const D=+$('dl').value,A=+$('da').value,B=+$('db').value,hop=25;
    $('dlv').textContent=D+' ms';$('dav').textContent=A+' ms';$('dbv').textContent=B+' ms';
    const tB=hop+A/2+hop;               // when B receives the call (A does half its work first)
    const remB=D-tB;
    const bEnd=tB+B;
    const total=bEnd+hop+A/2+hop;
    let verdict,ok;
    if(remB<=0){ok=false;verdict='A ran out of time before calling B. A returns DEADLINE_EXCEEDED; B is never called.'}
    else if(B>remB){ok=false;verdict='B received only '+Math.round(remB)+' ms of budget. B is cancelled at the deadline, so it stops wasting work; the client gets DEADLINE_EXCEEDED.'}
    else if(total>D){ok=false;verdict='B finished, but the trip back took too long. The client gets DEADLINE_EXCEEDED at '+D+' ms.'}
    else {ok=true;verdict='Finished in '+Math.round(total)+' ms, within the '+D+' ms deadline. B received '+Math.round(remB)+' ms of remaining budget.'}
    $('dverdict').className='verdict '+(ok?'ok':'no');$('dverdict').textContent=ok?'OK':'DEADLINE_EXCEEDED';$('dtext').textContent=verdict;
    const scale=600/Math.max(D,total,100)*0.92,X=t=>40+t*scale;
    let s='';
    const row=(y,label,a,b,color)=>{s+='<text x="36" y="'+(y+14)+'" text-anchor="end" font-size="12">'+label+'</text>';if(b>a)s+='<rect x="'+X(a)+'" y="'+y+'" width="'+Math.max(2,(b-a)*scale)+'" height="20" rx="4" fill="'+color+'"/>'};
    row(30,'Client',0,Math.min(total,D),'var(--accent-soft)');
    row(70,'A',hop,Math.min(tB-hop,D),'var(--c1-bg)');row(70,'',Math.min(bEnd+hop,D),Math.min(total-hop,D),'var(--c1-bg)');
    if(remB>0)row(110,'B',tB,Math.min(bEnd,D),B>remB?'var(--bad-bg)':'var(--c2-bg)');
    s+='<line x1="'+X(D)+'" y1="16" x2="'+X(D)+'" y2="150" stroke="var(--bad)" stroke-width="2" stroke-dasharray="5 4"/><text x="'+X(D)+'" y="168" text-anchor="middle" font-size="12" class="red" font-weight="700">deadline '+D+' ms</text>';
    s+='<text x="40" y="184" font-size="11" class="muted">0 ms</text>';
    $('dsvg').innerHTML=s;
  }
  ['dl','da','db'].forEach(i=>$(i).addEventListener('input',dsim));dsim();

  // ---------- status codes ----------
  const ST={
    'Retry with backoff':['ok',[[14,'UNAVAILABLE','Server is down or restarting, or the connection dropped. The classic retryable code.','HTTP 503'],[8,'RESOURCE_EXHAUSTED','Rate limit or quota hit. Retry later, slowly.','HTTP 429'],[10,'ABORTED','Concurrency conflict, e.g. a transaction aborted. Retry the whole read-modify-write.','HTTP 409']]],
    'Fix the request':['no',[[3,'INVALID_ARGUMENT','The request itself is wrong. Retrying sends the same bad data.','HTTP 400'],[5,'NOT_FOUND','The thing doesn\'t exist.','HTTP 404'],[6,'ALREADY_EXISTS','Create failed because it exists already.','HTTP 409'],[9,'FAILED_PRECONDITION','System isn\'t in the right state (e.g. deleting a non-empty folder).','HTTP 400'],[16,'UNAUTHENTICATED','No or invalid credentials. Get a new token first.','HTTP 401'],[7,'PERMISSION_DENIED','Known caller, not allowed.','HTTP 403'],[12,'UNIMPLEMENTED','Method doesn\'t exist on this server (often a version mismatch).','HTTP 501']]],
    'Depends / careful':['maybe',[[4,'DEADLINE_EXCEEDED','Ran out of time. The work may have happened anyway, so only retry idempotent calls, and with a fresh deadline.','HTTP 504'],[1,'CANCELLED','The caller gave up. Usually nothing to do.','HTTP 499'],[2,'UNKNOWN','An error with no better code. Investigate.','HTTP 500'],[13,'INTERNAL','A bug or broken invariant on the server. Don\'t hammer it.','HTTP 500'],[0,'OK','Success.','HTTP 200']]]
  };
  const stb=$('stabs');
  Object.keys(ST).forEach(k=>{const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.textContent=k;b.onclick=()=>showS(k);stb.appendChild(b)});
  function showS(k){[...stb.children].forEach(b=>b.setAttribute('aria-selected',b.textContent===k));const [r,rows]=ST[k];
    const lab={ok:['Retry','ok'],no:['Don\'t retry','no'],maybe:['It depends','pa']}[r];
    $('slist').innerHTML=rows.map(x=>'<div class="code-row"><div class="n">'+x[0]+'</div><div><b>'+x[1]+'</b><span class="d">'+x[2]+'</span></div><span class="r '+lab[1]+'">'+lab[0]+' · '+x[3]+'</span></div>').join('')}
  showS('Retry with backoff');

  // ---------- scenario picker ----------
  const SC=[
    ['Your Kubernetes services call each other 50,000 times a second.','gRPC','Internal, high volume, both ends share the contract: binary messages and HTTP/2 shine here.'],
    ['Third-party developers will build integrations against your public API.','REST','Everyone knows REST, it works from any language and curl, and JSON is easy to debug.'],
    ['A React dashboard needs nested data from users, orders and reviews on one screen.','GraphQL','One query, exactly the fields the screen needs, without three REST round trips.'],
    ['A pricing service must push live price changes to five internal consumers.','gRPC','Server streaming over one long-lived HTTP/2 connection per consumer.']
  ];
  $('choose').innerHTML=SC.map((s,i)=>'<div class="sc" data-a="'+s[1]+'"><p class="q">'+s[0]+'</p><div class="opts">'+['REST','GraphQL','gRPC'].map(o=>'<button type="button">'+o+'</button>').join('')+'</div><div class="why" hidden>'+s[2]+'</div></div>').join('');
  lessonRoot.querySelectorAll('#choose .sc').forEach(sc=>sc.querySelectorAll('button').forEach(b=>b.onclick=()=>{if(sc.dataset.done)return;sc.dataset.done=1;const ok=b.textContent===sc.dataset.a;b.classList.add(ok?'right':'wrong');if(!ok)[...sc.querySelectorAll('button')].find(x=>x.textContent===sc.dataset.a).classList.add('right');const w=sc.querySelector('.why');w.hidden=false;w.textContent=(ok?'Yes. ':'Best fit: '+sc.dataset.a+'. ')+w.textContent}));

  // ---------- quiz ----------
  const Q=[
    ['What actually identifies a field in protobuf bytes?',['Its name','Its field number','Its position in the file','Its type name'],1,'Only the number travels. That\'s why renaming is safe and renumbering breaks clients.'],
    ['A message has in_stock = false. How many bytes does that field take in proto3?',['1','2','0','8'],2,'Default values are not sent at all.'],
    ['Which call type fits uploading a large file in chunks?',['Unary','Server streaming','Client streaming','None'],2,'Many messages from the client, one final response.'],
    ['Your L4 load balancer sends all gRPC traffic to one of three servers. Why?',['gRPC is single-threaded','One long-lived HTTP/2 connection carries every call','Protobuf is too small','TLS pins the server'],1,'Balance per call with an L7 proxy (Envoy) or client-side load balancing.'],
    ['Which status code is generally safe to retry with backoff?',['INVALID_ARGUMENT','PERMISSION_DENIED','UNAVAILABLE','NOT_FOUND'],2,'The server or connection was temporarily down; the request itself was fine.'],
    ['Client sets a 1 s deadline. Service A spends 900 ms, then calls B. What should B get?',['A fresh 1 s','About 100 ms of remaining budget','No deadline','10 s'],1,'Deadlines propagate the remaining time so B stops when the caller gives up.'],
    ['Why can\'t a browser call a gRPC server directly?',['Browsers can\'t do HTTPS','Browser APIs don\'t expose HTTP/2 frames and trailers that gRPC needs','gRPC only works in Go','Protobuf is illegal in JS'],1,'Use gRPC-Web through a proxy, or a REST/GraphQL gateway.']
  ];
  let score=0;
  Q.forEach((q,qi)=>{const d=document.createElement('div');d.className='q';d.innerHTML='<p class="qt">'+(qi+1)+'. '+esc(q[0])+'</p><div class="opts"></div><div class="why" hidden></div>';const o=d.querySelector('.opts');
    q[1].forEach((t,oi)=>{const b=document.createElement('button');b.type='button';b.textContent=t;b.onclick=()=>{if(d.dataset.done)return;d.dataset.done=1;if(oi===q[2]){b.classList.add('right');score++;$('score').textContent=score}else{b.classList.add('wrong');o.children[q[2]].classList.add('right')}const w=d.querySelector('.why');w.textContent=q[3];w.hidden=false};o.appendChild(b)});
    $('quizBox').appendChild(d)});
}
