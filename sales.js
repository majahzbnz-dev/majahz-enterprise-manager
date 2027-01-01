async function recordSale(productId, quantitySold, saleAmount, paymentMethod = "Cash", customerName = "", customerPhone = "", saleUnit = "Mudu", initialDeposit = 0, depositMethod = "Cash") {
  const products = await getProducts();
  const product = products.find(item => Number(item.id) === Number(productId));
  if (!product) throw new Error("Ba a samu wannan kaya ba.");

  const unit = product.unit || "Bag";
  const isBag = unit === "Bag";
  const muduPerBag = Number(product.muduPerBag) || 21;
  const enteredQuantity = Number(quantitySold);
  const saleFactors = { "Bag": muduPerBag, "Half Bag": muduPerBag / 2, "Quarter Bag": muduPerBag / 4, "Mudu": 1, "Half Mudu": 0.5 };
  const quantity = isBag ? enteredQuantity * (saleFactors[saleUnit] || 1) : enteredQuantity;
  const amount = Number(saleAmount);
  const currentStock = isBag
    ? Number(product.stockInMudu ?? Number(product.quantity || 0) * muduPerBag)
    : Number(product.quantity || 0);

  if (!Number.isFinite(quantity) || !Number.isFinite(amount) || quantity <= 0 || amount <= 0) {
    throw new Error("Shigar da adadi da kuɗi masu inganci.");
  }
  if (quantity > currentStock) throw new Error("Stock bai isa ba.");
  if (!["Cash", "Transfer", "POS", "Credit"].includes(paymentMethod)) {
    throw new Error("Zaɓi hanyar biyan kuɗi da ta dace.");
  }
  const deposit = paymentMethod === "Credit" ? Number(initialDeposit || 0) : 0;
  if (!Number.isFinite(deposit) || deposit < 0 || deposit > amount) throw new Error("Deposit bai dace ba.");
  if (paymentMethod === "Credit" && deposit > 0 && !["Cash","Transfer","POS"].includes(depositMethod)) throw new Error("Zaɓi hanyar karɓar deposit.");
  if (paymentMethod === "Credit" && !String(customerName || "").trim()) {
    throw new Error("Shigar da sunan kwastoman da aka ba bashi.");
  }

  const totalCost = isBag
    ? (Number(product.costPrice) / muduPerBag) * quantity
    : Number(product.costPrice) * quantity;
  const profit = amount - totalCost;
  const remainingStock = currentStock - quantity;
  const updatedProduct = isBag
    ? { ...product, quantity: remainingStock / muduPerBag, stockInMudu: remainingStock }
    : { ...product, quantity: remainingStock };

  const now = new Date().toISOString();
  const saleRecord = {
    productId: product.id,
    productName: product.name,
    quantity: enteredQuantity,
    unit: isBag ? saleUnit : unit,
    quantityMudu: isBag ? quantity : null,
    saleAmount: amount,
    costAmount: totalCost,
    profit,
    paymentMethod,
    customerName: paymentMethod === "Credit" ? String(customerName).trim() : "",
    customerPhone: paymentMethod === "Credit" ? String(customerPhone || "").trim() : "",
    initialDeposit: deposit,
    depositMethod: deposit > 0 ? depositMethod : "",
    debtId: null,
    date: now
  };

  const result = { remainingStock, profit, paymentMethod, debtId: null, saleId: null, unit: isBag ? "Mudu" : unit };
  await runAtomicTransaction(
    paymentMethod === "Credit"
      ? ["products", "sales", "debts", "transactions"]
      : ["products", "sales", "transactions"],
    transaction => {
      transaction.objectStore("products").put(updatedProduct);
      const saveSale = () => {
        const saleRequest = transaction.objectStore("sales").add(saleRecord);
        saleRequest.onsuccess = () => {
          result.saleId = saleRequest.result;
          if (paymentMethod === "Credit") {
            result.debtId = saleRecord.debtId;
            if (deposit > 0) transaction.objectStore("transactions").add({account:accountForPaymentMethod(depositMethod),direction:"in",amount:deposit,category:"Credit Sale Deposit",description:`Deposit: ${product.name} - ${String(customerName).trim()}`,referenceType:"credit_sale_deposit",referenceId:saleRequest.result,date:now});
          } else {
            transaction.objectStore("transactions").add({
              account: accountForPaymentMethod(paymentMethod),
              direction: "in",
              amount,
              category: "Sale",
              description: `Sale: ${product.name}`,
              referenceType: "sale",
              referenceId: saleRequest.result,
              date: now
            });
          }
        };
      };

      if (paymentMethod === "Credit") {
        const debtRequest = transaction.objectStore("debts").add({
          customerName: String(customerName).trim(),
          phone: String(customerPhone || "").trim(),
          originalAmount: amount,
          paidAmount: deposit,
          balance: amount - deposit,
          status: deposit >= amount ? "Paid" : deposit > 0 ? "Partly Paid" : "Unpaid",
          date: now,
          updatedAt: now
        });
        debtRequest.onsuccess = () => {
          saleRecord.debtId = debtRequest.result;
          result.debtId = debtRequest.result;
          saveSale();
        };
      } else {
        saveSale();
      }
    }
  );

  return result;
}

async function getSales() {
  return getAllRecords("sales");
}

