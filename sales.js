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
  // Layaway quantities are reserved until collection/cancellation; ordinary sales cannot consume reserved stock.
  if (typeof getAllRecords === "function") {
    const plans = await getAllRecords("layawayPlans");
    const reserved = plans.filter(plan => Number(plan.productId) === Number(product.id) && !["Collected","Cancelled"].includes(plan.status))
      .reduce((sum, plan) => sum + Number(plan.stockQuantity || 0), 0);
    if (quantity + reserved > currentStock + 1e-9) throw new Error("Wannan stock an tanada wani ɓangare domin customer mai ajiyar kaya. A duba Layaway kafin sayarwa.");
  }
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


const saleCart = [];
function saleMoney(value){return "₦"+Number(value||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});}
function renderSaleCart(){
 const box=document.getElementById("saleCartList"), total=document.getElementById("saleCartTotal");
 if(!box||!total)return;
 box.innerHTML="";
 if(!saleCart.length){box.textContent="Babu kaya a cikin wannan sale tukuna.";total.textContent=saleMoney(0);return;}
 saleCart.forEach((line,index)=>{
  const row=document.createElement("div");row.style.cssText="display:flex;gap:8px;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid #ddd";
  const detail=document.createElement("span");detail.textContent=(index+1)+". "+line.name+" — "+line.quantity+" "+line.unit+" — "+saleMoney(line.amount);
  const remove=document.createElement("button");remove.type="button";remove.textContent="Remove";remove.style.cssText="width:auto;margin:0;background:#8b2525;padding:7px 10px";remove.addEventListener("click",()=>{saleCart.splice(index,1);renderSaleCart();});
  row.append(detail,remove);box.appendChild(row);
 });
 total.textContent=saleMoney(saleCart.reduce((sum,line)=>sum+line.amount,0));
}
document.getElementById("addSaleItemButton")?.addEventListener("click",()=>{
 try{
  const id=Number(document.getElementById("saleProduct").value);
  const product=window.__majahzProductsForSale?.find(p=>Number(p.id)===id);
  const quantity=Number(document.getElementById("saleQuantityMudu").value);
  const amount=Number(document.getElementById("saleAmount").value);
  const unit=product?.unit==="Bag"?(document.getElementById("saleQuantityUnit").value):(product?.unit||"Mudu");
  if(!product||!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(amount)||amount<=0)throw new Error("Zaɓi product, quantity da amount masu inganci.");
  const isBag=(product.unit||"Bag")==="Bag",factor={"Bag":Number(product.muduPerBag)||21,"Half Bag":(Number(product.muduPerBag)||21)/2,"Quarter Bag":(Number(product.muduPerBag)||21)/4,"Mudu":1,"Half Mudu":.5};
  const needed=isBag?quantity*(factor[unit]||1):quantity;
  const already=saleCart.filter(x=>x.productId===id).reduce((a,x)=>a+x.stockQuantity,0);
  const available=isBag?Number(product.stockInMudu??Number(product.quantity||0)*(Number(product.muduPerBag)||21)):Number(product.quantity||0);
  if(needed+already>available)throw new Error("Stock bai isa ba ga wannan adadin ba.");
  saleCart.push({productId:id,name:product.name,quantity,unit,amount,stockQuantity:needed});
  renderSaleCart();
  document.getElementById("saleProduct").value="";
  document.getElementById("saleQuantityMudu").value="";
  document.getElementById("saleAmount").value="";
  updateSaleQuantityLabel();
 }catch(error){alert(error.message);}
});
document.getElementById("salesForm").addEventListener("submit",async function(event){
 event.preventDefault();
 try{
  if(!saleCart.length)throw new Error("Da farko ka danna Add Product domin saka kaya a cikin sale.");
  const method=document.getElementById("salePaymentMethod").value;
  const customer=document.getElementById("saleCustomerName").value.trim();
  const phone=document.getElementById("saleCustomerPhone").value.trim();
  const deposit=method==="Credit"?Number(document.getElementById("saleInitialDeposit").value||0):0;
  const total=saleCart.reduce((sum,line)=>sum+line.amount,0);
  if(method==="Credit"&&!customer)throw new Error("Shigar da sunan customer.");
  if(deposit<0||deposit>total)throw new Error("Deposit bai dace da total ba.");
  const products=await getProducts();
  for(const line of saleCart){
   const p=products.find(x=>Number(x.id)===line.productId);
   const current=(p?.unit||"Bag")==="Bag"?Number(p.stockInMudu??Number(p.quantity||0)*(Number(p.muduPerBag)||21)):Number(p?.quantity||0);
   if(!p||line.stockQuantity>current)throw new Error("Stock bai isa ba ga "+line.name+".");
  }
  const now=new Date().toISOString(),invoiceId="INV-"+Date.now(),receiptLines=[];
  let totalProfit=0,remaining=deposit;
  for(let index=0;index<saleCart.length;index++){
   const line=saleCart[index];
   const lineDeposit=method==="Credit"?(index===saleCart.length-1?remaining:Math.round(deposit*line.amount/total*100)/100):0;
   remaining-=lineDeposit;
   const result=await recordSale(line.productId,line.quantity,line.amount,method,customer,phone,line.unit,lineDeposit,document.getElementById("saleDepositMethod").value);
   totalProfit+=result.profit;
   receiptLines.push({name:line.name,quantity:line.quantity,unit:line.unit,amount:line.amount});
  }
  if(typeof printMajahzReceipt==="function") {
   await printMajahzReceipt({type:method==="Credit"?"CREDIT SALES INVOICE":"SALES INVOICE",date:now,customerName:customer||"Walk-in Customer",customerPhone:phone,lines:receiptLines,total,paid:method==="Credit"?deposit:total,balance:method==="Credit"?total-deposit:0,paymentMethod:method,reference:invoiceId});
   if(method==="Credit" && deposit>0) {
    await printMajahzReceipt({type:"DEPOSIT PAYMENT RECEIPT",date:now,customerName:customer,customerPhone:phone,lines:[{name:"Deposit received for "+invoiceId,quantity:1,unit:"Payment",amount:deposit}],total:deposit,paid:deposit,balance:total-deposit,invoiceTotal:total,paymentMethod:document.getElementById("saleDepositMethod").value,reference:invoiceId+"-DEP"});
   }
  }
  saleCart.length=0;this.reset();renderSaleCart();toggleCreditSaleFields();
  await displaySalesProducts();await displaySalesHistory();await displayProducts();
  if(typeof updateDashboard==="function")await updateDashboard();
  if(typeof refreshCashManagement==="function")await refreshCashManagement();
  alert("An yi rajistar sale mai kaya "+receiptLines.length+". Total: "+saleMoney(total)+". Balance: "+saleMoney(total-deposit)+".");
 }catch(error){alert("Ba a kammala sale ba: "+error.message);}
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
