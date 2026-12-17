process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123';
const jwt = require('jsonwebtoken'), mongoose = require('mongoose'), http = require('node:http');
const app = require('../server');
let stored = null;
mongoose.models.Setting.findOne = (q) => ({ lean: async () => (q.key === 'offers' && stored ? { value: stored } : null) });
mongoose.models.Setting.findOneAndUpdate = async (q, u) => { if (q.key === 'offers') stored = u.value; return {}; };
mongoose.models.Admin.findById = async () => ({ _id: 'a1', passwordChangedAt: null });
const token = jwt.sign({ sub: 'a1' }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
const call = (port, method, path, body, auth) => new Promise(res => {
  const data = body ? JSON.stringify(body) : '';
  const r = http.request({ host: '127.0.0.1', port, path, method, headers: Object.assign({ 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }, auth ? { authorization: 'Bearer ' + token } : {}) }, resp => { let t = ''; resp.on('data', c => t += c); resp.on('end', () => res({ code: resp.statusCode, json: JSON.parse(t) })); });
  r.write(data); r.end();
});
const day = n => new Date(Date.now() + 3 * 3600 * 1000 + n * 86400000).toISOString().slice(0, 10);
const server = app.listen(0, async () => {
  const p = server.address().port, out = [];
  const d0 = await call(p, 'GET', '/api/offers');
  out.push(['starts with the November offers (or off after 30 Nov)', d0.code === 200 && (d0.json.active ? d0.json.title === 'November Offers' && d0.json.items.length === 2 : Date.now() > Date.parse('2026-12-01'))]);
  const a0 = await call(p, 'GET', '/api/admin/offers', null, true);
  out.push(['admin sees the defaults first', a0.code === 200 && a0.json.saved === false && a0.json.items[0].price === 3000]);
  const put = await call(p, 'PUT', '/api/admin/offers', { enabled: true, title: 'December Specials', subtitle: 'Festive shoots', validUntil: day(5), items: [{ name: 'Family portrait', price: '4500', note: 'Up to 5 people' }, { name: 'Ask us', price: '' }, { name: '' }] }, true);
  out.push(['saves and cleans the list', put.code === 200 && put.json.offers.items.length === 2 && put.json.offers.items[0].price === 4500 && put.json.offers.items[1].price === null]);
  const pub = await call(p, 'GET', '/api/offers');
  out.push(['website reads the saved offer', pub.json.active === true && pub.json.title === 'December Specials' && pub.json.items[0].name === 'Family portrait']);
  await call(p, 'PUT', '/api/admin/offers', { enabled: true, title: 'Old', validUntil: day(-1), items: [{ name: 'x', price: 1 }] }, true);
  out.push(['hides itself after the last day', (await call(p, 'GET', '/api/offers')).json.active === false]);
  await call(p, 'PUT', '/api/admin/offers', { enabled: false, title: 'Off', validUntil: day(9), items: [{ name: 'x', price: 1 }] }, true);
  out.push(['switch off hides it', (await call(p, 'GET', '/api/offers')).json.active === false]);
  const bad1 = await call(p, 'PUT', '/api/admin/offers', { enabled: true, title: '', items: [] }, true);
  out.push(['rejects an empty offer that is switched on', bad1.code === 400]);
  out.push(['saving needs login', (await call(p, 'PUT', '/api/admin/offers', { enabled: false }, false)).code === 401]);
  const pr = {}; ['wedding-photography','wedding-films','landscape','portrait','brand','travel','drone','workshops','classic','signature','royal'].forEach((k, i) => pr[k] = 1000 + i);
  Object.assign(pr, { 'graphic-design': 1500, 'grad-1': 2000, 'grad-2': 3000, 'grad-3': 3500, 'grad-4': 5000 });
  mongoose.models.Setting.findOneAndUpdate = async (q, u) => { if (q.key === 'prices') stored = u.value; return {}; };
  const pp = await call(p, 'PUT', '/api/admin/prices', pr, true);
  out.push(['stores graphic design and graduation package prices', pp.code === 200 && pp.json.prices['graphic-design'] === 1500 && pp.json.prices['grad-4'] === 5000]);
  out.forEach(r => console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0]));
  
  server.close(); process.exit(out.every(r => r[1]) ? 0 : 1);
});

