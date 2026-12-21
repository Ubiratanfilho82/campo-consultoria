'use strict';
/* Auditoria, sininho e previsão de pagamento. Carregado antes do app.js e usa as funções dele.
   Cada passo é um registro próprio (loja "aud") que nunca é alterado: a situação sai do último passo,
   por isso os arquivos do consultor, do auditor e da Gestão podem ser importados em qualquer ordem. */
const AUDITADOS = ['B+P'];            // programas em que o atendimento só conclui depois da auditoria
const DIAS_AUDITORIA = 15;            // dias corridos, contados de cada envio
const DIAS_UTEIS_DN = 5;              // dias úteis, contados da conformidade
const ASSESSORIA_BMP = 4;             // horas de assessoria educacional, apropriadas em Educação
const AUD = 'Em auditoria', PEND = 'Pendência na auditoria';
const ACOES_AUD = { enviado: 'Enviado para auditoria', devolvido: 'Devolvido com pendência', conforme: 'Tudo em conforme', dn: 'Enviado ao Departamento Nacional', pago: 'Pagamento recebido' };

const auditor = () => E.cfg.modo === 'auditor';
const leitor = () => coord() || auditor(); // veem o cadastro e as visitas, mas não alteram
const auditavel = e => AUDITADOS.includes(e?.programa);
const passos = id => [...E.aud.values()].filter(a => a.emp === id).sort((a, b) => a.t.localeCompare(b.t));
function estado(id) {
  const l = passos(id), u = l.filter(a => ['enviado', 'devolvido', 'conforme'].includes(a.acao)).pop(); if (!u) return null;
  const d = k => l.filter(a => a.acao === k && a.t > u.t).pop(); return { u, l, dn: u.acao === 'conforme' ? d('dn') : null, pago: u.acao === 'conforme' ? d('pago') : null };
}
const SIT_AUD = { enviado: AUD, devolvido: PEND, conforme: 'Concluída' };
// a situação do atendimento segue a auditoria em qualquer aparelho, mesmo que chegue um cadastro mais antigo
function aplicaAud() {
  for (const id of new Set([...E.aud.values()].map(a => a.emp))) {
    const e = E.emp.get(id), s = estado(id); if (!e || !s) continue; const sit = SIT_AUD[s.u.acao], fim = s.u.acao === 'conforme' ? s.u.data : '';
    if (e.situacao !== sit || (e.dataFim || '') !== fim) E.emp.set(id, { ...e, situacao: sit, dataFim: fim });
  }
}
// feriados de um dia contam como não úteis; o recesso da equipe NÃO suspende o prazo do Departamento Nacional
const feriado = d => /-(12-25|01-01)$/.test(d) || FOLGAS.some(([i, f]) => i === f && d === i);
function maisUteis(d, n) { while (n > 0) { d = maisDias(d, 1); if (deDia(d).getDay() % 6 && !feriado(d)) n--; } return d; }
const prazoAud = s => maisDias(s.u.data, DIAS_AUDITORIA), prazoDN = s => maisUteis(s.u.data, DIAS_UTEIS_DN);

// prazos da auditoria, somados aos do atendimento; "dono" é quem precisa agir
function prazosAud(e, poe, l) {
  if (!auditavel(e)) return; const s = estado(e.id);
  if (!s) { if (e.situacao === EXEC && num(e.horasPrev) && !saldo(e).resta) l.push({ txt: 'Horas concluídas: enviar para auditoria', cor: 'at', n: 0, aud: 1, dono: 'consultor' }); return; }
  const marca = f => { const n = l.length; f(); Object.assign(l[n], { aud: 1, dono: 'auditor' }); };
  if (s.u.acao === 'enviado') marca(() => poe('Fazer a auditoria', prazoAud(s)));
  else if (s.u.acao === 'devolvido') l.push({ txt: 'Corrigir pendência da auditoria', cor: 'er', n: 0, aud: 1, dono: 'consultor' });
  else if (!s.dn && !s.pago) marca(() => poe('Enviar ao Departamento Nacional', prazoDN(s)));
}

