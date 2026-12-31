
async function addProduct(product) {
  if (!product.name || !product.name.trim()) {
    throw new Error("Shigar da sunan kaya.");
  }

  const quantity = Number(product.quantity) || 0;
  const unit = product.unit || "Bag";
  const muduPerBag = Number(product.muduPerBag) || 21;

  const record = {
    name: product.name.trim(),
    category: product.category || "Other",
    quantity,
    unit,
    muduPerBag,
    stockInMudu: unit === "Bag" ? quantity * muduPerBag : null,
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
  return deleteRecord("products", Number(id));
}

async function displayProducts() {
  const products = await getProducts();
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
    item.className = "product-stock-card";\n    item.style.cssText = "padding:14px;margin:10px 0;border:1px solid " + status.border + ";border-left:6px solid " + status.color + ";border-radius:12px;background:" + status.background + ";box-shadow:0 2px 8px #0000000c;";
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
    details.textContent = "Added: " + new Date(product.createdAt || Date.now()).toLocaleDateString("en-NG") + " | Stock: " + stock.toLocaleString("en-NG") + " " + unit +
      " | Low-stock alert: " + threshold.toLocaleString("en-NG") + " " + unit +
      " | Cost: ₦" + Number(product.costPrice || 0).toLocaleString("en-NG") +
      " | Selling: ₦" + Number(product.sellingPrice || 0).toLocaleString("en-NG");
    item.append(heading, details);
    const photoLabel=document.createElement("label"); photoLabel.textContent=product.photo?"Change product photo":"Add product photo"; photoLabel.style.cssText="display:block;margin-top:8px;font-size:12px;";
    const photoInput=document.createElement("input"); photoInput.type="file"; photoInput.accept="image/*"; photoInput.style.cssText="font-size:12px;padding:5px;margin-top:4px;";
    photoInput.addEventListener("change",async()=>{const file=photoInput.files&&photoInput.files[0];if(!file)return;try{const photo=await compressProductPhoto(file);await saveRecord("products",{...product,photo});await displayProducts();}catch(e){alert("Photo error: "+e.message);}});
    item.append(photoLabel,photoInput);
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
