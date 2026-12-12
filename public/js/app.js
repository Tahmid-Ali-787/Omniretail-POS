const $=id=>document.getElementById(id), money=n=>'$'+Number(n).toFixed(2);
const TENANT='11111111-1111-1111-1111-111111111111';
const API_HEADERS={'Content-Type':'application/json','x-tenant-id':TENANT};

// Multi-branch state
const BRANCHES_DEFAULT=[
  {id:'22222222-2222-2222-2222-222222222222', name:'Downtown Flagship'},
  {id:'22222222-2222-2222-2222-222222222223', name:'Airport Kiosk'},
  {id:'22222222-2222-2222-2222-222222222224', name:'Mall Outlet'}
];
let BRANCHES=[...BRANCHES_DEFAULT];
let BRANCH=BRANCHES[0].id;

// Hardcoded fallback catalog (used ONLY when DB is completely unreachable)
const CATALOG_DEFAULT=[
 {id:'44444444-4444-4444-4444-444444444401',sku:'PS5-001',name:'PlayStation 5',cat:'Gaming',type:'SERIALIZED',price:499.99,cost:410,stock:23,ic:'🎮',barcode:'POS000000001',barcodeSource:'INTERNAL'},
 {id:'44444444-4444-4444-4444-444444444402',sku:'IPH-16P',name:'iPhone 16 Pro',cat:'Electronics',type:'SERIALIZED',price:999,cost:820,stock:9,ic:'📱',barcode:'POS000000002',barcodeSource:'INTERNAL'},
 {id:'44444444-4444-4444-4444-444444444403',sku:'DJK-M-BLK',name:'Denim Jacket M/Black',cat:'Apparel',type:'MATRIX',price:79.5,cost:34,stock:15,ic:'🧥',barcode:'POS000000003',barcodeSource:'INTERNAL'},
 {id:'44444444-4444-4444-4444-444444444404',sku:'GME-TRD-01',name:'Used Switch (Mint)',cat:'Gaming',type:'TRADE_IN',price:210,cost:140,stock:3,ic:'🕹️',barcode:'POS000000004',barcodeSource:'INTERNAL'},
 {id:'44444444-4444-4444-4444-444444444405',sku:'BND-GAMER',name:'Gamer Starter Bundle',cat:'Gaming',type:'BUNDLE',price:589.99,cost:470,stock:5,ic:'📦',barcode:'POS000000005',barcodeSource:'INTERNAL'},
 {id:'44444444-4444-4444-4444-444444444406',sku:'DEP-MUG-04',name:'Ceramic Mug',cat:'Department',type:'STANDARD',price:12.99,cost:4.2,stock:72,ic:'☕',barcode:'POS000000006',barcodeSource:'INTERNAL'},
 {id:'44444444-4444-4444-4444-444444444407',sku:'AIR-PRO2',name:'Wireless Earbuds',cat:'Electronics',type:'SERIALIZED',price:249,cost:170,stock:2,ic:'🎧',barcode:'POS000000007',barcodeSource:'INTERNAL'},
 {id:'44444444-4444-4444-4444-444444444408',sku:'DJK-XL-IND',name:'Denim Jacket XL/Indigo',cat:'Apparel',type:'MATRIX',price:79.5,cost:34,stock:2,ic:'🧥',barcode:'POS000000008',barcodeSource:'INTERNAL'},
 {id:'d36adbbc-be30-4395-a71e-29e1c1016e89',sku:'COKE-500',name:'Coca-Cola 500ml',cat:'Beverages',type:'STANDARD',price:2.99,cost:1.2,stock:100,ic:'🥤',barcode:'049000028904',barcodeSource:'MANUFACTURER'}
];
const CATALOG=[...CATALOG_DEFAULT];

/* ── localStorage fallback (offline mode only) ── */
function loadStock(){const d=localStorage.getItem('omniStock_'+BRANCH);if(!d)return;try{const m=JSON.parse(d);CATALOG.forEach(p=>{if(m[p.sku]!==undefined)p.stock=m[p.sku]})}catch(e){}}
function saveStock(){const m={};CATALOG.forEach(p=>m[p.sku]=p.stock);localStorage.setItem('omniStock_'+BRANCH,JSON.stringify(m))}
function saveOrders(){localStorage.setItem('omniOrders_'+BRANCH,JSON.stringify(S.sales.map(s=>({...s,at:s.at.toISOString()}))))}
function loadOrders(){try{const d=localStorage.getItem('omniOrders_'+BRANCH);if(d)S.sales=JSON.parse(d).map(s=>({...s,at:new Date(s.at)}))}catch(e){}}

/* ── API helpers ── */
const apiFetch=(path,opts={})=>fetch('/api/v1'+path,{...opts,headers:{...API_HEADERS,...(opts.headers||{})}});

/* ── Audio Feedback for Barcode Scanning ── */
function playBeep(type='success'){
  try{
    const ctx=new (window.AudioContext||window.webkitAudioContext)();
    const osc=ctx.createOscillator();
    const gain=ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if(type==='success'){
      osc.type='sine';
      osc.frequency.setValueAtTime(1760, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime+0.09);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime+0.09);
    }else{
      osc.type='sawtooth';
      osc.frequency.setValueAtTime(320, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime+0.18);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime+0.18);
    }
  }catch(e){}
}

/* ── Branch management ── */
async function loadBranches(){
  try{
    const r=await apiFetch('/branches');
    if(r.ok){
      const d=await r.json();
      if(d.branches&&d.branches.length>0) BRANCHES=d.branches;
    }
  }catch(e){console.warn('Could not load branches, using defaults');}
  renderBranchDropdown();
}

function renderBranchDropdown(){
  const sel=$('branch');
  if(!sel) return;
  sel.innerHTML=BRANCHES.map(b=>`<option value="${b.id}" ${b.id===BRANCH?'selected':''}>${b.name}</option>`).join('');
}

async function onBranchChange(newBranchId){
  BRANCH=newBranchId;
  const b=BRANCHES.find(x=>x.id===BRANCH)||{name:'Branch'};
  toast(`Switched branch to: ${b.name}`);
  await loadProducts();
  await loadOrderHistory();
  await updateLiveMoney();
  const curView=document.querySelector('.nav.on')?.dataset?.v || 'overview';
  go(curView);
}

function getBranchName(branchId){
  const b=BRANCHES.find(x=>x.id===(branchId||BRANCH));
  return b?b.name:'Branch';
}

/* ── Live Sales & Money Header Update ── */
async function updateLiveMoney(){
  try{
    const r=await apiFetch(`/dashboard?branchId=${BRANCH}`);
    if(r.ok){
      const d=await r.json();
      if(d.today){
        const rev=Number(d.today.total_revenue)||0;
        const count=Number(d.today.order_count)||0;
        if($('todayRev')) $('todayRev').textContent=money(rev);
        if($('todayCount')) $('todayCount').textContent=count;
      }
    }
  }catch(e){}
}

/* ── Product & Catalog Loading (Real-time from Database) ── */
async function loadProducts(){
  try{
    const r=await apiFetch(`/products?branchId=${BRANCH}`);
    if(!r.ok)throw new Error('DB unavailable');
    const {products}=await r.json();
    CATALOG.length=0;
    products.forEach(p=>CATALOG.push({
      id:p.id, sku:p.sku, name:p.name,
      cat:p.category||'General',
      type:p.productType,
      price:Number(p.basePrice),
      cost:Number(p.costPrice||p.basePrice*0.7),
      stock:Number(p.qtyOnHand),
      ic:p.iconEmoji||'📦',
      barcode:p.barcode||'',
      barcodeSource:p.barcodeSource||'NONE',
      barcodeAssignedAt:p.barcodeAssignedAt||null,
      branchStock:p.branchStock||[]
    }));
    S.useApi=true;
  }catch(e){
    CATALOG.length=0; CATALOG_DEFAULT.forEach(p=>CATALOG.push({...p}));
    loadStock();
    S.useApi=false;
    console.warn('[OmniRetail] DB unreachable — running in offline/demo mode');
  }
  // Immediately update current view
  if($('v-pos')&&$('v-pos').classList.contains('on')) renderTiles();
  if($('v-inventory')&&$('v-inventory').classList.contains('on')) renderInv();
}

/* ── Order History Loading ── */
async function loadOrderHistory(filters={}){
  if(!S.useApi){loadOrders();return;}
  try{
    let qs=`branchId=${filters.branchId||BRANCH}&limit=300`;
    if(filters.search) qs+=`&search=${encodeURIComponent(filters.search)}`;
    if(filters.dateRange) qs+=`&dateRange=${filters.dateRange}`;
    if(filters.paymentMethod) qs+=`&paymentMethod=${filters.paymentMethod}`;
    const r=await apiFetch(`/orders?${qs}`);
    if(!r.ok)return;
    const {orders}=await r.json();
    S.sales=orders.map(o=>({
      id:o.id,
      branchId:o.branch_id,
      branchName:o.branch_name||getBranchName(o.branch_id),
      total:Number(o.grand_total),
      subtotal:Number(o.subtotal||o.grand_total*0.92),
      tax:Number(o.tax_total||o.grand_total*0.08),
      discount:Number(o.discount_total||0),
      method:o.payment_method||'CARD',
      tier:o.customer_tier||'STANDARD',
      items:o.items||[],
      at:new Date(o.created_at),
      status:o.order_state==='COMPLETED'?'Completed':'Queued',
      receipt:o.receipt_text||null
    }));
  }catch(e){console.warn('[OmniRetail] Could not load order history');}
}

async function loadDashboard(){
  if(!S.useApi)return null;
  try{
    const r=await apiFetch(`/dashboard?branchId=${BRANCH}`);
    return r.ok?await r.json():null;
  }catch(e){return null;}
}

const ini=p=>p.name.split(' ').slice(0,2).map(w=>w[0]).join('').toUpperCase();
const S={cart:[],manual:0,offline:false,sales:[],cat:'All',pay:'CARD',useApi:false};
const IC={
  h:'M3 12l9-8 9 8M5 10v10h14V10',
  p:'M4 5h16v10H4zM8 19h8',
  b:'M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7',
  o:'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  r:'M4 20V10M10 20V4M16 20v-8M22 20H2',
  u:'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8',
  t:'M20 12l-8 8-9-9V3h8zM7 7h.01',
  s:'M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6',
  bc:'M3 5v14h18V5H3zM7 8v8M9 8v8M12 8v8M14 8v3M14 13v3M17 8v8'
};
const NAV=[
  ['overview','Overview',IC.h],
  ['pos','Point of Sale',IC.p],
  ['orders','Sales & Receipts',IC.o],
  ['inventory','Inventory',IC.b],
  ['barcode','Barcode Manager',IC.bc],
  ['po','Purchase Orders',IC.o],
  ['promo','Promotions',IC.t],
  ['cust','Customers',IC.u],
  ['emp','Employees',IC.u],
  ['branch','Branches',IC.s],
  ['reports','Reports & Analytics',IC.r],
  ['notif','Notifications',IC.o]
];
$('nav').innerHTML=NAV.map(n=>`<button class="nav" data-v="${n[0]}" onclick="go('${n[0]}')"><svg viewBox="0 0 24 24"><path d="${n[2]}"/></svg><span class="lbl">${n[1]}</span></button>`).join('');

