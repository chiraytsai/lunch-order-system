const $=s=>document.querySelector(s),el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
const option=(text,value=text)=>new Option(text,value);
const storageKey='lunch-order-phase4-public-qa';let config,today,selected,browserKey,pending;
const errors={ORDERING_CLOSED:'此場次尚未開放或已收單。',ORDERING_PAUSED:'本場暫停訂購。',DUPLICATE_NAME:'此瀏覽器的同名訂單已成立，請先取消再重訂。',INVALID_LOCATION:'取餐地點已變更，請重新選擇。',ITEM_UNAVAILABLE:'餐點已停售或變更，請更新菜單。',RESULT_UNCERTAIN:'操作結果待核對。請重送原操作，避免另建新單。'};
async function api(path,payload=null,params={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);let reply;
 try{const r=await fetch(config.endpoint,{method:'POST',credentials:'omit',redirect:'follow',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({path,payload,params}),signal:controller.signal});if(!r.ok)throw Error('RESULT_UNCERTAIN');reply=await r.json();}
 catch(_){throw Error('RESULT_UNCERTAIN');}finally{clearTimeout(timer);}
 if(!reply||!reply.ok)throw Error(reply?.code||'RESULT_UNCERTAIN');return reply.data;
}
async function run(fn){try{await fn();}catch(e){$('#status').textContent=errors[e.message]||'目前無法完成操作，請更新後再試。';}}
function fieldLabel(text,control){const n=el('label',text);n.append(control);return n;}
const menu=()=>selected?.items||[];
function lineInput(row){return {itemId:row.querySelector('[name=item]').value,quantity:Number(row.querySelector('[name=quantity]').value),optionIds:[...row.querySelectorAll('[data-option]:checked,select[data-choice] option:checked')].map(x=>x.value).filter(Boolean),texts:Object.fromEntries([...row.querySelectorAll('[data-text]')].map(x=>[x.dataset.text,x.value])),note:row.querySelector('[name=note]').value};}
function estimate(){let total=0;for(const row of $('#lines').children){const input=lineInput(row),item=menu().find(x=>x.id===input.itemId);if(item){const unit=item.price+item.fields.flatMap(f=>f.options).filter(o=>input.optionIds.includes(o.id)).reduce((n,o)=>n+o.delta,0),subtotal=unit*input.quantity;total+=subtotal;row.querySelector('[data-unit]').textContent=unit+' 元';row.querySelector('[data-total]').textContent=subtotal+' 元';}}$('#estimate').textContent=total+' 元';}

