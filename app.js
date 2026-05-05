// File: app.js
// إعدادات بطاقة الولاء تُحمَّل من Firestore (settings/loyalty)

console.log("App loaded");

// التأكد من تهيئة Firebase بشكل آمن
let db = null;
try {
  if (!window.firebaseConfig) {
    console.error("Firebase config missing");
  } else if (!firebase.apps.length) {
    firebase.initializeApp(window.firebaseConfig);
  }
  db = firebase.firestore();
} catch (e) {
  console.error("App crash:", e);
}

const cafeId = typeof getResolvedCafeId === "function" ? getResolvedCafeId() : "default";

function withCafeTenant(payload) {
  return Object.assign({}, payload, { cafeId });
}

function settingsScopedRef(scope) {
  return db.collection("settings").doc(`${cafeId}_${scope}`);
}

async function findUserDocByPhone(phone) {
  let snap = await db.collection("users").where("cafeId", "==", cafeId).where("phone", "==", phone).limit(1).get();
  if (!snap.empty) return snap.docs[0];
  if (typeof DEFAULT_CAFE_ID !== "undefined" && cafeId === DEFAULT_CAFE_ID) {
    const snap2 = await db.collection("users").where("phone", "==", phone).limit(15).get();
    const m = snap2.docs.find(d => {
      const u = d.data();
      return !u.cafeId || u.cafeId === DEFAULT_CAFE_ID;
    });
    return m || null;
  }
  return null;
}

function userBelongsToActiveCafe(userData) {
  if (!userData) return false;
  if (!userData.cafeId) return typeof DEFAULT_CAFE_ID !== "undefined" && cafeId === DEFAULT_CAFE_ID;
  return userData.cafeId === cafeId;
}

let currentUser = null;
let currentUserId = null;
let menuCategories = [];
let menuProducts = [];
let menuDataInitialized = false;
let menuRenderQueued = false;
let categoriesReady = false;
let productsReady = false;
let menuCategoriesHydrated = false;
let menuProductsHydrated = false;
let activeCategoryId = null;
let selectedCategory = null;
let hasNavigationSetup = false;
let userRealtimeUnsubscribe = null;
let categoriesRealtimeUnsubscribe = null;
let productsRealtimeUnsubscribe = null;
let contactRealtimeUnsubscribe = null;
let loyaltySettingsUnsubscribe = null;
let openLoyaltyAfterAuth = false;
let customerCafeMetaUnsubscribe = null;
let generalSettingsUnsubscribe = null;
let featuredMenuTitle = "القائمة المميزة";
let currentFontUrl = "";
let dynamicFontLinkEl = null;
const FONT_FAMILY_MAP = {
  tajawal: "'Tajawal', -apple-system, BlinkMacSystemFont, 'Segoe UI', Tahoma, sans-serif",
  cairo: "'Cairo', -apple-system, BlinkMacSystemFont, 'Segoe UI', Tahoma, sans-serif",
  almarai: "'Almarai', -apple-system, BlinkMacSystemFont, 'Segoe UI', Tahoma, sans-serif",
  ibmplexarabic: "'IBM Plex Sans Arabic', -apple-system, BlinkMacSystemFont, 'Segoe UI', Tahoma, sans-serif",
  elmessiri: "'El Messiri', -apple-system, BlinkMacSystemFont, 'Segoe UI', Tahoma, sans-serif"
};

function applyCustomerStoreBrandingFromDoc(raw) {
  const d = raw && typeof raw === "object" ? raw : {};
  const name = d.name != null && String(d.name).trim() ? String(d.name).trim() : "";
  const label = typeof STORE_LABEL !== "undefined" ? STORE_LABEL : "متجر";
  const line = name ? `${label} | ${name}` : label;
  const subEl = document.querySelector("#homeScreen .welcome-subtitle");
  if (subEl) subEl.textContent = line;
  document.title = name ? `${line} — ولاء` : "برنامج الولاء";
}

function subscribeCustomerCafeMeta() {
  if (!db || !cafeId || typeof db.collection !== "function") return;
  if (customerCafeMetaUnsubscribe) {
    customerCafeMetaUnsubscribe();
    customerCafeMetaUnsubscribe = null;
  }
  customerCafeMetaUnsubscribe = db.collection("cafes").doc(cafeId).onSnapshot(
    (snap) => applyCustomerStoreBrandingFromDoc(snap.exists ? snap.data() : {}),
    (err) => console.error("cafes meta (customer app)", err)
  );
}

const LOYALTY_ICON_SET = {
  star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.75l2.55 5.17 5.7.83-4.13 4.02.98 5.67L12 15.76 6.9 18.44l.98-5.67L3.75 8.75l5.7-.83L12 2.75z"/></svg>',
  gift: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 9h16v3H4V9zm1 4h6v8H5v-8zm8 0h6v8h-6v-8zM11 3.5c-1.8 0-3 1.1-3 2.6 0 1.2.8 2 2 2.9H4v-1c0-1.7 1.3-3 3-3h4v-1.5zm2 0V5h4c1.7 0 3 1.3 3 3v1h-6c1.2-.9 2-1.7 2-2.9 0-1.5-1.2-2.6-3-2.6z"/></svg>',
  coffee: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 6h12v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V6zm12 2h2a3 3 0 1 1 0 6h-2V8zM5 20h12v1.5H5V20zm2-15c.5-.8 1.5-1.4 2.4-1.4H10v1.2c0 1.1-.9 2-2 2h-.6C6.8 6.8 6.6 5.7 7 5z"/></svg>',
  flame: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.6 2.6c.4 2.6-.7 4.2-2.5 6.2-1 1.1-1.8 2.1-1.8 3.7 0 1.8 1.3 3.1 2.9 3.1 1.8 0 3.1-1.5 3.1-3.5 0-.8-.1-1.3-.6-2.4 2 .8 3.5 2.8 3.5 5.3A6.2 6.2 0 0 1 12 21.2 6.2 6.2 0 0 1 5.8 15c0-3.9 2.3-6.3 4.2-8.1 1.2-1.2 2.3-2.2 3.6-4.3z"/></svg>',
  diamond: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.2 3h9.6l4.2 5-9 13-9-13 4.2-5zm2.2 2L8 7.5h3.2L9.4 5zm5.2 0-1.8 2.5H16L14.6 5zM6.2 9.5l5.8 8.4 5.8-8.4H6.2z"/></svg>',
  reward: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 3h10v4.5a4.5 4.5 0 0 1-4.5 4.5h-1A4.5 4.5 0 0 1 7 7.5V3zm-2 1h2v3a5.9 5.9 0 0 1-.2 1.5A3.5 3.5 0 0 1 5 2.5V4zm14 0V2.5a3.5 3.5 0 0 1-1.8 6A5.9 5.9 0 0 1 17 7V4h2zm-9 9h4v2h-1v2.2a3 3 0 1 1-2 0V15h-1v-2z"/></svg>'
};

