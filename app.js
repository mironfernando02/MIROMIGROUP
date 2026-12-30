// ============================================================
// Miromi Group Online Store — Main Application (ES Module)
// Phase 1 & Phase 2 Upgraded: Storage, Stock Qty, Related, Track, CSV, Print
// ============================================================

import { firebaseConfig, USE_FIREBASE_EMAIL_AUTH, isFirebaseConfigured } from './firebase-config.js';

const USE_FIREBASE = isFirebaseConfigured();

// LocalStorage Keys (fallback if Firebase is not configured)
const LS_PRODUCTS = 'miromi_products_v2';
const LS_ORDERS = 'miromi_orders_v2';
const LS_SETTINGS = 'miromi_settings_v2';
const LS_CART = 'miromi_cart_v2';

// Firebase runtime handles
let fbDb = null;
let fbAuth = null;
let fbStorage = null;
let fbApi = null;
let unsubOrders = null;
let currentAdminUser = null;

// App State
let products = [];
let orders = [];
let cart = [];
let activeCategory = 'All';
let searchQuery = '';
let sortBy = 'newest';
let inStockOnly = false;
let adminOrderSearch = '';
let adminOrderStatusFilter = 'All';
let selectedDetailProduct = null;
let detailQty = 1;
let lastConfirmedOrderMessage = '';

let storeSettings = {
  whatsappNumber: '94770343906',
  deliveryNote: 'Delivery fee will be calculated and confirmed based on your location.',
  bankName: 'Commercial Bank of Ceylon',
  bankAccName: 'Miromi Group',
  bankAccNo: 'Please confirm via WhatsApp',
  bankBranch: 'Nikaweratiya',
  adminPin: '1234'
};

