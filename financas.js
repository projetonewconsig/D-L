// =====================================================================
// FINANÇAS (27/12/2026) — pedido do Danilo e da Lari
// - Esta aba é a única que pede login. O resto do app abre como antes.
// - NENHUM valor fica neste arquivo: o repositório é público. Os números vivem
//   na tabela "financas" do Supabase, que só entrega para os dois usuários autorizados.
// - Usa um cliente Supabase separado (storageKey própria): assim o login daqui não
//   muda em nada a sincronização das tarefas e das viagens.
// - Dentro de Finanças: "Entradas e saídas" e "Financiamento" (simulação para amortização).
// - Tudo em Entradas e saídas nasce de uma lista só (dados.itens). Cada item tem tipo,
//   nome, categoria, valor, mês inicial (de) e mês final (ate; vazio = sem fim).
// - Cada gravação confere a versão (rev): se o outro salvou antes, recarrega e avisa,
//   em vez de apagar o que o outro fez.
// =====================================================================
(function(){
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const MES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const TIPOS = {entrada:'Entrada', fixa:'Conta de todo mês', parcela:'Parcela', gasto:'Gasto do mês', saldo:'Saldo inicial'};
  const PRIMEIRO = '2027-01'; // mês 1 da simulação do financiamento e primeiro mês lançado

  // ---------- estado ----------
  let cli = null, sessao = null, dados = null, rev = 0;
  let ui = {tela:'hub', mes:null, dim:'cat', cat:null, form:null, erro:'', aviso:'', ocupado:false, apagar:false};
  const CTRL_KEY = 'dl-fin-ctrl';
  let ctrl = {modo:'P', meses:72, valor:1300, extra:0, ini:1, fgts:true, mens:false, fixo:null, ref:null};
  try{ ctrl = {...ctrl, ...JSON.parse(localStorage.getItem(CTRL_KEY) || '{}')}; }catch(e){}

  // ---------- formatos ----------
  const r = v => 'R$\u00a0' + Math.round(v).toLocaleString('pt-BR');
  const rc = v => 'R$\u00a0' + Number(v).toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
  const mil = v => 'R$\u00a0' + Math.round(v/1000).toLocaleString('pt-BR') + '\u00a0mil';
  const kk = v => (v/1000).toFixed(1).replace('.', ',');
  function num(s){ // aceita 1.234,50 | 1234,5 | 1234.5 | 1.500 (mil e quinhentos)
    s = String(s == null ? '' : s).replace(/[R$\s%]/g, '');
    if(!s) return null;
    if(s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if(/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const n = Number(s);
    return isFinite(n) && n >= 0 ? n : null;
  }
  const soma = (ym, n) => { const [a, m] = ym.split('-').map(Number), t = a*12 + m - 1 + n; return Math.floor(t/12) + '-' + String(t%12 + 1).padStart(2, '0'); };
  const nomeMes = ym => MES[+ym.slice(5) - 1];
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const dur = n => { const a = Math.floor(n/12), m = n%12; return [a ? a + (a > 1 ? ' anos' : ' ano') : '', m ? m + (m > 1 ? ' meses' : ' mês') : ''].filter(Boolean).join(' e '); };
  const quando = n => { const y = soma(PRIMEIRO, n - 1); return nomeMes(y) + ' de ' + y.slice(0, 4); };

  // ---------- entradas e saídas ----------
  const ativo = (i, m) => i.de <= m && (!i.ate || m <= i.ate);
  const nomeMeio = m => !m ? 'Sem cartão informado' : m === 'Débito' ? 'Débito em conta' : m;
  const ehSaida = i => i.tipo === 'fixa' || i.tipo === 'parcela' || i.tipo === 'gasto';
  const total = (m, f) => dados.itens.reduce((a, i) => a + (ativo(i, m) && f(i) ? i.valor : 0), 0);
  function resumo(m){
    const renda = total(m, i => i.tipo === 'entrada'), saldo = total(m, i => i.tipo === 'saldo'), sai = total(m, ehSaida);
    const fechado = dados.itens.some(i => i.tipo === 'gasto' && ativo(i, m)); // mês com gastos do dia a dia já lançados
    return {renda, saldo, entra: renda + saldo, sai, livre: renda + saldo - sai, fechado};
  }
  function meses(){ // 7 meses, começando no mês passado (nunca antes de jan/2027)
    const h = new Date(), ant = soma(h.getFullYear() + '-' + String(h.getMonth() + 1).padStart(2, '0'), -1);
    const ini = ant > PRIMEIRO ? ant : PRIMEIRO;
    return Array.from({length:7}, (_, i) => soma(ini, i));
  }
  function mesPadrao(){ const l = meses(), h = new Date(), a = h.getFullYear() + '-' + String(h.getMonth() + 1).padStart(2, '0'); return l.includes(a) ? a : l[0]; }

  // ---------- simulação do financiamento (mesma conta do simulador aprovado) ----------
  function sim(x, ini, ex, max, puro, usa, mens){
    const S = dados.financiamento, i = S.taxa/1200, p = S.parc - S.seg;
    let b = S.saldo, fg = S.fs, pote = 0, J = 0, bolso = 0, usado = 0;
    const Y = [[2026, b]], A = {};
    for(let t = 1; t <= max; t++){
      const q = b*i, y = 2026 + Math.ceil(t/12); J += q; b += q - p;
      if(!puro){
        const a = A[y] = A[y] || {f:0, g:0};
        fg = fg*(1 + .03/12) + S.fd*(t%12 ? 1 : 2);           // depósito do mês, em dobro em dezembro (13º)
        if(t <= S.fm) pote += S.parc*.8;                      // folga enquanto o FGTS paga 80% da parcela
        if(t >= ini){ pote += x; bolso += x; if(t%12 === 0){ pote += ex; bolso += ex; } }
        if(usa && t%24 === 0 && b > 0){ const u = Math.min(fg, b); b -= u; fg -= u; usado += u; a.f += u; } // FGTS a cada 2 anos
        if(b > 0 && (mens || t%12 === 0 || b <= pote)){ const u = Math.min(pote, b); b -= u; pote -= u; a.g += u; if(b <= .01) bolso -= pote; }
      }
      if(b <= .01){ Y.push([y, 0]); return {n:t, J, bolso:Math.max(0, bolso), usado, Y, A}; }
      if(t%12 === 0) Y.push([y, b]);
    }
    return null;
  }
  const S1 = (x, ini, ex, max, usa) => sim(x, ini, ex, max || 600, false, usa === undefined ? ctrl.fgts : usa, ctrl.mens);
  function menor(ok){ if(ok(0)) return 0; let a = 0, b = dados.financiamento.saldo*1.2; if(!ok(b)) return null; for(let c = 0; c < 45; c++){ const m = (a + b)/2; if(ok(m)) b = m; else a = m; } return b; }
  const comeca = n => n < 24 ? 1 : ctrl.ini;
  const precisa = n => menor(v => S1(v, comeca(n), ctrl.extra, n));
  function plano(){
    const P = ctrl.modo === 'P', fx = P && ctrl.fixo != null;
    if(fx){ const q = S1(ctrl.fixo + 1e-6, ctrl.ini, ctrl.extra); if(q) ctrl.meses = q.n; }
    const ini = P && !fx ? comeca(ctrl.meses) : ctrl.ini, x = fx ? ctrl.fixo : P ? precisa(ctrl.meses) : ctrl.valor;
    return {P, fx, ini, x, R: x == null ? null : S1(x + 1e-6, ini, ctrl.extra)};
  }

  // ---------- banco ----------
  function cliente(){
    if(!cli) cli = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {auth:{storageKey:'dl-financas-auth', persistSession:true, autoRefreshToken:true}});
    return cli;
  }
  async function carregar(){
    ui.ocupado = true; desenha();
    try{
      const s = await cliente().auth.getSession();
      sessao = s.data && s.data.session;
      if(sessao){
        const {data, error} = await cliente().from('financas').select('dados,rev').eq('id', 1).maybeSingle();
        if(error) throw error;
        if(data){ dados = data.dados; rev = data.rev; ui.erro = ''; }
        else { dados = null; ui.erro = 'Este usuário ainda não tem acesso a Finanças.'; }
      }
    }catch(e){ ui.erro = 'Não consegui carregar. Confira a internet e tente de novo.'; }
    ui.ocupado = false; desenha();
  }
  async function salvar(novo){
    ui.ocupado = true;
    try{
      const {data, error} = await cliente().from('financas').update({dados:novo, rev:rev + 1, updated_at:new Date().toISOString()}).eq('id', 1).eq('rev', rev).select('rev');
      if(error) throw error;
      if(!data || !data.length){ await carregar(); ui.aviso = 'O outro celular salvou antes. Atualizei os números: confira e faça a mudança de novo.'; ui.ocupado = false; return false; }
      dados = novo; rev = data[0].rev; ui.aviso = ''; ui.ocupado = false; return true;
    }catch(e){ ui.ocupado = false; ui.aviso = 'Não salvou. Confira a internet e tente de novo.'; return false; }
  }

  // ---------- telas ----------
  const volta = (tela, txt) => `<button class="fx-back" data-f="ir" data-v="${tela}">‹ ${txt}</button>`;
  const aviso = () => ui.aviso ? `<p class="fx-aviso" role="status">${esc(ui.aviso)}</p>` : '';

  function telaLogin(){
    return `<h2 class="fx-h1">Finanças</h2><p class="fx-p">Entre uma vez neste aparelho. Só vocês dois têm acesso.</p>
      <form id="fxLogin" class="fx-form">
        <label>E-mail<input id="fxEmail" type="email" autocomplete="username" required></label>
        <label>Senha<input id="fxSenha" type="password" autocomplete="current-password" required></label>
        ${ui.erro ? `<p class="fx-aviso" role="alert">${esc(ui.erro)}</p>` : ''}
        <button class="fx-sun" ${ui.ocupado ? 'disabled' : ''}>${ui.ocupado ? 'Entrando…' : 'Entrar'}</button>
      </form>`;
  }
  function telaHub(){
    const m = mesPadrao(), a = resumo(m), prox = soma(m, 1), p = plano();
    return `<h2 class="fx-h1">Finanças</h2>${aviso()}
      <button class="fx-card" data-f="ir" data-v="es"><span class="fx-ct">Entradas e saídas<i>›</i></span><span>Mês a mês, categorias e parcelas</span>
        <b>${a.livre < 0 ? 'Falta' : 'Sobra'} ${r(Math.abs(a.livre))}</b><span>em ${nomeMes(m)}${a.fechado ? '' : ', antes dos gastos do dia a dia'}</span>
        <span class="fx-cf"><span>${cap(nomeMes(prox))} já comprometido</span><strong>${r(resumo(prox).sai)}</strong></span></button>
      <button class="fx-card" data-f="ir" data-v="fi"><span class="fx-ct">Financiamento<i>›</i></span><span>Simulação para amortização</span>
        <b>${p.R ? r(p.x) : 'Ver números'}</b><span>para guardar por mês, além da parcela</span>
        ${p.R ? `<span class="fx-cf"><span>Quita em ${quando(p.R.n)}</span><strong>${dur(p.R.n)}</strong></span>` : ''}</button>
      <button class="fx-link" data-f="sair">Sair de Finanças neste aparelho</button>`;
  }
  function telaES(){
    const L = meses(); if(!L.includes(ui.mes)) ui.mes = mesPadrao();
    const m = ui.mes, a = resumo(m), R = L.map(resumo), mx = Math.max(1, ...R.map(x => Math.max(x.entra, x.sai)));
    // 27/12/2026 (pedido da Lari): o mesmo gráfico pode ser visto por categoria ou por cartão/débito em conta
    const porMeio = ui.dim === 'meio', chave = i => porMeio ? nomeMeio(i.meio) : i.cat;
    const nomes = [...new Set(dados.itens.filter(ehSaida).map(chave))];
    const val = (c, q) => total(q, i => ehSaida(i) && chave(i) === c);
    const C = nomes.map(c => [c, val(c, m)]).filter(c => c[1] > 0).sort((x, y) => y[1] - x[1]);
    // 27/12/2026 (pedido da Lari): cada lançamento aparece como na planilha, um por linha, com cartão, data, parcela e centavos.
    const nParc = i => i.n && i.tot ? i.n + (+m.slice(0, 4) - +i.de.slice(0, 4))*12 + (+m.slice(5) - +i.de.slice(5)) : null;
    const linha = i => { const k = i.tipo === 'parcela' ? nParc(i) : null, ate = i.tipo === 'parcela' && i.ate ? 'até ' + nomeMes(i.ate) + (i.ate.slice(0, 4) !== m.slice(0, 4) ? ' de ' + i.ate.slice(0, 4) : '') : '';
      return `<button class="fx-row" data-f="editar" data-v="${esc(i.id)}"><span>${esc(i.nome)}${k ? ` ${k}/${i.tot}` : ''}<small>${[porMeio ? i.sub : i.meio && nomeMeio(i.meio), i.data, ate, i.st, i.nota].filter(Boolean).map(esc).join(' · ')}</small></span><strong>${rc(i.valor)}</strong></button>`; };
    // Dentro da categoria: separa por subcategoria. Dentro do cartão: separa por categoria. Sempre na ordem da planilha.
    const grupo = i => porMeio ? i.cat : i.sub || '';
    const lista = c => { const l = dados.itens.filter(i => ehSaida(i) && chave(i) === c && ativo(i, m)), subs = [...new Set(l.map(grupo))].sort((x, y) => (x === '') - (y === ''));
      return subs.map(b => { const g = l.filter(i => grupo(i) === b); return (subs.length > 1 || b ? `<div class="fx-sub"><span>${esc(b || 'Outros')}</span><strong>${rc(g.reduce((t, i) => t + i.valor, 0))}</strong></div>` : '') + g.map(linha).join(''); }).join(''); };
    const sec = (t, tipo) => { const l = dados.itens.filter(i => (i.tipo === tipo || (tipo === 'entrada' && i.tipo === 'saldo')) && ativo(i, m)).sort((x, y) => y.valor - x.valor); return `<div class="fx-sh"><h3>${t}</h3><strong>${r(l.reduce((s, i) => s + i.valor, 0))}</strong></div>${l.map(linha).join('') || '<p class="fx-p">Nada neste mês.</p>'}<button class="fx-link" data-f="novo" data-v="${tipo}">+ Adicionar</button>`; };
    const fins = {}; dados.itens.filter(i => i.tipo === 'parcela' && i.ate >= m).forEach(i => (fins[i.ate] = fins[i.ate] || []).push(i));
    return `${volta('hub', 'Finanças')}<h2 class="fx-h1">Entradas e saídas</h2>${aviso()}
      <div class="fx-hero" aria-live="polite"><span>${cap(nomeMes(m))} de ${m.slice(0, 4)}</span><span>${a.livre < 0 ? 'Falta' : 'Sobra'}${a.fechado ? ' no fim do mês' : ' antes dos gastos do dia a dia'}</span><b>${r(Math.abs(a.livre))}</b>
        <div class="fx-2"><span>Entra<strong>${r(a.entra)}</strong>${a.saldo ? 'com ' + r(a.saldo) + ' de saldo inicial' : ''}</span><span>${a.fechado ? 'Sai' : 'Já comprometido'}<strong>${r(a.sai)}</strong>${a.entra ? Math.round(a.sai/a.entra*100) + '% do que entra' : ''}</span></div></div>
      <h3>Mês a mês</h3><p class="fx-p">Toque em um mês. Em R$ mil.</p>
      <div class="fx-bars">${L.map((q, i) => `<button data-f="mes" data-v="${q}" aria-pressed="${q === m}" aria-label="${nomeMes(q)}: entra ${r(R[i].entra)}, sai ${r(R[i].sai)}"><span class="fx-pair"><i style="height:${R[i].entra/mx*100}%"></i><i class="s" style="height:${R[i].sai/mx*100}%"></i></span><b>${kk(R[i].sai)}</b>${nomeMes(q).slice(0, 3)}</button>`).join('')}</div>
      <p class="fx-leg"><span><i></i>Entra</span><span><i class="s"></i>Sai ou já comprometido (número)</span></p>
      ${/* 27/12/2026 (pedido da Lari): primeiro o que entra, depois o que sai */ sec('Entradas', 'entrada')}
      <div class="fx-sh"><h3>Saídas</h3><strong>${r(a.sai)}</strong></div><div class="fx-seg" role="group" aria-label="Ver os gastos por"><button data-f="dim" data-v="cat" aria-pressed="${!porMeio}">Categoria</button><button data-f="dim" data-v="meio" aria-pressed="${porMeio}">Cartão e débito</button></div><p class="fx-p">Porcentagem do que entra no mês${a.saldo ? ', sem o saldo inicial' : ''}. Toque para ver os outros meses.</p>
      ${C.map(([c, v]) => { const on = ui.cat === c, serie = L.map(q => val(c, q)), t = Math.max(1, ...serie), pct = a.renda ? v/a.renda : 0;
        return `<div class="fx-cat"><button data-f="cat" data-v="${esc(c)}" aria-expanded="${on}"><span class="fx-cl"><b>${esc(c)}</b><span><strong>${r(v)}</strong> <small>${pct < .01 ? 'menos de 1%' : Math.round(pct*100) + '%'}</small></span></span><span class="fx-tr"><i class="${on ? 'on' : ''}" style="width:${Math.max(1, v/C[0][1]*100)}%"></i></span></button>
          ${on ? `<div class="fx-det"><div class="fx-mini">${serie.map((x, i) => `<span><b>${x >= 1000 ? kk(x) + ' mil' : Math.round(x)}</b><i style="height:${Math.max(2, x/t*46)}px"></i>${nomeMes(L[i]).slice(0, 3)}</span>`).join('')}</div>${lista(c)}</div>` : ''}</div>`; }).join('') || '<p class="fx-p">Nada lançado neste mês.</p>'}
      ${sec('Contas de todo mês', 'fixa')}${sec('Parcelas', 'parcela')}
      <button class="fx-sun" data-f="novo" data-v="gasto">Lançar gasto de ${nomeMes(m)}</button>
      <h3>Quando as parcelas acabam</h3>${Object.keys(fins).sort().map(q => `<div class="fx-fim"><strong>${cap(nomeMes(q))}<small>${q.slice(0, 4)}</small></strong><span>${fins[q].map(i => esc(i.nome)).join('; ')}<em>Libera ${r(fins[q].reduce((s, i) => s + i.valor, 0))} por mês</em></span></div>`).join('') || '<p class="fx-p">Nenhuma parcela em aberto.</p>'}`;
  }
  function telaForm(){
    const i = ui.form, novo = !dados.itens.some(x => x.id === i.id), saida = i.tipo !== 'entrada' && i.tipo !== 'saldo', umMes = i.tipo === 'gasto' || i.tipo === 'saldo';
    const cats = [...new Set(dados.itens.filter(ehSaida).map(x => x.cat))].sort();
    return `${volta('es', 'Entradas e saídas')}<h2 class="fx-h1">${novo ? 'Adicionar' : 'Editar'}</h2>${aviso()}
      <form id="fxItem" class="fx-form">
        <label>Tipo<select id="fxTipo">${Object.keys(TIPOS).map(t => `<option value="${t}" ${t === i.tipo ? 'selected' : ''}>${TIPOS[t]}</option>`).join('')}</select></label>
        <label>Descrição<input id="fxNome" value="${esc(i.nome)}" required maxlength="80"></label>
        ${saida ? `<label>Categoria<input id="fxCat" list="fxCats" value="${esc(i.cat)}" required maxlength="40"><datalist id="fxCats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>` : ''}
        ${saida ? `<label>Subcategoria (opcional)<input id="fxSub" value="${esc(i.sub || '')}" maxlength="40"></label><label>Cartão ou conta (opcional)<input id="fxMeio" list="fxMeios" value="${esc(i.meio || '')}" maxlength="30"><datalist id="fxMeios">${[...new Set(dados.itens.map(x => x.meio).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>` : ''}
        <label>Valor${umMes ? '' : ' por mês'}<input id="fxValor" inputmode="decimal" value="${i.valor === '' ? '' : esc(String(i.valor).replace('.', ','))}" placeholder="0,00" required></label>
        <label>${umMes ? 'Mês' : 'Começa em'}<input id="fxDe" type="month" value="${esc(i.de)}" required></label>
        ${umMes ? '' : `<label>${i.tipo === 'parcela' ? 'Última parcela em' : 'Termina em (vazio = sem fim)'}<input id="fxAte" type="month" value="${esc(i.ate || '')}" ${i.tipo === 'parcela' ? 'required' : ''}></label>`}
        <button class="fx-sun">Salvar</button>
        ${novo ? '' : `<button type="button" class="fx-link fx-red" data-f="apagar">${ui.apagar ? 'Toque de novo para excluir' : 'Excluir'}</button>`}
      </form>`;
  }
  function telaFi(){
    const {P, fx, ini, x, R} = plano(), F = dados.financiamento, op = (n, k, a, b, v) => `<div class="fx-op"><span>${n}</span><span role="group" aria-label="${n}"><button data-f="${k}" data-v="1" aria-pressed="${v}">${a}</button><button data-f="${k}" data-v="0" aria-pressed="${!v}">${b}</button></span></div>`;
    const topo = `${volta('hub', 'Finanças')}<div class="fx-sh fx-t"><h2 class="fx-h1">Financiamento</h2><button class="fx-link" data-f="ir" data-v="num">Ajustar números</button></div><p class="fx-p">Simulação para amortização</p>${aviso()}`;
    if(!R) return topo + '<div class="fx-hero"><b>Não quita</b><span>Com esses números, a parcela não cobre os juros. Confira o contrato em "Ajustar números".</span></div>';
    const N = R.n, B = sim(0, 1, 0, 600, true, false, false), u = ctrl.fgts, X = x + 1e-6;
    const om = menor(v => S1(v, ini, ctrl.extra, N, !u)), oe = menor(v => S1(X, ini, v, N, !u)), on = S1(X, ini, ctrl.extra, 600, !u), q = v => v == null ? '–' : r(v);
    const at = [r(x), r(ctrl.extra), dur(N)], ou = [q(om), q(oe), on ? dur(on.n) : '–'], cm = u ? at : ou, sm = u ? ou : at;
    const barra = P ? (fx ? N : ctrl.meses) : ctrl.valor, T = Array.from({length:10}, (_, i) => [(i + 1)*12, precisa((i + 1)*12)]), mx = Math.sqrt(Math.max(1, ...T.map(t => t[1] || 0)));
    const Y = R.Y.length > 12 ? R.Y.filter((v, i) => i%2 === 0 || !v[1]) : R.Y, usos = R.Y.slice(1).filter(([y]) => R.A[y] && R.A[y].f).map(([y]) => `${y}: ${mil(R.A[y].f)}`);
    return `${topo}
      <div class="fx-seg"><button data-f="modo" data-v="P" aria-pressed="${P}">Escolher o prazo</button><button data-f="modo" data-v="V" aria-pressed="${!P}">Escolher o valor</button></div>
      <div class="fx-hero" aria-live="polite"><span>${P ? 'Guardar por mês' : 'Vocês quitam em'}</span><b class="${P ? '' : 'm'}">${P ? r(x) : dur(N)}</b><span>Além da parcela de ${r(F.parc)}. Quita em ${quando(N)}.${fx && ctrl.ref !== N ? ` Isso é ${dur(Math.abs(ctrl.ref - N))} ${N < ctrl.ref ? 'antes' : 'depois'}, com o reforço de ${r(ctrl.extra)} por ano.` : ''}</span></div>
      <div class="fx-sl"><label for="fxMain">${P ? 'Quitar em' : 'Guardar por mês'}</label><strong>${P ? dur(barra) : r(barra)}</strong></div>
      <div class="fx-rg"><button data-f="passo" data-v="-1" aria-label="Diminuir">−</button><input type="range" id="fxMain" min="${P ? 12 : 0}" max="${P ? 120 : 10000}" step="${P ? 1 : 50}" value="${barra}"><button data-f="passo" data-v="1" aria-label="Aumentar">+</button></div>
      <div class="fx-sl"><label for="fxExtra">Reforço extra todo dezembro</label><strong>${r(ctrl.extra)}</strong></div><input type="range" id="fxExtra" min="0" max="50000" step="1000" value="${ctrl.extra}">
      <div class="fx-ops">${op('Abater o guardado', 'mens', 'Todo mês', 'Dezembro', ctrl.mens)}${op('Usar o FGTS no saldo', 'fgts', 'Sim', 'Não', u)}${op('Começar a guardar', 'ini', '2027', '2028', ini === 1)}</div>
      <div class="fx-nums"><div>Parcela + guardado<b>${r(F.parc + x)}</b>por mês</div><div>Economia de juros<b class="g">${B ? mil(B.J - R.J) : '–'}</b>até quitar</div><div>FGTS usado<b>${mil(R.usado)}</b>no saldo</div><div>Juros<b>${mil(R.J)}</b>até quitar</div></div>
      <h3>Saldo no fim de cada ano</h3><p class="fx-p">Em R$ mil</p><div class="fx-ano">${Y.map(([y, v]) => `<span class="${v ? '' : 'z'}"><b>${Math.round(v/1000)}</b><i style="height:${Math.max(3, v/F.saldo*135)}px"></i>${Y.length > 8 ? "'" + String(y).slice(2) : y}</span>`).join('')}</div>
      <h3>Com e sem o FGTS</h3><p class="fx-p">Para quitar em ${dur(N)}. Sem o FGTS, basta uma das três mudanças.</p>
      <table class="fx-tb"><thead><tr><th>O que muda</th><th>Com</th><th>Sem</th></tr></thead><tbody>${['Guardar por mês', 'Ou o reforço de dezembro', 'Ou o prazo'].map((l, i) => `<tr><td>${l}</td><td>${cm[i]}</td><td>${sm[i]}</td></tr>`).join('')}</tbody></table>
      <div class="fx-cond"><h3>Condições do FGTS</h3><ul><li>Uso no saldo a cada 2 anos. A conta considera dezembro, a partir de 2028.</li>${usos.length ? `<li>Valores estimados: ${usos.join(', ')}.</li>` : ''}<li>Depende de seguir com carteira assinada e salário parecido.</li><li>A parte da parcela que o FGTS já paga conta nos dois casos.</li></ul></div>
      <h3>Guardar por mês em cada prazo</h3>${T.map(([n, v]) => `<button class="fx-pz ${P && !fx && n === ctrl.meses ? 'on' : ''}" data-f="prazo" data-v="${n}"><span>${dur(n)}</span><i style="width:${Math.max(2, Math.sqrt(v || 0)/mx*100)}%"></i><strong>${q(v)}</strong></button>`).join('')}
      <h3>O que fazer em cada ano</h3>${R.Y.slice(1).map(([y, v]) => { const a = R.A[y] || {f:0, g:0}; return `<div class="fx-fim"><strong>${y}</strong><span>${[a.g ? 'Abater ' + r(a.g) + (ctrl.mens ? ' ao longo do ano' : ' guardados') : '', a.f ? 'Usar cerca de ' + r(a.f) + ' do FGTS' : '', v ? 'Saldo: ' + r(v) : 'Apartamento quitado'].filter(Boolean).join('. ')}.</span></div>`; }).join('')}
      <p class="fx-p">Juros de ${String(F.taxa).replace('.', ',')}% ao ano, com parcela fixa e sem TR. Confirmem no contrato.</p>`;
  }
  const CAMPOS = [['saldo','Saldo devedor (R$)'],['parc','Parcela cheia (R$)'],['seg','Seguro e taxa, dentro da parcela (R$)'],['taxa','Juros por ano (%)'],['fs','Saldo do FGTS (R$)'],['fd','Depósito mensal no FGTS (R$)'],['fm','Meses de 2027 com o FGTS pagando 80%']];
  function telaNum(){
    return `${volta('fi', 'Financiamento')}<h2 class="fx-h1">Números do contrato</h2><p class="fx-p">Os valores são os de janeiro de 2027, quando o plano começa.</p>${aviso()}
      <form id="fxNum" class="fx-form">${CAMPOS.map(c => `<label>${c[1]}<input id="fxn-${c[0]}" inputmode="decimal" required value="${esc(String(dados.financiamento[c[0]]).replace('.', ','))}"></label>`).join('')}<button class="fx-sun">Salvar</button></form>`;
  }

  function desenha(){
    const el = $('finView'); if(!el) return;
    if(!sessao) el.innerHTML = ui.ocupado && !ui.erro && dados === null && !ui.tentou ? '<p class="fx-p">Carregando…</p>' : telaLogin();
    else if(!dados) el.innerHTML = `<h2 class="fx-h1">Finanças</h2><p class="fx-p" role="status">${ui.ocupado ? 'Carregando…' : esc(ui.erro)}</p>${ui.ocupado ? '' : '<button class="fx-sun" data-f="recarregar">Tentar de novo</button><button class="fx-link" data-f="sair">Sair</button>'}`;
    else el.innerHTML = ({hub:telaHub, es:telaES, form:telaForm, fi:telaFi, num:telaNum}[ui.tela] || telaHub)();
    try{ localStorage.setItem(CTRL_KEY, JSON.stringify(ctrl)); }catch(e){}
  }
  const topoDaTela = () => { const e = $('finView'); if(e) window.scrollTo({top:e.getBoundingClientRect().top + window.scrollY - 84}); };
  const solta = () => { ctrl.fixo = ctrl.ref = null; };
  const limite = (v, a, b) => Math.min(b, Math.max(a, v));
  const mudaBarra = v => { solta(); if(ctrl.modo === 'P') ctrl.meses = limite(v, 12, 120); else ctrl.valor = limite(v, 0, 10000); };
  function lerForm(){
    const i = ui.form; i.tipo = $('fxTipo').value; i.nome = $('fxNome').value; if($('fxCat')){ i.cat = $('fxCat').value; i.sub = $('fxSub').value.trim(); i.meio = $('fxMeio').value.trim(); }
    const v = num($('fxValor').value); i.valor = v == null ? '' : v; i.de = $('fxDe').value; if($('fxAte')) i.ate = $('fxAte').value;
  }

  // ---------- eventos ----------
  function liga(){
    const el = $('finView');
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-f]'); if(!b || ui.ocupado) return;
      const f = b.dataset.f, v = b.dataset.v;
      if(f === 'ir'){ ui.tela = v; ui.aviso = ''; ui.form = null; desenha(); topoDaTela(); return; }
      if(f === 'recarregar') return carregar();
      if(f === 'sair'){ try{ await cliente().auth.signOut({scope:'local'}); }catch(x){} sessao = dados = null; ui.tela = 'hub'; ui.erro = ''; ui.tentou = true; }
      else if(f === 'mes') ui.mes = v;
      else if(f === 'dim'){ ui.dim = v; ui.cat = null; }
      else if(f === 'cat') ui.cat = ui.cat === v ? null : v;
      else if(f === 'novo' || f === 'editar'){
        const i = dados.itens.find(x => x.id === v), m = ui.mes;
        ui.form = f === 'editar' ? {...i} : {id:'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tipo:v, nome:'', cat:'', valor:'', de:m, ate:v === 'gasto' ? m : ''};
        ui.tela = 'form'; ui.apagar = false; ui.aviso = ''; desenha(); topoDaTela(); return;
      }
      else if(f === 'apagar'){
        if(!ui.apagar){ lerForm(); ui.apagar = true; }
        else if(await salvar({...dados, itens:dados.itens.filter(x => x.id !== ui.form.id)})){ ui.tela = 'es'; ui.form = null; }
      }
      else if(f === 'modo'){ solta(); ctrl.modo = v; }
      else if(f === 'passo') mudaBarra((ctrl.modo === 'P' ? ctrl.meses : ctrl.valor) + v*(ctrl.modo === 'P' ? 1 : 50));
      else if(f === 'mens' || f === 'fgts'){ solta(); ctrl[f] = v === '1'; }
      else if(f === 'ini'){ solta(); ctrl.ini = v === '1' ? 1 : 13; }
      else if(f === 'prazo'){ solta(); ctrl.modo = 'P'; ctrl.meses = +v; desenha(); topoDaTela(); return; }
      desenha();
    });
    // Barras: redesenha ao soltar/arrastar e devolve o foco, para continuar arrastando
    el.addEventListener('input', e => {
      if(e.target.id === 'fxMain') mudaBarra(+e.target.value);
      else if(e.target.id === 'fxExtra'){ // mexer no reforço muda o PRAZO e mantém o valor por mês (combinado em 27/12/2026)
        if(ctrl.modo === 'P' && ctrl.fixo == null){ const p = plano(); ctrl.fixo = p.x; ctrl.ini = p.ini; ctrl.ref = ctrl.meses; }
        ctrl.extra = +e.target.value;
      } else return;
      const id = e.target.id, antes = e.target; desenhaMantendo(antes, id);
    });
    el.addEventListener('change', e => { if(e.target.id === 'fxTipo'){ lerForm(); if(ui.form.tipo === 'gasto' || ui.form.tipo === 'saldo') ui.form.ate = ui.form.de; desenha(); } });
    el.addEventListener('submit', async e => {
      e.preventDefault(); if(ui.ocupado) return;
      if(e.target.id === 'fxLogin'){
        const email = $('fxEmail').value.trim(), password = $('fxSenha').value; ui.erro = ''; ui.ocupado = true; ui.tentou = true;
        const bt = e.target.querySelector('.fx-sun'); bt.disabled = true; bt.textContent = 'Entrando…';
        let erro = null; try{ erro = (await cliente().auth.signInWithPassword({email, password})).error; }catch(x){ erro = {}; }
        ui.ocupado = false;
        if(erro){ ui.erro = erro.status === 400 ? 'E-mail ou senha não conferem.' : 'Não consegui entrar. Confira a internet e tente de novo.'; desenha(); if($('fxEmail')) $('fxEmail').value = email; }
        else await carregar();
      } else if(e.target.id === 'fxItem'){
        lerForm(); const i = {...ui.form, nome:ui.form.nome.trim(), cat:(ui.form.cat || '').trim()};
        if(i.tipo === 'gasto' || i.tipo === 'saldo') i.ate = i.de;
        if(!ehSaida(i)) i.cat = '';
        if(i.valor === '' || !i.nome || (ehSaida(i) && !i.cat) || !/^\d{4}-\d{2}$/.test(i.de)) ui.aviso = 'Confira a descrição, a categoria, o valor e o mês.';
        else if(i.ate && i.ate < i.de) ui.aviso = 'O mês final não pode ser antes do inicial.';
        else if(i.tipo === 'parcela' && !i.ate) ui.aviso = 'Diga o mês da última parcela.';
        else {
          const itens = dados.itens.some(x => x.id === i.id) ? dados.itens.map(x => x.id === i.id ? i : x) : dados.itens.concat(i);
          if(await salvar({...dados, itens})){ ui.tela = 'es'; ui.form = null; if(meses().includes(i.de)) ui.mes = i.de > ui.mes || (i.ate && i.ate < ui.mes) ? i.de : ui.mes; }
        }
        desenha(); topoDaTela();
      } else if(e.target.id === 'fxNum'){
        const n = {}; let ok = true; CAMPOS.forEach(c => { n[c[0]] = num($('fxn-' + c[0]).value); if(n[c[0]] == null) ok = false; });
        if(!ok || !n.saldo || !n.parc){ ui.aviso = 'Confira os números: algum está vazio ou inválido.'; const vals = CAMPOS.map(c => $('fxn-' + c[0]).value); desenha(); CAMPOS.forEach((c, i) => { $('fxn-' + c[0]).value = vals[i]; }); return; }
        n.fm = Math.min(12, Math.round(n.fm)); solta();
        if(await salvar({...dados, financiamento:n})) ui.tela = 'fi';
        desenha(); topoDaTela();
      }
    });
    document.addEventListener('visibilitychange', () => { // voltou para o app: busca o que o outro mudou (sem atrapalhar quem digita)
      if(!document.hidden && sessao && dados && el.style.display !== 'none' && !['form', 'num'].includes(ui.tela)) carregar();
    });
  }
  // A barra que está sendo arrastada não pode ser trocada no meio do gesto: guarda o mesmo elemento.
  function desenhaMantendo(antigo, id){
    const val = antigo.value, novo = document.createElement('div'); novo.innerHTML = telaFi();
    const el = $('finView'), sub = novo.querySelector('#' + id);
    if(sub && el.children.length === novo.children.length){
      const filhos = [...novo.children];
      [...el.children].forEach((c, k) => { if(!c.contains(antigo) && c !== antigo) c.replaceWith(filhos[k]); });
      antigo.value = val;
    } else desenha();
    try{ localStorage.setItem(CTRL_KEY, JSON.stringify(ctrl)); }catch(e){}
  }

  const css = document.createElement('style');
  css.textContent = `
  #finView{font-family:Inter,system-ui,sans-serif;font-size:15px;line-height:1.45;color:#141a2e;font-variant-numeric:tabular-nums}
  #finView *{box-sizing:border-box;min-width:0}
  #finView button{font:inherit;color:inherit;cursor:pointer}
  #finView h3{font:600 20px/1.2 Outfit,Inter,sans-serif;margin:28px 0 4px}
  #finView :focus-visible{outline:3px solid #f4b400;outline-offset:2px}
  .fx-h1{font:600 30px/1.1 Outfit,Inter,sans-serif!important;margin:4px 0 6px}
  .fx-p{margin:0 0 10px;font-size:13.5px;color:#5b6378}
  .fx-back,.fx-link{border:0;background:none;padding:8px 0;min-height:44px;color:#1f3fa8!important;font-weight:600!important;font-size:14px!important}
  .fx-link{display:block}.fx-red{color:#b3261e!important}
  .fx-aviso{background:#fff3cf;border-radius:12px;padding:10px 14px;margin:0 0 12px;font-size:14px}
  .fx-card{display:block;width:100%;border:0;border-radius:16px;background:#142a78;color:#fff!important;text-align:left;padding:14px 16px;margin:12px 0;font-size:14px!important}
  .fx-card>span{display:block;color:#dbe3ff}.fx-card>b{display:block;font:700 34px/1.15 Outfit,Inter,sans-serif;color:#f4b400;margin-top:8px}
  .fx-card>.fx-ct{display:flex;justify-content:space-between;font:600 20px Outfit,Inter,sans-serif;color:#fff}.fx-ct i{font-style:normal}
  .fx-card>.fx-cf{display:flex;justify-content:space-between;gap:10px;margin-top:12px;padding-top:10px;border-top:1px solid #1f3fa8;color:#fff}
  .fx-hero{background:#142a78;color:#fff;border-radius:16px;padding:16px 18px;margin:12px 0;font-size:14px}
  .fx-hero>span{display:block;color:#dbe3ff}.fx-hero>b{display:block;font:700 44px/1.1 Outfit,Inter,sans-serif;color:#f4b400;margin:2px 0}.fx-hero>b.m{font-size:32px}
  .fx-2{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px;padding-top:12px;border-top:1px solid #1f3fa8;font-size:13px;color:#dbe3ff}.fx-2 strong{display:block;font:700 21px Outfit,Inter,sans-serif;color:#fff}
  .fx-bars{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}
  .fx-bars button{border:0;border-radius:10px;background:none;padding:6px 0;font-size:13px!important;color:#5b6378!important}.fx-bars button[aria-pressed=true]{background:#fff3cf}.fx-bars b{display:block;color:#141a2e}
  .fx-pair{display:flex;align-items:flex-end;justify-content:center;gap:3px;height:148px;margin-bottom:4px}.fx-pair i{width:14px;border-radius:4px 4px 0 0;background:#9db1ea}.fx-pair .s,.fx-leg .s{background:#1f3fa8}
  .fx-leg{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:13px;color:#5b6378;margin:8px 0 0}.fx-leg i{display:inline-block;width:11px;height:11px;border-radius:3px;background:#9db1ea;margin-right:5px}
  .fx-cat{border-bottom:1px solid #dde2f0}.fx-cat>button{display:block;width:100%;border:0;background:none;text-align:left;padding:10px 0}
  .fx-cl{display:flex;justify-content:space-between;gap:10px;font-size:14.5px}.fx-cl b{font-weight:600}.fx-cl small{color:#5b6378;font-size:13px}
  .fx-tr{display:block;height:10px;margin-top:6px;border-radius:9px;background:#eef1f8}.fx-tr i{display:block;height:10px;border-radius:9px;background:#1f3fa8}.fx-tr i.on{background:#f4b400}
  .fx-det{background:#f4f6fc;border-radius:12px;padding:12px;margin-bottom:12px}
  .fx-mini{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;align-items:end;text-align:center;font-size:12.5px;color:#5b6378;margin-bottom:6px}.fx-mini b{display:block;font-weight:600;color:#141a2e;font-size:12px}.fx-mini i{display:block;margin:3px 4px;border-radius:4px 4px 0 0;background:#1f3fa8}
  .fx-sh{display:flex;justify-content:space-between;align-items:baseline;gap:10px}.fx-sh>strong{font:700 18px Outfit,Inter,sans-serif}.fx-t{align-items:center}
  .fx-sub{display:flex;justify-content:space-between;gap:10px;padding:12px 0 6px;font-weight:600;font-size:13.5px;color:#1f3fa8}
  .fx-row{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;min-height:48px;border:0;border-top:1px solid #dde2f0;background:none;text-align:left;padding:8px 0;font-size:14.5px!important}.fx-row small{display:block;font-size:13px;color:#5b6378}.fx-row strong{flex:none}
  .fx-fim{display:grid;grid-template-columns:88px 1fr;gap:10px;padding:10px 0;border-top:1px solid #dde2f0;font-size:14px}.fx-fim strong{font:700 16px Outfit,Inter,sans-serif;color:#1f3fa8}.fx-fim small{display:block;font:400 13px Inter,sans-serif;color:#5b6378}.fx-fim em{display:block;font-style:normal;font-weight:600;color:#1b6b41}
  .fx-form{display:flex;flex-direction:column;gap:14px;margin-top:12px}.fx-form label{font-size:14px;color:#5b6378}
  .fx-form input,.fx-form select{display:block;width:100%;height:48px;margin-top:4px;border:1px solid #5b6378;border-radius:10px;padding:0 12px;font:400 16px Inter,sans-serif;color:#141a2e;background:#fff}
  .fx-sun{display:block;width:100%;min-height:50px;margin-top:8px;border:0;border-radius:14px;background:#f4b400;font-weight:700!important;font-size:15.5px!important}.fx-sun:disabled{opacity:.6}
  .fx-seg{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 10px}.fx-seg button{border:1px solid #142a78;border-radius:99px;min-height:44px;padding:0 16px;background:#fff;color:#142a78!important;font-weight:600!important;font-size:14px!important}.fx-seg [aria-pressed=true]{background:#142a78;color:#fff!important}
  .fx-sl{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-top:16px}.fx-sl strong{font:700 18px Outfit,Inter,sans-serif}
  #finView input[type=range]{width:100%;height:44px;margin:0;accent-color:#1f3fa8}
  .fx-rg{display:grid;grid-template-columns:44px 1fr 44px;gap:12px;align-items:center}.fx-rg button{height:44px;border:0;border-radius:12px;background:#e8edfb;color:#1f3fa8!important;font:700 22px Outfit,sans-serif!important}
  .fx-ops{border:1px solid #dde2f0;border-radius:14px;background:#f4f6fc;padding:2px 14px;margin:12px 0}.fx-op{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;font-size:14px}.fx-op+.fx-op{border-top:1px solid #dde2f0}
  .fx-op span[role]{display:flex;flex:none;border:1px solid #1f3fa8;border-radius:10px;overflow:hidden}.fx-op button{border:0;min-height:44px;padding:0 12px;background:#fff;color:#1f3fa8!important;font-weight:600!important;font-size:13.5px!important}.fx-op [aria-pressed=true]{background:#f4b400;color:#141a2e!important}
  .fx-nums{display:grid;grid-template-columns:1fr 1fr;gap:8px}.fx-nums div{border:1px solid #dde2f0;border-radius:12px;padding:10px 12px;font-size:13px;color:#5b6378}.fx-nums b{display:block;font:700 20px Outfit,Inter,sans-serif;color:#141a2e}.fx-nums .g{color:#1b7f4b}
  .fx-ano{display:flex;gap:5px;align-items:flex-end;text-align:center;font-size:12.5px;color:#5b6378}.fx-ano span{flex:1}.fx-ano b{display:block;color:#141a2e}.fx-ano i{display:block;margin:3px 0;border-radius:5px 5px 0 0;background:#1f3fa8}.fx-ano .z i{background:#f4b400}
  .fx-tb{width:100%;border-collapse:collapse;font-size:14px}.fx-tb th{background:#142a78;color:#fff;font-weight:600}.fx-tb th,.fx-tb td{padding:11px 8px;text-align:right;border-bottom:1px solid #dde2f0}.fx-tb td{font-weight:700}.fx-tb th:first-child,.fx-tb td:first-child{text-align:left;font-weight:400}
  .fx-cond{background:#fffaeb;border:1.5px solid #f4b400;border-radius:14px;padding:14px 16px;margin-top:24px;font-size:14px}.fx-cond h3{margin:0 0 6px!important;font-size:18px!important}.fx-cond ul{margin:0;padding-left:18px}.fx-cond li{margin-bottom:6px}
  .fx-pz{display:grid;grid-template-columns:62px 1fr 84px;gap:10px;align-items:center;width:100%;min-height:44px;border:0;border-bottom:1px solid #dde2f0;background:none;text-align:left;padding:0 6px;font-size:14px!important}.fx-pz i{height:10px;border-radius:9px;background:#1f3fa8}.fx-pz strong{text-align:right}.fx-pz.on{background:#e8edfb}.fx-pz.on i{background:#f4b400}`;
  document.head.appendChild(css);
  liga();

  // Chamado pelo index.html ao abrir a aba
  let aberta = false;
  // Para o Início: carrega uma vez em silêncio e devolve só o resumo. Sem login neste aparelho, devolve null.
  window.finPrepara = async function(){ if(aberta) return; aberta = true; await carregar(); if(window.pvAtualiza) window.pvAtualiza(); };
  window.finResumo = function(){ if(!sessao || !dados) return null; const m = mesPadrao(), a = resumo(m), q = soma(m, 1); return {mes:nomeMes(m), livre:a.livre, fechado:a.fechado, prox:nomeMes(q), sai:resumo(q).sai}; };
  window.finAbrir = function(tela){ ui.tela = tela || 'hub'; ui.aviso = ''; ui.form = null; if(!aberta){ aberta = true; carregar(); } else if(ui.ocupado || (sessao && dados)) desenha(); else carregar(); };
})();