/* ---------- previsão de pagamento: mês seguinte à conformidade ---------- */
function previsao(e) {
  if (!auditavel(e) || !contratada(e)) return null; const s = estado(e.id), h0 = hoje(), nunca = d => d < h0 ? h0 : d, mais1 = d => maisMes(d.slice(0, 7), 1);
  if (s?.pago) return { fim: s.u.data, mes: s.pago.data.slice(0, 7), pago: s.pago.data, base: 'pagamento recebido' };
  if (s?.u.acao === 'conforme') return { fim: s.u.data, mes: mais1(s.u.data), base: 'auditoria em conforme' };
  if (s) { const f = s.u.acao === 'enviado' ? nunca(prazoAud(s)) : maisDias(h0, DIAS_AUDITORIA); return { fim: f, mes: mais1(f), base: s.u.acao === 'enviado' ? 'prazo da auditoria' : 'pendência corrigida hoje e nova auditoria' }; }
  if (e.situacao === FIM) { const f = e.dataFim || h0; return { fim: f, mes: mais1(f), base: 'data da conclusão' }; }
  const sd = saldo(e), ag = visEmp(e.id).filter(v => consultoria(v) && v.status === 'Planejado' && !v.fim && v.data >= h0).map(v => v.data).sort().pop(); let t = '', base = '';
  if (num(e.horasPrev) && !sd.resta) { t = h0; base = 'horas concluídas, falta enviar para auditoria'; }
  else if (num(e.horasPrev) && !sd.agendar && ag) { t = ag; base = 'última visita agendada'; }
  else { const ini = e.dataInicio || (e.dataAceite && nunca(maisDias(e.dataAceite, DIAS_INICIAR))); t = ini ? final({ ...e, dataInicio: ini }).max : ''; base = 'prazo final do atendimento'; }
  if (!t) return null; const f = maisDias(nunca(t), DIAS_AUDITORIA); return { fim: f, mes: mais1(f), base };
}
const mesCurto = m => m.slice(5) + '/' + m.slice(0, 4);
function blocoPrevisao() {
  const l = emps().filter(e => auditavel(e) && contratada(e)).map(e => ({ e, p: previsao(e), v: receita(e).prev })); if (!l.length) return '';
  const ab = l.filter(x => x.p && !x.p.pago), pg = l.filter(x => x.p?.pago), sem = l.filter(x => !x.p), sv = l.filter(x => x.p && !x.v), at = hoje().slice(0, 7), ms = [...new Set(ab.map(x => x.p.mes))].sort();
  return `<section class="c"><h2>Previsão de pagamento (${AUDITADOS.join(', ')})</h2>${ms.length ? ms.map(m => { const k = ab.filter(x => x.p.mes === m); return `<details><summary><span class="li"><b>${mesCurto(m)}</b><span>${m < at ? '<span class="et er">atrasado</span> ' : ''}${k.length} atend. · <b>${reais(cent(soma(k, x => x.v)))}</b></span></span></summary>${k.map(x => `<button class="c" data-a="empresa" data-id="${esc(x.e.id)}"><span class="li"><b>${esc(x.e.nome)}</b><span>${x.v ? reais(x.v) : 'sem valor'}</span></span><span class="m">${esc(x.e.situacao)} · conclusão ${x.e.situacao === FIM ? '' : 'prevista '}${br(x.p.fim)} · base: ${esc(x.p.base)}</span></button>`).join('')}</details>`; }).join('') : '<p class="m">Nenhum pagamento a receber.</p>'}
  <div class="ns din"><div><b>${reais(cent(soma(ab, x => x.v)))}</b><span>a receber</span></div><div><b>${reais(cent(soma(pg, x => x.v)))}</b><span>já recebido (${pg.length})</span></div></div><p class="m">Pagamento no mês seguinte à auditoria em conforme. Antes disso, é estimativa: fim das horas + ${DIAS_AUDITORIA} dias de auditoria.${sem.length ? ` ${sem.length} atendimento(s) sem data para prever.` : ''}${sv.length ? ` ${sv.length} sem valor informado.` : ''}</p></section>`;
}

