// MAJAHZ MX06 Fun Print-compatible BLE receipt printing.
// MX06 cat-printer family uses the 0xAE30 / 0xAE01 BLE service and
// the Fun Print "51 78" V5G packet protocol (not generic ESC/POS).
(function () {
  const SERVICE_UUID = "0000ae30-0000-1000-8000-00805f9b34fb";
  const WRITE_UUID = "0000ae01-0000-1000-8000-00805f9b34fb";
  const NOTIFY_UUID = "0000ae02-0000-1000-8000-00805f9b34fb";
  const WIDTH = 384;
  let device = null, characteristic = null, notifyCharacteristic = null;
  let flowPaused = false, resumeFlow = null;
  const pendingReceipts = [];
  const encoder = new TextEncoder();
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const money = value => "NGN " + Number(value || 0).toLocaleString("en-NG", {minimumFractionDigits:2, maximumFractionDigits:2});
  const status = message => { const el=document.getElementById("printerStatus"); if(el) el.textContent=message; };

  const CRC_TABLE = new Uint8Array(256).map((_, n) => {
    let c=n;
    for(let i=0;i<8;i++) c=c&0x80?((c<<1)^0x07)&0xff:(c<<1)&0xff;
    return c;
  });
  function crc8(bytes) {
    let c=0;
    for(const b of bytes) c=CRC_TABLE[(c^b)&0xff];
    return c;
  }
  function packet(command, data) {
    return [0x51,0x78,command,0x00,data.length&0xff,(data.length>>8)&0xff,...data,crc8(data),0xff];
  }
  const le16 = n => [n&0xff,(n>>8)&0xff];
  const commands = {
    status:()=>packet(0xa3,[0x00]),
    density:()=>packet(0xf2,[0x01,180]),
    quality:()=>packet(0xa4,[0x34]),
    latticeStart:()=>packet(0xa6,[0xaa,0x55,0x17,0x38,0x44,0x5f,0x5f,0x5f,0x44,0x38,0x2c]),
    latticeEnd:()=>packet(0xa6,[0xaa,0x55,0x17,0,0,0,0,0,0,0,0x17]),
    energy:()=>packet(0xaf,le16(15000)),
    imageMode:()=>packet(0xbe,[0x00]),
    speed:()=>packet(0xbd,[10]),
    feed:()=>packet(0xa1,le16(48))
  };

  function wrapText(ctx, text, maxWidth) {
    const words=String(text).split(/\s+/);
    const lines=[]; let line="";
    for(const word of words) {
      const test=line?line+" "+word:word;
      if(line && ctx.measureText(test).width>maxWidth) { lines.push(line); line=word; }
      else line=test;
    }
    if(line) lines.push(line);
    return lines;
  }
  // Tiny single-stroke chicken outline: no filled areas or raster logo.
  function drawChickenSketch(ctx, centerX, topY) {
    ctx.save();
    ctx.strokeStyle="#000";
    ctx.lineWidth=1.15;
    ctx.lineCap="round";
    ctx.lineJoin="round";
    ctx.beginPath();
    // body and neck
    ctx.moveTo(centerX-17,topY+23);
    ctx.bezierCurveTo(centerX-17,topY+15,centerX-9,topY+11,centerX+1,topY+13);
    ctx.bezierCurveTo(centerX+9,topY+14,centerX+14,topY+20,centerX+12,topY+26);
    ctx.bezierCurveTo(centerX+8,topY+31,centerX-8,topY+31,centerX-15,topY+27);
    ctx.moveTo(centerX+5,topY+14);
    ctx.bezierCurveTo(centerX+4,topY+8,centerX+6,topY+4,centerX+11,topY+4);
    // head, beak and comb
    ctx.arc(centerX+12,topY+7,4,Math.PI*1.5,Math.PI*0.45,false);
    ctx.moveTo(centerX+15,topY+7);ctx.lineTo(centerX+21,topY+9);ctx.lineTo(centerX+15,topY+11);
    ctx.moveTo(centerX+9,topY+3);ctx.lineTo(centerX+8,topY);ctx.lineTo(centerX+12,topY+2);ctx.lineTo(centerX+15,topY);
    // wing, tail and legs
    ctx.moveTo(centerX-5,topY+18);ctx.quadraticCurveTo(centerX+3,topY+15,centerX+7,topY+23);
    ctx.moveTo(centerX-16,topY+22);ctx.lineTo(centerX-22,topY+17);ctx.lineTo(centerX-20,topY+25);
    ctx.moveTo(centerX-4,topY+29);ctx.lineTo(centerX-5,topY+34);ctx.moveTo(centerX-9,topY+34);ctx.lineTo(centerX-1,topY+34);
    ctx.moveTo(centerX+7,topY+29);ctx.lineTo(centerX+8,topY+34);ctx.moveTo(centerX+4,topY+34);ctx.lineTo(centerX+12,topY+34);
    ctx.stroke();
    // eye is a tiny dot, not a filled graphic
    ctx.beginPath();ctx.arc(centerX+13,topY+6,0.65,0,Math.PI*2);ctx.stroke();
    ctx.restore();
  }
  async function makeCopyCanvas(data, copyLabel) {
    const rows=[];
    const add=(text, size=17, bold=false, gap=0, align="left")=>rows.push({text:String(text),size,bold,gap,align});
    add("MAJAHZ AGROVET & POULTRY FEED",19,true,2,"center");
    add("ENTERPRISE",17,true,3,"center");
    add("SHOP NO. 99 BAKIN KASUWA HUNKUYI",14,true,2,"center");
    add("Contact: 0703 618 1843 | 0812 597 5905",13,false,2,"center");
    add("Sales Manager: Hussaini Zubairu Lawal",13,true,5,"center");
    add("--------------------------------",16,false,3);
    add(data.type || "SALES RECEIPT",18,true,2,"center");
    add(copyLabel,17,true,5,"center");
    add("--------------------------------",16,false,3);
    add("Ref: "+(data.reference||"-"));
    add("Date: "+new Date(data.date||Date.now()).toLocaleString("en-NG"));
    add("Customer: "+(data.customerName||"Walk-in Customer"));
    if(data.customerPhone) add("Phone: "+data.customerPhone);
    add("--------------------------------",16,false,3);
    (data.lines||[]).forEach(line=>{
      add(line.name,17,true,0);
      add(String(line.quantity)+" "+String(line.unit)+"    "+money(line.amount),16,false,3);
    });
    add("--------------------------------",16,false,3);
    add("Total: "+money(data.total),18,true,2);
    add("Paid: "+money(data.paid),17,false,1);
    add("Balance: "+money(data.balance),17,true,2);
    if(data.invoiceTotal!=null) add("Invoice total: "+money(data.invoiceTotal),16,false,1);
    if(data.originalDebt!=null) add("Original debt: "+money(data.originalDebt),16,false,1);
    add("Payment: "+(data.paymentMethod||"-"),16,false,3);
    add("--------------------------------",16,false,3);
    add("Thank you for your patronage!",16,true,3,"center");
    const probe=document.createElement("canvas").getContext("2d");
    let height=12;
    for(const row of rows) {
      probe.font=(row.bold?"bold ":"")+row.size+"px Arial, sans-serif";
      const wrapped=wrapText(probe,row.text,WIDTH-24);
      height += wrapped.length*(row.size+6)+row.gap;
    }
    height += 48;
    const canvas=document.createElement("canvas");
    canvas.width=WIDTH; canvas.height=height;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.fillStyle="#fff"; ctx.fillRect(0,0,WIDTH,height);
    let y=8;
    drawChickenSketch(ctx,WIDTH/2,y);
    y+=44;
    ctx.fillStyle="#000"; ctx.textBaseline="top";
    for(const row of rows) {
      ctx.font=(row.bold?"bold ":"")+row.size+"px Arial, sans-serif";
      const wrapped=wrapText(ctx,row.text,WIDTH-24);
      for(const line of wrapped) {
        const x=row.align==="center"?(WIDTH-ctx.measureText(line).width)/2:12;
        ctx.fillText(line,x,y);
        y+=row.size+6;
      }
      y+=row.gap;
    }
    return canvas;
  }
  function packRow(bits,y) {
    const row=new Array(WIDTH/8).fill(0);
    for(let x=0;x<WIDTH;x++) if(bits[y*WIDTH+x]) row[x>>3]|=1<<(x&7);
    return row;
  }
  function buildJob(canvas) {
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    const pixels=ctx.getImageData(0,0,WIDTH,canvas.height).data;
    const bits=new Uint8Array(WIDTH*canvas.height);
    for(let i=0;i<bits.length;i++) {
      const p=i*4;
      const luminance=(pixels[p]*299+pixels[p+1]*587+pixels[p+2]*114)/1000;
      bits[i]=luminance<185?1:0;
    }
    const out=[
      ...commands.density(),...commands.status(),...commands.quality(),
      ...commands.latticeStart(),...commands.energy(),...commands.imageMode(),...commands.speed()
    ];
    for(let y=0;y<canvas.height;y++) out.push(...packet(0xa2,packRow(bits,y)));
    out.push(...commands.speed(),...commands.feed(),...commands.feed(),
      ...commands.latticeEnd(),...commands.status(),...commands.status());
    return Uint8Array.from(out);
  }
  function onPrinterNotification(event) {
    const value=event.target.value;
    const hex=Array.from(new Uint8Array(value.buffer,value.byteOffset,value.byteLength))
      .map(b=>b.toString(16).padStart(2,"0")).join("");
    if(hex==="5178ae0101001070ff") { flowPaused=true; return; }
    if(hex==="5178ae0101000000ff") {
      flowPaused=false;
      if(resumeFlow) { const done=resumeFlow; resumeFlow=null; done(); }
    }
  }
  async function waitForFlow() {
    if(!flowPaused) return;
    await Promise.race([new Promise(resolve=>{resumeFlow=resolve;}),delay(10000)]);
    if(flowPaused) throw new Error("Printer ya dakatar da karɓar bayanai. Ka kashe shi ka sake kunna shi.");
  }
  async function writeJob(bytes) {
    if(!characteristic) throw new Error("Ba a haɗa printer ba.");
    // Keep conservative BLE packets, but reduce per-packet overhead.
    // The printer's flow-control notifications still pause/resume transmission
    // whenever its receive buffer needs time to drain.
    const chunkSize=80;
    for(let i=0;i<bytes.length;i+=chunkSize) {
      await waitForFlow();
      const chunk=bytes.slice(i,i+chunkSize);
      await characteristic.writeValueWithoutResponse(chunk);
      await delay(15);
    }
  }
  async function connect() {
    if(!navigator.bluetooth) throw new Error("Yi amfani da Google Chrome mai tallafa wa Web Bluetooth.");
    status("Ana neman MX06...");
    device=await navigator.bluetooth.requestDevice({
      filters:[{namePrefix:"MX06"}],
      optionalServices:[SERVICE_UUID]
    });
    device.addEventListener("gattserverdisconnected",()=>{
      characteristic=null;notifyCharacteristic=null;status("MX06 ya yanke haɗi. Ka sake haɗawa.");
    });
    const server=await device.gatt.connect();
    const service=await server.getPrimaryService(SERVICE_UUID);
    characteristic=await service.getCharacteristic(WRITE_UUID);
    if(!characteristic.properties.writeWithoutResponse) {
      characteristic=null;
      throw new Error("MX06 ɗin bai nuna write-without-response ba. Ba a tabbatar da wannan firmware ba.");
    }
    try {
      notifyCharacteristic=await service.getCharacteristic(NOTIFY_UUID);
      await notifyCharacteristic.startNotifications();
      notifyCharacteristic.addEventListener("characteristicvaluechanged",onPrinterNotification);
    } catch(_) { notifyCharacteristic=null; }
    status("An haɗa da "+(device.name||"MX06")+". Ana iya buga receipt.");
    while(pendingReceipts.length) {
      const receipt=pendingReceipts.shift();
      try { await sendReceipt(receipt); }
      catch(error) { pendingReceipts.unshift(receipt); throw error; }
    }
  }
  async function sendReceipt(data) {
    if(!characteristic || !device?.gatt?.connected) throw new Error("Ba a haɗa printer ba.");
    const customerCanvas=await makeCopyCanvas(data,"CUSTOMER COPY");
    status("Ana buga Customer Copy... don Allah a jira.");
    await writeJob(buildJob(customerCanvas));
    status("Customer Copy ya gama. Jira zaɓinka na Duplicate.");
    const duplicate=window.confirm("An gama Customer Copy. Kana son a buga DUPLICATE COPY yanzu?\n\nOK = Print Duplicate\nCancel = Finish");
    if(duplicate) {
      const duplicateCanvas=await makeCopyCanvas(data,"DUPLICATE COPY");
      status("Ana buga Duplicate Copy...");
      await writeJob(buildJob(duplicateCanvas));
      status("An gama Customer Copy da Duplicate Copy.");
    } else {
      status("An gama printing Customer Copy kawai.");
    }
    return true;
  }
  window.printMajahzReceipt=async data=>{
    if(!characteristic || !device?.gatt?.connected) {
      pendingReceipts.push(data);
      status("An ajiye receipt. Ka haɗa MX06 domin buga shi.");
      alert("An ajiye receipt ɗin. Ka haɗa MX06 domin buga Customer Copy da Duplicate Copy.");
      return false;
    }
    try { return await sendReceipt(data); }
    catch(error) {
      pendingReceipts.push(data);
      status("Printing ya kasa: "+error.message);
      alert("An ajiye receipt domin sake bugawa. "+error.message);
      return false;
    }
  };
  document.getElementById("connectReceiptPrinter")?.addEventListener("click",async()=>{
    try { await connect(); }
    catch(error) {
      characteristic=null;
      status("Ba a haɗa ba: "+error.message);
      alert("Printer connection: "+error.message);
    }
  });
  document.getElementById("disconnectReceiptPrinter")?.addEventListener("click",()=>{
    if(device?.gatt?.connected) device.gatt.disconnect();
    characteristic=null;notifyCharacteristic=null;status("An cire haɗin printer.");
  });
})();