// Built-in SVG Placeholder (Navy & Aqua theme)
function getFallbackImage(title = 'Miromi Product') {
  const safe = String(title).replace(/&/g, '&amp;').replace(/</g, '&lt;').slice(0, 26);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450" viewBox="0 0 600 450">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0b192c"/><stop offset="100%" stop-color="#0284c7"/></linearGradient></defs>
    <rect width="600" height="450" fill="url(#g)"/>
    <text x="300" y="210" text-anchor="middle" font-size="26" font-weight="700" fill="#ffffff" font-family="sans-serif">${safe}</text>
    <text x="300" y="250" text-anchor="middle" font-size="14" fill="#bae6fd" font-family="sans-serif">Miromi Group • Sri Lanka</text>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

const SEED_PRODUCTS = [
  {
    id: 'seed_1',
    name: '5-Stage RO Water Purifier System',
    category: 'Water Filters',
    price: 45000,
    stockQty: 5,
    inStock: true,
    description: 'Complete 5-stage Reverse Osmosis water purification system with storage tank and stainless steel faucet.',
    image: getFallbackImage('5-Stage RO Purifier'),
    createdAt: Date.now()
  },
  {
    id: 'seed_2',
    name: '10-Inch PP Sediment Filter Cartridge',
    category: 'Filter Accessories',
    price: 950,
    stockQty: 25,
    inStock: true,
    description: 'Standard 10-inch 5-micron polypropylene sediment filter cartridge. Removes rust, sand, and dirt particles.',
    image: getFallbackImage('10-Inch PP Sediment'),
    createdAt: Date.now() - 1000
  },
  {
    id: 'seed_3',
    name: 'CTO Carbon Block Replacement Filter',
    category: 'Filter Accessories',
    price: 1450,
    stockQty: 20,
    inStock: true,
    description: 'High-grade activated carbon block (CTO) 10-inch replacement cartridge for chlorine and odor removal.',
    image: getFallbackImage('CTO Carbon Block'),
    createdAt: Date.now() - 2000
  }
];

// ============================================================
// Safe DOM & Formatting Helpers
// ============================================================
const $ = (id) => document.getElementById(id);

function setText(id, val) {
  const el = $(id);
  if (el) el.textContent = val;
}

function formatLKR(amount) {
  return 'Rs. ' + (Number(amount) || 0).toLocaleString('en-LK');
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function toMillis(ts) {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object' && typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts === 'object' && typeof ts.seconds === 'number') return ts.seconds * 1000;
  const parsed = Date.parse(ts);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function normalizeProduct(docId, raw) {
  const hasQty = raw.stockQty !== undefined && raw.stockQty !== null && raw.stockQty !== '';
  const stockQty = hasQty ? Math.max(0, Number(raw.stockQty) || 0) : null;
  const inStock = stockQty !== null ? stockQty > 0 && raw.inStock !== false : raw.inStock !== false;
  return {
    id: docId,
    name: raw.name || 'Unnamed Product',
    category: raw.category || 'Other',
    price: Number(raw.price) || 0,
    description: raw.description || '',
    image: raw.image || raw.imageUrl || '',
    stockQty,
    inStock,
    createdAtMs: toMillis(raw.createdAt),
    updatedAtMs: toMillis(raw.updatedAt)
  };
}

function formatWhatsAppPhone(raw) {
  let digits = String(raw || '94770343906').replace(/[^0-9]/g, '');
  if (digits.startsWith('0')) digits = '94' + digits.slice(1);
  else if (!digits.startsWith('94') && digits.length === 9) digits = '94' + digits;
  return digits;
}

function showToast(message, type = 'success') {
  const container = $('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast-item toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-6px)';
    setTimeout(() => toast.remove(), 260);
  }, 3000);
}

function openOverlay(id) {
  const el = $(id);
  if (el) el.classList.remove('hidden');
}

function closeOverlay(id) {
  const el = $(id);
  if (el) el.classList.add('hidden');
}

function hideLoading() {
  const overlay = $('loading-overlay');
  if (overlay) overlay.classList.add('hidden');
}

// ============================================================
// Initialization
// ============================================================
async function init() {
  setText('footer-year', String(new Date().getFullYear()));
  ensureAdminLogoutButton();
  loadCart();
  bindEvents();

  if (USE_FIREBASE) {
    await initFirebase();
  } else {
    loadLocalData();
    applySettingsToUI();
    renderStorefront();
    hideLoading();
  }
}

function ensureAdminLogoutButton() {
  const exitBtn = $('exit-admin-btn');
  if (!exitBtn || $('admin-logout-btn')) return;
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.alignItems = 'center';
  wrap.style.gap = '8px';

  const logoutBtn = document.createElement('button');
  logoutBtn.type = 'button';
  logoutBtn.id = 'admin-logout-btn';
  logoutBtn.className = 'btn btn-danger btn-sm hidden';
  logoutBtn.textContent = 'Logout';

  exitBtn.parentNode.insertBefore(wrap, exitBtn);
  wrap.appendChild(exitBtn);
  wrap.appendChild(logoutBtn);
}

async function initFirebase() {
  try {
    const appMod = await import('https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js');
    const authMod = await import('https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js');
    const fsMod = await import('https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js');
    const storageMod = await import('https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js');

    const app = appMod.initializeApp(firebaseConfig);
    fbDb = fsMod.getFirestore(app);
    fbAuth = authMod.getAuth(app);
    fbStorage = storageMod.getStorage(app);
    fbApi = { ...authMod, ...fsMod, ...storageMod };

    fbApi.onSnapshot(
      fbApi.collection(fbDb, 'products'),
      (snap) => {
        products = snap.docs
          .map((d) => normalizeProduct(d.id, d.data()))
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        renderStorefront();
        renderAdminProducts();
        updateAdminStats();
        hideLoading();
      },
      (err) => {
        console.error('Products read error:', err);
        showToast('Could not load products. Check Firestore rules.', 'error');
        hideLoading();
      }
    );

    fbApi.onSnapshot(
      fbApi.doc(fbDb, 'settings', 'store'),
      (docSnap) => {
        if (docSnap.exists()) {
          storeSettings = { ...storeSettings, ...docSnap.data() };
        }
        applySettingsToUI();
      },
      (err) => console.warn('Settings listener warning:', err)
    );

    if (USE_FIREBASE_EMAIL_AUTH) {
      fbApi.onAuthStateChanged(fbAuth, (user) => {
        currentAdminUser = user || null;
        const logoutBtn = $('admin-logout-btn');
        if (logoutBtn) logoutBtn.classList.toggle('hidden', !user);

        if (user) {
          subscribeToOrders();
        } else {
          unsubscribeFromOrders();
          orders = [];
          renderAdminOrders();
          updateAdminStats();
        }
      });
    } else {
      subscribeToOrders();
    }
  } catch (err) {
    console.error('Firebase init failed:', err);
    showToast('Firebase connection failed. Switching to Local Demo Mode.', 'error');
    loadLocalData();
    applySettingsToUI();
    renderStorefront();
    hideLoading();
  }
}

function subscribeToOrders() {
  if (!USE_FIREBASE || !fbDb || unsubOrders) return;
  unsubOrders = fbApi.onSnapshot(
    fbApi.collection(fbDb, 'orders'),
    (snap) => {
      orders = snap.docs
        .map((d) => ({ id: d.id, ...d.data(), createdAtMs: toMillis(d.data().createdAt) }))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      renderAdminOrders();
      updateAdminStats();
    },
    (err) => {
      console.warn('Orders listener warning:', err);
    }
  );
}

function unsubscribeFromOrders() {
  if (typeof unsubOrders === 'function') {
    unsubOrders();
    unsubOrders = null;
  }
}

function loadLocalData() {
  try {
    const rawProds = JSON.parse(localStorage.getItem(LS_PRODUCTS));
    if (Array.isArray(rawProds) && rawProds.length) {
      products = rawProds.map((p) => normalizeProduct(p.id, p));
    } else {
      products = SEED_PRODUCTS.map((p) => normalizeProduct(p.id, p));
      localStorage.setItem(LS_PRODUCTS, JSON.stringify(products));
    }
    orders = JSON.parse(localStorage.getItem(LS_ORDERS)) || [];
    const savedSettings = JSON.parse(localStorage.getItem(LS_SETTINGS));
    if (savedSettings) storeSettings = { ...storeSettings, ...savedSettings };
  } catch {
    products = SEED_PRODUCTS.map((p) => normalizeProduct(p.id, p));
    orders = [];
  }
}

function loadCart() {
  try {
    cart = JSON.parse(localStorage.getItem(LS_CART)) || [];
  } catch {
    cart = [];
  }
  updateCartUI();
}

function saveCart() {
  localStorage.setItem(LS_CART, JSON.stringify(cart));
  updateCartUI();
}

// ============================================================
// Storefront Rendering
// ============================================================
function applySettingsToUI() {
  setText('cart-delivery-policy', storeSettings.deliveryNote);
  setText('bank-display-name', storeSettings.bankName || '-');
  setText('bank-display-accname', storeSettings.bankAccName || '-');
  setText('bank-display-accno', storeSettings.bankAccNo || '-');
  setText('bank-display-branch', storeSettings.bankBranch || '-');

  const wa = storeSettings.whatsappNumber || '94770343906';
  const localNum = wa.startsWith('94') ? '0' + wa.slice(2) : wa;
  setText('footer-whatsapp-display', `📞 ${localNum}`);
  setText('topbar-phone', localNum);
  setText('contact-phone-display', localNum);

  if ($('set-whatsapp')) $('set-whatsapp').value = storeSettings.whatsappNumber || '';
  if ($('set-pin')) {
    $('set-pin').value = storeSettings.adminPin || '1234';
    const pinFieldWrap = $('set-pin').closest('.field');
    if (pinFieldWrap) {
      pinFieldWrap.classList.toggle('hidden', USE_FIREBASE && USE_FIREBASE_EMAIL_AUTH);
      $('set-pin').required = !(USE_FIREBASE && USE_FIREBASE_EMAIL_AUTH);
    }
  }
  if ($('set-delivery-note')) $('set-delivery-note').value = storeSettings.deliveryNote || '';
  if ($('set-bank-name')) $('set-bank-name').value = storeSettings.bankName || '';
  if ($('set-bank-accname')) $('set-bank-accname').value = storeSettings.bankAccName || '';
  if ($('set-bank-accno')) $('set-bank-accno').value = storeSettings.bankAccNo || '';
  if ($('set-bank-branch')) $('set-bank-branch').value = storeSettings.bankBranch || '';
}

function renderStorefront() {
  renderCategoryPills();
  renderProductGrid();
  injectProductSchema(products);
}

function renderCategoryPills() {
  const container = $('category-pills');
  if (!container) return;

  const uniqueCats = ['All', ...new Set(products.map((p) => p.category || 'Other'))];
  if (!uniqueCats.includes(activeCategory)) activeCategory = 'All';

  container.innerHTML = uniqueCats
    .map(
      (cat) =>
        `<button type="button" class="cat-btn ${cat === activeCategory ? 'active' : ''}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
    )
    .join('');

  container.querySelectorAll('.cat-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.cat;
      renderStorefront();
    });
  });

  const datalist = $('category-suggestions');
  if (datalist) {
    const extraCats = uniqueCats.filter((c) => c !== 'All');
    if (extraCats.length) {
      datalist.innerHTML = extraCats.map((c) => `<option value="${escapeHtml(c)}"></option>`).join('');
    }
  }
}

function renderProductGrid() {
  const grid = $('product-grid');
  const emptyState = $('empty-products-state');
  if (!grid || !emptyState) return;

  const q = searchQuery.trim().toLowerCase();
  const filtered = products.filter((p) => {
    const matchCat = activeCategory === 'All' || (p.category || 'Other') === activeCategory;
    const matchStock = !inStockOnly || p.inStock;
    const matchQ =
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q) ||
      (p.description || '').toLowerCase().includes(q);
    return matchCat && matchStock && matchQ;
  });

  if (sortBy === 'price-asc') filtered.sort((a, b) => a.price - b.price);
  else if (sortBy === 'price-desc') filtered.sort((a, b) => b.price - a.price);
  else if (sortBy === 'name-asc') filtered.sort((a, b) => a.name.localeCompare(b.name));
  else filtered.sort((a, b) => b.createdAtMs - a.createdAtMs);

  setText('product-count-label', `Showing ${filtered.length} product${filtered.length === 1 ? '' : 's'}`);

  if (!filtered.length) {
    grid.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  grid.innerHTML = filtered
    .map((p) => {
      const imgSrc = p.image || getFallbackImage(p.name);
      const lowStock = p.inStock && p.stockQty !== null && p.stockQty > 0 && p.stockQty <= 3;
      return `
      <article class="product-card">
        <div class="product-thumb" data-view-id="${escapeHtml(p.id)}">
          <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(p.name)}" loading="lazy" />
          <span class="thumb-cat">${escapeHtml(p.category || 'Other')}</span>
        </div>
        <div class="product-body">
          <div>
            <span class="stock-pill ${p.inStock ? 'stock-in' : 'stock-out'}">${p.inStock ? 'In Stock' : 'Out of Stock'}</span>
            ${lowStock ? `<span class="low-stock-badge">Only ${p.stockQty} left</span>` : ''}
            <h3 class="product-name" data-view-id="${escapeHtml(p.id)}">${escapeHtml(p.name)}</h3>
            <p class="product-price">${formatLKR(p.price)}</p>
          </div>
          <div class="product-card-actions">
            <button type="button" class="btn btn-dark btn-sm btn-add" data-add-id="${escapeHtml(p.id)}" ${p.inStock ? '' : 'disabled'}>
              ${p.inStock ? 'Add to Cart' : 'Unavailable'}
            </button>
            <button type="button" class="btn btn-outline btn-sm" data-view-id="${escapeHtml(p.id)}">View</button>
          </div>
        </div>
      </article>`;
    })
    .join('');

  grid.querySelectorAll('[data-view-id]').forEach((el) => {
    el.addEventListener('click', () => openProductDetail(el.dataset.viewId));
  });
  grid.querySelectorAll('[data-add-id]').forEach((el) => {
    el.addEventListener('click', () => addToCart(el.dataset.addId, 1));
  });
}

function openProductDetail(productId) {
  const p = products.find((item) => item.id === productId);
  if (!p) return;
  selectedDetailProduct = p;
  detailQty = 1;

  const imgEl = $('detail-image');
  if (imgEl) imgEl.src = p.image || getFallbackImage(p.name);

  setText('detail-category', p.category || 'Other');
  setText('detail-title', p.name);
  setText('detail-price', formatLKR(p.price));
  setText('detail-description', p.description || 'Quality product from Miromi Group.');
  setText('detail-qty', String(detailQty));

  const badge = $('detail-stock-badge');
  if (badge) {
    badge.className = `stock-pill ${p.inStock ? 'stock-in' : 'stock-out'}`;
    if (!p.inStock) badge.textContent = 'Out of Stock';
    else if (p.stockQty !== null) badge.textContent = `In Stock (${p.stockQty} available)`;
    else badge.textContent = 'In Stock';
  }

  const addBtn = $('detail-add-cart-btn');
  if (addBtn) {
    addBtn.disabled = !p.inStock;
    addBtn.textContent = p.inStock ? 'Add to Cart' : 'Out of Stock';
  }

  renderRelatedProducts(p);
  openOverlay('product-detail-modal');
}

function renderRelatedProducts(currentProduct) {
  const wrap = $('related-products-wrap');
  const grid = $('related-products-grid');
  if (!wrap || !grid) return;

  const related = products
    .filter((p) => p.id !== currentProduct.id && p.inStock)
    .sort((a, b) => (a.category === currentProduct.category ? -1 : 1))
    .slice(0, 4);

  if (!related.length) {
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');
  grid.innerHTML = related
    .map(
      (p) => `
      <div class="related-card" data-rel-id="${escapeHtml(p.id)}">
        <img src="${escapeHtml(p.image || getFallbackImage(p.name))}" alt="${escapeHtml(p.name)}" loading="lazy" />
        <p>${escapeHtml(p.name)}</p>
        <span>${formatLKR(p.price)}</span>
      </div>`
    )
    .join('');

  grid.querySelectorAll('[data-rel-id]').forEach((el) => {
    el.addEventListener('click', () => openProductDetail(el.dataset.relId));
  });
}

// ============================================================
// Shopping Cart & Checkout
// ============================================================
function addToCart(productId, qty = 1) {
  const p = products.find((item) => item.id === productId);
  if (!p || !p.inStock) return;

  const existing = cart.find((c) => c.id === productId);
  const newQty = (existing ? existing.qty : 0) + qty;
  if (p.stockQty !== null && newQty > p.stockQty) {
    showToast(`Only ${p.stockQty} units available in stock.`, 'info');
    return;
  }

  if (existing) {
    existing.qty = newQty;
  } else {
    cart.push({
      id: p.id,
      name: p.name,
      price: Number(p.price) || 0,
      image: p.image || getFallbackImage(p.name),
      qty
    });
  }
  saveCart();
  showToast(`Added "${p.name}" to cart`);
}

function getCartSubtotal() {
  return cart.reduce((sum, item) => sum + item.price * item.qty, 0);
}

function updateCartUI() {
  const totalQty = cart.reduce((sum, item) => sum + item.qty, 0);
  setText('cart-badge', String(totalQty));
  setText('drawer-cart-count', `${totalQty} item${totalQty === 1 ? '' : 's'}`);
  setText('cart-subtotal', formatLKR(getCartSubtotal()));

  const container = $('cart-items-container');
  const footer = $('cart-footer');
  if (!container || !footer) return;

  if (!cart.length) {
    footer.classList.add('hidden');
    container.innerHTML = `
      <div class="empty-box" style="border:none;padding:48px 12px;">
        <div class="empty-emoji">🛒</div>
        <h3>Your cart is empty</h3>
        <p>Add some products to get started.</p>
      </div>`;
    return;
  }

  footer.classList.remove('hidden');
  container.innerHTML = cart
    .map(
      (item, idx) => `
      <div class="cart-row">
        <img src="${escapeHtml(item.image || getFallbackImage(item.name))}" alt="${escapeHtml(item.name)}" />
        <div class="cart-row-info">
          <div class="cart-row-top">
            <h4>${escapeHtml(item.name)}</h4>
            <button type="button" class="cart-remove" data-cart-rem="${idx}">Remove</button>
          </div>
          <p class="muted-xs text-primary" style="font-weight:700;">${formatLKR(item.price)}</p>
          <div class="cart-row-bottom">
            <div class="qty-stepper">
              <button type="button" data-cart-dec="${idx}">-</button>
              <span>${item.qty}</span>
              <button type="button" data-cart-inc="${idx}">+</button>
            </div>
            <strong style="font-size:0.84rem;">${formatLKR(item.price * item.qty)}</strong>
          </div>
        </div>
      </div>`
    )
    .join('');

  container.querySelectorAll('[data-cart-dec]').forEach((b) =>
    b.addEventListener('click', () => changeCartQty(Number(b.dataset.cartDec), -1))
  );
  container.querySelectorAll('[data-cart-inc]').forEach((b) =>
    b.addEventListener('click', () => changeCartQty(Number(b.dataset.cartInc), 1))
  );
  container.querySelectorAll('[data-cart-rem]').forEach((b) =>
    b.addEventListener('click', () => {
      cart.splice(Number(b.dataset.cartRem), 1);
      saveCart();
    })
  );
}

function changeCartQty(idx, delta) {
  const item = cart[idx];
  if (!item) return;
  const p = products.find((prod) => prod.id === item.id);
  const nextQty = item.qty + delta;
  if (delta > 0 && p && p.stockQty !== null && nextQty > p.stockQty) {
    showToast(`Only ${p.stockQty} units available.`, 'info');
    return;
  }
  item.qty = nextQty;
  if (item.qty <= 0) cart.splice(idx, 1);
  saveCart();
}

function openCheckoutModal() {
  if (!cart.length) return;
  closeOverlay('cart-drawer-backdrop');
  const totalQty = cart.reduce((s, i) => s + i.qty, 0);
  setText('checkout-summary-items', `${totalQty} item${totalQty === 1 ? '' : 's'}`);
  setText('checkout-subtotal', formatLKR(getCartSubtotal()));
  if ($('cust-bank-slip-status')) $('cust-bank-slip-status').textContent = '';
  toggleBankDetails();
  openOverlay('checkout-modal');
}

function toggleBankDetails() {
  const checked = document.querySelector('input[name="payment-method"]:checked');
  const box = $('checkout-bank-box');
  if (box) box.classList.toggle('hidden', !checked || checked.value !== 'Bank Transfer');
}

async function uploadImageToStorage(file, folder = 'products') {
  if (!USE_FIREBASE || !fbStorage || !fbApi?.ref) return null;
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const storageRef = fbApi.ref(fbStorage, `${folder}/${safeName}`);
  await fbApi.uploadBytes(storageRef, file);
  return await fbApi.getDownloadURL(storageRef);
}

async function submitOrder(channel) {
  const form = $('checkout-form');
  if (!form || !form.reportValidity() || !cart.length) return;

  const customerName = $('cust-name').value.trim();
  const customerPhone = $('cust-phone').value.trim();
  const customerAddress = $('cust-address').value.trim();
  const customerCity = $('cust-city').value.trim();
  const paymentMethod = document.querySelector('input[name="payment-method"]:checked').value;
  const notes = $('cust-notes').value.trim();

  let paymentSlipUrl = '';
  const slipInput = $('cust-bank-slip');
  if (paymentMethod === 'Bank Transfer' && slipInput?.files?.[0] && USE_FIREBASE && fbStorage) {
    try {
      showToast('Uploading payment slip...', 'info');
      paymentSlipUrl = (await uploadImageToStorage(slipInput.files[0], 'payment-slips')) || '';
    } catch (err) {
      console.warn('Slip upload failed:', err);
    }
  }

  const subtotal = getCartSubtotal();
  const orderRef = 'MG-' + Math.floor(100000 + Math.random() * 900000);

  const orderData = {
    orderRef,
    customerName,
    customerPhone,
    customerAddress,
    customerCity,
    paymentMethod,
    paymentSlipUrl,
    notes,
    items: cart.map((i) => ({ id: i.id, name: i.name, price: i.price, qty: i.qty })),
    subtotal,
    deliveryFee: 0,
    status: 'Pending',
    channel,
    createdAt: USE_FIREBASE && fbApi ? fbApi.serverTimestamp() : Date.now()
  };

  const itemsText = orderData.items.map((i) => `• ${i.name} x ${i.qty} = ${formatLKR(i.price * i.qty)}`).join('\n');
  const waMessage = `*NEW ORDER - MIROMI GROUP*\nOrder ID: ${orderRef}\n\n*Items:*\n${itemsText}\n\n*Subtotal:* ${formatLKR(subtotal)}\n*Delivery Fee:* To be confirmed based on location\n*Payment:* ${paymentMethod}${paymentSlipUrl ? '\n*Payment Slip:* Uploaded on website' : ''}\n\n*Customer Details:*\nName: ${customerName}\nPhone: ${customerPhone}\nAddress: ${customerAddress}, ${customerCity}${notes ? `\nNotes: ${notes}` : ''}`;

  try {
    if (USE_FIREBASE && fbDb) {
      await fbApi.addDoc(fbApi.collection(fbDb, 'orders'), orderData);
    } else {
      // Auto-deduct local stock quantities
      orderData.items.forEach((item) => {
        const p = products.find((prod) => prod.id === item.id);
        if (p && p.stockQty !== null) {
          p.stockQty = Math.max(0, p.stockQty - item.qty);
          p.inStock = p.stockQty > 0;
        }
      });
      localStorage.setItem(LS_PRODUCTS, JSON.stringify(products));
      orders.unshift({ id: 'ord_' + Date.now(), ...orderData, createdAtMs: Date.now() });
      localStorage.setItem(LS_ORDERS, JSON.stringify(orders));
      renderStorefront();
      renderAdminProducts();
      renderAdminOrders();
      updateAdminStats();
    }

    cart = [];
    saveCart();
    form.reset();
    closeOverlay('checkout-modal');

    if (channel === 'WhatsApp') {
      window.open(`https://wa.me/${formatWhatsAppPhone(storeSettings.whatsappNumber)}?text=${encodeURIComponent(waMessage)}`, '_blank');
      showToast('Order saved & opening WhatsApp!');
    } else {
      lastConfirmedOrderMessage = waMessage;
      setText('confirm-order-id', orderRef);
      openOverlay('order-confirm-modal');
    }
  } catch (err) {
    console.error('Order submit error:', err);
    showToast('Could not save order. Please try WhatsApp.', 'error');
  }
}

