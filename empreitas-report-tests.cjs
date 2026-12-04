const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('empreitas.js','utf8');
const helpers=source.slice(source.indexOf('  function attachmentMarkup('),source.indexOf('  function viewAttachment('));
let printed=0,decoded=0,failImage=false,lastNotice='';
const image={closest:()=>null,async decode(){if(failImage)throw Error('image failed');decoded++;}};
const cancelledImage={closest:()=>({}),async decode(){throw Error('Cancelled images must not affect the report');}};
const ctx=vm.createContext({encodeURIComponent,Promise,esc:value=>String(value),data:{attachments:[]},selected:'work',notice(message){lastNotice=message;},async load(){return true;},render(){},$:()=>({querySelectorAll:()=>[image,cancelledImage]}),window:{print(){assert.equal(decoded,1);printed++;}}});
vm.runInContext(helpers,ctx);
const files=[{id:'a',name:'nota-a.png',type:'image/png',size:1024},{id:'b',name:'nota-b.jpg',type:'image/jpeg',size:1024},{id:'removed',name:'errado.png',type:'image/png',size:1024,removedAt:'today'},{id:'pdf',name:'nota.pdf',type:'application/pdf',size:1024}];
const markup=ctx.attachmentMarkup(files);
assert.equal((markup.match(/class="report-attachment-photo"/g)||[]).length,2);
assert.equal(markup.includes('errado.png'),false);assert.equal(markup.includes('Enviar este arquivo como anexo'),true);
(async()=>{
 await ctx.printReport();assert.equal(printed,1);assert.match(lastNotice,/Salvar como PDF/);
 failImage=true;await ctx.printReport();assert.equal(printed,1);assert.match(lastNotice,/não pôde ser carregada/);
 console.log('Relatório: todas as fotos ativas incluídas, anexos retirados omitidos, aguarda imagens e evita impressão incompleta.');
})().catch(error=>{console.error(error);process.exitCode=1;});
