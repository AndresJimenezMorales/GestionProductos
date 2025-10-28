import { Storage } from './storage.js';

// lightweight date formatter instead of dynamic dayjs import
const fmt2 = n => String(n).padStart(2,'0');
function formatDate(d){
  return `${d.getFullYear()}-${fmt2(d.getMonth()+1)}-${fmt2(d.getDate())} ${fmt2(d.getHours())}:${fmt2(d.getMinutes())}`;
}

const $ = sel => document.querySelector(sel);
const format = n => Number(n).toFixed(2);
const API_BASE = 'http://localhost:3000/api';

let products = [];
let invoices = [];
let currentSale = { lines: [] };
let lastInvoice = null;
let ventas = [];

// Navegación entre secciones
function initNavigation() {
  const sections = {
    'btn-show-products': 'section-products',
    'btn-show-inventory': 'section-inventory', 
    'btn-show-sales': 'section-sales',
    'btn-show-invoices': 'section-invoices'
  };

  Object.entries(sections).forEach(([buttonId, sectionId]) => {
    $(`#${buttonId}`).addEventListener('click', () => {
      // Ocultar todas las secciones
      document.querySelectorAll('.section').forEach(section => {
        section.classList.remove('active');
      });
      
      // Mostrar sección seleccionada
      $(`#${sectionId}`).classList.add('active');
      
      // Recargar datos si es necesario
      if (sectionId === 'section-inventory') {
        renderInventory();
      } else if (sectionId === 'section-invoices') {
        renderInvoices();
      } else if (sectionId === 'section-sales') {
        renderQuickProducts();
      }
    });
  });

  // Mostrar sección de productos por defecto
  $('#section-products').classList.add('active');
}

// Función para renderizar productos rápidos
function renderQuickProducts() {
  const container = $('#quick-products-list');
  if (!container) return;
  
  container.innerHTML = '';
  
  // Tomar primeros 6 productos para acceso rápido
  const quickProducts = products.slice(0, 6);
  
  quickProducts.forEach(product => {
    const div = document.createElement('div');
    div.className = 'quick-product';
    div.innerHTML = `
      <div class="name">${escapeHtml(product.nombre)}</div>
      <div class="price">$${format(product.precio)}</div>
      <div class="stock">Stock: ${product.stock}</div>
    `;
    
    div.addEventListener('click', () => {
      $('#sale-sku').value = product.sku;
      // Enfocar el campo de cantidad para facilitar la entrada
      $('#sale-qty').focus();
      $('#sale-qty').select();
    });
    
    container.appendChild(div);
  });
}

// Cargar productos desde API
async function reloadProducts(){
  try{
    const res = await fetch(`${API_BASE}/products`);
    products = await res.json();
    renderInventory();
  }catch(err){
    console.warn('No se pudo cargar productos desde API:', err);
  }
}

// Cargar ventas desde API
async function reloadVentas(){
  try {
    const res = await fetch(`${API_BASE}/ventas`);
    ventas = await res.json();
    renderInvoices();
  } catch (err) {
    console.warn('No se pudo cargar ventas:', err);
  }
}

function init(){
  initNavigation(); // <-- Agregar esta línea
  renderInventory();
  renderInvoices();
  renderQuickProducts(); // <-- Agregar esta línea
  bindForms();
  updateSaleUI();
  $('#btn-print-last').addEventListener('click', printLastInvoice);
  // Remover btn-new-sale ya que está integrado en la navegación
  $('#btn-clear-data').addEventListener('click', ()=>{
    if(!confirm('Resetear datos locales?')) return;
    products=[]; ventas=[]; currentSale={lines:[]}; lastInvoice=null;
    renderInventory(); renderInvoices(); updateSaleUI(); renderQuickProducts();
  });
  // Cargar desde API
  reloadProducts();
  reloadVentas();
}

