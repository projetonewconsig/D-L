// =====================================================================
// MENU HAMBÚRGUER (27/12/2026) — pedido da Lari, conforme o mockup "Projeto de Vida"
// - Substitui os blocos de abas do cabeçalho. Os botões antigos continuam no HTML,
//   escondidos, e o menu apenas "clica" neles: a troca de tela é a mesma de antes.
// - Cada seção abre um resumo do que é mais para agora, com um botão para entrar.
// - Finanças não mostra valores aqui, porque o menu abre sem senha.
// - Concluídas virou um botão pequeno no canto inferior direito.
// =====================================================================
(function(){
  const $ = id => document.getElementById(id);
  const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const TITULOS = {crono:'Cronograma', cat:'Checklists', done:'Concluídas'};
  const BOTOES = {crono:'tabCronoBtn', cat:'tabCatBtn', done:'tabDoneBtn', trips:'tabTripsBtn', fin:'tabFinBtn'};
  const RANK = {muitoAlta:0, alta:1, compromisso:1, normal:2};
  let aberta = null; // seção com o resumo aberto

  const hoje = () => { const d = new Date(); return monthKeyFromDate(d) + '-' + pad2(d.getDate()); };
  const dia = iso => `${+iso.slice(8)} de ${MESES[+iso.slice(5, 7) - 1]}`;
  const dias = iso => Math.round((Date.parse(iso + 'T12:00:00Z') - Date.parse(hoje() + 'T12:00:00Z'))/864e5);
  const falta = iso => { const n = dias(iso); return n <= 0 ? 'agora' : n === 1 ? 'amanhã' : `em ${n} dias`; };

  // A Espanha usa as datas do guia enquanto a ficha não tiver data (mesma regra da lista de viagens)
  function proximasViagens(){
    return trips.map(t => {
      const esp = guiaKind(t) === 'espanha', de = t.start || (esp ? '2027-01-02' : ''), ate = t.end || (esp ? '2027-01-16' : de);
      return {t, de, ate, nome: esp ? 'Viagem para a Espanha' : t.name};
    }).filter(v => v.de && v.ate >= hoje() && v.t.status !== 'feita').sort((a, b) => a.de.localeCompare(b.de));
  }
  function tarefasComData(){
    const l = [];
    allSections().forEach(sec => sectionAllItems(sec).forEach(it => {
      const iso = !state[it._id] && isoDateForItem(it, sec);
      if(iso && iso >= hoje()) l.push({txt:it.text, iso});
    }));
    return l.sort((a, b) => a.iso.localeCompare(b.iso));
  }
  const pendentes = () => CATS.flatMap(sec => sectionAllItems(sec).filter(it => !state[it._id]).map(it => ({txt:it.text, q:sec.title, r:RANK[it.priority] ?? 2}))).sort((a, b) => a.r - b.r);

  function secoes(){
    const v = proximasViagens(), p = pendentes();
    const ag = [...v.map(x => ({txt:x.nome, iso:x.de, q:x.ate > x.de ? `${dia(x.de)} a ${dia(x.ate)}` : dia(x.de)})), ...tarefasComData().map(x => ({...x, q:dia(x.iso)}))].sort((a, b) => a.iso.localeCompare(b.iso));
    const vi = v.length ? v.slice(0, 2).map(x => ({txt:x.nome, q:`${falta(x.de)}, ${dia(x.de)}`})) : [{txt:'Nenhuma viagem com data marcada', q:'Dá para planejar a próxima em Viagens'}];
    return [
      ['crono', 'Cronograma', ag.length ? falta(ag[0].iso) : 'sem datas', ag.length ? ag.slice(0, 3) : [{txt:'Nada com data daqui para a frente', q:'Adicione uma tarefa com data'}], 'Abrir o cronograma'],
      ['cat', 'Checklists', p.length ? `${p.length} para fazer` : 'tudo feito', p.length ? p.slice(0, 3) : [{txt:'Tudo feito por aqui', q:'O histórico está em Concluídas'}], 'Abrir checklists'],
      ['trips', 'Viagens', v.length ? falta(v[0].de) : '', vi, 'Abrir viagens'],
      ['fin', 'Finanças', 'com senha', [{txt:'Entradas e saídas', q:'Mês a mês, categorias e parcelas', tela:'es'}, {txt:'Financiamento', q:'Simulação para amortização', tela:'fi'}], 'Abrir finanças'],
    ];
  }

  function desenha(){
    $('pvSecoes').innerHTML = secoes().map(([k, nome, info, itens, bot]) => `<div class="pv-sec">
      <button class="pv-h" data-pv="abre" data-v="${k}" aria-expanded="${aberta === k}"><b>${nome}</b><span>${info}<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg></span></button>
      ${aberta === k ? `<div class="pv-box">${itens.map(i => i.tela
        ? `<button class="pv-it" data-pv="tela" data-v="${i.tela}"><b>${escapeHtml(i.txt)}</b><span>${escapeHtml(i.q)}</span></button>`
        : `<div class="pv-it"><b>${escapeHtml(i.txt)}</b><span>${escapeHtml(i.q)}</span></div>`).join('')}<button class="pv-go" data-pv="ir" data-v="${k}">${bot}</button></div>` : ''}</div>`).join('');
  }
  function abre(){
    aberta = ['crono', 'cat', 'trips', 'fin'].includes(activeTab) ? activeTab : 'cat';
    desenha(); $('pvMenu').hidden = false; document.body.style.overflow = 'hidden'; $('menuBtn').setAttribute('aria-expanded', 'true'); $('pvFecha').focus();
  }
  function fecha(){ $('pvMenu').hidden = true; document.body.style.overflow = ''; $('menuBtn').setAttribute('aria-expanded', 'false'); }
  function ir(tab, tela){
    fecha(); $(BOTOES[tab]).click();
    if(tela && window.finAbrir) window.finAbrir(tela);
    window.scrollTo({top:0}); $('menuBtn').focus({preventScroll:true});
  }

  // Chamado no fim do render() do index.html
  window.pvAtualiza = function(){
    const t = TITULOS[activeTab]; $('pvTitulo').hidden = !t; $('pvTitulo').textContent = t || '';
    $('pvFeitas').hidden = activeTab === 'done' || activeTab === 'fin';
    if(!$('pvMenu').hidden) desenha();
  };

  $('pvFoto').style.backgroundImage = `url('data:image/jpeg;base64,${PORTUGAL_BANNER_B64}')`;
  $('pvRodape').prepend($('syncRow')); // "Sincronizado com a Lari" passa a aparecer no menu
  $('menuBtn').onclick = abre;
  $('pvFeitas').onclick = () => ir('done');
  $('pvMenu').addEventListener('click', e => {
    if(e.target === $('pvMenu')) return fecha();
    const b = e.target.closest('[data-pv]'); if(!b) return;
    const {pv, v} = b.dataset;
    if(pv === 'fecha') fecha();
    else if(pv === 'abre'){ aberta = aberta === v ? null : v; desenha(); const n = $('pvSecoes').querySelector(`.pv-h[data-v="${v}"]`); if(n) n.focus(); }
    else if(pv === 'ir') ir(v);
    else if(pv === 'tela') ir('fin', v);
  });
  document.addEventListener('keydown', e => { if(e.key === 'Escape' && !$('pvMenu').hidden){ fecha(); $('menuBtn').focus(); } });
  window.pvAtualiza();
})();
