(function(){
'use strict';
var STATUS={
  unplayed:{label:'Non giocato',tone:'mute'},
  playing:{label:'In corso',tone:'info'},
  played:{label:'Giocato',tone:'ok'},
  dropped:{label:'Abbandonato',tone:'bad'},
  skipped:{label:'Skipped',tone:'warn'},
  unavailable:{label:'Non disponibile',tone:'mute'}
};
var ST_KEYS=Object.keys(STATUS);
var EMBEDDED=!!(window.claude&&window.claude.use);
var PLATFORMS=['Steam','Epic Games','GOG','Ubisoft Connect','EA App','Battle.net','Xbox','PlayStation','Nintendo Switch','itch.io'];
var MY_GENRES=["Action role-playing","Action-adventure","Adventure","Beat 'em up","Business Simulation","Card video game","Construction and management simulation","Digital tabletop game","Exploration","Fighting","First-person shooter","Grand strategy wargame","Graphic adventure","Hack and Slash","Idler","Interactive story","Life simulation","Metroidvania","Platform","Psychological horror","Puzzle","Puzzle-platform","Racing","Real-time strategy","Roguelike","RPG","Shoot 'em up","Sim Racing","Simulation","Sports","Stealth","Survival","Survival horror","Tactical role-playing","Tactical shooter","Third-person shooter","Tower defense","Turn-based strategy"];
var CSV_COLS=['Nome','Piattaforma','Giocato','Val.','Data acquisto','Costo','Bundle','Anno','Genere','Note','Iniziato','Finito','Giorni'];

var $=function(s,r){return (r||document).querySelector(s)};
var $$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
var fmtMoneyI=new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'});
function money(n){return n==null||isNaN(n)?'':fmtMoneyI.format(n)}
function fmtDate(iso){return iso?String(iso).split('-').reverse().join('/'):''}
function uid(){return 'g_'+Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function daysBetween(a,b){if(!a||!b)return null;var x=a.split('-').map(Number),y=b.split('-').map(Number);var d=Math.round((Date.UTC(y[0],y[1]-1,y[2])-Date.UTC(x[0],x[1]-1,x[2]))/864e5);return d>=0?d:null}
function daysOf(g){return g.days!=null&&g.days!==''?Number(g.days):daysBetween(g.started,g.finished)}
function stars(n){if(!n)return '';return '<span class="stars" title="'+n+' su 10">★ '+n+'<small>/10</small></span>'}
function toast(msg){var t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toast._t);toast._t=setTimeout(function(){t.hidden=true},3400)}
function getKey(){try{return localStorage.getItem('gl_rawg_key')||''}catch(e){return ''}}
function setKey(k){
  try{localStorage.setItem('gl_rawg_key',k)}catch(e){}
  if(mode==='cloud')pushKey(k);
}
function pushKey(k){
  return sb.from(T_PREFS).upsert({user_id:session.user.id,rawg_key:k},{onConflict:'user_id'})
    .then(function(r){if(r.error)toast('Chiave RAWG non salvata nel database: '+errMsg(r.error))});
}

/* ---------- Dati di esempio ---------- */
function sampleGames(){
  var S=[
   ['The Witcher 3: Wild Hunt','GOG','played',5,'2019-03-14',9.99,'',2015,['Action role-playing'],'Complete Edition, DLC incluse','2019-03-20','2019-07-02'],
   ['Hades','Epic Games','played',5,'2020-12-17',24.5,'',2020,['Roguelike'],'','2021-01-02','2021-02-11'],
   ['Cyberpunk 2077','Steam','played',4,'2021-06-20',29.99,'',2020,['Action role-playing'],'Con DLC Phantom Liberty','2021-07-01','2021-09-10'],
   ['Civilization VI','Steam','playing',4,'2022-02-11',4,'Humble Strategy Bundle',2016,['Turn-based strategy'],'Gathering Storm','2022-02-14',''],
   ['Control','Epic Games','unplayed',null,'2021-05-27',0,'',2019,['Action-adventure'],'Gratis nel weekly',' ',''],
   ['Assassin\'s Creed Odyssey','Ubisoft Connect','dropped',2,'2019-11-29',14.99,'',2018,['Action role-playing'],'Gold Edition','2019-12-03','2019-12-30'],
   ['Stardew Valley','Steam','played',5,'2018-01-08',11.99,'',2016,['Life simulation'],'','2018-01-09','2018-03-01'],
   ['Outer Wilds','Steam','played',5,'2020-04-02',17.49,'',2019,['Exploration'],'Echoes of the Eye incluso','2020-04-05','2020-04-22'],
   ['Mafia: Definitive Edition','Steam','unplayed',null,'2023-03-03',3.5,'Humble Choice Marzo',2020,['Action-adventure'],'','',''],
   ['Deus Ex: Mankind Divided','GOG','skipped',null,'2020-11-27',3.49,'',2016,['Action role-playing'],'','',''],
   ['Anno 1800','Ubisoft Connect','playing',4,'2022-09-16',19.99,'',2019,['Construction and management simulation'],'Deluxe Edition','2022-09-20',''],
   ['Hollow Knight','Steam','played',5,'2019-08-15',7.49,'',2017,['Metroidvania'],'','2019-08-16','2019-09-20'],
   ['Subnautica','Epic Games','played',4,'2021-03-25',0,'',2018,['Survival'],'','2021-03-26','2021-05-02'],
   ['Alan Wake','Steam','unavailable',null,'2013-02-05',9.99,'',2012,['Psychological horror'],'Rimosso dallo store','','']
  ];
  return S.map(function(r){return {id:uid(),name:r[0],platform:r[1],status:r[2],rating:r[3]?r[3]*2:null,bought:r[4]||'',cost:r[5],bundle:r[6],year:r[7],genres:r[8],notes:r[9],started:(r[10]||'').trim(),finished:r[11]||'',days:null,cover:'',example:true}});
}

/* ---------- Archivio: Supabase (account) oppure memoria del browser ---------- */
/* SUPABASE_URL e SUPABASE_KEY arrivano da supabase-config.js */
var T_GAMES='giochi',T_PREFS='preferenze';

var games=[],mode='local',loaded=false,storeErr='';
var sb=null,session=null;
function clean(g){var o=JSON.parse(JSON.stringify(g));delete o.id;return o}
function errMsg(e){return (e&&(e.message||e.code))||'errore'}
function persistLocal(){try{localStorage.setItem('gl_games',JSON.stringify(games));return true}catch(e){toast('Memoria del browser piena: esporta i dati o togli le copertine.');return false}}
function rowOf(g){return {user_id:session.user.id,id:g.id,data:clean(g)}}
function fromRow(r){var o=r.data||{};o.id=r.id;return o}
function upsertLocalList(g){var i=games.findIndex(function(x){return x.id===g.id});if(i>=0)games[i]=g;else games.push(g)}

async function saveGame(g){
  if(mode==='cloud'){
    try{
      var r=await sb.from(T_GAMES).upsert(rowOf(g),{onConflict:'user_id,id'});
      if(r.error)throw r.error;
      upsertLocalList(g);renderAll();
    }catch(e){toast('Salvataggio non riuscito: '+errMsg(e));throw e}
  }else{
    upsertLocalList(g);persistLocal();renderAll();
  }
}
async function saveMany(list){
  if(!list.length)return;
  if(mode==='cloud'){
    for(var i=0;i<list.length;i+=100){
      var r=await sb.from(T_GAMES).upsert(list.slice(i,i+100).map(rowOf),{onConflict:'user_id,id'});
      if(r.error)throw r.error;
    }
  }
  list.forEach(upsertLocalList);
  if(mode!=='cloud')persistLocal();
  renderAll();
}
async function removeGame(id){
  if(mode==='cloud'){
    var r=await sb.from(T_GAMES).delete().eq('id',id);
    if(r.error){toast('Eliminazione non riuscita: '+errMsg(r.error));throw r.error}
  }
  games=games.filter(function(x){return x.id!==id});
  if(mode!=='cloud')persistLocal();
  renderAll();
}
async function removeMany(ids){
  if(!ids.length)return;
  if(mode==='cloud'){
    for(var i=0;i<ids.length;i+=100){
      var r=await sb.from(T_GAMES).delete().in('id',ids.slice(i,i+100));
      if(r.error){toast('Eliminazione non riuscita: '+errMsg(r.error));throw r.error}
    }
  }
  var set={};ids.forEach(function(x){set[x]=1});
  games=games.filter(function(x){return !set[x.id]});
  if(mode!=='cloud')persistLocal();
  renderAll();
}
async function saveMany(list,onProg){
  if(mode==='cloud'){
    for(var i=0;i<list.length;i+=50){
      var chunk=list.slice(i,i+50);
      var r=await sb.from(T_GAMES).upsert(chunk.map(rowOf),{onConflict:'user_id,id'});
      if(r.error){toast('Importazione non riuscita: '+errMsg(r.error));throw r.error}
      chunk.forEach(upsertLocalList);
      if(onProg)onProg(Math.min(i+50,list.length),list.length);
    }
    renderAll();
  }else{
    for(var j=0;j<list.length;j++){games.push(list[j]);if(onProg)onProg(j+1,list.length)}
    persistLocal();renderAll();
  }
}
async function resetAll(onProg){
  var n=games.length;
  if(mode==='cloud'){
    var r=await sb.from(T_GAMES).delete().eq('user_id',session.user.id);
    if(r.error){toast('Reset non riuscito: '+errMsg(r.error));throw r.error}
    games=[];if(onProg)onProg(n,n);
  }else{games=[];persistLocal()}
  try{localStorage.removeItem('gl_rawg_key');localStorage.removeItem('gl_layout');localStorage.removeItem('gl_prefs');if(mode!=='cloud')localStorage.removeItem('gl_games')}catch(e){}
  state.wq='';state.wgenre=[];state.wsort='added';state.wdir='asc';state.layout='table';state.q='';state.platform=[];state.status=[];state.genre=[];state.sort='bought';state.dir='desc';prefLast=JSON.stringify(prefsObj());
  if(prefDoc){clearTimeout(prefTimer);prefDoc.delete().catch(function(){})}
  renderAll();
}

/* ---------- Account ---------- */
function updateAuthUI(){
  var b=$('#btnAuth');if(!b)return;
  b.textContent=session?'Esci':'Accedi';
  b.title=session&&session.user?session.user.email:'';
}
function openLogin(){
  if(!sb){toast('Supabase non è configurato: imposta SUPABASE_URL e SUPABASE_KEY in supabase-config.js.');return}
  openModal('<h2>Accedi</h2>'+
   '<form id="loginForm" autocomplete="on">'+
   '<label class="f"><span>Email</span><input id="lEmail" type="email" name="email" autocomplete="username" required></label>'+
   '<label class="f"><span>Password</span><input id="lPass" type="password" name="password" autocomplete="current-password" required></label>'+
   '<p class="note" id="lErr" style="color:var(--bad)" role="alert"></p>'+
   '<div class="foot"><div class="grp"></div><div class="grp"><button class="btn" type="button" id="lCancel">Chiudi</button><button class="btn primary" type="submit" id="lGo">Accedi</button></div></div>'+
   '</form>',
   function(){
     $('#lCancel').onclick=closeModal;
     $('#lEmail').focus();
     $('#loginForm').onsubmit=async function(ev){
       ev.preventDefault();
       var go=$('#lGo');go.disabled=true;$('#lErr').textContent='';
       var r=await sb.auth.signInWithPassword({email:$('#lEmail').value.trim(),password:$('#lPass').value});
       if(r.error){go.disabled=false;$('#lErr').textContent=r.error.message==='Invalid login credentials'?'Email o password non corrette.':r.error.message;return}
       closeModal();toast('Accesso effettuato');
     };
   });
}
$('#btnAuth').onclick=async function(){
  if(session){await sb.auth.signOut();toast('Disconnesso')}
  else openLogin();
};

/* ---------- Avvio archivio ---------- */
function makePrefDoc(){
  var uid=session.user.id;
  return {
    set:async function(o){var r=await sb.from(T_PREFS).upsert({user_id:uid,data:o},{onConflict:'user_id'});if(r.error)throw r.error},
    delete:async function(){var r=await sb.from(T_PREFS).delete().eq('user_id',uid);if(r.error)throw r.error}
  };
}
async function startStore(){
  loaded=false;storeErr='';
  if(sb&&session){
    mode='cloud';prefDoc=makePrefDoc();
    $('#storeNote').textContent='Caricamento…';
    try{
      var rows=[],from=0,step=1000;
      while(true){
        var r=await sb.from(T_GAMES).select('id,data').order('id').range(from,from+step-1);
        if(r.error)throw r.error;
        rows=rows.concat(r.data);
        if(r.data.length<step)break;
        from+=step;
      }
      games=rows.map(fromRow);
    }catch(e){games=[];storeErr='Accesso ai dati non disponibile ('+errMsg(e)+')'}
    loaded=true;
    sb.from(T_PREFS).select('data,rawg_key').maybeSingle().then(function(r){
      if(r.error)return;
      var row=r.data;
      if(row&&row.rawg_key){try{localStorage.setItem('gl_rawg_key',row.rawg_key)}catch(e){}}
      else if(getKey())pushKey(getKey());
      if(prefTouched||!row||!row.data||!Object.keys(row.data).length)return;
      applyPrefs(row.data);prefLast=JSON.stringify(prefsObj());
      try{localStorage.setItem('gl_prefs',prefLast)}catch(e){}
      renderAll();
    });
  }else{
    mode='local';prefDoc=null;
    try{games=JSON.parse(localStorage.getItem('gl_games')||'[]')}catch(e){games=[]}
    loaded=true;
  }
  updateAuthUI();renderAll();
  if(mode==='cloud'&&session)setTimeout(steamAutoCheck,1200);
  if(sb&&!session&&!$('#ov'))openLogin();
}
async function initStore(){
  try{
    if(window.supabase&&SUPABASE_URL.indexOf('TUO-PROGETTO')<0){
      sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
      var s=await sb.auth.getSession();
      session=s.data&&s.data.session||null;
      sb.auth.onAuthStateChange(function(ev,sess){
        var was=!!session;session=sess||null;
        if(ev==='SIGNED_OUT'){try{localStorage.removeItem('gl_rawg_key')}catch(e){}}
        if((ev==='SIGNED_IN'&&!was)||ev==='SIGNED_OUT')setTimeout(startStore,0);
      });
    }
  }catch(e){sb=null;session=null}
  await startStore();
}

/* ---------- Filtri e ordinamento ---------- */
function viewFromHash(){return location.hash==='#statistiche'?'stats':location.hash==='#wishlist'?'wish':'lib'}
var state={view:viewFromHash(),q:'',platform:[],status:[],genre:[],sort:'bought',dir:'desc',wq:'',wgenre:[],wsort:'added',wdir:'asc'};
var SORTS=[['bought:desc','Acquisto: più recenti'],['bought:asc','Acquisto: più vecchi'],['name:asc','Nome A–Z'],['name:desc','Nome Z–A'],['rating:desc','Voto più alto'],['meta:desc','Metacritic più alto'],['cost:desc','Costo più alto'],['cost:asc','Costo più basso'],['year:desc','Uscita: più recenti'],['days:desc','Più giorni di gioco'],['finished:desc','Finiti di recente']];
state.layout='table';
/* ---------- Filtri e vista memorizzati ---------- */
var PREF_KEYS=['layout','q','platform','status','genre','sort','dir','wq','wgenre','wsort','wdir'];
var prefDoc=null,prefTimer=null,prefBusy=false,prefDirty=false,prefTouched=false,prefLast='';
function prefsObj(){var o={};PREF_KEYS.forEach(function(k){o[k]=state[k]});return o}
function applyPrefs(o){
  if(!o||typeof o!=='object')return;
  if(o.layout==='cards'||o.layout==='table')state.layout=o.layout;
  if(typeof o.q==='string')state.q=o.q;
  if(typeof o.wq==='string')state.wq=o.wq;
  if(typeof o.wsort==='string'&&(o.wsort==='added'||WCOLS.some(function(c){return c[0]===o.wsort})))state.wsort=o.wsort;
  if(o.wdir==='asc'||o.wdir==='desc')state.wdir=o.wdir;
  ['platform','status','genre','wgenre'].forEach(function(k){if(Array.isArray(o[k]))state[k]=o[k].filter(function(v){return typeof v==='string'})});
  if(typeof o.sort==='string'&&COLS.some(function(c){return c[0]===o.sort}))state.sort=o.sort;
  if(o.dir==='asc'||o.dir==='desc')state.dir=o.dir;
}
function loadLocalPrefs(){
  try{
    var raw=localStorage.getItem('gl_prefs');
    if(raw)applyPrefs(JSON.parse(raw));
    else if(localStorage.getItem('gl_layout')==='cards')state.layout='cards';
  }catch(e){}
  prefLast=JSON.stringify(prefsObj());
}
function savePrefs(){
  prefTouched=true;
  var json=JSON.stringify(prefsObj());
  if(json===prefLast)return;
  prefLast=json;
  try{localStorage.setItem('gl_prefs',json)}catch(e){}
  if(!prefDoc)return;
  clearTimeout(prefTimer);
  prefTimer=setTimeout(flushPrefs,600);
}
async function flushPrefs(){
  if(prefBusy){prefDirty=true;return}
  prefBusy=true;
  try{await prefDoc.set(prefsObj())}catch(e){}
  prefBusy=false;
  if(prefDirty){prefDirty=false;flushPrefs()}
}
function sortVal(g,k){
  switch(k){
    case 'name':case 'platform':return (g[k]||'').toLowerCase();
    case 'status':return ST_KEYS.indexOf(g.status);
    case 'rating':return g.rating||null;
    case 'meta':return (g.rawg&&g.rawg.metacritic)||null;
    case 'cost':return g.cost;
    case 'year':return g.year||null;
    case 'days':return daysOf(g);
    case 'genre':return ((g.genres||[])[0]||'').toLowerCase();
    default:return g[k]||null;
  }
}
function owned(){return games.filter(function(g){return !g.wishlist})}
function wished(){return games.filter(function(g){return g.wishlist})}
function filtered(){
  var q=state.q.trim().toLowerCase();
  var list=owned().filter(function(g){
    if(state.platform.length&&state.platform.indexOf(g.platform)<0)return false;
    if(state.status.length&&state.status.indexOf(g.status)<0)return false;
    if(state.genre.length&&!(g.genres||[]).some(function(x){return state.genre.indexOf(x)>=0}))return false;
    if(q){var hay=[g.name,g.platform,g.notes,g.bundle,(g.genres||[]).join(' ')].join(' ').toLowerCase();if(hay.indexOf(q)<0)return false}
    return true;
  });
  var k=state.sort,m=state.dir==='asc'?1:-1;
  list.sort(function(a,b){
    var x=sortVal(a,k),y=sortVal(b,k);
    var xn=x==null||x==='',yn=y==null||y==='';
    if(xn||yn)return xn===yn?0:(xn?1:-1);
    if(typeof x==='string')return m*x.localeCompare(y,'it');
    return m*(x-y);
  });
  return list;
}
function uniq(f,list){var s={};(list||games).forEach(function(g){f(g).forEach(function(v){if(v)s[v]=1})});return Object.keys(s).sort(function(a,b){return a.localeCompare(b,'it')})}

/* ---------- Render ---------- */
var COLS=[['name','Nome'],['platform','Platform'],['status','Stato'],['rating','Voto','num'],['meta','Metacritic','num'],['bought','Acquisto','num'],['cost','Costo','num'],['bundle','Bundle'],['year','Anno','num'],['genre','Genere'],['notes','Note'],['started','Iniziato','num'],['finished','Finito','num'],['days','Giorni','num']];
function coverHTML(g){
  if(g.cover)return '<img class="cv" src="'+esc(g.cover)+'" alt="" loading="lazy">';
  return '<div class="cv ph" aria-hidden="true">'+esc((g.name||'?').trim().charAt(0).toUpperCase())+'</div>';
}
function rowHTML(g){
  var st=STATUS[g.status]||STATUS.unplayed,d=daysOf(g);
  var bl=g.bundle?(String(g.bundle).toLowerCase()==='sì'||String(g.bundle).toLowerCase()==='si'?'Bundle':g.bundle):'';
  return '<tr data-id="'+esc(g.id)+'" tabindex="0">'+
   '<td><div class="nm">'+coverHTML(g)+'<div><div class="t">'+esc(g.name)+'</div>'+(g.example?'<span class="ex">esempio</span>':'')+'</div></div></td>'+
   '<td>'+esc(g.platform)+'</td>'+
   '<td><span class="pill tone-'+st.tone+'">'+st.label+'</span></td>'+
   '<td class="num">'+stars(g.rating)+'</td>'+
   '<td class="num">'+mcHTML(g.rawg)+'</td>'+
   '<td class="num">'+fmtDate(g.bought)+'</td>'+
   '<td class="num">'+costCell(g)+'</td>'+
   '<td>'+(bl?'<span class="pill tone-info" title="'+esc(g.bundle)+'">'+esc(bl)+'</span>':'')+'</td>'+
   '<td class="num">'+(g.year||'')+'</td>'+
   '<td>'+(g.genres||[]).map(function(x){return '<span class="tag">'+esc(x)+'</span>'}).join('')+'</td>'+
   '<td class="wrap">'+esc(g.notes)+'</td>'+
   '<td class="num">'+fmtDate(g.started)+'</td>'+
   '<td class="num">'+fmtDate(g.finished)+'</td>'+
   '<td class="num">'+(d==null?'':d)+'</td></tr>';
}
function syncControls(){
  $('#vTable').setAttribute('aria-pressed',state.layout==='table');
  $('#vCards').setAttribute('aria-pressed',state.layout==='cards');
  var v=state.sort+':'+state.dir;
  $('#fSort').value=SORTS.some(function(x){return x[0]===v})?v:'';
}
function cardHTML(g){
  var st=STATUS[g.status]||STATUS.unplayed,d=daysOf(g);
  var bl=g.bundle?(String(g.bundle).toLowerCase()==='sì'||String(g.bundle).toLowerCase()==='si'?'Bundle':g.bundle):'';
  var cv=g.cover?'<img class="cc" src="'+esc(g.cover)+'" alt="" loading="lazy">':'<div class="cc ph" aria-hidden="true">'+esc((g.name||'?').trim().charAt(0).toUpperCase())+'</div>';
  var money2=[costCell(g),g.bought?fmtDate(g.bought):''].filter(Boolean).join(' · ');
  return '<article class="gc" data-id="'+esc(g.id)+'" tabindex="0"><div class="ccw">'+cv+'<span class="pill tone-'+st.tone+'">'+st.label+'</span>'+(g.rating?'<span class="rbadge">★ '+g.rating+'<small>/10</small></span>':'')+mcChip(g.rawg)+'</div>'+
   '<div class="gb"><h3>'+esc(g.name)+'</h3>'+(g.example?'<span class="ex">esempio</span>':'')+
   '<div class="meta">'+esc([g.platform,g.year].filter(Boolean).join(' · '))+'</div>'+
   ((g.genres||[]).length?'<div>'+(g.genres||[]).map(function(x){return '<span class="tag">'+esc(x)+'</span>'}).join('')+'</div>':'')+
   (money2?'<div class="meta">'+money2+'</div>':'')+
   (d?'<div class="meta">'+d+' giorni di gioco</div>':'')+
   (g.notes?'<p class="gn gn2">'+esc(g.notes)+'</p>':'')+'</div></article>';
}
var BM={};
function bundleKey(g){var b=(g.bundle||'').trim().toLowerCase();return (!b||b==='sì'||b==='si')?null:b}
function bundleMap(){
  var m={};
  games.forEach(function(g){
    var k=bundleKey(g);if(!k)return;
    var e=m[k]||(m[k]={name:g.bundle.trim(),count:0,price:null,date:''});
    e.count++;
    if(g.cost!=null&&(e.price==null||g.cost>e.price))e.price=g.cost;
    if(g.bought&&(!e.date||g.bought<e.date))e.date=g.bought;
  });
  Object.keys(m).forEach(function(k){m[k].share=m[k].price!=null?m[k].price/m[k].count:null});
  return m;
}
function effCost(g){
  var k=bundleKey(g),b=k&&BM[k];
  if(b&&b.count>1&&b.price!=null)return {price:b.price,share:b.share,shared:true,bundle:b};
  return {price:g.cost,share:g.cost,shared:false};
}
function hasShared(){return Object.keys(BM).some(function(k){return BM[k].count>1&&BM[k].price!=null})}
function costCell(g){
  var e=effCost(g);
  if(e.price==null)return '';
  if(!e.shared)return money(e.price);
  return '<span class="shared" title="Prezzo condiviso del bundle “'+esc(e.bundle.name)+'” ('+e.bundle.count+' giochi). Nel totale conta una sola volta; quota a gioco ≈ '+esc(money(e.share))+'">'+esc(money(e.price))+'</span>';
}
function totals(list){
  var seenB={},n=list.length,spent=0,paid=0,rs=0,rn=0,played=0,avail=0,days=0,backlog=0,backVal=0;
  list.forEach(function(g){
    var ec=effCost(g);
    if(ec.share!=null)paid++;
    if(ec.shared){var bk=bundleKey(g);if(!seenB[bk]){seenB[bk]=1;spent+=ec.price}}
    else if(g.cost!=null)spent+=g.cost;
    if(g.rating){rs+=g.rating;rn++}
    if(g.status!=='unavailable')avail++;
    if(g.status==='played')played++;
    var d=daysOf(g);if(d)days+=d;
    if(g.status==='unplayed'){backlog++;backVal+=effCost(g).share||0}
  });
  return {n:n,spent:spent,avg:paid?spent/paid:0,rating:rn?rs/rn:0,rated:rn,played:played,pct:avail?played/avail:0,days:days,backlog:backlog,backVal:backVal};
}
function renderAll(){
  BM=bundleMap();
  var note=storeErr||(mode==='cloud'?'Salvato nel tuo account ('+(session&&session.user&&session.user.email||'')+')':'Salvato solo in questo browser'+(sb?' (accedi per salvare nel tuo account)':''));
  if(loaded)$('#storeNote').textContent=note;
  $('#tabLib').setAttribute('aria-selected',state.view==='lib');
  $('#tabWish').setAttribute('aria-selected',state.view==='wish');
  $('#tabStats').setAttribute('aria-selected',state.view==='stats');
  if(state.view==='lib')renderLib();else if(state.view==='wish')renderWish();else renderStats();
}
function ensureLibShell(){
  if($('#libShell'))return;
  $('#main').innerHTML=
   '<div id="libShell">'+
   '<div id="exBanner"></div>'+
   '<div class="kpis" id="kpis"></div>'+
   '<div class="toolbar">'+
    '<input type="search" id="fQ" placeholder="Cerca per nome, nota, genere…" aria-label="Cerca">'+
    '<div class="ms" id="msPlat" data-k="platform"><button type="button" class="ms-btn" aria-haspopup="true" aria-expanded="false" aria-label="Filtra per piattaforma"></button><div class="ms-panel" hidden></div></div>'+
    '<div class="ms" id="msStat" data-k="status"><button type="button" class="ms-btn" aria-haspopup="true" aria-expanded="false" aria-label="Filtra per stato"></button><div class="ms-panel" hidden></div></div>'+
    '<div class="ms" id="msGen" data-k="genre"><button type="button" class="ms-btn" aria-haspopup="true" aria-expanded="false" aria-label="Filtra per genere"></button><div class="ms-panel" hidden></div></div>'+
    '<select id="fSort" aria-label="Ordinamento"></select>'+
    '<div class="seg" role="group" aria-label="Vista"><button class="btn" type="button" id="vTable">Tabella</button><button class="btn" type="button" id="vCards">Card</button></div>'+
   '</div>'+
   '<p class="count" id="count"></p>'+
   '<div id="tableArea"></div></div>';
  $('#fQ').addEventListener('input',function(e){state.q=e.target.value;savePrefs();renderTable()});
  var tb=$('.toolbar');
  tb.addEventListener('click',function(e){
    var btn=e.target.closest('.ms-btn');
    if(btn){var p=$('.ms-panel',btn.parentNode),was=p.hidden;msCloseAll();if(was){p.hidden=false;btn.setAttribute('aria-expanded','true')}return}
    var clr=e.target.closest('.ms-clear');
    if(clr){var k=clr.closest('.ms').dataset.k;state[k]=[];msRefresh(k);savePrefs();renderTable()}
  });
  tb.addEventListener('change',function(e){
    var cb=e.target.closest('.ms-panel input[type=checkbox]');if(!cb)return;
    var root=cb.closest('.ms'),k=root.dataset.k;
    state[k]=$$('input:checked',root).map(function(i){return i.value});
    msSync(k);savePrefs();renderTable();
  });
  tb.addEventListener('keydown',function(e){
    if(e.key!=='Escape')return;
    var root=e.target.closest('.ms');if(!root||$('.ms-panel',root).hidden)return;
    msCloseAll();$('.ms-btn',root).focus();
  });
  $('#fSort').innerHTML='<option value="">Ordina per…</option>'+SORTS.map(function(x){return '<option value="'+x[0]+'">'+x[1]+'</option>'}).join('');
  $('#fSort').addEventListener('change',function(e){if(!e.target.value)return;var q=e.target.value.split(':');state.sort=q[0];state.dir=q[1];savePrefs();renderTable()});
  function setLayout(l){state.layout=l;savePrefs();renderTable()}
  $('#vTable').addEventListener('click',function(){setLayout('table')});
  $('#vCards').addEventListener('click',function(){setLayout('cards')});
  $('#tableArea').addEventListener('click',function(e){
    var sb=e.target.closest('th button');
    if(sb){var k=sb.dataset.k;if(state.sort===k)state.dir=state.dir==='asc'?'desc':'asc';else{state.sort=k;state.dir=(k==='bought'||k==='rating'||k==='meta'||k==='cost'||k==='finished'||k==='started')?'desc':'asc'}savePrefs();renderTable();return}
    var tr=e.target.closest('[data-id]');if(tr)openDetail(tr.dataset.id);
  });
  $('#tableArea').addEventListener('keydown',function(e){if(e.key==='Enter'){var tr=e.target.closest('[data-id]');if(tr)openDetail(tr.dataset.id)}});
  $('#tableArea').addEventListener('error',function(e){var i=e.target;if(i&&i.tagName==='IMG'){var d=document.createElement('div');d.className=(i.className||'cv')+' ph';d.textContent='?';i.replaceWith(d)}},true);
}
var MS={platform:{id:'msPlat',all:'Tutte le piattaforme',plural:'piattaforme'},status:{id:'msStat',all:'Tutti gli stati',plural:'stati'},genre:{id:'msGen',all:'Tutti i generi',plural:'generi'},wgenre:{id:'msWGen',all:'Tutti i generi',plural:'generi'}};
function msOptions(k){
  if(k==='status')return ST_KEYS.map(function(s){return [s,STATUS[s].label]});
  if(k==='platform')return uniq(function(g){return [g.platform]},owned()).map(function(v){return [v,v]});
  if(k==='wgenre')return uniq(function(g){return g.genres||[]},wished()).map(function(v){return [v,v]});
  return uniq(function(g){return g.genres||[]},owned()).map(function(v){return [v,v]});
}
function msCount(k,v){if(k==='wgenre')return wished().filter(function(g){return (g.genres||[]).indexOf(v)>=0}).length;return owned().filter(function(g){return k==='platform'?g.platform===v:k==='status'?g.status===v:(g.genres||[]).indexOf(v)>=0}).length}
function msSync(k){
  var m=MS[k],root=$('#'+m.id);if(!root)return;
  var sel=state[k],opts=msOptions(k),label;
  if(!sel.length)label=m.all;
  else if(sel.length===1){var o=opts.filter(function(x){return x[0]===sel[0]})[0];label=o?o[1]:sel[0]}
  else label=sel.length+' '+m.plural;
  var btn=$('.ms-btn',root);
  btn.innerHTML='<span class="ms-l">'+esc(label)+'</span><span aria-hidden="true">▾</span>';
  btn.classList.toggle('on',sel.length>0);
  $('.ms-clear',root).hidden=!sel.length;
}
function msRefresh(k){
  var m=MS[k],root=$('#'+m.id);if(!root)return;
  var opts=msOptions(k);
  if(games.length)state[k]=state[k].filter(function(v){return opts.some(function(o){return o[0]===v})});
  var sel=state[k];
  $('.ms-panel',root).innerHTML='<button type="button" class="ms-clear">Azzera selezione</button>'+
    (opts.map(function(o){return '<label class="ms-o"><input type="checkbox" value="'+esc(o[0])+'"'+(sel.indexOf(o[0])>=0?' checked':'')+'><span class="ms-t">'+esc(o[1])+'</span><em>'+msCount(k,o[0])+'</em></label>'}).join('')||'<div class="ms-empty">Nessuna voce</div>');
  msSync(k);
}
function msCloseAll(){
  $$('.ms-panel').forEach(function(p){p.hidden=true});
  $$('.ms-btn').forEach(function(b){b.setAttribute('aria-expanded','false')});
}
document.addEventListener('mousedown',function(e){if(!e.target.closest('.ms'))msCloseAll()});
function fillSelect(id,first,opts,cur){
  var el=$('#'+id);
  el.innerHTML='<option value="">'+first+'</option>'+opts.map(function(o){var v=Array.isArray(o)?o[0]:o,l=Array.isArray(o)?o[1]:o;return '<option value="'+esc(v)+'">'+esc(l)+'</option>'}).join('');
  el.value=opts.some(function(o){return (Array.isArray(o)?o[0]:o)===cur})?cur:'';
}
function renderLib(){
  ensureLibShell();
  $('#fQ').value=state.q;
  if(!loaded){$('#tableArea').innerHTML='<div class="empty"><p>Caricamento della libreria…</p></div>';return}
  var hasEx=games.some(function(g){return g.example});
  $('#exBanner').innerHTML=hasEx?'<div class="banner"><span>Stai vedendo dati di esempio. Sono segnati come “esempio” e non sono la tua libreria.</span><button class="btn" id="btnClearEx" type="button">Elimina gli esempi</button></div>':'';
  var b=$('#btnClearEx');if(b)b.onclick=async function(){b.disabled=true;await removeMany(games.filter(function(g){return g.example}).map(function(g){return g.id}));toast('Esempi eliminati')};
  var t=totals(owned());
  $('#kpis').innerHTML=
   kpi('Giochi',t.n,'')+kpi('Spesa totale',money(t.spent),t.n?'media '+money(t.avg)+' a gioco':'')+
   kpi('Completati',Math.round(t.pct*100)+'%',t.played+' giocati')+
   kpi('Da giocare',t.backlog,t.backlog?'valgono '+money(t.backVal):'')+
   kpi('Voto medio',t.rated?t.rating.toFixed(1)+' / 10':'–',t.rated+' votati');
  msRefresh('platform');msRefresh('status');msRefresh('genre');
  renderTable();
}
function kpi(l,v,s){return '<div class="kpi"><span>'+esc(l)+'</span><b>'+esc(v)+'</b>'+(s?'<small>'+esc(s)+'</small>':'')+'</div>'}
function renderTable(){
  if(!loaded)return;
  var area=$('#tableArea');
  if(!owned().length){
    area.innerHTML='<div class="empty"><h2>La libreria è vuota</h2><p>Aggiungi il primo gioco, importa il tuo foglio di calcolo (copia e incolla o file CSV) oppure prova l’app con qualche gioco di esempio.</p><div class="actions"><button class="btn primary" id="eAdd" type="button">Aggiungi gioco</button><button class="btn" id="eImp" type="button">Importa dal foglio</button><button class="btn" id="eSam" type="button">Prova con esempi</button></div></div>';
    $('#count').textContent='';
    $('#eAdd').onclick=function(){openForm()};$('#eImp').onclick=openData;
    $('#eSam').onclick=async function(){this.disabled=true;await saveMany(sampleGames())};
    return;
  }
  syncControls();
  var list=filtered();
  $('#count').textContent='Mostrati '+list.length+' di '+owned().length;
  if(!list.length){area.innerHTML='<div class="empty"><p>Nessun gioco corrisponde ai filtri.</p></div>';return}
  if(state.layout==='cards'){area.innerHTML='<div class="cards">'+list.map(cardHTML).join('')+'</div>';return}
  var head=COLS.map(function(c){
    var on=state.sort===c[0],cls=c[2]||'';
    return '<th class="'+cls+'"'+(on?' aria-sort="'+(state.dir==='asc'?'ascending':'descending')+'"':'')+'><button type="button" data-k="'+c[0]+'">'+c[1]+(on?(state.dir==='asc'?' ▲':' ▼'):'')+'</button></th>';
  }).join('');
  area.innerHTML='<div class="tablewrap"><table><thead><tr>'+head+'</tr></thead><tbody>'+list.map(rowHTML).join('')+'</tbody></table></div>';
}

/* ---------- Wishlist ---------- */
var WCOLS=[['name','Nome'],['year','Anno','num'],['genre','Genere'],['rrating','Voto RAWG','num'],['meta','Metacritic','num'],['playtime','Durata','num'],['steam','Steam','num'],['notes','Note']];
var WSORTS=[['added:asc','Ordine di inserimento'],['added:desc','Inseriti di recente prima'],['name:asc','Nome A–Z'],['name:desc','Nome Z–A'],['rrating:desc','Voto RAWG più alto'],['meta:desc','Metacritic più alto'],['playtime:asc','Durata: più breve'],['playtime:desc','Durata: più lunga'],['steam:desc','Sconto più alto'],['year:desc','Uscita: più recenti']];
function wSortVal(g,k){
  var r=g.rawg||{};
  switch(k){
    case 'name':case 'notes':return (g[k]||'').toLowerCase();
    case 'year':return g.year||(r.released?Number(r.released.slice(0,4)):null)||null;
    case 'genre':return ((g.genres||[])[0]||'').toLowerCase();
    case 'rrating':return r.rating||null;
    case 'meta':return r.metacritic||null;
    case 'playtime':return r.playtime||null;
    case 'steam':{var sv=g.steam;return (sv&&sv.found&&!sv.free)?(sv.discount||0):null}
    default:return g.added||0;
  }
}
function wfiltered(){
  var q=state.wq.trim().toLowerCase();
  var list=wished().filter(function(g){
    if(state.wgenre.length&&!(g.genres||[]).some(function(x){return state.wgenre.indexOf(x)>=0}))return false;
    if(q){var r=g.rawg||{};var hay=[g.name,g.notes,(g.genres||[]).join(' '),(r.tags||[]).join(' ')].join(' ').toLowerCase();if(hay.indexOf(q)<0)return false}
    return true;
  });
  var k=state.wsort,m=state.wdir==='asc'?1:-1;
  list.sort(function(a,b){
    var x=wSortVal(a,k),y=wSortVal(b,k);
    var xn=x==null||x==='',yn=y==null||y==='';
    if(xn||yn)return xn===yn?0:(xn?1:-1);
    if(typeof x==='string')return m*x.localeCompare(y,'it');
    return m*(x-y);
  });
  return list;
}
function tagsHTML(list){return (list||[]).map(function(x){return '<span class="tag">'+esc(x)+'</span>'}).join('')}
function mcHTML(r){
  if(!r||!r.metacritic)return '';
  var c=r.metacritic>=75?'ok':r.metacritic>=50?'warn':'bad';
  return '<b style="color:var(--'+c+')">'+r.metacritic+'</b>';
}
function wRowHTML(g){
  var r=g.rawg||{};
  return '<tr data-id="'+esc(g.id)+'" tabindex="0">'+
   '<td><div class="nm">'+coverHTML(g)+'<div><div class="t">'+esc(g.name)+'</div></div></div></td>'+
   '<td class="num">'+esc(g.year||'')+'</td>'+
   '<td>'+tagsHTML(g.genres)+'</td>'+
   '<td class="num">'+(r.rating?stars(Math.round(r.rating*20)/10):'')+'</td>'+
   '<td class="num">'+mcHTML(r)+'</td>'+
   '<td class="num">'+(r.playtime?fmtH(r.playtime)+' h':'')+'</td>'+
   '<td class="num">'+steamCell(g)+'</td>'+
   '<td class="wrap">'+esc(g.notes)+'</td></tr>';
}
function mcChip(r){
  if(!r||!r.metacritic)return '';
  return '<span class="mcchip '+(r.metacritic>=75?'hi':r.metacritic>=50?'mid':'lo')+'" title="Metacritic">'+r.metacritic+'</span>';
}
function wCardHTML(g){
  var r=g.rawg||{};
  var cv=g.cover?'<img class="cc" src="'+esc(g.cover)+'" alt="" loading="lazy">':'<div class="cc ph" aria-hidden="true">'+esc((g.name||'?').trim().charAt(0).toUpperCase())+'</div>';
  var mc=r.metacritic?'<span class="mcchip '+(r.metacritic>=75?'hi':r.metacritic>=50?'mid':'lo')+'" title="Metacritic">'+r.metacritic+'</span>':'';
  return '<article class="gc" data-id="'+esc(g.id)+'" tabindex="0"><div class="ccw">'+cv+(r.rating?'<span class="rbadge">★ '+(Math.round(r.rating*20)/10).toFixed(1)+'<small>/10</small></span>':'')+mc+(steamSale(g)?'<span class="sale salechip" title="In offerta su Steam">-'+steamSale(g).discount+'%</span>':'')+'</div>'+
   '<div class="gb"><h3>'+esc(g.name)+'</h3>'+
   (g.year?'<div class="meta">'+esc(g.year)+'</div>':'')+
   ((g.genres||[]).length?'<div>'+tagsHTML(g.genres)+'</div>':'')+
   (g.notes?'<p class="gn">'+esc(g.notes)+'</p>':'')+'</div></article>';
}
function ensureWishShell(){
  if($('#wishShell'))return;
  $('#main').innerHTML=
   '<div id="wishShell">'+
   '<div class="toolbar">'+
    '<input type="search" id="wQ" placeholder="Cerca per nome, nota, genere, tag…" aria-label="Cerca nella wishlist">'+
    '<div class="ms" id="msWGen" data-k="wgenre"><button type="button" class="ms-btn" aria-haspopup="true" aria-expanded="false" aria-label="Filtra per genere"></button><div class="ms-panel" hidden></div></div>'+
    '<select id="wSort" aria-label="Ordinamento"></select>'+
    '<div class="seg" role="group" aria-label="Vista"><button class="btn" type="button" id="vTable">Tabella</button><button class="btn" type="button" id="vCards">Card</button></div>'+
   '</div>'+
   '<p class="count" id="count"></p>'+
   '<div id="tableArea"></div></div>';
  $('#wQ').addEventListener('input',function(e){state.wq=e.target.value;savePrefs();renderWishTable()});
  var tb=$('#wishShell .toolbar');
  tb.addEventListener('click',function(e){
    var btn=e.target.closest('.ms-btn');
    if(btn){var p=$('.ms-panel',btn.parentNode),was=p.hidden;msCloseAll();if(was){p.hidden=false;btn.setAttribute('aria-expanded','true')}return}
    var clr=e.target.closest('.ms-clear');
    if(clr){state.wgenre=[];msRefresh('wgenre');savePrefs();renderWishTable()}
  });
  tb.addEventListener('change',function(e){
    var cb=e.target.closest('.ms-panel input[type=checkbox]');if(!cb)return;
    var root=cb.closest('.ms');
    state.wgenre=$$('input:checked',root).map(function(i){return i.value});
    msSync('wgenre');savePrefs();renderWishTable();
  });
  tb.addEventListener('keydown',function(e){
    if(e.key!=='Escape')return;
    var root=e.target.closest('.ms');if(!root||$('.ms-panel',root).hidden)return;
    msCloseAll();$('.ms-btn',root).focus();
  });
  $('#wSort').innerHTML='<option value="">Ordina per…</option>'+WSORTS.map(function(x){return '<option value="'+x[0]+'">'+x[1]+'</option>'}).join('');
  $('#wSort').addEventListener('change',function(e){if(!e.target.value)return;var q=e.target.value.split(':');state.wsort=q[0];state.wdir=q[1];savePrefs();renderWishTable()});
  function setLayout(l){state.layout=l;savePrefs();renderWishTable()}
  $('#vTable').addEventListener('click',function(){setLayout('table')});
  $('#vCards').addEventListener('click',function(){setLayout('cards')});
  var area=$('#tableArea');
  area.addEventListener('click',function(e){
    var sbtn=e.target.closest('th button');
    if(sbtn){var k=sbtn.dataset.k;if(state.wsort===k)state.wdir=state.wdir==='asc'?'desc':'asc';else{state.wsort=k;state.wdir=(k==='rrating'||k==='meta'||k==='playtime'||k==='steam')?'desc':'asc'}savePrefs();renderWishTable();return}
    if(e.target.closest('[data-add]')){openForm(null,null,{wishlist:true});return}
    var tr=e.target.closest('[data-id]');if(tr)openDetail(tr.dataset.id);
  });
  area.addEventListener('keydown',function(e){
    if(e.key!=='Enter')return;
    if(e.target.closest('[data-add]')){openForm(null,null,{wishlist:true});return}
    var tr=e.target.closest('[data-id]');if(tr)openDetail(tr.dataset.id);
  });
  area.addEventListener('error',function(e){var i=e.target;if(i&&i.tagName==='IMG'){var d=document.createElement('div');d.className=(i.className||'cv')+' ph';d.textContent='?';i.replaceWith(d)}},true);
}
function renderWish(){
  ensureWishShell();
  $('#wQ').value=state.wq;
  if(!loaded){$('#tableArea').innerHTML='<div class="empty"><p>Caricamento della wishlist…</p></div>';return}
  msRefresh('wgenre');
  renderWishTable();
}
function renderWishTable(){
  if(!loaded||!$('#wishShell'))return;
  var area=$('#tableArea'),all=wished(),list=wfiltered();
  $('#vTable').setAttribute('aria-pressed',state.layout==='table');
  $('#vCards').setAttribute('aria-pressed',state.layout==='cards');
  var v=state.wsort+':'+state.wdir;
  $('#wSort').value=WSORTS.some(function(x){return x[0]===v})?v:'';
  $('#count').textContent=all.length?'Mostrati '+list.length+' di '+all.length:'';
  var msg=!all.length?'<p class="count">La wishlist è vuota: usa la riga qui sotto per aggiungere il primo gioco.</p>':(!list.length?'<p class="count">Nessun gioco corrisponde ai filtri.</p>':'');
  if(state.layout==='cards'){
    area.innerHTML=msg+'<div class="cards">'+list.map(wCardHTML).join('')+'<article class="gc add" data-add="1" tabindex="0" aria-label="Aggiungi alla wishlist"><div class="plus" aria-hidden="true">+</div><div>Aggiungi alla wishlist</div></article></div>';
    return;
  }
  var head=WCOLS.map(function(c){
    var on=state.wsort===c[0],cls=c[2]||'';
    return '<th class="'+cls+'"'+(on?' aria-sort="'+(state.wdir==='asc'?'ascending':'descending')+'"':'')+'><button type="button" data-k="'+c[0]+'">'+c[1]+(on?(state.wdir==='asc'?' ▲':' ▼'):'')+'</button></th>';
  }).join('');
  area.innerHTML=msg+'<div class="tablewrap"><table><thead><tr>'+head+'</tr></thead><tbody>'+list.map(wRowHTML).join('')+'<tr class="addrow" data-add="1" tabindex="0"><td colspan="'+WCOLS.length+'">+ Aggiungi alla wishlist</td></tr></tbody></table></div>';
}
function convertToOwned(g){
  var t=new Date(),iso=t.getFullYear()+'-'+('0'+(t.getMonth()+1)).slice(-2)+'-'+('0'+t.getDate()).slice(-2);
  var c=Object.assign({},g,{wishlist:false,platform:'',status:'unplayed',rating:null,bought:iso,cost:null,bundle:'',started:'',finished:'',days:null});
  openForm(g.id,c,{convert:true});
}

/* ---------- Statistiche ---------- */
function countBy(list,f){var m={};list.forEach(function(g){f(g).forEach(function(k){m[k]=(m[k]||0)+1})});return Object.keys(m).map(function(k){return [k,m[k]]}).sort(function(a,b){return b[1]-a[1]||a[0].localeCompare(b[0],'it')})}
function hbars(items,fmt,colorFn){
  if(!items.length)return '<p class="hint">Nessun dato.</p>';
  var max=Math.max.apply(null,items.map(function(i){return i[1]}))||1;
  return items.map(function(i,ix){
    return '<div class="hb"><span class="l" title="'+esc(i[0])+'">'+esc(i[0])+'</span><span class="tr"><span class="f" style="display:block;width:'+Math.max(2,i[1]/max*100)+'%;background:'+(colorFn?colorFn(i,ix):'var(--c1)')+'"></span></span><span class="v">'+esc(fmt?fmt(i[1]):i[1])+'</span></div>';
  }).join('');
}
function cols(items,fmt,color){
  if(!items.length)return '<p class="hint">Nessun dato.</p>';
  var max=Math.max.apply(null,items.map(function(i){return i[1]}))||1;
  return '<div class="cols">'+items.map(function(i){
    return '<div class="col"><span class="v">'+esc(fmt?fmt(i[1]):i[1])+'</span><span class="bar" style="height:'+Math.max(2,Math.round(i[1]/max*130))+'px;background:'+(color||'var(--c1)')+'"></span><span class="l">'+esc(i[0])+'</span></div>';
  }).join('')+'</div>';
}
function donut(items){
  var total=items.reduce(function(s,i){return s+i[1]},0);
  if(!total)return '<p class="hint">Nessun dato.</p>';
  var cum=0,segs='';
  items.forEach(function(i,ix){var p=i[1]/total*100;segs+='<circle r="15.9155" cx="21" cy="21" fill="none" stroke="var(--c'+(ix%8+1)+')" stroke-width="6" stroke-dasharray="'+p.toFixed(3)+' '+(100-p).toFixed(3)+'" stroke-dashoffset="'+(25-cum).toFixed(3)+'"></circle>';cum+=p});
  var legend=items.map(function(i,ix){return '<div><i style="background:var(--c'+(ix%8+1)+')"></i><span title="'+esc(i[0])+'">'+esc(i[0])+'</span><em>'+i[1]+' · '+Math.round(i[1]/total*100)+'%</em></div>'}).join('');
  return '<div class="donutwrap"><svg class="donut" viewBox="0 0 42 42" role="img" aria-label="Grafico a torta dei generi"><circle r="15.9155" cx="21" cy="21" fill="none" stroke="var(--surface2)" stroke-width="6"></circle>'+segs+'<text x="21" y="22.5" text-anchor="middle" font-size="7">'+total+'</text><text x="21" y="28" text-anchor="middle" font-size="2.6" style="font-weight:500;fill:var(--muted)">assegnazioni</text></svg><div class="legend">'+legend+'</div></div>';
}
function renderStats(){
  var games=owned();
  var m=$('#main');
  if(!loaded){m.innerHTML='<div class="empty"><p>Caricamento…</p></div>';return}
  if(!games.length){m.innerHTML='<div class="empty"><h2>Ancora niente da mostrare</h2><p>I grafici si costruiscono dai giochi che inserisci. Aggiungine qualcuno o importa il tuo foglio.</p><div class="actions"><button class="btn primary" id="sAdd" type="button">Aggiungi gioco</button><button class="btn" id="sImp" type="button">Importa dal foglio</button></div></div>';$('#sAdd').onclick=function(){openForm()};$('#sImp').onclick=openData;return}
  var t=totals(games);
  var genreItems=countBy(games,function(g){return (g.genres&&g.genres.length)?g.genres:['Senza genere']});
  if(genreItems.length>8){var rest=genreItems.slice(7).reduce(function(s,i){return s+i[1]},0);genreItems=genreItems.slice(0,7).concat([['Altri',rest]])}
  var statusItems=ST_KEYS.map(function(k){return [STATUS[k].label,games.filter(function(g){return g.status===k}).length,k]}).filter(function(i){return i[1]>0});
  var ratingItems=[1,2,3,4,5,6,7,8,9,10].map(function(r){return [String(r),games.filter(function(g){return g.rating===r}).length]});
  var platItems=countBy(games,function(g){return [g.platform||'Senza piattaforma']}).slice(0,8);
  var spendMap={},seenB={};games.forEach(function(g){var e=effCost(g),d=g.bought,amt=g.cost;if(e.shared){var k=bundleKey(g);if(seenB[k])return;seenB[k]=1;d=e.bundle.date||g.bought;amt=e.price}if(amt!=null&&d){var y=d.slice(0,4);spendMap[y]=(spendMap[y]||0)+amt}});
  var spendItems=Object.keys(spendMap).sort().map(function(y){return [y,Math.round(spendMap[y]*100)/100]});
  var decMap={};games.forEach(function(g){if(g.year){var d=Math.floor(g.year/5)*5;decMap[d]=(decMap[d]||0)+1}});
  var yearItems=Object.keys(decMap).sort().map(function(d){return [d.slice(2)+'–'+String(Number(d)+4).slice(2),decMap[d]]});
  var gr={};games.forEach(function(g){if(g.rating)(g.genres||[]).forEach(function(x){(gr[x]=gr[x]||[]).push(g.rating)})});
  var grItems=Object.keys(gr).map(function(k){return [k,gr[k].reduce(function(a,b){return a+b},0)/gr[k].length,gr[k].length]}).sort(function(a,b){return b[1]-a[1]||b[2]-a[2]}).slice(0,8).map(function(i){return [i[0]+' ('+i[2]+')',Math.round(i[1]*10)/10]});
  var top=games.filter(function(g){return daysOf(g)}).sort(function(a,b){return daysOf(b)-daysOf(a)}).slice(0,6);
  var bundles=games.filter(function(g){return g.bundle}).length;
  var free=games.filter(function(g){return g.cost===0}).length;
  m.innerHTML=
   '<div class="kpis">'+kpi('Giochi',t.n,'')+kpi('Spesa totale',money(t.spent),'media '+money(t.avg)+' a gioco')+kpi('Completati',Math.round(t.pct*100)+'%',t.played+' su '+games.filter(function(g){return g.status!=='unavailable'}).length+' disponibili')+kpi('Giorni di gioco',t.days,'nei giochi con date')+kpi('In bundle',bundles,Object.keys(BM).filter(function(k){return BM[k].count>1}).length+' bundle · '+free+' gratuiti')+kpi('Voto medio',t.rated?t.rating.toFixed(1)+' / 10':'–',t.rated+' votati')+'</div>'+
   '<div class="charts">'+
   '<section class="card"><h3>Generi</h3><p class="hint">Un gioco con più generi conta una volta per ciascuno.</p>'+donut(genreItems)+'</section>'+
   '<section class="card"><h3>Stato dei giochi</h3><p class="hint">Quanto della libreria è stato giocato.</p>'+hbars(statusItems.map(function(i){return [i[0],i[1]]}),null,function(i,ix){var tone=STATUS[statusItems[ix][2]].tone;return 'var(--'+tone+')'})+'</section>'+
   '<section class="card"><h3>Voti</h3><p class="hint">Quanti giochi per ogni voto, da 1 a 10.</p>'+cols(ratingItems,null,'var(--c7)')+'</section>'+
   '<section class="card"><h3>Piattaforme</h3><p class="hint">Giochi per negozio o launcher.</p>'+hbars(platItems,null,function(i,ix){return 'var(--c'+(ix%8+1)+')'})+'</section>'+
   '<section class="card"><h3>Spesa per anno di acquisto</h3><p class="hint">Somma dei costi in euro.</p>'+cols(spendItems,function(v){return Math.round(v)+'€'},'var(--c3)')+'</section>'+
   '<section class="card"><h3>Anno di uscita</h3><p class="hint">Giochi raggruppati per lustro.</p>'+cols(yearItems,null,'var(--c5)')+'</section>'+
   '<section class="card"><h3>Voto medio per genere</h3><p class="hint">Tra parentesi i giochi votati.</p>'+hbars(grItems,function(v){return v.toFixed(1)},function(){return 'var(--c2)'})+'</section>'+
   '<section class="card"><h3>I più lunghi</h3><p class="hint">Giorni tra inizio e fine.</p>'+(top.length?'<ul class="toplist">'+top.map(function(g){return '<li><span>'+esc(g.name)+'</span><span>'+daysOf(g)+' giorni</span></li>'}).join('')+'</ul>':'<p class="hint">Inserisci le date di inizio e fine per vederli.</p>')+'</section>'+
   '</div>';
}

/* ---------- Pannelli ---------- */
function openModal(html,mount,cls){
  var mo=$('#modal');
  mo.innerHTML='<div class="overlay" id="ov"><div class="panel'+(cls?' '+cls:'')+'" role="dialog" aria-modal="true">'+html+'</div></div>';
  var ov=$('#ov');
  ov.addEventListener('mousedown',function(e){if(e.target===ov)closeModal()});
  if(mount)mount(ov);
}
function closeModal(){$('#modal').innerHTML=''}
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&$('#ov'))closeModal()});

