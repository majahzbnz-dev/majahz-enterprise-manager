// MAJAHZ ENTERPRISE MANAGER — local stock and debt alerts
(function () {
  const list = document.getElementById("businessAlertsList");
  const badge = document.getElementById("alertBadge");
  const enableButton = document.getElementById("enableAlertsButton");
  const status = document.getElementById("notificationPermissionStatus");
  const refreshButton = document.getElementById("refreshAlertsButton");
  if (!list) return;
  const money = value => "₦" + Number(value || 0).toLocaleString("en-NG", {maximumFractionDigits:2});
  const todayKey = () => new Date().toLocaleDateString("en-CA");
  const safeRead = key => { try { return localStorage.getItem(key); } catch (_) { return null; } };
  const safeWrite = (key, value) => { try { localStorage.setItem(key, value); } catch (_) {} };
  async function notifyOnce(key, title, body) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const storageKey = "majahzAlert_" + key + "_" + todayKey();
    if (safeRead(storageKey)) return;
    try {
      const options = {body, tag:key, icon:"./icon.svg", badge:"./icon.svg"};
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.ready;
        if (registration && registration.showNotification) await registration.showNotification(title, options);
        else new Notification(title, options);
      } else new Notification(title, options);
      safeWrite(storageKey, "yes");
    } catch (_) {}
  }
  function addAlert(kind, title, detail, danger) {
    const card = document.createElement("div");
    card.style.cssText = "padding:12px;margin:10px 0;border-radius:10px;border:1px solid " + (danger ? "#fda29b" : "#facc15") + ";background:" + (danger ? "#fff1f0" : "#fffaeb") + ";color:#263b30;";
    const heading = document.createElement("strong");
    heading.textContent = (kind === "stock" ? "📦 " : "👤 ") + title;
    const description = document.createElement("p");
    description.style.cssText = "margin:6px 0 0;line-height:1.5;";
    description.textContent = detail;
    card.append(heading, description); list.appendChild(card);
  }
  async function refreshBusinessAlerts() {
    try {
      const [products, debts] = await Promise.all([getProducts(), getDebts()]);
      let count = 0; list.innerHTML = "";
      products.filter(p => !p.archived).forEach(product => {
        const bag = (product.unit || "Bag") === "Bag";
        const stock = bag ? Number(product.stockInMudu ?? Number(product.quantity || 0) * (Number(product.muduPerBag) || 21)) : Number(product.quantity || 0);
        const unit = bag ? "Mudu" : (product.unit || "Piece");
        const threshold = Math.max(0, Number(product.lowStockThreshold ?? 5));
        if (stock <= threshold) {
          count++; const out = stock <= 0;
          addAlert("stock", (out ? "STOCK YA ƘARE: " : "STOCK YA YI ƘASA: ") + product.name,
            "Ragowar kaya: " + stock.toLocaleString("en-NG") + " " + unit + ". Matsayin faɗakarwa: " + threshold.toLocaleString("en-NG") + " " + unit + ".", out);
          notifyOnce("stock_" + product.id, out ? "MAJAHZ: Stock ya ƙare" : "MAJAHZ: Stock ya yi ƙasa", product.name + " — ragowar " + stock.toLocaleString("en-NG") + " " + unit + ".");
        }
      });
      debts.filter(d => Number(d.balance ?? d.originalAmount ?? 0) > 0).forEach(debt => {
        count++; const balance = Number(debt.balance ?? debt.originalAmount ?? 0);
        const due = debt.dueDate ? new Date(debt.dueDate + "T23:59:59") : null;
        const overdue = !!(due && !Number.isNaN(due.getTime()) && due.getTime() < Date.now());
        const dueText = debt.dueDate ? (overdue ? "Ya wuce ranar biya: " : "Ranar biya: ") + debt.dueDate : "Ba a sanya ranar biya ba.";
        addAlert("debt", (overdue ? "BASHI YA WUCE: " : "BASHI NA NAN: ") + debt.customerName,
          "Ragowar bashi: " + money(balance) + ". " + dueText + (debt.phone ? " Lamba: " + debt.phone : ""), overdue);
        notifyOnce("debt_" + debt.id, overdue ? "MAJAHZ: Bashin ya wuce ranar biya" : "MAJAHZ: Akwai bashin customer", debt.customerName + " — ragowar bashi " + money(balance) + (overdue ? ". Ranar biya ta wuce." : ". A tuna a bibiyi bashin."));
      });
      if (!count) { const empty=document.createElement("p"); empty.textContent="Alhamdulillah! Babu stock mai ƙaranci ko bashin customer da ya rage a yanzu."; list.appendChild(empty); }
      if (badge) { badge.textContent=String(count); badge.style.display=count?"inline-block":"none"; }
      return count;
    } catch (error) { list.textContent="Ba a iya sabunta faɗakarwa ba: "+error.message; return 0; }
  }
  async function enablePhoneNotifications() {
    if (!("Notification" in window)) { status.textContent="Wannan browser bai goyi bayan phone notifications ba. Za ka iya ganin alerts a cikin app."; return; }
    try {
      const permission=await Notification.requestPermission();
      status.textContent=permission==="granted"?"An ba da izini. Sanarwa za ta bayyana yayin da app ke aiki.":"Ba a ba da izinin sanarwa ba. Za ka ci gaba da ganin alerts a cikin app.";
      await refreshBusinessAlerts();
    } catch (_) { status.textContent="Ba a samu izinin sanarwa ba. Duba saitunan browser."; }
  }
  if (enableButton) enableButton.addEventListener("click", enablePhoneNotifications);
  if (refreshButton) refreshButton.addEventListener("click", refreshBusinessAlerts);
  if ("Notification" in window && status) status.textContent=Notification.permission==="granted"?"Phone notifications suna kunne. Za su bayyana yayin da app ke aiki.":"Ba a kunna sanarwar wayar ba tukuna. Danna maɓallin da ke sama domin ba da izini.";
  refreshBusinessAlerts();
  window.setInterval(()=>{if(!document.hidden)refreshBusinessAlerts();},30*60*1000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshBusinessAlerts();});
  window.refreshBusinessAlerts=refreshBusinessAlerts;
})();