async function displaySalesProducts(searchTerm = "") {
  const products = (await getProducts()).filter(product => !product.archived);
  const select = document.getElementById("saleProduct");
  if (!select) return;
  window.__majahzProductsForSale = products;
  const previousValue = select.value;
  const term = String(searchTerm || document.getElementById("saleProductSearch")?.value || "").trim().toLocaleLowerCase();
  const filtered = products.filter(product => String(product.name || "").toLocaleLowerCase().includes(term));
  select.innerHTML = '<option value="">Choose product</option>';
  filtered.forEach(product => {
    const option = document.createElement("option");
    option.value = product.id;
    const isBag = (product.unit || "Bag") === "Bag";
    const stock = isBag ? (product.stockInMudu ?? product.quantity * (product.muduPerBag || 21)) : product.quantity;
    option.textContent = `${product.name} (${stock} ${isBag ? "Mudu" : product.unit})`;
    select.appendChild(option);
  });
  if (previousValue && filtered.some(product => Number(product.id) === Number(previousValue))) select.value = previousValue;
  if (filtered.length === 0 && term) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No matching product found";
    select.appendChild(option);
  }
  updateSaleQuantityLabel();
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
    const item = document.createElement("div");
    const method = sale.paymentMethod || "Legacy / Not specified";
    const customer = sale.customerName ? ` | Customer: ${sale.customerName}` : "";
    const quantity = sale.quantity ?? sale.quantityMudu ?? 0;
    const unit = sale.unit || "Mudu";
    const details=document.createElement("p");
    details.textContent = `${new Date(sale.date || Date.now()).toLocaleString("en-NG")} | ${sale.productName} | ${quantity} ${unit} | ₦${Number(sale.saleAmount || 0).toLocaleString("en-NG")} | ${method}${customer} | Profit: ₦${Number(sale.profit || 0).toLocaleString("en-NG")}`;
    item.appendChild(details);
    if(typeof addHistoryDeleteButton==="function")addHistoryDeleteButton(item,"sale",sale.id,"Sale");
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
      document.getElementById("saleCustomerPhone").value,
      document.getElementById("saleQuantityUnit")?.value || "Mudu",
      document.getElementById("saleInitialDeposit")?.value || 0,
      document.getElementById("saleDepositMethod")?.value || "Cash"
    );
    const sale = (await getSales()).find(item => Number(item.id) === Number(result.saleId));
    if (sale && typeof printMajahzReceipt === "function") {
      await printMajahzReceipt({ type: result.paymentMethod === "Credit" ? "CREDIT SALE" : "SALES RECEIPT", date: sale.date, customerName: sale.customerName || "Walk-in Customer", customerPhone: sale.customerPhone || "", lines: [{ name: sale.productName, quantity: sale.quantity, unit: sale.unit, amount: sale.saleAmount }], total: sale.saleAmount, paid: result.paymentMethod === "Credit" ? Number(sale.initialDeposit || 0) : sale.saleAmount, balance: result.paymentMethod === "Credit" ? Math.max(0, sale.saleAmount - Number(sale.initialDeposit || 0)) : 0, paymentMethod: result.paymentMethod, reference: "SALE-" + sale.id });
    }
    this.reset();
    toggleCreditSaleFields();
    await displaySalesProducts();
    await displaySalesHistory();
    await displayProducts();
    if (typeof updateDashboard === "function") await updateDashboard();
    if (typeof refreshCashManagement === "function") await refreshCashManagement();
    alert(result.paymentMethod === "Credit"
      ? `An yi rajistar ciniki a matsayin bashi. Deposit: ₦${Number(sale?.initialDeposit||0).toLocaleString("en-NG")}. Ragowar bashi: ₦${Math.max(0,amountForMessage-Number(sale?.initialDeposit||0)).toLocaleString("en-NG")}.`
      : `An yi rajistar ciniki. Ragowar stock: ${result.remainingStock} ${result.unit}. Riba: ₦${result.profit.toLocaleString("en-NG", {minimumFractionDigits:2})}`);
  } catch (error) {
    alert("Error: " + error.message);
  }
});

function updateSaleQuantityLabel() {
  const productId = document.getElementById("saleProduct")?.value;
  const label = document.getElementById("saleQuantityLabel");
  if (!label) return;
  const product = window.__majahzProductsForSale?.find(item => Number(item.id) === Number(productId));
  label.textContent = product ? `Quantity (${product.unit === "Bag" ? "choose feed unit below" : product.unit || "Mudu"})` : "Quantity";
  const unitSelect = document.getElementById("saleQuantityUnit");
  if (unitSelect) { unitSelect.style.display = product && product.unit === "Bag" ? "block" : "none"; if (!product || product.unit !== "Bag") unitSelect.value = "Mudu"; }
}

function toggleCreditSaleFields() {
  const isCredit = document.getElementById("salePaymentMethod")?.value === "Credit";
  const fields = document.getElementById("creditSaleFields");
  const name = document.getElementById("saleCustomerName");
  if (fields) fields.style.display = isCredit ? "block" : "none";
  const deposit=document.getElementById("saleInitialDeposit"); if(deposit && !isCredit) deposit.value="0";
  if (name) name.required = isCredit;
}
document.getElementById("salePaymentMethod")?.addEventListener("change", toggleCreditSaleFields);
document.getElementById("saleProductSearch")?.addEventListener("input", event => {
  displaySalesProducts(event.target.value);
});
document.getElementById("saleProduct")?.addEventListener("change", updateSaleQuantityLabel);
toggleCreditSaleFields();
displaySalesProducts();
displaySalesHistory();
