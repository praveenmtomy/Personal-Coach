// Gear page: links to other shops. Nothing is sold, paid for or tracked inside the app.
// Prices are left out on purpose: they change on the shop's site. An item with no url is not shown.
// note = a line people should see before they tap, such as shipping. The line about earning from sales covers every shop; keep it while any of them pays.
const pic = (d) => `<svg viewBox="0 0 64 64" aria-hidden="true">${d}</svg>`;
const PICS = {
  bands: pic('<path class="g1" d="M14 20c0-9 36-9 36 0v24c0 9-36 9-36 0Z"/><path class="g2" d="M23 24c0-5 18-5 18 0v16c0 5-18 5-18 0Z"/>'),
  kettlebell: pic('<path class="g3" d="M22 28c-4-20 24-20 20 0"/><circle class="g1f" cx="32" cy="39" r="17"/><path class="gw" d="M18 40c5-4 9 3 14 0s9-3 14 0a14 14 0 0 1-28 0Z"/>'),
  balls: pic('<circle class="g1f" cx="22" cy="24" r="12"/><circle class="g2f" cx="43" cy="28" r="10"/><circle class="g3f" cx="29" cy="46" r="9"/><path class="gs" d="M16 14c6 6 6 14 0 20M38 20c4 5 4 11 0 16M25 39c3 4 3 10 0 14"/>'),
  weights: pic('<path class="g3" d="M20 8v48M44 8v48"/><rect class="g1f" x="13" y="22" width="14" height="20" rx="5"/><rect class="g1f" x="37" y="22" width="14" height="20" rx="5"/><path class="gs" d="M17 32h6M41 32h6"/>'),
  strip: pic('<path class="g3" d="M35 10c-1 14-13 24-13 32 0 6 5 8 9 7 3 4 8 4 11 1"/><path class="g1f" d="M17 30c9-7 21-7 31 0l-2 8c-9-6-18-6-27 0Z"/>'),
};
const PP = 'https://www.powerandpace.com.au/store-1/p/';
export const SHOPS = [
  { name: 'Power + Pace', site: 'powerandpace.com.au', note: '', items: [
    { name: 'Exercise bands', text: 'For band workouts at home or away.', pic: 'bands', url: PP + 'exercise-bands' },
    { name: 'Water kettlebell', text: 'A kettlebell you fill with water.', pic: 'kettlebell', url: PP + 'water-kettlebell' },
    { name: 'Weighted cricket balls', text: 'Set of 4: 110, 180, 220 and 260 g.', pic: 'balls', url: PP + 'weighted-cricket-ball' },
  ] },
  { name: 'Kilogear', site: 'kilogear.com', note: 'Ships worldwide. Customs fees may be extra.', items: [
    { name: 'Wearable micro weights', text: 'Pairs of 0.25 or 0.5 lb (0.11 or 0.23 kg). They slide into Kilogear clothing and arm bands, sold separately.', pic: 'weights', url: 'https://kilogear.com/collections/weights' },
  ] },
  { name: 'Eudia', site: 'eudia.com.au', note: '', items: [
    { name: 'Nose strips', text: 'Stick-on strips worn across the nose. Pack of 30.', pic: 'strip', url: 'https://www.eudia.com.au/products/eudia-nose-strips' },
  ] },
];
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function gearHtml(shops = SHOPS, online = true) {
  const list = shops.map((s) => ({ ...s, items: s.items.filter((x) => /^https:\/\//.test(x.url || '')) })).filter((s) => s.items.length);
  return `<p class="sub">Tap an item to see it on the shop's own website. You buy from the shop, not from FitBurrow.</p>
    <p class="kv">FitBurrow's maker works with these shops and may earn from sales.</p>
    ${online ? '' : '<div class="note">You\'re offline. The shops will open once you have internet.</div>'}
    ${list.map((s) => `<h2>${esc(s.name)}</h2>${s.note ? `<p class="kv">${esc(s.note)}</p>` : ''}
      ${s.items.map((x) => `<a class="gear-i" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer"><span class="gear-p">${PICS[x.pic] || ''}</span><span><b>${esc(x.name)}</b><small>${esc(x.text)}</small><em>Opens ${esc(s.site)} ↗</em></span></a>`).join('')}`).join('')}`;
}