function openForm(id,obj,opts){
  opts=opts||{};
  var g=obj||(id?games.find(function(x){return x.id===id}):null);
  var isNew=!g;
  g=g||{name:'',platform:'',status:'unplayed',rating:null,bought:'',cost:null,bundle:'',year:'',genres:[],notes:'',started:'',finished:'',days:null,cover:''};
  var W=!!g.wishlist||(isNew&&!!opts.wishlist),conv=!!opts.convert;
  var rawgObj=g.rawg||null;
  var steamObj=g.steam||null,steamFor=g.name||'';
  var cover=g.cover||'';
  var rawgId=g.rawgId||'';
  var plats=PLATFORMS.slice();games.forEach(function(x){if(x.platform&&plats.indexOf(x.platform)<0)plats.unshift(x.platform)});
  var usedGenres=uniq(function(x){return x.genres||[]});
  var genrePool=usedGenres.slice(),gSeen={};genrePool.forEach(function(x){gSeen[x.toLowerCase()]=1});
  MY_GENRES.forEach(function(x){if(!gSeen[x.toLowerCase()]){gSeen[x.toLowerCase()]=1;genrePool.push(x)}});
  var bundleNames=Object.keys(BM).map(function(k){return BM[k].name});
  var html='<h2>'+(conv?'Segna come acquistato':W?(isNew?'Nuovo gioco in wishlist':'Modifica gioco in wishlist'):(isNew?'Nuovo gioco':'Modifica gioco'))+'</h2><form id="gf" novalidate><div class="grid">'+
   '<label class="f full"><span>Nome *</span><input id="fName" value="'+esc(g.name)+'" autocomplete="off"><div class="err" id="errName"></div><div class="note" id="dupNote"></div></label>'+
   '<div class="full"><div class="seg"><button class="btn" type="button" id="btnOnline">Cerca dati online</button><span class="note" id="onlineNote">Recupera tutta la scheda: dati RAWG e durata da HowLongToBeat.</span></div><div class="results" id="results"></div></div>'+
   '<label class="f"><span>Piattaforma</span><input id="fPlatform" list="dlPlat" value="'+esc(g.platform)+'"><datalist id="dlPlat">'+plats.map(function(p){return '<option value="'+esc(p)+'">'}).join('')+'</datalist></label>'+
   '<label class="f"><span>Stato</span><select id="fStatus">'+ST_KEYS.map(function(k){return '<option value="'+k+'"'+(g.status===k?' selected':'')+'>'+STATUS[k].label+'</option>'}).join('')+'</select></label>'+
   '<label class="f"><span>Voto</span><select id="fRating"><option value="">Nessun voto</option>'+[1,2,3,4,5,6,7,8,9,10].map(function(r){return '<option value="'+r+'"'+(g.rating===r?' selected':'')+'>'+r+' / 10</option>'}).join('')+'</select></label>'+
   '<label class="f"><span>Anno di uscita</span><input id="fYear" type="number" min="1970" max="2100" value="'+esc(g.year||'')+'"></label>'+
   '<label class="f"><span>Data acquisto</span><input id="fBought" type="date" value="'+esc(g.bought||'')+'"></label>'+
   '<label class="f"><span>Costo (€)</span><input id="fCost" type="number" min="0" step="0.01" value="'+(g.cost==null?'':esc(g.cost))+'"></label>'+
   '<label class="f full"><span>Bundle</span><input id="fBundle" list="dlBundle" value="'+esc(g.bundle||'')+'" placeholder="Nome del bundle, vuoto se acquistato singolarmente"><datalist id="dlBundle">'+bundleNames.map(function(b){return '<option value="'+esc(b)+'">'}).join('')+'</datalist><div class="note" id="bundleNote"></div></label>'+
   '<label class="f full"><span>Generi</span><div class="ac"><input id="fGenres" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="gList" autocomplete="off" placeholder="Scrivi per cercare, Invio per aggiungere" value="'+esc((g.genres||[]).join(', '))+'"><div class="aclist" id="gList" role="listbox" hidden></div></div><div class="note">Separa più generi con la virgola.</div></label>'+
   '<label class="f"><span>Iniziato</span><input id="fStarted" type="date" value="'+esc(g.started||'')+'"></label>'+
   '<label class="f"><span>Finito</span><input id="fFinished" type="date" value="'+esc(g.finished||'')+'"></label>'+
   '<label class="f"><span>Giorni di gioco</span><input id="fDays" type="number" min="0" value="'+(g.days==null?'':esc(g.days))+'"><div class="note" id="daysNote"></div></label>'+
   '<div></div>'+
   '<label class="f full"><span>Note</span><textarea id="fNotes" placeholder="Edizione (es. Enhanced), DLC posseduti…">'+esc(g.notes||'')+'</textarea></label>'+
   '<div class="full"><span style="display:block;font-size:11px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);font-weight:600;margin-bottom:6px">Copertina</span><div class="cover-row"><div id="cvPrev"></div><div class="ctl"><input id="fCoverUrl" type="url" placeholder="Indirizzo immagine (https://…)" value="'+(cover&&cover.indexOf('data:')!==0?esc(cover):'')+'"><input id="fCoverFile" type="file" accept="image/*"><div class="note">Un’immagine caricata viene ridotta e salvata con il gioco.</div></div></div></div>'+
   '</div><div class="foot"><div class="grp">'+(isNew||conv?'':'<button class="btn danger" type="button" id="btnDel">Elimina</button>')+'</div><div class="grp"><button class="btn" type="button" id="btnCancel">Annulla</button><button class="btn primary" type="submit" id="btnSave">'+(conv?'Sposta in Collezione':'Salva')+'</button></div></div></form>';
  openModal(html,function(){
    if(W){
      ['fPlatform','fStatus','fRating','fBought','fCost','fBundle','fStarted','fFinished','fDays'].forEach(function(i){var el=$('#'+i),lab=el&&el.closest('label.f');if(lab)lab.remove()});
      $$('#gf .grid > div:empty').forEach(function(d){d.remove()});
      $('#onlineNote').textContent='Recupera tutta la scheda: dati RAWG, durata da HowLongToBeat e prezzo da Steam.';
    }
    function prev(){$('#cvPrev').innerHTML=cover?'<img class="cv" src="'+esc(cover)+'" alt="">':'<div class="cv ph" aria-hidden="true">'+esc((($('#fName').value||'?').trim().charAt(0)||'?').toUpperCase())+'</div>'}
    function dayNote(){var a=daysBetween($('#fStarted').value,$('#fFinished').value);$('#daysNote').textContent=a!=null?'Calcolati dalle date: '+a:'Vuoto = calcolo automatico dalle date.'}
    function bundleHint(){
      var name=$('#fBundle').value.trim(),k=name.toLowerCase(),el=$('#bundleNote');
      if(!name||k==='sì'||k==='si'){el.textContent='';return}
      var others=games.filter(function(x){return x.id!==g.id&&bundleKey(x)===k});
      if(!others.length){el.textContent='Se altri giochi hanno lo stesso nome di bundle, il prezzo viene condiviso e contato una sola volta.';return}
      var priced=others.filter(function(x){return x.cost!=null}).map(function(x){return x.cost});
      var mx=priced.length?Math.max.apply(null,priced):null;
      el.textContent='Bundle condiviso con '+(others.length===1?'un altro gioco':others.length+' altri giochi')+'.'+(mx!=null?' Il prezzo del bundle ('+money(mx)+') è già inserito: lascia vuoto il costo qui.':' Inserisci il prezzo del bundle su un solo gioco.');
    }
    prev();if(!W){dayNote();bundleHint();$('#fBundle').addEventListener('input',bundleHint)}
    $('#fName').focus();
    function checkDup(){
      var n=$('#fName').value.trim().toLowerCase(),msg='';
      if(n){
        var same=function(x){return x.id!==g.id&&String(x.name||'').toLowerCase()===n};
        var p=W?'':$('#fPlatform').value.trim().toLowerCase();
        if(W){
          if(owned().some(same))msg='Questo gioco è già nella tua Collezione.';
          else if(wished().some(same))msg='Questo gioco è già nella tua Wishlist.';
        }else{
          if(owned().some(function(x){return same(x)&&(x.platform||'').toLowerCase()===p}))msg='Hai già questo gioco su questa piattaforma.';
          else if(wished().some(same))msg='Questo gioco è già nella tua Wishlist. Puoi salvarlo comunque.';
        }
      }
      $('#dupNote').textContent=msg;
    }
    $('#fName').addEventListener('input',function(){checkDup();if(!cover)prev()});
    if(!W)$('#fPlatform').addEventListener('input',checkDup);
    function autoStatus(){
      var s=$('#fStatus');
      if(s.value==='unplayed'||s.value==='playing'){if($('#fFinished').value)s.value='played';else if($('#fStarted').value)s.value='playing'}
      dayNote();
    }
    if(!W){$('#fStarted').addEventListener('change',autoStatus);$('#fFinished').addEventListener('change',autoStatus)}
    (function(){
      var inp=$('#fGenres'),list=$('#gList'),act=-1,items=[];
      function norm(s){return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')}
      function parts(){var v=inp.value,i=v.lastIndexOf(',');return {head:v.slice(0,i+1),tok:v.slice(i+1).trim()}}
      function haveList(head){return head.split(',').map(function(s){return norm(s.trim())}).filter(Boolean)}
      function compute(all){
        var p=parts(),q=norm(p.tok),have=haveList(p.head);
        if(!q&&!all)return [];
        var pre=[],inc=[];
        genrePool.forEach(function(x){var n=norm(x);if(have.indexOf(n)>=0)return;if(!q||n.indexOf(q)===0)pre.push(x);else if(n.indexOf(q)>0)inc.push(x)});
        return pre.concat(inc).slice(0,8);
      }
      function close(){list.hidden=true;list.innerHTML='';items=[];act=-1;inp.setAttribute('aria-expanded','false');inp.removeAttribute('aria-activedescendant')}
      function mark(i){
        act=i;
        $$('.aco',list).forEach(function(el,k){el.setAttribute('aria-selected',k===i?'true':'false');el.classList.toggle('on',k===i)});
        if(i>=0){var el=$('#gOpt'+i);if(el&&el.scrollIntoView)el.scrollIntoView({block:'nearest'});inp.setAttribute('aria-activedescendant','gOpt'+i)}else inp.removeAttribute('aria-activedescendant');
      }
      function render(all){
        items=compute(all);act=-1;
        if(!items.length){close();return}
        list.innerHTML=items.map(function(x,i){return '<div role="option" class="aco" id="gOpt'+i+'" data-i="'+i+'" aria-selected="false">'+esc(x)+'</div>'}).join('');
        list.hidden=false;inp.setAttribute('aria-expanded','true');inp.removeAttribute('aria-activedescendant');
      }
      function commit(text){
        var p=parts(),t=String(text).trim();if(!t)return;
        var dup=haveList(p.head).indexOf(norm(t))>=0;
        inp.value=p.head+(p.head?' ':'')+(dup?'':t+', ');
        close();inp.focus();
        try{inp.setSelectionRange(inp.value.length,inp.value.length)}catch(e){}
      }
      inp.addEventListener('input',function(){render(false)});
      inp.addEventListener('blur',close);
      inp.addEventListener('keydown',function(e){
        var open=!list.hidden;
        if(e.key==='ArrowDown'){
          e.preventDefault();
          if(!open){render(true);if(items.length)mark(0);return}
          mark((act+1)%items.length);
        }else if(e.key==='ArrowUp'){
          if(!open)return;
          e.preventDefault();mark(act<=0?items.length-1:act-1);
        }else if(e.key==='Enter'){
          if(open&&act>=0){e.preventDefault();commit(items[act])}
          else if(parts().tok){e.preventDefault();commit(parts().tok)}
        }else if(e.key==='Tab'){
          if(open&&act>=0){e.preventDefault();commit(items[act])}
        }else if(e.key==='Escape'){
          if(open){e.stopPropagation();close()}
        }
      });
      list.addEventListener('mousedown',function(e){
        e.preventDefault();
        var o=e.target.closest('.aco');if(o)commit(items[Number(o.dataset.i)]);
      });
    })();
    $('#fCoverUrl').addEventListener('input',function(){cover=this.value.trim();prev()});
    $('#fCoverFile').addEventListener('change',async function(){
      var f=this.files&&this.files[0];if(!f)return;
      try{cover=await fileToCover(f);$('#fCoverUrl').value='';prev()}catch(e){toast('Immagine non leggibile')}
    });
    $('#btnCancel').onclick=closeModal;
    var del=$('#btnDel');
    if(del)del.onclick=async function(){
      if(!del.classList.contains('armed')){del.classList.add('armed');del.textContent='Conferma eliminazione';return}
      del.disabled=true;try{await removeGame(g.id);closeModal();toast('Gioco eliminato')}catch(e){del.disabled=false}
    };
    $('#btnOnline').onclick=function(){onlineSearch($('#fName').value.trim(),async function(r){
      $('#fName').value=r.name;checkDup();
      if(r.id)rawgId=r.id;
      if(r.year)$('#fYear').value=r.year;
      mergeGenres(r.genres);
      if(r.cover){cover=r.cover;$('#fCoverUrl').value=r.cover;prev()}
      $('#results').innerHTML='';
      if(r.id){
        $('#onlineNote').textContent='Recupero la scheda completa…';
        try{
          var det=await rawgDetails(r.id);
          if(!$('#fName'))return;
          $('#onlineNote').textContent='Recupero la durata da HowLongToBeat…';
          var hs=await addHltb(det,det.name||r.name,det.released?Number(det.released.slice(0,4)):(r.year||''));
          if(!$('#fName'))return;
          var ss=null;
          if(W){
            $('#onlineNote').textContent='Recupero il prezzo da Steam…';
            ss=await steamLookup(det.name||r.name,det.released?Number(det.released.slice(0,4)):(r.year||''));
            if(!$('#fName'))return;
            steamObj=ss.obj;steamFor=$('#fName').value.trim();
          }
          rawgObj=det;
          mergeGenres(det.genres);
          if(!cover&&det.image){cover=det.image;$('#fCoverUrl').value=cover;prev()}
          if(!$('#fYear').value&&det.released)$('#fYear').value=det.released.slice(0,4);
          $('#onlineNote').textContent='Scheda completa recuperata. '+hs.msg+(ss?' '+ss.msg:'')+' Controlla e salva.';
        }catch(e){
          if(!$('#fName'))return;
          rawgObj=null;
          $('#onlineNote').textContent='Dati base applicati, ma la scheda completa non è stata recuperata ('+(e&&e.status===429?'limite RAWG raggiunto':'controlla chiave e connessione')+'). Potrai riprovare dalla scheda del gioco.';
        }
      }else $('#onlineNote').textContent='Dati applicati. Controlla e salva.';
    })};
    $('#gf').addEventListener('submit',async function(e){
      e.preventDefault();
      var name=$('#fName').value.trim();
      if(!name){$('#errName').textContent='Inserisci il nome del gioco.';$('#fName').focus();return}
      if(W){
        var wg={id:g.id||uid(),wishlist:true,added:g.added||Date.now(),name:name,
          year:$('#fYear').value?Number($('#fYear').value):'',
          genres:$('#fGenres').value.split(',').map(function(s){return s.trim()}).filter(Boolean),
          notes:$('#fNotes').value.trim(),cover:cover||'',rawgId:rawgId||'',
          rawg:(rawgObj&&rawgId&&String(rawgObj.id)===String(rawgId))?rawgObj:null,example:false,
          steam:(steamObj&&steamFor===name)?steamObj:null};
        var bw=$('#btnSave');bw.disabled=true;
        try{await saveGame(wg);closeModal();toast(isNew?'Aggiunto alla wishlist':'Modifiche salvate');setTimeout(steamAutoCheck,400)}catch(err){bw.disabled=false}
        return;
      }
      var cost=$('#fCost').value==='' ?null:Number($('#fCost').value);
      var ng={
        id:g.id||uid(),name:name,platform:$('#fPlatform').value.trim(),status:$('#fStatus').value,
        rating:$('#fRating').value?Number($('#fRating').value):null,
        bought:$('#fBought').value,cost:isNaN(cost)?null:cost,bundle:$('#fBundle').value.trim(),
        year:$('#fYear').value?Number($('#fYear').value):'',
        genres:$('#fGenres').value.split(',').map(function(s){return s.trim()}).filter(Boolean),
        notes:$('#fNotes').value.trim(),started:$('#fStarted').value,finished:$('#fFinished').value,
        days:$('#fDays').value===''?null:Number($('#fDays').value),cover:cover||'',rawgId:rawgId||'',rawg:(rawgObj&&rawgId&&String(rawgObj.id)===String(rawgId))?rawgObj:null,example:false
      };
      var b=$('#btnSave');b.disabled=true;
      try{await saveGame(ng);closeModal();toast(conv?'Spostato in Collezione':isNew?'Gioco aggiunto':'Modifiche salvate')}catch(err){b.disabled=false}
    });
  });
}
function fileToCover(file){
  return new Promise(function(res,rej){
    var fr=new FileReader();
    fr.onload=function(){var img=new Image();img.onload=function(){
      var w=240,h=Math.min(400,Math.round(img.height*w/img.width));
      var c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);
      res(c.toDataURL('image/jpeg',.82));
    };img.onerror=rej;img.src=fr.result};
    fr.onerror=rej;fr.readAsDataURL(file);
  });
}