// ============================================================
// Admin Panel
// ============================================================
function openAdminLogin() {
  if (USE_FIREBASE && USE_FIREBASE_EMAIL_AUTH && currentAdminUser) {
    enterAdminDashboard();
    return;
  }

  const badge = $('admin-mode-badge');
  const pinForm = $('admin-pin-form');
  const fbForm = $('admin-fb-form');

  if (USE_FIREBASE && USE_FIREBASE_EMAIL_AUTH) {
    badge.textContent = 'Secure Admin Login (Email & Password)';
    badge.className = 'mode-tag live';
    fbForm.classList.remove('hidden');
    pinForm.classList.add('hidden');
  } else {
    badge.textContent = USE_FIREBASE ? 'Live Firebase Mode (Admin PIN)' : 'Local Demo Mode (Admin PIN)';
    badge.className = USE_FIREBASE ? 'mode-tag live' : 'mode-tag demo';
    pinForm.classList.remove('hidden');
    fbForm.classList.add('hidden');
    if ($('admin-pin-input')) $('admin-pin-input').value = '';
  }

  openOverlay('admin-pin-modal');
}

function enterAdminDashboard() {
  closeOverlay('admin-pin-modal');
  $('storefront-view').classList.add('hidden');
  $('admin-view').classList.remove('hidden');

  const statusText = USE_FIREBASE
    ? currentAdminUser?.email
      ? `Signed in as ${currentAdminUser.email}`
      : 'Connected to Firebase Cloud'
    : 'Local Demo Mode';
  setText('admin-connection-status', statusText);

  const logoutBtn = $('admin-logout-btn');
  if (logoutBtn) logoutBtn.classList.toggle('hidden', !(USE_FIREBASE && USE_FIREBASE_EMAIL_AUTH && currentAdminUser));

  switchAdminTab('dashboard');
  renderAdminProducts();
  renderAdminOrders();
  updateAdminStats();
}

