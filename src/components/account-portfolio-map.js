const svgNamespace = 'http://www.w3.org/2000/svg';
const palette = (name, colors) => colors.map((color, index) => `var(--ap-map-${name}-${index + 1}, ${color})`);
const portfolioColors = palette('portfolio', ['#bbdce1', '#7bbcc5', '#378d9c', '#135b72']);
const indicatorColors = palette('risk', ['#f8e5ad', '#eac272', '#cd8b3c', '#915019']);
const waterColor = 'var(--ap-map-water, #f4f8fa)';
const emptyColor = 'var(--ap-map-empty, #dfe6eb)';
const borderColor = 'var(--ap-map-border, #96a9b5)';
const gridColor = 'var(--ap-map-grid, #cad8e1)';
const selectedColor = 'var(--ap-map-selected, #142c40)';
const focusColor = 'var(--ap-map-focus, #79134e)';
const number = new Intl.NumberFormat('en-US', {maximumFractionDigits: 3});
const countryCode = value => typeof value === 'string' && /^[A-Z]{3}$/.test(value);
const radians = Math.PI / 180;
const coordinate = ([[x, y], ...rest]) => `M${x.toFixed(1)},${y.toFixed(1)}${rest.map(([x, y]) => ` ${x.toFixed(1)},${y.toFixed(1)}`).join('')}`;
const parsed = new WeakMap();
const hexCache = new WeakMap();
const vectorCache = new WeakMap();
const globeBox = [0, 0, 700, 420];
const globeCenter = [350, 210];
const globeRadius = 194;
const initialCamera = [14, 13];
const maxZoom = 16;
const directions = {ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowRight: [1, 0]};
const geoPoint = (world, id) => world.labelPoints[id] || world.referencePoints[id];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function naturalLatitude(latitude) {
  const squared = latitude ** 2, fourth = squared ** 2;
  return latitude * (1.007226 + squared * (0.015085 + fourth * (-0.044475 + 0.028874 * squared - 0.005916 * fourth)));
}

function naturalLongitudeScale(latitude) {
  const squared = latitude ** 2, fourth = squared ** 2;
  return 0.8707 - 0.131979 * squared + fourth * (-0.013791 + fourth * (0.003971 * squared - 0.001529 * fourth));
}

function flatPoint([longitude, latitude]) {
  const angle = latitude * radians;
  return [500 + 177 * longitude * radians * naturalLongitudeScale(angle), 278 - 177 * naturalLatitude(angle)];
}

function ringsFor(world) {
  if (!parsed.has(world)) {
    parsed.set(world, world.shapes.map(([id, name, path]) => [id, name, path.split(/[MZ]/).filter(Boolean)
      .map(ring => ring.trim().split(/\s+/).map(pair => pair.split(',').map(Number)))]));
  }
  return parsed.get(world);
}

function contains(ring, {x, y}) {
  let inside = false;
  let [previousX, previousY] = ring.at(-1);
  for (const [nextX, nextY] of ring) {
    if ((nextY > y) !== (previousY > y) && x < (previousX - nextX) * (y - nextY) / (previousY - nextY) + nextX) inside = !inside;
    [previousX, previousY] = [nextX, nextY];
  }
  return inside;
}

