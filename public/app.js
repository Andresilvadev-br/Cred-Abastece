import { average, dateKey, demoData, ordered, validateBackup, weekStart } from './data.js';

const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  car: '<path d="m5 11 2-5h10l2 5M4 11h16l1 3v4H3v-4zM5 18v2m14-2v2m-13-6h2m8 0h2"/>',
  truck: '<path d="M2 5h13v12H2zM15 10h4l3 4v3h-7"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  fuel: '<path d="M3 21h12M5 21V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v16M5 10h8m0 3h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-7l-3-3m3 5h-2l-1-3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m10 3-1 3-3 1-3 3 2 2-1 3 2 3 3-1 1 4h4l1-4 3 1 2-3-1-3 2-2-3-3-3-1-1-3z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  wallet: '<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 8h18m0 4h-6v4h6"/>',
  drop: '<path d="M12 2c3 5 7 9 7 13a7 7 0 1 1-14 0c0-4 4-8 7-13z"/>',
};
const svg = (name) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
document.querySelectorAll('[data-icon]').forEach((element) => { element.innerHTML = svg(element.dataset.icon); });

const el = (id) => document.getElementById(id);
const main = el('main');
const dialog = el('dialog');
const form = el('form');
const storageKey = 'cred-abastece-v1';
const clean = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = (value, digits = 1) => value.toLocaleString('pt-BR', { maximumFractionDigits: digits });
const money = (value) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const showDate = (value) => value ? value.split('-').reverse().join('/') : '—';
const periods = [7, 15, 30, 90].map((days) => ({ id: String(days), name: `Últimos ${days} dias` }));
const pages = { painel:'Painel', veiculos:'Veículos', abastecimentos:'Abastecimentos', motoristas:'Motoristas', configuracoes:'Configurações' };

let localFleet;
try {
  const stored = localStorage.getItem(storageKey);
  if (stored) localFleet = validateBackup(JSON.parse(stored));
} catch {
  // A versão anterior continua armazenada para recuperação manual.
}
let account = null;
let sessionReady = false;
let data = demoData();
let vehicleFilter = '';
let periodFilter = '';
let submitForm;
let formBusy = false;
let saving = false;
let toastTimer;

