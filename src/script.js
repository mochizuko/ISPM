var loginBox = document.getElementById("login");
var app = document.getElementById("app");
var $ = function (s) { return document.querySelector(s); };
var pages = document.querySelectorAll(".page");
var navLinks = document.querySelectorAll(".nav a");
var pageLinks = document.querySelectorAll("[data-page]");
var currentRole = null;
var currentUserName = "";
var roleLabels = {
    owner: "Dentist / Owner",
    secretary: "Business Partner / Secretary",
    assistant: "Dental Assistant"
};
var rolePermissions = {
    owner: {
        pages: ["calendar", "patients", "patient", "billing", "settings", "logistics"],
        capabilities: ["appointments.manage", "logistics.view"]
    },
    secretary: {
        pages: ["calendar", "patients", "patient", "billing"],
        capabilities: ["appointments.manage"]
    },
    assistant: {
        pages: ["calendar", "logistics"],
        capabilities: ["appointments.manage", "logistics.manage"]
    }
};
var readyAccounts = [
    { email: "owner@dentsync.local", password: "DentSyncOwner!2026", name: "Clinic Owner", role: "owner" },
    { email: "secretary@dentsync.local", password: "DentSyncSecretary!2026", name: "Clinic Secretary", role: "secretary" },
    { email: "assistant@dentsync.local", password: "DentSyncAssistant!2026", name: "Dental Assistant", role: "assistant" }
];
function applyRolePermissions() {
    var permissions = currentRole ? rolePermissions[currentRole] : null;
    var allowed = permissions ? permissions.pages : [];
    navLinks.forEach(function (link) {
        link.hidden = allowed.indexOf(link.dataset.page) === -1;
    });
    $("#newBooking").hidden = !canManageAppointments();
    $("#bookBtn").hidden = !canManageAppointments();
    $("#addInventoryItem").hidden = !hasPermission("logistics.manage");
    $("#addSupplyRequest").hidden = !hasPermission("logistics.manage");
    if (currentRole) {
        $(".user-name").textContent = currentUserName + " (" + roleLabels[currentRole] + ")";
        $(".avatar").textContent = currentRole === "owner" ? "DR" : currentRole === "secretary" ? "BP" : "DA";
    }
}
function hasPermission(capability) {
    var permissions = currentRole && rolePermissions[currentRole];
    return !!(permissions && permissions.capabilities.indexOf(capability) !== -1);
}
function canManageAppointments() {
    return hasPermission("appointments.manage");
}

function showPage(name) {
    if (!currentRole) return;
    if (rolePermissions[currentRole].pages.indexOf(name) === -1) {
        name = "calendar";
    }
    history.replaceState(null, "", location.pathname + location.search + "#" + name);
    loginBox.style.display = "none";
    app.style.display = "flex";

    for (var i = 0; i < pages.length; i++) {
        pages[i].classList.remove("active");
    }
    document.getElementById(name).classList.add("active");

    var navName = name;
    if (name == "patient") {
        navName = "patients";
    }

    for (var j = 0; j < navLinks.length; j++) {
        navLinks[j].classList.remove("active");
        navLinks[j].removeAttribute("aria-current");
        if (navLinks[j].dataset.page == navName) {
            navLinks[j].classList.add("active");
            navLinks[j].setAttribute("aria-current", "page");
        }
    }
}

for (var i = 0; i < pageLinks.length; i++) {
    pageLinks[i].addEventListener("click", function (e) {
        e.preventDefault();
        showPage(this.dataset.page);
    });
}

document.getElementById("loginForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!this.reportValidity()) return;
    var email = $("#email").value.trim().toLowerCase();
    var password = $("#password").value;
    var selectedRole = $("#role").value;
    try {
        if (!storageReady) throw new Error(storageError);
        var account = accounts.filter(function (candidate) { return candidate.email === email; })[0];
        if (!account || account.role !== selectedRole || account.status !== "Active" || !await verifyPassword(password, account)) {
            throw new Error("Email, password, and selected role must match an active account.");
        }
        currentRole = account.role;
        currentUserName = account.name;
        sessionStorage.setItem("dentsyncRole", currentRole);
        sessionStorage.setItem("dentsyncUser", currentUserName);
        sessionStorage.setItem("dentsyncEmail", account.email);
        $("#password").value = "";
        $("#loginStatus").textContent = "";
        applyRolePermissions();
        renderCal();
        renderPatients($("#search").value);
        renderBilling();
        renderTab();
        renderUsers();
        renderLogistics();
        var allowed = rolePermissions[currentRole].pages;
        var hashName = location.hash ? location.hash.slice(1) : "";
        showPage(allowed.indexOf(hashName) !== -1 ? hashName : "calendar");
    } catch (error) {
        $("#loginStatus").textContent = error.message || "Sign-in failed.";
    }
});

