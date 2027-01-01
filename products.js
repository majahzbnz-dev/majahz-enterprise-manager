
async function addProduct(product) {
  if (!product.name || !product.name.trim()) {
    throw new Error("Shigar da sunan kaya.");
  }

  const quantity = Number(product.quantity) || 0;
  const unit = product.unit || "Bag";
  const muduPerBag = Number(product.muduPerBag) || 21;
  const entryUnit = product.entryUnit || (unit === "Bag" ? "Bag" : unit);
  const feedFactor = { "Bag": muduPerBag, "Half Bag": muduPerBag / 2, "Quarter Bag": muduPerBag / 4, "Mudu": 1, "Half Mudu": 0.5 };
  const stockInMudu = unit === "Bag" ? quantity * (feedFactor[entryUnit] || muduPerBag) : null;

  const record = {
    name: product.name.trim(),
    category: product.category || "Other",
    quantity: unit === "Bag" ? stockInMudu / muduPerBag : quantity,
    unit,
    muduPerBag,
    stockInMudu,
    costPrice: Number(product.costPrice) || 0,
    sellingPrice: Number(product.sellingPrice) || 0,
    lowStockThreshold: Math.max(0, Number(product.lowStockThreshold ?? 5)),
    photo: product.photo || "",
    createdAt: new Date().toISOString()
  };

  return saveRecord("products", record);
}

async function getProducts() {
  return getAllRecords("products");
}

async function removeProduct(id) {
  const products = await getProducts();
  const product = products.find(item => Number(item.id) === Number(id));
  if (!product) throw new Error("Ba a samu wannan kaya ba.");
  // Keep the product record so older sales and purchases remain linked and auditable.
  return saveRecord("products", {
    ...product,
    archived: true,
    archivedAt: new Date().toISOString()
  });
}

async function addStockDirectly(productId, amount) {
  const products = await getProducts();
  const product = products.find(item => Number(item.id) === Number(productId) && !item.archived);
  if (!product) throw new Error("Ba a samu wannan kaya ba.");
  const added = Number(amount);
  if (!Number.isFinite(added) || added <= 0) throw new Error("Shigar da adadin kaya mai inganci.");
  const isBag = (product.unit || "Bag") === "Bag";
  const currentStock = isBag
    ? Number(product.stockInMudu ?? Number(product.quantity || 0) * (Number(product.muduPerBag) || 21))
    : Number(product.quantity || 0);
  const now = new Date().toISOString();
  const updated = {
    ...product,
    quantity: isBag ? (currentStock + added) / (Number(product.muduPerBag) || 21) : currentStock + added,
    ...(isBag ? { stockInMudu: currentStock + added } : {}),
    stockAdjustments: [
      ...(Array.isArray(product.stockAdjustments) ? product.stockAdjustments : []),
      { type: "add", quantity: added, unit: isBag ? "Mudu" : (product.unit || "Piece"), date: now, method: "Direct stock update" }
    ]
  };
  await saveRecord("products", updated);
  return { stock: currentStock + added, unit: isBag ? "Mudu" : (product.unit || "Piece") };
}