/* ---------- Recupero dati online (RAWG) ---------- */
function mergeGenres(list){
  var el=$('#fGenres');
  if(!el||!list||!list.length)return;
  var cur=el.value.split(',').map(function(x){return x.trim()}).filter(Boolean);
  var low=cur.map(function(x){return x.toLowerCase()});
  list.forEach(function(x){var k=String(x).toLowerCase();if(low.indexOf(k)<0){cur.push(x);low.push(k)}});
  el.value=cur.join(', ');
}
async function onlineSearch(q,apply){
  var note=$('#onlineNote'),res=$('#results');
  if(!q){note.textContent='Scrivi prima il nome del gioco.';return}
  if(EMBEDDED){note.textContent='Qui i collegamenti esterni sono bloccati. Nella versione scaricabile (file HTML sul tuo computer) la ricerca funziona.';return}
  var key=getKey();
  if(!key){note.textContent='Serve una chiave gratuita RAWG: inseriscila in Impostazioni.';return}
  note.textContent='Cerco…';res.innerHTML='';
  var ctl=new AbortController(),to=setTimeout(function(){ctl.abort()},9000);
  try{
    var r=await fetch('https://api.rawg.io/api/games?key='+encodeURIComponent(key)+'&search='+encodeURIComponent(q)+'&page_size=6',{signal:ctl.signal});
    if(!r.ok)throw new Error('http '+r.status);
    var data=(await r.json()).results||[];
    if(!data.length){note.textContent='Nessun risultato per “'+q+'”.';return}
    note.textContent='Scegli il risultato giusto:';
    var items=data.map(function(d){return {id:d.id,name:d.name,year:d.released?Number(d.released.slice(0,4)):'',genres:(d.genres||[]).map(function(x){return x.name}),cover:d.background_image||''}});
    res.innerHTML=items.map(function(it,i){return '<button type="button" class="res" data-i="'+i+'">'+(it.cover?'<img src="'+esc(it.cover)+'" alt="">':'')+'<span><strong>'+esc(it.name)+'</strong><small>'+esc([it.year,it.genres.join(', ')].filter(Boolean).join(' · '))+'</small></span></button>'}).join('');
    res.onclick=function(e){var b=e.target.closest('.res');if(b)apply(items[Number(b.dataset.i)])};
  }catch(e){
    note.textContent=e&&e.name==='AbortError'?'La ricerca ha impiegato troppo. Riprova.':'Ricerca non riuscita. Controlla la chiave RAWG e la connessione.';
  }finally{clearTimeout(to)}
}