/* ===== Browser-persisted local records. ===== */
var peso = function (n) { return "₱ " + Number(n).toLocaleString("en-US"); };
var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
function on(sel, fn) { $(sel).addEventListener("click", function (e) { e.preventDefault(); fn(e); }); }
function ymd(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
function bytesToHex(bytes) { return Array.from(new Uint8Array(bytes)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join(""); }
function hexToBytes(hex) { return new Uint8Array(hex.match(/.{2}/g).map(function (byte) { return parseInt(byte, 16); })); }
async function derivePassword(password, salt) {
    if (!crypto.subtle) throw new Error("Secure password hashing is unavailable. Open DentSync over HTTPS or localhost.");
    var key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    return crypto.subtle.deriveBits({ name: "PBKDF2", salt: salt, iterations: 310000, hash: "SHA-256" }, key, 256);
}
async function makePasswordHash(password) {
    var salt = crypto.getRandomValues(new Uint8Array(16));
    return { salt: bytesToHex(salt), hash: bytesToHex(await derivePassword(password, salt)) };
}
async function verifyPassword(password, account) {
    var actual = new Uint8Array(await derivePassword(password, hexToBytes(account.salt)));
    var expected = hexToBytes(account.passwordHash), difference = actual.length ^ expected.length;
    for (var i = 0; i < Math.min(actual.length, expected.length); i++) difference |= actual[i] ^ expected[i];
    return difference === 0;
}
function row(d, t, p, c, paid) { return { date: d, tooth: t, proc: p, dentist: "Dr. [Name]", cost: c, paid: paid }; }

var patients = [
    { id: "P-002", name: "Trishia Maralit", phone: "09xx xxx xxxx", birth: "2006-11-02", last: "Nov 02", tx: [row("10/28", "#14", "Filling", 1500, 1500), row("11/02", "#26", "Extraction", 2000, 800), row("11/28", "#11", "Cleaning", 800, 800), row("12/15", "#12", "Cleaning", 800, 0)], notes: [], fixture: true },
    { id: "P-003", name: "Lysa Joy", phone: "09xx xxx xxxx", last: "May 05", tx: [row("05/05", "#26", "Extraction", 2000, 800)], notes: [], fixture: true },
    { id: "P-004", name: "Lanz Amwel", phone: "09xx xxx xxxx", last: "Dec 21", tx: [row("12/21", "#8", "Consultation", 500, 0)], notes: [], fixture: true },
    { id: "P-005", name: "Grace Dela Cruz", phone: "09xx xxx xxxx", last: "June 13", tx: [row("06/13", "#3", "X-ray", 200, 0)], notes: [], fixture: true },
    { id: "P-006", name: "Andrea Kaye", phone: "09xx xxx xxxx", last: "Aug 19", tx: [row("08/19", "#14", "Filling", 1500, 500)], notes: [], fixture: true }
];
var users = [["Dr. [Name]", "Dentist / Owner", "Active"], ["[Name]", "Business partner / Secretary", "Active"], ["[Name]", "Dental assistant", "Active"]];
var accounts = [];
var storageKey = "dentsync-demo-v1", storedState = null, storageReady = true, storageError = "";
try {
    var saved = localStorage.getItem(storageKey);
    if (saved) {
        storedState = JSON.parse(saved);
        if (!Array.isArray(storedState.patients) || !Array.isArray(storedState.users) || !Array.isArray(storedState.bookings)) {
            throw new Error("Saved local data has an unsupported format.");
        }
        patients = storedState.patients;
        users = storedState.users;
        accounts = Array.isArray(storedState.accounts) ? storedState.accounts : [];
    }
} catch (error) {
    storageReady = false;
    storedState = null;
    storageError = "Saved local data could not be read (" + error.message + "). The app is read-only to protect it. Restore the recovery snapshot in Settings or export/clear this site's storage only after saving a copy.";
}
patients.forEach(function (p) {
    if (!Array.isArray(p.tx)) p.tx = [];
    if (!Array.isArray(p.notes)) p.notes = [];
    if (!Array.isArray(p.payments)) p.payments = [];
});
var savedPatientId = sessionStorage.getItem("dentsyncCurrentPatient");
var cur = patients.filter(function (p) { return p.id === savedPatientId; })[0] || patients[0];
var tab = "overview", bookings = storedState ? storedState.bookings : [];
var bufferMinutes = storedState && Number.isFinite(storedState.bufferMinutes) ? storedState.bufferMinutes : 30;
var cleanClinic = Boolean(storedState && storedState.cleanClinic);
var supplies = storedState && Array.isArray(storedState.supplies) ? storedState.supplies : [
    ["Gloves (boxes)", "12", "In stock"], ["Masks (boxes)", "8", "In stock"], ["Dental bibs", "2", "Reorder soon"]
];
var supplyStatuses = ["Pending", "Scheduled", "In Transit", "Received", "Cancelled"];
function inventoryStatus(item) {
    if (item.quantity <= 0) return "Out of Stock";
    if (item.quantity <= item.minimumStock) return "Low Stock";
    return "In Stock";
}
function inventoryFromLegacySupplies(records) {
    return records.map(function (item, index) {
        if (!Array.isArray(item) || !item[0]) throw new Error("A saved supply record is invalid.");
        var quantity = Number(item[1]);
        if (!Number.isFinite(quantity) || quantity < 0) {
            throw new Error("A saved supply record is invalid.");
        }
        var inventoryItem = {
            id: "legacy-" + String(index + 1),
            name: String(item[0]),
            category: "General",
            sku: "LEG-" + String(index + 1).padStart(3, "0"),
            quantity: quantity,
            unit: "units",
            minimumStock: 5,
            location: "Main clinic"
        };
        inventoryItem.status = inventoryStatus(inventoryItem);
        return inventoryItem;
    });
}
function normalizeInventory(records) {
    var ids = new Set(), skus = new Set();
    return records.map(function (item) {
        if (!item || typeof item !== "object") throw new Error("A saved inventory record is invalid.");
        var quantity = Number(item.quantity), minimumStock = Number(item.minimumStock);
        if (typeof item.id !== "string" || typeof item.name !== "string" ||
            typeof item.sku !== "string" || !Number.isFinite(quantity) || quantity < 0 ||
            !Number.isFinite(minimumStock) || minimumStock < 0) {
            throw new Error("A saved inventory record is invalid.");
        }
        var normalizedSku = item.sku.trim().toLowerCase();
        if (!item.name.trim() || !item.sku.trim() || ids.has(item.id) || skus.has(normalizedSku)) {
            throw new Error("Saved inventory items must have unique IDs and SKUs.");
        }
        ids.add(item.id);
        skus.add(normalizedSku);
        var normalized = {
            id: item.id,
            name: item.name,
            category: String(item.category || "General"),
            sku: item.sku,
            quantity: quantity,
            unit: String(item.unit || "units"),
            minimumStock: minimumStock,
            location: String(item.location || "Main clinic")
        };
        normalized.status = inventoryStatus(normalized);
        return normalized;
    });
}
function normalizeSupplyRequests(records) {
    var ids = new Set();
    return records.map(function (request) {
        if (!request || typeof request.id !== "string" || typeof request.supplier !== "string" ||
            typeof request.expectedDate !== "string" || supplyStatuses.indexOf(request.status) === -1 ||
            !Array.isArray(request.items) || !request.items.length) {
            throw new Error("A saved supply request is invalid.");
        }
        var date = new Date(request.expectedDate + "T00:00");
        if (!request.id || !request.supplier.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(request.expectedDate) ||
            isNaN(date) || ymd(date) !== request.expectedDate || ids.has(request.id)) {
            throw new Error("Saved supply requests must have unique IDs, suppliers, and valid delivery dates.");
        }
        ids.add(request.id);
        var itemIds = new Set();
        var items = request.items.map(function (line) {
            var quantity = Number(line && line.quantity);
            if (!line || typeof line.itemId !== "string" || !Number.isFinite(quantity) || quantity <= 0) {
                throw new Error("A saved supply request item is invalid.");
            }
            if (itemIds.has(line.itemId)) throw new Error("A supply request cannot repeat the same inventory item.");
            itemIds.add(line.itemId);
            return { itemId: line.itemId, itemName: String(line.itemName || ""), quantity: quantity };
        });
        return {
            id: request.id, supplier: request.supplier, expectedDate: request.expectedDate,
            notes: String(request.notes || ""), status: request.status, items: items,
            createdAt: String(request.createdAt || new Date().toISOString()),
            receivedAt: request.receivedAt ? String(request.receivedAt) : ""
        };
    });
}
function normalizeInventoryTransactions(records) {
    var ids = new Set(), receivedLines = new Set();
    return records.map(function (transaction) {
        var change = Number(transaction && transaction.change);
        var quantity = Number(transaction && transaction.quantity);
        var before = Number(transaction && transaction.before), after = Number(transaction && transaction.after);
        if (!transaction || typeof transaction.id !== "string" || typeof transaction.itemId !== "string" ||
            typeof transaction.itemName !== "string" || !Number.isFinite(change) ||
            !Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(before) || before < 0 ||
            !Number.isFinite(after) || after < 0 || typeof transaction.createdAt !== "string") {
            throw new Error("A saved inventory transaction is invalid.");
        }
        if (!transaction.id || ids.has(transaction.id)) throw new Error("Saved inventory transaction IDs must be unique.");
        ids.add(transaction.id);
        if (transaction.supplyRequestId) {
            var receivedKey = transaction.supplyRequestId + ":" + transaction.itemId;
            if (receivedLines.has(receivedKey)) throw new Error("A delivery cannot have duplicate stock-in transactions for an item.");
            receivedLines.add(receivedKey);
        }
        return {
            id: transaction.id, itemId: transaction.itemId, itemName: transaction.itemName,
            type: String(transaction.type || "Adjustment"), quantity: quantity,
            change: change, before: before, after: after,
            note: String(transaction.note || ""), source: String(transaction.source || "manual"),
            supplyRequestId: transaction.supplyRequestId ? String(transaction.supplyRequestId) : "",
            createdAt: transaction.createdAt
        };
    });
}
var inventory = [];
var supplyRequests = [];
var inventoryTransactions = [];
try {
    if (storedState && storedState.inventory !== undefined && !Array.isArray(storedState.inventory)) {
        throw new Error("Saved inventory records have an unsupported format.");
    }
    if (storedState && storedState.supplyRequests !== undefined && !Array.isArray(storedState.supplyRequests)) {
        throw new Error("Saved supply requests have an unsupported format.");
    }
    if (storedState && storedState.inventoryTransactions !== undefined && !Array.isArray(storedState.inventoryTransactions)) {
        throw new Error("Saved inventory history has an unsupported format.");
    }
    inventory = storedState && Array.isArray(storedState.inventory)
        ? normalizeInventory(storedState.inventory)
        : inventoryFromLegacySupplies(supplies);
    supplyRequests = storedState && Array.isArray(storedState.supplyRequests) ? normalizeSupplyRequests(storedState.supplyRequests) : [];
    inventoryTransactions = storedState && Array.isArray(storedState.inventoryTransactions) ? normalizeInventoryTransactions(storedState.inventoryTransactions) : [];
} catch (error) {
    storageReady = false;
    storageError = "Saved logistics data could not be read (" + error.message + "). Logistics changes are disabled to protect the records.";
    inventory = [];
    supplyRequests = [];
    inventoryTransactions = [];
}
var hours = ["9:00", "9:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "1:00", "1:30", "2:00", "2:30", "3:00", "3:30", "4:00", "4:30"];
var bal = function (p) { return p.tx.reduce(function (a, t) { return a + t.cost - (t.discount || 0) - t.paid; }, 0); };
function notice(message) { $("#appNotice").textContent = message; }
function updateNotificationCount() {
    var count = bookings.filter(function (b) { return (b.status || "pending") === "pending"; }).length;
    var badge = $("#notificationCount");
    if (badge) {
        badge.textContent = count ? String(count) : "";
        $("#notificationBtn").setAttribute("aria-label", count ? "Show notifications, " + count + " pending appointments" : "Show notifications, none pending");
    }
}
function canMutate() {
    if (!storageReady) { notice(storageError); return false; }
    if (!navigator.onLine) { notice("Offline mode is read-only. Reconnect to make changes."); return false; }
    return true;
}
function saveFailureMessage() {
    return storageError || (!navigator.onLine ? "Offline mode is read-only. Reconnect to save changes." : "Changes could not be saved.");
}
function captureLocalState() {
    return JSON.stringify({
        patients: patients, users: users, accounts: accounts, bookings: bookings,
        bufferMinutes: bufferMinutes, supplies: legacySupplyRows(), inventory: inventory,
        supplyRequests: supplyRequests, inventoryTransactions: inventoryTransactions, cleanClinic: cleanClinic
    });
}
function legacySupplyRows() {
    return inventory.map(function (item) {
        var status = item.status === "Low Stock" ? "Reorder soon" : item.status === "Out of Stock" ? "Out of stock" : "In stock";
        return [item.name, String(item.quantity), status];
    });
}
function restoreLocalState(snapshot) {
    var patientId = cur && cur.id;
    var state = JSON.parse(snapshot);
    patients = state.patients;
    users = state.users;
    accounts = state.accounts;
    bookings = state.bookings;
    bufferMinutes = state.bufferMinutes;
    supplies = Array.isArray(state.supplies) ? state.supplies : [];
    inventory = Array.isArray(state.inventory) ? normalizeInventory(state.inventory) : inventoryFromLegacySupplies(supplies);
    supplyRequests = Array.isArray(state.supplyRequests) ? normalizeSupplyRequests(state.supplyRequests) : [];
    inventoryTransactions = Array.isArray(state.inventoryTransactions) ? normalizeInventoryTransactions(state.inventoryTransactions) : [];
    supplies = legacySupplyRows();
    cleanClinic = Boolean(state.cleanClinic);
    cur = patients.filter(function (patient) { return patient.id === patientId; })[0] || patients[0];
    renderCal();
    renderPatients($("#search").value);
    renderUsers();
    renderLogistics();
    renderBilling();
    renderTab();
    $("#bufferMinutes").value = bufferMinutes;
}
function saveData() {
    if (!canMutate()) return false;
    try {
        localStorage.setItem(storageKey, JSON.stringify({
            patients: patients, users: users, accounts: accounts, bookings: bookings,
            bufferMinutes: bufferMinutes, supplies: legacySupplyRows(), inventory: inventory,
            supplyRequests: supplyRequests, inventoryTransactions: inventoryTransactions, cleanClinic: cleanClinic
        }));
        supplies = legacySupplyRows();
        return true;
    } catch (error) {
        storageReady = false;
        var quota = error.name === "QuotaExceededError" || /quota/i.test(error.message);
        storageError = quota
            ? "Browser storage is full or restricted. Export a backup, free site data, and try again. The app is read-only until storage is available."
            : "Could not save local data (" + error.message + "). Browser restrictions or corrupt storage may prevent saving; export or restore a recovery snapshot, then retry.";
        updateNetworkState();
        return false;
    }
}
function updateNetworkState() {
    if (!storageReady) notice(storageError);
    else if (!navigator.onLine) notice("Offline mode: recently stored records are read-only. Reconnect before saving.");
    else notice("Saved locally — changes are stored in this browser only. Export a backup regularly.");
    updateNotificationCount();
    var setupStatus = $("#clinicSetupStatus");
    if (setupStatus) setupStatus.textContent = cleanClinic
        ? "Clean clinic mode: seeded patient and appointment fixtures are not loaded."
        : "Demo mode: seeded patient and appointment fixtures are clearly marked. Use Start clean clinic to remove them.";
    document.querySelectorAll("#newBooking, #bookBtn, #editPatientBtn, #addTx, #recordPay, #addUser, #saveBuffer, #npCheck, #addInventoryItem, #addSupplyRequest").forEach(function (button) {
        button.disabled = !navigator.onLine || !storageReady;
    });
}
function updateAuthSetup() {
    $("#authHelp").textContent = "Choose the role for this sign-in. The selected role must match the account.";
    $("#signinBtn").textContent = "Sign In";
    $("#password").setAttribute("autocomplete", "current-password");
}
async function initializeLocalAccounts() {
    if (!accounts.length) {
        var seededAccounts = await Promise.all(readyAccounts.map(async function (ready) {
            var credentials = await makePasswordHash(ready.password);
            return {
                email: ready.email, name: ready.name, role: ready.role, status: "Active",
                salt: credentials.salt, passwordHash: credentials.hash, isReadyMade: true
            };
        }));
        accounts = seededAccounts;
        users = seededAccounts.map(function (account) {
            return [account.name, roleLabels[account.role], account.status, account.email];
        });
        if (!saveData()) throw new Error(storageError || "Ready-made accounts could not be saved.");
    } else {
        var renamed = false;
        accounts.forEach(function (account) {
            var ready = readyAccounts.filter(function (candidate) { return candidate.email === account.email; })[0];
            var user = users.filter(function (candidate) { return candidate[3] === account.email; })[0];
            if (!account.isReadyMade || !ready) return;
            if (account.name !== ready.name) {
                account.name = ready.name;
                renamed = true;
            }
            if (user && user[0] !== ready.name) {
                user[0] = ready.name;
                renamed = true;
            }
        });
        if (renamed && !saveData()) throw new Error(storageError || "Local account names could not be updated.");
    }
    updateAuthSetup();
    restoreSession();
    renderUsers();
    renderLogistics();
    renderCal();
    renderPatients($("#search").value);
    renderBilling();
    renderTab();
}
function restoreSession() {
    var email = sessionStorage.getItem("dentsyncEmail");
    var account = accounts.filter(function (candidate) { return candidate.email === email && candidate.status === "Active"; })[0];
    if (!account || sessionStorage.getItem("dentsyncRole") !== account.role) {
        sessionStorage.removeItem("dentsyncRole");
        sessionStorage.removeItem("dentsyncUser");
        sessionStorage.removeItem("dentsyncEmail");
        currentRole = null;
        currentUserName = "";
        applyRolePermissions();
        return;
    }
    currentRole = account.role;
    currentUserName = account.name;
    applyRolePermissions();
    var pageName = location.hash ? location.hash.slice(1) : "calendar";
    showPage(rolePermissions[currentRole].pages.indexOf(pageName) !== -1 ? pageName : "calendar");
}
window.addEventListener("online", updateNetworkState);
window.addEventListener("offline", updateNetworkState);
updateNetworkState();
if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(function (error) {
        notice("Offline app cache could not be installed: " + error.message);
    });
}

/* page hook: refresh the ledger whenever Billing opens */
var baseShow = showPage;
showPage = function (n) { baseShow(n); if (n == "billing") renderBilling(); };

/* ---- modal ---- */
var dlg = $("#dlg");
function modal(title, fields, cta, ok, readOnly) {
    $("#dlgTitle").textContent = title; $("#dlgErr").textContent = ""; $("#dlgOk").textContent = cta;
    $("#dlgBody").innerHTML = fields.map(function (f, i) {
        var required = f.required ? " required" : "";
        var c = f.opts ? "<select id='f" + i + "'" + required + ">" + f.opts.map(function (o) {
            var value = typeof o === "string" ? o : o.value;
            var label = typeof o === "string" ? o : o.label;
            return "<option value='" + esc(value) + "'>" + esc(label) + "</option>";
        }).join("") + "</select>"
            : "<input id='f" + i + "' type='" + (f.t || "text") + "' placeholder='" + esc(f.ph || "") + "' value='" + esc(f.v || "") + "'" + (f.t == "number" ? " min='0' step='any'" : "") + (f.minLength ? " minlength='" + f.minLength + "'" : "") + required + ">";
        return "<label for='f" + i + "'>" + esc(f.l) + "</label>" + c;
    }).join("");
    fields.forEach(function (f, i) { if (f.opts && f.v) $("#f" + i).value = f.v; });
    $("#dlgForm").onsubmit = function (e) {
        e.preventDefault();
        if (!this.reportValidity()) return;
        if (!readOnly && !canMutate()) return;
        var previousState = captureLocalState();
        var result;
        try {
            result = ok(fields.map(function (f, i) { return $("#f" + i).value.trim(); }));
        } catch (error) {
            restoreLocalState(previousState);
            $("#dlgErr").textContent = error.message || "The action could not be completed.";
            return;
        }
        if (result && typeof result.then === "function") {
            $("#dlgOk").disabled = true;
            result.then(function (err) {
                if (err) {
                    if (!storageReady || !navigator.onLine) restoreLocalState(previousState);
                    $("#dlgErr").textContent = err;
                }
                else dlg.close();
            }).catch(function (error) {
                restoreLocalState(previousState);
                $("#dlgErr").textContent = error.message || "The action could not be completed.";
            }).finally(function () { $("#dlgOk").disabled = false; });
        } else if (result) {
            if (!storageReady || !navigator.onLine) restoreLocalState(previousState);
            $("#dlgErr").textContent = result;
        }
        else dlg.close();
    };
    dlg.showModal();
    var firstField = $("#f0");
    if (firstField) firstField.focus();
}
$("#dlgCancel").onclick = function () { dlg.close(); };

/* Password recovery is managed locally by the clinic owner. */
on(".forgot-link", function () {
    modal("Sign-in help", [{ l: "Email", t: "email", v: $("#email").value }], "Show Instructions", function (v) {
        if (!v[0]) return "Enter your email address.";
        $("#email").value = v[0];
        $("#loginStatus").textContent = "No reset email is sent. Ask the clinic owner to reset this local account in Settings.";
    }, true);
});

function closeProfileDropdown() {
    $("#profileDropdown").hidden = true;
    $("#profileBtn").setAttribute("aria-expanded", "false");
}
on("#profileBtn", function () {
    var open = $("#profileDropdown").hidden;
    $("#profileDropdown").hidden = !open;
    $("#profileBtn").setAttribute("aria-expanded", String(open));
});
document.addEventListener("click", function (e) {
    var calendarDay = e.target.closest("[data-calendar-day]");
    if (calendarDay) {
        selectedDay = new Date(calendarDay.dataset.calendarDay + "T00:00");
        ws = monday(selectedDay);
        calendarView = "day";
        renderCal();
        return;
    }
    if (!e.target.closest(".profile-menu")) closeProfileDropdown();
});
$(".profile-menu").addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
        closeProfileDropdown();
        $("#profileBtn").focus();
    }
});
$(".profile-menu").addEventListener("focusout", function (e) {
    if (!this.contains(e.relatedTarget)) closeProfileDropdown();
});
on("#reloadBtn", function () {
    history.replaceState(null, "", location.pathname + location.search + "#calendar");
    window.location.reload();
});