function hexWorld(world) {
  if (hexCache.has(world)) return hexCache.get(world);
  const [left, top, width, height] = world.viewBox;
  const radius = 3.2;
  const step = Math.sqrt(3) * radius;
  const cells = [];
  const countries = new Map();
  for (let row = 0; row * radius * 1.5 + radius < height; row++) {
    for (let x = left + step / 2 + (row % 2) * step / 2; x < left + width - step / 2; x += step) {
      cells.push({x, y: top + radius + row * radius * 1.5, id: null});
    }
  }
  const shapes = ringsFor(world).filter(([id]) => countryCode(id)).map(([id, , rings]) => {
    const points = rings.flat();
    const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
    return {id, rings, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys)};
  });
  for (const {id, rings, left, right, top, bottom} of shapes) {
    const owned = [];
    for (const cell of cells) {
      if (cell.id || cell.x < left || cell.x > right || cell.y < top || cell.y > bottom) continue;
      if (!rings.reduce((inside, ring) => contains(ring, cell) !== inside, false)) continue;
      cell.id = id;
      owned.push(cell);
    }
    countries.set(id, owned);
  }
  const ids = new Set([...Object.keys(world.labelPoints), ...Object.keys(world.referencePoints)]);
  const distance = ([x, y], cell) => Math.hypot(cell.x - x, cell.y - y);
  for (const id of [...ids].sort()) {
    if (countries.get(id)?.length) continue;
    const reference = geoPoint(world, id);
    let nearest, minimum = Infinity;
    for (const cell of cells) {
      if (cell.id && countries.get(cell.id).length === 1) continue;
      const score = distance(reference, cell) + (cell.id ? step : 0);
      if (score < minimum) [nearest, minimum] = [cell, score];
    }
    if (!nearest) continue;
    if (nearest.id) countries.set(nearest.id, countries.get(nearest.id).filter(cell => cell !== nearest));
    nearest.id = id;
    countries.set(id, [nearest]);
  }
  const offsets = Array.from({length: 6}, (_, index) => {
    const angle = (30 + index * 60) * radians;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
  const paths = [];
  const vectors=[];
  const anchors = new Map();
  for (const [id, owned] of countries) {
    if (!owned.length) continue;
    const reference = geoPoint(world, id);
    const anchor = reference ? owned.reduce((nearest, cell) => distance(reference, cell) < distance(reference, nearest) ? cell : nearest) : owned[0];
    anchors.set(id, [anchor.x, anchor.y]);
    const rings=owned.map(({x,y})=>offsets.map(([dx,dy])=>[x+dx,y+dy]));
    paths.push([id,rings.map(ring=>`${coordinate(ring)}Z`).join('')]);
    vectors.push([id,id,rings.map(ring=>ring.map(point=>cartesian(geographic(point))))]);
  }
  const result = {paths, anchors, vectors, cellCount:[...countries.values()].reduce((count,cells)=>count+cells.length,0)};
  hexCache.set(world, result);
  return result;
}

function cartesian([longitude, latitude]) {
  const lon = longitude * radians, lat = latitude * radians;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

// Invert the Natural Earth 1 projection used by the retained flat geometry.
// Inverting latitude by bisection preserves the source path and reference points.
function geographic([x, y]) {
  const projectedLatitude = (278 - y) / 177;
  let low = -Math.PI / 2, high = Math.PI / 2;
  for (let i = 0; i < 23; i++) {
    const latitude = (low + high) / 2;
    const value = naturalLatitude(latitude);
    if (value < projectedLatitude) low = latitude;
    else high = latitude;
  }
  const latitude = (low + high) / 2;
  const longitude = (x - 500) / (177 * naturalLongitudeScale(latitude)) / radians;
  return [Math.max(-180, Math.min(180, longitude)), latitude / radians];
}

function globeVectors(world) {
  if (!vectorCache.has(world)) {
    vectorCache.set(world, ringsFor(world).map(([id, name, rings]) => [id, name,
      rings.map(ring => ring.map(point => cartesian(geographic(point))))]));
  }
  return vectorCache.get(world);
}

function globeProjection([longitude, latitude]) {
  const lon = longitude * radians, lat = latitude * radians;
  const sinLon = Math.sin(lon), cosLon = Math.cos(lon), sinLat = Math.sin(lat), cosLat = Math.cos(lat);
  return ([x, y, z]) => {
    const depth = x * cosLon + y * sinLon;
    return [-x * sinLon + y * cosLon, depth * sinLat - z * cosLat, depth * cosLat + z * sinLat];
  };
}

function limb(a, b) {
  const t = a[2] / (a[2] - b[2]);
  const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
  const radius = Math.hypot(x, y);
  return [x / radius, y / radius, 0];
}

function globePoint([x, y]) {
  return [globeCenter[0] + globeRadius * x, globeCenter[1] + globeRadius * y];
}

function visibleRuns(projected, closed) {
  let points = projected;
  if (closed) {
    const firstHidden = projected.findIndex(([, , depth]) => depth < 0);
    if (firstHidden < 0) return [projected];
    points = [...projected.slice(firstHidden), ...projected.slice(0, firstHidden + 1)];
  }
  const runs = [];
  let run = [];
  for (const [index, point] of points.entries()) {
    const previous = points[index - 1];
    if (point[2] >= 0) {
      if (previous?.[2] < 0) run.push(limb(previous, point));
      run.push(point);
    } else if (run.length) {
      run.push(limb(previous, point));
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return runs;
}

function globeRing(ring, project) {
  const points = ring.map(project);
  if (points.every(([, , depth]) => depth >= 0)) return `${coordinate(points.map(globePoint))}Z`;
  const runs = visibleRuns(points, true);
  if (!runs.length) return '';
  const arcTo = (from, to) => {
    const [x, y] = globePoint(to);
    const sweep = from[0] * to[1] - from[1] * to[0] >= 0 ? 1 : 0;
    return `A${globeRadius},${globeRadius} 0 0 ${sweep} ${x.toFixed(1)},${y.toFixed(1)}`;
  };
  let path = coordinate(runs[0].map(globePoint));
  for (let index = 1; index < runs.length; index++) {
    path += arcTo(runs[index - 1].at(-1), runs[index][0]) + 'L' + coordinate(runs[index].map(globePoint)).slice(1);
  }
  return path + arcTo(runs.at(-1).at(-1), runs[0][0]) + 'Z';
}

const gridCoordinates = [
  ...Array.from({length: 12}, (_, index) => Array.from({length: 37}, (_, j) => [index * 30 - 180, j * 5 - 90])),
  ...Array.from({length: 5}, (_, index) => Array.from({length: 73}, (_, j) => [j * 5 - 180, index * 30 - 60]))
];
const graticule = gridCoordinates.map(line => line.map(cartesian));

function installMapDrag(map, move, snapshot, onCountry) {
  const pointers = new Map();
  let start, initial, suppressClick = false;
  function gesture() {
    const [a, b] = pointers.values();
    return b ? {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y)} : {...a, distance: 0};
  }
  function begin() {
    start = gesture();
    initial = snapshot();
  }
  map.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size === 2) return;
    if (!pointers.size) suppressClick = false;
    pointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
    begin();
    if (pointers.size === 2) {
      suppressClick = true;
      for (const id of pointers.keys()) map.setPointerCapture(id);
    }
  });
  map.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
    const current = gesture();
    if (!suppressClick && Math.hypot(current.x - start.x, current.y - start.y) < 5) return;
    if (!suppressClick) map.setPointerCapture(event.pointerId);
    suppressClick = true;
    map.classList.add('is-dragging');
    move(start, current, initial);
  });
  function end(event) {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size) begin();
    else map.classList.remove('is-dragging');
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) map.addEventListener(type, end);
  map.addEventListener('pointerleave', event => { if (!suppressClick) end(event); });
  map.addEventListener('click', event => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const country = event.target.closest?.('[data-account-map-country]')?.getAttribute('data-account-map-country');
    if (country) onCountry?.(country);
  });
}

