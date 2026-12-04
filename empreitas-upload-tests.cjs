const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync('empreitas.js','utf8');
const functions=source.slice(source.indexOf('  function validateFiles('),source.indexOf('  function bindForm('));
const fields=Object.fromEntries(['advanceKind','advanceDate','advanceAmount','advanceNote','advanceFiles'].map(id=>[id,{value:'',disabled:false,files:[]}]));
Object.assign(fields.advanceKind,{value:'products'});fields.advanceDate.value='2026-12-04';fields.advanceAmount.value='25,00';fields.advanceNote.value='Nota de produtos';
const contexts=new Map(),form={id:'advanceForm',querySelector:()=>submit},submit={textContent:''};
const data={attachments:[]};let lastAction,lastFields;let saves=0,uploads=0,failSecond=false,failSave=false,id=0;let lastMessage='';
const context=vm.createContext({FormData,Map,Set,Error,JSON,data,contexts,$:id=>fields[id],parseCents:()=>2500,uid:()=>`file-${++id}`,render(){},notice(message){lastMessage=message;},
 async saveAction(form,action,fields){lastAction=action;lastFields=fields;if(failSave)throw Error('Conflito de revisão');saves++;},
 async request(path,{body}){uploads++;if(failSecond&&body.get('file').name==='b.pdf')throw Error('Sem conexão');return{attachment:{id:body.get('id'),advanceId:body.get('advanceId')}};}});
vm.runInContext(functions,context);
function reset(files=[]){contexts.set(form.id,{workId:'work',revision:1,commandId:'same-advance'});fields.advanceFiles.files=files;for(const field of Object.values(fields))field.disabled=false;data.attachments=[];saves=uploads=0;failSecond=failSave=false;}
(async()=>{
 reset();await context.saveAdvanceWithAttachments(form);assert.equal(saves,1);assert.equal(uploads,0);
 reset([{name:'large.pdf',size:9*1024*1024}]);await assert.rejects(context.saveAdvanceWithAttachments(form),/8 MB/);assert.equal(saves,0);
 const a=new File(['%PDF-a'],'a.pdf',{lastModified:1}),b=new File(['%PDF-b'],'b.pdf',{lastModified:2});
 reset([a,b]);failSecond=true;
 await assert.rejects(context.saveAdvanceWithAttachments(form),/já foi salvo e não será duplicado/);
 assert.equal(saves,1);assert.equal(uploads,2);assert.equal(data.attachments.length,1);assert.equal(fields.advanceAmount.disabled,true);assert.match(lastMessage,/comprovantes pendentes/);
 failSecond=false;await context.saveAdvanceWithAttachments(form);
 assert.equal(saves,1);assert.equal(uploads,3);assert.equal(data.attachments.length,2);assert.ok(data.attachments.every(row=>row.advanceId==='same-advance'));
 await context.saveAdvanceWithAttachments(form);assert.equal(saves,1);assert.equal(uploads,3);
 reset([a]);contexts.get(form.id).advanceId='existing-advance';await context.saveAdvanceWithAttachments(form);assert.equal(lastAction,'editAdvance');assert.equal(lastFields.advanceId,'existing-advance');assert.equal(data.attachments[0].advanceId,'existing-advance');
 reset([a]);failSave=true;await assert.rejects(context.saveAdvanceWithAttachments(form),/Conflito/);assert.equal(uploads,0);assert.equal(contexts.get(form.id).advanceSaved,undefined);
 console.log('Anexos no vale: envio opcional/múltiplo, tamanho, vínculo e retomada após falha sem duplicar desconto ou arquivos passaram.');
})().catch(error=>{console.error(error);process.exitCode=1;});