/* ---------- telas ---------- */
const podeEnviarAud = e => E.cfg.modo === 'consultor' && auditavel(e) && [EXEC, PEND].includes(e.situacao);
const botoesAud = e => {
  const s = estado(e.id), b = (a, t, p = '') => `<button class="${p}" data-a="passoAud" data-k="${a}" data-id="${esc(e.id)}">${t}</button>`;
  return [podeEnviarAud(e) && b('enviado', s ? 'Enviar de novo para auditoria' : 'Enviar para auditoria', 'p'),
    auditor() && s?.u.acao === 'enviado' && b('conforme', 'Tudo em conforme', 'p') + b('devolvido', 'Devolver com pendência'),
    auditor() && s?.u.acao === 'conforme' && !s.dn && b('dn', 'Já enviei ao Departamento Nacional', 'p'),
    coord() && s?.u.acao === 'conforme' && !s.pago && b('pago', 'Registrar pagamento', 'p'),
    s && !mentor() && `<button data-a="msgAud" data-id="${esc(e.id)}">Enviar arquivo e mensagem</button>`].filter(Boolean).join('');
};
function blocoAud(e) {
  if (!auditavel(e) || ![EXEC, AUD, PEND, FIM].includes(e.situacao)) return ''; const s = estado(e.id), p = previsao(e), bt = botoesAud(e);
  return `<section class="c"><h2>Auditoria</h2>${s ? s.l.slice().reverse().map(a => `<p><b>${br(a.data)}</b> · ${esc(ACOES_AUD[a.acao] || a.acao)}<br><span class="m">${esc(a.por)}${a.txt ? ': ' + esc(a.txt) : ''}</span></p>`).join('') : '<p class="m">Ainda não enviado. Ao terminar as horas, o consultor envia para auditoria.</p>'}${s ? prazosAudTxt(e) : ''}${p && !auditor() ? `<p class="m">${p.pago ? 'Pago em ' + br(p.pago) : `Pagamento previsto para ${mesCurto(p.mes)} (${esc(p.base)}).`}</p>` : ''}${bt ? `<div class="bt">${bt}</div>` : ''}</section>`;
}
const prazosAudTxt = e => prazos(e).filter(p => p.aud).map(p => `<span>${textoPrazo(p)}</span>`).join('');
function telaAuditoria() {
  const l = emps().map(e => ({ e, s: estado(e.id) })).filter(x => x.s), ord = f => (a, b) => f(a.s).localeCompare(f(b.s));
  const g = (t, k, v) => `<h2>${t} (${k.length})</h2>${k.length ? k.map(({ e, s }) => `<button class="c" data-a="empresa" data-id="${esc(e.id)}"><span class="li"><b>${esc(e.nome)}</b><span class="et">${e.idSgt ? 'SGT ' + esc(e.idSgt) : 'sem ID SGT'}</span></span><span class="m">${esc([prog(e), e.cidade, e.consultor].filter(Boolean).join(' · '))}</span>${s.u.acao === 'devolvido' ? `<span class="m">Devolvido em ${br(s.u.data)}: ${esc(s.u.txt)}</span>` : prazosAudTxt(e)}${s.dn ? `<span class="m">Enviado ao DN em ${br(s.dn.data)}</span>` : ''}</button>`).join('') : vazio(v)}`;
  return `<button class="p" data-a="importar">Receber atendimentos</button>${g('A auditar', l.filter(x => x.s.u.acao === 'enviado').sort(ord(prazoAud)), 'Nada para auditar. Quando o consultor mandar o arquivo, toque em Receber atendimentos.')}${g('Enviar ao Departamento Nacional', l.filter(x => x.s.u.acao === 'conforme' && !x.s.dn).sort(ord(prazoDN)), 'Nada a enviar.')}${g('Com o consultor, para corrigir', l.filter(x => x.s.u.acao === 'devolvido'), 'Nenhuma pendência.')}${g('Já enviados', l.filter(x => x.s.dn), 'Nenhum ainda.')}`;
}
const maisAuditor = () => `<section class="c"><h2>Atendimentos</h2><p class="m">Abra aqui o arquivo Auditoria que o consultor mandar.</p><button class="p" data-a="importar">Receber atendimentos</button></section><section class="c"><h2>Enviar à Gestão</h2><p class="m">Gera um arquivo com todos os pareceres, prazos e envios ao Departamento Nacional. Serve também como cópia de segurança.</p><button data-a="enviar">Enviar meu arquivo</button></section><section class="c"><h2>Perfil</h2><p>${esc(quem())} · ${esc(papel())}</p><button data-a="perfil">Trocar perfil</button></section>`;