function go(v){
  document.querySelectorAll('.view').forEach(e=>e.classList.toggle('on',e.id==='v-'+v));
  document.querySelectorAll('.nav').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
  const t=(NAV.find(n=>n[0]===v)||[,''])[1];
  $('title').textContent=t;
  $('crumb').textContent='OmniRetail / '+t+' ('+getBranchName()+')';
  ({overview:renderOverview,inventory:renderInv,orders:renderOrders,reports:renderReports,barcode:renderBarcodeDashboard,pos:()=>{renderTiles();renderCart()}})[v]&&({overview:renderOverview,inventory:renderInv,orders:renderOrders,reports:renderReports,barcode:renderBarcodeDashboard,pos:()=>{renderTiles();renderCart()}})[v]();
  if(v==='pos'){
    loadProducts();
    setTimeout(()=>$('q')&&$('q').focus(),100);
  } else if(v==='orders'){
    loadOrderHistory();
  } else if(v==='overview'){
    updateLiveMoney();
  } else if(v==='inventory'){
    loadProducts();
  }
}

function toast(m,bad){
  const t=document.createElement('div');
  t.className='toast'+(bad?' bad':'');
  t.textContent=m;
  $('toasts').append(t);
  setTimeout(()=>t.remove(),3400);
}
function modal(h,wide=false){
  $('mbox').className='mbox'+(wide?' wide':'');
  $('mbox').innerHTML=h;
  $('modal').classList.add('on');
}
function closeModal(){$('modal').classList.remove('on');}
function toggleTheme(){const r=document.documentElement;r.dataset.theme=r.dataset.theme==='dark'?'light':'dark';}

/* ── connectivity ── */
function setNet(s){const n=$('net');n.className='net '+(s==='Offline'?'off':s==='Synchronizing'?'sync':'');$('netTxt').textContent=s;}
function toggleOffline(){
  S.offline=!S.offline;
  setNet(S.offline?'Offline':'Online');
  toast(S.offline?'Offline — sales are safely queued on this device':'Back online',S.offline);
}
async function counters(){
  const q=(await dbGetAll(STORE_QUEUE)).length;
  $('qc').textContent=q;
  $('pc').textContent=(await dbGetAll(STORE_PARKED)).length;
  return q;
}
async function syncQueue(){
  const q=await dbGetAll(STORE_QUEUE);
  if(!q.length)return toast('Nothing pending to sync');
  if(S.offline)return toast('Go online first',1);
  setNet('Synchronizing');
  for(const c of q){await post(c).catch(()=>{});await dbDelete(STORE_QUEUE,c.id);}
  setNet('Online');
  await counters();
  toast(`Synced ${q.length} queued transaction(s)`);
  await loadProducts();
  await loadOrderHistory();
  await updateLiveMoney();
}
const post=p=>fetch('/api/v1/checkout',{method:'POST',headers:API_HEADERS,body:JSON.stringify(p)});

/* ── POS (Point of Sale) ── */
function renderTiles(){
  const q=$('q').value.toLowerCase(), cats=['All',...new Set(CATALOG.map(p=>p.cat))];
  $('chips').innerHTML=cats.map(c=>`<button class="chip ${c===S.cat?'on':''}" onclick="S.cat='${c}';renderTiles()">${c}</button>`).join('');
  const L=CATALOG.filter(p=>(S.cat==='All'||p.cat===S.cat)&&(p.name+p.sku+(p.barcode||'')).toLowerCase().includes(q));
  $('tiles').innerHTML=L.length?L.map(p=>`
    <button class="tile${p.stock<1?' oos':''}" onclick="add('${p.sku}')"${p.stock<1?' disabled':''}>
      <div class="th">${ini(p)}</div>
      <b>${p.name}</b>
      <span class="pr2">${money(p.price)}</span>
      <small>${p.sku} · ${p.stock<1?'<b style="color:var(--bad)">Out of stock</b>':p.stock<=5?'<span style="color:var(--warn)">Low: '+p.stock+' left</span>':p.stock+' in stock'}</small>
    </button>`).join(''):'<div class="empty">No products match your search.</div>';
}

function add(sku){
  const p=CATALOG.find(x=>x.sku===sku);
  if(!p)return toast('Product not found',1);
  if(p.stock<1)return handleOutOfStock(p);
  if(p.type==='SERIALIZED'){
    return modal(`<h2>Serial / IMEI Registration</h2>
      <p class="crumb">${p.name} (${p.sku}) · Available: <b>${p.stock} units</b></p>
      <label class="crumb">Serial / IMEI number</label>
      <input class="inp" id="sn" value="SN-${Math.floor(1e5+Math.random()*9e5)}" style="margin-top:6px;width:100%">
      <div style="display:flex;gap:8px;margin-top:14px">
        <button class="btn" onclick="closeModal()">Cancel</button>
        <button class="btn p" style="flex:1" onclick="push('${sku}',sn.value)">Add to cart</button>
      </div>`);
  }
  push(sku);
}

function push(sku,sn){
  const p=CATALOG.find(x=>x.sku===sku);
  if(sn!==undefined&&!sn.trim())return toast('Serial number is required',1);
  closeModal();
  const ex=!sn&&S.cart.find(i=>i.sku===sku);
  const curQty=ex?ex.qty:0;
  const otherQty=S.cart.filter(i=>i.sku===sku&&i!==ex).reduce((s,i)=>s+i.qty,0);
  if(curQty+otherQty+1>p.stock)return toast(`Only ${p.stock} unit(s) of ${p.name} in stock at this branch`,1);
  ex?ex.qty++:S.cart.push({...p,unitPrice:p.price,qty:1,serialNumber:sn,addWarranty:false,addGiftWrap:false});
  renderCart();
  flashPos();
}

function flashPos(){
  const c=$('cart');
  if(c){c.classList.remove('scan-flash');void c.offsetWidth;c.classList.add('scan-flash');}
}

const tog=(i,k)=>{S.cart[i][k]=!S.cart[i][k];renderCart();};
const qty=(i,d)=>{
  if(d>0){
    const it=S.cart[i],p=CATALOG.find(x=>x.sku===it.sku),totalInCart=S.cart.filter(x=>x.sku===it.sku).reduce((s,x)=>s+x.qty,0);
    if(totalInCart>=p.stock)return toast(`Only ${p.stock} unit(s) of ${p.name} in stock at this branch`,1);
  }
  S.cart[i].qty+=d;
  if(S.cart[i].qty<1)S.cart.splice(i,1);
  renderCart();
};
function clearCart(){S.cart=[];S.manual=0;renderCart();}

function totals(){
  const sub=S.cart.reduce((s,i)=>s+(i.unitPrice+(i.addWarranty?29.99:0)+(i.addGiftWrap?4.99:0))*i.qty,0);
  const t=$('tier').value;
  const pct=Math.max(t==='VIP'?15:t==='EMPLOYEE'?25:0,S.manual);
  const dis=+(sub*pct/100).toFixed(2);
  const tax=+((sub-dis)*.08).toFixed(2);
  return{sub,dis,tax,grand:+(sub-dis+tax).toFixed(2),pct};
}

function renderCart(){
  $('cart').innerHTML=S.cart.length?S.cart.map((i,x)=>`
    <div class="line">
      <div class="r"><div><b>${i.name}</b><div class="crumb">${i.sku}${i.barcode?' · '+i.barcode:''}${i.serialNumber?' · SN:'+i.serialNumber:''}</div></div><b>${money(i.unitPrice*i.qty)}</b></div>
      <div class="r" style="margin-top:8px">
        <div class="qty"><button onclick="qty(${x},-1)">−</button><b>${i.qty}</b><button onclick="qty(${x},1)">+</button></div>
        <div style="display:flex;gap:6px"><button class="mini ${i.addWarranty?'on':''}" onclick="tog(${x},'addWarranty')">+Warranty $29.99</button><button class="mini ${i.addGiftWrap?'on':''}" onclick="tog(${x},'addGiftWrap')">+Gift wrap</button></div>
      </div>
    </div>`).join(''):'<div class="empty">Cart is empty.<br>Scan a barcode or tap a product.</div>';
  const t=totals();
  $('sub').textContent=money(t.sub);
  $('dis').textContent='−'+money(t.dis)+(t.pct?` (${t.pct}%)`:'');
  $('tax').textContent=money(t.tax);
  $('grand').textContent=money(t.grand);
  $('pts').textContent=`Earns ${Math.floor(t.grand)} loyalty points · Branch: ${getBranchName()}`;
  counters();
}

function discountFlow(){modal(`<h2>Manual discount</h2><p class="crumb">Cashiers may apply up to 10%. Higher requires a manager PIN.</p><input class="inp" id="dp" type="number" min="0" max="100" value="10"><div style="display:flex;gap:8px;margin-top:10px"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="applyDisc()">Apply</button></div>`);}
function applyDisc(){
  const p=+dp.value;
  if(isNaN(p)||p<0||p>100)return toast('Enter a value from 0 to 100',1);
  if(p<=10){S.manual=p;closeModal();return renderCart();}
  modal(`<h2>Manager authorization</h2><p class="crumb">${p}% exceeds the cashier limit. Enter the 6-digit manager PIN (demo: 123456).</p><input class="inp" id="pin" type="password" maxlength="6" inputmode="numeric"><div style="display:flex;gap:8px;margin-top:10px"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="if(pin.value==='123456'){S.manual=${p};closeModal();renderCart();toast('Override approved')}else toast('Invalid manager PIN',1)">Authorize</button></div>`);
}
async function park(){if(!S.cart.length)return;await dbPut(STORE_PARKED,{id:'PARK-'+Date.now(),items:S.cart});S.cart=[];renderCart();toast('Sale parked');}
async function recall(){const p=await dbGetAll(STORE_PARKED);if(!p.length)return toast('No parked sales');const l=p.pop();S.cart=l.items;await dbDelete(STORE_PARKED,l.id);renderCart();}

function deductLocalStock(){
  S.cart.forEach(i=>{const p=CATALOG.find(x=>x.sku===i.sku);if(p)p.stock=Math.max(0,p.stock-i.qty);});
  if(!S.useApi)saveStock();
  renderTiles();
}