export function renderAccountPortfolioMap(world, {
  countries = [], selectedCountry = '', focusCountry = '', mode = 'portfolio', view = 'flat', onCountry,
  valueMin = 0, valueMax = 100, valueLabel = 'Country indicator', formatValue = value => number.format(value),
  navigation = {}, previousMap=null
} = {}, doc = globalThis.document) {
  const html = (name, className, content) => {
    const element = doc.createElement(name);
    if (className) element.className = className;
    if (content) element.textContent = content;
    return element;
  };
  const svg = (name, attributes) => {
    const element = doc.createElementNS(svgNamespace, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  };
  const figure = html('figure', 'account-portfolio-map');
  if (world?.format !== 'esia-account-portfolio-world-v1') {
    figure.append(html('figcaption', 'account-portfolio-map-attribution', 'Country map unavailable.'));
    return figure;
  }

  const globe = view === 'globe'||view==='hex-globe', hex = view === 'hex'||view==='hex-globe';
  figure.dataset.mapView = view;
  figure.dataset.mapProjection=globe?'globe':'flat';
  figure.dataset.mapGeometry=hex?'hex':'country';
  const indicatorMode = mode === 'risk';
  const values = new Map(countries.filter(row => countryCode(row.id)).map(row => [row.id, row]));
  const names = new Map(world.shapes.map(([id, name]) => [id, name]));
  const nameOf = id => values.get(id)?.label || world.referenceLabels?.[id] || names.get(id) || id;
  const colors = indicatorMode ? indicatorColors : portfolioColors;
  const countOf = id => values.get(id)?.count || 0;
  const valueOf = id => values.get(id)?.value;
  const maxCount = Math.max(0, ...Array.from(values.keys(), countOf));
  const hasData = id => indicatorMode ? Number.isFinite(valueOf(id)) : countOf(id) > 0;
  const fillOf = id => {
    if (!hasData(id)) return emptyColor;
    const proportion = indicatorMode ? (valueOf(id) - valueMin) / (valueMax - valueMin)
      : Math.sqrt(countOf(id) / maxCount);
    return colors[Math.min(colors.length - 1, Math.max(0, Math.floor(proportion * colors.length)))];
  };
  const describe = id => indicatorMode
    ? (hasData(id) ? `${valueLabel} ${formatValue(valueOf(id))}` : `${valueLabel} unavailable`)
    : `${number.format(countOf(id))} portfolio ${countOf(id) === 1 ? 'record' : 'records'}`;

  const box = globe ? globeBox : world.viewBox;
  const [left, top, width, height] = box;
  const map = svg('svg', {
    class: 'account-portfolio-map-canvas', role: 'img', width: '100%',
    'aria-label': indicatorMode ? `${valueLabel} by country` : 'Portfolio record counts by country',
    viewBox: box.join(' '), preserveAspectRatio: 'xMidYMid meet'
  });
  const selectable = new Set(values.keys());
  if (countryCode(selectedCountry)) selectable.add(selectedCountry);
  if (countryCode(focusCountry)) selectable.add(focusCountry);
  function annotate(shape, id, label) {
    const title = svg('title', {});
    title.textContent = id && selectable.has(id) ? `${nameOf(id)} · ${describe(id)}` : label;
    shape.append(title);
    if (!onCountry || !selectable.has(id)) return;
    shape.setAttribute('data-account-map-country', id);
    shape.style.cursor = 'pointer';
  }
  const drawCountries = (paths, pointOf, references = []) => {
    const layer = svg('g', {});
    const outlines = new Map();
    for (const [id, title, pathData] of paths) {
      if (!pathData) continue;
      const shape = svg('path', {d: pathData, fill: fillOf(id), stroke: borderColor,
        'stroke-width': hex ? '.4' : '.5', 'vector-effect': 'non-scaling-stroke', 'fill-rule': 'evenodd'});
      if(countryCode(id))shape.setAttribute('data-map-geometry-country',id);
      annotate(shape, id, title);
      layer.append(shape);
      if (id === selectedCountry || id === focusCountry) outlines.set(id, pathData);
    }
    for (const id of references) {
      const point = pointOf(id);
      if (!point || (!hasData(id) && id !== selectedCountry && id !== focusCountry)) continue;
      const marker = svg('circle', {cx: point[0], cy: point[1], r: globe ? 3.2 : 4, fill: fillOf(id), stroke: borderColor,
        'stroke-width': '1', 'vector-effect': 'non-scaling-stroke'});
      annotate(marker, id, nameOf(id));
      layer.append(marker);
    }
    for (const [id, color, focus] of [[focusCountry, focusColor, true], [selectedCountry, selectedColor, false]]) {
      if (!countryCode(id)) continue;
      const pathData = outlines.get(id);
      const attributes = {fill: 'none', stroke: color, 'stroke-width': focus ? '2.5' : '2',
        'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none'};
      if (pathData) layer.append(svg('path', {...attributes, d: pathData, ...(focus ? {'stroke-dasharray': '4 2'} : {})}));
      const point = pointOf(id);
      if (point) layer.append(svg('circle', {...attributes, cx: point[0], cy: point[1], r: focus ? 8 : 5}));
    }
    return layer;
  };

  const hexData = hex && hexWorld(world);
  if(hex)figure.dataset.hexCells=hexData.cellCount;
  const referenceIds = Object.keys(world.referencePoints);
  const pointOf = id => countryCode(id) ? (hex ? hexData.anchors.get(id) : geoPoint(world, id)) : null;
  const zoomPoint = pointOf(selectedCountry) || pointOf(focusCountry);
  const initialCenter = zoomPoint && globe ? geographic(zoomPoint) : initialCamera;
  const locationKey = selectedCountry || focusCountry || '';
  const recenter = globe && zoomPoint && locationKey !== navigation.locationKey;
  const worldCenter = [left + width / 2, top + height / 2];
  const savedZoom = navigation.zoom || 1;
  const savedGlobe = navigation.globeView?.location === locationKey && navigation.globeView.center;
  let camera = globe && !recenter
    ? (navigation.center || savedGlobe || initialCenter)
    : initialCenter;
  let scale = 1, crop = box, frame = 0;
  let countryLayer, gridLayer;
  let disposed=false;const animations=[];
  const labelsLayer = svg('g', {class: 'account-map-labels', 'aria-hidden': 'true', 'pointer-events': 'none'});
  const labels = [...selectable].sort((a, b) => countOf(b) - countOf(a));
  const projectGrid = globe
    ? () => {
      const project = globeProjection(camera);
      return graticule.flatMap(line => visibleRuns(line.map(project), false))
        .map(run => coordinate(run.map(globePoint))).join('');
    }
    : () => gridCoordinates.map(line => coordinate(line.map(flatPoint))).join('');

  function globeLocation(id, project) {
    const flat = pointOf(id);
    if (!flat) return null;
    const projected = project(cartesian(geographic(flat)));
    return projected[2] >= 0 ? globePoint(projected) : null;
  }

  function drawLabels(project) {
    labelsLayer.replaceChildren();
    const chosen=new Set((navigation.labelCountries||[]).filter(countryCode));
    if (!navigation.labels&&!chosen.size) return;
    const [x, y, w, h] = crop;
    const renderedWidth = map.getBoundingClientRect().width;
    const fontSize = renderedWidth ? 11 * w / renderedWidth : 14 / scale;
    const occupied = [];
    for (const id of new Set([...chosen,...(navigation.labels?[selectedCountry,focusCountry,...labels]:[])])) {
      const point = globe ? globeLocation(id, project) : pointOf(id);
      if (!point) continue;
      const [px, py] = point;
      if (px <= x || py <= y || px >= x + w || py >= y + h) continue;
      const label = scale < 2 && !chosen.has(id) && id !== selectedCountry && id !== focusCountry ? id : nameOf(id);
      const extent = label.length * fontSize * 0.32;
      let textY=py;const overlaps=cy=>occupied.some(([ox,oy,ow])=>Math.abs(px-ox)<extent+ow&&Math.abs(cy-oy)<fontSize*1.3);
      if(chosen.has(id)){for(let offset=1;overlaps(textY)&&offset<12;offset++)textY=clamp(py+(offset%2?1:-1)*Math.ceil(offset/2)*fontSize*1.5,y+fontSize,y+h-fontSize);}else if(overlaps(textY))continue;
      occupied.push([px,textY,extent]);
      if(textY!==py)labelsLayer.append(svg('line',{x1:px,y1:py,x2:px,y2:textY,stroke:borderColor,'stroke-width':.7/scale}));
      const text = svg('text', {'data-country-label':id,x: px, y: textY, 'font-size': fontSize, 'stroke-width': 2.5 / scale});
      text.textContent = label;
      labelsLayer.append(text);
    }
  }

  function drawFeatures() {
    const project = globe && globeProjection(camera);
    if (globe) {
      const paths = (hex?hexData.vectors:globeVectors(world)).map(([id, name, rings]) => [id, name, rings.map(ring => globeRing(ring, project)).join('')]);
      const layer = drawCountries(paths, id => globeLocation(id, project), referenceIds);
      countryLayer.replaceWith(layer);
      countryLayer = layer;
    }
    if (navigation.graticule && (globe || !gridLayer.hasAttribute('d'))) gridLayer.setAttribute('d', projectGrid());
    gridLayer.style.display = navigation.graticule ? '' : 'none';
    drawLabels(project);
  }

  const surface = globe
    ? svg('circle', {cx: globeCenter[0], cy: globeCenter[1], r: globeRadius, fill: waterColor, stroke: borderColor,
      'stroke-width': '.8', 'data-map-surface': ''})
    : svg('rect', {x: left, y: top, width, height, fill: waterColor, 'data-map-surface': ''});
  gridLayer = svg('path', {fill: 'none', stroke: gridColor, 'stroke-width': '.65', 'vector-effect': 'non-scaling-stroke',
    'pointer-events': 'none', 'aria-hidden': 'true'});
  const paths = hex ? hexData.paths.map(([id, path]) => [id, nameOf(id), path]) : world.shapes;
  countryLayer = globe ? svg('g', {}) : drawCountries(paths, pointOf, hex ? [] : referenceIds);
  map.append(surface, gridLayer, countryLayer, labelsLayer);

  const controls = html('div', 'account-portfolio-map-controls');
  if (onCountry) {
    const label = html('label', '', 'Map country');
    const select = html('select');
    select.dataset.accountMapControl = 'country';
    const sorted = [...selectable].sort((leftId, rightId) => nameOf(leftId).localeCompare(nameOf(rightId), 'en'));
    for (const id of ['', ...sorted]) {
      const option = html('option', '', id ? nameOf(id) : 'All countries');
      option.value = id;
      select.append(option);
    }
    select.value = countryCode(selectedCountry) ? selectedCountry : '';
    select.addEventListener('change', () => onCountry(select.value));
    label.append(select);
    controls.append(label);
  }

  function button(label, content, action) {
    const control = html('button', '', content);
    control.type = 'button';
    control.title = label;
    control.setAttribute('aria-label', label);
    control.addEventListener('click', action);
    return control;
  }

  const zoom = button('Zoom to country', 'Zoom to country', () => {
    apply(Math.max(scale, 3), globe ? globeCenter : zoomPoint, globe ? initialCenter : camera);
  });
  const reset = button('World view', 'World view', () => {
    map.focus({preventScroll: true});
    resetView();
  });
  zoom.dataset.accountMapControl = 'zoom';
  reset.dataset.accountMapControl = 'reset';
  zoom.disabled = !zoomPoint;
  controls.append(zoom, reset);
  const toolbar = html('div', 'account-map-zoom-controls');
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Map navigation');
  const plus = button('Zoom in', '+', () => zoomBy(1.4));
  const minus = button('Zoom out', '−', () => zoomBy(1 / 1.4));
  toolbar.append(plus, minus);

  const settings = html('details', 'account-map-tools');
  settings.open = !!navigation.toolsOpen;
  settings.addEventListener('toggle', () => { navigation.toolsOpen = settings.open; });
  settings.append(html('summary', '', 'Map tools'));
  const steering = html('div', 'account-map-steering');
  steering.setAttribute('role', 'group');
  steering.setAttribute('aria-label', 'Move map view');
  for (const [key, name, arrow] of [
    ['ArrowLeft', 'west', '←'], ['ArrowUp', 'north', '↑'], ['ArrowDown', 'south', '↓'], ['ArrowRight', 'east', '→']
  ]) {
    steering.append(button(`Move map view ${name}`, arrow, () => moveDirection(key)));
  }
  settings.append(steering);

  function checkbox(name, key) {
    const label = html('label', 'account-map-checkbox');
    const control = html('input');
    control.type = 'checkbox';
    control.checked = !!navigation[key];
    control.addEventListener('change', () => {
      navigation[key] = control.checked;
      drawFeatures();
    });
    label.append(control, doc.createTextNode(name));
    settings.append(label);
  }
  checkbox('Country labels', 'labels');
  checkbox('Graticule', 'graticule');
  const selectedLabels=html('details','account-map-country-label-picker'),labelSummary=html('summary'),labelSearch=html('input'),labelList=html('div','account-map-label-options');
  selectedLabels.open=!!navigation.labelPickerOpen;selectedLabels.addEventListener('toggle',()=>{navigation.labelPickerOpen=selectedLabels.open;});
  labelSearch.type='search';labelSearch.placeholder='Find a country to label';labelSearch.setAttribute('aria-label','Find countries to label');labelList.setAttribute('role','group');labelList.setAttribute('aria-label','Countries to label');
  const labelSet=new Set((navigation.labelCountries||[]).filter(countryCode));const updateLabelSummary=()=>{labelSummary.textContent='Label selected countries ('+labelSet.size+')';};updateLabelSummary();
  for(const id of [...new Set([...Object.keys(world.labelPoints),...Object.keys(world.referencePoints)])].filter(countryCode).sort((a,b)=>nameOf(a).localeCompare(nameOf(b)))){
    const row=html('label','account-map-checkbox'),input=html('input');input.type='checkbox';input.value=id;input.checked=labelSet.has(id);input.dataset.mapLabelCountry=id;row.append(input,doc.createTextNode(nameOf(id)));labelList.append(row);
    input.addEventListener('change',()=>{input.checked?labelSet.add(id):labelSet.delete(id);navigation.labelCountries=[...labelSet];updateLabelSummary();drawFeatures();});
  }
  labelSearch.addEventListener('input',()=>{const q=labelSearch.value.trim().toLocaleLowerCase();for(const row of labelList.children)row.hidden=!row.textContent.toLocaleLowerCase().includes(q)&&!row.querySelector('input').value.toLowerCase().includes(q);});
  const clearLabels=button('Clear selected country labels','Clear selected labels',()=>{labelSet.clear();navigation.labelCountries=[];for(const input of labelList.querySelectorAll('input'))input.checked=false;updateLabelSummary();drawFeatures();});
  selectedLabels.append(labelSummary,html('p','account-portfolio-map-attribution','Choose one or more labels without changing the portfolio country filter.'),labelSearch,labelList,clearLabels);settings.append(selectedLabels);
  const labelLauncher=button('Label Countries','Label Countries',()=>{settings.open=true;selectedLabels.open=true;labelSearch.focus();selectedLabels.scrollIntoView?.({block:'nearest',behavior:'smooth'});});labelLauncher.setAttribute('aria-expanded',String(selectedLabels.open));selectedLabels.addEventListener('toggle',()=>labelLauncher.setAttribute('aria-expanded',String(selectedLabels.open)));controls.append(labelLauncher);


  const precision = html('div', 'account-map-precision');
  const field = (name, min, max, step, action) => {
    const label = html('label', '', name);
    const control = html('input');
    Object.assign(control, {type: 'number', min, max, step});
    control.addEventListener('change', () => {
      if (control.value && control.checkValidity()) action(control.valueAsNumber);
      syncControls();
    });
    label.append(control);
    precision.append(label);
    return control;
  };
  const longitude = field('Center longitude', -180, 180, 0.1, value => setCenter([value, navigation.center[1]]));
  const latitude = field('Center latitude', -80, 80, 0.1, value => setCenter([navigation.center[0], value]));
  const zoomField = field('Zoom level', 1, maxZoom, 0.01, value => zoomBy(value / scale));
  settings.append(precision);

  const stage = html('div', 'account-map-stage');
  stage.append(toolbar, map);
  figure.append(controls, stage, settings);
  if(previousMap&&typeof map.animate==='function'&&!doc.defaultView.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
    previousMap.removeAttribute('tabindex');previousMap.setAttribute('aria-hidden','true');previousMap.classList.add('account-map-transition');stage.append(previousMap);
    const outgoing=previousMap.animate([{opacity:1},{opacity:0}],{duration:320,easing:'ease-in-out'}),incoming=map.animate([{opacity:.1},{opacity:1}],{duration:320,easing:'ease-in-out'});animations.push(outgoing,incoming);figure.dataset.transitioning='true';
    outgoing.finished.catch(()=>{}).finally(()=>{previousMap.remove();delete figure.dataset.transitioning;});
  }
  figure.dispose=()=>{disposed=true;if(frame)doc.defaultView.cancelAnimationFrame(frame);for(const animation of animations)animation.cancel();previousMap?.remove();};

  function cropCenter(rect = crop) {
    return [rect[0] + rect[2] / 2, rect[1] + rect[3] / 2];
  }
  function syncControls() {
    longitude.value = navigation.center[0].toFixed(1);
    latitude.value = clamp(navigation.center[1], -80, 80).toFixed(1);
    zoomField.value = scale.toFixed(2);
    plus.disabled = scale >= maxZoom;
    minus.disabled = scale <= 1;
    reset.disabled = scale === 1 && (!globe || camera.every((angle, index) => angle === initialCenter[index]));
  }
  function apply(nextScale, center, nextCamera = camera, schedule = false) {
    const rotated = globe && nextCamera !== camera;
    camera = nextCamera;
    scale = clamp(nextScale, 1, maxZoom);
    const w = width / scale, h = height / scale;
    const [x, y] = globe ? globeCenter : center;
    crop = [clamp(x - w / 2, left, left + width - w), clamp(y - h / 2, top, top + height - h), w, h];
    map.setAttribute('viewBox', crop.join(' '));
    if (globe) map.dataset.mapCamera = camera.map(angle => angle.toFixed(1)).join(',');
    Object.assign(navigation, {
      center: globe ? camera : geographic(cropCenter()), zoom: scale, locationKey,
      flatCenter: globe ? null : cropCenter()
    });
    if (globe) navigation.globeView = {location: locationKey, center: camera};
    syncControls();
    if (rotated || navigation.labels || navigation.labelCountries?.length) {
      if (!schedule) drawFeatures();
      else if (!frame) frame = doc.defaultView.requestAnimationFrame(() => {
        frame = 0;
        if (!disposed&&map.isConnected) drawFeatures();
      });
    }
  }
  function resetView() {
    apply(1, worldCenter, initialCenter);
  }
  function setCenter(center) {
    if (globe) {
      apply(scale, globeCenter, center);
    } else {
      apply(Math.max(1.4, scale), flatPoint(center));
    }
  }
  function zoomBy(factor, anchor = [0.5, 0.5]) {
    const nextScale = clamp(scale * factor, 1, maxZoom);
    const center = crop.slice(0, 2).map((origin, i) =>
      origin + crop[i + 2] * anchor[i] + crop[i + 2] * scale / nextScale * (0.5 - anchor[i]));
    apply(nextScale, center);
  }
  function shiftedCamera(start, dx, dy) {
    return [((start[0] + dx + 540) % 360 + 360) % 360 - 180, clamp(start[1] + dy, -80, 80)];
  }
  function moveDirection(key) {
    const [dx, dy] = directions[key];
    if (globe) {
      const step = 12 / Math.sqrt(scale);
      apply(scale, globeCenter, shiftedCamera(camera, dx * step, -dy * step));
    } else {
      const startingScale = Math.max(scale, 1.4);
      const [x, y] = cropCenter();
      apply(startingScale, [x + dx * width / (startingScale * 5), y + dy * height / (startingScale * 5)]);
    }
  }

  const savedCenter = navigation.center;
  apply(savedZoom, navigation.flatCenter || (savedCenter ? flatPoint(savedCenter) : worldCenter));
  drawFeatures();
  if (navigation.labels||navigation.labelCountries?.length) doc.defaultView.requestAnimationFrame(() => {
    if (!disposed&&map.isConnected) drawLabels(globe && globeProjection(camera));
  });

  map.setAttribute('tabindex', '0');
  map.setAttribute('aria-description', `Drag to ${globe ? 'rotate' : 'pan'}. Scroll, pinch, or use plus and minus to zoom. Arrow keys move the map. Press 0 or Home to reset.`);
  map.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight ArrowUp ArrowDown + - 0 Home');
  map.addEventListener('keydown', event => {
    const {key} = event;
    if (key === 'Home' || key === '0') resetView();
    else if (key === '+' || key === '=') zoomBy(1.3);
    else if (key === '-') zoomBy(1 / 1.3);
    else if (Object.hasOwn(directions, key)) moveDirection(key);
    else return;
    event.preventDefault();
  });

  function fractions(x, y, bounds) {
    return [clamp((x - bounds.left) / bounds.width, 0, 1), clamp((y - bounds.top) / bounds.height, 0, 1)];
  }
  map.addEventListener('wheel', event => {
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 120 : 1);
    const factor = Math.exp(clamp(-delta * 0.002, -1, 1));
    if (clamp(scale * factor, 1, maxZoom) === scale) return;
    event.preventDefault();
    zoomBy(factor, fractions(event.clientX, event.clientY, map.getBoundingClientRect()));
  }, {passive: false});

  installMapDrag(map, (start, current, snapshot) => {
    const {bounds, rect, rotation, zoomLevel} = snapshot;
    const nextScale = start.distance ? clamp(zoomLevel * current.distance / start.distance, 1, maxZoom) : zoomLevel;
    const startPoint = fractions(start.x, start.y, bounds);
    const endPoint = fractions(current.x, current.y, bounds);
    const center = startPoint.map((value, i) =>
      rect[i] + value * rect[i + 2] + (0.5 - endPoint[i]) * rect[i + 2] * zoomLevel / nextScale);
    const nextCamera = globe ? shiftedCamera(rotation, (startPoint[0] - endPoint[0]) * 210 / zoomLevel,
      (endPoint[1] - startPoint[1]) * 126 / zoomLevel) : rotation;
    apply(nextScale, center, nextCamera, true);
  }, () => ({rect: crop, rotation: camera, zoomLevel: scale, bounds: map.getBoundingClientRect()}), onCountry);

  const caption = html('figcaption');
  const legend = html('div', 'account-portfolio-map-legend');
  const swatch = (color, outline = false) => {
    const mark = html('span', 'account-portfolio-map-swatch');
    mark.setAttribute('aria-hidden', 'true');
    mark.style.display = 'inline-block';
    mark.style.width = '12px';
    mark.style.height = '12px';
    mark.style.backgroundColor = outline ? 'transparent' : color;
    mark.style.border = '1px solid';
    mark.style.borderColor = outline ? color : borderColor;
    return mark;
  };
  const neutral = html('span', 'account-portfolio-map-key');
  neutral.append(swatch(emptyColor), indicatorMode ? 'No indicator value' : '0 records');
  legend.append(neutral);
  if (indicatorMode || maxCount) {
    const range = html('span', 'account-portfolio-map-key');
    const ramp = html('span', 'account-portfolio-map-ramp');
    ramp.append(...colors.map(color => swatch(color)));
    const scale = indicatorMode ? `${valueLabel} · ${formatValue(valueMin)}–${formatValue(valueMax)}`
      : maxCount === 1 ? '1 record' : `1–${number.format(maxCount)} records`;
    range.append(ramp, scale);
    legend.append(range);
  }
  if (countryCode(selectedCountry)) {
    const selected = html('span', 'account-portfolio-map-key');
    selected.append(swatch(selectedColor, true), `Selected · ${nameOf(selectedCountry)} · ${describe(selectedCountry)}`);
    legend.append(selected);
  }
  if (countryCode(focusCountry)) {
    const focus = html('span', 'account-portfolio-map-key');
    focus.append(swatch(focusColor, true), `Focus transaction · ${nameOf(focusCountry)}`);
    legend.append(focus);
  }
  caption.append(legend);
  caption.append(html('p', 'account-portfolio-map-attribution',
    `Drag to ${globe ? 'rotate' : 'pan'} · scroll, pinch or +/− to zoom · arrow keys to move · 0 to reset`));
  if (hex) caption.append(html('p', 'account-portfolio-map-attribution', 'Cells approximate country shapes and give small territories a selectable tile.'));
  const missing = [...values.keys()].filter(id => hasData(id) && !pointOf(id));
  if (missing.length) caption.append(html('p', 'account-portfolio-map-attribution',
    `Map positions unavailable for ${missing.map(nameOf).join(', ')}. Use Map country to inspect their values.`));
  const attribution = html('p', 'account-portfolio-map-attribution');
  const naturalEarth = html('a', '', 'Natural Earth');
  naturalEarth.href = world.sources.geometry.termsUrl;
  const worldBank = html('a', '', 'World Bank');
  worldBank.href = world.sources.smallGeographies.url;
  const license = html('a', '', 'CC BY 4.0');
  license.href = world.sources.smallGeographies.termsUrl;
  attribution.append('Boundaries by ', naturalEarth, ' (public domain). Small-geography references from the ',
    worldBank, ' country API and ', license, ' boundaries.');
  caption.append(attribution);
  figure.append(caption);
  return figure;
}
