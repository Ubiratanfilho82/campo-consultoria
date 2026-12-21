'use strict';
/* Campo Consultoria (B+P, PotencializEE, Sebraetec, Sustentabilidade e outros): plano de trabalho do consultor. Tudo fica no aparelho (IndexedDB); nada é enviado sem o usuário mandar. */
const SITUACOES = ['Prospecção', 'Visitada', 'Interessada', 'Proposta enviada', 'Aceito/Contratado', 'Aceito/Em execução', AUD, PEND, 'Concluída', 'Sem interesse'];
const CONTR = 'Aceito/Contratado', EXEC = 'Aceito/Em execução', FIM = 'Concluída', FECHADAS = [FIM, 'Sem interesse'], INICIADAS = [EXEC, AUD, PEND, FIM], ACEITAS = [CONTR, ...INICIADAS];
// catálogo inicial; o que for criado ou alterado no app fica gravado à parte e prevalece sobre esta lista
const PROGRAMAS_BASE = ['B+P', 'PotencializEE', 'Sebraetec', 'Sustentabilidade'];
const TD = 'Transformação Digital', ehTD = e => e?.programa === 'B+P' && (e.modalidade === TD || /^TD\b/.test(e.porte || '')); // no SGT o porte vem como "TD - Média"
const CATALOGO = {
  'B+P': [{ nome: 'Manufatura Enxuta' }, { nome: 'Eficiência Energética' }, { nome: TD, horas: 64, assessoria: false }],
  'PotencializEE': [{ nome: 'OPEX', horas: 140 }, { nome: 'CAPEX', horas: 180 }],
  'Sustentabilidade': [
    { nome: 'Trilha completa de descarbonização', etapas: ['Inventário de GEE', 'Plano de Descarbonização', 'Pegada de Carbono de Produtos'] },
    // horas e prazo: Precificacao_e_Horas_Inventario_GEE_v2.xlsx
    { nome: 'Inventário de Gases de Efeito Estufa (GEE)', horasPorte: { 'Micro': 48, 'Pequena': 48, 'Média': 80, 'Grande': 120 }, prazoDias: 75, etapas: ['1. Alinhamento e fronteiras', '2. Visita técnica e fontes', '3. Coleta de dados', '4. Cálculo e revisão', '5. Relatório e entrega'] },
    { nome: 'Plano de Descarbonização' }, { nome: 'Pegada de Carbono de Produtos' }],
  // Fichas Técnicas Sebraetec x SENAI (2).xlsx; as não credenciadas entram desativadas
  'Sebraetec': ['Controle e Melhoria de Processos', 'Lean Manufacturing', 'Produtividade - 5S', 'Implantação do Sistema Kanban', 'Melhoria de layout produtivo', 'Melhoria de Processo de Produção para o Segmento de Alimentação', 'Sistema APPCC - Análise de Perigos e Pontos Críticos de Controle', 'Dimensionamento da capacidade produtiva', 'Planejamento e Controle da Produção', 'Avaliação de Tempo de Vida de Prateleira', 'Rotulagem de Alimentos e Informação Nutricional', 'Procedimento Operacional Padrão - POP', 'Ganhos Rápidos de Produtividade', 'Produtividade e Digitalização', 'Adequação de Estabelecimentos Produtores de Bebidas Alcoólicas Para Registro', 'Melhoria da Qualidade do Leite', 'Adequação de agroindústria aos serviços de inspeção de produtos de origem animal e/ou vegetal'].map(nome => ({ nome }))
    .concat(['Modelagem e Graduação para Vestuário', 'Melhoria da Eficiência Energética e fontes de energia alternativas'].map(nome => ({ nome, ativo: false })))
};
// nome no app: outras grafias usadas no SGT e na planilha
const CONSULTORES = { 'Alexandra Ribeiro': [], 'Antônio Neto': ['Neto Santos'], 'Flávio Moura': ['Flávio Alves de Moura'], 'Gabriel Sabino': [], 'Michell Morais': ['Michell Barros'], 'Paulo Pires': [] };
// perfis de gestão: veem todos os consultores. O app não tem senha: o perfil organiza o uso, não protege dados
const GESTAO = { 'José Ubiratan': 'Coordenador', 'Yulla Aguiar': 'Administrativo', 'Flávio Moura': 'Interlocutor operacional' };
const SEM_ACESSO = { 'Flávio Moura': ['Sustentabilidade', 'Sebraetec'] }; // vale como gestão e como consultor
// mentores educacionais: recebem as empresas da Gestão e registram só as próprias visitas de assessoria
const MENTORES = ['Antônio Junior', 'José Roberto'];
const AUDITORES = ['Willams'];
const SO_ACESSO = { 'Paulo Pires': ['Sebraetec'] }; // vê somente estes programas
// prazos em dias corridos
const DIAS_INICIAR = 60, DIAS_ASSESSORIA = 30, FIM_CICLO_2026 = '2027-04-30', PRAZO_BMP = { 'Micro': [75, 90], 'Pequena': [90, 110], 'Média': [91, 140] };
// tipo de hora: cada atividade pertence a uma classe. Só a consultoria consome o saldo da empresa e gera receita; a assessoria é apropriada em Educação
const CLASSES = {
  'Produtiva': ['Consultoria', 'Assessoria educacional'],
  'Comercial': ['Prospecção'],
  'Deslocamento': ['Deslocamento até a empresa', 'Viagem entre cidades'],
  'Administrativa': ['Documentos e relatórios', 'Alimentação de sistemas', 'Reunião ou planejamento interno']
};
const TIPO_ANTIGO = { 'Deslocamento': 'Deslocamento', 'Escritório / relatório': 'Administrativa' }; // registros de versões anteriores
const classeDe = t => Object.keys(CLASSES).find(c => CLASSES[c].includes(t)) || TIPO_ANTIGO[t] || 'Administrativa';
const COM_EMPRESA = ['Prospecção', 'Consultoria', 'Assessoria educacional', 'Deslocamento até a empresa'];
const TIPOS = [...Object.values(CLASSES).flat(), ...Object.keys(TIPO_ANTIGO)];
const opTipos = v => Object.entries(CLASSES).map(([c, l]) => [c, l.filter(t => !mentor() || !['Prospecção', 'Consultoria'].includes(t))]).filter(x => x[1].length).map(([c, l]) => `<optgroup label="Hora ${c === 'Deslocamento' ? 'de deslocamento' : c.toLowerCase()}">${op(l, v)}</optgroup>`).join('') + (TIPO_ANTIGO[v] ? op([v], v) : '');
const porClasse = (l, f) => Object.keys(CLASSES).map(c => [c, soma(l.filter(v => classeDe(v.tipo) === c), f)]);
const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
const MOTIVOS = ['Sem tempo ou equipe', 'Sem recurso para a contrapartida', 'Não viu necessidade', 'Já atendida por outra instituição', 'Não atende aos critérios do programa', 'Não respondeu', 'Outro'];
const ETAPAS = ['', 'T0', 'T1', 'T2', 'T3', 'T4'];
const STATUS = ['Planejado', 'Realizado', 'Parcial', 'Reprogramado', 'Não realizado'];
const PORTES = { 'Micro': 76, 'Pequena': 106, 'Média': 116 };
const SEGMENTOS = ['Alimentos e Bebidas', 'Atividades de Apoio à Indústria', 'Celulose e Papel', 'Comunicação', 'Couro e Calçados', 'Edificações', 'Eletricidade e Gás', 'Eletroeletrônica', 'Equipamentos Médicos, Hospitalares, Ópticos e de Precisão', 'Extração de Minerais Metálicos', 'Extração de Minerais Não Metálicos', 'Gráfica e Editoração', 'Informática', 'Joalheria e Gemologia', 'Madeira e Móveis', 'Metalmecânica', 'Minerais Não Metálicos', 'Obras de Infraestrutura', 'Outros Equipamentos de Transporte', 'Plásticos e Borrachas', 'Produção Florestal', 'Produtos Diversos', 'Química, Petroquímica e Farmacêutica', 'Serviços Especializados', 'Têxtil', 'Veículos Automotores', 'Vestuário'];
// folgas do Calendário Consultoria da Gestão BMP (início, fim); atualizar a cada ciclo
const FOLGAS = [['2026-12-21', '2027-01-18'], ['2027-02-09', '2027-02-09'], ['2027-03-13', '2027-03-13'], ['2027-03-26', '2027-03-26'], ['2027-04-21', '2027-04-21'], ['2027-05-01', '2027-05-01']];
const folga = d => FOLGAS.some(([a, b]) => d >= a && d <= b);
const LONGE = 300, LONGA = 12; // metros; horas

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const p2 = n => String(n).padStart(2, '0');
const dia = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const hoje = () => dia(new Date());
const deDia = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d, 12); };
const br = s => /^\d{4}-\d\d-\d\d/.test(s || '') ? s.slice(0, 10).split('-').reverse().join('/') : '—';
const hm = iso => { if (!iso) return ''; const d = new Date(iso); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const num = v => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const h = n => (Math.round(n * 100) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' h';
const soma = (l, f) => l.reduce((a, x) => a + f(x), 0);
const novoId = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
const semAc = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const rotMes = m => `${MESES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const maisMes = (m, n) => dia(new Date(+m.slice(0, 4), +m.slice(5) - 1 + n, 1, 12)).slice(0, 7);

const maisDias = (s, n) => { const d = deDia(s); d.setDate(d.getDate() + n); return dia(d); };
const faltam = s => Math.round((deDia(s) - deDia(hoje())) / 864e5);
const nomeCons = n => Object.keys(CONSULTORES).find(k => [k, ...CONSULTORES[k]].some(x => semAc(x) === semAc(n).trim())) || n;
// ajusta registros gravados por versões anteriores do app
const normaliza = x => { const o = { ...x, consultor: nomeCons(x.consultor) }; if (typeof o.nome === 'string') { o.situacao = { 'Contratada': CONTR, 'Em consultoria': EXEC }[o.situacao] || o.situacao; if (!o.programa) o.programa = o.idSgt ? 'B+P' : ''; } return o; };

/* ---------- catálogo de produtos ---------- */
const slug = s => semAc(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const idProd = (p, n) => `p-${slug(p)}--${slug(n)}`; // mesmo programa e nome = mesmo produto em qualquer aparelho
const PADRAO = PROGRAMAS_BASE.flatMap(p => CATALOGO[p].map(x => ({ ativo: true, assessoria: p !== 'Sustentabilidade', horas: 0, horasPorte: {}, prazoDias: 0, etapas: [], codigo: '', ...x, id: idProd(p, x.nome), programa: p })));
const PORTES_PROD = [...Object.keys(PORTES), 'Grande'];
const produtos = () => { const m = new Map(PADRAO.map(p => [p.id, p])); for (const p of E.prod.values()) m.set(p.id, p); return [...m.values()].filter(p => !bloq(p.programa)); };
const programas = () => [...new Set([...PROGRAMAS_BASE.filter(p => !bloq(p)), ...produtos().filter(p => p.ativo).map(p => p.programa)])];
const nomesProd = p => produtos().filter(x => x.programa === p && x.ativo).map(x => x.nome);
const prodDe = e => e?.modalidade ? produtos().find(p => p.id === idProd(e.programa, e.modalidade)) : undefined;
const horasDe = e => { const p = prodDe(e); return num(p?.horasPorte?.[e.porte]) || num(p?.horas) || (e.programa === 'B+P' ? PORTES[e.porte] || 0 : 0); };
const temAssessoria = e => !ehTD(e) && (prodDe(e)?.assessoria ?? e.programa !== 'Sustentabilidade'); // Transformação Digital não tem horas de Educação
const etapasDe = e => { const l = prodDe(e)?.etapas; return l?.length ? ['', ...l] : !e?.programa || ['B+P', 'PotencializEE'].includes(e.programa) ? ETAPAS : ['']; };
const portesDe = p => p && p !== 'B+P' ? PORTES_PROD : Object.keys(PORTES);
const podeProd = p => coord() || p.autor === E.cfg.consultor;

/* ---------- prazos ---------- */
// data final: B+P iniciado em 2026 termina até 30/04/2027; de 2027 em diante depende do porte; nos outros programas é informada
function final(e) {
  if (e.programa === 'B+P' && e.dataInicio) {
    if (e.dataInicio.startsWith('2026')) return { max: FIM_CICLO_2026, auto: true };
    const r = PRAZO_BMP[e.porte === 'TD - Média' ? 'Média' : e.porte]; if (e.dataInicio >= '2027' && r) return { min: maisDias(e.dataInicio, r[0]), max: maisDias(e.dataInicio, r[1]), auto: true };
  }
  return { max: e.dataFimPrev || e.dataMax || '' };
}
const iniAss = e => e.dataAssessoria || (e.id && [...E.vis.values()].filter(v => v.emp === e.id && !v.del && v.fim && v.tipo === 'Assessoria educacional').map(v => v.data).sort()[0]) || '';
function prazos(e) {
  const l = [], poe = (txt, data) => { const n = faltam(data); l.push({ txt, data, n, cor: n < 0 ? 'er' : n <= 10 ? 'at' : '' }); };
  if (e.situacao === CONTR) { if (e.dataAceite) poe('Iniciar atendimento', maisDias(e.dataAceite, DIAS_INICIAR)); else l.push({ txt: 'Informe a data do aceite', cor: 'at', n: 0 }); }
  if (e.situacao === EXEC) {
    if (!e.dataInicio) l.push({ txt: 'Informe a data de início', cor: 'at', n: 0 });
    else if (iniAss(e) || !temAssessoria(e)) { /* nada a cobrar */ }
    else if (e.origemSgt) l.push({ txt: 'Informe o início da assessoria educacional', cor: 'at', n: 0 });
    else poe('Iniciar assessoria educacional', maisDias(e.dataInicio, DIAS_ASSESSORIA));
    const f = final(e); if (f.max) poe('Finalizar atendimento', f.max); else if (e.dataInicio) l.push({ txt: 'Informe a data final', cor: 'at', n: 0 });
  }
  prazosAud(e, poe, l);
  return mentor() ? l.filter(p => p.aud || p.txt.includes('assessoria')) : l;
}
const quando = p => !p.data ? '' : `${br(p.data)} · ${p.n < 0 ? `vencido há ${-p.n} dia(s)` : p.n === 0 ? 'vence hoje' : `faltam ${p.n} dia(s)`}`;
const prog = e => [e?.programa, e?.modalidade].filter(Boolean).join(' · ');
const textoPrazo = p => `<span class="et ${p.cor}">${esc(p.txt)}${p.data ? ': ' + quando(p) : ''}</span>`;
function blocoPrazos(l) {
  const a = l.flatMap(e => prazos(e).filter(p => p.cor).map(p => ({ e, p }))).sort((x, y) => x.p.n - y.p.n); if (!a.length) return '';
  return `<section class="c"><h2>Prazos que pedem atenção (${a.length})</h2>${a.map(({ e, p }) => `<button class="c" data-a="empresa" data-id="${esc(e.id)}"><b>${esc(e.nome)}</b><span class="m">${esc([prog(e), (leitor() || mentor()) && e.consultor].filter(Boolean).join(' · '))}</span><span>${textoPrazo(p)}</span></button>`).join('')}</section>`;
}

/* ---------- banco no aparelho ---------- */
const ST = ['emp', 'vis', 'prod', 'desp', 'rec', 'aud', 'pes']; let bd; const E = { emp: new Map(), vis: new Map(), prod: new Map(), desp: new Map(), rec: new Map(), aud: new Map(), pes: new Map(), cfg: { consultor: '', modo: '', horasDia: 8, meses: [], ultimoEnvio: '', gpsOk: false } };
const abrir = () => new Promise((ok, no) => { const r = indexedDB.open('campo-bp', 5); r.onupgradeneeded = () => { const t = r.result.objectStoreNames; for (const s of ST) if (!t.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); if (!t.contains('cfg')) r.result.createObjectStore('cfg'); }; r.onblocked = () => aviso('Feche as outras abas deste aplicativo para concluir a atualização.'); r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); location.reload(); }; ok(r.result); }; r.onerror = () => no(r.error); });
const todos = s => new Promise((ok, no) => { const r = bd.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const lerCfg = () => new Promise((ok, no) => { const r = bd.transaction('cfg').objectStore('cfg').get('cfg'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
// grava tudo numa transação só; a memória só muda depois que o disco confirma
const gravar = (mud) => new Promise((ok, no) => {
  const t = bd.transaction([...ST, 'cfg'], 'readwrite');
  for (const s of ST) for (const x of mud[s] || []) t.objectStore(s).put(x);
  if (mud.cfg) t.objectStore('cfg').put(mud.cfg, 'cfg');
  t.oncomplete = () => { for (const s of ST) for (const x of mud[s] || []) E[s].set(x.id, x); if (mud.cfg) E.cfg = mud.cfg; if (mud.pes?.length) aplicaPes(); aplicaAud(); ok(); };
  t.onerror = t.onabort = () => no(t.error || new Error('gravação interrompida'));
});
const muda = (x, o) => ({ ...x, ...o, upd: new Date().toISOString() });

/* ---------- consultas ---------- */
let filtroCons = '', filtroProg = '';
const coord = () => E.cfg.modo === 'coordenacao';
const mentor = () => E.cfg.modo === 'mentor';
const papel = () => coord() ? 'Gestão, ' + GESTAO[E.cfg.gestor] : mentor() ? 'Mentor educacional' : auditor() ? 'Auditor' : 'Consultor';
const quem = () => coord() ? E.cfg.gestor : E.cfg.consultor;
const bloq = p => (SEM_ACESSO[quem()] || []).some(x => slug(x) === slug(p)) || !!(p && SO_ACESSO[quem()] && !SO_ACESSO[quem()].some(x => slug(x) === slug(p)));
const livre = x => !bloq((x.data ? E.emp.get(x.emp) || x : x)?.programa || ''); // x.data só existe em visita e despesa
const vale = x => !x.del && livre(x) && (auditor() ? true : coord() ? !filtroCons || x.consultor === filtroCons : mentor() && !x.data ? paraMentor(x) : x.consultor === E.cfg.consultor);
const emps = () => [...E.emp.values()].filter(vale).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
const viss = () => [...E.vis.values()].filter(vale).sort((a, b) => (a.data + (a.hora || '99')).localeCompare(b.data + (b.hora || '99')));
const paraMentor = e => !e.del && ACEITAS.includes(e.situacao) && temAssessoria(e);
// na Gestão conta as visitas de todos (consultor e mentor), mesmo com o filtro de pessoa ligado
const visEmp = id => [...E.vis.values()].filter(v => v.emp === id && !v.del && meu(v)).sort((a, b) => (a.data + (a.hora || '99')).localeCompare(b.data + (b.hora || '99')));
const nomeEmp = v => E.emp.get(v.emp)?.nome || (!v.emp && TIPOS.includes(v.tipo) ? v.tipo : 'Sem empresa');
const andando = () => viss().find(v => v.ini && !v.fim);
const real = v => { if (!v.ini || !v.fim) return 0; return Math.max(0, Math.round(((new Date(v.fim.t) - new Date(v.ini.t)) / 36e5 - num(v.intervalo) / 60) * 100) / 100); };
const plan = v => ['Reprogramado', 'Não realizado'].includes(v.status) ? 0 : num(v.horasPlan);
const consultoria = v => v.tipo === 'Consultoria';
function saldo(e) { // horas ainda não executadas nem planejadas; usa o maior entre SGT e app para não contar duas vezes
  const vs = visEmp(e.id).filter(consultoria), feitas = Math.max(num(e.horasExecSgt), soma(vs, real));
  const fut = soma(vs.filter(v => v.status === 'Planejado' && !v.fim && v.data >= hoje()), plan);
  return { feitas, fut, resta: Math.max(0, num(e.horasPrev) - feitas), agendar: Math.max(0, num(e.horasPrev) - feitas - fut) };
}
function metros(a, b) { if (a?.lat == null || b?.lat == null) return null; const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return Math.round(12742000 * Math.asin(Math.sqrt(x))); }

/* ---------- GPS: lido só quando o consultor toca no botão ---------- */
const ERROS_GPS = { 1: 'permissão de localização negada', 2: 'posição indisponível', 3: 'o GPS demorou a responder' };
function gps() {
  return new Promise(ok => {
    if (!E.cfg.gpsOk) return ok({ erro: 'localização desligada no app' });
    if (!navigator.geolocation) return ok({ erro: 'aparelho sem GPS' });
    let feito = false; const fim = r => { if (!feito) { feito = true; ok(r); } };
    setTimeout(() => fim({ erro: ERROS_GPS[3] }), 27000);
    navigator.geolocation.getCurrentPosition(p => fim({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), prec: Math.round(p.coords.accuracy), tGps: new Date(p.timestamp).toISOString() }),
      e => fim({ erro: ERROS_GPS[e.code] || 'erro no GPS' }), { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 });
  });
}
function textoLocal(pt, e) {
  if (!pt) return ''; if (pt.lat == null) return `<span class="et at">sem GPS: ${esc(pt.erro || 'horário digitado')}</span>`;
  const m = metros(pt, e?.loc); const mapa = `<a href="https://www.google.com/maps?q=${+pt.lat},${+pt.lng}" target="_blank" rel="noopener">ver no mapa</a>`;
  if (m == null) return `<span class="et">GPS ±${+pt.prec} m</span> ${mapa}`;
  const longe = m - num(pt.prec) - num(e.loc.prec) > LONGE; return `<span class="et ${longe ? 'er' : 'ok'}">${longe ? `a ${m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : m + ' m'} da empresa` : 'no local da empresa'}</span> ${mapa}`;
}

/* ---------- interface ---------- */
let aba = 'hoje', busca = '', filtroSit = '', mes = hoje().slice(0, 7), diaSel = hoje(), relogio, tAviso, ocupado = false;
const aviso = t => { const a = $('#aviso'); a.textContent = t; a.classList.add('on'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('on'), 4200); };
const IC = { hoje: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', agenda: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>', empresas: '<path d="M3 21V9l6 4V9l6 4V4h6v17zM8 17h.01M12 17h.01M16 17h.01"/>', horas: '<path d="M5 20V11M12 20V4M19 20v-6"/>', mais: '<path d="M4 7h16M4 12h16M4 17h16"/>', painel: '<path d="M3 11l9-7 9 7M6 9v11h12V9M10 20v-6h4v6"/>', financas: '<path d="M12 3v18M16.5 7.5c-1-1.5-2.5-2-4.5-2-2.5 0-4.5 1-4.5 3.25S9.500 12 12 12s4.500 1 4.500 3.250-2 3.250-4.500 3.250c-2 0-3.500-.5-4.500-2"/>' };
IC.despesas = IC.financas; IC.auditoria = '<path d="M9 4h6v3H9zM7 5H5v16h14V5h-2M8.500 14l2.500 2.500 4.500-5"/>';
const etSt = v => { const a = v.ini && !v.fim, s = a ? 'Em andamento' : v.status; const atras = v.status === 'Planejado' && !v.ini && v.data < hoje(); return `<span class="et ${a || s === 'Realizado' ? 'ok' : atras || s === 'Parcial' ? 'at' : s === 'Não realizado' ? 'er' : ''}">${atras ? 'Falta registrar' : esc(s)}</span>`; };

function cartaoVisita(v, data) {
  const e = E.emp.get(v.emp), a = v.ini && !v.fim;
  const pode = !leitor() && !v.ini && ['Planejado', 'Reprogramado'].includes(v.status) && v.data === hoje();
  return `<article class="c ${a ? 'anda' : ''}"><div class="li"><h3>${esc(nomeEmp(v))}</h3>${etSt(v)}</div>
  <p class="m">${data ? br(v.data) + ' · ' : ''}${v.hora ? esc(v.hora) + ' · ' : ''}${v.emp ? esc(v.tipo) + ' · ' : ''}hora ${classeDe(v.tipo) === 'Deslocamento' ? 'de deslocamento' : classeDe(v.tipo).toLowerCase()}${v.etapa ? ' · ' + esc(v.etapa) : ''}${prog(e) ? ' · ' + esc(prog(e)) : ''} · planejado ${h(num(v.horasPlan))}${leitor() ? ' · ' + esc(v.consultor) : ''}</p>
  ${v.atividade ? `<p>${esc(v.atividade)}</p>` : ''}
  ${v.ini ? `<p class="m"><b>${hm(v.ini.t)}${v.fim ? ' às ' + hm(v.fim.t) + ' · ' + h(real(v)) : ''}</b>${v.manual ? ' · horário digitado' : ''}</p><p class="m">Chegada: ${textoLocal(v.ini, e)}</p>${v.fim ? `<p class="m">Saída: ${textoLocal(v.fim, e)}</p>` : ''}` : ''}
  ${leitor() ? (v.resultado ? `<p class="m">Resultado: ${esc(v.resultado)}</p>` : '') : `<div class="bt">${a ? `<button class="fim" data-a="encerrar" data-id="${esc(v.id)}">Encerrar</button>` : ''}${pode ? `<button class="p" data-a="iniciar" data-id="${esc(v.id)}">Iniciar</button>` : ''}<button data-a="visita" data-id="${esc(v.id)}">${a ? 'Anotar' : v.status === 'Planejado' && v.data < hoje() ? 'Registrar horas' : 'Abrir'}</button></div>`}</article>`;
}
const vazio = (t, b = '') => `<div class="c"><p class="m">${t}</p>${b}</div>`;
const bNova = d => coord() ? '' : `<div class="bt"><button class="p" data-a="novaVisita" data-d="${d}">+ Planejar visita</button><button data-a="novaHora" data-d="${d}">+ Deslocamento ou escritório</button>${mentor() ? '' : '<button data-a="novaEmpresa">+ Nova empresa</button>'}</div>`;

const capa = t => `<div class="capa${t ? ' g1' : ''}"><span class="logo"><img src="logo-fiepi.png" alt="Sistema FIEPI: SESI, SENAI, IEL" width="803" height="527"></span>${t ? `<p><b>Campo Consultoria</b>${t}</p>` : ''}</div>`;
const TELAS = {
  despesas: () => telaDespesas(), financas: () => telaFinancas(), auditoria: () => telaAuditoria(),
  hoje() {
    const a = andando(), vs = viss(), hj = vs.filter(v => v.data === hoje() && v !== a), atr = vs.filter(v => v.status === 'Planejado' && !v.ini && v.data < hoje());
    const doDia = vs.filter(v => v.data === hoje()), pl = soma(doDia, plan), re = soma(doDia, real);
    const pend = [...E.emp.values(), ...E.vis.values(), ...E.prod.values(), ...E.desp.values()].filter(x => (x.consultor || x.autor) === E.cfg.consultor && x.upd > (E.cfg.ultimoEnvio || '')).length;
    return capa() + (a ? `<section class="c anda"><p class="m">Em andamento em</p><h2>${esc(nomeEmp(a))}</h2><p class="rel" id="rel" data-t="${esc(a.ini.t)}"></p>${cartaoRod(a)}</section>` : '') +
      `<section class="c"><div class="ns"><div><b>${h(pl)}</b><span>planejadas hoje</span></div><div><b>${h(re)}</b><span>realizadas hoje</span></div><div><b>${doDia.length}</b><span>atividades no dia</span></div></div>${pl > E.cfg.horasDia ? `<p class="nota">O dia passa de ${h(E.cfg.horasDia)} de trabalho.</p>` : ''}</section>` + bNova(hoje()) + blocoPrazos(emps()) +
      (hj.length ? hj.map(v => cartaoVisita(v)).join('') : a ? '' : vazio('Nenhuma visita planejada para hoje.')) +
      (atr.length ? `<h2>Faltam registrar (${atr.length})</h2>` + atr.slice(-15).reverse().map(v => cartaoVisita(v, 1)).join('') : '') +
      (pend ? `<div class="nota in">${pend} registro(s) ainda não enviados à coordenação. <button class="t" data-a="enviar">Enviar agora</button></div>` : '');
  },
  agenda() {
    const ini = deDia(mes + '-01'), n = new Date(ini.getFullYear(), ini.getMonth() + 1, 0).getDate(), vs = viss(); let g = 'DSTQQSS'.split('').map(x => `<span>${x}</span>`).join('') + '<i></i>'.repeat(ini.getDay());
    for (let i = 1; i <= n; i++) { const d = `${mes}-${p2(i)}`, w = deDia(d).getDay(), t = soma(vs.filter(v => v.data === d), v => v.fim ? real(v) : plan(v)); g += `<button class="${w % 6 && !folga(d) ? '' : 'fds'} ${d === hoje() ? 'hj' : ''}" aria-pressed="${d === diaSel}" aria-label="${br(d)}, ${h(t)}" data-a="dia" data-d="${d}">${i}<small>${t ? Math.round(t * 10) / 10 + 'h' : ''}</small></button>`; }
    const l = vs.filter(v => v.data === diaSel);
    return `<section class="c"><div class="li"><button data-a="mes" data-n="-1" aria-label="Mês anterior">‹</button><h2>${rotMes(mes)}</h2><button data-a="mes" data-n="1" aria-label="Próximo mês">›</button></div><div class="cal">${g}</div></section><h2>${deDia(diaSel).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>${bNova(diaSel)}${l.length ? l.map(v => cartaoVisita(v)).join('') : vazio('Nenhuma visita neste dia.')}`;
  },
  empresas() {
    return `<label>Buscar empresa, cidade ou CNPJ<input id="busca" type="search" value="${esc(busca)}"></label><label>Situação<select id="fsit"><option value="">Todas</option>${SITUACOES.map(s => `<option ${s === filtroSit ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label>Programa<select id="fprog"><option value="">Todos</option>${programas().map(s => `<option ${s === filtroProg ? 'selected' : ''}>${s}</option>`).join('')}</select></label>${leitor() || mentor() ? '' : '<button class="p" data-a="novaEmpresa">+ Nova empresa</button>'}<div id="lista" style="display:grid;gap:12px;grid-template-columns:minmax(0,1fr)">${listaEmp()}</div>`;
  },
  horas() {
    const vs = viss().filter(v => v.data.startsWith(mes)), pl = soma(vs, plan), re = soma(vs, real), du = E.cfg.meses.find(m => m.mes === mes)?.dias_uteis, cap = du && !(coord() && !filtroCons) ? du * E.cfg.horasDia : 0;
    const por = new Map(); for (const v of vs) { const k = v.emp || ''; const x = por.get(k) || { n: v.emp ? nomeEmp(v) : 'Sem empresa', p: 0, r: 0, d: new Set() }; x.p += plan(v); x.r += real(v); if (v.fim) x.d.add(v.data); por.set(k, x); }
    const tp = TIPOS.map(t => [t, soma(vs.filter(v => v.tipo === t), plan), soma(vs.filter(v => v.tipo === t), real)]).filter(x => x[1] || x[2]), pg = [...new Set([...programas(), ...vs.map(v => E.emp.get(v.emp)?.programa || ''), ''])].map(p => { const l = vs.filter(v => (E.emp.get(v.emp)?.programa || '') === p); return [p || 'Sem programa', soma(l, plan), soma(l, real)]; }).filter(x => x[1] || x[2]);
    const tab = (c, l) => `<div class="rola"><table><thead><tr>${c.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${l.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    return `<section class="c"><div class="li"><button data-a="mes" data-n="-1" aria-label="Mês anterior">‹</button><h2>${rotMes(mes)}</h2><button data-a="mes" data-n="1" aria-label="Próximo mês">›</button></div><div class="ns"><div><b>${h(pl)}</b><span>planejadas</span></div><div><b>${h(re)}</b><span>realizadas</span></div>${cap ? `<div><b>${h(cap)}</b><span>capacidade (${du} dias úteis)</span></div>` : ''}</div>${cap ? `<div class="ba ${pl > cap ? 'x' : ''}"><i style="width:${Math.min(100, pl / cap * 100)}%"></i></div>` : ''}</section>` +
      (por.size ? `<section class="c"><h2>Por empresa</h2>${tab(['Empresa', 'Plan.', 'Real.', 'Dias'], [...por.values()].sort((a, b) => b.r + b.p - a.r - a.p).map(x => [esc(x.n), h(x.p), h(x.r), x.d.size]))}</section><section class="c"><h2>Por programa</h2>${tab(['Programa', 'Plan.', 'Real.'], pg.map(x => [x[0], h(x[1]), h(x[2])]))}</section><section class="c"><h2>Por tipo de hora</h2>${tab(['Hora', 'Plan.', 'Real.', '% real.'], porClasse(vs, plan).map(([c, p], i) => { const r = porClasse(vs, real)[i][1]; return [c, h(p), h(r), pct(r, re)]; }))}<p class="m">Só a consultoria consome as horas contratadas e gera receita. A assessoria educacional é apropriada em Educação.</p></section><section class="c"><details style="border:0;padding:0"><summary><b>Ver por atividade</b></summary>${tab(['Atividade', 'Plan.', 'Real.'], tp.map(x => [x[0], h(x[1]), h(x[2])]))}</details></section>` : vazio('Nenhuma visita neste mês.'));
  },
  painel: () => telaInicio(),
  mais() {
    const c = E.cfg; if (auditor()) return maisAuditor();
    return (coord() ? (limitado() ? '' : `<section class="c"><h2>Avisos de prazo por e-mail</h2><p class="m">Gera o arquivo que o Power Automate lê todo dia para enviar os avisos. Gere de novo sempre que importar os arquivos dos consultores.${c.ultimoAviso ? ' Último arquivo: ' + new Date(c.ultimoAviso).toLocaleString('pt-BR') : ''}</p><div class="bt"><button class="p" data-a="avisos">Gerar avisos</button><button data-a="emails">E-mails e teste</button></div></section>`) + `<section class="c"><h2>Arquivos dos consultores</h2><p class="m">Pode importar o mesmo arquivo de novo: vale sempre o registro mais recente.</p><div class="bt"><button class="p" data-a="importar">Importar arquivos</button><button data-a="csvVis">Visitas para Excel</button><button data-a="csvEmp">Empresas para Excel</button></div></section>${coordenador() ? `<section class="c"><h2>Equipe e perfis</h2><p class="m">Cadastre pessoas, escolha o perfil e os programas de cada uma. Só o Coordenador vê esta opção.</p><div class="bt"><button class="p" data-a="pessoas">Cadastrar pessoas</button><button data-a="enviaEquipe">Enviar equipe aos aparelhos</button></div></section>` : ''}<section class="c"><h2>Mentores educacionais</h2><p class="m">Gera o arquivo com as empresas contratadas e em execução que têm assessoria, com contato e data de início. Envie só aos mentores, sempre que houver empresa nova.</p><button data-a="enviaMentor">Enviar empresas aos mentores</button></section>`
      : `<section class="c"><h2>Enviar à coordenação</h2><p class="m">Gera um arquivo com seu plano, empresas e horas. Escolha WhatsApp, e-mail ou Teams. ${c.ultimoEnvio ? 'Último arquivo gerado: ' + new Date(c.ultimoEnvio).toLocaleString('pt-BR') : 'Nenhum arquivo gerado ainda.'}</p><button class="p" data-a="enviar">Enviar meu arquivo</button></section>
      ${mentor() ? '<section class="c"><h2>Empresas para assessoria</h2><p class="m">Abra aqui o arquivo Empresas_Mentoria que a Gestão mandar.</p><button data-a="importar">Receber empresas</button></section>' : `${bloq('B+P') ? '' : '<section class="c"><h2>Retorno da auditoria</h2><p class="m">Abra aqui o arquivo Auditoria que o auditor mandar.</p><button data-a="importar">Receber retorno</button></section>'}<section class="c" ${bloq('B+P') ? 'hidden' : ''}><h2>Minha carteira do SGT</h2><p class="m">Carregue o arquivo carteira_config.json que a coordenação mandar. Traz suas empresas em andamento e as horas previstas.</p><button data-a="carteira">Carregar carteira</button></section>`}
      <section class="c"><h2>Localização (GPS)</h2><p class="m">O app lê a posição só quando você toca em Iniciar, Encerrar ou Salvar local. Não acompanha o trajeto.</p><label class="ck"><input type="checkbox" id="gpsOk" ${c.gpsOk ? 'checked' : ''}> Registrar minha localização nas visitas</label><button data-a="testeGps">Testar GPS</button><p id="tg" class="m" role="status"></p></section>`) +
      (mentor() ? '' : `<section class="c"><h2>Produtos e fichas</h2><p class="m">${produtos().filter(p => p.ativo).length} produtos ativos. ${coord() ? 'Crie ou ajuste produtos e envie o catálogo aos consultores.' : 'Você pode criar produtos; eles seguem para a coordenação no seu arquivo.'}</p><div class="bt"><button class="p" data-a="catalogo">Ver produtos</button>${coord() ? '<button data-a="enviaCat">Enviar catálogo à equipe</button>' : '<button data-a="importar">Receber catálogo</button>'}</div></section>`) + `<section class="c"><h2>Cópia de segurança</h2><p class="m">Os dados ficam neste aparelho. Limpar os dados do navegador apaga tudo: guarde uma cópia toda semana.</p><div class="bt"><button data-a="backup">Salvar cópia</button>${coord() ? '' : '<button data-a="importar">Recuperar cópia</button>'}</div></section>
      <section class="c"><h2>Perfil</h2><p>${esc(quem())} · ${esc(papel())}</p>${SEM_ACESSO[quem()] ? `<p class="m">Sem acesso a: ${esc(SEM_ACESSO[quem()].join(' e '))}.</p>` : SO_ACESSO[quem()] ? `<p class="m">Acesso somente a: ${esc(SO_ACESSO[quem()].join(' e '))}.</p>` : ''}<div class="bt">${GESTAO[quem()] && CONSULTORES[quem()] ? `<button class="p" data-a="alterna">${coord() ? 'Usar como consultor' : 'Usar como Gestão'}</button>` : ''}<button data-a="perfil">Trocar perfil</button></div></section>`;
  }
};
const cartaoRod = a => `<p class="m">${esc(a.tipo)} · início ${hm(a.ini.t)}</p><p class="m">${textoLocal(a.ini, E.emp.get(a.emp))}</p><div class="bt"><button class="fim" data-a="encerrar" data-id="${esc(a.id)}">Encerrar</button><button data-a="visita" data-id="${esc(a.id)}">Anotar</button></div>`;
const nomesCons = () => [...new Set([...E.emp.values(), ...E.vis.values(), ...[...E.desp.values()].filter(d => !d.del)].filter(livre).map(x => x.consultor))].sort();
function listaEmp() {
  const q = semAc(busca), qd = busca.replace(/\D/g, ''); const l = emps().filter(e => (!filtroSit || e.situacao === filtroSit) && (!filtroProg || e.programa === filtroProg) && (!q || semAc(e.nome + ' ' + e.cidade).includes(q) || (qd.length > 2 && (e.cnpj || '').includes(qd))));
  return l.length ? l.map(e => { const s = saldo(e), pr = !mentor() && ACEITAS.includes(e.situacao) ? num(e.horasPrev) : 0; return `<button class="c" data-a="empresa" data-id="${esc(e.id)}"><span class="li"><b>${esc(e.nome)}</b><span class="et">${esc(e.situacao)}</span></span><span class="m">${esc([prog(e), e.cidade, e.porte, e.idSgt && 'SGT ' + e.idSgt, (leitor() || mentor()) && e.consultor].filter(Boolean).join(' · '))}</span>${pr ? `<span class="ba ${s.feitas > pr ? 'x' : ''}"><i style="width:${Math.min(100, s.feitas / pr * 100)}%"></i></span><span class="m">${h(s.feitas)} de ${h(pr)} · falta agendar ${h(s.agendar)}</span>` : ''}${prazos(e).map(p => `<span>${textoPrazo(p)}</span>`).join('')}</button>`; }).join('') : vazio(emps().length ? 'Nenhuma empresa com esse filtro.' : auditor() ? 'Nenhum atendimento ainda. Toque em Mais > Receber atendimentos.' : mentor() ? 'Nenhuma empresa ainda. Peça o arquivo das empresas à Gestão e toque em Mais > Receber empresas.' : 'Nenhuma empresa ainda. Cadastre a primeira prospecção.');
}

function desenha() {
  clearInterval(relogio);
  if (!E.cfg.modo) { $('#topo').innerHTML = '<h1>Campo Consultoria</h1>'; $('#nav').innerHTML = ''; $('#tela').innerHTML = inicio(); return; }
  const abas = auditor() ? [['auditoria', 'Auditoria'], ['empresas', 'Empresas'], ['mais', 'Mais']] : coord() ? [['painel', 'Início'], ['agenda', 'Agenda'], ['empresas', 'Empresas'], ['horas', 'Horas'], ['financas', 'Finanças'], ['mais', 'Mais']] : [['hoje', 'Hoje'], ['agenda', 'Agenda'], ['empresas', 'Empresas'], ['horas', 'Horas'], ['despesas', 'Despesas'], ['mais', 'Mais']];
  if (!abas.some(a => a[0] === aba)) aba = abas[0][0];
  $('#topo').innerHTML = `<div><h1>${abas.find(a => a[0] === aba)[1]}</h1><small>${esc(quem())}${coord() ? ' · ' + esc(GESTAO[E.cfg.gestor]) : mentor() ? ' · Mentor educacional' : auditor() ? ' · Auditor' : ''}</small></div><div class="lado"><span class="rede">${navigator.onLine ? 'com internet' : 'sem internet'}</span>${sino()}</div>`;
  $('#nav').innerHTML = abas.map(([k, t]) => `<button data-a="aba" data-k="${k}" ${k === aba ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>${t}</button>`).join('');
  $('#tela').innerHTML = (aba === 'painel' ? capa() : '') + (coord() && aba !== 'mais' && nomesCons().length ? `<label>Consultor ou mentor<select id="fcons"><option value="">Todos</option>${nomesCons().map(c => `<option ${c === filtroCons ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>` : '') + TELAS[aba]() + (coord() && aba === 'horas' ? blocoEquipe() : '');
  const r = $('#rel'); if (r) { const f = () => { const s = Math.max(0, Math.floor((Date.now() - new Date(r.dataset.t)) / 1000)); r.textContent = `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`; }; f(); relogio = setInterval(f, 1000); }
}
const inicio = () => telaEntrada();
// como gestão guarda o gestor; como consultor guarda o nome e só mantém o "último envio" se for a mesma pessoa
const cfgPerfil = (t, nome) => t === 'g' ? { ...E.cfg, modo: 'coordenacao', gestor: nome, consultor: '' } : { ...E.cfg, modo: t === 'm' ? 'mentor' : t === 'a' ? 'auditor' : 'consultor', gestor: '', consultor: nome, envioDe: nome, ultimoEnvio: E.cfg.envioDe === nome ? E.cfg.ultimoEnvio : '' };

/* ---------- formulários ---------- */
const op = (l, v) => l.map(x => `<option value="${esc(x)}" ${x === v ? 'selected' : ''}>${esc(x) || '—'}</option>`).join('');
const folha = html => { const d = $('#folha'); d.innerHTML = html; if (!d.open) d.showModal(); d.scrollTop = 0; };
const fecha = () => $('#folha').open && $('#folha').close();
const cab = t => `<div class="cab"><h2>${t}</h2><button type="button" class="t" data-a="fechar">Fechar</button></div>`;
const NOVO = '__novo';
const opProd = (p, v = '') => op([...new Set(['', ...nomesProd(p), v])], v) + `<option value="${NOVO}">+ Cadastrar novo produto…</option>`;
function formEmpresa(e = {}) {
  if (!e.programa && programas().length === 1) e = { ...e, programa: programas()[0] };
  const c = (k, t, x = '') => `<label class="${x.includes('data-w') ? 'w' : ''}">${t}<input name="${k}" value="${esc(e[k])}" ${x}></label>`;
  folha(`<form id="fEmp" data-id="${esc(e.id || '')}" data-copia="${esc(e.copia || '')}">${cab(e.id ? 'Editar empresa' : e.copia ? 'Novo atendimento' : 'Nova empresa')}<div class="g"><label>Programa<select name="programa">${op([...new Set(['', ...programas(), e.programa || ''])], e.programa || '')}</select></label><label>Produto / modalidade<select name="modalidade">${opProd(e.programa, e.modalidade)}</select></label>${c('nome', 'Nome da empresa *', 'required maxlength="120" data-w')}${c('cnpj', 'CNPJ', 'inputmode="numeric" maxlength="18"')}${c('cidade', 'Cidade *', 'required maxlength="60" list="lcid" autocomplete="off"')}${listaCid()}
  <label class="w">Setor da indústria *<select name="segmento">${op(['', ...SEGMENTOS], e.segmento || '')}</select></label><label>Porte<select name="porte">${op([...new Set(['', ...portesDe(e.programa), e.porte || ''])], e.porte || '')}</select></label><label>Horas previstas<input name="horasPrev" value="${esc(e.horasPrev)}" type="number" min="0" max="1000" step="0.5"></label><label class="w">Situação<select name="situacao">${op(e.id && estado(e.id) ? [e.situacao] : SITUACOES.filter(s => ![AUD, PEND].includes(s)), e.situacao || 'Prospecção')}</select></label><label class="w">Motivo de não ter interesse *<select name="motivo">${op(['', ...MOTIVOS], e.motivo || '')}</select></label>${c('dataAceite', 'Data do aceite/contrato *', 'type="date"')}${c('dataInicio', 'Data de início (em execução) *', 'type="date"')}${c('dataAssessoria', 'Início da assessoria educacional', 'type="date"')}${c('dataFimPrev', 'Data final prevista *', 'type="date"')}${c('dataFim', 'Concluído em *', 'type="date"')}<div class="nota in w" id="pz" hidden></div>
  ${c('contato', 'Contato', 'maxlength="80"')}${c('cargo', 'Cargo', 'maxlength="60"')}${c('telefone', 'Telefone', 'type="tel" maxlength="20"')}${c('email', 'E-mail', 'type="email" maxlength="100"')}${c('endereco', 'Endereço', 'maxlength="160" data-w')}
  ${c('idSgt', 'ID SGT', 'inputmode="numeric" maxlength="12"')}<label class="w">Observações<textarea name="obs" maxlength="2000">${esc(e.obs)}</textarea></label></div><p class="nota er" id="erro" hidden></p><button class="p">Salvar empresa</button>${e.id ? `<button type="button" class="t per" data-a="apagaEmp" data-id="${esc(e.id)}">Excluir empresa</button>` : ''}</form>`);
  ajustaEmp($('#fEmp'));
}
// preenche modalidade, horas e datas conforme programa, porte e situação
function ajustaEmp(f, mudou) {
  const x = f.elements, v = k => x[k].value, aceito = ACEITAS.includes(v('situacao')), exec = INICIADAS.includes(v('situacao'));
  if (mudou === 'modalidade' && v('modalidade') === NOVO) { const { modalidade, ...d } = Object.fromEntries(new FormData(f)); return formProduto({ programa: v('programa') }, { ...(E.emp.get(f.dataset.id) || {}), ...d, id: f.dataset.id, copia: f.dataset.copia }); }
  if (mudou === 'programa') { x.modalidade.innerHTML = opProd(v('programa')); const pt = v('porte'), l = ['', ...portesDe(v('programa'))]; x.porte.innerHTML = op(l, l.includes(pt) ? pt : ''); }
  if (['programa', 'modalidade', 'porte'].includes(mudou)) x.horasPrev.value = horasDe({ programa: v('programa'), modalidade: v('modalidade'), porte: v('porte') }) || (mudou === 'porte' ? v('horasPrev') : '');
  if (mudou === 'situacao') { if (v('situacao') === CONTR && !v('dataAceite')) x.dataAceite.value = hoje(); if (v('situacao') === EXEC && !v('dataInicio')) x.dataInicio.value = hoje(); if (v('situacao') === FIM && !v('dataFim')) x.dataFim.value = hoje(); }
  const pd = prodDe({ programa: v('programa'), modalidade: v('modalidade') }); if (pd?.prazoDias && v('programa') !== 'B+P' && v('dataInicio') && ['programa', 'modalidade', 'dataInicio', 'situacao'].includes(mudou) && (mudou !== 'situacao' || !v('dataFimPrev'))) x.dataFimPrev.value = maisDias(v('dataInicio'), pd.prazoDias);
  const e = { ...(E.emp.get(f.dataset.id) || {}), ...Object.fromEntries(new FormData(f)) }, r = final(e), mostra = (k, s) => { x[k].closest('label').hidden = !s; };
  mostra('modalidade', v('programa')); mostra('dataAceite', aceito); mostra('dataInicio', exec); mostra('dataAssessoria', exec && temAssessoria(e)); mostra('dataFimPrev', exec && !r.auto && e.programa !== 'B+P'); mostra('dataFim', v('situacao') === FIM); mostra('motivo', v('situacao') === 'Sem interesse');
  const t = prazos(e).map(p => `<b>${esc(p.txt)}</b>${p.data ? ': ' + quando(p) : ''}`); if (r.min && e.situacao === EXEC) t.push(`Não finalizar antes de ${br(r.min)}`);
  $('#pz').hidden = !t.length; $('#pz').innerHTML = t.join('<br>');
}
function verEmpresa(id) {
  const e = E.emp.get(id); if (!e) return; const s = saldo(e), vs = visEmp(id), pro = soma(vs.filter(v => v.tipo === 'Prospecção'), real), tel = (e.telefone || '').replace(/[^\d+]/g, '');
  folha(`<div class="cx">${cab(esc(e.nome))}<section class="c"><div class="li"><span class="et">${esc(e.situacao)}</span><span class="m">${esc([prog(e), e.cidade, e.porte, e.segmento, e.motivo && 'Motivo: ' + e.motivo].filter(Boolean).join(' · '))}</span></div>${mentor() ? `<div class="ns"><div><b>${h(soma(vs.filter(v => v.tipo === 'Assessoria educacional'), real))}${auditavel(e) ? ` de ${ASSESSORIA_BMP} h` : ''}</b><span>sua assessoria nesta empresa</span></div></div></section>` : `<div class="ns"><div><b>${h(num(e.horasPrev))}</b><span>previstas</span></div><div><b>${h(s.feitas)}</b><span>executadas</span></div><div><b>${h(s.fut)}</b><span>agendadas</span></div><div><b>${h(s.agendar)}</b><span>falta agendar</span></div></div><p class="m">Fora do saldo: prospecção ${h(pro)}, deslocamento ${h(soma(vs.filter(v => classeDe(v.tipo) === 'Deslocamento'), real))}${temAssessoria(e) ? `, assessoria ${h(soma(vs.filter(v => v.tipo === 'Assessoria educacional'), real))}${auditavel(e) ? ` de ${ASSESSORIA_BMP} h` : ''} (Educação)` : ''}${num(e.horasExecSgt) ? ` · SGT informa ${h(num(e.horasExecSgt))} executadas` : ''}</p></section>`}${ACEITAS.includes(e.situacao) ? `<section class="c"><h2>Prazos</h2><p class="m">${[e.dataAceite && 'Aceito em ' + br(e.dataAceite), e.dataInicio && 'Iniciado em ' + br(e.dataInicio), iniAss(e) && 'Assessoria iniciada em ' + br(iniAss(e)), final(e).min && 'Finalizar a partir de ' + br(final(e).min), final(e).max && 'Data final ' + br(final(e).max), e.situacao === FIM && e.dataFim && 'Concluído em ' + br(e.dataFim)].filter(Boolean).join('<br>')}</p>${prazos(e).filter(p => !p.aud).map(p => `<span>${textoPrazo(p)}</span>`).join('')}</section>` : ''}${blocoAud(e)}
  <section class="c" ${auditor() ? 'hidden' : ''}>${e.contato || e.telefone || e.email || e.endereco ? `<p>${[e.contato && esc(e.contato) + (e.cargo ? ', ' + esc(e.cargo) : ''), esc(e.telefone), esc(e.email), esc(e.endereco)].filter(Boolean).join('<br>')}</p>` : '<p class="m">Sem contato cadastrado.</p>'}${e.obs ? `<p class="m">${esc(e.obs)}</p>` : ''}<p class="m">Local da empresa: ${e.loc ? `salvo (±${+e.loc.prec} m) <a href="https://www.google.com/maps?q=${+e.loc.lat},${+e.loc.lng}" target="_blank" rel="noopener">ver no mapa</a>` : 'não salvo'}</p><div class="bt">${tel ? `<a class="b" href="tel:${esc(tel)}">Ligar</a>` : ''}${leitor() || mentor() ? '' : `<button data-a="editaEmp" data-id="${esc(id)}">Editar</button><button data-a="localEmp" data-id="${esc(id)}">${e.loc ? 'Atualizar local' : 'Salvar local (estou aqui)'}</button>`}</div></section>
  ${auditor() ? '' : blocoFin(e)}${leitor() ? '' : `<button class="p" data-a="novaVisita" data-emp="${esc(id)}" data-d="${hoje()}">+ Planejar visita</button>${mentor() ? '' : `<button data-a="outroAtend" data-id="${esc(id)}">+ Outro atendimento para esta empresa</button>`}`}<h2>Histórico (${vs.length})</h2>${vs.length ? vs.slice().reverse().map(v => cartaoVisita(v, 1)).join('') : vazio('Nenhuma visita ainda.')}</div>`);
}
function formVisita(v = {}) {
  const l = emps().filter(e => e.id === v.emp || !FECHADAS.includes(e.situacao));
  if (!l.length && !v.id && !v.tipo) { if (mentor()) return aviso('Receba antes as empresas: Mais > Receber empresas.'); aviso('Cadastre a empresa primeiro.'); return formEmpresa(); }
  const e = E.emp.get(v.emp), tipo = v.tipo || (mentor() ? 'Assessoria educacional' : e && [CONTR, EXEC, PEND].includes(e.situacao) ? 'Consultoria' : 'Prospecção');
  folha(`<form id="fVis" data-id="${esc(v.id || '')}">${cab(v.id ? 'Visita ou atividade' : v.tipo ? 'Deslocamento ou escritório' : 'Planejar ou registrar visita')}<div class="g"><label class="w">Empresa<select name="emp"><option value="">Sem empresa (escritório)</option>${l.map(x => `<option value="${esc(x.id)}" ${x.id === v.emp ? 'selected' : ''}>${esc(x.nome + (prog(x) ? ' · ' + prog(x) : ''))}</option>`).join('')}</select></label><label>Data *<input type="date" name="data" required value="${esc(v.data || hoje())}"></label><label>Hora prevista<input type="time" name="hora" value="${esc(v.hora || '')}"></label><label>Atividade e tipo de hora<select name="tipo">${opTipos(tipo)}</select></label><label>Etapa<select name="etapa">${op([...new Set([...etapasDe(e), v.etapa || ''])], v.etapa || '')}</select></label><label>Horas planejadas *<input type="number" name="horasPlan" min="0" max="24" step="0.25" required value="${esc(v.horasPlan ?? 4)}"></label>
  ${v.id ? `<label>Situação<select name="status">${op(STATUS, v.status)}</select></label>` : '<label>Repetir por (semanas)<input type="number" name="rep" min="1" max="26" value="1"></label>'}<label class="w">Atividade planejada<textarea name="atividade" maxlength="2000">${esc(v.atividade)}</textarea></label></div>
  ${v.id ? `<section class="c"><h2>O que foi realizado</h2><p class="m">Iniciar e Encerrar preenchem os horários. Se você digitar ou corrigir, a visita fica marcada como "horário digitado".</p><div class="g"><label>Chegada<input type="time" name="tIni" value="${hm(v.ini?.t)}"></label><label>Saída<input type="time" name="tFim" value="${hm(v.fim?.t)}"></label><label>Intervalo (minutos)<input type="number" name="intervalo" min="0" max="600" value="${esc(v.intervalo || 0)}"></label><label class="w">Resultado / evidência<textarea name="resultado" maxlength="2000">${esc(v.resultado)}</textarea></label><label class="w">Próximo passo<textarea name="proximo" maxlength="1000">${esc(v.proximo)}</textarea></label></div></section>` : `<details><summary><b>Já foi feito? Informe os horários</b></summary><div class="g" style="margin-top:10px"><label>Início<input type="time" name="tIni"></label><label>Fim<input type="time" name="tFim"></label><label>Intervalo (minutos)<input type="number" name="intervalo" min="0" max="600" value="0"></label><label class="w">Resultado / evidência<textarea name="resultado" maxlength="2000"></textarea></label></div><p class="m">Fica marcado como "horário digitado", sem GPS.</p></details>`}<p class="nota er" id="erro" hidden></p><button class="p">Salvar visita</button>${v.id ? `<button type="button" class="t per" data-a="apagaVis" data-id="${esc(v.id)}">Excluir visita</button>` : ''}</form>`); ajustaVis($('#fVis'));
}
const ajustaVis = f => { const e = f.elements.etapa; e.closest('label').hidden = classeDe(f.elements.tipo.value) !== 'Produtiva'; if (e.closest('label').hidden) e.value = ''; };
const erro = t => { const e = $('#erro'); if (e) { e.textContent = t; e.hidden = false; e.scrollIntoView({ block: 'center' }); } };
function cnpjOk(c) { if (!/^\d{14}$/.test(c) || /^(\d)\1+$/.test(c)) return false; const dv = n => { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += c[i] * p--; if (p < 2) p = 9; } return (s % 11 < 2 ? 0 : 11 - s % 11) == c[n]; }; return dv(12) && dv(13); }

async function salvaEmpresa(f) {
  const d = Object.fromEntries(new FormData(f)); for (const k in d) d[k] = d[k].trim(); d.cnpj = d.cnpj.replace(/\D/g, '');
  if (!d.nome || !d.cidade) return erro('Preencha o nome e a cidade.');
  if (!d.segmento) return erro('Escolha o setor da indústria.');
  if (d.situacao !== 'Sem interesse') d.motivo = ''; else if (!d.motivo) return erro('Escolha o motivo de a empresa não ter interesse.');
  d.cidade = acheCid(d.cidade)?.nome || d.cidade; // grafia única, para contar por cidade
  if (d.cnpj && !cnpjOk(d.cnpj)) return erro('CNPJ inválido. Confira os números ou deixe em branco por enquanto.');
  const a = E.emp.get(f.dataset.id), rep = d.cnpj && !FECHADAS.includes(d.situacao) && emps().find(e => e.cnpj === d.cnpj && e.id !== a?.id && !FECHADAS.includes(e.situacao) && (e.programa || '') === d.programa && (e.modalidade || '') === d.modalidade); if (rep) return erro(`Este CNPJ já tem atendimento aberto neste programa: "${rep.nome}".`);
  const aceito = ACEITAS.includes(d.situacao), exec = INICIADAS.includes(d.situacao);
  if (d.situacao === FIM && auditavel(d) && a?.situacao !== FIM) return erro('No B+P o atendimento só conclui depois da auditoria. Salve como Aceito/Em execução e use "Enviar para auditoria" na tela da empresa.');
  if (a && estado(a.id) && d.programa !== a.programa) return erro('Este atendimento já foi para auditoria: o programa não pode mudar.');
  if (aceito && !d.programa) return erro('Escolha o programa do atendimento.');
  if (aceito && !d.modalidade) return erro('Escolha o produto ou modalidade.');
  if (aceito && d.programa === 'B+P' && !d.porte) return erro('Informe o porte: ele define as horas e o prazo.');
  if (d.situacao === CONTR && !d.dataAceite) return erro('Informe a data do aceite/contrato.');
  if (exec && !d.dataInicio) return erro('Informe a data de início.');
  if (exec && d.programa !== 'B+P' && !d.dataFimPrev) return erro('Informe a data final prevista.');
  if (d.situacao === FIM && !d.dataFim) return erro('Informe a data da conclusão.');
  if (aceito && [d.dataAceite, exec && d.dataInicio, exec && d.dataAssessoria, d.situacao === FIM && d.dataFim].some(x => x && x > hoje())) return erro('Aceite, início, assessoria e conclusão não podem ter data futura.');
  if (exec && d.dataAceite && d.dataInicio < d.dataAceite) return erro('O início não pode ser antes do aceite.');
  if (d.situacao === FIM && d.dataFim < d.dataInicio) return erro('A conclusão não pode ser antes do início.');
  d.horasPrev = d.horasPrev === '' ? horasDe(d) : num(d.horasPrev);
  const x = muda(a || { id: novoId(), consultor: E.cfg.consultor, criado: new Date().toISOString(), ...(E.emp.get(f.dataset.copia)?.loc ? { loc: E.emp.get(f.dataset.copia).loc } : {}) }, d); await gravar({ emp: [x] }); aviso('Empresa salva no aparelho.'); desenha(); verEmpresa(x.id);
}
async function salvaVisita(f) {
  const d = Object.fromEntries(new FormData(f)), hp = num(d.horasPlan); if (d.tipo === 'Assessoria educacional' && ehTD(E.emp.get(d.emp))) return erro('Transformação Digital não tem horas de assessoria educacional. Escolha outra atividade.'); let a = E.vis.get(f.dataset.id); const novo = !a;
  if (!/^\d{4}-\d\d-\d\d$/.test(d.data)) return erro('Informe a data.');
  const b = { emp: d.emp, data: d.data, hora: d.hora, tipo: d.tipo, etapa: d.etapa, horasPlan: hp, atividade: d.atividade.trim(), ...(mentor() ? { programa: E.emp.get(d.emp)?.programa || '' } : {}) };
  if (!d.emp && COM_EMPRESA.includes(d.tipo)) return erro('Escolha a empresa desta visita ou deslocamento.');
  if (!a && !d.tIni && !d.tFim) {
    const n = Math.min(26, Math.max(1, Math.round(num(d.rep)) || 1)), l = [];
    for (let i = 0; i < n; i++) { const x = deDia(d.data); x.setDate(x.getDate() + 7 * i); l.push(muda({ id: novoId(), consultor: E.cfg.consultor, status: 'Planejado', criado: new Date().toISOString() }, { ...b, data: dia(x) })); }
    await gravar({ vis: l }); fecha(); desenha();
    const cheio = l.filter(v => soma(viss().filter(x => x.data === v.data), plan) > E.cfg.horasDia), fds = l.filter(v => deDia(v.data).getDay() % 6 === 0);
    return aviso(`${n > 1 ? n + ' visitas planejadas' : 'Visita planejada'}.${cheio.length ? ` Atenção: ${br(cheio[0].data)} passa de ${h(E.cfg.horasDia)}.` : ''}${fds.length ? ' Cai em fim de semana.' : ''}${l.some(v => folga(v.data)) ? ' Atenção: há data em feriado ou férias coletivas.' : ''}${l.some(v => { const e = E.emp.get(v.emp), m = e && final(e).max; return m && v.data > m; }) ? ' Atenção: há data depois do prazo final do atendimento.' : ''}`);
  }
  if (novo) { if (!d.tIni || !d.tFim) return erro('Informe o início e o fim, ou deixe os dois em branco para só planejar.'); if (num(d.rep) > 1) return erro('Para repetir por semanas, deixe os horários em branco.'); a = { id: novoId(), consultor: E.cfg.consultor, criado: new Date().toISOString(), data: d.data }; }
  const x = { ...b, status: d.status || 'Planejado', intervalo: num(d.intervalo), resultado: d.resultado.trim(), proximo: (d.proximo || '').trim() };
  if (d.tFim && !d.tIni) return erro('Informe também a chegada.');
  const naData = t => { const [H, M] = t.split(':').map(Number), y = deDia(d.data); y.setHours(H, M, 0, 0); return y.toISOString(); };
  const ponto = (t, velho) => !t ? null : velho && hm(velho.t) === t && a.data === d.data ? velho : { t: naData(t), digitado: true };
  x.ini = ponto(d.tIni, a.ini); x.fim = ponto(d.tFim, a.fim); x.manual = !!(x.ini?.digitado || x.fim?.digitado);
  if (x.ini && x.fim && new Date(x.fim.t) <= new Date(x.ini.t)) return erro('A saída precisa ser depois da chegada.');
  if (x.fim && new Date(x.fim.t) > new Date(Date.now() + 6e4)) return erro('A saída está no futuro. Confira a data e a hora.');
  if (x.fim && x.intervalo / 60 >= (new Date(x.fim.t) - new Date(x.ini.t)) / 36e5) return erro('O intervalo é maior que a visita.');
  const outra = andando(); if (x.ini && !x.fim && outra && outra.id !== a.id) return erro(`Encerre antes a visita em ${nomeEmp(outra)}.`);
  if (x.fim && x.status === 'Planejado') x.status = 'Realizado';
  if (['Realizado', 'Parcial'].includes(x.status) && !x.fim) return erro('Para marcar como realizada, informe a chegada e a saída.');
  if (novo) x.horasPlan = real(x);
  await gravar({ vis: [muda(a, x)], emp: avanca(d.emp, x) }); fecha(); desenha(); aviso('Visita salva no aparelho.');
}
// a primeira visita encerrada muda a situação e registra a data
const avanca = (id, v) => {
  const e = E.emp.get(id), o = {}; if (!e || !v.fim || mentor()) return []; // o cadastro da empresa é do consultor
  if (v.tipo === 'Prospecção' && e.situacao === 'Prospecção') o.situacao = 'Visitada';
  if (v.tipo === 'Consultoria' && e.situacao === CONTR && v.data >= (e.dataAceite || '')) { o.situacao = EXEC; o.dataInicio = v.data; const n = prodDe(e)?.prazoDias; if (n && e.programa !== 'B+P' && !e.dataFimPrev) o.dataFimPrev = maisDias(v.data, n); }
  if (v.tipo === 'Assessoria educacional' && [CONTR, EXEC].includes(e.situacao) && !e.dataAssessoria) o.dataAssessoria = v.data;
  return Object.keys(o).length ? [muda(e, o)] : [];
};

/* ---------- produtos: cadastro ---------- */
const resumoProd = p => { const hp = PORTES_PROD.filter(k => num(p.horasPorte?.[k])).map(k => `${k} ${h(num(p.horasPorte[k]))}`); return [p.codigo, hp.length ? hp.join(', ') : num(p.horas) ? h(num(p.horas)) : p.programa === 'B+P' ? 'horas pelo porte' : 'horas a definir', p.programa === 'B+P' ? 'prazo do programa' : p.prazoDias ? `${p.prazoDias} dias` : 'prazo a definir', p.etapas?.length ? `${p.etapas.length} etapas` : ''].filter(Boolean).join(' · '); };
function verCatalogo() {
  const l = produtos();
  folha(`<div class="cx">${cab('Produtos e fichas')}<button class="p" data-a="novoProd">+ Novo produto</button>${[...new Set([...PROGRAMAS_BASE.filter(p => !bloq(p)), ...l.map(p => p.programa)])].map(g => `<h2>${esc(g)}</h2>${l.filter(p => p.programa === g).sort((a, b) => (b.ativo ? 1 : 0) - (a.ativo ? 1 : 0)).map(p => `<button class="c" data-a="editaProd" data-id="${esc(p.id)}"><span class="li"><b>${esc(p.nome)}</b>${p.ativo ? '' : '<span class="et at">Desativado</span>'}</span><span class="m">${esc(resumoProd(p))}</span></button>`).join('')}`).join('')}</div>`);
}
let volta = null; // cadastro de empresa interrompido para criar o produto
function formProduto(p = {}, empresa = null) {
  volta = empresa; const novo = !p.id, ro = !novo && !podeProd(p), bp = p.programa === 'B+P', n = (k, t, v) => `<label>${t}<input name="${k}" type="number" min="0" max="2000" step="0.5" value="${esc(num(v) || '')}"></label>`;
  folha(`<form id="fProd" data-id="${esc(p.id || '')}">${cab(novo ? 'Novo produto' : 'Produto')}${ro ? '<p class="nota in">Só a coordenação altera este produto.</p>' : ''}<fieldset ${ro ? 'disabled' : ''}><div class="g"><label class="w">Programa ou portfólio *<input name="programa" list="lpg" required maxlength="50" value="${esc(p.programa)}" ${novo ? '' : 'readonly'}></label><datalist id="lpg">${programas().map(x => `<option value="${esc(x)}">`).join('')}</datalist><label class="w">Nome do produto ou ficha *<input name="nome" required maxlength="140" value="${esc(p.nome)}" ${novo ? '' : 'readonly'}></label>${novo ? '' : '<p class="m w">Para mudar o nome, desative este e crie outro. Assim o histórico não se perde.</p>'}
  <label>Código da ficha<input name="codigo" maxlength="30" value="${esc(p.codigo)}"></label><label>Prazo (dias corridos)<input name="prazoDias" type="number" min="0" max="1000" step="1" value="${esc(p.prazoDias || '')}"></label>${n('horas', 'Horas (qualquer porte)', p.horas)}<p class="m w">Se as horas mudam com o porte, preencha abaixo. No B+P, em branco vale 76, 106 e 116 h, e o prazo segue a regra do programa.</p>${PORTES_PROD.map(k => n('hp' + k, 'Horas ' + k, p.horasPorte?.[k])).join('')}
  <label class="w">Etapas (uma por linha)<textarea name="etapas" maxlength="2000">${esc((p.etapas || []).join('\n'))}</textarea></label><label class="ck w"><input type="checkbox" name="assessoria" ${p.assessoria ? 'checked' : ''}> Tem assessoria educacional (cobrar em ${DIAS_ASSESSORIA} dias)</label><label class="ck w"><input type="checkbox" name="ativo" ${p.ativo === false ? '' : 'checked'}> Ativo: aparece na lista ao cadastrar atendimento</label></div></fieldset><p class="nota er" id="erro" hidden></p>${ro ? '' : '<button class="p">Salvar produto</button>'}</form>`);
}
async function salvaProduto(f) {
  const d = Object.fromEntries(new FormData(f)), a = produtos().find(p => p.id === f.dataset.id), limpa = s => String(s || '').trim().replace(/\s+/g, ' ');
  if (a && !podeProd(a)) return erro('Só a coordenação altera este produto.');
  const nome = a ? a.nome : limpa(d.nome), programa = a ? a.programa : ([...PROGRAMAS_BASE, ...produtos().map(p => p.programa)].find(p => slug(p) === slug(limpa(d.programa))) || limpa(d.programa)), id = a?.id || idProd(programa, nome);
  if (!slug(programa) || !slug(nome)) return erro('Preencha o programa e o nome.');
  if (bloq(programa)) return erro('Seu perfil não tem acesso a este programa.');
  if (!a && produtos().some(p => p.id === id)) return erro('Este produto já existe neste programa. Procure na lista, inclusive entre os desativados.');
  const horasPorte = {}; for (const k of PORTES_PROD) if (num(d['hp' + k]) > 0) horasPorte[k] = num(d['hp' + k]);
  const x = { id, programa, nome, codigo: limpa(d.codigo), horas: num(d.horas), horasPorte, prazoDias: Math.round(num(d.prazoDias)), etapas: [...new Set(d.etapas.split('\n').map(limpa).filter(Boolean))].slice(0, 30), assessoria: d.assessoria === 'on', ativo: d.ativo === 'on', autor: coord() ? 'Coordenação' : E.cfg.consultor, upd: new Date().toISOString() };
  const v = volta; await gravar({ prod: [x] }); volta = null; desenha();
  if (v) { formEmpresa({ ...v, programa, modalidade: x.ativo ? nome : '' }); ajustaEmp($('#fEmp'), 'modalidade'); } else verCatalogo();
  aviso('Produto salvo no aparelho.');
}

/* ---------- avisos por e-mail (enviados pelo Power Automate, não pelo app) ---------- */
const DIAS_AVISO = [10, 5, 0], SEMANAS_VENCIDO = 8, ARQ_AVISOS = 'avisos_prazos.json';
const mailOk = s => /^[^\s@;,<>"]+@[^\s@;,<>"]+\.[^\s@;,<>"]+$/.test(s);
// datas em que um prazo gera e-mail: 10 e 5 dias antes, no dia e toda semana enquanto vencido
function datasAviso(venc) {
  const l = DIAS_AVISO.map(n => maisDias(venc, -n)).filter(d => d >= hoje()), fim = maisDias(venc > hoje() ? venc : hoje(), 7 * SEMANAS_VENCIDO);
  for (let d = maisDias(venc, 1); d <= fim; d = maisDias(d, 7)) if (d >= hoje()) l.push(d);
  return l;
}
function montaAvisos() {
  const m = mailsPes(), mts = MENTORES.map(n => m[n]).filter(Boolean), auds = AUDITORES.map(n => m[n]).filter(Boolean), grupos = new Map(), semData = [], difDias = (a, b) => Math.round((deDia(a) - deDia(b)) / 864e5);
  const poe = (data, quem, item) => { const k = data + '|' + quem; if (!grupos.has(k)) grupos.set(k, { data, quem, itens: [] }); grupos.get(k).itens.push(item); };
  for (const e of E.emp.values()) {
    if (e.del) continue;
    for (const p of prazos(e)) {
      if (!p.data) { if (!p.aud) semData.push(`${e.nome}: ${p.txt}`); continue; }
      for (const data of datasAviso(p.data)) { const item = { e, p, n: difDias(p.data, data) }; poe(data, p.dono === 'auditor' ? '#auditor' : e.consultor, item); if (mts.length && p.txt.includes('assessoria')) poe(data, '#mentor', item); }
    }
  }
  const avisos = [...grupos.values()].sort((a, b) => a.data.localeCompare(b.data)).map(g => {
    const aud = g.quem === '#auditor', mentor = g.quem === '#mentor' || aud, itens = g.itens.sort((a, b) => a.n - b.n), venc = itens.filter(i => i.n < 0).length;
    const para = [...new Set([...(aud ? auds : mentor ? mts : [m[g.quem]]), m.coordenacao].filter(Boolean))].join(';');
    const lin = itens.map(({ e, p, n }) => { const min = p.txt.startsWith('Finalizar') && final(e).min; return `<tr>${[e.nome, prog(e), ...(mentor ? [e.consultor] : []), p.txt + (min ? ` (não antes de ${br(min)})` : ''), br(p.data), n < 0 ? `vencido há ${-n} dia(s)` : n === 0 ? 'vence hoje' : `faltam ${n} dias`].map(x => `<td style="border:1px solid #c9d3e3;padding:6px 9px">${esc(x)}</td>`).join('')}</tr>`; }).join('');
    const cabs = ['Empresa', 'Programa', ...(mentor ? ['Consultor'] : []), 'O que fazer', 'Prazo', 'Situação'].map(x => `<th style="border:1px solid #c9d3e3;padding:6px 9px;background:#2957a4;color:#fff;text-align:left">${x}</th>`).join('');
    return { data: g.data, para, assunto: `Prazos da consultoria: ${itens.length} aviso(s)${venc ? `, ${venc} vencido(s)` : ''} - ${aud ? 'auditoria' : mentor ? 'assessoria educacional' : g.quem}`, corpo: `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#16242c"><p>Olá${mentor ? '' : ', ' + esc(g.quem.split(' ')[0])}. Estes atendimentos pedem atenção:</p><table style="border-collapse:collapse;font-size:14px"><tr>${cabs}</tr>${lin}</table><p>Se algo já foi feito, registre no app Campo Consultoria e envie seu arquivo à coordenação.</p><p style="color:#566872;font-size:12px">Aviso automático com dados de ${br(hoje())}.</p></div>` };
  });
  return { avisos, semData };
}
function formMails() {
  const m = mailsPes(), c = (k, t, x = '') => `<label class="w">${t}<input name="${esc(k)}" type="email" maxlength="120" value="${esc(m[k])}" ${x}></label>`;
  folha(`<form id="fMail">${cab('E-mails dos avisos')}<p class="m">Os endereços ficam só neste aparelho e no arquivo de avisos. A coordenação recebe cópia de tudo. Consultor sem e-mail: o aviso vai só para a coordenação.</p><div class="g">${c('coordenacao', 'Coordenação *', 'required')}${Object.keys(CONSULTORES).map(k => c(k, esc(k))).join('')}${MENTORES.map(k => c(k, esc(k) + ' (mentor: só prazos da assessoria)')).join('')}${AUDITORES.map(k => c(k, esc(k) + ' (auditor: auditoria e envio ao DN)')).join('')}</div><p class="nota er" id="erro" hidden></p><button class="p">Salvar e-mails</button><button type="button" data-a="avisoTeste">Gerar arquivo de teste (só para a coordenação, hoje)</button></form>`);
}
async function salvaMails(f) {
  const m = Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, v.trim()]).filter(x => x[1])), ruim = Object.entries(m).find(x => !mailOk(x[1]));
  if (!m.coordenacao) return erro('Informe o e-mail da coordenação.'); if (ruim) return erro(`E-mail inválido: ${ruim[1]}`);
  await gravar({ cfg: { ...E.cfg, mails: m } }); aviso('E-mails salvos neste aparelho.');
}
// no Chrome e no Edge do computador abre "Salvar como", para gravar direto na pasta e substituir o anterior
async function salvaAvisos(avisos) {
  const txt = JSON.stringify({ geradoEm: new Date().toISOString(), avisos });
  if (window.showSaveFilePicker) { try { const a = await showSaveFilePicker({ suggestedName: ARQ_AVISOS, types: [{ accept: { 'application/json': ['.json'] } }] }), w = await a.createWritable(); await w.write(txt); await w.close(); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  baixa(ARQ_AVISOS, txt, 'application/json'); return true;
}

/* ---------- arquivos ---------- */
const csvC = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
const n2 = v => String(Math.round(v * 100) / 100).replace('.', ',');
function baixa(nome, txt, tipo) { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([txt], { type: tipo })); a.href = u; a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4); }
const csv = (nome, cabs, lin) => baixa(nome, '\ufeff' + [cabs, ...lin].map(l => l.map(csvC).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
const meu = x => livre(x) && (leitor() || x.consultor === E.cfg.consultor);
const pacote = () => auditor() ? pacoteAud([...E.emp.keys()]) : JSON.stringify({ app: 'campo-bp', versao: 1, consultor: E.cfg.consultor, geradoEm: new Date().toISOString(), emp: [...E.emp.values()].filter(meu), vis: [...E.vis.values()].filter(meu), prod: [...E.prod.values()].filter(p => !bloq(p.programa) && (coord() || p.autor === E.cfg.consultor)), desp: [...E.desp.values()].filter(meu), rec: coord() ? [...E.rec.values()].filter(r => !bloq(r.programa)) : [], aud: [...E.aud.values()].filter(meu), pes: coord() ? listaPes() : [] });
const pacoteCat = () => JSON.stringify({ app: 'campo-bp', versao: 1, tipo: 'catalogo', consultor: '', pes: listaPes(), geradoEm: new Date().toISOString(), emp: [], vis: [], prod: [...E.prod.values()].filter(p => !bloq(p.programa)) });
// empresas para os mentores: sem observações; a data da assessoria já considera as visitas dos dois
const pacoteMentor = () => JSON.stringify({ app: 'campo-bp', versao: 1, tipo: 'mentoria', consultor: '', pes: listaPes(), geradoEm: new Date().toISOString(), emp: [...E.emp.values()].filter(e => livre(e) && paraMentor(e)).map(({ obs, ...e }) => ({ ...e, dataAssessoria: iniAss(e) })), vis: [], prod: [...E.prod.values()].filter(p => !bloq(p.programa)), aud: [...E.aud.values()].filter(a => !bloq(a.programa)) });
async function enviaMentor() {
  const txt = pacoteMentor(), n = JSON.parse(txt).emp.length; if (!n) return aviso('Nenhuma empresa contratada ou em execução com assessoria. Importe antes os arquivos dos consultores.');
  const nome = `Empresas_Mentoria_${hoje()}.txt`, arq = new File([txt], nome, { type: 'text/plain' });
  if (navigator.canShare?.({ files: [arq] })) { try { await navigator.share({ files: [arq], title: nome }); } catch (e) { if (e.name === 'AbortError') return aviso('Envio cancelado.'); baixa(nome, txt, 'text/plain'); } } else baixa(nome, txt, 'text/plain');
  aviso(`Arquivo gerado com ${n} empresa(s). No app do mentor: Mais > Receber empresas.`);
}
async function enviaCat() {
  if (!E.prod.size) return aviso('O catálogo ainda é o original: não há nada novo para enviar.');
  const nome = `Catalogo_Produtos_${hoje()}.txt`, arq = new File([pacoteCat()], nome, { type: 'text/plain' });
  if (navigator.canShare?.({ files: [arq] })) { try { await navigator.share({ files: [arq], title: nome }); } catch (e) { if (e.name === 'AbortError') return aviso('Envio cancelado.'); baixa(nome, pacoteCat(), 'text/plain'); } } else baixa(nome, pacoteCat(), 'text/plain');
  aviso('Catálogo gerado. Mande aos consultores: Mais > Receber catálogo.');
}
async function envia(backup) {
  const t = new Date().toISOString(), nome = `CampoBP_${semAc(coord() ? 'coordenacao' : auditor() ? 'auditoria' : E.cfg.consultor).replace(/[^a-z0-9]+/g, '-')}_${hoje()}.txt`, txt = pacote();
  const arq = new File([txt], nome, { type: 'text/plain' }); let ok = true;
  if (!backup && navigator.canShare?.({ files: [arq] })) { try { await navigator.share({ files: [arq], title: nome }); } catch (e) { if (e.name === 'AbortError') ok = false; else baixa(nome, txt, 'text/plain'); } } else baixa(nome, txt, 'text/plain');
  if (!ok) return aviso('Envio cancelado.');
  if (!backup) { await gravar({ cfg: { ...E.cfg, ultimoEnvio: t } }); desenha(); }
  aviso(backup ? 'Cópia salva na pasta de downloads.' : 'Arquivo gerado. Confira se ele chegou à coordenação.');
}
const escolhe = (mult) => new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.txt,.json,text/plain,application/json'; i.multiple = mult; i.onchange = () => ok([...i.files]); i.oncancel = () => ok([]); i.click(); });
const recOk = (x, s) => x && typeof x.id === 'string' && typeof x.consultor === 'string' && !isNaN(Date.parse(x.upd)) && (s === 'emp' ? typeof x.nome === 'string' : (s !== 'desp' || typeof x.tipo === 'string' && Number.isFinite(x.total)) && /^\d{4}-\d\d-\d\d$/.test(x.data) && [x.ini, x.fim].every(p => !p || !isNaN(Date.parse(p.t))));
const prodOk = x => x && typeof x.programa === 'string' && typeof x.nome === 'string' && x.id === idProd(x.programa, x.nome) && !isNaN(Date.parse(x.upd)) && (!x.etapas || Array.isArray(x.etapas));
async function importa(arqs) {
  let novos = 0; const msgs = [];
  for (const f of arqs) {
    try {
      const j = JSON.parse(await f.text()); if (j.app !== 'campo-bp' || !Array.isArray(j.emp) || !Array.isArray(j.vis)) throw Error('não é um arquivo do Campo Consultoria');
      const cat = j.tipo === 'catalogo', mt = j.tipo === 'mentoria', au = j.tipo === 'auditoria', eq = j.tipo === 'equipe'; if (!E.cfg.modo && !eq) throw Error('entre antes com o seu e-mail; aqui só entra o arquivo da equipe'); if (auditor() && !au && !eq) throw Error('não é um arquivo de auditoria'); if (mt && !mentor()) throw Error('é o arquivo dos mentores'); if (!coord() && !cat && !mt && !au && !eq && nomeCons(j.consultor) !== E.cfg.consultor) throw Error(`é de ${j.consultor || 'outro perfil'}`);
      const m = { emp: [], vis: [], prod: [], desp: [], rec: [], aud: [], pes: [] };
      for (const x of j.pes || []) { if (!pesOk(x)) throw Error('tem cadastro de pessoas danificado'); const v = E.pes.get(x.id); if (!v || x.upd > v.upd) m.pes.push(x); }
      // passos da auditoria: cada perfil guarda só os dos atendimentos que conhece
      for (const x of j.aud || []) { if (!audOk(x)) throw Error('tem passos de auditoria danificados'); if (E.aud.has(x.id) || bloq(x.programa)) continue; if (leitor() || (mentor() ? E.emp.has(x.emp) || (mt && j.emp.some(e => e.id === x.emp)) : nomeCons(x.consultor) === E.cfg.consultor && (!au || E.emp.has(x.emp)))) m.aud.push(x); }
 if (coord()) for (const x of j.rec || []) { if (!recValido(x)) throw Error('tem valores danificados'); const v = E.rec.get(x.id); if (!bloq(x.programa) && (!v || x.upd > v.upd)) m.rec.push(x); }
 for (const x of j.prod || []) { if (!prodOk(x)) throw Error('tem produtos danificados'); if (bloq(x.programa)) continue; const v = E.prod.get(x.id); if (!v || (x.upd > v.upd && !(coord() && v.autor === 'Coordenação' && x.autor !== 'Coordenação'))) m.prod.push(x); }
      if (!cat && (!au || auditor())) for (const s of ['emp', 'vis', 'desp']) for (const x of j[s] || []) { if (!recOk(x, s)) throw Error('tem registros danificados'); const v = E[s].get(x.id); if (!v && bloq((s === 'emp' ? x : j.emp.find(e => e.id === x.emp) || E.emp.get(x.emp) || x)?.programa || '')) continue; if (!v || x.upd > v.upd || ((mt || au) && x.upd === v.upd)) m[s].push(normaliza(mt || au ? { ...v, ...x } : s === 'desp' ? juntaDesp(v, x) : x)); }
      await gravar(m); novos += m.emp.length + m.vis.length + m.prod.length + m.desp.length + m.rec.length + m.aud.length + m.pes.length;
    } catch (e) { msgs.push(`${f.name}: ${e instanceof SyntaxError ? 'arquivo ilegível' : e.message}`); }
  }
  conferePerfil(); desenha(); aviso(`${novos} registro(s) novos ou atualizados.${msgs.length ? ' Não importado: ' + msgs.join('; ') : ''}`);
}
async function carteira(f) {
  if (!f) return; let j; try { j = JSON.parse((await f.text()).replace(/^\ufeff/, '')); } catch { return aviso('Arquivo ilegível.'); }
  if (!Array.isArray(j.consultores)) return aviso('Este não é o arquivo da carteira.');
  const c = j.consultores.find(x => nomeCons(x.nome) === E.cfg.consultor); if (!c) return aviso(`"${E.cfg.consultor}" não está neste arquivo de carteira.`);
  const l = [].concat(c.atendimentos || []).filter(a => a && a.id_sgt && a.empresa).map(a => { const id = String(a.id_sgt), v = [...E.emp.values()].find(e => vale(e) && String(e.idSgt) === id); return muda(v || { id: 'sgt-' + id, consultor: E.cfg.consultor, criado: new Date().toISOString(), nome: String(a.empresa), cidade: String(a.cidade || '') }, { idSgt: id, ...(/^TD\b/.test(a.porte || '') ? { porte: 'Média', modalidade: TD } : { porte: String(a.porte || '') }), programa: 'B+P', origemSgt: true, situacao: EXEC, dataInicio: a.inicio || v?.dataInicio || '', horasPrev: num(a.horas_prev), horasExecSgt: num(a.horas_exec), etapa: String(a.etapa || ''), dataMax: a.data_max || '', del: false }); });
  await gravar({ emp: l, cfg: { ...E.cfg, horasDia: num(j.horas_dia) || 8, meses: Array.isArray(j.meses) ? j.meses : [] } }); desenha(); aviso(`${l.length} empresa(s) da sua carteira carregadas.`);
}

/* ---------- ações ---------- */
const ACOES = {
  ...ACOES_FIN, ...ACOES_AUDIT, ...ACOES_INI, ...ACOES_PES,
  aba: d => { aba = d.k; desenha(); scrollTo(0, 0); }, dia: d => { diaSel = d.d; desenha(); }, mes: d => { mes = maisMes(mes, +d.n); diaSel = hoje().startsWith(mes) ? hoje() : mes + '-01'; desenha(); },
  fechar: fecha, novaEmpresa: () => formEmpresa(), empresa: d => verEmpresa(d.id), outroAtend: d => { const { nome, cnpj, cidade, segmento, porte, contato, cargo, telefone, email, endereco } = E.emp.get(d.id); formEmpresa({ nome, cnpj, cidade, segmento, porte, contato, cargo, telefone, email, endereco, copia: d.id }); },
  async alterna() {
    if (andando()) return aviso('Encerre a visita em andamento antes de trocar o perfil.');
    const n = quem(), g = !coord(); filtroCons = ''; await gravar({ cfg: cfgPerfil(g ? 'g' : 'c', n) }); aba = g ? 'painel' : 'hoje'; desenha(); scrollTo(0, 0);
    aviso(g ? 'Agora você está no perfil de Gestão.' : E.cfg.gpsOk ? 'Agora você está no perfil de consultor.' : 'Perfil de consultor. Para registrar o local das visitas, ligue o GPS em Mais.');
  },
  perfil: async () => { if (andando()) return aviso('Encerre a visita em andamento antes de trocar o perfil.'); entrando = ''; await gravar({ cfg: { ...E.cfg, modo: '' } }); desenha(); },
  emails: formMails,
  async avisos() {
    if (limitado()) return aviso('Seu perfil não vê todos os programas, por isso não gera os avisos.');
    if (!E.cfg.mails?.coordenacao) { formMails(); return aviso('Primeiro informe os e-mails.'); }
    if (!E.emp.size) return aviso('Importe antes os arquivos dos consultores.');
    const { avisos, semData } = montaAvisos(); if (!await salvaAvisos(avisos)) return aviso('Cancelado: nada foi salvo.');
    await gravar({ cfg: { ...E.cfg, ultimoAviso: new Date().toISOString() } }); desenha(); aviso(`${avisos.length} e-mail(s) programados.${semData.length ? ` ${semData.length} atendimento(s) com data faltando não geram aviso.` : ''}`);
  },
  async avisoTeste() {
    const m = E.cfg.mails?.coordenacao; if (!m) return erro('Salve primeiro o e-mail da coordenação.');
    if (await salvaAvisos([{ data: hoje(), para: m, assunto: 'Teste dos avisos de prazo - Campo Consultoria', corpo: '<p>Funcionou. O Power Automate leu o arquivo e enviou este e-mail.</p>' }])) aviso('Arquivo de teste gerado. Vale só para hoje.');
  },
  catalogo: verCatalogo, novoProd: () => formProduto(), editaProd: d => formProduto(produtos().find(p => p.id === d.id)), enviaCat, enviaMentor,
  editaEmp: d => formEmpresa(E.emp.get(d.id)), novaVisita: d => formVisita({ emp: d.emp || '', data: d.d }), novaHora: d => formVisita({ tipo: 'Documentos e relatórios', data: d.d, horasPlan: 1 }), visita: d => formVisita(E.vis.get(d.id)),
  async iniciar(d) {
    const o = andando(); if (o) return aviso(`Encerre antes a visita em ${nomeEmp(o)}.`);
    const t = new Date().toISOString(); aviso('Lendo o GPS…'); const p = await gps(); await gravar({ vis: [muda(E.vis.get(d.id), { ini: { t, ...p }, status: 'Planejado' })] }); fecha(); aba = 'hoje'; desenha(); aviso(p.erro ? `Visita iniciada, sem GPS: ${p.erro}.` : 'Visita iniciada com localização.');
  },
  async encerrar(d) {
    const v = E.vis.get(d.id), t = new Date().toISOString();
    if ((Date.now() - new Date(v.ini.t)) / 36e5 > LONGA) { formVisita(v); return erro(`A visita está aberta há mais de ${LONGA} horas. Informe a hora real da saída.`); }
    if (!confirm(`Encerrar agora: ${nomeEmp(v)}?`)) return;
    aviso('Lendo o GPS…'); const p = await gps(), x = { ...E.vis.get(d.id), fim: { t, ...p }, status: 'Realizado' }; await gravar({ vis: [muda(x, {})], emp: avanca(v.emp, x) }); desenha(); formVisita(E.vis.get(d.id)); aviso(`Encerrada: ${h(real(x))}. Anote o resultado e o intervalo.`);
  },
  async localEmp(d) { aviso('Lendo o GPS…'); const p = await gps(); if (p.erro) return aviso(`Não deu para salvar: ${p.erro}.`); if (p.prec > 200 && !confirm(`A precisão está baixa (±${p.prec} m). Salvar assim mesmo?`)) return; await gravar({ emp: [muda(E.emp.get(d.id), { loc: p })] }); verEmpresa(d.id); aviso(`Local salvo (±${p.prec} m).`); },
  async testeGps() { const e = $('#tg'); e.textContent = 'Lendo o GPS…'; const p = await gps(); e.textContent = p.erro ? `Não funcionou: ${p.erro}.` : `Funcionou, com precisão de ±${p.prec} m.`; },
  async apagaVis(d) { if (!confirm('Excluir esta visita?')) return; await gravar({ vis: [muda(E.vis.get(d.id), { del: true })] }); fecha(); desenha(); },
  async apagaEmp(d) { const n = visEmp(d.id).length; if (n) return aviso(`A empresa tem ${n} visita(s). Mude a situação para "Sem interesse" em vez de excluir.`); if (despEmp(d.id).length) return aviso('A empresa tem despesas lançadas. Mude a situação para "Sem interesse" em vez de excluir.'); if (!confirm('Excluir esta empresa?')) return; await gravar({ emp: [muda(E.emp.get(d.id), { del: true })] }); fecha(); desenha(); },
  enviar: () => envia(false), backup: () => envia(true), importar: async () => { const a = await escolhe(!cfgUmArquivo()); if (a.length) await importa(a); }, carteira: async () => carteira((await escolhe(false))[0]),
  csvVis: () => csv(`Visitas_${hoje()}.csv`, ['Consultor', 'Data', 'Empresa', 'CNPJ', 'Município', 'ID SGT', 'Programa', 'Produto / modalidade', 'Tipo de hora', 'Atividade', 'Etapa', 'Atividade planejada', 'Horas planejadas', 'Chegada', 'Saída', 'Intervalo (min)', 'Horas realizadas', 'Status', 'Horário digitado', 'GPS chegada', 'GPS saída', 'Distância na chegada (m)', 'Resultado', 'Próximo passo'], viss().map(v => { const e = E.emp.get(v.emp) || {}, g = p => p?.lat != null ? `${p.lat}, ${p.lng} (±${p.prec} m)` : p?.erro || ''; return [v.consultor, br(v.data), e.nome, e.cnpj, e.cidade, e.idSgt, e.programa, e.modalidade, classeDe(v.tipo), v.tipo, v.etapa, v.atividade, n2(num(v.horasPlan)), hm(v.ini?.t), hm(v.fim?.t), v.intervalo || 0, n2(real(v)), v.status, v.manual ? 'Sim' : 'Não', g(v.ini), g(v.fim), metros(v.ini, e.loc) ?? '', v.resultado, v.proximo]; })),
  csvEmp: () => csv(`Empresas_${hoje()}.csv`, ['Consultor', 'Empresa', 'CNPJ', 'Município', 'Território', 'Setor', 'Porte', 'Situação', 'Motivo', 'ID SGT', 'Programa', 'Produto / modalidade', 'Data do aceite', 'Limite para iniciar', 'Data de início', 'Limite da assessoria', 'Início da assessoria', 'Finalizar a partir de', 'Data final', 'Concluído em', 'Prazos', 'Horas previstas', 'Horas executadas', 'Falta agendar', 'Contato', 'Cargo', 'Telefone', 'E-mail', 'Endereço', 'Observações'], emps().map(e => { const s = saldo(e), f = final(e), dt = x => x ? br(x) : ''; return [e.consultor, e.nome, e.cnpj, e.cidade, acheCid(e.cidade)?.terr, e.segmento, e.porte, e.situacao, e.motivo, e.idSgt, e.programa, e.modalidade, dt(e.dataAceite), dt(e.dataAceite && maisDias(e.dataAceite, DIAS_INICIAR)), dt(e.dataInicio), dt(e.dataInicio && temAssessoria(e) && maisDias(e.dataInicio, DIAS_ASSESSORIA)), dt(iniAss(e)), dt(f.min), dt(f.max), dt(e.dataFim), prazos(e).filter(p => p.cor).map(p => p.txt + (p.data ? ': ' + quando(p) : '')).join(' | '), n2(num(e.horasPrev)), n2(s.feitas), n2(s.agendar), e.contato, e.cargo, e.telefone, e.email, e.endereco, e.obs]; }))
};
const cfgUmArquivo = () => mentor(); // consultor recebe um retorno por atendimento, por isso aceita vários
const falhou = e => { console.error(e); aviso('Não consegui gravar neste aparelho. Verifique o espaço livre e tente de novo.'); };
document.addEventListener('click', async ev => { const b = ev.target.closest('[data-a]'); if (!b || ocupado) return; ocupado = true; b.disabled = true; try { await ACOES[b.dataset.a]?.(b.dataset); } catch (e) { falhou(e); } finally { ocupado = false; b.disabled = false; } });
document.addEventListener('submit', async ev => {
  ev.preventDefault(); if (ocupado) return; ocupado = true; const f = ev.target;
  try {
    if (f.id === 'fEmp') await salvaEmpresa(f); else if (f.id === 'fPes') await salvaPessoa(f); else if (f.id === 'fMeta') await salvaMetas(f); else if (f.id === 'fMailIn') await entraMail(f); else if (f.id === 'fVis') await salvaVisita(f); else if (f.id === 'fProd') await salvaProduto(f); else if (f.id === 'fMail') await salvaMails(f); else if (f.id === 'fAud') await salvaPasso(f); else if (f.id === 'fDesp') await salvaDespesa(f); else if (f.id === 'fValE') await salvaValorEmp(f); else if (f.id === 'fVal') await salvaValores(f);
    else if (f.id === 'fIni') { const d = new FormData(f), [t, nome] = d.get('perfil').split(':'); if (!nome) return aviso('Escolha seu nome.'); filtroCons = ''; await gravar({ cfg: { ...cfgPerfil(t, nome), entrou: nome, gpsOk: t !== 'g' ? d.get('gps') === 'on' : E.cfg.gpsOk } }); navigator.storage?.persist?.().catch(() => {}); desenha(); }
  } catch (e) { falhou(e); } finally { ocupado = false; }
});
document.addEventListener('input', ev => { if (ev.target.id === 'busca') { busca = ev.target.value; $('#lista').innerHTML = listaEmp(); } else if (ev.target.form?.id === 'fDesp') ajustaDesp(ev.target.form, ev.target.name); });
document.addEventListener('change', async ev => { const t = ev.target; if (t.form?.id === 'fPes') ajustaPes(t.form); else if (t.id === 'fano') { anoIni = t.value; desenha(); } else if (t.id === 'fper') { perFin = t.value; desenha(); } else if (t.id === 'fcob') { progCob = t.value; verCobertura(); } else if (t.form?.id === 'fDesp') ajustaDesp(t.form, t.name); else if (t.id === 'fsit') { filtroSit = t.value; $('#lista').innerHTML = listaEmp(); } else if (t.id === 'fprog') { filtroProg = t.value; $('#lista').innerHTML = listaEmp(); } else if (t.form?.id === 'fEmp') ajustaEmp(t.form, t.name); else if (t.form?.id === 'fVis' && t.name === 'tipo') ajustaVis(t.form); else if (t.form?.id === 'fVis' && t.name === 'emp') t.form.elements.etapa.innerHTML = op(etapasDe(E.emp.get(t.value)), ''); else if (t.form?.id === 'fIni' && t.name === 'perfil') $('#gpsBox').hidden = !/^[cm]:/.test(t.value); else if (t.id === 'fcons') { filtroCons = t.value; desenha(); } else if (t.id === 'gpsOk') await gravar({ cfg: { ...E.cfg, gpsOk: t.checked } }).catch(falhou); });
addEventListener('online', desenha); addEventListener('offline', desenha);
(async () => {
  try { bd = await abrir(); for (const s of ST) for (const x of await todos(s)) E[s].set(x.id, s === 'prod' || s === 'pes' ? x : normaliza(x)); aplicaPes(); Object.assign(E.cfg, await lerCfg()); E.cfg.consultor = nomeCons(E.cfg.consultor); if (!E.cfg.envioDe) E.cfg.envioDe = E.cfg.consultor; if (coord() && !GESTAO[E.cfg.gestor]) E.cfg.modo = ''; if (mentor() && !MENTORES.includes(E.cfg.consultor)) E.cfg.modo = ''; if (auditor() && !AUDITORES.includes(E.cfg.consultor)) E.cfg.modo = ''; conferePerfil(); aplicaAud(); desenha(); }
  catch (e) { console.error(e); $('#tela').innerHTML = '<div class="nota er">Este navegador não deixou guardar dados no aparelho. Saia da aba anônima e abra no Chrome ou Safari atualizado.</div>'; }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('sem modo offline:', e));
})();
