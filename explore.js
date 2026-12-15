function setupExplore(sales, scoped, cities, years) {
  const addOptions = (id, values) => {
    for (const value of values) byId(id).add(new Option(value, value));
  };
  for (const id of ['place', 'firstCity', 'secondCity']) addOptions(id, cities);
  byId('secondCity').value = cities[1];
  addOptions('sold', years);
  addOptions('rooms', [...new Set(scoped.map(s => s.beds))].sort((a,b) => a - b));
  byId('fromPrice').value = minimum;
  byId('toPrice').value = maximum;
  const limits = [0, Math.max(...sales.map(s => s.miles))];
  for (const [i, id] of ['near', 'far'].entries()) {
    const slider = byId(id + 'Slider');
    slider.min = byId(id).min = limits[0];
    slider.max = byId(id).max = limits[1];
    slider.step = 'any';
    slider.value = byId(id).value = limits[i];
    slider.oninput = () => {
      byId(id).value = Number(slider.value).toFixed(2);
      slider.value = byId(id).value;
      update(false);
    };
    slider.onchange = () => save();
  }
  const scope = `Prices from ${money(minimum)} to ${money(maximum)} are eligible. All range endpoints are included.`;
  byId('priceRule').textContent = scope + ' Q2 and Q9 use all prices. Q3 and Insights compare both scopes. Q9 requires a sale date. Explore counts all matching sales for prices and counts, even if days on market are missing.';

  const filters = ['place','sold','rooms','basement','fromPrice','toPrice','near','far'];
  const ids = [...filters, 'firstCity','secondCity','beds','low','high','city','year','campus','budget','minimumBeds'];
  const defaults = new Map(ids.map(id => [id, byId(id).value]));
  const address = new URL(location.href);
  for (const id of ids) {
    const field = byId(id);
    if (address.searchParams.has(id)) {
      field.value = address.searchParams.get(id);
      if (field.selectedIndex === -1 || !field.value) field.value = defaults.get(id);
    }
    field.addEventListener('input', update);
  }
  const headings = [...document.querySelectorAll('#explore th')];
  let sort = Number(address.searchParams.get('order')) || 0;
  if (!Number.isInteger(sort) || sort < 0 || sort >= headings.length) sort = 0;
  let direction = address.searchParams.get('desc') === '1' ? -1 : 1;
  headings.forEach((th, i) => {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = '<path d="M4 6l4-4 4 4"/><path d="M4 10l4 4 4-4"/>';
    th.firstChild.append(icon);
    th.firstChild.onclick = () => {
      direction = sort === i ? -direction : i ? -1 : 1;
      sort = i;
      update();
    };
  });

  function save() {
    const url = new URL(location.href);
    for (const id of ids) {
      const value = byId(id).value;
      if (value === defaults.get(id)) url.searchParams.delete(id);
      else url.searchParams.set(id, value);
    }
    if (sort) url.searchParams.set('order', sort);
    else url.searchParams.delete('order');
    if (direction < 0) url.searchParams.set('desc', '1');
    else url.searchParams.delete('desc');
    if (url.href !== location.href) history.replaceState(null, '', url);
  }

  // Label coordinates in the SVG viewBox keep nearby city buttons apart on phones.
  // The endpoints of the leader lines come from the sales, using the map projection.
  const labels = {
    'Ann Arbor': [675,68], 'Athens': [555,432], 'Carrboro': [849,278],
    'Champaign': [486,247], 'Chapel Hill': [853,377], 'Charlottesville': [863,179],
    'Davis': [100,244], 'Gainesville': [752,494], 'Iowa City': [384,164],
    'Lafayette': [678,177], 'Madison': [574,64], 'Middleton': [473,64],
    'Newberry': [650,495], 'Pittsboro': [754,374], 'Savoy': [493,348],
    'State College': [777,83], 'Urbana': [585,318], 'West Lafayette': [683,277]
  };
  const svg = document.querySelector('#map svg');
  const markers = [];
  cities.forEach((city, i) => {
    const group = sales.filter(s => s.city === city);
    const x = (median(group.map(s => s.lon)) + 125) * 16;
    const y = (50 - median(group.map(s => s.lat))) * 21;
    const [left, top] = labels[city.split(',')[0]] || [x, y];
    const line = document.createElementNS(svg.namespaceURI, 'line');
    const dot = document.createElementNS(svg.namespaceURI, 'circle');
    for (const [key, value] of Object.entries({x1:x, y1:y, x2:left, y2:top})) line.setAttribute(key, value);
    dot.setAttribute('cx', x);
    dot.setAttribute('cy', y);
    dot.setAttribute('r', 6);
    svg.append(line, dot);
    const pin = document.createElement('button');
    pin.textContent = i + 1;
    pin.style.left = left / 960 * 100 + '%';
    pin.style.top = top / 546 * 100 + '%';
    for (const event of ['pointerenter', 'focus']) {
      pin.addEventListener(event, () => { byId('mapLabel').textContent = city; });
    }
    for (const event of ['pointerleave', 'blur']) {
      pin.addEventListener(event, () => { byId('mapLabel').textContent = byId('place').value || 'All cities'; });
    }
    pin.setAttribute('aria-label', city);
    const key = document.createElement('button');
    key.textContent = (i + 1) + ' · ' + city;
    pin.onclick = key.onclick = () => {
      byId('place').value = byId('place').value === city ? '' : city;
      update();
    };
    byId('map').append(pin);
    byId('key').append(key);
    markers.push({city, pin, key, line});
  });

  function summarize(group) {
    const days = group.filter(s => s.days !== null).map(s => s.days);
    return [group.length, group.length ? median(group.map(s => s.price)) : null,
      days.length ? median(days) : null];
  }
  const price = n => n === null ? '—' : money(n);
  const count = n => n.toLocaleString('en-US');

  function update(writeAddress = true) {
    if (writeAddress) save();
    const [city, year, beds, basement] = filters.map(id => byId(id).value);
    const [low, high, near, far] = filters.slice(4).map(id => byId(id).valueAsNumber);
    for (const id of ['near','far']) byId(id + 'Slider').value = byId(id).value;
    const invalid = ![low,high,near,far].every(Number.isFinite) || low > high ||
      near > far || near < limits[0] || far > limits[1];
    byId('scope').textContent = invalid
      ? `Enter both limits in order. Distance must be between 0 and ${limits[1]} miles.` : scope;
    byId('mapLabel').textContent = city || 'All cities';
    for (const marker of markers) {
      const active = marker.city === city;
      marker.pin.setAttribute('aria-pressed', active);
      marker.key.setAttribute('aria-pressed', active);
      marker.line.classList.toggle('selected', active);
    }
    const groups = new Map(cities.map(name => [name, []]));
    const matches = [];
    if (!invalid) for (const s of scoped) {
      if ((year && s.year !== year) || (beds && s.beds !== Number(beds)) ||
          (basement && s.basement !== basement) || s.price < low || s.price > high ||
          s.miles < near || s.miles > far) continue;
      groups.get(s.city).push(s);
      if (!city || city === s.city) matches.push(s);
    }
    const [total, typical, days] = summarize(matches);
    byId('salesCount').textContent = count(total);
    byId('saleMedian').textContent = price(typical);
    byId('dayMedian').textContent = days ?? '—';
    for (const side of ['first','second']) {
      const name = byId(side + 'City').value;
      const [n, amount] = summarize(groups.get(name));
      byId(side + 'Stats').textContent = `${name} · ${price(amount)} median · ${count(n)} ${n === 1 ? 'sale' : 'sales'}`;
    }
    const data = (city ? [city] : cities).filter(name => groups.get(name).length)
      .map(name => [name, ...summarize(groups.get(name))]);
    headings.forEach((th,i) => th.setAttribute('aria-sort', i !== sort ? 'none' :
      direction > 0 ? 'ascending' : 'descending'));
    data.sort((a,b) => {
      if (a[sort] === null || b[sort] === null) return (a[sort] === null) - (b[sort] === null);
      return direction * (sort ? a[sort] - b[sort] : a[0].localeCompare(b[0]));
    });
    const body = byId('matches');
    body.replaceChildren();
    if (!data.length) {
      const cell = body.insertRow().insertCell();
      cell.colSpan = headings.length;
      cell.textContent = invalid ? 'Check the ranges above.' : 'No matching sales. Try widening your filters.';
    }
    const largest = Math.max(0, ...data.map(d => d[2]));
    for (const [name, n, amount, time] of data) {
      const row = body.insertRow();
      row.insertCell().textContent = name;
      row.insertCell().textContent = count(n);
      const cell = row.insertCell();
      cell.textContent = money(amount);
      const bar = document.createElement('div');
      bar.className = 'bar';
      bar.style.width = amount / largest * 100 + '%';
      cell.append(bar);
      row.insertCell().textContent = time ?? '—';
    }
  }

  byId('clear').onclick = () => {
    for (const id of filters) byId(id).value = defaults.get(id);
    update();
  };
  update();
}
