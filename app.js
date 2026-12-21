(() => {
  "use strict";
  const L = window.NespoliLogic;
  const STORAGE_KEY = "nespoli_concreto_ponto_v1";
  const CLOUD_REQUEST_TIMEOUT = 20000;
  const CLOUD_RETRY_DELAYS = [0, 900, 2400];
  const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const escapeHTML = (value = "") => String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
  const dateBR = (iso) => iso ? iso.split("-").reverse().join("/") : "—";
  const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  const defaultState = () => ({ version: 15, employees: [], entries: [], advances: [], updatedAt: new Date().toISOString() });
  let state = loadState();
  let activePeriod = L.getCurrentCloseType(new Date());
  let activeRateEmployeeId = null;
  let activeProfileEmployeeId = null;
  let activeSettlement = null;
  let activeBulkPaymentEntryIds = [];
  let activeBulkPaymentAdvanceIds = [];
  let lastSavedAdvanceId = "";
  let toastTimer;
  let localStorageAvailable = true;
  let cloudRevision = 0;
  let cloudInitialized = false;
  let cloudTimer;
  let cloudWriting = false;
  let cloudWriteAgain = false;
  let syncedState = loadSyncedState();

  function loadSyncedState() {
    try {
      const saved = JSON.parse(localStorage.getItem(`${STORAGE_KEY}_synced`));
      return saved && Array.isArray(saved.entries) && Array.isArray(saved.employees) ? saved : null;
    } catch {
      return null;
    }
  }

  function rememberSyncedState(snapshot) {
    syncedState = structuredClone(snapshot);
    try {
      localStorage.setItem(`${STORAGE_KEY}_synced`, JSON.stringify(syncedState));
    } catch (error) {
      console.warn("Cópia da sincronização indisponível neste aparelho", error);
    }
  }

  const dom = {
    saveStatus: $("#saveStatus"), periodLabel: $("#periodLabel"), periodHelp: $("#periodHelp"),
    close7Range: $("#close7Range"), close20Range: $("#close20Range"), statEmployees: $("#statEmployees"), statEntries: $("#statEntries"),
    statHours: $("#statHours"), statTotal: $("#statTotal"), statAdvances: $("#statAdvances"), statPending: $("#statPending"),
    statPaidNet: $("#statPaidNet"), statPaidDetails: $("#statPaidDetails"), statPendingDetails: $("#statPendingDetails"),
    entryForm: $("#entryForm"), entryId: $("#entryId"), employeeSelect: $("#employeeSelect"), workDate: $("#workDate"), recordType: $("#recordType"), fullDailyOption: $("#fullDailyOption"), halfDailyOption: $("#halfDailyOption"),
    startTime: $("#startTime"), breakStart: $("#breakStart"), breakEnd: $("#breakEnd"), endTime: $("#endTime"),
    valueMode: $("#valueMode"), manualValue: $("#manualValue"), manualReason: $("#manualReason"), notes: $("#notes"), paymentStatus: $("#paymentStatus"),
    paymentStatusField: $("#paymentStatusField"), paymentDateField: $("#paymentDateField"), paymentDate: $("#paymentDate"),
    timeGrid: $("#timeGrid"), calculationMode: $("#calculationMode"), calcPreview: $("#calcPreview"), absenceFormNotice: $("#absenceFormNotice"), fullDailyFormNotice: $("#fullDailyFormNotice"), balanceCarryNotice: $("#balanceCarryNotice"),
    previewHours: $("#previewHours"), previewCalculated: $("#previewCalculated"), previewFinal: $("#previewFinal"), formulaNote: $("#formulaNote"), notesLabel: $("#notesLabel"), entryFormTitle: $("#entryFormTitle"),
    rateHint: $("#rateHint"), adjustmentBox: $("#adjustmentBox"), formError: $("#formError"), formMode: $("#formMode"),
    saveEntryBtn: $("#saveEntryBtn"), cancelEditBtn: $("#cancelEditBtn"), filterPaySchedule: $("#filterPaySchedule"), filterEmployee: $("#filterEmployee"), filterStart: $("#filterStart"),
    filterEnd: $("#filterEnd"), filterStatus: $("#filterStatus"), recordsList: $("#recordsList"), emptyState: $("#emptyState"),
    absenceAlert: $("#absenceAlert"), absenceAlertText: $("#absenceAlertText"),
    employeesDialog: $("#employeesDialog"), employeeForm: $("#employeeForm"), employeeId: $("#employeeId"), employeeName: $("#employeeName"),
    employeeCompany: $("#employeeCompany"), employeeRate: $("#employeeRate"), employeeRateField: $("#employeeRateField"), employeeRateStartDate: $("#employeeRateStartDate"), employeeRateDateField: $("#employeeRateDateField"), employeePaymentType: $("#employeePaymentType"),
    employeePaySchedule: $("#employeePaySchedule"),
    employeePhone: $("#employeePhone"), employeeBirthDate: $("#employeeBirthDate"), employeeCpf: $("#employeeCpf"), employeeRg: $("#employeeRg"), employeePis: $("#employeePis"),
    employeeJobTitle: $("#employeeJobTitle"), employeeHireDate: $("#employeeHireDate"), employeeEmploymentStatus: $("#employeeEmploymentStatus"),
    employeeZipCode: $("#employeeZipCode"), employeeStreet: $("#employeeStreet"), employeeAddressNumber: $("#employeeAddressNumber"), employeeComplement: $("#employeeComplement"),
    employeeNeighborhood: $("#employeeNeighborhood"), employeeCity: $("#employeeCity"), employeeState: $("#employeeState"),
    employeeBankName: $("#employeeBankName"), employeeBankAgency: $("#employeeBankAgency"), employeeBankAccount: $("#employeeBankAccount"),
    employeeBankAccountType: $("#employeeBankAccountType"), employeePixKey: $("#employeePixKey"), employeeBankHolder: $("#employeeBankHolder"),
    employeeMonthlyFields: $("#employeeMonthlyFields"), employeeMonthlySalary: $("#employeeMonthlySalary"), employeeMonthlyHours: $("#employeeMonthlyHours"),
    employeeError: $("#employeeError"), employeesList: $("#employeesList"), saveEmployeeBtn: $("#saveEmployeeBtn"),
    employeeProfileDialog: $("#employeeProfileDialog"), employeeProfileName: $("#employeeProfileName"), employeeProfileContent: $("#employeeProfileContent"), editEmployeeProfileBtn: $("#editEmployeeProfileBtn"),
    cancelEmployeeEditBtn: $("#cancelEmployeeEditBtn"), backupDialog: $("#backupDialog"), backupFile: $("#backupFile"), backupMeta: $("#backupMeta"),
    backupText: $("#backupText"),
    reportDialog: $("#reportDialog"), reportEmployeeSelect: $("#reportEmployeeSelect"), reportSelectionSummary: $("#reportSelectionSummary"),
    whatsappText: $("#whatsappText"), printableReport: $("#printableReport"), filtersPanel: $("#filtersPanel"),
    ratesDialog: $("#ratesDialog"), ratesEmployeeName: $("#ratesEmployeeName"), rateForm: $("#rateForm"), rateId: $("#rateId"),
    rateStartDate: $("#rateStartDate"), rateValue: $("#rateValue"), rateError: $("#rateError"), ratesList: $("#ratesList"),
    saveRateBtn: $("#saveRateBtn"), cancelRateEditBtn: $("#cancelRateEditBtn"), advancesDialog: $("#advancesDialog"),
    advanceForm: $("#advanceForm"), advanceId: $("#advanceId"), advanceEmployee: $("#advanceEmployee"), advanceDate: $("#advanceDate"),
    advanceValue: $("#advanceValue"), advanceNote: $("#advanceNote"), advanceError: $("#advanceError"), advancesList: $("#advancesList"),
    advanceFilterEmployee: $("#advanceFilterEmployee"), advanceFilterEmployees: $("#advanceFilterEmployees"),
    advanceFilterStart: $("#advanceFilterStart"), advanceFilterEnd: $("#advanceFilterEnd"), advanceFilterStatus: $("#advanceFilterStatus"), advanceFilterPeriod: $("#advanceFilterPeriod"),
    advanceFilterSelection: $("#advanceFilterSelection"), advanceFilterCount: $("#advanceFilterCount"), advanceFilterTotal: $("#advanceFilterTotal"), advanceTotalLabel: $("#advanceTotalLabel"),
    saveAdvanceBtn: $("#saveAdvanceBtn"), cancelAdvanceEditBtn: $("#cancelAdvanceEditBtn"),
    bulkPaymentDialog: $("#bulkPaymentDialog"), bulkPaymentForm: $("#bulkPaymentForm"), bulkPaymentEmployeeName: $("#bulkPaymentEmployeeName"),
    bulkPaymentSummary: $("#bulkPaymentSummary"), bulkPaymentDate: $("#bulkPaymentDate"), bulkPaymentError: $("#bulkPaymentError"), toast: $("#toast")
  };

  init();

  function init() {
    dom.workDate.value = todayISO();
    dom.paymentDate.value = todayISO();
    bindEvents();
    updateRecordTypeFields();
    updateQuickPeriodLabels();
    applyQuickPeriod(activePeriod);
    renderAll();
    updatePreview();
    setSaveStatus("syncing", "Conectando à nuvem…");
    initializeCloudSync();
  }

  function loadState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (parsed && Array.isArray(parsed.employees) && Array.isArray(parsed.entries)) {
        const localHasData = Boolean(parsed.employees.length || parsed.entries.length || parsed.advances?.length);
        const bundled = window.NESPOLI_INITIAL_STATE;
        const bundledHasData = Boolean(bundled?.employees?.length || bundled?.entries?.length || bundled?.advances?.length);
        if (localHasData || !bundledHasData) return normalizeState(parsed);
      }
    } catch (error) {
      console.warn("Backup local inválido", error);
    }
    return defaultState();
  }

  function textValue(value) { return String(value ?? "").trim(); }
  function onlyDigits(value) { return textValue(value).replace(/\D/g, ""); }
  function formatCPF(value) {
    const digits = onlyDigits(value).slice(0, 11);
    return digits.length === 11 ? digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : textValue(value);
  }
  function formatCEP(value) {
    const digits = onlyDigits(value).slice(0, 8);
    return digits.length === 8 ? digits.replace(/(\d{5})(\d{3})/, "$1-$2") : textValue(value);
  }
  function formatPhone(value) {
    const digits = onlyDigits(value).slice(0, 11);
    if (digits.length === 11) return digits.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3");
    if (digits.length === 10) return digits.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
    return textValue(value);
  }
  function normalizeEmployeeProfile(employee = {}) {
    const profile = employee.profile && typeof employee.profile === "object" ? employee.profile : {};
    const address = profile.address && typeof profile.address === "object" ? profile.address : {};
    const bank = profile.bank && typeof profile.bank === "object" ? profile.bank : {};
    const employment = profile.employment && typeof profile.employment === "object" ? profile.employment : {};
    return {
      phone: textValue(profile.phone ?? employee.phone),
      birthDate: textValue(profile.birthDate ?? employee.birthDate),
      cpf: textValue(profile.cpf ?? employee.cpf),
      rg: textValue(profile.rg ?? employee.rg),
      pis: textValue(profile.pis ?? employee.pis),
      employment: {
        jobTitle: textValue(employment.jobTitle ?? employee.jobTitle),
        hireDate: textValue(employment.hireDate ?? employee.hireDate),
        status: (employment.status ?? employee.employmentStatus) === "inactive" ? "inactive" : "active"
      },
      address: {
        zipCode: textValue(address.zipCode ?? employee.zipCode),
        street: textValue(address.street ?? employee.street),
        number: textValue(address.number ?? employee.addressNumber),
        complement: textValue(address.complement ?? employee.complement),
        neighborhood: textValue(address.neighborhood ?? employee.neighborhood),
        city: textValue(address.city ?? employee.city),
        state: textValue(address.state ?? employee.state).toUpperCase().slice(0, 2)
      },
      bank: {
        name: textValue(bank.name ?? employee.bankName),
        agency: textValue(bank.agency ?? employee.bankAgency),
        account: textValue(bank.account ?? employee.bankAccount),
        accountType: ["checking", "savings", "salary", "payment", "other"].includes(bank.accountType) ? bank.accountType : "",
        pixKey: textValue(bank.pixKey ?? employee.pixKey),
        holder: textValue(bank.holder ?? employee.bankHolder)
      }
    };
  }
  function isEmployeeProfileComplete(employee) {
    const profile = normalizeEmployeeProfile(employee);
    return Boolean(profile.phone && profile.birthDate && onlyDigits(profile.cpf).length === 11 && profile.employment.jobTitle && profile.employment.hireDate && profile.address.street && profile.address.city && profile.address.state && profile.bank.name && (profile.bank.account || profile.bank.pixKey));
  }
  function bankAccountTypeLabel(value) {
    return ({ checking: "Conta corrente", savings: "Conta poupança", salary: "Conta salário", payment: "Conta de pagamento", other: "Outra" })[value] || "Não informado";
  }

  function employeeCompanyKey(employee) {
    return employee?.company === "service" ? "service" : "concrete";
  }

  function employeeCompanyName(employee) {
    return employeeCompanyKey(employee) === "service" ? "NESPOLI SERVIÇO" : "NESPOLI CONCRETO";
  }

  function normalizeState(data) {
    const sourceVersion = Number(data.version) || 0;
    const aliceEmployeeIds = new Set((Array.isArray(data.employees) ? data.employees : [])
      .filter((employee) => employee.paySchedule === "monthlyFifthWeekday" || textValue(employee.name).toLocaleLowerCase("pt-BR").startsWith("alice"))
      .map((employee) => employee.id));
    data.version = 15;
    data.advances = (Array.isArray(data.advances) ? data.advances : []).map((advance) => {
      const hadStatus = advance.status === "paid" || advance.status === "pending";
      const belongsToPaidSeptemberPeriod = String(advance.date || "") >= "2026-09-04" && String(advance.date || "") <= "2026-09-21";
      const correctUnpaidAliceAdvance = sourceVersion < 11 && aliceEmployeeIds.has(advance.employeeId);
      const status = correctUnpaidAliceAdvance
        ? "pending"
        : advance.status === "paid" || (!hadStatus && belongsToPaidSeptemberPeriod) ? "paid" : "pending";
      return {
        ...advance,
        status,
        paidDate: status === "paid" ? String(advance.paidDate || (belongsToPaidSeptemberPeriod ? "2026-09-21" : "")) : ""
      };
    });
    data.updatedAt = data.updatedAt || new Date(0).toISOString();
    data.employees = data.employees.map((employee) => {
      const company = employee.company === "service" ? "service" : "concrete";
      const paymentType = company === "service" ? "daily" : employee.paymentType === "monthly" ? "monthly" : "daily";
      const migrateAliceToFifthWeekday = sourceVersion < 10 && textValue(employee.name).toLocaleLowerCase("pt-BR").startsWith("alice");
      const history = Array.isArray(employee.rateHistory) && employee.rateHistory.length
        ? employee.rateHistory
        : paymentType === "daily" ? [{ id: uid(), startDate: "0000-01-01", dailyRate: Number(employee.dailyRate) || 0 }] : [];
      const normalizedHistory = history
        .map((rate) => ({ id: rate.id || uid(), startDate: rate.startDate || "0000-01-01", dailyRate: L.roundMoney(Number(rate.dailyRate ?? rate.rate) || 0) }))
        .filter((rate) => rate.dailyRate > 0)
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
      return {
        ...employee,
        company,
        paymentType,
        paySchedule: company === "service" ? "period" : employee.paySchedule === "monthlyFifthWeekday" || migrateAliceToFifthWeekday ? "monthlyFifthWeekday" : "period",
        profile: normalizeEmployeeProfile(employee),
        dailyRate: normalizedHistory.at(-1)?.dailyRate || Number(employee.dailyRate) || 0,
        rateHistory: normalizedHistory,
        monthlySalary: L.roundMoney(Number(employee.monthlySalary) || 0),
        monthlyHours: Number(employee.monthlyHours) > 0 ? Number(employee.monthlyHours) : 220
      };
    });
    data.entries = data.entries.map((entry) => {
      const status = entry.status === "paid" ? "paid" : "pending";
      const valueMode = entry.valueMode === "halfDaily" ? "halfDaily" : entry.valueMode === "fullDaily" ? "fullDaily" : entry.valueMode === "balance8h" ? "balance8h" : "worked";
      return {
        ...entry,
        recordType: entry.recordType === "absence" ? "absence" : "work",
        valueMode,
        carryToNextPeriod: entry.carryToNextPeriod === true || (valueMode === "balance8h" && /-21$/.test(String(entry.date || ""))),
        status,
        paidDate: status === "paid" ? String(entry.paidDate || entry.paymentDate || "") : ""
      };
    });
    return data;
  }

  function saveState() {
    state.updatedAt = new Date().toISOString();
    persistLocalState();
    setSaveStatus("syncing", "Salvo neste aparelho • sincronizando…");
    scheduleCloudSave();
  }

  function persistLocalState() {
    try {
      persistLocalStateOrThrow();
      localStorageAvailable = true;
    } catch (error) {
      localStorageAvailable = false;
      console.warn("Não foi possível salvar neste aparelho", error);
    }
  }

  function persistLocalStateOrThrow() {
    const serialized = JSON.stringify(state);
    const previous = localStorage.getItem(STORAGE_KEY);
    if (previous && previous !== serialized) {
      try {
        const key = `${STORAGE_KEY}_checkpoints`;
        const versions = JSON.parse(localStorage.getItem(key) || "[]");
        if (!versions.some((version) => version.data === previous)) {
          versions.unshift({ savedAt: new Date().toISOString(), data: previous });
        }
        while (versions.length > 6 || JSON.stringify(versions).length > 300000) versions.pop();
        localStorage.setItem(key, JSON.stringify(versions));
      } catch (error) {
        console.warn("Cópia anterior indisponível", error);
      }
    }
    try {
      localStorage.setItem(STORAGE_KEY, serialized);
    } catch (error) {
      localStorage.removeItem(`${STORAGE_KEY}_checkpoints`);
      localStorage.setItem(STORAGE_KEY, serialized);
    }
  }

  function hasBusinessData(data) {
    return Boolean(data?.employees?.length || data?.entries?.length || data?.advances?.length);
  }

  function setSaveStatus(kind, text) {
    if (!localStorageAvailable) {
      text = kind === "synced" ? "Salvo na nuvem • cópia local indisponível"
        : kind === "syncing" ? "Salvando na nuvem • cópia local indisponível"
        : "Salvamento pendente • mantenha esta página aberta e tente sincronizar";
    }
    dom.saveStatus.className = `save-status ${kind}`;
    const dot = document.createElement("span");
    dot.className = "status-dot";
    dom.saveStatus.replaceChildren(dot, document.createTextNode(` ${text}`));
    dom.saveStatus.disabled = kind === "syncing";
    dom.saveStatus.title = kind === "offline"
      ? "Toque para tentar conectar novamente"
      : kind === "synced" ? "Toque para atualizar os dados da nuvem" : "Conectando à nuvem";
  }

  function scheduleCloudSave(delay = 450) {
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(() => {
      if (cloudInitialized) pushCloudState();
      else initializeCloudSync();
    }, delay);
  }

  const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

  async function cloudRequest(options = {}) {
    let lastError;
    for (let attempt = 0; attempt < CLOUD_RETRY_DELAYS.length; attempt += 1) {
      if (CLOUD_RETRY_DELAYS[attempt]) await wait(CLOUD_RETRY_DELAYS[attempt]);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), CLOUD_REQUEST_TIMEOUT);
      try {
        const response = await fetch("/api/state", { ...options, signal: controller.signal, cache: "no-store" });
        if (response.status >= 500 && attempt < CLOUD_RETRY_DELAYS.length - 1) {
          lastError = new Error(`Falha temporária na nuvem (${response.status})`);
          continue;
        }
        return response;
      } catch (error) {
        lastError = error;
        if (attempt === CLOUD_RETRY_DELAYS.length - 1) throw error;
      } finally {
        clearTimeout(timeout);
      }
    }
    throw lastError || new Error("Não foi possível conectar à nuvem.");
  }

  async function fetchCloudState() {
    const response = await cloudRequest({ headers: { Accept: "application/json" } });
    if (response.status === 401) throw new Error("Sua sessão expirou • entre novamente para sincronizar");
    if (!response.ok) throw new Error(`Falha ao consultar a nuvem (${response.status})`);
    return response.json();
  }

  async function initializeCloudSync() {
    return pushCloudState();
  }

  async function pushCloudState() {
    if (cloudWriting) {
      cloudWriteAgain = true;
      return false;
    }
    cloudWriting = true;
    try {
      setSaveStatus("syncing", "Salvo neste aparelho • sincronizando…");
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const cloud = await fetchCloudState();
        const remote = cloud.state && Array.isArray(cloud.state.employees) && Array.isArray(cloud.state.entries)
          ? normalizeState(cloud.state) : defaultState();
        cloudRevision = Number(cloud.revision) || 0;
        const merged = normalizeState(L.mergeConcurrentState(syncedState, state, remote));
        const sameData = ["employees", "entries", "advances", "deletedEmployees", "deletedEntries", "deletedAdvances"].every((key) => JSON.stringify(merged[key]) === JSON.stringify(remote[key]));
        if (sameData && remote.version >= 15) {
          state = merged;
          rememberSyncedState(remote);
          persistLocalState();
          renderAll();
          updatePreview();
          cloudInitialized = true;
          setSaveStatus("synced", "Dados salvos na nuvem");
          return true;
        }
        rememberSyncedState(remote);
        merged.updatedAt = new Date().toISOString();
        state = merged;
        persistLocalState();
        const sent = structuredClone(merged);
        const response = await cloudRequest({
          method: "PUT",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ state: sent, baseRevision: cloudRevision })
        });
        if (response.status === 409) continue;
        if (response.status === 401) throw new Error("Sua sessão expirou • entre novamente para sincronizar");
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || `Falha ao salvar (${response.status})`);
        cloudRevision = Number(result.revision) || cloudRevision;
        const confirmed = result.state ? normalizeState(result.state) : sent;
        state = normalizeState(L.mergeConcurrentState(sent, state, confirmed));
        rememberSyncedState(confirmed);
        persistLocalState();
        cloudInitialized = true;
        renderAll();
        updatePreview();
        if (JSON.stringify(state) !== JSON.stringify(confirmed)) cloudWriteAgain = true;
        else setSaveStatus("synced", "Dados salvos na nuvem");
        return true;
      }
      throw new Error("Outro aparelho está salvando • nova tentativa em instantes");
    } catch (error) {
      console.warn("Não foi possível salvar na nuvem", error);
      cloudInitialized = false;
      setSaveStatus("offline", error.message || "Sem conexão • toque para tentar");
      if (navigator.onLine) scheduleCloudSave(15000);
      return false;
    } finally {
      cloudWriting = false;
      if (cloudWriteAgain) {
        cloudWriteAgain = false;
        scheduleCloudSave(50);
      }
    }
  }

  function bindEvents() {
    $("#manageEmployeesBtn").addEventListener("click", openEmployees);
    $("#quickAddEmployeeBtn").addEventListener("click", openEmployees);
    $("#backupBtn").addEventListener("click", () => { updateBackupMeta(); dom.backupDialog.showModal(); });
    $("#advancesBtn").addEventListener("click", openAdvances);
    $("#reportBtn").addEventListener("click", openReport);
    $("#settlementBtn").addEventListener("click", openSettlement);
    $("#settlementForm").addEventListener("submit", prepareSettlement);
    $("#exportBackupBtn").addEventListener("click", exportBackup);
    $("#restoreBundledBackupBtn").addEventListener("click", restoreBundledBackup);
    $("#copyBackupBtn").addEventListener("click", copyBackupData);
    $("#importBackupBtn").addEventListener("click", () => dom.backupFile.click());
    dom.backupFile.addEventListener("change", importBackup);
    $("#restoreBackupTextBtn").addEventListener("click", restoreBackupText);
    $("#copyWhatsappBtn").addEventListener("click", copyWhatsapp);
    $("#exportCsvBtn").addEventListener("click", exportCSV);
    $("#printReportBtn").addEventListener("click", () => { if (!$("#printReportBtn").disabled) window.print(); });
    dom.reportEmployeeSelect.addEventListener("change", refreshReportPreview);
    $("#reportIncludeWeekends").addEventListener("change", refreshReportPreview);
    $("#toggleFiltersBtn").addEventListener("click", () => dom.filtersPanel.classList.toggle("open"));
    $("#clearFiltersBtn").addEventListener("click", () => {
      dom.filterPaySchedule.value = "hours";
      renderMainEmployeeFilter();
      applyQuickPeriod("all");
    });
    $$("[data-close]").forEach((button) => button.addEventListener("click", () => document.getElementById(button.dataset.close).close()));
    $$(".dialog").forEach((dialog) => dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); }));
    $$("[data-period]").forEach((button) => button.addEventListener("click", () => applyQuickPeriod(button.dataset.period)));
    $$("[data-pay-group]").forEach((button) => button.addEventListener("click", () => {
      dom.filterPaySchedule.value = button.dataset.payGroup;
      syncPaymentGroupPeriod();
      renderMainEmployeeFilter();
      renderDashboard();
    }));

    dom.employeeSelect.addEventListener("change", () => {
      updateRecordTypeAvailability();
      updateRecordTypeFields();
    });
    dom.workDate.addEventListener("change", updatePreview);
    [dom.startTime, dom.breakStart, dom.breakEnd, dom.endTime, dom.manualValue].forEach((input) => input.addEventListener("input", updatePreview));
    dom.valueMode.addEventListener("change", updatePreview);
    dom.recordType.addEventListener("change", updateRecordTypeFields);
    dom.paymentStatus.addEventListener("change", updatePaymentDateField);
    dom.entryForm.addEventListener("submit", saveEntry);
    dom.cancelEditBtn.addEventListener("click", resetEntryForm);
    dom.employeeForm.addEventListener("submit", saveEmployee);
    dom.employeeCompany.addEventListener("change", updateEmployeePaymentFields);
    dom.employeePaymentType.addEventListener("change", updateEmployeePaymentFields);
    dom.cancelEmployeeEditBtn.addEventListener("click", resetEmployeeForm);
    dom.editEmployeeProfileBtn.addEventListener("click", editEmployeeFromProfile);
    dom.employeeCpf.addEventListener("blur", () => { dom.employeeCpf.value = formatCPF(dom.employeeCpf.value); });
    dom.employeeZipCode.addEventListener("blur", () => { dom.employeeZipCode.value = formatCEP(dom.employeeZipCode.value); });
    dom.employeePhone.addEventListener("blur", () => { dom.employeePhone.value = formatPhone(dom.employeePhone.value); });
    dom.employeeState.addEventListener("input", () => { dom.employeeState.value = dom.employeeState.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2); });
    dom.rateForm.addEventListener("submit", saveRate);
    dom.cancelRateEditBtn.addEventListener("click", resetRateForm);
    dom.ratesList.addEventListener("click", handleRateAction);
    dom.advanceForm.addEventListener("submit", saveAdvance);
    dom.cancelAdvanceEditBtn.addEventListener("click", resetAdvanceForm);
    dom.advancesList.addEventListener("click", handleAdvanceAction);
    dom.bulkPaymentForm.addEventListener("submit", confirmBulkPayment);
    dom.saveStatus.addEventListener("click", initializeCloudSync);
    dom.advanceFilterEmployees.addEventListener("change", handleAdvanceEmployeeFilter);
    dom.advanceEmployee.addEventListener("change", syncAdvanceEmployeeSelection);
    dom.advanceFilterStart.addEventListener("change", renderAdvances);
    dom.advanceFilterEnd.addEventListener("change", renderAdvances);
    dom.advanceFilterStatus.addEventListener("change", renderAdvances);
    $("#refreshAdvancesBtn").addEventListener("click", refreshAdvancesFromCloud);
    $("#clearAdvanceFiltersBtn").addEventListener("click", clearAdvanceFilters);
    [dom.filterStart, dom.filterEnd].forEach((input) => input.addEventListener("change", () => { activePeriod = "custom"; updateActiveChips(); renderDashboard(); }));
    dom.filterPaySchedule.addEventListener("change", () => {
      syncPaymentGroupPeriod();
      renderMainEmployeeFilter();
      renderDashboard();
    });
    [dom.filterEmployee, dom.filterStatus].forEach((input) => input.addEventListener("change", renderDashboard));
    dom.recordsList.addEventListener("click", handleRecordAction);
    dom.employeesList.addEventListener("click", handleEmployeeAction);
    window.addEventListener("online", initializeCloudSync);
    window.addEventListener("offline", () => setSaveStatus("offline", "Sem internet • salvo neste aparelho"));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) initializeCloudSync(); });
  }

  function openEmployees() {
    resetEmployeeForm();
    renderEmployees();
    dom.employeesDialog.showModal();
    setTimeout(() => dom.employeeName.focus(), 50);
  }

  function getEmployee(id) { return state.employees.find((employee) => employee.id === id); }

  function populateEmployeeForm(employee) {
    const profile = normalizeEmployeeProfile(employee);
    dom.employeeId.value = employee.id;
    dom.employeeName.value = employee.name;
    dom.employeeCompany.value = employeeCompanyKey(employee);
    dom.employeePhone.value = profile.phone;
    dom.employeeBirthDate.value = profile.birthDate;
    dom.employeeCpf.value = profile.cpf;
    dom.employeeRg.value = profile.rg;
    dom.employeePis.value = profile.pis;
    dom.employeeJobTitle.value = profile.employment.jobTitle;
    dom.employeeHireDate.value = profile.employment.hireDate;
    dom.employeeEmploymentStatus.value = profile.employment.status;
    dom.employeeZipCode.value = profile.address.zipCode;
    dom.employeeStreet.value = profile.address.street;
    dom.employeeAddressNumber.value = profile.address.number;
    dom.employeeComplement.value = profile.address.complement;
    dom.employeeNeighborhood.value = profile.address.neighborhood;
    dom.employeeCity.value = profile.address.city;
    dom.employeeState.value = profile.address.state;
    dom.employeeBankName.value = profile.bank.name;
    dom.employeeBankAgency.value = profile.bank.agency;
    dom.employeeBankAccount.value = profile.bank.account;
    dom.employeeBankAccountType.value = profile.bank.accountType;
    dom.employeePixKey.value = profile.bank.pixKey;
    dom.employeeBankHolder.value = profile.bank.holder;
    dom.employeePaymentType.value = employee.paymentType === "monthly" ? "monthly" : "daily";
    dom.employeePaySchedule.value = employee.paySchedule === "monthlyFifthWeekday" ? "monthlyFifthWeekday" : "period";
    dom.employeeRateStartDate.value = "";
    dom.employeeRate.value = employee.dailyRate ? Number(employee.dailyRate).toFixed(2) : "";
    dom.employeeMonthlySalary.value = employee.monthlySalary ? Number(employee.monthlySalary).toFixed(2) : "";
    dom.employeeMonthlyHours.value = Number(employee.monthlyHours) || 220;
    updateEmployeePaymentFields();
    dom.saveEmployeeBtn.textContent = "Salvar cadastro";
    dom.cancelEmployeeEditBtn.hidden = false;
    hideError(dom.employeeError);
    dom.employeeForm.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => dom.employeeName.focus(), 50);
  }

  function saveEmployee(event) {
    event.preventDefault();
    hideError(dom.employeeError);
    const name = dom.employeeName.value.trim();
    const company = dom.employeeCompany.value === "service" ? "service" : "concrete";
    const paymentType = company === "service" ? "daily" : dom.employeePaymentType.value === "monthly" ? "monthly" : "daily";
    const rate = Number(dom.employeeRate.value);
    const monthlySalary = Number(dom.employeeMonthlySalary.value);
    const monthlyHours = Number(dom.employeeMonthlyHours.value);
    const paySchedule = company === "service" ? "period" : dom.employeePaySchedule.value === "monthlyFifthWeekday" ? "monthlyFifthWeekday" : "period";
    const profile = {
      phone: formatPhone(dom.employeePhone.value),
      birthDate: textValue(dom.employeeBirthDate.value),
      cpf: formatCPF(dom.employeeCpf.value),
      rg: textValue(dom.employeeRg.value),
      pis: textValue(dom.employeePis.value),
      employment: {
        jobTitle: textValue(dom.employeeJobTitle.value),
        hireDate: textValue(dom.employeeHireDate.value),
        status: dom.employeeEmploymentStatus.value === "inactive" ? "inactive" : "active"
      },
      address: {
        zipCode: formatCEP(dom.employeeZipCode.value),
        street: textValue(dom.employeeStreet.value),
        number: textValue(dom.employeeAddressNumber.value),
        complement: textValue(dom.employeeComplement.value),
        neighborhood: textValue(dom.employeeNeighborhood.value),
        city: textValue(dom.employeeCity.value),
        state: textValue(dom.employeeState.value).toUpperCase().slice(0, 2)
      },
      bank: {
        name: textValue(dom.employeeBankName.value),
        agency: textValue(dom.employeeBankAgency.value),
        account: textValue(dom.employeeBankAccount.value),
        accountType: dom.employeeBankAccountType.value,
        pixKey: textValue(dom.employeePixKey.value),
        holder: textValue(dom.employeeBankHolder.value)
      }
    };
    const editing = Boolean(dom.employeeId.value);
    if (!name) return showError(dom.employeeError, "Informe o nome do colaborador.");
    if (paymentType === "daily" && (!Number.isFinite(rate) || rate <= 0)) return showError(dom.employeeError, "Informe uma diária válida.");
    if (paymentType === "monthly" && (!Number.isFinite(monthlySalary) || monthlySalary <= 0)) return showError(dom.employeeError, "Informe um salário mensal válido.");
    if (paymentType === "monthly" && (!Number.isFinite(monthlyHours) || monthlyHours <= 0)) return showError(dom.employeeError, "Informe as horas mensais para o cálculo.");
    if (profile.birthDate && profile.birthDate > todayISO()) return showError(dom.employeeError, "A data de nascimento não pode estar no futuro.");
    if (profile.cpf && onlyDigits(profile.cpf).length !== 11) return showError(dom.employeeError, "Confira o CPF. Ele precisa ter 11 números.");
    if (profile.address.zipCode && onlyDigits(profile.address.zipCode).length !== 8) return showError(dom.employeeError, "Confira o CEP. Ele precisa ter 8 números.");
    const duplicate = state.employees.find((employee) => employee.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR") && employee.id !== dom.employeeId.value);
    if (duplicate) return showError(dom.employeeError, "Já existe um colaborador com este nome.");
    const duplicateCpf = profile.cpf && state.employees.find((employee) => onlyDigits(employee.profile?.cpf) === onlyDigits(profile.cpf) && employee.id !== dom.employeeId.value);
    if (duplicateCpf) return showError(dom.employeeError, `Este CPF já está cadastrado para ${duplicateCpf.name}.`);

    const rateStartDate = dom.employeeRateStartDate.value;
    const rateEmployee = editing ? getEmployee(dom.employeeId.value) : null;
    const rateChanged = rateEmployee && paymentType === "daily" && L.roundMoney(rate) !== Number(rateEmployee.dailyRate);
    if (rateChanged && !rateStartDate) return showError(dom.employeeError, "Informe a data em que a nova diária começa a valer.");
    if (paymentType === "daily" && rateStartDate && rateEmployee?.rateHistory.some(item => item.startDate === rateStartDate)) return showError(dom.employeeError, "Já existe uma diária nesta data. Use o botão Diárias para editar esse valor.");

    if (editing) {
      const employee = getEmployee(dom.employeeId.value);
      if (employee) {
        if (paymentType === "daily") {
          const dailyRate = L.roundMoney(rate);
          if (rateChanged || rateStartDate) {
            if (!employee.rateHistory.length && Number(employee.dailyRate) > 0) employee.rateHistory.push({ id: uid(), startDate: "0000-01-01", dailyRate: Number(employee.dailyRate) });
            employee.rateHistory.push({ id: uid(), startDate: rateStartDate, dailyRate });
            employee.rateHistory.sort((a, b) => a.startDate.localeCompare(b.startDate));
            employee.dailyRate = employee.rateHistory.at(-1).dailyRate;
          }
        }
        Object.assign(employee, {
          name,
          company,
          paymentType,
          paySchedule,
          profile,
          monthlySalary: paymentType === "monthly" ? L.roundMoney(monthlySalary) : Number(employee.monthlySalary) || 0,
          monthlyHours: paymentType === "monthly" ? monthlyHours : Number(employee.monthlyHours) || 220,
          updatedAt: new Date().toISOString()
        });
      }
      toast("Colaborador atualizado.");
    } else {
      const dailyRate = paymentType === "daily" ? L.roundMoney(rate) : 0;
      const employee = {
        id: uid(),
        name,
        company,
        paymentType,
        paySchedule,
        profile,
        dailyRate,
        rateHistory: paymentType === "daily" ? [{ id: uid(), startDate: rateStartDate || "0000-01-01", dailyRate }] : [],
        monthlySalary: paymentType === "monthly" ? L.roundMoney(monthlySalary) : 0,
        monthlyHours: paymentType === "monthly" ? monthlyHours : 220,
        createdAt: new Date().toISOString()
      };
      state.employees.push(employee);
      dom.employeeSelect.value = employee.id;
      toast("Colaborador adicionado.");
    }
    saveState();
    resetEmployeeForm();
    renderAll();
    updatePreview();
  }

  function handleEmployeeAction(event) {
    const button = event.target.closest("button[data-employee-action]");
    if (!button) return;
    const employee = getEmployee(button.dataset.id);
    if (!employee) return;
    if (button.dataset.employeeAction === "profile") {
      openEmployeeProfile(employee.id);
      return;
    }
    if (button.dataset.employeeAction === "rates") {
      if (employee.paymentType === "monthly") return toast("Mensalista usa salário mensal e horas do mês.");
      dom.employeesDialog.close();
      openRates(employee.id);
      return;
    }
    if (button.dataset.employeeAction === "edit") {
      populateEmployeeForm(employee);
      return;
    }
    const linked = state.entries.filter((entry) => entry.employeeId === employee.id).length;
    const linkedAdvances = state.advances.filter((advance) => advance.employeeId === employee.id).length;
    const message = linked || linkedAdvances
      ? `Excluir ${employee.name}, ${linked} registro(s) de jornada/falta e ${linkedAdvances} vale(s)? Esta ação não pode ser desfeita.`
      : `Excluir o colaborador ${employee.name}?`;
    if (!confirm(message)) return;
    state.deletedEmployees = [...new Set([...(state.deletedEmployees || []), employee.id])];
    state.deletedEntries = [...new Set([...(state.deletedEntries || []), ...state.entries.filter((entry) => entry.employeeId === employee.id).map((entry) => entry.id)])];
    state.employees = state.employees.filter((item) => item.id !== employee.id);
    state.entries = state.entries.filter((entry) => entry.employeeId !== employee.id);
    state.deletedAdvances = [...new Set([...(state.deletedAdvances || []), ...state.advances.filter((advance) => advance.employeeId === employee.id).map((advance) => advance.id)])];
    state.advances = state.advances.filter((advance) => advance.employeeId !== employee.id);
    saveState();
    resetEmployeeForm();
    renderAll();
    updatePreview();
    toast("Colaborador excluído.");
  }

  function profileDataItem(label, value, wide = false) {
    const content = textValue(value);
    return `<div class="profile-data-item${wide ? " wide" : ""}"><span>${escapeHTML(label)}</span><strong class="${content ? "" : "profile-empty"}">${escapeHTML(content || "Não informado")}</strong></div>`;
  }

  function openEmployeeProfile(employeeId) {
    const employee = getEmployee(employeeId);
    if (!employee) return;
    const profile = normalizeEmployeeProfile(employee);
    const payment = currentPaymentConfig(employee, todayISO());
    const paymentLabel = payment.paymentType === "monthly"
      ? `Mensalista • ${currency.format(payment.monthlySalary)} • ${payment.monthlyHours}h/mês`
      : `Por diária • ${currency.format(payment.dailyRate)} • ${currency.format(payment.dailyRate / 8)}/h`;
    activeProfileEmployeeId = employee.id;
    dom.employeeProfileName.textContent = employee.name;
    dom.employeeProfileContent.innerHTML = `
      <section class="profile-card"><h3>Dados pessoais</h3><div class="profile-data-grid">
        ${profileDataItem("Nome completo", employee.name, true)}
        ${profileDataItem("Contato / WhatsApp", profile.phone)}
        ${profileDataItem("Data de nascimento", profile.birthDate ? dateBR(profile.birthDate) : "")}
      </div></section>
      <section class="profile-card"><h3>Dados profissionais</h3><div class="profile-data-grid">
        ${profileDataItem("Empresa", employeeCompanyName(employee), true)}
        ${profileDataItem("Função / cargo", profile.employment.jobTitle, true)}
        ${profileDataItem("Data de admissão / início", profile.employment.hireDate ? dateBR(profile.employment.hireDate) : "")}
        ${profileDataItem("Situação", profile.employment.status === "inactive" ? "Inativo" : "Ativo")}
      </div></section>
      <section class="profile-card"><h3>Documentos</h3><div class="profile-data-grid">
        ${profileDataItem("CPF", profile.cpf)}
        ${profileDataItem("RG", profile.rg)}
        ${profileDataItem("PIS / NIS", profile.pis)}
      </div></section>
      <section class="profile-card"><h3>Endereço</h3><div class="profile-data-grid">
        ${profileDataItem("CEP", profile.address.zipCode)}
        ${profileDataItem("Rua / Avenida", profile.address.street, true)}
        ${profileDataItem("Número", profile.address.number)}
        ${profileDataItem("Complemento", profile.address.complement, true)}
        ${profileDataItem("Bairro", profile.address.neighborhood)}
        ${profileDataItem("Cidade", profile.address.city)}
        ${profileDataItem("UF", profile.address.state)}
      </div></section>
      <section class="profile-card"><h3>Conta bancária</h3><div class="profile-data-grid">
        ${profileDataItem("Banco", profile.bank.name, true)}
        ${profileDataItem("Agência", profile.bank.agency)}
        ${profileDataItem("Conta", profile.bank.account)}
        ${profileDataItem("Tipo de conta", profile.bank.accountType ? bankAccountTypeLabel(profile.bank.accountType) : "")}
        ${profileDataItem("Chave Pix", profile.bank.pixKey, true)}
        ${profileDataItem("Titular da conta", profile.bank.holder, true)}
      </div></section>
      <section class="profile-card"><h3>Pagamento</h3><div class="profile-data-grid">
        ${profileDataItem("Forma de cálculo", paymentLabel, true)}
        ${profileDataItem("Grupo de pagamento", paymentScheduleLabel(employee, state.entries.filter((entry) => entry.employeeId === employee.id)), true)}
      </div></section>`;
    if (dom.employeesDialog.open) dom.employeesDialog.close();
    dom.employeeProfileDialog.showModal();
  }

  function editEmployeeFromProfile() {
    const employee = getEmployee(activeProfileEmployeeId);
    if (!employee) return;
    dom.employeeProfileDialog.close();
    openEmployees();
    populateEmployeeForm(employee);
  }

  function resetEmployeeForm() {
    dom.employeeForm.reset();
    dom.employeeId.value = "";
    dom.employeeCompany.value = "concrete";
    dom.employeePaymentType.value = "daily";
    dom.employeePaySchedule.value = "period";
    dom.employeeMonthlyHours.value = "220";
    updateEmployeePaymentFields();
    dom.saveEmployeeBtn.textContent = "Adicionar colaborador";
    dom.cancelEmployeeEditBtn.hidden = true;
    hideError(dom.employeeError);
  }

  function updateEmployeePaymentFields() {
    const isService = dom.employeeCompany.value === "service";
    if (isService) {
      dom.employeePaymentType.value = "daily";
      dom.employeePaySchedule.value = "period";
    }
    dom.employeePaymentType.disabled = isService;
    dom.employeePaySchedule.disabled = isService;
    const isMonthly = !isService && dom.employeePaymentType.value === "monthly";
    dom.employeeRateField.hidden = isMonthly;
    dom.employeeRateDateField.hidden = isMonthly;
    dom.employeeRateStartDate.disabled = isMonthly;
    dom.employeeRate.disabled = isMonthly;
    dom.employeeRate.required = !isMonthly;
    dom.employeeMonthlyFields.hidden = !isMonthly;
    dom.employeeMonthlySalary.disabled = !isMonthly;
    dom.employeeMonthlySalary.required = isMonthly;
    dom.employeeMonthlyHours.disabled = !isMonthly;
    dom.employeeMonthlyHours.required = isMonthly;
    if (isMonthly && !dom.employeeMonthlyHours.value) dom.employeeMonthlyHours.value = "220";
  }

  function getRateHistory(employee) {
    return [...(employee?.rateHistory || [])].sort((a, b) => a.startDate.localeCompare(b.startDate));
  }

  function resolveEmployeeRate(employeeOrId, date = todayISO(), fallback = 0) {
    const employee = typeof employeeOrId === "string" ? getEmployee(employeeOrId) : employeeOrId;
    if (!employee) return Number(fallback) || 0;
    return L.resolveRateHistory(employee.rateHistory, date, employee.dailyRate ?? fallback);
  }

  function currentPaymentConfig(employee, date = todayISO()) {
    const paymentType = employee?.paymentType === "monthly" ? "monthly" : "daily";
    return paymentType === "monthly"
      ? {
          paymentType,
          dailyRate: 0,
          monthlySalary: Number(employee?.monthlySalary) || 0,
          monthlyHours: Number(employee?.monthlyHours) || 220
        }
      : {
          paymentType,
          dailyRate: resolveEmployeeRate(employee, date, employee?.dailyRate),
          monthlySalary: 0,
          monthlyHours: 220
        };
  }

  function entryPaymentConfig(entry) {
    const paymentType = entry.paymentTypeSnapshot === "monthly" ? "monthly" : "daily";
    if (paymentType === "monthly") {
      return {
        paymentType,
        dailyRate: 0,
        monthlySalary: Number(entry.monthlySalarySnapshot) || 0,
        monthlyHours: Number(entry.monthlyHoursSnapshot) || 220
      };
    }
    return {
      paymentType,
      dailyRate: resolveEmployeeRate(entry.employeeId, entry.date, entry.dailyRateSnapshot),
      monthlySalary: 0,
      monthlyHours: 220
    };
  }

  function paymentBaseLabel(config) {
    return config.paymentType === "monthly"
      ? `Mensal ${currency.format(config.monthlySalary)} • ${config.monthlyHours}h/mês`
      : `Diária ${currency.format(config.dailyRate)}`;
  }

  function paymentScheduleLabel(employee, workEntries = []) {
    if (employee?.paySchedule !== "monthlyFifthWeekday") return "Recebe pelas horas trabalhadas • pagamento no fechamento";
    const pendingDates = workEntries
      .filter((entry) => !L.isAbsence(entry) && entry.status !== "paid" && entry.date)
      .map((entry) => entry.date)
      .sort();
    const allDates = workEntries.filter((entry) => !L.isAbsence(entry) && entry.date).map((entry) => entry.date).sort();
    const referenceDate = pendingDates[0] || allDates.at(-1) || "";
    const dueDate = L.getFifthWeekdayPaymentDate(referenceDate);
    return dueDate
      ? `Pagamento mensal • 5º dia útil (seg–sex, exceto feriados nacionais) • previsão ${dateBR(dueDate)}`
      : "Pagamento mensal • 5º dia útil (seg–sex, exceto feriados nacionais)";
  }

  function paymentStatusText(summary) {
    if (summary.status === "paid") return summary.latestPaidDate ? `Pago • última data ${dateBR(summary.latestPaidDate)}` : "Pago";
    if (summary.status === "partial") return summary.latestPaidDate
      ? `Parcial • último em ${dateBR(summary.latestPaidDate)}`
      : "Pagamento parcial";
    return "Não pago";
  }

  function openRates(employeeId) {
    const employee = getEmployee(employeeId);
    if (!employee) return;
    activeRateEmployeeId = employeeId;
    dom.ratesEmployeeName.textContent = employee.name;
    resetRateForm();
    renderRates();
    dom.ratesDialog.showModal();
  }

  function saveRate(event) {
    event.preventDefault();
    hideError(dom.rateError);
    const employee = getEmployee(activeRateEmployeeId);
    if (!employee) return showError(dom.rateError, "Colaborador não encontrado.");
    const existing = employee.rateHistory.find((rate) => rate.id === dom.rateId.value);
    const startDate = existing?.startDate === "0000-01-01" ? "0000-01-01" : dom.rateStartDate.value;
    const dailyRate = Number(dom.rateValue.value);
    if (!startDate || !Number.isFinite(dailyRate) || dailyRate <= 0) return showError(dom.rateError, "Informe a data inicial e o valor da diária.");
    const duplicate = employee.rateHistory.find((rate) => rate.startDate === startDate && rate.id !== dom.rateId.value);
    if (duplicate) return showError(dom.rateError, "Já existe uma diária começando nesta data.");
    if (existing) Object.assign(existing, { startDate, dailyRate: L.roundMoney(dailyRate) });
    else employee.rateHistory.push({ id: uid(), startDate, dailyRate: L.roundMoney(dailyRate) });
    employee.rateHistory.sort((a, b) => a.startDate.localeCompare(b.startDate));
    employee.dailyRate = employee.rateHistory.at(-1).dailyRate;
    employee.updatedAt = new Date().toISOString();
    saveState();
    resetRateForm();
    renderRates();
    renderAll();
    updatePreview();
    toast(existing ? "Diária atualizada e jornadas recalculadas." : "Nova diária adicionada e jornadas recalculadas.");
  }

  function handleRateAction(event) {
    const button = event.target.closest("button[data-rate-action]");
    if (!button) return;
    const employee = getEmployee(activeRateEmployeeId);
    const rate = employee?.rateHistory.find((item) => item.id === button.dataset.id);
    if (!employee || !rate) return;
    if (button.dataset.rateAction === "edit") {
      dom.rateId.value = rate.id;
      dom.rateStartDate.value = rate.startDate === "0000-01-01" ? "" : rate.startDate;
      dom.rateStartDate.disabled = rate.startDate === "0000-01-01";
      dom.rateStartDate.required = rate.startDate !== "0000-01-01";
      dom.rateValue.value = rate.dailyRate.toFixed(2);
      dom.saveRateBtn.textContent = "Salvar alteração";
      dom.cancelRateEditBtn.hidden = false;
      dom.rateValue.focus();
      return;
    }
    if (employee.rateHistory.length === 1) return toast("O colaborador precisa ter pelo menos uma diária.");
    if (!confirm(`Excluir a diária de ${currency.format(rate.dailyRate)}? As jornadas serão recalculadas.`)) return;
    employee.rateHistory = employee.rateHistory.filter((item) => item.id !== rate.id);
    employee.dailyRate = employee.rateHistory.at(-1).dailyRate;
    saveState();
    resetRateForm();
    renderRates();
    renderAll();
    updatePreview();
    toast("Diária excluída e jornadas recalculadas.");
  }

  function resetRateForm() {
    dom.rateForm.reset();
    dom.rateId.value = "";
    dom.rateStartDate.value = todayISO();
    dom.rateStartDate.disabled = false;
    dom.rateStartDate.required = true;
    dom.saveRateBtn.textContent = "Adicionar alteração";
    dom.cancelRateEditBtn.hidden = true;
    hideError(dom.rateError);
  }

  function renderRates() {
    const employee = getEmployee(activeRateEmployeeId);
    if (!employee) return;
    const history = getRateHistory(employee);
    const todayRateItem = history.filter((rate) => rate.startDate <= todayISO()).at(-1) || history[0];
    dom.ratesList.innerHTML = history.map((rate, index) => {
      const next = history[index + 1];
      const until = next ? dayBefore(next.startDate) : null;
      const period = rate.startDate === "0000-01-01"
        ? `Desde o início${until ? ` até ${dateBR(until)}` : ""}`
        : `${index === history.length - 1 ? "A partir de" : "De"} ${dateBR(rate.startDate)}${until ? ` até ${dateBR(until)}` : ""}`;
      const current = rate.id === todayRateItem?.id;
      return `<div class="rate-item"><div class="rate-period"><strong>${currency.format(rate.dailyRate)}${current ? '<span class="rate-current">vigente hoje</span>' : ""}</strong><small>${period}</small></div><div class="rate-actions"><button class="mini-btn" data-rate-action="edit" data-id="${rate.id}" type="button">Editar</button><button class="mini-btn delete" data-rate-action="delete" data-id="${rate.id}" type="button">Excluir</button></div></div>`;
    }).join("");
  }

  function dayBefore(iso) {
    const [year, month, day] = iso.split("-").map(Number);
    const date = new Date(year, month - 1, day - 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function openAdvances() {
    renderEmployeeSelects();
    resetAdvanceForm();
    renderAdvances();
    dom.advancesDialog.showModal();
    refreshAdvancesFromCloud(false);
  }

  async function refreshAdvancesFromCloud(showConfirmation = true) {
    const button = $("#refreshAdvancesBtn");
    button.disabled = true;
    button.textContent = "Atualizando…";
    const synced = await initializeCloudSync();
    renderEmployeeSelects();
    renderAdvances();
    button.disabled = false;
    button.textContent = "Atualizar da nuvem";
    if (showConfirmation) toast(synced ? "Lista de vales atualizada da nuvem." : "A atualização da nuvem ainda não foi concluída. Confira o aviso de salvamento.");
  }

  function saveAdvance(event) {
    event.preventDefault();
    hideError(dom.advanceError);
    const employee = getEmployee(dom.advanceEmployee.value);
    const value = L.parseMoneyInput(dom.advanceValue.value);
    if (!employee || !dom.advanceDate.value || !Number.isFinite(value) || value <= 0) {
      return showError(dom.advanceError, "Informe o colaborador, a data e um valor válido.");
    }
    const existing = state.advances.find((advance) => advance.id === dom.advanceId.value);
    const payload = {
      employeeId: employee.id,
      employeeNameSnapshot: employee.name,
      date: dom.advanceDate.value,
      value: L.roundMoney(value),
      note: dom.advanceNote.value.trim(),
      status: existing?.status === "paid" ? "paid" : "pending",
      paidDate: existing?.status === "paid" ? String(existing.paidDate || "") : "",
      updatedAt: new Date().toISOString()
    };
    let savedAdvance;
    if (existing) {
      Object.assign(existing, payload);
      savedAdvance = existing;
    } else {
      savedAdvance = { id: uid(), ...payload, createdAt: new Date().toISOString() };
      state.advances.push(savedAdvance);
    }
    lastSavedAdvanceId = savedAdvance.id;
    saveState();
    dom.advanceFilterEmployee.value = employee.id;
    dom.advanceFilterStart.value = "";
    dom.advanceFilterEnd.value = "";
    dom.advanceFilterStatus.value = savedAdvance.status;
    dom.filterPaySchedule.value = employee.paySchedule === "monthlyFifthWeekday" ? "fifthWeekday" : "hours";
    syncPaymentGroupPeriod();
    dom.filterStatus.value = "all";
    renderMainEmployeeFilter(employee.id);
    resetAdvanceForm();
    renderAdvances();
    renderDashboard();
    setTimeout(() => document.querySelector(`[data-advance-id="${savedAdvance.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 0);
    toast(existing ? `Vale de ${employee.name} atualizado e exibido abaixo.` : `Vale de ${employee.name} salvo e exibido abaixo.`);
  }

  function handleAdvanceAction(event) {
    const button = event.target.closest("button[data-advance-action]");
    if (!button) return;
    const advance = state.advances.find((item) => item.id === button.dataset.id);
    if (!advance) return;
    if (button.dataset.advanceAction === "toggle") {
      const wasPaid = advance.status === "paid";
      advance.status = wasPaid ? "pending" : "paid";
      advance.paidDate = wasPaid ? "" : todayISO();
      advance.updatedAt = new Date().toISOString();
      saveState();
      renderAdvances();
      renderDashboard();
      toast(wasPaid ? "Vale marcado como não pago." : "Vale marcado como pago/descontado.");
      return;
    }
    if (button.dataset.advanceAction === "edit") {
      dom.advanceId.value = advance.id;
      dom.advanceEmployee.value = advance.employeeId;
      dom.advanceFilterEmployee.value = advance.employeeId;
      dom.advanceDate.value = advance.date;
      dom.advanceValue.value = Number(advance.value).toFixed(2);
      dom.advanceNote.value = advance.note || "";
      dom.saveAdvanceBtn.textContent = "Salvar vale";
      dom.cancelAdvanceEditBtn.hidden = false;
      renderAdvances();
      return;
    }
    if (!confirm(`Excluir o vale de ${currency.format(advance.value)} de ${dateBR(advance.date)}?`)) return;
    state.deletedAdvances = [...new Set([...(state.deletedAdvances || []), advance.id])];
    state.advances = state.advances.filter((item) => item.id !== advance.id);
    saveState();
    resetAdvanceForm();
    renderAdvances();
    renderDashboard();
    toast("Vale excluído.");
  }

  function resetAdvanceForm() {
    dom.advanceForm.reset();
    dom.advanceId.value = "";
    dom.advanceDate.value = todayISO();
    const selectedEmployee = dom.advanceFilterEmployee.value;
    if (selectedEmployee !== "all" && getEmployee(selectedEmployee)) dom.advanceEmployee.value = selectedEmployee;
    dom.saveAdvanceBtn.textContent = "Adicionar vale";
    dom.cancelAdvanceEditBtn.hidden = true;
    hideError(dom.advanceError);
  }

  function clearAdvanceFilters() {
    dom.advanceFilterEmployee.value = "all";
    dom.advanceFilterStart.value = "";
    dom.advanceFilterEnd.value = "";
    dom.advanceFilterStatus.value = "all";
    renderAdvances();
  }

  function handleAdvanceEmployeeFilter(event) {
    const input = event.target.closest('input[name="advanceEmployeeView"]');
    if (!input) return;
    dom.advanceFilterEmployee.value = input.value;
    if (input.value !== "all") dom.advanceEmployee.value = input.value;
    renderAdvances();
  }

  function syncAdvanceEmployeeSelection() {
    if (!dom.advanceEmployee.value) return;
    dom.advanceFilterEmployee.value = dom.advanceEmployee.value;
    renderAdvances();
  }

  function updateAdvanceEmployeeFilterButtons() {
    const selectedEmployee = dom.advanceFilterEmployee.value || "all";
    dom.advanceFilterEmployees.querySelectorAll('input[name="advanceEmployeeView"]').forEach((input) => {
      const active = input.value === selectedEmployee;
      input.checked = active;
      input.closest("label")?.classList.toggle("active", active);
    });
    dom.advanceFilterSelection.textContent = selectedEmployee === "all"
      ? "Todos os colaboradores"
      : getEmployee(selectedEmployee)?.name || "Colaborador selecionado";
  }

  function renderAdvances() {
    const selectedEmployee = dom.advanceFilterEmployee.value || "all";
    const startDate = dom.advanceFilterStart.value;
    const endDate = dom.advanceFilterEnd.value;
    const statusFilter = dom.advanceFilterStatus.value || "pending";
    const invalidPeriod = Boolean(startDate && endDate && startDate > endDate);
    const advances = invalidPeriod ? [] : state.advances
      .filter((advance) => selectedEmployee === "all" || advance.employeeId === selectedEmployee)
      .filter((advance) => !startDate || advance.date >= startDate)
      .filter((advance) => !endDate || advance.date <= endDate)
      .filter((advance) => statusFilter === "all" || advance.status === statusFilter)
      .sort((a, b) => b.date.localeCompare(a.date));
    const total = advances.reduce((sum, advance) => sum + Number(advance.value), 0);
    updateAdvanceEmployeeFilterButtons();
    dom.advanceFilterStart.setAttribute("aria-invalid", String(invalidPeriod));
    dom.advanceFilterEnd.setAttribute("aria-invalid", String(invalidPeriod));
    dom.advanceFilterPeriod.textContent = startDate && endDate
      ? `${dateBR(startDate)} até ${dateBR(endDate)}`
      : startDate ? `A partir de ${dateBR(startDate)}`
        : endDate ? `Até ${dateBR(endDate)}` : "Todos os períodos";
    dom.advanceFilterCount.textContent = invalidPeriod
      ? "Revise as datas do período"
      : `${advances.length} ${advances.length === 1 ? "vale encontrado" : "vales encontrados"}`;
    dom.advanceTotalLabel.textContent = statusFilter === "paid" ? "Total já pago/descontado" : statusFilter === "pending" ? "Total dos vales não pagos" : "Total de todos os vales";
    dom.advanceFilterTotal.textContent = currency.format(total);
    dom.advancesList.innerHTML = invalidPeriod
      ? '<div class="advance-empty">A data inicial precisa ser anterior à data final.</div>'
      : advances.length ? advances.map((advance) => `<div class="advance-item${advance.id === lastSavedAdvanceId ? " newly-saved" : ""}" data-advance-id="${advance.id}">
      <div class="advance-info"><strong>${escapeHTML(displayEmployeeName(advance.employeeId, advance))} • ${dateBR(advance.date)}</strong><small>${escapeHTML(advance.note || "Vale/adiantamento")}</small>${advance.createdBy?.name ? `<small>Lançado por ${escapeHTML(advance.createdBy.name)}</small>` : ""}<span class="badge ${advance.status === "paid" ? "paid" : "pending"}">${advance.status === "paid" ? `Pago/descontado${advance.paidDate ? ` em ${dateBR(advance.paidDate)}` : ""}` : "Não pago"}</span></div>
      <div class="advance-amount">− ${currency.format(advance.value)}</div>
      <div class="advance-actions"><button class="mini-btn ${advance.status === "paid" ? "" : "payment-action"}" data-advance-action="toggle" data-id="${advance.id}" type="button">${advance.status === "paid" ? "Marcar não pago" : "Marcar pago"}</button><button class="mini-btn" data-advance-action="edit" data-id="${advance.id}" type="button">Editar</button><button class="mini-btn delete" data-advance-action="delete" data-id="${advance.id}" type="button">Excluir</button></div>
    </div>`).join("") : '<div class="advance-empty">Nenhum vale encontrado com estes filtros.</div>';
  }

  function saveEntry(event) {
    event.preventDefault();
    hideError(dom.formError);
    const employee = getEmployee(dom.employeeSelect.value);
    if (!employee) return showError(dom.formError, "Cadastre ou selecione um colaborador.");
    if (!dom.workDate.value) return showError(dom.formError, "Informe a data do registro.");
    const selectedRecordType = dom.recordType.value;
    const recordType = selectedRecordType === "absence" ? "absence" : "work";
    const isAbsence = recordType === "absence";
    const isFullDaily = selectedRecordType === "fullDaily";
    const isHalfDaily = selectedRecordType === "halfDaily";
    const isDailyWithoutTimes = isFullDaily || isHalfDaily;
    if (isDailyWithoutTimes && employeeCompanyKey(employee) !== "service") {
      return showError(dom.formError, "A diária sem horários está disponível somente para a Nespoli Serviço.");
    }
    const config = currentPaymentConfig(employee, dom.workDate.value);
    const calculation = isAbsence ? { valid: true, ...config, manualValue: null } : currentCalculation(employee);
    if (!calculation.valid) return showError(dom.formError, calculation.error);
    if (!isAbsence && calculation.manualValue !== null && !dom.manualReason.value.trim()) {
      return showError(dom.formError, "Informe o motivo do valor manual.");
    }
    const status = !isAbsence && dom.paymentStatus.value === "paid" ? "paid" : "pending";
    if (!isAbsence && status === "paid" && !dom.paymentDate.value) {
      return showError(dom.formError, "Informe a data em que o pagamento foi feito.");
    }

    const existing = state.entries.find((entry) => entry.id === dom.entryId.value);
    const duplicate = state.entries.find((entry) => entry.employeeId === employee.id && entry.date === dom.workDate.value && entry.id !== dom.entryId.value);
    if (duplicate) {
      const duplicateMessage = isHalfDaily
        ? `${employee.name} já possui um registro em ${dateBR(dom.workDate.value)}. Deseja salvar outra meia diária mesmo assim?`
        : isFullDaily
          ? `${employee.name} já possui um registro em ${dateBR(dom.workDate.value)}. Deseja salvar outra diária completa mesmo assim?`
          : dom.valueMode.value === "balance8h"
        ? `${employee.name} já possui uma jornada em ${dateBR(dom.workDate.value)}. Este novo registro lançará somente o saldo que passou ou faltou de 8h, sem repetir a diária. Deseja continuar?`
        : `${employee.name} já possui ${L.isAbsence(duplicate) ? "uma falta" : "uma jornada"} em ${dateBR(dom.workDate.value)}. Deseja salvar outro registro mesmo assim?`;
      if (!confirm(duplicateMessage)) return;
    }

    const payload = {
      employeeId: employee.id,
      employeeNameSnapshot: employee.name,
      recordType,
      paymentTypeSnapshot: calculation.paymentType,
      dailyRateSnapshot: calculation.dailyRate,
      monthlySalarySnapshot: calculation.monthlySalary,
      monthlyHoursSnapshot: calculation.monthlyHours,
      date: dom.workDate.value,
      start: isAbsence || isDailyWithoutTimes ? "" : dom.startTime.value,
      breakStart: isAbsence || isDailyWithoutTimes ? "" : dom.breakStart.value,
      breakEnd: isAbsence || isDailyWithoutTimes ? "" : dom.breakEnd.value,
      end: isAbsence || isDailyWithoutTimes ? "" : dom.endTime.value,
      valueMode: isAbsence ? "worked" : isHalfDaily ? "halfDaily" : isFullDaily ? "fullDaily" : dom.valueMode.value,
      carryToNextPeriod: !isAbsence && dom.valueMode.value === "balance8h" && /-21$/.test(dom.workDate.value),
      manualValue: isAbsence ? null : calculation.manualValue,
      manualReason: isAbsence ? "" : dom.manualReason.value.trim(),
      notes: dom.notes.value.trim(),
      status,
      paidDate: !isAbsence && status === "paid" ? dom.paymentDate.value : "",
      updatedAt: new Date().toISOString()
    };
    const savedEntry = existing || { id: uid(), createdAt: new Date().toISOString() };
    Object.assign(savedEntry, payload);
    if (!existing) state.entries.push(savedEntry);
    saveState();
    const wasEditing = Boolean(existing);

    if (!getFilteredEntries().includes(savedEntry)) {
      if (!employeeMatchesPayGroup(employee.id)) {
        dom.filterPaySchedule.value = employee.paySchedule === "monthlyFifthWeekday" ? "fifthWeekday" : "hours";
    syncPaymentGroupPeriod();
      }
      renderMainEmployeeFilter(employee.id);
      dom.filterStatus.value = "all";
      if (!getFilteredEntries().includes(savedEntry)) {
        activePeriod = "custom";
        dom.filterStart.value = savedEntry.date;
        dom.filterEnd.value = savedEntry.date;
        updateActiveChips();
      }
    }
    resetEntryForm();
    renderAll();
    toast(wasEditing ? "Registro atualizado." : isAbsence ? "Falta registrada com sucesso." : isHalfDaily ? "Meia diária salva com sucesso." : isFullDaily ? "Diária salva com sucesso." : "Jornada salva com sucesso.");
  }

  function calculateDailyFraction(config, manualInput = "", fraction = 1) {
    const dailyRate = Number(config.dailyRate) || 0;
    const manualText = String(manualInput ?? "").trim().replace(",", ".");
    const manualValue = manualText === "" ? null : Number(manualText);
    if (config.paymentType !== "daily" || dailyRate <= 0) {
      return { valid: false, error: "A diária sem horários está disponível somente para colaborador da Nespoli Serviço com diária válida.", ...config };
    }
    if (manualValue !== null && !Number.isFinite(manualValue)) {
      return { valid: false, error: "Informe um valor manual válido.", ...config };
    }
    const calculatedValue = L.roundMoney(dailyRate * fraction);
    const finalValue = manualValue === null ? calculatedValue : L.roundMoney(manualValue);
    return {
      valid: true,
      workedMinutes: fraction === 0.5 ? 240 : 480,
      balanceMinutes: 0,
      calculatedValue,
      finalValue,
      manualValue,
      adjustment: L.roundMoney(finalValue - calculatedValue),
      hourlyRate: L.roundMoney(dailyRate / 8),
      ...config
    };
  }

  function calculateFullDaily(config, manualInput = "") {
    return calculateDailyFraction(config, manualInput, 1);
  }

  function calculateHalfDaily(config, manualInput = "") {
    return calculateDailyFraction(config, manualInput, 0.5);
  }

  function currentCalculation(employee = getEmployee(dom.employeeSelect.value)) {
    const config = currentPaymentConfig(employee, dom.workDate.value || todayISO());
    if (dom.recordType.value === "fullDaily") return calculateFullDaily(config, dom.manualValue.value);
    if (dom.recordType.value === "halfDaily") return calculateHalfDaily(config, dom.manualValue.value);
    const result = L.calculateJourney({
      start: dom.startTime.value,
      breakStart: dom.breakStart.value,
      breakEnd: dom.breakEnd.value,
      end: dom.endTime.value,
      ...config,
      manualValue: dom.manualValue.value,
      valueMode: dom.valueMode.value
    });
    return { ...result, ...config };
  }

  function calculateEntry(entry) {
    const config = entryPaymentConfig(entry);
    if (L.isAbsence(entry)) {
      return { valid: true, isAbsence: true, workedMinutes: 0, balanceMinutes: 0, calculatedValue: 0, finalValue: 0, manualValue: null, adjustment: 0, hourlyRate: 0, ...config };
    }
    if (entry.valueMode === "fullDaily") return calculateFullDaily(config, entry.manualValue);
    if (entry.valueMode === "halfDaily") return calculateHalfDaily(config, entry.manualValue);
    return { ...L.calculateJourney({ ...entry, ...config, manualValue: entry.manualValue, valueMode: entry.valueMode || "worked" }), ...config };
  }

  function entryMinutesForPayment(entry, calculation) {
    return entry.valueMode === "balance8h" ? calculation.balanceMinutes : calculation.workedMinutes;
  }

  function formatPaymentMinutes(minutes) {
    return Number(minutes) < 0 ? L.formatSignedDuration(minutes) : L.formatDuration(minutes);
  }

  function updatePreview() {
    const employee = getEmployee(dom.employeeSelect.value);
    const isFullDaily = dom.recordType.value === "fullDaily";
    const isHalfDaily = dom.recordType.value === "halfDaily";
    const isDay21Balance = dom.recordType.value !== "absence" && dom.valueMode.value === "balance8h" && /-21$/.test(dom.workDate.value);
    dom.balanceCarryNotice.hidden = !isDay21Balance;
    if (dom.recordType.value === "absence") {
      dom.rateHint.textContent = employee
        ? `Falta de ${employee.name}: sem horas e sem valor calculado.`
        : "Selecione o colaborador para registrar a falta.";
      return;
    }
    const config = currentPaymentConfig(employee, dom.workDate.value || todayISO());
    const hourlyRate = config.paymentType === "monthly"
      ? config.monthlySalary / config.monthlyHours
      : config.dailyRate / 8;
    dom.rateHint.textContent = employee
      ? config.paymentType === "monthly"
        ? `Mensalista: ${currency.format(config.monthlySalary)} ÷ ${config.monthlyHours}h = ${currency.format(hourlyRate)} por hora`
        : `Diária em ${dateBR(dom.workDate.value || todayISO())}: ${currency.format(config.dailyRate)} • Hora: ${currency.format(hourlyRate)}`
      : "A forma de pagamento será guardada neste lançamento.";
    const result = currentCalculation(employee);
    if (!result.valid) {
      dom.previewHours.textContent = "—";
      dom.previewCalculated.textContent = "—";
      dom.previewFinal.textContent = "—";
      dom.previewFinal.classList.remove("negative-text");
      return;
    }
    dom.previewHours.textContent = isHalfDaily
      ? "½ diária (4h)"
      : isFullDaily
        ? "1 diária completa"
        : dom.valueMode.value === "balance8h"
        ? `Somente ${L.formatSignedDuration(result.balanceMinutes)}`
        : L.formatDuration(result.workedMinutes);
    dom.previewCalculated.textContent = currency.format(result.calculatedValue);
    dom.previewFinal.textContent = currency.format(result.finalValue);
    dom.previewFinal.classList.toggle("negative-text", result.finalValue < 0);
    dom.formulaNote.textContent = isHalfDaily
      ? `Meia diária: ${currency.format(result.dailyRate)} ÷ 2 = ${currency.format(result.calculatedValue)}, sem necessidade de informar horários${result.manualValue !== null ? " • substituída pelo valor manual" : ""}.`
      : isFullDaily
        ? `Diária integral de ${currency.format(result.dailyRate)}, sem necessidade de informar horários${result.manualValue !== null ? " • substituída pelo valor manual" : ""}.`
        : dom.valueMode.value === "balance8h"
      ? `A diária integral já foi paga. ${L.formatDuration(result.workedMinutes)} − 8h = ${L.formatSignedDuration(result.balanceMinutes)}. Será lançado somente ${currency.format(result.calculatedValue)}${result.manualValue !== null ? " • substituído pelo valor manual" : ""}.`
      : result.paymentType === "monthly"
        ? `${currency.format(result.monthlySalary)} ÷ ${result.monthlyHours}h × ${(result.workedMinutes / 60).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}h = ${currency.format(result.calculatedValue)}${result.manualValue !== null ? " • substituído pelo valor manual" : ""}.`
        : `${currency.format(result.dailyRate)} ÷ 8 × ${(result.workedMinutes / 60).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}h = ${currency.format(result.calculatedValue)}${result.manualValue !== null ? " • substituído pelo valor manual" : ""}.`;
  }

  function updatePaymentDateField() {
    const isPaid = dom.recordType.value !== "absence" && dom.paymentStatus.value === "paid";
    dom.paymentDateField.hidden = !isPaid;
    dom.paymentDate.disabled = !isPaid;
    dom.paymentDate.required = isPaid;
    if (isPaid && !dom.paymentDate.value) dom.paymentDate.value = todayISO();
  }

  function updateRecordTypeAvailability(preferServiceDaily = true) {
    const employee = getEmployee(dom.employeeSelect.value);
    const isService = employeeCompanyKey(employee) === "service" && Boolean(employee);
    dom.fullDailyOption.hidden = !isService;
    dom.fullDailyOption.disabled = !isService;
    dom.halfDailyOption.hidden = !isService;
    dom.halfDailyOption.disabled = !isService;
    if (!isService && (dom.recordType.value === "fullDaily" || dom.recordType.value === "halfDaily")) dom.recordType.value = "work";
    if (isService && preferServiceDaily && !dom.entryId.value && dom.recordType.value === "work") {
      dom.recordType.value = "fullDaily";
    }
  }

  function updateRecordTypeFields() {
    const isAbsence = dom.recordType.value === "absence";
    const isFullDaily = dom.recordType.value === "fullDaily";
    const isHalfDaily = dom.recordType.value === "halfDaily";
    const isDailyWithoutTimes = isFullDaily || isHalfDaily;
    const noTimes = isAbsence || isDailyWithoutTimes;
    if (isFullDaily) dom.valueMode.value = "fullDaily";
    else if (isHalfDaily) dom.valueMode.value = "halfDaily";
    else if (dom.valueMode.value === "fullDaily" || dom.valueMode.value === "halfDaily") dom.valueMode.value = "worked";
    dom.timeGrid.hidden = noTimes;
    dom.calculationMode.hidden = noTimes;
    dom.calcPreview.hidden = isAbsence;
    dom.formulaNote.hidden = isAbsence;
    dom.adjustmentBox.hidden = isAbsence;
    dom.paymentStatusField.hidden = isAbsence;
    dom.absenceFormNotice.hidden = !isAbsence;
    dom.fullDailyFormNotice.hidden = !isDailyWithoutTimes;
    if (isDailyWithoutTimes) {
      dom.fullDailyFormNotice.innerHTML = isHalfDaily
        ? "<strong>Meia diária</strong><span>Exclusivo da Nespoli Serviço: lança 50% da diária sem exigir horários e contabiliza 4 horas.</span>"
        : "<strong>Diária completa</strong><span>Exclusivo da Nespoli Serviço: salva uma diária integral sem exigir entrada, intervalo ou saída.</span>";
    }
    [dom.startTime, dom.breakStart, dom.breakEnd, dom.endTime].forEach((input) => { input.disabled = noTimes; });
    dom.valueMode.disabled = noTimes;
    [dom.manualValue, dom.manualReason, dom.paymentStatus].forEach((input) => { input.disabled = isAbsence; });
    dom.startTime.required = !noTimes;
    dom.endTime.required = !noTimes;
    dom.entryFormTitle.textContent = isAbsence ? "Registrar falta" : isHalfDaily ? "Registrar meia diária" : isFullDaily ? "Registrar diária" : "Registrar jornada";
    dom.notesLabel.innerHTML = isAbsence ? "Motivo ou observação <span>(opcional)</span>" : "Observação <span>(opcional)</span>";
    dom.notes.placeholder = isAbsence ? "Ex.: não compareceu e não justificou" : isHalfDaily ? "Ex.: trabalhou somente meio período" : isFullDaily ? "Ex.: serviço executado no dia" : "Serviço, local ou lembrete";
    if (!dom.entryId.value) dom.saveEntryBtn.textContent = isAbsence ? "Registrar falta" : isHalfDaily ? "Salvar meia diária" : isFullDaily ? "Salvar diária" : "Salvar jornada";
    updatePaymentDateField();
    updatePreview();
  }

  function resetEntryForm() {
    dom.entryForm.reset();
    dom.entryId.value = "";
    dom.workDate.value = todayISO();
    dom.recordType.value = "work";
    dom.valueMode.value = "worked";
    dom.paymentStatus.value = "pending";
    dom.paymentDate.value = todayISO();
    updateRecordTypeFields();
    dom.formMode.textContent = "NOVO LANÇAMENTO";
    dom.saveEntryBtn.textContent = "Salvar jornada";
    dom.cancelEditBtn.hidden = true;
    dom.adjustmentBox.open = false;
    hideError(dom.formError);
    renderEmployeeSelects();
    updateRecordTypeAvailability();
    updatePreview();
  }

  function handleRecordAction(event) {
    const groupButton = event.target.closest("button[data-group-action]");
    if (groupButton) {
      handleGroupPaymentAction(groupButton);
      return;
    }
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const entry = state.entries.find((item) => item.id === button.dataset.id);
    if (!entry) return;
    if (button.dataset.action === "toggle") {
      if (L.isAbsence(entry)) return;
      if (entry.status !== "paid") {
        openPaymentConfirmation([entry], entry.employeeId);
        return;
      }
      entry.status = "pending";
      entry.paidDate = "";
      entry.updatedAt = new Date().toISOString();
      saveState();
      renderDashboard();
      toast("Marcado como não pago.");
      return;
    }
    if (button.dataset.action === "delete") {
      if (!confirm(`Excluir ${L.isAbsence(entry) ? "a falta" : "a jornada"} de ${dateBR(entry.date)}?`)) return;
      state.deletedEntries = [...new Set([...(state.deletedEntries || []), entry.id])];
      state.entries = state.entries.filter((item) => item.id !== entry.id);
      saveState();
      renderDashboard();
      toast("Lançamento excluído.");
      return;
    }
    if (button.dataset.action === "edit") editEntry(entry);
  }

  function visibleEmployeeEntries(employeeId) {
    return getFilteredEntries().filter((entry) => entry.employeeId === employeeId && !L.isAbsence(entry));
  }

  function settlementItems(employeeId, cutoff) {
    const entries = state.entries.filter(e => e.employeeId === employeeId && e.status !== "paid" && !L.isAbsence(e) && e.date <= cutoff);
    const advances = state.advances.filter(a => a.employeeId === employeeId && a.status !== "paid" && a.date <= cutoff);
    if (entries.some(e => !calculateEntry(e).valid)) throw Error("Há jornadas incompletas. Corrija os horários antes de fechar o acerto.");
    const gross = L.roundMoney(entries.reduce((sum, e) => sum + calculateEntry(e).finalValue, 0));
    const discounts = L.roundMoney(advances.reduce((sum, a) => sum + Number(a.value || 0), 0));
    return { entries, advances, gross, discounts, net: L.roundMoney(gross - discounts) };
  }

  function openSettlement() {
    const select = $("#settlementEmployee");
    select.innerHTML = '<option value="">Selecione a colaboradora ou colaborador</option>' + [...state.employees].sort((a,b) => a.name.localeCompare(b.name, "pt-BR")).map(e => `<option value="${escapeHTML(e.id)}">${escapeHTML(e.name)}</option>`).join("");
    $("#settlementDate").value = todayISO();
    hideError($("#settlementError"));
    $("#settlementDialog").showModal();
  }

  function prepareSettlement(event) {
    event.preventDefault();
    const employeeId = $("#settlementEmployee").value, cutoff = $("#settlementDate").value;
    hideError($("#settlementError"));
    if (!getEmployee(employeeId) || !/^\d{4}-\d{2}-\d{2}$/.test(cutoff)) return showError($("#settlementError"), "Selecione o colaborador e a data do acerto.");
    let items;
    try { items = settlementItems(employeeId, cutoff); } catch(error) { return showError($("#settlementError"), error.message); }
    if (!items.entries.length) return showError($("#settlementError"), "Não há jornadas pendentes até esta data. Confira os lançamentos antes de fechar.");
    dom.filterPaySchedule.value = "all";
    renderMainEmployeeFilter(employeeId);
    activePeriod = "settlement";
    dom.filterStart.value = ""; dom.filterEnd.value = cutoff; dom.filterStatus.value = "pending";
    updateActiveChips(); renderDashboard();
    $("#settlementDialog").close();
    openPaymentConfirmation(items.entries, employeeId);
    activeSettlement = { employeeId, cutoff, snapshot: JSON.stringify(items) };
    activeBulkPaymentAdvanceIds = items.advances.map(a => a.id);
    dom.bulkPaymentDate.value = cutoff;
    dom.bulkPaymentSummary.textContent = `Acerto por dispensa até ${dateBR(cutoff)} • ${items.entries.length} jornada(s) pendente(s) • bruto ${currency.format(items.gross)} • vales ${currency.format(items.discounts)} • líquido ${currency.format(items.net)}. Confira os lançamentos antes de confirmar o pagamento.`;
  }

  function openPaymentConfirmation(entries, employeeId) {
    activeSettlement = null;
    if (!entries.length) return toast("Não há jornadas não pagas neste período.");
    const employee = getEmployee(employeeId);
    const grossTotal = entries.reduce((sum, entry) => {
      const calculation = calculateEntry(entry);
      return sum + (calculation.valid ? calculation.finalValue : 0);
    }, 0);
    const selectedIds = new Set(entries.map((entry) => entry.id));
    const hasRemainingPending = visibleEmployeeEntries(employeeId)
      .some((entry) => entry.status !== "paid" && !selectedIds.has(entry.id));
    const advancesToPay = hasRemainingPending ? [] : getAdvancesInCurrentPeriod(employeeId)
      .filter((advance) => advance.status !== "paid");
    const advancesToDiscount = advancesToPay.reduce((sum, advance) => sum + Number(advance.value || 0), 0);
    const netTotal = L.roundMoney(grossTotal - advancesToDiscount);
    activeBulkPaymentEntryIds = entries.map((entry) => entry.id);
    activeBulkPaymentAdvanceIds = advancesToPay.map((advance) => advance.id);
    dom.bulkPaymentEmployeeName.textContent = employee?.name || entries[0]?.employeeNameSnapshot || "Colaborador";
    dom.bulkPaymentSummary.textContent = `${entries.length} ${entries.length === 1 ? "jornada não paga" : "jornadas não pagas"} • bruto ${currency.format(grossTotal)} • ${advancesToPay.length} vale(s) não pago(s): ${currency.format(advancesToDiscount)} • total líquido a pagar ${currency.format(netTotal)}`;
    dom.bulkPaymentDate.value = todayISO();
    hideError(dom.bulkPaymentError);
    dom.bulkPaymentDialog.showModal();
    setTimeout(() => dom.bulkPaymentDate.focus(), 50);
  }

  function handleGroupPaymentAction(button) {
    const employeeId = button.dataset.employeeId;
    const entries = visibleEmployeeEntries(employeeId);
    if (button.dataset.groupAction === "pay") {
      const pendingEntries = entries.filter((entry) => entry.status !== "paid");
      if (!pendingEntries.length) return toast("Todas as jornadas deste período já estão pagas.");
      openPaymentConfirmation(pendingEntries, employeeId);
      return;
    }
    if (button.dataset.groupAction === "unpay") {
      const paidEntries = entries.filter((entry) => entry.status === "paid");
      const paidAdvances = getAdvancesInCurrentPeriod(employeeId).filter((advance) => advance.status === "paid");
      if (!paidEntries.length && !paidAdvances.length) return toast("Não há jornadas ou vales pagos neste período.");
      const name = getEmployee(employeeId)?.name || paidEntries[0]?.employeeNameSnapshot || "este colaborador";
      if (!confirm(`Marcar ${paidEntries.length} jornada(s) e ${paidAdvances.length} vale(s) de ${name} como não pagos neste período?`)) return;
      paidEntries.forEach((entry) => {
        entry.status = "pending";
        entry.paidDate = "";
        entry.updatedAt = new Date().toISOString();
      });
      paidAdvances.forEach((advance) => {
        advance.status = "pending";
        advance.paidDate = "";
        advance.updatedAt = new Date().toISOString();
      });
      saveState();
      renderDashboard();
      toast("Jornadas marcadas como não pagas.");
    }
  }

  function confirmBulkPayment(event) {
    event.preventDefault();
    hideError(dom.bulkPaymentError);
    if (!dom.bulkPaymentDate.value) return showError(dom.bulkPaymentError, "Informe a data do pagamento.");
    if (activeSettlement) {
      let items;
      try { items = settlementItems(activeSettlement.employeeId, activeSettlement.cutoff); } catch(error) { return showError(dom.bulkPaymentError, error.message); }
      if (JSON.stringify(items) !== activeSettlement.snapshot) return showError(dom.bulkPaymentError, "Os lançamentos mudaram. Feche e prepare o acerto novamente para conferir os valores.");
      if (dom.bulkPaymentDate.value < activeSettlement.cutoff) return showError(dom.bulkPaymentError, "A data do pagamento não pode ser anterior à data de corte do acerto.");
    }
    const entries = state.entries.filter((entry) => activeBulkPaymentEntryIds.includes(entry.id) && !L.isAbsence(entry));
    if (!entries.length) return showError(dom.bulkPaymentError, "As jornadas não foram encontradas. Feche e tente novamente.");
    entries.forEach((entry) => {
      entry.status = "paid";
      entry.paidDate = dom.bulkPaymentDate.value;
      entry.updatedAt = new Date().toISOString();
    });
    const advances = state.advances.filter((advance) => activeBulkPaymentAdvanceIds.includes(advance.id));
    advances.forEach((advance) => {
      advance.status = "paid";
      advance.paidDate = dom.bulkPaymentDate.value;
      advance.updatedAt = new Date().toISOString();
    });
    saveState();
    activeSettlement = null;
    activeBulkPaymentEntryIds = [];
    activeBulkPaymentAdvanceIds = [];
    dom.bulkPaymentDialog.close();
    renderDashboard();
    toast(`${entries.length} jornada(s) e ${advances.length} vale(s) finalizados em ${dateBR(dom.bulkPaymentDate.value)}.`);
  }

  function editEntry(entry) {
    dom.entryId.value = entry.id;
    dom.employeeSelect.value = entry.employeeId;
    updateRecordTypeAvailability(false);
    dom.workDate.value = entry.date;
    dom.recordType.value = L.isAbsence(entry) ? "absence" : entry.valueMode === "halfDaily" ? "halfDaily" : entry.valueMode === "fullDaily" ? "fullDaily" : "work";
    dom.startTime.value = entry.start || "";
    dom.breakStart.value = entry.breakStart || "";
    dom.breakEnd.value = entry.breakEnd || "";
    dom.endTime.value = entry.end || "";
    dom.valueMode.value = entry.valueMode || "worked";
    dom.manualValue.value = entry.manualValue ?? "";
    dom.manualReason.value = entry.manualReason || "";
    dom.notes.value = entry.notes || "";
    dom.paymentStatus.value = entry.status;
    dom.paymentDate.value = entry.paidDate || todayISO();
    updateRecordTypeFields();
    dom.adjustmentBox.open = entry.manualValue !== null && entry.manualValue !== undefined;
    dom.formMode.textContent = L.isAbsence(entry) ? "EDITANDO FALTA" : entry.valueMode === "halfDaily" ? "EDITANDO MEIA DIÁRIA" : entry.valueMode === "fullDaily" ? "EDITANDO DIÁRIA" : "EDITANDO JORNADA";
    dom.saveEntryBtn.textContent = "Salvar alterações";
    dom.cancelEditBtn.hidden = false;
    updatePreview();
    window.scrollTo({ top: 80, behavior: "smooth" });
  }

  function renderAll() {
    renderEmployeeSelects();
    renderEmployees();
    renderDashboard();
    updateBackupMeta();
  }

  function renderEmployeeSelects() {
    const currentEntry = dom.employeeSelect.value;
    const currentFilter = dom.filterEmployee.value;
    const currentAdvance = dom.advanceEmployee.value;
    const currentAdvanceFilter = dom.advanceFilterEmployee.value;
    const options = [...state.employees].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    dom.employeeSelect.innerHTML = options.length
      ? '<option value="">Selecione</option>' + options.map((employee) => `<option value="${employee.id}">${escapeHTML(employee.name)} — ${escapeHTML(employeeCompanyName(employee))} — ${escapeHTML(paymentBaseLabel(currentPaymentConfig(employee, dom.workDate.value || todayISO())))}</option>`).join("")
      : '<option value="">Cadastre um colaborador</option>';
    renderMainEmployeeFilter(currentFilter);
    dom.advanceEmployee.innerHTML = '<option value="">Selecione</option>' + options.map((employee) => `<option value="${employee.id}">${escapeHTML(employee.name)} — ${escapeHTML(employeeCompanyName(employee))}</option>`).join("");
    if (options.some((employee) => employee.id === currentEntry)) dom.employeeSelect.value = currentEntry;
    if (options.some((employee) => employee.id === currentAdvance)) dom.advanceEmployee.value = currentAdvance;
    dom.advanceFilterEmployee.value = options.some((employee) => employee.id === currentAdvanceFilter) ? currentAdvanceFilter : "all";
    dom.advanceFilterEmployees.innerHTML = `<label class="advance-employee-option"><input type="radio" name="advanceEmployeeView" value="all"><span class="advance-radio-mark" aria-hidden="true"></span><span>Todos os colaboradores</span></label>${options.map((employee) => `<label class="advance-employee-option"><input type="radio" name="advanceEmployeeView" value="${escapeHTML(employee.id)}"><span class="advance-radio-mark" aria-hidden="true"></span><span>${escapeHTML(employee.name)} — ${escapeHTML(employeeCompanyName(employee))}</span></label>`).join("")}`;
    updateAdvanceEmployeeFilterButtons();
  }

  function employeeMatchesPayGroup(employeeId) {
    const employee = getEmployee(employeeId);
    return L.matchesPaymentSchedule(employee?.paySchedule || "period", dom.filterPaySchedule.value || "hours");
  }

  function renderMainEmployeeFilter(preferredEmployeeId = dom.filterEmployee.value) {
    const options = [...state.employees]
      .filter((employee) => employeeMatchesPayGroup(employee.id))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    dom.filterEmployee.innerHTML = '<option value="all">Todos deste grupo</option>'
      + options.map((employee) => `<option value="${employee.id}">${escapeHTML(employee.name)} — ${escapeHTML(employeeCompanyName(employee))}</option>`).join("");
    dom.filterEmployee.value = options.some((employee) => employee.id === preferredEmployeeId) ? preferredEmployeeId : "all";
  }

  function renderEmployees() {
    const employees = [...state.employees].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    dom.employeesList.innerHTML = employees.length ? employees.map((employee) => {
      const employeeEntries = state.entries.filter((entry) => entry.employeeId === employee.id);
      const absenceCount = employeeEntries.filter(L.isAbsence).length;
      const journeyCount = employeeEntries.length - absenceCount;
      const config = currentPaymentConfig(employee, todayISO());
      const summary = config.paymentType === "monthly"
        ? `Mensalista • ${currency.format(config.monthlySalary)} • ${config.monthlyHours}h/mês`
        : `${currency.format(config.dailyRate)} vigente • ${employee.rateHistory.length} diária(s) no histórico`;
      const schedule = paymentScheduleLabel(employee, employeeEntries);
      const profile = normalizeEmployeeProfile(employee);
      const profileComplete = isEmployeeProfileComplete(employee);
      const contactSummary = [profile.phone, profile.address.city && profile.address.state ? `${profile.address.city}/${profile.address.state}` : profile.address.city].filter(Boolean).join(" • ");
      const professionalSummary = [employeeCompanyName(employee), profile.employment.jobTitle, profile.employment.status === "inactive" ? "Inativo" : "Ativo"].filter(Boolean).join(" • ");
      return `<div class="employee-item">
        <div class="employee-info"><strong>${escapeHTML(employee.name)}</strong><small>${summary} • ${journeyCount} jornada(s) • ${absenceCount} falta(s)</small><small>${escapeHTML(professionalSummary)}</small>${contactSummary ? `<small>${escapeHTML(contactSummary)}</small>` : ""}<small class="employee-pay-schedule">${escapeHTML(schedule)}</small><span class="employee-profile-status${profileComplete ? " complete" : ""}">${profileComplete ? "Ficha preenchida" : "Completar cadastro"}</span></div>
        <div class="employee-actions">
          <button class="mini-btn" data-employee-action="profile" data-id="${employee.id}" type="button">Ficha</button>
          ${config.paymentType === "daily" ? `<button class="mini-btn rate" data-employee-action="rates" data-id="${employee.id}" type="button">Diárias</button>` : ""}
          <button class="mini-btn" data-employee-action="edit" data-id="${employee.id}" type="button">Editar</button>
          <button class="mini-btn delete" data-employee-action="delete" data-id="${employee.id}" type="button">Excluir</button>
        </div>
      </div>`;
    }).join("") : '<div class="empty-mini">Nenhum colaborador cadastrado ainda.</div>';
  }

  function getFilteredEntries(employeeFilter = dom.filterEmployee.value, forReport = false) {
    return state.entries.filter((entry) => {
      if (!employeeMatchesPayGroup(entry.employeeId)) return false;
      if (employeeFilter !== "all" && entry.employeeId !== employeeFilter) return false;
      if (dom.filterStatus.value === "absence" && !L.isAbsence(entry)) return false;
      if (["paid", "pending"].includes(dom.filterStatus.value) && !(forReport && L.isAbsence(entry)) && (L.isAbsence(entry) || entry.status !== dom.filterStatus.value)) return false;
      const periodStart = dom.filterStart.value;
      const isNovemberSettlement = periodStart === "2026-11-07" && dom.filterEnd.value === "2026-11-19";
      const isDecemberSettlement = periodStart === "2026-11-20" && dom.filterEnd.value === "2026-12-07";
      const isDecemberSecondSettlement = periodStart === "2026-12-08";
      const previousPaidDay = isDecemberSecondSettlement ? "2026-12-07" : isDecemberSettlement ? "2026-11-19" : isNovemberSettlement ? "2026-11-06"
        : /^\d{4}-\d{2}-21$/.test(periodStart) ? periodStart.slice(0, -2) + "20" : "";
      const isPendingPreviousBalance = (forReport || isNovemberSettlement || isDecemberSettlement || isDecemberSecondSettlement)
        && previousPaidDay !== ""
        && entry.date === previousPaidDay
        && entry.status === "pending"
        && !L.isAbsence(entry)
        && entry.valueMode === "balance8h"
        && (isDecemberSecondSettlement || getEmployee(entry.employeeId)?.paySchedule !== "monthlyFifthWeekday")
        && (calculateEntry(entry).balanceMinutes > 0 || (isDecemberSettlement && calculateEntry(entry).balanceMinutes < 0));
      const isCarryover = isPendingPreviousBalance || L.isBalanceCarryover(entry, periodStart, activePeriod);
      const belongsToFollowingPeriod = entry.carryToNextPeriod === true || (entry.valueMode === "balance8h" && /-21$/.test(String(entry.date || "")));
      if (activePeriod === "close20" && belongsToFollowingPeriod) return false;
      if (dom.filterStart.value && entry.date < dom.filterStart.value && !isCarryover) return false;
      if (dom.filterEnd.value && entry.date > dom.filterEnd.value) return false;
      return true;
    }).sort((a, b) => b.date.localeCompare(a.date) || (a.employeeNameSnapshot || "").localeCompare(b.employeeNameSnapshot || "", "pt-BR"));
  }

  function getAdvancesInCurrentPeriod(employeeFilter = dom.filterEmployee.value) {
    return state.advances.filter((advance) => {
      if (!employeeMatchesPayGroup(advance.employeeId)) return false;
      if (employeeFilter !== "all" && advance.employeeId !== employeeFilter) return false;
      if (dom.filterStart.value && advance.date < dom.filterStart.value) return false;
      if (dom.filterEnd.value && advance.date > dom.filterEnd.value) return false;
      return true;
    }).sort((a, b) => b.date.localeCompare(a.date));
  }

  function getFilteredAdvances(employeeFilter = dom.filterEmployee.value) {
    if (dom.filterStatus.value === "absence") return [];
    return getAdvancesInCurrentPeriod(employeeFilter)
      .filter((advance) => !["paid", "pending"].includes(dom.filterStatus.value) || advance.status === dom.filterStatus.value);
  }

  function renderDashboard() {
    const entries = getFilteredEntries();
    const advances = getFilteredAdvances();
    const absences = entries.filter(L.isAbsence);
    const workEntries = entries.filter((entry) => !L.isAbsence(entry));
    const computed = workEntries.map((entry) => ({ entry, calculation: calculateEntry(entry) })).filter((item) => item.calculation.valid);
    const totalMinutes = computed.reduce((sum, item) => sum + entryMinutesForPayment(item.entry, item.calculation), 0);
    const grossValue = computed.reduce((sum, item) => sum + item.calculation.finalValue, 0);
    const advancesValue = advances.reduce((sum, advance) => sum + Number(advance.value), 0);
    const netValue = grossValue - advancesValue;
    const paymentItems = computed.map(({ entry, calculation }) => ({
      employeeId: entry.employeeId,
      status: entry.status,
      paidDate: entry.paidDate,
      finalValue: calculation.finalValue
    }));
    const outstanding = L.summarizeOutstanding(paymentItems, advances);
    const paidSummary = L.summarizePaid(paymentItems, advances);
    const pendingGross = outstanding.pendingGross;
    const pending = outstanding.pendingNet;
    dom.statEmployees.textContent = new Set([...entries.map((entry) => entry.employeeId), ...advances.map((advance) => advance.employeeId)]).size;
    dom.statEntries.textContent = `${workEntries.length} jornada(s) • ${absences.length} falta(s) • ${advances.length} vale(s)`;
    dom.statHours.textContent = formatPaymentMinutes(totalMinutes);
    dom.statTotal.textContent = currency.format(netValue);
    dom.statAdvances.textContent = `Bruto: ${currency.format(grossValue)} • Vales: ${currency.format(advancesValue)}`;
    dom.statPaidNet.textContent = currency.format(paidSummary.paidNet);
    dom.statPaidDetails.textContent = paidSummary.latestPaidDate
      ? `${paidSummary.paymentDates.length > 1 ? "Último pagamento" : "Pago"} em ${dateBR(paidSummary.latestPaidDate)} • vales descontados: ${currency.format(paidSummary.paidAdvances)}`
      : "Nenhum pagamento registrado neste período";
    dom.statPending.textContent = currency.format(pending);
    dom.statPendingDetails.textContent = `Bruto pendente: ${currency.format(pendingGross)} • vales: ${currency.format(outstanding.pendingAdvances)}`;
    renderAbsenceAlert(absences);
    updatePeriodLabel();
    dom.emptyState.hidden = entries.length > 0 || advances.length > 0;
    dom.recordsList.hidden = entries.length === 0 && advances.length === 0;
    dom.recordsList.innerHTML = renderGroups(entries, advances);
  }

  function renderAbsenceAlert(absences) {
    dom.absenceAlert.hidden = absences.length === 0;
    if (!absences.length) {
      dom.absenceAlertText.textContent = "";
      return;
    }
    const grouped = new Map();
    absences.forEach((entry) => {
      const name = displayEmployeeName(entry.employeeId, entry);
      if (!grouped.has(name)) grouped.set(name, []);
      grouped.get(name).push(entry.date);
    });
    dom.absenceAlertText.textContent = [...grouped.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"))
      .map(([name, dates]) => `${name}: ${[...new Set(dates)].sort().map(dateBR).join(", ")}`)
      .join(" • ");
  }

  function renderGroups(entries, advances) {
    const grouped = new Map();
    entries.forEach((entry) => {
      if (!grouped.has(entry.employeeId)) grouped.set(entry.employeeId, { entries: [], advances: [] });
      grouped.get(entry.employeeId).entries.push(entry);
    });
    advances.forEach((advance) => {
      if (!grouped.has(advance.employeeId)) grouped.set(advance.employeeId, { entries: [], advances: [] });
      grouped.get(advance.employeeId).advances.push(advance);
    });
    return [...grouped.entries()].sort((a, b) => displayEmployeeName(a[0], a[1].entries[0] || a[1].advances[0]).localeCompare(displayEmployeeName(b[0], b[1].entries[0] || b[1].advances[0]), "pt-BR")).map(([employeeId, group]) => {
      const items = group.entries;
      const groupAdvances = group.advances;
      const name = displayEmployeeName(employeeId, items[0] || groupAdvances[0]);
      const employee = getEmployee(employeeId);
      const absenceItems = items.filter(L.isAbsence);
      const workRows = items.filter((entry) => !L.isAbsence(entry)).map((entry) => ({ entry, calc: calculateEntry(entry) })).filter((item) => item.calc.valid);
      const displayRows = items.map((entry) => ({ entry, calc: calculateEntry(entry) })).filter((item) => item.calc.valid);
      const minutes = workRows.reduce((sum, item) => sum + entryMinutesForPayment(item.entry, item.calc), 0);
      const gross = workRows.reduce((sum, item) => sum + item.calc.finalValue, 0);
      const advancesTotal = groupAdvances.reduce((sum, advance) => sum + Number(advance.value), 0);
      const net = gross - advancesTotal;
      const paymentSummary = L.summarizePayments(workRows.map(({ entry }) => entry));
      const schedule = paymentScheduleLabel(employee, items);
      const paymentActions = workRows.length ? `<div class="group-payment-actions">
        ${paymentSummary.pendingCount ? `<button class="mini-btn payment-action" data-group-action="pay" data-employee-id="${employeeId}" type="button">Finalizar pagamento</button>` : ""}
        ${paymentSummary.paidCount ? `<button class="mini-btn" data-group-action="unpay" data-employee-id="${employeeId}" type="button">Marcar não pago</button>` : ""}
      </div>` : "";
      return `<section class="employee-group">
        <header class="group-header">
          <div class="group-person"><div class="avatar">${escapeHTML(initials(name))}</div><div class="group-person-copy"><div class="group-person-title"><h3>${escapeHTML(name)}</h3>${workRows.length ? `<span class="group-payment-status ${paymentSummary.status}">${paymentStatusText(paymentSummary)}</span>` : ""}${absenceItems.length ? `<span class="group-absence-status">${absenceItems.length} ${absenceItems.length === 1 ? "falta" : "faltas"}</span>` : ""}</div><small>${workRows.length} jornada(s) • ${absenceItems.length} falta(s) • ${groupAdvances.length} vale(s)</small>${employee?.paySchedule === "monthlyFifthWeekday" ? `<small class="employee-pay-schedule">${escapeHTML(schedule)}</small>` : ""}${paymentActions}</div></div>
          <div class="group-totals"><div><span>Horas para pagamento</span><strong>${formatPaymentMinutes(minutes)}</strong></div><div><span>Bruto</span><strong>${currency.format(gross)}</strong></div><div><span>Vales</span><strong>− ${currency.format(advancesTotal)}</strong></div><div><span>Líquido</span><strong>${currency.format(net)}</strong></div></div>
        </header>
        ${displayRows.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Jornada</th><th>Intervalo</th><th>Horas</th><th>Base de cálculo</th><th>Valor</th><th>Status</th><th>Observação</th><th></th></tr></thead><tbody>${displayRows.map(({ entry, calc }) => renderEntryRow(entry, calc)).join("")}</tbody></table></div>` : ""}
        ${groupAdvances.length ? `<div class="group-advances"><strong>Vales do período</strong>${groupAdvances.map((advance) => `<span>${dateBR(advance.date)} • ${escapeHTML(advance.note || "Vale/adiantamento")} • <b>− ${currency.format(advance.value)}</b> • ${advance.status === "paid" ? `pago${advance.paidDate ? ` em ${dateBR(advance.paidDate)}` : ""}` : "não pago"}</span>`).join("")}</div>` : ""}
      </section>`;
    }).join("");
  }

  function renderEntryRow(entry, calc) {
    if (L.isAbsence(entry)) {
      return `<tr class="absence-row">
        <td><strong>${dateBR(entry.date)}</strong></td><td><strong>FALTA</strong></td><td>—</td><td>0h00</td><td>Não trabalhou</td><td class="money">${currency.format(0)}</td>
        <td><span class="badge absence">Falta registrada</span></td>
        <td class="notes-cell" title="${escapeHTML(entry.notes)}">${escapeHTML(entry.notes || "Sem justificativa informada")}</td>
        <td><div class="row-actions"><button class="mini-btn" data-action="edit" data-id="${entry.id}" type="button">Editar</button><button class="mini-btn delete" data-action="delete" data-id="${entry.id}" type="button">Excluir</button></div></td>
      </tr>`;
    }
    const isFullDaily = entry.valueMode === "fullDaily";
    const isHalfDaily = entry.valueMode === "halfDaily";
    const isDailyWithoutTimes = isFullDaily || isHalfDaily;
    const journey = isHalfDaily ? "Meia diária" : isFullDaily ? "Diária completa" : `${entry.start}–${entry.end}`;
    const interval = isDailyWithoutTimes ? "—" : entry.breakStart && entry.breakEnd ? `${entry.breakStart}–${entry.breakEnd}` : "Sem intervalo";
    const hours = isHalfDaily ? "½ diária (4h)" : isFullDaily ? "1 diária (8h)" : entry.valueMode === "balance8h" ? `<strong>Saldo ${L.formatSignedDuration(calc.balanceMinutes)}</strong>` : L.formatDuration(calc.workedMinutes);
    const manual = calc.manualValue !== null ? `<span class="manual-tag" title="${escapeHTML(entry.manualReason)}">Manual: ${escapeHTML(entry.manualReason || "ajuste")}</span>` : "";
    const balance = entry.valueMode === "balance8h" ? `<span class="manual-tag">Saldo de 8h: ${L.formatSignedDuration(calc.balanceMinutes)}</span>` : "";
    return `<tr>
      <td title="${escapeHTML(entry.createdBy?.name ? `Lançado por ${entry.createdBy.name}` : "")}"><strong>${dateBR(entry.date)}</strong></td><td>${journey}</td><td>${interval}</td><td>${hours}</td>
      <td>${escapeHTML(paymentBaseLabel(calc))}<span class="rate-per-hour">${currency.format(calc.hourlyRate)}/h</span></td><td class="money ${calc.finalValue < 0 ? "negative-text" : ""}">${currency.format(calc.finalValue)}${balance}${manual}</td>
      <td><button class="badge ${entry.status}" data-action="toggle" data-id="${entry.id}" type="button">${entry.status === "paid" ? "Pago" : "Não pago"}</button>${entry.status === "paid" ? `<span class="payment-date">${entry.paidDate ? dateBR(entry.paidDate) : "data não informada"}</span>` : ""}</td>
      <td class="notes-cell" title="${escapeHTML(entry.notes)}">${escapeHTML(entry.notes || "—")}</td>
      <td><div class="row-actions"><button class="mini-btn" data-action="edit" data-id="${entry.id}" type="button">Editar</button><button class="mini-btn delete" data-action="delete" data-id="${entry.id}" type="button">Excluir</button></div></td>
    </tr>`;
  }

  function displayEmployeeName(id, entry) { return getEmployee(id)?.name || entry?.employeeNameSnapshot || "Colaborador removido"; }

  function paymentGroupPeriod(type, date = new Date()) {
    const period = L.getClosePeriod(type, date);
    if (type === "close7" && dom.filterPaySchedule.value === "fifthWeekday" && period.end === "2026-12-07") {
      return { start: "2026-11-07", end: "2026-12-07" };
    }
    return period;
  }

  function syncPaymentGroupPeriod() {
    if (["close7", "close20", "month"].includes(activePeriod)) {
      const period = paymentGroupPeriod(activePeriod);
      dom.filterStart.value = period.start;
      dom.filterEnd.value = period.end;
    }
    updateQuickPeriodLabels();
  }

  function applyQuickPeriod(type) {
    activePeriod = type;
    const period = paymentGroupPeriod(type);
    dom.filterStart.value = period.start;
    dom.filterEnd.value = period.end;
    dom.filterEmployee.value = "all";
    dom.filterStatus.value = "all";
    updateActiveChips();
    renderDashboard();
  }

  function compactPeriodRange(period) {
    return `${dateBR(period.start).slice(0, 5)} a ${dateBR(period.end).slice(0, 5)}`;
  }

  function updateQuickPeriodLabels() {
    const now = new Date();
    dom.close7Range.textContent = compactPeriodRange(paymentGroupPeriod("close7", now));
    dom.close20Range.textContent = compactPeriodRange(paymentGroupPeriod("close20", now));
  }

  function updateActiveChips() { $$("[data-period]").forEach((button) => button.classList.toggle("active", button.dataset.period === activePeriod)); }
  function updateActivePaymentGroupButtons() { $$("[data-pay-group]").forEach((button) => button.classList.toggle("active", button.dataset.payGroup === dom.filterPaySchedule.value)); }
  function updatePeriodLabel() {
    const start = dom.filterStart.value;
    const end = dom.filterEnd.value;
    let label = start || end ? `${start ? dateBR(start) : "início"} a ${end ? dateBR(end) : "hoje"}` : "Todos os lançamentos";
    const payGroupLabel = dom.filterPaySchedule.value === "fifthWeekday"
      ? "Colaborador • 5º dia útil"
      : dom.filterPaySchedule.value === "all" ? "Todos os grupos" : "Recebem por horas trabalhadas";
    label += ` • ${payGroupLabel}`;
    if (dom.filterEmployee.value !== "all") label += ` • ${getEmployee(dom.filterEmployee.value)?.name || "Colaborador"}`;
    if (dom.filterStatus.value !== "all") label += ` • ${dom.filterStatus.value === "paid" ? "Pagos" : dom.filterStatus.value === "absence" ? "Faltas" : "Não pagos"}`;
    dom.periodLabel.textContent = label;
    updateActivePaymentGroupButtons();
    const helpText = activePeriod === "settlement"
      ? `Acerto por dispensa: jornadas e vales pendentes até ${dateBR(end)}. Valores já pagos ficam fora deste fechamento.`
      : activePeriod === "close7"
      ? dom.filterPaySchedule.value === "fifthWeekday" && start === "2026-11-07" && end === "2026-12-07"
        ? "5º dia útil: jornadas e vales de 07/11 a 07/12. Pagamento anterior realizado em 06/11."
        : start === "2026-11-20" && end === "2026-12-07"
        ? "Pagamento de 07/12: jornadas de 20/11 a 07/12 e saldo de horas positivo ou negativo ainda pendente de 19/11."
        : start === "2026-10-21"
        ? "Novo ciclo: começa em 21/10, após o pagamento de 20/10. O relatório inclui o saldo de horas pendente de 20/10."
        : "Novo ciclo: começa no dia 22, após o pagamento do dia 21."
      : activePeriod === "close20"
        ? start === "2026-11-07" && end === "2026-11-19"
          ? "Pagamento antecipado em 19/11: jornadas de 07/11 a 19/11 e saldo de horas excedentes ainda pendente de 06/11."
          : start === "2026-12-08"
            ? `Ciclo de trabalho de ${dateBR(start)} a ${dateBR(end)}, incluindo o saldo de horas extras pendente de 07/12.`
            : `Ciclo de trabalho de ${dateBR(start)} a ${dateBR(end)}.`
        : activePeriod === "custom"
          ? "Período escolhido manualmente nos filtros abaixo."
          : "";
    dom.periodHelp.textContent = helpText;
    dom.periodHelp.hidden = !helpText;
  }

  function openReport() {
    const entries = getFilteredEntries("all", true);
    const advances = getFilteredAdvances("all");
    const groups = groupForReport(entries, advances);
    const reportEmployees = new Map(state.employees.filter((employee) => employeeMatchesPayGroup(employee.id)).map((employee) => [employee.id, { name: employee.name, companyName: employeeCompanyName(employee) }]));
    groups.forEach((group) => {
      if (!reportEmployees.has(group.employeeId)) {
        const employee = getEmployee(group.employeeId);
        reportEmployees.set(group.employeeId, { name: group.name, companyName: employeeCompanyName(employee) });
      }
    });
    const employeeOptions = [...reportEmployees.entries()]
      .map(([employeeId, details]) => ({ employeeId, ...details }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    dom.reportEmployeeSelect.innerHTML = '<option value="">Selecione um colaborador</option>'
      + (employeeOptions.length > 1 ? '<option value="all">Todos — uma folha por colaborador</option>' : "")
      + employeeOptions.map((employee) => `<option value="${escapeHTML(employee.employeeId)}">${escapeHTML(employee.name)} — ${escapeHTML(employee.companyName)}</option>`).join("");
    const mainSelectedEmployee = dom.filterEmployee.value !== "all" ? dom.filterEmployee.value : "";
    dom.reportEmployeeSelect.value = employeeOptions.some((employee) => employee.employeeId === mainSelectedEmployee)
      ? mainSelectedEmployee
      : employeeOptions.length === 1 ? employeeOptions[0].employeeId : "";
    refreshReportPreview();
    dom.reportDialog.showModal();
  }

  function getReportData() {
    const selectedEmployee = dom.reportEmployeeSelect.value;
    if (!selectedEmployee) return { entries: [], advances: [] };
    const entries = getFilteredEntries("all", true);
    const advances = getFilteredAdvances("all");
    if (selectedEmployee === "all") return { entries, advances };
    return {
      entries: entries.filter((entry) => entry.employeeId === selectedEmployee),
      advances: advances.filter((advance) => advance.employeeId === selectedEmployee)
    };
  }

  function refreshReportPreview() {
    const selectedEmployee = dom.reportEmployeeSelect.value;
    const buttons = [$("#printReportBtn"), $("#copyWhatsappBtn"), $("#exportCsvBtn")];
    if (!selectedEmployee) {
      dom.reportSelectionSummary.textContent = "Selecione um nome para preparar o PDF individual.";
      dom.whatsappText.value = "Escolha um colaborador acima para preparar o relatório.";
      dom.printableReport.innerHTML = '<div class="report-select-prompt"><strong>Escolha um colaborador</strong><span>O controle individual aparecerá aqui e poderá ser salvo em uma folha PDF.</span></div>';
      $("#printReportBtn").textContent = "Salvar PDF do colaborador";
      buttons.forEach((button) => { button.disabled = true; });
      return;
    }

    const { entries, advances } = getReportData();
    const groups = groupForReport(entries, advances);
    const hasData = entries.length > 0 || advances.length > 0 || groups.some((group) => reportRows(group.entries, group.employeeId).length > 0);
    const selectedName = selectedEmployee === "all"
      ? `${groups.length} colaborador(es), cada um em sua própria folha`
      : groups[0]?.name || dom.reportEmployeeSelect.selectedOptions[0]?.textContent || "Colaborador";
    dom.reportSelectionSummary.textContent = `${selectedName} • ${entries.length} registro(s) • ${advances.length} vale(s)`;
    dom.whatsappText.value = buildWhatsappText(entries, advances);
    dom.printableReport.innerHTML = buildPrintableReport(entries, advances);
    $("#printReportBtn").textContent = selectedEmployee === "all" ? "Salvar PDF — um por folha" : "Salvar PDF deste colaborador";
    buttons.forEach((button) => { button.disabled = !hasData; });
  }

  function reportPeriodText() {
    if (!dom.filterStart.value && !dom.filterEnd.value) return "Todos os lançamentos";
    return `${dom.filterStart.value ? dateBR(dom.filterStart.value) : "Início"} a ${dom.filterEnd.value ? dateBR(dom.filterEnd.value) : "Hoje"}`;
  }

  function reportDateLabel(date) {
    const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" });
    return `${dateBR(date)} • ${weekday}`;
  }

  function reportRows(items, employeeId) {
    if (!$("#reportIncludeWeekends").checked || dom.filterStatus.value !== "all") return [...items].sort((a, b) => a.date.localeCompare(b.date));
    const recorded = state.entries.filter((entry) => entry.employeeId === employeeId);
    const dates = [...items.map((entry) => entry.date), ...state.advances.filter((advance) => advance.employeeId === employeeId).map((advance) => advance.date)].filter(Boolean).sort();
    const start = dom.filterStart.value || dates[0];
    const end = dom.filterEnd.value || dates.at(-1);
    return L.includeReportWeekends(items, start, end, recorded);
  }

  function groupForReport(entries, advances) {
    const grouped = new Map();
    entries.forEach((entry) => {
      if (!grouped.has(entry.employeeId)) grouped.set(entry.employeeId, { entries: [], advances: [] });
      grouped.get(entry.employeeId).entries.push(entry);
    });
    advances.forEach((advance) => {
      if (!grouped.has(advance.employeeId)) grouped.set(advance.employeeId, { entries: [], advances: [] });
      grouped.get(advance.employeeId).advances.push(advance);
    });
    const selected = dom.reportEmployeeSelect.value;
    if ($("#reportIncludeWeekends").checked && selected && selected !== "all" && dom.filterStart.value && dom.filterEnd.value && dom.filterStatus.value === "all" && !grouped.has(selected)) {
      grouped.set(selected, { entries: [], advances: [] });
    }
    return [...grouped.entries()].map(([employeeId, group]) => ({ employeeId, name: displayEmployeeName(employeeId, group.entries[0] || group.advances[0]), ...group }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }

  function buildWhatsappText(entries, advances) {
    if (!groupForReport(entries, advances).length) return `*NESPOLI BI — CONTROLES DE ACESSO E PAGAMENTOS*\nControles de acesso e pagamentos\nPeríodo: ${reportPeriodText()}\n\nNenhum lançamento encontrado.`;
    const outstandingItems = entries.filter((entry) => !L.isAbsence(entry)).map((entry) => {
      const calc = calculateEntry(entry);
      return { employeeId: entry.employeeId, status: entry.status, paidDate: entry.paidDate, finalValue: calc.valid ? calc.finalValue : 0 };
    });
    const outstanding = L.summarizeOutstanding(outstandingItems, advances);
    const paidSummary = L.summarizePaid(outstandingItems, advances);
    let grossTotal = 0, advancesTotal = 0;
    const sections = groupForReport(entries, advances).map(({ employeeId, name, entries: items, advances: employeeAdvances }) => {
      let subtotal = 0, minutes = 0;
      const absenceCount = items.filter(L.isAbsence).length;
      const lines = reportRows(items, employeeId).map((entry) => {
        if (entry.recordType === "reportDayOff") return `• ${reportDateLabel(entry.date)} | ${entry.notes} | Informativo — sem efeito no pagamento`;
        if (L.isAbsence(entry)) return `• ${reportDateLabel(entry.date)} | *FALTA* | ${entry.notes || "Sem justificativa informada"}`;
        const calc = calculateEntry(entry);
        subtotal += calc.finalValue; minutes += entryMinutesForPayment(entry, calc); grossTotal += calc.finalValue;
        const adjustment = calc.manualValue !== null ? ` • ajuste: ${entry.manualReason || "valor manual"}` : "";
        const balance = entry.valueMode === "balance8h" ? ` • saldo ${L.formatSignedDuration(calc.balanceMinutes)}` : "";
        const paymentLabel = entry.status === "paid"
          ? `Pago${entry.paidDate ? ` em ${dateBR(entry.paidDate)}` : ""}`
          : "Não pago";
        const hoursText = entry.valueMode === "halfDaily" ? "meia diária (4h)" : entry.valueMode === "fullDaily" ? "1 diária completa (8h)" : entry.valueMode === "balance8h" ? `somente saldo ${L.formatSignedDuration(calc.balanceMinutes)}` : L.formatDuration(calc.workedMinutes);
        const journeyText = entry.valueMode === "halfDaily" ? "MEIA DIÁRIA" : entry.valueMode === "fullDaily" ? "DIÁRIA COMPLETA" : `${entry.start}–${entry.end}`;
        return `• ${reportDateLabel(entry.date)} | ${journeyText} | ${hoursText} | ${paymentBaseLabel(calc)} | ${currency.format(calc.finalValue)} | ${paymentLabel}${balance}${adjustment}`;
      });
      const employeeAdvancesTotal = employeeAdvances.reduce((sum, advance) => sum + Number(advance.value), 0);
      advancesTotal += employeeAdvancesTotal;
      const advanceLines = employeeAdvances.sort((a, b) => a.date.localeCompare(b.date)).map((advance) => `• VALE ${dateBR(advance.date)} | − ${currency.format(advance.value)} | ${advance.note || "Vale/adiantamento"} | ${advance.status === "paid" ? `Pago/descontado${advance.paidDate ? ` em ${dateBR(advance.paidDate)}` : ""}` : "Não pago"}`);
      const employee = getEmployee(employeeId);
      const pixKey = normalizeEmployeeProfile(employee).bank.pixKey;
      const companyLine = `\nEmpresa: ${employeeCompanyName(employee)}`;
      const pixLine = `\nPIX: ${pixKey || "não cadastrado"}`;
      const scheduleLine = employee?.paySchedule === "monthlyFifthWeekday" ? `\n${paymentScheduleLabel(employee, items)}` : "";
      const employeePaidSummary = L.summarizePaid(items.filter((entry) => !L.isAbsence(entry)).map((entry) => {
        const calc = calculateEntry(entry);
        return { employeeId, status: entry.status, paidDate: entry.paidDate, finalValue: calc.valid ? calc.finalValue : 0 };
      }), employeeAdvances);
      const paidLine = employeePaidSummary.latestPaidDate
        ? `\n*Total pago líquido: ${currency.format(employeePaidSummary.paidNet)}* • ${employeePaidSummary.paymentDates.length > 1 ? "último pagamento" : "pago"} em ${dateBR(employeePaidSummary.latestPaidDate)}`
        : "\nTotal pago líquido: R$ 0,00 • ainda não pago";
      return `*${name}*${companyLine}${pixLine}${scheduleLine}\n${[...lines, ...advanceLines].join("\n")}\nHoras para pagamento: ${formatPaymentMinutes(minutes)}\nFaltas: ${absenceCount}\nBruto: ${currency.format(subtotal)}\nVales: − ${currency.format(employeeAdvancesTotal)}\n*Líquido: ${currency.format(subtotal - employeeAdvancesTotal)}*${paidLine}`;
    });
    const paidDateLine = paidSummary.latestPaidDate ? ` • ${paidSummary.paymentDates.length > 1 ? "último pagamento" : "pago"} em ${dateBR(paidSummary.latestPaidDate)}` : "";
    return `*NESPOLI BI — CONTROLES DE ACESSO E PAGAMENTOS*\n*Controles de acesso e pagamentos*\nPeríodo: ${reportPeriodText()}\n\n${sections.join("\n\n")}\n\nTotal bruto: ${currency.format(grossTotal)}\nVales: − ${currency.format(advancesTotal)}\n*TOTAL LÍQUIDO: ${currency.format(grossTotal - advancesTotal)}*\n*TOTAL PAGO LÍQUIDO: ${currency.format(paidSummary.paidNet)}*${paidDateLine}\nSaldo não pago após vales: ${currency.format(outstanding.pendingNet)}\n\nMensagem preparada pelo sistema. Confira antes de enviar.`;
  }

  function buildPrintableReport(entries, advances) {
    const groups = groupForReport(entries, advances);
    if (!groups.length) {
      return '<div class="empty-state"><h3>Nenhum lançamento encontrado</h3><p>Altere os filtros para gerar os controles de acesso e pagamentos.</p></div>';
    }

    const generatedAt = new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

    return groups.map(({ employeeId, name, entries: items, advances: employeeAdvances }, groupIndex) => {
      let subtotal = 0, minutes = 0;
      let paidSubtotal = 0, pendingSubtotal = 0;
      const absenceCount = items.filter(L.isAbsence).length;
      const workItems = items.filter((entry) => !L.isAbsence(entry));
      const displayRows = reportRows(items, employeeId);
      const rows = displayRows.map((entry) => {
        if (entry.recordType === "reportDayOff") return `<tr><td>${reportDateLabel(entry.date)}</td><td colspan="4">${escapeHTML(entry.notes)}</td><td>—</td><td>Informativo</td></tr>`;
        if (L.isAbsence(entry)) {
          return `<tr class="absence-row"><td>${reportDateLabel(entry.date)}</td><td colspan="4"><strong>FALTA</strong><div class="report-absence-note">${escapeHTML(entry.notes || "Sem justificativa informada")}</div></td><td>${currency.format(0)}</td><td>Falta registrada</td></tr>`;
        }
        const calc = calculateEntry(entry);
        subtotal += calc.finalValue;
        minutes += entryMinutesForPayment(entry, calc);
        if (entry.status === "paid") paidSubtotal += calc.finalValue;
        else pendingSubtotal += calc.finalValue;
        const balance = entry.valueMode === "balance8h" ? `<div class="report-adjustment">Saldo de 8h: ${L.formatSignedDuration(calc.balanceMinutes)}</div>` : "";
        const adjustment = calc.manualValue !== null ? `<div class="report-adjustment">Ajuste: ${escapeHTML(entry.manualReason || "Valor manual")}</div>` : "";
        const paymentLabel = entry.status === "paid"
          ? `Pago${entry.paidDate ? `<div class="report-payment-date">em ${dateBR(entry.paidDate)}</div>` : ""}`
          : "Não pago";
        const isFullDaily = entry.valueMode === "fullDaily";
        const isHalfDaily = entry.valueMode === "halfDaily";
        const isDailyWithoutTimes = isFullDaily || isHalfDaily;
        const journeyText = isHalfDaily ? "Meia diária" : isFullDaily ? "Diária completa" : `${entry.start}–${entry.end}`;
        const interval = isDailyWithoutTimes ? "—" : entry.breakStart && entry.breakEnd ? `${entry.breakStart}–${entry.breakEnd}` : "Sem intervalo";
        const hoursText = isHalfDaily ? "½ diária (4h)" : isFullDaily ? "1 diária (8h)" : entry.valueMode === "balance8h" ? `<strong>Saldo ${L.formatSignedDuration(calc.balanceMinutes)}</strong>` : L.formatDuration(calc.workedMinutes);
        return `<tr><td>${reportDateLabel(entry.date)}</td><td>${journeyText}</td><td>${interval}</td><td>${hoursText}</td><td>${escapeHTML(paymentBaseLabel(calc))}<div class="report-adjustment">${currency.format(calc.hourlyRate)}/h</div></td><td>${currency.format(calc.finalValue)}${balance}${adjustment}</td><td>${paymentLabel}</td></tr>`;
      }).join("");
      const employeeAdvancesTotal = employeeAdvances.reduce((sum, advance) => sum + Number(advance.value), 0);
      const advanceRows = employeeAdvances.sort((a, b) => a.date.localeCompare(b.date)).map((advance) => `<tr><td>${dateBR(advance.date)}</td><td>${escapeHTML(advance.note || "Vale/adiantamento")}</td><td>− ${currency.format(advance.value)}</td><td>${advance.status === "paid" ? `Pago/descontado${advance.paidDate ? `<div class="report-payment-date">em ${dateBR(advance.paidDate)}</div>` : ""}` : "Não pago"}</td></tr>`).join("");
      const netTotal = subtotal - employeeAdvancesTotal;
      const paymentSummary = L.summarizePayments(workItems);
      const employeePaymentItems = workItems.map((entry) => {
        const calc = calculateEntry(entry);
        return { employeeId, status: entry.status, paidDate: entry.paidDate, finalValue: calc.valid ? calc.finalValue : 0 };
      });
      const paidNetSummary = L.summarizePaid(employeePaymentItems, employeeAdvances);
      const pendingNetSummary = L.summarizeOutstanding(employeePaymentItems, employeeAdvances);
      const paidStateLabel = paidNetSummary.paidGross === 0 && paidNetSummary.paidAdvances === 0 ? "NÃO PAGO" : pendingSubtotal > 0 || pendingNetSummary.pendingAdvances > 0 ? "PAGO PARCIAL" : "PAGO";
      const paidDateLabel = paidNetSummary.latestPaidDate
        ? `${paidNetSummary.paymentDates.length > 1 ? "Último pagamento" : "Pagamento"}: ${dateBR(paidNetSummary.latestPaidDate)}`
        : "Nenhum pagamento registrado";
      const employee = getEmployee(employeeId);
      const companyKey = employeeCompanyKey(employee);
      const companyName = employeeCompanyName(employee);
      const companyLogo = companyKey === "concrete"
        ? '<div class="payslip-logo"><img src="logo-nespoli-concreto.png" alt="Nespoli Concreto"></div>'
        : '<div class="payslip-logo"><img src="logo-nespoli-bi.svg" alt="Nespoli BI"></div>';
      const pixKey = normalizeEmployeeProfile(employee).bank.pixKey;
      const schedule = paymentScheduleLabel(employee, items);
      const statusLabel = workItems.length
        ? paymentStatusText(paymentSummary)
        : absenceCount ? `${absenceCount} ${absenceCount === 1 ? "falta registrada" : "faltas registradas"}` : "Somente vales";
      const lastClass = groupIndex === groups.length - 1 ? " is-last" : "";
      const reportRowCount = displayRows.length + employeeAdvances.length;
      const densityClass = reportRowCount > 22 ? " print-ultra-compact" : reportRowCount > 14 ? " print-compact" : "";

      return `<section class="payslip${lastClass}${densityClass}">
        <header class="payslip-header company-${companyKey}">
          <div class="payslip-company">${companyLogo}<div><strong>${escapeHTML(companyName)}</strong><span>Controle de acesso e pagamentos</span></div></div>
          <div class="payslip-heading"><span>Relatório individual</span><strong>ACESSO E PAGAMENTOS</strong></div>
        </header>
        <div class="payslip-meta">
          <div><span>Colaborador</span><strong>${escapeHTML(name)}</strong><small class="payslip-pix"><b>PIX:</b> ${escapeHTML(pixKey || "não cadastrado")}</small></div>
          <div><span>Período</span><strong>${reportPeriodText()}</strong></div>
          <div><span>Situação</span><strong>${statusLabel}</strong></div>
          <div><span>Emitido em</span><strong>${generatedAt}</strong></div>
        </div>
        <div class="payslip-block">
          <h3>Jornadas, faltas e dias sem expediente</h3>
          <div class="table-wrap"><table><thead><tr><th>Data</th><th>Jornada</th><th>Intervalo</th><th>Horas</th><th>Base de cálculo</th><th>Valor</th><th>Status</th></tr></thead><tbody>${rows || '<tr><td colspan="7">Sem jornadas no período.</td></tr>'}</tbody></table></div>
        </div>
        ${advanceRows ? `<div class="payslip-block payslip-advances"><h3>Vales / adiantamentos</h3><div class="table-wrap"><table><thead><tr><th>Data do vale</th><th>Descrição</th><th>Desconto</th><th>Situação</th></tr></thead><tbody>${advanceRows}</tbody></table></div></div>` : ""}
        <div class="payslip-totals">
          <div><span>Horas para pagamento</span><strong>${formatPaymentMinutes(minutes)}</strong></div>
          <div><span>Valor bruto</span><strong>${currency.format(subtotal)}</strong></div>
          <div><span>Vales</span><strong>− ${currency.format(employeeAdvancesTotal)}</strong></div>
          <div class="payslip-net"><span>Valor líquido</span><strong>${currency.format(netTotal)}</strong></div>
        </div>
        <div class="payslip-paid-box"><div><span>TOTAL PAGO LÍQUIDO</span><strong>${currency.format(paidNetSummary.paidNet)}</strong><small>Período: ${reportPeriodText()} • ${paidDateLabel} • vales descontados: ${currency.format(paidNetSummary.paidAdvances)}</small></div><b>${paidStateLabel}</b></div>
        <div class="payslip-payment-details"><span>Faltas registradas: <strong>${absenceCount}</strong></span><span>Jornadas pagas: <strong>${currency.format(paidSubtotal)}</strong></span><span>Saldo não pago após vales: <strong>${currency.format(pendingNetSummary.pendingNet)}</strong></span>${employee?.paySchedule === "monthlyFifthWeekday" ? `<span>Programação: <strong>${escapeHTML(schedule)}</strong></span>` : ""}</div>
        <div class="payslip-receipt">
          <p>Declaro que conferi as jornadas, as faltas, os vales e os valores acima referentes ao período informado.</p>
          <p class="payslip-date-line">Tangará da Serra, ______ de ____________________ de __________.</p>
          <div class="signature-line"><span></span><strong>${escapeHTML(name)}</strong><small>Assinatura do colaborador</small></div>
        </div>
      </section>`;
    }).join("");
  }

  async function copyWhatsapp() {
    try {
      await navigator.clipboard.writeText(dom.whatsappText.value);
      toast("Relatório copiado. Agora é só abrir o WhatsApp e colar.");
    } catch {
      dom.whatsappText.focus(); dom.whatsappText.select();
      document.execCommand("copy");
      toast("Relatório copiado. Agora é só abrir o WhatsApp e colar.");
    }
  }

  function exportCSV() {
    const { entries, advances } = getReportData();
    const lines = [["Tipo", "Colaborador", "Empresa", "Data", "Entrada", "Saída intervalo", "Retorno", "Saída final", "Horas líquidas", "Saldo em relação a 8h", "Forma de pagamento", "Base de cálculo", "Valor por hora", "Valor calculado", "Valor final", "Ajuste", "Motivo do ajuste", "Status", "Data do pagamento", "Observação"]];
    entries.forEach((entry) => {
      const employee = getEmployee(entry.employeeId);
      const companyName = employeeCompanyName(employee);
      if (L.isAbsence(entry)) {
        lines.push(["FALTA", displayEmployeeName(entry.employeeId, entry), companyName, dateBR(entry.date), "", "", "", "", "0h00", "", "", "", "", "0.00", "0.00", "", "", "Falta registrada", "", entry.notes || "Sem justificativa informada"]);
        return;
      }
      const calc = calculateEntry(entry);
      lines.push([entry.valueMode === "halfDaily" ? "MEIA DIÁRIA" : entry.valueMode === "fullDaily" ? "DIÁRIA COMPLETA" : entry.valueMode === "balance8h" ? "SALDO DE HORAS" : "JORNADA", displayEmployeeName(entry.employeeId, entry), companyName, dateBR(entry.date), entry.start, entry.breakStart || "", entry.breakEnd || "", entry.end, L.formatDuration(calc.workedMinutes), entry.valueMode === "balance8h" ? L.formatSignedDuration(calc.balanceMinutes) : "", calc.paymentType === "monthly" ? "Mensalista" : "Diária", calc.paymentType === "monthly" ? calc.monthlySalary.toFixed(2) : calc.dailyRate.toFixed(2), calc.hourlyRate.toFixed(2), calc.calculatedValue.toFixed(2), calc.finalValue.toFixed(2), calc.adjustment.toFixed(2), entry.manualReason || "", entry.status === "paid" ? "Pago" : "Não pago", entry.paidDate ? dateBR(entry.paidDate) : "", entry.notes || ""]);
    });
    groupForReport(entries, advances).forEach((group) => {
      reportRows(group.entries, group.employeeId).filter((entry) => entry.recordType === "reportDayOff").forEach((entry) => {
        lines.push(["SEM EXPEDIENTE", group.name, employeeCompanyName(getEmployee(group.employeeId)), reportDateLabel(entry.date), "", "", "", "", "", "", "", "", "", "", "", "", "", "Informativo", "", entry.notes]);
      });
    });
    advances.forEach((advance) => {
      const employee = getEmployee(advance.employeeId);
      lines.push(["VALE", displayEmployeeName(advance.employeeId, advance), employeeCompanyName(employee), dateBR(advance.date), "", "", "", "", "", "", "", "", "", "", (-Number(advance.value)).toFixed(2), "", "", advance.status === "paid" ? "Pago/descontado" : "Não pago", advance.paidDate ? dateBR(advance.paidDate) : "", advance.note || "Vale/adiantamento"]);
    });
    const csv = "\uFEFF" + lines.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    downloadBlob(csv, `relatorio-nespoli-bi-${todayISO()}.csv`, "text/csv;charset=utf-8");
    toast("Planilha CSV baixada.");
  }

    function backupPayload() {
    return { app: "Nespoli BI — Gestão de Ponto e Pagamentos", backupVersion: 15, exportedAt: new Date().toISOString(), data: state };
  }

  function exportBackup() {
    downloadBlob(JSON.stringify(backupPayload(), null, 2), `backup-nespoli-concreto-${todayISO()}.json`, "application/json");
    toast("Backup baixado com sucesso.");
  }

  async function copyBackupData() {
    const content = JSON.stringify(backupPayload());
    dom.backupText.value = content;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
        copied = true;
      }
    } catch (error) {
      console.warn("Cópia automática indisponível", error);
    }
    if (!copied) {
      dom.backupText.focus();
      dom.backupText.select();
      try { copied = document.execCommand("copy"); } catch { copied = false; }
    }
    toast(copied ? "Dados do backup copiados." : "Os dados estão prontos: selecione o texto e copie.");
  }

  function restoreParsedBackup(parsed) {
    const data = parsed?.data || parsed;
    if (!Array.isArray(data?.employees) || !Array.isArray(data?.entries)) throw new Error("Formato inválido");
    if (!confirm(`Restaurar este backup com ${data.employees.length} colaborador(es), ${data.entries.length} registro(s) de jornada/falta e ${(data.advances || []).length} vale(s)? Os dados serão incorporados aos atuais, preservando registros de outros notebooks e exclusões já confirmadas.`)) return false;
    const imported = normalizeState({ version: Number(data.version) || 0, employees: data.employees, entries: data.entries, advances: data.advances || [], updatedAt: new Date().toISOString() });
    state = normalizeState(L.mergeConcurrentState(state, imported, state));
    saveState();
    resetEntryForm();
    renderAll();
    dom.backupDialog.close();
    toast("Backup restaurado com sucesso.");
    return true;
  }

  async function importBackup(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      restoreParsedBackup(JSON.parse(await file.text()));
    } catch {
      toast("Não foi possível restaurar: arquivo de backup inválido.");
    }
  }

  function restoreBackupText() {
    const content = dom.backupText.value.trim();
    if (!content) return toast("Cole os dados do backup no campo acima.");
    try {
      restoreParsedBackup(JSON.parse(content));
    } catch {
      toast("Não foi possível restaurar: texto de backup inválido.");
    }
  }

  function restoreBundledBackup() {
    if (!window.NESPOLI_INITIAL_STATE) return toast("Este arquivo não possui um backup incluído.");
    try {
      restoreParsedBackup({ data: JSON.parse(JSON.stringify(window.NESPOLI_INITIAL_STATE)) });
    } catch {
      toast("Não foi possível carregar o backup incluído.");
    }
  }

  function updateBackupMeta() {
    const last = state.updatedAt ? new Date(state.updatedAt).toLocaleString("pt-BR") : "—";
    const absenceCount = state.entries.filter(L.isAbsence).length;
    const journeyCount = state.entries.length - absenceCount;
    dom.backupMeta.innerHTML = `<strong>Dados atuais</strong><br>${state.employees.length} colaborador(es) • ${journeyCount} jornada(s) • ${absenceCount} falta(s) • ${state.advances.length} vale(s)<br>Última alteração: ${last}<br>Cópia automática: neste aparelho e na nuvem privada.`;
  }

  function downloadBlob(content, filename, type) {
    const link = document.createElement("a");
    let url = "";
    try {
      url = URL.createObjectURL(new Blob([content], { type }));
      link.href = url;
    } catch {
      link.href = `data:${type},${encodeURIComponent(content)}`;
    }
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    if (url) setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function showError(element, message) { element.textContent = message; element.hidden = false; }
  function hideError(element) { element.hidden = true; element.textContent = ""; }
  function toast(message) {
    clearTimeout(toastTimer);
    dom.toast.textContent = message;
    dom.toast.classList.add("show");
    toastTimer = setTimeout(() => dom.toast.classList.remove("show"), 3000);
  }
})();

