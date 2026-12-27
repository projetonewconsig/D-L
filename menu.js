// =====================================================================
// INÍCIO (feed), MENU HAMBÚRGUER e AGENDA (27/12/2026) — pedidos da Lari
// - Início: primeira tela do app. Um feed com o resumo de cada área; tocar abre a tela.
// - Menu: um clique só. A primeira versão abria um resumo dentro do menu e ficou com clique
//   demais; o resumo foi para o Início e o menu agora vai direto para a tela.
// - Os botões das abas antigas continuam no HTML, escondidos; o menu apenas "clica" neles.
// - Finanças no Início: só aparece para quem já entrou com senha neste aparelho, e os valores
//   começam escondidos (o app abre sem senha).
// - Agenda: no alto do Cronograma, viagens e tarefas com data juntas, em ordem.
// =====================================================================
(function(){
  const $ = id => document.getElementById(id);
  const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const SEMANA = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
  const TITULOS = {crono:'Cronograma', cat:'Checklists', done:'Concluídas'};
  const BOTOES = {crono:'tabCronoBtn', cat:'tabCatBtn', done:'tabDoneBtn', trips:'tabTripsBtn', fin:'tabFinBtn'};
  const RANK = {muitoAlta:0, alta:1, compromisso:1, normal:2};
  const VER = 'dl-inicio-valores';
  let ver = false; try{ ver = localStorage.getItem(VER) === '1'; }catch(e){}

  const hoje = () => { const d = new Date(); return monthKeyFromDate(d) + '-' + pad2(d.getDate()); };
  const dia = iso => `${+iso.slice(8)} de ${MESES[+iso.slice(5, 7) - 1]}`;
  const curto = iso => `${+iso.slice(8)} ${MESES[+iso.slice(5, 7) - 1].slice(0, 3)}`;
  const dias = iso => Math.round((Date.parse(iso + 'T12:00:00Z') - Date.parse(hoje() + 'T12:00:00Z'))/864e5);
  const falta = iso => { const n = dias(iso); return n < 0 ? 'agora' : n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`; };
  const periodo = v => v.ate > v.de ? (v.de.slice(0, 7) === v.ate.slice(0, 7) ? `${+v.de.slice(8)} a ${dia(v.ate)}` : `${dia(v.de)} a ${dia(v.ate)}`) : dia(v.de);
  const real = v => 'R$\u00a0' + Math.round(v).toLocaleString('pt-BR');

  // A Espanha usa as datas do guia enquanto a ficha não tiver data (mesma regra da lista de viagens)
  function proximasViagens(){
    return trips.map(t => {
      const esp = guiaKind(t) === 'espanha', de = t.start || (esp ? '2027-01-02' : ''), ate = t.end || (esp ? '2027-01-16' : de);
      return {t, de, ate, esp, nome: esp ? 'Viagem para a Espanha' : t.name};
    }).filter(v => v.de && v.ate >= hoje() && v.t.status !== 'feita').sort((a, b) => a.de.localeCompare(b.de));
  }
  // Tarefas em aberto: as com data primeiro (da mais próxima), depois por prioridade
  function pendentes(){
    return allSections().flatMap(sec => sectionAllItems(sec).filter(it => !state[it._id]).map(it => ({id:it._id, txt:it.text, sec:sec.title, iso:isoDateForItem(it, sec) || '', r:RANK[it.priority] ?? 2})))
      .sort((a, b) => (a.iso || '9').localeCompare(b.iso || '9') || a.r - b.r);
  }
  const quando = p => p.iso ? (p.iso < hoje() ? `Atrasada, era para ${dia(p.iso)}` : `${dia(p.iso)}, ${falta(p.iso)}`) : p.sec === 'Pendências sem data' ? 'Sem data' : p.sec;

  function inicio(){
    const d = new Date(), v = proximasViagens(), p = pendentes(), datas = p.filter(x => x.iso && x.iso >= hoje()), fin = window.finResumo ? window.finResumo() : null;
    const card = (tab, nome, info, corpo) => `<section class="hm-c"><button class="hm-t" data-hm="ir" data-v="${tab}"><b>${nome}</b><span>${info} ›</span></button><div class="hm-b">${corpo}</div></section>`;
    // 27/12/2026 (pedido da Lari): a capa inteira abre a viagem, e cada cidade abre direto na cidade
    const viagem = v.length ? `<section class="hm-c"><button class="hm-v" data-hm="viagem" data-v="${escapeHtml(v[0].t.id)}">${tvCoverSvg(v[0].t.cover, 96)}<span class="hm-t"><b>${escapeHtml(v[0].nome)}</b><span class="sun">${falta(v[0].de)}</span></span><span class="hm-vp">${cap(periodo(v[0]))}<b>Abrir ›</b></span></button>
        ${v[0].esp ? `<div class="hm-ct">${['sev', 'mad', 'bcn'].map(k => `<button data-hm="cidade" data-id="${escapeHtml(v[0].t.id)}" data-v="${k}"><b>${GUIA_CITY[k].name} ›</b>${GUIA_CITY[k].range}</button>`).join('')}</div>` : ''}</section>`
      : card('trips', 'Viagens', 'Planejar', `<p>${tripsLoaded ? 'Nenhuma viagem marcada. Que tal a próxima?' : 'As viagens aparecem quando a internet voltar.'}</p>`);
    const tarefas = card('cat', 'Para fazer', p.length ? `${p.length} ${p.length === 1 ? 'tarefa' : 'tarefas'}` : 'Adicionar', p.length ? p.slice(0, 4).map(x => `<div class="hm-r"><button data-hm="feita" data-v="${escapeHtml(x.id)}" aria-label="Marcar como feita: ${escapeHtml(x.txt)}"><i></i></button><button class="hm-x" data-hm="ir" data-v="cat">${escapeHtml(x.txt)}<small>${escapeHtml(quando(x))}</small></button></div>`).join('') : '<p>Tudo em dia. Nada pendente.</p>');
    const ag = [...v.slice(1).map(x => ({iso:x.de, txt:x.nome, q:periodo(x), id:x.t.id})), ...datas.map(x => ({iso:x.iso, txt:x.txt, q:falta(x.iso)}))].sort((a, b) => a.iso.localeCompare(b.iso)).slice(0, 4);
    const agenda = card('crono', 'Próximas datas', 'Cronograma', ag.length ? ag.map(x => `<button class="hm-e" ${x.id ? `data-hm="viagem" data-v="${escapeHtml(x.id)}"` : 'data-hm="ir" data-v="crono"'}><b>${curto(x.iso)}</b><span>${escapeHtml(x.txt)}<small>${x.q}</small></span></button>`).join('') : `<p>${v.length ? 'Fora a viagem, nada' : 'Nada'} com data marcada.</p>`);
    const oc = 'R$\u00a0••••';
    const financas = card('fin', 'Finanças', fin ? 'Abrir' : 'Entrar', fin
      ? `<button class="hm-f" data-hm="fin" data-v="es"><span>${cap(fin.mes)}<small>${fin.livre < 0 ? 'Falta' : 'Sobra'}${fin.fechado ? ' no fim do mês' : ' antes dos gastos do dia a dia'}</small></span><strong>${ver ? real(Math.abs(fin.livre)) : oc}</strong></button>
         <button class="hm-f" data-hm="fin" data-v="es"><span>${cap(fin.prox)}<small>Já comprometido</small></span><strong>${ver ? real(fin.sai) : oc}</strong></button>
         <button class="hm-f" data-hm="fin" data-v="fi"><span>Financiamento<small>Simulação para amortização</small></span><strong aria-hidden="true">›</strong></button>
         <button class="hm-l" data-hm="ver" aria-pressed="${ver}">${ver ? 'Esconder valores' : 'Mostrar valores'}</button>`
      : '<p>Entre com a senha para ver o resumo do mês aqui.</p>');
    return `<h2 class="hm-d">${SEMANA[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}</h2>${syncStatus === 'loading' ? '<p>Carregando…</p>' : (syncStatus === 'offline' && !tripsLoaded ? '<p>Sem conexão. O resumo aparece quando a internet voltar.</p>' : viagem + tarefas + agenda + financas)}`;
  }
  const cap = s => s[0].toUpperCase() + s.slice(1);

  // Alto do Cronograma: tudo o que tem data daqui para a frente, por mês
  window.pvAgenda = function(){
    const l = [...proximasViagens().map(x => ({iso:x.de < hoje() ? hoje() : x.de, txt:x.nome, q:`Viagem, ${periodo(x)}`, id:x.t.id})), ...pendentes().filter(x => x.iso && x.iso >= hoje()).map(x => ({iso:x.iso, txt:x.txt, q:'Tarefa, ' + falta(x.iso)}))].sort((a, b) => a.iso.localeCompare(b.iso));
    if(!l.length) return '';
    let mes = '';
    return `<div class="pv-ag">${l.map(x => { const m = x.iso.slice(0, 7), h = m !== mes ? `<h3>${cap(MESES[+m.slice(5) - 1])} de ${m.slice(0, 4)}</h3>` : ''; mes = m; const c = `<b>${curto(x.iso)}</b><span>${escapeHtml(x.txt)}<small>${x.q}</small></span>`;
      return h + (x.id ? `<button class="hm-e" data-viagem="${escapeHtml(x.id)}">${c}</button>` : `<div class="hm-e">${c}</div>`); }).join('')}</div><h3 class="pv-h3">Tarefas por mês</h3>`;
  };

  function desenhaMenu(){
    const v = proximasViagens(), n = pendentes().length;
    $('pvSecoes').innerHTML = [['home', 'Início', ''], ['crono', 'Cronograma', ''], ['cat', 'Checklists', n ? `${n} para fazer` : 'tudo feito'], ['trips', 'Viagens', v.length ? falta(v[0].de) : ''], ['fin', 'Finanças', 'com senha']]
      .map(([k, nome, info]) => `<button class="pv-h" data-pv="ir" data-v="${k}" ${activeTab === k ? 'aria-current="page"' : ''}><b>${nome}</b><span>${info}</span></button>`).join('');
  }
  function abre(){ desenhaMenu(); $('pvMenu').hidden = false; document.body.style.overflow = 'hidden'; $('menuBtn').setAttribute('aria-expanded', 'true'); $('pvFecha').focus(); }
  function fecha(){ $('pvMenu').hidden = true; document.body.style.overflow = ''; $('menuBtn').setAttribute('aria-expanded', 'false'); }
  function ir(tab, tela){
    fecha();
    if(tab === 'trips'){ tripsUI.view = 'list'; tripsUI.id = null; }
    if(tab === 'home') setActiveTab('home'); else $(BOTOES[tab]).click();
    if(tela && window.finAbrir) window.finAbrir(tela);
    window.scrollTo({top:0}); $('menuBtn').focus({preventScroll:true});
  }
  function abreViagem(id, cidade){ ir('trips'); guiaUI.trip = id; guiaUI.tab = cidade || 'geral'; guiaUI.panel = null; tripsUI.view = 'detail'; tripsUI.id = id; tripsUI.showAllExp = false; renderTripsView(); window.scrollTo({top:0}); }

  // Chamado no fim do render() do index.html
  window.pvAtualiza = function(){
    const t = TITULOS[activeTab]; $('pvTitulo').hidden = !t; $('pvTitulo').textContent = t || '';
    $('pvFeitas').hidden = activeTab === 'done' || activeTab === 'fin';
    if(activeTab === 'home'){ $('homeView').innerHTML = inicio(); if(window.finPrepara) window.finPrepara(); }
    if(!$('pvMenu').hidden) desenhaMenu();
  };

  $('pvFoto').style.backgroundImage = `url('data:image/jpeg;base64,${PORTUGAL_BANNER_B64}')`;
  $('pvRodape').prepend($('syncRow')); // "Sincronizado com a Lari" aparece no menu
  $('menuBtn').onclick = abre;
  $('pvFeitas').onclick = () => ir('done');
  $('pvMenu').addEventListener('click', e => {
    if(e.target === $('pvMenu')) return fecha();
    const b = e.target.closest('[data-pv]'); if(!b) return;
    if(b.dataset.pv === 'fecha') fecha(); else ir(b.dataset.v);
  });
  $('homeView').addEventListener('click', e => {
    const b = e.target.closest('[data-hm]'); if(!b) return;
    const {hm, v} = b.dataset;
    if(hm === 'ir') ir(v);
    else if(hm === 'viagem') abreViagem(v);
    else if(hm === 'cidade') abreViagem(b.dataset.id, v);
    else if(hm === 'feita') toggle(v);
    else if(hm === 'fin') ir('fin', v);
    else if(hm === 'ver'){ ver = !ver; try{ localStorage.setItem(VER, ver ? '1' : '0'); }catch(x){} window.pvAtualiza(); }
  });
  $('cronoView').addEventListener('click', e => { const b = e.target.closest('[data-viagem]'); if(b) abreViagem(b.dataset.viagem); });
  document.addEventListener('keydown', e => { if(e.key === 'Escape' && !$('pvMenu').hidden){ fecha(); $('menuBtn').focus(); } });
  window.pvAtualiza();
})();
