const { test, expect } = require("@playwright/test");
const { pbkdf2Sync } = require("node:crypto");

const password = "TestPass!2026";
const salt = "00112233445566778899aabbccddeeff";
const passwordHash = pbkdf2Sync(password, Buffer.from(salt, "hex"), 310000, 32, "sha256").toString("hex");
const storageKey = "dentsync-demo-v1";

function nextTuesday() {
  const date = new Date();
  const daysUntilTuesday = (2 - date.getDay() + 7) % 7 || 7;
  date.setDate(date.getDate() + daysUntilTuesday);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function createState(options = {}) {
  const accounts = [
    { email: "owner@example.test", name: "Test Owner", role: "owner", status: options.ownerStatus || "Active" },
    { email: "secretary@example.test", name: "Test Secretary", role: "secretary", status: "Active" },
    { email: "assistant@example.test", name: "Test Assistant", role: "assistant", status: "Active" }
  ].map((account) => ({
    ...account,
    salt,
    passwordHash,
    isReadyMade: false
  }));
  const patients = [{
    id: "P-001",
    name: "Maria Santos",
    phone: "09123456789",
    birth: "1990-01-02",
    address: "Test address",
    emergency: "Test contact",
    conditions: "None",
    allergies: "",
    meds: "",
    dnote: "",
    last: "—",
    tx: [
      { date: "2025-01-01", tooth: "#1", proc: "Filling", dentist: "Dr. Test", cost: 1500, paid: 1500 },
      { date: "2025-01-02", tooth: "#2", proc: "Cleaning", dentist: "Dr. Test", cost: 2000, paid: 800 },
      { date: "2025-01-03", tooth: "#3", proc: "X-ray", dentist: "Dr. Test", cost: 800, paid: 800 },
      { date: "2025-01-04", tooth: "#4", proc: "Checkup", dentist: "Dr. Test", cost: 800, paid: 0 }
    ],
    notes: [],
    payments: [],
    health: {}
  }];
  return {
    patients,
    users: accounts.map((account) => [account.name, account.role, account.status, account.email]),
    accounts,
    bookings: [{
      date: nextTuesday(),
      h: 2,
      patientId: "P-001",
      name: "Maria Santos",
      proc: "Cleaning",
      status: "confirmed"
    }],
    bufferMinutes: 30,
    supplies: [["Gloves", "12", "In stock"]],
    cleanClinic: false
  };
}

async function openApp(page, role = "owner", options = {}) {
  const state = createState(options);
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await expect(page.locator("#signinBtn")).toBeEnabled();
  await page.evaluate(({ state, role }) => {
    localStorage.setItem("dentsync-demo-v1", JSON.stringify(state));
    sessionStorage.clear();
    if (role) {
      const account = state.accounts.find((candidate) => candidate.role === role);
      sessionStorage.setItem("dentsyncRole", account.role);
      sessionStorage.setItem("dentsyncUser", account.name);
      sessionStorage.setItem("dentsyncEmail", account.email);
    }
  }, { state, role });
  await page.reload();
  if (options.quotaFailure) {
    await page.evaluate(() => {
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "dentsync-demo-v1") throw new DOMException("Storage quota exceeded", "QuotaExceededError");
        return originalSetItem.call(this, key, value);
      };
    });
  }
  if (role) await expect(page.locator("#calendar")).toHaveClass(/active/);
}

async function signIn(page, email, role, enteredPassword = password) {
  await page.locator("#email").fill(email);
  await page.locator("#role").selectOption(role);
  await page.locator("#password").fill(enteredPassword);
  await page.locator("#signinBtn").click();
}

async function openSettings(page) {
  await page.locator('.nav a[data-page="settings"]').click();
  await expect(page.locator("#settings")).toHaveClass(/active/);
}

test("sign-in rejects a role mismatch and inactive accounts", async ({ page }) => {
  await openApp(page, null);
  await signIn(page, "owner@example.test", "secretary");
  await expect(page.locator("#loginStatus")).toContainText("must match an active account");
  await expect(page.locator("#app")).not.toBeVisible();

  await openApp(page, null, { ownerStatus: "Inactive" });
  await signIn(page, "owner@example.test", "owner");
  await expect(page.locator("#loginStatus")).toContainText("must match an active account");
});

