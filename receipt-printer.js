// MAJAHZ MX06 Bluetooth thermal receipt printing (Web Bluetooth / ESC-POS)
(function () {
  const SERVICE_UUIDS = ["0000ffe0-0000-1000-8000-00805f9b34fb", "000018f0-0000-1000-8000-00805f9b34fb"];
  const CHARACTERISTIC_UUIDS = ["0000ffe1-0000-1000-8000-00805f9b34fb", "00002af1-0000-1000-8000-00805f9b34fb"];
  let device = null, characteristic = null;
  const pendingReceipts = [];
  const encoder = new TextEncoder();
  const money = value => "NGN " + Number(value || 0).toLocaleString("en-NG", {minimumFractionDigits:2, maximumFractionDigits:2});
  const status = message => { const el=document.getElementById("printerStatus"); if(el) el.textContent=message; };
  async function findCharacteristic(server) {
    for (const serviceId of SERVICE_UUIDS) {
      try {
        const service = await server.getPrimaryService(serviceId);
        for (const charId of CHARACTERISTIC_UUIDS) {
          try { return await service.getCharacteristic(charId); } catch (_) {}
        }
        const chars = await service.getCharacteristics();
        const writable = chars.find(c => c.properties.writeWithoutResponse || c.properties.write);
        if (writable) return writable;
      } catch (_) {}
    }
    throw new Error("Ba a gano ESC/POS Bluetooth service ba. MX06 firmware ɗin na iya amfani da wata hanya dabam.");
  }
  async function connect() {
    if (!navigator.bluetooth) throw new Error("Wannan browser bai tallafa wa Web Bluetooth ba. Yi amfani da Google Chrome.");
    device = await navigator.bluetooth.requestDevice({filters:[{namePrefix:"MX06"}], optionalServices:SERVICE_UUIDS});
    device.addEventListener("gattserverdisconnected", () => { characteristic=null; status("MX06 ya yanke haɗi. Ka sake haɗawa."); });
    const server = await device.gatt.connect();
    characteristic = await findCharacteristic(server);
    status("An haɗa da " + (device.name || "MX06") + ". Ready to print.");
    while (pendingReceipts.length) await sendReceipt(pendingReceipts.shift());
  }
  async function writeBytes(bytes) {
    if (!characteristic) throw new Error("Ba a haɗa printer ba.");
    const chunkSize = 180;
    for (let i=0;i<bytes.length;i+=chunkSize) {
      const chunk=bytes.slice(i,i+chunkSize);
      if (characteristic.writeValueWithoutResponse && characteristic.properties.writeWithoutResponse) await characteristic.writeValueWithoutResponse(chunk);
      else await characteristic.writeValue(chunk);
      await new Promise(resolve=>setTimeout(resolve,35));
    }
  }
  function receiptText(data, copyLabel) {
    const date = new Date(data.date || Date.now()).toLocaleString("en-NG");
    const lines = [
      "\x1B\x40", "\x1B\x61\x01", "MAJAHZ AGROVET & POULTRY FEED\n",
      "ENTERPRISE\n", "--------------------------------\n", String(data.type || "SALES RECEIPT") + "\n",
      copyLabel + "\n", "--------------------------------\n", "Ref: " + (data.reference || "-") + "\n",
      "Date: " + date + "\n", "Customer: " + (data.customerName || "Walk-in Customer") + "\n"
    ];
    if (data.customerPhone) lines.push("Phone: " + data.customerPhone + "\n");
    lines.push("--------------------------------\n");
    (data.lines || []).forEach(line => lines.push(String(line.name) + "\n" + line.quantity + " " + line.unit + "  " + money(line.amount) + "\n"));
    lines.push("--------------------------------\n","Total: " + money(data.total) + "\n","Paid: " + money(data.paid) + "\n","Balance: " + money(data.balance) + "\n");
    if (data.originalDebt != null) lines.push("Original debt: " + money(data.originalDebt) + "\n");
    lines.push("Payment: " + (data.paymentMethod || "-") + "\n","--------------------------------\n","Thank you for your patronage!\n","\n\n\n","\x1D\x56\x00");
    return lines.join("");
  }
  async function sendReceipt(data) {
    const first = encoder.encode(receiptText(data, "CUSTOMER COPY"));
    const second = encoder.encode(receiptText(data, "DUPLICATE COPY"));
    const combined = new Uint8Array(first.length + second.length);
    combined.set(first); combined.set(second, first.length);
    await writeBytes(combined);
  }
  window.printMajahzReceipt = async data => {
    if (!characteristic || !device?.gatt?.connected) {
      pendingReceipts.push(data);
      status("An ajiye receipt. Ka danna Connect / Pair MX06 domin buga shi.");
      alert("An ajiye receipt ɗin wannan ciniki. Ka haɗa MX06 domin buga Customer Copy da Duplicate Copy.");
      return false;
    }
    try { await sendReceipt(data); status("An aika receipt biyu zuwa MX06."); return true; }
    catch (error) { pendingReceipts.push(data); status("Printing ya kasa: " + error.message); alert("An ajiye receipt ɗin domin sake bugawa. " + error.message); return false; }
  };
  document.getElementById("connectReceiptPrinter")?.addEventListener("click", async () => {
    try { await connect(); } catch (error) { status("Ba a haɗa ba: " + error.message); alert("Printer connection: " + error.message); }
  });
  document.getElementById("disconnectReceiptPrinter")?.addEventListener("click", () => {
    if (device?.gatt?.connected) device.gatt.disconnect();
    characteristic=null; status("An cire haɗin printer.");
  });
})();