function switchAdminTab(tabName) {
  document.querySelectorAll('.admin-tab-content').forEach((s) => s.classList.add('hidden'));
  const target = $(`admin-tab-${tabName}`);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.admin-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.adminTab === tabName);
  });
}

function updateAdminStats() {
  setText('stat-total-products', String(products.length));
  setText('stat-total-orders', String(orders.length));

  const pending = orders.filter((o) => o.status === 'Pending').length;
  setText('stat-pending-orders', String(pending));

  const badge = $('admin-pending-badge');
  if (badge) {
    badge.textContent = String(pending);
    badge.classList.toggle('hidden', pending === 0);
  }

  const totalVal = orders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + (Number(o.subtotal) || 0) + (Number(o.deliveryFee) || 0), 0);
  setText('stat-total-value', formatLKR(totalVal));
}

function renderAdminProducts() {
  const container = $('admin-products-list');
  if (!container) return;

  if (!products.length) {
    container.innerHTML = `<div class="admin-card text-center muted">No products yet. Click "+ Add New Product" to create one.</div>`;
    return;
  }

  container.innerHTML = products
    .map((p) => {
      const imgSrc = p.image || getFallbackImage(p.name);
      const lowStock = p.stockQty !== null && p.stockQty > 0 && p.stockQty <= 3;
      const qtyLabel = p.stockQty !== null ? ` (${p.stockQty} qty)` : '';
      return `
      <div class="admin-prod-card">
        <div class="admin-prod-top">
          <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(p.name)}" />
          <div style="min-width:0;flex:1;">
            <span class="cat-tag">${escapeHtml(p.category || 'Other')}</span>
            ${lowStock ? `<span class="low-stock-badge">Low Stock</span>` : ''}
            <h4 style="font-size:0.92rem;margin-top:4px;">${escapeHtml(p.name)}</h4>
            <strong style="font-size:0.98rem;display:block;margin-top:4px;">${formatLKR(p.price)}</strong>
          </div>
        </div>
        <div class="admin-prod-foot">
          <button type="button" class="btn btn-xs ${p.inStock ? 'btn-light' : 'btn-outline'}" data-toggle-stock="${escapeHtml(p.id)}" data-next-stock="${!p.inStock}">
            ${p.inStock ? `● In Stock${qtyLabel}` : `○ Out of Stock${qtyLabel}`}
          </button>
          <div class="btn-row">
            <button type="button" class="btn btn-outline btn-xs" data-edit-prod="${escapeHtml(p.id)}">Edit</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-prod="${escapeHtml(p.id)}">Delete</button>
          </div>
        </div>
      </div>`;
    })
    .join('');

  container.querySelectorAll('[data-toggle-stock]').forEach((b) =>
    b.addEventListener('click', () => toggleProductStock(b.dataset.toggleStock, b.dataset.nextStock === 'true'))
  );
  container.querySelectorAll('[data-edit-prod]').forEach((b) =>
    b.addEventListener('click', () => openProductFormModal(b.dataset.editProd))
  );
  container.querySelectorAll('[data-del-prod]').forEach((b) =>
    b.addEventListener('click', () => confirmDeleteProduct(b.dataset.delProd))
  );
}