function bindForms(){
  // Guardar solo en la base de datos local
  $('#form-add-product').addEventListener('submit', async e=>{
    e.preventDefault();
    const fd = new FormData(e.target);
    const p = {
      nombre: fd.get('name').trim(),
      sku: fd.get('sku').trim(),
      precio: parseFloat(fd.get('price')||0),
      stock: parseInt(fd.get('qty')||0,10)
    };
    if(!p.nombre||!p.sku) return alert('Nombre y código son obligatorios');
    try{
      const res = await fetch(`${API_BASE}/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(p)
      });
      if(!res.ok){
        const data = await res.json().catch(()=>({error:'Error'}));
        throw new Error(data.error||'No se pudo guardar');
      }
      await reloadProducts();
      e.target.reset();
    }catch(err){
      alert('Error guardando producto: ' + err.message);
    }
  });

  $('#filter').addEventListener('input', renderInventory);

  $('#btn-add-line').addEventListener('click', ()=>{
    const sku = $('#sale-sku').value.trim();
    const qty = parseInt($('#sale-qty').value||1,10);
    if(!sku) return;
    const prod = products.find(p=>p.sku===sku);
    if(!prod) return alert('Producto no encontrado');
    if(prod.stock < qty) return alert('Stock insuficiente');
    const existing = currentSale.lines.find(l=>l.sku===sku);
    if(existing) existing.qty += qty;
    else currentSale.lines.push({ sku: prod.sku, name: prod.nombre, price: prod.precio, qty });
    updateSaleUI();
    $('#sale-sku').value=''; $('#sale-qty').value='1';
  });

  $('#btn-clear-sale').addEventListener('click', ()=>{ if(confirm('Limpiar venta?')){ currentSale={lines:[]}; updateSaleUI(); } });
  $('#btn-complete-sale').addEventListener('click', completeSale);
}

function renderInventory(){
  const q = $('#filter').value.trim().toLowerCase();
  const container = $('#inventory-list');
  container.innerHTML = '';
  products.filter(p=>!q || p.nombre.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).forEach(p=>{
    const card = document.createElement('div');
    card.className = 'product-card';
    card.innerHTML = `
      <div class="product-img-wrap">
        <img src="https://via.placeholder.com/90x90?text=Producto" alt="${escapeHtml(p.nombre)}" class="product-img">
      </div>
      <div class="product-info">
        <div class="product-title">${escapeHtml(p.nombre)}</div>
        <div class="product-sku"><i class="fa-solid fa-barcode"></i> <b>SKU:</b> <span class="badge">${escapeHtml(p.sku)}</span></div>
        <div class="product-category"><i class="fa-solid fa-tag"></i> Local</div>
        <div class="product-price badge">$${format(p.precio)}</div>
        <div class="product-stock"><i class="fa-solid fa-box"></i> Stock: <span class="badge">${p.stock}</span></div>
      </div>
      <button class="add-btn" data-sku="${p.sku}"><i class="fa-solid fa-cart-plus"></i> Agregar</button>
    `;
    container.appendChild(card);
  });
  container.querySelectorAll('.add-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const sku = btn.dataset.sku;
      const prod = products.find(p=>p.sku===sku);
      if(!prod) return alert('Producto no encontrado');
      const existing = currentSale.lines.find(l=>l.sku===sku);
      if(existing) existing.qty += 1;
      else currentSale.lines.push({ sku: prod.sku, name: prod.nombre, price: prod.precio, qty: 1 });
      updateSaleUI();
    });
  });
}

function renderInvoices(){
  const container = $('#invoices-list');
  container.innerHTML='';
  
  if(ventas.length === 0){
    container.innerHTML = '<div class="item"><em>No hay facturas registradas</em></div>';
    return;
  }
  
  ventas.slice().reverse().forEach(inv=>{
    const div = document.createElement('div'); 
    div.className='item';
    
    // Formatear fecha correctamente
    let fechaFormateada = inv.fecha;
    if(inv.fecha && typeof inv.fecha === 'string') {
      const fecha = new Date(inv.fecha);
      fechaFormateada = formatDate(fecha);
    }
    
    div.innerHTML = `<div><strong>Factura #${inv.id}</strong><div class="meta">${fechaFormateada} • $${format(inv.total)}</div></div>
      <div><button class="small-btn" data-id="${inv.id}">Imprimir</button></div>`;
    container.appendChild(div);
  });
  
  container.querySelectorAll('button').forEach(b=>{
    b.addEventListener('click', ()=>{ 
      const id = parseInt(b.dataset.id); 
      const inv = ventas.find(i=>i.id===id); 
      if(inv) printInvoice(inv); 
    });
  });
  
  // Actualizar el botón de última factura
  if(ventas.length > 0){
    lastInvoice = ventas[0]; // La más reciente
    $('#btn-print-last').disabled = false;
  }
}

function updateSaleUI(){
  const linesContainer = $('#sale-lines');
  linesContainer.innerHTML = '';
  let subtotal = 0;
  currentSale.lines.forEach((l, i)=>{
    const lineTotal = l.qty * l.price;
    subtotal += lineTotal;
    const div = document.createElement('div'); div.className='item';
    div.innerHTML = `
      <div>
        <strong>${escapeHtml(l.name)} (${escapeHtml(l.sku)})</strong>
        <div class="meta">${l.qty} x $${format(l.price)}</div>
      </div>
      <div>
        <button class="small-btn" data-i="${i}" data-act="dec">-</button>
        <button class="small-btn" data-i="${i}" data-act="inc">+</button>
        <button class="small-btn" data-i="${i}" data-act="rem">x</button>
      </div>`;
    linesContainer.appendChild(div);
  });
  linesContainer.querySelectorAll('button').forEach(b=>{
    b.addEventListener('click', ()=>{
      const i = Number(b.dataset.i); const act = b.dataset.act;
      if(act==='inc') currentSale.lines[i].qty++;
      if(act==='dec'){ currentSale.lines[i].qty = Math.max(1, currentSale.lines[i].qty-1); }
      if(act==='rem') currentSale.lines.splice(i,1);
      updateSaleUI();
    });
  });

  const tax = subtotal * 0.19;
  const total = subtotal + tax;

  $('#subtotal').textContent = format(subtotal);
  $('#tax').textContent = format(tax);
  $('#total').textContent = format(total);

  $('#btn-complete-sale').disabled = currentSale.lines.length===0;
}

async function completeSale(){
  // validate stock
  for(const line of currentSale.lines){
    const p = products.find(x=>x.sku===line.sku);
    if(!p || p.stock < line.qty) return alert(`Stock insuficiente para ${line.sku}`);
  }
  const subtotal = currentSale.lines.reduce((s,l)=>s + l.qty*l.price,0);
  const tax = subtotal * 0.19;
  const total = subtotal + tax;
  const payload = {
    lines: currentSale.lines.map(l=>({ sku:l.sku, name:l.name, price:l.price, qty:l.qty })),
    date: formatDate(new Date()),
    subtotal, tax, total
  };
  try{
    const res = await fetch(`${API_BASE}/sales`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
    if(!res.ok){
      const data = await res.json().catch(()=>({error:'Error'}));
      throw new Error(data.error||'No se pudo completar la venta');
    }
    const result = await res.json();
    
    // Recargar datos
    await reloadProducts();
    await reloadVentas();
    
    // Limpiar venta actual
    currentSale = { lines: [] };
    updateSaleUI();
    
    alert(`Venta registrada exitosamente! Factura #${result.id}`);
  }catch(err){
    alert('Error: ' + err.message);
  }
}

function printInvoice(inv){
  const tpl = document.getElementById('invoice-template').content.cloneNode(true);
  
  // Formatear fecha
  let fechaFormateada = inv.fecha;
  if(inv.fecha && typeof inv.fecha === 'string') {
    const fecha = new Date(inv.fecha);
    fechaFormateada = formatDate(fecha);
  }
  
  tpl.querySelector('[data-inv-id]').textContent = '#' + inv.id;
  tpl.querySelector('[data-date]').textContent = fechaFormateada;
  tpl.querySelector('[data-sub]').textContent = '$' + format(inv.subtotal);
  tpl.querySelector('[data-tax]').textContent = '$' + format(inv.iva || inv.tax);
  tpl.querySelector('[data-total]').textContent = '$' + format(inv.total);
  
  const tbody = tpl.querySelector('[data-lines]');
  
  // Verificar que hay líneas de detalle
  if(inv.lines && Array.isArray(inv.lines) && inv.lines.length > 0){
    inv.lines.forEach(l=>{
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${escapeHtml(l.name)}</td><td>${escapeHtml(l.sku)}</td><td class="right">${l.qty}</td><td class="right">$${format(l.price)}</td><td class="right">$${format(l.qty*l.price)}</td>`;
      tbody.appendChild(tr);
    });
  } else {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td colspan="5" style="text-align:center;"><em>No hay detalles disponibles</em></td>`;
    tbody.appendChild(tr);
  }
  
  const w = window.open('','_blank','width=800,height=900');
  w.document.write('<!doctype html><html><head><title>Factura #' + inv.id + '</title></head><body></body></html>');
  w.document.body.appendChild(tpl);
  setTimeout(()=>{ w.print(); }, 300);
}

function printLastInvoice(){
  if(!lastInvoice && ventas.length) lastInvoice = ventas[0];
  if(lastInvoice) printInvoice(lastInvoice);
}

function escapeHtml(s){ return String(s).replace(/[&<>"']/g, c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

init();