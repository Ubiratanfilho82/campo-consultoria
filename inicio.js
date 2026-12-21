'use strict';
/* Tela Início da Gestão: números principais e mapa dos municípios atendidos. Carregado antes do app.js. */
let anoIni = String(new Date().getFullYear()), munSel = '';
const iniciada = e => INICIADAS.includes(e.situacao);
// atendido no ano = o atendimento esteve em andamento em algum momento dele; sem data de início só entra em "Todos os anos"
function atendeNo(e, ano) {
  if (!iniciada(e)) return false; if (!ano) return true; if (!e.dataInicio) return false;
  const fim = e.situacao === FIM && e.dataFim ? e.dataFim : hoje(); return e.dataInicio.slice(0, 4) <= ano && fim.slice(0, 4) >= ano;
}
const chaveEmp = e => e.cnpj || semAcC(e.nome) + '|' + semAcC(e.cidade); // a mesma empresa conta uma vez
const unicas = l => new Set(l.map(chaveEmp)).size;
function anosIni() {
  const s = new Set([String(new Date().getFullYear()), anoIni].filter(Boolean)), at = +hoje().slice(0, 4);
  for (const e of emps()) if (iniciada(e) && e.dataInicio) for (let a = +e.dataInicio.slice(0, 4), f = e.situacao === FIM && e.dataFim ? +e.dataFim.slice(0, 4) : at; a <= f && a <= at; a++) s.add(String(a));
  for (const x of listaMetas()) if (temMeta(x.meta)) s.add(x.id.split(':')[1]); if (coordenador()) s.add(String(at + 1)); // para informar a meta do ano seguinte
  return [...s].sort().reverse();
}
// usa as contas de Finanças no ano escolhido, sem mexer no período que está aberto lá
function noAno(f) { const g = [perFin, mes]; perFin = anoIni ? 'ano' : 'tudo'; if (anoIni) mes = anoIni + '-01'; try { return f(); } finally { [perFin, mes] = g; } }
function porMunicipio(l) { const m = new Map(); for (const e of l) { const c = acheCid(e.cidade); if (c) { if (!m.has(c.nome)) m.set(c.nome, []); m.get(c.nome).push(e); } } return m; }

