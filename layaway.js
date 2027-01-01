// Customer layaway: payments are recorded immediately; stock is deducted only at collection.
(function(){
const $=id=>document.getElementById(id), money=n=>"₦"+Number(n||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
const ref=id=>"LAY-"+String(id).padStart(6,"0"), balance=p=>Math.max(0,Number(p.totalAmount)-Number(p.paidAmount||0));
const stock=p=>(p.unit||"Bag")==="Bag"?Number(p.stockInMudu??Number(p.quantity||0)*(Number(p.muduPerBag)||21)):Number(p.quantity||0);
const base=(p,q,u)=>(p.unit||"Bag")==="Bag"?Number(q)*(u==="Bag"?(Number(p.muduPerBag)||21):u==="Half Bag"?(Number(p.muduPerBag)||21)/2:u==="Quarter Bag"?(Number(p.muduPerBag)||21)/4:u==="Mudu"?1:.5):Number(q);
async function reserved(productId){return (await getAllRecords("layawayPlans")).filter(p=>Number(p.productId)===Number(productId)&&!["Collected","Cancelled"].includes(p.status)).reduce((s,p)=>s+Number(p.stockQuantity||0),0);}
async function products(){
 const all=(await getProducts()).filter(p=>!p.archived),sel=$("layawayProduct");if(!sel)return;window.__layawayProducts=all;sel.innerHTML='<option value="">Zaɓi kaya</option>';
 for(const p of all){const free=Math.max(0,stock(p)-await reserved(p.id)),o=document.createElement("option");o.value=p.id;o.textContent=p.name+" — Available "+(p.unit==="Bag"?free.toFixed(2)+" Mudu":free+" "+(p.unit||"Piece"));sel.appendChild(o);}unit();
}
function unit(){const p=window.__layawayProducts?.find(x=>Number(x.id)===Number($("layawayProduct")?.value)),s=$("layawayUnit");if(!s)return;const bag=(p?.unit||"Bag")==="Bag";s.innerHTML=bag?'<option>Bag</option><option>Half Bag</option><option>Quarter Bag</option><option>Mudu</option><option>Half Mudu</option>':'<option>'+((p?.unit)||"Piece")+'</option>';s.style.display=bag?"block":"none";$("layawayQuantityLabel").textContent=bag?"Quantity":"Quantity ("+(p?.unit||"Piece")+")";}
function paymentReceipt(p,pay){return {type:"LAYAWAY PAYMENT RECEIPT",date:pay.date,customerName:p.customerName,customerPhone:p.customerPhone,lines:[{name:p.productName+" ("+p.reference+")",quantity:p.quantity,unit:p.unit,amount:pay.amount}],total:p.totalAmount,paid:p.paidAmount,balance:balance(p),paymentMethod:pay.method,reference:pay.reference,invoiceTotal:p.totalAmount};}
async function print(data){if(typeof printMajahzReceipt==="function")await printMajahzReceipt(data);}
async function createPlan(d){
 const p=(await getProducts()).find(x=>Number(x.id)===Number(d.productId));if(!p)throw Error("Ba a samu kaya ba.");
 const q=Number(d.quantity),total=Number(d.total),paid=Number(d.paid||0),qty=base(p,q,d.unit);
 if(!d.name.trim()||!(q>0)||!(total>0)||paid<0||paid>total)throw Error("Duba customer, quantity, total da initial payment.");
 if(!["Cash","Transfer","POS"].includes(d.method))throw Error("Zaɓi hanyar biyan kuɗi.");
 if(qty+await reserved(p.id)>stock(p)+1e-9)throw Error("Stock ɗin da ya rage bai isa ba; an tanadi wani ga customers.");
 const now=new Date().toISOString(),plan={productId:p.id,productName:p.name,quantity:q,unit:d.unit,stockQuantity:qty,totalAmount:total,paidAmount:paid,customerName:d.name.trim(),customerPhone:d.phone,dueDate:d.due,notes:d.notes,status:paid>=total?"Ready for Collection":paid>0?"Partly Paid":"Awaiting Payment",payments:[],date:now,updatedAt:now};
 await runAtomicTransaction(["layawayPlans","transactions"],tx=>{const req=tx.objectStore("layawayPlans").add(plan);req.onsuccess=()=>{plan.id=req.result;plan.reference=ref(plan.id);if(paid>0){const pay={amount:paid,method:d.method,date:now,reference:plan.reference+"-P001"};plan.payments.push(pay);tx.objectStore("transactions").add({account:accountForPaymentMethod(d.method),direction:"in",amount:paid,category:"Layaway Payment",description:"Ajiyar kaya: "+p.name+" — "+plan.customerName,referenceType:"layaway_payment",referenceId:plan.id,date:now,receiptReference:pay.reference});}tx.objectStore("layawayPlans").put(plan);};});
 await print({type:"LAYAWAY AGREEMENT RECEIPT",date:now,customerName:plan.customerName,customerPhone:plan.customerPhone,lines:[{name:p.name,quantity:q,unit:d.unit,amount:total}],total,paid,balance:balance(plan),paymentMethod:paid?d.method:"Pending",reference:plan.reference});
 if(paid)await print(paymentReceipt(plan,plan.payments[0]));return plan;
}
async function payPlan(id,amount,method){
 const p=(await getAllRecords("layawayPlans")).find(x=>Number(x.id)===Number(id));if(!p||["Collected","Cancelled"].includes(p.status))throw Error("Ba a samu ajiyar da za a iya biya ba.");
 const n=Number(amount);if(!(n>0)||n>balance(p)+.001||!["Cash","Transfer","POS"].includes(method))throw Error("Adadin ko hanyar biyan kuɗi ba su dace ba.");
 const now=new Date().toISOString(),u={...p,payments:[...(p.payments||[])],updatedAt:now},seq=u.payments.length+1,pay={amount:n,method,date:now,reference:p.reference+"-P"+String(seq).padStart(3,"0")};
 u.payments.push(pay);u.paidAmount=Number(p.paidAmount||0)+n;u.status=balance(u)<=.001?"Ready for Collection":"Partly Paid";
 await runAtomicTransaction(["layawayPlans","transactions"],tx=>{tx.objectStore("layawayPlans").put(u);tx.objectStore("transactions").add({account:accountForPaymentMethod(method),direction:"in",amount:n,category:"Layaway Payment",description:"Ajiyar kaya: "+p.productName+" — "+p.customerName,referenceType:"layaway_payment",referenceId:p.id,date:now,receiptReference:pay.reference});});
 await print(paymentReceipt(u,pay));return u;
}
async function collect(p){
 if(balance(p)>.001)throw Error("Sai an gama biya kafin karɓar kaya. Ragowa: "+money(balance(p)));
 const product=(await getProducts()).find(x=>Number(x.id)===Number(p.productId));if(!product||Number(p.stockQuantity)>stock(product)+1e-9)throw Error("Stock bai isa ba; a bincika stock kafin miƙawa.");
 const left=stock(product)-Number(p.stockQuantity),updated=(product.unit||"Bag")==="Bag"?{...product,stockInMudu:left,quantity:left/(Number(product.muduPerBag)||21)}:{...product,quantity:left};
 const cost=(product.unit||"Bag")==="Bag"?Number(product.costPrice||0)/(Number(product.muduPerBag)||21)*p.stockQuantity:Number(product.costPrice||0)*p.stockQuantity,now=new Date().toISOString();
 const sale={productId:product.id,productName:product.name,quantity:p.quantity,unit:p.unit,quantityMudu:(product.unit||"Bag")==="Bag"?p.stockQuantity:null,saleAmount:p.totalAmount,costAmount:cost,profit:p.totalAmount-cost,paymentMethod:"Layaway",customerName:p.customerName,customerPhone:p.customerPhone,initialDeposit:p.totalAmount,date:now,layawayId:p.id};
 const u={...p,status:"Collected",collectedAt:now,updatedAt:now};
 await runAtomicTransaction(["products","sales","layawayPlans"],tx=>{tx.objectStore("products").put(updated);const req=tx.objectStore("sales").add(sale);req.onsuccess=()=>{u.saleId=req.result;tx.objectStore("layawayPlans").put(u);};});
 await print({type:"LAYAWAY COLLECTION RECEIPT",date:now,customerName:p.customerName,customerPhone:p.customerPhone,lines:[{name:p.productName,quantity:p.quantity,unit:p.unit,amount:p.totalAmount}],total:p.totalAmount,paid:p.totalAmount,balance:0,paymentMethod:"Fully Paid",reference:p.reference+"-COLLECT"});
}
async function render(){
 const list=$("layawayHistory");if(!list)return;const all=(await getAllRecords("layawayPlans")).sort((a,b)=>new Date(b.updatedAt||b.date)-new Date(a.updatedAt||a.date)),active=all.filter(p=>!["Collected","Cancelled"].includes(p.status));
 $("layawayActiveCount").textContent=active.length;$("layawayOutstandingTotal").textContent=money(active.reduce((s,p)=>s+balance(p),0));list.innerHTML="";
 if(!all.length){list.textContent="Babu ajiyar kaya tukuna.";return;}
 all.forEach(p=>{const card=document.createElement("div");card.className="layaway-record";const h=document.createElement("strong");h.textContent=p.customerName+" — "+p.productName;const meta=document.createElement("p");meta.textContent=p.reference+" | "+new Date(p.date).toLocaleString("en-NG")+" | "+p.status;const sum=document.createElement("p");sum.textContent="Total "+money(p.totalAmount)+" | Paid "+money(p.paidAmount)+" | Balance "+money(balance(p));const details=document.createElement("details"),s=document.createElement("summary");s.textContent="Cikakken bayani da dukkan receipts";details.appendChild(s);const info=document.createElement("p");info.textContent="Phone: "+(p.customerPhone||"—")+" | Qty: "+p.quantity+" "+p.unit+" | Due: "+(p.dueDate||"—")+" | Notes: "+(p.notes||"—")+" | Updated: "+new Date(p.updatedAt||p.date).toLocaleString("en-NG");details.appendChild(info);
 (p.payments||[]).forEach(pay=>{const row=document.createElement("div");row.className="layaway-payment";const t=document.createElement("span");t.textContent=pay.reference+" | "+new Date(pay.date).toLocaleString("en-NG")+" | "+money(pay.amount)+" | "+pay.method;const b=document.createElement("button");b.type="button";b.className="layaway-small-btn";b.textContent="Reprint receipt";b.onclick=()=>print(paymentReceipt(p,pay));row.append(t,b);details.appendChild(row);});
 const actions=document.createElement("div");actions.className="layaway-actions";
 if(p.status==="Ready for Collection"){const b=document.createElement("button");b.textContent="Confirm Collection & Print";b.onclick=async()=>{if(!confirm("Ka tabbatar "+p.customerName+" ya karɓi "+p.productName+"? Za a cire shi daga stock."))return;try{await collect(p);await refresh();alert("An miƙa kaya kuma an sabunta stock.");}catch(e){alert(e.message);}};actions.appendChild(b);}
 if(!["Collected","Cancelled"].includes(p.status)&&Number(p.paidAmount||0)===0){const b=document.createElement("button");b.className="layaway-cancel";b.textContent="Cancel";b.onclick=async()=>{if(!confirm("A soke wannan ajiyar?"))return;await saveRecord("layawayPlans",{...p,status:"Cancelled",updatedAt:new Date().toISOString()});await refresh();};actions.appendChild(b);}
 card.append(h,meta,sum,details,actions);list.appendChild(card);});
}
async function refresh(){await render();await products();if(typeof displayProducts==="function")await displayProducts();if(typeof displaySalesProducts==="function")await displaySalesProducts();if(typeof updateDashboard==="function")await updateDashboard();if(typeof refreshCashManagement==="function")await refreshCashManagement();}
$("layawayProduct")?.addEventListener("change",unit);
$("layawayForm")?.addEventListener("submit",async function(e){e.preventDefault();try{const p=await createPlan({productId:$("layawayProduct").value,quantity:$("layawayQuantity").value,unit:$("layawayUnit").value,total:$("layawayTotal").value,paid:$("layawayInitialPayment").value,name:$("layawayCustomer").value,phone:$("layawayPhone").value,due:$("layawayDueDate").value,notes:$("layawayNotes").value,method:$("layawayMethod").value});this.reset();$("layawayInitialPayment").value="0";await refresh();alert("An buɗe ajiyar "+p.reference+". Ragowa: "+money(balance(p)));}catch(e){alert("Ba a adana ba: "+e.message);}});
$("layawayPaymentForm")?.addEventListener("submit",async function(e){e.preventDefault();try{const p=await payPlan($("layawayPaymentPlan").value,$("layawayPaymentAmount").value,$("layawayPaymentMethod").value);this.reset();await refresh();alert("An karɓi kuɗi. Ragowa: "+money(balance(p))+(p.status==="Ready for Collection"?" — Kaya ya shirya!":""));}catch(e){alert("Ba a karɓi kuɗin ba: "+e.message);}});
$("layawayHistorySearch")?.addEventListener("input",()=>{const q=$("layawayHistorySearch").value.toLowerCase();document.querySelectorAll(".layaway-record").forEach(c=>c.style.display=c.textContent.toLowerCase().includes(q)?"block":"none");});
document.addEventListener("DOMContentLoaded",refresh);refresh();
})();