/* ---------- Scheda del gioco ---------- */
function normName(x){return String(x||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'')}
function safeUrl(u){return typeof u==='string'&&u.indexOf('https://')===0?u:''}
async function rawgGet(path,params){
  var url='https://api.rawg.io/api'+path+'?key='+encodeURIComponent(getKey())+(params||'');
  var ctl=new AbortController(),to=setTimeout(function(){ctl.abort()},12000);
  try{var r=await fetch(url,{signal:ctl.signal});if(!r.ok){var e=new Error('http');e.status=r.status;throw e}return await r.json()}
  finally{clearTimeout(to)}
}
async function rawgDetails(id){
  var d=await rawgGet('/games/'+id);
  var shots=[],trailer=null;
  try{var s2=await rawgGet('/games/'+id+'/screenshots');shots=(s2.results||[]).slice(0,8).map(function(x){return x.image}).filter(Boolean)}catch(e){}
  try{var m=await rawgGet('/games/'+id+'/movies');var f=(m.results||[])[0];if(f)trailer={name:f.name||'',preview:f.preview||'',url:(f.data&&(f.data.max||f.data['480']))||''}}catch(e){}
  return {
    id:d.id,slug:d.slug||'',fetchedAt:Date.now(),name:d.name||'',
    description:String(d.description_raw||'').slice(0,2500),released:d.released||'',
    rating:typeof d.rating==='number'?d.rating:null,ratingsCount:d.ratings_count||0,
    metacritic:typeof d.metacritic==='number'?d.metacritic:null,playtime:d.playtime||0,
    developers:(d.developers||[]).map(function(x){return x.name}),publishers:(d.publishers||[]).map(function(x){return x.name}),
    platforms:(d.platforms||[]).map(function(x){return x.platform&&x.platform.name}).filter(Boolean),
    genres:(d.genres||[]).map(function(x){return x.name}),
    esrb:d.esrb_rating&&d.esrb_rating.name?d.esrb_rating.name:'',
    tags:(d.tags||[]).filter(function(t){return !t.language||t.language==='eng'}).slice(0,12).map(function(t){return t.name}),
    website:d.website||'',reddit:d.reddit_url||'',image:d.background_image||'',screenshots:shots,trailer:trailer
  };
}
/* ---------- Durata da HowLongToBeat (tramite Edge Function "hltb" su Supabase) ---------- */
function fmtH(h){return (Math.round(Number(h)*10)/10).toString().replace('.',',')}
async function hltbLookup(name,year){
  if(!sb||!session){var e0=new Error('login');e0.code='login';throw e0}
  var r=await sb.functions.invoke('hltb',{body:{q:name,year:year||null}});
  if(r.error){var e1=new Error(r.error.message||'funzione non raggiungibile');e1.code='fn';throw e1}
  var d=r.data||{};
  if(d.error){var e2=new Error(d.error);e2.code='hltb';throw e2}
  return d;
}
/* Mette la durata HLTB (storia principale) in raw.playtime al posto di quella di RAWG.
   Non lancia mai: restituisce un testo da mostrare. ok=true se la durata è stata sostituita. */
