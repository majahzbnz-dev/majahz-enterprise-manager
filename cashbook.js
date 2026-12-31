// MAJAHZ ENTERPRISE MANAGER — CASH & DIGITAL LEDGER
// Uses the existing "transactions" IndexedDB store. No database upgrade is required.

const ACCOUNT_NAMES = {
  Cash: "Cash",
  Bank: "Bank / Transfer",
  Digital: "POS / Digital"
};

function accountForPaymentMethod(method) {
  const value = String(method || "Cash");
  if (value === "Transfer") return "Bank";
  if (value === "POS") return "Digital";
  return "Cash";
}

async function addAccountTransaction(account, direction, amount, category, description, referenceType, referenceId) {
  const value = Number(amount);
  if (!ACCOUNT_NAMES[account] || !["in", "out"].includes(direction) || !Number.isFinite(value) || value <= 0) {
    throw new Error("Bayanan mu'amalar kuɗi ba su cika ba.");
  }

  return saveRecord("transactions", {
    account,
    direction,
    amount: value,
    category: String(category || "Other"),
    description: String(description || "").trim(),
    referenceType: referenceType || "",
    referenceId: referenceId ?? null,
    date: new Date().toISOString()
  });
}

async function getAccountBalances() {
  const transactions = await getAllRecords("transactions");
  const balances = { Cash: 0, Bank: 0, Digital: 0 };

  transactions.forEach((item) => {
    if (!Object.prototype.hasOwnProperty.call(balances, item.account)) return;
    const amount = Number(item.amount) || 0;
    if (item.direction === "in") balances[item.account] += amount;
    if (item.direction === "out") balances[item.account] -= amount;
  });

  return { ...balances, total: balances.Cash + balances.Bank + balances.Digital };
}

async function recordOpeningBalance(account, amount) {
  const value = Number(amount);
  if (!ACCOUNT_NAMES[account] || !Number.isFinite(value) || value <= 0) {
    throw new Error("Shigar da ingantaccen opening balance.");
  }
  const transactions = await getAllRecords("transactions");
  const existing = transactions.find(item =>
    item.category === "Opening Balance" && item.account === account
  );
  if (existing) {
    return saveRecord("transactions", {
      ...existing,
      amount: value,
      description: "Opening balance (editable)",
      updatedAt: new Date().toISOString()
    });
  }
  return addAccountTransaction(account, "in", value, "Opening Balance", "Opening balance", "opening_balance", null);
}

async function loadOpeningBalanceForAccount() {
  const accountInput = document.getElementById("openingBalanceAccount");
  const amountInput = document.getElementById("openingBalanceAmount");
  if (!accountInput || !amountInput) return;
  const transactions = await getAllRecords("transactions");
  const existing = transactions.find(item =>
    item.category === "Opening Balance" && item.account === accountInput.value
  );
  amountInput.value = existing ? String(existing.amount) : (accountInput.value === "Cash" ? "1250000" : "");
}

async function recordAccountAdjustment(account, direction, amount, note) {
  if (!String(note || "").trim()) throw new Error("Rubuta dalilin adjustment.");
  return addAccountTransaction(account, direction, amount, "Adjustment", note, "adjustment", null);
}

async function displayCashLedger() {
  const transactions = await getAllRecords("transactions");
  const list = document.getElementById("cashLedgerList");
  if (!list) return;

  list.innerHTML = "";
  if (!transactions.length) {
    list.textContent = "Babu wata mu'amalar kuɗi tukuna.";
    return;
  }

  transactions.slice().sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 40).forEach(tx => {
    const item = document.createElement("p");
    const sign = tx.direction === "out" ? "−" : "+";
    item.textContent = `${new Date(tx.date).toLocaleString("en-NG")} | ${ACCOUNT_NAMES[tx.account] || tx.account} | ${tx.category} | ${sign}₦${(Number(tx.amount) || 0).toLocaleString("en-NG", {minimumFractionDigits:2})} | ${tx.description || ""}`;
    if (typeof addHistoryDeleteButton === "function" && ["debt_payment","adjustment","opening_balance"].includes(tx.referenceType)) { const wrapper=document.createElement("div"); wrapper.appendChild(item); addHistoryDeleteButton(wrapper,"transaction",tx.id,"Transaction"); list.appendChild(wrapper); } else list.appendChild(item);
  });
}

async function refreshCashManagement() {
  const balances = await getAccountBalances();
  const ids = { Cash: "cashBalance", Bank: "bankBalance", Digital: "digitalBalance", total: "totalMoney" };
  Object.entries(ids).forEach(([key, id]) => {
    const element = document.getElementById(id);
    if (element) element.textContent = "₦" + balances[key].toLocaleString("en-NG", {minimumFractionDigits:2, maximumFractionDigits:2});
  });
  await displayCashLedger();
}

const openingBalanceAccount = document.getElementById("openingBalanceAccount");
if (openingBalanceAccount) {
  openingBalanceAccount.addEventListener("change", loadOpeningBalanceForAccount);
}

const openingBalanceForm = document.getElementById("openingBalanceForm");
if (openingBalanceForm) {
  openingBalanceForm.addEventListener("submit", async function(event) {
    event.preventDefault();
    try {
      await recordOpeningBalance(
        document.getElementById("openingBalanceAccount").value,
        document.getElementById("openingBalanceAmount").value
      );
      this.reset();
      await refreshCashManagement();
      alert("An adana opening balance.");
    } catch (error) {
      alert("Error: " + error.message);
    }
  });
}

const cashAdjustmentForm = document.getElementById("cashAdjustmentForm");
if (cashAdjustmentForm) {
  cashAdjustmentForm.addEventListener("submit", async function(event) {
    event.preventDefault();
    try {
      await recordAccountAdjustment(
        document.getElementById("adjustmentAccount").value,
        document.getElementById("adjustmentDirection").value,
        document.getElementById("adjustmentAmount").value,
        document.getElementById("adjustmentNote").value
      );
      this.reset();
      await refreshCashManagement();
      alert("An adana adjustment.");
    } catch (error) {
      alert("Error: " + error.message);
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  await loadOpeningBalanceForAccount();
  await refreshCashManagement();
});