function openProductFormModal(productId = null) {
  $('product-form').reset();
  $('prod-image-preview-wrap').classList.add('hidden');

  if (productId) {
    const p = products.find((item) => item.id === productId);
    if (!p) return;
    setText('product-form-title', 'Edit Product');
    $('prod-id').value = p.id;
    $('prod-name').value = p.name;
    $('prod-price').value = p.price;
    if ($('prod-stock-qty')) $('prod-stock-qty').value = p.stockQty !== null ? p.stockQty : '';
    $('prod-category').value = p.category || 'Other';
    $('prod-stock').value = p.inStock ? 'true' : 'false';
    $('prod-desc').value = p.description || '';
    $('prod-image-url').value = p.image || '';
    if (p.image) previewProductImage(p.image);
  } else {
    setText('product-form-title', 'Add New Product');
    $('prod-id').value = '';
  }

  openOverlay('product-form-modal');
}

function previewProductImage(url) {
  const wrap = $('prod-image-preview-wrap');
  const img = $('prod-image-preview');
  if (url && url.trim()) {
    img.src = url.trim();
    wrap.classList.remove('hidden');
  } else {
    wrap.classList.add('hidden');
  }
}

async function handleImageUpload(file) {
  if (!file) return;
  if (USE_FIREBASE && fbStorage && currentAdminUser) {
    try {
      showToast('Uploading image to cloud...', 'info');
      const url = await uploadImageToStorage(file, 'products');
      if (url) {
        $('prod-image-url').value = url;
        previewProductImage(url);
        showToast('Photo uploaded to Firebase Storage!');
        return;
      }
    } catch (err) {
      console.warn('Storage upload fallback to local compress:', err);
    }
  }
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxDim = 600;
      let w = img.width;
      let h = img.height;
      if (w > h && w > maxDim) {
        h = Math.round((h * maxDim) / w);
        w = maxDim;
      } else if (h > maxDim) {
        w = Math.round((w * maxDim) / h);
        h = maxDim;
      }
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      $('prod-image-url').value = dataUrl;
      previewProductImage(dataUrl);
      showToast('Photo compressed & ready');
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

async function saveProductForm(e) {
  e.preventDefault();
  const id = $('prod-id').value;
  const rawQty = $('prod-stock-qty')?.value;
  const stockQty = rawQty !== undefined && rawQty !== '' ? Math.max(0, Number(rawQty) || 0) : null;

  const payload = {
    name: $('prod-name').value.trim(),
    price: Number($('prod-price').value) || 0,
    category: $('prod-category').value.trim() || 'Other',
    stockQty,
    inStock: stockQty !== null ? stockQty > 0 && $('prod-stock').value === 'true' : $('prod-stock').value === 'true',
    description: $('prod-desc').value.trim(),
    image: $('prod-image-url').value.trim(),
    updatedAt: USE_FIREBASE && fbApi ? fbApi.serverTimestamp() : Date.now()
  };

  try {
    if (USE_FIREBASE && fbDb) {
      if (id) {
        await fbApi.updateDoc(fbApi.doc(fbDb, 'products', id), payload);
        showToast('Product updated!');
      } else {
        await fbApi.addDoc(fbApi.collection(fbDb, 'products'), {
          ...payload,
          createdAt: fbApi.serverTimestamp()
        });
        showToast('New product added!');
      }
    } else {
      if (id) {
        const idx = products.findIndex((p) => p.id === id);
        if (idx > -1) products[idx] = normalizeProduct(id, { ...products[idx], ...payload });
      } else {
        products.unshift(normalizeProduct('prod_' + Date.now(), { ...payload, createdAt: Date.now() }));
      }
      localStorage.setItem(LS_PRODUCTS, JSON.stringify(products));
      renderStorefront();
      renderAdminProducts();
      updateAdminStats();
      showToast(id ? 'Product updated!' : 'New product added!');
    }
    closeOverlay('product-form-modal');
  } catch (err) {
    console.error('Save product error:', err);
    showToast('Failed to save product. Make sure you are signed in.', 'error');
  }
}

async function toggleProductStock(id, newStock) {
  try {
    if (USE_FIREBASE && fbDb) {
      await fbApi.updateDoc(fbApi.doc(fbDb, 'products', id), {
        inStock: newStock,
        updatedAt: fbApi.serverTimestamp()
      });
    } else {
      const p = products.find((item) => item.id === id);
      if (p) p.inStock = newStock;
      localStorage.setItem(LS_PRODUCTS, JSON.stringify(products));
      renderStorefront();
      renderAdminProducts();
    }
    showToast(`Marked as ${newStock ? 'In Stock' : 'Out of Stock'}`);
  } catch (err) {
    console.error(err);
    showToast('Error updating stock.', 'error');
  }
}

function confirmDeleteProduct(id) {
  const p = products.find((item) => item.id === id);
  if (!p) return;
  setText('confirm-dialog-title', 'Delete Product');
  setText('confirm-dialog-message', `Are you sure you want to permanently delete "${p.name}"?`);

  const okBtn = $('confirm-dialog-ok');
  okBtn.onclick = async () => {
    closeOverlay('confirm-dialog-modal');
    try {
      if (USE_FIREBASE && fbDb) {
        await fbApi.deleteDoc(fbApi.doc(fbDb, 'products', id));
      } else {
        products = products.filter((item) => item.id !== id);
        localStorage.setItem(LS_PRODUCTS, JSON.stringify(products));
        renderStorefront();
        renderAdminProducts();
        updateAdminStats();
      }
      showToast('Product deleted');
    } catch (err) {
      console.error(err);
      showToast('Failed to delete product.', 'error');
    }
  };
  openOverlay('confirm-dialog-modal');
}

function getFilteredAdminOrders() {
  const q = adminOrderSearch.trim().toLowerCase();
  return orders.filter((o) => {
    const matchStatus = adminOrderStatusFilter === 'All' || o.status === adminOrderStatusFilter;
    const matchQ =
      !q ||
      String(o.orderRef || '').toLowerCase().includes(q) ||
      String(o.customerName || '').toLowerCase().includes(q) ||
      String(o.customerPhone || '').toLowerCase().includes(q) ||
      String(o.customerCity || '').toLowerCase().includes(q);
    return matchStatus && matchQ;
  });
}

function renderAdminOrders() {
  const container = $('admin-orders-list');
  if (!container) return;

  const filteredOrders = getFilteredAdminOrders();

  if (!filteredOrders.length) {
    container.innerHTML = `<div class="admin-card text-center muted">${orders.length ? 'No orders match your search/filter.' : 'No customer orders yet.'}</div>`;
    return;
  }

  container.innerHTML = filteredOrders
    .map((o) => {
      const dateStr = o.createdAtMs ? new Date(o.createdAtMs).toLocaleString('en-LK', { dateStyle: 'medium', timeStyle: 'short' }) : '';
      const fee = Number(o.deliveryFee) || 0;
      const total = (Number(o.subtotal) || 0) + fee;
      const itemsHtml = (o.items || [])
        .map(
          (i) =>
            `<div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #e2e8f0;font-size:0.8rem;">
              <span>${escapeHtml(i.name)} <strong>x ${i.qty}</strong></span>
              <strong>${formatLKR(i.price * i.qty)}</strong>
            </div>`
        )
        .join('');

      return `
      <div class="order-card">
        <div class="order-card-head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="font-family:monospace;">${escapeHtml(o.orderRef || o.id.slice(0, 8))}</strong>
            <span class="count-chip">${escapeHtml(o.status || 'Pending')}</span>
            <span class="muted-xs">${escapeHtml(o.channel || 'Website')}</span>
          </div>
          <span class="muted-xs">${dateStr}</span>
        </div>

        <div class="order-grid">
          <div>
            <strong>${escapeHtml(o.customerName)}</strong>
            <p><strong>Phone:</strong> ${escapeHtml(o.customerPhone)}</p>
            <p><strong>Address:</strong> ${escapeHtml(o.customerAddress)}, ${escapeHtml(o.customerCity)}</p>
            <p><strong>Payment:</strong> ${escapeHtml(o.paymentMethod)}</p>
            ${o.paymentSlipUrl ? `<a class="slip-link" href="${escapeHtml(o.paymentSlipUrl)}" target="_blank" rel="noopener">📎 View Payment Slip</a>` : ''}
            ${o.notes ? `<p><strong>Notes:</strong> ${escapeHtml(o.notes)}</p>` : ''}
          </div>
          <div class="order-items-panel">
            ${itemsHtml}
            <div style="margin-top:8px;font-size:0.82rem;">
              <div style="display:flex;justify-content:space-between;"><span>Subtotal:</span><span>${formatLKR(o.subtotal)}</span></div>
              <div style="display:flex;justify-content:space-between;"><span>Delivery Fee:</span><span>${fee > 0 ? formatLKR(fee) : 'Not set'}</span></div>
              <div style="display:flex;justify-content:space-between;font-weight:800;color:#0369a1;margin-top:4px;"><span>Grand Total:</span><span>${formatLKR(total)}</span></div>
            </div>
          </div>
        </div>

        <div class="order-controls">
          <div class="order-controls-left">
            <select data-order-status="${escapeHtml(o.id)}">
              ${['Pending', 'Confirmed', 'Dispatched', 'Delivered', 'Cancelled']
                .map((st) => `<option value="${st}" ${o.status === st ? 'selected' : ''}>Status: ${st}</option>`)
                .join('')}
            </select>
            <input type="number" id="del-fee-${escapeHtml(o.id)}" value="${fee || ''}" placeholder="Delivery Rs." min="0" />
            <button type="button" class="btn btn-dark btn-xs" data-save-fee="${escapeHtml(o.id)}">Save Fee</button>
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-outline btn-xs" data-print-order="${escapeHtml(o.id)}">🖨 Print</button>
            <button type="button" class="btn btn-emerald btn-xs" data-wa-cust="${escapeHtml(o.id)}">💬 WhatsApp Customer</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-order="${escapeHtml(o.id)}">Delete</button>
          </div>
        </div>
      </div>`;
    })
    .join('');

  container.querySelectorAll('[data-order-status]').forEach((sel) =>
    sel.addEventListener('change', () => updateOrderField(sel.dataset.orderStatus, { status: sel.value }, `Status updated to ${sel.value}`))
  );
  container.querySelectorAll('[data-save-fee]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const id = btn.dataset.saveFee;
      const fee = Number($(`del-fee-${id}`)?.value) || 0;
      updateOrderField(id, { deliveryFee: fee }, 'Delivery fee saved!');
    })
  );
  container.querySelectorAll('[data-print-order]').forEach((btn) =>
    btn.addEventListener('click', () => printOrderInvoice(btn.dataset.printOrder))
  );
  container.querySelectorAll('[data-wa-cust]').forEach((btn) =>
    btn.addEventListener('click', () => whatsappCustomer(btn.dataset.waCust))
  );
  container.querySelectorAll('[data-del-order]').forEach((btn) =>
    btn.addEventListener('click', () => confirmDeleteOrder(btn.dataset.delOrder))
  );
}

