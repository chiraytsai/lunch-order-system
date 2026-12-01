import { menuFieldKey, resolveMenuColumns } from './menu-layout.mjs';

const $=s=>document.querySelector(s),el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
const option=(text,value=text)=>new Option(text,value);
const storageKey='lunch-order-production-v1';let config,today,selected,browserKey,pending;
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
const priceFormat = new Intl.NumberFormat('zh-TW');
const menuQuantities = new Map();
const maxLines = 12;
const orderRows = () => Array.from($('#lines').rows);
function lineInput(row){return {itemId:row.querySelector('[name=item]').value,quantity:Number(row.querySelector('[name=quantity]').value),optionIds:[...row.querySelectorAll('[data-option]:checked,select[data-choice] option:checked')].map(x=>x.value).filter(Boolean),texts:Object.fromEntries([...row.querySelectorAll('[data-text]')].map(x=>[x.dataset.text,x.value])),note:row.querySelector('[name=note]')?.value ?? ''};}

function estimate() {
  const rows = orderRows();
  const counts = new Map();
  const canIncrease = new Set();
  let total = 0;
  let portions = 0;
  for (const row of rows) {
    const input = lineInput(row);
    const item = menu().find(item => item.id === input.itemId);
    if (!item) continue;
    const quantity = row.querySelector('[name=quantity]').validity.valid ? input.quantity : 0;
    const extra = item.fields.flatMap(field => field.options)
      .filter(choice => input.optionIds.includes(choice.id)).reduce((sum, choice) => sum + choice.delta, 0);
    const unit = item.price + extra;
    const subtotal = unit * quantity;
    total += subtotal;
    portions += quantity;
    counts.set(item.id, (counts.get(item.id) ?? 0) + quantity);
    if (quantity < 99) canIncrease.add(item.id);
    row.querySelector('[data-unit]').textContent = unit + ' 元';
    row.querySelector('[data-total]').textContent = subtotal + ' 元';
  }
  $('#estimate').textContent = 'NT$ ' + priceFormat.format(total);
  $('#order-count').textContent = portions + ' 份';
  $('#selected-lines').hidden = rows.length === 0;
  $('#edit-lines').hidden = rows.length === 0;
  const locked = Boolean(pending) || !selected?.openNow;
  $('#submit-order').disabled = locked || portions === 0;
  $('#add-line').disabled = locked || rows.length >= maxLines;
  for (const [id, controls] of menuQuantities) {
    const count = counts.get(id) ?? 0;
    controls.quantity.value = count;
    controls.decrease.disabled = locked || count === 0;
    controls.increase.disabled = locked || (!canIncrease.has(id) && rows.length >= maxLines);
  }
}

function changeMenuQuantity(itemId, step) {
  if (pending || !selected?.openNow) return;
  const rows = orderRows().filter(row => row.querySelector('[name=item]').value === itemId);
  const eligible = rows.filter(row => {
    const input = row.querySelector('[name=quantity]');
    return step > 0 ? !input.validity.valid || input.valueAsNumber < 99 : input.validity.valid;
  });
  const row = eligible.at(-1);
  if (!row) {
    if (step > 0) addLine(itemId);
    return;
  }
  const input = row.querySelector('[name=quantity]');
  const quantity = (input.validity.valid ? input.valueAsNumber : 0) + step;
  if (quantity === 0) row.remove();
  else input.value = quantity;
  estimate();
}

function drawCatalog() {
  menuQuantities.clear();
  const catalog = $('#catalog-items');
  catalog.replaceChildren();
  const items = menu();
  $('#catalog-heading').hidden = items.length === 0;
  const empty = $('#empty-menu');
  empty.hidden = items.length > 0;
  empty.textContent = selected ? '本場次目前沒有供應品項。' : '今日尚無菜單。';
  for (const item of items) {
    const row = el('li');
    row.className = 'catalog-row';
    const description = el('div');
    description.className = 'catalog-item';
    description.append(el('strong', item.name));
    if (item.menuNote) description.append(el('small', item.menuNote));
    const price = el('span', 'NT$ ' + priceFormat.format(item.price));
    price.className = 'catalog-price';
    const stepper = el('div');
    stepper.className = 'stepper';
    const decrease = el('button', '−');
    const increase = el('button', '+');
    for (const [button, step, action] of [[decrease, -1, '減少'], [increase, 1, '增加']]) {
      button.type = 'button';
      button.setAttribute('aria-label', action + item.name + '份數');
      button.addEventListener('click', () => changeMenuQuantity(item.id, step));
    }
    const quantity = el('output');
    quantity.setAttribute('aria-label', item.name + '份數');
    menuQuantities.set(item.id, { decrease, increase, quantity });
    stepper.append(decrease, quantity, increase);
    row.append(description, price, stepper);
    catalog.append(row);
  }
}