test("owner can create and reset an account, then the new password signs in", async ({ page }) => {
  await openApp(page);
  await openSettings(page);
  await page.locator("#addUser").click();
  await page.locator("#f0").fill("New Secretary");
  await page.locator("#f1").fill("new.secretary@example.test");
  await page.locator("#f2").selectOption({ label: "Business Partner / Secretary" });
  await page.locator("#f3").fill("Temporary!2026");
  await page.locator("#f4").selectOption("Active");
  await page.locator("#dlgOk").click();
  await expect(page.locator('[data-user-reset="new.secretary@example.test"]')).toHaveText("Reset Password");

  await page.locator('[data-user-reset="new.secretary@example.test"]').click();
  await page.locator("#f0").fill("ChangedPass!2026");
  await page.locator("#dlgOk").click();
  await page.locator("#profileBtn").click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#logoutBtn").click();
  await signIn(page, "new.secretary@example.test", "secretary", "ChangedPass!2026");
  await expect(page.locator("#app")).toBeVisible();
});

test("notification button keeps the teal bell and orange count badge separate", async ({ page }) => {
  await openApp(page);
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key));
    state.bookings[0].status = "pending";
    localStorage.setItem(key, JSON.stringify(state));
  }, storageKey);
  await page.reload();

  const button = page.locator("#notificationBtn");
  const icon = button.locator(".notification-icon");
  const count = button.locator(".notification-count");
  await expect(icon).toBeVisible();
  await expect(icon).toHaveCSS("color", "rgb(37, 104, 122)");
  await expect(count).toHaveText("1");
  await expect(count).toHaveCSS("background-color", "rgb(201, 74, 30)");
  await expect(button).toHaveCSS("-webkit-mask-image", "none");
});

test("duplicate patients are rejected and patient edits persist after reload", async ({ page }) => {
  await openApp(page);
  await page.locator('.nav a[data-page="patients"]').click();
  await page.locator("#npName").fill("MARÍA Santos");
  await page.locator("#npBirth").fill("1990-01-02");
  await expect(page.locator("#npResult")).toContainText("Possible duplicate");

  await page.locator('[data-open="P-001"]').first().click();
  await page.locator("#editPatientBtn").click();
  await page.locator("#f0").fill("Maria Santos-Rivera");
  await page.locator("#f2").fill("09987654321");
  await page.locator("#dlgOk").click();
  await expect(page.locator("#pName")).toHaveText("Maria Santos-Rivera");
  await page.reload();
  await expect(page.locator("#pName")).toHaveText("Maria Santos-Rivera");
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.patients[0].phone).toBe("09987654321");
});

test("discounts and payments allocate oldest outstanding balances first", async ({ page }) => {
  await openApp(page);
  await page.locator('.nav a[data-page="billing"]').click();
  await page.locator("#addTx").click();
  await page.locator("#f0").fill("2025-02-01");
  await page.locator("#f1").selectOption("#5");
  await page.locator("#f2").fill("Crown");
  await page.locator("#f4").fill("1000");
  await page.locator("#f5").fill("100");
  await page.locator("#f6").fill("200");
  await page.locator("#dlgOk").click();
  await expect(page.locator("#balTotal")).toHaveText("₱ 2,700");

  await page.locator("#recordPay").click();
  await page.locator("#f0").fill("1300");
  await page.locator("#f1").selectOption("Cash");
  await page.locator("#dlgOk").click();
  await expect(page.locator("#balTotal")).toHaveText("₱ 1,400");

  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.patients[0].tx.map((transaction) => transaction.paid)).toEqual([1500, 2000, 800, 100, 200]);
  expect(stored.patients[0].tx[4].discount).toBe(100);
  expect(stored.patients[0].payments[0].amount).toBe(1300);
});

