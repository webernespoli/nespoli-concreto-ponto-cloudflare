const assert = require("node:assert/strict");
const { calculateJourney, formatDuration, formatSignedDuration, resolveRateHistory, summarizePayments, summarizeOutstanding, summarizePaid, isAbsence, getClosePeriod, getCurrentCloseType, isBalanceCarryover, getFifthWeekdayPaymentDate, matchesPaymentSchedule, parseMoneyInput } = require("./logic.js");

assert.equal(parseMoneyInput("18,00"), 18);
assert.equal(parseMoneyInput("49.99"), 49.99);
assert.equal(parseMoneyInput("1.234,56"), 1234.56);
assert.equal(Number.isNaN(parseMoneyInput("")), true);

const standard = calculateJourney({ start: "06:00", breakStart: "11:00", breakEnd: "12:00", end: "15:00", dailyRate: 180, manualValue: null });
assert.equal(standard.valid, true);
assert.equal(standard.workedMinutes, 480);
assert.equal(standard.finalValue, 180);

const overtime = calculateJourney({ start: "06:00", breakStart: "11:00", breakEnd: "12:00", end: "17:00", dailyRate: 180, manualValue: null });
assert.equal(overtime.workedMinutes, 600);
assert.equal(overtime.finalValue, 225);

const manual = calculateJourney({ start: "06:00", breakStart: "11:00", breakEnd: "12:00", end: "15:00", dailyRate: 180, manualValue: 28.13 });
assert.equal(manual.calculatedValue, 180);
assert.equal(manual.finalValue, 28.13);
assert.equal(manual.adjustment, -151.87);

const noBreak = calculateJourney({ start: "08:00", breakStart: "", breakEnd: "", end: "12:30", dailyRate: 100, manualValue: null });
assert.equal(noBreak.workedMinutes, 270);
assert.equal(noBreak.finalValue, 56.25);

const overnight = calculateJourney({ start: "20:00", breakStart: "00:00", breakEnd: "01:00", end: "05:00", dailyRate: 160, manualValue: null });
assert.equal(overnight.workedMinutes, 480);
assert.equal(overnight.finalValue, 160);

const invalidBreak = calculateJourney({ start: "08:00", breakStart: "12:00", breakEnd: "", end: "17:00", dailyRate: 100, manualValue: null });
assert.equal(invalidBreak.valid, false);

const owedHours = calculateJourney({ start: "06:00", breakStart: "", breakEnd: "", end: "12:46", dailyRate: 120, manualValue: null, valueMode: "balance8h" });
assert.equal(owedHours.workedMinutes, 406);
assert.equal(owedHours.balanceMinutes, -74);
assert.equal(owedHours.finalValue, -18.5);

const paidDailyOvertime = calculateJourney({ start: "07:00", breakStart: "11:00", breakEnd: "13:00", end: "17:20", dailyRate: 150, manualValue: null, valueMode: "balance8h" });
assert.equal(paidDailyOvertime.workedMinutes, 500);
assert.equal(paidDailyOvertime.balanceMinutes, 20);
assert.equal(paidDailyOvertime.finalValue, 6.25);
assert.equal(formatSignedDuration(owedHours.balanceMinutes), "−1h14");

const negativeManual = calculateJourney({ start: "06:00", breakStart: "", breakEnd: "", end: "12:46", dailyRate: 120, manualValue: -20, valueMode: "balance8h" });
assert.equal(negativeManual.valid, true);
assert.equal(negativeManual.finalValue, -20);

const monthly = calculateJourney({
  start: "08:00", breakStart: "12:00", breakEnd: "13:00", end: "17:00",
  paymentType: "monthly", monthlySalary: 2200, monthlyHours: 220, manualValue: null
});
assert.equal(monthly.valid, true);
assert.equal(monthly.workedMinutes, 480);
assert.equal(monthly.hourlyRate, 10);
assert.equal(monthly.finalValue, 80);

const monthlyBalance = calculateJourney({
  start: "06:00", breakStart: "", breakEnd: "", end: "12:46",
  paymentType: "monthly", monthlySalary: 2200, monthlyHours: 220, manualValue: null, valueMode: "balance8h"
});
assert.equal(monthlyBalance.balanceMinutes, -74);
assert.equal(monthlyBalance.finalValue, -12.33);

