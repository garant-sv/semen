/* Компас пятиклассника: расчёт без обращения к странице. Подсчёт шкал, вывод, разбор под цель,
   код результата. Работает и в браузере, и в Node (тесты в ../tests). Нужен data.js. */
'use strict';
function shuffle(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t}return a}
function fmtDate(ms){var d=new Date(ms);return d.toLocaleDateString('ru-RU')+' '+d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}
function norm(s){return String(s||'').toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]+/g,' ').trim()}
function hash(s){var h=5381;for(var i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))>>>0;return h.toString(36)}
function str(v,n){return typeof v==='string'?v.slice(0,n):''}
/* Ключ есть в самом объекте, а не в прототипе: «__proto__» и «constructor» из чужих данных не проходят. */
function has(o,k){return typeof k==='string'&&Object.prototype.hasOwnProperty.call(o,k)}
function num(v,lo,hi){v=Number(v);if(!isFinite(v))return lo;return Math.max(lo,Math.min(hi,Math.round(v)))}

/* ---------- школы ---------- */
function sanSchool(o,id){
  if(!o||typeof o!=='object'||!Array.isArray(o.programs))return null;
  var s={id:id,city:str(o.city,60),name:str(o.name,120),year:str(o.year,20),checked:str(o.checked,20),source:/^https:\/\//.test(o.source||'')?str(o.source,300):'',rules:[],programs:[],resources:[]};
  if(!s.name)return null;
  (Array.isArray(o.rules)?o.rules:[]).slice(0,8).forEach(function(r){if(typeof r==='string')s.rules.push(r.slice(0,300))});
  o.programs.slice(0,30).forEach(function(p){
    if(!p||!has(TR,p.track)||!str(p.title,200))return;
    s.programs.push({id:str(p.id,40)||hash(p.title),from:num(p.from,1,11),track:p.track,title:str(p.title,200),kid:str(p.kid,120),exams:(Array.isArray(p.exams)?p.exams:[]).filter(function(x){return has(EX,x)}),examsText:str(p.examsText,400),pres:/^https:\/\//.test(p.pres||'')?str(p.pres,300):''});
  });
  (Array.isArray(o.resources)?o.resources:[]).slice(0,30).forEach(function(r){
    if(!r||!str(r.t,300))return;
    s.resources.push({t:str(r.t,300),u:/^https:\/\//.test(r.u||'')?str(r.u,300):'',tr:Array.isArray(r.tr)?r.tr.filter(function(x){return has(TR,x)}):null});
  });
  return s;
}
function schoolLabel(a){var s=SCHOOLS[a.schoolId];return s?s.city+', '+s.name.charAt(0).toLowerCase()+s.name.slice(1):[a.city,a.school].filter(Boolean).join(', ')||'Школа не указана'}
function curProgs(school,grade){return school?school.programs.filter(function(p){return p.from===grade+1}):[]}
function laterProgs(school,grade){return school?school.programs.filter(function(p){return p.from>grade+1}):[]}

/* ---------- расчёт ---------- */
function tracksOf(pct){return{art:pct.art,lang:pct.lang,math:pct.math,it:Math.round(pct.tech*.7+pct.math*.3),nat:pct.nat,media:pct.media}}
function ranked(tr){return TKEYS.map(function(k){return{k:k,v:tr[k]}}).sort(function(a,b){return b.v-a.v})}
/* Направления, которые не попали в выбор из двух, оцениваются по первой части, но не выше самого слабого
   из сравненных: их не сравнивали, потому что в карточках они уступили лидерам. Раньше их процент просто
   делился пополам, и интерес 83% по карточкам превращался в «низкий» 42%. */
function fillUncompared(pct,lvl,focus){
  if(!lvl||!focus.length)return pct;
  var minP=101,minL=101;focus.forEach(function(k){if(pct[k]<minP)minP=pct[k];if(lvl[k]<minL)minL=lvl[k]});
  KEYS.forEach(function(k){if(focus.indexOf(k)<0)pct[k]=minL>0?Math.min(minP,Math.round(lvl[k]*minP/minL)):0});
  return pct;
}
function median(a){a=a.filter(function(t){return t!=null}).sort(function(x,y){return x-y});return a.length?a[Math.floor(a.length/2)]:0}
function score(steps,ans,times){
  var cards={},win={},app={},ready={},cnt=[0,0,0,0],facet={},why={},focus=[],tp={card:[],pair:[],ready:[]};
  KEYS.forEach(function(k){cards[k]=0;win[k]=0;app[k]=0});
  steps.forEach(function(s,i){
    var a=ans[i];if(a==null)return;
    if(tp[s.type])tp[s.type].push(times[i]);
    if(s.type==='card'){cards[s.scale]+=a;cnt[a]++}
    else if(s.type==='pair'){s.opts.forEach(function(o,j){app[o.scale]++;if(j===a)win[o.scale]++})}
    else if(s.type==='facet')facet[s.scale]=a;
    else if(s.type==='ready')ready[s.track]=(ready[s.track]||0)+a;
    else if(s.type==='why')why[s.subj]=a;
  });
  var pct={},lvl={};
  KEYS.forEach(function(k){lvl[k]=Math.round(cards[k]/12*100);if(app[k])focus.push(k);pct[k]=Math.round(100*(cards[k]/12*.5+(app[k]?win[k]/app[k]:0)*.5))});
  fillUncompared(pct,lvl,focus);
  var med=median(times);
  /* Трудные выборы: ребёнок думал вдвое дольше своего обычного темпа и не меньше 5 секунд. */
  var slow=[];steps.forEach(function(s,i){
    if(s.type==='pair'&&ans[i]!=null&&times[i]>=Math.max(5000,2*med)&&slow.length<3)slow.push([s.opts[ans[i]].scale,s.opts[1-ans[i]].scale])});
  var pace={};Object.keys(tp).forEach(function(k){pace[k]=Math.round(median(tp[k])/100)});
  return{pct:pct,lvl:lvl,ready:ready,facet:facet,why:why,focus:focus,slow:slow,pace:pace,total:times.filter(function(t){return t!=null}).reduce(function(a,b){return a+b},0),bad:med<1100||Math.max.apply(null,cnt)>=21};
}
function list(v,ok){var r=[];(Array.isArray(v)?v:(typeof v==='string'&&v?[v]:[])).forEach(function(x){if(typeof x==='string'&&ok(x)&&r.indexOf(x)<0&&r.length<3)r.push(x)});return r}
function subjName(k){return has(SUBJ,k)?SUBJ[k]:has(SUBJ_MORE,k)?SUBJ_MORE[k]:''}
function sanAttempt(o,id){
  if(!o||typeof o!=='object'||!o.pct||typeof o.pct!=='object')return null;
  var a={_id:id||'',name:str(o.name,40)||'Без имени',city:str(o.city,60),school:str(o.school,80),schoolId:str(o.schoolId,60),grade:num(o.grade,1,11),date:num(o.date,0,4e12),
    grades:{},fav:list(o.fav,subjName),hard:list(o.hard,subjName),facet:{},why:{},lvl:null,focus:(Array.isArray(o.focus)?o.focus:[]).filter(function(x){return has(SC,x)}).slice(0,6),wishTrack:has(TR,o.wishTrack)?o.wishTrack:'',wishProg:str(o.wishProg,40),pct:{},ready:{},total:num(o.total,0,36e5),bad:!!o.bad,via:o.via==='code'?'code':'device',slow:[],pace:{}};
  KEYS.forEach(function(k){a.pct[k]=num(o.pct[k],0,100)});
  TKEYS.forEach(function(k){var r=o.ready&&o.ready[k];a.ready[k]=r==null?null:num(r,0,6)});
  KEYS.forEach(function(k){var f=o.facet&&o.facet[k];if(f!=null)a.facet[k]=num(f,0,2)});
  a.hard.forEach(function(k){var w=o.why&&o.why[k];if(w!=null)a.why[k]=num(w,0,3)});
  if(o.lvl&&typeof o.lvl==='object'){a.lvl={};KEYS.forEach(function(k){a.lvl[k]=num(o.lvl[k],0,100)})}
  /* старые попытки (до 0.2.0) пересчитываются по тому же правилу, что и новые */
  fillUncompared(a.pct,a.lvl,a.focus);
  (Array.isArray(o.slow)?o.slow:[]).slice(0,3).forEach(function(p){if(Array.isArray(p)&&has(SC,p[0])&&has(SC,p[1])&&p[0]!==p[1])a.slow.push([p[0],p[1]])});
  ['card','pair','ready'].forEach(function(k){var v=o.pace&&o.pace[k];if(v!=null)a.pace[k]=num(v,0,600)});
  Object.keys(SUBJ).forEach(function(k){var g=num(o.grades&&o.grades[k],0,5);a.grades[k]=g>=3?g:0});
  a.key='c'+hash(norm(a.name)+'|'+(a.schoolId||norm(a.city)+'|'+norm(a.school)));
  a.tr=tracksOf(a.pct);
  a.week=sanWeek(o.week);
  return a;
}
function plainAttempt(a){return{v:2,week:a.week,slow:a.slow,pace:a.pace,facet:a.facet,why:a.why,lvl:a.lvl,focus:a.focus,name:a.name,city:a.city,school:a.school,schoolId:a.schoolId,grade:a.grade,date:a.date,grades:a.grades,fav:a.fav,hard:a.hard,wishTrack:a.wishTrack,wishProg:a.wishProg,pct:a.pct,ready:a.ready,total:a.total,bad:a.bad,via:a.via,key:a.key}}
/* Код результата. KP2 — компактный (помещается в ссылку и QR), KP1 — прежний формат, только чтение. */
var G_KEYS=Object.keys(SUBJ);
var S_ALL=G_KEYS.concat(Object.keys(SUBJ_MORE));
function b64e(s){return btoa(unescape(encodeURIComponent(s))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function b64d(b){b=b.replace(/-/g,'+').replace(/_/g,'/');while(b.length%4)b+='=';return decodeURIComponent(escape(atob(b)))}
function encode(a){
  var arr=[2,a.name,a.schoolId||[a.city,a.school],a.grade,Math.round(a.date/1000),
    G_KEYS.map(function(k){return a.grades[k]||0}).join(''),
    a.fav.map(function(k){return S_ALL.indexOf(k)}).join(''),
    a.hard.map(function(k){return S_ALL.indexOf(k)}).join(''),
    a.hard.map(function(k){return a.why[k]==null?'-':a.why[k]}).join(''),
    KEYS.map(function(k){return a.facet[k]==null?'-':a.facet[k]}).join(''),
    KEYS.map(function(k){return a.pct[k]}),
    a.lvl?KEYS.map(function(k){return a.lvl[k]}):0,
    TKEYS.map(function(k){return a.ready[k]==null?'-':a.ready[k]}).join(''),
    TKEYS.indexOf(a.wishTrack),a.wishProg,Math.round(a.total/1000),a.bad?1:0,
    KEYS.map(function(k){return a.focus.indexOf(k)>=0?1:0}).join(''),
    a.slow.map(function(p){return KEYS.indexOf(p[0])+''+KEYS.indexOf(p[1])}).join(''),
    ['card','pair','ready'].map(function(k){return a.pace[k]==null?-1:a.pace[k]}),
    weekPack(a.week)];
  return'KP2.'+b64e(JSON.stringify(arr));
}
function decode(code){
  var m=/KP([12])\.([A-Za-z0-9_-]+)/.exec(String(code||'').replace(/\s+/g,''));if(!m)return null;
  try{
    var o=JSON.parse(b64d(m[2]));
    if(m[1]==='2'){
      if(!Array.isArray(o)||o[0]!==2||typeof o[1]!=='string'||!Array.isArray(o[10])||o[10].length!==KEYS.length)return null;
      var dig=function(s,i){var c=String(s==null?'':s).charAt(i);return c===''||c==='-'?null:Number(c)};
      var sch=o[2],x={name:o[1],grade:o[3],date:Number(o[4])*1000,grades:{},fav:[],hard:[],why:{},facet:{},pct:{},lvl:null,ready:{},focus:[],wishProg:o[14],total:Number(o[15])*1000,bad:!!o[16]};
      if(typeof sch==='string')x.schoolId=sch;else if(Array.isArray(sch)){x.city=sch[0];x.school=sch[1]}
      G_KEYS.forEach(function(k,i){x.grades[k]=dig(o[5],i)||0});
      String(o[6]==null?'':o[6]).split('').forEach(function(c){if(/[0-9]/.test(c)&&S_ALL[c])x.fav.push(S_ALL[c])});
      String(o[7]==null?'':o[7]).split('').forEach(function(c,i){if(/[0-9]/.test(c)&&S_ALL[c]){x.hard.push(S_ALL[c]);var w=dig(o[8],i);if(w!=null)x.why[S_ALL[c]]=w}});
      KEYS.forEach(function(k,i){
        var f=dig(o[9],i);if(f!=null)x.facet[k]=f;
        x.pct[k]=Array.isArray(o[10])?o[10][i]:0;
        if(Array.isArray(o[11])){x.lvl=x.lvl||{};x.lvl[k]=o[11][i]}
        if(String(o[17]==null?'':o[17]).charAt(i)==='1')x.focus.push(k)});
      TKEYS.forEach(function(k,i){x.ready[k]=dig(o[12],i)});
      x.wishTrack=typeof o[13]==='number'&&TKEYS[o[13]]||'';
      /* поля 18–19 появились в 0.2.0: трудные выборы и темп по частям (десятые доли секунды) */
      x.slow=[];(String(o[18]==null?'':o[18]).match(/[0-5][0-5]/g)||[]).forEach(function(p){x.slow.push([KEYS[+p[0]],KEYS[+p[1]]])});
      x.pace={};if(Array.isArray(o[19]))['card','pair','ready'].forEach(function(k,i){if(typeof o[19][i]==='number'&&o[19][i]>=0)x.pace[k]=o[19][i]});
      x.week=weekUnpack(o[20]);
      o=x;
    }
    var a=sanAttempt(o,'');if(a)a.via='code';return a;
  }catch(e){return null}
}

/* ---------- неделя проб ----------
   После теста ребёнок получает 6 миссий на 7 дней: по две на двух лидеров и по одной на два «загадочных»
   направления, которые тест лидерами не назвал. В день открывается одна миссия: так видно, вернётся ли
   ребёнок сам, когда новизна пройдёт. На 7-й день короткая перепроверка: 6 выборов из двух.
   Всё лежит в самой попытке (поле week) и едет в той же ссылке; на сервер ничего не уходит. */
var RES_F=['d','ok','n','s','lk','xa','x','xn','sk','t'],RES_MAX=[60,20,20,7200,2,1,10,10,1,99];
function dayOf(ms){var d=new Date(ms);return Math.round(new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime()/864e5)}
function dayOff(A,ms){return dayOf(ms)-dayOf(A.date)}
function weekPlan(A,rnd){
  rnd=rnd||Math.random;
  var order=KEYS.slice().sort(function(a,b){return A.pct[b]-A.pct[a]}),L=order.slice(0,2),rest=order.slice(2);
  /* загадочные: сначала те, что в выборе из двух вообще не сравнивали */
  var pool=rest.filter(function(k){return A.focus.length&&A.focus.indexOf(k)<0}),M=[];
  function pick(list){list=list.filter(function(k){return M.indexOf(k)<0});if(list.length)M.push(list[Math.floor(rnd()*list.length)])}
  pick(pool);pick(pool);while(M.length<2)pick(rest);
  var a=function(k){return MIS_BY_SC[k][0].id},b=function(k){return MIS_BY_SC[k][1].id};
  return{plan:[a(L[0]),a(L[1]),a(M[0]),b(L[0]),a(M[1]),b(L[1])],res:[null,null,null,null,null,null],re:null};
}
function weekScales(W){return[0,1,2,4].map(function(i){return MISSIONS[MIS_IDX[W.plan[i]]].sc})}
function weekRole(i){return i===2||i===4?'M':'L'}
/* Что сейчас доступно ребёнку. fast — без ожидания до завтра (для проверки взрослыми). */
function weekNext(A,now,fast){
  var W=A.week;if(!W)return null;
  var today=dayOff(A,now),i=0;while(i<6&&W.res[i])i++;
  var last=i>0?W.res[i-1].d:-1;
  if(i<6)return{i:i,open:fast||i===0||last<today};
  if(!W.re)return{i:6,open:fast||last<today};
  return{i:7,open:false};
}
function sanRes(r){if(!r||typeof r!=='object')return null;var o={};RES_F.forEach(function(f,i){o[f]=num(r[f],f==='lk'?-1:0,RES_MAX[i])});return o}
function sanWeek(w){
  if(!w||typeof w!=='object'||!Array.isArray(w.plan)||w.plan.length!==6||!w.plan.every(function(id){return has(MIS_IDX,id)}))return null;
  var W={plan:w.plan.slice(),res:[0,1,2,3,4,5].map(function(i){return sanRes(Array.isArray(w.res)?w.res[i]:null)}),re:null};
  if(w.re&&typeof w.re==='object'){var sc=weekScales(W);W.re={w:{},fav:has(MIS_IDX,w.re.fav)?w.re.fav:'',d:num(w.re.d,0,60)};sc.forEach(function(k){W.re.w[k]=num(w.re.w&&w.re.w[k],0,3)})}
  return W;
}
function weekPack(W){
  if(!W)return 0;
  return[W.plan.map(function(id){return MIS_IDX[id].toString(36)}).join(''),
    W.res.map(function(r){return r?RES_F.map(function(f){return r[f]}):0}),
    W.re?[weekScales(W).map(function(k){return W.re.w[k]}).join(''),W.re.fav?MIS_IDX[W.re.fav]:-1,W.re.d]:0];
}
function weekUnpack(p){
  if(!Array.isArray(p)||typeof p[0]!=='string'||p[0].length!==6)return null;
  var plan=p[0].split('').map(function(c){var m=MISSIONS[parseInt(c,36)];return m?m.id:''});
  var w={plan:plan,res:(Array.isArray(p[1])?p[1]:[]).map(function(r){if(!Array.isArray(r))return null;var o={};RES_F.forEach(function(f,i){o[f]=r[i]});return o})};
  if(Array.isArray(p[2])){var sc=sanWeek({plan:plan});if(sc){w.re={w:{},fav:typeof p[2][1]==='number'&&MISSIONS[p[2][1]]?MISSIONS[p[2][1]].id:'',d:p[2][2]};
    weekScales(sc).forEach(function(k,i){w.re.w[k]=Number(String(p[2][0]).charAt(i))})}}
  return w;
}
function weekProgress(a){var W=a&&a.week;if(!W)return 0;return 1+W.res.filter(Boolean).length+(W.re?1:0)}
/* Отчёт родителю по каждому из четырёх направлений недели: интерес на словах × результат на деле. */
function weekReport(A){
  var W=A.week;if(!W)return null;
  var sc=weekScales(W),out=sc.map(function(k,j){return{sc:k,role:j<2?'L':'M',items:[]}});
  W.plan.forEach(function(id,i){var m=MISSIONS[MIS_IDX[id]];out[sc.indexOf(m.sc)].items.push({m:m,r:W.res[i]})});
  out.forEach(function(o){
    var done=o.items.filter(function(x){return x.r&&!x.r.sk}),skip=o.items.filter(function(x){return x.r&&x.r.sk}).length;
    var ok=0,n=0,lk=0,lkn=0,xa=0;done.forEach(function(x){ok+=x.r.ok;n+=x.r.n;if(x.r.lk>=0){lk+=x.r.lk;lkn++}if(x.r.xa)xa++});
    o.done=done.length;o.succ=n?ok/n:null;o.like=lkn?lk/lkn:null;o.xa=xa;
    var name='«'+SC[o.sc].n+'»',M=o.role==='M';
    if(!done.length){o.l=skip?'warn':'';o.t=skip?name+': миссию пропустил. Это тоже сигнал: возможно, не захотелось.':name+': миссии ещё впереди.';return}
    var fond=o.like!=null&&o.like>=1.5||xa>0,good=o.succ!=null&&o.succ>=0.6;
    var facts=' (задания: '+Math.round(100*o.succ)+'%'+(o.like!=null?', понравилось: '+['скучно','нормально','очень'][Math.round(o.like)]:'')+(xa?', сам попросил дополнительные задания':'')+').';
    if(fond&&good){o.l='ok';o.t=M?name+': возможный скрытый интерес. Тест его не выделил, а на деле и понравилось, и получилось'+facts+' Стоит дать ещё пробу.':name+': интерес подтвердился делом'+facts}
    else if(fond){o.l='warn';o.t=name+': нравится, но пока трудно'+facts+' Это не повод отказываться: нужны занятия, навык растёт вслед за интересом.'}
    else if(good){o.l='warn';o.t=name+': получается, но не увлекло'+facts+' Не давите: попробуйте показать направление с другой стороны.'}
    else{o.l=M?'':'bad';o.t=M?name+': на деле тоже не зацепило'+facts:name+': на деле интерес не подтвердился'+facts+' Посмотрите, что покажет полный повтор теста через месяц.'}
  });
  return out;
}
function weekRecheck(A){
  var W=A.week;if(!W||!W.re)return'';
  var sc=weekScales(W),best=sc.slice().sort(function(a,b){return W.re.w[b]-W.re.w[a]}),top=KEYS.slice().sort(function(a,b){return A.pct[b]-A.pct[a]})[0];
  var t='Перепроверка на 7-й день, выборы из двух: '+best.map(function(k){return SC[k].n+' '+W.re.w[k]+' из 3'}).join(', ')+'.';
  var tops=best.filter(function(k){return W.re.w[k]===W.re.w[best[0]]}),nm=function(k){return'«'+SC[k].n+'»'};
  if(tops.length===1)t+=tops[0]===top?' Лидер теста подтвердился.':' Лидер сменился: в тесте впереди было «'+SC[top].n+'», после недели проб чаще выбиралось '+nm(tops[0])+'.';
  else t+=' Впереди поровну '+tops.map(nm).join(', ')+(tops.indexOf(top)>=0?': лидер теста среди них.':', а лидера теста «'+SC[top].n+'» среди них нет.');
  if(W.re.fav)t+=' Больше всего понравилась миссия «'+MISSIONS[MIS_IDX[W.re.fav]].title+'».';
  return t;
}
/* Робот: выполнить программу rep раз. Возвращает путь, где остановился и дошёл ли до флажка. */
function robotRun(L,prog){
  var x=L.start[0],y=L.start[1],path=[[x,y]],D={U:[0,-1],D:[0,1],L:[-1,0],R:[1,0]},rep=L.rep||1,walls={};
  L.walls.forEach(function(w){walls[w]=1});
  for(var r=0;r<rep;r++)for(var i=0;i<prog.length;i++){
    var nx=x+D[prog[i]][0],ny=y+D[prog[i]][1];
    if(nx<0||ny<0||nx>=L.w||ny>=L.h||walls[nx+','+ny])return{path:path,crash:true,ok:false};
    x=nx;y=ny;path.push([x,y]);
  }
  return{path:path,crash:false,ok:x===L.goal[0]&&y===L.goal[1]};
}

function progItem(p){return{name:p.title,how:'Вступительные: '+p.examsText+'.'+(p.from>5?' Набор с '+p.from+' класса.':'')}}
function verdict(A,school){
  var t=ranked(A.tr),top=t[0],sec=t[1],V={cls:[],tries:[]};
  if(A.bad){V.kind='redo';V.pill='Нужна вторая попытка';V.title='Результат пока ненадёжный';
    V.text='Ответы шли слишком быстро или почти одинаково. Лучше пройти тест ещё раз в спокойной обстановке, без спешки и подсказок.';return V}
  var cur=curProgs(school,A.grade),later=laterProgs(school,A.grade);
  function prog(k,list){for(var i=0;i<list.length;i++)if(list[i].track===k)return list[i];return null}
  var topScales=KEYS.slice().sort(function(a,b){return A.pct[b]-A.pct[a]});
  var lvlTop=A.lvl?A.lvl[TR[top.k].sc]:top.v+5;
  if(lvlTop<50){V.kind='pause';V.pill='Пауза и пробы';V.title='Яркого интереса пока не видно';
    V.text='Даже у лидера ответы в среднем ниже «можно попробовать». Для этого возраста это обычная картина. Поступать на конкурсную программу только ради выбора не стоит: дайте ребёнку попробовать разное и повторите тест через 4–6 недель.';
    V.tries=topScales.slice(0,3);return V}
  if(!school){V.kind=top.v-sec.v<8?'tie':'go';V.pill=V.kind==='tie'?'Нужны пробы':'Есть лидер';
    V.title=V.kind==='tie'?'Два направления идут рядом':'Направление: '+TR[top.k].n;
    V.text=(V.kind==='tie'?'«'+TR[top.k].n+'» ('+top.v+'%) и «'+TR[sec.k].n+'» ('+sec.v+'%) почти наравне.':'Интерес выражен: '+top.v+'%, отрыв от второго места '+(top.v-sec.v)+'.')+' Программы этой школы пока не добавлены, поэтому сопоставить результат с конкретными классами нельзя.';
    V.tries=V.kind==='tie'?[TR[top.k].sc,TR[sec.k].sc]:[TR[top.k].sc];return V}
  var best=t.filter(function(x){return prog(x.k,cur)})[0];
  if(!prog(top.k,cur)){
    var lp=prog(top.k,later),ok=best&&best.v>=45;
    V.kind='tie';V.pill=lp?'Профиль позже':'Нет такой программы';V.title='Лидирует: '+TR[top.k].n;
    V.text='Интерес выражен ('+top.v+'%), но '+(lp?'программа под него в школе начинается с '+lp.from+' класса.':'отдельной программы под него в школе нет.')+' '+(ok?'Из программ ближайшего набора ближе всего «'+prog(best.k,cur).title+'» ('+best.v+'%).':'Ни одна программа ближайшего набора не набрала и половины, поэтому поступать на конкурсную программу только ради выбора не стоит.');
    if(lp)V.cls.push(progItem(lp));if(ok)V.cls.push(progItem(prog(best.k,cur)));
    V.tries=[TR[top.k].sc].concat(ok?[TR[best.k].sc]:[]);return V}
  var secCur=prog(sec.k,cur);
  if(top.v-sec.v<8){
    var mi=secCur&&((top.k==='math'&&sec.k==='it')||(top.k==='it'&&sec.k==='math'));
    V.kind='tie';V.pill='Нужны пробы';V.title='Два направления идут рядом';
    V.text='«'+TR[top.k].n+'» ('+top.v+'%) и «'+TR[sec.k].n+'» ('+sec.v+'%) почти наравне. '+(mi?'Программа с программированием и робототехникой включает и углублённую математику, поэтому закрывает оба интереса. Чисто математическую стоит выбирать, если задачи нравятся заметно больше техники.':'Дайте ребёнку попробовать оба направления на деле и повторите тест.');
    V.cls=[progItem(prog(top.k,cur))];var sp=secCur||prog(sec.k,later);if(sp)V.cls.push(progItem(sp));
    V.tries=[TR[top.k].sc,TR[sec.k].sc];return V}
  var r=A.ready[top.k];
  if(r!=null&&r<=2){V.kind='check';V.pill='Сначала пробный месяц';V.title='Интерес есть, готовность под вопросом';
    V.text='«'+TR[top.k].n+'» лидирует ('+top.v+'%, отрыв '+(top.v-sec.v)+'), но на вопросы про ежедневную работу ответы неуверенные: '+r+' из 6. Нравится результат, а рутина пока пугает. Устройте пробный месяц и посмотрите, не пропадёт ли интерес.';
  }else{V.kind='go';V.pill='Есть лидер';V.title='Направление: '+TR[top.k].n;
    V.text='Интерес выражен ('+top.v+'%, отрыв от второго места '+(top.v-sec.v)+')'+(r!=null?' и готовность к ежедневной работе есть: '+r+' из 6':'')+'. Это направление стоит рассматривать всерьёз. Повторите тест через месяц: если лидер не сменится, интерес устойчивый.'}
  V.cls=[progItem(prog(top.k,cur))];V.tries=[TR[top.k].sc];return V;
}

/* что подтянуть под выбранную цель */
function gaps(A,P){
  var G=[],t=ranked(A.tr),top=t[0],v=A.tr[P.track];
  function add(l,x){G.push({l:l,t:x})}
  if(A.bad)add('warn','Последняя попытка ненадёжная: выводы ниже стоит перепроверить после повторного теста.');
  var nc=A.focus.length&&A.focus.indexOf(TR[P.track].sc)<0?' В выборе из двух это направление не сравнивали: в первой части оно уступило лидерам.':'';
  if(v<45)add('bad','Интерес к направлению «'+TR[P.track].n+'» сейчас низкий: '+v+'%.'+nc+' Без интереса подготовка превратится в принуждение. Сначала дайте попробовать направление на деле.');
  else if(top.k!==P.track&&top.v-v>=8)add('warn','Интерес к цели есть ('+v+'%), но сильнее тянет в «'+TR[top.k].n+'» ('+top.v+'%). Обсудите с ребёнком, чем его привлекает то направление.');
  else add('ok','Интерес к направлению выражен: '+v+'%.');
  if(A.wishProg&&A.wishProg!==P.id)add('warn','Сам ребёнок выбрал другое: «'+(A.wishName||TR[A.wishTrack]&&TR[A.wishTrack].n||'другое направление')+'». Без его согласия мотивации на подготовку может не хватить: поговорите, почему он так решил.');
  else if(!A.wishProg&&A.wishTrack&&A.wishTrack!==P.track)add('warn','Сам ребёнок назвал другое направление: «'+TR[A.wishTrack].n+'».');
  else if(!A.wishProg&&!A.wishTrack)add('warn','Сам ребёнок пока не знает, куда хочет. Покажите ему презентацию программы и сводите на день открытых дверей, чтобы выбор стал и его тоже.');
  else add('ok','Желание ребёнка совпадает с целью.');
  var r=A.ready[P.track];
  if(r==null)add('warn','Готовность к ежедневной работе по этому направлению тест не спрашивал: оно не вошло в лидеры и ребёнок его не выбирал. Проверьте на деле: неделя коротких ежедневных занятий покажет больше теста.');
  if(r!=null){if(r<=2)add('bad','Готовность к ежедневной работе низкая: '+r+' из 6. Начните с коротких регулярных занятий по 15–20 минут, чтобы привычка появилась раньше нагрузки.');
    else if(r<=4)add('warn','Готовность к ежедневной работе средняя: '+r+' из 6. Нужен понятный режим: одни и те же дни и время.');
    else add('ok','Готовность к ежедневной работе высокая: '+r+' из 6.')}
  P.exams.forEach(function(x){
    if(SUBJ[x]){var g=A.grades[x];
      if(x==='inf'&&!g)add('bad','Информатика: на вступительных есть письменная работа, а оценки по предмету нет. Нужна отдельная подготовка: алгоритмы, логика, исполнители.');
      else if(!g)add('warn',SUBJ[x]+': оценка неизвестна. Уточните у учителя текущий уровень, предмет входит во вступительные.');
      else if(g===3)add('bad',SUBJ[x]+': со слов ребёнка тройка, а предмет входит во вступительные. Это главный приоритет подготовки.');
      else if(g===4)add('warn',SUBJ[x]+': со слов ребёнка четвёрка. Набор конкурсный, стоит довести до уверенной пятёрки и порешать задания прошлых лет.');
      else add('ok',SUBJ[x]+': со слов ребёнка пятёрка. Достаточно познакомиться с форматом вступительной работы.');
      if(A.hard.indexOf(x)>=0)add('warn',SUBJ[x]+': ребёнок сам назвал предмет трудным'+(A.why[x]!=null?', труднее всего: '+whyOpts(x)[A.why[x]].toLowerCase():'')+'.')}
    else if(x==='creative')add(A.grades.art===3?'bad':'warn','Творческий конкурс: нужна регулярная практика рисунка с натуры. Формат и требования уточните в презентации программы.');
    else if(x==='interview')add('warn','Собеседование: потренируйтесь, чтобы ребёнок своими словами объяснял, почему выбрал программу и что ему в ней интересно.');
  });
  return G;
}


/* ---------- тексты для кабинета ---------- */
function aid(a){return a._id||String(a.date)}
function wishName(a,school){
  if(a.wishProg&&school){for(var i=0;i<school.programs.length;i++)if(school.programs[i].id===a.wishProg)return school.programs[i].title}
  return a.wishTrack?TR[a.wishTrack].n:'не знает';
}
/* Темп и трудные выборы: время на ответ записывается всегда, на сервер не уходит. */
function paceText(A){
  var L=[];
  if(A.slow.length)L.push('Дольше всего ребёнок думал'+(A.slow.length>1?' в выборах':' в выборе')+': '+A.slow.map(function(p){return'«'+SC[p[0]].n+'» или «'+SC[p[1]].n+'» (выбрал первое)'}).join('; ')+'. Похоже, здесь оба занятия интересны ему почти одинаково.');
  var sec=function(d){return(d/10).toFixed(1).replace('.',',')+' с'};
  var pr=[['card','первая часть'],['pair','выбор из двух'],['ready','готовность']].filter(function(x){return A.pace[x[0]]!=null}).map(function(x){return x[1]+' '+sec(A.pace[x[0]])});
  if(pr.length)L.push('Обычное время на ответ: '+pr.join(', ')+'.');
  return L.join(' ');
}
function readyText(A){var r=TKEYS.filter(function(k){return A.ready[k]!=null}).map(function(k){return TR[k].n+' '+A.ready[k]});return r.length?r.join(', '):'не спрашивали'}
function summary(A,V,school,target){
  var L=['Компас пятиклассника: '+A.name+', '+schoolLabel(A)+', '+A.grade+' класс. Попытка '+fmtDate(A.date)+(A.bad?' (ненадёжная)':'')];
  L.push('Интересы: '+KEYS.map(function(k){return SC[k].n+' '+A.pct[k]+'%'}).join('; '));
  L.push('Направления: '+ranked(A.tr).map(function(t){return TR[t.k].n+' '+t.v+'%'}).join('; '));
  L.push('Готовность (из 6): '+readyText(A));
  var fc=KEYS.filter(function(k){return A.facet[k]!=null}).map(function(k){return SC[k].n+': '+FACETS[k][A.facet[k]]}).join('; ');if(fc)L.push('Внутри направлений ближе: '+fc);
  L.push('Любимые предметы: '+(A.fav.map(subjName).join(', ')||'не назвал')+'. Трудные: '+(A.hard.map(function(k){return subjName(k)+(A.why[k]!=null?' ('+whyOpts(k)[A.why[k]]+')':'')}).join(', ')||'не назвал'));
  L.push('Оценки со слов ребёнка: '+Object.keys(SUBJ).map(function(k){return SUBJ[k]+' '+(A.grades[k]||'?')}).join(', '));
  var pt=paceText(A);if(pt)L.push(pt);
  L.push('Сам хочет: '+A.wishName);
  var P=target&&school?school.programs.filter(function(p){return p.id===target})[0]:null;
  L.push('Цель родителей: '+(P?P.title:'не выбрана'));
  L.push('Вывод теста: '+V.title+'. '+V.text);
  var WR=weekReport(A);if(WR)L.push('Неделя проб: '+WR.map(function(o){return o.t}).join(' ')+(weekRecheck(A)?' '+weekRecheck(A):''));
  if(P)L.push('Разбор под цель: '+gaps(A,P).map(function(x){return x.t}).join(' '));
  return L.join('\n');
}
function planPrompt(A,P,school,G,res){
  var d=new Date();
  return['Ты помогаешь родителю составить план подготовки ребёнка к поступлению на школьную программу. Пиши по-русски, обращайся к родителю на «вы».',
  'Сегодня: '+d.toLocaleDateString('ru-RU')+'.',
  'Ребёнок: '+A.grade+' класс, '+school.city+', '+school.name+'.',
  'Цель: программа «'+P.title+'» с '+P.from+' класса. Вступительные: '+P.examsText+'.',
  'Сроки и правила школы: '+(school.rules.join(' ')||'не указаны')+' Точные даты испытаний школа объявляет отдельно.',
  'Интересы по тесту (в процентах): '+ranked(A.tr).map(function(t){return TR[t.k].n+' '+t.v}).join(', ')+'.',
  'Сам ребёнок хочет: '+A.wishName+'.',
  'Внутри направлений ребёнку ближе: '+(KEYS.filter(function(k){return A.facet[k]!=null}).map(function(k){return SC[k].n+': '+FACETS[k][A.facet[k]]}).join('; ')||'нет данных')+'.',
  'Трудные предметы со слов ребёнка: '+(A.hard.map(function(k){return subjName(k)+(A.why[k]!=null?' ('+whyOpts(k)[A.why[k]]+')':'')}).join(', ')||'не назвал')+'.',
  'Оценки со слов ребёнка: '+Object.keys(SUBJ).map(function(k){return SUBJ[k]+' '+(A.grades[k]||'неизвестно')}).join(', ')+'.',
  'Разбор расхождений: '+G.map(function(x){return x.t}).join(' '),
  'Что можно попробовать дома: '+TRY[TR[P.track].sc].join(' '),
  'Доступные ресурсы (используй только их, других курсов, адресов, цен и дат не придумывай): '+res.map(function(r){return r.t+(r.u?' ('+r.u+')':'')}).join('; ')+'.',
  'Составь план от сегодняшнего дня до конца регистрации и дальше до испытаний. Формат: обычный текст без разметки и без символов # и *. Три части с короткими заголовками: «Главное», «По неделям», «Что уточнить у школы». В части «По неделям» 5–7 пунктов с конкретными действиями и нагрузкой, посильной для ребёнка этого возраста. Сначала закрой самые серьёзные расхождения. Если ребёнок сам хочет другое или интерес к цели низкий, честно скажи об этом в части «Главное» и предложи, как проверить интерес, прежде чем нагружать подготовкой. Не длиннее 320 слов.'].join('\n');
}