function confirmDeleteOrder(orderId) {
  const o = orders.find((item) => item.id === orderId);
  if (!o) return;
  const label = o.orderRef || o.id.slice(0, 8);
  setText('confirm-dialog-title', 'Delete Order');
  setText('confirm-dialog-message', `Are you sure you want to permanently delete Order ${label} (${o.customerName || 'Customer'})?`);

  const okBtn = $('confirm-dialog-ok');
  okBtn.onclick = async () => {
    closeOverlay('confirm-dialog-modal');
    try {
      if (USE_FIREBASE && fbDb) {
        await fbApi.deleteDoc(fbApi.doc(fbDb, 'orders', orderId));
      } else {
        orders = orders.filter((item) => item.id !== orderId);
        localStorage.setItem(LS_ORDERS, JSON.stringify(orders));
        renderAdminOrders();
        updateAdminStats();
      }
      showToast(`Order ${label} deleted`);
    } catch (err) {
      console.error('Delete order error:', err);
      showToast('Failed to delete order.', 'error');
    }
  };
  openOverlay('confirm-dialog-modal');
}

async function updateOrderField(orderId, patch, toastMsg) {
  try {
    if (USE_FIREBASE && fbDb) {
      await fbApi.updateDoc(fbApi.doc(fbDb, 'orders', orderId), patch);
    } else {
      const o = orders.find((item) => item.id === orderId);
      if (o) Object.assign(o, patch);
      localStorage.setItem(LS_ORDERS, JSON.stringify(orders));
      renderAdminOrders();
      updateAdminStats();
    }
    showToast(toastMsg);
  } catch (err) {
    console.error(err);
    showToast('Failed to update order.', 'error');
  }
}

function whatsappCustomer(orderId) {
  const o = orders.find((item) => item.id === orderId);
  if (!o) return;
  const phone = formatWhatsAppPhone(o.customerPhone);
  const fee = Number(o.deliveryFee) || 0;
  const total = (Number(o.subtotal) || 0) + fee;
  const msg = `Hello ${o.customerName},\n\nUpdate on your *Miromi Group* Order (${o.orderRef}):\n• Status: *${o.status}*\n• Subtotal: ${formatLKR(o.subtotal)}\n• Delivery Fee: ${fee > 0 ? formatLKR(fee) : 'To be confirmed'}\n• *Total Amount: ${formatLKR(total)}*\n\nThank you for shopping with Miromi Group!`;
  window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank');
}