test("appointment buffer prevents conflicts and accepts a booking when disabled", async ({ page }) => {
  await openApp(page);
  await page.locator("#newBooking").click();
  await page.locator("#f0").selectOption("P-001");
  await page.locator("#f1").fill("Checkup");
  await page.locator("#f2").fill(nextTuesday());
  await page.locator("#f3").selectOption("10:30");
  await page.locator("#dlgOk").click();
  await expect(page.locator("#dlgErr")).toContainText("conflicts");
  await page.locator("#dlgCancel").click();

  await openSettings(page);
  await page.locator("#bufferMinutes").fill("0");
  await page.locator("#saveBuffer").click();
  await page.locator('.nav a[data-page="calendar"]').click();
  await page.locator("#newBooking").click();
  await page.locator("#f0").selectOption("P-001");
  await page.locator("#f1").fill("Checkup");
  await page.locator("#f2").fill(nextTuesday());
  await page.locator("#f3").selectOption("10:30");
  await page.locator("#dlgOk").click();
  await expect(page.locator("#dlg")).not.toBeVisible();
  const cleaningEvent = page.locator("#calGrid .event").filter({ hasText: "Cleaning" });
  const checkupEvent = page.locator("#calGrid .event").filter({ hasText: "Checkup" });
  await expect(cleaningEvent.locator(".badge")).toHaveText("Confirmed");
  await expect(cleaningEvent.locator(".badge")).toHaveClass(/status-confirmed/);
  await expect(checkupEvent.locator(".badge")).toHaveText("Pending");
  await expect(checkupEvent.locator(".badge")).toHaveClass(/status-pending/);
  await checkupEvent.getByRole("button", { name: "Complete" }).click();
  await expect(checkupEvent.locator(".badge")).toHaveText("Completed");
  await expect(checkupEvent.locator(".badge")).toHaveClass(/status-completed/);
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.bookings).toHaveLength(2);
  expect(stored.bufferMinutes).toBe(0);
});

test("assistant restrictions remain in force outside logistics and scheduling", async ({ page }) => {
  await openApp(page, "assistant");
  await expect(page.locator('.nav a[data-page="patients"]')).toBeHidden();
  await expect(page.locator("#newBooking")).toBeVisible();
  await expect(page.locator('.nav a[data-page="logistics"]')).toBeVisible();

  await page.goto("/#patients");
  await expect(page.locator("#calendar")).toHaveClass(/active/);
  await expect(page.locator("#patientTable")).toContainText("not available to this role");
  await page.reload();
  await page.goto("/#settings");
  await expect(page.locator("#calendar")).toHaveClass(/active/);
  await expect(page.locator("#addUser")).not.toBeVisible();
  await expect(page.locator("#balanceTable")).toBeEmpty();
});

test("owner can view all logistics sections without mutation controls", async ({ page }) => {
  await openApp(page, "owner");
  await expect(page.locator('.nav a[data-page="logistics"]')).toBeVisible();
  await page.locator('.nav a[data-page="logistics"]').click();
  await expect(page.locator("#statTotalItems")).toHaveText("1");
  await expect(page.locator("#statAvailableStocks")).toHaveText("12");
  await page.setViewportSize({ width: 390, height: 844 });
  const statColumns = await page.locator(".logistics-stats").evaluate((element) =>
    getComputedStyle(element).gridTemplateColumns.split(" ").length
  );
  expect(statColumns).toBe(2);
  await page.locator('[data-logistics-tab="inventory"]').click();
  await expect(page.locator("#inventoryTable")).toContainText("Gloves");
  await expect(page.locator("#addInventoryItem")).toBeHidden();
  await expect(page.locator('#inventoryTable [data-inventory-action="edit"]')).toHaveCount(0);
  await expect(page.locator('#inventoryTable [data-inventory-action="delete"]')).toHaveCount(0);
  await expect(page.locator('#inventoryTable [data-inventory-action="in"]')).toHaveCount(0);
  await page.locator('#inventoryTable [data-inventory-action="view"]').click();
  await expect(page.locator("#dlgTitle")).toHaveText("Inventory item details");
  await expect(page.locator("#dlgBody")).toContainText("Gloves");
  await page.locator("#dlgCancel").click();
  await page.evaluate(() => window.openInventoryForm());
  await expect(page.locator("#dlg")).not.toBeVisible();
  await page.locator('[data-logistics-tab="supply"]').click();
  await expect(page.locator("#supplyTable")).toContainText("No supply requests");
  await expect(page.locator("#addSupplyRequest")).toBeHidden();
  await expect(page.locator('#supplyTable [data-supply-action="edit"]')).toHaveCount(0);
});