on("#logoutBtn", function () {
    closeProfileDropdown();
    if (!confirm("Are you sure you want to log out?")) return;
    if (dlg.open) dlg.close();
    currentRole = null;
    sessionStorage.removeItem("dentsyncRole");
    sessionStorage.removeItem("dentsyncUser");
    sessionStorage.removeItem("dentsyncEmail");
    sessionStorage.removeItem("dentsyncCurrentPatient");
    currentUserName = "";
    navLinks.forEach(function (link) { link.hidden = false; });
    app.style.display = "none";
    loginBox.style.display = "flex";
    $("#loginForm").reset();
    updateAuthSetup();
    $("#loginStatus").textContent = "You have been logged out.";
    $("#search").value = "";
    renderPatients();
    pages.forEach(function (page) { page.classList.remove("active"); });
    navLinks.forEach(function (link) {
        link.classList.remove("active");
        link.removeAttribute("aria-current");
    });
    history.replaceState(null, "", location.pathname + location.search);
    $("#email").focus();
});

/* ---- calendar ---- */
function monday(d) { d = new Date(d); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }
var ws = monday(new Date()), selectedDay = new Date(), calendarView = "week";
if (!storedState) {
    var tuesday = new Date(ws);
    tuesday.setDate(tuesday.getDate() + 1);
    bookings = [
        { date: ymd(ws), h: 0, patientId: patients[0].id, name: patients[0].name, proc: "Consultation", status: "confirmed" },
        { date: ymd(tuesday), h: 2, patientId: patients[1].id, name: patients[1].name, proc: "Cleaning", status: "pending" }
    ];
    if (storageReady) saveData();
}
function renderCal() {
    var today = ymd(new Date());
    if (calendarView === "month") {
        var first = new Date(selectedDay.getFullYear(), selectedDay.getMonth(), 1);
        var gridStart = new Date(first);
        gridStart.setDate(first.getDate() - ((first.getDay() + 6) % 7));
        var h = '<caption class="sr-only">Month appointment calendar</caption><thead><tr>';
        ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach(function (day) { h += "<th scope='col'>" + day + "</th>"; });
        h += "</tr></thead><tbody>";
        for (var week = 0; week < 6; week++) {
            h += "<tr>";
            for (var col = 0; col < 7; col++) {
                var d = new Date(gridStart);
                d.setDate(gridStart.getDate() + week * 7 + col);
                var date = ymd(d);
                var dayBookings = bookings.filter(function (b) { return b.date === date; });
                var eventNames = dayBookings.map(function (b) { return currentRole === "assistant" ? "Scheduled appointment" : b.name; }).join(", ");
                h += "<td><button type='button' class='month-day-button " + (d.getMonth() !== selectedDay.getMonth() ? "outside" : "") + "' data-calendar-day='" + date + "' aria-label='" + esc(d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })) + (eventNames ? ", " + esc(dayBookings.length) + " appointments" : ", no appointments") + "'>";
                h += "<span class='month-day-number'>" + d.getDate() + "</span>";
                if (dayBookings.length) h += "<span class='month-event-list'>" + esc(dayBookings.length) + " " + (dayBookings.length === 1 ? "appointment" : "appointments") + "</span>";
                h += "</button></td>";
            }
            h += "</tr>";
        }
        $("#calGrid").className = "calendar calendar-month-grid";
        $("#calGrid").innerHTML = h + "</tbody>";
        $("#calMonth").textContent = selectedDay.toLocaleDateString("en-US", { month: "long", year: "numeric" });
        $("#calPrev").setAttribute("aria-label", "Previous month");
        $("#calNext").setAttribute("aria-label", "Next month");
    } else {
        var cols = [0, 1, 2, 3, 4, 5];
        if (calendarView === "day") cols = [Math.round((new Date(ymd(selectedDay) + "T00:00") - ws) / 864e5)];
        function dt(c) { var d = new Date(ws); d.setDate(d.getDate() + c); return d; }
        var h = "<caption class=sr-only>Appointment schedule</caption><thead><tr><th scope=col>Time</th>";
        cols.forEach(function (c) { var d = dt(c); h += "<th scope=col" + (ymd(d) == today ? ' class="today"' : "") + ">" + d.toLocaleDateString("en-US", { weekday: "short" }) + " " + d.getDate() + "</th>"; });
        h += "</tr></thead><tbody>";
        hours.forEach(function (t, r) {
            h += '<tr><th scope="row" class="time">' + t + "</th>";
            cols.forEach(function (c) {
                var ev = "", k = ymd(dt(c));
                bookings.forEach(function (b, i) {
                    if (b.date != k || b.h != r) return;
                    var name = currentRole === "assistant" ? "Scheduled appointment" : b.name;
                    var proc = currentRole === "assistant" ? "" : esc(b.proc);
                    var status = String(b.status || "pending").toLowerCase();
                    var statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
                    var statusClass = status === "pending" ? "status-pending" : status === "confirmed" ? "status-confirmed" : status === "completed" ? "status-completed" : "status-other";
                    ev += '<div class="event" tabindex="0" aria-label="' + esc(name + ", " + t + ", " + statusLabel) + '"><b>' + esc(name) + "</b>" + proc + '<span class="badge ' + statusClass + '">' + esc(statusLabel) + "</span>";
                    if (canManageAppointments()) {
                        ev += '<div class="event-actions">';
                        if (status === "pending") ev += '<button type="button" data-book-action="confirm" data-book-index="' + i + '">Confirm</button>';
                        if (status !== "completed") ev += '<button type="button" data-book-action="reschedule" data-book-index="' + i + '">Reschedule</button><button type="button" data-book-action="complete" data-book-index="' + i + '">Complete</button>';
                        ev += "</div>";
                    }
                    ev += "</div>";
                });
                h += "<td>" + ev + "</td>";
            });
            h += "</tr>";
        });
        $("#calGrid").className = "calendar";
        $("#calGrid").innerHTML = h + "</tbody>";
        $("#calMonth").textContent = (calendarView === "day" ? selectedDay : ws).toLocaleDateString("en-US", { month: "long", year: "numeric" });
        $("#calPrev").setAttribute("aria-label", calendarView === "day" ? "Previous day" : "Previous week");
        $("#calNext").setAttribute("aria-label", calendarView === "day" ? "Next day" : "Next week");
    }
    ["week", "day", "month"].forEach(function (view) {
        var button = $("#view" + view.charAt(0).toUpperCase() + view.slice(1));
        button.classList.toggle("gray", calendarView !== view);
        button.setAttribute("aria-pressed", String(calendarView === view));
    });
    updateNotificationCount();
}
function moveCalendar(direction) {
    if (calendarView === "month") selectedDay.setMonth(selectedDay.getMonth() + direction);
    else selectedDay.setDate(selectedDay.getDate() + direction * (calendarView === "day" ? 1 : 7));
    ws = calendarView === "day" ? monday(selectedDay) : monday(selectedDay);
    renderCal();
}
on("#calPrev", function () { moveCalendar(-1); });
on("#calNext", function () { moveCalendar(1); });
on("#calToday", function () { selectedDay = new Date(); ws = monday(selectedDay); renderCal(); });
on("#viewWeek", function () { calendarView = "week"; ws = monday(selectedDay); renderCal(); });
on("#viewDay", function () { calendarView = "day"; ws = monday(selectedDay); renderCal(); });
on("#viewMonth", function () { calendarView = "month"; renderCal(); });
function bookModal(preset, editing) {
    if (!canManageAppointments()) return;
    if (!patients.length) {
        notice("Add a patient before creating an appointment.");
        return;
    }
    var booking = typeof editing == "number" ? bookings[editing] : null;
    var selectedPatient = preset ? cur.id : booking ? booking.patientId : patients[0].id;
    var fields = [
        { l: "Patient", opts: patients.map(function (p) { return { value: p.id, label: p.name + " (" + p.id + ")" }; }), v: selectedPatient },
        { l: "Procedure", ph: "e.g. Cleaning", v: booking ? booking.proc : "" },
        { l: "Date", t: "date", v: booking ? booking.date : ymd(new Date()) },
        { l: "Time", opts: hours, v: booking ? hours[booking.h] : hours[0] }
    ];
    modal(booking ? "Reschedule appointment" : "New booking", fields, booking ? "Save Changes" : "Save Booking", function (v) {
        if (!v[1]) return "Enter the procedure.";
        var d = new Date(v[2] + "T00:00");
        if (isNaN(d)) return "Choose a date.";
        if (d.getDay() === 0) return "The calendar runs Monday to Saturday. Pick another day.";
        var patient = patients.filter(function (candidate) { return candidate.id === v[0]; })[0];
        if (!patient) return "Choose a patient.";
        var target = { date: v[2], h: hours.indexOf(v[3]), name: patient.name, proc: v[1], patientId: patient.id, status: "pending" };
        var interval = 30 + bufferMinutes;
        var conflict = bookings.some(function (other, i) {
            return i !== editing && other.date === target.date && Math.abs(other.h - target.h) * 30 < interval;
        });
        if (conflict) return "This appointment conflicts with another booking or the " + bufferMinutes + "-minute buffer. Choose another time.";
        if (booking) bookings[editing] = target;
        else bookings.push(target);
        if (!saveData()) return saveFailureMessage();
        selectedDay = d; ws = monday(d); renderCal(); showPage("calendar");
        notice("Appointment saved. Confirmation is recorded locally; no patient message was sent.");
    });
}
on("#newBooking", function () { bookModal(false); });
on("#bookBtn", function () { bookModal(true); });
on("#notificationBtn", function () {
    var count = bookings.filter(function (b) { return b.status === "pending"; }).length;
    notice(count ? count + " appointment(s) need confirmation. Notifications are local to this browser." : "No appointment notifications.");
});

/* ---- search ---- */
$("#search").addEventListener("input", function () { renderPatients(this.value); if (this.value.trim()) showPage("patients"); });

