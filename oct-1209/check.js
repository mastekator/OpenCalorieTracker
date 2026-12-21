window.__oct1209 = async () => {
  const H = Capacitor.Plugins.Health, out = [];
  const now = Date.now(), date = new Date(now - 60000).toISOString();
  const range = { from: new Date(now - 3600000).toISOString(), to: new Date(now + 3600000).toISOString() };
  const list = async (step) => out.push([step, await H.listMeals(range)]);
  const base = { date, kcal: 500, proteinG: 30, fatG: 20, carbsG: 50 };
  const all = { fiberG: 0, sodiumMg: 400, potassiumMg: 600, calciumMg: 200, ironMg: 3.5, magnesiumMg: 80, vitCMg: 45, vitDMcg: 2.5 };
  try {
    await H.writeMeal({ ...base, id: 'oct:t1209a', version: 1 }); await list('1 no micros');
    await H.writeMeal({ ...base, id: 'oct:t1209b', version: 1, micros: all }); await list('2 with micros');
    const { sodiumMg, ironMg, ...noNa } = all;
    await H.writeMeal({ ...base, id: 'oct:t1209b', version: 2, kcal: 600, micros: noNa }); await list('3 v2 without sodium and iron');
    await H.deleteMeal({ id: 'oct:t1209b' }); await H.deleteMeal({ id: 'oct:t1209a' }); await list('4 deleted');
  } catch (e) { out.push(['error', String(e)]); }
  console.log('OCTT ' + JSON.stringify(out));
  return out;
};
