// rest lesson: contents rail with studied sections, demos and quiz.
// Ported from prototype/site/rest-lesson.html (the same lesson as the claude.ai
// artifact). mount() runs when the lesson opens: `lessonRoot` is the element
// that holds the lesson's markup, and LSN is the lesson kit (./kit.js). The
// code is the original's, kept as close as possible so the lesson behaves the
// same; only document lookups, timers and window listeners go through LSN.
import './rest.css';

export default function mount(lessonRoot, LSN) {
  // ---------- TOC + progress ----------
  const sections=[...lessonRoot.querySelectorAll('main section')];
  const toc=LSN.byId('toc');
  let done={};
  try{done=JSON.parse(localStorage.getItem('rest-done')||'{}')}catch(e){done={}}
  sections.forEach(s=>{
    const li=document.createElement('li');
    li.innerHTML='<a href="#'+s.id+'"><span class="tick"></span>'+s.dataset.title+'</a>';
    toc.appendChild(li);
    const b=s.querySelector('.done-btn[aria-pressed]');
    if(b){b.addEventListener('click',()=>{done[s.id]=!done[s.id];save();render()})}
  });
  function save(){try{localStorage.setItem('rest-done',JSON.stringify(done))}catch(e){}}
  function render(){
    let n=0;
    sections.forEach(s=>{
      const on=!!done[s.id]; if(on)n++;
      toc.querySelector('a[href="#'+s.id+'"]').classList.toggle('done',on);
      const b=s.querySelector('.done-btn[aria-pressed]');
      if(b){b.setAttribute('aria-pressed',on);b.textContent=on?'✓ Studied':'Mark as studied'}
    });
    const p=Math.round(n/sections.length*100);
    LSN.byId('pct').textContent=p;
    LSN.byId('barfill').style.width=p+'%';
  }
  render();

  // ---------- Method explorer ----------
  const M={
    GET:{c:'get',what:'Reads data. Never changes anything on the server.',ex:'Open Instagram: your app sends GET /feed to load posts.',curl:'curl http://example.com/posts/1',res:'200 OK  →  { "id": 1, "title": "My First Blog Post" }\n404 Not Found  →  no post with that id'},
    POST:{c:'post',what:'Creates a new resource inside a collection. The server picks the id.',ex:'Submitting a sign-up form: POST /users with name, email, password.',curl:'curl -X POST -H "Content-Type: application/json" \\\n  -d \'{"title":"My First Blog Post","content":"Hi"}\' \\\n  http://example.com/posts',res:'201 Created + Location: /posts/1\n400 Bad Request  →  missing title\n409 Conflict  →  e.g. email already registered'},
    PUT:{c:'put',what:'Replaces the whole resource at a known URL with what you send.',ex:'Saving an edited profile form where every field is sent back.',curl:'curl -X PUT -H "Content-Type: application/json" \\\n  -d \'{"title":"Updated","content":"Updated content."}\' \\\n  http://example.com/posts/1',res:'200 OK  →  updated object\n204 No Content  →  updated, no body\n404 Not Found'},
    PATCH:{c:'patch',what:'Changes only the fields you send; the rest stay as they are.',ex:'Marking a task done: PATCH /tasks/9 with {"status":"done"}.',curl:'curl -X PATCH -H "Content-Type: application/json" \\\n  -d \'{"title":"Just the title"}\' \\\n  http://example.com/posts/1',res:'200 OK  →  updated object\n204 No Content\n404 Not Found'},
    DELETE:{c:'del',what:'Removes the resource. Deleting again changes nothing further.',ex:'Removing an item from your cart: DELETE /cart/items/3.',curl:'curl -X DELETE http://example.com/posts/1',res:'204 No Content  →  deleted\n404 Not Found  →  already gone / never existed'}
  };
  const mt=LSN.byId('mtabs'),mp=LSN.byId('mpanel');
  Object.keys(M).forEach((k,i)=>{const b=document.createElement('button');b.type='button';b.role='tab';b.textContent=k;b.onclick=()=>showM(k);mt.appendChild(b)});
  function esc(s){return s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}
  function showM(k){const d=M[k];
    [...mt.children].forEach(b=>b.setAttribute('aria-selected',b.textContent===k));
    mp.innerHTML='<p style="margin-top:0"><span class="m '+d.c+'">'+k+'</span> '+d.what+'</p><p><b>Real life:</b> '+d.ex+'</p><pre><code>'+esc(d.curl)+'</code></pre><p style="margin-bottom:0"><b>Typical responses</b></p><pre style="margin-bottom:0"><code>'+esc(d.res)+'</code></pre>';}
  showM('GET');

  // ---------- Status codes ----------
  const C={
    '2xx Success':['c2',[[200,'OK','Worked. The body has the result.'],[201,'Created','A new resource was made. Look for a Location header.'],[204,'No Content','Worked, nothing to send back (typical for DELETE).']]],
    '3xx Redirect':['c3',[[301,'Moved Permanently','This resource has a new URL; update your links.'],[304,'Not Modified','Your cached copy is still good, use it.']]],
    '4xx Client error':['c4',[[400,'Bad Request','Malformed or missing data, e.g. invalid JSON.'],[401,'Unauthorized','Not logged in, or the token expired.'],[403,'Forbidden','Logged in, but not allowed to do this.'],[404,'Not Found','Nothing at that URL.'],[409,'Conflict','Clashes with current state, e.g. duplicate email.'],[422,'Unprocessable Entity','Valid JSON, but the values break the rules.'],[429,'Too Many Requests','Slow down, you hit the rate limit.']]],
    '5xx Server error':['c5',[[500,'Internal Server Error','Unhandled bug or crash on the server.'],[502,'Bad Gateway','A proxy got a bad answer from the server behind it.'],[503,'Service Unavailable','Down for maintenance or overloaded. Try later.']]]
  };
  const ct=LSN.byId('ctabs'),cl=LSN.byId('clist');
  Object.keys(C).forEach(k=>{const b=document.createElement('button');b.type='button';b.role='tab';b.textContent=k;b.onclick=()=>showC(k);ct.appendChild(b)});
  function showC(k){[...ct.children].forEach(b=>b.setAttribute('aria-selected',b.textContent===k));
    const [cls,rows]=C[k];cl.innerHTML=rows.map(r=>'<div class="code-row"><div class="num-b '+cls+'">'+r[0]+'</div><div><b>'+r[1]+'</b><span>'+r[2]+'</span></div></div>').join('')}
  showC('2xx Success');

  // ---------- Playground ----------
  let db=[{id:1,title:'Welcome to REST',content:'Seeded example post.'}],nid=2;
  const $=id=>LSN.byId(id);
  const presets=[['GET','/posts',''],['GET','/posts/1',''],['POST','/posts','{"title":"My First Blog Post","content":"This is my first blog post."}'],['PUT','/posts/1','{"title":"My Updated Blog Post","content":"Updated content."}'],['PATCH','/posts/1','{"title":"Only the title changed"}'],['DELETE','/posts/1',''],['GET','/posts/999',''],['POST','/posts','{"content":"no title here"}']];
  presets.forEach(p=>{const b=document.createElement('button');b.type='button';b.textContent=p[0]+' '+p[1]+(p[0]==='POST'&&!p[2].includes('title')?' (bad)':'');b.onclick=()=>{$('simMethod').value=p[0];$('simPath').value=p[1];if(p[2])$('simBody').value=p[2];send()};$('presets').appendChild(b)});
  const pill={2:'c2',3:'c3',4:'c4',5:'c5'};
  const names={200:'OK',201:'Created',204:'No Content',400:'Bad Request',404:'Not Found',405:'Method Not Allowed'};
  function api(m,path,raw){
    const mm=path.match(/^\/posts\/?(\d+)?\/?$/);
    if(!mm) return [404,{error:'No such endpoint. Try /posts or /posts/{id}'}];
    const id=mm[1]?+mm[1]:null;
    let body=null;
    if(['POST','PUT','PATCH'].includes(m)){try{body=JSON.parse(raw||'{}')}catch(e){return [400,{error:'Body is not valid JSON'}]}}
    if(id===null){
      if(m==='GET')return [200,db];
      if(m==='POST'){if(!body.title)return [400,{error:'title is required'}];const p={id:nid++,title:body.title,content:body.content||''};db.push(p);return [201,p,{'Location':'/posts/'+p.id}]}
      return [405,{error:m+' is not allowed on a collection. Add an id: /posts/1'}];
    }
    const i=db.findIndex(p=>p.id===id);
    if(m==='POST')return [405,{error:'POST goes to the collection: /posts'}];
    if(i<0)return [404,{error:'Post '+id+' not found'}];
    if(m==='GET')return [200,db[i]];
    if(m==='PUT'){if(!body.title)return [400,{error:'PUT replaces the whole post, so title is required'}];db[i]={id,title:body.title,content:body.content||''};return [200,db[i]]}
    if(m==='PATCH'){db[i]=Object.assign({},db[i],body,{id});return [200,db[i]]}
    if(m==='DELETE'){db.splice(i,1);return [204,null]}
  }
  function send(){
    const m=$('simMethod').value,path=$('simPath').value.trim()||'/',raw=$('simBody').value;
    const hasBody=['POST','PUT','PATCH'].includes(m);
    let curl='curl'+(m!=='GET'?' -X '+m:'');
    if(hasBody)curl+=' -H "Content-Type: application/json" \\\n  -d \''+raw.trim()+'\'';
    curl+=(hasBody?' \\\n  ':' ')+'http://example.com'+path;
    $('simCurl').textContent=curl;
    const [st,data,hdr]=api(m,path,raw);
    $('simStatus').innerHTML='<span class="status-pill '+pill[String(st)[0]]+'">'+st+' '+(names[st]||'')+'</span>';
    let out='HTTP/1.1 '+st+' '+(names[st]||'')+'\n';
    if(hdr)for(const h in hdr)out+=h+': '+hdr[h]+'\n';
    out+=data===null?'\n(no response body)':'Content-Type: application/json\n\n'+JSON.stringify(data,null,2);
    $('simRes').textContent=out;
  }
  $('simSend').onclick=send;
  $('simMethod').onchange=()=>{$('simBody').disabled=!['POST','PUT','PATCH'].includes($('simMethod').value)};
  $('simMethod').value='GET';$('simPath').value='/posts';send();$('simBody').disabled=true;

  // ---------- Token bucket ----------
  let tok=5;const log=[];
  function tbRender(){$('tbTok').textContent=tok;$('tbVis').innerHTML=Array.from({length:5},(_,i)=>'<span class="'+(i<tok?'on':'')+'">●</span>').join('')}
  $('tbSend').onclick=()=>{
    const t=new Date().toLocaleTimeString();
    if(tok>0){tok--;log.unshift(t+'  200 OK                 X-RateLimit-Remaining: '+tok)}
    else log.unshift(t+'  429 Too Many Requests  Retry-After: 1');
    $('tbLog').textContent=log.slice(0,5).join('\n');tbRender();
  };
  LSN.setInterval(()=>{if(tok<5){tok++;tbRender()}},1000);tbRender();

  // ---------- Offset visual ----------
  function offRender(){
    const o=+$('offR').value,l=+$('limR').value;$('offV').textContent=o;$('limV').textContent=l;
    let h='';for(let i=1;i<=52;i++){h+='<span class="'+(i<=o?'skip':(i<=o+l?'on':''))+'">'+i+'</span>'}
    $('offVis').innerHTML=h;$('offUrl').textContent='GET /posts?offset='+o+'&limit='+l+'  → returns posts '+(o+1)+'–'+Math.min(o+l,52)+' of 52';
  }
  $('offR').oninput=offRender;$('limR').oninput=offRender;offRender();

  // ---------- Quiz ----------
  const Q=[
    ['You send the same DELETE /posts/5 three times. What is true?',['A new post is created each time','The end state is the same as sending it once','The server crashes','It becomes a POST'],1,'DELETE is idempotent: after the first call the post is gone; repeats leave the same state (often returning 404).'],
    ['Which status code fits a successful POST that created a user?',['200 OK','204 No Content','201 Created','302 Found'],2,'201 Created, ideally with a Location header pointing at the new user.'],
    ['Your token expired. The API should return…',['403 Forbidden','401 Unauthorized','404 Not Found','500 Internal Server Error'],1,'401 means "I can\'t confirm who you are". 403 is for known users without permission.'],
    ['Which URL follows REST naming?',['POST /createOrder','GET /getOrders','GET /orders/12','POST /orders/delete/12'],2,'Nouns in the URL; the method supplies the verb.'],
    ['You only want to change a task\'s status field. Best method?',['PATCH','PUT','GET','OPTIONS'],0,'PATCH updates just the fields you send. PUT expects the full object.'],
    ['An infinite-scroll feed with new posts arriving constantly should use…',['Offset pagination','No pagination','Cursor pagination','A bigger limit'],2,'Cursors don\'t shift when new items are inserted, so no duplicates or gaps.']
  ];
  let score=0;const qb=$('quizBox');
  Q.forEach((q,qi)=>{
    const d=document.createElement('div');d.className='q';
    d.innerHTML='<p class="qt">'+(qi+1)+'. '+q[0]+'</p><div class="opts"></div><div class="why" hidden></div>';
    const opts=d.querySelector('.opts');
    q[1].forEach((o,oi)=>{const b=document.createElement('button');b.type='button';b.textContent=o;
      b.onclick=()=>{if(d.dataset.done)return;d.dataset.done=1;
        if(oi===q[2]){b.classList.add('right');score++;$('score').textContent=score}
        else{b.classList.add('wrong');opts.children[q[2]].classList.add('right')}
        const w=d.querySelector('.why');w.textContent=q[3];w.hidden=false};
      opts.appendChild(b)});
    qb.appendChild(d);
  });
}
