'use strict';
/* Cadastro de pessoas e perfis, só para o Coordenador. Carregado antes do app.js.
   As listas do app.js são o ponto de partida; o que for cadastrado (loja "pes") prevalece sobre elas. */
const PERFIS = { g: 'Gestão', c: 'Consultor', m: 'Mentor educacional', a: 'Auditor' };
const CARGOS = ['Coordenador', 'Administrativo', 'Interlocutor operacional', 'Gestão'];
const DONO = 'José Ubiratan'; // sempre continua Coordenador, para ninguém ficar sem acesso ao cadastro
let basePes = null;
/* Entrada pelo e-mail. O código é público: aqui ficam só resumos (SHA-256) dos e-mails, nunca o endereço.
   Não há servidor nem senha: isto identifica a pessoa, mas não prova que o e-mail é dela. */
const RESUMO_MAIL = {
  'José Ubiratan': 'f2fe8f30eedc4132943e4a3e51880ccb43a5c6e6b62378d50b69c24696733ad9',
  'Yulla Aguiar': '2f04af5a9524610846bd446d68d3e52dc5cc5bcee14ba3b61aaeb983d2f11c51',
  'Flávio Moura': 'cf590320ec167d053e610333c19f6c66670e4e64d5ea33e6475cef4c83ea576e',
  'Antônio Neto': '0160c9d6aac470b607bafcd891c116b9c07b3373c49f81e8c787406e6924900c',
  'Alexandra Ribeiro': 'd9147323ec5c20994893f95a2f070ffd74f36a07a1981c17f6a876dec872f6fe',
  'Gabriel Sabino': '291f54feaedd7aab6f5e5dd33fdb34c95a2f3ab1ff5f478373ab2b38e29f07c8',
  'Paulo Pires': 'ac9442dfcb1dd877d5d6268e768653f3965bbea88b2188fba288a116ea476b9b',
  'Michell Morais': '71c37b5c25e7b3568171538a2c04c91231e257b8e28bdee9cdedee643a2a21ae',
  'Antônio Junior': 'ec649403068aca8c4f89210da3e024da78cc3e5b50088cd34621079177c63b05',
  'José Roberto': '412285e84744c64471dd9fd9fc42f0603649e2b728e2b62302bcdb68cbcfff8a',
  'Willams': '63f3b0f8c8c57b9fb581a50a5c1f109d6f2d67aef895ac790508dc91e962ea81'
};
let entrando = '';
const limpaMail = s => String(s || '').trim().toLowerCase();
const resumo = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('campo-consultoria:' + limpaMail(s))))].map(b => b.toString(16).padStart(2, '0')).join('');
async function donoDoMail(m) { const r = await resumo(m); return pessoas().find(p => { const g = regPes(p.nome)?.email; return g ? limpaMail(g) === limpaMail(m) : RESUMO_MAIL[p.nome] === r; }); }
const mailsPes = () => ({ ...Object.fromEntries([...E.pes.values()].filter(p => p.ativo && p.email).map(p => [p.nome, p.email])), ...(E.cfg.mails || {}) });
function telaEntrada() {
  const p = entrando && pessoas().find(x => x.nome === entrando && x.ativo), cx = c => `${capa('Plano de trabalho, visitas e horas da consultoria')}<section class="c">${c}</section>`;
  if (!p) return cx(`<h2>Entrar</h2><form id="fMailIn" style="display:grid;gap:14px"><label>Seu e-mail do SENAI<input name="email" type="email" required maxlength="120" autocomplete="email" inputmode="email" autocapitalize="none" placeholder="nome@senai-pi.com.br"></label><p class="nota er" id="erro" hidden></p><button class="p">Entrar</button></form>`) + '<section class="c"><p class="m">Seu e-mail não foi reconhecido? Peça o arquivo da equipe ao Coordenador.</p><button data-a="importar">Receber arquivo da equipe</button></section>';
  const campo = p.perfis.some(k => 'cm'.includes(k)), ini = 'cm'.includes(p.perfis[0]);
  return cx(`<h2>Olá, ${esc(p.nome)}</h2><form id="fIni" style="display:grid;gap:14px"><label>Perfil<select name="perfil">${p.perfis.map(k => `<option value="${k}:${esc(p.nome)}">${esc(PERFIS[k] + (k === 'g' && p.cargo && p.cargo !== 'Gestão' ? ' · ' + p.cargo : ''))}</option>`).join('')}</select></label>${campo ? `<div id="gpsBox" ${ini ? '' : 'hidden'} style="display:grid;gap:14px"><div class="nota in">Ao iniciar e encerrar uma visita, o app pode registrar o local pelo GPS, para comprovar a visita. A posição é lida só nesses momentos, fica neste aparelho e segue para a coordenação quando você enviar seu arquivo.</div><label class="ck"><input type="checkbox" name="gps" ${E.cfg.gpsOk ? 'checked' : ''}> Aceito registrar minha localização nas visitas</label></div>` : '<span id="gpsBox" hidden></span>'}<button class="p">Começar</button><button type="button" class="t" data-a="outroMail">Usar outro e-mail</button></form>`);
}
async function entraMail(f) {
  const m = limpaMail(f.elements.email.value), p = await donoDoMail(m);
  if (!p) return erro('E-mail não encontrado na equipe. Confira o endereço.'); if (!p.ativo) return erro('Este acesso está desativado. Fale com o Coordenador.'); entrando = p.nome; desenha();
}
const coordenador = () => coord() && GESTAO[E.cfg.gestor] === 'Coordenador';
const limitado = () => !!(SEM_ACESSO[quem()] || SO_ACESSO[quem()]);
const idPes = n => 'pes:' + slug(n);
const regPes = n => E.pes.get(idPes(n));

