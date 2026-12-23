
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