async function displayProducts() {
  const products = (await getProducts()).filter(product => !product.archived);
  const list = document.getElementById("productList");
  list.innerHTML = "";
  if (!products.length) {
    list.textContent = "No products added yet.";
    return;
  }

  products.forEach(product => {
    const isBag = (product.unit || "Bag") === "Bag";
    const unit = isBag ? "Mudu" : (product.unit || "Piece");
    const stock = isBag
      ? Number(product.stockInMudu ?? Number(product.quantity || 0) * (Number(product.muduPerBag) || 21))
      : Number(product.quantity || 0);
    const threshold = Math.max(0, Number(product.lowStockThreshold ?? 5));
    const status = stock <= 0
      ? { label: "OUT OF STOCK", color: "#b42318", background: "#fee4e2", border: "#fda29b" }
      : stock <= threshold
        ? { label: "LOW STOCK", color: "#854d0e", background: "#fef0c7", border: "#facc15" }
        : { label: "IN STOCK", color: "#067647", background: "#ecfdf3", border: "#abefc6" };

    const item = document.createElement("div");
    item.className = "product-stock-card";
    item.style.cssText = "padding:14px;margin:10px 0;border:1px solid " + status.border + ";border-left:6px solid " + status.color + ";border-radius:12px;background:" + status.background + ";box-shadow:0 2px 8px #0000000c;";
    if (product.photo) { const photo=document.createElement("img"); photo.src=product.photo; photo.alt=product.name; photo.style.cssText="width:100%;height:130px;object-fit:contain;border-radius:9px;background:#fff;margin-bottom:8px;"; item.appendChild(photo); }
    const heading = document.createElement("div");
    heading.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;";
    const name = document.createElement("strong");
    name.textContent = product.name;
    name.style.color = "#18352a";
    const badge = document.createElement("span");
    badge.textContent = status.label;
    badge.style.cssText = "font-size:11px;font-weight:700;letter-spacing:.4px;color:" + status.color + ";";
    heading.append(name, badge);

    const details = document.createElement("p");
    details.style.cssText = "margin:10px 0 0;line-height:1.7;color:#344b40;";
    const bags = isBag ? Math.floor(stock / (Number(product.muduPerBag) || 21) + 1e-9) : 0;
    const looseMudu = isBag ? stock - bags * (Number(product.muduPerBag) || 21) : 0;
    const stockText = isBag ? bags + " Full Bag(s) + " + Number(looseMudu.toFixed(2)).toLocaleString("en-NG") + " Mudu" : stock.toLocaleString("en-NG") + " " + unit;
    details.textContent = "Added: " + new Date(product.createdAt || Date.now()).toLocaleDateString("en-NG") + " | Stock: " + stockText +
      " | Total: " + stock.toLocaleString("en-NG") + " " + unit + 
      " | Low-stock alert: " + threshold.toLocaleString("en-NG") + " " + unit +
      " | Cost: ₦" + Number(product.costPrice || 0).toLocaleString("en-NG") +
      " | Selling: ₦" + Number(product.sellingPrice || 0).toLocaleString("en-NG");
    item.append(heading, details);
    const photoLabel=document.createElement("label"); photoLabel.textContent=product.photo?"Change product photo":"Add product photo"; photoLabel.style.cssText="display:block;margin-top:8px;font-size:12px;";
    const photoInput=document.createElement("input"); photoInput.type="file"; photoInput.accept="image/*"; photoInput.style.cssText="font-size:12px;padding:5px;margin-top:4px;";
    photoInput.addEventListener("change",async()=>{const file=photoInput.files&&photoInput.files[0];if(!file)return;try{const photo=await compressProductPhoto(file);await saveRecord("products",{...product,photo});await displayProducts();}catch(e){alert("Photo error: "+e.message);}});
    item.append(photoLabel,photoInput);

    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;justify-content:flex-end;margin-top:12px;";
    const addStockButton = document.createElement("button");
    addStockButton.type = "button";
    addStockButton.textContent = "＋ Add Stock";
    addStockButton.style.cssText = "width:auto;min-width:112px;padding:9px 14px;background:#123c2c;color:#fff;border:0;border-radius:8px;font-weight:700;font-size:13px;";
    addStockButton.addEventListener("click", async () => {
      const unitName = isBag ? "Bag / Half Bag / Quarter Bag / Mudu / Half Mudu" : (product.unit || "Piece");
      const entered = prompt("Shigar da adadin stock da kake son ƙarawa cikin " + product.name + ":");
      if (entered === null) return;
      const amount = Number(entered);
      const selectedUnit = isBag ? (prompt("Zaɓi unit: Bag, Half Bag, Quarter Bag, Mudu ko Half Mudu", "Mudu") || "Mudu") : (product.unit || "Piece");
      const factors = { "Bag": Number(product.muduPerBag) || 21, "Half Bag": (Number(product.muduPerBag) || 21) / 2, "Quarter Bag": (Number(product.muduPerBag) || 21) / 4, "Mudu": 1, "Half Mudu": 0.5 };
      const stockAmount = isBag ? amount * (factors[selectedUnit] || 0) : amount;
      if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(stockAmount) || stockAmount <= 0) {
        alert("Shigar da adadi mai inganci wanda ya fi sifili.");
        return;
      }
      try {
        const result = await addStockDirectly(product.id, stockAmount);
        await displayProducts();
        if (typeof displaySalesProducts === "function") await displaySalesProducts();
        if (typeof updateDashboard === "function") await updateDashboard();
        alert("An ƙara stock cikin nasara. Sabon stock: " + result.stock.toLocaleString("en-NG") + " " + result.unit + ".");
      } catch (error) {
        alert("Ba a iya ƙara stock ba: " + error.message);
      }
    });
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.textContent = "Delete Product";
    deleteButton.setAttribute("aria-label", "Delete " + product.name);
    deleteButton.style.cssText = "width:auto;min-width:112px;padding:9px 14px;background:#b42318;color:#fff;border:0;border-radius:8px;font-weight:700;font-size:13px;";
    deleteButton.addEventListener("click", async () => {
      const confirmed = confirm(
        "Kana tabbatar kana son cire \"" + product.name + "\" daga Products & Stock?\n\n" +
        "Ba za a sake nuna shi a stock ko wajen sabon sale/purchase ba. " +
        "Tsoffin tarihin saye da sayarwa za su ci gaba da kasancewa."
      );
      if (!confirmed) return;
      try {
        await removeProduct(product.id);
        await displayProducts();
        if (typeof displaySalesProducts === "function") await displaySalesProducts();
        if (typeof displayPurchaseProducts === "function") await displayPurchaseProducts();
        if (typeof updateDashboard === "function") await updateDashboard();
        alert("An cire kayan daga jerin Products & Stock. Tarihin kasuwancinsa yana nan.");
      } catch (error) {
        alert("Ba a iya cire kayan ba: " + error.message);
      }
    });
    actions.style.justifyContent = "space-between";
    actions.flexWrap = "wrap";
    actions.gap = "8px";
    actions.append(addStockButton, deleteButton);
    item.appendChild(actions);
    list.appendChild(item);
  });
}

