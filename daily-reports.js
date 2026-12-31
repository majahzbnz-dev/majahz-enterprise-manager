// MAJAHZ daily business summaries. Stored separately from the cash ledger.
function localDateKey(value) {
  const date=value?new Date(value):new Date(); if(Number.isNaN(date.getTime()))return "";
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
function formatDailyMoney(value){return "₦"+(Number(value)||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});}
async function refreshDailySummaries(){
  const [sales,purchases,expenses,stored]=await Promise.all([getAllRecords("sales"),getAllRecords("purchases"),getAllRecords("expenses"),getAllRecords("dailySummaries")]);
  const keys=new Set([...sales,...purchases,...expenses].map(r=>localDateKey(r.date)).filter(Boolean));stored.forEach(r=>keys.add(r.dateKey));keys.add(localDateKey());
  for(const dateKey of keys){
    const s=sales.filter(r=>localDateKey(r.date)===dateKey),p=purchases.filter(r=>localDateKey(r.date)===dateKey),e=expenses.filter(r=>localDateKey(r.date)===dateKey);
    const totalSales=s.reduce((a,r)=>a+(Number(r.saleAmount)||0),0),grossProfit=s.reduce((a,r)=>a+(Number(r.profit)||0),0),totalExpenses=e.reduce((a,r)=>a+(Number(r.amount)||0),0),totalPurchases=p.reduce((a,r)=>a+(Number(r.totalCost)||0),0);
    const previous=stored.find(r=>r.dateKey===dateKey);
    await saveRecord("dailySummaries",{...(previous||{}),dateKey,totalSales,grossProfit,totalExpenses,netProfit:grossProfit-totalExpenses,totalPurchases,salesCount:s.length,purchaseCount:p.length,expenseCount:e.length,updatedAt:new Date().toISOString(),createdAt:previous?.createdAt||new Date().toISOString()});
  }
  await displayDailySummaries();
}
async function displayDailySummaries(){
  const list=document.getElementById("dailySummaryList");if(!list)return;
  const rows=(await getAllRecords("dailySummaries")).sort((a,b)=>b.dateKey.localeCompare(a.dateKey));list.innerHTML="";
  if(!rows.length){list.textContent="Babu rahoton rana tukuna.";return;}
  rows.forEach(r=>{
    const card=document.createElement("div");card.style.cssText="padding:12px;margin:10px 0;border:1px solid #dbe7df;border-radius:10px;background:#fff;";
    const h=document.createElement("strong");h.textContent=new Date(r.dateKey+"T00:00:00").toLocaleDateString("en-NG",{weekday:"short",day:"numeric",month:"short",year:"numeric"});
    const p=document.createElement("p");p.style.lineHeight="1.8";p.textContent="Total Sales: "+formatDailyMoney(r.totalSales)+" | Gross Profit: "+formatDailyMoney(r.grossProfit)+" | Expenses: "+formatDailyMoney(r.totalExpenses)+" | Net Profit: "+formatDailyMoney(r.netProfit)+" | Purchases: "+formatDailyMoney(r.totalPurchases)+" | Records: "+(r.salesCount||0)+" sales, "+(r.purchaseCount||0)+" purchases, "+(r.expenseCount||0)+" expenses";
    card.append(h,p);list.appendChild(card);
  });
}
document.addEventListener("DOMContentLoaded",()=>refreshDailySummaries().catch(e=>console.error("Daily summaries:",e)));
