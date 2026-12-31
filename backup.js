// MAJAHZ ENTERPRISE MANAGER — DATA BACKUP & RESTORE

const exportBackupButton = document.getElementById("exportBackupButton");
const importBackupInput = document.getElementById("importBackupFile");

if (exportBackupButton) {
  exportBackupButton.addEventListener("click", async () => {
    try {
      const backup = await createDatabaseBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: "application/json"
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "MAJAHZ-ENTERPRISE-BACKUP-" +
        new Date().toISOString().slice(0, 10) + ".json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      alert("An sauke cikakken backup na bayanan MAJAHZ.");
    } catch (error) {
      alert("Backup error: " + error.message);
    }
  });
}

if (importBackupInput) {
  importBackupInput.addEventListener("change", async function() {
    const file = this.files && this.files[0];
    if (!file) return;
    const confirmed = confirm(
      "HANKALI: Restore zai maye gurbin duk bayanan da ke cikin app da bayanan backup ɗin. Ka tabbata ka sauke backup na yanzu kafin ci gaba. A ci gaba?"
    );
    if (!confirmed) {
      this.value = "";
      return;
    }
    try {
      const backup = JSON.parse(await file.text());
      await restoreDatabaseBackup(backup);
      alert("An dawo da bayanan backup cikin nasara. App zai sake buɗewa yanzu.");
      window.location.reload();
    } catch (error) {
      alert("Restore error: " + error.message);
      this.value = "";
    }
  });
}
