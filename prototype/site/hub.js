/* Backend Hub runtime v2: state + cross-device sync, progress, search, quizzes, flashcards (spaced repetition),
   notes & highlights, glossary popovers, interview practice with Claude feedback, projects, dashboard. */
(function(){
  var D = window.HUB || {topics:[],sections:[],cards:{},glossary:[],focus:[],tests:{},extra:[]};
  var $ = function(s,r){return (r||document).querySelector(s)}, $$ = function(s,r){return [].slice.call((r||document).querySelectorAll(s))};
  var body = document.body;
  var PAGE = body.getAttribute('data-page') || ($('[data-continue]') ? 'home' : '');
  var SLUG = body.getAttribute('data-slug') || '';
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function stripTags(h){var d=document.createElement('div');d.innerHTML=h;return d.textContent}
  var TOP={}; D.topics.forEach(function(t){TOP[t.s]=t});
  var SEC={}; D.sections.forEach(function(s){SEC[s.id]=s});
  var CARD={}; Object.keys(D.cards).forEach(function(s){D.cards[s].forEach(function(c){CARD[c[0]]={id:c[0],f:c[1],b:c[2],s:s}})});
  var DAY=864e5, IV=[0,1,3,7,16,35,90], NEW_PER_DAY=20;
  function today(t){var d=t?new Date(t):new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}

  /* ================= state ================= */
  var KEY='hub-v2';
  function blank(){return {p:{done:{},quiz:{},tests:{},last:null,act:{},srs:{},deck:{},proj:{},conf:{},nt:{d:'',n:0},lab:{},u:0},n:{notes:{},ans:{},u:0},l:{code:{},proj:{},cur:null,u:0}}}
  function fill(s){var b=blank();['p','n','l'].forEach(function(k){s[k]=s[k]||{};for(var f in b[k])if(s[k][f]==null)s[k][f]=b[k][f]});return s}
  var S=(function(){
    var s=null; try{s=JSON.parse(localStorage.getItem(KEY))}catch(e){}
    if(!s||!s.p){ s=blank();
      try{ var d=JSON.parse(localStorage.getItem('hub-done')||'{}'); s.p.done=d||{}; Object.keys(s.p.done).forEach(function(k){s.p.deck[k]=1});
        s.p.quiz=JSON.parse(localStorage.getItem('hub-quiz')||'{}')||{}; var l=JSON.parse(localStorage.getItem('hub-last')||'null'); if(l&&l.s)s.p.last=l.s; }catch(e){}
    }
    return fill(s);
  })();
  var listeners=[]; function onState(fn){listeners.push(fn)} function emit(){listeners.forEach(function(f){try{f()}catch(e){}})}
  function saveLocal(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}
  function persist(part){S[part].u=Date.now();saveLocal();Sync.push(part)}
  function act(){var d=today();S.p.act[d]=(S.p.act[d]||0)+1}

  /* ================= sync (db + user capabilities, private per person) ================= */
  var Sync={db:null,refs:{},timers:{},busy:{},again:{},state:'local',
    init:function(){
      var self=this;
      if(!window.claude||typeof window.claude.use!=='function'){self.set('local');return}
      Promise.all([window.claude.use('db'),window.claude.use('user')]).then(function(r){
        var db=r[0],user=r[1]; if(!db||!user){self.set('local');return}
        return user.id().then(function(uid){
          if(!uid){self.set('local');return}
          self.db=db;
          self.refs={p:db.doc('data/users/'+uid+'/progress'),n:db.doc('data/users/'+uid+'/notes'),l:db.doc('data/users/'+uid+'/lab')};
          var changed=false;
          return Promise.all(['p','n','l'].map(function(part){
            return self.refs[part].get().then(function(snap){
              var rem=snap.exists?snap.data():null;
              if(rem&&rem.state&&(rem.u||0)>(S[part].u||0)){S[part]=rem.state;S[part].u=rem.u;changed=true}
              else if(S[part].u)self.push(part,true);
            });
          })).then(function(){fill(S);if(changed){saveLocal();emit()}self.set('synced')});
        });
      }).catch(function(){self.set('local')});
    },
    push:function(part,now){var self=this;if(!self.db)return;clearTimeout(self.timers[part]);self.timers[part]=setTimeout(function(){self.write(part)},now?0:1200)},
    write:function(part){
      var self=this; if(self.busy[part]){self.again[part]=true;return}
      self.busy[part]=true; self.set('saving');
      self.refs[part].set({u:S[part].u,state:JSON.parse(JSON.stringify(S[part]))}).then(function(){self.set('synced')},function(e){
        var c=e&&e.code; if(c==='invalid_argument'||c==='not_granted'||c==='revoked'||c==='capability_disabled'){self.db=null;self.set('local')}else self.set('error');
      }).then(function(){self.busy[part]=false;if(self.again[part]){self.again[part]=false;self.write(part)}});
    },
    set:function(st){this.state=st;paintSync()}
  };
  function paintSync(){
    var map={local:['This device','Saved in this browser. Open the hub from your claude.ai account to sync across devices.','Progress is saved on this device'],
      synced:['Synced','Saved to your account, available on your phone and laptop.','Progress synced to your account'],
      saving:['Syncing…','Saving to your account…','Saving…'],
      error:['Offline','Saved here; will sync when the connection is back.','Couldn\'t reach your account; saved on this device']};
    var m=map[Sync.state]||map.local;
    $$('[data-sync]').forEach(function(e){e.className='sync '+Sync.state;e.title=m[2]});
    $$('[data-sync-big]').forEach(function(e){e.textContent=m[0]});
    $$('[data-sync-note]').forEach(function(e){e.textContent=m[1]});
    $$('[data-note-status]').forEach(function(e){e.textContent=Sync.state==='synced'?'Saved and synced to your account.':Sync.state==='saving'?'Saving…':'Saved in this browser.'});
  }

  /* ================= spaced repetition ================= */
  function deckIds(){var o=[];Object.keys(S.p.deck).forEach(function(s){if(S.p.deck[s]&&D.cards[s])D.cards[s].forEach(function(c){o.push(c[0])})});return o}
  function newLeft(){return S.p.nt.d===today()?Math.max(0,NEW_PER_DAY-S.p.nt.n):NEW_PER_DAY}
  function queue(){var now=Date.now(),due=[],fresh=[];deckIds().forEach(function(id){var r=S.p.srs[id];if(!r)fresh.push(id);else if(r.d<=now)due.push(id)});due.sort(function(a,b){return S.p.srs[a].d-S.p.srs[b].d});return {due:due,fresh:fresh}}
  function dueCount(){var q=queue();return q.due.length+Math.min(q.fresh.length,newLeft())}
  function nextState(id,g){var r=S.p.srs[id]||{b:0,d:0},b=r.b,d,now=Date.now();
    if(g===0){b=0;d=now+10*60e3}else if(g===1){b=Math.max(1,b);d=now+Math.max(1,IV[b]/2)*DAY}else if(g===2){b=Math.min(6,b+1);d=now+IV[b]*DAY}else{b=Math.min(6,b+2);d=now+IV[b]*DAY}
    return {b:b,d:d}}
  function ivLabel(ms){var d=Math.round(ms/DAY);if(ms<DAY)return Math.round(ms/60e3)+' min';return d===1?'1 day':d<45?d+' days':Math.round(d/30)+' mo'}
  function grade(id,g){var isNew=!S.p.srs[id];S.p.srs[id]=nextState(id,g);if(isNew){if(S.p.nt.d!==today())S.p.nt={d:today(),n:0};S.p.nt.n++}act();persist('p')}

  /* ================= progress paint ================= */
  function streak(){var n=0,t=new Date();if(!S.p.act[today(t)])t=new Date(t-DAY);while(S.p.act[today(t)]){n++;t=new Date(t-DAY)}return n}
  function confCount(){return Object.keys(S.p.conf).filter(function(k){return S.p.conf[k]}).length}
  function paint(){
    var done=S.p.done,total=D.topics.length,n=0;
    D.topics.forEach(function(t){if(done[t.s])n++});
    var pct=total?Math.round(n/total*100):0;
    $$('[data-pct]').forEach(function(e){e.textContent=pct});
    $$('[data-done-count]').forEach(function(e){e.textContent=n});
    $$('[data-pct-bar]').forEach(function(e){e.style.width=pct+'%'});
    $$('[data-slug-link]').forEach(function(a){a.classList.toggle('is-done',!!done[a.getAttribute('data-slug-link')])});
    D.sections.forEach(function(s){
      var ts=D.topics.filter(function(t){return t.sec===s.id}),k=ts.filter(function(t){return done[t.s]}).length;
      $$('[data-sec-count="'+s.id+'"]').forEach(function(e){e.textContent=k+'/'+ts.length});
      $$('[data-sec-bar="'+s.id+'"]').forEach(function(e){e.style.width=(ts.length?k/ts.length*100:0)+'%'});
      $$('[data-sec-no="'+s.id+'"]').forEach(function(e){e.classList.toggle('full',ts.length>0&&k===ts.length)});
    });
    var due=dueCount();
    $$('[data-due]').forEach(function(e){e.textContent=due;e.hidden=!due});
    $$('[data-due-big]').forEach(function(e){e.textContent=due});
    var sk=streak();$$('[data-streak]').forEach(function(e){e.textContent=sk});$$('[data-streak-l]').forEach(function(e){e.textContent=sk===1?'day in a row':'days in a row'});
    $$('[data-conf-count]').forEach(function(e){e.textContent=confCount()});
    $$('[data-test-best]').forEach(function(e){var id=e.getAttribute('data-test-best'),b=S.p.tests[id];e.textContent=b!=null?'Best: '+b+'/'+((D.tests[id]||{}).n||'?'):''});
    var btn=$('[data-done-btn]'); if(btn){var on=!!done[SLUG];btn.setAttribute('aria-pressed',on);btn.textContent=on?'Studied ✓':'Mark as studied'}
    $$('[data-deck]').forEach(function(b){var on=!!S.p.deck[b.getAttribute('data-deck')];b.textContent=on?'In your deck ✓ (remove)':'Add to my review deck';b.classList.toggle('solid',!on)});
    $$('[data-proj]').forEach(function(p){var id=p.getAttribute('data-proj'),tot=+p.getAttribute('data-steps'),k=0;for(var i=0;i<tot;i++)if(S.p.proj[id+':'+i])k++;
      var c=$('[data-proj-count]',p);if(c)c.textContent=k;var bar=$('[data-proj-bar]',p);if(bar)bar.style.width=(tot?k/tot*100:0)+'%'});
    $$('[data-step]').forEach(function(c){c.checked=!!S.p.proj[c.getAttribute('data-step')]});
    $$('[data-iq]').forEach(function(q){var c=$('[data-conf]',q);if(c)c.checked=!!S.p.conf[q.getAttribute('data-iq')];q.classList.toggle('is-conf',!!S.p.conf[q.getAttribute('data-iq')])});
  }
  onState(paint);

  /* ================= topic page basics ================= */
  var doneBtn=$('[data-done-btn]');
  if(doneBtn)doneBtn.addEventListener('click',function(){
    if(S.p.done[SLUG])delete S.p.done[SLUG];else{S.p.done[SLUG]=1;S.p.deck[SLUG]=1;act()}
    persist('p');paint();
  });
  if(SLUG&&TOP[SLUG]){S.p.last=SLUG;saveLocal()}
  $$('[data-deck]').forEach(function(b){b.addEventListener('click',function(){var s=b.getAttribute('data-deck');if(S.p.deck[s])delete S.p.deck[s];else S.p.deck[s]=1;persist('p');emit()})});
  $$('a[href^="review.html#practice-"]').forEach(function(){});

  /* continue card on home */
  var cont=$('[data-continue]');
  function paintContinue(){
    if(!cont)return; var last=S.p.last,t=null,i=-1;
    D.topics.forEach(function(x,j){if(x.s===last)i=j});
    if(i>=0)t=S.p.done[last]?(D.topics.slice(i+1).filter(function(x){return !S.p.done[x.s]})[0]||null):D.topics[i];
    if(t){cont.href=t.s+'.html';cont.textContent=(S.p.done[last]?'Next up: ':'Continue: ')+t.t}
  }
  onState(paintContinue);

  /* ================= quizzes & tests ================= */
  $$('.quiz[data-quiz]').forEach(function(quiz){
    var id=quiz.getAttribute('data-quiz'),isTest=id.indexOf('test-')===0,tid=id.slice(5);
    var qs=$$('.qq',quiz),score=0,answered=0,sc=$('[data-score]',quiz),per={};
    qs.forEach(function(q){
      var ans=+q.getAttribute('data-a'),bs=$$('button',q),topic=q.getAttribute('data-topic');
      bs.forEach(function(b,i){b.addEventListener('click',function(){
        if(q.getAttribute('data-done'))return;q.setAttribute('data-done','1');answered++;
        var ok=i===ans;if(ok){b.classList.add('right');score++}else{b.classList.add('wrong');bs[ans].classList.add('right')}
        if(topic){per[topic]=per[topic]||[0,0];per[topic][1]++;if(ok)per[topic][0]++}
        bs.forEach(function(x){x.disabled=true});var w=$('.why',q);if(w)w.hidden=false;
        if(sc)sc.textContent=score+' / '+qs.length;
        if(answered===qs.length){
          if(isTest){S.p.tests[tid]=Math.max(S.p.tests[tid]||0,score);showTest(tid,score,qs.length,per)}else S.p.quiz[id]=Math.max(S.p.quiz[id]||0,score);
          act();persist('p');paint();bestLine();
        }
      })});
    });
    function bestLine(){var bq=$('[data-best]',quiz),b=isTest?S.p.tests[tid]:S.p.quiz[id];if(bq&&b!=null)bq.textContent='Your best: '+b+' / '+qs.length}
    bestLine();onState(bestLine);
  });
  function showTest(tid,score,n,per){
    var box=$('[data-test-result="'+tid+'"]');if(!box)return;
    var pct=Math.round(score/n*100),msg=pct>=80?'Strong. You\'re ready to move on.':pct>=60?'Good base. Review the topics below, then retake.':'Worth another pass through the notes and flashcards first.';
    var rows=Object.keys(per).map(function(t){var p=per[t],tp=TOP[t];return '<li class="'+(p[0]<p[1]?'miss':'ok')+'"><a href="'+t+'.html">'+esc(tp?tp.t:t)+'</a><span>'+p[0]+' / '+p[1]+'</span></li>'}).join('');
    box.innerHTML='<div class="big">'+score+' / '+n+'</div><p>'+msg+'</p><ul class="per">'+rows+'</ul>';box.hidden=false;box.scrollIntoView({behavior:'smooth',block:'start'});
  }
  var retake=$('[data-retake]');if(retake)retake.addEventListener('click',function(){location.reload()});

  /* ================= notes & highlights ================= */
  var notesBox=$('[data-notes]'),notesEl=$('.notes');
  function noteRec(){var n=S.n.notes[SLUG];if(!n){n=S.n.notes[SLUG]={t:'',hl:[]}}return n}
  if(notesBox){
    var ta=$('.note-ta',notesBox),tmr;
    function fillNotes(){var n=S.n.notes[SLUG];if(document.activeElement!==ta)ta.value=n?n.t:'';renderHl()}
    ta.addEventListener('input',function(){clearTimeout(tmr);tmr=setTimeout(function(){noteRec().t=ta.value;persist('n')},700)});
    var hlList=$('[data-hl-list]',notesBox);
    function renderHl(){
      var n=S.n.notes[SLUG],hl=n?n.hl:[];
      hlList.innerHTML=hl.length?hl.map(function(h,i){return '<li><q>'+esc(h.length>220?h.slice(0,220)+'…':h)+'</q><span><button type="button" class="lnk" data-jump="'+i+'">Show in notes</button> · <button type="button" class="lnk" data-rm="'+i+'">Remove</button></span></li>'}).join(''):'<li class="empty">Select text in the notes above and press <b>Highlight</b>.</li>';
      $$('[data-jump]',hlList).forEach(function(b){b.onclick=function(){var m=$('mark.hl[data-h="'+b.getAttribute('data-jump')+'"]');if(m)m.scrollIntoView({behavior:'smooth',block:'center'})}});
      $$('[data-rm]',hlList).forEach(function(b){b.onclick=function(){var i=+b.getAttribute('data-rm');noteRec().hl.splice(i,1);persist('n');applyHl();renderHl()}});
    }
    fillNotes();onState(function(){fillNotes();applyHl()});
  }
  function textNodes(root){var w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:function(n){var p=n.parentNode;if(!n.nodeValue.trim())return 2;if(p.closest('script,style,button,.copy,.blk-h'))return 2;return 1}}),o=[],n;while((n=w.nextNode()))o.push(n);return o}
  function applyHl(){
    if(!notesEl)return;
    $$('mark.hl',notesEl).forEach(function(m){var p=m.parentNode;while(m.firstChild)p.insertBefore(m.firstChild,m);p.removeChild(m);p.normalize()});
    var n=S.n.notes[SLUG];if(!n)return;
    n.hl.forEach(function(h,i){
      var nodes=textNodes(notesEl);
      for(var k=0;k<nodes.length;k++){var v=nodes[k].nodeValue,at=v.indexOf(h);
        if(at>=0){var r=document.createRange();r.setStart(nodes[k],at);r.setEnd(nodes[k],at+h.length);var m=document.createElement('mark');m.className='hl';m.setAttribute('data-h',i);try{r.surroundContents(m)}catch(e){}return}}
      // spans several elements: mark the first fragment that matches the start
      var head=h.slice(0,40);for(var j=0;j<nodes.length;j++){var vv=nodes[j].nodeValue,a2=vv.indexOf(head);if(a2>=0){var r2=document.createRange();r2.setStart(nodes[j],a2);r2.setEnd(nodes[j],vv.length);var m2=document.createElement('mark');m2.className='hl';m2.setAttribute('data-h',i);try{r2.surroundContents(m2)}catch(e){}return}}
    });
  }
  var hlBtn=$('.hl-btn');
  if(notesEl&&hlBtn){
    var pending=null;
    function check(){
      var sel=getSelection();if(!sel.rangeCount||sel.isCollapsed){hlBtn.hidden=true;return}
      var r=sel.getRangeAt(0);if(!notesEl.contains(r.commonAncestorContainer)){hlBtn.hidden=true;return}
      var txt=sel.toString().trim();if(txt.length<3||txt.length>600){hlBtn.hidden=true;return}
      var rect=r.getBoundingClientRect();pending=txt;
      hlBtn.style.top=Math.max(8,(rect.top>60?rect.top-44:rect.bottom+8))+'px';
      hlBtn.style.left=Math.min(window.innerWidth-120,Math.max(8,rect.left+rect.width/2-50))+'px';hlBtn.hidden=false;
    }
    ['mouseup','keyup','touchend'].forEach(function(ev){document.addEventListener(ev,function(){setTimeout(check,30)})});
    hlBtn.addEventListener('mousedown',function(e){e.preventDefault()});
    hlBtn.addEventListener('click',function(){
      if(!pending)return;var rec=noteRec();
      var first=pending.split(/\n/)[0].trim();
      if(rec.hl.indexOf(first)<0)rec.hl.push(first);
      persist('n');act();getSelection().removeAllRanges();hlBtn.hidden=true;applyHl();emit();
    });
    applyHl();
  }

  /* ================= glossary links in notes ================= */
  var pop=$('.gl-pop');
  if(notesEl&&pop&&D.glossary.length){
    var terms=D.glossary.map(function(g){return {term:g[0],key:g[0].replace(/\s*\(.*\)\s*$/,''),def:g[1],s:g[2]}}).filter(function(t){return t.s!==SLUG});
    var byKey={};terms.forEach(function(t){byKey[t.key.toLowerCase()]=t});
    var keys=terms.map(function(t){return t.key}).sort(function(a,b){return b.length-a.length});
    var re=new RegExp('(^|[^A-Za-z0-9])('+keys.map(function(k){return k.replace(/[.*+?^${}()|[\]\\\/]/g,'\\$&')}).join('|')+')(?![A-Za-z0-9])','gi');
    var used={};
    textNodes(notesEl).forEach(function(node){
      if(node.parentNode.closest('pre,code,a,h1,h2,h3,h4,h5,h6,mark,.gl,th,.mermaid,figure'))return;
      var v=node.nodeValue,m,parts=[],last=0;re.lastIndex=0;
      while((m=re.exec(v))){var k=m[2].toLowerCase();if(used[k]||!byKey[k])continue;used[k]=1;var st=m.index+m[1].length;parts.push([st,st+m[2].length,byKey[k]])}
      if(!parts.length)return;
      var frag=document.createDocumentFragment();
      parts.forEach(function(p){frag.appendChild(document.createTextNode(v.slice(last,p[0])));var sp=document.createElement('span');sp.className='gl';sp.tabIndex=0;sp.setAttribute('role','button');sp.textContent=v.slice(p[0],p[1]);sp._g=p[2];frag.appendChild(sp);last=p[1]});
      frag.appendChild(document.createTextNode(v.slice(last)));node.parentNode.replaceChild(frag,node);
    });
    function showPop(el){var g=el._g,r=el.getBoundingClientRect();
      pop.innerHTML='<b>'+esc(g.term)+'</b><p>'+esc(g.def)+'</p>'+(TOP[g.s]?'<a href="'+g.s+'.html">'+esc(TOP[g.s].t)+' →</a> · ':'')+'<a href="glossary.html">Glossary</a>';
      pop.hidden=false;pop._y=window.scrollY;var pw=Math.min(320,window.innerWidth-24);pop.style.width=pw+'px';
      pop.style.left=Math.min(window.innerWidth-pw-12,Math.max(12,r.left))+'px';
      pop.style.top=(r.bottom+8+pop.offsetHeight>window.innerHeight?Math.max(8,r.top-pop.offsetHeight-8):r.bottom+8)+'px';}
    notesEl.addEventListener('click',function(e){var g=e.target.closest('.gl');if(g){e.stopPropagation();showPop(g)}});
    notesEl.addEventListener('keydown',function(e){var g=e.target.closest&&e.target.closest('.gl');if(g&&(e.key==='Enter'||e.key===' ')){e.preventDefault();showPop(g)}});
    document.addEventListener('click',function(e){if(!pop.hidden&&!pop.contains(e.target))pop.hidden=true});
    document.addEventListener('keydown',function(e){if(e.key==='Escape')pop.hidden=true});
    window.addEventListener('scroll',function(){if(!pop.hidden&&Math.abs(window.scrollY-(pop._y||0))>80)pop.hidden=true},{passive:true});
  }

  /* ================= interview questions ================= */
  var sampleP=null;
  function getSample(){if(!sampleP)sampleP=(window.claude&&typeof window.claude.use==='function')?window.claude.use('sample').catch(function(){return null}):Promise.resolve(null);return sampleP}
  if($('[data-iq]')){
    getSample().then(function(s){if(s)$$('[data-fb]').forEach(function(b){b.hidden=false})});
    $$('[data-iq]').forEach(function(box){
      var id=box.getAttribute('data-iq'),ta=$('textarea',box),model=$('.model',box),fb=$('.fb',box),t;
      ta.value=S.n.ans[id]||'';
      ta.addEventListener('input',function(){clearTimeout(t);t=setTimeout(function(){S.n.ans[id]=ta.value;persist('n')},700)});
      $('[data-show]',box).addEventListener('click',function(){model.hidden=!model.hidden;this.textContent=model.hidden?'Show model answer':'Hide model answer';if(!model.hidden){act();persist('p')}});
      $('[data-conf]',box).addEventListener('change',function(){if(this.checked){S.p.conf[id]=1;act()}else delete S.p.conf[id];persist('p');paint()});
      var fbBtn=$('[data-fb]',box),ctl=null;
      fbBtn.addEventListener('click',function(){
        var ans=ta.value.trim();fb.hidden=false;
        if(ans.length<15){fb.className='fb warn';fb.textContent='Write your answer first (a few sentences), then ask for feedback.';ta.focus();return}
        getSample().then(function(sample){
          if(!sample){fb.className='fb warn';fb.textContent='Claude feedback isn\'t available in this view. Compare with the model answer instead.';return}
          if(ctl)ctl.abort();ctl=new AbortController();
          fb.className='fb';fb.textContent='Thinking…';fbBtn.disabled=true;
          var q=stripTags($('.iq-q',box).innerHTML),ref=stripTags(model.innerHTML.replace(/^<div class="lab">Model answer<\/div>/,''));
          var prompt='You are a friendly senior backend engineer running a mock interview with a junior developer.\n\nQuestion: '+q+'\n\nReference answer (for you, the interviewer; do not paste it back):\n'+ref+'\n\nCandidate\'s answer:\n'+ans+'\n\nGive feedback in under 170 words, plain text, using exactly these four headings, each on its own line:\nScore: X/5\nWhat you got right:\nWhat\'s missing or wrong:\nA stronger way to say it:\nBe specific, encouraging and concrete. Do not restate the question.';
          sample(prompt,{signal:ctl.signal,cache:false,onText:function(x){fb.textContent=x.text}}).then(function(r){fb.textContent=r.text;act();persist('p')},function(e){
            var c=e&&e.code;fb.className='fb warn';
            fb.textContent=c==='not_granted'?'Claude feedback wasn\'t allowed for this page. You can still compare with the model answer.':c==='rate_limited'?'Too many requests right now. Try again in a minute.':(e&&e.text)?e.text:'Couldn\'t get feedback this time. Try again in a moment.';
            if(c==='not_granted')$$('[data-fb]').forEach(function(b){b.hidden=true});
          }).then(function(){fbBtn.disabled=false});
        });
      });
    });
  }
  /* interview page filters: section, topic, level, not-yet-confident */
  var ivs=$('[data-iv-sec]'),ivl=$('[data-iv-level]'),ivt=$('[data-iv-topic]'),ivd=$('[data-iv-todo]');
  if(ivs){var fS='all',fT='all',fL='all',fD=false;
    function applyIv(){var shown=0,vis={},secVis={};
      $$('[data-iq]').forEach(function(q){var t=q.getAttribute('data-topic'),ok=(fS==='all'||q.getAttribute('data-sec')===fS)&&(fT==='all'||t===fT)&&(fL==='all'||q.getAttribute('data-level')===fL)&&(!fD||!S.p.conf[q.getAttribute('data-iq')]);q.hidden=!ok;if(ok){shown++;vis[t]=1;secVis[q.getAttribute('data-sec')]=1}});
      $$('[data-iv-group]').forEach(function(h){h.hidden=!vis[h.getAttribute('data-iv-group')]});
      $$('[data-iv-secg]').forEach(function(h){h.hidden=!secVis[h.getAttribute('data-iv-secg')]});
      var e=$('[data-iv-empty]');if(e)e.hidden=shown>0;var sh=$('[data-iv-shown]');if(sh)sh.textContent='Showing '+shown+'.'}
    function topicOpts(){$$('option',ivt).forEach(function(o){var s=o.getAttribute('data-sec');o.hidden=!!s&&fS!=='all'&&s!==fS});if(fT!=='all'&&TOP[fT]&&fS!=='all'&&TOP[fT].sec!==fS){fT='all';ivt.value='all'}}
    function setSec(v){fS=v;$$('button',ivs).forEach(function(x){x.setAttribute('aria-selected',x.getAttribute('data-s')===v)});topicOpts()}
    $$('button',ivs).forEach(function(b){b.onclick=function(){setSec(b.getAttribute('data-s'));applyIv()}});
    $$('button',ivl).forEach(function(b){b.onclick=function(){fL=b.getAttribute('data-l');$$('button',ivl).forEach(function(x){x.setAttribute('aria-selected',x===b)});applyIv()}});
    ivt.addEventListener('change',function(){fT=ivt.value;if(fT!=='all'&&TOP[fT])setSec(TOP[fT].sec);applyIv()});
    if(ivd)ivd.addEventListener('change',function(){fD=ivd.checked;applyIv()});
    var hm=/^#t-([a-z0-9-]+)$/.exec(location.hash);if(hm&&TOP[hm[1]]){fT=hm[1];ivt.value=fT;setSec(TOP[fT].sec)}
    applyIv();onState(function(){if(fD)applyIv()});
  }

  /* ================= projects ================= */
  $$('[data-step]').forEach(function(c){c.addEventListener('change',function(){var k=c.getAttribute('data-step');if(c.checked){S.p.proj[k]=1;act()}else delete S.p.proj[k];persist('p');paint()})});

  /* ================= review page ================= */
  var rv=$('[data-review]');
  if(rv){
    var cardEl=$('[data-card]',rv),front=$('[data-front]',rv),back=$('[data-back]',rv),flip=$('[data-flip]',rv),grades=$('[data-grades]',rv),empty=$('[data-empty]',rv);
    var practice=null,q=[],cur=null,doneCount=0,sessionTotal=0;
    function practiceFromHash(){var m=(location.hash||'').match(/^#practice-([a-z0-9-]+)$/);return m&&D.cards[m[1]]?m[1]:null}
    function build(){
      practice=practiceFromHash();doneCount=0;
      if(practice){q=D.cards[practice].map(function(c){return c[0]}).sort(function(){return Math.random()-.5})}
      else{var qq=queue();q=qq.due.concat(qq.fresh.slice(0,newLeft()))}
      sessionTotal=q.length;next();
    }
    function next(){
      cur=q.shift();
      if(!cur){cardEl.hidden=true;empty.hidden=false;renderEmpty();stats();return}
      var c=CARD[cur],t=TOP[c.s];empty.hidden=true;cardEl.hidden=false;
      var tl=$('[data-card-topic]',rv);tl.textContent=t?t.t:c.s;tl.href=c.s+'.html';
      $('[data-card-count]',rv).textContent=(practice?'Practice · ':'')+(doneCount+1)+' of '+sessionTotal+(S.p.srs[cur]?'':' · new');
      front.innerHTML=c.f;back.innerHTML=c.b;back.hidden=true;flip.hidden=false;grades.hidden=true;
      [1,2,3].forEach(function(g){var el=$('[data-iv="'+g+'"]',rv);if(el)el.textContent=ivLabel(nextState(cur,g).d-Date.now())});
      stats();
    }
    function show(){back.hidden=false;flip.hidden=true;grades.hidden=false;var b=$('[data-g="2"]',grades);if(b)b.focus()}
    function rate(g){if(!cur||grades.hidden)return;
      if(!practice)grade(cur,g);else{act();persist('p')}
      if(g===0)q.push(cur);else doneCount++;
      paint();next();}
    flip.addEventListener('click',show);
    $$('button',grades).forEach(function(b){b.addEventListener('click',function(){rate(+b.getAttribute('data-g'))})});
    document.addEventListener('keydown',function(e){if(/input|textarea|select/i.test((document.activeElement||{}).tagName||''))return;
      if(e.key===' '&&!cardEl.hidden&&grades.hidden){e.preventDefault();show()}else if(/^[1-4]$/.test(e.key)&&!grades.hidden){rate(+e.key-1)}});
    function stats(){
      var ids=deckIds(),qq=queue(),mast=ids.filter(function(id){return S.p.srs[id]&&S.p.srs[id].b>=4}).length;
      $('[data-rv-stats]').innerHTML=[['Due now',qq.due.length+Math.min(qq.fresh.length,newLeft())],['New available',qq.fresh.length],['Cards in deck',ids.length],['Mastered',mast]].map(function(x){return '<div><b>'+x[1]+'</b><span>'+x[0]+'</span></div>'}).join('');
    }
    function renderEmpty(){
      var ids=deckIds();
      if(practice){empty.innerHTML='<b>Practice round finished.</b><p>That didn\'t change your schedule. Go back to <a href="review.html" data-daily>your daily review</a> or pick another topic below.</p>';}
      else if(!ids.length){empty.innerHTML='<b>Your deck is empty.</b><p>Mark topics as studied, or add them from any topic page. A good place to start:</p><button type="button" class="btn-s solid" data-starter>Add REST, GraphQL and gRPC to my deck</button>';}
      else{var nxt=Object.keys(S.p.srs).filter(function(id){return CARD[id]&&S.p.deck[CARD[id].s]}).map(function(id){return S.p.srs[id].d}).sort()[0];
        empty.innerHTML='<b>All caught up.</b><p>'+(nxt?'Next card is due in '+ivLabel(Math.max(0,nxt-Date.now()))+'.':'')+(newLeft()===0?' You\'ve met today\'s limit of '+NEW_PER_DAY+' new cards.':'')+' Practise any topic below without affecting the schedule.</p>';}
      var st=$('[data-starter]',empty);if(st)st.onclick=function(){['rest','graphql','grpc'].forEach(function(s){S.p.deck[s]=1});persist('p');emit();build()};
      var dl=$('[data-daily]',empty);if(dl)dl.onclick=function(e){e.preventDefault();history.replaceState(null,'','review.html');build()};
    }
    function renderDeck(){
      var box=$('[data-deck-list]');if(!box)return;
      box.innerHTML=D.sections.map(function(s){
        var ts=D.topics.filter(function(t){return t.sec===s.id});
        return '<details class="dk" style="--sc:'+s.color+';--sc-bg:'+s.bg+'"'+(s.id==='01'?' open':'')+'><summary><span class="num">'+s.id+'</span>'+esc(s.name)+'<span class="cnt">'+ts.filter(function(t){return S.p.deck[t.s]}).length+'/'+ts.length+' in deck</span></summary><ul>'+ts.map(function(t){
          var n=(D.cards[t.s]||[]).length,ids=(D.cards[t.s]||[]).map(function(c){return c[0]}),seen=ids.filter(function(i){return S.p.srs[i]}).length;
          return '<li><span class="dk-n"><a href="'+t.s+'.html">'+esc(t.t)+'</a><small>'+n+' cards · '+seen+' seen</small></span><span class="dk-b"><a class="btn-s" href="review.html#practice-'+t.s+'" data-prac="'+t.s+'">Practise</a><button type="button" class="btn-s'+(S.p.deck[t.s]?'':' solid')+'" data-tg="'+t.s+'">'+(S.p.deck[t.s]?'Remove':'Add')+'</button></span></li>'}).join('')+'</ul></details>'}).join('');
      $$('[data-tg]',box).forEach(function(b){b.onclick=function(){var s=b.getAttribute('data-tg');if(S.p.deck[s])delete S.p.deck[s];else S.p.deck[s]=1;persist('p');emit();if(!practice&&cardEl.hidden)build()}});
      $$('[data-prac]',box).forEach(function(a){a.onclick=function(e){e.preventDefault();history.replaceState(null,'','review.html#practice-'+a.getAttribute('data-prac'));build();window.scrollTo({top:0,behavior:'smooth'})}});
    }
    window.addEventListener('hashchange',build);
    build();renderDeck();
    onState(function(){renderDeck();stats();if(cardEl.hidden)build()});
  }

  /* ================= dashboard ================= */
  /* Export: everything saved in this browser, as a file (or on the clipboard
     where downloads are blocked), for the new site's Import page. */
  (function(){
    var box=$('[data-export]');if(!box)return;
    var msg=$('[data-export-msg]',box),json=function(){return JSON.stringify(S)};
    $('[data-export-file]',box).addEventListener('click',function(){
      try{var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([json()],{type:'application/json'}));a.download='backend-hub-progress.json';
        document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},0);msg.textContent='Saved as backend-hub-progress.json.'}
      catch(e){msg.textContent='This page can\'t save files here. Use "Copy to clipboard" instead.'}
    });
    $('[data-export-copy]',box).addEventListener('click',function(){
      var ok=function(){msg.textContent='Copied. Paste it on the new site\'s Import page.'},no=function(){msg.textContent='Couldn\'t reach the clipboard. Use "Save as a file" instead.'};
      try{navigator.clipboard.writeText(json()).then(ok,no)}catch(e){no()}
    });
  })();
  var tiles=$('[data-tiles]');
  function renderDash(){
    if(!tiles)return;
    var done=Object.keys(S.p.done).filter(function(k){return TOP[k]}).length,total=D.topics.length;
    var att=D.topics.filter(function(t){return S.p.quiz[t.s]!=null&&t.nq}),avg=att.length?Math.round(att.reduce(function(a,t){return a+S.p.quiz[t.s]/t.nq},0)/att.length*100):null;
    var ivTot=(D.iv||D.focus).reduce(function(a,f){return a+f.n},0);
    tiles.innerHTML=[
      ['Topics studied',done+'<small>/'+total+'</small>',Math.round(done/total*100)+'% of the hub'],
      ['Cards due today',dueCount(),'<a href="review.html">Start review →</a>'],
      ['Quiz average',avg==null?'—':avg+'<small>%</small>',att.length+' quizzes taken'],
      ['Study streak',streak()+'<small>'+(streak()===1?' day':' days')+'</small>',Object.keys(S.p.act).length+' active days total'],
      ['Interview ready',confCount()+'<small>/'+ivTot+'</small>','<a href="interview.html">Practise →</a>']
    ].map(function(x){return '<div class="tile"><span class="lab">'+x[0]+'</span><b>'+x[1]+'</b><span class="sub">'+x[2]+'</span></div>'}).join('');
    // heatmap
    var heat=$('[data-heat]'),cols=16,end=new Date(),start=new Date(end-((cols*7-1)-(6-end.getDay()))*DAY),h='';
    start=new Date(end.getTime()-(cols*7-1)*DAY);start=new Date(start.getTime()-start.getDay()*DAY);
    for(var w=0;w<cols+1;w++){h+='<div class="hc">';for(var d=0;d<7;d++){var dt=new Date(start.getTime()+(w*7+d)*DAY);if(dt>end){h+='<i class="hx"></i>';continue}var k=today(dt),v=S.p.act[k]||0,l=v===0?0:v<3?1:v<6?2:v<11?3:4;h+='<i class="h'+l+'" title="'+dt.toLocaleDateString(undefined,{day:'numeric',month:'short'})+': '+v+' study action'+(v===1?'':'s')+'"></i>'}h+='</div>'}
    heat.innerHTML=h;
    // sections
    $('[data-sec-table]').innerHTML=D.sections.map(function(s){
      var ts=D.topics.filter(function(t){return t.sec===s.id}),k=ts.filter(function(t){return S.p.done[t.s]}).length,qt=ts.filter(function(t){return S.p.quiz[t.s]!=null}),
        qa=qt.length?Math.round(qt.reduce(function(a,t){return a+S.p.quiz[t.s]/t.nq},0)/qt.length*100)+'%':'—',tb=S.p.tests[s.id];
      return '<div class="sr" style="--sc:'+s.color+';--sc-bg:'+s.bg+'"><div class="sr-n"><span class="num">'+s.id+'</span><a href="index.html#sec-'+s.id+'">'+esc(s.name)+'</a></div><div class="sr-bar" title="'+k+' of '+ts.length+' topics studied"><i style="width:'+(k/ts.length*100)+'%"></i></div><div class="sr-v">'+k+'/'+ts.length+'</div><div class="sr-q" title="Average best quiz score">quiz '+qa+(tb!=null?' · test '+tb+'/'+D.tests[s.id].n:'')+'</div></div>'}).join('');
    // weak spots
    var weak=[];
    D.topics.forEach(function(t){
      var q=S.p.quiz[t.s];
      if(q!=null&&t.nq&&q/t.nq<0.67)weak.push([t,'Quiz '+q+'/'+t.nq]);
      else if(S.p.done[t.s]&&q==null&&t.nq)weak.push([t,'Studied, quiz not taken']);
      var lapsed=(D.cards[t.s]||[]).filter(function(c){var r=S.p.srs[c[0]];return r&&r.b===0}).length;
      if(lapsed&&!(q!=null&&q/t.nq<0.67))weak.push([t,lapsed+' card'+(lapsed>1?'s':'')+' forgotten recently']);
    });
    $('[data-weak]').innerHTML=weak.length?'<ul class="weak">'+weak.slice(0,8).map(function(x){return '<li><a href="'+x[0].s+'.html">'+esc(x[0].t)+'</a><span>'+x[1]+'</span></li>'}).join('')+'</ul>':'<p class="muted-p">Nothing flagged yet. Take quizzes and review flashcards, and topics that need another look will show up here.</p>';
    $('[data-ivr]').innerHTML=D.sections.map(function(s){var k=0,n=0;(D.iv||D.focus).forEach(function(f){var t=TOP[f.s];if(!t||t.sec!==s.id)return;n+=f.n;for(var i=0;i<f.n;i++)if(S.p.conf[f.s+':i'+i])k++});
      return '<div class="sr" style="--sc:'+s.color+';--sc-bg:'+s.bg+'"><div class="sr-n"><span class="num">'+s.id+'</span><a href="interview.html">'+esc(s.name)+'</a></div><div class="sr-bar"><i style="width:'+(n?k/n*100:0)+'%;background:var(--good)"></i></div><div class="sr-v">'+k+'/'+n+'</div></div>'}).join('');
    $('[data-projs]').innerHTML=(D.projects||[]).map(function(f){var k=0;for(var i=0;i<f.steps;i++)if(S.p.proj[f.key+':'+i])k++;
      return '<div class="sr"><div class="sr-n"><a href="projects.html#proj-'+f.key+'">'+esc(f.proj)+'</a></div><div class="sr-bar"><i style="width:'+(k/f.steps*100)+'%;background:var(--accent)"></i></div><div class="sr-v">'+k+'/'+f.steps+'</div></div>'}).join('');
    var ld=$('[data-labdash]'),LX=window.HUB_LAB;
    if(ld&&LX)ld.innerHTML=LX.tracks.map(function(tr){var ex=LX.ex.filter(function(e){return e.tr===tr[0]}),k=ex.filter(function(e){return S.p.lab[e.id]&&S.p.lab[e.id].ok}).length;
      return '<div class="sr"><div class="sr-n"><a href="lab.html#'+tr[0]+'">'+esc(tr[1])+'</a></div><div class="sr-bar"><i style="width:'+(k/ex.length*100)+'%;background:var(--good)"></i></div><div class="sr-v">'+k+'/'+ex.length+'</div></div>'}).join('');
  }
  if(tiles){renderDash();onState(renderDash)}

  /* ================= glossary page filter ================= */
  var glf=$('#gl-filter');
  if(glf)glf.addEventListener('input',function(){var v=glf.value.trim().toLowerCase();$$('.gl-item').forEach(function(it){it.hidden=v&&it.getAttribute('data-term').indexOf(v)<0});
    $$('.gl-list').forEach(function(l){var any=$$('.gl-item',l).some(function(i){return !i.hidden});l.hidden=!any;var h=l.previousElementSibling;if(h&&h.classList.contains('grp-h'))h.hidden=!any})});

  /* ================= search ================= */
  var idx=[];
  D.topics.forEach(function(t){
    idx.push({href:t.s+'.html',t:t.t,sub:t.secName+' · '+t.d,hay:(t.t+' '+t.d).toLowerCase(),w:3});
    (t.h||[]).forEach(function(h){idx.push({href:t.s+'.html#'+h[1],t:h[0],sub:t.t+' · '+t.secName,hay:h[0].toLowerCase(),w:1})});
  });
  (D.extra||[]).forEach(function(e){idx.push({href:e.href,t:e.t,sub:e.sub,hay:(e.t+' '+e.sub).toLowerCase(),w:2})});
  function hilite(s,q){var i=s.toLowerCase().indexOf(q);if(i<0)return esc(s);return esc(s.slice(0,i))+'<mark>'+esc(s.slice(i,i+q.length))+'</mark>'+esc(s.slice(i+q.length))}
  $$('.search').forEach(function(box){
    var inp=$('input',box),res=$('.results',box),sel=-1;
    function run(){
      var q=inp.value.trim().toLowerCase();if(q.length<2){res.hidden=true;return}
      var words=q.split(/\s+/);
      var hits=idx.filter(function(r){return words.every(function(w){return r.hay.indexOf(w)>=0})}).sort(function(a,b){return (b.w+(b.hay.indexOf(q)===0?2:0))-(a.w+(a.hay.indexOf(q)===0?2:0))}).slice(0,14);
      sel=-1;res.innerHTML=hits.length?hits.map(function(r){return '<a href="'+r.href+'"><div class="r-t">'+hilite(r.t,words[0])+'</div><div class="r-s">'+esc(r.sub)+'</div></a>'}).join(''):'<div class="empty">No matches for “'+esc(inp.value)+'”. Try a shorter word.</div>';
      res.hidden=false;
    }
    inp.addEventListener('input',run);inp.addEventListener('focus',run);
    inp.addEventListener('keydown',function(e){var as=$$('a',res);
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!as.length)return;sel=(sel+(e.key==='ArrowDown'?1:-1)+as.length)%as.length;as.forEach(function(a,i){a.classList.toggle('sel',i===sel)});as[sel].scrollIntoView({block:'nearest'})}
      else if(e.key==='Enter'){var a=as[sel>=0?sel:0];if(a)location.href=a.getAttribute('href')}
      else if(e.key==='Escape'){res.hidden=true;inp.blur()}});
    document.addEventListener('click',function(e){if(!box.contains(e.target))res.hidden=true});
  });
  document.addEventListener('keydown',function(e){if(e.key==='/'&&!/input|textarea|select/i.test((document.activeElement||{}).tagName||'')){var i=$('.search input');if(i){e.preventDefault();i.focus()}}});

  /* ================= misc ui ================= */
  var mb=$('.menu-btn');
  if(mb){mb.addEventListener('click',function(){body.classList.toggle('nav-open')});
    document.addEventListener('click',function(e){if(body.classList.contains('nav-open')&&!e.target.closest('.side')&&!e.target.closest('.menu-btn'))body.classList.remove('nav-open')})}
  var curA=$('.side a.cur');if(curA&&window.innerWidth>920){var sd=$('.side');if(sd)sd.scrollTop=Math.max(0,curA.offsetTop-160)}
  $$('.copy').forEach(function(b){b.addEventListener('click',function(){
    var pre=b.closest('.blk').querySelector('pre'),txt=pre.innerText;
    function ok(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy'},1400)}
    function fallback(){var r=document.createRange();r.selectNodeContents(pre);var s=getSelection();s.removeAllRanges();s.addRange(r);b.textContent='Selected, press Ctrl+C'}
    try{navigator.clipboard.writeText(txt).then(ok,fallback)}catch(e){fallback()}
  })});
  var tocLinks=$$('.toc a');
  if(tocLinks.length){
    var heads=$$('.notes h2[id], main > section[id]'),ticking=false;
    function spy(){ticking=false;var curId=heads.length?heads[0].id:null;heads.forEach(function(h){if(h.getBoundingClientRect().top<140)curId=h.id});tocLinks.forEach(function(a){a.classList.toggle('on',a.getAttribute('href')==='#'+curId)})}
    window.addEventListener('scroll',function(){if(!ticking){ticking=true;requestAnimationFrame(spy)}},{passive:true});spy();
  }
  var mms=$$('pre.mermaid');
  if(mms.length)setTimeout(function(){
    var pend=mms.filter(function(p){return !p.querySelector('svg')&&p.getAttribute('data-processed')!=='true'});if(!pend.length)return;
    function go(){try{window.mermaid.initialize({startOnLoad:false,securityLevel:'strict'});window.mermaid.run({nodes:pend}).then(function(){pend.forEach(function(p){p.classList.add('done')})})}catch(e){}}
    if(window.mermaid)go();else{var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js';s.onload=go;document.head.appendChild(s)}
  },1200);

  /* ================= topic animations: step-by-step SVG scenes ================= */
  (function(){
    var figs=$$('[data-viz]');if(!figs.length)return;
    var NS='http://www.w3.org/2000/svg',W=560,H=250,NW=112,NH=48;
    var RM=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
    var COL={a:'var(--accent)',g:'var(--good)',b:'var(--bad)',w:'var(--warn)',k:'var(--ink-2)',p:'#7A3FC4'};
    var KIND={client:'CLIENT',user:'USER',server:'SERVER',api:'API',db:'DATABASE',cache:'CACHE',queue:'QUEUE',lb:'LOAD BAL.',proxy:'PROXY',cdn:'CDN',dns:'DNS',worker:'WORKER',broker:'BROKER',node:'NODE',store:'STORE',ci:'PIPELINE',box:''};
    function el(n,a,p){var e=document.createElementNS(NS,n);for(var k in a)e.setAttribute(k,a[k]);if(p)p.appendChild(e);return e}
    function txt(p,x,y,s,cls,anchor){var t=el('text',{x:x,y:y,'class':cls||'','text-anchor':anchor||'middle'},p);t.textContent=s;return t}
    figs.forEach(function(fig){
      var sc;try{sc=JSON.parse($('script',fig).textContent)}catch(e){return}
      var stage=$('.viz-stage',fig),cap=$('.viz-cap',fig),dots=$('.viz-dots',fig),bPlay=$('[data-v=play]',fig),bPrev=$('[data-v=prev]',fig),bNext=$('[data-v=next]',fig),bRe=$('[data-v=restart]',fig),cnt=$('.viz-n',fig);
      var svg=el('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':sc.t},stage);
      var defs=el('defs',{},svg);
      ['a','g','b','w','k','p'].forEach(function(c){var m=el('marker',{id:'vz-'+c+'-'+sc.id,viewBox:'0 0 10 10',refX:'9',refY:'5',markerWidth:'7',markerHeight:'7',orient:'auto-start-reverse'},defs);el('path',{d:'M0 0L10 5L0 10z',fill:COL[c]},m)});
      var gEdges=el('g',{},svg),gNodes=el('g',{},svg),gMsg=el('g',{},svg);
      var N={},labs=[];
      (sc.n||[]).forEach(function(n){
        var id=n[0],w=n[5]||NW,h=NH,x=n[2],y=n[3],kind=n[4]||'box';
        var g=el('g',{'class':'vz-node vz-'+kind,transform:'translate('+(x-w/2)+','+(y-h/2)+')'},gNodes);
        if(kind==='db'){el('path',{'class':'vz-body',d:'M0 7 Q0 0 '+(w/2)+' 0 Q'+w+' 0 '+w+' 7 V'+(h-7)+' Q'+w+' '+h+' '+(w/2)+' '+h+' Q0 '+h+' 0 '+(h-7)+'Z'},g);el('path',{'class':'vz-line',d:'M0 7 Q0 14 '+(w/2)+' 14 Q'+w+' 14 '+w+' 7',fill:'none'},g)}
        else if(kind==='queue'){el('rect',{'class':'vz-body',width:w,height:h,rx:8},g);for(var i=1;i<5;i++)el('line',{'class':'vz-line',x1:w*i/5,y1:h-12,x2:w*i/5,y2:h,},g)}
        else el('rect',{'class':'vz-body',width:w,height:h,rx:kind==='client'||kind==='user'?18:9},g);
        var k=KIND[kind];if(k)txt(g,w/2,13,k,'vz-kind');
        var lb=txt(g,w/2,k?30:28,n[1],'vz-lab');lb._max=w-10;labs.push(lb);
        var st=txt(g,w/2,h+15,'','vz-st');
        N[id]={x:x,y:y,w:w,h:h,g:g,st:st};
      });
      function fit(){labs.forEach(function(t){t.removeAttribute('textLength');t.removeAttribute('lengthAdjust');try{if(t.getComputedTextLength()>t._max){t.setAttribute('textLength',t._max);t.setAttribute('lengthAdjust','spacingAndGlyphs')}}catch(e){}})}
      fit();if(window.matchMedia)try{matchMedia('(max-width:560px)').addEventListener('change',fit)}catch(e){}
      (sc.e||[]).forEach(function(e){var a=N[e[0]],b=N[e[1]];if(a&&b)el('line',{'class':'vz-edge',x1:a.x,y1:a.y,x2:b.x,y2:b.y},gEdges)});
      var steps=sc.s,cur=-1,playing=false,timer=null,anims=[];
      dots.innerHTML=steps.map(function(_,i){return '<button type="button" aria-label="Step '+(i+1)+'"></button>'}).join('');
      $$('button',dots).forEach(function(b,i){b.onclick=function(){stop();go(i)}});
      function edgePt(n,tx,ty){var dx=tx-n.x,dy=ty-n.y;if(!dx&&!dy)return {x:n.x,y:n.y};var sx=(n.w/2+4)/Math.abs(dx||1e-9),sy=(n.h/2+4)/Math.abs(dy||1e-9),s=Math.min(sx,sy);return {x:n.x+dx*s,y:n.y+dy*s}}
      function stateAt(i){var st={};for(var j=0;j<=i;j++){var o=steps[j].st||{};for(var k in o)st[k]=o[k]}return st}
      function clearMsgs(){anims.forEach(function(a){a.dead=true});anims=[];while(gMsg.firstChild)gMsg.removeChild(gMsg.firstChild)}
      function render(i){
        var s=steps[i],st=stateAt(i),hl=s.h||[],down=s.x||[],dim=s.d||[];
        Object.keys(N).forEach(function(id){var n=N[id];n.st.textContent=st[id]==null?'':st[id];
          n.g.classList.toggle('on',hl.indexOf(id)>=0);n.g.classList.toggle('down',down.indexOf(id)>=0);n.g.classList.toggle('dim',dim.indexOf(id)>=0)});
        cap.innerHTML=s.c;cnt.textContent=(i+1)+' / '+steps.length;
        $$('button',dots).forEach(function(b,j){b.classList.toggle('on',j===i);b.classList.toggle('past',j<i)});
        bPrev.disabled=i<=0;bNext.disabled=i>=steps.length-1;
      }
      function msgs(i,done){
        clearMsgs();var list=steps[i].m||[],t0=0,total=0,seen={};
        list.forEach(function(m){
          var pk=m[0]+'>'+m[1],slot=seen[pk]=(seen[pk]==null?0:seen[pk]+1),rest=Math.min(.8,.3+slot*.21);
          var a=N[m[0]],b=N[m[1]];if(!a||!b)return;var c=m[3]||'a',par=m[4]==='p'||m[4]==='px',lost=m[4]==='x'||m[4]==='px';
          if(!par)t0=total;var dur=RM?0:820,start=t0;total=Math.max(total,start+dur+(RM?0:140));
          var g=el('g',{'class':'vz-msg'},gMsg),p1,p2;
          if(a===b){p1={x:a.x,y:a.y-a.h/2};p2={x:a.x,y:a.y-a.h/2-30}}
          var po={x:0,y:0};
          if(a!==b){var dx=b.x-a.x,dy=b.y-a.y,L=Math.sqrt(dx*dx+dy*dy)||1,ux=-dy/L,uy=dx/L;p1=edgePt(a,b.x,b.y);p2=edgePt(b,a.x,a.y);p1={x:p1.x+ux*6,y:p1.y+uy*6};p2={x:p2.x+ux*6,y:p2.y+uy*6};po={x:ux*12,y:uy*12}}
          var line=el('line',{'class':'vz-arrow',x1:p1.x,y1:p1.y,x2:p1.x,y2:p1.y,stroke:COL[c],'marker-end':a===b?'':'url(#vz-'+c+'-'+sc.id+')'},g);
          var pill=el('g',{'class':'vz-pill'},g),lab=m[2]||'';
          var rr=el('rect',{x:-20,y:-11,width:40,height:22,rx:11,fill:COL[c]},pill);var tt=txt(pill,0,4.5,lab,'vz-pl');
          var tw=Math.max(26,(tt.getComputedTextLength?tt.getComputedTextLength():lab.length*6.6)+16);if(!tw||isNaN(tw))tw=lab.length*6.6+16;rr.setAttribute('x',-tw/2);rr.setAttribute('width',tw);
          pill.setAttribute('transform','translate('+p1.x+','+p1.y+')');pill.style.opacity=0;
          var an={dead:false};anims.push(an);
          function at(f){return {x:p1.x+(p2.x-p1.x)*f,y:p1.y+(p2.y-p1.y)*f}}
          function put(f,k){var p=at(f);k=k==null?0:k;pill.setAttribute('transform','translate('+(p.x+po.x*k)+','+(p.y+po.y*k)+')')}
          function frame(f){if(an.dead)return;var ex=lost?0.55:1,p=at(f*ex);line.setAttribute('x2',p.x);line.setAttribute('y2',p.y);put(f*ex);pill.style.opacity=1}
          function settle(){if(lost){pill.style.opacity=.35;txt(g,at(.55).x,at(.55).y-16,'✕ lost','vz-lost');return}if(a===b)return;var t2=performance.now();(function back(now){if(an.dead)return;var k=Math.min(1,(now-t2)/260);put(1-(1-rest)*k,k);if(k<1)requestAnimationFrame(back)})(t2)}
          if(RM){frame(1);if(lost)settle();else if(a!==b)put(rest,1);return}
          setTimeout(function(){if(an.dead)return;var t1=performance.now();(function tick(now){if(an.dead)return;var f=Math.min(1,(now-t1)/dur);f=f<.5?2*f*f:1-Math.pow(-2*f+2,2)/2;frame(f);if(f<1)requestAnimationFrame(tick);else setTimeout(settle,120)})(t1)},start);
        });
        if(done)timer=setTimeout(done,total);
      }
      function go(i){clearTimeout(timer);cur=Math.max(0,Math.min(steps.length-1,i));render(cur);msgs(cur,playing?function(){var cl=steps[cur].c.replace(/<[^>]+>/g,'').length;timer=setTimeout(function(){if(!playing)return;if(cur<steps.length-1)go(cur+1);else{stop()}},Math.min(4200,1100+cl*28))}:null)}
      function play(){if(cur>=steps.length-1)cur=-1;playing=true;bPlay.textContent='Pause';bPlay.setAttribute('aria-pressed','true');go(cur+1)}
      function stop(){playing=false;clearTimeout(timer);bPlay.textContent='Play';bPlay.setAttribute('aria-pressed','false')}
      bPlay.onclick=function(){playing?stop():play()};
      bNext.onclick=function(){stop();go(Math.max(cur,0)+1)};bPrev.onclick=function(){stop();go(Math.max(cur,0)-1)};bRe.onclick=function(){stop();go(0)};
      fig.addEventListener('keydown',function(e){if(e.key==='ArrowRight'){e.preventDefault();stop();go(Math.max(cur,0)+1)}else if(e.key==='ArrowLeft'){e.preventDefault();stop();go(Math.max(cur,0)-1)}});
      render(0);cur=-1;
      if(!RM&&'IntersectionObserver' in window){var seen=false;var io=new IntersectionObserver(function(es){es.forEach(function(en){if(en.isIntersecting&&!seen){seen=true;io.disconnect();play()}})},{threshold:.6});io.observe(stage)}
    });
  })();
  /* ================= global navigation: Menu panel, phone bottom bar, home jump bar ================= */
  var LX=window.HUB_LAB||{tracks:[],ex:[]}, LEX={}; LX.ex.forEach(function(e){LEX[e.id]=e});
  var FILE=(location.pathname.split('/').pop()||'index.html').split('#')[0]||'index.html';
  function labOk(id){return !!(S.p.lab&&S.p.lab[id]&&S.p.lab[id].ok)}
  var NAV_TOOLS=[['review.html','Flashcard review'],['interview.html','Interview prep'],['test-01.html','Section test'],['lab.html','API Lab'],['lab-sandbox.html','Lab sandbox'],['lab.html#bank','Interview question bank'],['projects.html','Practice projects'],['labs.html','Hands-on labs'],['code.html','Code examples'],['glossary.html','Glossary']];
  var NAV_LESSONS=[['rest-lesson.html','REST'],['graphql-lesson.html','GraphQL'],['grpc-lesson.html','gRPC'],['caching-lesson.html','Caching'],['indexes-lesson.html','Indexes'],['load-balancing-lesson.html','Load balancing'],['isolation-levels-lesson.html','Isolation levels'],['tcp-http-lesson.html','TCP & HTTP']];
  var tbIn=$('.topbar-in'),gm=null,gmBtn=null;
  function gmHtml(){
    var cur=TOP[SLUG],wide=window.innerWidth>760,ph=rmCurrent();
    var last=S.p.last&&TOP[S.p.last]?TOP[S.p.last]:null;
    var quick=[
      ['index.html#roadmap','Roadmap','Phase '+(ph+1)+' of '+RM.length+' · '+RM[ph].t],
      (function(){if(cur){var i=D.topics.indexOf(cur),nx=D.topics.slice(i+1).filter(function(t){return !S.p.done[t.s]})[0];if(nx)return [nx.s+'.html','Next topic',nx.t]}
        return last?[last.s+'.html','Continue reading',last.t]:['api-communication-protocols.html','Start reading','API Communication Protocols']})(),
      ['review.html','Review','<span data-due-big>'+dueCount()+'</span> cards due'],
      ['lab.html','API Lab',LX.ex.filter(function(e){return labOk(e.id)}).length+' of '+LX.ex.length+' passed'],
      ['dashboard.html','Dashboard','Progress and weak spots'],
    ];
    function link(h,t){var here=h.split('#')[0]===FILE&&!/#/.test(h)?' aria-current="page"':'';return '<a href="'+h+'"'+here+'>'+esc(t)+'</a>'}
    return '<div class="gm-back" data-gm-close></div><div class="gm-card wrap" role="dialog" aria-modal="true" aria-label="Site menu">'+
      '<div class="gm-head"><b>Where to?</b><span class="gm-k">Press <kbd>M</kbd> to open, <kbd>Esc</kbd> to close</span><button type="button" class="btn-s" data-gm-close>Close</button></div>'+
      '<div class="gm-quick">'+quick.map(function(q){return '<a href="'+q[0]+'"><b>'+esc(q[1])+'</b><span>'+(q[1]==='Review'?q[2]:esc(q[2]))+'</span></a>'}).join('')+'</div>'+
      '<div class="gm-cols"><div><h3>Practice</h3><div class="gm-links">'+NAV_TOOLS.map(function(x){return link(x[0],x[1])}).join('')+'</div></div>'+
      '<div><h3>Interactive lessons</h3><div class="gm-links">'+NAV_LESSONS.map(function(x){return link(x[0],x[1])}).join('')+'</div>'+
      '<h3>API Lab tracks</h3><div class="gm-links">'+LX.tracks.map(function(t){var ex=LX.ex.filter(function(e){return e.tr===t[0]}),k=ex.filter(function(e){return labOk(e.id)}).length;return '<a href="lab.html#'+t[0]+'">'+esc(t[1])+' <small>'+k+'/'+ex.length+'</small></a>'}).join('')+'</div></div></div>'+
      '<h3>All topics</h3><div class="gm-secs">'+D.sections.map(function(s){
        var ts=D.topics.filter(function(t){return t.sec===s.id}),k=ts.filter(function(t){return S.p.done[t.s]}).length,open=wide||(cur&&cur.sec===s.id);
        return '<details class="gm-sec" style="--sc:'+s.color+';--sc-bg:'+s.bg+'"'+(open?' open':'')+'><summary><span class="num">'+s.id+'</span><span class="nm">'+esc(s.name)+'</span><small>'+k+'/'+ts.length+'</small></summary><ul>'+
          ts.map(function(t){return '<li><a href="'+t.s+'.html"'+(t.s===SLUG?' aria-current="page"':'')+'><i class="'+(S.p.done[t.s]?'on':'')+'"></i>'+esc(t.t)+'</a></li>'}).join('')+'</ul></details>'}).join('')+'</div></div>';
  }
  function gmOpen(){if(!gm)return;gm.innerHTML=gmHtml();gm.hidden=false;body.classList.add('gm-open');if(gmBtn)gmBtn.setAttribute('aria-expanded','true');
    $$('[data-gm-close]',gm).forEach(function(b){b.onclick=gmClose});var f=$('.gm-quick a',gm);if(f)f.focus()}
  function gmClose(){if(!gm||gm.hidden)return;gm.hidden=true;body.classList.remove('gm-open');if(gmBtn){gmBtn.setAttribute('aria-expanded','false');gmBtn.focus()}}
  if(tbIn){
    gmBtn=document.createElement('button');gmBtn.type='button';gmBtn.className='gm-btn';gmBtn.setAttribute('aria-expanded','false');gmBtn.setAttribute('aria-controls','gm');
    gmBtn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span>Menu</span>';
    var br=$('.brand',tbIn);if(br&&br.nextSibling)tbIn.insertBefore(gmBtn,br.nextSibling);else tbIn.appendChild(gmBtn);
    gm=document.createElement('div');gm.id='gm';gm.className='gm';gm.hidden=true;body.appendChild(gm);
    gmBtn.addEventListener('click',function(){gm.hidden?gmOpen():gmClose()});
    document.addEventListener('keydown',function(e){
      if(e.key==='Escape'&&gm&&!gm.hidden){gmClose();return}
      if((e.key==='m'||e.key==='M')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!/input|textarea|select/i.test((document.activeElement||{}).tagName||'')&&!(document.activeElement&&document.activeElement.closest&&document.activeElement.closest('.CodeMirror,[contenteditable]'))){e.preventDefault();gm.hidden?gmOpen():gmClose()}
    });
    gm.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="index.html#"]');if(a&&FILE==='index.html')gmClose()});
    /* phone bottom bar */
    var bb=document.createElement('nav');bb.className='bbar';bb.setAttribute('aria-label','Quick navigation');
    var isLab=/^lab/.test(FILE)&&FILE!=='labs.html';
    var items=[['index.html','Home','<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',FILE==='index.html'],['index.html#roadmap','Roadmap','<path d="M5 19V5M5 6h11l-2 3 2 3H5"/>',false],['review.html','Review','<rect x="4" y="6" width="13" height="13" rx="2"/><path d="M8 3h11a1 1 0 0 1 1 1v11"/>',FILE==='review.html'],['lab.html','API Lab','<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13 6l-2 12"/>',isLab]];
    bb.innerHTML=items.map(function(x){return '<a href="'+x[0]+'"'+(x[3]?' aria-current="page"':'')+'><svg viewBox="0 0 24 24" aria-hidden="true">'+x[2]+'</svg><span>'+x[1]+'</span>'+(x[1]==='Review'?'<i class="due" data-due hidden></i>':'')+'</a>'}).join('')+
      '<button type="button" data-bb-menu><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span>Menu</span></button>';
    body.appendChild(bb);body.classList.add('has-bbar');
    $('[data-bb-menu]',bb).addEventListener('click',function(){gm.hidden?gmOpen():gmClose()});
  }

  /* ================= roadmap (home page) ================= */
  var RM=[
    {t:'API foundations',w:'2 weeks',g:'Speak HTTP fluently and build your first Express + PostgreSQL CRUD API.',
      core:['api-communication-protocols','rest','http-protocol','json'],opt:['data-transmission','network-communications'],
      lab:['first-routes','params-status','middleware-errors','read-products','create-product','update-delete','todo-api'],
      chk:[['test-02.html','Network Communications section test'],['rest-lesson.html','REST interactive lesson'],['tcp-http-lesson.html','TCP & HTTP interactive lesson'],['rest.html#quiz','REST quiz'],['review.html','Flashcards due today']]},
    {t:'Databases & SQL',w:'2 weeks',g:'Model data, write the joins and aggregates interviewers ask for, and understand transactions.',
      core:['types-of-databases','transactions','indexes','isolation-levels'],opt:['replication','data-warehousing','halloween-problem'],
      lab:['offset-pagination','joins-nested','sql-reports','cursor-feed'],
      chk:[['test-04.html','Databases section test'],['transactions.html#quiz','Transactions quiz'],['indexes.html#quiz','Indexes quiz'],['indexes-lesson.html','Index Lab: query plans and B-trees'],['isolation-levels-lesson.html','Isolation Level Lab'],['lab.html#bank','Zomato SQL round in the question bank']]},
    {t:'Auth & security',w:'1.5 weeks',g:'Hash passwords, issue JWTs, enforce ownership and roles, and avoid the classic vulnerabilities.',
      core:['auth','tls','security-vulnerabilities','security-best-practices-and-measures','credentials-management'],opt:['third-party-cookies-vulnerabilities','secure-containers','supply-chain-attacks'],
      lab:['auth-jwt','ownership-roles','otp-login'],
      chk:[['test-08.html','Security section test'],['auth.html#quiz','Auth quiz'],['security-vulnerabilities.html#quiz','Vulnerabilities quiz']]},
    {t:'GraphQL, gRPC & real time',w:'1.5 weeks',g:'Know when REST is the wrong tool, and build with GraphQL, gRPC and WebSockets.',
      core:['graphql','grpc','protocol-buffers','web-sockets','state-management'],opt:['tcp-and-udp','xml','yaml'],lab:[],
      chk:[['test-07.html','Data Formats section test'],['graphql-lesson.html','GraphQL interactive lesson'],['grpc-lesson.html','gRPC interactive lesson'],['test-01.html','API Design section test'],['interview.html','REST, GraphQL and gRPC interview questions'],['projects.html','Practice projects']]},
    {t:'Production patterns',w:'2 weeks',g:'Make APIs survive real traffic: caching, rate limits, idempotency, locking, money and webhooks.',
      core:['caching-strategies','redis','http-caching','application-level-caching','database-caching','optimistic-vs-pessimistic-locking','concurrent-writes'],opt:['memcached','content-delivery-networks','memory-map'],
      lab:['api-versioning','rate-limiter','response-cache','wallet-transfer','idempotency-keys','optimistic-locking','webhooks'],
      chk:[['test-05.html','Caching section test'],['caching-strategies.html#quiz','Caching quiz'],['caching-lesson.html','Caching Lab: cache simulator'],['labs.html','Hands-on labs: reliability and caching']]},
    {t:'Servers, scaling & async',w:'1.5 weeks',g:'Put your API behind Nginx, balance load, and move slow work onto queues.',
      core:['web-server-overview','nginx','reverse-proxies','load-balancing','pub-sub-vs-queue','messaging-system-integration'],opt:['static-dynamic-content','forward-proxies','apache','tomcat','batch-processing','stream-processing','etl-and-pipelines','lambda-and-kappa-architecture','workflow-orchestration','metrics-and-analysis'],
      lab:[],chk:[['test-03.html','Web Servers section test'],['load-balancing-lesson.html','Load Balancer Lab'],['test-06.html','Data Processing section test'],['load-balancing.html#quiz','Load balancing quiz'],['code.html','Code examples: queues, circuit breakers, hashing']]},
    {t:'Ship it',w:'1 week',g:'Containerise, automate and deploy, with a rollback plan.',
      core:['docker','ci-cd','deployment-strategies'],opt:['kubernetes','infrastructure-as-code','centos-digital-ocean','static-python-website-netlify'],lab:[],
      chk:[['test-09.html','Deployment section test'],['docker.html#quiz','Docker quiz'],['lab-sandbox.html','Sandbox: "Take it home" and deploy a project']]},
    {t:'Interview ready',w:'2 weeks',g:'Solve machine-coding rounds as working APIs and explain the trade-offs under pressure.',
      core:['linearizability','coordination-services','algorithms-summary'],opt:['gossip-protocol','operational-transform'],
      lab:['product-search','url-shortener','tagging-api','room-booking','ride-booking','driver-assignment','load-balancer','stock-exchange','job-queue'],
      chk:[['test-10.html','Distributed Systems section test'],['lab.html#bank','Interview question bank'],['interview.html','Mock interview answers with Claude feedback'],['dashboard.html','Weak spots on your dashboard']]},
  ];
  function rmStats(p){
    var core=p.core.filter(function(s){return TOP[s]}),labs=p.lab.filter(function(id){return LEX[id]});
    var done=core.filter(function(s){return S.p.done[s]}).length+labs.filter(labOk).length,total=core.length+labs.length;
    return {done:done,total:total,pct:total?Math.round(done/total*100):0};
  }
  function rmCurrent(){for(var i=0;i<RM.length;i++)if(rmStats(RM[i]).pct<100)return i;return RM.length-1}
  function rmNext(p){
    var t=p.core.filter(function(s){return TOP[s]&&!S.p.done[s]})[0];if(t)return [t+'.html','Read: '+TOP[t].t];
    var l=p.lab.filter(function(id){return LEX[id]&&!labOk(id)})[0];if(l)return ['lab-'+l+'.html','Build: '+LEX[l].t];
    return p.chk[0]?[p.chk[0][0],'Check: '+p.chk[0][1]]:null;
  }
  var rmBox=$('[data-roadmap]'),rmSel=null;
  function renderRoadmap(){
    if(!rmBox)return;
    var cur=rmCurrent();if(rmSel==null)rmSel=cur;
    var all=RM.reduce(function(a,p){var s=rmStats(p);a.d+=s.done;a.t+=s.total;return a},{d:0,t:0});
    var h='<div class="rm-sum"><span><b>'+Math.round(all.d/all.t*100)+'%</b> of the roadmap</span><span>You are on <b>phase '+(cur+1)+'</b> of '+RM.length+'</span><span>About 14 weeks at an hour a day</span></div>';
    h+='<ol class="rm-track" role="tablist" aria-label="Roadmap phases">'+RM.map(function(p,i){var s=rmStats(p),st=s.pct===100?'done':i===cur?'cur':'';
      return '<li class="'+st+'"><button type="button" role="tab" aria-selected="'+(i===rmSel)+'" data-ph="'+i+'"><span class="rm-ring" style="--p:'+s.pct+'"><b>'+(s.pct===100?'✓':i+1)+'</b></span><span class="rm-t">'+esc(p.t)+'</span><small>'+(i===cur&&s.pct<100?'You are here · ':'')+s.pct+'%</small></button></li>'}).join('')+'</ol>';
    var p=RM[rmSel],s=rmStats(p),nx=rmNext(p);
    h+='<div class="rm-detail" role="tabpanel"><div class="rm-dh"><div><span class="eyebrow">Phase '+(rmSel+1)+' · about '+p.w+'</span><h3>'+esc(p.t)+'</h3><p>'+esc(p.g)+'</p></div>'+
      '<div class="rm-dp"><span><b>'+s.done+'</b> of '+s.total+' core steps done</span><div class="bar"><i style="width:'+s.pct+'%"></i></div>'+(nx&&s.pct<100?'<a class="btn primary" href="'+nx[0]+'">'+esc(nx[1])+' →</a>':'<span class="rm-done">Phase complete ✓</span>')+'</div></div>';
    h+='<div class="rm-cols"><div><h4>1 · Learn</h4><div class="chips">'+p.core.filter(function(x){return TOP[x]}).map(function(x){return '<a class="chip'+(S.p.done[x]?' is-done':'')+'" href="'+x+'.html"><span class="tick'+(S.p.done[x]?' on':'')+'"></span>'+esc(TOP[x].t)+'</a>'}).join('')+'</div>'+
      (p.opt.length?'<details class="rm-opt"><summary>Go deeper (optional, '+p.opt.length+')</summary><div class="chips">'+p.opt.filter(function(x){return TOP[x]}).map(function(x){return '<a class="chip'+(S.p.done[x]?' is-done':'')+'" href="'+x+'.html"><span class="tick'+(S.p.done[x]?' on':'')+'"></span>'+esc(TOP[x].t)+'</a>'}).join('')+'</div></details>':'')+'</div>';
    h+='<div><h4>2 · Build</h4>'+(p.lab.length?'<ul class="rm-labs">'+p.lab.filter(function(id){return LEX[id]}).map(function(id){var e=LEX[id],r=S.p.lab&&S.p.lab[id];
      return '<li><a href="lab-'+id+'.html"><i class="'+(r&&r.ok?'ok':r?'part':'')+'">'+(r&&r.ok?'✓':'')+'</i><span>'+esc(e.t)+'</span>'+(e.co&&e.co.length?'<em>'+esc(e.co.join(', '))+'</em>':'')+'</a></li>'}).join('')+'</ul>':'<p class="rm-none">No API Lab exercises in this phase. Use the practice links to build something instead.</p>')+'</div>';
    h+='<div><h4>3 · Check yourself</h4><ul class="rm-chk">'+p.chk.map(function(c){return '<li><a href="'+c[0]+'">'+esc(c[1])+' →</a></li>'}).join('')+'</ul></div></div>';
    h+='<div class="rm-pager">'+(rmSel>0?'<button type="button" class="btn-s" data-ph="'+(rmSel-1)+'">← Phase '+rmSel+'</button>':'<span></span>')+(rmSel<RM.length-1?'<button type="button" class="btn-s" data-ph="'+(rmSel+1)+'">Phase '+(rmSel+2)+' →</button>':'')+'</div></div>';
    rmBox.innerHTML=h;
    $$('[data-ph]',rmBox).forEach(function(b){b.onclick=function(){rmSel=+b.getAttribute('data-ph');renderRoadmap();var sel=$('.rm-track [aria-selected="true"]',rmBox);if(sel&&sel.scrollIntoView)sel.scrollIntoView({block:'nearest',inline:'center'})}});
    var tr=$('.rm-track',rmBox);if(tr){var sel=$('[aria-selected="true"]',tr);if(sel&&tr.scrollWidth>tr.clientWidth)tr.scrollLeft=sel.parentNode.offsetLeft-tr.clientWidth/2+sel.parentNode.offsetWidth/2}
  }
  if(rmBox){renderRoadmap();onState(renderRoadmap)}
  /* home jump bar with scroll spy */
  var jb=$('[data-jump]');
  if(jb){var jl=$$('a',jb),ticking2=false;
    function spy2(){ticking2=false;var on=null;jl.forEach(function(a){var t=document.getElementById(a.getAttribute('href').slice(1));if(t&&t.getBoundingClientRect().top<160)on=a});jl.forEach(function(a){a.classList.toggle('on',a===on)});if(on&&jb.scrollWidth>jb.clientWidth)jb.scrollLeft=on.offsetLeft-20}
    window.addEventListener('scroll',function(){if(!ticking2){ticking2=true;requestAnimationFrame(spy2)}},{passive:true});spy2()}
  /* ================= API Lab hooks ================= */
  function paintLab(){var LX=window.HUB_LAB;if(!LX)return;var k=LX.ex.filter(function(e){return S.p.lab[e.id]&&S.p.lab[e.id].ok}).length;
    $$('[data-lab-n]').forEach(function(e){e.textContent=k});$$('[data-lab-pct]').forEach(function(e){e.style.width=Math.round(k/LX.ex.length*100)+'%'});
    var nx=LX.ex.filter(function(e){return !(S.p.lab[e.id]&&S.p.lab[e.id].ok)})[0];$$('[data-lab-next]').forEach(function(a){if(nx&&k){a.href='lab-'+nx.id+'.html';a.textContent='Continue: '+nx.t}else if(!nx){a.href='lab-sandbox.html';a.textContent='Open the sandbox'}})}
  onState(paintLab);paintLab();
  window.Hub={get S(){return S},persist:persist,onState:onState,act:act,getSample:getSample};
  paint();paintContinue();paintSync();
  saveLocal();
  Sync.init();
})();