const rateHistory = [
  { startDate: "0000-01-01", dailyRate: 120 },
  { startDate: "2026-09-13", dailyRate: 150 }
];
assert.equal(resolveRateHistory(rateHistory, "2026-09-12"), 120);
assert.equal(resolveRateHistory(rateHistory, "2026-09-13"), 150);
assert.equal(formatDuration(485), "8h05");
assert.deepEqual(getClosePeriod("close20", new Date(2026, 8, 14)), { start: "2026-09-08", end: "2026-09-21" });
assert.deepEqual(getClosePeriod("close7", new Date(2026, 9, 6)), { start: "2026-09-22", end: "2026-10-07" });
assert.deepEqual(getClosePeriod("close7", new Date(2026, 8, 22)), { start: "2026-09-22", end: "2026-10-07" });
assert.equal(getCurrentCloseType(new Date(2026, 9, 6)), "close7");
assert.equal(getCurrentCloseType(new Date(2026, 9, 7)), "close7");
assert.equal(getCurrentCloseType(new Date(2026, 9, 8)), "close20");
assert.equal(getCurrentCloseType(new Date(2026, 9, 21)), "close7");
assert.equal(getCurrentCloseType(new Date(2026, 9, 22)), "close7");
assert.equal(isBalanceCarryover({ date: "2026-09-21", valueMode: "balance8h" }, "2026-09-22", "close7"), true);
assert.equal(isBalanceCarryover({ date: "2026-09-21", valueMode: "worked" }, "2026-09-22", "close7"), false);
assert.equal(isBalanceCarryover({ date: "2026-09-21", valueMode: "balance8h" }, "2026-09-22", "close20"), false);
assert.equal(getFifthWeekdayPaymentDate("2026-09-21"), "2026-10-07");
assert.equal(getFifthWeekdayPaymentDate("2026-12-31"), "2027-01-08");
assert.equal(getFifthWeekdayPaymentDate("data-invalida"), "");
assert.equal(matchesPaymentSchedule("period", "hours"), true);
assert.equal(matchesPaymentSchedule("monthlyFifthWeekday", "hours"), false);
assert.equal(matchesPaymentSchedule("monthlyFifthWeekday", "fifthWeekday"), true);
assert.equal(matchesPaymentSchedule("period", "fifthWeekday"), false);
assert.equal(matchesPaymentSchedule("monthlyFifthWeekday", "all"), true);

assert.deepEqual(summarizePayments([
  { status: "pending" },
  { status: "pending" }
]), { status: "pending", paidCount: 0, pendingCount: 2, latestPaidDate: "" });
assert.deepEqual(summarizePayments([
  { status: "paid", paidDate: "2026-09-18" },
  { status: "pending" }
]), { status: "partial", paidCount: 1, pendingCount: 1, latestPaidDate: "2026-09-18" });
assert.deepEqual(summarizePayments([
  { status: "paid", paidDate: "2026-09-17" },
  { status: "paid", paidDate: "2026-09-19" }
]), { status: "paid", paidCount: 2, pendingCount: 0, latestPaidDate: "2026-09-19" });
assert.deepEqual(summarizeOutstanding([
  { employeeId: "alice", status: "pending", finalValue: 978.25 },
  { employeeId: "joao", status: "paid", finalValue: 480 }
], [
  { employeeId: "alice", status: "pending", value: 49.99 },
  { employeeId: "joao", status: "paid", paidDate: "2026-09-21", value: 609.58 }
]), {
  pendingGross: 978.25,
  pendingAdvances: 49.99,
  pendingNet: 928.26,
  pendingEmployeeCount: 1
});
assert.deepEqual(summarizeOutstanding([
  { employeeId: "alice", status: "paid", finalValue: 978.25 }
], [
  { employeeId: "alice", status: "paid", paidDate: "2026-09-21", value: 49.99 }
]), {
  pendingGross: 0,
  pendingAdvances: 0,
  pendingNet: 0,
  pendingEmployeeCount: 0
});
assert.deepEqual(summarizePaid([
  { employeeId: "alice", status: "pending", finalValue: 978.25 },
  { employeeId: "joao", status: "paid", paidDate: "2026-09-21", finalValue: 1000 }
], [
  { employeeId: "alice", status: "pending", value: 49.99 },
  { employeeId: "joao", status: "paid", paidDate: "2026-09-21", value: 609.58 }
]), {
  paidGross: 1000,
  paidAdvances: 609.58,
  paidNet: 390.42,
  paidEmployeeCount: 1,
  latestPaidDate: "2026-09-21",
  paymentDates: ["2026-09-21"]
});
assert.deepEqual(summarizePaid([
  { employeeId: "alice", status: "paid", paidDate: "2026-09-21", finalValue: 500 },
  { employeeId: "alice", status: "pending", finalValue: 478.25 }
], [
  { employeeId: "alice", status: "pending", value: 49.99 }
]), {
  paidGross: 500,
  paidAdvances: 0,
  paidNet: 500,
  paidEmployeeCount: 1,
  latestPaidDate: "2026-09-21",
  paymentDates: ["2026-09-21"]
});
assert.deepEqual(summarizeOutstanding([], [
  { employeeId: "joao", status: "pending", value: 30 }
]), {
  pendingGross: 0,
  pendingAdvances: 30,
  pendingNet: -30,
  pendingEmployeeCount: 1
});
assert.deepEqual(summarizePaid([], [
  { employeeId: "joao", status: "paid", paidDate: "2026-09-21", value: 30 }
]), {
  paidGross: 0,
  paidAdvances: 30,
  paidNet: -30,
  paidEmployeeCount: 1,
  latestPaidDate: "2026-09-21",
  paymentDates: ["2026-09-21"]
});
assert.equal(isAbsence({ recordType: "absence" }), true);
assert.equal(isAbsence({ recordType: "work" }), false);
assert.equal(isAbsence({}), false);

