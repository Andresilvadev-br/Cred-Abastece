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
  const valid = data?.version === 1 &&
    Array.isArray(data.categories) && ['Caminhão','Carro'].every((name) => data.categories.includes(name)) &&
    data.categories.every((name) => string(name) && Boolean(name.trim())) &&
    Array.isArray(data.drivers) && data.drivers.every((item) => named(item) && string(item.phone)) && unique(data.drivers) &&
    Array.isArray(data.vehicles) && data.vehicles.every((item) => named(item) && string(item.plate) && data.categories.includes(item.category) &&
      odometer(item.km) && (item.driver === '' || data.drivers.some((driver) => driver.id === item.driver))) && unique(data.vehicles) &&
    Array.isArray(data.fuel) && data.fuel.every((entry) => entry && string(entry.id) && Boolean(entry.id) && chronology(entry.date) &&
      odometer(entry.km) && entry.liters > 0 && Number.isFinite(entry.liters) && nonNegative(entry.cost) &&
      typeof entry.full === 'boolean' && nonNegative(entry.created) &&
      data.vehicles.some((item) => item.id === entry.vehicle && item.km <= entry.km) &&
      (entry.driver === '' || data.drivers.some((driver) => driver.id === entry.driver))) && unique(data.fuel);
  if (!valid) throw Error('O arquivo não é um backup válido do Cred Abastece.');
  for (const vehicle of data.vehicles) {
    const logs = ordered(data.fuel.filter((entry) => entry.vehicle === vehicle.id));
    if (logs.some((entry,index) => index > 0 && entry.km < logs[index - 1].km)) {
      throw Error('O backup contém uma sequência inválida de quilometragem.');
    }
  }
  return data;
}