test("assistant manages inventory and receives a supply into stock exactly once", async ({ page }) => {
  await openApp(page, "assistant");
  await page.locator('.nav a[data-page="logistics"]').click();
  await expect(page.locator("#statAvailableStocks")).toHaveText("12");
  await page.locator('[data-logistics-tab="inventory"]').click();
  await page.locator("#addInventoryItem").click();
  await page.locator("#f0").fill("Composite resin");
  await page.locator("#f1").fill("Dental materials");
  await page.locator("#f2").fill("RES-001");
  await page.locator("#f3").fill("2");
  await page.locator("#f4").fill("syringe");
  await page.locator("#f5").fill("2");
  await page.locator("#f6").fill("Cabinet A");
  await page.locator("#dlgOk").click();
  const resinRow = page.locator("#inventoryTable tbody tr").filter({ hasText: "Composite resin" });
  await expect(resinRow).toContainText("Low Stock");
  await expect(page.locator("#inventoryTable [data-inventory-action='edit']")).toHaveCount(2);
  const actionLayout = await resinRow.locator(".logistics-actions").evaluate((cell) => {
    const buttons = Array.from(cell.querySelectorAll("button")).map((button) => button.getBoundingClientRect());
    return {
      display: getComputedStyle(cell).display,
      overlaps: buttons.some((button, index) => buttons.slice(index + 1).some((other) =>
        button.left < other.right && button.right > other.left &&
        button.top < other.bottom && button.bottom > other.top
      ))
    };
  });
  expect(actionLayout.display).toBe("table-cell");
  expect(actionLayout.overlaps).toBe(false);
  await expect(page.locator("#statLowStock")).toHaveText("1");
  await expect(page.locator("#statAvailableStocks")).toHaveText("14");
  await page.locator("#inventorySearch").fill("RES-001");
  await expect(page.locator("#inventoryTable tbody tr")).toHaveCount(1);
  await page.locator("#inventorySearch").fill("");
  await page.locator("#inventoryStatus").selectOption("Low Stock");
  await expect(page.locator("#inventoryTable tbody tr")).toHaveCount(1);
  await page.locator("#inventoryStatus").selectOption("");

  await resinRow.locator('[data-inventory-action="edit"]').click();
  await page.locator("#f5").fill("Cabinet B");
  await page.locator("#dlgOk").click();
  await expect(page.locator("#inventoryTable")).toContainText("Cabinet B");

  const glovesRow = page.locator("#inventoryTable tbody tr").filter({ hasText: "Gloves" });
  await glovesRow.locator('[data-inventory-action="out"]').click();
  await page.locator("#f0").fill("2");
  await page.locator("#dlgOk").click();
  await expect(glovesRow).toContainText("10");
  await glovesRow.locator('[data-inventory-action="out"]').click();
  await page.locator("#f0").fill("11");
  await page.locator("#dlgOk").click();
  await expect(page.locator("#dlgErr")).toContainText("below zero");
  await page.locator("#dlgCancel").click();
  await expect(glovesRow).toContainText("10");
  await resinRow.locator('[data-inventory-action="adjust"]').click();
  await page.locator("#f0").fill("3");
  await page.locator("#f1").fill("Count adjustment");
  await page.locator("#dlgOk").click();
  await expect(resinRow).toContainText("In Stock");

  await page.locator('[data-logistics-tab="supply"]').click();
  await page.locator("#addSupplyRequest").click();
  await page.locator("#f0").fill("Smile Supplies");
  await page.locator("#f1").fill(nextTuesday());
  await page.locator("#f2").fill("Deliver to front desk");
  await page.locator("#supplyRequestLines [data-supply-item]").first().selectOption({ label: "Composite resin (RES-001)" });
  await page.locator("#supplyRequestLines [data-supply-quantity]").first().fill("4");
  await page.locator("#addSupplyLine").click();
  await page.locator("#supplyRequestLines [data-supply-item]").nth(1).selectOption({ label: "Gloves (LEG-001)" });
  await page.locator("#supplyRequestLines [data-supply-quantity]").nth(1).fill("3");
  await page.locator("#dlgOk").click();
  await expect(page.locator("#supplyTable")).toContainText("Smile Supplies");
  const requestId = await page.locator("#supplyTable tbody tr").first().locator("td").first().textContent();
  let stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.inventory.find((item) => item.sku === "RES-001").quantity).toBe(3);
  expect(stored.inventory.find((item) => item.sku === "LEG-001").quantity).toBe(10);
  expect(stored.supplyRequests[0].status).toBe("Pending");

  const requestRow = page.locator("#supplyTable tbody tr").filter({ hasText: "Smile Supplies" });
  await requestRow.locator('[data-supply-action="edit"]').click();
  await page.locator("#f3").selectOption("Scheduled");
  await page.locator("#dlgOk").click();
  await expect(requestRow).toContainText("Scheduled");
  await requestRow.locator('[data-supply-action="edit"]').click();
  await page.locator("#f3").selectOption("In Transit");
  await page.locator("#dlgOk").click();
  await expect(requestRow).toContainText("In Transit");
  await page.locator(`[data-delivery-date="${nextTuesday()}"]`).click();
  await expect(page.locator("#selectedDeliveryDetails")).toContainText("Smile Supplies");

  await page.locator("#supplyTable tbody tr").filter({ hasText: "Smile Supplies" })
    .locator('[data-supply-action="receive"]').click();
  await expect(page.locator("#supplyTable")).toContainText("Received");
  const receivedRow = page.locator("#supplyTable tbody tr").filter({ hasText: "Smile Supplies" });
  await expect(receivedRow.locator("button", { hasText: "Edit" })).toBeDisabled();
  await expect(receivedRow.locator("button", { hasText: "Delete" })).toBeDisabled();
  stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.inventory.find((item) => item.sku === "RES-001").quantity).toBe(7);
  expect(stored.inventory.find((item) => item.sku === "LEG-001").quantity).toBe(13);
  expect(stored.inventoryTransactions.filter((tx) => tx.supplyRequestId === requestId)).toHaveLength(2);
  expect(stored.inventoryTransactions.filter((tx) => tx.supplyRequestId === requestId).every((tx) => tx.type === "Stock In")).toBe(true);
  await page.locator('[data-logistics-tab="overview"]').click();
  await expect(page.locator("#statAvailableStocks")).toHaveText("20");
  await expect(page.locator("#statPendingDeliveries")).toHaveText("0");

  await page.reload();
  await expect(page.locator("#statAvailableStocks")).toHaveText("20");
  await page.evaluate((id) => window.setSupplyStatusReceived(id), requestId);
  stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.inventory.find((item) => item.sku === "RES-001").quantity).toBe(7);
  expect(stored.inventoryTransactions.filter((tx) => tx.supplyRequestId === requestId)).toHaveLength(2);

  page.once("dialog", (dialog) => dialog.accept());
  await page.locator('[data-logistics-tab="inventory"]').click();
  await page.locator("#inventoryTable tbody tr").filter({ hasText: "Composite resin" })
    .locator('[data-inventory-action="delete"]').click();
  await expect(page.locator("#inventoryTable")).not.toContainText("Composite resin");
  stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.inventory.some((item) => item.sku === "RES-001")).toBe(false);
  expect(stored.inventoryTransactions.some((tx) => tx.itemName === "Composite resin")).toBe(true);

  await page.locator('.nav a[data-page="calendar"]').click();
  await page.locator("#newBooking").click();
  await page.locator("#f0").selectOption("P-001");
  await page.locator("#f1").fill("Assistant scheduled visit");
  await page.locator("#f2").fill(nextTuesday());
  await page.locator("#f3").selectOption("12:00");
  await page.locator("#dlgOk").click();
  await expect(page.locator("#dlg")).not.toBeVisible();
  await expect(page.locator("#calGrid .event-actions button", { hasText: "Complete" })).toHaveCount(2);
  await page.locator("#calGrid .event-actions button", { hasText: "Complete" }).last().click();
  const updatedBookings = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).bookings, storageKey);
  expect(updatedBookings[updatedBookings.length - 1].status).toBe("completed");
});

