export function dateKey(date = new Date()) {
  return [date.getFullYear(),date.getMonth() + 1,date.getDate()].map((part) => String(part).padStart(2,'0')).join('-');
}

export function weekStart(date = new Date()) {
  const monday = new Date(date);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return dateKey(monday);
}

export function ordered(entries) {
  return [...entries].sort((a,b) => a.date.localeCompare(b.date) || a.km - b.km || a.created - b.created);
}

export function average(entries) {
  const logs = ordered(entries);
  const first = logs.findIndex((entry) => entry.full);
  const last = logs.findLastIndex((entry) => entry.full);
  if (first < 0 || first === last) return null;
  const distance = logs[last].km - logs[first].km;
  if (distance <= 0) return null;
  const liters = logs.slice(first + 1,last + 1).reduce((sum,entry) => sum + entry.liters,0);
  return distance / liters;
}

export function emptyData() {
  return { version:1, categories:['Caminhão','Carro'],vehicles:[],drivers:[],fuel:[] };
}

export function demoData() {
  const data = emptyData();
  const prior = new Date();
  prior.setDate(prior.getDate() - 12);
  data.drivers = [
    {id:'d1',name:'Marcos Silva',phone:''},
    {id:'d2',name:'Juliana Costa',phone:''},
    {id:'d3',name:'Rafael Oliveira',phone:''},
  ];
  const fixtures = [
    ['Volvo FH 540','RTA2A19','Caminhão',184320,184991,212.4,1253.16],
    ['Fiat Strada','FRT4B82','Carro',45210,45549,27.8,162.91],
    ['Volkswagen Saveiro','SAV7C35','Carro',61200,61525,30.2,176.97],
  ];
  fixtures.forEach(([name,plate,category,start,end,liters,cost], index) => {
    const vehicle = 'v' + (index + 1);
    const driver = 'd' + (index + 1);
    data.vehicles.push({id:vehicle,name,plate,category,km:start,driver});
    data.fuel.push(
      {id:vehicle+'a',vehicle,driver,date:dateKey(prior),km:start,liters,cost,full:true,created:index},
      {id:vehicle+'b',vehicle,driver,date:dateKey(),km:end,liters,cost,full:true,created:index+3},
    );
  });
  return data;
}

export function validateBackup(data) {
  const string = (value) => typeof value === 'string';
  const named = (item) => item && string(item.id) && Boolean(item.id) && string(item.name) && Boolean(item.name.trim());
  const nonNegative = (value) => Number.isFinite(value) && value >= 0;
  const odometer = (value) => Number.isSafeInteger(value) && value >= 0;
  const chronology = (date) => string(date) && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
  const unique = (items) => new Set(items.map((item) => item.id)).size === items.length;
  const invalid = () => { throw Error('O arquivo não é um backup válido do Cred Abastece.'); };
  if (data?.version !== 1 || !Array.isArray(data.categories) || !Array.isArray(data.drivers) ||
      !Array.isArray(data.vehicles) || !Array.isArray(data.fuel)) invalid();
  const categories = new Set(data.categories);
  if (!categories.has('Caminhão') || !categories.has('Carro') ||
      !data.categories.every((name) => string(name) && Boolean(name.trim()))) invalid();
  if (!data.drivers.every((item) => named(item) && string(item.phone)) || !unique(data.drivers)) invalid();
  const driverIds = new Set(data.drivers.map(({id}) => id));
  const validDriver = (driver) => driver === '' || driverIds.has(driver);
  if (!data.vehicles.every((item) => named(item) && string(item.plate) && categories.has(item.category) &&
      odometer(item.km) && validDriver(item.driver)) || !unique(data.vehicles)) invalid();
  const initialKm = new Map(data.vehicles.map(({id,km}) => [id,km]));
  if (!data.fuel.every((entry) => entry && string(entry.id) && Boolean(entry.id) && chronology(entry.date) &&
      odometer(entry.km) && entry.liters > 0 && Number.isFinite(entry.liters) && nonNegative(entry.cost) &&
      typeof entry.full === 'boolean' && nonNegative(entry.created) &&
      initialKm.has(entry.vehicle) && initialKm.get(entry.vehicle) <= entry.km && validDriver(entry.driver)) ||
      !unique(data.fuel)) invalid();

  const previousKm = new Map(initialKm);
  for (const entry of ordered(data.fuel)) {
    if (entry.km < previousKm.get(entry.vehicle)) throw Error('O backup contém uma sequência inválida de quilometragem.');
    previousKm.set(entry.vehicle,entry.km);
  }
  return data;
}
