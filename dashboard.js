
const moneyFormat = (amount) =>
  "₦" + (Number(amount) || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

async function updateDashboard() {
  try {
    const products = await getAllRecords("products");
    const sales = await getAllRecords("sales");
    const expenses = await getAllRecords("expenses");
    const debts = await getAllRecords("debts");

    const regularSales = sales.filter(sale => !sale.isChickSale);
    const totalSales = regularSales.reduce(
      (sum, sale) =>
        sum + (Number(sale.saleAmount) || 0), 0
    );

    const totalProfit = regularSales.reduce(
      (sum, sale) =>
        sum + (Number(sale.profit) || 0), 0
    );

    const totalExpenses = expenses.reduce(
      (sum, expense) =>
        sum + (Number(expense.amount) || 0), 0
    );

    const activeProducts = products.filter(product => !product.archived);
    const totalProducts = activeProducts.length;

    const totalStock = activeProducts.reduce((sum, product) => {
      if ((product.unit || "Bag") !== "Bag") return sum;
      return sum + Number(
        product.stockInMudu ??
        (Number(product.quantity) * (Number(product.muduPerBag) || 21))
      );
    }, 0);

    const totalOutstanding = debts.reduce(
      (sum, debt) =>
        sum + Math.max(
          0,
          Number(debt.balance ?? debt.originalAmount) || 0
        ),
      0
    );

    const values = {
      totalMoney: (await getAccountBalances()).total,
      totalProducts,
      totalStock,
      totalSales,
      totalProfit: totalProfit - totalExpenses,
      totalExpenses,
      totalOutstanding
    };

    Object.entries(values).forEach(([key, value]) => {
      const element = document.getElementById(key);

      if (!element) return;

      if (key === "totalProducts") {
        element.textContent =
          value.toLocaleString("en-NG");
      } else if (key === "totalStock") {
        element.textContent =
          value.toLocaleString("en-NG") + " Mudu";
      } else {
        element.textContent = moneyFormat(value);
      }
    });
    if (typeof refreshCashManagement === "function") await refreshCashManagement();
    if (typeof refreshDailySummaries === "function") await refreshDailySummaries();

  } catch (error) {
    console.error("Dashboard error:", error);
  }
}

document.addEventListener("DOMContentLoaded", updateDashboard);
