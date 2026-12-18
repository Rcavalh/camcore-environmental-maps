/* Views of one frozen Hou M1 fit. The base package and its support are immutable. */
(() => {
  'use strict';
  const payload = window.HOU_M1_PERFORMANCE;
  if (!payload) return;
  const names = {
    total: 'M1 – Total performance',
    genetic: 'M1 – Genetic performance',
    adjusted: 'M1 – Environment-adjusted DBH3',
    'blup-combined': 'M1 – Combined BLUP',
    'blup-within': 'M1 – Within-species BLUP',
  };
  const description = 'Genetic performance measures material-specific performance after removing the shared environmental effect, including material-by-environment responses. Additive breeding values require a separate genetic model.';
  const index = (level, id) => JSON.stringify([level, id]);
  const isBlup = mode => mode === 'blup-combined' || mode === 'blup-within';
  const isZeroCentred = mode => mode === 'genetic' || isBlup(mode);
  const modeKey = mode => isZeroCentred(mode) ? 0 : 2;
  const data = window.HOU_M1_BLUPS;
  const zones = new Map((data?.zones || []).map((zone, i) => [zone, i]));
  const regional = (material, zone) => data?.materials[index(material.level, material.id)]?.[zones.get(zone)];
  const independentGroup = trialIndex => data?.trialGroups[trialIndex];
  const number = value => typeof value === 'number' && Number.isFinite(value);
  const views = new Map();

  function point(mode, trial, level, id) {
    if (mode === 'total') return null;
    if (mode === 'blup-within' && level === 'Source') {
      return data?.sourceTrial[index(level, id)]?.[trial] ?? null;
    }
    const row = payload.trials[index(level, id)]?.[trial];
    const j = modeKey(mode);
    return row ? [row[j], row[j + 1]] : null;
  }

  function choose(base, mode) {
    if (mode === 'total') return base;
    if (base.classification_version !== payload.classificationVersion || base.version !== payload.fitVersion) {
      throw new Error('The Hou decomposition does not match the loaded model version.');
    }
    if (views.has(mode)) return views.get(mode);
    const original = base.endpoints.M1, j = modeKey(mode);
    if (isBlup(mode) && (!data || base.zones.some(zone => !zones.has(zone)))) {
      throw new Error('BLUP components do not match the loaded C12 regional reference.');
    }
    const materials = original.materials.map(material => {
      const values = payload.materials[index(material.level, material.id)];
      if (mode === 'blup-within' && material.level === 'Source') {
        const selected = base.zones.map(zone => regional(material, zone));
        return {...material,
          mean: material.mean.map((v, i) => number(v) ? selected[i]?.[2] ?? null : null),
          se: material.mean.map((v, i) => number(v) ? selected[i]?.[3] ?? null : null),
        };
      }
      return {...material,
        mean: material.mean.map((v, i) => number(v) ? values?.[j]?.[i] ?? null : null),
        se: material.se.map((v, i) => number(v) ? values?.[j + 1]?.[i] ?? null : null),
      };
    });
    const local = original.local.map(row => {
      const trial = base.trials[row[0]];
      const values = point(mode, trial.ensaio, row[1], row[2])
        ?? (trial.source_data === 'Literature'
          ? point(mode, 'LITERATURE_ENV|' + (trial.label || trial.ensaio), row[1], row[2]) : null);
      return [...row.slice(0, 3), values?.[0] ?? null, values?.[1] ?? null, ...row.slice(5)];
    });
    const result = {...base, endpoints: {M1: {...original, materials, local}}};
    views.set(mode, result);
    return result;
  }

  function symmetric(values) {
    const limit = values.reduce((max, x) => number(x) ? Math.max(max, Math.abs(x)) : max, 0.1);
    return [-limit, -limit/2, 0, limit/2, limit];
  }

  function showCurve(target, mode, material, rows, sites, label, region = '') {
    if (!target) return;
    target.replaceChildren();
    const selection = [];
    for (const row of rows) {
      const site = sites[row[0]];
      const temperature = payload.annualTemperature[site.ensaio]
        ?? payload.annualTemperature['LITERATURE_ENV|' + (site.label || site.ensaio)];
      if (number(temperature) && number(row[3])) {
        selection.push({temperature, estimate: row[3], se: row[4], name: site.label || site.ensaio, group: site.grupo_geo || site.ensaio});
      }
    }
    const heading = document.createElement('h4');
    heading.textContent = 'Environmental response · ' + label;
    target.append(heading);
    const caption = document.createElement('p');
    caption.textContent = names[mode] + ' (cm) against mean annual temperature (°C) across selected trial profiles'
      + (region ? ' in ' + region : '') + '. The fitted line describes the selected profiles with equal weight per geographic group. Other environmental predictors vary across sites.';
    target.append(caption);
    if (!selection.length) {
      const message = document.createElement('p');
      message.textContent = 'No trial profiles with estimates for this selection.';
      target.append(message);
      return;
    }
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 640 175');
    svg.setAttribute('width', '100%');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', heading.textContent);
    function add(tag, attrs, text) {
      const el = document.createElementNS(ns, tag);
      for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
      if (text !== undefined) el.textContent = text;
      svg.append(el);
      return el;
    }
    const minX = Math.min(...selection.map(x => x.temperature)) - .5;
    const maxX = Math.max(...selection.map(x => x.temperature)) + .5;
    const minY = Math.min(...selection.map(x => x.estimate - (x.se || 0)), ...(mode === 'genetic' ? [0] : [])) - .1;
    const maxY = Math.max(...selection.map(x => x.estimate + (x.se || 0)), ...(mode === 'genetic' ? [0] : [])) + .1;
    const X = x => 49 + (x - minX) / (maxX - minX) * 565;
    const Y = y => 139 - (y - minY) / (maxY - minY) * 123;
    for (let i = 0; i < 5; i++) {
      const x = minX + (maxX - minX) * i / 4;
      const y = minY + (maxY - minY) * i / 4;
      add('line', {x1:49,x2:614,y1:Y(y),y2:Y(y),stroke:'#dbe3e6'});
      add('text', {x:42,y:Y(y)+3,'text-anchor':'end','font-size':10}, y.toFixed(1));
      add('text', {x:X(x),y:154,'text-anchor':'middle','font-size':10}, x.toFixed(1));
    }
    if (mode === 'genetic') add('line',{x1:49,x2:614,y1:Y(0),y2:Y(0),stroke:'#637985','stroke-dasharray':'3 3'});
    const count = new Map();
    for (const item of selection) count.set(item.group,(count.get(item.group)||0)+1);
    const n = count.size;
    const tbar = selection.reduce((sum,v)=>sum+v.temperature/count.get(v.group),0)/n;
    const gbar = selection.reduce((sum,v)=>sum+v.estimate/count.get(v.group),0)/n;
    const xx = selection.reduce((sum,v)=>sum+(v.temperature-tbar)**2/count.get(v.group),0);
    if (selection.length>=3 && n>=2 && xx>0) {
      const slope = selection.reduce((sum,v)=>sum+(v.temperature-tbar)*(v.estimate-gbar)/count.get(v.group),0)/xx;
      const a=Math.min(...selection.map(v=>v.temperature)), b=Math.max(...selection.map(v=>v.temperature));
      add('line',{x1:X(a),x2:X(b),y1:Y(gbar+slope*(a-tbar)),y2:Y(gbar+slope*(b-tbar)),
        stroke:'#213f5e','stroke-width':1.6});
    }
    for (const item of selection) {
      const x = X(item.temperature), y = Y(item.estimate);
      if (number(item.se)) add('line',{x1:x,x2:x,y1:Y(item.estimate-item.se),y2:Y(item.estimate+item.se),
        stroke:'#839da9','stroke-width':1});
      const p = add('circle',{cx:x,cy:y,r:3.5,fill:'#21668a',stroke:'white','stroke-width':.6});
      const title = document.createElementNS(ns,'title');
      title.textContent = item.name + ' · ' + item.estimate.toFixed(2) + ' cm';
      p.append(title);
    }
    add('text',{x:332,y:171,'text-anchor':'middle','font-size':11},'Mean annual temperature (°C)');
    add('text',{x:5,y:11,'font-size':10},'cm');
    target.append(svg);
  }

  let comparisonData;
  function getComparisonData() {
    if (!comparisonData) {
      comparisonData = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'Hou_M1_Contrast_Covariance.js';
        script.onload = () => resolve(window.HOU_M1_CONTRAST);
        script.onerror = () => { comparisonData = undefined; reject(new Error('Saved contrast covariance is unavailable.')); };
        document.head.append(script);
      });
    }
    return comparisonData;
  }

  function compareMaterials(target, material, candidates, zones, visible, mode) {
    if (!target) return;
    target.replaceChildren();
    const controls = document.createElement('div');
    const label = document.createElement('label'), choice = document.createElement('select');
    choice.id = 'houComparisonMaterial';
    label.htmlFor = choice.id;
    label.textContent = 'Compare against';
    choice.append(new Option('Select a material', ''));
    for (const candidate of candidates) {
      choice.append(new Option(candidate.label, candidate.id));
    }
    const result = document.createElement('div');
    result.setAttribute('aria-live', 'polite');
    controls.append(label,choice);
    target.append(controls,result);
    choice.onchange = async () => {
      const wanted = choice.value;
      if (!wanted) { result.replaceChildren(); return; }
      result.textContent = 'Loading saved contrast uncertainty…';
      try {
        const data = await getComparisonData();
        if (choice.value !== wanted || !choice.isConnected) return;
        const group = material.level === 'Species' ? 'Species' : material.parent;
        const codes = data.labels[group];
        const a = codes?.indexOf(material.id), b = codes?.indexOf(wanted);
        const pair = a >= 0 && b >= 0 ? Math.max(a,b) * (Math.max(a,b)+1) / 2 + Math.min(a,b) : null;
        const other = candidates.find(v => v.id === wanted).row;
        const table = document.createElement('table');
        const header = table.createTHead().insertRow();
        for (const text of ['C12 cluster','Difference (cm)','Conditional SE (cm)','95% conditional interval']) {
          const th = document.createElement('th'); th.textContent = text; header.append(th);
        }
        let count = 0;
        const body = table.createTBody();
        zones.forEach((cluster, j) => {
          if (!visible(material, cluster) || !visible(other, cluster)) return;
          if (!number(material.mean[j]) || !number(other.mean[j])) return;
          const diff = material.mean[j] - other.mean[j];
          const se = pair === null ? null : data.se[cluster]?.[group]?.[pair];
          const row = body.insertRow();
          for (const value of [cluster, diff.toFixed(2), number(se) ? se.toFixed(2) : '—',
            number(se) ? (diff-1.96*se).toFixed(2)+' to '+(diff+1.96*se).toFixed(2) : '—']) {
            row.insertCell().textContent = value;
          }
          count++;
        });
        result.replaceChildren();
        const note = document.createElement('p');
        note.textContent = names[mode] + ' · selected material minus comparison. Both use the same C12 environmental weights.';
        result.append(note);
        if (count) result.append(table);
        else result.append('No jointly displayed predictions for this comparison.');
      } catch (error) {
        result.textContent = error.message;
      }
    };
  }

  window.HOU_M1_VIEW = {names, description, choose, point, symmetric, isBlup, isZeroCentred, regional, independentGroup, showCurve, compareMaterials};
})();