test("assistant can cancel and delete a pending supply request without changing stock", async ({ page }) => {
  await openApp(page, "assistant");
  await page.locator('.nav a[data-page="logistics"]').click();
  await page.locator('[data-logistics-tab="supply"]').click();
  await page.locator("#addSupplyRequest").click();
  await page.locator("#f0").fill("Dental Depot");
  await page.locator("#f1").fill(nextTuesday());
  await page.locator("#supplyRequestLines [data-supply-item]").selectOption({ label: "Gloves (LEG-001)" });
  await page.locator("#supplyRequestLines [data-supply-quantity]").fill("5");
  await page.locator("#dlgOk").click();
  let stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.inventory[0].quantity).toBe(12);

  const request = page.locator("#supplyTable tbody tr").filter({ hasText: "Dental Depot" });
  await request.locator('[data-supply-action="edit"]').click();
  await page.locator("#f3").selectOption("Cancelled");
  await page.locator("#dlgOk").click();
  await expect(request).toContainText("Cancelled");
  stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.inventory[0].quantity).toBe(12);

  page.once("dialog", (dialog) => dialog.accept());
  await request.locator('[data-supply-action="delete"]').click();
  await expect(page.locator("#supplyTable")).not.toContainText("Dental Depot");
  stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.supplyRequests).toHaveLength(0);
});

