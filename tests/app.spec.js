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

test("owner can view logistics but cannot add or edit supplies", async ({ page }) => {
  await openApp(page, "owner");
  await expect(page.locator('.nav a[data-page="logistics"]')).toBeVisible();
  await page.locator('.nav a[data-page="logistics"]').click();
  await expect(page.locator("#supplyTable")).toContainText("Gloves");
  await expect(page.locator("#addSupply")).toBeHidden();
  await expect(page.locator("#supplyTable [data-supply-edit]")).toHaveCount(0);

  await page.locator("#addSupply").evaluate((button) => button.click());
  await expect(page.locator("#dlg")).not.toBeVisible();
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.supplies).toEqual([["Gloves", "12", "In stock"]]);
});

test("assistant can create and edit supplies and manage appointment operations", async ({ page }) => {
  await openApp(page, "assistant");
  await page.locator('.nav a[data-page="logistics"]').click();
  await page.locator("#addSupply").click();
  await page.locator("#f0").fill("Masks");
  await page.locator("#f1").fill("8");
  await page.locator("#f2").selectOption("Reorder soon");
  await page.locator("#dlgOk").click();
  await expect(page.locator("#supplyTable")).toContainText("Masks");
  await expect(page.locator("#supplyTable [data-supply-edit]")).toHaveCount(2);
  await expect(page.locator("#supplyTable [data-supply-delete]")).toHaveCount(0);

  await page.locator('#supplyTable [data-supply-edit="1"]').click();
  await page.locator("#f1").fill("10");
  await page.locator("#f2").selectOption("In stock");
  await page.locator("#dlgOk").click();
  await expect(page.locator("#supplyTable")).toContainText("10");
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(stored.supplies[1]).toEqual(["Masks", "10", "In stock"]);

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