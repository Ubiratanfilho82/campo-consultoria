'use strict';
/* Despesas, receitas e cobertura por setor e cidade. Carregado antes do app.js e usa as funções dele.
   Este código é público: os valores da hora NÃO ficam aqui, só nos aparelhos da Gestão (loja "rec"). */
const TIPOS_DESP = ['Diária', 'Diária de motorista', 'Ajuda de custo', 'Passagem aérea', 'Passagem terrestre', 'Transporte', 'Outra'];
const SIT_DESP = ['Prevista', 'Solicitada', 'Aprovada', 'Paga', 'Cancelada'];
const NEGOCIADO = ['Sebraetec']; // valor combinado caso a caso, sempre digitado na empresa
const negociado = e => NEGOCIADO.includes(e.programa) || ehTD(e); // Transformação Digital tem valor próprio

/* ---------- dinheiro ---------- */
const reais = n => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const cent = n => Math.round(n * 100) / 100;
// aceita 1.234,56 | 1234,56 | 1234.56 | 1.234; devolve NaN se não for um valor
function lerDin(s) {
  s = String(s ?? '').replace(/R\$|\s/g, ''); if (!s) return 0;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '');
  return /^\d+([.,]\d{1,2})?$/.test(s) ? Number(s.replace(',', '.')) : NaN;
}
const mostraDin = n => num(n) ? num(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';

/* ---------- período ---------- */
let perFin = 'mes';
const noPer = d => perFin === 'tudo' || (d || '').startsWith(perFin === 'ano' ? mes.slice(0, 4) : mes);
const fimPer = () => perFin === 'tudo' ? '9999' : perFin === 'ano' ? mes.slice(0, 4) + '-99' : mes + '-99';
const iniPer = () => perFin === 'tudo' ? '' : perFin === 'ano' ? mes.slice(0, 4) : mes;
const barraPer = () => `<section class="c"><label>Período<select id="fper">${[['mes', 'Mês'], ['ano', 'Ano'], ['tudo', 'Tudo']].map(([v, t]) => `<option value="${v}" ${v === perFin ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${perFin === 'tudo' ? '' : `<div class="li"><button data-a="mes" data-n="${perFin === 'ano' ? -12 : -1}" aria-label="Período anterior">‹</button><h2>${perFin === 'ano' ? mes.slice(0, 4) : rotMes(mes)}</h2><button data-a="mes" data-n="${perFin === 'ano' ? 12 : 1}" aria-label="Próximo período">›</button></div>`}</section>`;
const tabela = (c, l) => `<div class="rola"><table><thead><tr>${c.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${l.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

/* ---------- receitas (só Gestão) ---------- */
const recEmp = e => E.rec.get('emp:' + e.id);
const recProg = p => E.rec.get('hora:' + slug(p));
// Transformação Digital: valor fechado por atendimento, digitado em Valores da hora; o informado na empresa vale mais
const recTD = () => E.rec.get('total:b-p:td');
const totalDe = e => num(recEmp(e)?.valorTotal) || (ehTD(e) && !num(recEmp(e)?.valorHora) ? num(recTD()?.valorTotal) : 0);
const contratada = e => ACEITAS.includes(e.situacao);
// valor da hora: o informado na empresa vale mais que o do programa; o do programa só vale a partir da data de vigência
function valorHora(e) {
  const r = recEmp(e), hp = num(e.horasPrev); if (totalDe(e)) return hp ? totalDe(e) / hp : 0; if (num(r?.valorHora)) return num(r.valorHora);
  if (negociado(e)) return 0; const g = recProg(e.programa);
  return g && num(g.valor) && (!g.desde || !e.dataInicio || e.dataInicio >= g.desde) ? num(g.valor) : 0;
}
// realizada = horas executadas x valor da hora, até o limite do contratado
function receita(e) {
  const tot = totalDe(e), vh = valorHora(e), hp = num(e.horasPrev), prev = tot || cent(vh * hp);
  const falta = !tot && !vh ? 'valor' : !tot && !hp ? 'horas' : '';
  const feita = tot && !hp ? (e.situacao === FIM ? tot : 0) : Math.min(prev, cent(vh * saldo(e).feitas));
  return { prev, real: feita, vh, falta, resta: e.situacao === FIM ? 0 : cent(prev - feita) };
}
// parte da receita que cai no período escolhido, pela data das visitas (ou da conclusão, quando não há horas)
function receitaPer(e) {
  const r = receita(e); if (!r.prev) return 0; if (!num(e.horasPrev)) return noPer(e.dataFim) ? r.real : 0;
  const vs = visEmp(e.id).filter(consultoria), ate = f => Math.min(r.prev, soma(vs.filter(v => f(v.data)), real) * r.vh);
  return cent(ate(d => d <= fimPer()) - ate(d => d < iniPer()));
}

/* ---------- despesas ---------- */
// só a Gestão aprova e paga: um arquivo do consultor não desfaz a decisão; se o total mudou, volta para Solicitada
const DECIDIDA = ['Aprovada', 'Paga'];
const juntaDesp = (v, x) => coord() && v && DECIDIDA.includes(v.situacao) && !DECIDIDA.includes(x.situacao) && x.situacao !== 'Cancelada' ? { ...x, situacao: x.total === v.total ? v.situacao : 'Solicitada' } : x;
const contaDesp = d => d.situacao !== 'Cancelada';
const progDesp = d => E.emp.get(d.emp)?.programa || d.programa || '';
const desps = () => [...E.desp.values()].filter(vale).sort((a, b) => b.data.localeCompare(a.data) || a.tipo.localeCompare(b.tipo));
const despEmp = id => [...E.desp.values()].filter(d => d.emp === id && !d.del && meu(d) && contaDesp(d));
const somaD = l => cent(soma(l.filter(contaDesp), d => num(d.total)));
const cartaoDesp = d => `<button class="c" data-a="despesa" data-id="${esc(d.id)}"><span class="li"><b>${esc(d.tipo)} · ${reais(num(d.total))}</b><span class="et ${d.situacao === 'Paga' ? 'ok' : d.situacao === 'Cancelada' ? 'er' : d.situacao === 'Prevista' ? 'at' : ''}">${esc(d.situacao)}</span></span><span class="m">${esc([br(d.data) + (d.dataFim && d.dataFim !== d.data ? ' a ' + br(d.dataFim) : ''), num(d.qtd) !== 1 && `${String(num(d.qtd)).replace('.', ',')} x ${reais(num(d.valor))}`, d.destino, d.emp && nomeEmp(d), progDesp(d), d.favorecido, coord() && d.consultor].filter(Boolean).join(' · '))}</span></button>`;
function resumoTipos(l) {
  const x = TIPOS_DESP.map(t => { const k = l.filter(d => d.tipo === t && contaDesp(d)); return [t, somaD(k), somaD(k.filter(d => d.situacao === 'Paga'))]; }).filter(r => r[1]);
  return x.length ? `<section class="c"><h2>Despesas por tipo</h2>${tabela(['Tipo', 'Total', 'Já pago'], x.map(r => [r[0], reais(r[1]), reais(r[2])]))}</section>` : '';
}
const listaDesp = l => `<h2>Lançamentos (${l.length})</h2>${l.length ? l.slice(0, 80).map(cartaoDesp).join('') + (l.length > 80 ? '<p class="m">Mostrando os 80 mais recentes. A planilha do Excel traz todos.</p>' : '') : vazio('Nenhuma despesa neste período.')}`;
function telaDespesas() {
  const l = desps().filter(d => noPer(d.data));
  return `${barraPer()}<section class="c"><div class="ns"><div><b>${reais(somaD(l))}</b><span>despesas no período</span></div><div><b>${reais(somaD(l.filter(d => d.situacao === 'Paga')))}</b><span>já pagas</span></div></div></section><button class="p" data-a="novaDesp">+ Nova despesa</button>${resumoTipos(l)}${listaDesp(l)}`;
}
function telaFinancas() {
  const l = desps().filter(d => noPer(d.data)), es = emps().filter(contratada), rs = es.map(e => ({ e, r: receita(e), p: receitaPer(e) }));
  const rp = cent(soma(rs, x => x.p)), dp = somaD(l), falta = rs.filter(x => x.r.falta), cor = n => n < 0 ? ` style="color:var(--er)"` : '';
  const pg = [...new Set([...rs.map(x => x.e.programa || ''), ...l.map(progDesp)])].map(p => { const a = cent(soma(rs.filter(x => (x.e.programa || '') === p), x => x.p)), b = somaD(l.filter(d => progDesp(d) === p)); return [esc(p) || 'Sem programa', reais(a), reais(b), `<span${cor(a - b)}>${reais(cent(a - b))}</span>`, a || b]; }).filter(r => r[4]).map(r => r.slice(0, 4));
  const ps = [...new Set(l.map(d => d.consultor))].sort().map(c => [esc(c), reais(somaD(l.filter(d => d.consultor === c)))]);
  return `${barraPer()}<section class="c"><div class="ns din"><div><b>${reais(rp)}</b><span>receita realizada</span></div><div><b>${reais(dp)}</b><span>despesas</span></div><div><b${cor(rp - dp)}>${reais(cent(rp - dp))}</b><span>resultado</span></div></div><p class="m">Receita realizada = horas de consultoria x valor da hora. A assessoria educacional é apropriada em Educação e não entra.${SEM_ACESSO[quem()] ? ` Não inclui ${esc(SEM_ACESSO[quem()].join(' nem '))}.` : SO_ACESSO[quem()] ? ` Só inclui ${esc(SO_ACESSO[quem()].join(' e '))}.` : ''}</p></section>
  <section class="c"><h2>Carteira contratada</h2><div class="ns din"><div><b>${reais(cent(soma(rs, x => x.r.prev)))}</b><span>contratada</span></div><div><b>${reais(cent(soma(rs, x => x.r.real)))}</b><span>realizada até hoje</span></div><div><b>${reais(cent(soma(rs, x => x.r.resta)))}</b><span>a realizar</span></div></div><p class="m">Todas as empresas contratadas, em execução e concluídas, sem olhar o período. Inclui horas informadas pelo SGT.</p></section>
  ${blocoPrevisao()}${falta.length ? `<section class="c"><h2>Falta informar (${falta.length})</h2><p class="m">Estas empresas não entram na receita.</p>${falta.map(({ e, r }) => `<button class="c" data-a="valorEmp" data-id="${esc(e.id)}"><b>${esc(e.nome)}</b><span class="m">${esc([prog(e), e.consultor].filter(Boolean).join(' · '))}</span><span><span class="et at">${r.falta === 'horas' ? 'Sem horas previstas: informe o valor total' : negociado(e) ? 'Informe o valor deste atendimento' : 'Informe o valor da hora'}</span></span></button>`).join('')}</section>` : ''}
  <div class="bt"><button class="p" data-a="novaDesp">+ Nova despesa</button><button data-a="valores">Valores da hora</button></div>
  ${pg.length ? `<section class="c"><h2>Por programa</h2>${tabela(['Programa', 'Receita', 'Despesa', 'Resultado'], pg)}</section>` : ''}${resumoTipos(l)}${ps.length ? `<section class="c"><h2>Despesas por pessoa</h2>${tabela(['Pessoa', 'Total'], ps)}</section>` : ''}
  <div class="bt"><button data-a="csvDesp">Despesas para Excel</button><button data-a="csvRec">Receitas para Excel</button></div>${listaDesp(l)}`;
}
// bloco mostrado dentro da empresa
function blocoFin(e) {
  const d = somaD(despEmp(e.id)), b = `<button data-a="novaDesp" data-emp="${esc(e.id)}">+ Despesa desta empresa</button>`;
  if (!coord() || !contratada(e)) return `<section class="c"><h2>Despesas</h2><p>${reais(d)}</p>${b}</section>`;
  const r = receita(e);
  return `<section class="c"><h2>Receita e despesas</h2><div class="ns din"><div><b>${reais(r.prev)}</b><span>contratada</span></div><div><b>${reais(r.real)}</b><span>realizada</span></div><div><b>${reais(d)}</b><span>despesas</span></div><div><b>${reais(cent(r.real - d))}</b><span>resultado</span></div></div>${r.falta ? `<span><span class="et at">${r.falta === 'horas' ? 'Sem horas previstas: informe o valor total' : 'Falta o valor'}</span></span>` : `<p class="m">${num(recEmp(e)?.valorTotal) ? 'Valor total informado nesta empresa' : totalDe(e) ? 'Valor fechado da Transformação Digital' : `${reais(r.vh)} por hora${num(recEmp(e)?.valorHora) ? ', informado nesta empresa' : ', valor do programa'}`}</p>`}<div class="bt"><button data-a="valorEmp" data-id="${esc(e.id)}">Informar valor</button>${b}</div></section>`;
}

/* ---------- formulários ---------- */
const campoDin = (k, t, v, x = '') => `<label>${t}<input name="${k}" inputmode="decimal" maxlength="14" placeholder="0,00" value="${esc(mostraDin(v))}" ${x}></label>`;
function formDespesa(d = {}) {
  const novo = !d.id, es = emps().filter(e => e.id === d.emp || e.situacao !== 'Sem interesse'), par = d.par && E.desp.get(d.par), pes = [...new Set([...Object.keys(CONSULTORES), ...MENTORES, ...(d.consultor ? [d.consultor] : [])])];
  folha(`<form id="fDesp" data-id="${esc(d.id || '')}">${cab(novo ? 'Nova despesa' : 'Despesa')}<div class="g"><label class="w">Tipo<select name="tipo">${op(TIPOS_DESP, d.tipo || 'Diária')}</select></label>${coord() ? `<label class="w">Consultor ou mentor da viagem *<select name="consultor" ${novo ? '' : 'disabled'}>${op(['', ...pes], d.consultor || filtroCons)}</select></label>` : ''}
  <label class="w">Empresa atendida<select name="emp"><option value="">Sem empresa</option>${es.map(x => `<option value="${esc(x.id)}" ${x.id === d.emp ? 'selected' : ''}>${esc(x.nome + (prog(x) ? ' · ' + prog(x) : ''))}</option>`).join('')}</select></label><label class="w">Programa<select name="programa">${op([...new Set(['', ...programas(), d.programa || ''])], d.programa || '')}</select></label>
  <label>Data ou ida *<input type="date" name="data" required value="${esc(d.data || hoje())}"></label><label>Volta<input type="date" name="dataFim" value="${esc(d.dataFim || '')}"></label><label class="w">Destino ou trecho<input name="destino" maxlength="120" list="lcid" value="${esc(d.destino)}"></label>${listaCid()}
  <label>Quantidade *<input name="qtd" inputmode="decimal" maxlength="6" required value="${esc(String(d.qtd ?? 1).replace('.', ','))}"></label>${campoDin('valor', 'Valor unitário (R$) *', d.valor, 'required')}<label class="w"><span id="rfav">Favorecido ou fornecedor</span><input name="favorecido" maxlength="100" value="${esc(d.favorecido)}"></label>
  <label class="ck w" id="ckM"><input type="checkbox" name="mot"> Foi solicitado carro: lançar também a diária do motorista</label></div><div class="g" id="gM" hidden><label class="w">Nome do motorista<input name="motNome" maxlength="100"></label><label>Diárias do motorista<input name="motQtd" inputmode="decimal" maxlength="6"></label>${campoDin('motValor', 'Valor da diária (R$)', 0)}</div>
  <div class="g"><label>Situação<select name="situacao">${op(coord() ? SIT_DESP : [...new Set([...SIT_DESP.filter(s => !DECIDIDA.includes(s)), d.situacao || 'Prevista'])], d.situacao || 'Prevista')}</select></label><label>Nº da solicitação<input name="numero" maxlength="40" value="${esc(d.numero)}"></label><label class="w">Observações<textarea name="obs" maxlength="1000">${esc(d.obs)}</textarea></label></div><p class="nota in" id="totD"></p>${par && !par.del ? `<p class="m">Lançada junto com: ${esc(par.tipo)} de ${reais(num(par.total))}${par.favorecido ? ', ' + esc(par.favorecido) : ''}.</p>` : ''}<p class="nota er" id="erro" hidden></p><button class="p">Salvar despesa</button>${novo ? '' : `<button type="button" class="t per" data-a="apagaDesp" data-id="${esc(d.id)}">Excluir despesa</button>`}</form>`);
  ajustaDesp($('#fDesp'));
}
function ajustaDesp(f, mudou) {
  const x = f.elements, a = E.desp.get(f.dataset.id), par = a?.par && E.desp.get(a.par), dia1 = x.tipo.value === 'Diária', pode = dia1 && !(par && !par.del), qt = s => { const n = num(s); return n > 0 ? n : 0; };
  if (!pode) x.mot.checked = false; $('#ckM').hidden = !pode; $('#gM').hidden = !x.mot.checked; if (mudou === 'mot' && x.mot.checked && !x.motQtd.value) x.motQtd.value = x.qtd.value;
  const e = E.emp.get(x.emp.value); x.programa.closest('label').hidden = !!e; if (mudou === 'emp' && e && !x.destino.value) x.destino.value = e.cidade || '';
  $('#rfav').textContent = x.tipo.value === 'Diária de motorista' ? 'Nome do motorista' : dia1 || x.tipo.value === 'Ajuda de custo' ? 'Quem recebe (em branco: o próprio consultor)' : 'Fornecedor';
  const t = cent(qt(x.qtd.value) * (lerDin(x.valor.value) || 0)), m = x.mot.checked ? cent(qt(x.motQtd.value) * (lerDin(x.motValor.value) || 0)) : 0;
  $('#totD').textContent = `Total: ${reais(t)}${m ? ` + motorista ${reais(m)} = ${reais(cent(t + m))}` : ''}`;
}
async function salvaDespesa(f) {
  const d = Object.fromEntries(new FormData(f)), a = E.desp.get(f.dataset.id), pes = a?.consultor || (coord() ? d.consultor : E.cfg.consultor), val = lerDin(d.valor), q = num(d.qtd), dt = s => /^\d{4}-\d\d-\d\d$/.test(s);
  if (!pes) return erro('Escolha o consultor ou mentor da viagem.'); if (!dt(d.data)) return erro('Informe a data.'); if (d.dataFim && (!dt(d.dataFim) || d.dataFim < d.data)) return erro('A volta não pode ser antes da ida.');
  if (!(q > 0 && q <= 999)) return erro('Informe a quantidade. Ex.: 2 ou 1,5.'); if (!(val > 0)) return erro('Informe o valor. Ex.: 1.250,00');
  const b = { tipo: d.tipo, emp: d.emp, programa: E.emp.get(d.emp)?.programa || d.programa || '', data: d.data, dataFim: d.dataFim, destino: d.destino.trim(), qtd: q, valor: val, total: cent(q * val), favorecido: d.favorecido.trim(), situacao: d.situacao, numero: d.numero.trim(), obs: d.obs.trim() };
  const x = muda(a || { id: novoId(), consultor: pes, criado: new Date().toISOString() }, b), l = [x];
  if (d.mot === 'on' && d.tipo === 'Diária') {
    const mq = num(d.motQtd), mv = lerDin(d.motValor); if (!(mq > 0 && mq <= 999) || !(mv > 0)) return erro('Informe a quantidade e o valor da diária do motorista.');
    const m = muda({ id: novoId(), consultor: pes, criado: x.criado }, { ...b, tipo: 'Diária de motorista', qtd: mq, valor: mv, total: cent(mq * mv), favorecido: d.motNome.trim(), numero: '', obs: '', par: x.id }); x.par = m.id; l.push(m);
  }
  await gravar({ desp: l }); fecha(); desenha(); aviso(l.length > 1 ? 'Diária do consultor e do motorista salvas no aparelho.' : 'Despesa salva no aparelho.');
}
function formValorEmp(id) {
  const e = E.emp.get(id), r = recEmp(e) || {}, g = recProg(e.programa), neg = negociado(e);
  folha(`<form id="fValE" data-id="${esc(id)}">${cab('Valor do atendimento')}<p><b>${esc(e.nome)}</b><br><span class="m">${esc([prog(e), e.porte, h(num(e.horasPrev)) + ' previstas', e.dataInicio && 'início ' + br(e.dataInicio)].filter(Boolean).join(' · '))}</span></p><p class="m">${ehTD(e) && num(recTD()?.valorTotal) ? `Preencha só se for diferente do valor fechado da Transformação Digital (${reais(num(recTD().valorTotal))}).` : neg ? 'Preencha só um dos campos, com o valor deste atendimento.' : `Preencha só se for diferente do valor do programa${g && num(g.valor) ? ` (${reais(num(g.valor))} por hora${g.desde ? ', para inícios desde ' + br(g.desde) : ''})` : ''}.`}</p><div class="g">${campoDin('valorHora', 'Valor da hora (R$)', r.valorHora)}${campoDin('valorTotal', 'ou valor total (R$)', r.valorTotal)}<label class="w">Observação<textarea name="obs" maxlength="500">${esc(r.obs)}</textarea></label></div><p class="nota er" id="erro" hidden></p><button class="p">Salvar valor</button></form>`);
}
async function salvaValorEmp(f) {
  const d = Object.fromEntries(new FormData(f)), e = E.emp.get(f.dataset.id), vh = lerDin(d.valorHora), vt = lerDin(d.valorTotal);
  if (isNaN(vh) || isNaN(vt)) return erro('Valor inválido. Ex.: 1.250,00'); if (vh && vt) return erro('Preencha só um: o valor da hora ou o valor total.');
  await gravar({ rec: [{ id: 'emp:' + e.id, programa: e.programa || '', valorHora: vh, valorTotal: vt, obs: d.obs.trim(), upd: new Date().toISOString() }] }); desenha(); verEmpresa(e.id); aviso('Valor salvo neste aparelho.');
}
function formValores() {
  folha(`<form id="fVal">${cab('Valores da hora')}<p class="m">Valem para todas as empresas do programa. Só a Gestão vê. A vigência serve para atendimentos iniciados daquela data em diante; os anteriores pedem o valor na própria empresa.</p>${programas().filter(p => !NEGOCIADO.includes(p)).map((p, i) => { const r = recProg(p) || {}; return `<section class="c"><h2>${esc(p)}</h2><input type="hidden" name="p${i}" value="${esc(p)}"><div class="g">${campoDin('v' + i, 'Valor da hora (R$)', r.valor)}<label>Vale para inícios desde<input type="date" name="d${i}" value="${esc(r.desde || '')}"></label></div></section>`; }).join('')}${bloq('B+P') ? '' : `<section class="c"><h2>B+P Transformação Digital</h2><p class="m">Valor fechado: não usa o valor da hora do B+P.</p>${campoDin('td', 'Valor total por atendimento (R$)', recTD()?.valorTotal)}</section>`}${bloq('Sebraetec') ? '' : '<p class="nota in">Sebraetec: o valor é negociado. Informe em cada empresa.</p>'}<p class="nota er" id="erro" hidden></p><button class="p">Salvar valores</button></form>`);
}
async function salvaValores(f) {
  const d = Object.fromEntries(new FormData(f)), l = [];
  for (let i = 0; d['p' + i]; i++) { const v = lerDin(d['v' + i]), p = d['p' + i], a = recProg(p); if (isNaN(v)) return erro(`Valor inválido em ${p}. Ex.: 1.250,00`); if (v !== num(a?.valor) || d['d' + i] !== (a?.desde || '')) l.push({ id: 'hora:' + slug(p), programa: p, valor: v, desde: d['d' + i], upd: new Date().toISOString() }); }
  if ('td' in d) { const v = lerDin(d.td); if (isNaN(v)) return erro('Valor inválido em Transformação Digital. Ex.: 1.250,00'); if (v !== num(recTD()?.valorTotal)) l.push({ id: 'total:b-p:td', programa: 'B+P', valorTotal: v, upd: new Date().toISOString() }); }
  if (l.length) await gravar({ rec: l }); fecha(); desenha(); aviso(l.length ? 'Valores salvos neste aparelho.' : 'Nada mudou.');
}
const recValido = x => x && /^(hora|emp|meta|total):./.test(x.id) && typeof x.programa === 'string' && !isNaN(Date.parse(x.upd)) && [x.valor, x.valorHora, x.valorTotal, x.meta].every(n => n === undefined || (Number.isFinite(n) && n >= 0));

/* ---------- setores e cidades ---------- */
const MUNICIPIOS = new Map(Object.entries(TERRITORIOS).flatMap(([t, l]) => l.split(';').map(m => [semAcC(m), { nome: m, terr: t }])));
function semAcC(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
const acheCid = c => MUNICIPIOS.get(semAcC(String(c || '').replace(/\s*[-/(]\s*PI\)?\s*$/i, '')));
const listaCid = () => `<datalist id="lcid">${[...MUNICIPIOS.values()].map(m => m.nome).sort((a, b) => a.localeCompare(b, 'pt-BR')).map(m => `<option value="${esc(m)}">`).join('')}</datalist>`;
let progCob = '';
// cada empresa conta uma vez, mesmo com mais de um atendimento
function cobertura() {
  const m = new Map();
  for (const e of emps()) {
    if (e.situacao === 'Sem interesse' || (progCob && e.programa !== progCob)) continue;
    const k = e.cnpj || semAcC(e.nome) + '|' + semAcC(e.cidade), v = m.get(k) || { at: false, seg: '', cid: '' }; v.at = v.at || iniciada(e); v.seg = v.seg || e.segmento || ''; v.cid = v.cid || acheCid(e.cidade)?.nome || ''; v.fora = v.fora || e.cidade; m.set(k, v);
  }
  const l = [...m.values()], conta = f => { const x = l.filter(f); return [x.filter(v => v.at).length, x.filter(v => !v.at).length]; };
  return { total: conta(() => true), set: SEGMENTOS.map(s => [s, ...conta(v => v.seg === s)]), semSet: l.filter(v => !SEGMENTOS.includes(v.seg)).length, cid: [...MUNICIPIOS.values()].map(c => [c.nome, c.terr, ...conta(v => v.cid === c.nome)]), fora: l.filter(v => !v.cid) };
}
function verCobertura() {
  const c = cobertura(), com = c.set.filter(s => s[1]).sort((a, b) => b[1] - a[1]), sem = c.set.filter(s => !s[1]).sort((a, b) => b[2] - a[2]), mx = com[0]?.[1] || 1, ct = c.cid.filter(x => x[2]);
  folha(`<div class="cx">${cab('Setores e cidades')}<label>Programa<select id="fcob"><option value="">Todos</option>${programas().map(p => `<option ${p === progCob ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>${filtroCons ? `<p class="nota in">Só empresas de ${esc(filtroCons)}. Para ver todas, tire o filtro no Início.</p>` : ''}
  <section class="c"><div class="ns"><div><b>${c.total[0]}</b><span>empresas atendidas</span></div><div><b>${c.total[1]}</b><span>em prospecção ou a iniciar</span></div><div><b>${com.length} de ${SEGMENTOS.length}</b><span>setores atendidos</span></div><div><b>${ct.length} de ${MUNICIPIOS.size}</b><span>cidades atendidas</span></div></div><p class="m">Atendida = com atendimento iniciado, em auditoria ou concluído. Conta só o que já foi importado neste aparelho.</p></section>
  <section class="c"><h2>Setores mais atendidos</h2>${com.length ? com.map(s => `<div><div class="li"><span>${esc(s[0])}</span><b>${s[1]}</b></div><div class="ba"><i style="width:${s[1] / mx * 100}%"></i></div>${s[2] ? `<span class="m">+ ${s[2]} em prospecção</span>` : ''}</div>`).join('') : '<p class="m">Nenhum setor atendido ainda.</p>'}</section>
  <section class="c"><h2>Setores sem atendimento (${sem.length})</h2>${sem.map(s => `<div class="li"><span>${esc(s[0])}</span>${s[2] ? `<span class="et">${s[2]} em prospecção</span>` : '<span class="et at">nenhuma empresa</span>'}</div>`).join('')}</section>
  <section class="c"><h2>Cidades por território</h2>${Object.keys(TERRITORIOS).map(t => { const l = c.cid.filter(x => x[1] === t), a = l.filter(x => x[2]).sort((p, q) => q[2] - p[2]), p = l.filter(x => !x[2] && x[3]), n = l.filter(x => !x[2] && !x[3]); return `<details><summary><b>${esc(t)}</b> <span class="et ${a.length ? 'ok' : 'at'}">${a.length} de ${l.length} cidades</span></summary>${a.length ? `<p><b>Atendidas:</b> ${a.map(x => `${esc(x[0])} (${x[2]})`).join(', ')}</p>` : ''}${p.length ? `<p><b>Só prospecção:</b> ${p.map(x => `${esc(x[0])} (${x[3]})`).join(', ')}</p>` : ''}${n.length ? `<p class="m"><b>Sem atendimento:</b> ${n.map(x => esc(x[0])).join(', ')}</p>` : ''}</details>`; }).join('')}</section>
  ${c.semSet || c.fora.length ? `<p class="nota">${[c.semSet && `${c.semSet} empresa(s) sem setor informado`, c.fora.length && `${c.fora.length} com cidade fora da lista do Piauí: ${esc([...new Set(c.fora.map(v => v.fora || 'em branco'))].slice(0, 6).join(', '))}`].filter(Boolean).join('. ')}. Peça ao consultor que corrija no cadastro.</p>` : ''}<button data-a="csvCob">Setores e cidades para Excel</button></div>`);
}

/* ---------- ações (somadas às do app.js) ---------- */
const ACOES_FIN = {
  novaDesp: d => { const e = E.emp.get(d.emp); formDespesa(e ? { emp: e.id, consultor: e.consultor, destino: e.cidade } : {}); }, despesa: d => formDespesa(E.desp.get(d.id)), valores: () => formValores(), valorEmp: d => formValorEmp(d.id), cobertura: () => verCobertura(),
  async apagaDesp(d) {
    const x = E.desp.get(d.id), p = x.tipo === 'Diária' && x.par && E.desp.get(x.par), dois = p && !p.del; if (!confirm(dois ? 'Excluir esta diária e a diária do motorista lançada junto?' : 'Excluir esta despesa?')) return;
    await gravar({ desp: [x, ...(dois ? [p] : [])].map(y => muda(y, { del: true })) }); fecha(); desenha();
  },
  csvDesp: () => csv(`Despesas_${hoje()}.csv`, ['Consultor ou mentor', 'Data', 'Volta', 'Tipo', 'Favorecido', 'Empresa', 'Município', 'Programa', 'Destino', 'Quantidade', 'Valor unitário', 'Total', 'Situação', 'Nº da solicitação', 'Observações'], desps().map(d => [d.consultor, br(d.data), d.dataFim ? br(d.dataFim) : '', d.tipo, d.favorecido, E.emp.get(d.emp)?.nome, E.emp.get(d.emp)?.cidade, progDesp(d), d.destino, n2(num(d.qtd)), n2(num(d.valor)), n2(num(d.total)), d.situacao, d.numero, d.obs])),
  csvRec: () => csv(`Receitas_${hoje()}.csv`, ['Consultor', 'Empresa', 'CNPJ', 'Município', 'Território', 'Setor', 'Programa', 'Produto / modalidade', 'Situação', 'Data de início', 'Horas previstas', 'Horas executadas', 'Valor da hora', 'Receita contratada', 'Receita realizada', 'A realizar', 'Despesas', 'Resultado', 'Falta informar', 'Conclusão (real ou prevista)', 'Mês do pagamento', 'Pago em', 'Observação'], emps().filter(contratada).map(e => { const r = receita(e), d = somaD(despEmp(e.id)), pv = previsao(e); return [e.consultor, e.nome, e.cnpj, e.cidade, acheCid(e.cidade)?.terr, e.segmento, e.programa, e.modalidade, e.situacao, e.dataInicio ? br(e.dataInicio) : '', n2(num(e.horasPrev)), n2(saldo(e).feitas), n2(r.vh), n2(r.prev), n2(r.real), n2(r.resta), n2(d), n2(cent(r.real - d)), r.falta, pv ? br(pv.fim) : '', pv ? mesCurto(pv.mes) : '', pv?.pago ? br(pv.pago) : '', recEmp(e)?.obs]; })),
  csvCob: () => { const c = cobertura(); csv(`Setores_e_Cidades_${hoje()}.csv`, ['Grupo', 'Território', 'Nome', 'Empresas atendidas', 'Em prospecção'], [...c.set.map(s => ['Setor', '', ...s]), ...c.cid.map(x => ['Cidade', x[1], x[0], x[2], x[3]])]); }
};