// ============================================================
// Phase 1 Features: Print Invoice, CSV Export & Order Tracking
// ============================================================
function printOrderInvoice(orderId) {
  const o = orders.find((item) => item.id === orderId);
  if (!o) return;
  const fee = Number(o.deliveryFee) || 0;
  const total = (Number(o.subtotal) || 0) + fee;
  const rows = (o.items || [])
    .map(
      (i) =>
        `<tr><td>${escapeHtml(i.name)}</td><td style="text-align:center;">${i.qty}</td><td style="text-align:right;">${formatLKR(i.price)}</td><td style="text-align:right;">${formatLKR(i.price * i.qty)}</td></tr>`
    )
    .join('');

  const win = window.open('', '_blank', 'width=760,height=650');
  if (!win) {
    showToast('Popup blocked. Please allow popups to print.', 'error');
    return;
  }
  win.document.write(`<!DOCTYPE html><html><head><title>Invoice ${escapeHtml(o.orderRef)}</title>
    <style>
      body{font-family:Arial,sans-serif;padding:28px;color:#0f172a;}
      h1{margin:0;color:#0284c7;} .meta{margin:16px 0;font-size:14px;line-height:1.6;}
      table{width:100%;border-collapse:collapse;margin-top:16px;font-size:14px;}
      th,td{border:1px solid #cbd5e1;padding:8px;} th{background:#f1f5f9;text-align:left;}
      .totals{margin-top:16px;text-align:right;font-size:14px;line-height:1.8;}
      .grand{font-size:17px;font-weight:bold;color:#0369a1;}
      @media print{button{display:none;}}
    </style></head><body>
    <h1>Miromi Group</h1>
    <p style="margin:4px 0 0;font-size:13px;color:#475569;">Pure Water Solutions &amp; Essentials • Nikaweratiya, Sri Lanka • ${escapeHtml(storeSettings.whatsappNumber)}</p>
    <hr style="margin:14px 0;border:none;border-top:1px solid #cbd5e1;">
    <div class="meta">
      <strong>Order ID:</strong> ${escapeHtml(o.orderRef)}<br>
      <strong>Customer:</strong> ${escapeHtml(o.customerName)} (${escapeHtml(o.customerPhone)})<br>
      <strong>Address:</strong> ${escapeHtml(o.customerAddress)}, ${escapeHtml(o.customerCity)}<br>
      <strong>Payment:</strong> ${escapeHtml(o.paymentMethod)} | <strong>Status:</strong> ${escapeHtml(o.status)}
    </div>
    <table><thead><tr><th>Item</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Unit Price</th><th style="text-align:right;">Total</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="totals">
      Subtotal: ${formatLKR(o.subtotal)}<br>
      Delivery Fee: ${fee > 0 ? formatLKR(fee) : 'To be confirmed'}<br>
      <span class="grand">Grand Total: ${formatLKR(total)}</span>
    </div>
    <button onclick="window.print()" style="margin-top:20px;padding:8px 18px;cursor:pointer;">Print Invoice</button>
    </body></html>`);
  win.document.close();
}

function exportOrdersCSV() {
  const list = getFilteredAdminOrders();
  if (!list.length) {
    showToast('No orders to export.', 'info');
    return;
  }
  const headers = ['Order ID', 'Date', 'Customer Name', 'Phone', 'City', 'Address', 'Payment Method', 'Status', 'Subtotal (LKR)', 'Delivery Fee (LKR)', 'Grand Total (LKR)'];
  const csvRows = [headers.join(',')];
  list.forEach((o) => {
    const dateStr = o.createdAtMs ? new Date(o.createdAtMs).toLocaleDateString('en-LK') : '';
    const fee = Number(o.deliveryFee) || 0;
    const total = (Number(o.subtotal) || 0) + fee;
    const cols = [o.orderRef, dateStr, o.customerName, o.customerPhone, o.customerCity, o.customerAddress, o.paymentMethod, o.status, o.subtotal, fee, total];
    csvRows.push(cols.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','));
  });
  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `miromi-orders-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  showToast('Orders exported to CSV!');
}

async function handleTrackOrder(e) {
  e.preventDefault();
  const orderId = $('track-order-id').value.trim().toUpperCase();
  const phoneDigits = $('track-order-phone').value.replace(/[^0-9]/g, '').slice(-9);
  const resBox = $('track-order-result');
  resBox.classList.remove('hidden');
  resBox.innerHTML = '<p class="muted-sm">Searching...</p>';

  let match = null;
  if (USE_FIREBASE && fbDb) {
    try {
      const q = fbApi.query(fbApi.collection(fbDb, 'orders'), fbApi.where('orderRef', '==', orderId));
      const snap = await fbApi.getDocs(q);
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const storedDigits = String(d.customerPhone || '').replace(/[^0-9]/g, '').slice(-9);
        if (storedDigits && storedDigits === phoneDigits) match = d;
      });
    } catch (err) {
      console.warn('Track order error:', err);
    }
  } else {
    match = orders.find((o) => {
      const storedDigits = String(o.customerPhone || '').replace(/[^0-9]/g, '').slice(-9);
      return String(o.orderRef || '').toUpperCase() === orderId && storedDigits === phoneDigits;
    });
  }

  if (!match) {
    resBox.innerHTML = '<p style="color:#be123c;font-weight:600;">No matching order found. Please check your Order ID and phone number.</p>';
    return;
  }

  const fee = Number(match.deliveryFee) || 0;
  const total = (Number(match.subtotal) || 0) + fee;
  resBox.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
      <strong style="font-family:monospace;">${escapeHtml(match.orderRef)}</strong>
      <span class="track-status-pill">${escapeHtml(match.status || 'Pending')}</span>
    </div>
    <p><strong>Customer:</strong> ${escapeHtml(match.customerName)}</p>
    <p><strong>Delivery Fee:</strong> ${fee > 0 ? formatLKR(fee) : 'To be confirmed'}</p>
    <p><strong>Total Amount:</strong> <strong class="text-primary">${formatLKR(total)}</strong></p>
  `;
}

async function saveStoreSettings(e) {
  e.preventDefault();
  const updated = {
    whatsappNumber: $('set-whatsapp').value.trim().replace(/[^0-9]/g, ''),
    adminPin: $('set-pin').value.trim() || '1234',
    deliveryNote: $('set-delivery-note').value.trim(),
    bankName: $('set-bank-name').value.trim(),
    bankAccName: $('set-bank-accname').value.trim(),
    bankAccNo: $('set-bank-accno').value.trim(),
    bankBranch: $('set-bank-branch').value.trim()
  };

  try {
    if (USE_FIREBASE && fbDb) {
      await fbApi.setDoc(fbApi.doc(fbDb, 'settings', 'store'), updated, { merge: true });
    } else {
      storeSettings = { ...storeSettings, ...updated };
      localStorage.setItem(LS_SETTINGS, JSON.stringify(storeSettings));
      applySettingsToUI();
    }
    showToast('Store settings saved!');
  } catch (err) {
    console.error(err);
    showToast('Failed to save settings.', 'error');
  }
}

