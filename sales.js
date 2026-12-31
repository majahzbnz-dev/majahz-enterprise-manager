async function recordSale(productId, quantityMudu, saleAmount, paymentMethod = "Cash", customerName = "", customerPhone = "") {
  const products = await getProducts();
  const product = products.find(item => Number(item.id) === Number(productId));
  if (!product) throw new Error("Ba a samu wannan kaya ba.");

  const muduPerBag = Number(product.muduPerBag) || 21;
  const quantity = Number(quantityMudu);
  const amount = Number(saleAmount);
  const currentStock = Number(product.stockInMudu ?? product.quantity * muduPerBag);

  if (!Number.isFinite(quantity) || !Number.isFinite(amount) || quantity <= 0 || amount <= 0) {
    throw new Error("Shigar da adadi da kuɗi masu inganci.");
  }
  if (quantity > currentStock) throw new Error("Stock bai isa ba.");
  if (!["Cash", "Transfer", "POS", "Credit"].includes(paymentMethod)) {
    throw new Error("Zaɓi hanyar biyan kuɗi da ta dace.");
  }
  if (paymentMethod === "Credit" && !String(customerName || "").trim()) {
    throw new Error("Shigar da sunan kwastoman da aka ba bashi.");
  }

  const totalCost = (Number(product.costPrice) / muduPerBag) * quantity;
  const profit = amount - totalCost;
  const remainingStock = currentStock - quantity;

  await saveRecord("products", {
    ...product,
    quantity: remainingStock / muduPerBag,
    stockInMudu: remainingStock
  });

  let debtId = null;
  if (paymentMethod === "Credit") {
    debtId = await addDebt(customerName, customerPhone, amount);
  }

  const saleId = await saveRecord("sales", {
    productId: product.id,
    productName: product.name,
    quantityMudu: quantity,
    saleAmount: amount,
    costAmount: totalCost,
    profit,
    paymentMethod,
    customerName: paymentMethod === "Credit" ? String(customerName).trim() : "",
    customerPhone: paymentMethod === "Credit" ? String(customerPhone || "").trim() : "",
    debtId,
    date: new Date().toISOString()
  });

  if (paymentMethod !== "Credit") {
    await addAccountTransaction(
      accountForPaymentMethod(paymentMethod), "in", amount,
      "Sale", `Sale: ${product.name}`, "sale", saleId
    );
  }

  return { remainingStock, profit, paymentMethod, debtId };
}

async function getSales() {
  return getAllRecords("sales");
}

async function displaySalesProducts() {
  const products = await getProducts();
  const select = document.getElementById("saleProduct");
  if (!select) return;
  select.innerHTML = '<option value="">Choose product</option>';
  products.forEach(product => {
    const option = document.createElement("option");
    option.value = product.id;
    option.textContent = `${product.name} (${product.stockInMudu ?? product.quantity * (product.muduPerBag || 21)} Mudu)`;
    select.appendChild(option);
  });
}

async function displaySalesHistory() {
  const sales = await getSales();
  const list = document.getElementById("salesList");
  if (!list) return;
  list.innerHTML = "";
  if (!sales.length) {
    list.textContent = "No sales recorded yet.";
    return;
  }
  sales.slice().reverse().forEach(sale => {
    const item = document.createElement("p");
    const method = sale.paymentMethod || "Legacy / Not specified";
    const customer = sale.customerName ? ` | Customer: ${sale.customerName}` : "";
    item.textContent = `${sale.productName} | ${sale.quantityMudu} Mudu | ₦${Number(sale.saleAmount || 0).toLocaleString("en-NG")} | ${method}${customer} | Profit: ₦${Number(sale.profit || 0).toLocaleString("en-NG")}`;
    list.appendChild(item);
  });
}

document.getElementById("salesForm").addEventListener("submit", async function(event) {
  event.preventDefault();
  try {
    const amountForMessage = Number(document.getElementById("saleAmount").value);
    const result = await recordSale(
      document.getElementById("saleProduct").value,
      document.getElementById("saleQuantityMudu").value,
      document.getElementById("saleAmount").value,
      document.getElementById("salePaymentMethod").value,
      document.getElementById("saleCustomerName").value,
      document.getElementById("saleCustomerPhone").value
    );
    this.reset();
    toggleCreditSaleFields();
    await displaySalesProducts();
    await displaySalesHistory();
    await displayProducts();
    if (typeof updateDashboard === "function") await updateDashboard();
    if (typeof refreshCashManagement === "function") await refreshCashManagement();
    alert(result.paymentMethod === "Credit"
      ? `An yi rajistar ciniki a matsayin bashi. An ƙara ₦${amountForMessage.toLocaleString("en-NG")} cikin bashin kwastoma.`
      : `An yi rajistar ciniki. Ragowar stock: ${result.remainingStock} Mudu. Riba: ₦${result.profit.toLocaleString("en-NG", {minimumFractionDigits:2})}`);
  } catch (error) {
    alert("Error: " + error.message);
  }
});

function toggleCreditSaleFields() {
  const isCredit = document.getElementById("salePaymentMethod")?.value === "Credit";
  const fields = document.getElementById("creditSaleFields");
  const name = document.getElementById("saleCustomerName");
  if (fields) fields.style.display = isCredit ? "block" : "none";
  if (name) name.required = isCredit;
}
document.getElementById("salePaymentMethod")?.addEventListener("change", toggleCreditSaleFields);
toggleCreditSaleFields();
displaySalesProducts();
displaySalesHistory();
