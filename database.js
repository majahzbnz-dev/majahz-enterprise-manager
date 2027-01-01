const DB_NAME = "MAJAHZ_ENTERPRISE_DB";
const DB_VERSION = 6;

const STORES = [
  "products",
  "sales",
  "purchases",
  "expenses",
  "debts",
  "deliveries",
  "transactions",
  "supplierDebts",
  "dailySummaries",
  "chickStock",
  "chickSales",
  "chickPayments",
  "layawayPlans"
];

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      STORES.forEach((store) => {
        if (!db.objectStoreNames.contains(store)) {
          db.createObjectStore(store, {
            keyPath: "id",
            autoIncrement: true
          });
        }
      });
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };

    request.onerror = () => reject(request.error);
  });
}

async function runAtomicTransaction(storeNames, queueWrites) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeNames, "readwrite");
    let result;

    transaction.oncomplete = () => {
      db.close();
      resolve(result);
    };

    transaction.onerror = () => {
      db.close();
      reject(transaction.error || new Error("Database transaction failed."));
    };

    transaction.onabort = () => {
      db.close();
      reject(transaction.error || new Error("Database transaction aborted."));
    };

    try {
      result = queueWrites(transaction);
    } catch (error) {
      try { transaction.abort(); } catch (_) {}
      db.close();
      reject(error);
    }
  });
}

async function saveRecord(storeName, record) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    const request = transaction.objectStore(storeName).put(record);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error || new Error("Database transaction aborted."));
    };
  });
}

async function getAllRecords(storeName) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, "readonly");
    const request = transaction.objectStore(storeName).getAll();

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error || new Error("Database transaction aborted."));
    };
  });
}

async function deleteRecord(storeName, id) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).delete(id);
    transaction.oncomplete = () => {
      db.close();
      resolve(true);
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error || new Error("Database transaction aborted."));
    };
  });
}


// Export and restore the complete local business database without changing its schema.
async function createDatabaseBackup() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORES, "readonly");
    const data = {};
    let completed = 0;

    transaction.oncomplete = () => {
      db.close();
      resolve({
        format: "MAJAHZ_ENTERPRISE_BACKUP",
        databaseName: DB_NAME,
        databaseVersion: DB_VERSION,
        exportedAt: new Date().toISOString(),
        stores: data
      });
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error || new Error("An kasa karanta bayanan backup."));
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error || new Error("An soke aikin backup."));
    };

    STORES.forEach(storeName => {
      const request = transaction.objectStore(storeName).getAll();
      request.onsuccess = () => {
        data[storeName] = request.result;
        completed += 1;
      };
      request.onerror = () => {
        try { transaction.abort(); } catch (_) {}
      };
    });
  });
}

async function restoreDatabaseBackup(backup) {
  if (!backup || backup.format !== "MAJAHZ_ENTERPRISE_BACKUP" ||
      backup.databaseName !== DB_NAME || ![3, 4, 5, DB_VERSION].includes(backup.databaseVersion) ||
      !backup.stores || typeof backup.stores !== "object") {
    throw new Error("Wannan ba ingantaccen backup na MAJAHZ ENTERPRISE MANAGER ba ne.");
  }

  if (!Array.isArray(backup.stores.dailySummaries)) backup.stores.dailySummaries = [];
  for (const storeName of ["chickStock","chickSales","chickPayments","layawayPlans"]) if (!Array.isArray(backup.stores[storeName])) backup.stores[storeName] = [];
  for (const storeName of STORES) {
    const records = backup.stores[storeName];
    if (!Array.isArray(records)) {
      throw new Error("Backup bai ƙunshi ingantaccen bayanin " + storeName + " ba.");
    }
    const ids = new Set();
    for (const record of records) {
      if (!record || !Number.isInteger(Number(record.id)) || Number(record.id) <= 0 ||
          ids.has(Number(record.id))) {
        throw new Error("An samu rikodin da ba shi da ingantaccen ID a " + storeName + ".");
      }
      ids.add(Number(record.id));
    }
  }

  return runAtomicTransaction(STORES, transaction => {
    for (const storeName of STORES) {
      const store = transaction.objectStore(storeName);
      store.clear();
      backup.stores[storeName].forEach(record => store.put(record));
    }
    return true;
  });
}
