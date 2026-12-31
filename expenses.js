async function recordExpense(category, description, amount, paymentMethod = "Cash") {
  const value = Number(amount);
  if (!category || !Number.isFinite(value) || value <= 0) {
    throw new Error("Shigar da nau'in kashe kuɗi da adadi mai inganci.");
  }
  if (!["Cash", "Transfer", "POS"].includes(paymentMethod)) throw new Error("Zaɓi hanyar biyan kuɗi.");

  const now = new Date().toISOString();
  const record = {
    category, description: String(description || "").trim(),
    amount: value, paymentMethod, date: now
  };

  await runAtomicTransaction(["expenses", "transactions"], transaction => {
    const expenseRequest = transaction.objectStore("expenses").add(record);
    expenseRequest.onsuccess = () => {
      transaction.objectStore("transactions").add({
        account: accountForPaymentMethod(paymentMethod),
        direction: "out",
        amount: value,
        category: "Expense",
        description: `${category}: ${record.description}`,
        referenceType: "expense",
        referenceId: expenseRequest.result,
        date: now
      });
    };
  });
  return true;
}

async function displayExpenses() {
  const expenses = await getAllRecords("expenses");
  const list = document.getElementById("expenseList");
  if (!list) return;
  list.innerHTML = "";
  if (!expenses.length) { list.textContent = "No expenses recorded yet."; return; }
  expenses.slice().reverse().forEach(expense => {
    const item = document.createElement("div");
    const details=document.createElement("p");
    details.textContent = `${new Date(expense.date || Date.now()).toLocaleString("en-NG")} | ${expense.category} | ${expense.description} | ₦${Number(expense.amount || 0).toLocaleString("en-NG")} | ${expense.paymentMethod || "Legacy / Not specified"}`;
    item.appendChild(details);
    if(typeof addHistoryDeleteButton==="function")addHistoryDeleteButton(item,"expense",expense.id,"Expense");
    list.appendChild(item);
  });
}

document.getElementById("expenseForm").addEventListener("submit", async function(event) {
  event.preventDefault();
  try {
    await recordExpense(
      document.getElementById("expenseCategory").value,
      document.getElementById("expenseDescription").value,
      document.getElementById("expenseAmount").value,
      document.getElementById("expensePaymentMethod").value
    );
    this.reset();
    await displayExpenses();
    if (typeof updateDashboard === "function") await updateDashboard();
    if (typeof refreshCashManagement === "function") await refreshCashManagement();
    alert("Expense recorded successfully!");
  } catch (error) { alert("Error: " + error.message); }
});
displayExpenses();
