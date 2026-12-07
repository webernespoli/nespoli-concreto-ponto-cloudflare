// Separate tables and endpoints: this module never reads or writes app_state.
const empreitasSchemas = new WeakMap();
async function ensureEmpreitasSchema(db) {
  if (!empreitasSchemas.has(db)) {
    const ready = db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS empreita_contractors (
        id TEXT PRIMARY KEY, payload TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS empreita_works (
        id TEXT PRIMARY KEY, payload TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS empreita_attachments (
        id TEXT PRIMARY KEY, work_id TEXT NOT NULL, advance_id TEXT NOT NULL, payload TEXT NOT NULL
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS empreita_attachment_chunks (
        attachment_id TEXT NOT NULL, part INTEGER NOT NULL, bytes BLOB NOT NULL,
        PRIMARY KEY (attachment_id, part)
      )`),
      db.prepare(`CREATE INDEX IF NOT EXISTS empreita_attachments_work ON empreita_attachments(work_id)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS empreita_history (
        id TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL,
        PRIMARY KEY (id, revision)
      )`),
      db.prepare(`CREATE TRIGGER IF NOT EXISTS archive_empreita BEFORE UPDATE OF payload ON empreita_works
        BEGIN
          INSERT OR IGNORE INTO empreita_history (id, revision, payload) VALUES (OLD.id, OLD.revision, OLD.payload);
        END`)
    ]).catch(error => { empreitasSchemas.delete(db); throw error; });
    empreitasSchemas.set(db, ready);
  }
  return empreitasSchemas.get(db);
}
function empreitaSummary(work) {
  const advancesCents = work.advances.filter(row => !row.cancelledAt).reduce((sum, row) => sum + row.amountCents, 0);
  const paymentsCents = work.payments.reduce((sum, row) => sum + row.amountCents, 0);
  return { advancesCents, paymentsCents, balanceCents: work.amountCents - advancesCents - paymentsCents };
}
function empreitaRecord(row) {
  return { ...JSON.parse(row.payload), revision: Number(row.revision) };
}
const empreitaId = value => typeof value === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(value);
const empreitaCents = value => Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000_000;
function empreitaDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
}
function empreitaText(value, max = 300) { return typeof value === 'string' && value.trim().length <= max ? value.trim() : null; }
async function manageEmpreitas(request, env, actor) {
  await ensureEmpreitasSchema(env.DB);
  const path = new URL(request.url).pathname;
  const author = { id: actor.id || '', name: actor.name || 'Usuário', login: actor.login || '' };
  if (path.startsWith('/api/empreitas/attachments')) return empreitaAttachments(request, env.DB, author, path);
  if (request.method === 'GET' && path === '/api/empreitas') {
    const [contractors, works, attachments] = await Promise.all([
      env.DB.prepare('SELECT * FROM empreita_contractors ORDER BY id').all(),
      env.DB.prepare('SELECT * FROM empreita_works ORDER BY id').all(),
      env.DB.prepare('SELECT payload FROM empreita_attachments ORDER BY id').all()
    ]);
    return json({ contractors: contractors.results.map(empreitaRecord), works: works.results.map(empreitaRecord), attachments: attachments.results.map(row => JSON.parse(row.payload)), exportedAt: new Date().toISOString() });
  }
  if (!['POST', 'PUT'].includes(request.method)) return json({ error: 'Método não permitido.' }, 405);
  let body;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 16000) return json({ error: 'Lançamento muito grande.' }, 413);
    body = JSON.parse(raw);
  } catch { return json({ error: 'Conteúdo inválido.' }, 400); }
  if (!body || typeof body !== 'object' || !empreitaId(body.id)) return json({ error: 'Identificador inválido.' }, 400);
  const now = new Date().toISOString();
  if (path === '/api/empreitas/contractors' && request.method === 'POST') {
    const name = empreitaText(body.name, 150), document = empreitaText(body.document || '', 30), phone = empreitaText(body.phone || '', 40);
    if (!name || document === null || phone === null || !['person', 'company'].includes(body.kind)) return json({ error: 'Informe o nome e o tipo do empreiteiro.' }, 400);
    const payload = { id: body.id, name, kind: body.kind, document, phone, createdAt: now, createdBy: author };
    const row = await env.DB.prepare('INSERT INTO empreita_contractors (id, payload) VALUES (?, ?) ON CONFLICT(id) DO NOTHING RETURNING *').bind(body.id, JSON.stringify(payload)).first();
    const saved = row || await env.DB.prepare('SELECT * FROM empreita_contractors WHERE id = ?').bind(body.id).first();
    return json({ contractor: empreitaRecord(saved) }, row ? 201 : 200);
  }
  if (path !== '/api/empreitas/works') return json({ error: 'Caminho não encontrado.' }, 404);
  if (request.method === 'POST') {
    const title = empreitaText(body.title, 180), location = empreitaText(body.location || '', 300);
    if (!title || location === null || !empreitaId(body.contractorId) || !empreitaCents(body.amountCents)) return json({ error: 'Informe a obra, o empreiteiro e um valor válido.' }, 400);
    const contractorRow = await env.DB.prepare('SELECT * FROM empreita_contractors WHERE id = ?').bind(body.contractorId).first();
    if (!contractorRow) return json({ error: 'Empreiteiro não encontrado.' }, 400);
    const contractor = empreitaRecord(contractorRow);
    const payload = { id: body.id, contractorId: contractor.id, contractorName: contractor.name, title, location,
      amountCents: body.amountCents, status: 'open', advances: [], payments: [], commands: [], createdAt: now, updatedAt: now, createdBy: author, updatedBy: author };
    const row = await env.DB.prepare('INSERT INTO empreita_works (id, payload) VALUES (?, ?) ON CONFLICT(id) DO NOTHING RETURNING *').bind(body.id, JSON.stringify(payload)).first();
    const saved = row || await env.DB.prepare('SELECT * FROM empreita_works WHERE id = ?').bind(body.id).first();
    return json({ work: empreitaRecord(saved) }, row ? 201 : 200);
  }
  const row = await env.DB.prepare('SELECT * FROM empreita_works WHERE id = ?').bind(body.id).first();
  if (!row) return json({ error: 'Obra não encontrada.' }, 404);
  const work = empreitaRecord(row);
  if (!empreitaId(body.commandId)) return json({ error: 'Identificador do lançamento inválido.' }, 400);
  // Retrying after a lost response must never create a second advance/payment.
  if (work.commands.includes(body.commandId)) return json({ work });
  if (!Number.isSafeInteger(body.revision) || body.revision !== work.revision) return json({ error: 'Outra pessoa atualizou esta obra. Atualize a lista e confira os valores antes de tentar novamente.' }, 409);
  if (work.removedAt && !['restore', 'remove'].includes(body.action)) return json({ error: 'Restaure a empreita antes de alterar seus lançamentos.' }, 409);
  if (work.status === 'settled' && !['remove', 'restore', 'edit'].includes(body.action) && !(body.action === 'reopen' && work.payments.length === 0)) return json({ error: 'Esta obra já foi quitada. O histórico está preservado.' }, 409);
  const note = empreitaText(body.note || '', 500);
  if (note === null) return json({ error: 'A observação deve ter até 500 caracteres.' }, 400);
  if (body.action === 'remove') {
    if (!work.removedAt) Object.assign(work, { removedAt: now, removedBy: author });
  } else if (body.action === 'restore') {
    delete work.removedAt; delete work.removedBy;
  } else if (body.action === 'reopen') {
    if (work.status === 'open' || work.payments.length > 0) return json({ error: 'Só é possível reabrir uma obra concluída sem pagamento registrado.' }, 400);
    work.status = 'open';
    delete work.completedDate; delete work.completionNote; delete work.completedBy;
  } else if (body.action === 'edit') {
    const title = empreitaText(body.title, 180), location = empreitaText(body.location || '', 300);
    if (!title || location === null || !empreitaCents(body.amountCents) || (work.status !== 'open' && body.amountCents !== work.amountCents)) return json({ error: 'Confira o valor e os dados da obra em andamento.' }, 400);
    Object.assign(work, { title, location, amountCents: body.amountCents });
  } else if (body.action === 'advance') {
    if (work.status !== 'open' || !empreitaCents(body.amountCents) || body.amountCents === 0 || !empreitaDate(body.date) || !note) return json({ error: 'Informe data, valor positivo e descrição do vale. A obra precisa estar em andamento.' }, 400);
    if (!['cash', 'products', 'other'].includes(body.kind || 'cash')) return json({ error: 'Tipo de desconto inválido.' }, 400);
    work.advances.push({ kind: body.kind || 'cash', id: body.commandId, amountCents: body.amountCents, date: body.date, note, createdAt: now, createdBy: author });
  } else if (body.action === 'editAdvance') {
    const advance = work.advances.find(item => item.id === body.advanceId);
    if (work.status !== 'open' || !advance || advance.cancelledAt || !empreitaCents(body.amountCents) || body.amountCents === 0 || !empreitaDate(body.date) || !note || !['cash', 'products', 'other'].includes(body.kind || 'cash')) return json({ error: 'Confira os dados do desconto ativo de uma obra em andamento.' }, 400);
    Object.assign(advance, { kind: body.kind || 'cash', amountCents: body.amountCents, date: body.date, note, updatedAt: now, updatedBy: author });
  } else if (body.action === 'cancelAdvance') {
    const advance = work.advances.find(item => item.id === body.advanceId);
    if (work.status !== 'open' || !advance || advance.cancelledAt || !note) return json({ error: 'Informe o motivo e escolha um vale ativo de obra em andamento.' }, 400);
    Object.assign(advance, { cancelledAt: now, cancelledBy: author, cancellationReason: note });
  } else if (body.action === 'finalize') {
    if (work.status !== 'open' || !empreitaCents(body.amountCents) || !empreitaDate(body.date)) return json({ error: 'Informe o valor final da obra e a data de conclusão.' }, 400);
    if (work.advances.some(row => !row.cancelledAt && row.date > body.date)) return json({ error: 'A conclusão não pode ser anterior aos descontos da obra.' }, 400);
    Object.assign(work, { amountCents: body.amountCents, status: 'completed', completedDate: body.date, completionNote: note, completedBy: author });
    if (empreitaSummary(work).balanceCents === 0) work.status = 'settled';
  } else if (body.action === 'payment') {
    const balance = empreitaSummary(work).balanceCents;
    if (work.status !== 'completed' || !empreitaCents(body.amountCents) || body.amountCents <= 0 || body.amountCents > balance || !empreitaDate(body.date) || body.date < work.completedDate) return json({ error: 'Conclua a obra e informe um pagamento positivo de até o saldo disponível.' }, 400);
    work.payments.push({ id: body.commandId, amountCents: body.amountCents, date: body.date, note, createdAt: now, createdBy: author });
    if (empreitaSummary(work).balanceCents === 0) work.status = 'settled';
  } else return json({ error: 'Ação inválida.' }, 400);
  work.commands.push(body.commandId);
  work.updatedAt = now; work.updatedBy = author;
  delete work.revision;
  const payload = JSON.stringify(work);
  if (new TextEncoder().encode(payload).byteLength > 500000) return json({ error: 'Esta obra atingiu o limite de lançamentos. Exporte o histórico e fale com o administrador.' }, 413);
  const saved = await env.DB.prepare('UPDATE empreita_works SET payload = ?, revision = revision + 1 WHERE id = ? AND revision = ? RETURNING *').bind(payload, body.id, body.revision).first();
  if (!saved) return json({ error: 'Outra pessoa acabou de salvar. Atualize a lista e confira antes de continuar.' }, 409);
  return json({ work: empreitaRecord(saved) });
}

async function empreitaAttachments(request, db, author, path) {
  const maxBytes = 8 * 1024 * 1024;
  if (request.method === 'PATCH' && path === '/api/empreitas/attachments') {
    let body;
    try { const raw = await request.text(); if (raw.length > 3000) return json({ error: 'Solicitação muito grande.' }, 413); body = JSON.parse(raw); }
    catch { return json({ error: 'Solicitação inválida.' }, 400); }
    if (!empreitaId(body?.id) || !['remove', 'restore'].includes(body.action)) return json({ error: 'Escolha um comprovante válido.' }, 400);
    const row = await db.prepare('SELECT payload FROM empreita_attachments WHERE id = ?').bind(body.id).first();
    if (!row) return json({ error: 'Comprovante não encontrado.' }, 404);
    const meta = JSON.parse(row.payload), removing = body.action === 'remove';
    if (Boolean(meta.removedAt) === removing) return json({ attachment: meta });
    const reason = empreitaText(body.reason || '', 500);
    if (reason === null || (removing && !reason)) return json({ error: 'Informe o motivo da retirada (até 500 caracteres).' }, 400);
    const now = new Date().toISOString();
    meta.history ||= [];
    meta.history.push({ action: body.action, reason, date: now, actor: author });
    if (removing) Object.assign(meta, { removedAt: now, removedBy: author, removalReason: reason });
    else { delete meta.removedAt; delete meta.removedBy; delete meta.removalReason; }
    const saved = await db.prepare('UPDATE empreita_attachments SET payload = ? WHERE id = ? AND payload = ? RETURNING payload').bind(JSON.stringify(meta), body.id, row.payload).first();
    if (!saved) return json({ error: 'Outra pessoa atualizou o comprovante. Atualize a lista e confira.' }, 409);
    return json({ attachment: JSON.parse(saved.payload) });
  }
  if (request.method === 'GET') {
    const id = path.split('/').at(-1);
    if (!empreitaId(id)) return json({ error: 'Comprovante inválido.' }, 400);
    const row = await db.prepare('SELECT payload FROM empreita_attachments WHERE id = ?').bind(id).first();
    if (!row) return json({ error: 'Comprovante não encontrado.' }, 404);
    const meta = JSON.parse(row.payload);
    if (meta.removedAt) return json({ error: 'Comprovante retirado. Ele não faz parte do relatório.' }, 404);
    const chunks = await db.prepare('SELECT bytes FROM empreita_attachment_chunks WHERE attachment_id = ? ORDER BY part').bind(id).all();
    const bytes = new Uint8Array(meta.size);
    let offset = 0;
    for (const chunk of chunks.results) { const part = new Uint8Array(chunk.bytes); bytes.set(part, offset); offset += part.length; }
    if (offset !== meta.size) return json({ error: 'Comprovante incompleto. Avise o administrador.' }, 500);
    return new Response(bytes, { headers: { 'Content-Type': meta.type,
      'Content-Disposition': `${new URL(request.url).searchParams.get('view') === '1' ? 'inline' : 'attachment'}; filename="comprovante"; filename*=UTF-8''${encodeURIComponent(meta.name)}`,
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'self'" } });
  }
  if (request.method !== 'POST' || path !== '/api/empreitas/attachments') return json({ error: 'Método não permitido.' }, 405);
  if (Number(request.headers.get('content-length') || 0) > maxBytes + 64000) return json({ error: 'Use arquivos de até 8 MB.' }, 413);
  let form;
  try {
    const raw = await request.arrayBuffer();
    if (raw.byteLength > maxBytes + 64000) return json({ error: 'Use arquivos de até 8 MB.' }, 413);
    form = await new Response(raw, { headers: { 'Content-Type': request.headers.get('content-type') || '' } }).formData();
  } catch { return json({ error: 'Envie um PDF ou uma foto.' }, 400); }
  const id = form.get('id'), workId = form.get('workId'), advanceId = form.get('advanceId'), file = form.get('file');
  if (!empreitaId(id) || !empreitaId(workId) || !empreitaId(advanceId) || !file || typeof file.arrayBuffer !== 'function') return json({ error: 'Selecione o desconto e o comprovante.' }, 400);
  if (!file.size || file.size > maxBytes) return json({ error: 'Use arquivos de até 8 MB.' }, 413);
  const workRow = await db.prepare('SELECT * FROM empreita_works WHERE id = ?').bind(workId).first();
  if (!workRow || empreitaRecord(workRow).removedAt || !empreitaRecord(workRow).advances.some(row => row.id === advanceId)) return json({ error: 'Desconto não encontrado nesta obra.' }, 404);
  const existing = await db.prepare('SELECT payload FROM empreita_attachments WHERE id = ?').bind(id).first();
  if (existing) {
    const saved = JSON.parse(existing.payload);
    return saved.workId === workId && saved.advanceId === advanceId ? json({ attachment: saved }) : json({ error: 'Identificador já utilizado.' }, 409);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isPDF = bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70 && bytes[4] === 45;
  const isPNG = [137,80,78,71,13,10,26,10].every((n,i) => bytes[i] === n);
  const isJPEG = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const isWebP = String.fromCharCode(...bytes.slice(0,4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8,12)) === 'WEBP';
  const type = isPDF ? 'application/pdf' : isPNG ? 'image/png' : isJPEG ? 'image/jpeg' : isWebP ? 'image/webp' : '';
  if (!type) return json({ error: 'Formato não aceito. Use PDF, JPG, PNG ou WebP.' }, 400);
  const meta = { id, workId, advanceId, name: String(file.name || 'comprovante').replace(/[\r\n]/g,'').slice(0,180), type, size: bytes.length, createdAt: new Date().toISOString(), createdBy: author };
  const statements = [db.prepare('INSERT INTO empreita_attachments (id, work_id, advance_id, payload) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING').bind(id, workId, advanceId, JSON.stringify(meta))];
  // D1 rows have a 2 MB limit; split files into independent 1 MB BLOB rows.
  for (let offset = 0, part = 0; offset < bytes.length; offset += 1000000, part++) statements.push(db.prepare('INSERT INTO empreita_attachment_chunks (attachment_id, part, bytes) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM empreita_attachments WHERE id = ? AND payload = ?) ON CONFLICT(attachment_id, part) DO NOTHING').bind(id, part, bytes.slice(offset, offset + 1000000), id, JSON.stringify(meta)));
  await db.batch(statements);
  const saved = await db.prepare('SELECT payload FROM empreita_attachments WHERE id = ?').bind(id).first();
  return json({ attachment: JSON.parse(saved.payload) }, 201);
}