/* ---------- registrar um passo e avisar quem precisa ---------- */
const PERG = { enviado: 'Enviar para auditoria', devolvido: 'Devolver com pendência', conforme: 'Tudo em conforme', dn: 'Envio ao Departamento Nacional', pago: 'Registrar pagamento' };
function formPasso(id, k) {
  const e = E.emp.get(id), s = estado(id), re = k === 'enviado' && s, obr = k === 'devolvido' || re;
  if (k === 'enviado') { const f = saldo(e).resta; if (!num(e.horasPrev)) return aviso('Informe as horas previstas antes de enviar.'); if (f) return aviso(`Ainda faltam ${h(f)} de consultoria. Registre as horas antes de enviar.`); if (!e.idSgt) { formEmpresa(e); return erro('Informe o ID SGT: o auditor precisa dele para localizar o atendimento.'); } }
  folha(`<form id="fAud" data-id="${esc(id)}" data-k="${k}">${cab(re ? 'Enviar de novo para auditoria' : PERG[k])}<p><b>${esc(e.nome)}</b><br><span class="m">${esc([e.idSgt && 'SGT ' + e.idSgt, prog(e), e.consultor].filter(Boolean).join(' · '))}</span></p>${re ? `<p class="nota">Pendência: ${esc(s.u.txt)}</p>` : ''}
  <label>Data *<input type="date" name="data" required max="${hoje()}" value="${hoje()}"></label><label>${k === 'devolvido' ? 'Qual é a pendência? *' : re ? 'O que foi corrigido? *' : 'Observação'}<textarea name="txt" maxlength="1500" ${obr ? 'required' : ''}></textarea></label>
  ${k === 'enviado' && temAssessoria(e) ? `<label class="ck"><input type="checkbox" name="ass"> A assessoria educacional (${ASSESSORIA_BMP} h) foi concluída pelo mentor</label>` : ''}${k === 'enviado' ? `<p class="nota in">O auditor tem ${DIAS_AUDITORIA} dias corridos para fazer a auditoria.</p>` : k === 'conforme' ? `<p class="nota in">O atendimento passa a Concluída. Depois você tem ${DIAS_UTEIS_DN} dias úteis para enviar ao Departamento Nacional.</p>` : ''}<p class="nota er" id="erro" hidden></p><button class="p">Confirmar</button></form>`);
}
async function salvaPasso(f) {
  const d = Object.fromEntries(new FormData(f)), id = f.dataset.id, k = f.dataset.k, e = E.emp.get(id), l = passos(id), u = l[l.length - 1], txt = d.txt.trim();
  if (!/^\d{4}-\d\d-\d\d$/.test(d.data)) return erro('Informe a data.'); if (d.data > hoje()) return erro('A data não pode ser futura.'); if (u && d.data < u.data) return erro(`A data não pode ser antes do passo anterior (${br(u.data)}).`);
  if (f.elements.txt.required && !txt) return erro('Preencha o texto.'); if (f.elements.ass && !f.elements.ass.checked) return erro('A assessoria educacional precisa estar concluída antes da auditoria.');
  const t = new Date(Math.max(Date.now(), u ? Date.parse(u.t) + 1 : 0)).toISOString();
  await gravar({ aud: [{ id: novoId(), emp: id, consultor: e.consultor, programa: e.programa, acao: k, data: d.data, txt, por: quem(), t, upd: t }] }); desenha(); formMsg(id); aviso('Registrado neste aparelho. Agora envie o arquivo.');
}
function textoAud(e) {
  const s = estado(e.id), a = s.l[s.l.length - 1], cab1 = `ID SGT ${e.idSgt || 'não informado'} - ${e.nome}`;
  return { enviado: { para: 'Auditor', txt: `Auditoria B+P\n${cab1}\nConsultor: ${e.consultor}\nHoras concluídas em ${br(a.data)}. O prazo da auditoria é de ${DIAS_AUDITORIA} dias: até ${br(prazoAud(s))}.${a.txt ? '\n' + a.txt : ''}` },
    devolvido: { para: `${e.consultor} e Gestão`, txt: `Auditoria B+P: pendência\n${cab1}\n${a.txt}\nCorrija e envie de novo pelo app.` },
    conforme: { para: `${e.consultor}, mentor e Gestão`, txt: `Auditoria B+P: tudo em conforme\n${cab1}\nConcluído em ${br(s.u.data)}. Envio ao Departamento Nacional até ${br(prazoDN(s))}.` },
    dn: { para: `Gestão e ${e.consultor}`, txt: `Auditoria B+P: enviado ao Departamento Nacional em ${br(a.data)}\n${cab1}` },
    pago: { para: e.consultor, txt: `B+P: pagamento recebido em ${br(a.data)}\n${cab1}` } }[a.acao];
}
function formMsg(id) {
  const e = E.emp.get(id), m = textoAud(e);
  folha(`<div class="cx">${cab('Avisar: ' + esc(m.para))}<p class="m">O aviso só chega ao outro perfil quando a pessoa recebe este arquivo e abre no app em Mais > Receber ou Importar.</p><label>Mensagem<textarea id="txAud" readonly style="min-height:150px">${esc(m.txt)}</textarea></label><div class="bt"><button class="p" data-a="mandaAud" data-id="${esc(id)}">Enviar arquivo e mensagem</button><button data-a="copiaAud">Copiar mensagem</button></div><button class="t" data-a="empresa" data-id="${esc(id)}">Voltar à empresa</button></div>`);
}
// o auditor recebe só o necessário: sem contato, observações nem localização
function pacoteAud(ids) {
  const vs = [...E.vis.values()].filter(v => ids.includes(v.emp) && !v.del).map(({ ini, fim, proximo, ...v }) => ({ ...v, ini: ini && { t: ini.t }, fim: fim && { t: fim.t } }));
  return JSON.stringify({ app: 'campo-bp', versao: 1, tipo: 'auditoria', consultor: E.cfg.consultor, geradoEm: new Date().toISOString(), emp: ids.map(i => E.emp.get(i)).filter(Boolean).map(({ contato, cargo, telefone, email, endereco, obs, loc, ...e }) => ({ ...e, dataAssessoria: iniAss(e) })), vis: vs, prod: [], aud: [...E.aud.values()].filter(a => ids.includes(a.emp)) });
}
const audOk = x => x && [x.id, x.emp, x.consultor, x.por, x.txt].every(s => typeof s === 'string') && x.acao in ACOES_AUD && /^\d{4}-\d\d-\d\d$/.test(x.data) && !isNaN(Date.parse(x.t)) && !isNaN(Date.parse(x.upd));