function mapaPI(mun) {
  const rot = `Mapa do Piauí: ${mun.size} de ${MUNICIPIOS.size} municípios atendidos, em azul`;
  return `<svg class="mapa" viewBox="-4 -4 ${MAPA_LARGURA + 8} ${MAPA_ALTURA + 8}" role="img" aria-label="${rot}">${Object.entries(MAPA).map(([n, d]) => { const q = mun.get(n); return `<path d="${d}" class="${q ? 'at' : ''}${n === munSel ? ' sel' : ''}" data-a="mun" data-m="${esc(n)}"><title>${esc(n)}: ${q ? unicas(q) + ' empresa(s) atendida(s)' : 'sem atendimento'}</title></path>`; }).join('')}${MAPA[munSel] ? `<path d="${MAPA[munSel]}" class="borda"/>` : ''}</svg>`;
}
function detalheMun(mun) {
  if (!munSel) return '<p class="m">Toque em um município para ver o nome e as empresas.</p>'; const q = mun.get(munSel) || [], t = MUNICIPIOS.get(semAcC(munSel))?.terr;
  return `<p><b>${esc(munSel)}</b> <span class="m">· ${esc(t)}</span></p>${q.length ? q.map(e => `<button class="c" data-a="empresa" data-id="${esc(e.id)}"><b>${esc(e.nome)}</b><span class="m">${esc([prog(e), e.situacao, e.consultor].filter(Boolean).join(' · '))}</span></button>`).join('') : `<p class="m">Sem atendimento ${anoIni ? 'em ' + anoIni : 'registrado'}.</p>`}`;
}
/* ---------- metas do ano: contratos aceitos, por grupo. Só o Coordenador informa; os números nunca ficam no código ---------- */
const gruposDe = () => ({ 'B+P': [['mpe', 'Micro e pequenas', e => !ehTD(e) && ['Micro', 'Pequena'].includes(e.porte)], ['med', 'Médias', e => !ehTD(e) && e.porte === 'Média'], ['td', TD, e => ehTD(e)]], 'PotencializEE': ['OPEX', 'CAPEX'].map(m => [slug(m), m, e => e.modalidade === m]) });
const gruposMeta = p => gruposDe()[p] || [['total', 'Todos os produtos', () => true]];
const idMeta = (ano, p, g) => `meta:${ano}:${slug(p)}:${g}`;
const valMeta = (ano, p, g) => E.rec.get(idMeta(ano, p, g))?.meta; // sem número = ainda não definida, diferente de zero
const temMeta = v => Number.isFinite(v);
const listaMetas = () => [...E.rec.values()].filter(x => x.id.startsWith('meta:') && !bloq(x.programa));
function blocoMetas(l) {
  if (!anoIni) return ''; const ps = programas(), alguma = ps.some(p => gruposMeta(p).some(([g]) => temMeta(valMeta(anoIni, p, g))));
  const linha = (t, f, m, cab) => { const n = cab ? `<b>${t}</b>` : t; return temMeta(m) ? `<div><div class="li"><span>${n}</span><span><b>${f}</b> de ${m}${m ? ` (${pct(f, m)})` : ''}</span></div><div class="ba"><i style="width:${m ? Math.min(100, f / m * 100) : 0}%"></i></div></div>` : `<div class="li"><span>${n}</span><span class="m">${f ? f + ' · ' : ''}meta não definida</span></div>`; };
  const corpo = ps.map(p => {
    const k = l.filter(e => e.programa === p), c = k.filter(e => contratada(e) && (e.dataAceite || e.dataInicio || '').startsWith(anoIni)), fim = k.filter(e => e.situacao === FIM && (e.dataFim || '').startsWith(anoIni)).length;
    const gs = gruposMeta(p).map(([g, t, f]) => ({ t, m: valMeta(anoIni, p, g), f: c.filter(f).length })), com = gs.filter(x => temMeta(x.m)), sem = c.length - soma(gs, x => x.f);
    return `<h3>${esc(p)}</h3>${gs.map(x => linha(esc(x.t), x.f, x.m)).join('')}${com.length > 1 ? linha(com.length < gs.length ? 'Total das metas definidas' : 'Total', soma(com, x => x.f), soma(com, x => x.m), 1) : ''}${fim ? `<p class="m">${fim} concluído(s) em ${anoIni}.</p>` : ''}${sem ? `<p class="nota">${sem} contrato(s) sem porte ou modalidade: ainda não contam na meta.</p>` : ''}`;
  }).join('');
  return `<section class="c"><div class="li"><h2>Metas de ${anoIni}</h2>${coordenador() ? `<button class="t" data-a="metas">${alguma ? 'Alterar' : 'Informar metas'}</button>` : ''}</div>${alguma ? `<p class="m">Conta os contratos aceitos no ano.${filtroCons ? ' A meta é da equipe toda; o realizado é só da pessoa escolhida.' : ''}</p>${corpo}` : `<p class="m">${coordenador() ? 'Nenhuma meta informada para este ano.' : 'O Coordenador ainda não informou as metas deste ano.'}</p>`}</section>`;
}
function formMetas() {
  if (!anoIni || !coordenador()) return; let i = 0;
  folha(`<form id="fMeta" data-ano="${anoIni}">${cab('Metas de ' + anoIni)}<p class="m">Número de contratos no ano. Deixe em branco o que ainda não foi definido. Para outro ano, feche e troque o ano na tela Início.</p>${programas().map(p => `<section class="c"><h2>${esc(p)}</h2><div class="g">${gruposMeta(p).map(([g, t]) => { const v = valMeta(anoIni, p, g); return `<label>${esc(t)}<input name="m${i++}" data-p="${esc(p)}" data-g="${g}" type="number" min="0" max="9999" step="1" inputmode="numeric" value="${temMeta(v) ? v : ''}"></label>`; }).join('')}</div></section>`).join('')}<p class="nota er" id="erro" hidden></p><button class="p">Salvar metas</button></form>`);
}
async function salvaMetas(f) {
  if (!coordenador()) return erro('Só o Coordenador informa as metas.'); const l = [];
  for (const x of f.querySelectorAll('[data-g]')) { const { p, g } = x.dataset, v = x.value.trim() === '' ? undefined : Number(x.value); if (v !== undefined && !(Number.isInteger(v) && v >= 0 && v <= 9999)) return erro(`Número inválido em ${p}.`); if (v !== valMeta(f.dataset.ano, p, g)) l.push({ id: idMeta(f.dataset.ano, p, g), programa: p, ...(v === undefined ? {} : { meta: v }), upd: new Date().toISOString() }); }
  if (l.length) await gravar({ rec: l }); fecha(); desenha(); aviso(l.length ? 'Metas salvas. Para a Gestão ver nos outros aparelhos: Mais > Enviar equipe aos aparelhos.' : 'Nada mudou.');
}
function telaInicio() {
  const todas = emps(), l = todas.filter(e => atendeNo(e, anoIni)), mun = porMunicipio(l), fora = l.filter(e => !acheCid(e.cidade)).length, semIni = todas.filter(e => iniciada(e) && !e.dataInicio).length;
  const dt = d => !anoIni || (d || '').startsWith(anoIni), concl = todas.filter(e => e.situacao === FIM && dt(e.dataFim)).length, hs = cent(soma(viss().filter(v => consultoria(v) && dt(v.data)), real));
  const [rc, dp] = noAno(() => [cent(soma(todas.filter(contratada), receitaPer)), somaD(desps().filter(d => noPer(d.data)))]);
  const venc = todas.flatMap(prazos).filter(p => p.data && p.n < 0).length, ab = todas.filter(e => auditavel(e) && contratada(e)).map(e => [previsao(e), receita(e).prev]).filter(x => x[0] && !x[0].pago), n = (v, t, a = '') => `<div><b>${v}</b><span>${t}</span>${a}</div>`, ex = todas.filter(e => [EXEC, AUD, PEND].includes(e.situacao)).length;
  const pg = [...new Set(l.map(e => e.programa || ''))].map(p => { const k = l.filter(e => (e.programa || '') === p); return [esc(p) || 'Sem programa', k.length, unicas(k), porMunicipio(k).size]; }).sort((a, b) => b[1] - a[1]), rot = anoIni ? 'em ' + anoIni : 'em todos os anos';
  return `<label>Ano<select id="fano"><option value="">Todos os anos</option>${anosIni().map(a => `<option ${a === anoIni ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
  ${E.emp.size ? '' : '<div class="nota in">Importe os arquivos que os consultores enviaram para preencher os números e o mapa.</div>'}
  <section class="c"><div class="li"><h2>Municípios atendidos ${rot}</h2></div><p class="rel">${mun.size} <span class="m">de ${MUNICIPIOS.size} (${(mun.size / MUNICIPIOS.size * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)</span></p>
  <div class="mp"><div>${mapaPI(mun)}<p class="leg"><i class="at"></i> Atendido <i></i> Sem atendimento</p></div><div class="dm" id="dmun">${detalheMun(mun)}</div></div>
  ${mun.size ? `<details><summary><b>Lista dos municípios atendidos</b></summary><p>${[...mun].sort((a, b) => unicas(b[1]) - unicas(a[1]) || a[0].localeCompare(b[0], 'pt-BR')).map(([m, q]) => `${esc(m)} (${unicas(q)})`).join(', ')}</p></details>` : ''}
  ${fora || (anoIni && semIni) ? `<p class="nota">${[fora && `${fora} atendimento(s) com cidade fora da lista do Piauí`, anoIni && semIni && `${semIni} sem data de início: só aparecem em "Todos os anos"`].filter(Boolean).join('. ')}.</p>` : ''}<p class="m">Conta atendimentos iniciados. Mapa: malha municipal do IBGE.</p></section>
  ${blocoMetas(todas)}<section class="c"><h2>Resultado ${rot}</h2><div class="ns">${n(unicas(l), 'empresas atendidas')}${n(l.length, 'atendimentos')}${n(concl, 'concluídos')}${n(h(hs), 'de consultoria')}</div><div class="ns din">${n(reais(rc), 'receita realizada')}${n(reais(dp), 'despesas')}</div></section>
  <section class="c"><h2>Situação hoje</h2><div class="ns">${n(ex, 'em execução')}${n(todas.filter(e => e.situacao === CONTR).length, 'a iniciar')}${n(todas.filter(e => !contratada(e) && e.situacao !== 'Sem interesse').length, 'em prospecção')}${n(venc, 'prazos vencidos')}</div>${ab.length ? `<div class="ns din">${n(reais(cent(soma(ab, x => x[1]))), 'a receber do B+P')}</div>` : ''}</section>
  ${pg.length ? `<section class="c"><h2>Por programa ${rot}</h2>${tabela(['Programa', 'Atend.', 'Empresas', 'Municípios'], pg)}</section>` : ''}
  <div class="bt"><button class="p" data-a="importar">Importar arquivos</button><button data-a="cobertura">Setores e cidades</button></div>${blocoPrazos(todas)}`;
}
// horas de cada pessoa no mês, na aba Horas da Gestão
function blocoEquipe() {
  const lin = nomesCons().filter(c => !filtroCons || c === filtroCons).map(c => { const v = [...E.vis.values()].filter(x => !x.del && livre(x) && x.consultor === c && x.data.startsWith(mes)), e = [...E.emp.values()].filter(x => !x.del && livre(x) && x.consultor === c), f = v.filter(x => x.fim); return { c, p: soma(v, plan), r: soma(f, real), cl: porClasse(f, real), e: e.filter(x => !FECHADAS.includes(x.situacao)).length, sg: f.filter(x => x.manual || x.ini.lat == null).length, n: f.length }; });
  return lin.length ? `<h2>Por consultor ou mentor</h2>${lin.map(x => `<section class="c"><h2>${esc(x.c)}</h2><div class="ns"><div><b>${h(x.p)}</b><span>planejadas</span></div><div><b>${h(x.r)}</b><span>realizadas</span></div><div><b>${x.e}</b><span>empresas ativas</span></div></div>${x.r ? `<div class="ns">${x.cl.map(([c, n]) => `<div><b>${pct(n, x.r)}</b><span>${c.toLowerCase()} · ${h(n)}</span></div>`).join('')}</div>` : ''}${x.sg ? `<p class="nota">${x.sg} de ${x.n} visita(s) sem GPS na chegada ou com horário digitado.</p>` : ''}</section>`).join('')}` : '';
}
const ACOES_INI = { metas: () => formMetas(), mun: d => { const y = scrollY; munSel = munSel === d.m ? '' : d.m; desenha(); scrollTo(0, y); } };
