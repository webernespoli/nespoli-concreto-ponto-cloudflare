(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.NespoliLogic = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

  function parseMoneyInput(value) {
    const raw = String(value ?? "").trim().replace(/\s/g, "").replace(/^R\$/i, "");
    if (!raw) return NaN;
    const normalized = raw.includes(",")
      ? raw.replace(/\./g, "").replace(",", ".")
      : raw;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : NaN;
  }

  function timeToMinutes(value) {
    if (!value || !/^\d{2}:\d{2}$/.test(value)) return null;
    const [hours, minutes] = value.split(":").map(Number);
    if (hours > 23 || minutes > 59) return null;
    return hours * 60 + minutes;
  }

  function calculateJourney({
    start,
    breakStart,
    breakEnd,
    end,
    dailyRate,
    monthlySalary,
    monthlyHours = 220,
    paymentType = "daily",
    manualValue,
    valueMode = "worked"
  }) {
    const startMinutes = timeToMinutes(start);
    const endRaw = timeToMinutes(end);
    const rate = Number(dailyRate);
    const salary = Number(monthlySalary);
    const hoursPerMonth = Number(monthlyHours);
    const isMonthly = paymentType === "monthly";
    if (startMinutes === null || endRaw === null) {
      return { valid: false, error: "Informe a entrada e a saída final." };
    }
    if (!isMonthly && (!Number.isFinite(rate) || rate <= 0)) {
      return { valid: false, error: "A diária do colaborador precisa ser maior que zero." };
    }
    if (isMonthly && (!Number.isFinite(salary) || salary <= 0)) {
      return { valid: false, error: "O salário mensal precisa ser maior que zero." };
    }
    if (isMonthly && (!Number.isFinite(hoursPerMonth) || hoursPerMonth <= 0)) {
      return { valid: false, error: "Informe uma quantidade válida de horas mensais." };
    }

    let endMinutes = endRaw;
    if (endMinutes <= startMinutes) endMinutes += 1440;
    const elapsedMinutes = endMinutes - startMinutes;
    if (elapsedMinutes > 1440) {
      return { valid: false, error: "A jornada não pode ultrapassar 24 horas." };
    }

    const hasBreakStart = Boolean(breakStart);
    const hasBreakEnd = Boolean(breakEnd);
    if (hasBreakStart !== hasBreakEnd) {
      return { valid: false, error: "Informe a saída e o retorno do intervalo, ou deixe os dois vazios." };
    }

    let breakMinutes = 0;
    if (hasBreakStart && hasBreakEnd) {
      let breakStartMinutes = timeToMinutes(breakStart);
      let breakEndMinutes = timeToMinutes(breakEnd);
      if (breakStartMinutes === null || breakEndMinutes === null) {
        return { valid: false, error: "Confira os horários do intervalo." };
      }
      if (breakStartMinutes < startMinutes) breakStartMinutes += 1440;
      if (breakEndMinutes <= breakStartMinutes) breakEndMinutes += 1440;
      if (breakStartMinutes < startMinutes || breakEndMinutes > endMinutes) {
        return { valid: false, error: "O intervalo precisa estar dentro da jornada." };
      }
      breakMinutes = breakEndMinutes - breakStartMinutes;
    }

    const workedMinutes = elapsedMinutes - breakMinutes;
    if (workedMinutes <= 0) {
      return { valid: false, error: "O total de horas trabalhadas precisa ser maior que zero." };
    }

    const balanceMinutes = workedMinutes - 480;
    const minutesToPay = valueMode === "balance8h" ? balanceMinutes : workedMinutes;
    const hourlyRateRaw = isMonthly ? salary / hoursPerMonth : rate / 8;
    const calculatedValue = roundMoney((hourlyRateRaw / 60) * minutesToPay);
    const hasManualValue = manualValue !== "" && manualValue !== null && manualValue !== undefined;
    const parsedManual = hasManualValue ? Number(manualValue) : null;
    if (hasManualValue && !Number.isFinite(parsedManual)) {
      return { valid: false, error: "Informe um valor manual válido." };
    }
    const finalValue = hasManualValue ? roundMoney(parsedManual) : calculatedValue;

    return {
      valid: true,
      elapsedMinutes,
      breakMinutes,
      workedMinutes,
      balanceMinutes,
      valueMode,
      paymentType: isMonthly ? "monthly" : "daily",
      hourlyRate: roundMoney(hourlyRateRaw),
      calculatedValue,
      manualValue: hasManualValue ? finalValue : null,
      adjustment: hasManualValue ? roundMoney(finalValue - calculatedValue) : 0,
      finalValue
    };
  }

  function formatDuration(totalMinutes) {
    const safe = Math.max(0, Math.round(Number(totalMinutes) || 0));
    const hours = Math.floor(safe / 60);
    const minutes = safe % 60;
    return `${hours}h${String(minutes).padStart(2, "0")}`;
  }

  function formatSignedDuration(totalMinutes) {
    const value = Math.round(Number(totalMinutes) || 0);
    const sign = value > 0 ? "+" : value < 0 ? "−" : "";
    return `${sign}${formatDuration(Math.abs(value))}`;
  }

  function resolveRateHistory(rateHistory, date, fallback = 0) {
    const history = Array.isArray(rateHistory)
      ? [...rateHistory].filter((rate) => Number(rate.dailyRate) > 0).sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)))
      : [];
    const applicable = history.filter((rate) => String(rate.startDate) <= date).at(-1) || history[0];
    return Number(applicable?.dailyRate ?? fallback) || 0;
  }

  function summarizePayments(entries = []) {
    const safeEntries = Array.isArray(entries) ? entries : [];
    const paidEntries = safeEntries.filter((entry) => entry?.status === "paid");
    const paidDates = paidEntries.map((entry) => String(entry.paidDate || "")).filter(Boolean).sort();
    const paidCount = paidEntries.length;
    const pendingCount = safeEntries.length - paidCount;
    const status = safeEntries.length > 0 && pendingCount === 0
      ? "paid"
      : paidCount > 0 ? "partial" : "pending";
    return {
      status,
      paidCount,
      pendingCount,
      latestPaidDate: paidDates.at(-1) || ""
    };
  }

  function summarizeOutstanding(items = [], advances = []) {
    const safeItems = Array.isArray(items) ? items : [];
    const pendingItems = safeItems.filter((item) => item?.status !== "paid");
    const pendingAdvanceItems = (Array.isArray(advances) ? advances : []).filter((advance) => advance?.status !== "paid");
    const pendingEmployeeIds = new Set([
      ...pendingItems.map((item) => item?.employeeId).filter(Boolean),
      ...pendingAdvanceItems.map((advance) => advance?.employeeId).filter(Boolean)
    ]);
    const pendingGross = roundMoney(pendingItems.reduce((sum, item) => sum + Number(item?.finalValue || 0), 0));
    const pendingAdvances = roundMoney(pendingAdvanceItems.reduce((sum, advance) => sum + Number(advance?.value || 0), 0));
    return {
      pendingGross,
      pendingAdvances,
      pendingNet: roundMoney(pendingGross - pendingAdvances),
      pendingEmployeeCount: pendingEmployeeIds.size
    };
  }

  function summarizePaid(items = [], advances = []) {
    const safeItems = Array.isArray(items) ? items : [];
    const paidItems = safeItems.filter((item) => item?.status === "paid");
    const paidAdvanceItems = (Array.isArray(advances) ? advances : []).filter((advance) => advance?.status === "paid");
    const paidEmployeeIds = new Set([
      ...paidItems.map((item) => item?.employeeId).filter(Boolean),
      ...paidAdvanceItems.map((advance) => advance?.employeeId).filter(Boolean)
    ]);
    const paidGross = roundMoney(paidItems.reduce((sum, item) => sum + Number(item?.finalValue || 0), 0));
    const paidAdvances = roundMoney(paidAdvanceItems.reduce((sum, advance) => sum + Number(advance?.value || 0), 0));
    const paymentDates = [...new Set([
      ...paidItems.map((item) => String(item?.paidDate || "")),
      ...paidAdvanceItems.map((advance) => String(advance?.paidDate || ""))
    ].filter(Boolean))].sort();
    return {
      paidGross,
      paidAdvances,
      paidNet: roundMoney(paidGross - paidAdvances),
      paidEmployeeCount: paidEmployeeIds.size,
      latestPaidDate: paymentDates.at(-1) || "",
      paymentDates
    };
  }

  function isAbsence(entry) {
    return entry?.recordType === "absence";
  }

  function getClosePeriod(type, baseDate = new Date()) {
    const year = baseDate.getFullYear();
    const month = baseDate.getMonth();
    const day = baseDate.getDate();
    const toISO = (date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, "0");
      const d = String(date.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    };
    if (type === "close7") {
      const cycleStartDay = year === 2026 && month === 9 ? 21 : year === 2026 && month === 10 ? 20 : 22;
      const cycleStartsThisMonth = day >= cycleStartDay;
      const start = new Date(year, cycleStartsThisMonth ? month : month - 1, 22);
      if (toISO(start) === "2026-10-22") start.setDate(21);
      if (toISO(start) === "2026-11-22") start.setDate(20);
      const end = new Date(year, cycleStartsThisMonth ? month + 1 : month, 7);
      return { start: toISO(start), end: toISO(end) };
    }
    if (type === "close20") {
      const targetMonth = day < 8 ? month - 1 : month;
      const start = toISO(new Date(year, targetMonth, 8));
      if (start === "2026-11-08") return { start: "2026-11-07", end: "2026-11-19" };
      return { start, end: start === "2026-10-08" ? "2026-10-20" : toISO(new Date(year, targetMonth, 21)) };
    }
    if (type === "month") {
      return { start: toISO(new Date(year, month, 1)), end: toISO(new Date(year, month + 1, 0)) };
    }
    return { start: "", end: "" };
  }

  function getCurrentCloseType(baseDate = new Date()) {
    const day = baseDate.getDate();
    const cycleStartDay = baseDate.getFullYear() === 2026 && baseDate.getMonth() === 9 ? 21
      : baseDate.getFullYear() === 2026 && baseDate.getMonth() === 10 ? 20 : 22;
    return day <= 7 || day >= cycleStartDay ? "close7" : "close20";
  }

  function isBalanceCarryover(entry, periodStart, periodType) {
    if (periodType !== "close7" || entry?.valueMode !== "balance8h") return false;
    const startMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(periodStart || ""));
    if (!startMatch || startMatch[3] !== "22" || !/^\d{4}-\d{2}-\d{2}$/.test(String(entry?.date || ""))) return false;
    const previousDay = new Date(Date.UTC(Number(startMatch[1]), Number(startMatch[2]) - 1, Number(startMatch[3])));
    previousDay.setUTCDate(previousDay.getUTCDate() - 1);
    const previousISO = `${previousDay.getUTCFullYear()}-${String(previousDay.getUTCMonth() + 1).padStart(2, "0")}-${String(previousDay.getUTCDate()).padStart(2, "0")}`;
    return entry.date === previousISO;
  }

  // Calendário do grupo: segunda a sexta, excluindo feriados nacionais fixos.
  // O vencimento é no mês seguinte ao mês trabalhado; não altera horas ou valores.
  function getFifthWeekdayPaymentDate(referenceDate) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(referenceDate || ""));
    if (!match) return "";
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month < 1 || month > 12) return "";

    const nationalHolidays = new Set([
      "01-01", "04-21", "05-01", "09-07", "10-12",
      "11-02", "11-15", "11-20", "12-25"
    ]);
    const date = new Date(Date.UTC(year, month, 1));
    let weekdays = 0;
    while (weekdays < 5) {
      const day = date.getUTCDay();
      const monthDay = `${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
      if (day >= 1 && day <= 5 && !nationalHolidays.has(monthDay)) weekdays += 1;
      if (weekdays < 5) date.setUTCDate(date.getUTCDate() + 1);
    }
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
  }

  function includeReportWeekends(entries = [], start, end, recordedEntries = entries) {
    const rows = [...entries];
    const parse = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? new Date(`${value}T00:00:00Z`) : null;
    const first = parse(start), last = parse(end);
    if (!first || !last || !Number.isFinite(+first) || !Number.isFinite(+last) || first > last) return rows;
    const occupied = new Set(recordedEntries.map((entry) => entry.date));
    for (const date = new Date(first); date <= last; date.setUTCDate(date.getUTCDate() + 1)) {
      const day = date.getUTCDay(), iso = date.toISOString().slice(0, 10);
      if ((day === 0 || day === 6) && !occupied.has(iso)) {
        rows.push({ date: iso, recordType: "reportDayOff", notes: day === 0 ? "Domingo — sem expediente" : "Sábado — sem expediente (sem lançamento)" });
      }
    }
    return rows.sort((a, b) => a.date.localeCompare(b.date));
  }

  function mergeConcurrentState(base, local, remote) {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const deletionKeys = { employees: "deletedEmployees", entries: "deletedEntries", advances: "deletedAdvances" };
    const merged = { ...remote, version: Math.max(local.version || 0, remote.version || 0), updatedAt: local.updatedAt };
    for (const collection of ["employees", "entries", "advances"]) {
      const deletionKey = deletionKeys[collection];
      const deleted = new Set([...(base?.[deletionKey] || []), ...(local[deletionKey] || []), ...(remote[deletionKey] || [])]);
      merged[deletionKey] = [...deleted];
      const baseRows = new Map((base?.[collection] || []).map((row) => [row.id, row]));
      const localRows = new Map((local[collection] || []).map((row) => [row.id, row]));
      const remoteRows = new Map((remote[collection] || []).map((row) => [row.id, row]));
      const result = [];
      for (const id of new Set([...baseRows.keys(), ...localRows.keys(), ...remoteRows.keys()])) {
        const previous = baseRows.get(id), ours = localRows.get(id), theirs = remoteRows.get(id);
        {
          // Missing rows from an outdated notebook are not deletion commands.
          if (deleted.has(id)) continue;
          const employeeId = (ours || theirs || previous)?.employeeId;
          if (collection !== "employees" && merged.deletedEmployees.includes(employeeId)) continue;
          if (!ours || !theirs) {
            const retained = ours || theirs || previous;
            if (retained) result.push(retained);
            continue;
          }
        }
        if (!previous) {
          // On the first connection, recover unsent records from either device.
          const latest = !ours ? theirs : !theirs ? ours
            : String(ours.updatedAt || "") > String(theirs.updatedAt || "") ? ours : theirs;
          if (latest) result.push(latest);
          continue;
        }
        if (same(ours, previous)) {
          if (theirs) result.push(theirs);
          continue;
        }
        if (!ours) {
          // Keep a concurrently edited record when the other device deleted it.
          if (theirs && !same(theirs, previous)) result.push(theirs);
          continue;
        }
        if (!theirs) {
          result.push(ours);
          continue;
        }
        const row = { ...theirs };
        for (const key of new Set([...Object.keys(previous), ...Object.keys(ours)])) {
          if (!same(ours[key], previous[key])) {
            if (Object.hasOwn(ours, key)) row[key] = ours[key];
            else delete row[key];
          }
        }
        result.push(row);
      }
      merged[collection] = result;
    }
    return merged;
  }

  function matchesPaymentSchedule(paySchedule, group = "hours") {
    if (group === "all") return true;
    const isFifthWeekday = paySchedule === "monthlyFifthWeekday";
    return group === "fifthWeekday" ? isFifthWeekday : !isFifthWeekday;
  }

  return { mergeConcurrentState, includeReportWeekends, calculateJourney, formatDuration, formatSignedDuration, resolveRateHistory, summarizePayments, summarizeOutstanding, summarizePaid, isAbsence, getClosePeriod, getCurrentCloseType, isBalanceCarryover, getFifthWeekdayPaymentDate, matchesPaymentSchedule, parseMoneyInput, roundMoney, timeToMinutes };
});

