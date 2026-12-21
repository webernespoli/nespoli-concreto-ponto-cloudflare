const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),L=require('./logic.js');
const source=fs.readFileSync('app.js','utf8');
const row=(id,date,extra={})=>({id,date,employeeId:'daily',status:'pending',valueMode:'balance8h',balanceMinutes:4,...extra});
const entries=[row('extra19','2026-11-19'),row('paid19','2026-11-19',{status:'paid'}),row('daily19','2026-11-19',{valueMode:'worked'}),row('zero19','2026-11-19',{balanceMinutes:0}),row('negative19','2026-11-19',{balanceMinutes:-4}),row('absence19','2026-11-19',{recordType:'absence'}),row('monthly19','2026-11-19',{employeeId:'monthly'}),row('20','2026-11-20'),row('21','2026-11-21'),row('07','2026-12-07'),row('08','2026-12-08'),row('18','2026-11-18')];
const ctx=vm.createContext({L,state:{entries},activePeriod:'close7',dom:{filterEmployee:{value:'all'},filterStatus:{value:'all'},filterStart:{value:'2026-11-20'},filterEnd:{value:'2026-12-07'}},employeeMatchesPayGroup:()=>true,getEmployee:id=>({paySchedule:id==='monthly'?'monthlyFifthWeekday':'hourly'}),calculateEntry:e=>({balanceMinutes:e.balanceMinutes})});
const start=source.indexOf('  function getFilteredEntries(');vm.runInContext(source.slice(start,source.indexOf('  function getAdvancesInCurrentPeriod(',start)),ctx);
for(const report of [false,true])assert.deepEqual(Array.from(vm.runInContext(`getFilteredEntries('all',${report}).map(e=>e.id)`,ctx)),['07','21','20','extra19','negative19']);
entries[0].status='paid';assert.ok(!Array.from(vm.runInContext('getFilteredEntries().map(e=>e.id)',ctx)).includes('extra19'));
console.log('Período e saldo pendente de 19/11 conferidos no resumo e relatório; valor pago não se repete.');

entries.find(e=>e.id==='negative19').status='paid';
for(const report of [false,true])assert.deepEqual(Array.from(vm.runInContext(`getFilteredEntries('all',${report}).map(e=>e.id)`,ctx)),['07','21','20']);
const negative=L.calculateJourney({start:'07:00',breakStart:'11:00',breakEnd:'13:00',end:'16:00',dailyRate:150,manualValue:null,valueMode:'balance8h'});
assert.equal(negative.balanceMinutes,-60);assert.equal(negative.finalValue,-18.75);
console.log('Saldo negativo de 19/11 incluído como desconto; saldos quitados ficam fora.');

// The pending extra balance from the paid day 07/12 belongs in the next cycle.
ctx.dom.filterStart.value='2026-12-08';ctx.dom.filterEnd.value='2026-12-21';ctx.activePeriod='close20';
ctx.state.entries=[row('extra07','2026-12-07',{balanceMinutes:60}),row('paid07','2026-12-07',{status:'paid'}),row('daily07','2026-12-07',{valueMode:'worked'}),row('zero07','2026-12-07',{balanceMinutes:0}),row('monthly07','2026-12-07',{employeeId:'monthly'}),row('08','2026-12-08'),row('22','2026-12-22')];
for(const report of [false,true])assert.deepEqual(Array.from(vm.runInContext(`getFilteredEntries('all',${report}).map(e=>e.id)`,ctx)),['08','extra07','monthly07']);
ctx.state.entries[0].status='paid';assert.ok(!Array.from(vm.runInContext('getFilteredEntries().map(e=>e.id)',ctx)).includes('extra07'));
const extra=L.calculateJourney({start:'07:00',breakStart:'11:00',breakEnd:'13:00',end:'18:00',dailyRate:150,manualValue:null,valueMode:'balance8h'});
assert.equal(extra.balanceMinutes,60);assert.equal(extra.finalValue,18.75);
console.log('Horas extras pendentes de 07/12 aparecem no próximo resumo e relatório; somente o saldo é calculado, sem repetir a diária paga.');