function getLoyaltyIconSvg(iconName) {
  return LOYALTY_ICON_SET[iconName] || LOYALTY_ICON_SET.star;
}

function mergeLoyaltyData(docSnap) {
  const d = docSnap && docSnap.exists ? docSnap.data() : {};
  const visits = Math.max(1, Number(d.visitsRequired || d.visitsTarget || 6));
  const incomingStyle = d.progressStyle === "steps" ? "circles" : d.progressStyle;
  return {
    backgroundImage: d.backgroundImage || "",
    overlayOpacity: d.overlayOpacity != null ? Math.min(1, Math.max(0, Number(d.overlayOpacity))) : 0.5,
    title: d.title || "بطاقة الولاء",
    subtitle: d.subtitle || "",
    rewardText: d.rewardText || "كل زيارة تقربك من مكافأتك",
    pointsLabel: d.pointsLabel || "نقاطك الحالية",
    progressText: d.progressText || "{remaining} زيارات تفصلك عن مكافأتك",
    completionMessage:
      d.completionMessage ||
      d.rewardMessage ||
      "مبروك! يمكنك استلام مكافأتك الآن",
    icon: d.icon || "star",
    visitsRequired: visits,
    progressStyle: ["circles", "bar", "grid", "minimal", "segments"].includes(incomingStyle) ? incomingStyle : "circles"
  };
}

let loyaltyConfig = mergeLoyaltyData(null);
const RIYAL_ICON_SVG = `<svg class="riyal-icon" viewBox="0 0 400 400"><path d="M240.555 382.706C233.658 398 229.098 414.597 227.352 432.003L373.316 400.974C380.214 385.684 384.769 369.083 386.52 351.678L240.555 382.706Z" fill="currentColor"/><path d="M373.316 308.014C380.213 292.723 384.772 276.123 386.519 258.717L272.817 282.9V236.412L373.312 215.056C380.21 199.765 384.769 183.165 386.516 165.759L272.814 189.921V22.7383C255.391 32.5206 239.918 45.5419 227.341 60.9013V199.59L181.868 209.256V0C164.445 9.77887 148.972 22.8036 136.394 38.1631V218.917L34.6481 240.538C27.7506 255.829 23.1878 272.43 21.4376 289.835L136.394 265.405V323.948L13.1957 350.128C6.29825 365.418 1.73891 382.019 -0.0078125 399.424L128.947 372.02C139.444 369.837 148.467 363.63 154.333 355.089L177.982 320.028V320.021C180.437 316.393 181.868 312.02 181.868 307.309V255.74L227.341 246.074V339.049L373.312 308.007L373.316 308.014Z" fill="currentColor"/></svg>`;
let themeUnsubscribe = null;
const THEME_PRESETS = {
  Gold: { primary: "#C3A776", secondary: "#2C2A27", background: "#FDF9F2" },
  "Dark Coffee": { primary: "#8B5E3C", secondary: "#2F241B", background: "#F8F2EA" },
  Olive: { primary: "#7A8A56", secondary: "#34412A", background: "#F7F9F2" },
  Latte: { primary: "#B98B73", secondary: "#5E4638", background: "#FCF6F2" },
  Minimal: { primary: "#8C8C8C", secondary: "#2E2E2E", background: "#FAFAFA" }
};

// ==================== VALIDATION ====================
function validatePhone(phone) {
  return /^05\d{8}$/.test(phone);
}

// ==================== RENDER PROGRESS STEPS ====================
function renderProgressSteps(visits, layoutMode = "circles") {
  const container = document.getElementById("stepsContainer");
  if (!container) return;

  const max = loyaltyConfig.visitsRequired || 6;
  const activeIcon = getLoyaltyIconSvg(loyaltyConfig.icon);
  container.classList.toggle("mode-grid", layoutMode === "grid");
  container.classList.toggle("mode-circles-wrap", layoutMode === "circles" && max > 6);
  container.classList.toggle("mode-circles-inline", layoutMode === "circles" && max <= 6);
  let html = "";
  for (let i = 0; i < max; i++) {
    const stepNumber = i + 1;
    let stepClass = "";
    let innerHtml = "";

    if (visits > i) {
      stepClass = "completed";
      innerHtml = '<i class="fas fa-check"></i>';
    } else if (visits === i) {
      stepClass = "current";
      innerHtml = `<span class="step-icon">${activeIcon}</span>`;
    } else {
      stepClass = "empty";
      innerHtml = "";
    }

    html += `
      <div class="step-item">
        <div class="step-circle ${stepClass}">
          ${innerHtml}
        </div>
        <div class="step-number">${stepNumber}</div>
      </div>
    `;
  }
  container.innerHTML = html;
}

function updateLoyaltyBar(visits) {
  const max = loyaltyConfig.visitsRequired || 6;
  const barFill = document.getElementById("loyaltyBarFill");
  if (barFill) {
    const pct = Math.min(100, (visits / max) * 100);
    barFill.style.width = `${pct}%`;
  }
}

function renderSegmentedProgress(visits) {
  const wrap = document.getElementById("loyaltySegmentsWrap");
  if (!wrap) return;
  const max = loyaltyConfig.visitsRequired || 6;
  let html = "";
  for (let i = 0; i < max; i++) {
    const done = visits > i;
    const current = visits === i;
    html += `<span class="loyalty-segment ${done ? "done" : ""} ${current ? "current" : ""}"></span>`;
  }
  wrap.innerHTML = html;
}

function renderMinimalProgress(visits) {
  const v = document.getElementById("loyaltyMinimalVisits");
  const t = document.getElementById("loyaltyMinimalTotal");
  const l = document.getElementById("loyaltyMinimalLabel");
  const max = loyaltyConfig.visitsRequired || 6;
  if (v) v.textContent = String(visits);
  if (t) t.textContent = String(max);
  if (l) l.textContent = loyaltyConfig.pointsLabel || "تقدمك الحالي";
}

function updateProgressMessage(visits) {
  const msgContainer = document.getElementById("progressMessage");
  const msgText = document.getElementById("progressText");
  const iconEl = document.getElementById("progressMessageIcon");
  if (iconEl) iconEl.innerHTML = getLoyaltyIconSvg(loyaltyConfig.icon);
  if (!msgContainer || !msgText) return;

  const max = loyaltyConfig.visitsRequired || 6;
  const remaining = Math.max(0, max - visits);

  if (visits >= max) {
    const done =
      (loyaltyConfig.completionMessage || "")
        .replace(/\{visits\}/g, String(visits))
        .replace(/\{total\}/g, String(max));
    msgText.innerHTML = done || "مبروك!";
    msgContainer.style.background = "linear-gradient(135deg, rgba(201, 160, 61, 0.3), rgba(184, 134, 11, 0.2))";
    msgContainer.style.border = "1px solid var(--gold-primary)";
  } else {
    msgContainer.style.background = "#F5F0E8";
    msgContainer.style.border = "none";
    const tmpl = loyaltyConfig.progressText || "{remaining} زيارات تفصلك عن مكافأتك";
    const out = tmpl
      .replace(/\{remaining\}/g, String(remaining))
      .replace(/\{visits\}/g, String(visits))
      .replace(/\{total\}/g, String(max));
    msgText.textContent = out;
  }
}

