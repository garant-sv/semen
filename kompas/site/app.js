/* Компас пятиклассника: страница. Анкета, тест, результат ребёнка, кабинет родителя.
   Нужны data.js и logic.js. На сайте результаты живут только в браузере; в Claude — в его хранилище. */
(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
function btn(cls,txt,fn){var b=el('button',cls,txt);b.type='button';b.addEventListener('click',fn);return b}
function link(txt,url){if(typeof url==='string'&&/^https:\/\//.test(url)){var a=el('a',null,txt);a.href=url;a.target='_blank';a.rel='noopener';return a}return el('span',null,txt)}
function withTimeout(p,ms){return new Promise(function(res,rej){var t=setTimeout(function(){rej({code:'timeout'})},ms);p.then(function(v){clearTimeout(t);res(v)},function(e){clearTimeout(t);rej(e)})})}
function copyText(text,box,msg,okMsg){
  function fallback(){box.value=text;box.hidden=false;box.focus();box.select();msg.textContent='Не получилось скопировать автоматически. Выделите текст и скопируйте его вручную.';msg.hidden=false}
  try{navigator.clipboard.writeText(text).then(function(){msg.textContent=okMsg;msg.hidden=false},fallback)}catch(e){fallback()}
}


/* ---------- где запущена страница ---------- */
var VER='0.2.0',SITE_URL='https://kompas.kvestapp.ru/';
/* claude — страница в Claude (своё хранилище и ИИ); site — сайт по https; file — открытый файл. */
var MODE=(window.claude&&typeof window.claude.use==='function')?'claude':(location.protocol==='https:'?'site':'file');
var SITE_BASE=MODE==='site'?location.origin+location.pathname:SITE_URL;
var db=null,sample=null,capsReady=null;
function initCaps(){
  if(capsReady)return capsReady;
  if(MODE!=='claude'){capsReady=Promise.resolve();return capsReady}
  capsReady=Promise.all([window.claude.use('db').catch(function(){return null}),window.claude.use('sample').catch(function(){return null})])
    .then(function(r){db=r[0]||null;sample=r[1]||null;return loadSchools()}).catch(function(){});
  return capsReady;
}
function loadSchools(){
  if(!db)return;
  return withTimeout(db.collection('schools').limit(200).get(),10000).then(function(q){
    q.docs.forEach(function(d){var s=sanSchool(d.data(),d.id);if(s)SCHOOLS[s.id]=s});
    fillSchools();
  }).catch(function(){});
}
function fillSchools(){
  var sel=$('f-school'),cur=sel.value;sel.textContent='';
  Object.keys(SCHOOLS).forEach(function(id){var o=el('option',null,SCHOOLS[id].city+', '+SCHOOLS[id].name.charAt(0).toLowerCase()+SCHOOLS[id].name.slice(1));o.value=id;sel.appendChild(o)});
  var o=el('option',null,'Другая школа');o.value='';sel.appendChild(o);
  sel.value=cur;if(sel.selectedIndex<0)sel.selectedIndex=0;
  $('f-other-wrap').hidden=sel.value!=='';
}

/* ---------- обезличенный журнал сайта (та же схема, что у «Зелёного сада») ----------
   Только на сайте: случайный номер устройства, версия и события. Без имён, оценок и результатов.
   GET /api/e → nginx пишет строку в журнал и отвечает 204. */
function devId(){
  try{var d=localStorage.getItem('kompas.dev')||'';
    if(!/^[0-9a-f]{12}$/.test(d)){d='';for(var i=0;i<12;i++)d+=Math.floor(Math.random()*16).toString(16);localStorage.setItem('kompas.dev',d)}
    return d}catch(e){return''}
}
function track(e,data){
  if(MODE!=='site')return;
  var d=devId();if(!d)return;
  var ev={e:e},k;if(data)for(k in data)ev[k]=data[k];
  try{fetch('/api/e?v='+encodeURIComponent(VER)+'&d='+d+'&b='+encodeURIComponent(JSON.stringify([ev])),{method:'GET',cache:'no-store',credentials:'omit',keepalive:true}).catch(function(){})}catch(x){}
}

/* ---------- хранение результатов ----------
   В Claude — база страницы. На сайте и в файле — только localStorage этого браузера. */
var LS='kompas.cab.v1',sessionAttempts=[];
function sameAttempt(x,a){return!!x&&x.key===a.key&&x.date===a.date}
function lsLoad(){
  try{var o=JSON.parse(localStorage.getItem(LS));
    if(o&&typeof o==='object')return{attempts:Array.isArray(o.attempts)?o.attempts:[],goals:o.goals&&typeof o.goals==='object'?o.goals:{}}}catch(e){}
  return{attempts:[],goals:{}};
}
function lsWrite(L){try{localStorage.setItem(LS,JSON.stringify({attempts:L.attempts.slice(-200),goals:L.goals}));return true}catch(e){return false}}
function storeAttempt(a){
  if(db)return withTimeout(db.collection('attempts').add(plainAttempt(a)),10000).then(function(ref){a._id=(ref&&ref.id)||'';return true});
  if(!sessionAttempts.some(function(x){return sameAttempt(x,a)}))sessionAttempts.push(a);
  var L=lsLoad();
  if(!L.attempts.some(function(x){return sameAttempt(x,a)}))L.attempts.push(plainAttempt(a));
  return Promise.resolve(lsWrite(L));
}
function removeAttempt(a){
  if(db&&a._id)return db.doc('attempts/'+a._id).delete();
  sessionAttempts=sessionAttempts.filter(function(x){return!sameAttempt(x,a)});
  var L=lsLoad();L.attempts=L.attempts.filter(function(x){return!sameAttempt(x,a)});lsWrite(L);
  return Promise.resolve();
}
function saveGoal(key,target){
  goals[key]={target:target};
  if(db){db.doc('goals/'+key).set({target:target,updated:Date.now()}).catch(function(){});return}
  var L=lsLoad();L.goals[key]={target:target};lsWrite(L);
}

/* ---------- анкета и тест ---------- */
var me={name:'',city:'',school:'',schoolId:'',grade:4},grades={},fav=[],hard=[],wishTrack='',wishProg='';
var steps=[],ans=[],times=[],idx=0,shownAt=0,lastRec=null;
var VIEWS=['start','grades','wish','quiz','result','cab'];
function show(id){VIEWS.forEach(function(s){$(s).hidden=(s!==id)});window.scrollTo(0,0)}

function startForm(){
  var name=$('f-name').value.trim(),sid=$('f-school').value,err=$('f-err');
  var city=$('f-city').value.trim(),other=$('f-other').value.trim();
  if(!name){err.textContent='Напиши своё имя.';err.hidden=false;$('f-name').focus();return}
  if(!sid&&(!city||!other)){err.textContent='Напиши город и школу.';err.hidden=false;return}
  err.hidden=true;
  me={name:name.slice(0,40),city:sid?'':city.slice(0,60),school:sid?'':other.slice(0,80),schoolId:sid,grade:num($('f-grade').value,3,6)};
  try{localStorage.setItem('kompas5.me',JSON.stringify(me))}catch(e){}
  track('form',{g:me.grade,known:sid?1:0,sid:sid||'other'});
  grades={};fav=[];hard=[];renderGrades();show('grades');
}
function renderGrades(){
  var rows=$('g-rows');rows.textContent='';
  Object.keys(SUBJ).forEach(function(k){
    var row=el('div','grow');row.appendChild(el('span',null,SUBJ[k]));
    var seg=el('div','seg');seg.setAttribute('role','group');seg.setAttribute('aria-label',SUBJ[k]);
    [[5,'5'],[4,'4'],[3,'3'],[0,'не знаю']].forEach(function(o){
      var b=btn(null,o[1],function(){grades[k]=o[0];Array.prototype.forEach.call(seg.children,function(c){c.setAttribute('aria-pressed',c===b?'true':'false')})});
      b.setAttribute('aria-pressed','false');seg.appendChild(b)});
    row.appendChild(seg);rows.appendChild(row);
  });
  function chips(box,arr){box.textContent='';
    var all={};Object.keys(SUBJ).forEach(function(k){all[k]=SUBJ[k]});Object.keys(SUBJ_MORE).forEach(function(k){all[k]=SUBJ_MORE[k]});
    Object.keys(all).forEach(function(k){var b=btn('chip',all[k],function(){
      var i=arr.indexOf(k);
      if(i>=0)arr.splice(i,1);else{if(arr.length>=3)return;arr.push(k)}
      b.setAttribute('aria-pressed',arr.indexOf(k)>=0?'true':'false')});b.setAttribute('aria-pressed','false');box.appendChild(b)})}
  chips($('g-fav'),fav);chips($('g-hard'),hard);
}
function renderWish(){
  var school=SCHOOLS[me.schoolId]||null,cur=curProgs(school,me.grade),box=$('w-opts');
  $('w-stem').textContent='Куда ты сам хочешь пойти в '+(me.grade+1)+' классе?';box.textContent='';
  function opt(text,t,p){var b=el('button','opt');b.type='button';b.appendChild(el('span',null,text));b.addEventListener('click',function(){wishTrack=t;wishProg=p;startQuiz()});box.appendChild(b)}
  if(cur.length)cur.forEach(function(p){opt(p.kid||p.title,p.track,p.id)});
  else TKEYS.forEach(function(k){opt(TR[k].kid,k,'')});
  opt('Не знаю','','');
  show('wish');
}
function topScales(pct,n,extra){
  var ks=shuffle(KEYS.slice()).sort(function(a,b){return pct[b]-pct[a]}).slice(0,n);
  if(extra&&ks.indexOf(extra)<0)ks.push(extra);return ks;
}
function wishScale(){for(var k in SC2TR)if(SC2TR[k]===wishTrack)return k;return''}
function buildStage(n){
  var R=score(steps,ans,times),out=[];
  if(n===0)out=shuffle(CARDS.map(function(c){return{type:'card',scale:c[0],icon:c[1],text:c[2]}}));
  else if(n===1){
    /* ветка: сравниваем четыре лидера первой части (или три и то, что ребёнок выбрал сам), каждый с каждым */
    var w=wishScale(),F=topScales(R.lvl,4),used={};if(w&&F.indexOf(w)<0)F=F.slice(0,3).concat(w);F.forEach(function(k){used[k]=0});
    for(var i=0;i<F.length;i++)for(var j=i+1;j<F.length;j++){
      var o=[{scale:F[i],text:PAIR[F[i]][used[F[i]]++]},{scale:F[j],text:PAIR[F[j]][used[F[j]]++]}];
      if(Math.random()<.5)o.reverse();out.push({type:'pair',opts:o})}
    shuffle(out);
  }else if(n===2){
    topScales(R.pct,2).forEach(function(k){out.push({type:'facet',scale:k,icon:'🎯',text:'В направлении «'+SC[k].n+'»',opts:FACETS[k]})});
  }else if(n===3){
    var tr=topScales(R.pct,2).map(function(k){return SC2TR[k]});if(wishTrack&&tr.indexOf(wishTrack)<0)tr.push(wishTrack);
    out=shuffle(READY.filter(function(x){return tr.indexOf(x[0])>=0}).map(function(x){return{type:'ready',track:x[0],icon:'🤔',text:x[1]}}));
  }else if(n===4){
    hard.slice(0,2).forEach(function(s){out.push({type:'why',subj:s,icon:'🧐',text:'Что в предмете «'+subjName(s)+'» труднее всего?',opts:whyOpts(s)})});
  }
  out.forEach(function(s){s.stage=n});return out;
}
function startQuiz(){steps=[];ans=[];times=[];idx=0;steps=buildStage(0);track('quiz');show('quiz');render()}
function optBtn(emoji,text,value){
  var b=el('button','opt');b.type='button';
  if(emoji){var e=el('span','e',emoji);e.setAttribute('aria-hidden','true');b.appendChild(e)}
  b.appendChild(el('span',null,text));
  if(ans[idx]===value)b.classList.add('was');
  b.addEventListener('click',function(){answer(value)});
  return b;
}
function render(){
  var s=steps[idx];shownAt=Date.now();
  $('q-part').textContent=PARTS[s.type].part;
  $('q-stem').textContent=PARTS[s.type].stem;$('q-stem').hidden=!PARTS[s.type].stem;
  $('q-hint').hidden=s.type!=='pair';
  $('q-count').textContent='Вопрос '+(idx+1);
  var est=Math.max(steps.length,24+6+2+4+Math.min(hard.length,2));
  $('q-fill').style.width=Math.min(97,idx/est*100)+'%';
  var body=$('q-body'),opts=$('q-opts');
  body.textContent='';opts.textContent='';opts.className='opts '+(s.type==='pair'?'pair':'');
  if(s.type==='pair'){
    body.hidden=true;
    opts.appendChild(optBtn(null,s.opts[0].text,0));
    opts.appendChild(el('span','or','или'));
    opts.appendChild(optBtn(null,s.opts[1].text,1));
  }else{
    body.hidden=false;
    var ic=el('span','ico',s.icon);ic.setAttribute('aria-hidden','true');
    body.appendChild(ic);body.appendChild(el('span','txt',s.text));
    if(s.opts)s.opts.forEach(function(t,i){opts.appendChild(optBtn(null,t,i))});
    else(s.type==='card'?A_CARD:A_READY).forEach(function(a){opts.appendChild(optBtn(a[0],a[1],a[2]))});
  }
  $('q-back').disabled=(idx===0);
}
function answer(v){
  var dt=Date.now()-shownAt;
  if(dt<250)return;            /* случайное двойное нажатие */
  ans[idx]=v;times[idx]=dt;
  var st=steps[idx].stage;
  if(idx===steps.length-1||steps[idx+1].stage!==st){
    /* конец части: следующая часть строится по уже данным ответам */
    steps.length=idx+1;ans.length=idx+1;times.length=idx+1;
    for(var n=st+1;n<=4;n++){var more=buildStage(n);if(more.length){steps=steps.concat(more);break}}
  }
  idx++;
  if(idx>=steps.length)finish();else render();
}
function drawBars(box,A,prev){
  box.textContent='';
  KEYS.slice().sort(function(a,b){return A.pct[b]-A.pct[a]}).forEach(function(k){
    var row=el('div','row');row.appendChild(el('span','nm',SC[k].n));
    var vl=el('span','vl',A.pct[k]+'%');
    if(prev){var d=A.pct[k]-prev.pct[k];if(d)vl.appendChild(el('small',null,(d>0?'+':'−')+Math.abs(d)))}
    row.appendChild(vl);
    var tr=el('div','tr'),f=el('i');f.style.width=Math.max(A.pct[k],2)+'%';f.style.background='var('+SC[k].c+')';
    tr.appendChild(f);row.appendChild(tr);box.appendChild(row);
  });
}
function finish(){
  var R=score(steps,ans,times);
  var A=sanAttempt({name:me.name,city:me.city,school:me.school,schoolId:me.schoolId,grade:me.grade,date:Math.floor(Date.now()/1000)*1000,grades:grades,fav:fav,hard:hard,wishTrack:wishTrack,wishProg:wishProg,pct:R.pct,lvl:R.lvl,ready:R.ready,facet:R.facet,why:R.why,focus:R.focus,slow:R.slow,pace:R.pace,total:R.total,bad:R.bad},'');
  lastRec=A;
  drawBars($('r-bars'),A,null);
  var kid=$('r-kid');kid.textContent='';
  if(A.bad)kid.appendChild(el('p',null,'Кажется, ты отвечал очень быстро или почти одинаково. Попробуй ещё раз и читай каждый вопрос.'));
  else{
    KEYS.slice().sort(function(a,b){return A.pct[b]-A.pct[a]}).slice(0,2).forEach(function(k){kid.appendChild(el('p',null,SC[k].kid))});
    var top=ranked(A.tr)[0];
    if(!wishTrack)kid.appendChild(el('p',null,'Ты пока не выбрал, куда хочешь. Это нормально: покажи результат родителям, вместе разберётесь.'));
    else if(wishTrack===top.k)kid.appendChild(el('p',null,'Ты выбрал «'+TR[wishTrack].kid+'», и тест показывает то же самое.'));
    else kid.appendChild(el('p',null,'Ты выбрал «'+TR[wishTrack].kid+'», а в тесте сильнее «'+TR[top.k].kid+'». Так бывает. Обсуди это с родителями.'));
  }
  $('r-save-h').textContent='Сохраняю результат…';$('r-save-p').textContent='';
  ['r-code','btn-code','btn-share','btn-link','r-qr','r-code-msg'].forEach(function(id){$(id).hidden=true});
  show('result');
  var top1=ranked(A.tr)[0].k;
  track('finish',{n:steps.length,sec:Math.round(A.total/1000),pc:A.pace.card,pp:A.pace.pair,pr:A.pace.ready,slow:A.slow.length,bad:A.bad?1:0,top:top1,wish:A.wishTrack||'none',match:A.wishTrack===top1?1:0});
  if(!A.schoolId)track('school',{city:A.city,school:A.school});
  initCaps().then(function(){return storeAttempt(A)}).then(function(ok){showSaved(A,ok)},function(){showSaved(A,false)});
}
function shareLink(A){return SITE_BASE+'#r='+encode(A)}
function showSaved(A,saved){
  var h=$('r-save-h'),p=$('r-save-p');
  if(db&&saved){h.textContent='Результат сохранён';p.textContent='Он уже в кабинете родителя вместе с датой. Позови папу или маму.';return}
  if(MODE==='site'){
    h.textContent='Покажи результат родителям';
    p.textContent='Нажми «Отправить родителям» и выбери папу или маму в мессенджере. Если они рядом, пусть наведут камеру телефона на квадрат.'+(saved?' На этом устройстве результат уже лежит в «Кабинете родителя».':'');
    $('btn-share').hidden=false;$('btn-link').hidden=false;drawQr($('r-qr'),shareLink(A));return;
  }
  h.textContent='Отправь этот код родителям';
  p.textContent='Скопируй код и отправь его папе или маме в мессенджере. Они вставят его в «Кабинете родителя».';
  $('r-code').value=encode(A);$('r-code').hidden=false;$('btn-code').hidden=false;
}
/* QR всегда чёрный на белом, с полями: так его читает любая камера, в том числе в тёмной теме. */
function drawQr(cv,text){
  if(typeof qrcode!=='function'){cv.hidden=true;return}
  try{
    var q=qrcode(0,'L');q.addData(text);q.make();
    var n=q.getModuleCount(),s=Math.max(2,Math.floor(264/(n+8))),w=(n+8)*s,c=cv.getContext('2d'),r,k;
    cv.width=w;cv.height=w;c.fillStyle='#fff';c.fillRect(0,0,w,w);c.fillStyle='#000';
    for(r=0;r<n;r++)for(k=0;k<n;k++)if(q.isDark(r,k))c.fillRect((k+4)*s,(r+4)*s,s,s);
    cv.hidden=false;
  }catch(e){cv.hidden=true}
}

/* ---------- кабинет родителя ---------- */
var attempts=[],goals={},plans={},curKey='',curId='',planCtl=null,pendingOpen=null;
function cabStatus(t){$('cab-status').textContent=t}
function openCab(){
  show('cab');$('cab-child').hidden=true;$('cab-list').hidden=false;
  cabStatus('Подключаюсь к хранилищу…');
  initCaps().then(cabLoad).then(function(){
    track('cab',{cnt:attempts.length});
    if(pendingOpen){var p=pendingOpen;pendingOpen=null;openChild(p.key,p.id)}
  });
}
function cabLoad(){
  if(!db){
    var L=lsLoad();
    attempts=L.attempts.map(function(o){return sanAttempt(o,'')}).filter(Boolean);
    sessionAttempts.forEach(function(a){if(!attempts.some(function(x){return sameAttempt(x,a)}))attempts.push(a)});
    goals={};Object.keys(L.goals).forEach(function(k){goals[k]={target:str(L.goals[k]&&L.goals[k].target,40)}});
    cabStatus(MODE==='site'?'Результаты хранятся только в этом браузере. На сервер они не отправляются.':'Результаты хранятся только в этом браузере.');
    renderKids();return;
  }
  return withTimeout(Promise.all([db.collection('attempts').limit(1000).get(),db.collection('goals').limit(500).get(),db.collection('plans').limit(500).get()]),10000).then(function(r){
    attempts=r[0].docs.map(function(d){return sanAttempt(d.data(),d.id)}).filter(Boolean);
    goals={};r[1].docs.forEach(function(d){var x=d.data()||{};goals[d.id]={target:str(x.target,40)}});
    plans={};r[2].docs.forEach(function(d){var x=d.data()||{};plans[d.id]={text:str(x.text,8000),target:str(x.target,40),date:num(x.date,0,4e12)}});
    cabStatus('Результаты хранятся в вашем аккаунте Claude и видны только вам.');renderKids();
  }).catch(function(){cabStatus('Не удалось загрузить данные. Проверьте связь и откройте кабинет ещё раз.');renderKids()});
}
function groups(){
  var g={};attempts.forEach(function(a){(g[a.key]=g[a.key]||[]).push(a)});
  return Object.keys(g).map(function(k){g[k].sort(function(a,b){return b.date-a.date});return{key:k,list:g[k]}}).sort(function(a,b){return b.list[0].date-a.list[0].date});
}
function renderKids(){
  var box=$('cab-kids');box.textContent='';var gs=groups();
  if(!gs.length){box.appendChild(el('p',null,'Пока нет ни одного результата. Дайте ребёнку пройти тест на этом устройстве либо откройте ссылку, которую он вам прислал.'));return}
  gs.forEach(function(g){var a=g.list[0];
    var c=btn('kidcard',null,function(){openChild(g.key,a._id||String(a.date))});
    var l=el('span');l.appendChild(el('b',null,a.name));l.appendChild(el('span',null,schoolLabel(a)+', '+a.grade+' класс'));
    c.appendChild(l);c.appendChild(el('span',null,'Попыток: '+g.list.length+'. Последняя '+fmtDate(a.date)));box.appendChild(c)});
}
function openChild(key,id){
  curKey=key;curId=id;if(planCtl){planCtl.abort();planCtl=null}
  var g=groups().filter(function(x){return x.key===key})[0];
  if(!g){$('cab-child').hidden=true;$('cab-list').hidden=false;renderKids();return}
  var list=g.list,A=list.filter(function(a){return aid(a)===id})[0]||list[0];
  var prev=list.filter(function(a){return a.date<A.date&&!a.bad})[0]||null;
  var school=SCHOOLS[A.schoolId]||null;A.wishName=wishName(A,school);
  var box=$('cab-child');box.textContent='';$('cab-list').hidden=true;box.hidden=false;
  box.appendChild(btn('back','← Все дети',function(){box.hidden=true;$('cab-list').hidden=false;renderKids()}));
  box.appendChild(el('h3',null,A.name+' · '+schoolLabel(A)+', '+A.grade+' класс'));

  /* попытки */
  var tw=el('div','tw'),tb=el('table'),hr=el('tr');
  ['Дата','Лидер по тесту','Хочет сам','',''].forEach(function(h){hr.appendChild(el('th',null,h))});tb.appendChild(hr);
  list.forEach(function(a){
    var tr=el('tr',aid(a)===aid(A)?'sel':null),top=ranked(a.tr)[0];
    var td=el('td');td.appendChild(btn('linkbtn',fmtDate(a.date),function(){openChild(key,aid(a))}));tr.appendChild(td);
    tr.appendChild(el('td',null,TR[top.k].n+' '+top.v+'%'));
    tr.appendChild(el('td',null,wishName(a,SCHOOLS[a.schoolId]||null)));
    tr.appendChild(el('td',null,a.bad?'ненадёжно':''));
    var dc=el('td'),del=btn('linkbtn','Удалить',function(){
      if(del.dataset.sure!=='1'){del.dataset.sure='1';del.textContent='Точно удалить?';return}
      del.disabled=true;
      removeAttempt(a).then(function(){attempts=attempts.filter(function(x){return x!==a});openChild(key,'')},function(){del.disabled=false;del.textContent='Не удалилось'});
    });
    dc.appendChild(del);
    tr.appendChild(dc);tb.appendChild(tr)});
  tw.appendChild(tb);box.appendChild(tw);

  /* профиль */
  var bars=el('div','bars');drawBars(bars,A,prev);box.appendChild(bars);
  if(prev)box.appendChild(el('p','small','Цифры рядом с процентами показывают изменение с попытки '+fmtDate(prev.date)+'.'));
  var nc=A.focus.length?KEYS.filter(function(k){return A.focus.indexOf(k)<0}):[];
  if(nc.length)box.appendChild(el('p','small',nc.map(function(k){return'«'+SC[k].n+'»'}).join(', ')+': в выборе из двух не сравнивались, потому что в первой части уступили лидерам. Их процент оценён по первой части и не выше самого слабого из сравненных.'));
  var pt=paceText(A);if(pt)box.appendChild(el('p','small',pt));
  var gr=Object.keys(SUBJ).map(function(k){return SUBJ[k]+': '+(A.grades[k]||'не знает')}).join(', ');
  var favT=A.fav.map(subjName).join(', ')||'не назвал';
  var hardT=A.hard.map(function(k){return subjName(k)+(A.why[k]!=null?' ('+whyOpts(k)[A.why[k]].toLowerCase()+')':'')}).join(', ')||'не назвал';
  box.appendChild(el('p','small','Оценки со слов ребёнка. '+gr+'. Любимые предметы: '+favT+'. Трудные: '+hardT+'.'));
  var fc=KEYS.filter(function(k){return A.facet[k]!=null}).map(function(k){return'«'+SC[k].n+'»: '+FACETS[k][A.facet[k]].toLowerCase()}).join('; ');
  if(fc)box.appendChild(el('p','small','Что ближе внутри направлений-лидеров. '+fc+'.'));
  box.appendChild(el('p','small','Готовность к ежедневной работе (из 6): '+readyText(A)+'. Сам ребёнок хочет: '+A.wishName+'.'));

  /* вывод теста */
  var V=verdict(A,school),s1=el('div','sec');
  s1.appendChild(el('span','tag','Что показывает тест'));
  var vb=el('div','box');vb.appendChild(el('span','pill k-'+V.kind,V.pill));vb.appendChild(el('h3',null,V.title));vb.appendChild(el('p',null,V.text));s1.appendChild(vb);
  if(V.cls.length){var ul=el('ul','cls');V.cls.forEach(function(c){var li=el('li');li.appendChild(el('b',null,c.name));li.appendChild(el('span',null,c.how));ul.appendChild(li)});s1.appendChild(ul)}
  if(V.tries.length){s1.appendChild(el('h3',null,'Что попробовать за 4–6 недель'));var tu=el('ul','plain');V.tries.forEach(function(k){TRY[k].slice(0,V.tries.length>2?1:2).forEach(function(t){tu.appendChild(el('li',null,t))})});s1.appendChild(tu)}
  box.appendChild(s1);

  /* цель родителей */
  var s2=el('div','sec');s2.appendChild(el('span','tag','Ваша цель'));box.appendChild(s2);
  var cur=curProgs(school,A.grade);
  if(!school){
    s2.appendChild(el('p',null,MODE==='claude'
      ?'Программы этой школы пока не добавлены. Напишите Claude в чат: «Добавь в Компас школу: '+schoolLabel(A)+'». Он найдёт программы и условия набора на официальном сайте, проверит их и добавит сюда. После этого здесь появятся выбор цели и разбор.'
      :'Программы этой школы пока не добавлены. Название школы уже передано нам без имени ребёнка: мы проверим её официальный сайт и добавим программы. Загляните сюда через несколько дней, результат сохранится.'));
  }else if(!cur.length){
    s2.appendChild(el('p',null,'В проверенных данных школы нет программ с набором в '+(A.grade+1)+' класс.'));
  }else{
    var f=el('div','field'),lab=el('label',null,'Куда вы хотите, чтобы ребёнок поступил');lab.htmlFor='goal-sel';f.appendChild(lab);
    var sel=el('select');sel.id='goal-sel';var o0=el('option',null,'Пока не выбрано');o0.value='';sel.appendChild(o0);
    cur.forEach(function(p){var o=el('option',null,p.title);o.value=p.id;sel.appendChild(o)});
    sel.value=(goals[key]&&goals[key].target)||'';if(sel.selectedIndex<0)sel.value='';
    f.appendChild(sel);s2.appendChild(f);
    var out=el('div','stack');s2.appendChild(out);
    var drawGoal=function(){
      out.textContent='';if(planCtl){planCtl.abort();planCtl=null}
      var P=cur.filter(function(p){return p.id===sel.value})[0];
      if(!P){out.appendChild(el('p','small','Выберите программу, и здесь появится разбор: что совпадает, что подтянуть и план подготовки.'));return}
      out.appendChild(el('p',null,'Вступительные: '+P.examsText+'.'));
      var G=gaps(A,P),gl=el('ul','gaps');G.forEach(function(x){gl.appendChild(el('li',x.l,x.t))});
      out.appendChild(el('h3',null,'Что совпадает и что подтянуть'));out.appendChild(gl);
      if(school.rules.length){out.appendChild(el('h3',null,'Сроки и правила'));var ru=el('ul','plain');school.rules.forEach(function(r){ru.appendChild(el('li',null,r))});out.appendChild(ru)}
      var res=school.resources.filter(function(r){return!r.tr||!r.tr.length||r.tr.indexOf(P.track)>=0});
      out.appendChild(el('h3',null,'Куда обратиться'));var rl=el('ul','plain');
      if(P.pres){var li0=el('li');li0.appendChild(link('Презентация программы от школы',P.pres));rl.appendChild(li0)}
      res.forEach(function(r){var li=el('li');li.appendChild(link(r.t,r.u));rl.appendChild(li)});out.appendChild(rl);
      out.appendChild(el('p','small','Данные школы проверены '+school.checked+' по официальному сайту. Даты испытаний и расписание кружков сверяйте перед записью.'));

      /* план по неделям пишет ИИ: он есть только в версии страницы внутри Claude */
      if(sample){
        out.appendChild(el('h3',null,'План подготовки'));
        var saved=plans[key]&&plans[key].target===P.id?plans[key]:null;
        var pt=el('div','plan',saved?saved.text:''),pm=el('p','small',saved?'Составлен '+fmtDate(saved.date)+'.':'');
        var pb=btn('btn2',saved?'Составить заново':'Составить план',function(){
          if(!sample){pm.textContent='Составить план можно, когда кабинет открыт в вашем аккаунте Claude. Или скопируйте сводку и отправьте её Claude в чат.';return}
          if(planCtl)planCtl.abort();planCtl=new AbortController();var ctl=planCtl;
          pb.disabled=true;pt.textContent='Думаю над планом…';pm.textContent='';
          sample(planPrompt(A,P,school,G,res),{signal:ctl.signal,cache:false,onText:function(u){pt.textContent=u.text}}).then(function(r){
            pt.textContent=r.text;var rec={text:r.text.slice(0,8000),target:P.id,date:Date.now()};plans[key]=rec;
            pm.textContent='Составлен '+fmtDate(rec.date)+(r.truncated?'. Ответ оборвался, попробуйте ещё раз.':'.');
            pb.textContent='Составить заново';
            if(db)return db.doc('plans/'+key).set(rec).catch(function(){pm.textContent+=' Сохранить план не удалось.'});
          }).catch(function(e){
            if(e&&e.code==='cancelled')return;
            pt.textContent=(e&&e.text)||(saved?saved.text:'');
            pm.textContent=e&&e.code==='not_granted'?'Вы не разрешили странице обращаться к Claude. Скопируйте сводку и отправьте её Claude в чат.':e&&e.code==='rate_limited'?'Сейчас лимит обращений исчерпан. Попробуйте позже.':'Не получилось составить план. Попробуйте ещё раз чуть позже.';
          }).then(function(){pb.disabled=false;if(planCtl===ctl)planCtl=null});
        });
        out.appendChild(pt);out.appendChild(pm);var pa=el('div','acts');pa.appendChild(pb);out.appendChild(pa);
        out.appendChild(el('p','small','План пишет Claude по данным этой страницы. Он не ищет в интернете и опирается только на список «Куда обратиться».'));
      }else out.appendChild(el('p','small','План подготовки по неделям на сайте пока не составляется. Скопируйте сводку ниже и покажите её учителю, репетитору или ИИ-помощнику.'));
    };
    sel.addEventListener('change',function(){
      saveGoal(key,sel.value);drawGoal();track('goal',{id:sel.value||'none'});
    });
    drawGoal();
  }

  /* сводка для чата */
  var s3=el('div','sec'),cm=el('p','small'),cb=el('textarea');cm.hidden=true;cb.hidden=true;cb.readOnly=true;cb.setAttribute('aria-label','Сводка');
  var ca=el('div','acts');ca.appendChild(btn('btn2','Скопировать сводку',function(){copyText(summary(A,V,school,goals[key]&&goals[key].target),cb,cm,'Сводка скопирована.')}));
  s3.appendChild(ca);s3.appendChild(cm);s3.appendChild(cb);box.appendChild(s3);
  window.scrollTo(0,0);
}
function addByCode(){
  var msg=$('cab-add-msg'),a=decode($('cab-code').value);msg.hidden=false;
  if(!a){msg.textContent='Не получилось прочитать ссылку или код. Скопируйте их целиком.';return}
  if(attempts.some(function(x){return sameAttempt(x,a)})){msg.textContent='Этот результат уже добавлен.';openChild(a.key,aid(a));return}
  $('cab-add').disabled=true;
  storeAttempt(a).then(null,function(){return false}).then(function(ok){
    $('cab-add').disabled=false;attempts.push(a);$('cab-code').value='';
    msg.textContent=ok?'Добавлено и сохранено.':'Добавлено для просмотра, но сохранить не удалось.';
    track('import',{via:'code'});openChild(a.key,aid(a));
  });
}

/* ---------- запуск ---------- */
/* Ссылка от ребёнка: #r=<код>. Результат кладём в хранилище этого браузера и сразу открываем кабинет. */
function importFromHash(){
  var m=/^#r=(KP[12]\.[A-Za-z0-9_-]+)$/.exec(location.hash||'');
  if(!m||MODE==='claude')return false;
  var a=decode(m[1]);
  try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}
  if(!a)return false;
  storeAttempt(a).then(null,function(){return false}).then(function(){
    track('import',{via:'link'});pendingOpen={key:a.key,id:aid(a)};openCab();
  });
  return true;
}
$('f-school').addEventListener('change',function(){$('f-other-wrap').hidden=$('f-school').value!==''});
$('btn-start').addEventListener('click',startForm);
$('btn-grades').addEventListener('click',renderWish);
$('btn-again').addEventListener('click',function(){show('start')});
$('btn-cab').addEventListener('click',openCab);
$('cab-home').addEventListener('click',function(){if(planCtl){planCtl.abort();planCtl=null}show('start')});
$('cab-add').addEventListener('click',addByCode);
$('q-back').addEventListener('click',function(){if(idx>0){idx--;render()}});
$('btn-code').addEventListener('click',function(){if(lastRec)copyText(encode(lastRec),$('r-code'),$('r-code-msg'),'Скопировано. Теперь отправь код родителям.')});
function copyLink(){copyText(shareLink(lastRec),$('r-code'),$('r-code-msg'),'Ссылка скопирована. Теперь отправь её родителям.');track('share',{how:'copy'})}
$('btn-link').addEventListener('click',function(){if(lastRec)copyLink()});
$('btn-share').addEventListener('click',function(){
  if(!lastRec)return;
  if(!navigator.share){copyLink();return}
  navigator.share({title:'Компас пятиклассника',text:lastRec.name+': результат теста. Откройте ссылку, чтобы увидеть разбор.',url:shareLink(lastRec)})
    .then(function(){track('share',{how:'share'})},function(){});
});
try{var m=JSON.parse(localStorage.getItem('kompas5.me'));if(m&&typeof m==='object'){$('f-name').value=str(m.name,40);if(m.schoolId&&SCHOOLS[m.schoolId])$('f-school').value=m.schoolId;else if(m.school){$('f-school').value='';$('f-city').value=str(m.city,60);$('f-other').value=str(m.school,80);$('f-other-wrap').hidden=false}if(m.grade)$('f-grade').value=String(num(m.grade,3,6))}}catch(e){}
fillSchools();
initCaps();
track('start');
importFromHash();
})();