async function compressProductPhoto(file) { if(!file.type.startsWith("image/"))throw new Error("Zaɓi hoto mai inganci."); if(file.size>12*1024*1024)throw new Error("Hoton ya yi girma. Zaɓi ƙasa da 12MB."); const img=await createImageBitmap(file); const scale=Math.min(1,900/Math.max(img.width,img.height)); const canvas=document.createElement("canvas");canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);return canvas.toDataURL("image/jpeg",0.78); }

document.getElementById("productForm").addEventListener("submit", async function(event) {
  event.preventDefault();

  try {
    const photoFile=document.getElementById("productPhoto")?.files?.[0];
    const photo=photoFile?await compressProductPhoto(photoFile):"";
    await addProduct({
      name: document.getElementById("productName").value,
      category: document.getElementById("productCategory").value,
      quantity: document.getElementById("productQuantity").value,
      unit: document.getElementById("productUnit").value,
      entryUnit: document.getElementById("productQuantityUnit")?.value,
      muduPerBag: document.getElementById("muduPerBag").value,
      costPrice: document.getElementById("productCost").value,
      sellingPrice: document.getElementById("productSelling").value,
      lowStockThreshold: document.getElementById("productLowStockThreshold").value,
      photo
    });

    this.reset();
    document.getElementById("muduPerBag").value = 21;
    document.getElementById("productLowStockThreshold").value = 5;

    await displayProducts();
    alert("Product saved successfully!");
  } catch (error) {
    alert("Error: " + error.message);
  }
});

displayProducts();
