// 소곤 서버 연결 — Firebase 실시간 DB(compat)와 같은 사용법(ref/on/once/set/update/push/remove/transaction/onDisconnect).
// 앱 코드는 그대로 두고 이 파일이 이 PC의 소곤 서버(WebSocket)와 통신한다.
(function(){
  // 기존 앱 주소(github.io)에서 열면 이 PC 서버(Tailscale 주소)로 붙음. 서버 주소에서 열면 같은 곳.
  const SERVER=/github\.io$/i.test(location.hostname)?"https://ymx-hmpark.tail2a33bf.ts.net":"";
  const TK="sogon_token";
  const S={server:SERVER,token(){try{return localStorage.getItem(TK)||"";}catch(e){return "";}},setToken(t){try{if(t)localStorage.setItem(TK,t);else localStorage.removeItem(TK);}catch(e){}},
    url(p){return SERVER+p;},headers(h){h=h||{};const t=S.token();if(t)h.Authorization="Bearer "+t;return h;}};
  window.SOGON=S;
  // 서버가 주는 첨부 주소(/f/…)를 서버 절대 주소로
  function fix(v){if(!SERVER)return v;if(typeof v==="string")return v.indexOf("/f/")===0?SERVER+v:v;if(Array.isArray(v))return v.map(fix);if(v&&typeof v==="object"){const o={};for(const k in v)o[k]=fix(v[k]);return o;}return v;}
  const PC="-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz";let lastT=0,lastR=[],offset=0; // offset: 서버 시각 - 이 기기 시각
  function pushId(){let now=Date.now()+offset;const dup=now===lastT;lastT=now;const tc=[];for(let i=7;i>=0;i--){tc[i]=PC.charAt(now%64);now=Math.floor(now/64);}let id=tc.join("");
    if(!dup){for(let i=0;i<12;i++)lastR[i]=Math.floor(Math.random()*64);}else{let i;for(i=11;i>=0&&lastR[i]===63;i--)lastR[i]=0;if(i>=0)lastR[i]++;}
    for(let i=0;i<12;i++)id+=PC.charAt(lastR[i]);return id;}
  const INT=/^-?(0|[1-9]\d{0,9})$/;
  function keyCmp(a,b){const ia=INT.test(a),ib=INT.test(b);if(ia&&ib)return +a-+b;if(ia)return -1;if(ib)return 1;return a<b?-1:a>b?1:0;}
  const norm=p=>String(p||"").split("/").filter(Boolean).join("/");

  // ---- 연결 ----
  let ws=null,open=false,retry=0,reqN=0,subN=0;
  const pend=new Map();      // r -> {msg,ok,no}  (응답 받을 때까지 보관, 재연결 시 다시 보냄)
  const subsById=new Map();  // id -> {p,q,cb}
  const odSet=new Set();
  const listeners=new Set();
  function url(){const base=SERVER?SERVER.replace(/^http/,"ws"):((location.protocol==="https:"?"wss://":"ws://")+location.host);const t=S.token();return base+"/ws"+(t?"?t="+encodeURIComponent(t):"");}
  function raw(o){if(open)try{ws.send(JSON.stringify(o));}catch(e){}}
  function connect(){
    try{ws=new WebSocket(url());}catch(e){return later();}
    ws.onopen=()=>{open=true;retry=0;
      subsById.forEach((s,id)=>raw({t:"sub",id,p:s.p,q:s.q}));
      odSet.forEach(p=>raw({t:"od",p}));
      pend.forEach(x=>raw(x.msg));
      listeners.forEach(f=>{try{f(true);}catch(e){}});};
    ws.onmessage=ev=>{let m;try{m=JSON.parse(ev.data);}catch(e){return;}
      if(m.t==="hello"){offset=m.now-Date.now();return;}
      if(m.t==="purged"){window.dispatchEvent(new Event("sogon-purged"));return;}
      if(m.t==="v"){const s=subsById.get(m.id);if(s){s.last=fix(m.v);s.cb(new Snap(s.key,s.last));}}
      else if(m.t==="r"){const x=pend.get(m.r);if(!x)return;pend.delete(m.r);if("v" in m)m.v=fix(m.v);if(m.err)x.no(new Error(m.err));else x.ok(m);}};
    ws.onclose=ev=>{const was=open;open=false;listeners.forEach(f=>{try{f(false);}catch(e){}});
      if(ev&&ev.code===1006&&!was&&retry>2){fetch(S.url("/api/me"),{headers:S.headers()}).then(r=>{if(r.status===401)location.reload();}).catch(()=>{});}
      later();};
    ws.onerror=()=>{};
  }
  function later(){retry++;setTimeout(connect,Math.min(10000,500*Math.pow(1.6,retry)));}
  function req(o){return new Promise((ok,no)=>{const r=++reqN;o.r=r;pend.set(r,{msg:o,ok,no});raw(o);});}
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&ws&&ws.readyState>1){retry=0;}});

  // ---- 내 화면 먼저 반영 ----
  const clone=v=>v==null?null:JSON.parse(JSON.stringify(v));
  function putIn(root,parts,val){if(!parts.length)return val;let r=(root&&typeof root==="object")?root:{};const top=r;let n=r;for(let i=0;i<parts.length-1;i++){if(n[parts[i]]==null||typeof n[parts[i]]!=="object")n[parts[i]]={};n=n[parts[i]];}if(val==null)delete n[parts[parts.length-1]];else n[parts[parts.length-1]]=clone(val);return top;}
  function getIn(v,parts){for(const k of parts){if(v==null||typeof v!=="object")return null;v=v[k];}return v===undefined?null:v;}
  function applyQ(v,q){if(!q||v==null||typeof v!=="object")return v;let ks=Object.keys(v).sort(keyCmp);if(q.startAt!=null)ks=ks.filter(k=>keyCmp(k,String(q.startAt))>=0);if(q.endAt!=null)ks=ks.filter(k=>keyCmp(k,String(q.endAt))<=0);if(q.limitToLast)ks=ks.slice(-q.limitToLast);if(q.limitToFirst)ks=ks.slice(0,q.limitToFirst);const o={};ks.forEach(k=>o[k]=v[k]);return ks.length?o:null;}
  function localWrite(writes){const hit=new Set();
    subsById.forEach(s=>{if(!("last" in s))return;const sp=s.p?s.p.split("/"):[];let v=clone(s.last),ch=false;
      for(const [p,val] of writes){const pp=p?p.split("/"):[];const n=Math.min(sp.length,pp.length);let ok=true;for(let i=0;i<n;i++)if(sp[i]!==pp[i]){ok=false;break;}if(!ok)continue;
        if(pp.length>=sp.length)v=putIn(v,pp.slice(sp.length),val);else v=clone(getIn(val,sp.slice(pp.length)));ch=true;}
      if(ch){if(v&&typeof v==="object"&&!Object.keys(v).length)v=null;s.last=applyQ(v,s.q);hit.add(s);}});
    hit.forEach(s=>{try{s.cb(new Snap(s.key,s.last));}catch(e){console.error(e);}});}

  // ---- 스냅샷 ----
  class Snap{
    constructor(key,v){this.key=key;this._v=(v===undefined?null:v);}
    val(){return this._v;}
    exists(){return this._v!==null;}
    forEach(cb){const v=this._v;if(!v||typeof v!=="object")return false;const ks=Object.keys(v).sort(keyCmp);for(const k of ks){if(cb(new Snap(k,v[k]))===true)return true;}return false;}
    child(p){let v=this._v;const ps=norm(p).split("/");for(const k of ps){if(v==null||typeof v!=="object"){v=null;break;}v=v[k];}return new Snap(ps[ps.length-1],v===undefined?null:v);}
    hasChild(p){return this.child(p).exists();}
    hasChildren(){return !!(this._v&&typeof this._v==="object"&&Object.keys(this._v).length);}
    numChildren(){return (this._v&&typeof this._v==="object")?Object.keys(this._v).length:0;}
  }

  // ---- 참조 ----
  class Ref{
    constructor(p,q){this.path=norm(p);this.q=q||null;const s=this.path.split("/");this.key=this.path?s[s.length-1]:null;this._subs=[];}
    child(p){return new Ref(this.path+"/"+p);}
    get parent(){if(!this.path)return null;const s=this.path.split("/");s.pop();return new Ref(s.join("/"));}
    get root(){return new Ref("");}
    _q(o){return new Ref(this.path,Object.assign({},this.q||{},o));}
    limitToLast(n){return this._q({limitToLast:n});}
    limitToFirst(n){return this._q({limitToFirst:n});}
    orderByKey(){return this._q({});}
    endAt(k){return this._q({endAt:k});}
    startAt(k){return this._q({startAt:k});}
    on(ev,cb){if(ev!=="value"){console.warn("지원 안 함:",ev);return cb;}const id="s"+(++subN);subsById.set(id,{p:this.path,q:this.q,cb,key:this.key});this._subs.push(id);raw({t:"sub",id,p:this.path,q:this.q});return cb;}
    off(){this._subs.forEach(id=>{subsById.delete(id);raw({t:"unsub",id});});this._subs=[];}
    once(ev){return req({t:"get",p:this.path,q:this.q}).then(m=>new Snap(this.key,m.v));}
    get(){return this.once("value");}
    set(v){v=v===undefined?null:v;localWrite([[this.path,v]]);return req({t:"set",p:this.path,v}).then(()=>{});}
    update(o){o=o||{};localWrite(Object.keys(o).map(k=>[norm(this.path+"/"+k),o[k]]));return req({t:"upd",p:this.path,v:o}).then(()=>{});}
    remove(){return this.set(null);}
    push(v){const r=this.child(pushId());if(v!==undefined){const pr=r.set(v);r.then=pr.then.bind(pr);r.catch=pr.catch.bind(pr);}return r;}
    async transaction(fn){for(let i=0;i<20;i++){const cur=(await this.once("value")).val();const nv=fn(cur===null?null:JSON.parse(JSON.stringify(cur)));if(nv===undefined)return {committed:false,snapshot:new Snap(this.key,cur)};const m=await req({t:"cas",p:this.path,old:cur,v:nv});if(m.ok)return {committed:true,snapshot:new Snap(this.key,nv)};}throw new Error("transaction 실패");}
    onDisconnect(){const p=this.path;return {remove(){odSet.add(p);raw({t:"od",p});return Promise.resolve();},cancel(){odSet.delete(p);raw({t:"odc",p});return Promise.resolve();}};}
    toString(){return location.origin+"/"+this.path;}
  }
  const db={ref:p=>new Ref(p||""),onConnection:f=>{listeners.add(f);return ()=>listeners.delete(f);}};
  let started=false;
  window.firebase={apps:[],initializeApp(){if(!started){started=true;connect();}this.apps.push({});return {};},database(){if(!started){started=true;connect();}return db;}};
})();