/* ---------- sininho ---------- */
const meuPapel = () => auditor() ? 'auditor' : mentor() ? 'mentor' : coord() ? 'gestao' : 'consultor';
function notificacoes() {
  const p = meuPapel(), agir = [], saber = [];
  for (const e of emps()) {
    for (const x of prazos(e)) { const meuX = p === 'auditor' ? x.dono === 'auditor' : p === 'mentor' ? !x.aud : p === 'gestao' ? x.cor === 'er' : x.dono !== 'auditor'; if (meuX && (x.cor || x.dono === 'auditor')) agir.push({ e, x }); else if (x.aud) saber.push({ e, x }); }
    const s = estado(e.id), pv = s?.u.acao === 'conforme' && previsao(e); if (!pv || auditor()) continue;
    if (coord() && !pv.pago && pv.mes <= hoje().slice(0, 7)) agir.push({ e, x: { txt: `Pagamento previsto para ${mesCurto(pv.mes)}: confirmar recebimento`, cor: 'at', n: 0 } });
    else if (faltam(pv.pago || s.u.data) >= -45) saber.push({ e, x: { txt: pv.pago ? `Pago em ${br(pv.pago)}` : `Conforme em ${br(s.u.data)}, pagamento previsto para ${mesCurto(pv.mes)}`, cor: 'ok' } });
  }
  return { agir: agir.sort((a, b) => a.x.n - b.x.n), saber };
}
const sino = () => { const n = notificacoes().agir.length; return `<button id="sino" data-a="sino" aria-label="Notificações: ${n} para resolver"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.500 2h-15zM10 21h4"/></svg>${n ? `<b>${n > 99 ? '99+' : n}</b>` : ''}</button>`; };
function verSino() {
  const { agir, saber } = notificacoes(), c = ({ e, x }) => `<button class="c" data-a="empresa" data-id="${esc(e.id)}"><b>${esc(e.nome)}</b><span class="m">${esc([e.idSgt && 'SGT ' + e.idSgt, prog(e), leitor() || mentor() ? e.consultor : ''].filter(Boolean).join(' · '))}</span><span>${textoPrazo(x)}</span>${x.txt.startsWith('Corrigir') ? `<span class="m">${esc(estado(e.id).u.txt)}</span>` : ''}</button>`;
  folha(`<div class="cx">${cab('Notificações')}<h2>Para resolver (${agir.length})</h2>${agir.length ? agir.map(c).join('') : vazio('Nada pendente.')}${saber.length ? `<h2>Para acompanhar (${saber.length})</h2>${saber.map(c).join('')}` : ''}<p class="m">Mostra o que já chegou a este aparelho.</p></div>`);
}

const ACOES_AUDIT = {
  sino: () => verSino(), passoAud: d => formPasso(d.id, d.k), msgAud: d => formMsg(d.id),
  async copiaAud() { const t = $('#txAud'); try { await navigator.clipboard.writeText(t.value); } catch { t.select(); document.execCommand('copy'); } aviso('Mensagem copiada.'); },
  async mandaAud(d) {
    const e = E.emp.get(d.id), txt = pacoteAud([d.id]), msg = textoAud(e).txt, nome = `Auditoria_SGT-${slug(e.idSgt || 'sem-id')}_${hoje()}.txt`, arq = new File([txt], nome, { type: 'text/plain' });
    if (navigator.canShare?.({ files: [arq] })) { try { await navigator.share({ files: [arq], title: nome, text: msg }); return aviso('Se a mensagem não foi junto, use Copiar mensagem.'); } catch (x) { if (x.name === 'AbortError') return aviso('Envio cancelado. O registro continua salvo.'); } }
    baixa(nome, txt, 'text/plain'); aviso('Arquivo salvo em Downloads. Anexe junto com a mensagem.');
  }
};
