async function recordPurchase(productId, quantity, totalCost, paymentMethod = "Cash") {
  const products = await getProducts();
  const product = products.find(item => Number(item.id) === Number(productId));
  if (!product) throw new Error("Ba a samu wannan kaya ba.");

  const qty = Number(quantity), cost = Number(totalCost);
  if (!Number.isFinite(qty) || !Number.isFinite(cost) || qty <= 0 || cost <= 0) {
    throw new Error("Shigar da adadi da kuɗi masu inganci.");
  }
  if (!["Cash", "Transfer", "POS"].includes(paymentMethod)) {
    throw new Error("Zaɓi hanyar biyan kuɗi.");
  }

  const oldQuantity = Number(product.quantity) || 0;
  const oldCost = Number(product.costPrice) || 0;
  const newQuantity = oldQuantity + qty;
  const averageCost = ((oldQuantity * oldCost) + cost) / newQuantity;
  const muduPerBag = Number(product.muduPerBag) || 21;
  const stockInMudu = product.unit === "Bag"
    ? Number(product.stockInMudu ?? oldQuantity * muduPerBag) + qty * muduPerBag
    : product.stockInMudu;
  const now = new Date().toISOString();

  const purchaseRecord = {
    productId: product.id, productName: product.name, quantity: qty,
    unit: product.unit, totalCost: cost, paymentMethod, date: now,
    priorQuantity: oldQuantity, priorCostPrice: oldCost,
    priorStockInMudu: product.stockInMudu ?? (product.unit === "Bag" ? oldQuantity * muduPerBag : null)
  };

  await runAtomicTransaction(["products", "purchases", "transactions"], transaction => {
    transaction.objectStore("products").put({
      ...product, quantity: newQuantity, costPrice: averageCost, stockInMudu
    });
    const purchaseRequest = transaction.objectStore("purchases").add(purchaseRecord);
    purchaseRequest.onsuccess = () => {
      transaction.objectStore("transactions").add({
        account: accountForPaymentMethod(paymentMethod),
        direction: "out",
        amount: cost,
        category: "Purchase",
        description: `Purchase: ${product.name}`,
        referenceType: "purchase",
        referenceId: purchaseRequest.result,
        date: now
      });
    };
  });
  return { newQuantity, averageCost };
}

function updatePurchaseQuantityLabel() {
  const productId = document.getElementById("purchaseProduct")?.value;
  const label = document.getElementById("purchaseQuantityLabel");
  if (!label) return;
  const product = window.__majahzProductsForPurchase?.find(item => Number(item.id) === Number(productId));
  label.textContent = product ? `Quantity Purchased (${product.unit || "Bag"})` : "Quantity Purchased";
}

async function displayPurchaseProducts() {
  const products = (await getProducts()).filter(product => !product.archived);
  const select = document.getElementById("purchaseProduct");
  if (!select) return;
  window.__majahzProductsForPurchase = products;
  select.innerHTML = '<option value="">Choose product</option>';
  products.forEach(product => {
    const option = document.createElement("option");
    option.value = product.id;
    option.textContent = `${product.name} (${product.unit})`;
    select.appendChild(option);
  });
  updatePurchaseQuantityLabel();
}

async function displayPurchaseHistory() {
  const purchases = await getAllRecords("purchases");
  const list = document.getElementById("purchaseList");
  if (!list) return;
  list.innerHTML = "";
  if (!purchases.length) { list.textContent = "No purchases recorded yet."; return; }
  purchases.slice().reverse().forEach(purchase => {
    const item = document.createElement("div");
    const details=document.createElement("p");
    details.textContent = `${new Date(purchase.date || Date.now()).toLocaleString("en-NG")} | ${purchase.productName} | ${purchase.quantity} ${purchase.unit} | ₦${Number(purchase.totalCost || 0).toLocaleString("en-NG")} | ${purchase.paymentMethod || "Legacy / Not specified"}`;
    item.appendChild(details);
    if(typeof addHistoryDeleteButton==="function")addHistoryDeleteButton(item,"purchase",purchase.id,"Purchase");
    list.appendChild(item);
  });
}

document.getElementById("purchaseProduct")?.addEventListener("change", updatePurchaseQuantityLabel);
document.getElementById("purchaseForm").addEventListener("submit", async function(event) {
  event.preventDefault();
  try {
    const result = await recordPurchase(
      document.getElementById("purchaseProduct").value,
      document.getElementById("purchaseQuantity").value,
      document.getElementById("purchaseCost").value,
      document.getElementById("purchasePaymentMethod").value
    );
    this.reset();
    await displayPurchaseProducts();
    await displayPurchaseHistory();
    await displayProducts();
    if (typeof updateDashboard === "function") await updateDashboard();
    if (typeof refreshCashManagement === "function") await refreshCashManagement();
    alert("Purchase recorded successfully! New stock: " + result.newQuantity);
  } catch (error) { alert("Error: " + error.message); }
});

displayPurchaseProducts();
displayPurchaseHistory();
