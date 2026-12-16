/*
 * The POS shell is authenticated. Nothing financial is trusted from this file:
 * prices, tax, discounts and stock are recalculated by the API on checkout.
 */
const $=id=>document.getElementById(id);
const SESSION=window.OmniSession||null;
if(!SESSION||!SESSION.requireTenant()){throw new Error('Authentication required');}
const TENANT=SESSION.tenantId();
const SESSION_USER=SESSION.user()||{};
const SESSION_CTX=SESSION.tenantContext()||{};
window.POS_CFG={currency:'BDT',taxRate:0.08,warrantyPrice:29.99,giftWrapPrice:4.99,cashierMaxDiscount:10,managerDiscountLimit:100,lowStockThreshold:5};
const money=n=>{
  const cur=window.POS_CFG.currency||'BDT';
  try{return new Intl.NumberFormat('en-BD',{style:'currency',currency:cur,maximumFractionDigits:2}).format(Number(n)||0);}
  catch(e){return cur+' '+(Number(n)||0).toFixed(2);}
};
const API_HEADERS={'Content-Type':'application/json'};

// Multi-branch state (loaded from the signed-in shop; no seeded fallbacks).
let BRANCHES=[];
let BRANCH=SESSION.branchId()||localStorage.getItem('omniBranch_'+TENANT)||'';

const CATALOG=[];

/* â”€â”€ Offline caches (read-only snapshots; never authoritative) â”€â”€ */
function cacheKey(kind){return 'omni.'+kind+'.'+TENANT+'.'+BRANCH;}
function saveCatalogCache(){try{localStorage.setItem(cacheKey('catalog'),JSON.stringify(CATALOG));}catch(e){}}
function loadCatalogCache(){try{const d=JSON.parse(localStorage.getItem(cacheKey('catalog'))||'[]');if(Array.isArray(d)&&d.length){CATALOG.length=0;d.forEach(p=>CATALOG.push(p));return true;}}catch(e){}return false;}
function saveOrders(){try{localStorage.setItem(cacheKey('orders'),JSON.stringify(S.sales.map(s=>({...s,at:s.at.toISOString()}))));}catch(e){}}
function loadOrders(){try{const d=localStorage.getItem(cacheKey('orders'));if(d)S.sales=JSON.parse(d).map(s=>({...s,at:new Date(s.at)}));}catch(e){}}

/* â”€â”€ API helpers (Bearer token + transparent refresh) â”€â”€ */
const apiFetch=(path,opts={})=>SESSION.api(path,opts);

/* â”€â”€ Audio Feedback for Barcode Scanning â”€â”€ */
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

/* â”€â”€ Branch management â”€â”€ */
async function loadBranches(){
  try{
    const r=await apiFetch('/branches');
    if(r.ok){
      const d=await r.json();
      BRANCHES=Array.isArray(d.branches)?d.branches:[];
    }
  }catch(e){console.warn('[OmniRetail] branch list unavailable');}
  if(!BRANCHES.some(b=>b.id===BRANCH)) BRANCH=BRANCHES[0]?.id||'';
  if(BRANCH)localStorage.setItem('omniBranch_'+TENANT,BRANCH);
  renderBranchDropdown();
  if(!BRANCHES.length)toast('No active branch is configured for this shop. Ask the owner to create one.',1);
}

function renderBranchDropdown(){
  const sel=$('branch');
  if(!sel) return;
  sel.innerHTML=BRANCHES.map(b=>`<option value="${b.id}" ${b.id===BRANCH?'selected':''}>${b.name}</option>`).join('')||'<option value="">No branch</option>';
}

async function onBranchChange(newBranchId){
  BRANCH=newBranchId;
  localStorage.setItem('omniBranch_'+TENANT,BRANCH);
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
  return b?b.name:(BRANCHES[0]?.name||'Branch');
}

/* â”€â”€ Shop configuration (tax, limits, currency) from the database â”€â”€ */
async function loadShopConfig(){
  try{
    const r=await apiFetch('/shop/profile');
    if(!r.ok)return;
    const d=await r.json();
    const s=d.settings||{};
    window.POS_CFG={
      currency:s.currency||'BDT',
      taxRate:Number(s.tax_rate??0.08),
      warrantyPrice:Number(s.warranty_price??29.99),
      giftWrapPrice:Number(s.gift_wrap_price??4.99),
      cashierMaxDiscount:Number(s.cashier_max_discount??10),
      managerDiscountLimit:Number(s.manager_discount_limit??100),
      lowStockThreshold:Number(s.low_stock_threshold??5),
      receiptFooter:s.receipt_footer||'',
      tenantName:d.tenant?.name||'',
    };
    if($('taxLbl'))$('taxLbl').textContent='Tax ('+(window.POS_CFG.taxRate*100).toFixed(2).replace(/\.00$/,'')+'%)';
    if($('todayRev'))updateLiveMoney();
  }catch(e){}
}

let CUSTOMERS=[];
async function loadCustomers(){
  try{
    const r=await apiFetch('/customers?limit=200');
    if(!r.ok)return;
    const d=await r.json();
    CUSTOMERS=Array.isArray(d.customers)?d.customers:[];
  }catch(e){CUSTOMERS=[];}
  renderCustomerSelect();
}
function renderCustomerSelect(){
  const sel=$('customer');
  if(!sel)return;
  const current=sel.value;
  sel.innerHTML='<option value="" data-tier="STANDARD">Walk-in customer (standard)</option>'+
    CUSTOMERS.map(c=>`<option value="${c.id}" data-tier="${c.tier}">${c.name}${c.tier!=='STANDARD'?' Â· '+c.tier:''}</option>`).join('');
  if(CUSTOMERS.some(c=>c.id===current))sel.value=current;
  renderCart();
}
function selectedCustomerId(){return $('customer')?$('customer').value:'';}
function customerTier(){
  const sel=$('customer');
  if(!sel||!sel.selectedOptions[0])return 'STANDARD';
  return sel.selectedOptions[0].dataset.tier||'STANDARD';
}

/* â”€â”€ Live Sales & Money Header Update â”€â”€ */
async function updateLiveMoney(){
  if(!BRANCH)return;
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

/* â”€â”€ Product & Catalog Loading (Real-time from Database) â”€â”€ */
async function loadProducts(){
  if(!BRANCH){CATALOG.length=0;renderTiles();return;}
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
      ic:p.iconEmoji||'ðŸ“¦',
      barcode:p.barcode||'',
      barcodeSource:p.barcodeSource||'NONE',
      barcodeAssignedAt:p.barcodeAssignedAt||null,
      branchStock:p.branchStock||[]
    }));
    S.useApi=true;
    saveCatalogCache();
  }catch(e){
    const cached=loadCatalogCache();
    S.useApi=false;
    if(!cached)toast('Catalogue is unavailable offline and no cached copy exists on this device.',1);
  }
  // Immediately update current view
  if($('v-pos')&&$('v-pos').classList.contains('on')) renderTiles();
  if($('v-inventory')&&$('v-inventory').classList.contains('on')) renderInv();
}

/* â”€â”€ Order History Loading â”€â”€ */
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
      subtotal:Number(o.subtotal),
      tax:Number(o.tax_total),
      discount:Number(o.discount_total),
      method:o.payment_method||'CARD',
      tier:o.customer_tier||'STANDARD',
      items:o.items||[],
      at:new Date(o.created_at),
      status:o.order_state==='COMPLETED'?'Completed':'Queued',
      receipt:o.receipt_text||null
    }));
    saveOrders();
  }catch(e){loadOrders();console.warn('[OmniRetail] Could not load order history');}
}

async function loadDashboard(){
  if(!S.useApi||!BRANCH)return null;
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
  ['suppliers','Suppliers',IC.u],
  ['promo','Promotions',IC.t],
  ['cust','Customers',IC.u],
  ['emp','Employees',IC.u],
  ['branch','Branches',IC.s],
  ['reports','Reports & Analytics',IC.r],
  ['settings','Shop Settings',IC.s],
  ['billing','Billing & Plan',IC.t],
  ['audit','Audit Log',IC.o],
  ['notif','Notifications',IC.o]
];
const NAV_PERMS={
  overview:'reports.view',pos:'pos.use',orders:'sales.view',inventory:'inventory.view',
  barcode:'barcodes.view',po:'purchases.view',suppliers:'suppliers.view',promo:'promotions.view',
  cust:'customers.view',emp:'employees.view',branch:'branches.view',reports:'reports.view',
  settings:'settings.view',billing:'billing.view',audit:'audit.view',notif:null
};
function can(permission){return !permission||SESSION.has(permission);}
$('nav').innerHTML=NAV.filter(n=>can(NAV_PERMS[n[0]])).map(n=>`<button class="nav" data-v="${n[0]}" onclick="go('${n[0]}')"><svg viewBox="0 0 24 24"><path d="${n[2]}"/></svg><span class="lbl">${n[1]}</span></button>`).join('');

