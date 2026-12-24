// graphql lesson: contents rail with studied sections, demos and quiz.
// Ported from prototype/site/graphql-lesson.html (the same lesson as the claude.ai
// artifact). mount() runs when the lesson opens: `lessonRoot` is the element
// that holds the lesson's markup, and LSN is the lesson kit (./kit.js). The
// code is the original's, kept as close as possible so the lesson behaves the
// same; only document lookups, timers and window listeners go through LSN.
import './graphql.css';

export default function mount(lessonRoot, LSN) {
  const $=id=>LSN.byId(id);
  const esc=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  // ---------- highlighter ----------
  const RX=/(\/\/[^\n]*|#[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)|(\b(?:query|mutation|subscription|fragment|type|on|const|let|return|async|await|new|require|if)\b)|(\$\w+|@\w+|\b\d+\b|\btrue\b|\bfalse\b|\bnull\b)/g;
  function hl(src){let out='',last=0;src.replace(RX,(m,c,s,k,n,i)=>{out+=esc(src.slice(last,i));out+='<span class="'+(c?'c':s?'s':k?'k':'num')+'">'+esc(m)+'</span>';last=i+m.length;return m});return out+esc(src.slice(last))}
  lessonRoot.querySelectorAll('pre[data-lang] code').forEach(c=>{if(c.closest('pre').dataset.lang!=='t')c.innerHTML=hl(c.textContent)});

  // ---------- TOC + progress ----------
  const sections=[...lessonRoot.querySelectorAll('main section')],toc=$('toc');
  let done={};try{done=JSON.parse(localStorage.getItem('gql-done')||'{}')}catch(e){}
  sections.forEach(s=>{const li=document.createElement('li');li.innerHTML='<a href="#'+s.id+'"><span class="tick"></span>'+s.dataset.title+'</a>';toc.appendChild(li);
    const b=s.querySelector('.done-btn');if(b)b.onclick=()=>{done[s.id]=!done[s.id];try{localStorage.setItem('gql-done',JSON.stringify(done))}catch(e){}render()}});
  function render(){let n=0;sections.forEach(s=>{const on=!!done[s.id];if(on)n++;toc.querySelector('a[href="#'+s.id+'"]').classList.toggle('done',on);const b=s.querySelector('.done-btn');if(b){b.setAttribute('aria-pressed',on);b.textContent=on?'✓ Studied':'Mark as studied'}});
    const p=Math.round(n/sections.length*100);$('pct').textContent=p;$('barfill').style.width=p+'%'}
  render();

  // ---------- field picker ----------
  const BOOK={id:"1",title:"GraphQL Basics",description:"A beginner-friendly introduction to GraphQL.",publishedYear:2025,isbn:"978-1234567890",
    author:{id:"10",name:"Jane Smith",bio:"Jane writes about APIs and backend systems."},
    reviews:[{id:"100",rating:5,comment:"Clear and practical."},{id:"101",rating:4,comment:"Good examples."}]};
  const F={book:['id','title','description','publishedYear','isbn'],author:['id','name','bio'],reviews:['id','rating','comment']};
  const on={book:{title:1},author:{name:1},reviews:{rating:1}};
  const tree=$('tree');
  let h='<label>book(id: <select id="bid"><option value="1">"1"</option><option value="999">"999"</option></select>)</label>';
  F.book.forEach(f=>h+='<label class="ind"><input type="checkbox" data-g="book" data-f="'+f+'"'+(on.book[f]?' checked':'')+'> '+f+'</label>');
  ['author','reviews'].forEach(g=>{h+='<div class="grp ind">'+g+(g==='reviews'?' [ ]':'')+' {</div>';F[g].forEach(f=>h+='<label class="ind" style="padding-left:40px"><input type="checkbox" data-g="'+g+'" data-f="'+f+'"'+(on[g][f]?' checked':'')+'> '+f+'</label>');h+='<div class="ind" style="color:var(--muted)">}</div>'});
  tree.innerHTML=h;
  tree.addEventListener('change',e=>{const t=e.target;if(t.dataset.g){on[t.dataset.g][t.dataset.f]=t.checked?1:0}buildQ()});
  const restSize=JSON.stringify({book:{id:BOOK.id,title:BOOK.title,description:BOOK.description,publishedYear:BOOK.publishedYear,isbn:BOOK.isbn},author:BOOK.author,reviews:BOOK.reviews}).length;
  function pick(o,g){const r={};F[g].forEach(f=>{if(on[g][f])r[f]=o[f]});return r}
  function buildQ(){
    const id=$('bid').value;
    let q='query {\n  book(id: "'+id+'") {\n';
    F.book.forEach(f=>{if(on.book[f])q+='    '+f+'\n'});
    ['author','reviews'].forEach(g=>{const fs=F[g].filter(f=>on[g][f]);if(fs.length)q+='    '+g+' { '+fs.join(' ')+' }\n'});
    q+='  }\n}';
    const any=Object.values(on).some(o=>Object.values(o).some(Boolean));
    $('pq').innerHTML=hl(q);
    let res,ok=true;
    if(!any){res={errors:[{message:'Field "book" of type "Book" must have a selection of subfields.',extensions:{code:'GRAPHQL_VALIDATION_FAILED'}}]};ok=false}
    else if(id==='999'){res={data:{book:null},errors:[{message:'Book not found',locations:[{line:2,column:3}],path:['book'],extensions:{code:'NOT_FOUND'}}]};ok=false}
    else{const b=pick(BOOK,'book');if(F.author.some(f=>on.author[f]))b.author=pick(BOOK.author,'author');if(F.reviews.some(f=>on.reviews[f]))b.reviews=BOOK.reviews.map(r=>pick(r,'reviews'));res={data:{book:b}}}
    const txt=JSON.stringify(res,null,2);$('pr').innerHTML=hl(txt);
    const gsize=JSON.stringify(res).length;
    const needs=['author','reviews'].filter(g=>F[g].some(f=>on[g][f])).length;
    $('meter').innerHTML=ok?'<div>GraphQL: <b>1</b> request, <b>'+gsize+'</b> bytes</div><div>Equivalent REST: <b>'+(1+needs)+'</b> request'+(needs?'s':'')+', ~<b>'+(needs===2?restSize:needs===1?Math.round(restSize*.72):Math.round(restSize*.45))+'</b> bytes (all fields)</div>':'<div>Status: HTTP <b>200</b>, but the body carries an <b>errors</b> array</div>';
  }
  $('bid').onchange=buildQ;buildQ();

  // ---------- subscription feed ----------
  const titles=[['Real-Time GraphQL','Mia Chen'],['Schema Design in Practice','Ravi Menon'],['Federation at Scale','Aisha Khan'],['Resolvers Deep Dive','Tom Varghese'],['Subscriptions with WebSockets','Lena Park']];
  let bid=4;
  $('pub').onclick=()=>{const t=titles[(bid-4)%titles.length];const d=document.createElement('div');d.textContent='{"data":{"bookAdded":{"id":"'+bid+'","title":"'+t[0]+'","author":{"name":"'+t[1]+'"}}}}';$('feed').prepend(d);bid++;while($('feed').children.length>4)$('feed').lastChild.remove()};

  // ---------- N+1 ----------
  function nR(){const n=+$('nR').value;$('nV').textContent=n;$('nA').textContent=n+1;$('nAt').textContent=(n+1)*5;
    $('sqA').innerHTML='<i class="b"></i>'+'<i></i>'.repeat(n)}
  $('nR').oninput=nR;nR();

  // ---------- depth ----------
  const chain=['authors','books','reviews','user','reviews','book','author','books','reviews'];
  function dR(){const d=+$('dR').value;$('dV').textContent=d;let q='query {\n',close='';
    for(let i=0;i<d;i++){q+='  '.repeat(i+1)+chain[i]+' {\n';close='  '.repeat(i+1)+'}\n'+close}
    q+='  '.repeat(d+1)+'id\n'+close+'}';$('dQ').innerHTML=hl(q);
    const okd=d<=5;$('dS').innerHTML='<span class="pill '+(okd?'ok':'no')+'">'+(okd?'Allowed':'Rejected')+'</span>';
    $('dO').innerHTML=hl(JSON.stringify(okd?{data:{authors:['… runs normally …']}}:{data:null,errors:[{message:'Query depth limit exceeded',extensions:{code:'QUERY_DEPTH_LIMIT_EXCEEDED',maxDepth:5,depth:d}}]},null,2))}
  $('dR').oninput=dR;dR();

  // ---------- quiz ----------
  const Q=[
    ['What does the ! in String! mean?',['The field is deprecated','The field can never be null','The field is a list','The field is private'],1,'! marks a non-null type: the server promises a value.'],
    ['Which operation type would a live chat use to receive new messages?',['query','mutation','subscription','fragment'],2,'Subscriptions keep a connection open and push events, usually over WebSockets.'],
    ['A query fetches 30 posts and each post\'s author with a naive resolver. How many DB queries?',['1','2','30','31'],3,'1 for posts + 30 for authors = N + 1 = 31. DataLoader brings it down to 2.'],
    ['In a resolver, where does Book.author find the authorId?',['args','parent','info','context'],1,'parent is the object returned one level up, here the book.'],
    ['A GraphQL response comes back with HTTP 200. What should the client still check?',['The Location header','The errors array','The cookie','Nothing'],1,'GraphQL often returns 200 with errors inside the body, sometimes alongside partial data.'],
    ['Why disable introspection in production?',['It slows queries','It exposes the whole schema to attackers','It breaks mutations','It disables caching'],1,'Introspection maps every type and field; useful in dev, a gift to attackers in public.'],
    ['In the Relay pattern, which value do you pass as after to get the next page?',['pageInfo.endCursor','edges.length','node.id','hasNextPage'],0,'Send after: endCursor while hasNextPage is true.']
  ];
  let score=0;
  Q.forEach((q,qi)=>{const d=document.createElement('div');d.className='q';d.innerHTML='<p class="qt">'+(qi+1)+'. '+esc(q[0])+'</p><div class="opts"></div><div class="why" hidden></div>';const o=d.querySelector('.opts');
    q[1].forEach((t,oi)=>{const b=document.createElement('button');b.type='button';b.textContent=t;b.onclick=()=>{if(d.dataset.done)return;d.dataset.done=1;if(oi===q[2]){b.classList.add('right');score++;$('score').textContent=score}else{b.classList.add('wrong');o.children[q[2]].classList.add('right')}const w=d.querySelector('.why');w.textContent=q[3];w.hidden=false};o.appendChild(b)});
    $('quizBox').appendChild(d)});
}
