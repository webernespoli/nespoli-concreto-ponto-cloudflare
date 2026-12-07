const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),L=require('./logic.js');
const source=fs.readFileSync('app.js','utf8');
class Today extends Date {constructor(...args){super(...(args.length?args:['2026-12-07T12:00:00Z']));}}
const dom={filterPaySchedule:{value:'fifthWeekday'},filterStart:{value:''},filterEnd:{value:''},filterEmployee:{value:'all'},filterStatus:{value:'all'},close7Range:{},close20Range:{}};
const ctx=vm.createContext({L,Date:Today,dom,activePeriod:'close7',updateQuickPeriodLabels:()=>{}});
let start=source.indexOf('  function paymentGroupPeriod(');vm.runInContext(source.slice(start,source.indexOf('  function applyQuickPeriod(',start)),ctx);
vm.runInContext('syncPaymentGroupPeriod()',ctx);assert.equal(dom.filterStart.value,'2026-11-07');assert.equal(dom.filterEnd.value,'2026-12-07');
dom.filterPaySchedule.value='hours';vm.runInContext('syncPaymentGroupPeriod()',ctx);assert.equal(dom.filterStart.value,'2026-11-20');
dom.filterPaySchedule.value='fifthWeekday';vm.runInContext('syncPaymentGroupPeriod()',ctx);
const entries=['2026-11-06','2026-11-07','2026-11-19','2026-12-07','2026-12-08'].map(date=>({date,employeeId:'alice',status:'pending',valueMode:'worked'}));
Object.assign(ctx,{state:{entries,advances:entries.map(e=>({...e,value:18}))},employeeMatchesPayGroup:()=>true,getEmployee:()=>({paySchedule:'monthlyFifthWeekday'}),calculateEntry:()=>({balanceMinutes:0})});
start=source.indexOf('  function getFilteredEntries(');vm.runInContext(source.slice(start,source.indexOf('  function renderDashboard(',start)),ctx);
for(const report of [false,true])assert.deepEqual(Array.from(vm.runInContext(`getFilteredEntries('all',${report}).map(e=>e.date)`,ctx)),['2026-12-07','2026-11-19','2026-11-07']);
assert.deepEqual(Array.from(vm.runInContext('getFilteredAdvances().map(e=>e.date)',ctx)),['2026-12-07','2026-11-19','2026-11-07']);
vm.runInContext("activePeriod='custom'",ctx);dom.filterStart.value='2026-10-01';vm.runInContext('syncPaymentGroupPeriod()',ctx);assert.equal(dom.filterStart.value,'2026-10-01');
assert.equal(vm.runInContext("paymentGroupPeriod('close7',new Date(2027,0,5)).start",ctx),'2026-12-22');
console.log('5º dia útil: 07/11–07/12 em jornadas, relatório e vales; troca de grupo e período manual preservados.');