let orderColumns = [];
function drawOrderHeadings() {
  const headings = $('#menu-headings');
  headings.replaceChildren(...orderColumns.map(column => {
    const heading = el('th', column.label);
    heading.scope = 'col';
    heading.dataset.column = column.key;
    return heading;
  }));
}
function fieldControl(field) {
  if (field.kind === 'text') {
    const input = el('input');
    input.dataset.text = field.label;
    input.maxLength = 60;
    input.required = field.required;
    return fieldLabel(field.label, input);
  }
  const optionLabel = choice => choice.label + (choice.delta ? '（' + (choice.delta > 0 ? '+' : '') + choice.delta + ' 元）' : '');
  if (field.kind === 'single') {
    const select = el('select');
    select.dataset.choice = 'true';
    select.required = field.required;
    select.append(option(field.required ? '請選擇' : '不選擇', ''), ...field.options.map(choice => option(optionLabel(choice), choice.id)));
    const preferred = field.options.find(choice => choice.default);
    // 保留既有必填下拉的預設行為。
    select.value = field.explicitChoice ? '' : preferred?.id ?? (field.required ? field.options[0]?.id : '') ?? '';
    return fieldLabel(field.label, select);
  }
  const group = el('fieldset');
  group.append(el('legend', field.label));
  for (const choice of field.options) {
    const input = el('input');
    Object.assign(input, { type: 'checkbox', value: choice.id, checked: Boolean(choice.default) });
    input.dataset.option = 'true';
    const optionField = fieldLabel(optionLabel(choice), input);
    optionField.className = 'check';
    group.append(optionField);
  }
  return group;
}
function addLine(itemId) {
  if (pending || !selected?.openNow || !menu().length || orderRows().length >= maxLines) return;
  const row = el('tr');
  row.className = 'line';
  const itemSelect = el('select');
  itemSelect.name = 'item';
  itemSelect.append(...menu().map(item => option(item.name + '・' + item.price + ' 元', item.id)));
  if (itemId) itemSelect.value = itemId;
  const quantity = el('input');
  Object.assign(quantity, { name: 'quantity', type: 'number', min: 1, max: 99, step: 1, value: 1, required: true });
  const note = el('input');
  Object.assign(note, { name: 'note', maxLength: 60 });
  const remove = el('button', '移除此餐點');
  remove.className = 'secondary remove-line';
  remove.type = 'button';
  remove.addEventListener('click', () => { row.remove(); estimate(); });
  const unit = el('output');
  const total = el('output');
  const itemNote = el('small');
  unit.dataset.unit = 'true';
  total.dataset.total = 'true';
  const standard = new Map([
    ['item', [fieldLabel('品項', itemSelect), itemNote, remove]],
    ['quantity', [fieldLabel('數量', quantity)]],
    ['unit', [fieldLabel('單價', unit)]],
    ['total', [fieldLabel('總價', total)]],
    ['note', [fieldLabel('備註', note)]]
  ]);
  const customCells = new Map();
  for (const column of orderColumns) {
    const cell = el('td');
    cell.dataset.column = column.key;
    const controls = standard.get(column.key);
    if (controls) cell.append(...controls);
    else customCells.set(column.key, cell);
    row.append(cell);
  }
  function draw() {
    const item = menu().find(value => value.id === itemSelect.value);
    itemNote.textContent = item?.menuNote ?? '';
    itemNote.hidden = !itemNote.textContent;
    const byColumn = new Map();
    for (const field of item?.fields || []) {
      const key = menuFieldKey(field);
      if (!byColumn.has(key)) byColumn.set(key, []);
      byColumn.get(key).push(field);
    }
    for (const [key, cell] of customCells) {
      const fields = byColumn.get(key);
      cell.replaceChildren(...(fields ? fields.map(fieldControl) : [el('span', '—')]));
      cell.classList.toggle('inapplicable', !fields);
    }
    estimate();
  }
  itemSelect.addEventListener('change', draw);
  row.addEventListener('input', estimate);
  row.addEventListener('change', estimate);
  $('#lines').append(row);
  draw();
}
async function lists(){
 if(!selected){$('#mine').replaceChildren();$('#public-orders').replaceChildren();return;}
 const sessionId=selected.id;
 const [mine,publicRows]=await Promise.all([api('/api/mine',{sessionId:selected.id,browserKey}),api('/api/orders',null,{session:selected.id,location:$('#filter').value})]);
 if(selected?.id!==sessionId)return;
 $('#mine').replaceChildren();for(const order of mine){const card=el('div');card.className='line';card.append(el('strong',order.name+'・'+(selected.locationNames[order.location]||order.location)+'・'+order.amount+' 元'),el('p',order.lines.map(l=>l.name+' '+l.options.map(o=>o.label).join('、')+' × '+l.quantity+(l.note?'［'+l.note+'］':'')).join('\n')));const button=el('button','取消此訂單');button.type='button';button.disabled=!selected.openNow||Boolean(pending);button.addEventListener('click',()=>{if(confirm('確認取消這筆訂單？'))void run(()=>send('/api/cancel',{sessionId:selected.id,orderId:order.id,browserKey,requestId:crypto.randomUUID()}));});card.append(button);$('#mine').append(card);}
 $('#public-orders').replaceChildren();for(const o of publicRows)$('#public-orders').append(el('p',o.name+'｜'+o.items.map(l=>l.name+' × '+l.quantity).join('、')+'｜'+o.amount+' 元'));
}
function syncButtons() {
  $('#retry-order').hidden = !pending;
  for (const input of $('#order').querySelectorAll('input, select, .remove-line')) input.disabled = Boolean(pending);
  estimate();
}
const categoryArt = new Map([
  ['便當店', 'totem-bento'], ['飲料店', 'totem-drink'], ['麵食店', 'totem-noodles'], ['綜合店', 'totem-mixed']
]);
function showSessionHero(session) {
  const date = session?.date || today.date;
  const dateLabel = date ? new Intl.DateTimeFormat('zh-TW', {
    month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Taipei'
  }).format(new Date(date + 'T00:00:00+08:00')) : '';
  $('#session-date').textContent = [dateLabel, session?.category].filter(Boolean).join('・');
  $('#session-store').textContent = session?.store ?? '未安排訂餐';
  $('#category-art').setAttribute('href', '#' + (categoryArt.get(session?.category) ?? 'totem-bento'));
  const state = $('#session-state');
  state.textContent = !session ? '' : session.cancelled ? '本場已取消' : session.paused ? '本場暫停訂購'
    : session.openNow ? '開放中' : '尚未開放或已收單';
  $('#session-hours').textContent = session ? session.open.slice(0, 5) + '–' + session.close.slice(0, 5) + ' 訂購' : '';
  const contact = $('#session-contact');
  contact.textContent = [
    session?.phone && '外送專線 ' + session.phone,
    session?.address && '地址 ' + session.address
  ].filter(Boolean).join('・');
  contact.hidden = !contact.textContent;
}
async function select(){selected=today.sessions.find(s=>s.id===$('#session').value);const places=selected?.locations||[],names=selected?.locationNames||{};
 showSessionHero(selected);
 const old=$('#order').elements.place.value;$('#order').elements.place.replaceChildren(option('請選擇',''),...places.map(id=>option(names[id]||id,id)));if(places.includes(old))$('#order').elements.place.value=old;
 $('#filter').replaceChildren(option('全部地點',''),...places.map(id=>option(names[id]||id,id)));
 $('#order-lists').hidden = !selected;
 $('#order-contact').hidden = !selected;
 orderColumns = (selected?.menuColumns || resolveMenuColumns(menu())).filter(column => !column.hidden);
 drawOrderHeadings();
 $('#lines').replaceChildren();
 drawCatalog();
 syncButtons();
 await lists();
}
async function refresh(){const old=$('#session').value;today=await api('/api/today');$('#session').replaceChildren(...today.sessions.map(s=>option(s.store+'・'+s.open.slice(0,5),s.id)));$('#session').closest('label').hidden=today.sessions.length<2;if(today.sessions.some(s=>s.id===old))$('#session').value=old;await select();}
async function send(path,payload){if(pending)throw Error('RESULT_UNCERTAIN');pending={path,payload};localStorage.setItem(storageKey+'-pending',JSON.stringify(pending));await retry();}
async function retry(){if(!pending)return;syncButtons();try{await api(pending.path,pending.payload);pending=undefined;localStorage.removeItem(storageKey+'-pending');$('#status').textContent='操作已完成。';}catch(e){if(e.message!=='RESULT_UNCERTAIN'){pending=undefined;localStorage.removeItem(storageKey+'-pending');}throw e;}finally{syncButtons();await lists();}}
$('#order').addEventListener('submit',event=>{event.preventDefault();void run(async()=>{const form=$('#order');const payload={sessionId:selected.id,browserKey,requestId:crypto.randomUUID(),name:form.elements.customerName.value,location:form.elements.place.value,lines:[...$('#lines').children].map(lineInput)};if(form.elements.remember.checked)localStorage.setItem(storageKey+'-preferences',JSON.stringify({name:payload.name,location:payload.location}));else localStorage.removeItem(storageKey+'-preferences');await send('/api/place',payload);});});
$('#session').addEventListener('change',()=>void run(select));$('#filter').addEventListener('change',()=>void run(lists));$('#refresh').addEventListener('click',()=>void run(refresh));$('#add-line').addEventListener('click',()=>addLine());$('#retry-order').addEventListener('click',()=>void run(retry));
void run(async()=>{config=await fetch('./config.json',{cache:'no-store'}).then(r=>r.json());if(!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(config.endpoint||'')){$('#status').textContent='系統尚未開放訂餐。';$('#order').hidden=true;return;}$('#manager-link').href=config.endpoint+'?view=manage';$('#manager-link').hidden=false;
 try{browserKey=localStorage.getItem(storageKey+'-browser')||crypto.randomUUID();localStorage.setItem(storageKey+'-browser',browserKey);pending=JSON.parse(localStorage.getItem(storageKey+'-pending')||'null');const preferences=JSON.parse(localStorage.getItem(storageKey+'-preferences')||'null');if(preferences){$('#order').elements.customerName.value=preferences.name;$('#order').elements.remember.checked=true;$('#order').elements.place.append(option(preferences.location));}}catch(_){$('#order').hidden=true;$('#status').textContent='此瀏覽器無法保存訂單操作資料，請允許網站儲存空間後再使用。';return;}await refresh();});
