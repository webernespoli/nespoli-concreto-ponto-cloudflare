(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const currency = new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'});
  const money = cents => currency.format(cents / 100);
  const dateBR = iso => String(iso || '').split('-').reverse().join('/');
  const today = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const uid = () => crypto.randomUUID();
  const amountText = value => (value / 100).toFixed(2).replace('.', ',');
  const parseCents = value => {
    const raw = String(value).trim().replace(/\s/g,'').replace(/^R\$/i,'');
    const normalized = raw.includes(',') ? raw.replace(/\./g,'').replace(',','.') : /^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g,'') : raw;
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) throw Error('Informe um valor válido, com até duas casas decimais.');
    const result = Math.round(Number(normalized)*100);
    if (!Number.isSafeInteger(result) || result > 100_000_000_000) throw Error('Valor fora do limite permitido.');
    return result;
  };
  const summary = work => {
    const advances = work.advances.filter(a=>!a.cancelledAt).reduce((s,a)=>s+a.amountCents,0);
    const payments = work.payments.reduce((s,a)=>s+a.amountCents,0);
    return { advances, payments, balance: work.amountCents-advances-payments };
  };
  const statusLabel = status => ({open:'Em andamento',completed:'Concluída',settled:'Quitada'}[status] || status);
  const kindLabel = kind => ({cash:'Vale / adiantamento',products:'Produtos em nome da Nespoli Serviços',other:'Outro desconto'}[kind] || 'Vale / adiantamento');
  let data = {contractors:[],works:[],attachments:[]}, selected = '', loaded = false;
  const contexts = new Map();
  const selectedWork = () => data.works.find(w=>w.id===selected);
  function notice(text, error=false) { $('message').textContent=text; $('message').classList.toggle('error',error); }
  async function request(path, options={}) {
    const response=await fetch(path,{cache:'no-store',...options});
    let result;
    try { result=await response.json(); } catch { throw Error('A resposta da nuvem não pôde ser lida. Atualize para conferir antes de repetir.'); }
    if (!response.ok) {
      const error = Error(response.status===401 ? 'Sua sessão expirou. Abra o controle de horas e entre novamente para continuar.' : result.error || 'Não foi possível salvar.');
      error.status=response.status; throw error;
    }
    return result;
  }
  const send = (path,body,method='POST') => request(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  async function load(show=true) {
    $('refresh').disabled=true;
    if(show) notice('Atualizando as empreitas da nuvem…');
    try { data=await request('/api/empreitas'); loaded=true; render(); if(show) notice('Empreitas atualizadas da nuvem.'); return true; }
    catch(error){notice(error.message,true);return false;}
    finally{$('refresh').disabled=false;}
  }
  function reportPartiesMarkup(work) {
    const contractor=data.contractors.find(c=>c.id===work.contractorId);
    const document=contractor?.document || '';
    const documentLabel=contractor?.kind==='person'?'CPF':'CNPJ';
    return `<section class="report-parties" aria-label="Empresas do fechamento"><div class="report-party"><span>Contratante / pagadora</span><strong>Nespoli Serviços</strong><p>CNPJ: 50.859.469/0001-59</p></div><div class="report-party"><span>Empreiteira / favorecida</span><strong>${esc(contractor?.name || work.contractorName)}</strong>${document?`<p>${documentLabel}: ${esc(document)}</p>`:''}</div></section>`;
  }
  function attachmentDescription(attachment) {
    const work=data.works?.find(w=>w.id===attachment.workId);
    return work?.advances.find(a=>a.id===attachment.advanceId)?.note || 'Comprovante do desconto';
  }
  function attachmentMarkup(attachments) {
    return attachments.filter(a=>!a.removedAt).map(a=>{
      const url=`/api/empreitas/attachments/${encodeURIComponent(a.id)}`;
      const photo=a.type.startsWith('image/')?'':`<p class="print-pdf-note">Nota em PDF: ${esc(attachmentDescription(a))}. Enviar este arquivo como anexo junto com o relatório.</p>`;
      return `<div class="attachment-card ${a.type.startsWith('image/')?'attachment-photo':'attachment-document'}"><span>${esc(attachmentDescription(a))} · ${(a.size/1024).toFixed(0)} KB</span><div class="actions"><button type="button" data-view-attachment="${esc(a.id)}">${a.type==='application/pdf'?'Ver PDF':'Ver foto'}</button><a class="action-link" href="${url}" download>Baixar</a><button type="button" data-remove-attachment="${esc(a.id)}">Retirar comprovante errado</button></div>${photo}</div>`;
    }).join('');
  }
  function activeAdvanceReferences(work) {
    const advances=[...work.advances].filter(a=>!a.cancelledAt).sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt.localeCompare(b.createdAt));
    return new Map(advances.map((advance,index)=>[advance.id,index+1]));
  }
  function reportPhotoSheetMarkup(work) {
    const references=activeAdvanceReferences(work);
    const photos=data.attachments.filter(a=>a.workId===work.id&&!a.removedAt&&a.type.startsWith('image/')&&references.has(a.advanceId))
      .sort((a,b)=>references.get(a.advanceId)-references.get(b.advanceId)||a.name.localeCompare(b.name,'pt-BR'));
    if(!photos.length)return '';
    return `<section class="report-proof-sheet"><h3>Comprovantes dos descontos</h3><div class="proof-grid">${photos.map(a=>`<div class="proof-cell"><figure class="report-photo"><img class="report-attachment-photo" src="/api/empreitas/attachments/${encodeURIComponent(a.id)}?view=1" alt="${esc(attachmentDescription(a))}"></figure><p class="proof-caption">Desconto #${references.get(a.advanceId)} · ${esc(attachmentDescription(a))}</p></div>`).join('')}</div></section>`;
  }
  function removedAttachmentsMarkup(work) {
    const removed=data.attachments.filter(a=>a.workId===work.id&&a.removedAt);
    if(!removed.length)return '';
    return `<details class="removed-attachments"><summary>Comprovantes retirados (${removed.length})</summary>${removed.map(a=>`<div class="attachment-card"><p>${esc(attachmentDescription(a))}</p><small>Motivo: ${esc(a.removalReason)}</small><div class="actions"><button type="button" data-restore-attachment="${esc(a.id)}">Restaurar comprovante</button></div></div>`).join('')}</details>`;
  }
  async function printReport() {
    const workId=selected;
    notice('Preparando relatório com as fotos…');
    if(!await load(false))return;
    selected=workId;render();
    if(!selectedWork()||selectedWork().removedAt)return notice('Esta empreita foi removida. Restaure antes de emitir o relatório.',true);
    try {
      const photos=[...$('detail').querySelectorAll('.report-attachment-photo')].filter(image=>!image.closest('.cancelled'));
      await Promise.all(photos.map(image=>image.decode()));
      if(selected!==workId)return notice('A obra selecionada mudou. Prepare o relatório novamente.',true);
      notice('Relatório pronto. Escolha Salvar como PDF para enviar no WhatsApp. Notas em PDF podem ser enviadas junto como anexos.');
      window.print();
    } catch { notice('Uma foto não pôde ser carregada. Confira a conexão e tente novamente antes de enviar o relatório.',true); }
  }
  function viewAttachment(id) {
    const attachment=data.attachments.find(a=>a.id===id&&!a.removedAt);if(!attachment)return;
    const url=`/api/empreitas/attachments/${encodeURIComponent(attachment.id)}`;
    $('viewerTitle').textContent=attachmentDescription(attachment);
    $('viewerDownload').href=url;
    $('viewerMessage').textContent='';
    const content=$('viewerContent');content.replaceChildren();
    if(attachment.type==='application/pdf') {
      const frame=document.createElement('iframe');frame.src=`${url}?view=1`;frame.title=attachmentDescription(attachment);content.append(frame);
      $('viewerMessage').textContent='Se o seu navegador não exibir o PDF, use Baixar arquivo.';
    } else {
      const image=document.createElement('img');image.alt=attachmentDescription(attachment);image.src=`${url}?view=1`;
      image.addEventListener('error',()=>{$('viewerMessage').textContent='Não foi possível carregar a imagem. Confira sua conexão e o acesso ao sistema.';});
      content.append(image);
    }
    $('viewerDialog').showModal();
  }
  function render() {
    const search=$('search').value.toLocaleLowerCase('pt-BR'), status=$('statusFilter').value;
    const works=data.works.filter(w=>(status==='removed'?Boolean(w.removedAt):!w.removedAt&&(status==='all'||w.status===status))&&`${w.title} ${w.contractorName}`.toLocaleLowerCase('pt-BR').includes(search)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    $('works').innerHTML=works.length ? works.map(w=>`<button type="button" class="work-card ${w.id===selected?'selected':''}" data-work="${esc(w.id)}"><strong>${esc(w.title)}</strong><small>${esc(w.contractorName)}</small><small>${esc(statusLabel(w.status))} · Saldo ${money(summary(w).balance)}</small></button>`).join('') : '<p class="subtle">Nenhuma obra encontrada.</p>';
    const work=selectedWork();
    if(!work){$('detail').innerHTML='<div class="empty"><h2>Selecione uma empreita</h2><p>Cadastre o empreiteiro e a obra para começar.</p></div>';return;}
    if(work.removedAt){$('detail').innerHTML=`<h2>${esc(work.title)}</h2><p>Empreita removida da lista e dos relatórios. O histórico foi preservado.</p><div class="actions"><button type="button" data-action="restore">Restaurar empreita</button></div>`;return;}
    const totals=summary(work);
    const attachments=advance=>attachmentMarkup(data.attachments.filter(a=>a.workId===work.id&&a.advanceId===advance.id));
    const advances=[...work.advances].sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt.localeCompare(b.createdAt));
    const advanceReferences=activeAdvanceReferences(work);
    const payments=[...work.payments].sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt.localeCompare(b.createdAt));
    $('detail').innerHTML=`<div class="report-heading">Fechamento de empreita</div>${reportPartiesMarkup(work)}<span class="badge ${work.status==='settled'?'paid':''}">${esc(statusLabel(work.status))}</span><h2>${esc(work.title)}</h2><p>${esc(work.contractorName)}</p>${work.location?`<p class="subtle">${esc(work.location)}</p>`:''}${work.completedDate?`<p class="subtle">Conclusão: ${dateBR(work.completedDate)}</p>`:''}<div class="totals"><div class="total"><span>${work.status==='open'?'Valor combinado':'Valor final da obra'}</span><strong>${money(work.amountCents)}</strong></div><div class="total"><span>Vales / produtos / descontos</span><strong>${money(totals.advances)}</strong></div><div class="total"><span>Pagamentos do saldo já realizados</span><strong>${money(totals.payments)}</strong></div><div class="total balance"><span>${totals.balance<0?'Adiantamentos acima do valor da obra':`Valor líquido a pagar a ${esc(work.contractorName)}`}</span><strong>${money(totals.balance)}</strong></div></div>${totals.balance<0?'<p class="notice error">Os descontos ultrapassam o valor da obra. Confira o acerto com o empreiteiro; não há pagamento positivo disponível.</p>':''}<div class="actions"><button type="button" data-action="edit">Editar empreita</button><button type="button" data-action="remove">Remover empreita</button>${work.status==='open'?'<button type="button" data-action="advance">Adicionar vale / desconto</button><button type="button" data-action="complete" class="primary">Concluir obra</button>':''}${work.status==='completed'&&totals.balance>0?'<button type="button" data-action="payment" class="primary">Registrar pagamento</button>':''}${work.status!=='open'&&work.payments.length===0?'<button type="button" data-action="reopen">Reabrir para corrigir</button>':''}<button type="button" data-action="print">Imprimir / salvar PDF</button></div><h3>Vales, descontos e comprovantes</h3><div class="ledger">${advances.map(a=>`<article class="ledger-item ${a.cancelledAt?'cancelled':''}"><div class="ledger-top"><span><span class="print-discount-reference">#${advanceReferences.get(a.id)||''} · </span>${dateBR(a.date)} · ${esc(kindLabel(a.kind))}</span><strong>${money(a.amountCents)}</strong></div><p>${esc(a.note)}</p><small>Lançado por ${esc(a.createdBy.name)}</small>${a.cancelledAt?`<p>Cancelado: ${esc(a.cancellationReason)}</p>`:''}<div class="attachments">${attachments(a)}</div><div class="actions"><button type="button" data-action="attach" data-id="${esc(a.id)}">Anexar comprovante</button>${work.status==='open'&&!a.cancelledAt?`<button type="button" data-action="editAdvance" data-id="${esc(a.id)}">Editar desconto</button><button type="button" data-action="cancel" data-id="${esc(a.id)}">Retirar desconto errado</button>`:''}</div></article>`).join('')||'<p class="subtle">Nenhum desconto nesta obra.</p>'}</div>${reportPhotoSheetMarkup(work)}${removedAttachmentsMarkup(work)}<h3>Pagamentos realizados</h3><div class="ledger">${payments.map(p=>`<article class="ledger-item"><div class="ledger-top"><span>${dateBR(p.date)}</span><strong>${money(p.amountCents)}</strong></div><p>${esc(p.note||'Pagamento do saldo da empreita')}</p><small>Registrado por ${esc(p.createdBy.name)}</small></article>`).join('')||'<p class="subtle">Nenhum pagamento do saldo registrado.</p>'}</div><p class="subtle">Atualizado em ${new Date(work.updatedAt).toLocaleString('pt-BR')} por ${esc(work.updatedBy.name)}.</p>`;
  }
  function openDialog(id, context={}) {
    const dialog=$(id), form=dialog.querySelector('form'); form.reset();form.querySelector('.form-error').textContent='';
    if (id==='advanceDialog') {
      for(const field of ['advanceKind','advanceDate','advanceAmount','advanceNote']) $(field).disabled=false;
      $('advanceFileList').textContent='';
      $('advanceAttachments').replaceChildren();
      $('advanceDialogTitle').textContent='Vale ou desconto';
      form.querySelector('[type="submit"]').textContent='Salvar desconto e comprovantes';
    }
    contexts.set(form.id,{...context,commandId:uid()}); dialog.showModal();
  }
  function openWork(edit=false) {
    if(!loaded) return notice('Atualize a lista antes de cadastrar.',true);
    if(!data.contractors.length) return notice('Cadastre o empreiteiro antes de criar a obra.',true);
    const work=selectedWork();openDialog('workDialog',edit?{workId:work.id,revision:work.revision,edit:true}:{id:uid()});
    $('workDialogTitle').textContent=edit?'Editar empreita':'Nova empreita';
    $('workContractor').innerHTML=data.contractors.map(c=>`<option value="${esc(c.id)}">${esc(c.name)} · ${c.kind==='company'?'Empresa':'Pessoa física'}</option>`).join('');
    $('workContractor').disabled=edit;
    $('workAmount').disabled=edit&&work.status!=='open';
    if(edit){$('workContractor').value=work.contractorId;$('workTitle').value=work.title;$('workLocation').value=work.location;$('workAmount').value=amountText(work.amountCents);}
  }
  function openWorkAction(action, advanceId) {
    const work=selectedWork();if(!work)return;
    const context={workId:work.id,revision:work.revision,advanceId};
    if(action==='print'){printReport();return;}
    if(['remove','restore'].includes(action)){
      if(!confirm(action==='remove'?'Remover esta empreita da lista e dos relatórios? Os dados serão guardados e poderão ser restaurados.':'Restaurar esta empreita?'))return;
      send('/api/empreitas/works',{id:work.id,revision:work.revision,commandId:uid(),action},'PUT').then(result=>{data.works=data.works.map(w=>w.id===result.work.id?result.work:w);selected='';render();notice(action==='remove'?'Empreita removida. Para restaurar, selecione Removidas no filtro Situação.':'Empreita restaurada.');}).catch(error=>notice(error.message,true));return;
    }
    if(action==='reopen'){
      if(!confirm('Reabrir esta obra para corrigir os valores ou descontos? Nenhum pagamento pode ter sido registrado.'))return;
      send('/api/empreitas/works',{id:work.id,revision:work.revision,commandId:uid(),action:'reopen'},'PUT').then(result=>{data.works=data.works.map(w=>w.id===result.work.id?result.work:w);render();notice('Obra reaberta para correção.');}).catch(error=>notice(error.message,true));
      return;
    }
    if(action==='edit'){openWork(true);return;}
    if(action==='advance'){openDialog('advanceDialog',context);$('advanceWork').textContent=`${work.title} · ${work.contractorName}`;$('advanceDate').value=today();}
    if(action==='editAdvance') {
      const advance=work.advances.find(a=>a.id===advanceId);if(!advance)return;
      openDialog('advanceDialog',context);
      $('advanceDialogTitle').textContent='Editar vale ou desconto';
      $('advanceWork').textContent=`${work.title} · ${work.contractorName}`;
      $('advanceKind').value=advance.kind||'cash';$('advanceDate').value=advance.date;
      $('advanceAmount').value=amountText(advance.amountCents);$('advanceNote').value=advance.note;
      $('advanceAttachments').innerHTML=attachmentMarkup(data.attachments.filter(a=>a.workId===work.id&&a.advanceId===advance.id));
    }
    if(action==='complete'){openDialog('completeDialog',context);$('completeDate').value=today();$('completeAmount').value=amountText(work.amountCents);updateCompletion();}
    if(action==='payment'){openDialog('paymentDialog',context);$('paymentDate').value=today();$('paymentAmount').value=amountText(summary(work).balance);$('paymentBalance').textContent=`Saldo disponível: ${money(summary(work).balance)}`;}
    if(action==='attach'){openDialog('attachmentDialog',context);$('attachmentInfo').textContent=`${work.title} · ${work.advances.find(a=>a.id===advanceId)?.note||''}`;}
    if(action==='cancel')openDialog('cancelDialog',context);
  }
  function updateCompletion() {
    const context=contexts.get('completeForm'),work=data.works.find(w=>w.id===context?.workId);if(!work)return;
    try{const amount=parseCents($('completeAmount').value),s=summary(work);$('completePreview').textContent=`Valor final: ${money(amount)} | Descontos: ${money(s.advances)} | Pagamentos: ${money(s.payments)} | Saldo: ${money(amount-s.advances-s.payments)}`;}catch{$('completePreview').textContent='Informe o valor final para conferir o saldo.';}
  }
  async function saveAction(form, action, extra) {
    const context=contexts.get(form.id);
    const result=await send('/api/empreitas/works',{id:context.workId,revision:context.revision,commandId:context.commandId,action,...extra},'PUT');
    const index=data.works.findIndex(w=>w.id===result.work.id);data.works[index]=result.work;selected=result.work.id;
    render();notice('Lançamento salvo na nuvem.');
  }
  function validateFiles(files) {
    if(files.some(file=>!file.size||file.size>8*1024*1024))throw Error('Cada arquivo deve ter até 8 MB.');
  }
  async function uploadFiles(context,files,advanceId) {
    context.fileIds ||= new Map();
    context.uploadedFiles ||= new Set();
    for(const file of files) {
      const key=JSON.stringify([file.name,file.size,file.lastModified]);
      if(context.uploadedFiles.has(key))continue;
      if(!context.fileIds.has(key))context.fileIds.set(key,uid());
      const body=new FormData();body.append('id',context.fileIds.get(key));body.append('workId',context.workId);body.append('advanceId',advanceId);body.append('file',file);
      const r=await request('/api/empreitas/attachments',{method:'POST',body});
      data.attachments=data.attachments.filter(a=>a.id!==r.attachment.id).concat(r.attachment);
      context.uploadedFiles.add(key);render();
    }
  }
  async function saveAdvanceWithAttachments(form) {
    const context=contexts.get(form.id), files=[...$('advanceFiles').files];
    validateFiles(files);
    if(!context.advanceSaved) {
      await saveAction(form,context.advanceId?'editAdvance':'advance',{advanceId:context.advanceId,kind:$('advanceKind').value,date:$('advanceDate').value,amountCents:parseCents($('advanceAmount').value),note:$('advanceNote').value});
      context.advanceSaved=true;
      for(const field of ['advanceKind','advanceDate','advanceAmount','advanceNote']) $(field).disabled=true;
    }
    try {
      await uploadFiles(context,files,context.advanceId||context.commandId);
      notice(files.length?'Desconto e comprovantes salvos na nuvem.':'Desconto salvo na nuvem.');
    } catch(error) {
      form.querySelector('[type="submit"]').textContent='Reenviar comprovantes';
      notice('O desconto está salvo. Há comprovantes pendentes de envio.',true);
      throw Error(`O desconto já foi salvo e não será duplicado. Não foi possível enviar todos os comprovantes: ${error.message} Tente novamente nesta janela ou use “Anexar comprovante” no desconto salvo.`);
    }
  }
  function bindForm(id, handler) {
    const form=$(id);form.addEventListener('submit',async event=>{
      event.preventDefault();const submit=form.querySelector('[type="submit"]');if(submit.disabled)return;
      submit.disabled=true;form.querySelector('.form-error').textContent='';
      try{await handler(form);form.closest('dialog').close();}
      catch(error){form.querySelector('.form-error').textContent=error.message+(error.status===409?' Feche esta janela, clique em Atualizar e abra o lançamento novamente.':'');}
      finally{submit.disabled=false;}
    });
  }
  bindForm('contractorForm',async form=>{
    const ctx=contexts.get(form.id);const r=await send('/api/empreitas/contractors',{id:ctx.id,name:$('contractorName').value,kind:$('contractorKind').value,document:$('contractorDocument').value,phone:$('contractorPhone').value});
    data.contractors=data.contractors.filter(c=>c.id!==r.contractor.id).concat(r.contractor);notice('Empreiteiro salvo na nuvem.');
  });
  bindForm('workForm',async form=>{
    const ctx=contexts.get(form.id), fields={title:$('workTitle').value,location:$('workLocation').value,amountCents:parseCents($('workAmount').value)};
    if(ctx.edit)return saveAction(form,'edit',fields);
    const r=await send('/api/empreitas/works',{id:ctx.id,contractorId:$('workContractor').value,...fields});data.works=data.works.filter(w=>w.id!==r.work.id).concat(r.work);selected=r.work.id;render();notice('Obra salva na nuvem.');
  });
  bindForm('advanceForm',saveAdvanceWithAttachments);
  bindForm('completeForm',form=>saveAction(form,'finalize',{date:$('completeDate').value,amountCents:parseCents($('completeAmount').value),note:$('completeNote').value}));
  bindForm('paymentForm',form=>saveAction(form,'payment',{date:$('paymentDate').value,amountCents:parseCents($('paymentAmount').value),note:$('paymentNote').value}));
  bindForm('cancelForm',form=>saveAction(form,'cancelAdvance',{advanceId:contexts.get(form.id).advanceId,note:$('cancelReason').value}));
  bindForm('attachmentForm',async form=>{
    const context=contexts.get(form.id), files=[...$('attachmentFiles').files];
    if(!files.length)throw Error('Selecione os comprovantes.');
    validateFiles(files);
    await uploadFiles(context,files,context.advanceId);
    notice('Comprovantes salvos na nuvem e vinculados ao desconto.');
  });
  bindForm('removeAttachmentForm',async form=>{
    const id=contexts.get(form.id).attachmentId;
    const result=await send('/api/empreitas/attachments',{id,action:'remove',reason:$('removeAttachmentReason').value},'PATCH');
    data.attachments=data.attachments.map(a=>a.id===id?result.attachment:a);
    render();
    const edit=contexts.get('advanceForm');
    if($('advanceDialog').open&&edit?.advanceId)$('advanceAttachments').innerHTML=attachmentMarkup(data.attachments.filter(a=>a.workId===edit.workId&&a.advanceId===edit.advanceId));
    notice('Comprovante retirado do relatório. O valor do desconto foi mantido.');
  });
  $('newContractor').addEventListener('click',()=>openDialog('contractorDialog',{id:uid()}));
  $('newWork').addEventListener('click',()=>openWork());
  $('refresh').addEventListener('click',()=>load());
  $('search').addEventListener('input',render);$('statusFilter').addEventListener('change',render);
  $('works').addEventListener('click',event=>{const b=event.target.closest('[data-work]');if(b){selected=b.dataset.work;render();}});
  $('detail').addEventListener('click',event=>{const b=event.target.closest('[data-action]');if(b)openWorkAction(b.dataset.action,b.dataset.id);});
  $('completeAmount').addEventListener('input',updateCompletion);
  document.addEventListener('click',event=>{
    const view=event.target.closest('[data-view-attachment]');if(view)viewAttachment(view.dataset.viewAttachment);
    const remove=event.target.closest('[data-remove-attachment]');
    if(remove){const id=remove.dataset.removeAttachment;openDialog('removeAttachmentDialog',{attachmentId:id});$('removeAttachmentName').textContent=data.attachments.find(a=>a.id===id)?.name||'';}
    const restore=event.target.closest('[data-restore-attachment]');
    if(restore){const id=restore.dataset.restoreAttachment;restore.disabled=true;
      send('/api/empreitas/attachments',{id,action:'restore'},'PATCH').then(result=>{data.attachments=data.attachments.map(a=>a.id===id?result.attachment:a);render();notice('Comprovante restaurado.');}).catch(error=>{restore.disabled=false;notice(error.message,true);});
    }
  });
  $('viewerDialog').addEventListener('close',()=>{ $('viewerContent').replaceChildren(); });
  $('advanceFiles').addEventListener('change',()=>{ $('advanceFileList').textContent=[...$('advanceFiles').files].map(file=>file.name).join(' • '); });
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
  $('export').addEventListener('click',async()=>{
    if(!await load())return;
    const blob=new Blob([JSON.stringify({app:'Nespoli Serviços - Empreitas',version:1,...data},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=`empreitas-nespoli-${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    notice('Dados exportados. Os arquivos de comprovantes devem ser baixados pelos links em cada desconto.');
  });
  load();
})();