async function addHltb(raw,name,year){
  try{
    var h=await hltbLookup(name,year);
    if(!h||!h.found){
      var cand=h&&h.candidates&&h.candidates.length?' (ha trovato: '+h.candidates.join(', ')+')':'';
      return {ok:false,msg:'HowLongToBeat non ha una corrispondenza per «'+name+'»'+cand+': resta la durata di RAWG.'};
    }
    var hours=h.main>0?h.main:(h.plus>0?h.plus:h.full);
    if(!(hours>0)){
      var rk=h.raw?Object.keys(h.raw).join(', '):'';
      return {ok:false,msg:'Trovato su HowLongToBeat («'+(h.name||name)+'», id '+h.id+') ma senza ore utilizzabili'+(rk?' (campi con dati: '+rk+')':' (nessun campo di durata valorizzato)')+': resta la durata di RAWG.'};
    }
    raw.hltb={id:h.id,name:h.name||'',main:h.main||0,plus:h.plus||0,full:h.full||0,fetchedAt:Date.now()};
    raw.playtime=Math.round(hours*10)/10;
    return {ok:true,msg:'Durata da HowLongToBeat: '+fmtH(raw.playtime)+' h.'};
  }catch(e){
    if(e&&e.code==='login')return {ok:false,msg:'Per la durata da HowLongToBeat devi accedere: per ora resta quella di RAWG.'};
    return {ok:false,msg:'HowLongToBeat non ha risposto ('+(e&&e.message||'errore')+'): la durata resta quella di RAWG.'};
  }
}
function timeModes(r){
  var m=[];
  if(r&&r.hltb){
    if(r.hltb.main>0)m.push(['Base',r.hltb.main]);
    if(r.hltb.plus>0)m.push(['Con extra',r.hltb.plus]);
    if(r.hltb.full>0)m.push(['100%',r.hltb.full]);
  }
  return m;
}
function timeTile(r){
  if(!r||!r.playtime)return '';
  var m=timeModes(r);
  if(!m.length)return '<div class="sc"><span>Durata</span><b>'+fmtH(r.playtime)+' h</b><small>secondo RAWG</small></div>';
  if(m.length===1)return '<div class="sc"><span>Durata</span><b>'+fmtH(m[0][1])+' h</b><small>'+m[0][0]+'</small></div>';
  return '<button type="button" class="sc sc-cycle" id="dvTime" title="Tocca per cambiare: base, con extra, 100%"><span>Durata</span><b>'+fmtH(m[0][1])+' h</b><small>'+m[0][0]+' ↻</small></button>';
}
/* ---------- Prezzi Steam (Edge Function "steam-prices") ---------- */
var STEAM_EVERY=20*3600*1000,STEAM_FAIL_PAUSE=3600*1000,steamBusy=false;
function fmtMoney(c,cur){
  try{return new Intl.NumberFormat('it-IT',{style:'currency',currency:cur||'EUR'}).format(c/100)}
  catch(e){return (c/100).toFixed(2).replace('.',',')+' '+(cur||'')}
}
function steamSale(g){var s=g&&g.steam;return s&&s.found&&!s.free&&s.discount>0&&s.final>0?s:null}
function steamSaleKey(s){return s.final+'/'+s.discount}
function steamUrl(s){return s&&s.appid?'https://store.steampowered.com/app/'+encodeURIComponent(s.appid)+'/':''}
function steamCell(g){
  var s=g.steam;
  if(!s||!s.found||s.free)return '';
  var sale=steamSale(g);
  return (sale?'<span class="sale">-'+sale.discount+'%</span> ':'')+'<span class="steam-px">'+esc(fmtMoney(s.final,s.currency))+'</span>';
}
function steamTile(g){
  var s=g.steam;
  if(!g.wishlist||!s||!s.found)return '';
  if(s.free)return '<div class="sc"><span>Steam</span><b style="font-size:15px;padding-top:4px">Nessun prezzo</b><small>gratuito o non ancora in vendita</small></div>';
  var sale=steamSale(g);
  return '<div class="sc'+(sale?' sale-tile':'')+'"><span>Steam</span><b>'+esc(fmtMoney(s.final,s.currency))+'</b><small>'+(sale?'-'+sale.discount+'% · era '+esc(fmtMoney(s.initial,s.currency)):'prezzo pieno')+'</small></div>';
}
/* Trasforma la risposta della funzione nel dato salvato sul gioco. prev serve a ricordare l'avviso offerta già mostrato. */
function steamBuild(x,prev,now){
  var n;
  if(x.found){
    n={found:true,appid:x.appid,name:x.name||prev.name||'',free:!!x.free,checkedAt:now};
    if(!x.free){n.currency=x.currency;n.initial=x.initial;n.final=x.final;n.discount=x.discount||0}
    n.notified=(!x.free&&n.discount>0&&prev.notified===steamSaleKey(n))?prev.notified:'';
  }else n={found:false,checkedAt:now,notified:''};
  return n;
}
/* Prezzo Steam di un solo gioco (per il modulo di inserimento). Non lancia mai: restituisce {obj,msg}. */
async function steamLookup(name,year){
  if(!sb||!session)return {obj:null,msg:'Per il prezzo Steam devi accedere.'};
  try{
    var r=await sb.functions.invoke('steam-prices',{body:{cc:'it',items:[{id:'x',name:name,year:year||'',appid:0}]}});
    if(r.error)throw new Error(r.error.message||'funzione non raggiungibile');
    var d=r.data||{};
    if(d.error)throw new Error(d.error);
    var x=(d.results||{}).x;
    if(!x||x.error)throw new Error((x&&x.error)||'nessuna risposta');
    var o=steamBuild(x,{},Date.now());
    return {obj:o,msg:o.found?(o.free?'Su Steam non c\'è un prezzo.':'Prezzo Steam: '+fmtMoney(o.final,o.currency)+(o.discount>0?' (-'+o.discount+'%)':'')+'.'):'Gioco non trovato su Steam.'};
  }catch(e){return {obj:null,msg:'Prezzo Steam non recuperato ('+errMsg(e)+').'}}
}
/* Aggiorna i prezzi dei giochi indicati. Salva i risultati a ogni gruppo di 25. Lancia un errore se la funzione non risponde. */
async function steamRefresh(list){
  var now=Date.now();
  for(var i=0;i<list.length;i+=25){
    var batch=list.slice(i,i+25);
    var r=await sb.functions.invoke('steam-prices',{body:{cc:'it',items:batch.map(function(g){return {id:g.id,name:g.name,year:g.year||'',appid:(g.steam&&g.steam.appid)||0}})}});
    if(r.error)throw new Error(r.error.message||'funzione non raggiungibile');
    var d=r.data||{};
    if(d.error)throw new Error(d.error);
    var changed=[];
    batch.forEach(function(g){
      var x=(d.results||{})[g.id];
      if(!x||x.error)return; /* errore su questo gioco: non segno il controllo, riprovo alla prossima apertura */
      g.steam=steamBuild(x,g.steam||{},now);changed.push(g);
    });
    await saveMany(changed);
  }
}
/* Giochi in offerta che non ho ancora notificato: un avviso con l'elenco, poi li segno come notificati. */
async function steamNotify(tries){
  var list=wished().filter(function(g){var s=steamSale(g);return s&&s.notified!==steamSaleKey(s)});
  if(!list.length)return;
  if($('#ov')){if((tries||0)<6)setTimeout(function(){steamNotify((tries||0)+1)},4000);return}
  list.sort(function(a,b){return b.steam.discount-a.steam.discount});
  var items=list.map(function(g){
    var s=g.steam;
    return '<li><div><b>'+esc(g.name)+'</b><div class="steam-px"><s>'+esc(fmtMoney(s.initial,s.currency))+'</s> <b style="color:var(--ink)">'+esc(fmtMoney(s.final,s.currency))+'</b></div></div>'+
      '<div class="sale-r"><span class="sale">-'+s.discount+'%</span><a href="'+esc(steamUrl(s))+'" target="_blank" rel="noopener noreferrer">Apri su Steam</a></div></li>';
  }).join('');
  openModal('<h2>'+(list.length===1?'Un gioco della wishlist è in offerta':list.length+' giochi della wishlist sono in offerta')+'</h2><ul class="sale-list">'+items+'</ul>'+
    '<div class="foot"><div class="grp"></div><div class="grp"><button class="btn primary" type="button" id="saOk">Ok</button></div></div>',
    function(){$('#saOk').addEventListener('click',closeModal);$('#saOk').focus()});
  list.forEach(function(g){g.steam.notified=steamSaleKey(g.steam)});
  try{await saveMany(list)}catch(e){}
}
/* Si lancia all'apertura (e quando l'app torna in primo piano): aggiorna solo i giochi con prezzo più vecchio di 20 ore. */
async function steamAutoCheck(){
  if(steamBusy||mode!=='cloud'||!session||!loaded)return;
  steamBusy=true;
  try{
    var now=Date.now(),failAt=0;
    try{failAt=Number(localStorage.getItem('gl_steam_fail')||0)}catch(e){}
    var stale=wished().filter(function(g){return !g.steam||!g.steam.checkedAt||now-g.steam.checkedAt>STEAM_EVERY});
    if(stale.length&&now-failAt>STEAM_FAIL_PAUSE){
      try{await steamRefresh(stale)}
      catch(e){try{localStorage.setItem('gl_steam_fail',String(now))}catch(_){}toast('Prezzi Steam non aggiornati ('+errMsg(e)+')')}
    }
  }finally{steamBusy=false}
  steamNotify(0);
}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')steamAutoCheck()});
function fmtDT(ts){var d=new Date(ts);return ('0'+d.getDate()).slice(-2)+'/'+('0'+(d.getMonth()+1)).slice(-2)+'/'+d.getFullYear()}
function detailHTML(g,msgHtml){
  var W=!!g.wishlist,r=g.rawg,st=STATUS[g.status]||STATUS.unplayed,d=daysOf(g),ec=effCost(g);
  var big=g.cover||(r&&r.image)||'';
  var hero=big?'<img id="dvImg" src="'+esc(big)+'" alt="Copertina di '+esc(g.name)+'">':'<div class="ph" aria-hidden="true">'+esc((g.name||'?').trim().charAt(0).toUpperCase())+'</div>';
  var imgs=[];if(big)imgs.push(big);
  if(r){if(r.image&&imgs.indexOf(r.image)<0)imgs.push(r.image);(r.screenshots||[]).forEach(function(x){if(imgs.indexOf(x)<0)imgs.push(x)})}
  var shots=imgs.length>1?'<div class="dv-shots">'+imgs.map(function(u,i){return '<button type="button" data-img="'+esc(u)+'" aria-pressed="'+(i===0)+'" aria-label="Immagine '+(i+1)+'"><img src="'+esc(u)+'" alt="" loading="lazy"></button>'}).join('')+'</div>':'';
  var yt='https://www.youtube.com/results?search_query='+encodeURIComponent(g.name+' trailer');
  var trailer='<div class="dv-trailer">'+(r&&r.trailer&&safeUrl(r.trailer.url)?'<video controls preload="none" '+(safeUrl(r.trailer.preview)?'poster="'+esc(r.trailer.preview)+'" ':'')+'src="'+esc(r.trailer.url)+'"></video>':'')+'<div class="dv-links" style="margin-top:6px"><a href="'+esc(yt)+'" target="_blank" rel="noopener noreferrer">Cerca il trailer su YouTube</a></div></div>';
  var scores='<div class="dv-score">'+(W?'':'<div class="sc"><span>Stato</span><b style="font-size:15px;padding-top:4px"><span class="pill tone-'+st.tone+'" style="text-transform:none;letter-spacing:0;font-size:13px">'+st.label+'</span></b></div>')+
    (!W&&g.rating?'<div class="sc"><span>Il tuo voto</span><b>'+g.rating+'<small style="display:inline"> /10</small></b></div>':'')+
    (r&&r.rating?'<div class="sc"><span>Voto RAWG</span><b>'+(Math.round(r.rating*20)/10).toFixed(1)+'<small style="display:inline"> /10</small></b><small>'+r.ratingsCount+' voti</small></div>':'')+
    (r&&r.metacritic?'<div class="sc '+(r.metacritic>=75?'mc-hi':r.metacritic>=50?'mc-mid':'mc-lo')+'"><span>Metacritic</span><b>'+r.metacritic+'</b></div>':'')+
    timeTile(r)+steamTile(g)+'</div>';
  function row(k,v){return v?'<dt>'+k+'</dt><dd>'+v+'</dd>':''}
  var bl=g.bundle?(String(g.bundle).toLowerCase()==='sì'||String(g.bundle).toLowerCase()==='si'?'Sì':esc(g.bundle)):'';
  var bk=bundleKey(g),others=bk?games.filter(function(x){return x.id!==g.id&&bundleKey(x)===bk}).sort(function(a,b){return a.name.localeCompare(b.name,'it')}):[];
  if(bl&&others.length)bl+='<div class="note" style="margin:2px 0 0">Altri giochi del bundle:</div><ul class="bl">'+others.map(function(x){return '<li><button type="button" class="linkbtn" data-open="'+esc(x.id)+'">'+esc(x.name)+'</button></li>'}).join('')+'</ul>';
  var costTxt=ec.price!=null?(ec.shared?'<span class="shared">'+esc(money(ec.price))+'</span> (bundle, quota ≈ '+esc(money(ec.share))+')':esc(money(ec.price))):'';
  var genres=(g.genres&&g.genres.length?g.genres:(r&&r.genres)||[]);
  var mine='<dl class="facts">'+
    row('Piattaforma',esc(g.platform))+
    row('Anno',esc(g.year||(r&&r.released?r.released.slice(0,4):'')))+
    row('Generi',genres.map(function(x){return '<span class="tag">'+esc(x)+'</span>'}).join(''))+
    row('Acquisto',esc(fmtDate(g.bought)))+row('Costo',costTxt)+row('Bundle',bl)+
    row('Iniziato',esc(fmtDate(g.started)))+row('Finito',esc(fmtDate(g.finished)))+row('Giorni di gioco',d==null?'':String(d))+
    '</dl>';
  var info='';
  if(r){
    info='<div class="dv-h">Da RAWG</div><dl class="facts">'+
      row('Uscita',esc(fmtDate(r.released)))+
      row('Generi',(r.genres||[]).map(function(x){return '<span class="tag">'+esc(x)+'</span>'}).join(''))+
      row('Sviluppatore',esc((r.developers||[]).join(', ')))+
      row('Publisher',esc((r.publishers||[]).join(', ')))+
      row('Piattaforme',esc((r.platforms||[]).join(', ')))+
      row('Classificazione',esc(r.esrb))+'</dl>'+
      (r.description?'<div class="dv-h">Descrizione</div><div class="dv-desc clamp" id="dvDesc">'+esc(r.description)+'</div>'+(r.description.length>380?'<button type="button" class="linkbtn" id="dvMore">Mostra tutto</button>':'')+'':'')+
      ((r.tags||[]).length?'<div class="dv-h">Tag</div><div>'+r.tags.map(function(x){return '<span class="tag">'+esc(x)+'</span>'}).join('')+'</div>':'');
  }
  var links=[];
  if(W&&g.steam&&g.steam.found&&g.steam.appid)links.push('<a href="'+esc(steamUrl(g.steam))+'" target="_blank" rel="noopener noreferrer">Pagina su Steam</a>');
  if(r&&r.hltb&&r.hltb.id)links.push('<a href="https://howlongtobeat.com/game/'+encodeURIComponent(r.hltb.id)+'" target="_blank" rel="noopener noreferrer">Scheda su HowLongToBeat</a>');
  if(r&&r.slug)links.push('<a href="https://rawg.io/games/'+encodeURIComponent(r.slug)+'" target="_blank" rel="noopener noreferrer">Scheda su RAWG</a>');
  if(r&&safeUrl(r.website))links.push('<a href="'+esc(r.website)+'" target="_blank" rel="noopener noreferrer">Sito ufficiale</a>');
  if(r&&safeUrl(r.reddit))links.push('<a href="'+esc(r.reddit)+'" target="_blank" rel="noopener noreferrer">Subreddit</a>');
  var notes=g.notes?'<div class="dv-h">Le tue note</div><div class="dv-desc">'+esc(g.notes)+'</div>':'';
  var btnLabel=r?'Aggiorna dati':'Recupera dati';
  return '<div class="dv-top"><div><h2>'+esc(g.name)+(g.example?' <span class="ex">esempio</span>':'')+'</h2><div class="meta">'+esc([g.platform,g.year||(r&&r.released?r.released.slice(0,4):'')].filter(Boolean).join(' · '))+'</div></div><button class="btn" type="button" id="dvClose">Chiudi</button></div>'+
    '<div class="dv-grid"><div><div class="dv-hero" id="dvHero">'+hero+'</div>'+shots+trailer+'</div>'+
    '<div>'+scores+mine+info+(links.length?'<div class="dv-h">Link</div><div class="dv-links">'+links.join('')+'</div>':'')+notes+'</div></div>'+
    '<div class="dv-msg" id="dvMsg" role="status">'+(msgHtml||'')+'</div>'+
    (r?'<div class="dv-attr">Dati forniti da <a href="https://rawg.io" target="_blank" rel="noopener noreferrer">RAWG</a>'+(r.hltb?' e <a href="https://howlongtobeat.com" target="_blank" rel="noopener noreferrer">HowLongToBeat</a> (durata)':'')+', aggiornati il '+fmtDT(r.fetchedAt)+'.</div>':'')+
    (W&&g.steam&&g.steam.found&&g.steam.checkedAt?'<div class="dv-attr">Prezzo da Steam (negozio italiano), aggiornato il '+fmtDT(g.steam.checkedAt)+'.</div>':'')+
    '<div class="foot"><div class="grp"><button class="btn" type="button" id="dvFetch">'+btnLabel+'</button></div><div class="grp">'+(W?'<button class="btn primary" type="button" id="dvBuy">Segna come acquistato</button>':'')+'<button class="btn'+(W?'':' primary')+'" type="button" id="dvEdit">Modifica</button></div></div>';
}
function openDetail(id){
  var g=games.find(function(x){return x.id===id});if(!g)return;
  openModal('',function(){drawDetail(g)},'wide');
}
function drawDetail(g,msgHtml,isErr){
  var panel=$('#ov .panel');if(!panel)return;
  panel.innerHTML=detailHTML(g,msgHtml);
  if(isErr)$('#dvMsg').classList.add('err');
  $('#dvClose').onclick=closeModal;
  $('#dvEdit').onclick=function(){closeModal();openForm(g.id,g)};
  var buy=$('#dvBuy');if(buy)buy.onclick=function(){closeModal();convertToOwned(g)};
  var more=$('#dvMore');
  if(more)more.onclick=function(){var d=$('#dvDesc');var c=d.classList.toggle('clamp');more.textContent=c?'Mostra tutto':'Mostra meno'};
  $$('.dv-shots button',panel).forEach(function(b){b.onclick=function(){
    var img=$('#dvImg');if(!img){$('#dvHero').innerHTML='<img id="dvImg" alt="">';img=$('#dvImg')}
    img.src=b.dataset.img;$$('.dv-shots button',panel).forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false')});
  }});
  var tt=$('#dvTime');
  if(tt){
    var tm=timeModes(g.rawg),ti=0;
    tt.onclick=function(){
      ti=(ti+1)%tm.length;
      $('b',tt).textContent=fmtH(tm[ti][1])+' h';
      $('small',tt).textContent=tm[ti][0]+' ↻';
    };
  }
  $('#dvFetch').onclick=function(){fetchDetail(g)};
  $$('[data-open]',panel).forEach(function(b){b.onclick=function(){
    var o=games.find(function(x){return x.id===b.dataset.open});
    if(o){drawDetail(o);var ov=$('#ov');if(ov)ov.scrollTop=0}
  }});
}
async function fetchDetail(g,forcedId){
  var msg=$('#dvMsg'),btn=$('#dvFetch');
  if(EMBEDDED){msg.innerHTML='Qui i collegamenti esterni sono bloccati. Il recupero da RAWG funziona nella versione scaricabile (file HTML sul tuo computer).';return}
  if(!getKey()){msg.innerHTML='Serve la chiave gratuita RAWG: inseriscila in Impostazioni.';return}
  btn.disabled=true;msg.classList.remove('err');msg.textContent='Recupero i dati da RAWG…';
  try{
    var id=forcedId||g.rawgId;
    if(!id){
      var sr=await rawgGet('/games','&search='+encodeURIComponent(g.name)+'&page_size=6');
      var res=sr.results||[];
      if(!res.length){drawDetail(g,'Nessun risultato su RAWG per “'+esc(g.name)+'”. Controlla il nome in Modifica.',true);return}
      var exact=res.filter(function(x){return normName(x.name)===normName(g.name)});
      if(exact.length===1&&true)id=exact[0].id;
      else{
        drawDetail(g,'Scegli il gioco giusto:<div class="results" id="dvCand">'+res.map(function(x,i){return '<button type="button" class="res" data-id="'+x.id+'">'+(x.background_image?'<img src="'+esc(x.background_image)+'" alt="">':'')+'<span><strong>'+esc(x.name)+'</strong><small>'+esc([x.released?x.released.slice(0,4):'',(x.platforms||[]).slice(0,3).map(function(p){return p.platform.name}).join(', ')].filter(Boolean).join(' · '))+'</small></span></button>'}).join('')+'</div>');
        $('#dvCand').onclick=function(e){var b=e.target.closest('.res');if(b)fetchDetail(g,Number(b.dataset.id))};
        return;
      }
    }
    var raw=await rawgDetails(id);
    msg.textContent='Recupero la durata da HowLongToBeat…';
    var hs=await addHltb(raw,raw.name||g.name,g.year||(raw.released?Number(raw.released.slice(0,4)):''));
    var g2=Object.assign({},g,{rawgId:id,rawg:raw});
    if(!g2.cover&&raw.image)g2.cover=raw.image;
    if(!g2.year&&raw.released)g2.year=Number(raw.released.slice(0,4));
    if(!(g2.genres&&g2.genres.length)&&raw.genres.length)g2.genres=raw.genres.slice();
    await saveGame(g2);
    drawDetail(g2,'Dati aggiornati. '+esc(hs.msg),!hs.ok);
  }catch(e){
    var m=e&&e.status===401?'Chiave RAWG non valida.':e&&e.status===429?'Limite di richieste RAWG raggiunto. Riprova più tardi.':e&&e.name==='AbortError'?'RAWG non risponde. Riprova.':'Recupero non riuscito. Controlla la chiave e la connessione.';
    var b2=$('#dvFetch');if(b2)b2.disabled=false;
    var mm=$('#dvMsg');if(mm){mm.classList.add('err');mm.textContent=m}
  }
}