/* ---- patients ---- */
function renderPatients(q) {
    if (currentRole === "assistant") {
        $("#patientTable").innerHTML = "<caption class=sr-only>Patient directory</caption><tbody><tr><td>Patient records are not available to this role.</td></tr></tbody>";
        return;
    }
    q = (q || "").trim().toLowerCase();
    var h = "<caption class=sr-only>Patient directory</caption><thead><tr><th scope=col>ID</th><th scope=col>Name</th><th scope=col>Phone</th><th scope=col>Last Visit</th><th scope=col>Balance</th></tr></thead><tbody>", n = 0;
    patients.forEach(function (p) {
        if (q && (p.id + p.name + p.phone).toLowerCase().indexOf(q) < 0) return;
        n++;
        h += '<tr><td>' + p.id + '</td><td><a href="#patient" data-open="' + p.id + '">' + esc(p.name) + "</a></td><td>" + esc(p.phone) + "</td><td>" + esc(p.last) + '</td><td class="' + (bal(p) ? "warn" : "ok") + '">' + peso(bal(p)) + "</td></tr>";
    });
    if (!n) h += '<tr><td colspan="5">No patients match “' + esc(q) + "”. Try a name, ID, or phone number.</td></tr>";
    $("#patientTable").innerHTML = h + "</tbody>";
}
function npMsg(h) { $("#npResult").innerHTML = h; }
on("#newPatientBtn", function () { $("#npName").scrollIntoView({ behavior: "smooth", block: "center" }); $("#npName").focus(); });
$("#npForm").addEventListener("submit", function (e) { e.preventDefault(); $("#npCheck").click(); });
$("#npForm").addEventListener("input", function () {
    var name = $("#npName").value.trim();
    var birth = $("#npBirth").value;
    if (name && birth) {
        var duplicate = findDuplicate(name, birth);
        if (duplicate) {
            npMsg('<p class="form-error"><b>Possible duplicate:</b> ' + esc(duplicate.patient.id + " " + duplicate.patient.name) + ' (same birthdate and matching normalized name).</p><a href="#patient" class="action-btn open-btn" data-open="' + duplicate.patient.id + '">Open Record</a>');
            $("#npCheck").disabled = true;
            return;
        }
    }
    $("#npCheck").disabled = false;
    npMsg("<p>Check the name and birthdate first. Any matching record appears here.</p>");
});
function normalizeName(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
function duplicateMatch(patient, name, birthdate) {
    if (!patient.birth || !birthdate || patient.birth !== birthdate) return null;
    var existing = normalizeName(patient.name).split(" ").filter(Boolean);
    var entered = normalizeName(name).split(" ").filter(Boolean);
    if (!entered.length) return null;
    var exact = normalizeName(patient.name) === normalizeName(name);
    var existingCore = existing.filter(function (part) { return part.length > 1; });
    var enteredCore = entered.filter(function (part) { return part.length > 1; });
    var firstLast = existingCore.length && enteredCore.length &&
        existingCore[0] === enteredCore[0] &&
        existingCore[existingCore.length - 1] === enteredCore[enteredCore.length - 1];
    return exact || firstLast ? { exact: exact, patient: patient } : null;
}
function findDuplicate(name, birthdate, excludeId) {
    var match = null;
    patients.forEach(function (patient) {
        if (excludeId && patient.id === excludeId) return;
        var candidate = duplicateMatch(patient, name, birthdate);
        if (candidate && (!match || candidate.exact)) match = candidate;
    });
    return match;
}
on("#npCheck", function () {
    var n = $("#npName").value.trim(), b = $("#npBirth").value;
    if (!normalizeName(n) || !b) return npMsg('<p class="form-error">Enter the full name and birthdate to check for an existing record.</p>');
    if (b > ymd(new Date()) || isNaN(new Date(b + "T00:00"))) return npMsg('<p class="form-error">Enter a valid birthdate that is not in the future.</p>');
    var m = findDuplicate(n, b);
    if (m) npMsg("<b>Possible existing record</b><p>" + m.patient.id + " " + esc(m.patient.name) + "<br>Born " + (m.patient.birth || "not recorded") + '</p><a href="#patient" class="action-btn open-btn" data-open="' + m.patient.id + '">Open Record</a>');
    else npMsg("<b>No existing record found</b><p>It is safe to create a record for " + esc($("#npName").value.trim()) + '.</p><button type="button" class="action-btn open-btn" data-act="create">Create Patient</button>');
});
function createPatient() {
    if (!canMutate()) return;
    var birth = $("#npBirth").value;
    var name = $("#npName").value.trim();
    if (!name || !birth) { npMsg('<p class="form-error">Enter the full name and birthdate.</p>'); return; }
    if (birth > ymd(new Date())) { npMsg('<p class="form-error">Birthdate cannot be in the future.</p>'); return; }
    if (findDuplicate(name, birth)) { npMsg('<p class="form-error">A possible duplicate record exists. Open it or correct the name/birthdate before creating.</p>'); return; }
    var phone = $("#npPhone").value.trim();
    if (phone && phone.replace(/\D/g, "").length < 7) { npMsg('<p class="form-error">Enter a valid phone number with at least 7 digits.</p>'); return; }
    var nextNumber = patients.reduce(function (max, patient) {
        var match = /^P-(\d+)$/i.exec(patient.id || "");
        return match ? Math.max(max, Number(match[1])) : max;
    }, 0) + 1;
    var id = "P-" + String(nextNumber).padStart(3, "0");
    var p = {
        id: id,
        name: name,
        phone: phone || "—",
        birth: birth,
        address: $("#npAddress").value.trim(),
        emergency: $("#npEmergency").value.trim(),
        conditions: $("#npConditions").value.trim(),
        allergies: "",
        meds: "",
        dnote: "",
        last: "—",
        tx: [],
        notes: [],
        payments: [],
        health: {}
    };
    patients.push(p);
    if (!saveData()) {
        patients.pop();
        renderPatients($("#search").value);
        npMsg('<p class="form-error">' + esc(saveFailureMessage()) + "</p>");
        return;
    }
    renderPatients($("#search").value);
    $("#npForm").reset();
    npMsg('<b class="ok">Patient added</b><p>' + id + " " + esc(p.name) + ' is now in the list.</p><a href="#patient" class="action-btn open-btn" data-open="' + id + '">Open Record</a>');
}

/* ---- patient record tabs ---- */
function openPatient(id) {
    var patient = patients.filter(function (p) { return p.id == id; })[0];
    if (!patient) return;
    cur = patient;
    sessionStorage.setItem("dentsyncCurrentPatient", cur.id);
    tab = "overview"; renderTab(); showPage("patient");
}
function age(b) { if (!b) return "—"; var d = new Date(b), n = new Date(), a = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--; return a + " yrs (" + b + ")"; }
function fld(l, v) { return "<p><b>" + l + ":</b> " + esc(v || "—") + "</p>"; }
function renderTab() {
    if (currentRole === "assistant") {
        $("#pName").textContent = "";
        $("#pId").textContent = "";
        $("#tabBody").textContent = "";
        return;
    }
    if (!cur) {
        $("#pName").textContent = "";
        $("#pId").textContent = "";
        $("#tabBody").innerHTML = '<div class="box"><h3>No patient selected</h3><p>Add or import a patient to open a record.</p></div>';
        return;
    }
    var p = cur, h = "";
    $("#pName").textContent = p.name; $("#pId").textContent = p.id;
    document.querySelectorAll("[data-tab]").forEach(function (a) {
        a.hidden = currentRole === "secretary" && ["medical", "treatments", "notes"].indexOf(a.dataset.tab) !== -1;
        if (a.hidden && a.dataset.tab === tab) tab = "overview";
        a.classList.toggle("current", a.dataset.tab == tab);
        a.setAttribute("aria-pressed", String(a.dataset.tab == tab));
    });
    var contact = '<div class="box"><h3>Contact details</h3>' + fld("Age / birthdate", age(p.birth)) + fld("Phone", p.phone) + fld("Address", p.address) + fld("Emergency contact", p.emergency) + "</div>";
    var health = p.health || {};
    var med = '<div class="box"><h3>Medical condition and health questionnaire</h3>' + fld("Conditions", p.conditions) + fld("Allergies", p.allergies) + fld("Medications", p.meds) + fld("Notes for dentist", p.dnote) + fld("Current/recent treatment", health.treatment) + fld("Pregnant (if applicable)", health.pregnant) + fld("Tobacco use", health.tobacco) + fld("Blood pressure / other concerns", health.concerns) + "</div>";
    if (tab == "overview") {
        h = '<div class="boxes">' + contact + (currentRole === "owner" ? med : "") + "</div>";
        if (currentRole === "owner") {
            h += '<div class="box visits"><h3>Recent visits and post-op notes</h3>';
            p.tx.slice().reverse().forEach(function (t) { h += '<div class="visit"><span>' + esc(t.date) + "</span><span>" + esc(t.tooth + " " + t.proc) + "</span><span>" + esc(t.dentist) + "</span><small>" + (t.note ? esc(t.note) : "No post-op note recorded.") + "</small></div>"; });
            if (!p.tx.length) h += '<div class="visit"><small>No visits yet. Use Book to schedule the first appointment.</small></div>';
            h += "</div>";
        }
    } else if (tab == "medical") {
        h = '<div class="boxes">' + med + '<div class="box sum"><h3>Emergency contact</h3>' + fld("Name and phone", p.emergency) + "</div></div>";
    } else if (tab == "treatments") {
        h = '<div class="table-scroll"><table class="data"><caption class="sr-only">Patient treatments</caption><thead><tr><th scope=col>Date</th><th scope=col>Tooth</th><th scope=col>Procedure</th><th scope=col>Dentist</th><th scope=col>Status</th></tr></thead><tbody>';
        p.tx.forEach(function (t) { var b = t.cost - (t.discount || 0) - t.paid; h += "<tr><td>" + esc(t.date) + "</td><td>" + esc(t.tooth) + "</td><td>" + esc(t.proc) + "</td><td>" + esc(t.dentist) + '</td><td><span class="badge ' + (!b ? "ok" : t.paid ? "warn" : "err") + '">' + (!b ? "Paid" : t.paid ? "Partial" : "Unpaid") + "</span></td></tr>"; });
        if (!p.tx.length) h += '<tr><td colspan="5">No treatments recorded yet.</td></tr>';
        h += "</tbody></table></div>";
    } else if (tab == "billing") {
        var cost = p.tx.reduce(function (a, t) { return a + t.cost - (t.discount || 0); }, 0);
        h = '<div class="boxes"><div class="box sum"><h3>Total billed</h3><p class="big">' + peso(cost) + '</p></div><div class="box sum"><h3>Outstanding balance</h3><p class="big ' + (bal(p) ? "warn" : "ok") + '">' + peso(bal(p)) + '</p></div></div><p style="margin-top:20px"><a href="#billing" class="btn gray" data-go="billing">Open full ledger</a></p>';
    } else {
        h = '<div class="box"><h3>Notes</h3>';
        p.notes.forEach(function (n) { h += "<p><b>" + esc(n.date) + ":</b> " + esc(n.text) + "</p>"; });
        if (!p.notes.length) h += "<p>No notes yet. Add the first one below.</p>";
        h += '<div class="note-form"><input id="noteIn" type="text" placeholder="Write a note about this patient" aria-label="New note"><button type="button" class="btn gray" data-act="note">Add Note</button></div></div>';
    }
    $("#tabBody").innerHTML = h;
}

/* ---- billing ---- */
function renderBilling() {
    if (currentRole === "assistant") {
        $("#ledgerName").textContent = "";
        $("#balanceTable").textContent = "";
        $("#clinicBalTotal").textContent = "";
        $("#ledgerTable").textContent = "";
        $("#paymentTable").textContent = "";
        $("#balTotal").textContent = "";
        return;
    }
    var clinicBalance = patients.reduce(function (total, patient) { return total + bal(patient); }, 0);
    var balances = "<caption class=sr-only>Patient balances</caption><thead><tr><th scope=col>Patient ID</th><th scope=col>Patient</th><th scope=col>Outstanding</th><th scope=col>Ledger</th></tr></thead><tbody>";
    patients.forEach(function (patient) {
        balances += "<tr><td>" + esc(patient.id) + "</td><td>" + esc(patient.name) + "</td><td>" + peso(bal(patient)) + '</td><td><button type="button" class="action-btn open-btn" data-billing-patient="' + esc(patient.id) + '">View Ledger</button></td></tr>';
    });
    if (!patients.length) balances += '<tr><td colspan="4">No patient balances yet.</td></tr>';
    $("#balanceTable").innerHTML = balances + "</tbody>";
    $("#clinicBalTotal").textContent = peso(clinicBalance);
    var p = cur;
    if (!p) {
        $("#ledgerName").textContent = "No patient selected";
        $("#ledgerTable").innerHTML = "<tbody><tr><td>No patient ledger yet.</td></tr></tbody>";
        $("#paymentTable").innerHTML = "<tbody><tr><td>No payments yet.</td></tr></tbody>";
        $("#balTotal").textContent = peso(0);
        return;
    }
    $("#ledgerName").textContent = p.name;
    var h = "<caption class=sr-only>Patient ledger</caption><thead><tr><th scope=col>Date</th><th scope=col>Tooth</th><th scope=col>Procedure</th><th scope=col>Dentist</th><th scope=col>Cost</th><th scope=col>Discount</th><th scope=col>Paid</th><th scope=col>Balance</th></tr></thead><tbody>";
    p.tx.forEach(function (t) { var b = t.cost - (t.discount || 0) - t.paid; h += "<tr><td>" + esc(t.date) + "</td><td>" + esc(t.tooth) + "</td><td>" + esc(t.proc) + "</td><td>" + esc(t.dentist) + "</td><td>" + peso(t.cost) + "</td><td>" + peso(t.discount || 0) + "</td><td>" + peso(t.paid) + '</td><td class="' + (b ? "warn" : "ok") + '">' + peso(b) + "</td></tr>"; });
    if (!p.tx.length) h += '<tr><td colspan="8">No treatments yet. Choose Add treatment to start this ledger.</td></tr>';
    $("#ledgerTable").innerHTML = h + "</tbody>";
    var payments = "<caption class=sr-only>Payment history</caption><thead><tr><th scope=col>Date</th><th scope=col>Amount</th><th scope=col>Method</th><th scope=col>Status</th></tr></thead><tbody>";
    (p.payments || []).forEach(function (payment) { payments += "<tr><td>" + esc(payment.date) + "</td><td>" + peso(payment.amount) + "</td><td>" + esc(payment.method) + '</td><td><span class="badge ok">' + esc(payment.status) + "</span></td></tr>"; });
    if (!(p.payments || []).length) payments += '<tr><td colspan="4">No payments recorded.</td></tr>';
    $("#paymentTable").innerHTML = payments + "</tbody>";
    $("#balTotal").textContent = peso(bal(p));
}
function refreshAll() { renderBilling(); renderPatients($("#search").value); renderTab(); }
on("#editPatientBtn", function () {
    if (!cur) { notice("Select or add a patient first."); return; }
    var patient = cur;
    var fields = [
        { l: "Full name", v: patient.name }, { l: "Birthdate", t: "date", v: patient.birth },
        { l: "Phone", t: "tel", v: patient.phone }, { l: "Address", v: patient.address },
        { l: "Emergency contact", v: patient.emergency }
    ];
    var keys = ["name", "birth", "phone", "address", "emergency"];
    if (currentRole === "owner") {
        patient.health = patient.health || {};
        fields = fields.concat([
            { l: "Conditions", v: patient.conditions }, { l: "Allergies", v: patient.allergies },
            { l: "Medications", v: patient.meds }, { l: "Notes for dentist", v: patient.dnote },
            { l: "Current/recent treatment", v: patient.health.treatment },
            { l: "Pregnant (if applicable)", v: patient.health.pregnant },
            { l: "Tobacco use", v: patient.health.tobacco },
            { l: "Blood pressure / other concerns", v: patient.health.concerns }
        ]);
        keys = keys.concat(["conditions", "allergies", "meds", "dnote"]);
    }
    modal("Edit patient", fields, "Save Changes", function (v) {
        if (!v[0]) return "Enter the patient's full name.";
        if (v[1] && v[1] > ymd(new Date())) return "Birthdate cannot be in the future.";
        if (v[1] && findDuplicate(v[0], v[1], patient.id)) return "This edit matches another patient. Review the duplicate-record match policy.";
        // Keep existing appointments in sync with a changed patient name.
        bookings.forEach(function (b) {
            if (b.patientId === patient.id || (!b.patientId && b.name === patient.name)) b.name = v[0];
        });
        keys.forEach(function (key, i) { patient[key] = v[i]; });
        if (currentRole === "owner") {
            patient.health.treatment = v[9];
            patient.health.pregnant = v[10];
            patient.health.tobacco = v[11];
            patient.health.concerns = v[12];
        }
        if (!saveData()) return saveFailureMessage();
        refreshAll(); renderCal();
    });
});
function toothOptions() {
    var opts = [{ value: "", label: "Select tooth number" }];
    for (var n = 1; n <= 32; n++) opts.push({ value: "#" + n, label: "#" + n });
    return opts;
}
on("#addTx", function () {
    if (!cur) { notice("Select or add a patient before adding a treatment."); return; }
    modal("Add treatment", [{ l: "Date", t: "date", v: ymd(new Date()) }, { l: "Tooth Number", opts: toothOptions(), required: true }, { l: "Procedure", ph: "e.g. Filling" }, { l: "Dentist", ph: "e.g. Dr. [Name]" }, { l: "Cost (₱)", t: "number" }, { l: "Discount (₱)", t: "number", v: "0" }, { l: "Paid now (₱)", t: "number", v: "0" }, { l: "Post-op note", ph: "Optional note for this visit" }], "Add Treatment", function (v) {
        var c = parseFloat(v[4]), discount = parseFloat(v[5] || 0), pd = parseFloat(v[6] || 0);
        if (!v[0] || !v[1] || !v[2]) return "Fill in the date, tooth, and procedure.";
        if (!Number.isFinite(c) || !(c > 0)) return "Enter a cost greater than zero.";
        if (!Number.isFinite(discount) || discount < 0 || discount > c) return "Discount must be between ₱ 0 and the cost.";
        if (!Number.isFinite(pd) || pd < 0 || pd > c - discount) return "Paid amount must be between ₱ 0 and the discounted cost.";
        cur.tx.push({ date: v[0], tooth: v[1], proc: v[2], dentist: v[3] || "Dr. [Name]", cost: c, discount: discount, paid: pd, note: v[7] });
        cur.last = new Date(v[0] + "T00:00").toLocaleDateString("en-US", { month: "short", day: "2-digit" });
        if (!saveData()) return saveFailureMessage();
        refreshAll();
    });
});
on("#recordPay", function () {
    if (!cur) { notice("Select or add a patient before recording payment."); return; }
    modal("Record payment", [{ l: "Amount (₱)", t: "number", ph: "Outstanding: " + peso(bal(cur)) }, { l: "Method", opts: ["Cash", "GCash", "Card", "Bank transfer"] }], "Record Payment", function (v) {
        var a = parseFloat(v[0]);
        if (!bal(cur)) return "This ledger has no outstanding balance.";
        if (!Number.isFinite(a) || !(a > 0)) return "Enter an amount greater than zero.";
        if (a > bal(cur)) return "Amount is more than the outstanding balance of " + peso(bal(cur)) + ".";
        var amount = parseFloat(v[0]);
        cur.tx.forEach(function (t) { var take = Math.min(t.cost - (t.discount || 0) - t.paid, a); t.paid += take; a -= take; });
        cur.payments = cur.payments || [];
        cur.payments.unshift({
            date: ymd(new Date()), amount: amount, method: v[1], status: "Completed"
        });
        if (!saveData()) return saveFailureMessage();
        refreshAll();
    });
});
on("#printBtn", function () {
    var patient = cur;
    $("#receiptPatient").textContent = patient ? patient.name : "—";
    $("#receiptPatientId").textContent = patient ? patient.id : "—";
    $("#receiptDate").textContent = new Date().toLocaleString("en-US");
    $("#receiptBalance").textContent = patient ? peso(bal(patient)) : peso(0);
    var ledger = "<table><thead><tr><th>Date</th><th>Procedure</th><th>Cost</th><th>Paid</th><th>Balance</th></tr></thead><tbody>";
    if (patient) {
        patient.tx.forEach(function (t) {
            ledger += "<tr><td>" + esc(t.date) + "</td><td>" + esc(t.proc) + "</td><td>" + peso(t.cost - (t.discount || 0)) + "</td><td>" + peso(t.paid) + "</td><td>" + peso(t.cost - (t.discount || 0) - t.paid) + "</td></tr>";
        });
    }
    ledger += patient && patient.tx.length ? "" : '<tr><td colspan="5">No treatment records</td></tr>';
    $("#receiptLedger").innerHTML = ledger + "</tbody></table>";
    var payments = "<table><thead><tr><th>Date</th><th>Amount</th><th>Method</th></tr></thead><tbody>";
    var paymentRows = patient && patient.payments ? patient.payments : [];
    paymentRows.forEach(function (payment) {
        payments += "<tr><td>" + esc(payment.date) + "</td><td>" + peso(payment.amount) + "</td><td>" + esc(payment.method) + "</td></tr>";
    });
    payments += paymentRows.length ? "" : '<tr><td colspan="3">No payments recorded</td></tr>';
    $("#receiptPayments").innerHTML = payments + "</tbody></table>";
    document.body.classList.add("print-receipt");
    window.addEventListener("afterprint", function () { document.body.classList.remove("print-receipt"); }, { once: true });
    window.print();
});

/* ---- settings ---- */
function renderUsers() {
    var h = "<caption class=sr-only>Clinic users</caption><thead><tr><th scope=col>Name</th><th scope=col>Role</th><th scope=col>Status</th><th scope=col>Account</th></tr></thead><tbody>";
    users.forEach(function (u) {
        var email = u[3] || "";
        var reset = email ? '<button type="button" class="user-reset" data-user-reset="' + esc(email) + '">Reset Password</button>' : "—";
        h += "<tr><td>" + esc(u[0]) + "</td><td>" + esc(u[1]) + '</td><td><span class="badge ' + (u[2] == "Active" ? "ok" : "warn") + '">' + esc(u[2]) + "</span></td><td>" + reset + "</td></tr>";
    });
    $("#usersTable").innerHTML = h + "</tbody>";
}
var deliveryMonth = new Date();
var selectedDeliveryDate = ymd(new Date());
function canViewLogistics() {
    return hasPermission("logistics.view") || hasPermission("logistics.manage");
}
function canManageLogistics() {
    if (!hasPermission("logistics.manage")) {
        notice("You do not have permission to manage Logistics records.");
        return false;
    }
    return canMutate();
}
function logisticsId(prefix) {
    var id;
    do {
        id = prefix + "-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 7).toUpperCase();
    } while (inventory.some(function (item) { return item.id === id; }) ||
        supplyRequests.some(function (request) { return request.id === id; }) ||
        inventoryTransactions.some(function (transaction) { return transaction.id === id; }));
    return id;
}
function logisticsBadge(status) {
    var className = status === "In Stock" || status === "Received" ? "ok"
        : status === "Low Stock" || status === "Pending" || status === "Scheduled" || status === "In Transit" ? "warn"
            : status === "Out of Stock" ? "err" : "";
    return '<span class="badge ' + className + '">' + esc(status) + "</span>";
}
function requestItemsLabel(request) {
    return request.items.map(function (line) {
        var item = inventory.filter(function (candidate) { return candidate.id === line.itemId; })[0];
        return esc(item ? item.name : line.itemName || "Removed item") + " × " + esc(line.quantity);
    }).join(", ");
}
function outstandingRequests() {
    return supplyRequests.filter(function (request) {
        return request.status !== "Received" && request.status !== "Cancelled";
    });
}
function upcomingRequests() {
    var today = ymd(new Date());
    return outstandingRequests().filter(function (request) {
        return request.expectedDate >= today;
    }).sort(function (a, b) {
        return a.expectedDate.localeCompare(b.expectedDate);
    });
}
function renderLogistics() {
    inventory.forEach(function (item) { item.status = inventoryStatus(item); });
    renderLogisticsTabs();
    renderOverview();
    renderInventory();
    renderSupplySchedule();
    renderDeliveryCalendar();
}
function renderLogisticsTabs() {
    if (!canViewLogistics()) return;
    document.querySelectorAll("[data-logistics-tab]").forEach(function (button) {
        var active = button.dataset.logisticsTab === activeLogisticsTab;
        button.classList.toggle("active", active);
        button.setAttribute("aria-selected", String(active));
        document.querySelector('[data-logistics-panel="' + button.dataset.logisticsTab + '"]').hidden = !active;
    });
}
var activeLogisticsTab = "overview";
function showLogisticsTab(tabName) {
    if (!canViewLogistics()) return;
    if (["overview", "inventory", "supply"].indexOf(tabName) === -1) return;
    activeLogisticsTab = tabName;
    renderLogisticsTabs();
}
document.querySelectorAll("[data-logistics-tab]").forEach(function (button) {
    button.addEventListener("click", function () { showLogisticsTab(this.dataset.logisticsTab); });
});
function renderOverview() {
    var lowStock = inventory.filter(function (item) { return item.status === "Low Stock"; }).length;
    var outOfStock = inventory.filter(function (item) { return item.status === "Out of Stock"; }).length;
    var available = inventory.reduce(function (total, item) { return total + item.quantity; }, 0);
    $("#statTotalItems").textContent = String(inventory.length);
    $("#statAvailableStocks").textContent = available.toLocaleString("en-US");
    $("#statLowStock").textContent = String(lowStock);
    $("#statOutOfStock").textContent = String(outOfStock);
    $("#statPendingDeliveries").textContent = String(outstandingRequests().length);

    var upcoming = upcomingRequests().slice(0, 5);
    var upcomingHtml = upcoming.length ? '<ul class="logistics-list">' : '<p class="logistics-empty">No upcoming deliveries.</p>';
    upcoming.forEach(function (request) {
        upcomingHtml += '<li><button type="button" class="logistics-link" data-supply-view="' + esc(request.id) + '">' +
            '<strong>' + esc(request.expectedDate) + " · " + esc(request.supplier) + "</strong><span>" +
            requestItemsLabel(request) + "</span></button></li>";
    });
    if (upcoming.length) upcomingHtml += "</ul>";
    $("#overviewUpcoming").innerHTML = upcomingHtml;

    var recent = inventoryTransactions.slice().sort(function (a, b) {
        return b.createdAt.localeCompare(a.createdAt);
    }).slice(0, 6);
    var history = "<thead><tr><th scope=col>Date</th><th scope=col>Item</th><th scope=col>Movement</th><th scope=col>Quantity</th></tr></thead><tbody>";
    recent.forEach(function (transaction) {
        var quantity = transaction.change > 0 ? "+" + transaction.change : String(transaction.change);
        history += "<tr><td>" + esc(transaction.createdAt.slice(0, 10)) + "</td><td>" + esc(transaction.itemName) +
            "</td><td>" + esc(transaction.type) + "</td><td>" + esc(quantity) + "</td></tr>";
    });
    if (!recent.length) history += '<tr><td colspan="4">No inventory activity recorded.</td></tr>';
    $("#overviewTransactions").innerHTML = history + "</tbody>";
}
function renderInventoryFilters() {
    var categorySelect = $("#inventoryCategory");
    var selectedCategory = categorySelect.value;
    var categories = Array.from(new Set(inventory.map(function (item) { return item.category; }))).sort();
    categorySelect.innerHTML = '<option value="">All categories</option>' + categories.map(function (category) {
        return '<option value="' + esc(category) + '">' + esc(category) + "</option>";
    }).join("");
    if (categories.indexOf(selectedCategory) !== -1) categorySelect.value = selectedCategory;
}
function renderInventory() {
    renderInventoryFilters();
    var query = $("#inventorySearch").value.trim().toLowerCase();
    var category = $("#inventoryCategory").value;
    var status = $("#inventoryStatus").value;
    var sort = $("#inventorySort").value;
    var rows = inventory.filter(function (item) {
        return (!query || [item.name, item.sku, item.category, item.location].some(function (value) {
            return value.toLowerCase().indexOf(query) !== -1;
        })) && (!category || item.category === category) && (!status || item.status === status);
    });
    rows.sort(function (a, b) {
        var left = a[sort], right = b[sort];
        if (typeof left === "number") return left - right || a.name.localeCompare(b.name);
        return String(left).localeCompare(String(right)) || a.name.localeCompare(b.name);
    });
    var h = "<thead><tr><th scope=col>Item Name</th><th scope=col>Category</th><th scope=col>SKU</th><th scope=col>Quantity</th><th scope=col>Unit</th><th scope=col>Minimum Stock</th><th scope=col>Location</th><th scope=col>Status</th><th scope=col>Actions</th></tr></thead><tbody>";
    rows.forEach(function (item) {
        h += '<tr><td>' + esc(item.name) + "</td><td>" + esc(item.category) + "</td><td>" + esc(item.sku) +
            "</td><td>" + esc(item.quantity) + "</td><td>" + esc(item.unit) + "</td><td>" + esc(item.minimumStock) +
            "</td><td>" + esc(item.location) + "</td><td>" + logisticsBadge(item.status) + '</td><td class="logistics-actions"><div class="logistics-action-list">' +
            '<button type="button" class="action-btn" data-inventory-action="view" data-inventory-id="' + esc(item.id) + '">View</button>';
        if (hasPermission("logistics.manage")) {
            h += '<button type="button" class="action-btn" data-inventory-action="edit" data-inventory-id="' + esc(item.id) + '">Edit</button>' +
                '<button type="button" class="action-btn" data-inventory-action="delete" data-inventory-id="' + esc(item.id) + '">Delete</button>' +
                '<button type="button" class="action-btn" data-inventory-action="in" data-inventory-id="' + esc(item.id) + '">Stock In</button>' +
                '<button type="button" class="action-btn" data-inventory-action="out" data-inventory-id="' + esc(item.id) + '">Stock Out</button>' +
                '<button type="button" class="action-btn" data-inventory-action="adjust" data-inventory-id="' + esc(item.id) + '">Adjust</button>';
        }
        h += "</div></td></tr>";
    });
    if (!rows.length) h += '<tr><td colspan="9">No inventory items match these filters.</td></tr>';
    $("#inventoryTable").innerHTML = h + "</tbody>";
}
function inventoryById(id) {
    return inventory.filter(function (item) { return item.id === id; })[0];
}
function inventoryTransactionsFor(id) {
    return inventoryTransactions.filter(function (transaction) { return transaction.itemId === id; })
        .sort(function (a, b) { return b.createdAt.localeCompare(a.createdAt); });
}
function openInventoryDetails(id) {
    var item = inventoryById(id);
    if (!item || !canViewLogistics()) return;
    var transactions = inventoryTransactionsFor(id);
    var history = transactions.length ? '<div class="table-scroll"><table class="data"><thead><tr><th>Date</th><th>Type</th><th>Change</th><th>Reason</th></tr></thead><tbody>' +
        transactions.map(function (transaction) {
            return "<tr><td>" + esc(transaction.createdAt.slice(0, 10)) + "</td><td>" + esc(transaction.type) +
                "</td><td>" + esc(transaction.change > 0 ? "+" + transaction.change : transaction.change) +
                "</td><td>" + esc(transaction.note || transaction.source || "—") + "</td></tr>";
        }).join("") + "</tbody></table></div>" : '<p class="logistics-empty">No stock movements recorded.</p>';
    modal("Inventory item details", [], "Close", function () {}, true);
    $("#dlgBody").innerHTML = '<dl class="logistics-details">' +
        "<dt>Item</dt><dd>" + esc(item.name) + "</dd><dt>Category</dt><dd>" + esc(item.category) +
        "</dd><dt>SKU</dt><dd>" + esc(item.sku) + "</dd><dt>Quantity</dt><dd>" + esc(item.quantity) + " " +
        esc(item.unit) + "</dd><dt>Minimum stock</dt><dd>" + esc(item.minimumStock) +
        "</dd><dt>Location</dt><dd>" + esc(item.location) + "</dd><dt>Status</dt><dd>" + logisticsBadge(item.status) +
        "</dd></dl><h3 class=\"logistics-history-title\">Inventory Transaction History</h3>" + history;
}
function openInventoryForm(id) {
    if (!canManageLogistics()) return;
    var editing = Boolean(id);
    var item = editing ? inventoryById(id) : null;
    if (editing && !item) return;
    var fields = editing ? [
        { l: "Item Name", v: item.name, required: true },
        { l: "Category", v: item.category, required: true },
        { l: "SKU", v: item.sku, required: true },
        { l: "Unit", v: item.unit, required: true },
        { l: "Minimum Stock", t: "number", v: String(item.minimumStock), required: true },
        { l: "Location", v: item.location, required: true }
    ] : [
        { l: "Item Name", required: true },
        { l: "Category", v: "General", required: true },
        { l: "SKU", required: true },
        { l: "Opening Quantity", t: "number", v: "0", required: true },
        { l: "Unit", v: "units", required: true },
        { l: "Minimum Stock", t: "number", v: "5", required: true },
        { l: "Location", v: "Main clinic", required: true }
    ];
    modal(editing ? "Edit inventory item" : "Add inventory item", fields, editing ? "Save Changes" : "Add Item", function (values) {
        if (!canManageLogistics()) return "You do not have permission to manage inventory.";
        var name = values[0].trim(), category = values[1].trim(), sku = values[2].trim();
        var unit = editing ? values[3].trim() : values[4].trim();
        var minimumStock = Number(editing ? values[4] : values[5]);
        var location = (editing ? values[5] : values[6]).trim();
        var quantity = editing ? item.quantity : Number(values[3]);
        if (!name || !category || !sku || !unit || !location) return "Complete all inventory item details.";
        if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(minimumStock) || minimumStock < 0) {
            return "Quantities and minimum stock must be zero or more.";
        }
        if (inventory.some(function (candidate) {
            return candidate.id !== id && (candidate.sku.toLowerCase() === sku.toLowerCase() ||
                candidate.name.toLowerCase() === name.toLowerCase());
        })) return "An inventory item already uses that name or SKU.";
        var previous = captureLocalState();
        if (editing) {
            item.name = name;
            item.category = category;
            item.sku = sku;
            item.unit = unit;
            item.minimumStock = minimumStock;
            item.location = location;
            item.status = inventoryStatus(item);
        } else {
            item = {
                id: logisticsId("INV"), name: name, category: category, sku: sku, quantity: quantity,
                unit: unit, minimumStock: minimumStock, location: location
            };
            item.status = inventoryStatus(item);
            inventory.push(item);
            if (quantity > 0) inventoryTransactions.push({
                id: logisticsId("TX"), itemId: item.id, itemName: item.name,
                type: "Opening Stock", quantity: quantity, change: quantity, before: 0, after: quantity,
                note: "Opening balance", source: "manual", createdAt: new Date().toISOString()
            });
        }
        if (!saveData()) {
            restoreLocalState(previous);
            return saveFailureMessage();
        }
        renderLogistics();
        notice(editing ? "Inventory item updated." : "Inventory item added.");
    });
}
function deleteInventoryItem(id) {
    if (!canManageLogistics()) return;
    var item = inventoryById(id);
    if (!item) return;
    var hasOpenRequest = supplyRequests.some(function (request) {
        return request.status !== "Received" && request.status !== "Cancelled" &&
            request.items.some(function (line) { return line.itemId === id; });
    });
    if (hasOpenRequest) {
        notice("This item is referenced by an active supply request. Cancel or complete that request before deleting the item.");
        return;
    }
    if (!confirm("Delete " + item.name + " from inventory? Transaction history will be retained.")) return;
    var previous = captureLocalState();
    inventory = inventory.filter(function (candidate) { return candidate.id !== id; });
    if (!saveData()) {
        restoreLocalState(previous);
        notice(saveFailureMessage());
        return;
    }
    renderLogistics();
    notice("Inventory item deleted. Historical transactions were retained.");
}
function openStockMovement(id, type) {
    if (!canManageLogistics()) return;
    var item = inventoryById(id);
    if (!item) return;
    var adjustment = type === "adjust";
    var fields = [
        { l: adjustment ? "New Quantity" : "Quantity", t: "number", v: adjustment ? String(item.quantity) : "", required: true },
        { l: "Reason / Note", ph: "Optional" }
    ];
    var title = type === "in" ? "Stock In" : type === "out" ? "Stock Out" : "Adjust Stock";
    modal(title + " · " + item.name, fields, "Save Movement", function (values) {
        if (!canManageLogistics()) return "You do not have permission to record stock movements.";
        var current = inventoryById(id);
        if (!current) return "This inventory item no longer exists.";
        var value = Number(values[0]), before = current.quantity, after, change;
        if (!Number.isFinite(value) || value < 0 || (!adjustment && value === 0)) return "Enter a valid quantity.";
        if (type === "in") { change = value; after = before + value; }
        else if (type === "out") { change = -value; after = before - value; }
        else { after = value; change = after - before; }
        if (!Number.isFinite(after)) return "The resulting inventory quantity is too large.";
        if (after < 0) return "Stock Out cannot reduce inventory below zero.";
        var previous = captureLocalState();
        current.quantity = after;
        current.status = inventoryStatus(current);
        inventoryTransactions.push({
            id: logisticsId("TX"), itemId: current.id, itemName: current.name,
            type: type === "in" ? "Stock In" : type === "out" ? "Stock Out" : "Adjustment",
            quantity: Math.abs(change), change: change, before: before, after: after,
            note: values[1].trim(), source: "manual", createdAt: new Date().toISOString()
        });
        if (!saveData()) {
            restoreLocalState(previous);
            return saveFailureMessage();
        }
        renderLogistics();
        notice("Stock movement recorded.");
    });
}
on("#addInventoryItem", function () { openInventoryForm(); });
on("#inventoryTable", function (event) {
    var button = event.target.closest("[data-inventory-action]");
    if (!button) return;
    var id = button.dataset.inventoryId, action = button.dataset.inventoryAction;
    if (action === "view") openInventoryDetails(id);
    else if (!hasPermission("logistics.manage")) notice("You do not have permission to manage inventory.");
    else if (action === "edit") openInventoryForm(id);
    else if (action === "delete") deleteInventoryItem(id);
    else if (["in", "out", "adjust"].indexOf(action) !== -1) openStockMovement(id, action);
});
["inventorySearch"].forEach(function (selector) {
    $("#" + selector).addEventListener("input", renderInventory);
});
["inventoryCategory", "inventoryStatus", "inventorySort"].forEach(function (selector) {
    $("#" + selector).addEventListener("change", renderInventory);
});
function supplyLineMarkup(line) {
    var options = '<option value="">Select inventory item</option>' + inventory.map(function (item) {
        return '<option value="' + esc(item.id) + '"' + (line && line.itemId === item.id ? " selected" : "") + ">" +
            esc(item.name + " (" + item.sku + ")") + "</option>";
    }).join("");
    return '<div class="supply-request-line"><label>Inventory Item<select data-supply-item required>' + options +
        '</select></label><label>Requested Quantity<input type="number" min="0.01" step="any" value="' +
        esc(line ? line.quantity : "1") + '" data-supply-quantity required></label><button type="button" class="action-btn" data-supply-remove>Remove</button></div>';
}
function supplyLinesMarkup(lines) {
    return (lines && lines.length ? lines : [{}]).map(supplyLineMarkup).join("");
}
function validStatusTransition(oldStatus, newStatus) {
    if (oldStatus === newStatus) return true;
    var transitions = {
        "Pending": ["Scheduled", "In Transit", "Received", "Cancelled"],
        "Scheduled": ["In Transit", "Received", "Cancelled"],
        "In Transit": ["Received", "Cancelled"],
        "Received": [],
        "Cancelled": []
    };
    return (transitions[oldStatus] || []).indexOf(newStatus) !== -1;
}
function openSupplyRequestForm(id) {
    if (!canManageLogistics()) return;
    var editing = Boolean(id);
    var request = editing ? supplyRequests.filter(function (candidate) { return candidate.id === id; })[0] : null;
    if (editing && (!request || request.status === "Received" || request.status === "Cancelled")) return;
    var fields = [
        { l: "Supplier", v: request ? request.supplier : "", required: true },
        { l: "Expected Delivery Date", t: "date", v: request ? request.expectedDate : ymd(new Date()), required: true },
        { l: "Delivery Notes / Remarks", v: request ? request.notes : "" }
    ];
    if (editing) fields.push({ l: "Delivery Status", opts: supplyStatuses, v: request.status, required: true });
    modal(editing ? "Edit Supply Request" : "Create Supply Request", fields, editing ? "Save Changes" : "Create Request", function (values) {
        if (!canManageLogistics()) return "You do not have permission to manage supply requests.";
        var supplier = values[0].trim(), expectedDate = values[1], notes = values[2].trim();
        var status = editing ? values[3] : "Pending";
        var lines = Array.prototype.slice.call($("#supplyRequestLines").querySelectorAll(".supply-request-line")).map(function (line) {
            var itemId = line.querySelector("[data-supply-item]").value;
            var item = inventoryById(itemId);
            return {
                itemId: itemId,
                itemName: item ? item.name : "",
                quantity: Number(line.querySelector("[data-supply-quantity]").value)
            };
        });
        if (!supplier || !expectedDate || isNaN(new Date(expectedDate + "T00:00"))) return "Enter a supplier and expected delivery date.";
        if (!lines.length || lines.some(function (line) { return !line.itemId || !Number.isFinite(line.quantity) || line.quantity <= 0; })) {
            return "Choose at least one inventory item and enter a requested quantity greater than zero.";
        }
        if (new Set(lines.map(function (line) { return line.itemId; })).size !== lines.length) return "Each inventory item can appear only once in a request.";
        if (lines.some(function (line) { return !inventoryById(line.itemId); })) return "A selected inventory item no longer exists.";
        if (editing && !validStatusTransition(request.status, status)) return "That delivery status transition is not allowed.";

        var previous = captureLocalState();
        var savedRequest = request || { id: logisticsId("REQ"), createdAt: new Date().toISOString() };
        savedRequest.supplier = supplier;
        savedRequest.expectedDate = expectedDate;
        savedRequest.notes = notes;
        savedRequest.items = lines;
        if (!editing) {
            savedRequest.status = "Pending";
            supplyRequests.push(savedRequest);
        } else {
            savedRequest.status = status;
        }
        if (status === "Received") {
            var receiptError = receiveRequestStock(savedRequest);
            if (receiptError) {
                restoreLocalState(previous);
                return receiptError;
            }
        }
        if (!saveData()) {
            restoreLocalState(previous);
            return saveFailureMessage();
        }
        renderLogistics();
        notice(editing ? "Supply request updated." : "Supply request created.");
    });
    var linesRoot = document.createElement("div");
    linesRoot.id = "supplyRequestLines";
    linesRoot.className = "supply-request-lines";
    linesRoot.innerHTML = supplyLinesMarkup(request ? request.items : null);
    $("#dlgBody").appendChild(linesRoot);
    var addLine = document.createElement("button");
    addLine.type = "button";
    addLine.className = "action-btn";
    addLine.id = "addSupplyLine";
    addLine.textContent = "+ Add Item";
    $("#dlgBody").appendChild(addLine);
}
function receiveRequestStock(request) {
    if (inventoryTransactions.some(function (transaction) {
        return transaction.supplyRequestId === request.id;
    })) return "Stock-in has already been recorded for this delivery.";
    var movements = [];
    for (var i = 0; i < request.items.length; i++) {
        var line = request.items[i], item = inventoryById(line.itemId);
        if (!item) return "A requested inventory item no longer exists; update the request before receiving it.";
        if (!Number.isFinite(line.quantity) || line.quantity <= 0) return "A requested quantity is invalid.";
        var after = item.quantity + line.quantity;
        if (!Number.isFinite(after)) return "The received quantity would exceed the supported inventory range.";
        movements.push({ item: item, line: line, before: item.quantity, after: after });
    }
    movements.forEach(function (movement) {
        movement.item.quantity = movement.after;
        movement.item.status = inventoryStatus(movement.item);
        inventoryTransactions.push({
            id: logisticsId("TX"), itemId: movement.item.id, itemName: movement.item.name,
            type: "Stock In", quantity: movement.line.quantity, change: movement.line.quantity,
            before: movement.before, after: movement.after, note: "Received from " + request.supplier,
            source: "supply", supplyRequestId: request.id, createdAt: new Date().toISOString()
        });
    });
    request.status = "Received";
    request.receivedAt = new Date().toISOString();
    return "";
}
function deleteSupplyRequest(id) {
    if (!canManageLogistics()) return;
    var request = supplyRequests.filter(function (candidate) { return candidate.id === id; })[0];
    if (!request || request.status === "Received") return;
    if (!confirm("Delete supply request " + id + "?")) return;
    var previous = captureLocalState();
    supplyRequests = supplyRequests.filter(function (candidate) { return candidate.id !== id; });
    if (!saveData()) {
        restoreLocalState(previous);
        notice(saveFailureMessage());
        return;
    }
    renderLogistics();
    notice("Supply request deleted.");
}
function openSupplyDetails(id) {
    if (!canViewLogistics()) return;
    var request = supplyRequests.filter(function (candidate) { return candidate.id === id; })[0];
    if (!request) return;
    modal("Supply Request " + request.id, [], "Close", function () {}, true);
    $("#dlgBody").innerHTML = '<dl class="logistics-details"><dt>Supplier</dt><dd>' + esc(request.supplier) +
        "</dd><dt>Expected delivery</dt><dd>" + esc(request.expectedDate) + "</dd><dt>Status</dt><dd>" +
        logisticsBadge(request.status) + "</dd><dt>Items</dt><dd>" + requestItemsLabel(request) +
        "</dd><dt>Notes</dt><dd>" + esc(request.notes || "—") + "</dd></dl>";
}
function renderSupplySchedule() {
    var h = "<thead><tr><th scope=col>Request ID</th><th scope=col>Items</th><th scope=col>Requested Quantity</th><th scope=col>Supplier</th><th scope=col>Expected Delivery</th><th scope=col>Status</th><th scope=col>Actions</th></tr></thead><tbody>";
    supplyRequests.slice().sort(function (a, b) { return a.expectedDate.localeCompare(b.expectedDate); }).forEach(function (request) {
        var quantities = request.items.map(function (line) {
            var item = inventoryById(line.itemId);
            return line.quantity + " " + (item ? item.unit : "units");
        }).join(", ");
        h += "<tr><td>" + esc(request.id) + "</td><td>" + requestItemsLabel(request) + "</td><td>" +
            esc(quantities) + "</td><td>" + esc(request.supplier) + "</td><td>" + esc(request.expectedDate) +
            "</td><td>" + logisticsBadge(request.status) + '</td><td class="logistics-actions"><div class="logistics-action-list">' +
            '<button type="button" class="action-btn" data-supply-action="view" data-supply-id="' + esc(request.id) + '">View</button>';
        if (hasPermission("logistics.manage")) {
            if (request.status !== "Received" && request.status !== "Cancelled") {
                h += '<button type="button" class="action-btn" data-supply-action="edit" data-supply-id="' + esc(request.id) + '">Edit</button>' +
                    '<button type="button" class="action-btn" data-supply-action="delete" data-supply-id="' + esc(request.id) + '">Delete</button>' +
                    '<button type="button" class="action-btn" data-supply-action="receive" data-supply-id="' + esc(request.id) + '">Mark Received</button>';
            } else if (request.status === "Cancelled") {
                h += '<button type="button" class="action-btn" data-supply-action="delete" data-supply-id="' + esc(request.id) + '">Delete</button>';
            } else {
                h += '<button type="button" class="action-btn" disabled title="Received deliveries are retained for audit">Edit</button>' +
                    '<button type="button" class="action-btn" disabled title="Received deliveries are retained for audit">Delete</button>';
            }
        }
        h += "</div></td></tr>";
    });
    if (!supplyRequests.length) h += '<tr><td colspan="7">No supply requests have been created.</td></tr>';
    $("#supplyTable").innerHTML = h + "</tbody>";

    var upcoming = upcomingRequests();
    var list = upcoming.length ? '<ul class="logistics-list">' : '<p class="logistics-empty">No upcoming deliveries.</p>';
    upcoming.forEach(function (request) {
        list += '<li><button type="button" class="logistics-link" data-supply-view="' + esc(request.id) + '">' +
            "<strong>" + esc(request.expectedDate) + " · " + esc(request.supplier) + "</strong><span>" +
            requestItemsLabel(request) + " · " + esc(request.status) + "</span></button></li>";
    });
    if (upcoming.length) list += "</ul>";
    $("#supplyUpcoming").innerHTML = list;
}
function renderDeliveryCalendar() {
    var first = new Date(deliveryMonth.getFullYear(), deliveryMonth.getMonth(), 1);
    var gridStart = new Date(first);
    gridStart.setDate(first.getDate() - ((first.getDay() + 6) % 7));
    $("#deliveryMonth").textContent = deliveryMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    var h = "<thead><tr>";
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach(function (day) { h += "<th scope=col>" + day + "</th>"; });
    h += "</tr></thead><tbody>";
    for (var week = 0; week < 6; week++) {
        h += "<tr>";
        for (var dayIndex = 0; dayIndex < 7; dayIndex++) {
            var day = new Date(gridStart);
            day.setDate(gridStart.getDate() + week * 7 + dayIndex);
            var date = ymd(day);
            var requests = outstandingRequests().filter(function (request) { return request.expectedDate === date; });
            h += '<td><button type="button" class="delivery-day' + (day.getMonth() !== deliveryMonth.getMonth() ? " outside" : "") +
                (requests.length ? " has-deliveries" : "") + (selectedDeliveryDate === date ? " selected" : "") +
                '" data-delivery-date="' + date + '" aria-label="' + esc(day.toLocaleDateString("en-US", {
                    weekday: "long", month: "long", day: "numeric", year: "numeric"
                })) + (requests.length ? ", " + requests.length + (requests.length === 1 ? " delivery" : " deliveries") : ", no deliveries") +
                '"><span class="month-day-number">' + day.getDate() + "</span>" + (requests.length ?
                    '<span class="month-event-list">' + requests.length + (requests.length === 1 ? " delivery" : " deliveries") + "</span>" : "") +
                "</button></td>";
        }
        h += "</tr>";
    }
    $("#deliveryCalendar").innerHTML = h + "</tbody>";
    var selectedRequests = outstandingRequests().filter(function (request) { return request.expectedDate === selectedDeliveryDate; });
    $("#selectedDeliveryHeading").textContent = new Date(selectedDeliveryDate + "T00:00").toLocaleDateString("en-US", {
        weekday: "long", month: "long", day: "numeric", year: "numeric"
    });
    $("#selectedDeliveryDetails").innerHTML = selectedRequests.length ? selectedRequests.map(function (request) {
        return '<button type="button" class="logistics-link" data-supply-view="' + esc(request.id) + '">' +
            "<strong>" + esc(request.supplier) + " · " + esc(request.status) + "</strong><span>" +
            requestItemsLabel(request) + "</span></button>";
    }).join("") : '<p class="logistics-empty">No scheduled deliveries on this date.</p>';
}
function setSupplyStatusReceived(id) {
    if (!canManageLogistics()) return;
    var request = supplyRequests.filter(function (candidate) { return candidate.id === id; })[0];
    if (!request || !validStatusTransition(request.status, "Received")) return;
    var previous = captureLocalState();
    var error = receiveRequestStock(request);
    if (error) {
        notice(error);
        return;
    }
    if (!saveData()) {
        restoreLocalState(previous);
        notice(saveFailureMessage());
        return;
    }
    renderLogistics();
    notice("Delivery received and inventory stock updated.");
}
on("#addSupplyRequest", function () { openSupplyRequestForm(); });
on("#supplyTable", function (event) {
    var button = event.target.closest("[data-supply-action]");
    if (!button) return;
    var id = button.dataset.supplyId;
    if (button.dataset.supplyAction === "view") openSupplyDetails(id);
    else if (!hasPermission("logistics.manage")) notice("You do not have permission to manage supply requests.");
    else if (button.dataset.supplyAction === "edit") openSupplyRequestForm(id);
    else if (button.dataset.supplyAction === "delete") deleteSupplyRequest(id);
    else if (button.dataset.supplyAction === "receive") setSupplyStatusReceived(id);
});
on("#overviewUpcoming", function (event) {
    var button = event.target.closest("[data-supply-view]");
    if (button) openSupplyDetails(button.dataset.supplyView);
});
on("#supplyUpcoming", function (event) {
    var button = event.target.closest("[data-supply-view]");
    if (button) openSupplyDetails(button.dataset.supplyView);
});
on("#selectedDeliveryDetails", function (event) {
    var button = event.target.closest("[data-supply-view]");
    if (button) openSupplyDetails(button.dataset.supplyView);
});
on("#deliveryCalendar", function (event) {
    var button = event.target.closest("[data-delivery-date]");
    if (!button) return;
    selectedDeliveryDate = button.dataset.deliveryDate;
    renderDeliveryCalendar();
});
on("#deliveryPrev", function () {
    deliveryMonth = new Date(deliveryMonth.getFullYear(), deliveryMonth.getMonth() - 1, 1);
    renderDeliveryCalendar();
});
on("#deliveryNext", function () {
    deliveryMonth = new Date(deliveryMonth.getFullYear(), deliveryMonth.getMonth() + 1, 1);
    renderDeliveryCalendar();
});
on("#deliveryToday", function () {
    deliveryMonth = new Date();
    selectedDeliveryDate = ymd(new Date());
    renderDeliveryCalendar();
});
$("#dlgBody").addEventListener("click", function (event) {
    if (event.target.id === "addSupplyLine") {
        event.preventDefault();
        $("#supplyRequestLines").insertAdjacentHTML("beforeend", supplyLineMarkup(null));
    } else if (event.target.matches("[data-supply-remove]")) {
        event.preventDefault();
        var lines = $("#supplyRequestLines").querySelectorAll(".supply-request-line");
        if (lines.length > 1) event.target.closest(".supply-request-line").remove();
    }
});
on("#addUser", function () {
    modal("Add user", [
        { l: "Full name", ph: "e.g. Ana Reyes", required: true },
        { l: "Email", t: "email", required: true },
        { l: "Role", opts: ["Dentist / Owner", "Business Partner / Secretary", "Dental Assistant"] },
        { l: "Temporary password (10+ characters)", t: "password", minLength: 10, required: true },
        { l: "Status", opts: ["Active", "Inactive"] }
    ], "Create Account", async function (v) {
        if (!v[0]) return "Enter the user's full name.";
        var email = v[1].toLowerCase();
        if (accounts.some(function (account) { return account.email === email; })) return "An account already uses this email.";
        var credentials = await makePasswordHash(v[3]);
        var role = v[2] === "Dentist / Owner" ? "owner" : v[2] === "Business Partner / Secretary" ? "secretary" : "assistant";
        accounts.push({ email: email, name: v[0], role: role, status: v[4], salt: credentials.salt, passwordHash: credentials.hash });
        users.push([v[0], v[2], v[4], email]);
        if (!saveData()) return saveFailureMessage();
        renderUsers();
    });
});
$("#bufferMinutes").value = bufferMinutes;
on("#saveBuffer", function () {
    var value = Number($("#bufferMinutes").value);
    if (!Number.isInteger(value) || value < 0 || value > 180 || value % 5) {
        notice("Set a buffer from 0 to 180 minutes in 5-minute increments.");
        return;
    }
    var previousValue = bufferMinutes;
    bufferMinutes = value;
    if (!saveData()) {
        bufferMinutes = previousValue;
        $("#bufferMinutes").value = previousValue;
        return;
    }
    notice("Appointment buffer set to " + bufferMinutes + " minutes.");
});