function notify(message) {
  el('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el('toast').textContent = ''; }, 5000);
}

async function api(route, method = 'GET', payload) {
  const response = await fetch('/api/' + route, {
    method,
    ...(payload === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  }).catch(() => { throw Error('Sem conexão com o serviço. Verifique a internet e tente novamente.'); });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = Error(result?.error ?? 'O serviço de contas está indisponível.');
    error.status = response.status;
    throw error;
  }
  return result;
}

function setAccount(session) {
  account = session;
  data = session ? session.fleet : demoData();
  vehicleFilter = '';
  periodFilter = '';
}

async function save(next) {
  if (!account || saving) throw Error('Aguarde o carregamento da sua conta ou entre novamente.');
  saving = true;
  const activeAccount = account;
  try {
    const result = await api('fleet', 'PUT', { fleet: next, accountId: activeAccount.id, revision: activeAccount.revision });
    if (account === activeAccount) {
      account.revision = result.revision;
      data = next;
    }
  } catch (error) {
    if (error.status === 401) {
      setAccount(null);
      render();
    }
    throw error;
  } finally {
    saving = false;
  }
}

function button(action, label, icon, style = '', id = '') {
  return '<button type="button" class="button ' + style + '" data-action="' + action + '" data-id="' + clean(id) + '">' + (icon ? svg(icon) : '') + label + '</button>';
}

function vehicleLogs(id) {
  return ordered(data.fuel.filter((entry) => entry.vehicle === id));
}

function driverName(id) {
  return clean(data.drivers.find((driver) => driver.id === id)?.name ?? '—');
}

function vehicleCard(vehicle, editing) {
  const logs = vehicleLogs(vehicle.id);
  const last = logs.at(-1);
  const efficiency = average(logs);
  return `<article class="card">
    <div class="card-head"><span class="tile-icon">${svg(vehicle.category === 'Caminhão' ? 'truck' : 'car')}</span>
      <div class="card-title"><h3>${clean(vehicle.name)}</h3><small>${clean(vehicle.plate || 'Sem placa')}</small></div>
      <span class="badge">${clean(vehicle.category)}</span></div>
    <dl><div><dt>Motorista</dt><dd>${driverName(last?.driver || vehicle.driver)}</dd></div>
      <div><dt>Último abastecimento</dt><dd>${showDate(last?.date)}</dd></div>
      <div><dt>Odômetro</dt><dd>${number(last?.km ?? vehicle.km, 0)} km</dd></div>
      <div class="fuel-row"><dt>Consumo médio</dt><dd><strong>${efficiency === null ? '—' : number(efficiency, 2) + ' km/L'}</strong></dd></div></dl>
    ${editing ? button('edit-vehicle','Editar veículo',null,'ghost',vehicle.id) : button('history','Ver histórico',null,'ghost',vehicle.id)}
  </article>`;
}

function vehicleList(editing = false) {
  if (!data.vehicles.length) return '<div class="panel empty"><h2>Nenhum veículo cadastrado</h2><p>Cadastre um veículo para acompanhar seus abastecimentos.</p></div>';
  return '<div class="vehicles">' + data.vehicles.map((vehicle) => vehicleCard(vehicle, editing)).join('') + '</div>';
}

function metrics() {
  const today = dateKey();
  const start = weekStart();
  const entries = data.fuel.filter((entry) => entry.date >= start && entry.date <= today);
  const cards = [
    ['wallet','Gastos da semana',money(entries.reduce((sum, entry) => sum + entry.cost, 0)), 'Desde segunda-feira'],
    ['drop','Litros na semana',number(entries.reduce((sum, entry) => sum + entry.liters, 0), 3) + ' L','Desde segunda-feira'],
    ['car','Veículos cadastrados',number(data.vehicles.length, 0),data.drivers.length + (data.drivers.length === 1 ? ' motorista cadastrado' : ' motoristas cadastrados')],
  ];
  return cards.map(([icon,label,value,detail]) => `<article class="metric"><div class="metric-head"><span class="tile-icon">${svg(icon)}</span>${label}</div><strong>${value}</strong><small>${detail}</small></article>`).join('');
}

function heading(title, description, action = '') {
  return `<div class="section-title page-heading"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}

function dashboard() {
  return `<section class="hero"><div class="hero-art" aria-hidden="true"><span>${svg('fuel')}</span></div>
    <span class="eyebrow">CONTROLE DE ABASTECIMENTO</span><h1>Painel da frota</h1><p>Acompanhe os gastos, o consumo e os abastecimentos dos seus veículos.</p>
    ${button('fuel','Registrar abastecimento','plus','primary')}</section>
    ${demoNotice()}
    <section><div class="section-title"><div><h2>Resumo da semana</h2><p>${showDate(weekStart())} a ${showDate(dateKey())}</p></div></div><div class="metrics">${metrics()}</div></section>
    <section><div class="section-title"><div><h2>Meus veículos</h2><p>Últimos registros da sua frota</p></div>${button('vehicle','Adicionar veículo','plus')}</div>${vehicleList()}</section>`;
}

function demoNotice() {
  if (account) return '';
  if (!sessionReady) return '<div class="demo" role="status">Carregando sua conta…</div>';
  return '<div class="demo"><span>Frota de exemplo. Crie sua conta para cadastrar seus veículos.</span>' + button('register','Criar conta',null,'ghost') + '</div>';
}

function historySelection() {
  const today = new Date();
  const end = dateKey(today);
  const start = new Date(today);
  start.setDate(today.getDate() - (Number(periodFilter) || 1) + 1);
  const beginning = dateKey(start);
  const entries = data.fuel.filter((entry) =>
    (!vehicleFilter || entry.vehicle === vehicleFilter) &&
    (!periodFilter || (entry.date >= beginning && entry.date <= end)));
  return { entries: ordered(entries).reverse(), beginning, end };
}

function history() {
  const { entries } = historySelection();
  const items = entries.map((entry) => `<article class="panel list-item"><div><b>${clean(data.vehicles.find((vehicle) => vehicle.id === entry.vehicle)?.name)}</b><small>${showDate(entry.date)} · ${driverName(entry.driver)} · ${number(entry.km,0)} km</small><small>${entry.full ? 'Tanque cheio' : 'Abastecimento parcial'}</small></div><div class="amount"><b>${money(entry.cost)}</b><small>${number(entry.liters,3)} L</small></div><div class="actions">${button('edit-fuel','Editar',null,'ghost',entry.id)}${button('delete-fuel','Excluir',null,'ghost',entry.id)}</div></article>`).join('');
  const empty = data.fuel.length
    ? '<div class="panel empty"><h2>Nenhum abastecimento encontrado</h2><p>Selecione outro veículo ou período.</p></div>'
    : '<div class="panel empty"><h2>Nenhum abastecimento registrado</h2><p>Os lançamentos aparecem aqui após o registro.</p></div>';
  return heading('Abastecimentos','Consulte o histórico por veículo e período.') +
    `<div class="history-filters">
      <div>
        <label for="vehicle-filter">Veículo</label>
        <select id="vehicle-filter"><option value="">Todos os veículos</option>${options(data.vehicles,vehicleFilter)}</select>
      </div>
      <div>
        <label for="period-filter">Período</label>
        <select id="period-filter"><option value="">Todo o período</option>${options(periods,periodFilter)}</select>
      </div>
      ${entries.length ? button('export-pdf','Exportar PDF',null,'primary') : ''}
    </div>
    <div class="list">${items || empty}</div>`;
}

function exportHistoryPdf() {
  const { entries, beginning, end } = historySelection();
  if (!entries.length) return;
  const vehicles = new Map(data.vehicles.map((vehicle) => [vehicle.id, vehicle.name]));
  const selectedVehicle = vehicles.get(vehicleFilter) ?? 'Todos os veículos';
  const period = periodFilter ? showDate(beginning) + ' a ' + showDate(end) : 'Todo o período';
  const totals = entries.reduce((sum, entry) => ({
    liters: sum.liters + entry.liters,
    cost: sum.cost + entry.cost,
  }), { liters: 0, cost: 0 });
  const rows = entries.map((entry) => `<tr>
    <td>${showDate(entry.date)}</td>
    <td>${clean(vehicles.get(entry.vehicle))}</td>
    <td>${driverName(entry.driver)}</td>
    <td>${number(entry.km,0)}</td>
    <td>${number(entry.liters,3)}</td>
    <td>${money(entry.cost)}</td>
  </tr>`).join('');
  el('fuel-report')?.remove();
  const report = document.createElement('article');
  report.id = 'fuel-report';
  report.innerHTML = `<header>
    <p>Cred Abastece${account ? '' : ' · Demonstração'}</p>
    <h1>Relatório de abastecimentos</h1>
    <p>Veículo: ${clean(selectedVehicle)} · Período: ${period}</p>
    <p>Registros: ${entries.length} · Total abastecido: ${number(totals.liters,3)} L · Total gasto: ${money(totals.cost)}</p>
  </header>
  <table>
    <thead><tr><th>Data</th><th>Veículo</th><th>Motorista</th><th>Odômetro (km)</th><th>Litros</th><th>Valor</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
  document.body.append(report);
  window.print();
}

function drivers() {
  return heading('Motoristas','Cadastre os responsáveis pelos veículos.',button('driver','Adicionar motorista','plus','primary')) +
    '<div class="list">' + (data.drivers.map((driver) => `<article class="panel list-item"><div><b>${clean(driver.name)}</b><small>${clean(driver.phone || 'Sem telefone cadastrado')}</small></div>${button('edit-driver','Editar',null,'ghost',driver.id)}</article>`).join('') || '<div class="panel empty"><h2>Nenhum motorista cadastrado</h2></div>') + '</div>';
}

function settings() {
  return heading('Configurações','Gerencie as categorias e os seus dados.') +
    `<section class="panel"><h2>Categorias de veículos</h2><div class="tags">${data.categories.map((name) => '<span class="badge">' + clean(name) + '</span>').join('')}</div>${button('category','Nova categoria','plus')}</section>
    <section class="panel"><h2>Backup dos registros</h2><p>Exporte uma cópia dos registros da sua conta para guardar ou restaurar quando precisar.</p><div class="actions">${button('export','Exportar backup')}${button('import','Restaurar backup')}${localFleet && account ? button('import-local','Importar dados deste navegador') : ''}</div></section>
    ${account ? `<section class="panel"><h2>Minha conta</h2><p>${clean(account.email)}</p>${button('logout','Sair da conta')}</section>` : ''}
    <section class="panel"><h2>Como o consumo é calculado</h2><p>A média divide os quilômetros percorridos pelos litros abastecidos entre dois registros com tanque cheio. Se houver abastecimentos parciais no intervalo, seus litros entram na conta. O primeiro tanque cheio serve como referência. O resumo semanal soma os litros abastecidos desde segunda-feira.</p></section>`;
}

function render() {
  el('fuel-report')?.remove();
  const requested = location.hash.slice(1);
  const page = Object.hasOwn(pages, requested) ? requested : 'painel';
  el('location').textContent = pages[page];
  const accountButton = el('account-button');
  accountButton.dataset.action = account ? 'account' : 'login';
  accountButton.lastElementChild.textContent = account ? 'Minha conta' : 'Entrar';
  accountButton.disabled = !sessionReady;
  document.querySelectorAll('[data-page]').forEach((link) => {
    const active = link.dataset.page === page;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  const views = {
    painel: dashboard,
    veiculos: () => heading('Veículos','Gerencie os veículos cadastrados na sua frota.',button('vehicle','Adicionar veículo','plus','primary')) + vehicleList(true),
    abastecimentos: history,
    motoristas: drivers,
    configuracoes: settings,
  };
  main.innerHTML = views[page]() + (page !== 'painel' ? demoNotice() : '');
}

function options(items, selected) {
  return items.map(({id,name}) => '<option value="' + clean(id) + '"' + (id === selected ? ' selected' : '') + '>' + clean(name) + '</option>').join('');
}

function field(label, name, value, attributes = 'required', type = 'text') {
  return `<label>${label}<input name="${name}" type="${type}" value="${clean(value)}" ${attributes}></label>`;
}

function choose(label, name, items, selected, placeholder = '') {
  return `<label>${label}<select name="${name}">${placeholder}${options(items,selected)}</select></label>`;
}

function openForm(title, fields, handler, submitLabel = 'Salvar') {
  el('dialog-title').textContent = title;
  el('fields').innerHTML = fields;
  el('form-error').textContent = '';
  submitForm = handler;
  el('form-submit').textContent = submitLabel;
  if (!dialog.open) dialog.showModal();
}

function replace(collection, item) {
  const items = data[collection].filter(({id}) => id !== item.id);
  return save({ ...data, [collection]: [...items, item] });
}

function saveVehicle(id) {
  const vehicle = data.vehicles.find((item) => item.id === id);
  openForm(vehicle ? 'Editar veículo' : 'Adicionar veículo',
    field('Nome ou modelo','name',vehicle?.name,'required maxlength="80"') +
    field('Placa','plate',vehicle?.plate,'maxlength="12" placeholder="ABC1D23"') +
    choose('Categoria','category',data.categories.map((name) => ({id:name,name})),vehicle?.category) +
    field('Odômetro inicial (km)','km',vehicle?.km,'required min="0" max="99999999" step="1"','number') +
    choose('Motorista padrão','driver',data.drivers,vehicle?.driver,'<option value="">Sem motorista padrão</option>'),
    (values) => {
      const name = values.get('name').trim();
      const plate = values.get('plate').trim().toUpperCase().replace(/[\s-]/g,'');
      const km = Number(values.get('km'));
      if (!name) throw Error('Informe o nome do veículo.');
      if (plate && data.vehicles.some((item) => item.id !== id && item.plate === plate)) throw Error('Já existe um veículo com esta placa.');
      if (vehicle && vehicleLogs(id)[0]?.km < km) throw Error('O odômetro inicial deve ser igual ou menor que o primeiro registro.');
      return replace('vehicles',{id:vehicle?.id ?? crypto.randomUUID(),name,plate,km,category:values.get('category'),driver:values.get('driver')});
    });
}

function saveDriver(id) {
  const driver = data.drivers.find((item) => item.id === id);
  openForm(driver ? 'Editar motorista' : 'Adicionar motorista',
    field('Nome','name',driver?.name,'required maxlength="80"') +
    field('Telefone','phone',driver?.phone,'maxlength="30"','tel'),
    (values) => {
      const name = values.get('name').trim();
      if (!name) throw Error('Informe o nome do motorista.');
      return replace('drivers',{id:driver?.id ?? crypto.randomUUID(),name,phone:values.get('phone').trim()});
    });
}

function saveFuel(id) {
  if (!data.vehicles.length) {
    notify('Cadastre um veículo para registrar o abastecimento.');
    saveVehicle();
    return;
  }
  const entry = data.fuel.find((item) => item.id === id);
  const selected = data.vehicles.find((vehicle) => vehicle.id === (entry?.vehicle || vehicleFilter)) ?? data.vehicles[0];
  openForm(entry ? 'Editar abastecimento' : 'Novo abastecimento',
    choose('Veículo','vehicle',data.vehicles,selected.id) +
    '<div class="paired">' +
    field('Data','date',entry?.date ?? dateKey(),'required min="1900-01-01" max="' + dateKey() + '"','date') +
    field('Odômetro (km)','km',entry?.km,'required min="0" max="99999999" step="1"','number') + '</div><div class="paired">' +
    field('Litros','liters',entry?.liters,'required min="0.001" max="100000" step="0.001" inputmode="decimal"','number') +
    field('Valor total (R$)','cost',entry?.cost,'required min="0" max="1000000" step="0.01" inputmode="decimal"','number') + '</div>' +
    choose('Motorista','driver',data.drivers,entry ? entry.driver : selected.driver,'<option value="">Sem motorista</option>') +
    `<label class="check"><input type="checkbox" name="full" ${entry?.full ? 'checked' : ''}> O tanque ficou cheio</label>
      <small>Dois tanques cheios permitem calcular a média de consumo.</small>`,
    (values) => {
      const vehicle = data.vehicles.find((item) => item.id === values.get('vehicle'));
      const date = values.get('date');
      const km = Number(values.get('km'));
      const logs = vehicleLogs(vehicle.id).filter((item) => item.id !== id);
      if (km < vehicle.km || logs.some((item) => (item.date < date && item.km > km) || (item.date > date && item.km < km))) {
        throw Error('Confira o odômetro. A quilometragem deve respeitar a ordem das datas e o odômetro inicial.');
      }
      return replace('fuel',{id:entry?.id ?? crypto.randomUUID(), vehicle:vehicle.id, date, km, liters:Number(values.get('liters')),cost:Number(values.get('cost')),driver:values.get('driver'),full:values.has('full'),created:entry?.created ?? Date.now()});
    });
  form.elements.vehicle.addEventListener('change', () => {
    form.elements.driver.value = data.vehicles.find((vehicle) => vehicle.id === form.elements.vehicle.value).driver;
  });
}

function category() {
  openForm('Nova categoria', field('Nome da categoria','name','','required maxlength="36"'),(values) => {
    const name = values.get('name').trim();
    if (!name) throw Error('Informe o nome da categoria.');
    if (data.categories.some((item) => item.localeCompare(name,'pt-BR',{sensitivity:'base'}) === 0)) throw Error('Já existe uma categoria com esse nome.');
    return save({...data,categories:[...data.categories,name]});
  });
}

function exportBackup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'cred-abastece-' + dateKey() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}

function accountForm(register = false) {
  const title = register ? 'Criar conta' : 'Entrar';
  const fields =
    field('E-mail','email','','required maxlength="254" autocomplete="email"','email') +
    field('Senha','password','','required minlength="12" maxlength="128" autocomplete="' +
      (register ? 'new-password' : 'current-password') + '"','password') +
    '<small>Use uma senha de pelo menos 12 caracteres.</small>' +
    '<div class="actions">' + button(register ? 'login' : 'register', register ? 'Já tenho conta' : 'Criar conta',null,'ghost') + '</div>';
  openForm(title, fields, async (values) => {
    const session = await api(register ? 'register' : 'login', 'POST', {
      email: values.get('email'),
      password: values.get('password'),
    });
    setAccount(session);
    location.hash = 'painel';
    return register ? 'Conta criada.' : 'Você entrou na sua conta.';
  }, title);
}

const actions = {
  login: () => accountForm(),
  register: () => accountForm(true),
  account: () => { location.hash = 'configuracoes'; },
  logout: async () => {
    await api('logout','POST');
    setAccount(null);
    location.hash = 'painel';
    render();
    notify('Você saiu da sua conta.');
  },
  vehicle: () => saveVehicle(),
  'edit-vehicle': saveVehicle,
  driver: () => saveDriver(),
  'edit-driver': saveDriver,
  fuel: () => saveFuel(),
  'edit-fuel': saveFuel,
  'delete-fuel': async (id) => {
    if (!confirm('Excluir este abastecimento? A média do veículo será recalculada.')) return;
    await save({...data,fuel:data.fuel.filter((entry) => entry.id !== id)});
    render();
    notify('Abastecimento excluído.');
  },
  history: (id) => {
    vehicleFilter = id;
    location.hash = 'abastecimentos';
    render();
  },
  category,
  export: exportBackup,
  'export-pdf': exportHistoryPdf,
  import: () => el('import').click(),
  'import-local': async () => {
    if (!confirm('Copiar os dados deste navegador e substituir os registros atuais da conta?')) return;
    await save(localFleet);
    vehicleFilter = '';
    render();
    notify('Dados locais importados.');
  },
  close: () => dialog.close(),
};

const accountActions = new Set([
  'vehicle','edit-vehicle','driver','edit-driver','fuel','edit-fuel','delete-fuel','category','export','import','import-local',
]);
let actionBusy = false;

document.addEventListener('click',async (event) => {
  const target = event.target.closest('[data-action]');
  if (target && !formBusy && !saving && !actionBusy) {
    const action = target.dataset.action;
    if (!sessionReady && action !== 'history') return;
    actionBusy = true;
    try {
      if (!account && accountActions.has(action)) accountForm(true);
      else await actions[action](target.dataset.id);
    } catch (error) {
      notify(error.message);
    } finally {
      actionBusy = false;
    }
  }
  if (event.target.closest('[data-page="abastecimentos"]')) {
    vehicleFilter = '';
    render();
  }
});

dialog.addEventListener('cancel', (event) => {
  if (formBusy) event.preventDefault();
});

form.addEventListener('submit',async (event) => {
  event.preventDefault();
  if (formBusy) return;
  formBusy = true;
  el('form-submit').disabled = true;
  el('form-error').textContent = '';
  try {
    const message = await submitForm(new FormData(form));
    dialog.close();
    render();
    notify(message || 'Registro salvo.');
  } catch (error) {
    el('form-error').textContent = error.message;
  } finally {
    formBusy = false;
    el('form-submit').disabled = false;
  }
});

main.addEventListener('change',(event) => {
  const { id, value } = event.target;
  if (id === 'vehicle-filter') vehicleFilter = value;
  else if (id === 'period-filter') periodFilter = value;
  else return;
  render();
  el(id).focus();
});

el('import').addEventListener('change',async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const importingAccount = account;
  try {
    const backup = validateBackup(JSON.parse(await file.text()));
    if (account !== importingAccount || !account) throw Error('Entre na mesma conta para restaurar o backup.');
    if (!confirm('Restaurar este backup e substituir os registros atuais?')) return;
    await save(backup);
    vehicleFilter = '';
    render();
    notify('Backup restaurado.');
  } catch (error) {
    notify(error instanceof SyntaxError ? 'O arquivo não contém um backup JSON válido.' : error.message);
  }
});

window.addEventListener('hashchange',() => {
  render();
  window.scrollTo(0,0);
});

render();
api('fleet').then(setAccount).catch((error) => {
  if (error.status !== 401) notify(error.message);
}).finally(() => {
  sessionReady = true;
  render();
});
