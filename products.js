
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
    details.textContent = "Stock: " + stock.toLocaleString("en-NG") + " " + unit +
      " | Low-stock alert: " + threshold.toLocaleString("en-NG") + " " + unit +
      " | Cost: ₦" + Number(product.costPrice || 0).toLocaleString("en-NG") +
      " | Selling: ₦" + Number(product.sellingPrice || 0).toLocaleString("en-NG");
    item.append(heading, details);
    list.appendChild(item);
  });
}

document.getElementById("productForm").addEventListener("submit", async function(event) {
  event.preventDefault();

  try {
    await addProduct({
      name: document.getElementById("productName").value,
      category: document.getElementById("productCategory").value,
      quantity: document.getElementById("productQuantity").value,
      unit: document.getElementById("productUnit").value,
      muduPerBag: document.getElementById("muduPerBag").value,
      costPrice: document.getElementById("productCost").value,
      sellingPrice: document.getElementById("productSelling").value,
      lowStockThreshold: document.getElementById("productLowStockThreshold").value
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