function updateProgressRegion(visits) {
  const stepsWrap = document.getElementById("stepsContainer");
  const barWrap = document.getElementById("loyaltyBarWrap");
  const segmentsWrap = document.getElementById("loyaltySegmentsWrap");
  const minimalWrap = document.getElementById("loyaltyMinimalWrap");
  const mode = loyaltyConfig.progressStyle || "circles";

  if (stepsWrap) stepsWrap.style.display = "none";
  if (barWrap) barWrap.style.display = "none";
  if (segmentsWrap) segmentsWrap.style.display = "none";
  if (minimalWrap) minimalWrap.style.display = "none";

  if (mode === "bar") {
    if (barWrap) barWrap.style.display = "block";
    updateLoyaltyBar(visits);
  } else if (mode === "segments") {
    if (segmentsWrap) segmentsWrap.style.display = "grid";
    renderSegmentedProgress(visits);
  } else if (mode === "minimal") {
    if (minimalWrap) minimalWrap.style.display = "grid";
    renderMinimalProgress(visits);
  } else if (mode === "grid") {
    if (stepsWrap) stepsWrap.style.display = "grid";
    renderProgressSteps(visits, "grid");
  } else {
    if (stepsWrap) stepsWrap.style.display = "flex";
    renderProgressSteps(visits, "circles");
  }
  updateProgressMessage(visits);
}

// ==================== UPDATE UI ====================
function updateClientUI() {
  if (!currentUser) return;
  
  const visits = currentUser.visits || 0;
  const maxPts = loyaltyConfig.visitsRequired || 6;
  const hasCompleted = visits >= maxPts;
  
  const elements = {
    homeName: document.getElementById("homeName"),
    homePoints: document.getElementById("homePoints"),
    heroName: document.getElementById("heroName"),
    heroCode: document.getElementById("heroCode"),
    loyaltyPoints: document.getElementById("loyaltyPoints"),
    profileName: document.getElementById("profileName"),
    profileCode: document.getElementById("profileCode"),
    profilePhone: document.getElementById("profilePhone"),
    profilePoints: document.getElementById("profilePoints"),
    profileVisits: document.getElementById("profileVisits"),
    pointsTotal: document.getElementById("pointsTotal")
  };
  
  if (elements.homeName) elements.homeName.innerHTML = currentUser.name.split(' ')[0] || currentUser.name;
  if (elements.homePoints) elements.homePoints.innerText = visits;
  if (elements.heroName) elements.heroName.innerText = currentUser.name;
  if (elements.heroCode) elements.heroCode.innerText = currentUser.code;
  if (elements.loyaltyPoints) elements.loyaltyPoints.innerText = visits;
  if (elements.profileName) elements.profileName.innerText = currentUser.name;
  if (elements.profileCode) elements.profileCode.innerText = currentUser.code;
  if (elements.profilePhone) elements.profilePhone.innerText = currentUser.phone;
  if (elements.profilePoints) elements.profilePoints.innerText = visits;
  if (elements.profileVisits) elements.profileVisits.innerText = visits;
  if (elements.pointsTotal) elements.pointsTotal.innerText = maxPts;
  
  const loyaltyCard = document.querySelector(".points-card");
  const heroCard = document.getElementById("heroImageCard");
  
  if (hasCompleted) {
    if (loyaltyCard) loyaltyCard.classList.add("completed-card");
    if (heroCard) heroCard.classList.add("completed-hero");
  } else {
    if (loyaltyCard) loyaltyCard.classList.remove("completed-card");
    if (heroCard) heroCard.classList.remove("completed-hero");
  }
  
  updateProgressRegion(visits);
  updateProfileActionButton();
  updateHomeLoyaltyCardState();
}

function updateGuestUI() {
  const elements = {
    homeName: document.getElementById("homeName"),
    homePoints: document.getElementById("homePoints"),
    profileName: document.getElementById("profileName"),
    profileCode: document.getElementById("profileCode"),
    profilePhone: document.getElementById("profilePhone"),
    profilePoints: document.getElementById("profilePoints"),
    profileVisits: document.getElementById("profileVisits")
  };

  if (elements.homeName) elements.homeName.innerText = "ضيفنا";
  if (elements.homePoints) elements.homePoints.innerText = "0";
  if (elements.profileName) elements.profileName.innerText = "ضيف";
  if (elements.profileCode) elements.profileCode.innerText = "-----";
  if (elements.profilePhone) elements.profilePhone.innerText = "سجّل دخولك لتفعيل الولاء";
  if (elements.profilePoints) elements.profilePoints.innerText = "0";
  if (elements.profileVisits) elements.profileVisits.innerText = "0";
  const totalEl = document.getElementById("pointsTotal");
  if (totalEl) totalEl.innerText = String(loyaltyConfig.visitsRequired || 6);
  updateProfileActionButton();
  updateHomeLoyaltyCardState();
}

// ==================== MENU (DISPLAY ONLY) ====================
function defaultMenuData() {
  return {
    categories: [
      {
        id: "espresso",
        name: "اسبريسو",
        description: "نكهات مركزة لعشاق القهوة الأصيلة.",
        imageUrl: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=900",
        visible: true,
        sortOrder: 1
      },
      {
        id: "signature",
        name: "مختارات",
        description: "مشروبات بتوقيع خاص ولمسة فاخرة.",
        imageUrl: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=900",
        visible: true,
        sortOrder: 2
      },
      {
        id: "desserts",
        name: "حلويات",
        description: "تحليات يومية متوازنة مع قهوتك.",
        imageUrl: "https://images.unsplash.com/photo-1563729784474-d77dbb933a9e?w=900",
        visible: true,
        sortOrder: 3
      }
    ],
    products: [
      {
        id: "p1",
        name: "لاتيه الزعفران",
        categoryId: "signature",
        description: "حليب مبخر مع نغمة زعفران ولمسة قرفة.",
        price: "24",
        calories: 180,
        imageUrl: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=900",
        sortOrder: 1
      },
      {
        id: "p2",
        name: "كورتادو كلاسيك",
        categoryId: "espresso",
        description: "توازن ناعم بين الاسبريسو والحليب.",
        price: "18",
        imageUrl: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=900",
        sortOrder: 2
      },
      {
        id: "p3",
        name: "تشيزكيك الفستق",
        categoryId: "desserts",
        description: "تشيزكيك كريمي بطبقة فستق محمص.",
        price: "28",
        imageUrl: "https://images.unsplash.com/photo-1563729784474-d77dbb933a9e?w=900",
        sortOrder: 3
      }
    ]
  };
}