function tender(){
  if(!S.cart.length)return toast('Cart is empty',1);
  for(const i of S.cart){
    const p=CATALOG.find(x=>x.sku===i.sku);
    if(p&&i.qty>p.stock)return toast(`${p.name}: only ${p.stock} left in stock at this branch`,1);
  }
  const t=totals();
  modal(`<h2>Tender · ${money(t.grand)}</h2>
    <p class="crumb">Branch: <b>${getBranchName()}</b></p>
    <div class="pm">${[['CARD','Card'],['CASH','Cash'],['WALLET','Wallet'],['GIFT','Gift card']].map(m=>`<button class="btn ${S.pay===m[0]?'on':''}" onclick="S.pay='${m[0]}';tender()">${m[1]}</button>`).join('')}</div>
    ${S.pay==='CASH'?`<label class="crumb">Amount received</label><input class="inp" id="rec" type="number" value="${Math.ceil(t.grand)}" oninput="chg.textContent=money(Math.max(0,this.value-${t.grand}))"><div>Change due: <b id="chg">${money(Math.ceil(t.grand)-t.grand)}</b></div>`:`<p class="crumb">${S.pay==='CARD'?'Present card to terminal.':'Scan code to redeem against this sale.'}</p>`}
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" onclick="closeModal()">Back</button><button class="btn p" style="flex:1" onclick="pay()">Confirm payment</button></div>`);
}

async function pay(){
  const t=totals(), r=$('rec');
  if(S.pay==='CASH'&&+r.value<t.grand)return toast('Amount received is below the total',1);
  const tenderCash=S.pay==='CASH'?Number(r.value):t.grand;
  const changeDue=S.pay==='CASH'?Math.max(0, tenderCash - t.grand):0;

  const payload={
    id:'ORD-'+Date.now(),
    branchId:BRANCH,
    cashierId:'33333333-3333-3333-3333-333333333333',
    customerTier:$('tier').value,
    paymentMethod:S.pay==='CASH'?'CASH':'CARD',
    items:S.cart.map(i=>({...i,productId:i.id||i.sku}))
  };

  const rec={
    id:payload.id,
    branchId:BRANCH,
    branchName:getBranchName(),
    total:t.grand,
    subtotal:t.sub,
    tax:t.tax,
    discount:t.dis,
    method:S.pay,
    tier:$('tier').value,
    items:[...S.cart],
    at:new Date(),
    status:'Completed'
  };

  if(S.offline||!navigator.onLine){
    await dbPut(STORE_QUEUE,payload);
    rec.status='Queued';
    S.sales.unshift(rec);
    deductLocalStock();
    clearCart();
    await counters();
    if(!S.useApi)saveOrders();
    return showReceiptModal(rec, null, tenderCash, changeDue);
  }

  try{
    const res=await post(payload);
    const d=await res.json();
    if(!res.ok)throw new Error(d.error||'Checkout failed');
    rec.id=d.order?.id||rec.id;
    rec.receipt=d.receipt||null;
    S.sales.unshift(rec);
    
    // Clear cart immediately
    clearCart();
    
    // Sync fresh stock & dashboard numbers from DB
    if(S.useApi){
      await loadProducts();
      await loadOrderHistory();
      await updateLiveMoney();
    }else{
      deductLocalStock();
      saveOrders();
    }

    // Show styled thermal receipt slip with print capability
    showReceiptModal(d.order||rec, d.receipt, tenderCash, changeDue);
  }catch(e){
    toast(e.message,1);
  }
}

/* ══════════════════════════════════════════════════════════════
   ── RECEIPT MODAL & THERMAL PRINTING ──
   ══════════════════════════════════════════════════════════════ */
function showReceiptModal(order, receiptText, tenderCash=0, changeDue=0){
  const branchName=order.branchName||getBranchName(order.branchId);
  const items=order.items||[];
  const orderId=order.id||'ORD-1';
  const total=Number(order.grandTotal||order.total||0);
  const sub=Number(order.subtotal||total*0.92);
  const tax=Number(order.taxTotal||order.tax||total*0.08);
  const dis=Number(order.discountTotal||order.discount||0);
  const method=order.paymentMethod||order.method||'CARD';
  const dateStr=new Date(order.createdAt||order.at||Date.now()).toLocaleDateString();
  const timeStr=new Date(order.createdAt||order.at||Date.now()).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});

  modal(`
    <div style="text-align:center;margin-bottom:6px">
      <span class="pill ok" style="font-size:12px">✓ Payment Completed</span>
    </div>
    
    <div class="receipt-paper" id="activeReceiptPaper">
      <div class="rc-header">
        <div class="rc-title">OmniRetail POS</div>
        <div class="rc-store">${branchName}</div>
        <div style="font-size:10.5px;color:#666">One Platform. Every Retail Operation.</div>
        <div class="rc-meta" style="margin-top:8px"><span>Date: ${dateStr}</span><span>Time: ${timeStr}</span></div>
        <div class="rc-meta"><span>Receipt: #${orderId.slice(0,18)}</span><span>Cashier: CASHIER-01</span></div>
      </div>

      <div class="rc-items">
        ${items.length?items.map(i=>`
          <div class="rc-row">
            <span>${i.qty||1}x ${escHtml(i.name||i.product_name||'Item')}</span>
            <span>${money(Number(i.unitPrice||i.unit_price||0)*(i.qty||1))}</span>
          </div>
          ${i.serialNumber?`<div class="rc-row sub">SN: ${i.serialNumber}</div>`:''}
        `).join(''):'<div class="rc-row"><span>Sale Items</span><span>'+money(total)+'</span></div>'}
      </div>

      <div class="rc-totals">
        <div class="rc-row"><span>Subtotal</span><span>${money(sub)}</span></div>
        ${dis>0?`<div class="rc-row"><span>Discount</span><span>-${money(dis)}</span></div>`:''}
        <div class="rc-row"><span>Tax (8%)</span><span>${money(tax)}</span></div>
        <div class="rc-grand"><span>TOTAL</span><span>${money(total)}</span></div>
        <div class="rc-row" style="margin-top:4px"><span>Payment Method</span><b>${method}</b></div>
        ${method==='CASH'&&tenderCash?`
          <div class="rc-row"><span>Amount Tendered</span><span>${money(tenderCash)}</span></div>
          <div class="rc-row"><span>Change Due</span><b>${money(changeDue)}</b></div>
        `:''}
      </div>

      <div class="rc-footer">
        <div class="rc-barcode">
          <img src="/api/v1/barcode/image/${orderId.slice(0,20)}?width=240&height=48&text=false" alt="${orderId}">
          <div style="font-size:9.5px;font-family:monospace;letter-spacing:0.04em;margin-top:2px">${orderId}</div>
        </div>
        <div style="font-size:11px;color:#555">Thank you for your business!</div>
        <div style="font-size:9.5px;color:#888;margin-top:2px">Please keep receipt for warranty & returns</div>
      </div>
    </div>

    <div style="display:flex;gap:8px;margin-top:14px">
      <button class="btn" onclick="closeModal()">Close</button>
      <button class="btn p" style="flex:1" onclick="printReceiptDirect('${orderId}')">🖨 Print Receipt</button>
      <button class="btn p" style="background:#272C28" onclick="closeModal();go('pos')">+ New Sale</button>
    </div>
  `);
}