function backupState(reason) {
    try {
        localStorage.setItem("dentsync-recovery-v1", JSON.stringify({
            createdAt: new Date().toISOString(),
            reason: reason,
            state: captureLocalState()
        }));
        return true;
    } catch (error) {
        notice("Recovery snapshot could not be created: " + error.message);
        return false;
    }
}
on("#cleanClinicBtn", function () {
    if (!confirm("Remove all seeded/demo patients and appointments and start with an empty clinic? A recovery snapshot will be kept.")) return;
    if (!canMutate()) return;
    if (!backupState("clean-clinic")) return;
    var previous = captureLocalState();
    patients = [];
    bookings = [];
    cur = null;
    cleanClinic = true;
    if (!saveData()) {
        restoreLocalState(previous);
        return;
    }
    sessionStorage.removeItem("dentsyncCurrentPatient");
    renderCal();
    renderPatients("");
    renderBilling();
    renderTab();
    notice("Clean clinic started. Seeded patients and appointments were removed; accounts and settings were kept.");
});
on("#exportDataBtn", function () {
    if (!storageReady) { notice(storageError); return; }
    var payload = {
        app: "DentSync",
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        state: JSON.parse(captureLocalState())
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = "dentsync-backup-" + ymd(new Date()) + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notice("Backup exported successfully.");
});
function validateBackup(payload) {
    if (!payload || payload.app !== "DentSync" || payload.schemaVersion !== 1 || !payload.state) return "This is not a supported DentSync backup.";
    var state = payload.state;
    if (!Array.isArray(state.patients) || !Array.isArray(state.users) || !Array.isArray(state.accounts) ||
        !Array.isArray(state.bookings) || !Array.isArray(state.supplies)) return "The backup is missing required records.";
    if ((state.inventory !== undefined && !Array.isArray(state.inventory)) ||
        (state.supplyRequests !== undefined && !Array.isArray(state.supplyRequests)) ||
        (state.inventoryTransactions !== undefined && !Array.isArray(state.inventoryTransactions))) {
        return "The backup contains invalid logistics records.";
    }
    if (Array.isArray(state.inventory)) state.inventory = normalizeInventory(state.inventory);
    if (Array.isArray(state.supplyRequests)) state.supplyRequests = normalizeSupplyRequests(state.supplyRequests);
    if (Array.isArray(state.inventoryTransactions)) state.inventoryTransactions = normalizeInventoryTransactions(state.inventoryTransactions);
    state.patients.forEach(function (patient) {
        if (!patient || typeof patient.id !== "string" || typeof patient.name !== "string") throw new Error("A patient record is invalid.");
        if (patient.birth && (patient.birth > ymd(new Date()) || isNaN(new Date(patient.birth + "T00:00")))) throw new Error("A patient has an invalid birthdate.");
        if (!Array.isArray(patient.tx)) patient.tx = [];
        if (!Array.isArray(patient.notes)) patient.notes = [];
        if (!Array.isArray(patient.payments)) patient.payments = [];
    });
    state.bookings.forEach(function (booking) {
        if (!booking || typeof booking.date !== "string" || !Number.isInteger(booking.h)) throw new Error("An appointment record is invalid.");
    });
    return "";
}
on("#importDataBtn", function () { $("#importDataFile").click(); });
$("#importDataFile").addEventListener("change", function () {
    var file = this.files && this.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { notice("Backup import failed: file exceeds 5 MB."); this.value = ""; return; }
    var reader = new FileReader();
    reader.onload = function () {
        var payload;
        try { payload = JSON.parse(String(reader.result)); }
        catch (error) {         modal("Import blocked", [], "Close", function () {}, true); $("#dlgErr").textContent = "Backup is not valid JSON."; return; }
        var validationError = "";
        try { validationError = validateBackup(payload); } catch (error) { validationError = error.message; }
        if (validationError) { notice("Backup import blocked: " + validationError); this.value = ""; return; }
        var state = payload.state;
        modal("Import DentSync backup", [], "Replace Local Data", function () {
            if (!canMutate()) return saveFailureMessage();
            if (!backupState("backup-import")) return "A recovery snapshot could not be created.";
            var previousState = captureLocalState();
            try { restoreLocalState(JSON.stringify(state)); }
            catch (error) { restoreLocalState(previousState); return "Import failed: " + error.message; }
            if (!saveData()) { restoreLocalState(previousState); return saveFailureMessage(); }
            notice("Backup imported successfully. The previous data is available in the local recovery snapshot.");
        });
        $("#dlgBody").innerHTML = '<div class="import-preview"><b>Backup validated</b><p>' + esc(state.patients.length + " patients, " + state.bookings.length + " appointments, " + state.users.length + " users") + '</p><p>Importing replaces current browser data after a recovery snapshot is created.</p></div>';
    }.bind(this);
    reader.readAsText(file);
    this.value = "";
});
on("#restoreRecoveryBtn", function () {
    if (!confirm("Restore the most recent recovery snapshot? Current unsaved browser state may be replaced.")) return;
    var raw = localStorage.getItem("dentsync-recovery-v1");
    if (!raw) { notice("No recovery snapshot is available."); return; }
    try {
        var snapshot = JSON.parse(raw);
        var state = typeof snapshot.state === "string" ? JSON.parse(snapshot.state) : snapshot.state;
        if (!state || !Array.isArray(state.patients) || !Array.isArray(state.bookings)) throw new Error("Recovery snapshot format is invalid.");
        restoreLocalState(JSON.stringify(state));
        if (!saveData()) { notice(saveFailureMessage()); return; }
        notice("Recovery snapshot restored successfully.");
    } catch (error) {
        notice("Recovery snapshot could not be restored: " + error.message);
    }
});
var pendingPdaImport = [];
function parseCsv(text) {
    var rows = [], row = [], value = "", quoted = false;
    text = text.replace(/^\uFEFF/, "");
    for (var i = 0; i < text.length; i++) {
        var char = text[i];
        if (char === '"' && quoted && text[i + 1] === '"') { value += '"'; i++; }
        else if (char === '"') quoted = !quoted;
        else if (char === "," && !quoted) { row.push(value.trim()); value = ""; }
        else if ((char === "\n" || char === "\r") && !quoted) {
            if (char === "\r" && text[i + 1] === "\n") i++;
            row.push(value.trim());
            if (row.some(function (cell) { return cell !== ""; })) rows.push(row);
            row = []; value = "";
        } else value += char;
    }
    if (value !== "" || row.length) { row.push(value.trim()); rows.push(row); }
    if (!rows.length) return [];
    var headers = rows.shift().map(function (header) { return normalizeName(header); });
    return rows.map(function (cells) {
        var record = {};
        headers.forEach(function (header, index) { record[header] = cells[index] || ""; });
        return record;
    });
}
function normalizePdaRecord(raw) {
    return {
        name: raw.name || raw.fullname || raw["full name"] || raw.patient || raw["patient name"] || "",
        birth: raw.birthdate || raw["birth date"] || raw.birth || raw.birth_date || raw.dob || "",
        phone: raw.phone || raw.telephone || raw.mobile || "",
        address: raw.address || "",
        emergency: raw.emergency || raw["emergency contact"] || "",
        conditions: raw.conditions || raw.condition || "",
        allergies: raw.allergies || raw.allergy || "",
        medications: raw.medications || raw.meds || "",
        dnote: raw.notes || raw["notes for dentist"] || ""
    };
}
function validatePdaRecord(record, index) {
    var errors = [];
    if (!record.name) errors.push("name is required");
    if (!record.birth) errors.push("birthdate is required");
    else if (record.birth > ymd(new Date()) || isNaN(new Date(record.birth + "T00:00"))) errors.push("birthdate is invalid");
    if (record.phone && record.phone.replace(/\D/g, "").length < 7) errors.push("phone is invalid");
    if (!errors.length && findDuplicate(record.name, record.birth)) errors.push("possible duplicate record");
    return { index: index, record: record, valid: !errors.length, errors: errors };
}
$("#pdaImportFile").addEventListener("change", function () {
    var file = this.files && this.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { $("#pdaReport").innerHTML = '<p class="invalid">Import blocked: the file exceeds 5 MB.</p>'; return; }
    var reader = new FileReader();
    reader.onload = function () {
        var rawRecords;
        try {
            if (/\.json$/i.test(file.name)) {
                var payload = JSON.parse(String(reader.result));
                rawRecords = Array.isArray(payload) ? payload : (Array.isArray(payload.patients) ? payload.patients : null);
                if (!rawRecords) throw new Error("JSON must contain an array or a patients array.");
            } else rawRecords = parseCsv(String(reader.result));
        } catch (error) {
            $("#pdaReport").innerHTML = '<p class="invalid">Import blocked: ' + esc(error.message) + "</p>";
            pendingPdaImport = [];
            $("#commitPdaImport").disabled = true;
            return;
        }
        pendingPdaImport = rawRecords.map(normalizePdaRecord).map(validatePdaRecord);
        var validCount = pendingPdaImport.filter(function (item) { return item.valid; }).length;
        var h = "<table><thead><tr><th>Row</th><th>Patient</th><th>Birthdate</th><th>Status</th></tr></thead><tbody>";
        pendingPdaImport.forEach(function (item) {
            h += "<tr><td>" + (item.index + 1) + "</td><td>" + esc(item.record.name || "—") + "</td><td>" + esc(item.record.birth || "—") + '</td><td class="' + (item.valid ? "valid" : "invalid") + '">' + (item.valid ? "Ready" : esc(item.errors.join("; "))) + "</td></tr>";
        });
        h += "</tbody></table><p>" + validCount + " of " + pendingPdaImport.length + " records verified.</p>";
        $("#pdaReport").innerHTML = h;
        $("#commitPdaImport").disabled = validCount === 0;
    };
    reader.readAsText(file);
    this.value = "";
});
on("#commitPdaImport", function () {
    if (!canMutate()) return;
    var approved = pendingPdaImport.filter(function (item) { return item.valid; });
    if (!approved.length) return;
    if (!backupState("pda-import")) return;
    approved.forEach(function (item) {
        var record = item.record;
        var nextNumber = patients.reduce(function (max, patient) {
            var match = /^P-(\d+)$/i.exec(patient.id || "");
            return match ? Math.max(max, Number(match[1])) : max;
        }, 0) + 1;
        patients.push({
            id: "P-" + String(nextNumber).padStart(3, "0"),
            name: record.name,
            phone: record.phone || "—",
            birth: record.birth,
            address: record.address,
            emergency: record.emergency,
            conditions: record.conditions,
            allergies: record.allergies,
            meds: record.medications,
            dnote: record.dnote,
            last: "—",
            tx: [],
            notes: [],
            payments: [],
            health: {}
        });
    });
    if (!saveData()) { notice(saveFailureMessage()); return; }
    pendingPdaImport = [];
    $("#commitPdaImport").disabled = true;
    $("#pdaReport").innerHTML = '<p class="valid">' + approved.length + " chart records imported successfully. Rejected rows were not committed.</p>";
    renderPatients($("#search").value);
});
document.querySelectorAll(".perms-table td:not(:first-child)").forEach(function (td) {
    var t = td.textContent.trim(), c = t == "Full" ? "ok" : t == "No" ? "err" : "warn";
    td.innerHTML = '<span class="badge ' + c + '">' + t + "</span>";
});

/* ---- shared click handling for generated links/buttons ---- */
document.addEventListener("click", function (e) {
    var billingPatient = e.target.closest("[data-billing-patient]");
    if (billingPatient) {
        if (currentRole === "assistant") return;
        var selectedPatient = patients.filter(function (patient) {
            return patient.id === billingPatient.dataset.billingPatient;
        })[0];
        if (!selectedPatient) return;
        cur = selectedPatient;
        sessionStorage.setItem("dentsyncCurrentPatient", cur.id);
        renderBilling();
        return;
    }
    var resetButton = e.target.closest("[data-user-reset]");
    if (resetButton) {
        e.preventDefault();
        if (currentRole !== "owner") return;
        var targetAccount = accounts.filter(function (account) { return account.email === resetButton.dataset.userReset; })[0];
        if (!targetAccount) return;
        modal("Reset local password", [{ l: "New password (10+ characters)", t: "password", minLength: 10, required: true }], "Save Password", async function (v) {
            var credentials = await makePasswordHash(v[0]);
            targetAccount.salt = credentials.salt;
            targetAccount.passwordHash = credentials.hash;
            if (!saveData()) return saveFailureMessage();
        });
        return;
    }
    var bookingAction = e.target.closest("[data-book-action]");
    if (bookingAction) {
        e.preventDefault();
        if (!canManageAppointments() || !canMutate()) return;
        var index = Number(bookingAction.dataset.bookIndex), booking = bookings[index];
        if (!booking) return;
        if (bookingAction.dataset.bookAction === "reschedule") {
            bookModal(false, index);
            return;
        }
        if (bookingAction.dataset.bookAction === "confirm") {
            var oldStatus = booking.status;
            booking.status = "confirmed";
            notice("Appointment confirmed. No patient message was sent.");
        } else if (bookingAction.dataset.bookAction === "complete") {
            var oldCompletedDate = booking.completedDate;
            var oldStatus = booking.status;
            booking.status = "completed";
            booking.completedDate = ymd(new Date());
            var patient = patients.filter(function (p) { return p.id === booking.patientId; })[0];
            var oldLastVisit = patient && patient.last;
            if (patient) patient.last = new Date().toLocaleDateString("en-US", { month: "short", day: "2-digit" });
            notice("Appointment marked completed.");
        }
        if (!saveData()) {
            booking.status = oldStatus;
            if (bookingAction.dataset.bookAction === "complete") {
                if (oldCompletedDate === undefined) delete booking.completedDate;
                else booking.completedDate = oldCompletedDate;
                if (patient) patient.last = oldLastVisit;
            }
            renderCal(); renderPatients($("#search").value);
            return;
        }
        renderCal(); renderPatients($("#search").value);
        return;
    }
    var a = e.target.closest("[data-open],[data-tab],[data-go],[data-act]");
    if (!a) return;
    e.preventDefault();
    if (a.dataset.open) openPatient(a.dataset.open);
    else if (a.dataset.tab) { tab = a.dataset.tab; renderTab(); }
    else if (a.dataset.go) showPage(a.dataset.go);
    else if (a.dataset.act == "create") createPatient();
    else if (a.dataset.act == "note") {
        if (!canMutate()) return;
        var t = $("#noteIn").value.trim();
        if (t) {
            cur.notes.unshift({ date: new Date().toLocaleDateString("en-US", { month: "short", day: "2-digit" }), text: t });
            if (!saveData()) {
                cur.notes.shift();
                return;
            }
            renderTab();
        }
    }
});

document.querySelectorAll(".data").forEach(function (t) {
    if (t.parentNode.classList.contains("table-scroll")) return;
    var w = document.createElement("div");
    w.className = "table-scroll";
    t.parentNode.insertBefore(w, t);
    w.appendChild(t);
});
$("#signinBtn").disabled = true;
initializeLocalAccounts().then(function () {
    $("#signinBtn").disabled = false;
}).catch(function (error) {
    $("#authHelp").textContent = "Local accounts could not be initialized.";
    $("#loginStatus").textContent = error.message || "Account initialization failed.";
});