function go(v){
  const item=NAV.find(n=>n[0]===v);
  if(!item)return;
  if(!can(NAV_PERMS[v]))return toast('Your role cannot open this screen.',1);
  if(!$('v-'+v)){
    const s=document.createElement('section');s.className='view';s.id='v-'+v;
    document.querySelector('.main').append(s);
  }
  document.querySelectorAll('.view').forEach(e=>e.classList.toggle('on',e.id==='v-'+v));
  document.querySelectorAll('.nav').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
  $('title').textContent=item[1];
  $('crumb').textContent=(window.POS_CFG.tenantName||'Shop')+' / '+item[1]+(BRANCH?' ('+getBranchName()+')':'');
  const base={
    overview:renderOverview,inventory:renderInv,orders:renderOrders,
    reports:renderReports,barcode:renderBarcodeDashboard,
    pos:()=>{renderTiles();renderCart();}
  };
  if(base[v])base[v]();
  if(typeof window.renderBackoffice==='function')window.renderBackoffice(v);
  if(v==='pos'){
    loadProducts();
    loadCustomers();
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

/* â”€â”€ connectivity & offline queue (delete only after server confirmation) â”€â”€ */
function setNet(s){const n=$('net');if(!n)return;n.className='net '+(s==='Offline'?'off':s==='Synchronizing'?'sync':'');if($('netTxt'))$('netTxt').textContent=s;}
function toggleOffline(){
  S.offline=!S.offline;
  setNet(S.offline?'Offline':'Online');
  toast(S.offline?'Offline â€” new sales will be queued on this device':'Back online â€” syncing queued sales',S.offline);
  if(!S.offline)syncQueue();
}
async function counters(){
  let q=[],p=[];
  try{q=await dbGetAll(STORE_QUEUE);p=await dbGetAll(STORE_PARKED);}catch(e){}
  if($('qc'))$('qc').textContent=q.length;
  if($('pc'))$('pc').textContent=p.length;
  const failed=q.filter(x=>x.failed).length;
  if($('qc'))$('qc').title=failed?`${failed} queued sale(s) need attention`:'Queued sales waiting to sync';
  return q.length;
}
async function syncQueue(showResult=true){
  let q=[];
  try{q=await dbGetAll(STORE_QUEUE);}catch(e){return;}
  if(!q.length){if(showResult)toast('Nothing pending to sync');return;}
  if(S.offline||!navigator.onLine){if(showResult)toast('Go online first',1);return;}
  setNet('Synchronizing');
  let ok=0,failed=0;
  for(const c of q){
    try{
      const res=await post(c);
      const data=await res.json().catch(()=>({}));
      if(res.ok){
        await dbDelete(STORE_QUEUE,c.id);
        ok++;
      }else{
        failed++;
        await dbPut(STORE_QUEUE,{...c,failed:true,lastError:data.error||('HTTP '+res.status),attempts:(c.attempts||0)+1,failedAt:new Date().toISOString()});
      }
    }catch(e){
      failed++;
      await dbPut(STORE_QUEUE,{...c,failed:true,lastError:e.message||'Network error',attempts:(c.attempts||0)+1,failedAt:new Date().toISOString()});
    }
  }
  setNet(navigator.onLine&&!S.offline?'Online':'Offline');
  await counters();
  if(showResult){
    if(failed)toast(`${ok} synced Â· ${failed} still queued. Open Sync to review.`,1);
    else toast(`Synced ${ok} queued transaction(s)`);
  }
  if(failed)showQueueFailures();
  if(ok){
    await loadProducts();
    await loadOrderHistory();
    await updateLiveMoney();
  }
}
async function showQueueFailures(){
  let q=[];
  try{q=await dbGetAll(STORE_QUEUE);}catch(e){}
  const failed=q.filter(x=>x.failed);
  if(!failed.length)return;
  modal(`<h2>Queued sales needing attention</h2>
    <p class="crumb">These entries were <b>not</b> deleted. Fix the cause (stock, permission or connection), then retry. Duplicate submissions are prevented by idempotency keys.</p>
    <div style="margin-top:12px">${failed.map(x=>`<div style="border:1px solid var(--line);border-radius:10px;padding:10px;margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;gap:8px"><b>${money((x.items||[]).reduce((s,i)=>s+Number(i.unitPrice||0)*Number(i.qty||0),0))}</b><span class="pill bad">${escHtml(x.lastError||'Failed')}</span></div>
      <div class="crumb">${new Date(x.queuedAt||Date.now()).toLocaleString()} Â· ${(x.items||[]).length} item(s) Â· attempts: ${x.attempts||0}</div>
      <div style="display:flex;gap:6px;margin-top:8px"><button class="btn" onclick="discardQueued('${x.id}')">Discard</button></div>
    </div>`).join('')}</div>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" onclick="closeModal()">Close</button><button class="btn p" style="flex:1" onclick="closeModal();syncQueue()">Retry all</button></div>`,true);
}
async function discardQueued(id){
  if(!confirm('Delete this queued sale without sending it to the server? Stock and revenue will not record it.'))return;
  await dbDelete(STORE_QUEUE,id);
  await counters();
  closeModal();
  toast('Queued sale discarded');
}
const post=p=>SESSION.api('/checkout',{method:'POST',body:p});
function newIdempotencyKey(){return 'sale_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,10);}
window.addEventListener('offline',()=>{S.offline=true;setNet('Offline');toast('Connection lost â€” sales will be queued',1);});
window.addEventListener('online',()=>{S.offline=false;setNet('Online');syncQueue(false);});


/* â”€â”€ POS (Point of Sale) â”€â”€ */
function renderTiles(){
  const q=$('q').value.toLowerCase(), cats=['All',...new Set(CATALOG.map(p=>p.cat))];
  $('chips').innerHTML=cats.map(c=>`<button class="chip ${c===S.cat?'on':''}" onclick="S.cat='${c}';renderTiles()">${c}</button>`).join('');
  const L=CATALOG.filter(p=>(S.cat==='All'||p.cat===S.cat)&&(p.name+p.sku+(p.barcode||'')).toLowerCase().includes(q));
  $('tiles').innerHTML=L.length?L.map(p=>`
    <button class="tile${p.stock<1?' oos':''}" onclick="add('${p.sku}')"${p.stock<1?' disabled':''}>
      <div class="th">${ini(p)}</div>
      <b>${p.name}</b>
      <span class="pr2">${money(p.price)}</span>
      <small>${p.sku} Â· ${p.stock<1?'<b style="color:var(--bad)">Out of stock</b>':p.stock<=5?'<span style="color:var(--warn)">Low: '+p.stock+' left</span>':p.stock+' in stock'}</small>
    </button>`).join(''):'<div class="empty">No products match your search.</div>';
}

function add(sku){
  const p=CATALOG.find(x=>x.sku===sku);
  if(!p)return toast('Product not found',1);
  if(p.stock<1)return handleOutOfStock(p);
  if(p.type==='SERIALIZED'){
    return modal(`<h2>Serial / IMEI Registration</h2>
      <p class="crumb">${p.name} (${p.sku}) Â· Available: <b>${p.stock} units</b></p>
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
function clearCart(){S.cart=[];S.manual=0;S.approvalToken=null;S.approvalTokenExp=null;renderCart();}

/* Display-only estimate. The API recalculates every figure at checkout. */
function currentTier(){
  if($('customer')) return customerTier();
  return 'STANDARD';
}
function totals(){
  const P=window.POS_CFG;
  const sub=S.cart.reduce((s,i)=>s+(i.unitPrice+(i.addWarranty?P.warrantyPrice:0)+(i.addGiftWrap?P.giftWrapPrice:0))*i.qty,0);
  const t=currentTier();
  const tierPct=t==='VIP'?15:t==='EMPLOYEE'?25:0;
  const pct=Math.max(tierPct,Number(S.manual)||0);
  const dis=+(sub*pct/100).toFixed(2);
  const tax=+((sub-dis)*P.taxRate).toFixed(2);
  return{sub,dis,tax,grand:+(sub-dis+tax).toFixed(2),pct,tier:t};
}

function renderCart(){
  const P=window.POS_CFG;
  $('cart').innerHTML=S.cart.length?S.cart.map((i,x)=>`
    <div class="line">
      <div class="r"><div><b>${i.name}</b><div class="crumb">${i.sku}${i.barcode?' Â· '+i.barcode:''}${i.serialNumber?' Â· SN:'+i.serialNumber:''}</div></div><b>${money(i.unitPrice*i.qty)}</b></div>
      <div class="r" style="margin-top:8px">
        <div class="qty"><button onclick="qty(${x},-1)">âˆ’</button><b>${i.qty}</b><button onclick="qty(${x},1)">+</button></div>
        <div style="display:flex;gap:6px"><button class="mini ${i.addWarranty?'on':''}" onclick="tog(${x},'addWarranty')">+Warranty ${money(P.warrantyPrice)}</button><button class="mini ${i.addGiftWrap?'on':''}" onclick="tog(${x},'addGiftWrap')">+Gift wrap ${money(P.giftWrapPrice)}</button></div>
      </div>
    </div>`).join(''):'<div class="empty">Cart is empty.<br>Scan a barcode or tap a product.</div>';
  const t=totals();
  $('sub').textContent=money(t.sub);
  $('dis').textContent='âˆ’'+money(t.dis)+(t.pct?` (${t.pct}%${S.approvalToken?' Â· approved':''})`:'');
  $('tax').textContent=money(t.tax);
  $('grand').textContent=money(t.grand);
  $('pts').textContent=`Earns ${Math.floor(t.grand)} loyalty points Â· Branch: ${getBranchName()}`;
  if($('taxLbl'))$('taxLbl').textContent='Tax ('+(P.taxRate*100).toFixed(2).replace(/\.00$/,'')+'%)';
  counters();
}

function discountFlow(){
  const maxCashier=Number(window.POS_CFG.cashierMaxDiscount??10);
  const maxManager=Number(window.POS_CFG.managerDiscountLimit??100);
  modal(`<h2>Manual discount</h2><p class="crumb">Your cashier limit is ${maxCashier}%. Above that requires manager PIN approval (server-issued, time-limited token).</p>
    <input class="inp" id="dp" type="number" min="0" max="${maxManager}" value="${Math.min(10,maxManager)}">
    <div style="display:flex;gap:8px;margin-top:10px"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="applyDisc()">Apply</button></div>`);
}
function applyDisc(){
  const p=Number(dp.value);
  const maxCashier=Number(window.POS_CFG.cashierMaxDiscount??10);
  const maxManager=Number(window.POS_CFG.managerDiscountLimit??100);
  if(isNaN(p)||p<0||p>maxManager)return toast(`Enter a discount from 0 to ${maxManager}`,1);
  if(p<=maxCashier){S.manual=p;S.approvalToken=null;closeModal();renderCart();return;}
  modal(`<h2>Manager authorization</h2><p class="crumb">${p}% exceeds the cashier limit. Enter a manager email and 6-digit PIN. The server issues a short-lived approval token.</p>
    <label class="crumb">Manager email</label><input class="inp" id="mgrEmail" type="email" placeholder="manager@example.com" style="margin-bottom:8px">
    <label class="crumb">Manager PIN</label><input class="inp" id="pin" type="password" maxlength="6" inputmode="numeric">
    <div style="display:flex;gap:8px;margin-top:10px"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="authorizeDiscount(${p})">Authorize</button></div>`);
}
async function authorizeDiscount(percent){
  const pinEl=$('pin'),emailEl=$('mgrEmail');
  const pin=pinEl?pinEl.value:'';
  const managerEmail=emailEl?emailEl.value.trim():'';
  if(!/^\d{6}$/.test(pin))return toast('Enter the 6-digit manager PIN',1);
  try{
    const r=await apiFetch('/auth/verify-pin',{method:'POST',body:{
      managerEmail:managerEmail||undefined,
      pin,
      actionType:'DISCOUNT_OVERRIDE',
      payloadSnapshot:{percent,branchId:BRANCH}
    }});
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'Authorization failed');
    if(!d.approvalToken)throw new Error('No approval token returned.');
    S.manual=percent;
    S.approvalToken=d.approvalToken;
    S.approvalTokenExp=Date.now()+((Number(d.expiresInSeconds)||600)*1000);
    closeModal();
    renderCart();
    toast('Manager override approved');
  }catch(e){toast(e.message,1);}
}
async function park(){if(!S.cart.length)return;await dbPut(STORE_PARKED,{id:'PARK-'+Date.now(),items:S.cart,branchId:BRANCH,at:new Date().toISOString()});S.cart=[];S.manual=0;S.approvalToken=null;renderCart();toast('Sale parked');}
async function recall(){const p=await dbGetAll(STORE_PARKED);if(!p.length)return toast('No parked sales');const l=p.pop();S.cart=l.items||[];await dbDelete(STORE_PARKED,l.id);renderCart();toast('Sale restored');}

function deductLocalStock(){
  S.cart.forEach(i=>{const p=CATALOG.find(x=>x.sku===i.sku);if(p)p.stock=Math.max(0,p.stock-i.qty);});
  saveCatalogCache();
  if($('v-pos')&&$('v-pos').classList.contains('on'))renderTiles();
  if($('v-inventory')&&$('v-inventory').classList.contains('on'))renderInv();
}

function tender(){
  if(!S.cart.length)return toast('Cart is empty',1);
  for(const i of S.cart){
    const p=CATALOG.find(x=>x.sku===i.sku);
    if(p&&i.qty>p.stock)return toast(`${p.name}: only ${p.stock} left in stock at this branch`,1);
  }
  if(S.approvalTokenExp&&Date.now()>S.approvalTokenExp){S.approvalToken=null;S.approvalTokenExp=null;toast('Manager approval expired. Re-authorize the discount.',1);return discountFlow();}
  const t=totals();
  modal(`<h2>Tender Â· ${money(t.grand)}</h2>
    <p class="crumb">Branch: <b>${getBranchName()}</b> Â· <b>Estimate</b> â€” server confirms final totals.</p>
    <div class="pm">${[['CARD','Card'],['CASH','Cash'],['WALLET','Wallet'],['GIFT_CARD','Gift card']].map(m=>`<button class="btn ${S.pay===m[0]?'on':''}" onclick="S.pay='${m[0]}';tender()">${m[1]}</button>`).join('')}</div>
    ${S.pay==='CASH'?`<label class="crumb">Amount received</label><input class="inp" id="rec" type="number" step="0.01" value="${Math.ceil(t.grand)}" oninput="chg.textContent=money(Math.max(0,this.value-${t.grand}))"><div>Change due (estimate): <b id="chg">${money(Math.ceil(t.grand)-t.grand)}</b></div>`:`<p class="crumb">${S.pay==='CARD'?'Present card to terminal.':S.pay==='GIFT_CARD'?'Record the gift card tender after redemption.':'Wallet/payment reference handled by the shop.'}</p>`}
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" onclick="closeModal()">Back</button><button class="btn p" style="flex:1" onclick="pay()">Confirm payment</button></div>`);
}

async function pay(){
  const est=totals(), r=$('rec');
  if(S.pay==='CASH'&&Number(r?.value)<est.grand)return toast('Amount received is below the estimated total',1);
  if(!BRANCH)return toast('Select a branch before checking out',1);
  if(!S.cart.length)return toast('Cart is empty',1);

  const idempotencyKey=newIdempotencyKey();
  const payload={
    branchId:BRANCH,
    items:S.cart.map(i=>({
      productId:i.id,
      qty:i.qty,
      serialNumber:i.serialNumber||undefined,
      addWarranty:!!i.addWarranty,
      addGiftWrap:!!i.addGiftWrap,
    })),
    customerId:selectedCustomerId()||undefined,
    paymentMethod:S.pay,
    idempotencyKey,
    manualDiscountPercent:Number(S.manual)||0,
    approvalToken:S.approvalToken||undefined,
    cashTendered:S.pay==='CASH'?Number(r?.value):undefined,
  };

  const localReceipt={
    id:idempotencyKey,
    branchId:BRANCH,
    branchName:getBranchName(),
    total:est.grand,
    subtotal:est.sub,
    tax:est.tax,
    discount:est.dis,
    method:S.pay,
    tier:currentTier(),
    items:[...S.cart],
    at:new Date(),
    status:'Queued',
    queued:true,
  };

  if(S.offline||!navigator.onLine){
    await dbPut(STORE_QUEUE,{...payload, queuedAt:new Date().toISOString()});
    S.sales.unshift(localReceipt);
    deductLocalStock();
    clearCart();
    await counters();
    saveOrders();
    return showReceiptModal(localReceipt, null, payload.cashTendered||0, 0);
  }

  try{
    const res=await post(payload);
    const d=await res.json().catch(()=>({}));
    if(!res.ok){
      if(d.code==='DISCOUNT_APPROVAL_REQUIRED'){
        S.approvalToken=null;
        toast(d.error||'Manager approval required',1);
        return discountFlow();
      }
      throw new Error(d.error||'Checkout failed');
    }
    const order=d.order||{};
    S.sales.unshift({
      id:order.id,
      branchId:order.branchId,
      branchName:order.branchName||getBranchName(order.branchId),
      total:Number(order.grandTotal||0),
      subtotal:Number(order.subtotal||0),
      tax:Number(order.taxTotal||0),
      discount:Number(order.discountTotal||0),
      method:order.paymentMethod||S.pay,
      tier:order.customerTier||currentTier(),
      items:(order.items||[]).map(i=>({name:i.name,qty:i.qty,unitPrice:i.unitPrice,sku:i.sku})),
      at:new Date(order.createdAt||Date.now()),
      status:'Completed',
      receipt:d.receipt||order.receiptText||null,
      changeDue:Number(d.changeDue||0),
    });
    clearCart();
    await loadProducts();
    await loadOrderHistory();
    await updateLiveMoney();
    showReceiptModal(order, d.receipt||order.receiptText, Number(payload.cashTendered||order.grandTotal||0), Number(d.changeDue||0));
  }catch(e){
    toast(e.message,1);
  }
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   â”€â”€ RECEIPT MODAL & THERMAL PRINTING â”€â”€
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */
function showReceiptModal(order, receiptText, tenderCash=0, changeDue=0){
  const branchName=order.branchName||getBranchName(order.branchId);
  const items=order.items||[];
  const orderId=String(order.id||order.orderId||'PENDING');
  const total=Number(order.grandTotal??order.total??0);
  const sub=Number(order.subtotal??0);
  const tax=Number(order.taxTotal??order.tax??0);
  const dis=Number(order.discountTotal??order.discount??0);
  const method=order.paymentMethod||order.method||'CARD';
  const dateStr=new Date(order.createdAt||order.at||Date.now()).toLocaleDateString();
  const timeStr=new Date(order.createdAt||order.at||Date.now()).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
  const queued=!!order.queued||order.status==='Queued';
  const cashier=order.cashierName||SESSION_USER.name||'Staff';
  const shop=window.POS_CFG.tenantName||'OmniRetail';
  const taxRate=Number(order.taxRate??window.POS_CFG.taxRate??0);
  const tendered=Number(tenderCash||0);

  modal(`
    <div style="text-align:center;margin-bottom:6px">
      <span class="pill ${queued?'warn':'ok'}" style="font-size:12px">${queued?'â³ Queued offline â€” not confirmed yet':'âœ“ Payment completed'}</span>
    </div>
    
    <div class="receipt-paper" id="activeReceiptPaper">
      <div class="rc-header">
        <div class="rc-title">${escHtml(shop)}</div>
        <div class="rc-store">${escHtml(branchName)}</div>
        <div style="font-size:10.5px;color:#666">One Platform. Every Retail Operation.</div>
        <div class="rc-meta" style="margin-top:8px"><span>Date: ${dateStr}</span><span>Time: ${timeStr}</span></div>
        <div class="rc-meta"><span>Receipt: #${escHtml(orderId.slice(0,24))}</span><span>Cashier: ${escHtml(cashier)}</span></div>
      </div>

      <div class="rc-items">
        ${items.length?items.map(i=>`
          <div class="rc-row">
            <span>${Number(i.qty||1)}x ${escHtml(i.name||i.product_name||'Item')}</span>
            <span>${money(Number(i.lineTotal??((i.unitPrice||i.unit_price||0)*(i.qty||1))))}</span>
          </div>
          ${i.serialNumber?`<div class="rc-row sub">SN: ${escHtml(i.serialNumber)}</div>`:''}
        `).join(''):'<div class="rc-row"><span>Sale recorded</span><span>'+money(total)+'</span></div>'}
      </div>

      <div class="rc-totals">
        <div class="rc-row"><span>Subtotal</span><span>${money(sub)}</span></div>
        ${dis>0?`<div class="rc-row"><span>Discount</span><span>-${money(dis)}</span></div>`:''}
        <div class="rc-row"><span>Tax (${(taxRate*100).toFixed(2).replace(/\.00$/,'')}%)</span><span>${money(tax)}</span></div>
        <div class="rc-grand"><span>TOTAL</span><span>${money(total)}</span></div>
        <div class="rc-row" style="margin-top:4px"><span>Payment Method</span><b>${escHtml(method)}</b></div>
        ${method==='CASH'&&tendered?`
          <div class="rc-row"><span>Amount Tendered</span><span>${money(tendered)}</span></div>
          <div class="rc-row"><span>Change Due</span><b>${money(Number(changeDue||0))}</b></div>
        `:''}
      </div>

      <div class="rc-footer">
        <div class="rc-barcode">
          <img src="/api/v1/barcode/image/${encodeURIComponent(orderId.slice(0,40))}?width=240&height=48&text=false" alt="${escHtml(orderId)}">
          <div style="font-size:9.5px;font-family:monospace;letter-spacing:0.04em;margin-top:2px">${escHtml(orderId)}</div>
        </div>
        <div style="font-size:11px;color:#555">${escHtml(window.POS_CFG.receiptFooter||'Thank you for your business!')}</div>
        <div style="font-size:9.5px;color:#888;margin-top:2px">${queued?'This sale will be confirmed when synced.':'Please keep receipt for warranty & returns'}</div>
      </div>
    </div>

    <div style="display:flex;gap:8px;margin-top:14px">
      <button class="btn" onclick="closeModal()">Close</button>
      <button class="btn p" style="flex:1" onclick="printReceiptDirect('${escHtml(orderId)}')">ðŸ–¨ Print Receipt</button>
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
  <title>Receipt Â· ${orderId}</title>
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
    <button onclick="window.print()" style="padding:6px 14px;font-weight:bold;cursor:pointer">ðŸ–¨ Print</button>
    <button onclick="window.close()" style="margin-left:6px;padding:6px 10px;cursor:pointer">Close</button>
  </div>
  ${printContent}
  <script>window.onload=function(){window.print();}</script>
</body>
</html>`);
  w.document.close();
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   â”€â”€ BARCODE SCANNING INTEGRATION (Hardware & Manual) â”€â”€
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */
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
  toast(`âœ“ Scanned: ${product.name} (Stock: ${product.stock})`);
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
  toast(`âš  ${product.name} is out of stock at ${getBranchName()}!${otherBranchText}`,1);
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   â”€â”€ OVERVIEW DASHBOARD â”€â”€
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */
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
  <div class="grid two" style="margin-top:14px"><div class="card"><h3>Revenue Â· last 7 days (${getBranchName()})</h3><div class="bars">${chartDays.map(d=>`<div><i style="height:${d[1]/mx*100}%" title="${money(d[1])}"></i>${d[0]}</div>`).join('')}</div></div>
  <div class="card"><h3>Sales by category</h3><div class="donut" style="background:conic-gradient(#526B50 0 38%,#78866A 0 66%,#B8BDA9 0 86%,#272C28 0)"></div><div class="leg"><span><i style="background:#526B50"></i>Electronics 38%</span><span><i style="background:#78866A"></i>Gaming 28%</span><span><i style="background:#B8BDA9"></i>Apparel 20%</span><span><i style="background:#272C28"></i>Department 14%</span></div></div></div>
  <div class="grid two" style="margin-top:14px"><div class="card"><h3>Recent transactions (${getBranchName()})</h3>${ordersTable(S.sales.slice(0,5))}</div>
  <div class="card"><h3>Low-stock alerts (${getBranchName()})</h3>${low.length?low.map(p=>`<div style="display:flex;justify-content:space-between;padding:7px 0"><span>${p.name}</span><span class="pill ${p.stock<1?'bad':'warn'}">${p.stock<1?'Out of stock':p.stock+' left'}</span></div>`).join(''):'<div class="empty">No alerts</div>'}</div></div>`;
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   â”€â”€ INVENTORY â”€â”€
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */
function renderInv(){
  const f=$('invQ')?invQ.value.toLowerCase():'',c=$('invC')?invC.value:'All',tab=S.tab||'list';
  const L=CATALOG.filter(p=>(c==='All'||p.cat===c)&&(p.name+p.sku+(p.barcode||'')).toLowerCase().includes(f));
  $('v-inventory').innerHTML=`
  <div class="tabs"><button class="${tab==='list'?'on':''}" onclick="S.tab='list';renderInv()">Products</button><button class="${tab==='mx'?'on':''}" onclick="S.tab='mx';renderInv()">Apparel matrix</button></div>`+(tab==='mx'?
  `<div class="card"><h3>Denim Jacket Â· Size Ã— Color (${getBranchName()})</h3><table class="mx"><tr><th>Size</th><th>Black</th><th>Indigo</th></tr>${[['S',12,8],['M',15,4],['L',9,11],['XL',6,2]].map(r=>`<tr><td>${r[0]}</td>${[r[1],r[2]].map(n=>`<td><span class="pill ${n<5?'warn':'ok'}">${n}${n<5?' Â· low':''}</span></td>`).join('')}</tr>`).join('')}</table></div>`:
  `<div style="display:flex;gap:10px;margin-bottom:12px"><input class="inp" id="invQ" placeholder="Search name, SKU or barcode" value="${f}" oninput="renderInv();invQ.focus()" style="flex:1"><select class="inp" id="invC" onchange="renderInv()">${['All','Electronics','Gaming','Apparel','Department','Beverages'].map(x=>`<option ${x===c?'selected':''}>${x}</option>`).join('')}</select><button class="btn p" onclick="addProductModal()">+ Add Product</button></div>
  <div class="card"><table><thead><tr><th>Product</th><th>SKU</th><th>Barcode</th><th>Type</th><th>Cost</th><th>Price</th><th>Stock (${getBranchName()})</th><th>Status</th><th>Actions</th></tr></thead><tbody>${L.map(p=>`<tr>
    <td><div style="display:flex;align-items:center;gap:10px"><span style="font-size:18px">${p.ic||'ðŸ“¦'}</span>${p.name}</div></td>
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
  modal(`<h2>Restock Â· ${p.name}</h2>
    <p class="crumb">Branch: <b>${getBranchName()}</b> Â· Current stock: <b>${p.stock}</b> units</p>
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
    saveCatalogCache();
    closeModal();
    renderInv();
    toast(`Restocked ${p.name}: +${q} units (local cache only - reconnect to sync)`);
  }
}

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   â”€â”€ DEDICATED SALES & RECEIPTS TRACKER PAGE â”€â”€
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */
let salesFilterState={search:'',branch:'ALL',dateRange:'TODAY',paymentMethod:'ALL'};

async function renderOrders(){
  const el=$('v-orders');
  el.innerHTML='<div class="empty">Loading sales recordsâ€¦</div>';

  await loadOrderHistory(salesFilterState);

  const totalRev=S.sales.reduce((sum,s)=>sum+s.total,0);
  const cardCount=S.sales.filter(s=>s.method==='CARD').length;
  const cashCount=S.sales.filter(s=>s.method==='CASH').length;
  const avgTicket=S.sales.length?totalRev/S.sales.length:0;

  el.innerHTML=`
  <div class="grid k6">
    <div class="card kpi"><h3>Total Sales (${salesFilterState.dateRange})</h3><b>${money(totalRev)}</b><small class="up">âœ“ Real-time</small></div>
    <div class="card kpi"><h3>Transactions</h3><b>${S.sales.length}</b><small>Completed</small></div>
    <div class="card kpi"><h3>Average Basket</h3><b>${money(avgTicket)}</b></div>
    <div class="card kpi"><h3>Card vs Cash</h3><b>${cardCount} / ${cashCount}</b><small>Tenders</small></div>
  </div>

  <div style="display:flex;gap:10px;margin:14px 0;flex-wrap:wrap;align-items:center">
    <input class="inp" id="salesSearch" placeholder="Search order ID, item nameâ€¦" value="${salesFilterState.search}" oninput="salesFilterState.search=this.value" onkeydown="if(event.key==='Enter')renderOrders()" style="flex:1;min-width:200px">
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
    <button class="btn p" onclick="renderOrders()">ðŸ”„ Refresh</button>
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
          <button class="btn" style="padding:3px 8px;font-size:11.5px" onclick="printReceiptDirect('${s.id}')">ðŸ–¨ Print</button>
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


const PC={Approved:'ok',Received:'ok',Active:'ok',Open:'ok',Gold:'warn',Pending:'warn',Scheduled:'info',Draft:'',Cancelled:'bad',Expired:'bad',Closed:'bad',Silver:'',Bronze:'',TRIALING:'warn',PAST_DUE:'warn',SUSPENDED:'bad',REJECTED:'bad',VERIFIED:'ok',PAID:'ok',COMPLETED:'ok',STANDARD:'' ,Queued:'warn', Completed:'ok'};
const cell=v=>PC[v]!==undefined?`<span class="pill ${PC[v]}">${escHtml(String(v))}</span>`:escHtml(String(v??'?'));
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

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   â”€â”€ BARCODE MANAGEMENT DASHBOARD â”€â”€
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */
let bcState={filter:'ALL',search:'',category:'All',stockStatus:'ALL',selected:new Set()};

async function renderBarcodeDashboard(){
  const el=$('v-barcode');
  el.innerHTML='<div class="empty">Loading barcode dataâ€¦</div>';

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
  <div class="grid k6">${kpis.map(k=>`<div class="card kpi"><h3>${k[0]}</h3><b>${k[1]}</b>${k[2]?`<small class="${k[2]}">${k[2]==='warn'?'âš  Missing':'âœ“ Registered'}</small>`:''}</div>`).join('')}</div>

  <div style="display:flex;gap:10px;margin:14px 0;flex-wrap:wrap;align-items:center">
    <input class="inp" id="bcSearch" placeholder="Search name, SKU or barcodeâ€¦" value="${bcState.search}" oninput="bcState.search=this.value" onkeydown="if(event.key==='Enter')renderBarcodeDashboard()" style="flex:1;min-width:200px">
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
      <option value="LOW_STOCK" ${bcState.stockStatus==='LOW_STOCK'?'selected':''}>Low Stock (â‰¤5)</option>
      <option value="OUT_OF_STOCK" ${bcState.stockStatus==='OUT_OF_STOCK'?'selected':''}>Out of Stock</option>
    </select>
    <button class="btn p" onclick="bcBulkGenerate()">âš¡ Generate missing</button>
    <button class="btn" onclick="bcOpenPrintModal()">ðŸ–¨ Print labels</button>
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
        <td><div style="display:flex;align-items:center;gap:8px"><span style="font-size:18px">${p.iconEmoji||'ðŸ“¦'}</span><b>${p.name}</b></div></td>
        <td><code>${p.sku}</code></td>
        <td>${p.barcode?`<code style="font-weight:600;color:var(--ac);font-size:12px">${p.barcode}</code>`:'<span class="pill warn">Missing</span>'}</td>
        <td><span class="pill">${p.barcode?(p.barcode.startsWith('POS')?'Code 128':'EAN/UPC'):'â€”'}</span></td>
        <td>${p.barcode?`<img class="bc-preview-img" src="/api/v1/barcode/image/${p.barcode}?width=120&height=36&text=false" alt="${p.barcode}" onclick="bcViewBarcode('${p.barcode}','${escQuotes(p.name)}')">`:'â€”'}</td>
        <td><span class="pill ${p.barcodeSource==='INTERNAL'?'info':p.barcodeSource==='MANUFACTURER'?'ok':p.barcodeSource==='MANUAL'?'':'warn'}">${p.barcodeSource||'NONE'}</span></td>
        <td>
          <span class="pill ${p.qtyOnHand<1?'bad':p.qtyOnHand<5?'warn':'ok'}">${p.qtyOnHand} units</span>
          <button class="mini" style="margin-left:4px" onclick="viewProductDetails('${p.id}')">All branches</button>
        </td>
        <td style="font-size:11.5px;color:var(--tx2)">${p.barcodeAssignedAt?new Date(p.barcodeAssignedAt).toLocaleDateString():'â€”'}</td>
        <td style="white-space:nowrap">
          ${p.barcode?`
            <button class="btn" style="padding:3px 7px;font-size:11px" onclick="bcViewBarcode('${p.barcode}','${escQuotes(p.name)}')">View</button>
            <button class="btn" style="padding:3px 7px;font-size:11px" onclick="bcDownload('${p.barcode}')">â†“ SVG</button>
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
    <p class="crumb">Barcode: <b>${barcode}</b> Â· Code 128 Standard</p>
    <div style="text-align:center;padding:24px;background:#fff;border-radius:8px;border:1px solid var(--bd);margin:10px 0">
      <img src="/api/v1/barcode/image/${barcode}?width=340&height=110" alt="${barcode}" style="max-width:100%">
    </div>
    <div style="display:flex;gap:8px">
      <button class="btn" onclick="closeModal()">Close</button>
      <button class="btn" onclick="bcDownload('${barcode}')">â†“ Download SVG</button>
      <button class="btn p" style="flex:1" onclick="closeModal();bcOpenSinglePrintModalByBarcode('${barcode}')">ðŸ–¨ Print Label</button>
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

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   â”€â”€ EDIT BARCODE MODAL â”€â”€
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */
function openEditBarcodeModal(productId){
  const p=CATALOG.find(x=>x.id===productId);
  if(!p)return toast('Product not found',1);
  modal(`<h2>Edit Barcode</h2>
    <p class="crumb">${p.name} Â· SKU: <b>${p.sku}</b></p>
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
      <button class="btn" style="margin-top:6px;padding:4px 10px;font-size:11.5px;display:block" onclick="doRegenerateBarcode('${productId}')">âš¡ Regenerate Internal Barcode</button>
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

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   â”€â”€ PRODUCT DETAILS & MULTI-BRANCH STOCK MODAL â”€â”€
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */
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
    <p class="crumb">SKU: <b>${p.sku}</b> Â· Category: <b>${p.cat}</b> Â· Type: <b>${p.type}</b></p>
    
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
      <button class="btn p" style="flex:1" onclick="closeModal();bcOpenSinglePrintModal('${p.id}')">ðŸ–¨ Print Labels</button>
    </div>`, true);
}

function restockBranchPrompt(productId,name,branchId,branchName,curQty){
  modal(`<h2>Restock Â· ${name}</h2>
    <p class="crumb">Target Branch: <b>${branchName}</b> Â· Current stock: <b>${curQty}</b> units</p>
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

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   â”€â”€ BARCODE LABEL PRINTING SYSTEM â”€â”€
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */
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
          <option value="thermal2x1">Thermal Label Roll (2" Ã— 1" / 50mm Ã— 25mm)</option>
          <option value="thermal4x2">Thermal Label Roll (4" Ã— 2" / 100mm Ã— 50mm)</option>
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
      <button class="btn p" style="flex:1" onclick="executePrintLabels(${JSON.stringify(items).replace(/"/g,'&quot;')})">ðŸ–¨ Open Print Preview</button>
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
  <title>OmniRetail POS â€” Barcode Labels (${labels.length})</title>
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
      <b>OmniRetail POS Â· Barcode Labels</b>
      <span style="margin-left:10px;font-size:13px;color:#555">${labels.length} label(s) Â· ${opts.layout}</span>
    </div>
    <div>
      <button onclick="window.print()" style="padding:8px 18px;background:#526B50;color:#fff;border:none;border-radius:4px;font-weight:600;cursor:pointer">ðŸ–¨ Print Labels</button>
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

/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   â”€â”€ ADD PRODUCT MODAL â”€â”€
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */
function addProductModal(){
  modal(`<h2>Add New Product</h2>
  <form id="addProductForm" onsubmit="event.preventDefault();createProduct();" style="margin:0">
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px">
    <div><label class="crumb">Product name *</label><input class="inp" id="npName" name="name" required placeholder="e.g. Coca-Cola 500ml" style="width:100%"></div>
    <div><label class="crumb">SKU *</label><input class="inp" id="npSku" name="sku" required placeholder="e.g. COKE-500" style="width:100%"></div>
    <div><label class="crumb">Category</label><input class="inp" id="npCat" name="category" value="General" style="width:100%"></div>
    <div><label class="crumb">Type</label><select class="inp" id="npType" name="productType" style="width:100%"><option value="STANDARD">STANDARD</option><option value="SERIALIZED">SERIALIZED</option><option value="MATRIX">MATRIX</option><option value="BUNDLE">BUNDLE</option><option value="TRADE_IN">TRADE_IN</option></select></div>
    <div><label class="crumb">Cost price</label><input class="inp" id="npCost" name="costPrice" type="number" step="0.01" min="0" value="0" style="width:100%"></div>
    <div><label class="crumb">Selling price</label><input class="inp" id="npPrice" name="basePrice" type="number" step="0.01" min="0" value="0" style="width:100%"></div>
    <div><label class="crumb">Initial stock (${getBranchName()})</label><input class="inp" id="npStock" name="initialStock" type="number" min="0" value="10" style="width:100%"></div>
    <div><label class="crumb">Emoji icon</label><input class="inp" id="npIcon" name="iconEmoji" value="📦" style="width:100%"></div>
    <div style="grid-column:span 2">
      <label class="crumb">Barcode (leave blank for automatic Code 128)</label>
      <input class="inp" id="npBarcode" name="barcode" placeholder="Leave empty for auto-generated POS barcode, or enter manufacturer code" style="width:100%">
    </div>
  </div>
  <div style="display:flex;gap:8px;margin-top:14px">
    <button type="button" class="btn" onclick="closeModal()">Cancel</button>
    <button type="submit" class="btn p" style="flex:1">Create Product</button>
  </div>
  </form>`);
  setTimeout(()=>{ try{ document.getElementById('npName')?.focus(); }catch(e){} }, 30);
}

async function createProduct(){
  const nameEl=document.getElementById('npName');
  const skuEl=document.getElementById('npSku');
  const name=(nameEl?nameEl.value:'').trim();
  const sku=(skuEl?skuEl.value:'').trim();
  if(!name||!sku)return toast('Name and SKU are required',1);
  if(!S.useApi)return toast('Connect to database to create products',1);
  try{
    const body={
      sku,name,
      productType:document.getElementById('npType')?.value||'STANDARD',
      basePrice:Number(document.getElementById('npPrice')?.value)||0,
      costPrice:Number(document.getElementById('npCost')?.value)||0,
      category:(document.getElementById('npCat')?.value||'General').trim()||'General',
      iconEmoji:document.getElementById('npIcon')?.value||'📦',
      barcode:(document.getElementById('npBarcode')?.value||'').trim()||undefined,
      branchId:BRANCH,
      initialStock:Number(document.getElementById('npStock')?.value)||0
    };
    const r=await apiFetch('/products',{method:'POST',body:JSON.stringify(body)});
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||d.message||('Could not create product (HTTP '+r.status+')'));
    toast(`Product created: ${d.product?.name||name} (Barcode: ${d.product?.barcode||'n/a'})`);
    closeModal();
    await loadProducts();
    renderBarcodeDashboard();
  }catch(e){toast(e.message||'Could not create product',1);}
}

/* ─────────────────────────────────────────────────────────────
   ── REPORTS ──
   ───────────────────────────────────────────────────────────── */
async function renderReports(){
  const el=$('v-reports');
  el.innerHTML='<div class="card"><div class="empty">Loading reports?</div></div>';
  try{
    const range=(window.__reportRange||'MONTH');
    const r=await apiFetch(`/reports?branchId=${encodeURIComponent(BRANCH||'ALL')}&range=${encodeURIComponent(range)}`);
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'Could not load report');
    const t=d.totals||{};
    const by=d.paymentMethods||[];
    const top=d.topProducts||[];
    const staff=d.staffSales||[];
    const low=d.lowStock||[];
    el.innerHTML=`<div style="display:flex;gap:8px;margin-bottom:12px;align-items:center">
      <select class="inp" id="repRange" onchange="window.__reportRange=this.value;renderReports()">${['TODAY','WEEK','MONTH','YEAR'].map(x=>`<option ${x===range?'selected':''}>${x}</option>`).join('')}</select>
      <button class="btn" onclick="renderReports()">Refresh</button>
      <div class="sp"></div>
      <button class="btn p" onclick="openZReport()">Generate Z-Report</button>
    </div>
    <div class="grid k6">
      <div class="card kpi"><h3>Revenue</h3><b>${money(t.revenue||0)}</b></div>
      <div class="card kpi"><h3>Orders</h3><b>${Number(t.orders||0)}</b></div>
      <div class="card kpi"><h3>Average order</h3><b>${money(t.avg_order||0)}</b></div>
      <div class="card kpi"><h3>Discounts</h3><b>${money(t.discounts||0)}</b></div>
      <div class="card kpi"><h3>Tax</h3><b>${money(t.tax||0)}</b></div>
      <div class="card kpi"><h3>Gross subtotal</h3><b>${money(t.subtotal||0)}</b></div>
    </div>
    <div class="grid two" style="margin-top:14px">
      <div class="card"><h3>Payment methods</h3>${by.length?by.map(m=>`<div style="display:flex;justify-content:space-between;padding:6px 0"><span>${escHtml(m.method||'Unknown')} <span class="crumb">(${Number(m.count||0)})</span></span><b>${money(m.amount||0)}</b></div>`).join(''):'<div class="empty">No completed sales in this range.</div>'}</div>
      <div class="card"><h3>Top products</h3>${top.length?top.map(p=>`<div style="display:flex;justify-content:space-between;padding:6px 0"><span>${escHtml(p.name||p.sku||'Product')} <span class="crumb">?${Number(p.qty||0)}</span></span><b>${money(p.revenue||0)}</b></div>`).join(''):'<div class="empty">No product sales in this range.</div>'}</div>
    </div>
    <div class="grid two" style="margin-top:14px">
      <div class="card"><h3>Staff sales</h3>${staff.length?`<table><thead><tr><th>Cashier</th><th>Orders</th><th>Revenue</th></tr></thead><tbody>${staff.map(s=>`<tr><td>${escHtml(s.cashier||'Unknown')}</td><td>${Number(s.orders||0)}</td><td>${money(s.revenue||0)}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">No staff sales in this range.</div>'}</div>
      <div class="card"><h3>Low stock</h3>${low.length?`<table><thead><tr><th>Product</th><th>Branch</th><th>Qty</th><th>Threshold</th></tr></thead><tbody>${low.map(l=>`<tr><td>${escHtml(l.name||'')}</td><td>${escHtml(l.branch_name||'')}</td><td><span class="pill ${(Number(l.qty_on_hand)||0)<1?'bad':'warn'}">${Number(l.qty_on_hand||0)}</span></td><td>${Number(l.reorder_threshold||0)}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">No low-stock items.</div>'}</div>
    </div>`;
  }catch(e){ el.innerHTML=`<div class="card"><div class="empty">Could not load reports: ${escHtml(e.message)}</div></div>`; }
}

function openZReport(){
  modal(`<h2>End-of-day Z-Report</h2>
    <p class="crumb">Branch: <b>${escHtml(getBranchName())}</b>. Enter counted cash to compare against recorded cash sales.</p>
    <label class="crumb">Counted cash</label><input class="inp" id="zCash" type="number" min="0" step="0.01" value="0" style="width:100%">
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="submitZReport()">Generate</button></div>`);
}
async function submitZReport(){
  try{
    const body={branchId:BRANCH,countedCash:Number($('zCash').value)};
    const r=await apiFetch('/reports/z-report',{method:'POST',body}); const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'Could not generate Z-report');
    modal(`<h2>Z-Report ? ${escHtml(getBranchName())}</h2>
      <table>
        <tr><td>Orders</td><td>${Number(d.orders||0)}</td></tr>
        <tr><td>Gross sales</td><td>${money(d.grossSales||0)}</td></tr>
        <tr><td>Tax collected</td><td>${money(d.taxCollected||0)}</td></tr>
        <tr><td>Expected cash</td><td>${money(d.expectedCash||0)}</td></tr>
        <tr><td>Counted cash</td><td>${money(d.countedCash||0)}</td></tr>
        <tr><td>Variance</td><td><b style="color:${Number(d.variance||0)===0?'#2f7a63':'#b3392f'}">${money(d.variance||0)}</b></td></tr>
      </table>
      <div style="display:flex;gap:8px;margin-top:12px"><button class="btn p" onclick="closeModal()">Close</button></div>`,true);
  }catch(e){toast(e.message,1);}
}

addEventListener('keydown',e=>{
  if(e.key==='F2'){e.preventDefault();go('pos');$('q').focus();}
  if(e.key==='F4'){e.preventDefault();park();}
  if(e.key==='F8'){e.preventDefault();tender();}
  if(e.key==='Escape'){$('modal').classList.contains('on')?closeModal():clearCart();}
});

/* ?? Session/UI wiring ?? */
function hydrateSessionUI(){
  const name=SESSION_USER.name||'User';
  const role=SESSION.role()||'';
  if($('userName'))$('userName').textContent=name;
  if($('userRole'))$('userRole').textContent=role.replaceAll('_',' ');
  if($('userAv'))$('userAv').textContent=name.charAt(0).toUpperCase();
  const ctxSel=$('contextSwitch');
  const contexts=SESSION.contexts().filter(c=>c.type==='PLATFORM'||c.type==='TENANT');
  if(ctxSel&&contexts.length>1){
    ctxSel.style.display='';
    ctxSel.innerHTML=contexts.map(c=>{
      const value=c.type==='PLATFORM'?'PLATFORM':c.tenantId;
      const label=c.type==='PLATFORM'?'Platform admin':(c.tenantName||'Shop');
      const selected=(c.type==='PLATFORM'&&SESSION.context()==='PLATFORM')||(c.type==='TENANT'&&c.tenantId===SESSION.tenantId());
      return `<option value="${value}" ${selected?'selected':''}>${label}</option>`;
    }).join('');
  }
}
async function switchContext(value){
  try{
    if(value==='PLATFORM'){await SESSION.switchContext('PLATFORM');location.href='/platform-admin';return;}
    if(value&&value!==SESSION.tenantId()){await SESSION.switchContext(value);location.href='/app';}
  }catch(e){toast(e.message,1);hydrateSessionUI();}
}

/* ?? Realtime: live dashboard updates; financial data still comes from REST ?? */
let lastSaleEventAt=0;
function connectRealtime(){
  if(typeof io!=='function'||!SESSION.accessToken())return;
  try{
    const socket=io({auth:{token:SESSION.accessToken()},transports:['websocket','polling']});
    socket.on('sale.completed',async()=>{
      lastSaleEventAt=Date.now();
      await updateLiveMoney();
      if(document.querySelector('#v-overview.on'))renderOverview();
      if(document.querySelector('#v-orders.on')){ await loadOrderHistory(salesFilterState); renderOrders(); }
    });
    socket.on('connect_error',()=>{});
  }catch(e){}
}
let pollTimer=null;
function startPollingFallback(){
  clearInterval(pollTimer);
  pollTimer=setInterval(async()=>{
    if(document.hidden) return;
    if(Date.now()-lastSaleEventAt<45000) return;
    await updateLiveMoney();
    if(document.querySelector('#v-overview.on'))renderOverview();
  },45000);
}

/* ?? Back-office: real API-backed modules (replaces static demo MODS) ?? */
window.renderBackoffice=function(v){
  const map={po:renderPO,suppliers:renderSuppliers,promo:renderPromotions,cust:renderCustomers,emp:renderEmployees,branch:renderBranches,notif:renderNotifications,settings:renderSettings,billing:renderBilling,audit:renderAudit};
  if(map[v])map[v]();
};

async function renderPO(){
  const el=$('v-po'); if(!el)return; el.innerHTML='<div class="card"><div class="empty">Loading purchase orders?</div></div>';
  try{
    const [poRes, supRes, prodRes, brRes] = await Promise.all([apiFetch('/purchases'), apiFetch('/suppliers'), apiFetch('/products?branchId='+encodeURIComponent(BRANCH)), apiFetch('/branches')]);
    const po=(await poRes.json()).purchaseOrders||[];
    const sups=(await supRes.json()).suppliers||[];
    const products=(await prodRes.json()).products||[];
    const branches=(await brRes.json()).branches||[];
    el.innerHTML=`<div style="display:flex;gap:10px;margin-bottom:12px;align-items:center"><h3 style="margin:0">Purchase orders</h3><div class="sp"></div>${can('purchases.create')?'<button class="btn p" onclick="openNewPO()">+ New purchase order</button>':''}</div>
    <div class="card"><table><thead><tr><th>PO</th><th>Supplier</th><th>Branch</th><th>Status</th><th>Total</th><th>Created</th><th></th></tr></thead><tbody>
      ${po.length?po.map(o=>`<tr><td><b>${escHtml(o.po_number||'')}</b></td><td>${escHtml(o.supplier_name||'?')}</td><td>${escHtml(o.branch_name||'?')}</td><td>${cell(String(o.status||''))}</td><td>${money(o.total||0)}</td><td>${new Date(o.created_at).toLocaleDateString()}</td><td>${o.status!=='RECEIVED'&&o.status!=='CANCELLED'&&can('purchases.receive')?`<button class="btn" onclick="receivePO('${o.id}')">Receive</button>`:'<span class="crumb">?</span>'}</td></tr>`).join(''):'<tr><td colspan="7" class="empty">No purchase orders yet.</td></tr>'}
    </tbody></table></div>`;
    window.__poCtx={sups,products,branches};
  }catch(e){el.innerHTML=`<div class="card"><div class="empty">Could not load purchase orders: ${escHtml(e.message)}</div></div>`;}
}
function openNewPO(){
  const ctx=window.__poCtx||{sups:[],products:[],branches:BRANCHES};
  modal(`<h2>New purchase order</h2>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      <div><label class="crumb">Branch</label><select class="inp" id="poBranch" style="width:100%">${(ctx.branches||[]).map(b=>`<option value="${b.id}" ${b.id===BRANCH?'selected':''}>${escHtml(b.name)}</option>`).join('')}</select></div>
      <div><label class="crumb">Supplier</label><select class="inp" id="poSupplier" style="width:100%"><option value="">Select supplier</option>${(ctx.sups||[]).map(s=>`<option value="${s.id}">${escHtml(s.name)}</option>`).join('')}</select></div>
    </div>
    <div style="margin-top:8px"><label class="crumb">Product</label><select class="inp" id="poProduct" style="width:100%">${(ctx.products||[]).map(p=>`<option value="${p.id}" data-cost="${p.costPrice||0}">${escHtml(p.name)} (${escHtml(p.sku)})</option>`).join('')}</select></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px"><div><label class="crumb">Qty</label><input class="inp" id="poQty" type="number" min="1" value="10" style="width:100%"></div><div><label class="crumb">Unit cost</label><input class="inp" id="poCost" type="number" min="0" step="0.01" value="0" style="width:100%"></div></div>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="submitPO()">Create PO</button></div>`,true);
  const pSel=$('poProduct'); if(pSel&&pSel.selectedOptions[0])$('poCost').value=pSel.selectedOptions[0].dataset.cost||0;
  if(pSel)pSel.onchange=()=>{$('poCost').value=pSel.selectedOptions[0]?.dataset.cost||0;};
}
async function submitPO(){
  try{
    const body={branchId:$('poBranch').value,supplierId:$('poSupplier').value||undefined,status:'APPROVED',items:[{productId:$('poProduct').value,qtyOrdered:Number($('poQty').value),unitCost:Number($('poCost').value)}]};
    const r=await apiFetch('/purchases',{method:'POST',body}); const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'Could not create purchase order');
    closeModal(); toast('Purchase order created'); renderPO();
  }catch(e){toast(e.message,1);}
}
async function receivePO(id){
  if(!confirm('Receive this purchase order into stock? This will update inventory.'))return;
  try{const r=await apiFetch('/purchases/'+id+'/receive',{method:'POST'}); const d=await r.json().catch(()=>({})); if(!r.ok)throw new Error(d.error||'Receive failed'); toast('Purchase order received'); await loadProducts(); renderPO();}catch(e){toast(e.message,1);}
}

async function renderSuppliers(){
  const el=$('v-suppliers'); if(!el)return; el.innerHTML='<div class="card"><div class="empty">Loading suppliers?</div></div>';
  try{
    const r=await apiFetch('/suppliers'); const d=await r.json(); const rows=d.suppliers||[];
    el.innerHTML=`<div style="display:flex;gap:10px;margin-bottom:12px;align-items:center"><h3 style="margin:0">Suppliers</h3><div class="sp"></div>${can('suppliers.create')?'<button class="btn p" onclick="openNewSupplier()">+ New supplier</button>':''}</div>
    <div class="card"><table><thead><tr><th>Name</th><th>Contact</th><th>Phone</th><th>Email</th></tr></thead><tbody>
      ${rows.length?rows.map(s=>`<tr><td><b>${escHtml(s.name||'')}</b></td><td>${escHtml(s.contact_name||'?')}</td><td>${escHtml(s.phone||'?')}</td><td>${escHtml(s.email||'?')}</td></tr>`).join(''):'<tr><td colspan="4" class="empty">No suppliers yet.</td></tr>'}
    </tbody></table></div>`;
  }catch(e){el.innerHTML=`<div class="card"><div class="empty">Could not load suppliers: ${escHtml(e.message)}</div></div>`;}
}
function openNewSupplier(){
  modal(`<h2>New supplier</h2>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      <div><label class="crumb">Name</label><input class="inp" id="sName" style="width:100%"></div>
      <div><label class="crumb">Contact name</label><input class="inp" id="sContact" style="width:100%"></div>
      <div><label class="crumb">Phone</label><input class="inp" id="sPhone" style="width:100%"></div>
      <div><label class="crumb">Email</label><input class="inp" id="sEmail" style="width:100%"></div>
    </div>
    <label class="crumb">Address</label><input class="inp" id="sAddr" style="width:100%">
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="submitSupplier()">Save supplier</button></div>`,true);
}
async function submitSupplier(){
  try{
    const body={name:$('sName').value.trim(),contactName:$('sContact').value.trim(),phone:$('sPhone').value.trim(),email:$('sEmail').value.trim(),address:$('sAddr').value.trim()};
    const r=await apiFetch('/suppliers',{method:'POST',body}); const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'Could not save supplier');
    closeModal(); toast('Supplier saved'); renderSuppliers();
  }catch(e){toast(e.message,1);}
}

async function renderPromotions(){
  const el=$('v-promo'); if(!el)return; el.innerHTML='<div class="card"><div class="empty">Loading promotions?</div></div>';
  try{
    const r=await apiFetch('/promotions'); const d=await r.json(); const rows=d.promotions||[];
    el.innerHTML=`<div style="display:flex;gap:10px;margin-bottom:12px;align-items:center"><h3 style="margin:0">Promotions</h3><div class="sp"></div>${can('promotions.manage')?'<button class="btn p" onclick="openNewPromo()">+ New promotion</button>':''}</div>
    <div class="card"><table><thead><tr><th>Name</th><th>Type</th><th>Value</th><th>Window</th><th>Status</th><th></th></tr></thead><tbody>
      ${rows.length?rows.map(p=>`<tr><td><b>${escHtml(p.name||'')}</b></td><td>${escHtml(p.type||'')}</td><td>${p.type==='PERCENTAGE'?Number(p.value)+'%':money(p.value||0)}</td><td>${p.starts_at?new Date(p.starts_at).toLocaleDateString():'?'} ? ${p.ends_at?new Date(p.ends_at).toLocaleDateString():'?'}</td><td>${cell(p.is_active?'Active':'Closed')}</td><td>${can('promotions.manage')?`<button class="btn" onclick="togglePromo('${p.id}',${!p.is_active})">${p.is_active?'Deactivate':'Activate'}</button>`:''}</td></tr>`).join(''):'<tr><td colspan="6" class="empty">No promotions yet.</td></tr>'}
    </tbody></table></div>`;
  }catch(e){el.innerHTML=`<div class="card"><div class="empty">Could not load promotions: ${escHtml(e.message)}</div></div>`;}
}
function openNewPromo(){
  modal(`<h2>New promotion</h2>
    <label class="crumb">Name</label><input class="inp" id="prName" style="width:100%">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px"><div><label class="crumb">Type</label><select class="inp" id="prType" style="width:100%"><option value="PERCENTAGE">Percentage</option><option value="FIXED">Fixed amount</option><option value="BOGO">BOGO</option></select></div><div><label class="crumb">Value</label><input class="inp" id="prValue" type="number" step="0.01" value="10" style="width:100%"></div></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px"><div><label class="crumb">Starts</label><input class="inp" id="prStart" type="date" style="width:100%"></div><div><label class="crumb">Ends</label><input class="inp" id="prEnd" type="date" style="width:100%"></div></div>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="submitPromo()">Save</button></div>`);
}
async function submitPromo(){
  try{
    const body={name:$('prName').value.trim(),type:$('prType').value,value:Number($('prValue').value),startsAt:$('prStart').value||undefined,endsAt:$('prEnd').value||undefined,isActive:true};
    const r=await apiFetch('/promotions',{method:'POST',body}); const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'Could not save promotion');
    closeModal(); toast('Promotion saved'); renderPromotions();
  }catch(e){toast(e.message,1);}
}
async function togglePromo(id,isActive){
  try{const r=await apiFetch('/promotions/'+id,{method:'PATCH',body:{isActive}}); const d=await r.json().catch(()=>({})); if(!r.ok)throw new Error(d.error||'Update failed'); renderPromotions();}catch(e){toast(e.message,1);}
}

async function renderCustomers(){
  const el=$('v-cust'); if(!el)return; el.innerHTML='<div class="card"><div class="empty">Loading customers?</div></div>';
  try{
    const r=await apiFetch('/customers?limit=200'); const d=await r.json(); const rows=d.customers||[];
    el.innerHTML=`<div style="display:flex;gap:10px;margin-bottom:12px;align-items:center"><h3 style="margin:0">Customers & loyalty</h3><div class="sp"></div>${can('customers.create')?'<button class="btn p" onclick="openNewCustomer()">+ New customer</button>':''}</div>
    <div class="card"><table><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Tier</th><th>Lifetime spend</th><th>Points</th><th>Wallet</th></tr></thead><tbody>
      ${rows.length?rows.map(c=>`<tr><td><b>${escHtml(c.name||'')}</b></td><td>${escHtml(c.phone||'?')}</td><td>${escHtml(c.email||'?')}</td><td>${cell(c.tier||'STANDARD')}</td><td>${money(c.lifetime_spend||0)}</td><td>${Number(c.loyalty_points||0)}</td><td>${money(c.wallet_balance||0)}</td></tr>`).join(''):'<tr><td colspan="7" class="empty">No customers yet.</td></tr>'}
    </tbody></table></div>`;
  }catch(e){el.innerHTML=`<div class="card"><div class="empty">Could not load customers: ${escHtml(e.message)}</div></div>`;}
}
function openNewCustomer(){
  modal(`<h2>New customer</h2>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><div><label class="crumb">Name</label><input class="inp" id="cName" style="width:100%"></div><div><label class="crumb">Tier</label><select class="inp" id="cTier" style="width:100%"><option>STANDARD</option><option>VIP</option><option>EMPLOYEE</option><option>WHOLESALE</option></select></div><div><label class="crumb">Phone</label><input class="inp" id="cPhone" style="width:100%"></div><div><label class="crumb">Email</label><input class="inp" id="cEmail" style="width:100%"></div></div>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="submitCustomer()">Save</button></div>`);
}
async function submitCustomer(){
  try{
    const body={name:$('cName').value.trim(),tier:$('cTier').value,phone:$('cPhone').value.trim(),email:$('cEmail').value.trim()};
    const r=await apiFetch('/customers',{method:'POST',body}); const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'Could not save customer');
    closeModal(); toast('Customer saved'); await loadCustomers(); renderCustomers();
  }catch(e){toast(e.message,1);}
}

async function renderEmployees(){
  const el=$('v-emp'); if(!el)return; el.innerHTML='<div class="card"><div class="empty">Loading employees...</div></div>';
  try{
    const [eRes,bRes,profileRes]=await Promise.all([apiFetch('/employees'), apiFetch('/branches'), apiFetch('/shop/profile').catch(()=>null)]);
    const rows=(await eRes.json()).employees||[]; const branches=(await bRes.json()).branches||[];
    let shopCode=''; try{ const p=profileRes&&profileRes.ok?await profileRes.json():null; shopCode=(p&&p.tenant&&p.tenant.shop_code)||''; }catch(e){}
    const pending=rows.filter(e=>e.membership_status==='PENDING');
    const active=rows.filter(e=>e.membership_status!=='PENDING');
    const statusPill=(st)=> st==='ACTIVE'?'<span class="pill ok">Active</span>':st==='PENDING'?'<span class="pill warn">Pending approval</span>':st==='REJECTED'?'<span class="pill bad">Rejected</span>':'<span class="pill">Suspended</span>';
    const branchOpts=(sel)=>'<option value="">All / unassigned</option>'+(branches||[]).map(b=>'<option value="'+escHtml(b.id)+'"'+(sel===b.id?' selected':'')+'>'+escHtml(b.name)+'</option>').join('');
    el.innerHTML=`
    <div style="display:flex;gap:10px;margin-bottom:12px;align-items:center;flex-wrap:wrap">
      <div><h3 style="margin:0">Employees & access</h3><div class="crumb">Share your Shop ID with cashiers/managers so they can request access. Approve them here.</div></div>
      <div class="sp"></div>
      <div class="pill" style="font-size:13px;padding:8px 10px">Shop ID: <b id="shopCodeVal">${escHtml(shopCode||'—')}</b> ${shopCode?'<button class="btn" style="margin-left:8px;padding:2px 8px" onclick="navigator.clipboard&&navigator.clipboard.writeText(\''+escHtml(shopCode)+'\').then(()=>toast(\'Shop ID copied\'))">Copy</button>':''}</div>
      ${can('employees.create')?'<button class="btn p" onclick="openNewEmployee()">+ New employee</button>':''}
    </div>
    ${pending.length?'<div class="card" style="margin-bottom:12px;border:1px solid #e6c97a"><h3 style="margin-top:0">Pending access requests</h3><table><thead><tr><th>Name</th><th>Email</th><th>Requested role</th><th>Assign branch</th><th>Action</th></tr></thead><tbody>'+
      pending.map(e=>'<tr><td><b>'+escHtml(e.full_name||'?')+'</b></td><td>'+escHtml(e.email||'?')+'</td><td>'+escHtml(String(e.role||'').replaceAll('_',' '))+'</td><td><select class="inp" id="appr-branch-'+escHtml(e.membership_id)+'" style="min-width:160px">'+branchOpts(e.branch_id)+'</select></td><td style="white-space:nowrap">'+(can('employees.update')?'<button class="btn p" style="padding:4px 10px" onclick="approveEmployee(\''+escHtml(e.membership_id)+'\')">Approve</button> <button class="btn d" style="padding:4px 10px" onclick="rejectEmployee(\''+escHtml(e.membership_id)+'\')">Reject</button>':'<span class="crumb">No permission</span>')+'</td></tr>').join('')+
    '</tbody></table></div>':''}
    <div class="card"><h3 style="margin-top:0">All staff</h3><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Branch</th><th>Manager PIN</th><th>Status</th></tr></thead><tbody>
      ${active.length?active.map(e=>'<tr><td><b>'+escHtml(e.full_name||'?')+'</b></td><td>'+escHtml(e.email||'?')+'</td><td>'+escHtml(String(e.role||'').replaceAll('_',' '))+'</td><td>'+escHtml(e.branch_name||'All / unassigned')+'</td><td>'+(e.has_manager_pin?'<span class="pill ok">Set</span>':'<span class="pill">No</span>')+'</td><td>'+statusPill(e.membership_status)+'</td></tr>').join(''):'<tr><td colspan="6" class="empty">No staff members yet.</td></tr>'}
    </tbody></table></div>`;
    window.__empBranches=branches;
  }catch(e){el.innerHTML=`<div class="card"><div class="empty">Could not load employees: ${escHtml(e.message)}</div></div>`;}
}
async function approveEmployee(membershipId){
  try{
    const sel=document.getElementById('appr-branch-'+membershipId);
    const body={branchId: sel && sel.value ? sel.value : null};
    const r=await apiFetch('/employees/'+encodeURIComponent(membershipId)+'/approve',{method:'POST',body:JSON.stringify(body)});
    const d=await r.json().catch(()=>({})); if(!r.ok) throw new Error(d.error||'Could not approve');
    toast('Staff access approved'); renderEmployees();
  }catch(e){toast(e.message,1);}
}
async function rejectEmployee(membershipId){
  if(!confirm('Reject this access request?')) return;
  try{
    const r=await apiFetch('/employees/'+encodeURIComponent(membershipId)+'/reject',{method:'POST',body:'{}'});
    const d=await r.json().catch(()=>({})); if(!r.ok) throw new Error(d.error||'Could not reject');
    toast('Request rejected'); renderEmployees();
  }catch(e){toast(e.message,1);}
}

function openNewEmployee(){
  const branches=window.__empBranches||BRANCHES;
  modal(`<h2>New employee</h2>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      <div><label class="crumb">Full name</label><input class="inp" id="eName" style="width:100%"></div>
      <div><label class="crumb">Email</label><input class="inp" id="eEmail" type="email" style="width:100%"></div>
      <div><label class="crumb">Role</label><select class="inp" id="eRole" style="width:100%"><option value="CASHIER">Cashier</option><option value="STORE_MANAGER">Store manager</option><option value="INVENTORY_CLERK">Inventory clerk</option><option value="TENANT_OWNER">Tenant owner</option></select></div>
      <div><label class="crumb">Branch</label><select class="inp" id="eBranch" style="width:100%"><option value="">All / unassigned</option>${(branches||[]).map(b=>`<option value="${b.id}">${escHtml(b.name)}</option>`).join('')}</select></div>
      <div><label class="crumb">Password</label><input class="inp" id="ePass" type="password" style="width:100%"></div>
      <div><label class="crumb">Manager PIN (6 digits, managers/owners)</label><input class="inp" id="ePin" maxlength="6" inputmode="numeric" style="width:100%"></div>
    </div>
    <p class="crumb" style="margin-top:8px">Password must be strong (10+ chars, upper/lower/number/symbol). PIN is optional; only owners/managers can approve overrides.</p>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="submitEmployee()">Create employee</button></div>`,true);
}
async function submitEmployee(){
  try{
    const body={fullName:$('eName').value.trim(),email:$('eEmail').value.trim(),role:$('eRole').value,branchId:$('eBranch').value||undefined,password:$('ePass').value,managerPin:$('ePin').value.trim()||undefined};
    const r=await apiFetch('/employees',{method:'POST',body}); const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'Could not create employee');
    closeModal(); toast('Employee created'); renderEmployees();
  }catch(e){toast(e.message,1);}
}

async function renderBranches(){
  const el=$('v-branch'); if(!el)return; el.innerHTML='<div class="card"><div class="empty">Loading branches?</div></div>';
  try{
    const r=await apiFetch('/branches?includeInactive=true'); const d=await r.json(); const rows=d.branches||[];
    el.innerHTML=`<div style="display:flex;gap:10px;margin-bottom:12px;align-items:center"><h3 style="margin:0">Branches</h3><div class="sp"></div>${can('branches.create')?'<button class="btn p" onclick="openNewBranch()">+ New branch</button>':''}</div>
    <div class="card"><table><thead><tr><th>Branch</th><th>Address</th><th>Status</th></tr></thead><tbody>
      ${rows.length?rows.map(b=>`<tr><td><b>${escHtml(b.name||'')}</b></td><td>${escHtml(b.address||'?')}</td><td>${cell(b.is_active?'Active':'Closed')}</td></tr>`).join(''):'<tr><td colspan="3" class="empty">No branches.</td></tr>'}
    </tbody></table></div>`;
  }catch(e){el.innerHTML=`<div class="card"><div class="empty">Could not load branches: ${escHtml(e.message)}</div></div>`;}
}
function openNewBranch(){ modal(`<h2>New branch</h2><label class="crumb">Name</label><input class="inp" id="bName" style="width:100%"><label class="crumb">Address</label><input class="inp" id="bAddr" style="width:100%"><div style="display:flex;gap:8px;margin-top:12px"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="submitBranch()">Create</button></div>`); }
async function submitBranch(){
  try{ const body={name:$('bName').value.trim(),address:$('bAddr').value.trim()}; const r=await apiFetch('/branches',{method:'POST',body}); const d=await r.json().catch(()=>({})); if(!r.ok)throw new Error(d.error||'Could not create branch'); closeModal(); toast('Branch created'); await loadBranches(); renderBranches(); }catch(e){toast(e.message,1);}
}

async function renderNotifications(){
  const el=$('v-notif'); if(!el)return; el.innerHTML='<div class="card"><div class="empty">Loading notifications?</div></div>';
  try{
    const r=await apiFetch('/notifications'); const d=await r.json(); const rows=d.notifications||[];
    el.innerHTML=`<div class="card"><h3>Notifications</h3><table><thead><tr><th>Type</th><th>Title</th><th>Detail</th><th>When</th></tr></thead><tbody>
      ${rows.length?rows.map(n=>`<tr><td>${escHtml(n.type||'')}</td><td><b>${escHtml(n.title||'')}</b></td><td>${escHtml(n.body||'')}</td><td>${new Date(n.created_at).toLocaleString()}</td></tr>`).join(''):'<tr><td colspan="4" class="empty">No notifications.</td></tr>'}
    </tbody></table></div>`;
  }catch(e){el.innerHTML=`<div class="card"><div class="empty">Could not load notifications: ${escHtml(e.message)}</div></div>`;}
}

async function renderSettings(){
  const el=$('v-settings'); if(!el)return; el.innerHTML='<div class="card"><div class="empty">Loading settings?</div></div>';
  try{
    const r=await apiFetch('/shop/settings'); const d=await r.json(); const s=d.settings||{}; const t=d.tenant||{};
    const ro=!can('settings.update');
    el.innerHTML=`<div class="card" style="max-width:860px"><h3>Shop settings</h3>
      <p class="crumb">These values come from the database and are used by checkout/tax calculations. ${ro?'You have read-only access.':''}</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px">
        <div><label class="crumb">Shop name</label><input class="inp" value="${escHtml(t.name||'')}" disabled style="width:100%"></div>
        <div><label class="crumb">Currency (ISO)</label><input class="inp" id="sCurrency" value="${escHtml(s.currency||'BDT')}" ${ro?'disabled':''} style="width:100%"></div>
        <div><label class="crumb">Tax rate (decimal, e.g. 0.08)</label><input class="inp" id="sTax" type="number" step="0.0001" min="0" max="1" value="${Number(s.tax_rate??0.08)}" ${ro?'disabled':''} style="width:100%"></div>
        <div><label class="crumb">Low stock threshold</label><input class="inp" id="sLow" type="number" min="0" value="${Number(s.low_stock_threshold??5)}" ${ro?'disabled':''} style="width:100%"></div>
        <div><label class="crumb">Cashier max discount %</label><input class="inp" id="sCashMax" type="number" min="0" value="${Number(s.cashier_max_discount??10)}" ${ro?'disabled':''} style="width:100%"></div>
        <div><label class="crumb">Manager discount limit %</label><input class="inp" id="sMgrMax" type="number" min="0" value="${Number(s.manager_discount_limit??100)}" ${ro?'disabled':''} style="width:100%"></div>
        <div><label class="crumb">Warranty price</label><input class="inp" id="sWarranty" type="number" min="0" step="0.01" value="${Number(s.warranty_price??29.99)}" ${ro?'disabled':''} style="width:100%"></div>
        <div><label class="crumb">Gift wrap price</label><input class="inp" id="sGift" type="number" min="0" step="0.01" value="${Number(s.gift_wrap_price??4.99)}" ${ro?'disabled':''} style="width:100%"></div>
        <div><label class="crumb">Invoice prefix</label><input class="inp" id="sInv" value="${escHtml(s.invoice_prefix||'INV')}" ${ro?'disabled':''} style="width:100%"></div>
        <div><label class="crumb">Timezone</label><input class="inp" id="sTz" value="${escHtml(s.timezone||'Asia/Dhaka')}" ${ro?'disabled':''} style="width:100%"></div>
        <div style="grid-column:span 2"><label class="crumb">Receipt footer</label><input class="inp" id="sFooter" value="${escHtml(s.receipt_footer||'')}" ${ro?'disabled':''} style="width:100%"></div>
      </div>
      ${!ro?'<div style="margin-top:12px"><button class="btn p" onclick="saveSettings()">Save settings</button></div>':''}
    </div>`;
  }catch(e){el.innerHTML=`<div class="card"><div class="empty">Could not load settings: ${escHtml(e.message)}</div></div>`;}
}
async function saveSettings(){
  try{
    const body={currency:$('sCurrency').value.trim().toUpperCase(),taxRate:Number($('sTax').value),lowStockThreshold:Number($('sLow').value),cashierMaxDiscount:Number($('sCashMax').value),managerDiscountLimit:Number($('sMgrMax').value),warrantyPrice:Number($('sWarranty').value),giftWrapPrice:Number($('sGift').value),invoicePrefix:$('sInv').value.trim(),timezone:$('sTz').value.trim(),receiptFooter:$('sFooter').value};
    const r=await apiFetch('/shop/settings',{method:'PUT',body}); const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'Could not save settings');
    toast('Settings saved'); await loadShopConfig(); renderSettings();
  }catch(e){toast(e.message,1);}
}

async function renderBilling(){
  const el=$('v-billing'); if(!el)return; el.innerHTML='<div class="card"><div class="empty">Loading billing?</div></div>';
  try{
    const r=await apiFetch('/billing'); const d=await r.json();
    const sub=d.subscription||{}; const plan=d.plan||{}; const payments=d.payments||[];
    const active=['ACTIVE','TRIALING','PAST_DUE'].includes(String(sub.status||'').toUpperCase());
    el.innerHTML=`<div class="grid" style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
      <div class="card"><h3>Current plan</h3>
        <div style="font-size:28px;font-weight:800;margin:6px 0">${escHtml(plan.display_name||plan.code||'OmniRetail')}</div>
        <div>${cell(sub.status||'NO_SUBSCRIPTION')} <span class="crumb">${escHtml(sub.billing_interval||'?')}</span></div>
        <table style="margin-top:10px"><tr><td>Monthly</td><td><b>${money(plan.monthly_price||0)}</b></td></tr><tr><td>Annual</td><td><b>${money(plan.annual_price||0)}</b></td></tr><tr><td>Trial ends</td><td>${sub.trial_ends_at?new Date(sub.trial_ends_at).toLocaleDateString():'?'}</td></tr><tr><td>Current period ends</td><td>${sub.current_period_end?new Date(sub.current_period_end).toLocaleDateString():'?'}</td></tr></table>
        ${!active?'<p class="crumb" style="margin-top:10px;color:#b3392f">Business actions are paused until billing is active. You can still submit a payment reference here.</p>':''}
      </div>
      <div class="card"><h3>Submit manual payment reference</h3>
        <p class="crumb">Pay by bank transfer or mobile wallet, then submit the reference. A platform admin verifies it before activation. No automatic success is claimed.</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <div><label class="crumb">Amount</label><input class="inp" id="payAmt" type="number" step="0.01" value="${Number(plan.monthly_price||0)}" style="width:100%"></div>
          <div><label class="crumb">Interval</label><select class="inp" id="payInterval" style="width:100%"><option value="MONTHLY">Monthly</option><option value="ANNUAL">Annual</option></select></div>
          <div><label class="crumb">Method</label><select class="inp" id="payMethod" style="width:100%"><option value="BANK">Bank transfer</option><option value="MANUAL">Manual</option><option value="BKASH">bKash (reference)</option><option value="NAGAD">Nagad (reference)</option></select></div>
          <div><label class="crumb">Reference / transaction ID</label><input class="inp" id="payRef" style="width:100%" placeholder="e.g. TRX123456"></div>
        </div>
        <label class="crumb">Note</label><input class="inp" id="payNote" style="width:100%" placeholder="Optional note">
        <div style="margin-top:10px"><button class="btn p" onclick="submitPaymentRef()">Submit for verification</button></div>
      </div>
    </div>
    <div class="card" style="margin-top:12px"><h3>Payment history</h3>
      <table><thead><tr><th>Date</th><th>Amount</th><th>Method</th><th>Reference</th><th>Status</th><th>Reason</th></tr></thead><tbody>
        ${payments.length?payments.map(p=>`<tr><td>${new Date(p.created_at).toLocaleString()}</td><td>${money(p.amount)}</td><td>${escHtml(p.method||'')}</td><td>${escHtml(p.reference||'?')}</td><td>${cell(p.status||'')}</td><td>${escHtml(p.rejection_reason||'?')}</td></tr>`).join(''):'<tr><td colspan="6" class="empty">No payments submitted yet.</td></tr>'}
      </tbody></table>
    </div>`;
  }catch(e){el.innerHTML=`<div class="card"><div class="empty">Could not load billing: ${escHtml(e.message)}</div></div>`;}
}
async function submitPaymentRef(){
  try{
    const body={amount:Number($('payAmt').value),interval:$('payInterval').value,method:$('payMethod').value,reference:$('payRef').value.trim(),note:$('payNote').value.trim()};
    const r=await apiFetch('/billing/payments',{method:'POST',body}); const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'Could not submit payment');
    toast('Payment reference submitted for verification');
    renderBilling();
  }catch(e){toast(e.message,1);}
}

async function renderAudit(){
  const el=$('v-audit'); if(!el)return; el.innerHTML='<div class="card"><div class="empty">Loading audit logs?</div></div>';
  try{
    const r=await apiFetch('/audit-logs?limit=200'); const d=await r.json(); const rows=d.logs||[];
    el.innerHTML=`<div class="card"><h3>Audit log</h3><table><thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Entity</th><th>Details</th></tr></thead><tbody>
      ${rows.length?rows.map(l=>`<tr><td>${new Date(l.timestamp).toLocaleString()}</td><td><b>${escHtml(l.action_type||'')}</b></td><td>${escHtml(l.actor_email||'?')}</td><td>${escHtml(String(l.entity_id||'').slice(0,12))}</td><td class="crumb">${escHtml(JSON.stringify(l.payload_snapshot_json||{}).slice(0,120))}</td></tr>`).join(''):'<tr><td colspan="5" class="empty">No audit entries.</td></tr>'}
    </tbody></table></div>`;
  }catch(e){el.innerHTML=`<div class="card"><div class="empty">Could not load audit logs: ${escHtml(e.message)}</div></div>`;}
}

/* ?? Bootstrap ?? */
(async()=>{
  hydrateSessionUI();
  await loadShopConfig();
  await loadBranches();
  await loadCustomers();
  await loadProducts();
  await loadOrderHistory();
  await updateLiveMoney();
  await counters();
  go('overview');
  connectRealtime();
  startPollingFallback();
  if(navigator.onLine)syncQueue(false);
})();
