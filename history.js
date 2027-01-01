// Safe per-record deletion with related stock and ledger updates.
function removeLinkedTransactions(store,kind,id){
  const req=store.getAll();req.onsuccess=()=>req.result.filter(t=>t.referenceType===kind&&Number(t.referenceId)===Number(id)).forEach(t=>store.delete(t.id));
}
async function deleteBusinessHistory(type,id){
  id=Number(id);
  if(type==="expense"){
    const rows=await getAllRecords("expenses");if(!rows.some(r=>Number(r.id)===id))throw new Error("Ba a samu expense ɗin ba.");
    await runAtomicTransaction(["expenses","transactions"],tx=>{tx.objectStore("expenses").delete(id);removeLinkedTransactions(tx.objectStore("transactions"),"expense",id);});
  }else if(type==="sale"){
    const [sales,products,debts]=await Promise.all([getAllRecords("sales"),getProducts(),getAllRecords("debts")]);
    const sale=sales.find(r=>Number(r.id)===id);if(!sale)throw new Error("Ba a samu sale ɗin ba.");if(sale.layawayId)throw new Error("Wannan sale na Layaway ne. Kada a goge shi daga Sales History; a duba Layaway History domin cikakken tarihin ajiyar da receipt.");
    const product=products.find(r=>Number(r.id)===Number(sale.productId));if(!product)throw new Error("Ba a samu product ɗin ba.");
    const debt=debts.find(r=>Number(r.id)===Number(sale.debtId));if(debt&&Number(debt.paidAmount||0)>0)throw new Error("An riga an karɓi wani ɓangare na bashin. Ba za a goge sale ɗin ba.");
    const updated={...product};
    if((product.unit||"Bag")==="Bag"){const m=Number(product.muduPerBag)||21;updated.stockInMudu=Number(product.stockInMudu??Number(product.quantity||0)*m)+Number(sale.quantity||sale.quantityMudu||0);updated.quantity=updated.stockInMudu/m;}
    else updated.quantity=Number(product.quantity||0)+Number(sale.quantity||0);
    await runAtomicTransaction(["sales","products","transactions","debts"],tx=>{tx.objectStore("sales").delete(id);tx.objectStore("products").put(updated);removeLinkedTransactions(tx.objectStore("transactions"),"sale",id);if(debt)tx.objectStore("debts").delete(debt.id);});
  }else if(type==="purchase"){
    const [rows,products,sales]=await Promise.all([getAllRecords("purchases"),getProducts(),getAllRecords("sales")]);
    const purchase=rows.find(r=>Number(r.id)===id);if(!purchase)throw new Error("Ba a samu purchase ɗin ba.");
    if(purchase.priorQuantity===undefined||purchase.priorCostPrice===undefined)throw new Error("Wannan tsohon purchase ne da ba shi da cikakken tarihin cost. Ba za a iya goge shi cikin aminci ba.");
    const laterPurchase=rows.some(r=>Number(r.productId)===Number(purchase.productId)&&Number(r.id)!==id&&new Date(r.date)>new Date(purchase.date));
    const laterSale=sales.some(r=>Number(r.productId)===Number(purchase.productId)&&new Date(r.date)>new Date(purchase.date));
    if(laterPurchase||laterSale)throw new Error("An riga an yi wani saye ko sale bayan wannan. Ba za a goge shi ba domin kada stock ya rikice.");
    const product=products.find(r=>Number(r.id)===Number(purchase.productId));if(!product)throw new Error("Ba a samu product ɗin ba.");
    const updated={...product,quantity:Number(purchase.priorQuantity),costPrice:Number(purchase.priorCostPrice)};
    if((product.unit||"Bag")==="Bag")updated.stockInMudu=Number(purchase.priorStockInMudu??Number(purchase.priorQuantity)*(Number(product.muduPerBag)||21));
    await runAtomicTransaction(["purchases","products","transactions"],tx=>{tx.objectStore("purchases").delete(id);tx.objectStore("products").put(updated);removeLinkedTransactions(tx.objectStore("transactions"),"purchase",id);});
  }else if(type==="transaction"){
    const transactions=await getAllRecords("transactions");const txRecord=transactions.find(r=>Number(r.id)===id);if(!txRecord)throw new Error("Ba a samu transaction ɗin ba.");
    if(txRecord.referenceType==="debt_payment"){
      const debts=await getAllRecords("debts");const debt=debts.find(r=>Number(r.id)===Number(txRecord.referenceId));if(!debt)throw new Error("Ba a samu bashin da wannan biyan ya shafa ba.");
      const paid=Math.max(0,Number(debt.paidAmount||0)-Number(txRecord.amount||0));const balance=Number(debt.originalAmount||0)-paid;
      await runAtomicTransaction(["transactions","debts"],tx=>{tx.objectStore("transactions").delete(id);tx.objectStore("debts").put({...debt,paidAmount:paid,balance,status:balance===0?"Paid":paid>0?"Partly Paid":"Unpaid",updatedAt:new Date().toISOString()});});
    }else if(["adjustment","opening_balance"].includes(txRecord.referenceType)){
      await deleteRecord("transactions",id);
    }else throw new Error("Ba za a goge wannan transaction kai tsaye ba. Ka goge record ɗin asalin sa daga history.");
  }else throw new Error("Ba a yarda a goge wannan nau'in record kai tsaye ba.");
  if(typeof updateDashboard==="function")await updateDashboard();
  if(typeof displaySalesHistory==="function")await displaySalesHistory();
  if(typeof displayPurchaseHistory==="function")await displayPurchaseHistory();
  if(typeof displayExpenses==="function")await displayExpenses();
  if(typeof displayProducts==="function")await displayProducts();
  if(typeof refreshCashManagement==="function")await refreshCashManagement();
  if(typeof refreshDailySummaries==="function")await refreshDailySummaries();
}
function addHistoryDeleteButton(container,type,id,label){
  const button=document.createElement("button");button.type="button";button.textContent="Delete "+label;button.style.cssText="width:auto;padding:7px 10px;margin:6px 0 10px;background:#b42318;font-size:12px;";
  button.addEventListener("click",async()=>{if(!confirm("Kana tabbatar kana son goge wannan record? Za a mayar da stock da ledger idan ya dace."))return;try{await deleteBusinessHistory(type,id);alert("An goge record ɗin.");}catch(e){alert("Ba a goge ba: "+e.message);}});
  container.appendChild(button);
}
