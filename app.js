// ============================================================
// Miromi Group Online Store — Main Application Logic
// Supports both Firebase (Live Cloud) and Local Demo Mode
// ============================================================

import { firebaseConfig, isFirebaseConfigured } from './firebase-config.js';

// Firebase dynamic imports (only loaded if firebase-config.js is configured)
let fbAuth = null;
let fbDb = null;
let fbMod = null;
const USE_FIREBASE = isFirebaseConfigured();

// LocalStorage Keys
const LS_PRODUCTS = 'miromi_products_v1';
const LS_ORDERS = 'miromi_orders_v1';
const LS_SETTINGS = 'miromi_settings_v1';
const LS_CART = 'miromi_cart_v1';

// Default Settings
const DEFAULT_SETTINGS = {
  storeName: 'Miromi Group',
  whatsapp: '0770343906',
  announcement: 'Islandwide Delivery Available • Cash on Delivery & Bank Transfer • WhatsApp: 077 034 3906',
  bankDetails: 'Bank: Commercial Bank\nAccount Name: Miromi Group\nAccount No: Update in Admin Settings\nBranch: Colombo',
  adminPin: '1234'
};

// Clean SVG Placeholder Generator (never breaks offline)
function makePlaceholderImg(title, bg1, bg2) {
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').slice(0, 28);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450" viewBox="0 0 600 450">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
    <rect width="600" height="450" fill="url(#g)"/>
    <circle cx="300" cy="180" r="64" fill="rgba(255,255,255,0.16)"/>
    <text x="300" y="196" text-anchor="middle" font-size="52" fill="#ffffff" font-family="sans-serif">💧</text>
    <text x="300" y="295" text-anchor="middle" font-size="24" font-weight="700" fill="#ffffff" font-family="sans-serif">${safeTitle}</text>
    <text x="300" y="330" text-anchor="middle" font-size="15" fill="rgba(255,255,255,0.8)" font-family="sans-serif">Miromi Group • Sri Lanka</text>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

const SAMPLE_PRODUCTS = [
  {
    id: 'prod_1',
    name: '5-Stage Domestic RO Water Filter',
    price: 38500,
    category: 'Water Filters',
    description: 'Complete 5-stage Reverse Osmosis domestic water purification system with storage tank and stainless steel faucet. Ideal for Sri Lankan drinking water.',
    image: makePlaceholderImg('5-Stage RO Water Filter', '#0284c7', '#0f172a'),
    inStock: true
  },
  {
    id: 'prod_2',
    name: 'Under-Sink UV + UF Water Purifier',
    price: 24500,
    category: 'Water Filters',
    description: 'Compact under-sink UV & Ultrafiltration purifier. Removes bacteria, sediment, and odor while preserving essential minerals.',
    image: makePlaceholderImg('Under-Sink UV Purifier', '#0369a1', '#065f46'),
    inStock: true
  },
  {
    id: 'prod_3',
    name: '10-Inch PP Sediment Filter Cartridge (5 Micron)',
    price: 650,
    category: 'Filter Accessories',
    description: 'Universal 10-inch spun polypropylene sediment cartridge. Removes rust, sand, silt, and dirt particles.',
    image: makePlaceholderImg('10" Sediment Cartridge', '#0d9488', '#0f172a'),
    inStock: true
  },
  {
    id: 'prod_4',
    name: 'CTO Activated Carbon Block Cartridge',
    price: 1150,
    category: 'Filter Accessories',
    description: 'High-grade coconut shell carbon block filter for removing chlorine, bad taste, and unpleasant odors.',
    image: makePlaceholderImg('CTO Carbon Cartridge', '#059669', '#064e3b'),
    inStock: true
  },
  {
    id: 'prod_5',
    name: '75 GPD RO Membrane Element',
    price: 4800,
    category: 'Filter Accessories',
    description: 'High-rejection 75 GPD Reverse Osmosis membrane compatible with standard domestic RO housings.',
    image: makePlaceholderImg('75 GPD RO Membrane', '#2563eb', '#1e293b'),
    inStock: true
  },
  {
    id: 'prod_6',
    name: 'Digital TDS Water Quality Meter',
    price: 2200,
    category: 'Filter Accessories',
    description: 'Instant digital TDS & temperature tester to check drinking water purity and know when to change filter cartridges.',
    image: makePlaceholderImg('Digital TDS Meter', '#475569', '#0f172a'),
    inStock: true
  }
];

// App State
let state = {
  products: [],
  orders: [],
  settings: { ...DEFAULT_SETTINGS },
  cart: [],
  activeCategory: 'All',
  searchQuery: '',
  isAdminLoggedIn: false,
  uploadedImageBase64: ''
};

// Helpers
const $ = (id) => document.getElementById(id);

function formatLKR(amount) {
  return 'Rs. ' + Number(amount || 0).toLocaleString('en-LK');
}

function formatWhatsAppNumber(raw) {
  let digits = String(raw || '0770343906').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = '94' + digits.slice(1);
  if (!digits.startsWith('94') && digits.length === 9) digits = '94' + digits;
  return digits;
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
}

function openModal(id) {
  $(id).classList.remove('hidden');
}

function closeModal(id) {
  $(id).classList.add('hidden');
}

// ============================================================
// Initialization
// ============================================================
async function init() {
  $('currentYear').textContent = new Date().getFullYear();
  loadCart();
  bindEvents();

  if (USE_FIREBASE) {
    await initFirebase();
  } else {
    loadLocalData();
    renderAll();
  }
}

async function initFirebase() {
  try {
    const appMod = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js');
    const authMod = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js');
    const fsMod = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js');

    const app = appMod.initializeApp(firebaseConfig);
    fbAuth = authMod.getAuth(app);
    fbDb = fsMod.getFirestore(app);
    fbMod = { ...authMod, ...fsMod };

    // Listen to Products in real-time
    fbMod.onSnapshot(fbMod.collection(fbDb, 'products'), (snap) => {
      state.products = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderCategories();
      renderProducts();
      renderAdminProducts();
    });

    // Listen to Store Settings
    fbMod.onSnapshot(fbMod.doc(fbDb, 'settings', 'store'), (docSnap) => {
      if (docSnap.exists()) {
        state.settings = { ...DEFAULT_SETTINGS, ...docSnap.data() };
      }
      applySettingsToUI();
    });

    // Auth state listener
    fbMod.onAuthStateChanged(fbAuth, (user) => {
      state.isAdminLoggedIn = !!user;
      if (user) {
        subscribeAdminOrders();
      }
    });
  } catch (err) {
    console.error('Firebase init error:', err);
    showToast('Firebase connection failed. Falling back to Local Mode.');
    loadLocalData();
    renderAll();
  }
}

let unsubOrders = null;
function subscribeAdminOrders() {
  if (!USE_FIREBASE || !fbDb || unsubOrders) return;
  const q = fbMod.query(fbMod.collection(fbDb, 'orders'), fbMod.orderBy('createdAt', 'desc'));
  unsubOrders = fbMod.onSnapshot(q, (snap) => {
    state.orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderAdminOrders();
  });
}

function loadLocalData() {
  try {
    const p = JSON.parse(localStorage.getItem(LS_PRODUCTS));
    state.products = Array.isArray(p) && p.length ? p : [...SAMPLE_PRODUCTS];
    if (!p) localStorage.setItem(LS_PRODUCTS, JSON.stringify(state.products));

    const o = JSON.parse(localStorage.getItem(LS_ORDERS));
    state.orders = Array.isArray(o) ? o : [];

    const s = JSON.parse(localStorage.getItem(LS_SETTINGS));
    state.settings = s ? { ...DEFAULT_SETTINGS, ...s } : { ...DEFAULT_SETTINGS };
  } catch {
    state.products = [...SAMPLE_PRODUCTS];
    state.orders = [];
    state.settings = { ...DEFAULT_SETTINGS };
  }
}

function loadCart() {
  try {
    state.cart = JSON.parse(localStorage.getItem(LS_CART)) || [];
  } catch {
    state.cart = [];
  }
  updateCartBadge();
}

function saveCart() {
  localStorage.setItem(LS_CART, JSON.stringify(state.cart));
  updateCartBadge();
}

function renderAll() {
  applySettingsToUI();
  renderCategories();
  renderProducts();
  renderAdminProducts();
  renderAdminOrders();
}

// ============================================================
// Storefront Rendering
// ============================================================
function applySettingsToUI() {
  const s = state.settings;
  document.title = `${s.storeName} | Online Store`;
  $('storeNameDisplay').textContent = s.storeName;
  $('footerStoreName').textContent = s.storeName;
  $('footerPhone').textContent = s.whatsapp;
  $('announcementText').textContent = s.announcement || DEFAULT_SETTINGS.announcement;

  const waUrl = `https://wa.me/${formatWhatsAppNumber(s.whatsapp)}?text=${encodeURIComponent('Hello ' + s.storeName + ', I would like to inquire about your products.')}`;
  $('heroWhatsappBtn').href = waUrl;
  $('floatingWhatsapp').href = waUrl;
  $('checkoutBankText').textContent = s.bankDetails || '';
}

function renderCategories() {
  const cats = ['All', ...new Set(state.products.map((p) => p.category || 'General'))];
  const wrap = $('categoryPills');
  wrap.innerHTML = cats
    .map(
      (c) => `<button class="cat-pill ${state.activeCategory === c ? 'active' : ''}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
    )
    .join('');

  wrap.querySelectorAll('.cat-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeCategory = btn.dataset.cat;
      renderCategories();
      renderProducts();
    });
  });
}

function renderProducts() {
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = state.products.filter((p) => {
    const matchCat = state.activeCategory === 'All' || (p.category || 'General') === state.activeCategory;
    const matchQ =
      !q ||
      (p.name || '').toLowerCase().includes(q) ||
      (p.description || '').toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  $('productCountText').textContent = `Showing ${filtered.length} product${filtered.length === 1 ? '' : 's'}`;

  const grid = $('productGrid');
  const empty = $('emptyCatalog');

  if (!filtered.length) {
    grid.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  grid.innerHTML = filtered
    .map((p) => {
      const imgSrc = p.image || makePlaceholderImg(p.name || 'Product', '#0284c7', '#0f172a');
      return `
      <article class="product-card">
        <div class="product-img-wrap" data-view="${p.id}">
          <img src="${imgSrc}" alt="${escapeHtml(p.name)}" loading="lazy" />
          <span class="stock-badge ${p.inStock ? 'stock-in' : 'stock-out'}">
            ${p.inStock ? 'In Stock' : 'Out of Stock'}
          </span>
        </div>
        <div class="product-body">
          <div class="product-cat">${escapeHtml(p.category || 'General')}</div>
          <h3 class="product-title" data-view="${p.id}">${escapeHtml(p.name)}</h3>
          <p class="product-desc">${escapeHtml(p.description || '')}</p>
          <div class="product-price-row">
            <span class="product-price">${formatLKR(p.price)}</span>
          </div>
          <div class="product-actions">
            <button class="btn btn-primary btn-sm" data-add="${p.id}" ${p.inStock ? '' : 'disabled'}>
              ${p.inStock ? 'Add to Cart' : 'Unavailable'}
            </button>
            <button class="btn btn-ghost btn-sm" data-view="${p.id}">Details</button>
          </div>
        </div>
      </article>`;
    })
    .join('');

  grid.querySelectorAll('[data-view]').forEach((el) => {
    el.addEventListener('click', () => openProductDetail(el.dataset.view));
  });
  grid.querySelectorAll('[data-add]').forEach((el) => {
    el.addEventListener('click', () => addToCart(el.dataset.add));
  });
}

function openProductDetail(id) {
  const p = state.products.find((item) => item.id === id);
  if (!p) return;
  const imgSrc = p.image || makePlaceholderImg(p.name || 'Product', '#0284c7', '#0f172a');
  const waMsg = `Hello ${state.settings.storeName}, I want to order:\n*${p.name}*\nPrice: ${formatLKR(p.price)}\nPlease let me know the delivery fee.`;
  const waLink = `https://wa.me/${formatWhatsAppNumber(state.settings.whatsapp)}?text=${encodeURIComponent(waMsg)}`;

  $('productDetailContent').innerHTML = `
    <div class="product-detail-img">
      <img src="${imgSrc}" alt="${escapeHtml(p.name)}" />
    </div>
    <div class="product-detail-info">
      <div class="product-cat">${escapeHtml(p.category || 'General')}</div>
      <h2>${escapeHtml(p.name)}</h2>
      <div class="detail-price">${formatLKR(p.price)}</div>
      <p class="detail-desc">${escapeHtml(p.description || 'Quality product from Miromi Group.')}</p>
      <div class="detail-actions">
        <button class="btn btn-primary btn-block" id="detailAddCartBtn" ${p.inStock ? '' : 'disabled'}>
          ${p.inStock ? 'Add to Cart' : 'Out of Stock'}
        </button>
        <a href="${waLink}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-block">
          Order Directly via WhatsApp
        </a>
      </div>
    </div>
  `;

  $('detailAddCartBtn').addEventListener('click', () => {
    addToCart(p.id);
    closeModal('productModal');
  });
  openModal('productModal');
}

// ============================================================
// Shopping Cart & Checkout
// ============================================================
function addToCart(productId) {
  const prod = state.products.find((p) => p.id === productId);
  if (!prod || !prod.inStock) return;

  const existing = state.cart.find((c) => c.id === productId);
  if (existing) {
    existing.qty += 1;
  } else {
    state.cart.push({
      id: prod.id,
      name: prod.name,
      price: Number(prod.price),
      image: prod.image || makePlaceholderImg(prod.name, '#0284c7', '#0f172a'),
      qty: 1
    });
  }
  saveCart();
  showToast(`Added "${prod.name}" to cart`);
}

function updateCartBadge() {
  const totalQty = state.cart.reduce((sum, item) => sum + item.qty, 0);
  $('cartCount').textContent = totalQty;
}

function getCartSubtotal() {
  return state.cart.reduce((sum, item) => sum + item.price * item.qty, 0);
}

function renderCartDrawer() {
  const wrap = $('cartItemsContainer');
  if (!state.cart.length) {
    wrap.innerHTML = `<div class="empty-state"><div class="empty-icon">🛒</div><h3>Your cart is empty</h3><p>Add some products to place an order.</p></div>`;
    $('cartSubtotal').textContent = formatLKR(0);
    return;
  }

  wrap.innerHTML = state.cart
    .map(
      (item, idx) => `
      <div class="cart-item">
        <img src="${item.image}" alt="${escapeHtml(item.name)}" />
        <div class="cart-item-info">
          <div class="cart-item-title">${escapeHtml(item.name)}</div>
          <div class="cart-item-price">${formatLKR(item.price)} x ${item.qty} = ${formatLKR(item.price * item.qty)}</div>
          <div class="qty-controls">
            <button class="qty-btn" data-qty-dec="${idx}">-</button>
            <span>${item.qty}</span>
            <button class="qty-btn" data-qty-inc="${idx}">+</button>
            <button class="remove-btn" data-qty-rem="${idx}">Remove</button>
          </div>
        </div>
      </div>`
    )
    .join('');

  $('cartSubtotal').textContent = formatLKR(getCartSubtotal());

  wrap.querySelectorAll('[data-qty-dec]').forEach((b) =>
    b.addEventListener('click', () => changeCartQty(Number(b.dataset.qtyDec), -1))
  );
  wrap.querySelectorAll('[data-qty-inc]').forEach((b) =>
    b.addEventListener('click', () => changeCartQty(Number(b.dataset.qtyInc), 1))
  );
  wrap.querySelectorAll('[data-qty-rem]').forEach((b) =>
    b.addEventListener('click', () => {
      state.cart.splice(Number(b.dataset.qtyRem), 1);
      saveCart();
      renderCartDrawer();
    })
  );
}

function changeCartQty(idx, delta) {
  if (!state.cart[idx]) return;
  state.cart[idx].qty += delta;
  if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
  saveCart();
  renderCartDrawer();
}

function openCheckoutModal() {
  if (!state.cart.length) {
    showToast('Your cart is empty!');
    return;
  }
  closeModal('cartDrawer');
  const lines = state.cart.map((c) => `• ${c.name} x${c.qty} — ${formatLKR(c.price * c.qty)}`).join('<br>');
  $('checkoutMiniSummary').innerHTML = `
    <strong>Order Summary:</strong><br>
    ${lines}
    <div style="margin-top:8px;padding-top:8px;border-top:1px solid #cbd5e1;font-weight:700;">
      Items Subtotal: ${formatLKR(getCartSubtotal())} (+ Delivery fee to be confirmed)
    </div>
  `;
  openModal('checkoutModal');
}

function buildOrderWhatsAppText(order) {
  const itemsText = order.items.map((i) => `• ${i.name} (x${i.qty}) - ${formatLKR(i.price * i.qty)}`).join('\n');
  return `*NEW ORDER — ${state.settings.storeName}*\nOrder ID: #${order.orderCode}\n\n*Items:*\n${itemsText}\n\n*Subtotal:* ${formatLKR(order.subtotal)}\n*Delivery Fee:* To be confirmed\n*Payment:* ${order.paymentMethod}\n\n*Customer Details:*\nName: ${order.customerName}\nPhone: ${order.phone}\nAddress: ${order.address}, ${order.city}${order.note ? '\nNote: ' + order.note : ''}`;
}

async function submitOrder(openWhatsAppAfter = false) {
  if (!state.cart.length) return;
  const form = $('checkoutForm');
  if (!form.reportValidity()) return;

  const paymentMethod = form.querySelector('input[name="paymentMethod"]:checked').value;
  const orderCode = 'MG-' + Math.floor(100000 + Math.random() * 900000);

  const orderData = {
    orderCode,
    customerName: $('custName').value.trim(),
    phone: $('custPhone').value.trim(),
    city: $('custCity').value.trim(),
    address: $('custAddress').value.trim(),
    paymentMethod,
    note: $('custNote').value.trim(),
    items: state.cart.map(({ id, name, price, qty }) => ({ id, name, price, qty })),
    subtotal: getCartSubtotal(),
    deliveryFee: 0,
    status: 'Pending',
    createdAt: new Date().toISOString()
  };

  try {
    if (USE_FIREBASE && fbDb) {
      await fbMod.addDoc(fbMod.collection(fbDb, 'orders'), orderData);
    } else {
      orderData.id = 'ord_' + Date.now();
      state.orders.unshift(orderData);
      localStorage.setItem(LS_ORDERS, JSON.stringify(state.orders));
      renderAdminOrders();
    }

    state.cart = [];
    saveCart();
    form.reset();
    $('checkoutBankBox').classList.add('hidden');
    closeModal('checkoutModal');
    showToast(`Order #${orderCode} placed successfully!`);

    if (openWhatsAppAfter) {
      const waUrl = `https://wa.me/${formatWhatsAppNumber(state.settings.whatsapp)}?text=${encodeURIComponent(buildOrderWhatsAppText(orderData))}`;
      window.open(waUrl, '_blank');
    }
  } catch (err) {
    console.error(err);
    showToast('Error placing order. Please try WhatsApp.');
  }
}

// ============================================================
// Admin Panel Logic
// ============================================================
function openAdminFlow() {
  if (state.isAdminLoggedIn) {
    openAdminDashboard();
    return;
  }

  const badge = $('loginModeBadge');
  if (USE_FIREBASE) {
    badge.textContent = 'Live Cloud Mode (Firebase Auth)';
    badge.className = 'mode-badge mode-firebase';
    $('firebaseLoginForm').classList.remove('hidden');
    $('pinLoginForm').classList.add('hidden');
  } else {
    badge.textContent = 'Local Demo Mode (Default PIN: 1234)';
    badge.className = 'mode-badge mode-local';
    $('pinLoginForm').classList.remove('hidden');
    $('firebaseLoginForm').classList.add('hidden');
  }
  openModal('adminLoginModal');
}

function openAdminDashboard() {
  const pill = $('adminModePill');
  if (USE_FIREBASE) {
    pill.textContent = 'Live Firebase Mode';
    pill.className = 'mode-pill mode-firebase';
    $('localPinSettingWrap').classList.add('hidden');
  } else {
    pill.textContent = 'Local Demo Mode';
    pill.className = 'mode-pill mode-local';
    $('localPinSettingWrap').classList.remove('hidden');
  }

  // Populate Settings form
  $('setStoreName').value = state.settings.storeName || '';
  $('setWhatsapp').value = state.settings.whatsapp || '';
  $('setAnnouncement').value = state.settings.announcement || '';
  $('setBankDetails').value = state.settings.bankDetails || '';
  $('setAdminPin').value = state.settings.adminPin || '1234';

  renderAdminProducts();
  renderAdminOrders();
  openModal('adminPanelModal');
}

function renderAdminProducts() {
  $('adminProductBadge').textContent = state.products.length;
  const list = $('adminProductsList');
  if (!state.products.length) {
    list.innerHTML = '<p class="muted-text">No products added yet.</p>';
    return;
  }

  list.innerHTML = state.products
    .map((p) => {
      const img = p.image || makePlaceholderImg(p.name, '#0284c7', '#0f172a');
      return `
      <div class="admin-prod-row">
        <img src="${img}" alt="${escapeHtml(p.name)}" />
        <div class="admin-prod-info">
          <strong>${escapeHtml(p.name)}</strong>
          <div class="admin-prod-meta">
            ${formatLKR(p.price)} • ${escapeHtml(p.category || 'General')} • ${p.inStock ? 'In Stock' : 'Out of Stock'}
          </div>
        </div>
        <div class="admin-prod-btns">
          <button class="btn btn-ghost btn-sm" data-edit-prod="${p.id}">Edit</button>
          <button class="btn btn-danger-outline btn-sm" data-del-prod="${p.id}">Delete</button>
        </div>
      </div>`;
    })
    .join('');

  list.querySelectorAll('[data-edit-prod]').forEach((b) =>
    b.addEventListener('click', () => startEditProduct(b.dataset.editProd))
  );
  list.querySelectorAll('[data-del-prod]').forEach((b) =>
    b.addEventListener('click', () => deleteProduct(b.dataset.delProd))
  );
}

function startEditProduct(id) {
  const p = state.products.find((item) => item.id === id);
  if (!p) return;
  $('productFormTitle').textContent = 'Edit Product';
  $('prodId').value = p.id;
  $('prodName').value = p.name || '';
  $('prodPrice').value = p.price || 0;
  $('prodCategory').value = p.category || '';
  $('prodDesc').value = p.description || '';
  $('prodInStock').checked = !!p.inStock;
  $('prodImageUrl').value = p.image && p.image.startsWith('http') ? p.image : '';
  state.uploadedImageBase64 = p.image && p.image.startsWith('data:') ? p.image : '';

  if (p.image) {
    $('prodImgPreview').src = p.image;
    $('prodImgPreviewWrap').classList.remove('hidden');
  }
  $('cancelEditBtn').classList.remove('hidden');
}

function resetProductForm() {
  $('productForm').reset();
  $('prodId').value = '';
  $('productFormTitle').textContent = 'Add New Product';
  $('prodInStock').checked = true;
  state.uploadedImageBase64 = '';
  $('prodImgPreviewWrap').classList.add('hidden');
  $('cancelEditBtn').classList.add('hidden');
}

async function saveProduct(e) {
  e.preventDefault();
  const id = $('prodId').value;
  const name = $('prodName').value.trim();
  const price = Number($('prodPrice').value);
  const category = $('prodCategory').value.trim() || 'General';
  const description = $('prodDesc').value.trim();
  const inStock = $('prodInStock').checked;
  const urlVal = $('prodImageUrl').value.trim();
  const image = state.uploadedImageBase64 || urlVal || makePlaceholderImg(name, '#0284c7', '#0f172a');

  const payload = { name, price, category, description, inStock, image, updatedAt: new Date().toISOString() };

  try {
    if (USE_FIREBASE && fbDb) {
      if (id) {
        await fbMod.updateDoc(fbMod.doc(fbDb, 'products', id), payload);
      } else {
        await fbMod.addDoc(fbMod.collection(fbDb, 'products'), payload);
      }
    } else {
      if (id) {
        const idx = state.products.findIndex((p) => p.id === id);
        if (idx > -1) state.products[idx] = { ...state.products[idx], ...payload };
      } else {
        state.products.unshift({ id: 'prod_' + Date.now(), ...payload });
      }
      localStorage.setItem(LS_PRODUCTS, JSON.stringify(state.products));
      renderCategories();
      renderProducts();
      renderAdminProducts();
    }
    resetProductForm();
    showToast(id ? 'Product updated!' : 'Product added!');
  } catch (err) {
    console.error(err);
    showToast('Error saving product.');
  }
}

async function deleteProduct(id) {
  if (!confirm('Delete this product?')) return;
  try {
    if (USE_FIREBASE && fbDb) {
      await fbMod.deleteDoc(fbMod.doc(fbDb, 'products', id));
    } else {
      state.products = state.products.filter((p) => p.id !== id);
      localStorage.setItem(LS_PRODUCTS, JSON.stringify(state.products));
      renderCategories();
      renderProducts();
      renderAdminProducts();
    }
    showToast('Product deleted');
  } catch (err) {
    console.error(err);
    showToast('Error deleting product.');
  }
}

function renderAdminOrders() {
  $('adminOrderBadge').textContent = state.orders.length;
  const wrap = $('adminOrdersList');
  if (!state.orders.length) {
    wrap.innerHTML = '<div class="admin-card"><p class="muted-text">No website orders received yet.</p></div>';
    return;
  }

  wrap.innerHTML = state.orders
    .map((o) => {
      const grandTotal = Number(o.subtotal || 0) + Number(o.deliveryFee || 0);
      const dateStr = o.createdAt ? new Date(o.createdAt).toLocaleString() : '';
      const itemsHtml = (o.items || [])
        .map((i) => `<div>• ${escapeHtml(i.name)} x${i.qty} — <strong>${formatLKR(i.price * i.qty)}</strong></div>`)
        .join('');

      return `
      <div class="order-card">
        <div class="order-card-top">
          <div>
            <strong>Order #${escapeHtml(o.orderCode || o.id)}</strong>
            <span class="muted-text"> • ${dateStr}</span>
          </div>
          <div>
            <strong>Total: ${formatLKR(grandTotal)}</strong>
            <span class="muted-text"> (${escapeHtml(o.paymentMethod)})</span>
          </div>
        </div>
        <div class="order-grid">
          <div>
            <div><strong>Customer:</strong> ${escapeHtml(o.customerName)}</div>
            <div><strong>Phone:</strong> ${escapeHtml(o.phone)}</div>
            <div><strong>Address:</strong> ${escapeHtml(o.address)}, ${escapeHtml(o.city)}</div>
            ${o.note ? `<div><strong>Note:</strong> ${escapeHtml(o.note)}</div>` : ''}
          </div>
          <div class="order-items-box">
            ${itemsHtml}
            <div style="margin-top:6px;padding-top:6px;border-top:1px solid #cbd5e1;">
              Subtotal: ${formatLKR(o.subtotal)} | Delivery: ${formatLKR(o.deliveryFee || 0)}
            </div>
          </div>
        </div>
        <div class="order-fee-bar">
          <label style="font-size:0.84rem;font-weight:600;">Delivery Fee (LKR):</label>
          <input type="number" min="0" step="50" value="${o.deliveryFee || 0}" id="fee_${o.id}" />
          <select id="status_${o.id}">
            ${['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled']
              .map((st) => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`)
              .join('')}
          </select>
          <button class="btn btn-primary btn-sm" data-save-order="${o.id}">Update</button>
          <button class="btn btn-whatsapp btn-sm" data-wa-order="${o.id}">WhatsApp Customer</button>
        </div>
      </div>`;
    })
    .join('');

  wrap.querySelectorAll('[data-save-order]').forEach((b) =>
    b.addEventListener('click', () => updateOrder(b.dataset.saveOrder))
  );
  wrap.querySelectorAll('[data-wa-order]').forEach((b) =>
    b.addEventListener('click', () => whatsappCustomerOrder(b.dataset.waOrder))
  );
}

async function updateOrder(orderId) {
  const deliveryFee = Number($(`fee_${orderId}`).value || 0);
  const status = $(`status_${orderId}`).value;

  try {
    if (USE_FIREBASE && fbDb) {
      await fbMod.updateDoc(fbMod.doc(fbDb, 'orders', orderId), { deliveryFee, status });
    } else {
      const o = state.orders.find((item) => item.id === orderId);
      if (o) {
        o.deliveryFee = deliveryFee;
        o.status = status;
        localStorage.setItem(LS_ORDERS, JSON.stringify(state.orders));
        renderAdminOrders();
      }
    }
    showToast('Order updated!');
  } catch (err) {
    console.error(err);
    showToast('Error updating order.');
  }
}

function whatsappCustomerOrder(orderId) {
  const o = state.orders.find((item) => item.id === orderId);
  if (!o) return;
  const fee = Number($(`fee_${orderId}`)?.value ?? o.deliveryFee ?? 0);
  const total = Number(o.subtotal || 0) + fee;
  const itemsText = (o.items || []).map((i) => `• ${i.name} x${i.qty} - ${formatLKR(i.price * i.qty)}`).join('\n');
  let msg = `Hello ${o.customerName}, thank you for ordering from *${state.settings.storeName}*!\n\n*Order #${o.orderCode}*\n${itemsText}\n\nItems Subtotal: ${formatLKR(o.subtotal)}\nDelivery Fee: ${formatLKR(fee)}\n*Grand Total: ${formatLKR(total)}*\nPayment Method: ${o.paymentMethod}`;

  if (o.paymentMethod === 'Bank Transfer' && state.settings.bankDetails) {
    msg += `\n\n*Bank Details:*\n${state.settings.bankDetails}\nPlease send the transfer receipt here once paid.`;
  } else {
    msg += `\n\nPlease confirm so we can dispatch your order.`;
  }

  const url = `https://wa.me/${formatWhatsAppNumber(o.phone)}?text=${encodeURIComponent(msg)}`;
  window.open(url, '_blank');
}

async function saveSettings(e) {
  e.preventDefault();
  const newSettings = {
    storeName: $('setStoreName').value.trim() || 'Miromi Group',
    whatsapp: $('setWhatsapp').value.trim() || '0770343906',
    announcement: $('setAnnouncement').value.trim(),
    bankDetails: $('setBankDetails').value.trim(),
    adminPin: $('setAdminPin').value.trim() || '1234'
  };

  try {
    if (USE_FIREBASE && fbDb) {
      await fbMod.setDoc(fbMod.doc(fbDb, 'settings', 'store'), newSettings, { merge: true });
    } else {
      state.settings = newSettings;
      localStorage.setItem(LS_SETTINGS, JSON.stringify(newSettings));
      applySettingsToUI();
    }
    showToast('Store settings saved!');
  } catch (err) {
    console.error(err);
    showToast('Error saving settings.');
  }
}

// Client-side Image Compression (keeps images lightweight for Firestore)
function handleImageUpload(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const MAX_W = 640;
      const scale = img.width > MAX_W ? MAX_W / img.width : 1;
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const compressed = canvas.toDataURL('image/jpeg', 0.72);
      state.uploadedImageBase64 = compressed;
      $('prodImgPreview').src = compressed;
      $('prodImgPreviewWrap').classList.remove('hidden');
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================
// Event Listeners
// ============================================================
function bindEvents() {
  // Search
  const onSearch = (e) => {
    state.searchQuery = e.target.value;
    $('searchInput').value = state.searchQuery;
    $('mobileSearchInput').value = state.searchQuery;
    renderProducts();
  };
  $('searchInput').addEventListener('input', onSearch);
  $('mobileSearchInput').addEventListener('input', onSearch);

  // Close Modals
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });

  // Cart Drawer
  $('openCartBtn').addEventListener('click', () => {
    renderCartDrawer();
    openModal('cartDrawer');
  });

  $('proceedCheckoutBtn').addEventListener('click', openCheckoutModal);

  $('quickWhatsappCartBtn').addEventListener('click', () => {
    if (!state.cart.length) return showToast('Your cart is empty!');
    const lines = state.cart.map((c) => `• ${c.name} x${c.qty} — ${formatLKR(c.price * c.qty)}`).join('\n');
    const msg = `Hello ${state.settings.storeName}, I would like to order:\n\n${lines}\n\nSubtotal: ${formatLKR(getCartSubtotal())}\nPlease let me know the delivery charge.`;
    window.open(`https://wa.me/${formatWhatsAppNumber(state.settings.whatsapp)}?text=${encodeURIComponent(msg)}`, '_blank');
  });

  // Checkout Payment Toggle
  document.querySelectorAll('input[name="paymentMethod"]').forEach((radio) => {
    radio.addEventListener('change', (e) => {
      $('checkoutBankBox').classList.toggle('hidden', e.target.value !== 'Bank Transfer');
    });
  });

  $('checkoutForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submitOrder(false);
  });

  $('submitAndWhatsappBtn').addEventListener('click', () => submitOrder(true));

  // Admin Login
  $('openAdminBtn').addEventListener('click', openAdminFlow);

  $('pinLoginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const entered = $('adminPinInput').value.trim();
    if (entered === (state.settings.adminPin || '1234')) {
      state.isAdminLoggedIn = true;
      $('adminPinInput').value = '';
      closeModal('adminLoginModal');
      openAdminDashboard();
    } else {
      showToast('Incorrect PIN! Default is 1234.');
    }
  });

  $('firebaseLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('adminEmail').value.trim();
    const pass = $('adminPassword').value;
    try {
      await fbMod.signInWithEmailAndPassword(fbAuth, email, pass);
      $('adminPassword').value = '';
      closeModal('adminLoginModal');
      openAdminDashboard();
      showToast('Logged in to Firebase Admin!');
    } catch (err) {
      showToast('Login failed: ' + err.message);
    }
  });

  $('adminLogoutBtn').addEventListener('click', async () => {
    if (USE_FIREBASE && fbAuth) {
      await fbMod.signOut(fbAuth);
    }
    state.isAdminLoggedIn = false;
    closeModal('adminPanelModal');
    showToast('Logged out');
  });

  // Admin Tabs
  document.querySelectorAll('.admin-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.admin-tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.admin-section').forEach((s) => s.classList.add('hidden'));
      tab.classList.add('active');
      $(tab.dataset.tab).classList.remove('hidden');
    });
  });

  // Product Form
  $('productForm').addEventListener('submit', saveProduct);
  $('cancelEditBtn').addEventListener('click', resetProductForm);
  $('prodImageFile').addEventListener('change', (e) => handleImageUpload(e.target.files[0]));

  // Settings Form
  $('settingsForm').addEventListener('submit', saveSettings);
  $('resetDemoBtn').addEventListener('click', async () => {
    if (!confirm('Load 6 sample water filter products?')) return;
    if (USE_FIREBASE && fbDb) {
      for (const p of SAMPLE_PRODUCTS) {
        const { id, ...data } = p;
        await fbMod.addDoc(fbMod.collection(fbDb, 'products'), data);
      }
      showToast('Sample products added to Firebase!');
    } else {
      state.products = [...SAMPLE_PRODUCTS];
      localStorage.setItem(LS_PRODUCTS, JSON.stringify(state.products));
      renderCategories();
      renderProducts();
      renderAdminProducts();
      showToast('Sample products restored!');
    }
  });
}

init();