console.log("Todos os testes de cálculo passaram.");


// O feriado de Finados e o fim de semana não contam no grupo do 5º dia útil.
assert.equal(getFifthWeekdayPaymentDate("2026-10-01"), "2026-11-09");
assert.equal(getFifthWeekdayPaymentDate("2026-10-31"), "2026-11-09");
assert.equal(getFifthWeekdayPaymentDate("2026-04-30"), "2026-05-08");
assert.equal(matchesPaymentSchedule("period", "hours"), true);

// Finais de semana são apenas linhas do relatório e nunca substituem registros.
const { includeReportWeekends } = require("./logic.js");
const saturdayWork = {date:"2026-11-07", valueMode:"halfDaily", finalValue:60};
const sundayAbsence = {date:"2026-11-08", recordType:"absence", notes:"Motivo informado"};
const reportWeekends = includeReportWeekends([saturdayWork, sundayAbsence], "2026-11-01", "2026-11-09");
assert.equal(reportWeekends.length, 3);
assert.equal(reportWeekends.filter(x => x.recordType === "reportDayOff").length, 1);
assert.equal(reportWeekends.find(x => x.date === "2026-11-07"), saturdayWork);
assert.equal(reportWeekends.find(x => x.date === "2026-11-08"), sundayAbsence);
assert.equal(reportWeekends.reduce((sum,x) => sum + (x.finalValue || 0), 0), 60);
assert.equal(includeReportWeekends([], "2026-11-07", "2026-11-08").length, 2);
assert.equal(includeReportWeekends([], "", "").length, 0);
assert.equal(includeReportWeekends([], "2026-11-07", "2026-11-08", [saturdayWork,sundayAbsence]).length, 0);

assert.deepEqual(getClosePeriod("close7", new Date(2026, 10, 5)), {start:"2026-10-21",end:"2026-11-07"});
assert.equal(isBalanceCarryover({date:"2026-10-20",valueMode:"balance8h",status:"paid"},"2026-10-21","close7"),false);

assert.deepEqual(getClosePeriod("close20", new Date(2026, 10, 19)), {start:"2026-11-07",end:"2026-11-19"});
assert.deepEqual(getClosePeriod("close20", new Date(2026, 11, 19)), {start:"2026-12-08",end:"2026-12-21"});
for (const date of [new Date(2026,10,20),new Date(2026,10,21),new Date(2026,10,30),new Date(2026,11,5),new Date(2026,11,7)]) {
  assert.equal(getCurrentCloseType(date), 'close7');
  assert.deepEqual(getClosePeriod('close7',date), {start:'2026-11-20',end:'2026-12-07'});
}
assert.equal(getCurrentCloseType(new Date(2026,10,19)), 'close20');
assert.deepEqual(getClosePeriod('close7',new Date(2026,11,22)), {start:'2026-12-22',end:'2027-01-07'});
