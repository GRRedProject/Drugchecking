const $ = (selector) => document.querySelector(selector);
const year = 2026;
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[character]));

function sampleDate(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (match) return new Date(Number(match[3]), Number(match[1]) - 1, Number(match[2]));
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function displayDate(date) {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function countValues(records, field) {
  const counts = new Map();
  records.forEach((record) => {
    const values = new Map();
    String(record[field] || '').split('|').map((value) => value.trim()).filter(Boolean).forEach((value) => {
      const key = value.toLocaleLowerCase();
      if (!values.has(key)) values.set(key, value);
    });
    values.forEach((value, key) => {
      const current = counts.get(key) || { name: value, count: 0 };
      current.count += 1;
      counts.set(key, current);
    });
  });
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

const nonSubstanceResults = new Set([
  'no compounds of interest detected',
  'pending identification',
  'pending nitazene',
  'sample damaged in transit',
]);
const findingAliases = new Map([
  ['fentanyl', 'Fentanyl'], ['fentanyl hcl / analogue', 'Fentanyl'], ['fentanyl hcl/analogue', 'Fentanyl'],
  ['heroin', 'Heroin'], ['heroin hcl', 'Heroin'], ['cocaine', 'Cocaine'], ['cocaine hcl', 'Cocaine'], ['cocaine freebase (crack)', 'Cocaine'],
  ['diphenhydramine (benadryl)', 'Diphenhydramine'], ['benadryl', 'Diphenhydramine'],
  ['paracetamol (acetaminophen)', 'Acetaminophen'],
  ['methylenedioxymethamphetamine (mdma)', 'MDMA'], ['3,4-mdma', 'MDMA'],
  ['n,n-dimethyltryptamine (dmt)', 'DMT'],
  ['4-anpp', '4-ANPP'], ['medetomidine', 'Medetomidine'],
  ['6-monoacetylmorphine', '6-Monoacetylmorphine'], ['6-monoacetylmorphine (6-mam)', '6-Monoacetylmorphine'], ['6-mono acetyl morphine', '6-Monoacetylmorphine'],
  ['p-fluorofentanyl', 'Para-fluorofentanyl'], ['para-fluorofentanyl', 'Para-fluorofentanyl'],
  ['despropionyl para-fluorofentanyl', 'Despropionyl P-Fluorofentanyl'], ['despropionyl p-fluorofentanyl', 'Despropionyl P-Fluorofentanyl'],
  ['n-phenethyl-n-phenylprionamide', 'N-Phenethyl-N-Phenylpropionamide'],
  ['n-phenethyl-n-phenylpropionamide', 'N-Phenethyl-N-Phenylpropionamide'],
  ['methylsulfonylmethane (msm or dimethyl sulfone)', 'Dimethyl Sulfone (MSM)'],
  ['dimethyl sulfone (methylsulfonylmethane msm)', 'Dimethyl Sulfone (MSM)'],
  ['aspirin', 'Acetylsalicylic Acid (Aspirin)'], ['acetylsalicylic acid', 'Acetylsalicylic Acid (Aspirin)'],
]);

function resultText(record, method) {
  if (method === 'lab') return String(record.labTestingSubstances || '').trim() || String(record.labTestingResults || '').trim();
  return String(record.ftirSubstances || '').trim() || String(record.ftirResult || '').trim();
}

function canonicalFinding(value) {
  const name = value.replace(/\s+\((?:primary|trace|major)\)$/i, '').trim().replace(/[?]+$/, '').replace(/[.]+$/, '').trim();
  const key = name.toLocaleLowerCase().replace(/\s+/g, ' ');
  if (!key || nonSubstanceResults.has(key)) return '';
  return findingAliases.get(key) || name;
}

function sampleFindings(record) {
  const findings = new Map();
  ['lab', 'ftir'].forEach((method) => {
    resultText(record, method).split('|').forEach((value) => {
      const name = canonicalFinding(value);
      const key = name.toLocaleLowerCase().replace(/\s+/g, ' ');
      if (key && !findings.has(key)) findings.set(key, name);
    });
  });
  return findings;
}

function hasTestResults(record) {
  return Boolean(resultText(record, 'lab') || resultText(record, 'ftir'));
}

function mergePipeValues(first, second) {
  const values = new Map();
  [first, second].forEach((text) => String(text || '').split('|').map((value) => value.trim()).filter(Boolean).forEach((value) => {
    const key = value.toLocaleLowerCase().replace(/\s+/g, ' ');
    if (!values.has(key)) values.set(key, value);
  }));
  return [...values.values()].join('|');
}

function mergeSampleRecords(records) {
  const samples = [];
  const bySample = new Map();
  records.forEach((record) => {
    const labCode = String(record.labCode || '').trim().toLocaleLowerCase();
    const date = sampleDate(record.acquiredOn);
    const key = labCode && date
      ? `${labCode}|${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
      : '';
    let sample = key ? bySample.get(key) : null;
    if (!sample) {
      sample = { ...record, labTestingSubstances: '', labTestingResults: '', ftirSubstances: '', ftirResult: '' };
      samples.push(sample);
      if (key) bySample.set(key, sample);
    }
    sample.labTestingSubstances = mergePipeValues(sample.labTestingSubstances, resultText(record, 'lab'));
    sample.ftirSubstances = mergePipeValues(sample.ftirSubstances, resultText(record, 'ftir'));
    sample.suspected = mergePipeValues(sample.suspected, record.suspected);
    if (!sample.town && record.town) sample.town = record.town;
  });
  return samples;
}

function sampleFindingFrequencies(records) {
  const names = new Map();
  records.forEach((record) => sampleFindings(record).forEach((name, key) => {
    const current = names.get(key) || { name, count: 0 };
    current.count += 1;
    names.set(key, current);
  }));
  return [...names.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function renderSubstanceNames(frequencies) {
  const query = $('#substanceSearch').value.trim().toLocaleLowerCase();
  const filtered = frequencies.filter((item) => item.name.toLocaleLowerCase().includes(query));
  $('#substanceListStatus').textContent = `Showing ${filtered.length.toLocaleString()} of ${frequencies.length.toLocaleString()} names`;
  $('#substanceList').innerHTML = filtered.length
    ? filtered.map((item) => `<li><span>${escapeHTML(item.name)}</span><strong>${item.count.toLocaleString()} samples</strong></li>`).join('')
    : '<li class="wrapped-empty-result">No substance names match your search.</li>';
}

function renderTownStats(records) {
  const counts = new Map();
  records.forEach((record) => {
    const town = String(record.town || '').trim();
    if (town) counts.set(town, (counts.get(town) || 0) + 1);
  });
  const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const maximum = Math.max(1, ...entries.map(([, count]) => count));
  $('#townSummary').textContent = entries.map(([town]) => town).join(' + ');
  $('#townStats').innerHTML = entries.map(([town, count]) => `<div class="wrapped-town-row"><span>${escapeHTML(town)}</span><strong>${count.toLocaleString()}</strong><i><b style="width:${(count / maximum * 100).toFixed(1)}%"></b></i></div>`).join('');
}

function renderFindingRankings(records) {
  const top = sampleFindingFrequencies(records).slice(0, 5);
  const maximum = Math.max(1, ...top.map((item) => item.count));
  $('#findingRankings').innerHTML = top.map((item) => `<li><div class="wrapped-ranking-head"><span>${escapeHTML(item.name)}</span><strong>${item.count.toLocaleString()}</strong></div><i><b style="width:${(item.count / maximum * 100).toFixed(1)}%"></b></i></li>`).join('');
  $('#resultSampleCount').textContent = `${records.length.toLocaleString()} samples had FTIR or lab results.`;
}

function renderMonthBars(records) {
  const counts = Array(12).fill(0);
  records.forEach((record) => {
    const date = sampleDate(record.acquiredOn);
    if (date) counts[date.getMonth()] += 1;
  });
  const maximum = Math.max(1, ...counts);
  const formatter = new Intl.DateTimeFormat('en-US', { month: 'short' });
  $('#monthBars').setAttribute('aria-label', `Monthly 2026 sample counts with test results: ${counts.map((count, month) => `${formatter.format(new Date(year, month, 1))} ${count}`).join(', ')}`);
  $('#monthBars').innerHTML = counts.map((count, month) => {
    const date = new Date(year, month, 1);
    const label = formatter.format(date);
    const height = count ? Math.max(8, count / maximum * 100) : 0;
    return `<div class="wrapped-month-bar" title="${label}: ${count} samples with results"><strong>${count || ''}</strong><i><b style="height:${height.toFixed(1)}%"></b></i><span>${label}</span></div>`;
  }).join('');
  const peak = Math.max(...counts);
  const peakMonths = counts.map((count, index) => count === peak ? formatter.format(new Date(year, index, 1)) : '').filter(Boolean);
  $('#peakMonthCount').textContent = peak.toLocaleString();
  $('#peakMonthName').textContent = peakMonths.join(' + ');
  $('#monthPeakCaption').textContent = peakMonths.length > 1
    ? `${peakMonths.join(' and ')} tied for the busiest month, with ${peak} samples with results each.`
    : `${peakMonths[0]} was the busiest month, with ${peak} samples with results.`;
}

function renderWrapped(records) {
  const yearRecords = records.filter((record) => {
    const date = sampleDate(record.acquiredOn);
    return date && date.getFullYear() === year;
  });
  const samples = mergeSampleRecords(yearRecords).filter(hasTestResults);
  if (!samples.length) throw new Error('No 2026 test-result records were found.');

  const dates = samples.map((record) => sampleDate(record.acquiredOn)).sort((a, b) => a - b);
  $('#sampleTotal').textContent = samples.length.toLocaleString();
  $('#dataWindow').textContent = `Samples with results acquired ${displayDate(dates[0])} – ${displayDate(dates[dates.length - 1])}`;
  renderTownStats(samples);

  const topSuspected = countValues(samples, 'suspected')[0];
  if (topSuspected) {
    $('#topSuspectedCount').textContent = topSuspected.count.toLocaleString();
    $('#topSuspectedName').textContent = topSuspected.name;
    $('#topSuspectedNote').textContent = `of ${samples.length.toLocaleString()} samples with test results; suspected labels can overlap.`;
  }

  const nameFrequencies = sampleFindingFrequencies(samples);
  $('#distinctSubstanceCount').textContent = nameFrequencies.length.toLocaleString();
  $('#distinctSubstanceNote').textContent = `across ${samples.length.toLocaleString()} samples with FTIR or lab results.`;
  $('#substanceListTotal').textContent = `${nameFrequencies.length.toLocaleString()} names`;
  $('#substanceSearch').addEventListener('input', () => renderSubstanceNames(nameFrequencies));
  renderSubstanceNames(nameFrequencies);
  const medCount = samples.filter((record) => sampleFindings(record).has('medetomidine')).length;
  $('#medCount').textContent = medCount.toLocaleString();
  $('#medRate').textContent = `of ${samples.length.toLocaleString()} samples with test results`;
  renderFindingRankings(samples);
  renderMonthBars(samples);
}

async function initWrapped() {
  const themeToggle = $('#themeToggle');
  const savedTheme = localStorage.getItem('streetcheck-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const applyTheme = (theme) => {
    document.documentElement.dataset.theme = theme;
    const dark = theme === 'dark';
    themeToggle.querySelector('.theme-label').textContent = dark ? 'Light' : 'Dark';
    themeToggle.setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} theme`);
    themeToggle.title = themeToggle.getAttribute('aria-label');
  };
  applyTheme(savedTheme);
  themeToggle.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('streetcheck-theme', next);
    applyTheme(next);
  });

  try {
    const response = await fetch('data/records.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Data unavailable');
    renderWrapped((await response.json()).records || []);
  } catch {
    document.querySelector('main').replaceWith($('#wrappedErrorTemplate').content.cloneNode(true));
  }
}

initWrapped();
