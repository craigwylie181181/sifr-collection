#!/usr/bin/env node
/* Self-test for the data integrity gate.
 *
 * A gate that always passes is worse than no gate: it manufactures confidence.
 * This copies the repo to a temp dir, reintroduces each specific failure that actually
 * shipped to production, and asserts the gate rejects every one of them.
 *
 * Run: node tools/verify-data.test.js   (exit 0 = the gate has teeth)
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

function stage() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sifr-gate-'));
  fs.cpSync(ROOT, dir, {
    recursive: true,
    filter: (src) => !/(^|\/)(\.git|node_modules)(\/|$)/.test(src),
  });
  return dir;
}

function gatePasses(dir) {
  try {
    execFileSync('node', [path.join(dir, 'tools', 'verify-data.js')], { stdio: 'pipe' });
    return true;
  } catch (_) {
    return false;
  }
}

function edit(dir, file, fn) {
  const f = path.join(dir, file);
  fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8')));
}

const cases = [
  // Capability claims, the wrong citation and the fake "live" flicker, removed 17 Dec 2026.
  {
    name: 'claims: "soil and geospatial data" back in the homepage hero',
    mutate: (d) => edit(d, 'index.html', (t) => t.replace('project tracking, and policy intelligence for carbon across', 'project tracking, and soil and geospatial data for carbon across')),
  },
  {
    name: 'claims: satellite-derived soil carbon service card',
    mutate: (d) => edit(d, 'index.html', (t) => t.replace('<title>', '<!-- Satellite-derived soil organic carbon and vegetation data -->\n<title>')),
  },
  {
    name: 'claims: Geospatial tab row "Sentinel-2 + field"',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('<strong style="color:var(--accent-gold)">No geospatial data published.</strong>', '<table><tr><td>Soil organic carbon</td><td>Sentinel-2 + field</td></tr></table>')),
  },
  {
    name: 'claims: "MRV-grade" data products',
    mutate: (d) => edit(d, 'methodology.html', (t) => t.replace('<title>', '<!-- pixel-level uncertainty for MRV-grade data products -->\n<title>')),
  },
  {
    name: 'claims: Arabic "soil and remote sensing data"',
    mutate: (d) => edit(d, 'ar.html', (t) => t.replace('ومعلومات السياسات في مكان واحد.', 'ومعلومات السياسات، وبيانات التربة والاستشعار عن بُعد في مكان واحد.')),
  },
  {
    name: 'citation: dryland rate cited to Lal (2004) again',
    mutate: (d) => edit(d, 'methodology.html', (t) => t.replace('<title>', '<!-- per Lal (2004) -->\n<title>')),
  },
  {
    name: 'citation: "0.1 to 0.5 tonnes" rate restored',
    mutate: (d) => edit(d, 'index.html', (t) => t.replace('roughly <strong>0.05 to 0.5 tonnes', 'roughly <strong>0.1 to 0.5 tonnes')),
  },
  {
    name: 'fake live activity: random flicker on market tiles',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('</body>', '<script>setInterval(()=>{ if (Math.random() > 0.8) {} }, 2000);</script>\n</body>')),
  },
  {
    name: 'unsourced price row (the original "~3x CCP premium")',
    mutate: (d) => edit(d, 'market-data.js', (t) => t.replace(
      /(\n\s*\{ sym:"NBS-ARR")/,
      '\n    { sym:"CCP-PREM", label:"CCP-labelled premium", value:"~3x", change:"▲", dir:"up", basis:"2026 market reporting", asof:"2026" },$1')),
  },
  {
    name: 'price row with a src but a banned basis phrase',
    mutate: (d) => edit(d, 'market-data.js', (t) => t.replace('basis:"EM SOVCM 2025", asof:"2024"', 'basis:"class estimate", asof:"2024"')),
  },
  {
    name: 'price row with no src URL at all',
    mutate: (d) => edit(d, 'market-data.js', (t) => t.replace(/, src:"https:\/\/www\.ecosystemmarketplace[^"]*"/, '')),
  },
  {
    name: 'republishing an Argus / Platts price',
    mutate: (d) => edit(d, 'market-data.js', (t) => t.replace('basis:"EM SOVCM 2025"', 'basis:"Argus assessment"')),
  },
  {
    name: 'resurrected fabricated project (Qassim Soil Restoration)',
    mutate: (d) => edit(d, 'index.html', (t) => t.replace('<title>', '<!-- Qassim Soil Restoration -->\n<title>')),
  },
  {
    name: 'unregistered project claiming a registry standard',
    mutate: (d) => edit(d, 'projects-data.js', (t) => t.replace(
      'id:"alula", name:"AlUla Landscape Restoration"', 'id:"alula", name:"AlUla Landscape Restoration"')
      .replace('std:"Not registered", methodology:"n/a",\n    registry:"Not a registered carbon project"',
               'std:"Verra VCS", methodology:"VM0042",\n    registry:"Not a registered carbon project"')),
  },
  {
    name: 'project carrying an indicative price',
    mutate: (d) => edit(d, 'projects-data.js', (t) => t.replace('price:"Not listed", priceUnit:"no public price"', 'price:"$28.90", priceUnit:"indicative ref / tCO₂e"')),
  },
  {
    name: 'project with no `registered` flag',
    mutate: (d) => edit(d, 'projects-data.js', (t) => t.replace(/\n\s*registered:false,/, '')),
  },
  {
    name: 'false capability claim (Sifr measures soil carbon)',
    mutate: (d) => edit(d, 'index.html', (t) => t.replace('<p>Sifr does not measure soil carbon.', '<p>Sifr tracks soil organic carbon using Sentinel-2 satellite data.')),
  },
  {
    name: 'fabricated measured SOC stock (42.8 tC/ha)',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('<tbody id="projRows">', '<tbody id="projRows"><tr><td>42.8 tC/ha</td></tr>')),
  },
  {
    name: 'price hardcoded into index.html instead of read from market-data.js',
    mutate: (d) => edit(d, 'index.html', (t) => t.replace('<div id="homeRefPrices"></div>', '<div class="price-row"><span class="pr-sym">NBS-ARR</span><span class="pr-price">$24.00</span></div>')),
  },
  {
    name: 'index.html stops loading market-data.js',
    mutate: (d) => edit(d, 'index.html', (t) => t.replace('<script src="market-data.js"></script>\n', '')),
  },
  {
    name: 'news item with no source URL',
    mutate: (d) => edit(d, 'news-data.js', (t) => t.replace(/url:"https?:\/\/[^"]+"/, 'url:""')),
  },
  {
    name: 'compliance timeline item with no source',
    mutate: (d) => edit(d, 'compliance-data.js', (t) => t.replace('source:"https://uaelegislation.gov.ae/en/legislations/2558"', 'source:""')),
  },
  {
    name: 'standards item with no source URL',
    mutate: (d) => edit(d, 'standards-data.js', (t) => t.replace(/url: "https:\/\/icvcm\.org[^"]*"/, 'url: ""')),
  },
  {
    name: 'stale $107.5M market size reintroduced into prose',
    mutate: (d) => edit(d, 'research.html', (t) => t.replace('$173.2 million in 2025', '$107.5 million in 2023')),
  },
  {
    name: 'stale "44 Mtpa by 2035" attributed to the Jubail hub',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('<body', '<!-- 44 Mtpa by 2035 --><body')),
  },
  {
    name: 'broken JSON-LD in research.html',
    mutate: (d) => edit(d, 'research.html', (t) => t.replace('{"@type":"Question"', '{"@type":Question', 1)),
  },
  // The dashboard soil panel removed on 17 Dec 2026. One case per pattern, so each rule
  // is shown to work on its own and not only because a neighbour fired.
  {
    name: 'soil panel: "Total SOC Monitored" label',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('    <!-- News Feed -->', '    <div class="soil-m-label">Total SOC Monitored</div>\n    <!-- News Feed -->')),
  },
  {
    name: 'soil panel: 8.4M headline in a plain stat tile',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('    <!-- News Feed -->', '    <div class="stat-value">8.4M</div>\n    <!-- News Feed -->')),
  },
  {
    name: 'soil panel: "across 14 countries" on the Arabic homepage',
    mutate: (d) => edit(d, 'ar.html', (t) => t.replace('<title>', '<!-- tCO2e across 14 countries -->\n<title>')),
  },
  {
    name: 'soil panel: "Tracked pipeline by country" heading',
    mutate: (d) => edit(d, 'index.html', (t) => t.replace('<title>', '<!-- Tracked pipeline by country -->\n<title>')),
  },
  {
    name: 'soil panel: per-country tonnage in a progress row (Saudi Arabia 3.2M)',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('    <!-- News Feed -->', '    <div class="prog-header"><span class="prog-name">Saudi Arabia</span><span class="prog-val">3.2M tCO₂e</span></div>\n    <!-- News Feed -->')),
  },
  {
    name: 'soil panel: NDVI reading in a table cell',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('    <!-- News Feed -->', '    <table><tr><td>NDVI</td><td>0.42</td></tr></table>\n    <!-- News Feed -->')),
  },
  {
    name: 'soil panel: hardcoded figure in a geo cell',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('    <!-- News Feed -->', '    <div class="geo-cell-val" style="color:red">0.1-0.5</div>\n    <!-- News Feed -->')),
  },
  {
    name: 'soil panel: "MENA carbon market interest" chart title',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('    <!-- News Feed -->', '    <div class="chart-title">MENA carbon market interest</div>\n    <!-- News Feed -->')),
  },
  {
    name: 'soil panel: bar chart with hand-typed heights',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('    <!-- News Feed -->', '    <div class="bar" style="height:30%"></div>\n    <!-- News Feed -->')),
  },
  {
    name: 'soil panel: "MENA Deep Intelligence" header',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('    <!-- News Feed -->', '    <div class="soil-sub">MENA DEEP INTELLIGENCE</div>\n    <!-- News Feed -->')),
  },
  {
    name: 'soil panel: SOIL-AE price array in a script',
    mutate: (d) => edit(d, 'dashboard.html', (t) => t.replace('</body>', "<script>const prices = [{el: null, base: 24.80, sym: 'SOIL-AE'}];</script>\n</body>")),
  },
  {
    name: 'soil panel: VCS-MENA price symbol',
    mutate: (d) => edit(d, 'market-data.js', (t) => t + '\n// sym:"VCS-MENA"\n'),
  },
];

// Baseline: the real repo must pass, otherwise every result below is meaningless.
const clean = stage();
if (!gatePasses(clean)) {
  console.error('\nSELF-TEST ABORTED: the gate fails on the unmodified repo. Fix the data first.\n');
  fs.rmSync(clean, { recursive: true, force: true });
  process.exit(1);
}
fs.rmSync(clean, { recursive: true, force: true });

let escaped = 0;
console.log('\nGate self-test: each case reintroduces a real failure and must be caught.\n');

for (const c of cases) {
  const dir = stage();
  let caught;
  try {
    c.mutate(dir);
    caught = !gatePasses(dir);
  } catch (e) {
    console.error(`  ? ${c.name} -- mutation could not be applied (${e.message}). Treating as ESCAPED.`);
    caught = false;
  }
  fs.rmSync(dir, { recursive: true, force: true });

  if (caught) {
    console.log(`  caught   ${c.name}`);
  } else {
    escaped += 1;
    console.error(`  ESCAPED  ${c.name}`);
  }
}

if (escaped) {
  console.error(`\n${escaped} of ${cases.length} fabrications slipped past the gate. The gate is not trustworthy.\n`);
  process.exit(1);
}

console.log(`\nAll ${cases.length} fabrications caught. The gate has teeth.`);
console.log('It still cannot detect a plausible, well-formed lie with a real-looking URL.');
console.log('Only checking the source can do that.\n');
process.exit(0);