function aplicaPes() {
  if (!basePes) basePes = JSON.parse(JSON.stringify({ c: CONSULTORES, g: GESTAO, m: MENTORES, a: AUDITORES, sem: SEM_ACESSO, so: SO_ACESSO }));
  const troca = (alvo, o) => { for (const k of Object.keys(alvo)) delete alvo[k]; Object.assign(alvo, JSON.parse(JSON.stringify(o))); };
  troca(CONSULTORES, basePes.c); troca(GESTAO, basePes.g); troca(SEM_ACESSO, basePes.sem); troca(SO_ACESSO, basePes.so); MENTORES.splice(0, Infinity, ...basePes.m); AUDITORES.splice(0, Infinity, ...basePes.a);
  for (const p of E.pes.values()) {
    const n = p.nome, tira = l => { const i = l.indexOf(n); if (i >= 0) l.splice(i, 1); }; delete CONSULTORES[n]; delete GESTAO[n]; delete SEM_ACESSO[n]; delete SO_ACESSO[n]; tira(MENTORES); tira(AUDITORES);
    if (p.so?.length) SO_ACESSO[n] = p.so; if (!p.ativo) continue;
    if (p.perfis.includes('g')) GESTAO[n] = p.cargo || 'Gestão'; if (p.perfis.includes('c')) CONSULTORES[n] = basePes.c[n] || []; if (p.perfis.includes('m')) MENTORES.push(n); if (p.perfis.includes('a')) AUDITORES.push(n);
  }
}
// se a pessoa perdeu o perfil que está em uso neste aparelho, volta para a escolha de perfil; os dados ficam
function conferePerfil() {
  const t = { coordenacao: 'g', mentor: 'm', auditor: 'a', consultor: 'c' }[E.cfg.modo], p = t && regPes(quem()); if (p && !(p.ativo && p.perfis.includes(t))) E.cfg.modo = '';
  if (E.cfg.modo && E.cfg.entrou !== quem()) E.cfg.modo = ''; // quem já usava uma versão sem e-mail entra uma vez
}
function pessoas() {
  const m = new Map(), poe = (n, t) => { if (!m.has(n)) m.set(n, { nome: n, perfis: [], ativo: true, cargo: GESTAO[n] || '', novo: false }); m.get(n).perfis.push(t); };
  Object.keys(GESTAO).forEach(n => poe(n, 'g')); Object.keys(CONSULTORES).forEach(n => poe(n, 'c')); MENTORES.forEach(n => poe(n, 'm')); AUDITORES.forEach(n => poe(n, 'a'));
  for (const p of E.pes.values()) if (!p.ativo) m.set(p.nome, { ...p }); return [...m.values()].sort((a, b) => b.ativo - a.ativo || a.nome.localeCompare(b.nome, 'pt-BR'));
}
const programasDe = n => SO_ACESSO[n] ? programas().filter(p => SO_ACESSO[n].some(x => slug(x) === slug(p))) : programas().filter(p => !(SEM_ACESSO[n] || []).some(x => slug(x) === slug(p)));
function verPessoas() {
  if (!coordenador()) return; const l = pessoas();
  folha(`<div class="cx">${cab('Equipe e perfis')}<button class="p" data-a="novaPes">+ Cadastrar pessoa</button><button data-a="enviaEquipe">Enviar equipe aos aparelhos</button><p class="m">Quem você cadastrar só aparece na lista dos outros aparelhos depois que a pessoa abrir o arquivo da equipe neles.</p>${l.map(p => { const pr = programasDe(p.nome); return `<button class="c" data-a="editaPes" data-n="${esc(p.nome)}"><span class="li"><b>${esc(p.nome)}</b>${p.ativo ? '' : '<span class="et at">Desativado</span>'}</span><span class="m">${esc(p.perfis.map(k => PERFIS[k] + (k === 'g' && p.cargo ? ', ' + p.cargo : '')).join(' · '))}${pr.length < programas().length ? '<br>Só ' + esc(pr.join(', ')) : ''}</span></button>`; }).join('')}</div>`);
}
function formPessoa(nome = '') {
  if (!coordenador()) return; const p = pessoas().find(x => x.nome === nome) || { nome: '', perfis: [], ativo: true, cargo: '' }, dono = nome === DONO, pr = nome ? programasDe(nome) : programas(), ck = (n, v, t, on, x = '') => `<label class="ck w"><input type="checkbox" name="${n}" value="${esc(v)}" ${on ? 'checked' : ''} ${x}> ${esc(t)}</label>`;
  folha(`<form id="fPes" data-n="${esc(nome)}">${cab(nome ? 'Editar pessoa' : 'Cadastrar pessoa')}<label>Nome e sobrenome *<input name="nome" required maxlength="60" value="${esc(nome)}" ${nome ? 'readonly' : ''}></label><label>E-mail ${nome ? '' : '*'}<input name="email" type="email" maxlength="120" autocapitalize="none" ${nome ? '' : 'required'} value="${esc(regPes(nome)?.email)}"></label>${RESUMO_MAIL[nome] && !regPes(nome)?.email ? '<p class="m">Já tem e-mail de acesso. Preencha só para trocar.</p>' : ''}${nome ? '<p class="m">Para mudar o nome, desative esta pessoa e cadastre outra. Assim o histórico não se perde.</p>' : ''}
  <section class="c"><h2>Perfis *</h2><p class="m">Pode marcar mais de um.</p>${Object.entries(PERFIS).map(([k, t]) => ck('perfil', k, t, p.perfis.includes(k), dono && k === 'g' ? 'disabled' : '')).join('')}<label id="cargoPes">Função na Gestão<select name="cargo" ${dono ? 'disabled' : ''}>${op(CARGOS, p.cargo || 'Gestão')}</select></label><p class="m">Só quem tem a função Coordenador cadastra pessoas.</p></section>
  <section class="c"><h2>Programas que pode ver *</h2>${programas().map(x => ck('prog', x, x, pr.includes(x), dono ? 'disabled' : '')).join('')}</section>${dono ? '' : ck('ativo', '1', 'Ativo: aparece na lista de perfis', p.ativo)}<p class="nota er" id="erro" hidden></p><button class="p">Salvar pessoa</button></form>`);
  ajustaPes($('#fPes'));
}
const ajustaPes = f => { $('#cargoPes').hidden = ![...f.querySelectorAll('[name=perfil]')].some(x => x.value === 'g' && x.checked); };
async function salvaPessoa(f) {
  if (!coordenador()) return erro('Só o Coordenador cadastra pessoas.');
  const marc = n => [...f.querySelectorAll(`[name=${n}]`)].filter(x => x.checked).map(x => x.value), velho = f.dataset.n, dono = velho === DONO, nome = velho || f.elements.nome.value.replace(/[:|]/g, ' ').trim().replace(/\s+/g, ' '), perfis = marc('perfil'), so = marc('prog');
  if (!velho && !/^\S{2,}( \S+)+$/.test(nome)) return erro('Informe nome e sobrenome.');
  if (!velho && pessoas().some(p => slug(p.nome) === slug(nome))) return erro('Esta pessoa já está cadastrada. Procure na lista, inclusive entre os desativados.');
  if (!perfis.length) return erro('Marque pelo menos um perfil.'); if (!so.length) return erro('Marque pelo menos um programa.');
  const email = limpaMail(f.elements.email.value); if (email ? !mailOk(email) : !RESUMO_MAIL[nome]) return erro('Informe um e-mail válido: é por ele que a pessoa entra.');
  if (email) { const q = await donoDoMail(email); if (q && q.nome !== nome) return erro(`Este e-mail já é de ${q.nome}.`); }
  const todos = so.length === programas().length;
  await gravar({ pes: [{ id: idPes(nome), nome, email, perfis, cargo: perfis.includes('g') ? (dono ? 'Coordenador' : f.elements.cargo.value) : '', so: todos ? [] : so, ativo: dono || marc('ativo').length > 0, upd: new Date().toISOString() }] });
  desenha(); verPessoas(); aviso('Pessoa salva. Agora envie a equipe aos aparelhos.');
}
const pesOk = x => x && typeof x.nome === 'string' && x.nome.length <= 60 && x.id === idPes(x.nome) && Array.isArray(x.perfis) && x.perfis.every(k => k in PERFIS) && (!x.so || Array.isArray(x.so)) && typeof x.ativo === 'boolean' && (!x.email || mailOk(x.email)) && !isNaN(Date.parse(x.upd)) && (x.nome !== DONO || (x.ativo && x.perfis.includes('g')));
const listaPes = () => [...E.pes.values()];
async function enviaEquipe() {
  if (!E.pes.size && !listaMetas().length) return aviso('A equipe ainda é a original e não há metas: nada novo para enviar.');
  const txt = JSON.stringify({ app: 'campo-bp', versao: 1, tipo: 'equipe', consultor: '', geradoEm: new Date().toISOString(), emp: [], vis: [], pes: listaPes(), rec: listaMetas() }), nome = `Equipe_${hoje()}.txt`, arq = new File([txt], nome, { type: 'text/plain' });
  if (navigator.canShare?.({ files: [arq] })) { try { await navigator.share({ files: [arq], title: nome }); } catch (e) { if (e.name === 'AbortError') return aviso('Envio cancelado.'); baixa(nome, txt, 'text/plain'); } } else baixa(nome, txt, 'text/plain');
  aviso('Arquivo gerado. No outro aparelho: tela Entrar > Receber arquivo da equipe. Para a Gestão ver as metas: Mais > Importar arquivos.');
}
const ACOES_PES = { outroMail: () => { entrando = ''; desenha(); }, pessoas: () => verPessoas(), novaPes: () => formPessoa(), editaPes: d => formPessoa(d.n), enviaEquipe };
