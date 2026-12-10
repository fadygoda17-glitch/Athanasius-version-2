(function(){
var URL_=APP_CONFIG.url,KEY_=APP_CONFIG.key;
var sb=supabase.createClient(URL_,KEY_),S=null,perms={},me=null,tab='home',editId=null,editVer=0,confirmId=null,sel=today(),selTitle='الاجتماع',mySess={},userEdit=null,shownPw=null,dirty=false,down=false,legacy=null,timers={};
var root=document.getElementById('root');
function today(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function esc(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function toast(m){var t=document.getElementById('toast');t.textContent=m;t.style.display='block';clearTimeout(toast.h);toast.h=setTimeout(function(){t.style.display='none'},5000)}
function can(p){return !!perms[p]}
function pname(id){var p=S.people.find(function(x){return x.id===id});return p?p.full_name:'(محذوف)'}
function who(id){var p=S.profiles.find(function(x){return x.id===id});return p?p.full_name:''}
function err(e){var m=(e&&e.message)||'';toast(/fetch|network|Failed/i.test(m)?'لا يوجد اتصال بالإنترنت. لم يتم الحفظ.':'تعذّر تنفيذ العملية: '+m)}

/* ---------- الدخول ---------- */
function loginView(msg){
 root.innerHTML='<div class="login-wrap"><div class="login-id"><img src="assets/img/crest.svg" alt="" width="76" height="76">'+idLines()+'</div><div class="card login-card"><h2>تسجيل الدخول</h2><p class="muted">سجّل الدخول بحسابك الخاص. الحسابات ينشئها مسؤول الخدمة فقط.</p><input id="em" type="email" dir="ltr" placeholder="البريد الإلكتروني" autocomplete="username"><input id="pw" type="password" dir="ltr" placeholder="كلمة السر" autocomplete="current-password">'+(msg?'<div class="alert">'+esc(msg)+'</div>':'')+'<button class="btn block" id="go">دخول</button></div></div>';
 var go=document.getElementById('go');
 function doLogin(){go.disabled=true;sb.auth.signInWithPassword({email:document.getElementById('em').value.trim(),password:document.getElementById('pw').value}).then(function(r){go.disabled=false;if(r.error){var m=r.error.message||'',c=r.error.code||r.error.status||'';loginView((/invalid login credentials/i.test(m)?'البريد أو كلمة السر غير صحيحين.':/not confirmed/i.test(m)?'الحساب غير مؤكَّد. أكّده من لوحة Supabase.':'تعذّر الدخول.')+' (التفاصيل: '+m+(c?' / '+c:'')+')')}else start()}).catch(function(x){go.disabled=false;loginView('تعذّر الاتصال بالخادم. (التفاصيل: '+((x&&x.message)||x)+')')})}
 go.onclick=doLogin;document.getElementById('pw').onkeydown=function(e){if(e.key==='Enter')doLogin()};
}
async function logout(){try{if(S&&S.ch)sb.removeChannel(S.ch)}catch(e){}await sb.auth.signOut();S=null;me=null;loginView()}

/* ---------- تحميل البيانات ---------- */
async function all(t,f){var out=[],i=0;for(;;){var r=await f(sb.from(t).select('*')).range(i,i+999);if(r.error)throw r.error;out=out.concat(r.data);if(r.data.length<1000)break;i+=1000}return out}
var LOAD={
 people:function(){return all('people',function(q){return q.is('deleted_at',null).order('full_name')})},
 sessions:function(){return all('attendance_sessions',function(q){return q.order('meeting_date',{ascending:false})})},
 records:function(){return all('attendance_records',function(q){return q.order('id')})},
 visits:function(){return all('follow_up_records',function(q){return q.is('deleted_at',null).order('follow_up_date',{ascending:false}).order('id')})},
 logs:function(){return sb.from('activity_logs').select('*').order('occurred_at',{ascending:false}).limit(200).then(function(r){if(r.error)throw r.error;return r.data})},
 profiles:function(){return all('profiles',function(q){return q.order('id')})}
};
var TMAP={people:'people',attendance_sessions:'sessions',attendance_records:'records',follow_up_records:'visits',activity_logs:'logs',profiles:'profiles'};
async function loadOne(k){try{var old=k==='sessions'?S.sessions.map(function(x){return x.id}):null;S[k]=await LOAD[k]();if(old){var nw=S.sessions.filter(function(x){return old.indexOf(x.id)<0&&!mySess[x.id]});if(nw.length)toast('سُجّل حضور «'+nw[0].title+'» بتاريخ '+nw[0].meeting_date+' من خادم آخر.')}if(k==='profiles')await refreshMe();paint()}catch(e){err(e)}}
async function loadAllData(){var ks=Object.keys(LOAD);try{var r=await Promise.all(ks.map(function(k){return LOAD[k]()}));ks.forEach(function(k,i){S[k]=r[i]});await refreshMe()}catch(e){err(e)}}
async function refreshMe(){var p=S.profiles.find(function(x){return x.id===me.id});if(p){me=p;if(!p.is_active){await logout();return}await computePerms()}}
async function computePerms(){
 if(!S.rp){var r=await sb.from('role_permissions').select('*');S.rp=r.data||[]}
 perms={};S.rp.forEach(function(x){if(x.role_key===me.role_key)perms[x.permission]=1});(me.extra_permissions||[]).forEach(function(x){perms[x]=1});
}
function sched(table){var k=TMAP[table];if(!k)return;clearTimeout(timers[k]);timers[k]=setTimeout(function(){loadOne(k)},300)}

async function start(){root.innerHTML=brandHtml()+'<div class="skelwrap"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
 var u=(await sb.auth.getUser());if(!u.data||!u.data.user){loginView();return}
 var r=await sb.from('profiles').select('*').eq('id',u.data.user.id).maybeSingle();
 if(r.error||!r.data){await sb.auth.signOut();loginView('تعذّر قراءة حسابك. تواصل مع مسؤول الخدمة.');return}
 if(!r.data.is_active){await sb.auth.signOut();loginView('هذا الحساب غير مفعّل. تواصل مع مسؤول الخدمة.');return}
 me=r.data;S={people:[],sessions:[],records:[],visits:[],logs:[],profiles:[me],rp:null};
 await computePerms();await loadAllData();
 S.ch=sb.channel('app-sync').on('postgres_changes',{event:'*',schema:'public'},function(p){sched(p.table)}).subscribe(function(st){
  if(st==='SUBSCRIBED'){var was=down;down=false;setStatus();if(was)loadAllData().then(function(){paint()})}
  else if(st==='CHANNEL_ERROR'||st==='TIMED_OUT'||st==='CLOSED'){down=true;setStatus()}
 });
 shell();paint(true);
}
function setStatus(){var e=document.getElementById('st');if(e)e.innerHTML='<span class="dot'+(down?'':' ok')+'"></span>'+(down?'جارٍ إعادة الاتصال…':'متصل')}

/* ---------- الهيكل ---------- */
var IDN=['مطرانية شبرا الخيمة وتوابعها','كنيسة القديس مارمرقس الرسول','اجتماع البابا أثناسيوس للجامعيين'];
function idLines(){return '<span class="b1">'+IDN[0]+'</span><span class="b2">'+IDN[1]+'</span><span class="b3">'+IDN[2]+'</span>'}
function brandHtml(){return '<div class="brand"><img src="assets/img/crest.svg" alt="" width="44" height="44"><div>'+idLines()+'</div></div>'}
var ICO={home:'M3 11l9-8 9 8M5 10v10h14V10',people:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21c0-4 4-6 8-6s8 2 8 6',att:'M5 4h14v16H5zM9 11l2 2 4-4M9 17h6',visits:'M4 5h16v11H9l-5 4z',log:'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',me:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21c1-4 4-5 8-5s7 1 8 5',users:'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',data:'M12 4v11m0 0l-4-4m4 4l4-4M5 20h14'};
function ico(k){return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(ICO[k]||ICO.home)+'"/></svg>'}
function tabs(){var t=[['home','الرئيسية'],['people','الأسماء'],['att','الحضور'],['visits','الافتقاد'],['log','سجل النشاط'],['me','حسابي']];if(can('users.manage'))t.push(['users','الخدام']);if(can('data.import'))t.push(['data','نسخة احتياطية']);return t}
function shell(){
 root.innerHTML=brandHtml()+'<div class="layout"><nav id="nav" aria-label="التنقل"></nav><div class="content"><div class="userbar"><span id="who"></span><span id="st"></span><button class="btn ghost sm" id="out">خروج</button></div><main id="app"></main></div></div>';
 document.getElementById('out').onclick=logout;
 document.getElementById('nav').onclick=function(e){var b=e.target.closest('button'),t=b&&b.dataset.t;if(t){tab=t;editId=confirmId=userEdit=null;paint(true);window.scrollTo(0,0)}};
 var a=document.getElementById('app');a.addEventListener('click',onClick);a.addEventListener('change',onChange);a.addEventListener('input',onInput);
 a.addEventListener('focusout',function(){setTimeout(function(){if(dirty&&!typing()){paint()}},200)});
 setStatus();
}
function typing(){var e=document.activeElement;return (tab==='users'&&!!userEdit)||e&&(e.tagName==='TEXTAREA'||(e.tagName==='INPUT'&&e.type!=='checkbox'&&e.type!=='date')||e.tagName==='SELECT')}
function paint(force,pre){
 if(!S||!document.getElementById('app'))return;
 if(!force&&typing()){dirty=true;return}
 dirty=false;
 document.getElementById('who').textContent=(me.gender==='female'?'الخادمة ':'الخادم ')+me.full_name+(me.role_key==='admin'?' (مسؤول)':'');
 document.getElementById('nav').innerHTML=tabs().map(function(t){return '<button data-t="'+t[0]+'" class="'+(tab===t[0]?'on':'')+'">'+ico(t[0])+'<span>'+t[1]+'</span></button>'}).join('');
 var q=(document.getElementById('q')||{}).value||'';
 document.getElementById('app').innerHTML=({home:home,people:function(){return people(q)},att:att,visits:function(){return visits(pre)},log:logv,data:data,users:users,me:mine}[tab]||home)();
}

/* ---------- الشاشات ---------- */
function attMap(){var m={};S.records.forEach(function(r){(m[r.session_id]=m[r.session_id]||{})[r.person_id]=r.present});return m}
function doneSessions(){var m=attMap();return S.sessions.filter(function(s){var x=m[s.id];return x&&Object.keys(x).some(function(k){return x[k]})}).sort(function(a,b){return b.meeting_date.localeCompare(a.meeting_date)})}
function needs(){
 var ss=doneSessions().slice(0,3),m=attMap();if(ss.length<2)return [];
 var oldest=ss[ss.length-1].meeting_date;
 return S.people.filter(function(p){
  if(ss.some(function(s){return m[s.id][p.id]}))return false;
  var lv=S.visits.filter(function(v){return v.person_id===p.id}).map(function(v){return v.follow_up_date}).sort().pop();
  return !lv||lv<oldest});
}
function home(){
 var ss=doneSessions(),m=attMap(),pct='—';
 if(ss.length&&S.people.length){var c=S.people.filter(function(p){return m[ss[0].id][p.id]}).length;pct=Math.round(c/S.people.length*100)+'%'}
 var n=needs(),h=heroHtml()+'<div class="stats"><div><b>'+S.people.length+'</b><span>إجمالي الأسماء</span></div><div><b>'+pct+'</b><span>حضور آخر اجتماع</span></div><div><b>'+n.length+'</b><span>يحتاجون افتقاد</span></div></div><div class="card"><h2>يحتاجون افتقاد</h2>';
 if(!S.people.length)h+='<div class="empty">ابدأ بإضافة الأسماء من تبويب «الأسماء».</div>';
 else if(ss.length<2)h+='<div class="empty">سجّل الحضور في اجتماعين على الأقل ليظهر من غاب.</div>';
 else if(!n.length)h+='<div class="empty">الجميع متابَع. ربنا يبارك.</div>';
 else h+=n.map(function(p){return '<div class="item"><div class="nm"><b>'+esc(p.full_name)+'</b><small>غاب عن آخر 3 اجتماعات ولم تُسجَّل له زيارة</small></div>'+(p.phone?'<a class="btn sm ghost" href="tel:'+esc(p.phone)+'">اتصال</a>':'')+(can('followup.create')?'<button class="btn sm" data-visit="'+p.id+'">سجّل افتقاد</button>':'')+'</div>'}).join('');
 return h+'</div>'+trendHtml();
}
function heroHtml(){var g=new Date().getHours()<12?'صباح الخير':'مساء الخير';return '<div class="hero"><small>'+g+'</small><h2>'+esc(me.full_name)+'</h2><p>ربنا يبارك خدمتك.</p></div>'}
function trendHtml(){
 var ss=doneSessions().slice(0,6).reverse(),m=attMap();if(!ss.length||!S.people.length)return '';
 return '<div class="card"><h2>حضور آخر الاجتماعات</h2><div class="bars">'+ss.map(function(x){var c=S.people.filter(function(p){return m[x.id][p.id]}).length,pc=Math.round(c/S.people.length*100);return '<div class="bar"><b>'+pc+'%</b><span style="height:'+Math.max(pc,2)+'%"></span><small>'+esc(x.meeting_date.slice(5))+'</small></div>'}).join('')+'</div></div>';
}
function people(q){
 var e=S.people.find(function(x){return x.id===editId})||{},h='';
 if(can('people.create')||editId)h+='<div class="card"><h2>'+(editId?'تعديل بيانات':'إضافة اسم')+'</h2><input id="fn" maxlength="120" placeholder="الاسم" value="'+esc(e.full_name)+'"><div class="row"><input id="fp" maxlength="20" placeholder="رقم الموبايل" inputmode="tel" value="'+esc(e.phone)+'"><input id="fg" maxlength="80" placeholder="المجموعة أو الفصل" value="'+esc(e.group_name)+'"></div><textarea id="fnote" rows="2" maxlength="1000" placeholder="ملاحظات (ظروف، احتياجات، ميعاد مناسب للزيارة)">'+esc(e.notes)+'</textarea><button class="btn" id="saveP">'+(editId?'حفظ التعديل':'إضافة')+'</button> '+(editId?'<button class="btn ghost" id="cancelP">إلغاء</button>':'')+'</div>';
 var rs=doneSessions(),rm=attMap(),list=S.people.filter(function(p){return !q||(p.full_name+(p.group_name||'')).indexOf(q)>-1});
 h+='<input id="q" placeholder="بحث بالاسم أو المجموعة" value="'+esc(q)+'"><div class="card">';
 if(!list.length)h+='<div class="empty">لا توجد أسماء.</div>';
 h+=list.map(function(p){return '<div class="item"><div class="nm"><b>'+esc(p.full_name)+'</b><small>'+esc(p.phone||'')+(p.notes?' — '+esc(p.notes):'')+esc(rateTxt(p.id,rs,rm))+'</small></div>'+(p.group_name?'<span class="tag">'+esc(p.group_name)+'</span>':'')+(can('people.edit')?'<button class="btn sm ghost" data-edit="'+p.id+'">تعديل</button>':'')+(can('people.delete')?'<button class="btn sm del" data-del="'+p.id+'">'+(confirmId===p.id?'تأكيد الحذف':'حذف')+'</button>':'')+'</div>'}).join('');
 return h+'</div>';
}
function sessCounts(){var m=attMap(),o={};S.sessions.forEach(function(s){var x=m[s.id]||{};o[s.id]=Object.keys(x).filter(function(k){return x[k]}).length});return o}
function rateTxt(id,ss,m){return ss.length?' — حضر '+ss.filter(function(s){return m[s.id][id]}).length+' من '+ss.length+' اجتماع':''}
function att(){
 var s=S.sessions.find(function(x){return x.meeting_date===sel&&x.title===selTitle}),m=(s&&attMap()[s.id])||{};
 var c=S.people.filter(function(p){return m[p.id]}).length,ok=can('attendance.record'),dis=ok?'':' disabled',titles=[];
 S.sessions.forEach(function(x){if(titles.indexOf(x.title)<0)titles.push(x.title)});
 var h='<div class="card"><h2>تسجيل الحضور</h2><div class="row"><input type="date" id="dt" value="'+sel+'"><input id="tt" list="tl" maxlength="80" value="'+esc(selTitle)+'" placeholder="اسم الاجتماع"></div><datalist id="tl">'+titles.map(function(t){return '<option value="'+esc(t)+'">'}).join('')+'</datalist><div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"><button class="btn ghost sm" id="td">اليوم</button>'+(ok?'<button class="btn ghost sm" id="allp">الكل حاضر</button><button class="btn ghost sm" id="nonep">مسح الكل</button>':'')+'</div><div class="alert" id="cnt" style="background:var(--bg);color:var(--ink)">'+(s?'':'اجتماع جديد: ')+'حاضر: '+c+' من '+S.people.length+'</div>';
 if(!S.people.length)h+='<div class="empty">أضف الأسماء أولاً.</div>';
 h+=S.people.map(function(p){return '<label class="item"><input type="checkbox" class="chk" data-a="'+p.id+'" '+(m[p.id]?'checked':'')+dis+'><div class="nm"><b>'+esc(p.full_name)+'</b><small>'+esc(p.group_name||'')+'</small></div></label>'}).join('')+'</div>';
 if(s){var ab=S.people.filter(function(p){return !m[p.id]});if(ab.length)h+='<div class="card"><h2>الغائبون ('+ab.length+')</h2>'+ab.map(function(p){return '<div class="item"><div class="nm"><b>'+esc(p.full_name)+'</b></div>'+(p.phone?'<a class="btn sm ghost" href="tel:'+esc(p.phone)+'">اتصال</a>':'')+(can('followup.create')?'<button class="btn sm" data-visit="'+p.id+'">سجّل افتقاد</button>':'')+'</div>'}).join('')+'</div>'}
 var cn=sessCounts(),hs=S.sessions.slice().sort(function(a,b){return b.meeting_date.localeCompare(a.meeting_date)}).slice(0,40);
 return h+'<div class="card"><h2>اجتماعات سابقة</h2>'+(hs.length?hs.map(function(x){return '<div class="item"><div class="nm"><b>'+esc(x.title)+'</b><small>'+esc(x.meeting_date)+' — حاضر '+cn[x.id]+' من '+S.people.length+'</small></div><button class="btn sm ghost" data-go="'+x.id+'">فتح</button></div>'}).join(''):'<div class="empty">لا توجد اجتماعات مسجّلة.</div>')+'</div>';
}
var KIND={visit:'زيارة',call:'اتصال',message:'رسالة'};
function visits(pre){
 var h='';
 if(can('followup.create'))h+='<div class="card"><h2>تسجيل افتقاد</h2><select id="vp"><option value="">اختر الاسم</option>'+S.people.map(function(p){return '<option value="'+p.id+'"'+(p.id===pre?' selected':'')+'>'+esc(p.full_name)+'</option>'}).join('')+'</select><div class="row"><input type="date" id="vd" value="'+today()+'"><select id="vt"><option value="visit">زيارة</option><option value="call">اتصال</option><option value="message">رسالة</option></select></div><textarea id="vn" rows="3" maxlength="1000" placeholder="ماذا دار؟ وما المطلوب في المرة القادمة؟"></textarea><button class="btn" id="saveV">حفظ الافتقاد</button></div>';
 h+='<div class="card"><h2>آخر الافتقادات</h2>';
 var l=S.visits.slice(0,60);if(!l.length)h+='<div class="empty">لم يُسجَّل افتقاد بعد.</div>';
 return h+l.map(function(v){var ok=can('followup.delete_any')||(v.created_by===me.id&&can('followup.delete_own'));return '<div class="item"><div class="nm"><b>'+esc(pname(v.person_id))+'</b><small>'+esc(v.follow_up_date)+' — '+KIND[v.kind]+(who(v.created_by)?' — بواسطة '+esc(who(v.created_by)):'')+(v.note?' — '+esc(v.note):'')+'</small></div>'+(ok?'<button class="btn sm del" data-dv="'+v.id+'">'+(confirmId===v.id?'تأكيد':'حذف')+'</button>':'')+'</div>'}).join('')+'</div>';
}
function sentence(l){
 var f=l.actor_gender==='female',d=l.details||{},t=l.entity_type,a=l.action,L=l.entity_label||'',w=l.actor_id?(f?'قامت الخادمة ':'قام الخادم ')+l.actor_name:'النظام';
 if(t==='profile'&&!l.actor_id)return 'تم إنشاء حساب الخادم '+L+'.';
 if(t==='person')return w+' '+({create:'بإضافة المخدوم ',update:'بتعديل بيانات المخدوم ',delete:'بحذف المخدوم ',restore:'باسترجاع المخدوم '}[a]||'بتغيير المخدوم ')+L+'.';
 if(t==='follow_up')return w+' '+({create:'بإضافة افتقاد ',update:'بتعديل افتقاد ',delete:'بحذف افتقاد ',restore:'باسترجاع افتقاد '}[a]||'بتغيير افتقاد ')+'للمخدوم '+L+'.';
 if(t==='attendance_session')return w+' بتسجيل حضور '+L+' بتاريخ '+(d.date||'')+' (حاضر '+d.present+' من '+d.total+').';
 if(t==='profile')return w+' '+(a==='create'?'بإنشاء حساب الخادم ':d.password_reset?'بإعادة تعيين كلمة سر الخادم ':d.active_changed?(d.is_active?'بتفعيل حساب الخادم ':'بتعطيل حساب الخادم '):d.role_changed?'بتغيير دور الخادم ':d.perms_changed?'بتعديل صلاحيات الخادم ':'بتحديث حساب الخادم ')+L+'.';
 return w+' بعملية '+a+'.';
}
function genPw(){var c='abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789',a=new Uint32Array(12),o='';crypto.getRandomValues(a);for(var i=0;i<12;i++)o+=c[a[i]%c.length];return o}
function mine(){return '<div class="card"><h2>حسابي</h2><p>'+esc(me.full_name)+' — <span dir="ltr">'+esc(me.email||'')+'</span></p><h2 style="font-size:16px">تغيير كلمة السر</h2><input id="p1" type="password" dir="ltr" autocomplete="new-password" placeholder="كلمة السر الجديدة (8 حروف على الأقل)"><input id="p2" type="password" dir="ltr" autocomplete="new-password" placeholder="أعد كتابتها"><button class="btn" id="chgPw">تغيير</button></div>'}
async function callAdmin(body){var r=await sb.functions.invoke('admin-users',{body:body}),d=r.data;if(r.error||!d||d.error)throw new Error((d&&d.error)||(r.error&&r.error.message)||'خطأ غير معروف');return d}
var PERMS=[['people.delete','حذف المخدومين'],['followup.edit_any','تعديل أي افتقاد'],['followup.delete_any','حذف أي افتقاد'],['data.import','النسخ الاحتياطي والاستيراد']];
function users(){
 var list=S.profiles.slice().sort(function(a,b){return (a.full_name||'').localeCompare(b.full_name||'','ar')}),e=list.find(function(x){return x.id===userEdit}),h='';
 if(e){var self=e.id===me.id,ex=e.extra_permissions||[];
  h+='<div class="card"><h2>تعديل حساب: '+esc(e.full_name)+'</h2><input id="un" maxlength="120" value="'+esc(e.full_name)+'" placeholder="الاسم الكامل"><div class="row"><select id="ug"><option value="male"'+(e.gender==='male'?' selected':'')+'>ذكر (الخادم)</option><option value="female"'+(e.gender==='female'?' selected':'')+'>أنثى (الخادمة)</option></select><select id="ur"'+(self?' disabled':'')+'><option value="servant"'+(e.role_key==='servant'?' selected':'')+'>خادم (صلاحيات عادية)</option><option value="admin"'+(e.role_key==='admin'?' selected':'')+'>مسؤول</option></select></div><label class="item"><input type="checkbox" class="chk" id="ua"'+(e.is_active?' checked':'')+(self?' disabled':'')+'><div class="nm"><b>الحساب مفعّل</b><small>تعطيله يمنعه من الدخول وقراءة أي بيانات</small></div></label>'+(self?'<div class="alert">لا يمكنك تغيير دورك أو تعطيل حسابك بنفسك.</div>':'')+(e.role_key==='admin'?'':'<b>صلاحيات إضافية (بجانب صلاحيات الخادم العادية)</b>'+PERMS.map(function(p){return '<label class="item"><input type="checkbox" class="chk" data-up="'+p[0]+'"'+(ex.indexOf(p[0])>-1?' checked':'')+'><div class="nm">'+p[1]+'</div></label>'}).join(''))+'<b>إعادة تعيين كلمة السر</b><div class="row" style="margin-top:6px"><input id="rpw" dir="ltr" value="'+genPw()+'"><button class="btn ghost" id="rsU" style="flex:0 0 auto">تعيين</button></div><div style="margin-top:8px"><button class="btn" id="saveU">حفظ</button> <button class="btn ghost" id="cancelU">إلغاء</button></div></div>'}
 if(shownPw)h+='<div class="card"><h2>تم بنجاح</h2><div class="alert">بيانات الدخول تظهر هنا الآن فقط. سلّمها للخادم، واطلب منه تغيير كلمة السر من تبويب «حسابي».</div><p><b>'+esc(shownPw.name||'')+'</b></p><p dir="ltr" style="text-align:right">'+esc(shownPw.email||'')+'<br><b>'+esc(shownPw.password)+'</b></p><button class="btn ghost" id="hidePw">إخفاء</button></div>';
 if(!e)h+='<div class="card"><h2>إضافة خادم جديد</h2><input id="nnm" maxlength="120" placeholder="الاسم الكامل"><input id="nem" type="email" dir="ltr" placeholder="البريد الإلكتروني"><select id="ngd"><option value="male">ذكر (الخادم)</option><option value="female">أنثى (الخادمة)</option></select><div class="row"><input id="npw" dir="ltr" value="'+genPw()+'"><button class="btn ghost" id="genPw" style="flex:0 0 auto">توليد</button></div><button class="btn" id="mkU">إنشاء الحساب</button></div>';
 h+='<div class="card"><h2>الخدام ('+list.length+')</h2><p style="color:var(--mute)">لإضافة خادم جديد أنشئ حسابه من لوحة Supabase، وسيظهر هنا تلقائيًا ثم تضبط اسمه وصلاحياته من هنا.</p>';
 return h+list.map(function(p){return '<div class="item"><div class="nm"><b>'+esc(p.full_name)+(p.id===me.id?' (أنت)':'')+'</b><small dir="ltr" style="display:block;text-align:right">'+esc(p.email||'')+'</small></div>'+(p.role_key==='admin'?'<span class="tag">مسؤول</span>':'')+(p.is_active?'':'<span class="tag" style="color:var(--danger)">معطّل</span>')+'<button class="btn sm ghost" data-ue="'+p.id+'">تعديل</button></div>'}).join('')+'</div>';
}
function logv(){
 var h='<div class="card"><h2>سجل النشاط</h2>';if(!S.logs.length)h+='<div class="empty">لا توجد أنشطة بعد.</div>';
 return h+S.logs.map(function(l){return '<div class="item"><div class="nm"><b>'+esc(sentence(l))+'</b><small>'+esc(new Date(l.occurred_at).toLocaleString('ar-EG'))+'</small></div></div>'}).join('')+'</div>';
}
function data(){
 var h='<div class="card"><h2>نسخة احتياطية</h2><p>التصدير ينزّل ملف JSON بكل الأسماء والحضور والافتقاد.</p><button class="btn" id="exp">تنزيل نسخة</button></div><div class="card"><h2>نقل البيانات القديمة</h2><p>يستورد بيانات النسخة القديمة (v1) إلى القاعدة المشتركة. الأسماء والافتقادات المكررة تُتجاهل ولا يُكتب فوق شيء.</p>';
 var ls=null;try{ls=localStorage.getItem('service_followup_v1')}catch(e){}
 if(ls&&!legacy)h+='<div class="alert">وُجدت بيانات قديمة على هذا المتصفح. <button class="btn sm" id="useLs">مراجعتها</button></div>';
 h+='<label class="btn ghost" style="display:inline-block">اختيار ملف نسخة قديمة<input type="file" id="imp" accept=".json,application/json" hidden></label>';
 if(legacy){var p=legacy.people||[];h+='<div style="margin-top:10px"><b>للمراجعة:</b> '+p.length+' اسم، '+Object.keys(legacy.att||{}).length+' يوم حضور، '+(legacy.visits||[]).length+' افتقاد.<div style="max-height:140px;overflow:auto;margin:8px 0;color:var(--mute)">'+p.slice(0,80).map(function(x){return esc(x.name)}).join('، ')+(p.length>80?'…':'')+'</div><button class="btn" id="doImp">تأكيد الاستيراد</button> <button class="btn ghost" id="noImp">إلغاء</button></div>'}
 return h+'<div id="msg" class="empty"></div></div>';
}

/* ---------- الأحداث ---------- */
function val(id){return document.getElementById(id).value}
async function onClick(e){
 var d=e.target.dataset,id=e.target.id;
 try{
 if(id==='saveP'){
  var n=val('fn').trim();if(n.length<2){toast('اكتب الاسم (حرفان على الأقل).');return}
  var rec={full_name:n,phone:val('fp').trim()||null,group_name:val('fg').trim()||null,notes:val('fnote').trim()||null},r;
  e.target.disabled=true;
  if(editId){r=await sb.from('people').update(rec).eq('id',editId).eq('version',editVer).select();if(!r.error&&!r.data.length){toast('تم تعديل هذا الاسم من خادم آخر. حُدّثت البيانات، راجعها وأعد المحاولة.');editId=null;await loadOne('people');paint(true);return}}
  else r=await sb.from('people').insert(rec).select();
  e.target.disabled=false;if(r.error){err(r.error);return}
  editId=null;await loadOne('people');paint(true);toast('تم الحفظ.');
 }
 else if(id==='cancelP'){editId=null;paint(true)}
 else if(d.edit){var p=S.people.find(function(x){return x.id===d.edit});editId=d.edit;editVer=p.version;paint(true);window.scrollTo(0,0)}
 else if(d.del){if(confirmId===d.del){var r2=await sb.from('people').update({deleted_at:new Date().toISOString()}).eq('id',d.del);confirmId=null;if(r2.error)err(r2.error);else await loadOne('people')}else confirmId=d.del;paint(true)}
 else if(d.visit){tab='visits';paint(true,d.visit)}
 else if(id==='saveV'){
  var pid=val('vp');if(!pid){toast('اختر الاسم أولاً.');return}
  e.target.disabled=true;
  var r3=await sb.from('follow_up_records').insert({person_id:pid,follow_up_date:val('vd')||today(),kind:val('vt'),note:val('vn').trim()||null});
  e.target.disabled=false;if(r3.error){err(r3.error);return}
  await loadOne('visits');paint(true);toast('تم حفظ الافتقاد.');
 }
 else if(d.dv){if(confirmId===d.dv){var r4=await sb.from('follow_up_records').update({deleted_at:new Date().toISOString()}).eq('id',d.dv);confirmId=null;if(r4.error)err(r4.error);else await loadOne('visits')}else confirmId=d.dv;paint(true)}
 else if(id==='exp'){
  var out={version:2,exported_at:new Date().toISOString(),people:S.people,sessions:S.sessions,records:S.records,visits:S.visits};
  var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(out)],{type:'application/json'}));a.download='service-backup-'+today()+'.json';document.body.appendChild(a);a.click();a.remove();
 }
 else if(id==='genPw'){document.getElementById('npw').value=genPw()}
 else if(id==='hidePw'){shownPw=null;paint(true)}
 else if(id==='mkU'){
  var em=val('nem').trim().toLowerCase(),nn=val('nnm').trim(),pw=val('npw');
  if(!nn||!/^\S+@\S+\.\S+$/.test(em)||pw.length<8){toast('اكتب الاسم وإيميلًا صحيحًا وكلمة سر 8 حروف على الأقل.');return}
  e.target.disabled=true;
  try{await callAdmin({action:'create',email:em,full_name:nn,gender:val('ngd'),password:pw});shownPw={name:nn,email:em,password:pw};await loadOne('profiles');paint(true)}
  catch(x){toast('تعذّر إنشاء الحساب: '+x.message)}
  e.target.disabled=false;
 }
 else if(id==='rsU'){
  var np=val('rpw'),tu=S.profiles.find(function(x){return x.id===userEdit});
  if(np.length<8){toast('كلمة السر 8 حروف على الأقل.');return}
  e.target.disabled=true;
  try{await callAdmin({action:'reset_password',user_id:userEdit,password:np});shownPw={name:tu.full_name,email:tu.email,password:np};userEdit=null;paint(true)}
  catch(x){toast('تعذّر تغيير كلمة السر: '+x.message)}
  e.target.disabled=false;
 }
 else if(id==='chgPw'){
  var a1=val('p1'),a2=val('p2');
  if(a1.length<8||a1!==a2){toast('كلمتا السر غير متطابقتين، أو أقل من 8 حروف.');return}
  var rp2=await sb.auth.updateUser({password:a1});if(rp2.error){err(rp2.error);return}
  document.getElementById('p1').value='';document.getElementById('p2').value='';toast('تم تغيير كلمة السر.');
 }
 else if(d.ue){userEdit=d.ue;paint(true);window.scrollTo(0,0)}
 else if(id==='cancelU'){userEdit=null;paint(true)}
 else if(id==='saveU'){
  var nm=val('un').trim();if(!nm){toast('اكتب الاسم.');return}
  var ue=S.profiles.find(function(x){return x.id===userEdit}),upd={full_name:nm,gender:val('ug')};
  if(userEdit!==me.id){upd.role_key=val('ur');upd.is_active=document.getElementById('ua').checked}
  upd.extra_permissions=(upd.role_key||ue.role_key)==='admin'?[]:[].slice.call(document.querySelectorAll('[data-up]:checked')).map(function(x){return x.dataset.up});
  e.target.disabled=true;var ru=await sb.from('profiles').update(upd).eq('id',userEdit).select();e.target.disabled=false;
  if(ru.error){err(ru.error);return}
  if(!ru.data.length){toast('لم يتم الحفظ. تأكد من صلاحياتك.');return}
  userEdit=null;await loadOne('profiles');paint(true);toast('تم حفظ الحساب.');
 }
 else if(id==='td'){sel=today();paint(true)}
 else if(d.go){var gs=S.sessions.find(function(x){return x.id===d.go});if(gs){sel=gs.meeting_date;selTitle=gs.title;paint(true);window.scrollTo(0,0)}}
 else if(id==='allp'||id==='nonep'){var pr=id==='allp';e.target.disabled=true;var rb=await sb.rpc('save_attendance',{p_date:sel,p_title:selTitle,p_changes:S.people.map(function(p){return{person_id:p.id,present:pr}})});e.target.disabled=false;if(rb.error){err(rb.error);return}if(rb.data)mySess[rb.data]=1;await Promise.all([loadOne('sessions'),loadOne('records')]);paint(true)}
 else if(id==='useLs'){try{legacy=JSON.parse(localStorage.getItem('service_followup_v1'));paint(true)}catch(x){toast('البيانات المحلية غير صالحة.')}}
 else if(id==='noImp'){legacy=null;paint(true)}
 else if(id==='doImp'){e.target.disabled=true;await importLegacy();e.target.disabled=false}
 }catch(x){err(x)}
}
async function onChange(e){
 var t=e.target;
 try{
 if(t.dataset.a){
  var r=await sb.rpc('save_attendance',{p_date:sel,p_title:selTitle,p_changes:[{person_id:t.dataset.a,present:t.checked}]});
  if(r.error){t.checked=!t.checked;err(r.error);return}if(r.data)mySess[r.data]=1;
  var c=document.querySelectorAll('.chk:checked').length;document.getElementById('cnt').textContent='حاضر: '+c+' من '+S.people.length;
  await Promise.all([loadOne('sessions'),loadOne('records')]);
 }
 else if(t.id==='dt'){sel=t.value||today();paint(true)}
 else if(t.id==='tt'){selTitle=(t.value.trim()||'الاجتماع').slice(0,80);paint(true)}
 else if(t.id==='imp'&&t.files[0]){var rd=new FileReader();rd.onload=function(){try{var o=JSON.parse(rd.result);if(!o.people)throw 0;if(o.version===2)throw 1;legacy=o;paint(true)}catch(x){toast(x===1?'هذه نسخة جديدة (v2) وليست نسخة قديمة.':'الملف غير صالح.')}};rd.readAsText(t.files[0])}
 }catch(x){err(x)}
}
function onInput(e){if(e.target.id==='q'){var v=e.target.value;paint(true);var q=document.getElementById('q');q.value=v;q.focus();q.setSelectionRange(v.length,v.length)}}

/* ---------- الاستيراد ---------- */
function msg(t){var m=document.getElementById('msg');if(m)m.textContent=t}
async function importLegacy(){
 var P=(legacy.people||[]).filter(function(x){return x&&x.id&&x.name&&String(x.name).trim().length>=2});
 var skipped=(legacy.people||[]).length-P.length,newP=0,newV=0,i;
 msg('جارٍ استيراد الأسماء…');
 for(i=0;i<P.length;i+=100){
  var rows=P.slice(i,i+100).map(function(x){return{full_name:String(x.name).trim().slice(0,120),phone:x.phone?String(x.phone).slice(0,20):null,group_name:x.group?String(x.group).slice(0,80):null,notes:x.note?String(x.note).slice(0,1000):null,legacy_id:'v1:'+x.id}});
  var r=await sb.from('people').upsert(rows,{onConflict:'legacy_id',ignoreDuplicates:true}).select('id');
  if(r.error){msg('توقف الاستيراد عند الأسماء: '+r.error.message);return}newP+=r.data.length}
 var idm={},ids=P.map(function(x){return 'v1:'+x.id});
 for(i=0;i<ids.length;i+=100){var g=await sb.from('people').select('id,legacy_id').in('legacy_id',ids.slice(i,i+100));if(g.error){msg('تعذّر القراءة: '+g.error.message);return}g.data.forEach(function(x){idm[x.legacy_id]=x.id})}
 var KM={'زيارة':'visit','اتصال':'call','رسالة':'message'};
 var V=(legacy.visits||[]).filter(function(v){return v&&v.id&&idm['v1:'+v.pid]&&/^\d{4}-\d\d-\d\d$/.test(v.date||'')});
 msg('جارٍ استيراد الافتقاد…');
 for(i=0;i<V.length;i+=100){
  var vr=V.slice(i,i+100).map(function(v){return{person_id:idm['v1:'+v.pid],follow_up_date:v.date,kind:KM[v.type]||'visit',note:v.note?String(v.note).slice(0,1000):null,legacy_id:'v1:'+v.id}});
  var r2=await sb.from('follow_up_records').upsert(vr,{onConflict:'legacy_id',ignoreDuplicates:true}).select('id');
  if(r2.error){msg('توقف الاستيراد عند الافتقاد: '+r2.error.message);return}newV+=r2.data.length}
 var dates=Object.keys(legacy.att||{}).filter(function(d){return /^\d{4}-\d\d-\d\d$/.test(d)}),nd=0;
 msg('جارٍ استيراد الحضور…');
 for(i=0;i<dates.length;i++){
  var ch=[];Object.keys(legacy.att[dates[i]]).forEach(function(k){if(idm['v1:'+k])ch.push({person_id:idm['v1:'+k],present:!!legacy.att[dates[i]][k]})});
  if(!ch.length)continue;var r3=await sb.rpc('save_attendance',{p_date:dates[i],p_title:'الاجتماع',p_changes:ch});
  if(r3.error){msg('توقف الاستيراد عند الحضور: '+r3.error.message);return}nd++}
 await loadAllData();legacy=null;paint(true);msg('تم الاستيراد: '+newP+' اسم جديد، '+newV+' افتقاد جديد، '+nd+' يوم حضور. المكرر تم تجاهله'+(skipped?'، و'+skipped+' اسم غير صالح تم تخطيه.':'.'));
}

/* ---------- البداية ---------- */
sb.auth.getSession().then(function(r){if(r.data&&r.data.session)start();else loginView()}).catch(function(){loginView('لا يوجد اتصال بالإنترنت.')});
})();
