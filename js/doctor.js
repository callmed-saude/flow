/* CallMed Flow — cadastro de médico, detalhe (informações, documentos, histórico) e mensagens */
'use strict';

function afterDoctorChange() {
  if (currentView === 'fluxo') refreshFluxo(); else VIEWS[currentView] && VIEWS[currentView]();
}
function friendlyDbError(error, fallback) {
  if (typeof ehLeitura === 'function' && ehLeitura()) return 'Seu acesso é de acompanhamento (só leitura): dá para ver e exportar, mas não alterar.';
  if (error?.code === '42501' && error.message && !/row-level security/i.test(error.message)) return error.message; // regras do banco (ex.: escalista) já vêm com o texto para a pessoa
  if (error?.code === '23505') return error.message?.includes('Duplicidade') ? error.message : 'Este médico já está cadastrado neste hospital.';
  return `${fallback}: ${error?.message || 'erro desconhecido'}`;
}

// ---------- novo médico ----------
/** Quem pode receber o cadastro. Padrão: se eu sou do Cadastro, eu mesmo; senão, a última pessoa escolhida ou a 1ª do Cadastro. */
function handoffOptions() {
  const ps = Object.values(S.profiles).filter((p) => p.ativo);
  const cad = ps.filter((p) => p.setor === 'cadastro').sort((a, b) => a.display_name.localeCompare(b.display_name));
  const outros = ps.filter((p) => p.setor !== 'cadastro').sort((a, b) => a.display_name.localeCompare(b.display_name));
  let def = null;
  if (S.profile?.setor === 'cadastro') def = S.user.id;
  if (!def) { try { const last = localStorage.getItem('flow:handoff'); if (last && S.profiles[last]?.ativo) def = last; } catch (_) { /* ignora */ } }
  if (!def) def = cad[0]?.user_id || S.user.id;
  const opt = (p) => `<option value="${p.user_id}" ${p.user_id === def ? 'selected' : ''}>${esc(p.display_name)}${p.user_id === S.user.id ? ' (eu)' : ''}</option>`;
  return (cad.length ? `<optgroup label="Cadastro">${cad.map(opt).join('')}</optgroup>` : '') + `<optgroup label="${cad.length ? 'Outros' : 'Equipe'}">${outros.map(opt).join('')}</optgroup>`;
}
const ND_ULT_LIB = 'novo-medico-lembra', ND_DUP_LIB = 'duplicidade-abrir';
const ndChave = () => 'flow:nd-ultimo:' + String((S.user && S.user.email) || '').toLowerCase();
function ndUltimo() { try { return JSON.parse(localStorage.getItem(ndChave()) || '{}'); } catch (_) { return {}; } }
function ndGuardarUltimo(hosp, setor) { try { localStorage.setItem(ndChave(), JSON.stringify({ hosp, setor })); } catch (_) { /* sem armazenamento */ } }
function openNewDoctor() {
  const m = openModal(`
    <div class="modal-head"><div><h2>Novo cadastro de médico</h2><div class="om-sub">Campos com * são obrigatórios; o resto o time de Cadastro pode completar depois.</div></div><button class="x" data-close>✕</button></div>
    <div class="modal-body">
      <div class="form-grid">
        <div class="field full"><label>Nome completo *</label><input class="inp" id="nd-name" placeholder="Dr. / Dra."></div>
        <div class="field"><label>WhatsApp *</label><input class="inp" id="nd-wa" placeholder="(11) 99999-9999"></div>
        <div class="field" style="display:grid;grid-template-columns:1fr 70px;gap:6px"><div class="field" style="margin:0"><label>CRM (número)</label><input class="inp" id="nd-crm" placeholder="123456"></div><div class="field" style="margin:0"><label>UF</label><input class="inp" id="nd-uf" value="SP" maxlength="2"></div></div>
        <div class="field full"><label>Hospitais * <span class="muted">(1 cadastro por hospital)</span></label><div class="checks" id="nd-hosps"></div><a href="#" id="nd-hosp-novo" class="small" style="margin-top:6px;color:var(--brand);font-weight:500">Hospital não está na lista?</a></div>
        <label class="field full nd-falei" style="display:flex;gap:8px;align-items:center;flex-direction:row;font-size:13px"><input type="checkbox" id="nd-falei"> <span><b>Já falei com o médico</b>: entra direto em "Aguardando médico", com a ação "Cobrar retorno do médico"</span></label>
        <div class="full" id="nd-conflicts"></div>
        <div class="field full"><label>Setor *</label><div class="checks" id="nd-setores">${SETORES.map((s) => `<label><input type="checkbox" value="${esc(s)}"> ${esc(s)}</label>`).join('')}</div></div>
        <div class="field"><label>Status especialidade</label><select class="inp" id="nd-status"><option value="">Selecione</option>${STATUS_ESP.map((s) => `<option>${s}</option>`).join('')}</select></div>
        <div class="field"><label>RQE</label><input class="inp" id="nd-rqe"></div>
        <div class="field"><label>DISC</label><select class="inp" id="nd-disc"><option value="">Selecione</option>${DISC.map((s) => `<option value="${esc(s)}">${esc(DISC_LABEL[s])}</option>`).join('')}</select></div>
        <div class="field"><label>CPF</label><input class="inp" id="nd-cpf" placeholder="000.000.000-00"></div>
        <div class="full switches">
          <label><input type="checkbox" id="nd-med"> MedSimples</label>
          <label><input type="checkbox" id="nd-proc"> Procuração</label>
          <label><input type="checkbox" id="nd-app"> APP</label>
        </div>
        <div class="field"><label>Prioridade</label><select class="inp" id="nd-prio">${Object.entries(PRIORITIES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
        <div class="field"><label>Encaminhar para (quem vai acompanhar)</label><select class="inp" id="nd-resp">${handoffOptions()}</select></div>
        <div class="field full"><label>Observações</label><textarea class="inp" id="nd-obs" placeholder="Ex.: começa na escala de outubro, já mandou alguns documentos por WhatsApp..."></textarea></div>
      </div>
      <div class="alert b small" id="nd-summary" hidden></div>
    </div>
    <div class="modal-foot"><span class="muted small" id="nd-missing" style="margin-right:auto;align-self:center"></span><button class="btn btn-line" data-close>Cancelar</button><button class="btn btn-primary" id="nd-ok" disabled>Cadastrar e encaminhar</button></div>`);
  const el = m.el;
  const hospSel = new Set(), setorSel = new Set(), reasons = {};
  let veioMarcado = false;
  if (libLivre(ND_ULT_LIB)) { // já vem com o setor do último cadastro (a Carla escolhia ANESTESIA em quase todos); o hospital fica em branco,
    // porque muda quase sempre e, pré-marcado, podia levar a cadastro no hospital errado (uso de 19/11)
    const u = ndUltimo();
    (u.setor || []).filter((s) => SETORES.includes(s)).forEach((s) => setorSel.add(s));
    veioMarcado = setorSel.size > 0;
  }

  const conflictsFor = () => {
    const nm = norm(sanitizeName($('#nd-name', el).value));
    const crm = digits($('#nd-crm', el).value);
    const map = {};
    if (!nm && crm.length < 3) return map;
    S.doctors.forEach((d) => {
      const byName = nm && norm(d.name) === nm;
      const byCrm = crm.length >= 3 && digits(d.crm) === crm;
      if (byName || byCrm) map[d.hospital] = { d, by: byName && byCrm ? 'nome e CRM' : byName ? 'nome' : 'CRM' };
    });
    return map;
  };

  const render = () => {
    const conf = conflictsFor();
    $('#nd-hosps', el).innerHTML = S.hospitals.filter((h) => h.ativo).map((h) => {
      const c = conf[h.nome];
      return `<label class="${hospSel.has(h.nome) ? (c ? 'conf' : 'on') : ''}" title="${c ? 'Já cadastrado neste hospital' : ''}"><input type="checkbox" value="${esc(h.nome)}" ${hospSel.has(h.nome) ? 'checked' : ''}> ${esc(h.nome)}${c ? ' ⚠' : ''}</label>`;
    }).join('');
    $$('#nd-hosps input', el).forEach((i) => i.onchange = () => { i.checked ? hospSel.add(i.value) : hospSel.delete(i.value); render(); });
    const blocked = [...hospSel].filter((h) => conf[h]);
    $('#nd-conflicts', el).innerHTML = blocked.map((h) => `
      <div class="alert r"><b>Duplicidade detectada por ${esc(conf[h].by)}</b> — ${esc(conf[h].d.name)} · CRM ${esc(conf[h].d.crm || '—')} · ${esc(h)}
      ${libLivre(ND_DUP_LIB) ? `<div class="nd-dup${libC(ND_DUP_LIB)}"${libD(ND_DUP_LIB)} style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px">Já está em <b>${esc(stageLabel(conf[h].d.stage))}</b> · com ${esc(respName(conf[h].d.proximo_responsavel_id))}<button type="button" class="btn btn-line btn-sm" data-abrir-dup="${esc(conf[h].d.id)}">Abrir a ficha</button><span class="muted small">ou escreva o motivo abaixo para cadastrar mesmo assim</span></div>` : ''}
      <textarea class="inp" data-reason="${esc(h)}" maxlength="500" placeholder="Motivo obrigatório (mín. 5 caracteres) — será registrado no histórico do médico" style="margin-top:6px;min-height:50px">${esc(reasons[h] || '')}</textarea></div>`).join('');
    $$('[data-reason]', el).forEach((t) => t.oninput = () => { reasons[t.dataset.reason] = t.value; check(); });
    $$('[data-abrir-dup]', el).forEach((b) => b.onclick = () => { const d = S.doctors.find((x) => x.id === b.dataset.abrirDup); m.close(); if (d) openDoctor(d); });
    const nNew = [...hospSel].length - blocked.length;
    const sum = $('#nd-summary', el);
    sum.hidden = !hospSel.size;
    sum.innerHTML = `${blocked.length ? `${blocked.length} hospital(is) bloqueado(s): médico já cadastrado. ` : ''}${nNew} novo(s) cadastro(s) será(ão) criado(s).`;
    check();
  };
  const check = () => {
    const conf = conflictsFor();
    const blockedOk = [...hospSel].filter((h) => conf[h]).every((h) => (reasons[h] || '').trim().length >= 5);
    const falta = [];
    if (!$('#nd-name', el).value.trim()) falta.push('nome');
    if (!$('#nd-wa', el).value.trim()) falta.push('WhatsApp');
    if (!hospSel.size) falta.push('hospital');
    if (!setorSel.size) falta.push('setor');
    if (!blockedOk) falta.push('motivo da duplicidade');
    $('#nd-missing', el).textContent = falta.length ? 'Falta: ' + falta.join(', ') : '';
    $('#nd-ok', el).disabled = falta.length > 0;
  };
  $$('#nd-setores input', el).forEach((i) => i.onchange = () => {
    i.checked ? setorSel.add(i.value) : setorSel.delete(i.value);
    i.parentElement.classList.toggle('on', i.checked); check();
  });
  $$('#nd-setores input', el).forEach((i) => { if (setorSel.has(i.value)) { i.checked = true; i.parentElement.classList.add('on'); } });
  if (veioMarcado) $('.modal-head .om-sub', el).insertAdjacentHTML('beforeend', `<br><span class="${libC(ND_ULT_LIB).trim()}"${libD(ND_ULT_LIB)}>O setor já veio marcado como no seu último cadastro: confira antes de salvar.</span>`);
  $('#nd-name', el).onblur = (e) => { e.target.value = sanitizeName(e.target.value); render(); };
  ['#nd-wa', '#nd-name'].forEach((s) => $(s, el).addEventListener('input', check));
  $('#nd-crm', el).addEventListener('input', render);
  render();
  $('#nd-hosp-novo', el).onclick = (e) => { e.preventDefault(); hospitalNovoDialog({ onCriado: (nome) => { hospSel.add(nome); render(); } }); };

  $('#nd-ok', el).onclick = async () => {
    const btn = $('#nd-ok', el);
    btn.disabled = true;
    const conf = conflictsFor();
    const uf = ($('#nd-uf', el).value.trim() || 'SP').toUpperCase();
    const crmNum = $('#nd-crm', el).value.trim();
    const base = {
      name: sanitizeName($('#nd-name', el).value), whatsapp: $('#nd-wa', el).value.trim(), cpf: $('#nd-cpf', el).value.trim(),
      crm: crmNum ? `CRM/${uf} ${crmNum}` : '', estado: uf, setores: [...setorSel],
      status_especialidade: $('#nd-status', el).value, rqe: $('#nd-rqe', el).value.trim(), disc: $('#nd-disc', el).value,
      priority: $('#nd-prio', el).value, urgente_ate: $('#nd-prio', el).value === 'urgente' ? urgenteAte() : null, medsimples: $('#nd-med', el).checked ? 'Sim' : '', procuracao: $('#nd-proc', el).checked,
      app: $('#nd-app', el).checked, observations: $('#nd-obs', el).value.trim(), stage: 'aguardando_contato',
      sla_hours: stageById('aguardando_contato')?.sla_hours ?? 24,
      proxima_acao: ACAO_POR_ETAPA.aguardando_contato, proxima_data: ymdToday(), proximo_responsavel_id: $('#nd-resp', el).value || S.user.id,
    };
    try { if (S.profile?.setor !== 'cadastro') localStorage.setItem('flow:handoff', base.proximo_responsavel_id); } catch (_) { /* ignora */ }
    let created = 0, failed = 0;
    const jaFalei = $('#nd-falei', el).checked;
    for (const h of hospSel) {
      if (conf[h]) {
        await sb.from('flow_activities').insert({ doctor_id: conf[h].d.id, type: 'note', description: `Tentativa de novo cadastro bloqueada — duplicidade por ${conf[h].by}. Motivo: ${reasons[h].trim()}` });
        continue;
      }
      const { data, error } = await sb.from('flow_doctors').insert({ ...base, hospital: h, ...(jaFalei ? { proxima_acao: ACAO_POR_ETAPA.aguardando_medico, proxima_data: addBusinessDays(1) } : {}) }).select().single();
      if (error) { failed++; toast(friendlyDbError(error, `Erro ao cadastrar em ${h}`), 'err'); continue; }
      S.doctors.unshift(data);
      S.docProgress[data.id] = 0;
      await sb.from('flow_activities').insert({ doctor_id: data.id, type: 'stage_change', description: 'Cadastro criado no sistema' });
      if (jaFalei) {
        // "Já falei com o médico": o mesmo que cadastrar e depois Mover → Aguardando médico (o escalista pode fazer esse passo)
        const st = stageById('aguardando_medico');
        const patch = { stage: 'aguardando_medico', stage_entered_at: new Date().toISOString(), sla_hours: st?.sla_hours ?? 24, proxima_acao: ACAO_POR_ETAPA.aguardando_medico, proxima_data: addBusinessDays(1) };
        const { error: e2 } = await sb.from('flow_doctors').update(patch).eq('id', data.id);
        if (e2) toast(`${data.name} (${h}) foi cadastrado, mas ficou em Primeiro contato: ${friendlyDbError(e2, 'não deu para mover')}`, 'err');
        else {
          Object.assign(data, patch);
          const { data: act } = await sb.from('flow_activities').insert({ doctor_id: data.id, type: 'stage_change', description: `Movido para ${st?.label || 'Aguardando médico'}` }).select().single();
          if (typeof STAGE_EV !== 'undefined' && STAGE_EV && act) (STAGE_EV[data.id] ||= []).push({ at: new Date(act.created_at), stage: 'aguardando_medico' });
          if (typeof ACTS !== 'undefined') ACTS = null;
          if (typeof notifyPainel === 'function') notifyPainel(data, 'aguardando_medico');
        }
      }
      created++;
    }
    if (created) ndGuardarUltimo([...hospSel].filter((h) => !conf[h]), [...setorSel]);
    if (created) toast(base.proximo_responsavel_id === S.user.id ? `${created} cadastro(s) criado(s)!` : `${created} cadastro(s) criado(s) e encaminhado(s) para ${respName(base.proximo_responsavel_id)}`, 'ok');
    if (!failed) m.close(); else btn.disabled = false;
    afterDoctorChange();
  };
}

// ---------- ficha do médico (página inteira, igual à ficha de pessoa do Aliança) ----------
const PV = { doctor: null, tab: 'resumo', acts: [], docs: [], back: 'fluxo' };

// A ficha abre como painel lateral sobre a tela de origem (Kanban, Hoje...), sem perder filtro e rolagem.
// No celular (tela estreita) continua em tela cheia. Pedido a partir dos cliques de 03-04/11: 58 aberturas e 48 "voltar".
const GAVETA_DE = ['fluxo', 'hoje', 'indicadores', 'relatorios'];
const gavetaCabe = () => (window.innerWidth || document.documentElement.clientWidth || 1024) >= 900;
async function openDoctor(d) {
  if (!d) return;
  if (currentView !== 'medico') PV.back = currentView;
  if (PV.doctor?.id !== d.id) PV.tab = 'resumo';
  PV.doctor = d;
  PV.acts = []; PV.docs = [];
  $$('.modal-bg').forEach((m) => m.remove());
  if (PV.gaveta || (GAVETA_DE.includes(currentView) && gavetaCabe())) abrirGaveta();
  else go('medico');
  await loadDoctorDetail();
  if (PV.doctor === d) drawMedico();
}
function abrirGaveta() {
  const v = $('#view-medico');
  if (!PV.gaveta) {
    PV.gaveta = true;
    v.classList.add('active', 'gaveta');
    document.body.classList.add('com-gaveta');
    let f = $('#pv-fundo'); if (!f) { f = document.createElement('div'); f.id = 'pv-fundo'; document.body.appendChild(f); f.onclick = () => fecharGaveta(); }
    f.hidden = false;
  }
  v.scrollTop = 0;
}
function fecharGaveta() {
  if (!PV.gaveta) return;
  PV.gaveta = false;
  const v = $('#view-medico'); v.classList.remove('active', 'gaveta');
  document.body.classList.remove('com-gaveta');
  const f = $('#pv-fundo'); if (f) f.hidden = true;
  PV.doctor = null; // a tela de trás já foi atualizada a cada mudança (afterDoctorChange): fechar não redesenha, e a rolagem fica onde estava
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !PV.gaveta || document.querySelector('.modal-bg') || document.querySelector('#ac-ed, #ac-sel')) return;
  const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.value) return; // não perde o que está sendo digitado
  fecharGaveta();
});
/** "anterior / próximo" só faz sentido no Kanban (lá existe coluna). */
const navColuna = () => PV.back === 'fluxo' && typeof FX !== 'undefined' && FX.mode === 'kanban';
/** Médicos vizinhos na mesma coluna (mesma etapa, mesmo filtro da tela de origem) para o "anterior / próximo". */
function vizinhosNaColuna(d) {
  const base = (currentView === 'fluxo' && typeof filteredDoctors === 'function') ? filteredDoctors() : S.doctors;
  return base.filter((x) => x.stage === d.stage);
}
async function loadDoctorDetail() {
  const d = PV.doctor;
  if (!d) return;
  const [a, dd] = await Promise.all([
    sb.from('flow_activities').select('*').eq('doctor_id', d.id).order('created_at', { ascending: false }).limit(500),
    sb.from('flow_doctor_documents').select('*').eq('doctor_id', d.id),
  ]);
  if (PV.doctor !== d) return; // a pessoa já passou para outro médico (anterior/próximo): descarta a resposta atrasada
  PV.acts = a.data || []; PV.docs = dd.data || [];
}
VIEWS.medico = () => { if (PV.doctor) drawMedico(); else go('fluxo'); };

function pvField(label, val, mono) { return `<div class="cf"><label>${label}</label><div class="v${mono ? ' mono' : ''}">${val || '—'}</div></div>`; }

function drawMedico() {
  const d = PV.doctor;
  const root = $('#view-medico');
  if (!d || !S.doctors.includes(d)) { root.innerHTML = '<div class="op-more">Cadastro não encontrado.</div>'; return; }
  const st = stageById(d.stage);
  const sla = FINAL_STAGES.includes(d.stage) ? null : doctorSla(d);
  const idx = S.stages.findIndex((s) => s.id === d.stage);
  const next = S.stages.slice(idx + 1).find((s) => !FINAL_STAGES.includes(s.id));
  const diasEtapa = Math.floor((Date.now() - new Date(d.stage_entered_at)) / 864e5);
  const nextCls = !sla ? 'done' : sla.status === 'urgent' ? 'late' : sla.status === 'warning' ? 'warn' : '';
  const TABS = [['resumo', 'Resumo'], ['docs', `Documentos · ${S.docProgress[d.id] || 0}%`], ['historico', `Histórico · ${PV.acts.length}`]];
  root.innerHTML = `
    <div class="person-header"><div style="flex:1;min-width:0">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">${PV.gaveta ? `<span class="pv-nav"><button class="btn-ghost" id="pv-fechar" title="Fechar (Esc)">✕ Fechar</button>${navColuna() ? '<button class="btn-ghost" id="pv-ant" title="Médico anterior desta coluna">‹ anterior</button><button class="btn-ghost" id="pv-prox" title="Próximo médico desta coluna">próximo ›</button>' : ''}</span>` : `<button class="btn-ghost" id="pv-back">← ${esc(VIEW_TITLES[PV.back] || 'Fluxo')}</button>`}<h2 style="margin:0">${esc(d.name)}</h2></div>
      <div class="tags">
        <span class="ptag brand">${esc(d.hospital)}</span>
        ${d.crm ? `<span class="ptag">${esc(d.crm)}</span>` : ''}
        ${(d.setores || []).map((s) => `<span class="ptag">${esc(s)}</span>`).join('')}
        ${d.status_especialidade ? `<span class="ptag">${esc(d.status_especialidade)}</span>` : ''}
        ${d.parecer_juridico ? `<span class="ptag ${PARECER_JUR[d.parecer_juridico][1] === 'ok' ? '' : PARECER_JUR[d.parecer_juridico][1]}" title="Parecer jurídico">Jurídico: ${PARECER_JUR[d.parecer_juridico][0]}</span>` : ''}
        <button class="ptag ${d.priority === 'urgente' ? 'bad' : d.priority === 'hospital_novo' ? 'warn' : ''}" id="pv-prio" style="cursor:pointer" title="Clique para alternar urgência (vale por 7 dias)">${PRIORITIES[d.priority] || d.priority}${d.priority === 'urgente' && d.urgente_ate ? ' até ' + fmtYmd(d.urgente_ate) : ''}</button>
      </div>
      <div class="person-actions">
        ${!ehEscalista() || d.created_by === S.user.id ? `<button class="btn btn-line" id="pa-edit">${ic('edit', 15)}Editar cadastro</button>` : ''}
        ${d.whatsapp ? `<button class="btn btn-line" id="pa-wa">${ic('whatsapp', 15)}WhatsApp</button>` : ''}
        <button class="btn btn-line" id="pa-msg">${ic('mail', 15)}Enviar cobrança</button>
        <button class="btn btn-line" id="pa-copy">⧉ Replicar para outro hospital</button>
        ${podeExcluir(d) ? `<button class="btn btn-line${S.isAdmin ? '' : libC('excluir-equipe')}"${S.isAdmin ? '' : libD('excluir-equipe')} id="pa-del" style="color:var(--red)">${ic('trash', 15)}Excluir</button>` : ''}
      </div>
      <div class="pv-next ${nextCls}">
        <div><b>Etapa atual:</b> <span class="op-dot" style="display:inline-block;background:${esc(st?.color || '#999')};margin:0 4px"></span>${esc(st?.label || d.stage)} · há ${diasEtapa} dia(s)
          ${sla ? ` · ${sla.status === 'urgent' ? '<span class="tagx bad">SLA vencido</span>' : `<span class="tagx ${sla.status === 'warning' ? 'warn' : ''}">SLA: ${fmtRemaining(sla.remaining)} restantes</span>`}` : ''}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          ${ehEscalista() ? (d.stage === 'aguardando_contato' ? `<button class="btn btn-primary btn-sm" data-move="aguardando_medico">Avançar para ${esc(stageLabel('aguardando_medico'))} →</button>` : '<span class="muted small">As próximas etapas são com o Cadastro.</span>') : `
          ${next ? `<button class="btn btn-primary btn-sm" data-move="${next.id}" title="Passa o médico para a próxima etapa">Avançar para ${esc(next.label)} →</button>` : ''}
          <select class="inp" id="pv-movesel" style="width:auto;padding:6px 8px;font-size:12.5px"><option value="">Outra etapa…</option>${S.stages.filter((s) => s.id !== d.stage && !FINAL_STAGES.includes(s.id)).map((s) => `<option value="${s.id}">${esc(s.label)}</option>`).join('')}</select>
          ${d.stage !== 'aprovado' ? `<button class="btn ${next ? 'btn-line' : 'btn-green'} btn-sm" data-move="aprovado">✓ Aprovar</button>` : ''}
          ${d.stage !== 'reprovado' ? '<button class="btn btn-danger btn-sm" data-move="reprovado">✗ Reprovar</button>' : ''}`}
        </div>
      </div>
      ${nextStripHtml(d)}
      <div id="pv-wa-box"></div>
    </div></div>
    <div class="pv-tabs">${TABS.map(([k, l]) => `<button class="pv-tab ${PV.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="pv-body"></div>`;

  if ($('#pv-back')) $('#pv-back').onclick = () => go(PV.back || 'fluxo');
  if (PV.gaveta) {
    $('#pv-fechar').onclick = () => fecharGaveta();
  }
  if (PV.gaveta && navColuna()) {
    const viz = vizinhosNaColuna(d), i = viz.findIndex((x) => x.id === d.id);
    const ant = i > 0 ? viz[i - 1] : null, prox = i >= 0 && i < viz.length - 1 ? viz[i + 1] : null;
    $('#pv-ant').disabled = !ant; $('#pv-prox').disabled = !prox;
    if (ant) $('#pv-ant').onclick = () => openDoctor(ant);
    if (prox) $('#pv-prox').onclick = () => openDoctor(prox);
  }
  $$('.pv-tab', root).forEach((b) => b.onclick = () => { PV.tab = b.dataset.tab; drawMedico(); });
  $('#pv-prio').onclick = async () => {
    const np = d.priority === 'urgente' ? 'rotina' : 'urgente';
    if (await updateDoctor(d, { priority: np, urgente_ate: np === 'urgente' ? urgenteAte() : null }, np === 'urgente' ? `Marcado como urgente até ${fmtYmd(urgenteAte())}` : 'Prioridade alterada para Rotina')) { toast(np === 'urgente' ? `Urgente até ${fmtYmd(urgenteAte())}` : 'Voltou para rotina', 'ok'); await loadDoctorDetail(); drawMedico(); }
  };
  bindNextStrip(d, async () => { await loadDoctorDetail(); drawMedico(); });
  { const b = $('#pa-edit'); if (b) b.onclick = () => editDoctorDialog(d); }
  $('#pa-msg').onclick = () => openMessages(d);
  $('#pa-copy').onclick = () => replicate(d);
  const del = $('#pa-del'); if (del) del.onclick = () => deleteDoctor(d);
  const wa = $('#pa-wa');
  if (wa) wa.onclick = () => {
    $('#pv-wa-box').innerHTML = `<div class="es-box" style="margin-top:10px"><div class="ql">Mensagem personalizada · variáveis {nome} {hospital} {especialidade} {crm}</div>
      <textarea class="inp" id="wa-txt" maxlength="500">Olá, {nome}! Tudo bem? Entramos em contato referente ao seu cadastro no hospital {hospital}.</textarea>
      <div class="actions-row" style="margin-bottom:0"><button class="btn btn-primary btn-sm" id="wa-go">Abrir WhatsApp</button></div></div>`;
    $('#wa-go').onclick = async () => {
      window.open(waLink(d.whatsapp, fillTemplate($('#wa-txt').value, d)), '_blank');
      await sb.from('flow_activities').insert({ doctor_id: d.id, type: 'contact', description: 'Mensagem de WhatsApp enviada' });
      await loadDoctorDetail(); drawMedico();
    };
  };
  $$('[data-move]', root).forEach((b) => b.onclick = async () => { if (await moveDoctor(d, b.dataset.move)) { await loadDoctorDetail(); drawMedico(); } });
  if ($('#pv-movesel')) $('#pv-movesel').onchange = async (e) => { if (e.target.value && await moveDoctor(d, e.target.value)) { await loadDoctorDetail(); drawMedico(); } };

  const body = $('#pv-body');
  if (PV.tab === 'docs') return drawDocsTab(body, d);
  if (PV.tab === 'historico') return drawHistTab(body, d);
  drawResumoTab(body, d);
}

/** Quadro de Observações (editável a partir de 16/11; no layout de 23/11 fica logo abaixo dos números). */
function obsBox(d) {
  return obsEditavel(d) ? `<div class="es-box${libC(OBS_LIB)}"${libD(OBS_LIB)}><div class="ql">Observações${libSoVoce(OBS_LIB) ? ' <span style="color:#7e22ce">🔒 ' + libRot(OBS_LIB) + '</span>' : ''}</div>
      <textarea class="inp" id="pv-obs" rows="3" placeholder="Anote aqui o andamento com este médico…" style="font-size:13.5px;line-height:1.55;resize:vertical">${esc(d.observations || '')}</textarea>
      <div id="pv-obs-acoes" style="display:none;gap:8px;margin-top:8px;align-items:center"><button class="btn btn-primary btn-sm" id="pv-obs-salvar">Salvar observações</button><button class="btn-ghost" id="pv-obs-desfazer">Desfazer</button><span class="muted small">Ctrl+Enter salva</span></div></div>`
    : d.observations ? `<div class="es-box"><div class="ql">Observações</div><div style="font-size:13.5px;line-height:1.55;white-space:pre-wrap">${esc(d.observations)}</div></div>` : '';
}

function drawResumoTab(body, d) {
  const yn = (b) => (b ? 'Sim' : 'Não');
  const diasFluxo = Math.floor((Date.now() - new Date(d.entry_date)) / 864e5) + 1;
  const contatos = PV.acts.filter((a) => a.type === 'contact' || a.type === 'cobranca').length;
  const wa = d.whatsapp ? `${esc(d.whatsapp)} <a href="${waLink(d.whatsapp, '')}" target="_blank" rel="noopener" title="Abrir WhatsApp" aria-label="Abrir WhatsApp">${ic('whatsapp', 14)}</a>` : '';
  body.innerHTML = `
    <div class="activity-strip" style="margin:0 0 14px">
      <div class="astat"><span class="an">${diasFluxo}</span><span class="al">Dias no fluxo</span></div>
      <div class="astat"><span class="an">${S.docProgress[d.id] || 0}%</span><span class="al">Documentos</span></div>
      <div class="astat"><span class="an">${contatos}</span><span class="al">Contatos / cobranças</span></div>
      ${d.created_by && S.profiles[d.created_by] ? `<div class="astat"><span class="an" style="font-size:1rem">${esc(S.profiles[d.created_by].display_name)}</span><span class="al">Cadastrado por${S.profiles[d.created_by].setor ? ' · ' + esc(SETOR_USUARIO[S.profiles[d.created_by].setor] || S.profiles[d.created_by].setor) : ''}</span></div>` : ''}
    </div>
    ${layNovo() ? obsBox(d) : ''}
    ${d.stage === 'reprovado' && d.motivo_reprovacao ? `<div class="es-box" style="border-left:3px solid var(--red)"><div class="ql">Motivo da reprovação</div><div style="font-size:13.5px;white-space:pre-wrap">${esc(d.motivo_reprovacao)}</div><div class="hint">Informado por: ${esc(d.reprovacao_origem || '—')}${d.proxima_acao ? ` · pendente: ${esc(d.proxima_acao)} (${esc(respName(d.proximo_responsavel_id))})` : ' · médico já comunicado'}</div></div>` : ''}
    ${parecerBox(d)}
    ${d.doc_pendente ? `<div class="es-box" style="background:var(--amber-soft);border-color:var(--amber-line)"><div class="ql" style="color:var(--amber-ink)">${ic('doc', 14)} Documento pendente</div>${esc(d.doc_pendente)}</div>` : ''}
    <div class="pv-grid">
      <div class="es-box"><div class="ql">Contato e cadastro</div><div class="core-fields">
        ${pvField('WhatsApp', wa)}${pvField('CRM', esc(d.crm), true)}${pvField('Formação', esc(d.status_especialidade))}${pvField('Setores', esc((d.setores || []).join(', ')))}
        ${d.cpf ? pvField('CPF', esc(d.cpf), true) : ''}${d.estado ? pvField('UF', esc(d.estado)) : ''}${d.rqe ? pvField('RQE', esc(d.rqe)) : ''}${pvField('Entrada', fmtDate(d.entry_date))}
      </div></div>
      <div class="es-box"><div class="ql">Credenciamento · ${esc(d.hospital)}</div><div class="core-fields">
        ${pvField('Procuração', yn(d.procuracao))}${pvField('App', yn(d.app))}${pvField('Link enviado', yn(d.link_enviado))}${pvField('Doc. do jurídico enviado', yn(d.doc_juridico_enviado))}${pvField('DISC', d.disc ? esc(DISC_LABEL[d.disc]) : '')}
        ${d.medsimples ? pvField('MedSimples', esc(d.medsimples)) : ''}
      </div>
      ${[d.cobranca, d.cobranca2, d.cobranca_medsimples, d.dt_cobranca_doc, d.dt_email_enviado, d.dt_resp_hospital].some(Boolean) ? `<details class="nd-more" style="margin-top:14px"><summary>Anotações do sistema antigo</summary><div class="core-fields" style="margin-top:10px">
        ${d.cobranca ? pvField('Cobrança', esc(d.cobranca)) : ''}${d.cobranca2 ? pvField('Cobrança 2', esc(d.cobranca2)) : ''}${d.cobranca_medsimples ? pvField('Cobrança MedSimples', esc(d.cobranca_medsimples)) : ''}
        ${d.dt_cobranca_doc ? pvField('Dt. cobrança doc.', esc(d.dt_cobranca_doc)) : ''}${d.dt_email_enviado ? pvField('Dt. e-mail enviado', esc(d.dt_email_enviado)) : ''}${d.dt_resp_hospital ? pvField('Dt. resposta hospital', esc(d.dt_resp_hospital)) : ''}
      </div></details>` : ''}</div>
    </div>
    ${layNovo() ? '' : obsBox(d)}
    <div class="es-box"><div class="ql">Outros cadastros deste médico</div>${otherHospitals(d)}</div>`;
  $$('#pv-body [data-other]').forEach((a) => a.onclick = (e) => { e.preventDefault(); openDoctor(S.doctors.find((x) => x.id === a.dataset.other)); });
  bindParecer(d);
  bindObs(d);
}

/** Quadro do parecer jurídico: o Jurídico marca; os demais só veem. */
function parecerBox(d) {
  if (layNovo() && !d.parecer_juridico && !isJuridico()) return '<div class="pj-linha"><span class="ql">Parecer jurídico</span><span class="muted small">Ainda sem parecer · só o Jurídico registra</span></div>';
  const p = PARECER_JUR[d.parecer_juridico];
  const quem = d.parecer_juridico_por ? (S.profiles[d.parecer_juridico_por]?.display_name || 'Jurídico') : '';
  const atual = p ? `<span class="tagx ${p[1]}">${p[0]}</span>${quem ? ` <span class="muted small">por ${esc(quem)} em ${fmtDate(d.parecer_juridico_em, true)}</span>` : ''}${d.parecer_juridico_obs ? `<div style="margin-top:8px;font-size:13.5px;white-space:pre-wrap">${esc(d.parecer_juridico_obs)}</div>` : ''}`
    : '<span class="muted small">Ainda sem parecer.</span>';
  if (!isJuridico()) return `<div class="es-box"><div class="ql">Parecer jurídico</div>${atual}<div class="hint">Somente o setor Jurídico registra o parecer.</div></div>`;
  return `<div class="es-box"><div class="ql">Parecer jurídico</div>${atual}
    <div class="seg-toggle" id="pj-opts" style="margin-top:12px">${Object.entries(PARECER_JUR).map(([k, [l]]) => `<button data-pj="${k}" class="${d.parecer_juridico === k ? 'active' : ''}">${l}</button>`).join('')}</div>
    <textarea class="inp" id="pj-obs" rows="2" style="margin-top:10px" placeholder="Restrição ou motivo (obrigatório para Aprovado com restrição e Não aprovado)">${esc(d.parecer_juridico_obs || '')}</textarea>
    <div style="display:flex;gap:8px;margin-top:8px;align-items:center"><button class="btn btn-primary btn-sm" id="pj-save">Salvar parecer</button>${d.parecer_juridico ? '<button class="btn-ghost" id="pj-clear" style="color:var(--ink-faint)">Limpar parecer</button>' : ''}</div></div>`;
}
function bindParecer(d) {
  if (!isJuridico() || !$('#pj-save')) return;
  let escolha = d.parecer_juridico || '';
  $$('#pj-opts [data-pj]').forEach((b) => b.onclick = () => { escolha = b.dataset.pj; $$('#pj-opts [data-pj]').forEach((x) => x.classList.toggle('active', x === b)); });
  $('#pj-save').onclick = async () => {
    const obs = $('#pj-obs').value.trim();
    if (!escolha) return toast('Escolha Aprovado, Aprovado com restrição ou Não aprovado.', 'err');
    if (escolha !== 'aprovado' && obs.length < 3) { toast('Descreva a restrição ou o motivo.', 'err'); $('#pj-obs').focus(); return; }
    if (escolha === d.parecer_juridico && obs === (d.parecer_juridico_obs || '')) return toast('Nada mudou no parecer.', '');
    // apto (com ou sem restrição): o cadastro segue com a documentação; não apto: reprovar e registrar o motivo
    const prox = escolha === 'nao_aprovado' ? 'Reprovar e registrar o motivo (parecer do jurídico)' : 'Seguir com a documentação';
    const patch = { parecer_juridico: escolha, parecer_juridico_obs: obs, proxima_acao: prox, proxima_data: ymdToday(), proximo_responsavel_id: d.proximo_responsavel_id || d.created_by || S.user.id };
    if (await updateDoctor(d, patch, `Parecer jurídico: ${PARECER_JUR[escolha][0]}${obs ? ' — ' + obs : ''}`)) {
      toast('Parecer jurídico registrado', 'ok'); await loadDoctorDetail(); drawMedico();
    }
  };
  const clr = $('#pj-clear');
  if (clr) clr.onclick = async () => {
    if (!(await confirmDlg('Limpar parecer jurídico', 'O parecer atual será removido (fica registrado no histórico).', { okText: 'Limpar' }))) return;
    if (await updateDoctor(d, { parecer_juridico: null, parecer_juridico_obs: '' }, 'Parecer jurídico removido')) { toast('Parecer removido', 'ok'); await loadDoctorDetail(); drawMedico(); }
  };
}
function otherHospitals(d) {
  const nm = norm(d.name), crm = digits(d.crm);
  const others = S.doctors.filter((x) => x.id !== d.id && (norm(x.name) === nm || (crm.length >= 3 && digits(x.crm) === crm)));
  if (!others.length) return '<div class="hint" style="margin:0">Cadastrado só neste hospital.</div>';
  return others.map((x) => `<div style="padding:4px 0"><a href="#" data-other="${x.id}" style="color:var(--brand);font-weight:600">${esc(x.hospital)}</a> · ${esc(stageLabel(x.stage))}</div>`).join('');
}

function drawHistTab(body, d) {
  const ICON = { stage_change: ic('arrow', 14), note: ic('note', 14), doc: ic('doc', 14), contact: ic('chat', 14), cobranca: ic('mail', 14), admin: ic('gear', 14), acao: ic('clock', 14) };
  body.innerHTML = `
    <div class="es-box"><div class="ql">Registrar atividade</div>
      <div style="display:flex;gap:6px"><input class="inp" id="pv-note" placeholder="Nota, ligação, retorno do hospital..."><button class="btn btn-primary btn-sm" id="pv-note-ok">Registrar</button></div></div>
    <div class="es-box"><div class="ql">Histórico · mais recente primeiro</div>
      <div class="hist">${PV.acts.map((a) => `<div class="it">${ICON[a.type] || '•'} ${esc(a.description)}<div class="m">${fmtFull(a.created_at)} · por ${esc(a.created_by_name || 'Sistema')}</div></div>`).join('') || '<div class="empty">Sem histórico</div>'}</div></div>`;
  const add = async () => {
    const t = $('#pv-note').value.trim();
    if (!t) { toast('Escreva a anotação antes de registrar.', 'err'); $('#pv-note').focus(); return; }
    const btn = $('#pv-note-ok'); btn.disabled = true;
    const { error } = await sb.from('flow_activities').insert({ doctor_id: d.id, type: 'note', description: t });
    btn.disabled = false;
    if (error) return toast('Erro ao salvar: ' + error.message, 'err');
    toast('Anotação registrada', 'ok');
    await loadDoctorDetail(); drawMedico();
  };
  $('#pv-note-ok').onclick = add;
  $('#pv-note').onkeydown = (e) => { if (e.key === 'Enter') add(); };
}

function drawDocsTab(body, d) {
  const byName = Object.fromEntries(PV.docs.map((x) => [x.document_name, x]));
  const isRec = (n) => ['enviado', 'aprovado'].includes(byName[n]?.status);
  const rec = REQUIRED_DOCUMENTS.filter(isRec).length;
  const pct = Math.round((rec / REQUIRED_DOCUMENTS.length) * 100);
  body.innerHTML = `
    <div class="es-box">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px"><span class="ql" style="margin:0">Checklist de documentos</span><span class="tagx ${pct === 100 ? 'ok' : ''}">${rec}/${REQUIRED_DOCUMENTS.length}</span><span class="prog"><i style="width:${pct}%;background:${pct === 100 ? 'var(--green)' : pct >= 50 ? 'var(--brand)' : '#e0a94f'}"></i></span><b>${pct}%</b></div>
      <div class="op-filters" style="margin-bottom:8px"><input id="dc-q" placeholder="Buscar documento..."><select id="dc-f"><option value="">Todos</option><option value="p">Pendentes</option><option value="r">Recebidos</option></select><button id="dc-all">Marcar filtrados como recebidos</button></div>
      <div id="dc-list">${REQUIRED_DOCUMENTS.map((n) => {
        const r = isRec(n);
        return `<label class="doc-row ${r ? 'done' : ''}" data-doc="${esc(n)}"><input type="checkbox" ${r ? 'checked' : ''}><span class="dn">${esc(n)}</span>${r ? `<span class="muted small">✓ ${fmtDate(byName[n].updated_at, true)}</span><span class="tagx ok">Recebido</span>` : '<span class="tagx warn">Pendente</span>'}</label>`;
      }).join('')}</div>
    </div>
    <div class="es-box"><div class="ql">Checklist adicional</div>
      <div class="switches"><label><input type="checkbox" id="dc-app" ${d.app ? 'checked' : ''}> APP</label><label><input type="checkbox" id="dc-proc" ${d.procuracao ? 'checked' : ''}> Procuração</label><label><input type="checkbox" id="dc-link" ${d.link_enviado ? 'checked' : ''}> Link enviado</label><label><input type="checkbox" id="dc-docjur" ${d.doc_juridico_enviado ? 'checked' : ''}> Documento do jurídico enviado ao médico</label></div></div>`;
  const apply = () => {
    const q = norm($('#dc-q').value), f = $('#dc-f').value;
    $$('.doc-row', body).forEach((r) => {
      const done = r.classList.contains('done');
      r.hidden = (q && !norm(r.dataset.doc).includes(q)) || (f === 'p' && done) || (f === 'r' && !done);
    });
  };
  $('#dc-q').oninput = apply; $('#dc-f').onchange = apply;
  $$('.doc-row input', body).forEach((c) => c.onchange = () => setDocs(d, [c.closest('.doc-row').dataset.doc], c.checked));
  $('#dc-all').onclick = () => setDocs(d, $$('.doc-row', body).filter((r) => !r.hidden && !r.classList.contains('done')).map((r) => r.dataset.doc), true);
  const tgl = (id, field, label) => { $(id).onchange = async (e) => { if (await updateDoctor(d, { [field]: e.target.checked }, `${label} ${e.target.checked ? 'marcado' : 'desmarcado'}`)) { await loadDoctorDetail(); drawMedico(); } }; };
  tgl('#dc-app', 'app', 'APP'); tgl('#dc-proc', 'procuracao', 'Procuração'); tgl('#dc-link', 'link_enviado', 'Link enviado'); tgl('#dc-docjur', 'doc_juridico_enviado', 'Documento do jurídico enviado ao médico');
}
async function setDocs(d, names, received) {
  if (!names.length) { toast('Nenhum documento pendente na lista filtrada.', ''); return; }
  const rows = names.map((n) => ({ doctor_id: d.id, document_name: n, status: received ? 'enviado' : 'nao_enviado', updated_by: S.user.id }));
  const { error } = await sb.from('flow_doctor_documents').upsert(rows, { onConflict: 'doctor_id,document_name' });
  if (error) return toast('Erro ao atualizar documentos: ' + error.message, 'err');
  await sb.from('flow_activities').insert({ doctor_id: d.id, type: 'doc', description: `${received ? 'Recebido' : 'Pendente'}: ${names.join(', ')}` });
  await loadDoctorDetail();
  const rec = PV.docs.filter((x) => ['enviado', 'aprovado'].includes(x.status) && REQUIRED_DOCUMENTS.includes(x.document_name)).length;
  S.docProgress[d.id] = Math.round((rec / REQUIRED_DOCUMENTS.length) * 100);
  if (names.length > 1) toast(`${names.length} documentos marcados como ${received ? 'recebidos' : 'pendentes'}`, 'ok');
  drawMedico();
}

function editDoctorDialog(d) {
  const i = (id, l, v, extra = '') => `<div class="field"><label>${l}</label><input class="inp" id="${id}" value="${esc(v)}" ${extra}></div>`;
  const sel = (id, l, opts, v) => `<div class="field"><label>${l}</label><select class="inp" id="${id}">${opts.map(([k, t]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
  const m = openModal(`
    <div class="modal-head"><div><h2>Editar cadastro</h2><div class="om-sub">${esc(d.name)} · ${esc(d.hospital)}</div></div><button class="x" data-close>✕</button></div>
    <div class="modal-body"><div class="form-grid">
      ${i('ed-name', 'Nome', d.name)}${i('ed-crm', 'CRM', d.crm)}${i('ed-cpf', 'CPF', d.cpf)}${i('ed-wa', 'WhatsApp', d.whatsapp)}
      <div class="field"><label>Hospital</label><select class="inp" id="ed-hosp">${hospitalOptions(d.hospital)}</select></div>
      ${i('ed-rqe', 'RQE', d.rqe)}${i('ed-uf', 'UF', d.estado, 'maxlength="2"')}
      ${sel('ed-status', 'Formação', [['', '(Vazio)'], ...STATUS_ESP.map((s) => [s, s])], d.status_especialidade)}
      ${sel('ed-disc', 'DISC', [['', '(Vazio)'], ...DISC.map((s) => [s, DISC_LABEL[s]])], d.disc)}
      ${sel('ed-med', 'MedSimples', [['', '(Vazio)'], ['Sim', 'Sim'], ['Não', 'Não']], d.medsimples)}
      <div class="field full"><label>Setores</label><div class="checks" id="ed-setores">${uniq([...SETORES, ...(d.setores || [])]).map((s) => `<label class="${(d.setores || []).includes(s) ? 'on' : ''}"><input type="checkbox" value="${esc(s)}" ${(d.setores || []).includes(s) ? 'checked' : ''}> ${esc(s)}</label>`).join('')}</div></div>
      ${i('ed-docpend', 'Doc. pendente', d.doc_pendente)}
      <div class="field full"><label>Observações</label><textarea class="inp" id="ed-obs">${esc(d.observations)}</textarea></div>
      <details class="nd-more full" style="grid-column:1/-1"><summary>Anotações do sistema antigo</summary><div class="form-grid" style="margin-top:10px">
      ${i('ed-cob', 'Cobrança', d.cobranca)}${i('ed-cobmed', 'Cobrança MedSimples', d.cobranca_medsimples)}${i('ed-cob2', 'Cobrança 2', d.cobranca2)}
      ${i('ed-dtdoc', 'Dt. cobrança doc.', d.dt_cobranca_doc)}${i('ed-dtmail', 'Dt. e-mail enviado', d.dt_email_enviado)}${i('ed-dtresp', 'Dt. resposta hospital', d.dt_resp_hospital)}
      </div><div class="hint">Hoje as cobranças ficam no histórico e na próxima ação. Estes campos ficam só para consulta.</div></details>
    </div></div>
    <div class="modal-foot"><button class="btn btn-line" data-close>Cancelar</button><button class="btn btn-primary" id="ed-save">Salvar</button></div>`, { size: 'lg' });
  const el = m.el;
  $$('#ed-setores input', el).forEach((c) => c.onchange = () => c.parentElement.classList.toggle('on', c.checked));
  if (libLivre('editar-foco-obs')) { // a Priscila usa o Editar cadastro quase só para as observações (23 de 23 em 19/11): o cursor já vai para lá
    setTimeout(() => { const t = $('#ed-obs', el); if (!t) return; t.scrollIntoView({ block: 'center' }); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }, 60);
  }
  $('#ed-name', el).onblur = (e) => { e.target.value = sanitizeName(e.target.value); };
  $('#ed-save', el).onclick = async () => {
    const patch = {
      name: sanitizeName($('#ed-name', el).value), crm: $('#ed-crm', el).value.trim(), cpf: $('#ed-cpf', el).value.trim(),
      whatsapp: $('#ed-wa', el).value.trim(), hospital: $('#ed-hosp', el).value, rqe: $('#ed-rqe', el).value.trim(),
      estado: $('#ed-uf', el).value.trim().toUpperCase(), status_especialidade: $('#ed-status', el).value, disc: $('#ed-disc', el).value,
      medsimples: $('#ed-med', el).value, setores: $$('#ed-setores input:checked', el).map((x) => x.value),
      doc_pendente: $('#ed-docpend', el).value.trim(), cobranca: $('#ed-cob', el).value.trim(), cobranca_medsimples: $('#ed-cobmed', el).value.trim(),
      cobranca2: $('#ed-cob2', el).value.trim(), dt_cobranca_doc: $('#ed-dtdoc', el).value.trim(), dt_email_enviado: $('#ed-dtmail', el).value.trim(),
      dt_resp_hospital: $('#ed-dtresp', el).value.trim(), observations: $('#ed-obs', el).value.trim(),
    };
    if (!patch.name) return toast('Informe o nome.', 'err');
    const mudou = Object.keys(patch).filter((k) => JSON.stringify(patch[k] ?? '') !== JSON.stringify(d[k] ?? ''));
    if (!mudou.length) return m.close();
    // o histórico diz quais campos mudaram (só os nomes: os valores podem ser dados pessoais)
    const desc = 'Cadastro atualizado: ' + uniq(mudou.map((k) => CAMPO_NOME[k] || k)).join(', ');
    // nome igual ao de outro cadastro no mesmo hospital (inclusive só com acento diferente): mostra qual é, em vez do erro do banco (27/11, Camila)
    const hosp = patch.hospital || d.hospital;
    const outro = S.doctors.find((x) => x.id !== d.id && x.hospital === hosp && norm(x.name).replace(/\s+/g, ' ') === norm(patch.name).replace(/\s+/g, ' '));
    if (outro) {
      const box = $('#ed-dup', el) || (() => { $('.modal-body', el).insertAdjacentHTML('afterbegin', '<div class="alert r" id="ed-dup"></div>'); return $('#ed-dup', el); })();
      box.innerHTML = `<b>Já existe outro cadastro deste médico em ${esc(hosp)}</b>: ${esc(outro.name)}, em ${esc(stageLabel(outro.stage))}. Os dois são o mesmo médico: confira qual deve ficar e exclua o outro (administradores).
        <div style="margin-top:8px"><button type="button" class="btn btn-line btn-sm" id="ed-dup-abrir">Abrir o outro cadastro</button></div>`;
      $('#ed-dup-abrir', el).onclick = () => { m.close(); openDoctor(outro); };
      box.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (await updateDoctor(d, patch, desc)) { m.close(); await loadDoctorDetail(); drawMedico(); toast('Cadastro atualizado', 'ok'); }
  };
}

const CAMPO_NOME = { name: 'nome', crm: 'CRM', cpf: 'CPF', whatsapp: 'WhatsApp', hospital: 'hospital', rqe: 'RQE', estado: 'UF', status_especialidade: 'formação',
  disc: 'DISC', medsimples: 'MedSimples', setores: 'setores', doc_pendente: 'doc. pendente', cobranca: 'cobrança', cobranca_medsimples: 'cobrança MedSimples',
  cobranca2: 'cobrança 2', dt_cobranca_doc: 'dt. cobrança doc.', dt_email_enviado: 'dt. e-mail enviado', dt_resp_hospital: 'dt. resposta hospital', observations: 'observações' };
/** Atualiza campos do médico e registra no histórico (o banco gera a notificação para "Cadastro atualizado"). */
/** Observações editáveis na própria ficha (uso de 04-09/11: 18 de 20 edições da Priscila eram só nas observações). Sai na versão de 16/11. */
const OBS_LIB = 'obs-na-ficha';
function obsEditavel(d) { return !ehLeitura() && (!ehEscalista() || d.created_by === S.user.id) && libLivre(OBS_LIB); }
function bindObs(d) {
  const ta = $('#pv-obs'); if (!ta) return;
  const acoes = $('#pv-obs-acoes'), orig = d.observations || '';
  const crescer = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 320) + 'px'; };
  crescer();
  ta.oninput = () => { crescer(); acoes.style.display = ta.value.trim() !== orig.trim() ? 'flex' : 'none'; };
  $('#pv-obs-desfazer').onclick = () => { ta.value = orig; ta.oninput(); };
  const salvar = async () => {
    const b = $('#pv-obs-salvar'); b.disabled = true; b.textContent = 'Salvando…';
    if (await updateDoctor(d, { observations: ta.value.trim() }, 'Cadastro atualizado: observações')) { toast('Observações salvas', 'ok'); await loadDoctorDetail(); drawMedico(); }
    else { b.disabled = false; b.textContent = 'Salvar observações'; }
  };
  $('#pv-obs-salvar').onclick = salvar;
  ta.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && acoes.style.display !== 'none') { e.preventDefault(); salvar(); } };
}

async function updateDoctor(d, patch, description = 'Cadastro atualizado') {
  const { data, error } = await sb.from('flow_doctors').update(patch).eq('id', d.id).select().single();
  if (error) { toast(friendlyDbError(error, 'Erro ao atualizar'), 'err'); return false; }
  Object.assign(d, data);
  await sb.from('flow_activities').insert({ doctor_id: d.id, type: 'note', description });
  afterDoctorChange();
  return true;
}

function replicate(d) {
  // hospitais onde o mesmo médico (mesmo nome ou CRM) já tem cadastro: aparecem marcados e não deixam replicar (16/11: Carla e Priscila bateram no bloqueio do banco)
  const nm = norm(d.name), crm = digits(d.crm);
  const jaTem = {};
  S.doctors.forEach((x) => { if (x.id !== d.id && (norm(x.name) === nm || (crm.length >= 3 && digits(x.crm) === crm))) jaTem[x.hospital] = x; });
  const opcoes = S.hospitals.filter((h) => h.ativo && h.nome !== d.hospital);
  const livres = opcoes.filter((h) => !jaTem[h.nome]);
  const m = openModal(`
    <div class="modal-head"><div><h2>Replicar cadastro</h2><div class="om-sub">${esc(d.name)}</div></div><button class="x" data-close>✕</button></div>
    <div class="modal-body"><p style="margin-top:0">Será criado um novo cadastro de <b>${esc(d.name)}</b> em outro hospital, mantendo os dados pessoais. O fluxo recomeça em "${esc(stageLabel('aguardando_contato'))}".</p>
      <div class="field"><label>Novo hospital</label><select class="inp" id="rp-h"><option value="">Selecione…</option>${livres.map((h) => `<option>${esc(h.nome)}</option>`).join('')}${opcoes.filter((h) => jaTem[h.nome]).map((h) => `<option disabled>${esc(h.nome)} — já cadastrado (${esc(stageLabel(jaTem[h.nome].stage))})</option>`).join('')}</select></div>
      ${Object.keys(jaTem).length ? `<div class="hint">Já cadastrado em: ${Object.entries(jaTem).map(([h, x]) => `<a href="#" data-rp-abrir="${esc(x.id)}">${esc(h)}</a>`).join(' · ')}</div>` : ''}</div>
    <div class="modal-foot"><button class="btn btn-line" data-close>Cancelar</button><button class="btn btn-primary" id="rp-ok">Replicar</button></div>`, { size: 'sm' });
  $$('[data-rp-abrir]', m.el).forEach((l) => l.onclick = (e) => { e.preventDefault(); const x = S.doctors.find((y) => y.id === l.dataset.rpAbrir); m.close(); if (x) openDoctor(x); });
  if (!livres.length) { $('#rp-ok', m.el).disabled = true; $('#rp-h', m.el).insertAdjacentHTML('afterend', '<div class="hint">Este médico já está cadastrado em todos os hospitais ativos.</div>'); }
  $('#rp-ok', m.el).onclick = async () => {
    const h = $('#rp-h', m.el).value;
    if (!h) return toast('Escolha o hospital.', 'err');
    const copy = {
      name: d.name, cpf: d.cpf, crm: d.crm, estado: d.estado, status_especialidade: d.status_especialidade, setores: d.setores, rqe: d.rqe,
      disc: d.disc, medsimples: d.medsimples, whatsapp: d.whatsapp, hospital: h, stage: 'aguardando_contato', priority: 'rotina',
      sla_hours: stageById('aguardando_contato')?.sla_hours ?? 24,
      proxima_acao: ACAO_POR_ETAPA.aguardando_contato, proxima_data: ymdToday(), proximo_responsavel_id: S.user.id,
      observations: d.observations ? `[Replicado de ${d.hospital}] ${d.observations}` : `Replicado de ${d.hospital}`,
    };
    const { data, error } = await sb.from('flow_doctors').insert(copy).select().single();
    if (error) return toast(friendlyDbError(error, 'Erro ao replicar'), 'err');
    S.doctors.unshift(data); S.docProgress[data.id] = 0;
    await sb.from('flow_activities').insert({ doctor_id: data.id, type: 'stage_change', description: 'Cadastro criado no sistema' });
    toast(`Cadastro replicado para ${h}`, 'ok');
    m.close(); openDoctor(data);
  };
}

/** Quem pode excluir (01/12, decisão do Luiz): administradores e a equipe; o setor Acompanhamento não; Escalas só o que cadastrou.
 *  Toda exclusão pede o motivo e fica no registro de auditoria (Relatórios → Inclusões e exclusões). */
function podeExcluir(d) {
  if (S.isAdmin) return true;
  if (ehLeitura() || !libLivre('excluir-equipe')) return false;
  return !ehEscalista() || d.created_by === S.user.id;
}
async function deleteDoctor(d) {
  const m = openModal(`
    <div class="modal-head"><div><h2>Excluir cadastro</h2><div class="om-sub">${esc(d.name)} · ${esc(d.hospital)}</div></div><button class="x" data-close>✕</button></div>
    <div class="modal-body"><p style="margin-top:0">O cadastro e o histórico deste médico saem do Flow. Use para dado errado ou cadastro repetido. A exclusão fica registrada com o seu nome, a data e o motivo.</p>
      <div class="field"><label>Motivo da exclusão *</label><textarea class="inp" id="dx-motivo" maxlength="500" placeholder="Ex.: cadastro repetido do mesmo médico (o certo está em Retorno Hospital)"></textarea></div></div>
    <div class="modal-foot"><button class="btn btn-line" data-close>Cancelar</button><button class="btn btn-danger" id="dx-ok" disabled>Excluir</button></div>`, { size: 'sm' });
  const t = $('#dx-motivo', m.el), ok = $('#dx-ok', m.el);
  t.oninput = () => { ok.disabled = t.value.trim().length < 5; };
  setTimeout(() => t.focus(), 50);
  ok.onclick = async () => {
    ok.disabled = true; ok.textContent = 'Excluindo…';
    const { error } = await sb.rpc('flow_excluir_medico', { p_id: d.id, p_motivo: t.value.trim() });
    if (error) { ok.disabled = false; ok.textContent = 'Excluir'; return toast(friendlyDbError(error, 'Erro ao excluir'), 'err'); }
    m.close();
    S.doctors = S.doctors.filter((x) => x.id !== d.id);
    toast('Cadastro excluído. A exclusão ficou registrada.', 'ok');
    if (PV.gaveta) { fecharGaveta(); afterDoctorChange(); return; }
    PV.doctor = null; go(PV.back && PV.back !== 'medico' ? PV.back : 'fluxo');
  };
}

// ---------- mensagens / cobranças ----------
function openMessages(single) {
  let channel = 'wa', stage = single ? single.stage : 'aguardando_contato';
  const sel = new Set(single ? [single.id] : []);
  const m = openModal(`
    <div class="modal-head"><h2>${single ? 'Enviar mensagem' : 'Disparar cobranças / avisos'}</h2><button class="x" data-close>✕</button></div>
    <div class="modal-body" id="ms-body"></div>
    <div class="modal-foot"><button class="btn btn-line" data-close>Cancelar</button><button class="btn btn-primary" id="ms-send"></button></div>`, { size: 'lg' });
  const el = m.el;
  let text = single ? fillTemplate(TEMPLATES[single.stage] || TEMPLATES._todos, single) : TEMPLATES[stage];
  const recipients = () => (single ? [single] : S.doctors.filter((d) => !FINAL_STAGES.includes(d.stage) && (stage === '_todos' || d.stage === stage)));
  const draw = () => {
    const list = recipients();
    $('#ms-body', el).innerHTML = `
      <div class="toolbar">
        <span class="tagx">WhatsApp</span>
        ${single ? '' : `<select class="inp" id="ms-stage"><option value="_todos" ${stage === '_todos' ? 'selected' : ''}>Todos os pendentes</option>${S.stages.filter((s) => !FINAL_STAGES.includes(s.id)).map((s) => `<option value="${s.id}" ${s.id === stage ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select>
        <button class="btn btn-line btn-sm" id="ms-all">${sel.size === list.length && list.length ? 'Desmarcar todos' : 'Selecionar todos'}</button>`}
      </div>
      <div class="lbl" style="margin-bottom:6px">Destinatários (${sel.size} de ${list.length})</div>
      <div style="max-height:230px;overflow:auto;border:1px solid var(--border);border-radius:8px;margin-bottom:12px">
        ${list.map((d) => `<label class="doc-row" style="${d.whatsapp || channel === 'mail' ? '' : 'opacity:.5'}"><input type="checkbox" value="${d.id}" ${sel.has(d.id) ? 'checked' : ''}><span class="dn">${esc(d.name)} <span class="muted small">· ${esc(d.hospital)}</span></span>
          ${doctorSla(d).status === 'urgent' ? '<span class="tag r">SLA!</span>' : ''}${d.whatsapp ? '' : '<span class="tag">Sem WhatsApp</span>'}</label>`).join('') || '<div class="empty">Nenhum médico nesta etapa</div>'}
      </div>
      <div class="field"><label>Mensagem · variáveis {nome} {hospital} {especialidade} {crm}</label><textarea class="inp" id="ms-text" style="min-height:110px">${esc(text)}</textarea></div>
      ${channel === 'wa' && sel.size > 1 ? '<div class="alert a small">Cada destinatário abre uma aba do WhatsApp. Se o navegador bloquear, permita pop-ups para este site.</div>' : ''}`;
    $('#ms-send', el).textContent = `Abrir ${sel.size} conversa(s) no WhatsApp`;
    const st = $('#ms-stage', el);
    if (st) st.onchange = (e) => { stage = e.target.value; text = TEMPLATES[stage] || TEMPLATES._todos; sel.clear(); draw(); };
    const all = $('#ms-all', el);
    if (all) all.onclick = () => { if (sel.size === list.length) sel.clear(); else list.forEach((d) => sel.add(d.id)); draw(); };
    $$('.doc-row input', el).forEach((c) => c.onchange = () => { c.checked ? sel.add(c.value) : sel.delete(c.value); $('#ms-send', el).textContent = `Abrir ${sel.size} conversa(s) no WhatsApp`; });
    $('#ms-text', el).oninput = (e) => { text = e.target.value; };
  };
  draw();
  $('#ms-send', el).onclick = async () => {
    if (!sel.size) return toast('Selecione pelo menos um médico.', 'err');
    if (!text.trim()) return toast('Escreva uma mensagem.', 'err');
    let sent = 0, skipped = 0;
    const done = [];
    for (const id of sel) {
      const d = S.doctors.find((x) => x.id === id) || single;
      const msg = fillTemplate(text, d);
      // o Flow só abre a conversa com a mensagem pronta; quem envia é a pessoa, no WhatsApp. O histórico diz exatamente isso.
      if (!d.whatsapp) { skipped++; continue; }
      window.open(waLink(d.whatsapp, msg), '_blank');
      sent++; done.push(d);
    }
    if (done.length) await sb.from('flow_activities').insert(done.map((d) => ({ doctor_id: d.id, type: 'cobranca', description: 'WhatsApp aberto para cobrança (mensagem pronta; o envio é confirmado no WhatsApp)' })));
    if (sent) toast(`${sent} conversa(s) aberta(s) no WhatsApp com a mensagem pronta. Aperte enviar em cada uma.`, 'ok');
    if (skipped) toast(`${skipped} médico(s) sem WhatsApp cadastrado.`, 'err');
    m.close();
  };
}