/* ---------- Impostazioni ---------- */
function openSettings(){
  openModal('<h2>Impostazioni</h2>'+
   '<label class="f"><span>Chiave API RAWG</span><input id="sKey" value="'+esc(getKey())+'" autocomplete="off" placeholder="Incolla la tua chiave"></label>'+
   '<p class="note">La chiave è gratuita: registrati su rawg.io/apidocs. '+(mode==='cloud'?'Viene salvata nel tuo account e la ritrovi su ogni dispositivo. ':'Viene salvata solo in questo browser. ')+(EMBEDDED?'In questa vista i collegamenti esterni sono bloccati: la ricerca online funziona nella versione scaricabile (file HTML).':'')+'</p>'+
   '<div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--line)"><h3 style="font:600 15px var(--font-display);margin:0 0 4px">Reset totale</h3><p class="note" style="margin:0 0 10px">Elimina tutti i giochi e le impostazioni salvate in questo browser (chiave RAWG, vista scelta). Non si può annullare: esporta prima un backup.</p><div class="seg"><button class="btn" type="button" id="sBackup">Esporta backup JSON</button><button class="btn danger" type="button" id="sReset">Reset totale</button></div></div>'+
   '<div class="foot"><div class="grp"></div><div class="grp"><button class="btn" type="button" id="sCancel">Chiudi</button><button class="btn primary" type="button" id="sSave">Salva</button></div></div>',
   function(){
     $('#sCancel').onclick=closeModal;
     $('#sSave').onclick=function(){setKey($('#sKey').value.trim());closeModal();toast('Impostazioni salvate')};
     $('#sBackup').onclick=function(){if(!games.length){toast('Non c’è ancora niente da esportare');return}saveFile('libreria-giochi.json',JSON.stringify(games.map(function(g){var o=Object.assign({},g);delete o.id;delete o.example;return o}),null,1),'application/json')};
     var rb=$('#sReset');
     rb.onclick=async function(){
       if(!rb.classList.contains('armed')){rb.classList.add('armed');rb.textContent='Conferma: elimina tutto ('+games.length+' giochi)';return}
       rb.disabled=true;
       try{await resetAll(function(i,n){rb.textContent='Elimino '+i+' di '+n+'…'});closeModal();toast('Libreria azzerata')}
       catch(e){rb.disabled=false;rb.textContent='Riprova'}
     };
   });
}