function addLine(){
 const row=el('tr');row.className='line';const itemSelect=el('select');itemSelect.name='item';itemSelect.append(...menu().map(x=>option(x.name+'・'+x.price+' 元',x.id)));const custom=el('div');
 const quantity=el('input');Object.assign(quantity,{name:'quantity',type:'number',min:1,max:99,step:1,value:1,required:true});const note=el('input');Object.assign(note,{name:'note',maxLength:60});
 const draw=()=>{custom.replaceChildren();const item=menu().find(x=>x.id===itemSelect.value);for(const field of item?.fields||[]){if(field.kind==='single'){
  const select=el('select');select.dataset.choice='true';select.required=field.required;if(!field.required)select.append(option('不選擇',''));select.append(...field.options.map(o=>option(o.label+(o.delta?'（'+(o.delta>0?'+':'')+o.delta+' 元）':''),o.id)));const d=field.options.find(o=>o.default);if(d)select.value=d.id;custom.append(fieldLabel(field.label,select));
 }else if(field.kind==='text'){const input=el('input');input.dataset.text=field.label;input.maxLength=60;input.required=field.required;custom.append(fieldLabel(field.label,input));}
 else{const group=el('fieldset');group.append(el('legend',field.label));for(const o of field.options){const input=el('input');Object.assign(input,{type:'checkbox',value:o.id,checked:Boolean(o.default)});input.dataset.option='true';group.append(fieldLabel(o.label+'（'+o.delta+' 元）',input));}custom.append(group);}}estimate();};
 itemSelect.addEventListener('change',draw);const remove=el('button','移除此餐點');remove.type='button';remove.addEventListener('click',()=>{row.remove();estimate();});
 const unit=el('output'),total=el('output');unit.dataset.unit='true';total.dataset.total='true';for(const control of [fieldLabel('餐點',itemSelect),custom,fieldLabel('單價',unit),fieldLabel('數量',quantity),fieldLabel('總價',total),fieldLabel('備註',note),remove]){const cell=el('td');cell.append(control);row.append(cell);}row.addEventListener('input',estimate);row.addEventListener('change',estimate);$('#lines').append(row);draw();
}
async function lists(){
 if(!selected){$('#mine').replaceChildren();$('#public-orders').replaceChildren();return;}
 const sessionId=selected.id;
 const [mine,publicRows]=await Promise.all([api('/api/mine',{sessionId:selected.id,browserKey}),api('/api/orders',null,{session:selected.id,location:$('#filter').value})]);
 if(selected?.id!==sessionId)return;
 $('#mine').replaceChildren();for(const order of mine){const card=el('div');card.className='line';card.append(el('strong',order.name+'・'+(selected.locationNames[order.location]||order.location)+'・'+order.amount+' 元'),el('p',order.lines.map(l=>l.name+' '+l.options.map(o=>o.label).join('、')+' × '+l.quantity+(l.note?'［'+l.note+'］':'')).join('\n')));const button=el('button','取消此訂單');button.type='button';button.disabled=!selected.openNow||Boolean(pending);button.addEventListener('click',()=>{if(confirm('確認取消這筆訂單？'))void run(()=>send('/api/cancel',{sessionId:selected.id,orderId:order.id,browserKey,requestId:crypto.randomUUID()}));});card.append(button);$('#mine').append(card);}
 $('#public-orders').replaceChildren();for(const o of publicRows)$('#public-orders').append(el('p',o.name+'｜'+o.items.map(l=>l.name+' × '+l.quantity).join('、')+'｜'+o.amount+' 元'));
}
function syncButtons(){const disabled=Boolean(pending)||!selected?.openNow;$('#submit-order').disabled=disabled;$('#add-line').disabled=Boolean(pending)||!menu().length;$('#retry-order').hidden=!pending;for(const input of $('#order').querySelectorAll('input,select'))input.disabled=Boolean(pending);}
async function select(){selected=today.sessions.find(s=>s.id===$('#session').value);const places=selected?.locations||[],names=selected?.locationNames||{};
 const old=$('#order').elements.place.value;$('#order').elements.place.replaceChildren(option('請選擇',''),...places.map(id=>option(names[id]||id,id)));if(places.includes(old))$('#order').elements.place.value=old;
 $('#filter').replaceChildren(option('全部地點',''),...places.map(id=>option(names[id]||id,id)));$('#session-state').textContent=!selected?'未安排訂餐':selected.cancelled?'本場已取消':selected.paused?'本場暫停訂購':selected.openNow?'開放中 '+selected.open.slice(0,5)+'–'+selected.close.slice(0,5):'尚未開放或已收單';
 if(selected?.phone)$('#session-state').textContent+='・店家電話 '+selected.phone;
 $('#lines').replaceChildren();if(menu().length)addLine();syncButtons();await lists();
}
async function refresh(){const old=$('#session').value;today=await api('/api/today');$('#session').replaceChildren(...today.sessions.map(s=>option(s.store+'・'+s.open.slice(0,5),s.id)));$('#session').closest('label').hidden=today.sessions.length===1;if(today.sessions.some(s=>s.id===old))$('#session').value=old;await select();}
async function send(path,payload){if(pending)throw Error('RESULT_UNCERTAIN');pending={path,payload};localStorage.setItem(storageKey+'-pending',JSON.stringify(pending));await retry();}
async function retry(){if(!pending)return;syncButtons();try{await api(pending.path,pending.payload);pending=undefined;localStorage.removeItem(storageKey+'-pending');$('#status').textContent='操作已完成。';}catch(e){if(e.message!=='RESULT_UNCERTAIN'){pending=undefined;localStorage.removeItem(storageKey+'-pending');}throw e;}finally{syncButtons();await lists();}}
$('#order').addEventListener('submit',event=>{event.preventDefault();void run(async()=>{const form=$('#order');const payload={sessionId:selected.id,browserKey,requestId:crypto.randomUUID(),name:form.elements.customerName.value,location:form.elements.place.value,lines:[...$('#lines').children].map(lineInput)};if(form.elements.remember.checked)localStorage.setItem(storageKey+'-preferences',JSON.stringify({name:payload.name,location:payload.location}));else localStorage.removeItem(storageKey+'-preferences');await send('/api/place',payload);});});
$('#session').addEventListener('change',()=>void run(select));$('#filter').addEventListener('change',()=>void run(lists));$('#refresh').addEventListener('click',()=>void run(refresh));$('#add-line').addEventListener('click',addLine);$('#retry-order').addEventListener('click',()=>void run(retry));
void run(async()=>{config=await fetch('./config.json').then(r=>r.json());if(!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(config.endpoint||'')){$('#status').textContent='系統尚未開放訂餐。';$('#order').hidden=true;return;}
 try{browserKey=localStorage.getItem(storageKey+'-browser')||crypto.randomUUID();localStorage.setItem(storageKey+'-browser',browserKey);pending=JSON.parse(localStorage.getItem(storageKey+'-pending')||'null');const preferences=JSON.parse(localStorage.getItem(storageKey+'-preferences')||'null');if(preferences){$('#order').elements.customerName.value=preferences.name;$('#order').elements.remember.checked=true;$('#order').elements.place.append(option(preferences.location));}}catch(_){$('#order').hidden=true;$('#status').textContent='此瀏覽器無法保存訂單操作資料，請允許網站儲存空間後再使用。';return;}await refresh();});