/** Placeholder when product has no image (optional image in cashier). */
const MENU_IMAGE_PLACEHOLDER =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="320" viewBox="0 0 400 320"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f5ebe0"/><stop offset="100%" stop-color="#e8dcc8"/></linearGradient></defs><rect width="400" height="320" fill="url(#g)"/></svg>'
  );

function getProductCaloriesNumber(product) {
  const c = product?.calories;
  if (c == null || c === "") return null;
  const n = Number(c);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Price (prominent, inline-end in RTL) + optional calories (lighter, inline-start). */
function formatProductPriceAndCalories(product) {
  const rawValue = product.priceText || product.price;
  const normalized = String(rawValue ?? "")
    .replace(/ر\.?\s*س/gi, "")
    .replace(/SAR/gi, "")
    .trim();
  const priceHtml = normalized
    ? `<span class="premium-product-price"><span class="price">${normalized}${RIYAL_ICON_SVG}</span></span>`
    : `<span class="premium-product-price">—</span>`;
  const calN = getProductCaloriesNumber(product);
  const calHtml =
    calN != null ? `<span class="premium-product-calories">${calN} سعرة</span>` : "";
  return `<div class="premium-product-price-row">${priceHtml}${calHtml}</div>`;
}

function getItemImage(item) {
  const src = item?.image || item?.imageUrl || "";
  return src || MENU_IMAGE_PLACEHOLDER;
}

function scheduleMenuRender() {
  if (menuRenderQueued) return;
  menuRenderQueued = true;
  requestAnimationFrame(() => {
    menuRenderQueued = false;
    renderMenu();
  });
}

function renderCategorySkeleton(count = 3) {
  const categoriesContainer = document.getElementById("menuCategories");
  if (!categoriesContainer) return;
  categoriesContainer.innerHTML = Array.from({ length: count }).map(() => `
    <div class="menu-skeleton-card">
      <div class="menu-skeleton-shimmer"></div>
    </div>
  `).join("");
}

function renderProductSkeleton(count = 4) {
  const grid = document.getElementById("premiumProductsGrid");
  if (!grid) return;
  grid.innerHTML = Array.from({ length: count }).map(() => `
    <div class="menu-skeleton-product">
      <div class="menu-skeleton-shimmer"></div>
    </div>
  `).join("");
}

function isMostPopular(product) {
  return product?.mostPopular === true || product?.isPopular === true;
}

function isNewProduct(product) {
  return product?.isNew === true;
}

function updateHomeLoyaltyCardState() {
  const inviteCard = document.getElementById("loyaltyInviteCard");
  const statusCard = document.getElementById("loyaltyStatusCard");
  const loggedIn = !!(currentUser && currentUserId);
  if (inviteCard) inviteCard.style.display = loggedIn ? "none" : "block";
  if (statusCard) statusCard.style.display = loggedIn ? "block" : "none";
}

function normalizeFontFamilyKey(raw) {
  return String(raw || "").toLowerCase().replace(/[\s_-]/g, "");
}

function getFontHrefByKey(key) {
  const normalized = normalizeFontFamilyKey(key);
  if (normalized === "tajawal") return "https://fonts.googleapis.com/css2?family=Tajawal:wght@300;400;500;700;800&display=swap";
  if (normalized === "cairo") return "https://fonts.googleapis.com/css2?family=Cairo:wght@300;400;500;600;700;800&display=swap";
  if (normalized === "almarai") return "https://fonts.googleapis.com/css2?family=Almarai:wght@300;400;700;800&display=swap";
  if (normalized === "ibmplexarabic" || normalized === "ibmplexsansarabic") {
    return "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;700&display=swap";
  }
  if (normalized === "elmessiri") return "https://fonts.googleapis.com/css2?family=El+Messiri:wght@400;500;600;700&display=swap";
  return "";
}

function ensureDynamicFontLink(url) {
  if (!url) return;
  if (!dynamicFontLinkEl) {
    dynamicFontLinkEl = document.createElement("link");
    dynamicFontLinkEl.rel = "stylesheet";
    dynamicFontLinkEl.id = "dynamicFontLink";
    document.head.appendChild(dynamicFontLinkEl);
  }
  if (dynamicFontLinkEl.href !== url) dynamicFontLinkEl.href = url;
}

function applyGlobalFontSettings(themeData = {}) {
  const key = normalizeFontFamilyKey(themeData.fontFamily);
  const customFontUrl = String(themeData.customFontUrl || "").trim();
  const root = document.documentElement;
  let nextFontFamily = FONT_FAMILY_MAP[key] || FONT_FAMILY_MAP.cairo;
  const fontHref = getFontHrefByKey(key);
  if (fontHref) ensureDynamicFontLink(fontHref);

  if (customFontUrl && customFontUrl !== currentFontUrl) {
    let styleEl = document.getElementById("customRuntimeFontFace");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "customRuntimeFontFace";
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@font-face{font-family:'CustomArabicFont';src:url('${customFontUrl}') format('woff2'),url('${customFontUrl}') format('woff'),url('${customFontUrl}') format('truetype');font-display:swap;}`;
    nextFontFamily = "'CustomArabicFont', " + nextFontFamily;
    currentFontUrl = customFontUrl;
  } else if (!customFontUrl) {
    const styleEl = document.getElementById("customRuntimeFontFace");
    if (styleEl) styleEl.remove();
    currentFontUrl = "";
  }
  root.style.setProperty("--app-font-family", nextFontFamily);
}

function applyFeaturedMenuTitle(titleRaw) {
  const title = String(titleRaw || "").trim() || "القائمة المميزة";
  featuredMenuTitle = title;
  const titleEl = document.getElementById("featuredMenuTitle");
  if (titleEl) titleEl.textContent = title;
}

function getVisibleCategories() {
  const list = menuCategoriesHydrated ? menuCategories : defaultMenuData().categories;
  return list.filter(category => category.visible !== false);
}

function getVisibleProducts() {
  const list = menuProductsHydrated ? menuProducts : defaultMenuData().products;
  return list.filter(product => product.visible !== false);
}

function renderMenuCategories() {
  const categoriesContainer = document.getElementById("menuCategories");
  if (!categoriesContainer) return;

  const categories = getVisibleCategories();
  if (!categories.length) {
    categoriesContainer.innerHTML = `<div class="empty-posts"><i class="fas fa-layer-group"></i><p>لا توجد فئات متاحة حالياً</p></div>`;
    return;
  }

  const products = getVisibleProducts();
  const categoriesWithNewProducts = new Set(products.filter(isNewProduct).map(product => product.categoryId));
  categoriesContainer.innerHTML = categories.map(category => `
    <article class="category-card" tabindex="0" onclick="openMenuCategory('${category.id}')">
      <img class="category-card-image" src="${getItemImage(category)}" loading="lazy" alt="${category.name || "فئة"}">
      ${categoriesWithNewProducts.has(category.id) ? `<span class="category-new-badge">جديد</span>` : ""}
      <div class="category-card-overlay"></div>
      <div class="category-card-body">
        <h4 class="category-card-title">${category.name || "فئة"}</h4>
        ${category.description && String(category.description).trim() ? `<p class="category-card-description">${String(category.description).trim()}</p>` : ""}
      </div>
    </article>
  `).join("");
}

function getFilteredProducts() {
  const products = getVisibleProducts();
  if (!activeCategoryId) return [];
  return products.filter(product => product.categoryId === activeCategoryId);
}

function renderProductsGrid() {
  const grid = document.getElementById("premiumProductsGrid");
  const countBadge = document.getElementById("productsCountBadge");
  const title = document.getElementById("activeCategoryTitle");
  const description = document.getElementById("activeCategoryDescription");
  if (!grid) return;

  const filteredProducts = getFilteredProducts();
  if (title) {
    title.innerText = selectedCategory?.name || "الفئة";
  }
  if (description) {
    const desc = (selectedCategory?.description && String(selectedCategory.description).trim()) || "";
    description.innerText = desc;
    description.style.display = desc ? "" : "none";
  }
  if (countBadge) {
    countBadge.innerText = `${filteredProducts.length} منتج`;
  }

  if (!filteredProducts.length) {
    grid.innerHTML = `<div class="empty-posts"><i class="fas fa-mug-hot"></i><p>لا توجد منتجات في هذه الفئة</p></div>`;
    return;
  }

  grid.innerHTML = filteredProducts
    .map(product => `
      <article class="premium-product-card">
        <img class="premium-product-image" src="${getItemImage(product)}" loading="lazy" alt="${product.name || "منتج"}">
        ${isMostPopular(product) ? `<span class="menu-popular-badge"><i class="fas fa-fire"></i> الأكثر طلباً</span>` : ""}
        ${isNewProduct(product) ? `<span class="menu-new-badge">جديد</span>` : ""}
        <div class="premium-product-body">
          <h4 class="premium-product-name">${product.name || "منتج"}</h4>
          ${formatProductPriceAndCalories(product)}
          ${product.description && String(product.description).trim() ? `<p>${String(product.description).trim()}</p>` : ""}
        </div>
      </article>
    `)
    .join("");
}

function setMenuView(view) {
  const categoriesView = document.getElementById("menuCategoriesView");
  const productsView = document.getElementById("menuProductsView");
  if (!categoriesView || !productsView) return;

  categoriesView.classList.toggle("active", view === "categories");
  productsView.classList.toggle("active", view === "products");
}

function ensureSelectedCategory() {
  const categories = getVisibleCategories();
  if (!categories.length) {
    selectedCategory = null;
    activeCategoryId = null;
    return;
  }
  const stillExists = categories.some(category => category.id === activeCategoryId);
  if (!stillExists) {
    selectedCategory = null;
    activeCategoryId = null;
  } else {
    selectedCategory = categories.find(category => category.id === activeCategoryId) || null;
  }
}

function renderMenu() {
  ensureSelectedCategory();
  renderMenuCategories();
  if (selectedCategory) {
    setMenuView("products");
    renderProductsGrid();
  } else {
    setMenuView("categories");
  }
}

function loadMenuData() {
  if (menuDataInitialized && categoriesRealtimeUnsubscribe && productsRealtimeUnsubscribe) {
    scheduleMenuRender();
    return;
  }
  if (categoriesRealtimeUnsubscribe) categoriesRealtimeUnsubscribe();
  if (productsRealtimeUnsubscribe) productsRealtimeUnsubscribe();
  categoriesReady = false;
  productsReady = false;
  menuCategoriesHydrated = false;
  menuProductsHydrated = false;
  renderCategorySkeleton();
  renderProductSkeleton();

  const categoryQuery = db.collection("menuCategories").where("cafeId", "==", cafeId).orderBy("sortOrder", "asc");
  const productQuery = db.collection("menuProducts").where("cafeId", "==", cafeId).orderBy("sortOrder", "asc");

  categoriesRealtimeUnsubscribe = categoryQuery.onSnapshot(
    (categoriesSnapshot) => {
      menuCategories = categoriesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      menuCategoriesHydrated = true;
      categoriesReady = true;
      scheduleMenuRender();
    },
    (err) => {
      console.error("Error loading categories:", err);
      menuCategories = [];
      menuCategoriesHydrated = true;
      categoriesReady = true;
      scheduleMenuRender();
    }
  );

  productsRealtimeUnsubscribe = productQuery.onSnapshot(
    (productsSnapshot) => {
      menuProducts = productsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      menuProductsHydrated = true;
      productsReady = true;
      menuDataInitialized = true;
      scheduleMenuRender();
    },
    (err) => {
      console.error("Error loading products:", err);
      menuProducts = [];
      menuProductsHydrated = true;
      productsReady = true;
      menuDataInitialized = true;
      scheduleMenuRender();
    }
  );
}

function openMenuCategory(categoryId) {
  const category = getVisibleCategories().find(item => item.id === categoryId);
  if (!category) return;
  activeCategoryId = category.id;
  selectedCategory = category;
  setMenuView("products");
  renderProductsGrid();
}

function goBackToCategories() {
  activeCategoryId = null;
  selectedCategory = null;
  setMenuView("categories");
  renderMenuCategories();
}

function selectMenuCategory(categoryId) {
  openMenuCategory(categoryId);
}

function closeMenuListeners() {
  if (categoriesRealtimeUnsubscribe) {
    categoriesRealtimeUnsubscribe();
    categoriesRealtimeUnsubscribe = null;
  }
  if (productsRealtimeUnsubscribe) {
    productsRealtimeUnsubscribe();
    productsRealtimeUnsubscribe = null;
  }
  menuDataInitialized = false;
  menuCategoriesHydrated = false;
  menuProductsHydrated = false;
}

function updateLoyaltyEntryState() {
  const intro = document.getElementById("loyaltyIntro");
  const content = document.getElementById("loyaltyContent");
  const loggedIn = !!currentUser;
  if (intro) intro.style.display = loggedIn ? "none" : "block";
  if (content) content.style.display = loggedIn ? "block" : "none";
  updateHomeLoyaltyCardState();
}

function applyTheme(themeName) {
  const theme = THEME_PRESETS[themeName] || THEME_PRESETS.Gold;
  const root = document.documentElement;
  root.style.setProperty("--primary", theme.primary);
  root.style.setProperty("--secondary", theme.secondary);
  root.style.setProperty("--gold-primary", theme.primary);
  root.style.setProperty("--gold-dark", theme.secondary);
  root.style.setProperty("--bg-light", theme.background);
}

function startThemeRealtime() {
  if (themeUnsubscribe) themeUnsubscribe();
  themeUnsubscribe = settingsScopedRef("theme").onSnapshot((doc) => {
    const data = doc.exists ? doc.data() || {} : {};
    const selectedTheme = data.selectedTheme || null;
    applyTheme(selectedTheme || "Gold");
    applyGlobalFontSettings(data);
  });
}

function subscribeGeneralSettings() {
  if (generalSettingsUnsubscribe) {
    generalSettingsUnsubscribe();
    generalSettingsUnsubscribe = null;
  }
  generalSettingsUnsubscribe = settingsScopedRef("general").onSnapshot(
    (doc) => {
      const data = doc.exists ? doc.data() || {} : {};
      applyFeaturedMenuTitle(data.featuredMenuTitle || "");
    },
    (err) => console.error("general settings (customer app)", err)
  );
}

function getContactIconSvg(type) {
  const icons = {
    instagram: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.5A4.25 4.25 0 0 0 3.5 7.75v8.5a4.25 4.25 0 0 0 4.25 4.25h8.5a4.25 4.25 0 0 0 4.25-4.25v-8.5a4.25 4.25 0 0 0-4.25-4.25h-8.5ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm5.25-2a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5Z"/></svg>`,
    whatsapp: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12.04 2a9.94 9.94 0 0 0-8.6 15l-1.3 4.76 4.88-1.28A9.95 9.95 0 1 0 12.04 2Zm0 1.6a8.36 8.36 0 1 1-4.02 15.69l-.23-.13-2.86.75.76-2.78-.15-.24A8.34 8.34 0 0 1 12.04 3.6Zm-3.9 4.63c-.2 0-.4.01-.57.4-.17.39-.66 1.28-.66 1.4 0 .11-.03.24.08.37.11.13 1.53 2.46 3.77 3.35 1.86.73 2.26.6 2.66.56.4-.04 1.28-.52 1.46-1.02.18-.5.18-.93.13-1.02-.05-.09-.19-.15-.4-.25-.2-.1-1.2-.59-1.38-.66-.18-.06-.31-.1-.45.1-.13.2-.51.66-.63.8-.11.13-.23.15-.44.05-.2-.1-.87-.32-1.66-1.02-.61-.54-1.03-1.2-1.15-1.4-.12-.2-.01-.32.09-.43.09-.09.2-.23.29-.35.1-.12.12-.2.18-.34.06-.13.02-.26-.01-.36-.04-.1-.4-.98-.55-1.35-.15-.35-.3-.36-.42-.36h-.36Z"/></svg>`,
    twitter: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M18.9 2H22l-6.77 7.73L23.2 22h-6.27l-4.9-6.4L6.4 22H3.3l7.24-8.27L.8 2h6.43l4.43 5.85L18.9 2Zm-1.1 18h1.74L6.3 3.9H4.5L17.8 20Z"/></svg>`,
    snapchat: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12.02 2c-3.04 0-5.5 2.46-5.5 5.5v2.16c0 .49-.12.98-.35 1.41-.19.35-.5.66-.88.88-.23.13-.31.42-.18.64.13.22.41.3.64.18.1-.06.2-.12.3-.18.48 1.52 1.96 2.47 3.56 2.74.2.03.33.21.3.41l-.1.61c-.03.2.1.38.3.42.48.08.96.12 1.45.12s.97-.04 1.45-.12c.2-.04.33-.22.3-.42l-.1-.61c-.03-.2.1-.38.3-.41 1.6-.27 3.08-1.22 3.56-2.74.1.06.2.12.3.18.23.12.51.04.64-.18.13-.22.05-.51-.18-.64-.38-.22-.69-.53-.88-.88a2.9 2.9 0 0 1-.35-1.41V7.5c0-3.04-2.46-5.5-5.5-5.5Z"/></svg>`
  };
  return icons[type] || "";
}

function renderContactSection(data = {}) {
  const section = document.getElementById("contactUsSection");
  const grid = document.getElementById("contactIconsGrid");
  if (!section || !grid) return;

  if (data.visible === false) {
    section.style.display = "none";
    return;
  }

  const links = [
    { key: "instagram", value: data.instagram },
    { key: "whatsapp", value: data.whatsapp },
    { key: "twitter", value: data.twitter },
    { key: "snapchat", value: data.snapchat }
  ].filter(item => item.value);

  if (!links.length) {
    section.style.display = "none";
    return;
  }

  section.style.display = "block";
  grid.innerHTML = links.map(link => `
    <button class="contact-icon-btn" data-link="${encodeURIComponent(link.value)}">
      ${getContactIconSvg(link.key)}
    </button>
  `).join("");
  grid.querySelectorAll(".contact-icon-btn").forEach((btn) => {
    btn.addEventListener("click", () => openContactLink(decodeURIComponent(btn.dataset.link || "")));
  });
}

function startContactRealtime() {
  if (contactRealtimeUnsubscribe) contactRealtimeUnsubscribe();
  contactRealtimeUnsubscribe = settingsScopedRef("contact").onSnapshot((doc) => {
    renderContactSection(doc.exists ? doc.data() : { visible: false });
  });
}

function openContactLink(url) {
  if (!url) return;
  window.open(url, "_blank");
}

function updateProfileActionButton() {
  const actionText = document.getElementById("profileActionText");
  const actionIcon = document.getElementById("profileActionIcon");
  const loggedIn = !!(currentUser && currentUserId);
  if (actionText) actionText.innerText = loggedIn ? "تسجيل الخروج" : "تسجيل";
  if (actionIcon) actionIcon.className = loggedIn ? "fas fa-sign-out-alt" : "fas fa-sign-in-alt";
}

function handleProfileAction() {
  const loggedIn = !!(currentUser && currentUserId);
  if (loggedIn) {
    logoutUser();
  } else {
    openLoyaltyAuth();
  }
}

function showMainApp() {
  const mainApp = document.getElementById("mainApp");
  const loginScreen = document.getElementById("loginScreen");
  const registerScreen = document.getElementById("registerScreen");
  if (mainApp) mainApp.style.display = "block";
  if (loginScreen) loginScreen.style.display = "none";
  if (registerScreen) registerScreen.style.display = "none";
}

function showLoginScreen() {
  const mainApp = document.getElementById("mainApp");
  const loginScreen = document.getElementById("loginScreen");
  const registerScreen = document.getElementById("registerScreen");
  if (mainApp) mainApp.style.display = "none";
  if (loginScreen) loginScreen.style.display = "flex";
  if (registerScreen) registerScreen.style.display = "none";
}

function saveUserState(userId) {
  if (userId) {
    localStorage.setItem("userId", userId);
  }
}

function loadUserState() {
  return localStorage.getItem("userId");
}

function clearUserState() {
  localStorage.removeItem("userId");
}

function switchToScreen(screen) {
  document.querySelectorAll(".nav-item").forEach(nav => nav.classList.remove("active"));
  document.querySelectorAll(".page-content").forEach(page => page.classList.remove("active"));
  const nav = document.querySelector(`.nav-item[data-screen="${screen}"]`);
  const page = document.getElementById(`${screen}Screen`);
  if (nav) nav.classList.add("active");
  if (page) page.classList.add("active");
}

function openLoyaltyAuth() {
  openLoyaltyAfterAuth = true;
  document.getElementById("mainApp").style.display = "none";
  document.getElementById("registerScreen").style.display = "none";
  document.getElementById("loginScreen").style.display = "flex";
}

function openLoyaltyInvite() {
  switchToScreen("loyalty");
  updateLoyaltyEntryState();
}

function continueAsGuest() {
  document.getElementById("loginScreen").style.display = "none";
  document.getElementById("registerScreen").style.display = "none";
  document.getElementById("mainApp").style.display = "block";
  switchToScreen("home");
}

// ==================== LOYALTY CUSTOMIZATION (settings/loyalty) ====================
function applyLoyaltySettingsToUI() {
  const cfg = loyaltyConfig;
  const heroCard = document.getElementById("heroImageCard");
  const overlay = document.getElementById("heroImageOverlay");

  if (heroCard) {
    if (cfg.backgroundImage) {
      heroCard.style.backgroundImage = `url('${cfg.backgroundImage}')`;
      heroCard.style.backgroundSize = "cover";
      heroCard.style.backgroundPosition = "center";
    } else {
      heroCard.style.removeProperty("background-image");
      heroCard.style.removeProperty("background-size");
      heroCard.style.removeProperty("background-position");
    }
  }

  if (overlay) {
    const o = cfg.overlayOpacity != null ? cfg.overlayOpacity : 0.5;
    overlay.style.background = `linear-gradient(180deg, rgba(0,0,0,${0.12 + 0.28 * o}) 0%, rgba(0,0,0,${0.35 + 0.45 * o}) 100%)`;
  }

  const t = document.getElementById("loyaltyHeroTitle");
  if (t) t.textContent = cfg.title || "بطاقة الولاء";
  const st = document.getElementById("loyaltyCardSubtitle");
  if (st) {
    st.textContent = cfg.subtitle || "";
    st.style.display = cfg.subtitle ? "block" : "none";
  }
  const rw = document.getElementById("loyaltyHeroReward");
  if (rw) rw.textContent = cfg.rewardText || "كل زيارة تقربك من مكافأتك";
  const pl = document.getElementById("loyaltyPointsLabel");
  if (pl) pl.textContent = cfg.pointsLabel || "نقاطك الحالية";
  const icon = document.getElementById("loyaltyPointsIconDisplay");
  if (icon) icon.innerHTML = getLoyaltyIconSvg(cfg.icon);
}

function subscribeLoyaltySettings() {
  if (loyaltySettingsUnsubscribe) {
    loyaltySettingsUnsubscribe();
    loyaltySettingsUnsubscribe = null;
  }
  if (!db) return;
  let loyaltyLegacyFetched = false;
  loyaltySettingsUnsubscribe = settingsScopedRef("loyalty").onSnapshot(
    (doc) => {
      const applyDoc = (d) => {
        loyaltyConfig = mergeLoyaltyData(d);
        applyLoyaltySettingsToUI();
        const totalEl = document.getElementById("pointsTotal");
        if (totalEl) totalEl.innerText = String(loyaltyConfig.visitsRequired || 6);
        if (currentUser) {
          const v = currentUser.visits || 0;
          updateProgressRegion(v);
        } else {
          updateProgressRegion(0);
        }
      };
      if (!doc.exists && !loyaltyLegacyFetched && typeof DEFAULT_CAFE_ID !== "undefined" && cafeId === DEFAULT_CAFE_ID) {
        loyaltyLegacyFetched = true;
        db.collection("settings").doc("loyalty").get().then((leg) => {
          applyDoc(leg.exists ? leg : doc);
        });
        return;
      }
      applyDoc(doc);
    },
    (err) => console.error("Loyalty settings error:", err)
  );
}

// ==================== SOUND & ANIMATION ====================
function playPointSoundForClient() {
  const audio = document.getElementById("pointSoundClient");
  if (audio) {
    audio.currentTime = 0;
    audio.play().catch(e => console.log("Audio play failed:", e));
  }
}

function animatePointsUpdate() {
  const pointsElement = document.getElementById("loyaltyPoints");
  const cupsContainer = document.getElementById("stepsContainer");
  
  if (pointsElement) {
    pointsElement.classList.add("point-updated");
    setTimeout(() => pointsElement.classList.remove("point-updated"), 300);
  }
  
  if (cupsContainer) {
    cupsContainer.classList.add("points-updated");
    setTimeout(() => cupsContainer.classList.remove("points-updated"), 300);
  }
}

// ==================== AUTHENTICATION ====================
function checkUserLogin() {
  try {
    const phone = document.getElementById("loginPhone").value.trim();
    if (!phone) {
      showStyledAlert("❌ الرجاء إدخال رقم الجوال", "error");
      return;
    }
    
    if (!validatePhone(phone)) {
      showStyledAlert("❌ رقم الجوال غير صحيح\nيجب أن يبدأ بـ 05 ويتكون من 10 أرقام", "error");
      return;
    }
    
    const btn = event?.target || document.querySelector('#loginScreen .btn-gold');
    if (btn) setLoading(btn, true, "⏳ جاري البحث...");
    
    Promise.resolve(findUserDocByPhone(phone))
      .then((docSnap) => {
        if (!docSnap || !docSnap.exists) {
          document.getElementById("loginScreen").style.display = "none";
          document.getElementById("registerScreen").style.display = "flex";
          document.getElementById("regPhone").value = phone;
          return;
        }
        currentUserId = docSnap.id;
        currentUser = docSnap.data();
        saveUserState(currentUserId);
        showMainApp();
        startMainApp();
      })
      .catch((err) => {
        console.error(err);
        showStyledAlert("⚠️ حدث خطأ، حاول مرة أخرى", "error");
      })
      .finally(() => {
        if (btn) setLoading(btn, false, "دخول");
      });
  } catch (err) {
    console.error("Login crash:", err);
    showStyledAlert("⚠️ حدث خطأ أثناء تسجيل الدخول", "error");
  }
}

function registerNewUser() {
  try {
    const name = document.getElementById("regName").value.trim();
    const phone = document.getElementById("regPhone").value.trim();
    
    if (!name || !phone) {
      showStyledAlert("❌ يرجى ملء جميع الحقول", "error");
      return;
    }
    
    if (!validatePhone(phone)) {
      showStyledAlert("❌ رقم الجوال غير صحيح\nيجب أن يبدأ بـ 05 ويتكون من 10 أرقام", "error");
      return;
    }
    
    const btn = event?.target || document.querySelector('#registerScreen .btn-gold');
    if (btn) setLoading(btn, true, "⏳ جاري التسجيل...");
    
    Promise.resolve(findUserDocByPhone(phone))
      .then((existingDoc) => {
        if (existingDoc && existingDoc.exists) {
          currentUserId = existingDoc.id;
          currentUser = existingDoc.data();
          saveUserState(currentUserId);
          showMainApp();
          startMainApp();
          return null;
        }

        const code = Math.floor(10000 + Math.random() * 90000);
        return db.collection("users").add(withCafeTenant({
          name,
          phone,
          points: 0,
          visits: 0,
          code: code.toString(),
          createdAt: new Date()
        }));
      })
      .then((docRef) => {
        if (!docRef) return null;
        return db.collection("users").doc(docRef.id).get();
      })
      .then((doc) => {
        if (!doc || !doc.exists) return;
        currentUserId = doc.id;
        currentUser = doc.data();
        saveUserState(currentUserId);
        showMainApp();
        startMainApp();
      })
      .catch((err) => {
        console.error(err);
        showStyledAlert("⚠️ فشل التسجيل", "error");
      })
      .finally(() => {
        if (btn) setLoading(btn, false, "تسجيل");
      });
  } catch (err) {
    console.error("Registration crash:", err);
    showStyledAlert("⚠️ حدث خطأ أثناء التسجيل", "error");
  }
}

function goBackToLogin() {
  document.getElementById("registerScreen").style.display = "none";
  document.getElementById("loginScreen").style.display = "flex";
  document.getElementById("loginPhone").value = "";
  document.getElementById("regName").value = "";
  document.getElementById("regPhone").value = "";
}

function logoutUser() {
  closeMenuListeners();
  if (userRealtimeUnsubscribe) {
    userRealtimeUnsubscribe();
    userRealtimeUnsubscribe = null;
  }
  currentUser = null;
  currentUserId = null;
  clearUserState();
  showLoginScreen();
  updateGuestUI();
  updateLoyaltyEntryState();
  switchToScreen("home");
  showStyledAlert("✅ تم تسجيل الخروج بنجاح", "success");
  updateProfileActionButton();
}

async function startMainApp() {
  if (db && typeof checkCafeSubscription === "function") {
    const sub = await checkCafeSubscription(db, cafeId);
    if (!sub.ok) {
      showStyledAlert(sub.message || "انتهى الاشتراك", "error");
      const mainApp = document.getElementById("mainApp");
      if (mainApp) mainApp.style.display = "none";
      const loginScreen = document.getElementById("loginScreen");
      if (loginScreen) loginScreen.style.display = "flex";
      return;
    }
  }
  showMainApp();
  if (currentUser && currentUserId) {
    updateClientUI();
  } else {
    updateGuestUI();
  }
  updateLoyaltyEntryState();
  loadMenuData();
  subscribeLoyaltySettings();
  startContactRealtime();
  startRealtimeListener();
  setupNavigation();
  subscribeCustomerCafeMeta();
  subscribeGeneralSettings();

  if (openLoyaltyAfterAuth && currentUserId) {
    openLoyaltyAfterAuth = false;
    switchToScreen("loyalty");
  }
}

// ==================== REAL-TIME LISTENER ====================
function startRealtimeListener() {
  if (userRealtimeUnsubscribe) {
    userRealtimeUnsubscribe();
    userRealtimeUnsubscribe = null;
  }
  if (!currentUserId) return;
  
  let previousVisits = currentUser?.visits || 0;
  
  userRealtimeUnsubscribe = db.collection("users").doc(currentUserId).onSnapshot((doc) => {
    if (doc.exists) {
      const newData = doc.data();
      const newVisits = newData.visits || 0;
      
      if (newVisits > previousVisits) {
        playPointSoundForClient();
        animatePointsUpdate();
      }
      
      currentUser = newData;
      previousVisits = newVisits;
      updateClientUI();
    }
  });
}

// ==================== NAVIGATION ====================
function setupNavigation() {
  if (hasNavigationSetup) return;
  const navItems = document.querySelectorAll('.nav-item');
  if (!navItems.length) return;
  
  navItems.forEach(item => {
    item.addEventListener('click', () => {
      const screen = item.dataset.screen;
      if (screen === "loyalty") {
        updateLoyaltyEntryState();
      }
      if (screen === "profile" && !currentUserId) {
        showLoginScreen();
        return;
      }
      document.querySelectorAll('.nav-item').forEach(nav => nav.classList.remove('active'));
      item.classList.add('active');
      document.querySelectorAll('.page-content').forEach(page => page.classList.remove('active'));
      const targetScreen = document.getElementById(`${screen}Screen`);
      if (targetScreen) targetScreen.classList.add('active');
    });
  });
  hasNavigationSetup = true;
}

// ==================== HELPERS ====================
function setLoading(btn, isLoading, text) {
  if (isLoading) {
    btn.disabled = true;
    btn.innerHTML = text;
    btn.classList.add('loading-state');
  } else {
    btn.disabled = false;
    btn.innerHTML = text;
    btn.classList.remove('loading-state');
  }
}

function showStyledAlert(message, type) {
  const alertDiv = document.createElement('div');
  alertDiv.className = `custom-alert ${type}`;
  alertDiv.innerHTML = `
    <div class="alert-content">
      <i class="fas ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i>
      <span>${message}</span>
    </div>
  `;
  document.body.appendChild(alertDiv);
  setTimeout(() => alertDiv.remove(), 3000);
}

// ==================== REFRESH USER DATA ====================
window.refreshUserData = function() {
  if (currentUserId) {
    db.collection("users").doc(currentUserId).get().then((doc) => {
      if (doc.exists) {
        currentUser = doc.data();
        updateClientUI();
      }
    });
  }
};

// ربط الدوال العالمية
window.selectMenuCategory = selectMenuCategory;
window.openMenuCategory = openMenuCategory;
window.goBackToCategories = goBackToCategories;
window.checkUserLogin = checkUserLogin;
window.registerNewUser = registerNewUser;
window.goBackToLogin = goBackToLogin;
window.logoutUser = logoutUser;
window.openLoyaltyAuth = openLoyaltyAuth;
window.openLoyaltyInvite = openLoyaltyInvite;
window.continueAsGuest = continueAsGuest;
window.handleProfileAction = handleProfileAction;
window.openContactLink = openContactLink;

// بدء التحقق من المستخدم المحفوظ
try {
  if (!db) {
    console.error("App crash:", new Error("Firebase services unavailable"));
    showMainApp();
    startMainApp();
  } else {
    startThemeRealtime();
    const savedUserId = loadUserState();
    if (savedUserId) {
      db.collection("users").doc(savedUserId).get()
        .then((doc) => {
          if (doc.exists) {
            const d = doc.data();
            if (!userBelongsToActiveCafe(d)) {
              clearUserState();
              currentUserId = null;
              currentUser = null;
              showMainApp();
              startMainApp();
              return;
            }
            currentUserId = doc.id;
            currentUser = d;
            showMainApp();
            startMainApp();
          } else {
            clearUserState();
            currentUserId = null;
            currentUser = null;
            showMainApp();
            startMainApp();
          }
        })
        .catch((e) => {
          console.error("App crash:", e);
          showMainApp();
          startMainApp();
        });
    } else {
      currentUserId = null;
      currentUser = null;
      showMainApp();
      startMainApp();
    }
  }
} catch (e) {
  console.error("App crash:", e);
  showMainApp();
  startMainApp();
}