// ============================================================
// Event Listeners
// ============================================================
function bindEvents() {
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeOverlay(btn.dataset.closeModal));
  });

  // Close modals/drawers on ESC key or clicking outside backdrop
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-overlay:not(.hidden), .drawer-overlay:not(.hidden)').forEach((el) => {
        el.classList.add('hidden');
      });
    }
  });
  document.querySelectorAll('.modal-overlay, .drawer-overlay').forEach((overlay) => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.classList.add('hidden');
    });
  });

  const onSearch = (e) => {
    searchQuery = e.target.value;
    if ($('search-input-desktop')) $('search-input-desktop').value = searchQuery;
    if ($('search-input-mobile')) $('search-input-mobile').value = searchQuery;
    renderProductGrid();
  };
  $('search-input-desktop')?.addEventListener('input', onSearch);
  $('search-input-mobile')?.addEventListener('input', onSearch);

  // Sort & In-Stock filter
  $('sort-products')?.addEventListener('change', (e) => {
    sortBy = e.target.value;
    renderProductGrid();
  });
  $('filter-instock-only')?.addEventListener('change', (e) => {
    inStockOnly = e.target.checked;
    renderProductGrid();
  });

  const resetFilters = () => {
    activeCategory = 'All';
    searchQuery = '';
    sortBy = 'newest';
    inStockOnly = false;
    if ($('search-input-desktop')) $('search-input-desktop').value = '';
    if ($('search-input-mobile')) $('search-input-mobile').value = '';
    if ($('sort-products')) $('sort-products').value = 'newest';
    if ($('filter-instock-only')) $('filter-instock-only').checked = false;
    renderStorefront();
  };
  $('brand-reset-btn')?.addEventListener('click', resetFilters);
  $('empty-reset-btn')?.addEventListener('click', resetFilters);

  const openWaInquiry = () => {
    const msg = 'Hello Miromi Group! I would like to inquire about your products.';
    window.open(`https://wa.me/${formatWhatsAppPhone(storeSettings.whatsappNumber)}?text=${encodeURIComponent(msg)}`, '_blank');
  };
  $('hero-whatsapp-btn')?.addEventListener('click', openWaInquiry);
  $('floating-wa-btn')?.addEventListener('click', openWaInquiry);

  // Contact Us Direct WhatsApp & Form
  $('contact-direct-wa-btn')?.addEventListener('click', () => {
    const msg = 'Hello Miromi Group! I would like to get more information.';
    window.open(`https://wa.me/${formatWhatsAppPhone(storeSettings.whatsappNumber)}?text=${encodeURIComponent(msg)}`, '_blank');
  });

  $('contact-inquiry-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('inq-name').value.trim();
    const phone = $('inq-phone').value.trim();
    const subject = $('inq-subject').value;
    const message = $('inq-message').value.trim();

    const waText = `*NEW INQUIRY - MIROMI GROUP*\n\n*Name:* ${name}\n*Phone:* ${phone}\n*Subject:* ${subject}\n*Message:* ${message}`;
    window.open(`https://wa.me/${formatWhatsAppPhone(storeSettings.whatsappNumber)}?text=${encodeURIComponent(waText)}`, '_blank');
    e.target.reset();
    showToast('Opening WhatsApp with your message!');
  });

  // Order Tracking
  const openTrack = () => openOverlay('track-order-modal');
  $('open-track-order-btn')?.addEventListener('click', openTrack);
  $('open-track-order-mobile-btn')?.addEventListener('click', openTrack);
  $('track-order-form')?.addEventListener('submit', handleTrackOrder);

  $('detail-qty-minus')?.addEventListener('click', () => {
    detailQty = Math.max(1, detailQty - 1);
    setText('detail-qty', String(detailQty));
  });
  $('detail-qty-plus')?.addEventListener('click', () => {
    detailQty += 1;
    setText('detail-qty', String(detailQty));
  });
  $('detail-add-cart-btn')?.addEventListener('click', () => {
    if (!selectedDetailProduct) return;
    addToCart(selectedDetailProduct.id, detailQty);
    closeOverlay('product-detail-modal');
  });
  $('detail-whatsapp-btn')?.addEventListener('click', () => {
    if (!selectedDetailProduct) return;
    const p = selectedDetailProduct;
    const msg = `Hello Miromi Group! I would like to order:\n\n• ${p.name} x ${detailQty} (${formatLKR(p.price * detailQty)})\n\nPlease confirm availability and delivery fee.`;
    window.open(`https://wa.me/${formatWhatsAppPhone(storeSettings.whatsappNumber)}?text=${encodeURIComponent(msg)}`, '_blank');
  });

  $('open-cart-btn')?.addEventListener('click', () => {
    updateCartUI();
    openOverlay('cart-drawer-backdrop');
  });
  $('proceed-checkout-btn')?.addEventListener('click', openCheckoutModal);
  document.querySelectorAll('input[name="payment-method"]').forEach((r) => {
    r.addEventListener('change', toggleBankDetails);
  });
  $('cust-bank-slip')?.addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    setText('cust-bank-slip-status', f ? `Selected: ${f.name}` : '');
  });
  $('btn-place-website-order')?.addEventListener('click', () => submitOrder('Website'));
  $('btn-place-whatsapp-order')?.addEventListener('click', () => submitOrder('WhatsApp'));
  $('confirm-send-wa-btn')?.addEventListener('click', () => {
    window.open(`https://wa.me/${formatWhatsAppPhone(storeSettings.whatsappNumber)}?text=${encodeURIComponent(lastConfirmedOrderMessage)}`, '_blank');
  });

  // Admin Login & Logout
  $('open-admin-btn')?.addEventListener('click', openAdminLogin);

  $('admin-pin-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const entered = $('admin-pin-input').value.trim();
    if (entered === String(storeSettings.adminPin || '1234')) {
      enterAdminDashboard();
    } else {
      showToast('Incorrect PIN. Please try again.', 'error');
    }
  });

  $('admin-fb-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('admin-fb-email').value.trim();
    const password = $('admin-fb-password').value;
    try {
      const cred = await fbApi.signInWithEmailAndPassword(fbAuth, email, password);
      currentAdminUser = cred.user;
      $('admin-fb-password').value = '';
      subscribeToOrders();
      enterAdminDashboard();
      showToast('Signed in successfully!');
    } catch (err) {
      console.error('Auth error:', err);
      showToast('Invalid email or password.', 'error');
    }
  });

  $('exit-admin-btn')?.addEventListener('click', () => {
    $('admin-view').classList.add('hidden');
    $('storefront-view').classList.remove('hidden');
  });

  $('admin-logout-btn')?.addEventListener('click', async () => {
    try {
      if (USE_FIREBASE && fbAuth) {
        await fbApi.signOut(fbAuth);
      }
      currentAdminUser = null;
      unsubscribeFromOrders();
      $('admin-view').classList.add('hidden');
      $('storefront-view').classList.remove('hidden');
      showToast('Logged out successfully', 'info');
    } catch (err) {
      console.error('Logout error:', err);
    }
  });

  document.querySelectorAll('.admin-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchAdminTab(btn.dataset.adminTab));
  });

  // Admin Orders Search, Filter & CSV Export
  $('admin-order-search')?.addEventListener('input', (e) => {
    adminOrderSearch = e.target.value;
    renderAdminOrders();
  });
  $('admin-order-status-filter')?.addEventListener('change', (e) => {
    adminOrderStatusFilter = e.target.value;
    renderAdminOrders();
  });
  $('export-orders-csv-btn')?.addEventListener('click', exportOrdersCSV);

  $('quick-add-product-btn')?.addEventListener('click', () => openProductFormModal());
  $('add-product-btn')?.addEventListener('click', () => openProductFormModal());
  $('quick-manage-orders-btn')?.addEventListener('click', () => switchAdminTab('orders'));
  $('prod-image-url')?.addEventListener('input', (e) => previewProductImage(e.target.value));
  $('prod-image-file')?.addEventListener('change', (e) => handleImageUpload(e.target.files[0]));
  $('product-form')?.addEventListener('submit', saveProductForm);
  $('admin-settings-form')?.addEventListener('submit', saveStoreSettings);
}
// ============================================================
// Dynamic SEO: Inject Google Product Schema (JSON-LD)
// ============================================================
function injectProductSchema(productList) {
  if (!productList || !productList.length) return;

  const existing = document.getElementById('dynamic-product-schema');
  if (existing) existing.remove();

  const itemListElement = productList.map((p, index) => ({
    "@type": "ListItem",
    "position": index + 1,
    "item": {
      "@type": "Product",
      "name": p.name,
      "image": p.image || "https://miromigroup.com/og-banner.jpg",
      "description": p.description || `${p.name} available at Miromi Group Sri Lanka.`,
      "category": p.category || "Water Filters",
      "offers": {
        "@type": "Offer",
        "url": "https://miromigroup.com/#products-section",
        "priceCurrency": "LKR",
        "price": Number(p.price) || 0,
        "availability": p.inStock
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
        "seller": {
          "@type": "Organization",
          "name": "Miromi Group"
        }
      }
    }
  }));

  const schemaData = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "name": "Water Filters, RO Purifiers & Accessories Sri Lanka",
    "itemListElement": itemListElement
  };

  const script = document.createElement('script');
  script.id = 'dynamic-product-schema';
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify(schemaData);
  document.head.appendChild(script);
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
