function moreQuestions(headers, rows, all, valid) {
  const sales = rows.map(row => {
    const get = key => row[headers.indexOf(key)];
    const listed = get('list_date'), contract = get('contract_date');
    return {
      city: get('city') + ', ' + get('state'), campus: get('university'),
      year: get('sale_date').slice(0, 4), month: Number(get('sale_date').slice(5, 7)),
      price: Number(get('sale_price')), tax: Number(get('tax_annual_amount')),
      lat: Number(get('latitude')), lon: Number(get('longitude')),
      basement: get('has_basement') || 'unknown',
      beds: Number(get('beds')), miles: Number(get('miles_to_campus')),
      days: listed && contract ? (Date.parse(contract) - Date.parse(listed)) / 86400000 : null
    };
  });
  const scoped = sales.filter(s => s.price >= minimum && s.price <= maximum);
  const unique = key => [...new Set(sales.map(s => s[key]).filter(Boolean))].sort();
  const cities = unique('city'), campuses = unique('campus');
  const list = names => new Intl.ListFormat('en-US').format(names);
  const pct = value => (100 * value).toFixed(3) + '%';
  const answer = (q, text) => { byId('answer' + q).textContent = text; };

  function element(tag, parent, text = '', style = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = style;
    parent.append(node);
    return node;
  }

  const axes = {
    3: ['City · Mean rank before and after', 'Rank change (places)'],
    4: ['Campus · Annual medians', 'Change (%)'],
    5: ['Campus area', 'Median days'],
    6: ['Campus area', 'Tax share (%)'],
    7: ['City · Sales used', 'Median price ($)'],
    8: ['City · Sales used', 'Median days'],
    9: ['Month of sale', 'Sales (count)'],
    10: ['Distance to campus (mi)', 'Sales (count)']
  };
  function plot(q, title) {
    const figure = byId('plot' + q);
    figure.replaceChildren();
    element('figcaption', figure, title);
    const labels = element('div', figure, '', 'axes');
    for (const label of axes[q]) element('span', labels, label);
    return figure;
  }

  // Signed values share a zero baseline. Missing observations have no mark.
  function draw(q, title, data, format, dots = false) {
    const figure = plot(q, title);
    const values = data.map(d => d.value);
    const lowest = Math.min(...values.filter(v => v !== null));
    const highest = Math.max(...values.filter(v => v !== null));
    const min = Math.min(0, ...values), max = Math.max(0, ...values);
    const position = v => 100 * (v - min) / (max - min || 1);
    for (const d of data) {
      const row = element('div', figure, '', 'item');
      const label = element('div', row, d.name);
      if (d.detail) element('small', label, d.detail);
      const track = element('div', row, '', 'track');
      element('strong', row, d.value === null ? 'No data' : format(d.value));
      if (d.value === null) continue;
      const highlight = (q === 3 && d.value !== 0) ||
        (q === 4 && (d.value === highest || d.value < 0)) ||
        ([5,6].includes(q) && (d.value === highest || d.value === lowest)) ||
        ([7,8].includes(q) && d.value === lowest);
      row.classList.toggle('highlight', highlight);
      if (min < 0) element('span', track, '', 'baseline').style.left = position(0) + '%';
      const mark = element('span', track, '', dots ? 'dot' : d.value < 0 ? 'bar mean' : 'bar');
      if (dots) mark.style.left = position(d.value) + '%';
      else {
        mark.style.marginLeft = position(Math.min(0, d.value)) + '%';
        mark.style.width = Math.abs(position(d.value) - position(0)) + '%';
      }
    }
  }

  function extreme(data, operation, format) {
    const value = operation(...data.filter(d => d.value !== null).map(d => d.value));
    return list(data.filter(d => d.value === value).map(d => d.name)) + ' (' + format(value) + ')';
  }

  const rank = (data, mean) => 1 + data.filter(d => d.mean > mean).length;
  const move = n => n ? (n > 0 ? 'Up ' : 'Down ') + Math.abs(n) : 'Unchanged';
  const ranks = all.map(d => {
    const filtered = valid.find(v => v.name === d.name);
    const before = rank(all, d.mean), after = rank(valid, filtered.mean);
    return { name: d.name, before, value: before - after,
      detail: `#${before} (${money(d.mean)}) → #${after} (${money(filtered.mean)})` };
  }).sort((a, b) => a.before - b.before);
  answer(3, ranks.filter(d => d.value).map(d => d.name + ' moved ' + move(d.value).toLowerCase() + (Math.abs(d.value) === 1 ? ' position' : ' positions')).join('. ') + '. All other ranks stayed the same.');
  draw(3, 'Mean price rank · All sales → valid prices · 1 is highest', ranks, move);

  const campusData = campuses.map(name => {
    const group = scoped.filter(s => s.campus === name);
    const annual = year => median(group.filter(s => s.year === year).map(s => s.price));
    const start = annual('2024'), end = annual('2025');
    const taxed = group.filter(s => s.tax > 0 && s.tax * 10 < s.price);
    const sum = key => taxed.reduce((total, s) => total + s[key], 0);
    return { name, change: (end - start) / start, detail: money(start) + ' → ' + money(end),
      days: median(group.filter(s => s.days !== null).map(s => s.days)), tax: sum('tax') / sum('price') };
  });
  const series = key => campusData.map(d => ({name: d.name, value: d[key], detail: key === 'change' ? d.detail : ''}))
    .sort((a, b) => b.value - a.value);
  const changes = series('change'), days = series('days'), taxes = series('tax');
  const declines = changes.filter(d => d.value < 0).map(d => d.name + ' (' + pct(d.value) + ')');
  answer(4, 'Largest increase — ' + extreme(changes, Math.max, pct) + '. Decreases — ' + (list(declines) || 'none') + '.');
  draw(4, 'Median sale price · 2024 → 2025 · Percentage change', changes, pct);
  const duration = n => n + (n === 1 ? ' day' : ' days');
  answer(5, 'Slowest — ' + extreme(days, Math.max, duration) + '. Fastest — ' + extreme(days, Math.min, duration) + '.');
  draw(5, 'Median time from listing to contract', days, duration, true);
  answer(6, 'Highest burden — ' + extreme(taxes, Math.max, pct) + '. Lowest — ' + extreme(taxes, Math.min, pct) + '.');
  draw(6, 'Total annual tax divided by total sale price', taxes, pct);

  function cityResults(q, matches, key, format) {
    const data = cities.map(name => {
      const group = matches.filter(s => s.city === name);
      return {name, value: group.length ? median(group.map(s => s[key])) : null,
        detail: group.length.toLocaleString('en-US') + (group.length === 1 ? ' sale' : ' sales')};
    }).sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity));
    const metric = q === 7 ? 'median sale price' : 'median time to contract';
    answer(q, matches.length ? (q === 7 ? 'Lowest ' : 'Shortest ') + metric + ' — ' + extreme(data, Math.min, format) + '.' : 'No matching sales. Try a different bedroom count or price range.');
    draw(q, q === 7 ? 'Median sale price by city' : 'Median time to contract by city', data, format);
  }

  for (const [id, options] of [['campus', campuses], ['city', cities], ['year', unique('year')]]) {
    for (const option of options) element('option', byId(id), option);
  }
  byId('year').value = '2025';
  setupExplore(sales, scoped, cities, unique('year'));
  function bind(q, update) {
    const controls = byId('q' + q).nextElementSibling;
    function render() {
      byId('plot' + q).replaceChildren();
      if (controls.querySelector(':invalid')) return answer(q, 'Enter a valid number in each field.');
      update();
    }
    controls.addEventListener('input', render);
    render();
  }
  const number = id => byId(id).valueAsNumber;
  bind(7, () => {
    const beds = number('beds');
    cityResults(7, scoped.filter(s => s.beds === beds), 'price', money);
  });
  bind(8, () => {
    const low = number('low'), high = number('high');
    if (low > high) return answer(8, 'Minimum price must be at or below maximum price.');
    cityResults(8, scoped.filter(s => s.days !== null && low <= s.price && s.price <= high), 'days', duration);
  });

  bind(9, () => {
    const city = byId('city').value, year = byId('year').value;
    const months = Array.from({length: 12}, (_, i) => ({
      name: new Date(2000, i, 1).toLocaleString('en-US', {month: 'long'}), value: 0
    }));
    for (const s of sales) {
      if (s.city === city && s.year === year) months[s.month - 1].value++;
    }
    const peak = Math.max(...months.map(m => m.value));
    answer(9, city + ' in ' + year + ' — ' + (peak ? 'most sales in ' +
      extreme(months, Math.max, n => n + (n === 1 ? ' sale' : ' sales')) : 'no dated sales') + '.');
    const area = element('div', plot(9, city + ' · Monthly sales in ' + year), '', 'months');
    const height = m => 150 * (1 - m.value / (peak || 1));
    const points = months.map((m, i) => (i + 0.5) + ',' + height(m)).join(' ');
    area.innerHTML = `<svg viewBox="0 0 12 150" preserveAspectRatio="none" aria-hidden="true">
      <polyline points="${points}" fill="none" stroke="currentColor" stroke-width="3" vector-effect="non-scaling-stroke"/>
    </svg>`;
    for (const month of months) {
      const column = element('div', area, month.name.slice(0, 3));
      column.style.setProperty("--point", height(month) + "px");
      if (peak && month.value === peak) column.classList.add('peak');
      element('b', column, month.value).style.top = height(month) + 'px';
    }
  });

  bind(10, () => {
    const campus = byId('campus').value, budget = number('budget'), beds = number('minimumBeds');
    const distances = scoped.filter(s => s.campus === campus && s.price <= budget && s.beds >= beds)
      .map(s => s.miles);
    if (!distances.length) return answer(10, '0 matching sales. Try raising the budget or lowering the bedroom minimum.');
    const distance = (Math.round(median(distances) * 100) / 100).toFixed(2);
    const count = distances.length.toLocaleString('en-US') + (distances.length === 1 ? ' sale' : ' sales');
    answer(10, `${campus} — ${count} matched. The median distance was ${distance} miles.`);
    const bins = Array.from({length: Math.floor(Math.max(...distances)) + 1}, (_, i) => ({
      name: i + ' to under ' + (i + 1) + ' miles', value: 0
    }));
    for (const miles of distances) bins[Math.floor(miles)].value++;
    draw(10, `${count} by distance · Median ${distance} miles`, bins, n => n.toLocaleString('en-US') + (n === 1 ? ' sale' : ' sales'));
  });
}