test("backup import validates records, preserves a recovery snapshot, and persists", async ({ page }) => {
  await openApp(page);
  await openSettings(page);
  const importedState = createState();
  importedState.patients[0].name = "Imported Patient";
  await page.locator("#importDataFile").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({
      app: "DentSync",
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      state: importedState
    }))
  });
  await expect(page.locator("#dlgTitle")).toHaveText("Import DentSync backup");
  await page.locator("#dlgOk").click();
  await expect(page.locator("#dlg")).not.toBeVisible();
  await expect(page.locator("#appNotice")).toContainText("Backup imported successfully");
  const backup = await page.evaluate(() => JSON.parse(localStorage.getItem("dentsync-recovery-v1")));
  expect(backup.reason).toBe("backup-import");
  const imported = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(imported.patients[0].name).toBe("Imported Patient");
  await page.reload();
  await expect(page.locator("#usersTable")).toContainText("Test Owner");
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.patients[0].name).toBe("Imported Patient");

  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key));
    state.patients[0].name = "Changed after import";
    localStorage.setItem(key, JSON.stringify(state));
  }, storageKey);
  await page.reload();
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#restoreRecoveryBtn").click();
  await expect(page.locator("#appNotice")).toContainText("Recovery snapshot restored successfully");
  const restored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(restored.patients[0].name).toBe("Maria Santos");
});

test("malformed persisted data fails closed with a visible initialization error", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("dentsync-demo-v1", "{not-json");
  });
  await page.goto("/");
  await expect(page.locator("#signinBtn")).toBeDisabled();
  await expect(page.locator("#loginStatus")).toContainText("could not be read");
});

test("offline mode and quota errors prevent writes with visible feedback", async ({ page, context }) => {
  await openApp(page);
  await context.setOffline(true);
  await expect(page.locator("#addTx")).toBeDisabled();
  await expect(page.locator("#appNotice")).toContainText("Offline mode");

  await context.setOffline(false);
  await openApp(page, "owner", { quotaFailure: true });
  await openSettings(page);
  await page.locator("#bufferMinutes").fill("0");
  await page.locator("#saveBuffer").click();
  await expect(page.locator("#appNotice")).toContainText("storage is full or restricted");
  await expect(page.locator("#bufferMinutes")).toHaveValue("30");
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.bufferMinutes).toBe(30);
});