function printReceiptDirect(orderId){
  const o=S.sales.find(x=>x.id===orderId);
  const el=$('activeReceiptPaper');
  const printContent=el?el.outerHTML:'<div style="padding:20px;font-family:monospace">Receipt: '+orderId+'</div>';

  const w=window.open('','_blank','width=400,height=600');
  w.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Receipt · ${orderId}</title>
  <style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:'Courier New',Courier,monospace;background:#fff;color:#000;padding:4mm;font-size:12px;line-height:1.4}
    .receipt-paper{width:100%;max-width:80mm;margin:0 auto}
    .rc-header{text-align:center;border-bottom:1px dashed #444;padding-bottom:6px;margin-bottom:6px}
    .rc-title{font-size:15px;font-weight:bold}
    .rc-store{font-size:12px}
    .rc-meta{display:flex;justify-content:space-between;font-size:10.5px;margin:2px 0}
    .rc-items{border-bottom:1px dashed #444;padding:6px 0;margin-bottom:6px}
    .rc-row{display:flex;justify-content:space-between;padding:2px 0}
    .rc-row.sub{font-size:10px;padding-left:10px;color:#333}
    .rc-totals{border-bottom:1px dashed #444;padding-bottom:6px;margin-bottom:6px}
    .rc-grand{display:flex;justify-content:space-between;font-size:14px;font-weight:bold;padding-top:4px}
    .rc-footer{text-align:center;padding-top:6px}
    .rc-barcode{margin:6px auto;text-align:center}
    .rc-barcode img{height:36px;max-width:90%}
    @media print{
      body{padding:0}
      .no-print{display:none}
    }
  </style>
</head>
<body>
  <div class="no-print" style="text-align:center;padding:10px;background:#f5f4ef;margin-bottom:10px">
    <button onclick="window.print()" style="padding:6px 14px;font-weight:bold;cursor:pointer">🖨 Print</button>
    <button onclick="window.close()" style="margin-left:6px;padding:6px 10px;cursor:pointer">Close</button>
  </div>
  ${printContent}
  <script>window.onload=function(){window.print();}</script>
</body>
</html>`);
  w.document.close();
}

/* ══════════════════════════════════════════════════════════════
   ── BARCODE SCANNING INTEGRATION (Hardware & Manual) ──
   ══════════════════════════════════════════════════════════════ */
let hwBuffer='', hwLastTime=0;
window.addEventListener('keydown', e=>{
  if($('modal').classList.contains('on')) return;
  const now=Date.now();
  const diff=now-hwLastTime;
  hwLastTime=now;

  if(e.key==='Enter'){
    if(hwBuffer.length>=3 && diff<85){
      e.preventDefault();
      const code=hwBuffer.trim();
      hwBuffer='';
      handleBarcodeScan(code);
      return;
    }
    hwBuffer='';
  }else if(e.key.length===1){
    if(diff>120){
      hwBuffer=e.key;
    }else{
      hwBuffer+=e.key;
    }
  }
});

$('q').addEventListener('keydown', async function(e){
  if(e.key==='Enter'){
    e.preventDefault();
    const val=this.value.trim();
    if(!val)return;
    this.value='';
    await handleBarcodeScan(val);
    renderTiles();
  }
});

async function handleBarcodeScan(scannedCode){
  let product=CATALOG.find(p=>p.barcode===scannedCode);
  if(!product) product=CATALOG.find(p=>p.sku===scannedCode);

  if(!product && S.useApi){
    try{
      const r=await apiFetch(`/barcode/lookup/${encodeURIComponent(scannedCode)}?branchId=${BRANCH}`);
      if(r.ok){
        const d=await r.json();
        await loadProducts();
        product=CATALOG.find(p=>p.sku===d.product.sku);
      }
    }catch(e){}
  }

  if(!product){
    playBeep('error');
    return toast(`Unknown barcode: ${scannedCode}`,1);
  }

  // Stock check for active branch
  if(product.stock<1){
    playBeep('error');
    return handleOutOfStock(product);
  }

  // Add to cart or increment quantity
  playBeep('success');
  add(product.sku);
  toast(`✓ Scanned: ${product.name} (Stock: ${product.stock})`);
}

async function handleOutOfStock(product){
  let otherBranchText='';
  if(S.useApi){
    try{
      const r=await apiFetch(`/products/${product.id}/branch-stock`);
      if(r.ok){
        const d=await r.json();
        const avail=d.branchStock.filter(b=>b.branchId!==BRANCH && b.qtyOnHand>0);
        if(avail.length>0){
          otherBranchText=' Available at: '+avail.map(b=>`${b.branchName} (${b.qtyOnHand} units)`).join(', ');
        }else{
          otherBranchText=' (Out of stock at all branches)';
        }
      }
    }catch(e){}
  }
  toast(`⚠ ${product.name} is out of stock at ${getBranchName()}!${otherBranchText}`,1);
}

/* ══════════════════════════════════════════════════════════════
   ── OVERVIEW DASHBOARD ──
   ══════════════════════════════════════════════════════════════ */
const DAYS_FALLBACK=[['Mon',4210],['Tue',3890],['Wed',5120],['Thu',4670],['Fri',6840],['Sat',8120],['Sun',5390]];
async function renderOverview(){
  const low=CATALOG.filter(p=>p.stock<5);
  let rev=S.sales.filter(s=>s.status==='Completed').reduce((a,s)=>a+s.total,0);
  let orderCount=S.sales.length,avgOrder=orderCount?rev/orderCount:0,grossProfit=rev*0.31;
  let chartDays=DAYS_FALLBACK;

  if(S.useApi){
    const dash=await loadDashboard();
    if(dash&&dash.today){
      rev=Number(dash.today.total_revenue)||0;
      orderCount=Number(dash.today.order_count)||0;
      avgOrder=Number(dash.today.avg_order_value)||0;
      grossProfit=rev-Number(dash.today.total_tax||0)-Number(dash.today.total_discounts||0);
    }
    if(dash&&dash.weekly&&dash.weekly.length){
      chartDays=dash.weekly.map(w=>[w.day,Number(w.revenue)]);
    }
  }

  const mx=Math.max(...chartDays.map(d=>d[1]),1);
  const k=[
    ["Today's revenue",money(rev),''],
    ['Orders today',orderCount,''],
    ['Avg order value',money(avgOrder),''],
    ['Gross profit',money(grossProfit),''],
    ['Products in catalog',CATALOG.length,''],
    ['Low stock alerts',low.length,low.length?'Needs reorder':'All good']
  ];
  $('v-overview').innerHTML=`
  <div class="grid k6">${k.map(x=>`<div class="card kpi"><h3>${x[0]}</h3><b>${x[1]}</b><small class="${typeof x[2]==='string'&&x[2].startsWith('+')?'up':x[2]?'dn':''}">${x[2]}</small></div>`).join('')}</div>
  <div class="grid two" style="margin-top:14px"><div class="card"><h3>Revenue · last 7 days (${getBranchName()})</h3><div class="bars">${chartDays.map(d=>`<div><i style="height:${d[1]/mx*100}%" title="${money(d[1])}"></i>${d[0]}</div>`).join('')}</div></div>
  <div class="card"><h3>Sales by category</h3><div class="donut" style="background:conic-gradient(#526B50 0 38%,#78866A 0 66%,#B8BDA9 0 86%,#272C28 0)"></div><div class="leg"><span><i style="background:#526B50"></i>Electronics 38%</span><span><i style="background:#78866A"></i>Gaming 28%</span><span><i style="background:#B8BDA9"></i>Apparel 20%</span><span><i style="background:#272C28"></i>Department 14%</span></div></div></div>
  <div class="grid two" style="margin-top:14px"><div class="card"><h3>Recent transactions (${getBranchName()})</h3>${ordersTable(S.sales.slice(0,5))}</div>
  <div class="card"><h3>Low-stock alerts (${getBranchName()})</h3>${low.length?low.map(p=>`<div style="display:flex;justify-content:space-between;padding:7px 0"><span>${p.name}</span><span class="pill ${p.stock<1?'bad':'warn'}">${p.stock<1?'Out of stock':p.stock+' left'}</span></div>`).join(''):'<div class="empty">No alerts</div>'}</div></div>`;
}

/* ══════════════════════════════════════════════════════════════
   ── INVENTORY ──
   ══════════════════════════════════════════════════════════════ */
function renderInv(){
  const f=$('invQ')?invQ.value.toLowerCase():'',c=$('invC')?invC.value:'All',tab=S.tab||'list';
  const L=CATALOG.filter(p=>(c==='All'||p.cat===c)&&(p.name+p.sku+(p.barcode||'')).toLowerCase().includes(f));
  $('v-inventory').innerHTML=`
  <div class="tabs"><button class="${tab==='list'?'on':''}" onclick="S.tab='list';renderInv()">Products</button><button class="${tab==='mx'?'on':''}" onclick="S.tab='mx';renderInv()">Apparel matrix</button></div>`+(tab==='mx'?
  `<div class="card"><h3>Denim Jacket · Size × Color (${getBranchName()})</h3><table class="mx"><tr><th>Size</th><th>Black</th><th>Indigo</th></tr>${[['S',12,8],['M',15,4],['L',9,11],['XL',6,2]].map(r=>`<tr><td>${r[0]}</td>${[r[1],r[2]].map(n=>`<td><span class="pill ${n<5?'warn':'ok'}">${n}${n<5?' · low':''}</span></td>`).join('')}</tr>`).join('')}</table></div>`:
  `<div style="display:flex;gap:10px;margin-bottom:12px"><input class="inp" id="invQ" placeholder="Search name, SKU or barcode" value="${f}" oninput="renderInv();invQ.focus()" style="flex:1"><select class="inp" id="invC" onchange="renderInv()">${['All','Electronics','Gaming','Apparel','Department','Beverages'].map(x=>`<option ${x===c?'selected':''}>${x}</option>`).join('')}</select><button class="btn p" onclick="addProductModal()">+ Add Product</button></div>
  <div class="card"><table><thead><tr><th>Product</th><th>SKU</th><th>Barcode</th><th>Type</th><th>Cost</th><th>Price</th><th>Stock (${getBranchName()})</th><th>Status</th><th>Actions</th></tr></thead><tbody>${L.map(p=>`<tr>
    <td><div style="display:flex;align-items:center;gap:10px"><span style="font-size:18px">${p.ic||'📦'}</span>${p.name}</div></td>
    <td><code>${p.sku}</code></td>
    <td>${p.barcode?`<code style="font-weight:600;color:var(--ac)">${p.barcode}</code>`:'<span class="pill warn">None</span>'}</td>
    <td>${p.type}</td>
    <td>${money(p.cost)}</td>
    <td>${money(p.price)}</td>
    <td><b>${p.stock}</b></td>
    <td><span class="pill ${p.stock<1?'bad':p.stock<5?'warn':'ok'}">${p.stock<1?'Out of stock':p.stock<5?'Low stock':'In stock'}</span></td>
    <td><button class="btn" style="padding:4px 10px;font-size:12px" onclick="restockPrompt('${p.sku}')">Restock</button> <button class="btn" style="padding:4px 10px;font-size:12px" onclick="viewProductDetails('${p.id||p.sku}')">Details</button></td>
  </tr>`).join('')||'<tr><td colspan="9" class="empty">No products found</td></tr>'}</tbody></table></div>`);
}

function restockPrompt(sku){
  const p=CATALOG.find(x=>x.sku===sku);
  modal(`<h2>Restock · ${p.name}</h2>
    <p class="crumb">Branch: <b>${getBranchName()}</b> · Current stock: <b>${p.stock}</b> units</p>
    <label class="crumb">Quantity to add</label>
    <input class="inp" id="rsQty" type="number" min="1" value="10" style="margin-top:6px">
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" style="flex:1" onclick="doRestock('${p.id||p.sku}','${sku}')">Confirm restock</button></div>`);
}

async function doRestock(productId,sku){
  const q=parseInt(rsQty.value,10);
  if(!q||q<1)return toast('Enter a valid quantity',1);
  const p=CATALOG.find(x=>x.sku===sku);
  if(S.useApi){
    try{
      const r=await apiFetch('/inventory/restock',{method:'POST',body:JSON.stringify({branchId:BRANCH,productId,qty:q})});
      const d=await r.json();
      if(!r.ok)throw new Error(d.error||'Restock failed');
      p.stock=d.newQty;
      closeModal();
      renderInv();
      toast(`Restocked ${p.name}: now ${d.newQty} units at ${getBranchName()}`);
    }catch(e){toast(e.message,1);}
  }else{
    p.stock+=q;
    saveStock();
    closeModal();
    renderInv();
    toast(`Restocked ${p.name}: +${q} units → ${p.stock} total`);
  }
}

/* ══════════════════════════════════════════════════════════════
   ── DEDICATED SALES & RECEIPTS TRACKER PAGE ──
   ══════════════════════════════════════════════════════════════ */
let salesFilterState={search:'',branch:'ALL',dateRange:'TODAY',paymentMethod:'ALL'};

async function renderOrders(){
  const el=$('v-orders');
  el.innerHTML='<div class="empty">Loading sales records…</div>';

  await loadOrderHistory(salesFilterState);

  const totalRev=S.sales.reduce((sum,s)=>sum+s.total,0);
  const cardCount=S.sales.filter(s=>s.method==='CARD').length;
  const cashCount=S.sales.filter(s=>s.method==='CASH').length;
  const avgTicket=S.sales.length?totalRev/S.sales.length:0;

  el.innerHTML=`
  <div class="grid k6">
    <div class="card kpi"><h3>Total Sales (${salesFilterState.dateRange})</h3><b>${money(totalRev)}</b><small class="up">✓ Real-time</small></div>
    <div class="card kpi"><h3>Transactions</h3><b>${S.sales.length}</b><small>Completed</small></div>
    <div class="card kpi"><h3>Average Basket</h3><b>${money(avgTicket)}</b></div>
    <div class="card kpi"><h3>Card vs Cash</h3><b>${cardCount} / ${cashCount}</b><small>Tenders</small></div>
  </div>

  <div style="display:flex;gap:10px;margin:14px 0;flex-wrap:wrap;align-items:center">
    <input class="inp" id="salesSearch" placeholder="Search order ID, item name…" value="${salesFilterState.search}" oninput="salesFilterState.search=this.value" onkeydown="if(event.key==='Enter')renderOrders()" style="flex:1;min-width:200px">
    <select class="inp" id="salesBranch" onchange="salesFilterState.branch=this.value;renderOrders()">
      <option value="ALL" ${salesFilterState.branch==='ALL'?'selected':''}>All Branches</option>
      ${BRANCHES.map(b=>`<option value="${b.id}" ${salesFilterState.branch===b.id?'selected':''}>${b.name}</option>`).join('')}
    </select>
    <select class="inp" id="salesDate" onchange="salesFilterState.dateRange=this.value;renderOrders()">
      <option value="TODAY" ${salesFilterState.dateRange==='TODAY'?'selected':''}>Today's Sales</option>
      <option value="WEEK" ${salesFilterState.dateRange==='WEEK'?'selected':''}>Past 7 Days</option>
      <option value="MONTH" ${salesFilterState.dateRange==='MONTH'?'selected':''}>Past 30 Days</option>
      <option value="ALL" ${salesFilterState.dateRange==='ALL'?'selected':''}>All Time</option>
    </select>
    <select class="inp" id="salesMethod" onchange="salesFilterState.paymentMethod=this.value;renderOrders()">
      <option value="ALL" ${salesFilterState.paymentMethod==='ALL'?'selected':''}>All Payment Methods</option>
      <option value="CARD" ${salesFilterState.paymentMethod==='CARD'?'selected':''}>Card</option>
      <option value="CASH" ${salesFilterState.paymentMethod==='CASH'?'selected':''}>Cash</option>
    </select>
    <button class="btn p" onclick="renderOrders()">🔄 Refresh</button>
  </div>

  <div class="card">
    <table>
      <thead><tr>
        <th>Order ID</th>
        <th>Date & Time</th>
        <th>Branch</th>
        <th>Items Sold</th>
        <th>Payment</th>
        <th>Total</th>
        <th>Status</th>
        <th>Actions</th>
      </tr></thead>
      <tbody>${S.sales.length?S.sales.map(s=>`<tr>
        <td><code>${s.id.slice(0,18)}</code></td>
        <td style="font-size:12px;color:var(--tx2)">${s.at instanceof Date?s.at.toLocaleString([],{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):new Date(s.at).toLocaleString([],{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}</td>
        <td><b>${s.branchName||getBranchName(s.branchId)}</b></td>
        <td>
          <div style="font-size:12px">
            ${s.items&&s.items.length?s.items.map(it=>`${it.qty||1}x ${it.name||it.sku}`).slice(0,2).join(', ')+(s.items.length>2?` +${s.items.length-2} more`:''):'1 item'}
          </div>
        </td>
        <td><span class="pill ${s.method==='CASH'?'warn':'ok'}">${s.method}</span></td>
        <td><b style="color:var(--ac)">${money(s.total)}</b></td>
        <td><span class="pill ${s.status==='Completed'?'ok':'warn'}">${s.status}</span></td>
        <td style="white-space:nowrap">
          <button class="btn" style="padding:3px 8px;font-size:11.5px" onclick="openOrderReceipt('${s.id}')">Receipt</button>
          <button class="btn" style="padding:3px 8px;font-size:11.5px" onclick="printReceiptDirect('${s.id}')">🖨 Print</button>
        </td>
      </tr>`).join(''):'<tr><td colspan="8" class="empty">No sales match your search.</td></tr>'}</tbody>
    </table>
    <div class="pg"><span>Showing ${S.sales.length} transactions</span><span>Revenue: ${money(totalRev)}</span></div>
  </div>`;
}

function openOrderReceipt(orderId){
  const o=S.sales.find(x=>x.id===orderId);
  if(!o)return toast('Order not found',1);
  showReceiptModal(o, o.receipt);
}

function ordersTable(L){
  return L.length?`<table><thead><tr><th>Order</th><th>Time</th><th>Payment</th><th>Total</th><th>Status</th><th>Receipt</th></tr></thead><tbody>${L.map(s=>`
    <tr>
      <td><code>${s.id.slice(0,14)}</code></td>
      <td>${s.at instanceof Date?s.at.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):new Date(s.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</td>
      <td><span class="pill ${s.method==='CASH'?'warn':'ok'}">${s.method}</span></td>
      <td><b>${money(s.total)}</b></td>
      <td><span class="pill ${s.status==='Completed'?'ok':'warn'}">${s.status}</span></td>
      <td><button class="mini" onclick="openOrderReceipt('${s.id}')">View</button></td>
    </tr>`).join('')}</tbody></table>`:'<div class="empty">No orders yet.</div>';
}

/* ══════════════════════════════════════════════════════════════
   ── BARCODE MANAGEMENT DASHBOARD ──
   ══════════════════════════════════════════════════════════════ */
let bcState={filter:'ALL',search:'',category:'All',stockStatus:'ALL',selected:new Set()};

async function renderBarcodeDashboard(){
  const el=$('v-barcode');
  el.innerHTML='<div class="empty">Loading barcode data…</div>';

  let stats={totalProducts:0,withBarcode:0,withoutBarcode:0,internalBarcodes:0,manufacturerBarcodes:0,manualBarcodes:0};
  let products=[];

  if(S.useApi){
    try{
      const qs=`source=${bcState.filter}&category=${encodeURIComponent(bcState.category)}&stockStatus=${bcState.stockStatus}&branchId=${BRANCH}&search=${encodeURIComponent(bcState.search)}`;
      const [sRes,pRes]=await Promise.all([
        apiFetch('/barcode/stats'),
        apiFetch(`/barcode/products?${qs}`)
      ]);
      if(sRes.ok) stats=await sRes.json();
      if(pRes.ok){const d=await pRes.json();products=d.products||[];}
    }catch(e){console.warn('Barcode API error',e);}
  }else{
    stats.totalProducts=CATALOG.length;
    stats.withBarcode=CATALOG.filter(p=>p.barcode).length;
    stats.withoutBarcode=CATALOG.filter(p=>!p.barcode).length;
    stats.internalBarcodes=CATALOG.filter(p=>p.barcodeSource==='INTERNAL').length;
    stats.manufacturerBarcodes=CATALOG.filter(p=>p.barcodeSource==='MANUFACTURER').length;
    stats.manualBarcodes=CATALOG.filter(p=>p.barcodeSource==='MANUAL').length;
    products=CATALOG.map(p=>({
      id:p.id,sku:p.sku,barcode:p.barcode,barcodeSource:p.barcodeSource||'NONE',
      barcodeAssignedAt:p.barcodeAssignedAt,name:p.name,category:p.cat,
      basePrice:p.price,iconEmoji:p.ic,qtyOnHand:p.stock,branchStock:[]
    }));
  }

  const kpis=[
    ['Total registered',stats.totalProducts,''],
    ['With barcodes',stats.withBarcode,'ok'],
    ['Missing barcodes',stats.withoutBarcode,stats.withoutBarcode?'warn':'ok'],
    ['Internal (Code 128)',stats.internalBarcodes,'info'],
    ['Manufacturer',stats.manufacturerBarcodes,'ok'],
    ['Manual barcodes',stats.manualBarcodes,'']
  ];

  const categories=['All',...new Set(CATALOG.map(p=>p.cat))];

  el.innerHTML=`
  <div class="grid k6">${kpis.map(k=>`<div class="card kpi"><h3>${k[0]}</h3><b>${k[1]}</b>${k[2]?`<small class="${k[2]}">${k[2]==='warn'?'⚠ Missing':'✓ Registered'}</small>`:''}</div>`).join('')}</div>

  <div style="display:flex;gap:10px;margin:14px 0;flex-wrap:wrap;align-items:center">
    <input class="inp" id="bcSearch" placeholder="Search name, SKU or barcode…" value="${bcState.search}" oninput="bcState.search=this.value" onkeydown="if(event.key==='Enter')renderBarcodeDashboard()" style="flex:1;min-width:200px">
    <select class="inp" id="bcFilter" onchange="bcState.filter=this.value;renderBarcodeDashboard()">
      <option value="ALL" ${bcState.filter==='ALL'?'selected':''}>All Barcodes</option>
      <option value="HAS" ${bcState.filter==='HAS'?'selected':''}>Has Barcode</option>
      <option value="NONE" ${bcState.filter==='NONE'?'selected':''}>Missing Barcode</option>
      <option value="INTERNAL" ${bcState.filter==='INTERNAL'?'selected':''}>Internal (Code 128)</option>
      <option value="MANUFACTURER" ${bcState.filter==='MANUFACTURER'?'selected':''}>Manufacturer</option>
      <option value="MANUAL" ${bcState.filter==='MANUAL'?'selected':''}>Manual</option>
    </select>
    <select class="inp" id="bcCat" onchange="bcState.category=this.value;renderBarcodeDashboard()">
      ${categories.map(c=>`<option value="${c}" ${bcState.category===c?'selected':''}>${c}</option>`).join('')}
    </select>
    <select class="inp" id="bcStock" onchange="bcState.stockStatus=this.value;renderBarcodeDashboard()">
      <option value="ALL" ${bcState.stockStatus==='ALL'?'selected':''}>All stock levels</option>
      <option value="IN_STOCK" ${bcState.stockStatus==='IN_STOCK'?'selected':''}>In Stock (${getBranchName()})</option>
      <option value="LOW_STOCK" ${bcState.stockStatus==='LOW_STOCK'?'selected':''}>Low Stock (≤5)</option>
      <option value="OUT_OF_STOCK" ${bcState.stockStatus==='OUT_OF_STOCK'?'selected':''}>Out of Stock</option>
    </select>
    <button class="btn p" onclick="bcBulkGenerate()">⚡ Generate missing</button>
    <button class="btn" onclick="bcOpenPrintModal()">🖨 Print labels</button>
    <button class="btn p" onclick="addProductModal()">+ Add product</button>
  </div>

  <div class="card">
    <table>
      <thead><tr>
        <th style="width:36px"><input type="checkbox" id="bcSelectAll" onchange="bcToggleAll(this.checked)"></th>
        <th>Product</th>
        <th>SKU</th>
        <th>Barcode</th>
        <th>Type</th>
        <th>Barcode preview</th>
        <th>Source</th>
        <th>Branch stock (${getBranchName()})</th>
        <th>Assigned</th>
        <th>Actions</th>
      </tr></thead>
      <tbody>${products.length?products.map(p=>`<tr>
        <td><input type="checkbox" class="bc-cb" data-id="${p.id}" ${bcState.selected.has(p.id)?'checked':''} onchange="bcToggleOne('${p.id}',this.checked)"></td>
        <td><div style="display:flex;align-items:center;gap:8px"><span style="font-size:18px">${p.iconEmoji||'📦'}</span><b>${p.name}</b></div></td>
        <td><code>${p.sku}</code></td>
        <td>${p.barcode?`<code style="font-weight:600;color:var(--ac);font-size:12px">${p.barcode}</code>`:'<span class="pill warn">Missing</span>'}</td>
        <td><span class="pill">${p.barcode?(p.barcode.startsWith('POS')?'Code 128':'EAN/UPC'):'—'}</span></td>
        <td>${p.barcode?`<img class="bc-preview-img" src="/api/v1/barcode/image/${p.barcode}?width=120&height=36&text=false" alt="${p.barcode}" onclick="bcViewBarcode('${p.barcode}','${escQuotes(p.name)}')">`:'—'}</td>
        <td><span class="pill ${p.barcodeSource==='INTERNAL'?'info':p.barcodeSource==='MANUFACTURER'?'ok':p.barcodeSource==='MANUAL'?'':'warn'}">${p.barcodeSource||'NONE'}</span></td>
        <td>
          <span class="pill ${p.qtyOnHand<1?'bad':p.qtyOnHand<5?'warn':'ok'}">${p.qtyOnHand} units</span>
          <button class="mini" style="margin-left:4px" onclick="viewProductDetails('${p.id}')">All branches</button>
        </td>
        <td style="font-size:11.5px;color:var(--tx2)">${p.barcodeAssignedAt?new Date(p.barcodeAssignedAt).toLocaleDateString():'—'}</td>
        <td style="white-space:nowrap">
          ${p.barcode?`
            <button class="btn" style="padding:3px 7px;font-size:11px" onclick="bcViewBarcode('${p.barcode}','${escQuotes(p.name)}')">View</button>
            <button class="btn" style="padding:3px 7px;font-size:11px" onclick="bcDownload('${p.barcode}')">↓ SVG</button>
            <button class="btn" style="padding:3px 7px;font-size:11px" onclick="bcOpenSinglePrintModal('${p.id}')">Print</button>
            <button class="btn" style="padding:3px 7px;font-size:11px" onclick="openEditBarcodeModal('${p.id}')">Edit</button>
          `:`<button class="btn p" style="padding:3px 7px;font-size:11px" onclick="bcGenerateOne('${p.id}')">Generate</button>`}
          <button class="btn" style="padding:3px 7px;font-size:11px" onclick="viewProductDetails('${p.id}')">Info</button>
        </td>
      </tr>`).join(''):'<tr><td colspan="10" class="empty">No products match your filters.</td></tr>'}</tbody>
    </table>
    <div class="pg"><span>Showing ${products.length} products</span><span>Selected: ${bcState.selected.size} items</span></div>
  </div>`;
}

function escQuotes(s){return String(s||'').replace(/'/g,"\\'").replace(/"/g,'&quot;');}

function bcToggleAll(checked){
  document.querySelectorAll('.bc-cb').forEach(cb=>{
    cb.checked=checked;
    if(checked)bcState.selected.add(cb.dataset.id);else bcState.selected.delete(cb.dataset.id);
  });
  renderBarcodeDashboard();
}
function bcToggleOne(id,checked){
  if(checked)bcState.selected.add(id);else bcState.selected.delete(id);
  renderBarcodeDashboard();
}

async function bcGenerateOne(productId){
  if(!S.useApi)return toast('Connect to database to generate barcodes',1);
  try{
    const r=await apiFetch('/barcode/generate',{method:'POST',body:JSON.stringify({productId})});
    const d=await r.json();
    if(!r.ok)throw new Error(d.error);
    toast(`Barcode generated: ${d.barcode}`);
    await loadProducts();
    renderBarcodeDashboard();
  }catch(e){toast(e.message,1);}
}

async function bcBulkGenerate(){
  if(!S.useApi)return toast('Connect to database to generate barcodes',1);
  try{
    const r=await apiFetch('/barcode/generate-bulk',{method:'POST'});
    const d=await r.json();
    if(!r.ok)throw new Error(d.error);
    toast(`Generated ${d.newlyGenerated} new barcode(s). ${d.failed} failed.`);
    await loadProducts();
    renderBarcodeDashboard();
  }catch(e){toast(e.message,1);}
}

function bcViewBarcode(barcode,name){
  modal(`<h2>${name}</h2>
    <p class="crumb">Barcode: <b>${barcode}</b> · Code 128 Standard</p>
    <div style="text-align:center;padding:24px;background:#fff;border-radius:8px;border:1px solid var(--bd);margin:10px 0">
      <img src="/api/v1/barcode/image/${barcode}?width=340&height=110" alt="${barcode}" style="max-width:100%">
    </div>
    <div style="display:flex;gap:8px">
      <button class="btn" onclick="closeModal()">Close</button>
      <button class="btn" onclick="bcDownload('${barcode}')">↓ Download SVG</button>
      <button class="btn p" style="flex:1" onclick="closeModal();bcOpenSinglePrintModalByBarcode('${barcode}')">🖨 Print Label</button>
    </div>`);
}

async function bcDownload(barcode){
  try{
    const r=await fetch(`/api/v1/barcode/image/${barcode}?width=320&height=100`);
    const svg=await r.text();
    const blob=new Blob([svg],{type:'image/svg+xml'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download=`${barcode}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Barcode SVG downloaded');
  }catch(e){toast('Download failed',1);}
}

/* ══════════════════════════════════════════════════════════════
   ── EDIT BARCODE MODAL ──
   ══════════════════════════════════════════════════════════════ */
function openEditBarcodeModal(productId){
  const p=CATALOG.find(x=>x.id===productId);
  if(!p)return toast('Product not found',1);
  modal(`<h2>Edit Barcode</h2>
    <p class="crumb">${p.name} · SKU: <b>${p.sku}</b></p>
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:10px">
      <div>
        <label class="crumb">Barcode value</label>
        <input class="inp" id="ebVal" value="${p.barcode||''}" placeholder="e.g. POS000000001 or 012345678905" style="width:100%">
      </div>
      <div>
        <label class="crumb">Barcode source</label>
        <select class="inp" id="ebSrc" style="width:100%">
          <option value="INTERNAL" ${p.barcodeSource==='INTERNAL'?'selected':''}>INTERNAL (POS Generated)</option>
          <option value="MANUFACTURER" ${p.barcodeSource==='MANUFACTURER'?'selected':''}>MANUFACTURER (EAN / UPC / GS1)</option>
          <option value="MANUAL" ${p.barcodeSource==='MANUAL'?'selected':''}>MANUAL Entry</option>
        </select>
      </div>
    </div>
    <div style="margin:12px 0;padding:10px;background:var(--elev);border-radius:6px;font-size:12px">
      <b>Need a fresh Code 128 barcode?</b>
      <button class="btn" style="margin-top:6px;padding:4px 10px;font-size:11.5px;display:block" onclick="doRegenerateBarcode('${productId}')">⚡ Regenerate Internal Barcode</button>
    </div>
    <div style="display:flex;gap:8px;margin-top:10px">
      <button class="btn" onclick="closeModal()">Cancel</button>
      <button class="btn p" style="flex:1" onclick="saveBarcodeEdit('${productId}')">Save Barcode</button>
    </div>`);
}

async function saveBarcodeEdit(productId){
  const barcode=$('ebVal').value.trim();
  const source=$('ebSrc').value;
  if(!barcode)return toast('Barcode cannot be empty',1);
  if(!S.useApi)return toast('Connect to database to edit barcodes',1);
  try{
    const r=await apiFetch('/barcode/update',{method:'PUT',body:JSON.stringify({productId,barcode,source})});
    const d=await r.json();
    if(!r.ok)throw new Error(d.error);
    toast(`Barcode updated: ${d.barcode} (${d.source})`);
    closeModal();
    await loadProducts();
    renderBarcodeDashboard();
  }catch(e){toast(e.message,1);}
}

async function doRegenerateBarcode(productId){
  if(!S.useApi)return toast('Connect to database to regenerate barcode',1);
  try{
    const r=await apiFetch('/barcode/regenerate',{method:'POST',body:JSON.stringify({productId})});
    const d=await r.json();
    if(!r.ok)throw new Error(d.error);
    $('ebVal').value=d.barcode;
    $('ebSrc').value='INTERNAL';
    toast(`Generated new Code 128: ${d.barcode}`);
    await loadProducts();
    renderBarcodeDashboard();
  }catch(e){toast(e.message,1);}
}

/* ══════════════════════════════════════════════════════════════
   ── PRODUCT DETAILS & MULTI-BRANCH STOCK MODAL ──
   ══════════════════════════════════════════════════════════════ */
async function viewProductDetails(productId){
  const p=CATALOG.find(x=>x.id===productId||x.sku===productId);
  if(!p)return toast('Product not found',1);

  let branchRows=[{branchId:BRANCH,branchName:getBranchName(),qtyOnHand:p.stock,reorderThreshold:5}];
  if(S.useApi){
    try{
      const r=await apiFetch(`/products/${p.id}/branch-stock`);
      if(r.ok){const d=await r.json();if(d.branchStock&&d.branchStock.length)branchRows=d.branchStock;}
    }catch(e){}
  }

  const margin=p.price?(((p.price-p.cost)/p.price)*100).toFixed(1):'0.0';

  modal(`<h2>${p.name}</h2>
    <p class="crumb">SKU: <b>${p.sku}</b> · Category: <b>${p.cat}</b> · Type: <b>${p.type}</b></p>
    
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0">
      <div class="card" style="padding:12px">
        <h3 style="margin-bottom:6px">Barcode</h3>
        <b>${p.barcode||'None'}</b>
        <div style="font-size:11px;color:var(--tx2);margin-top:2px">Source: ${p.barcodeSource||'NONE'}</div>
        ${p.barcode?`<img src="/api/v1/barcode/image/${p.barcode}?width=180&height=50&text=false" style="margin-top:6px;height:36px">`:''}
      </div>
      <div class="card" style="padding:12px">
        <h3 style="margin-bottom:6px">Pricing & Margin</h3>
        <div style="display:flex;justify-content:space-between"><span>Selling Price:</span><b>${money(p.price)}</b></div>
        <div style="display:flex;justify-content:space-between"><span>Cost Price:</span><b>${money(p.cost)}</b></div>
        <div style="display:flex;justify-content:space-between;color:var(--ok)"><span>Margin:</span><b>${margin}%</b></div>
      </div>
    </div>

    <h3 style="margin:12px 0 6px">Multi-Branch Inventory Levels</h3>
    <div class="card" style="padding:0">
      <table>
        <thead><tr><th>Branch</th><th>Available Stock</th><th>Reorder Level</th><th>Status</th><th>Restock</th></tr></thead>
        <tbody>
          ${branchRows.map(b=>`<tr>
            <td><b>${b.branchName}</b>${b.branchId===BRANCH?' <span class="pill info">Current</span>':''}</td>
            <td><b>${b.qtyOnHand}</b> units</td>
            <td>${b.reorderThreshold}</td>
            <td><span class="pill ${b.qtyOnHand<1?'bad':b.qtyOnHand<=b.reorderThreshold?'warn':'ok'}">${b.qtyOnHand<1?'Out of stock':b.qtyOnHand<=b.reorderThreshold?'Low stock':'In stock'}</span></td>
            <td><button class="btn" style="padding:3px 8px;font-size:11px" onclick="closeModal();restockBranchPrompt('${p.id}','${p.name.replace(/'/g,"\\'")}','${b.branchId}','${b.branchName.replace(/'/g,"\\'")}',${b.qtyOnHand})">+ Add Stock</button></td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>

    <div style="display:flex;gap:8px;margin-top:14px">
      <button class="btn" onclick="closeModal()">Close</button>
      <button class="btn" onclick="closeModal();openEditBarcodeModal('${p.id}')">Edit Barcode</button>
      <button class="btn p" style="flex:1" onclick="closeModal();bcOpenSinglePrintModal('${p.id}')">🖨 Print Labels</button>
    </div>`, true);
}

function restockBranchPrompt(productId,name,branchId,branchName,curQty){
  modal(`<h2>Restock · ${name}</h2>
    <p class="crumb">Target Branch: <b>${branchName}</b> · Current stock: <b>${curQty}</b> units</p>
    <label class="crumb">Quantity to add</label>
    <input class="inp" id="rsQtyBranch" type="number" min="1" value="10" style="margin-top:6px">
    <div style="display:flex;gap:8px;margin-top:12px">
      <button class="btn" onclick="closeModal()">Cancel</button>
      <button class="btn p" style="flex:1" onclick="doRestockBranch('${productId}','${branchId}','${branchName.replace(/'/g,"\\'")}')">Confirm Restock</button>
    </div>`);
}

async function doRestockBranch(productId,branchId,branchName){
  const q=parseInt(rsQtyBranch.value,10);
  if(!q||q<1)return toast('Enter a valid quantity',1);
  if(S.useApi){
    try{
      const r=await apiFetch('/inventory/restock',{method:'POST',body:JSON.stringify({branchId,productId,qty:q})});
      const d=await r.json();
      if(!r.ok)throw new Error(d.error);
      toast(`Restocked ${branchName}: now ${d.newQty} units`);
      closeModal();
      await loadProducts();
      renderBarcodeDashboard();
    }catch(e){toast(e.message,1);}
  }else{
    toast(`Restocked ${branchName}: +${q} units`);
    closeModal();
  }
}

/* ══════════════════════════════════════════════════════════════
   ── BARCODE LABEL PRINTING SYSTEM ──
   ══════════════════════════════════════════════════════════════ */
function bcOpenSinglePrintModal(productId){
  const p=CATALOG.find(x=>x.id===productId);
  if(!p||!p.barcode)return toast('Product has no barcode to print',1);
  bcShowPrintOptionsModal([{id:p.id,barcode:p.barcode,name:p.name,sku:p.sku,price:p.price,stock:p.stock}]);
}

function bcOpenSinglePrintModalByBarcode(barcode){
  const p=CATALOG.find(x=>x.barcode===barcode);
  if(!p)return toast('Product not found',1);
  bcShowPrintOptionsModal([{id:p.id,barcode:p.barcode,name:p.name,sku:p.sku,price:p.price,stock:p.stock}]);
}

function bcOpenPrintModal(){
  const ids=[...bcState.selected];
  let items=[];
  if(ids.length>0){
    ids.forEach(id=>{
      const p=CATALOG.find(x=>x.id===id);
      if(p&&p.barcode)items.push({id:p.id,barcode:p.barcode,name:p.name,sku:p.sku,price:p.price,stock:p.stock});
    });
    if(!items.length)return toast('Selected products have no barcodes',1);
  }else{
    items=CATALOG.filter(p=>p.barcode).map(p=>({id:p.id,barcode:p.barcode,name:p.name,sku:p.sku,price:p.price,stock:p.stock}));
    if(!items.length)return toast('No products with barcodes found',1);
  }
  bcShowPrintOptionsModal(items);
}

function bcShowPrintOptionsModal(items){
  modal(`<h2>Print Barcode Labels</h2>
    <p class="crumb">${items.length} product(s) selected for printing</p>
    
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:10px">
      <div>
        <label class="crumb">Quantity per product</label>
        <select class="inp" id="lpQtyMode" style="width:100%" onchange="lpCustomQtyBox.style.display=this.value==='custom'?'block':'none'">
          <option value="1">1 label per product</option>
          <option value="stock">Match branch inventory stock quantity</option>
          <option value="custom">Custom quantity per product</option>
        </select>
        <div id="lpCustomQtyBox" style="display:none;margin-top:6px">
          <input class="inp" id="lpCustomQty" type="number" min="1" value="5" style="width:100%">
        </div>
      </div>

      <div>
        <label class="crumb">Label Layout / Dimensions</label>
        <select class="inp" id="lpLayout" style="width:100%">
          <option value="sheet3">Standard Sheet (3 columns, Letter/A4 grid)</option>
          <option value="thermal2x1">Thermal Label Roll (2" × 1" / 50mm × 25mm)</option>
          <option value="thermal4x2">Thermal Label Roll (4" × 2" / 100mm × 50mm)</option>
        </select>
      </div>

      <div class="card" style="padding:10px">
        <h3 style="margin-bottom:8px">Information to include on labels:</h3>
        <div class="label-opt-grid">
          <label class="label-opt-item"><input type="checkbox" id="lpIncName" checked> Product Name</label>
          <label class="label-opt-item"><input type="checkbox" id="lpIncPrice" checked> Selling Price</label>
          <label class="label-opt-item"><input type="checkbox" id="lpIncSku" checked> Product SKU</label>
          <label class="label-opt-item"><input type="checkbox" id="lpIncBranch" checked> Branch Name</label>
        </div>
      </div>
    </div>

    <div style="display:flex;gap:8px;margin-top:14px">
      <button class="btn" onclick="closeModal()">Cancel</button>
      <button class="btn p" style="flex:1" onclick="executePrintLabels(${JSON.stringify(items).replace(/"/g,'&quot;')})">🖨 Open Print Preview</button>
    </div>`);
}

function executePrintLabels(items){
  const qtyMode=$('lpQtyMode').value;
  const customQty=parseInt($('lpCustomQty')?.value||'1', 10);
  const layout=$('lpLayout').value;
  const incName=$('lpIncName').checked;
  const incPrice=$('lpIncPrice').checked;
  const incSku=$('lpIncSku').checked;
  const incBranch=$('lpIncBranch').checked;
  const branchName=getBranchName();

  closeModal();

  const labels=[];
  items.forEach(item=>{
    let count=1;
    if(qtyMode==='stock') count=Math.max(1, Number(item.stock)||1);
    else if(qtyMode==='custom') count=Math.max(1, customQty);

    for(let i=0;i<count;i++){
      labels.push({
        barcode:item.barcode,
        name:item.name,
        sku:item.sku,
        price:item.price,
        branch:branchName
      });
    }
  });

  generatePrintWindow(labels, {layout, incName, incPrice, incSku, incBranch});
}

function generatePrintWindow(labels, opts){
  const isThermal=opts.layout.startsWith('thermal');
  const isThermal2x1=opts.layout==='thermal2x1';

  const html=`<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>OmniRetail POS — Barcode Labels (${labels.length})</title>
  <style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:Arial,Helvetica,sans-serif;color:#000;background:#fff;padding:8mm}
    .sheet-grid{display:grid;grid-template-columns:repeat(3, 1fr);gap:4mm}
    .sheet-label{border:1px dashed #bbb;border-radius:4px;padding:4mm;text-align:center;page-break-inside:avoid;break-inside:avoid;display:flex;flex-direction:column;align-items:center;justify-content:center}
    .thermal-container{display:flex;flex-direction:column;align-items:center;gap:4mm}
    .thermal-label{width:${isThermal2x1?'50mm':'100mm'};height:${isThermal2x1?'25mm':'50mm'};border:1px dashed #ccc;padding:2mm;text-align:center;page-break-after:always;break-after:page;display:flex;flex-direction:column;align-items:center;justify-content:center}
    .lbl-branch{font-size:7pt;text-transform:uppercase;color:#555;letter-spacing:0.04em}
    .lbl-name{font-size:${isThermal2x1?'7.5pt':'9pt'};font-weight:700;margin:1mm 0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .lbl-barcode{margin:1mm 0;width:100%;display:flex;justify-content:center}
    .lbl-barcode img{height:${isThermal2x1?'11mm':'18mm'};max-width:96%}
    .lbl-code{font-family:monospace;font-size:${isThermal2x1?'7pt':'8pt'};font-weight:600;letter-spacing:0.08em}
    .lbl-meta{display:flex;justify-content:space-between;width:90%;font-size:${isThermal2x1?'7pt':'8.5pt'};margin-top:1mm}
    .lbl-price{font-weight:700}
    @media print{
      body{padding:0}
      .no-print{display:none!important}
      .sheet-label, .thermal-label{border:none}
    }
  </style>
</head>
<body>
  <div class="no-print" style="padding:12px;background:#f5f4ef;border:1px solid #ddd;border-radius:6px;margin-bottom:14px;display:flex;align-items:center;justify-content:space-between">
    <div>
      <b>OmniRetail POS · Barcode Labels</b>
      <span style="margin-left:10px;font-size:13px;color:#555">${labels.length} label(s) · ${opts.layout}</span>
    </div>
    <div>
      <button onclick="window.print()" style="padding:8px 18px;background:#526B50;color:#fff;border:none;border-radius:4px;font-weight:600;cursor:pointer">🖨 Print Labels</button>
      <button onclick="window.close()" style="margin-left:8px;padding:8px 14px;background:#fff;border:1px solid #ccc;border-radius:4px;cursor:pointer">Close</button>
    </div>
  </div>

  <div class="${isThermal?'thermal-container':'sheet-grid'}">
    ${labels.map(l=>`
      <div class="${isThermal?'thermal-label':'sheet-label'}">
        ${opts.incBranch?`<div class="lbl-branch">${escHtml(l.branch)}</div>`:''}
        ${opts.incName?`<div class="lbl-name">${escHtml(l.name)}</div>`:''}
        <div class="lbl-barcode">
          <img src="/api/v1/barcode/image/${l.barcode}?width=260&height=75" alt="${l.barcode}">
        </div>
        <div class="lbl-code">${l.barcode}</div>
        <div class="lbl-meta">
          ${opts.incSku?`<span>SKU: ${escHtml(l.sku)}</span>`:''}
          ${opts.incPrice?`<span class="lbl-price">$${Number(l.price).toFixed(2)}</span>`:''}
        </div>
      </div>
    `).join('')}
  </div>
</body>
</html>`;

  const w=window.open('','_blank','width=900,height=700');
  w.document.write(html);
  w.document.close();
}

function escHtml(s){
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

/* ══════════════════════════════════════════════════════════════
   ── ADD PRODUCT MODAL ──
   ══════════════════════════════════════════════════════════════ */
function addProductModal(){
  modal(`<h2>Add New Product</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px">
    <div><label class="crumb">Product name *</label><input class="inp" id="npName" placeholder="e.g. Coca-Cola 500ml" style="width:100%"></div>
    <div><label class="crumb">SKU *</label><input class="inp" id="npSku" placeholder="e.g. COKE-500" style="width:100%"></div>
    <div><label class="crumb">Category</label><input class="inp" id="npCat" value="General" style="width:100%"></div>
    <div><label class="crumb">Type</label><select class="inp" id="npType" style="width:100%"><option>STANDARD</option><option>SERIALIZED</option><option>MATRIX</option><option>BUNDLE</option><option>TRADE_IN</option></select></div>
    <div><label class="crumb">Cost price</label><input class="inp" id="npCost" type="number" step="0.01" value="0" style="width:100%"></div>
    <div><label class="crumb">Selling price</label><input class="inp" id="npPrice" type="number" step="0.01" value="0" style="width:100%"></div>
    <div><label class="crumb">Initial stock (${getBranchName()})</label><input class="inp" id="npStock" type="number" value="10" style="width:100%"></div>
    <div><label class="crumb">Emoji icon</label><input class="inp" id="npIcon" value="📦" style="width:100%"></div>
    <div style="grid-column:span 2">
      <label class="crumb">Barcode (leave blank for automatic Code 128)</label>
      <input class="inp" id="npBarcode" placeholder="Leave empty for auto-generated POS barcode, or enter manufacturer code" style="width:100%">
    </div>
  </div>
  <div style="display:flex;gap:8px;margin-top:14px">
    <button class="btn" onclick="closeModal()">Cancel</button>
    <button class="btn p" style="flex:1" onclick="createProduct()">Create Product</button>
  </div>`);
}

async function createProduct(){
  const name=$('npName').value.trim(), sku=$('npSku').value.trim();
  if(!name||!sku)return toast('Name and SKU are required',1);
  if(!S.useApi)return toast('Connect to database to create products',1);
  try{
    const body={
      sku,name,
      productType:$('npType').value,
      basePrice:Number($('npPrice').value)||0,
      costPrice:Number($('npCost').value)||0,
      category:$('npCat').value||'General',
      iconEmoji:$('npIcon').value||'📦',
      barcode:$('npBarcode').value.trim()||undefined,
      branchId:BRANCH,
      initialStock:Number($('npStock').value)||0
    };
    const r=await apiFetch('/products',{method:'POST',body:JSON.stringify(body)});
    const d=await r.json();
    if(!r.ok)throw new Error(d.error);
    toast(`✓ Product created: ${d.product.name} (Barcode: ${d.product.barcode})`);
    closeModal();
    await loadProducts();
    renderBarcodeDashboard();
  }catch(e){toast(e.message,1);}
}

/* ══════════════════════════════════════════════════════════════
   ── REPORTS ──
   ══════════════════════════════════════════════════════════════ */
function renderReports(){
  const done=S.sales.filter(s=>s.status==='Completed'),by={};
  done.forEach(s=>by[s.method]=(by[s.method]||0)+s.total);
  $('v-reports').innerHTML=`<div class="grid two">
    <div class="card"><h3>End-of-day Z-Report (${getBranchName()})${S.useApi?'':' · session only'}</h3><table><tr><td>Completed transactions</td><td>${done.length}</td></tr><tr><td>Gross sales</td><td>${money(done.reduce((a,s)=>a+s.total,0))}</td></tr><tr><td>Queued offline</td><td>${S.sales.length-done.length}</td></tr></table></div>
    <div class="card"><h3>Payment methods</h3>${Object.keys(by).length?Object.entries(by).map(e=>`<div style="display:flex;justify-content:space-between;padding:6px 0"><span>${e[0]}</span><b>${money(e[1])}</b></div>`).join(''):'<div class="empty">No payments yet</div>'}</div>
  </div>`;
}

addEventListener('keydown',e=>{
  if(e.key==='F2'){e.preventDefault();go('pos');$('q').focus();}
  if(e.key==='F4'){e.preventDefault();park();}
  if(e.key==='F8'){e.preventDefault();tender();}
  if(e.key==='Escape'){$('modal').classList.contains('on')?closeModal():clearCart();}
});

/* ── Back-office modules (static demo data) ── */
const PC={Approved:'ok',Received:'ok',Active:'ok',Open:'ok',Gold:'warn',Pending:'warn',Scheduled:'info',Draft:'',Cancelled:'bad',Expired:'bad',Closed:'bad',Silver:'',Bronze:''};
const cell=v=>PC[v]!==undefined?`<span class="pill ${PC[v]}">${v}</span>`:v;
const MODS={
 po:{t:'Purchase orders',c:['Order','Vendor','Branch','Status','Total','Expected'],r:[['PO-2041','Nordic Gadgets Ltd','Downtown Flagship','Approved','$18,240.00','28 Nov'],['PO-2040','Pixel Distribution','Airport Kiosk','Pending','$6,980.00','02 Dec'],['PO-2039','Urban Thread Co.','Mall Outlet','Received','$4,115.50','19 Nov'],['PO-2038','GameLink Wholesale','Downtown Flagship','Draft','$9,400.00','—'],['PO-2037','Homeware Supply','Mall Outlet','Cancelled','$1,260.00','—']]},
 promo:{t:'Promotions',c:['Promotion','Type','Status','Window','Redemptions'],r:[['Buy 2 Get 1 Free — Accessories','Buy 2 Get 1','Active','01–30 Nov','412'],['Black Friday Flash Sale','Flash sale','Scheduled','28 Nov','—'],['VIP Member Pricing','Tier discount','Active','Ongoing','1,086'],['Console Bundle $589.99','Fixed bundle','Active','01 Nov–15 Dec','64'],['Summer Clearance','Percentage','Expired','01–31 Aug','930']]},
 cust:{t:'Customers & loyalty',c:['Customer','Phone','Email','Tier','Lifetime spend','Points'],r:[['Aisha Rahman','+880 1711-204118','aisha@example.com','Gold','$4,820.40','4,820'],['Rafiq Hasan','+880 1819-553021','rafiq@example.com','Silver','$1,960.00','1,960'],['Nusrat Jahan','+880 1915-772300','nusrat@example.com','Bronze','$412.75','412'],['Imran Chowdhury','+880 1611-908845','imran@example.com','Silver','$1,105.20','1,105']]},
 emp:{t:'Employees & roles',c:['Name','Role','Branch','Manager PIN','Status'],r:[['Tahmid','Tenant Owner','All branches','Yes','Active'],['Sabrina Karim','Store Manager','Downtown Flagship','Yes','Active'],['Jamal Uddin','Cashier / Associate','Downtown Flagship','No','Active'],['Farhana Akter','Inventory Clerk','Mall Outlet','No','Active'],['Tanvir Ahmed','Cashier / Associate','Airport Kiosk','No','Closed']]},
 branch:{t:'Branches',c:['Branch','Manager','Terminals','Cash drawer','Sales today','Stock value'],r:[['Downtown Flagship','Sabrina Karim','4','Open','$3,214.60','$412,300'],['Mall Outlet','Rashed Khan','3','Open','$1,540.10','$228,900'],['Airport Kiosk','Tanvir Ahmed','1','Closed','$635.30','$61,450']]},
 notif:{t:'Notifications',c:['Alert','Detail','When'],r:[['Low stock','Wireless Earbuds: 2 left (reorder at 5)','10 min ago'],['Manager approval','Discount override requested at Terminal 2','32 min ago'],['Purchase order','PO-2041 approved by Sabrina Karim','2 h ago'],['Sync','All offline transactions synchronized','Yesterday']]}};

function renderMod(id){
  const m=MODS[id],el=$('v-'+id),sort=S['s'+id]||0,rows=[...m.r];
  if(S['f'+id])rows.sort((a,b)=>String(a[sort]).localeCompare(String(b[sort]),undefined,{numeric:true}));
  el.innerHTML=`<div style="display:flex;gap:10px;margin-bottom:12px"><input class="inp" placeholder="Search ${m.t.toLowerCase()}…" id="q-${id}" style="flex:1" oninput="filt('${id}')"><button class="btn p" onclick="toast('New entry form: connect to your API','')">+ New</button></div>
  <div class="card"><table><thead><tr>${m.c.map((c,i)=>`<th onclick="S.s${id}=${i};S.f${id}=1;renderMod('${id}')">${c}${S['f'+id]&&sort===i?' ↑':''}</th>`).join('')}</tr></thead><tbody id="tb-${id}">${rows.map(r=>`<tr>${r.map(cell).map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table><div class="pg"><span>Showing ${rows.length} of ${rows.length}</span><span>Page 1 of 1</span></div></div>`;
}
function filt(id){const q=$('q-'+id).value.toLowerCase();document.querySelectorAll('#tb-'+id+' tr').forEach(r=>r.style.display=r.textContent.toLowerCase().includes(q)?'':'none');}
Object.keys(MODS).forEach(id=>{const s=document.createElement('section');s.className='view';s.id='v-'+id;document.querySelector('.main').append(s);});
const _go=go;
go=function(v){
  if(MODS[v]){
    document.querySelectorAll('.view').forEach(e=>e.classList.toggle('on',e.id==='v-'+v));
    document.querySelectorAll('.nav').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
    const t=NAV.find(n=>n[0]===v)[1];
    $('title').textContent=t;
    $('crumb').textContent='OmniRetail / '+t;
    return renderMod(v);
  }
  _go(v);
};

/* ── Bootstrap ── */
(async()=>{
  await loadBranches();
  await loadProducts();
  await loadOrderHistory();
  await updateLiveMoney();
  go('overview');
})();