/* ---------- Import / Export ---------- */
function parseCSV(text){
  text=text.replace(/^﻿/,'');
  var first=text.split(/\r?\n/,1)[0]||'';
  var d=['\t',';',','].map(function(c){return [c,first.split(c).length-1]}).sort(function(a,b){return b[1]-a[1]})[0][0];
  var rows=[],row=[],cur='',q=false;
  for(var i=0;i<text.length;i++){
    var ch=text[i];
    if(q){if(ch==='"'){if(text[i+1]==='"'){cur+='"';i++}else q=false}else cur+=ch}
    else if(ch==='"')q=true;
    else if(ch===d){row.push(cur);cur=''}
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cur);cur='';rows.push(row);row=[]}
    else cur+=ch;
  }
  if(cur!==''||row.length){row.push(cur);rows.push(row)}
  return rows.filter(function(r){return r.some(function(c){return c.trim()!==''})});
}
var HMAP={nome:'name',titolo:'name',gioco:'name',name:'name',piattaforma:'platform',platform:'platform',store:'platform',giocato:'status',stato:'status',status:'status',val:'rating',valutazione:'rating',voto:'rating',rating:'rating',dataacquisto:'bought',acquisto:'bought',dataacq:'bought',costo:'cost',prezzo:'cost',price:'cost',bundle:'bundle',anno:'year',annouscita:'year',year:'year',genere:'genres',generi:'genres',genre:'genres',note:'notes',notes:'notes',iniziato:'started',datainizio:'started',inizio:'started',finito:'finished',datafine:'finished',fine:'finished',giorni:'days',days:'days'};
function normH(h){return h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]/g,'')}
function mapHeader(h){
  var n=normH(h);
  if(!n)return /€/.test(h)?'cost':null;
  if(HMAP[n])return HMAP[n];
  if(/cost|prezz|price|spesa|euro|eur$/.test(n))return 'cost';
  if(/acquist|purchas|bought/.test(n))return 'bought';
  if(/inizi|start/.test(n))return 'started';
  if(/fine|finit|termin/.test(n))return 'finished';
  if(/giorn|days|durata/.test(n))return 'days';
  if(/gener|genre|categor/.test(n))return 'genres';
  if(/piattaf|platform|launcher/.test(n))return 'platform';
  if(/bundle|pacchett/.test(n))return 'bundle';
  if(/nota|note|commenti/.test(n))return 'notes';
  if(/^anno|^year|uscita|release/.test(n))return 'year';
  if(/valut|voto|rating|punteggio|^val/.test(n))return 'rating';
  if(/giocat|stato|status/.test(n))return 'status';
  if(/nome|titol|gioco|name/.test(n))return 'name';
  return null;
}
function pDate(s){
  s=(s||'').trim();if(!s)return '';
  var m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);if(m)return m[1]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[3]).slice(-2);
  m=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
  if(m){var y=m[3].length===2?'20'+m[3]:m[3];return y+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2)}
  return '';
}
function pNum(s){
  s=String(s==null?'':s).trim().toLowerCase();if(!s)return null;
  if(s==='gratis'||s==='free'||s==='gratuito')return 0;
  s=s.replace(/[^\d,.\-]/g,'');if(!s)return null;
  if(/^\d{1,3}(\.\d{3})+$/.test(s))s=s.replace(/\./g,'');
  if(s.indexOf(',')>=0&&s.indexOf('.')>=0)s=s.replace(/\./g,'').replace(',','.');
  else if(s.indexOf(',')>=0)s=s.replace(',','.');
  var n=parseFloat(s);return isNaN(n)?null:n;
}
function pStatus(s,started,finished){
  var t=(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').trim();
  if(t){
    if(/^(nd|n\/d|na|n\/a)$/.test(t)||/non disp|unavail|not avail|delist/.test(t))return 'unavailable';
    if(/abbandon|dropp|left|quit/.test(t))return 'dropped';
    if(/skip|saltat/.test(t))return 'skipped';
    if(/in corso|playing|progress|ongoing|iniziat|started/.test(t))return 'playing';
    if(/^(no|false|falso)$/.test(t)||/non giocat|unplayed|not played|da giocare|backlog/.test(t))return 'unplayed';
    if(/^(si|yes|y|x|true|vero)$/.test(t)||/giocat|played|complet|finit|finish|beaten/.test(t))return 'played';
  }
  if(finished)return 'played';
  if(started)return 'playing';
  return 'unplayed';
}
function pBundle(s){
  s=(s||'').trim();var t=s.toLowerCase();
  if(!s||t==='false'||t==='no'||t==='falso'||t==='0')return '';
  if(t==='true'||t==='si'||t==='sì'||t==='x'||t==='vero'||t==='1')return 'Sì';
  return s;
}
function normGame(o){
  var g={id:uid(),name:String(o.name||'').trim(),platform:String(o.platform||'').trim(),status:ST_KEYS.indexOf(o.status)>=0?o.status:'unplayed',
    rating:o.rating?Math.max(1,Math.min(10,Math.round(Number(o.rating)))):null,bought:o.bought||'',cost:o.cost==null||o.cost===''?null:Number(o.cost),
    bundle:o.bundle||'',year:o.year?Number(o.year):'',genres:Array.isArray(o.genres)?o.genres.map(String):[],notes:String(o.notes||''),
    started:o.started||'',finished:o.finished||'',days:o.days==null||o.days===''?null:Number(o.days),cover:o.cover||'',rawgId:o.rawgId||'',rawg:o.rawg||null,example:false};
  if(isNaN(g.cost))g.cost=null;if(isNaN(g.year))g.year='';if(isNaN(g.days))g.days=null;
  if(o.wishlist){g.wishlist=true;g.added=Number(o.added)||Date.now()}
  return g;
}
function parseInput(text){
  var t=text.trim();
  if(!t)return {games:[],info:''};
  if(t.charAt(0)==='['||t.charAt(0)==='{'){
    try{var arr=JSON.parse(t);if(!Array.isArray(arr))arr=[arr];return {games:arr.map(normGame).filter(function(g){return g.name}),info:'Backup JSON'}}catch(e){return {games:[],info:'JSON non valido'}}
  }
  var rows=parseCSV(t);if(rows.length<2)return {games:[],info:'Servono la riga delle intestazioni e almeno una riga di dati.'};
  var seen={};var map=rows[0].map(function(h){var k=mapHeader(h);if(k&&seen[k])return null;if(k)seen[k]=1;return k});
  var unk=rows[0].filter(function(h,i){return !map[i]&&h.trim()}).map(function(h){return h.trim()});
  if(map.indexOf('name')<0)return {games:[],info:'Non trovo la colonna “Nome”. Copia anche la riga delle intestazioni.'};
  var out=[];
  rows.slice(1).forEach(function(r){
    var o={};map.forEach(function(k,i){if(k)o[k]=(r[i]||'').trim()});
    if(!o.name)return;
    var started=pDate(o.started),finished=pDate(o.finished);
    out.push(normGame({name:o.name,platform:o.platform,status:pStatus(o.status,started,finished),rating:pNum(o.rating),bought:pDate(o.bought),cost:pNum(o.cost),bundle:pBundle(o.bundle),
      year:pNum(o.year),genres:(o.genres||'').split(/[,;\/|]/).map(function(s){return s.trim()}).filter(Boolean),notes:o.notes,started:started,finished:finished,days:pNum(o.days)}));
  });
  var recog=map.filter(Boolean).length,nc=out.filter(function(g){return g.cost!=null}).length;
  return {games:out,info:recog+' colonne riconosciute su '+map.length+(unk.length?' (non riconosciute: '+unk.join(', ')+')':'')+'. Costi trovati: '+nc};
}
function csvCell(v){v=String(v==null?'':v);return /[;"\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}
function exportCSV(){
  var lines=[CSV_COLS.join(';')];
  owned().forEach(function(g){
    var d=g.days!=null?g.days:daysBetween(g.started,g.finished);
    lines.push([g.name,g.platform,(STATUS[g.status]||STATUS.unplayed).label,g.rating||'',fmtDate(g.bought),g.cost==null?'':String(g.cost).replace('.',','),g.bundle,g.year,(g.genres||[]).join(', '),g.notes,fmtDate(g.started),fmtDate(g.finished),d==null?'':d].map(csvCell).join(';'));
  });
  return '﻿'+lines.join('\r\n');
}
async function saveFile(name,text,mime){
  try{
    var dl=EMBEDDED?await window.claude.use('downloads'):null;
    if(dl){await dl.save({filename:name,data:text});return}
  }catch(e){if(e&&e.code==='declined')return;toast('Download non disponibile in questa vista.');return}
  if(EMBEDDED){toast('Download non disponibile in questa vista.');return}
  var b=new Blob([text],{type:mime}),a=document.createElement('a');
  a.href=URL.createObjectURL(b);a.download=name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(function(){URL.revokeObjectURL(a.href)},2000);
}
function openData(){
  openModal('<h2>Importa / Esporta</h2>'+
   '<h3 style="font:600 15px var(--font-display);margin:0 0 6px">Importa dal tuo foglio</h3>'+
   '<p class="note" style="margin:0 0 8px">Seleziona le celle del foglio, comprese le intestazioni (Nome, Piattaforma, Giocato, Val., …), copiale e incollale qui. Oppure scegli un file CSV o un backup JSON.</p>'+
   '<textarea id="impText" style="min-height:120px" placeholder="Incolla qui le righe copiate dal foglio"></textarea>'+
   '<div style="margin-top:8px"><input id="impFile" type="file" accept=".csv,.tsv,.txt,.json"></div>'+
   '<label class="seg" style="margin-top:10px"><input type="checkbox" id="impSkip" checked style="width:auto"> Salta i giochi già presenti (stesso nome e piattaforma)</label>'+
   '<div id="impPrev" class="note" style="margin-top:8px"></div>'+
   '<div class="foot"><div class="grp"><button class="btn" type="button" id="exCsv">Esporta CSV</button><button class="btn" type="button" id="exJson">Backup JSON</button></div><div class="grp"><button class="btn" type="button" id="impCancel">Chiudi</button><button class="btn primary" type="button" id="impGo" disabled>Importa</button></div></div>',
  function(){
    var parsed={games:[]};
    function recompute(){
      parsed=parseInput($('#impText').value);
      var skip=$('#impSkip').checked;
      var keys={};games.forEach(function(g){keys[(g.name+'|'+g.platform).toLowerCase()]=1});
      var todo=parsed.games.filter(function(g){return !(skip&&keys[(g.name+'|'+g.platform).toLowerCase()])});
      parsed.todo=todo;
      var p=$('#impPrev');
      if(!parsed.games.length){p.textContent=parsed.info||'';$('#impGo').disabled=true;$('#impGo').textContent='Importa';return}
      var pre=todo.slice(0,3).map(function(g){return g.name+' · '+(g.platform||'–')+' · '+STATUS[g.status].label+(g.cost!=null?' · '+money(g.cost):'')}).join('\n');
      p.innerHTML=esc(parsed.info)+'. Trovati '+parsed.games.length+' giochi, '+todo.length+' da importare.'+(todo.length?'<pre class="prev">'+esc(pre+(todo.length>3?'\n…':''))+'</pre>':'');
      $('#impGo').disabled=!todo.length;$('#impGo').textContent='Importa '+todo.length;
    }
    $('#impText').addEventListener('input',recompute);$('#impSkip').addEventListener('change',recompute);
    $('#impFile').addEventListener('change',function(){var f=this.files&&this.files[0];if(!f)return;var fr=new FileReader();fr.onload=function(){$('#impText').value=String(fr.result);recompute()};fr.readAsText(f)});
    $('#impCancel').onclick=closeModal;
    $('#exCsv').onclick=function(){if(!owned().length){toast('Non c’è ancora niente da esportare');return}saveFile('libreria-giochi.csv',exportCSV(),'text/csv;charset=utf-8')};
    $('#exJson').onclick=function(){if(!games.length){toast('Non c’è ancora niente da esportare');return}saveFile('libreria-giochi.json',JSON.stringify(games.map(function(g){var o=Object.assign({},g);delete o.id;delete o.example;return o}),null,1),'application/json')};
    $('#impGo').onclick=async function(){
      var b=this;b.disabled=true;
      try{await saveMany(parsed.todo,function(i,n){b.textContent='Importati '+i+' di '+n+'…'});closeModal();toast('Importati '+parsed.todo.length+' giochi')}
      catch(e){b.disabled=false;b.textContent='Riprova'}
    };
  });
}

/* ---------- Avvio ---------- */
function setView(v){state.view=v;try{history.replaceState(null,'',v==='stats'?'#statistiche':v==='wish'?'#wishlist':location.pathname+location.search)}catch(e){}renderAll()}
$('#tabLib').onclick=function(){setView('lib')};
$('#tabWish').onclick=function(){setView('wish')};
$('#tabStats').onclick=function(){setView('stats')};
$('#btnAdd').onclick=function(){openForm()};
$('#btnData').onclick=openData;
$('#btnSet').onclick=openSettings;
window.addEventListener('hashchange',function(){var v=viewFromHash();if(v!==state.view){state.view=v;renderAll()}});
loadLocalPrefs();
renderAll();
initStore();
})();
