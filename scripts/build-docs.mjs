#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITE_ROOT = path.resolve(__dirname, '..');
const GUIDES_PATH = path.join(SITE_ROOT, 'data', 'tool-guides.json');
const CATALOG_PATH = path.join(SITE_ROOT, 'data', 'catalog.json');
const INDEX_HTML_PATH = path.join(SITE_ROOT, 'index.html');
const CORE_MANIFEST_PATH = path.resolve(SITE_ROOT, '..', 'dvot', 'tools', 'manifest.json');

const SITE_ORIGIN = 'https://dataverseopentools.github.io';
const GITHUB_DVOT_BLOB = 'https://github.com/DataverseOpenTools/dvot/blob/main';
const FAVICON_TAG = `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%2316213e'/%3E%3Cstop offset='100%25' stop-color='%230078d4'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='14' fill='url(%23g)'/%3E%3Cpath d='M36 8L14 36h15l-3 20 24-28H35z' fill='%2360b4ff' stroke='%23ffffff' stroke-width='2' stroke-linejoin='round'/%3E%3C/svg%3E" />`;

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInline(s) {
  let out = esc(s);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return out;
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function loadCatalog() {
  if (fs.existsSync(CORE_MANIFEST_PATH)) {
    const manifest = JSON.parse(fs.readFileSync(CORE_MANIFEST_PATH, 'utf8'));
    const catalog = manifest.map(m => ({
      id: m.id,
      wrName: m.wrName,
      file: `tools/${m.wrName}`,
      name: m.name,
      icon: m.icon || '🔧',
      category: m.category || 'General',
      version: m.version || '1.0.0',
      sizeBytes: m.sizeBytes || 0,
      description: m.description || ''
    }));
    fs.writeFileSync(CATALOG_PATH, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
    return catalog;
  }
  if (fs.existsSync(CATALOG_PATH)) {
    return JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  }
  const idxHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const match = idxHtml.match(/let TOOLS = (\[[\s\S]*?\n\s{4}\]);/);
  assert(match, 'Unable to find TOOLS catalog in manifest, data/catalog.json, or index.html');
  return vm.runInNewContext(match[1]).map(t => ({
    ...t,
    wrName: t.file.replace(/^tools\//, '')
  }));
}

const SHARED_CSS = `
    :root {
      --bg: #f5f7fb;
      --bg-elev: #ffffff;
      --bg-muted: #eef2f8;
      --text: #162032;
      --text-sec: #526077;
      --border: #dce3ee;
      --brand: #0078d4;
      --brand-hover: #005a9e;
      --brand-soft: rgba(0, 120, 212, 0.1);
      --accent: #0f766e;
      --accent-soft: rgba(15, 118, 110, 0.12);
      --warn: #b45309;
      --warn-soft: rgba(217, 119, 6, 0.12);
      --code-bg: #111827;
      --code-fg: #e5edf8;
      --shadow-sm: 0 1px 3px rgba(15, 23, 42, 0.06);
      --shadow-md: 0 10px 30px rgba(15, 23, 42, 0.08);
    }
    [data-theme="dark"] {
      --bg: #0e141f;
      --bg-elev: #151e2e;
      --bg-muted: #1b273b;
      --text: #eaf0f8;
      --text-sec: #9fb0c7;
      --border: #27364e;
      --brand: #4aa3f3;
      --brand-hover: #6cb8ff;
      --brand-soft: rgba(74, 163, 243, 0.15);
      --accent: #2dd4bf;
      --accent-soft: rgba(45, 212, 191, 0.14);
      --warn: #fbbf24;
      --warn-soft: rgba(251, 191, 36, 0.14);
      --code-bg: #0a0f18;
      --code-fg: #dbe6f5;
      --shadow-sm: 0 1px 3px rgba(0, 0, 0, 0.35);
      --shadow-md: 0 12px 32px rgba(0, 0, 0, 0.45);
    }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html { scroll-behavior: smooth; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      background: var(--bg); color: var(--text); line-height: 1.6;
      -webkit-font-smoothing: antialiased;
    }
    a { color: var(--brand); text-decoration: none; }
    a:hover { text-decoration: underline; }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.9em; padding: 1px 5px; border-radius: 5px;
      background: var(--bg-muted); border: 1px solid var(--border);
    }
    .container { max-width: 1060px; margin: 0 auto; padding: 0 22px; }

    /* Navbar */
    .nav {
      position: sticky; top: 0; z-index: 50;
      background: color-mix(in srgb, var(--bg-elev) 88%, transparent);
      backdrop-filter: blur(10px); border-bottom: 1px solid var(--border);
    }
    .nav-inner { display: flex; align-items: center; justify-content: space-between; gap: 16px; height: 62px; }
    .brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 700; font-size: 16px; color: var(--text); }
    .brand:hover { text-decoration: none; }
    .brand-icon {
      width: 32px; height: 32px; border-radius: 8px;
      background: linear-gradient(135deg, #0078d4, #0f766e);
      color: #fff; display: grid; place-items: center; font-size: 17px;
      box-shadow: 0 4px 12px rgba(0, 120, 212, 0.25);
    }
    .nav-links { display: flex; align-items: center; gap: 18px; font-size: 13.5px; font-weight: 500; }
    .nav-links a { color: var(--text-sec); }
    .nav-links a:hover, .nav-links a.active { color: var(--text); text-decoration: none; }
    .nav-actions { display: flex; align-items: center; gap: 10px; }

    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      border-radius: 8px; font-size: 13.5px; font-weight: 600;
      padding: 9px 15px; border: 1px solid var(--border);
      background: var(--bg-elev); color: var(--text);
      cursor: pointer; transition: transform 0.12s ease, border-color 0.15s ease;
    }
    .btn:hover { text-decoration: none; border-color: var(--brand); transform: translateY(-1px); }
    .btn-primary { background: var(--brand); color: #fff; border-color: var(--brand); box-shadow: 0 6px 18px rgba(0, 120, 212, 0.24); }
    .btn-primary:hover { background: var(--brand-hover); border-color: var(--brand-hover); color: #fff; }
    .btn-sm { padding: 6px 11px; font-size: 12.5px; border-radius: 6px; }
    .icon-btn { width: 36px; height: 36px; padding: 0; font-size: 16px; }

    /* Breadcrumb */
    .crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px; color: var(--text-sec); margin: 22px 0 14px; }
    .crumbs span.sep { opacity: 0.5; }

    /* Header hero */
    .guide-hero {
      background: var(--bg-elev); border: 1px solid var(--border);
      border-radius: 14px; padding: 24px 26px; box-shadow: var(--shadow-sm);
    }
    .hero-top { display: flex; align-items: flex-start; gap: 16px; }
    .tool-hero-ico {
      width: 54px; height: 54px; border-radius: 13px;
      background: var(--brand-soft); border: 1px solid var(--border);
      display: grid; place-items: center; font-size: 28px; flex-shrink: 0;
    }
    .meta-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 8px; }
    .badge {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600;
      background: var(--bg-muted); border: 1px solid var(--border); color: var(--text-sec);
    }
    .badge-brand { background: var(--brand-soft); border-color: transparent; color: var(--brand); }
    .badge-safe { background: var(--accent-soft); border-color: transparent; color: var(--accent); }
    .badge-write { background: var(--warn-soft); border-color: transparent; color: var(--warn); }
    h1 { font-size: clamp(24px, 3.2vw, 34px); font-weight: 800; letter-spacing: -0.02em; line-height: 1.2; margin-bottom: 10px; }
    .lead { font-size: 15.5px; color: var(--text-sec); max-width: 820px; }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }

    /* Jump bar */
    .jump-bar {
      display: flex; flex-wrap: wrap; gap: 8px; margin: 18px 0;
    }
    .jump-link {
      font-size: 12.5px; font-weight: 600; padding: 5px 11px; border-radius: 999px;
      background: var(--bg-elev); border: 1px solid var(--border); color: var(--text-sec);
    }
    .jump-link:hover { color: var(--text); border-color: var(--brand); text-decoration: none; }

    /* Content cards */
    .guide-grid { display: grid; grid-template-columns: 1fr; gap: 18px; margin-bottom: 28px; }
    .card {
      background: var(--bg-elev); border: 1px solid var(--border);
      border-radius: 12px; padding: 22px 24px; box-shadow: var(--shadow-sm);
    }
    .card h2 { font-size: 18px; font-weight: 750; margin-bottom: 12px; display: flex; align-items: center; gap: 8px; }
    .step-list { list-style: none; display: flex; flex-direction: column; gap: 12px; counter-reset: step; }
    .step-list li {
      counter-increment: step; display: flex; align-items: flex-start; gap: 12px;
      padding: 12px 14px; border-radius: 9px; background: var(--bg); border: 1px solid var(--border);
    }
    .step-list li::before {
      content: counter(step); width: 26px; height: 26px; border-radius: 50%;
      background: var(--brand); color: #fff; font-size: 12.5px; font-weight: 700;
      display: grid; place-items: center; flex-shrink: 0; margin-top: 1px;
    }
    .bullet-list { padding-left: 20px; display: flex; flex-direction: column; gap: 8px; }
    .bullet-list li { color: var(--text); }
    .security-box {
      padding: 14px 16px; border-radius: 9px;
      background: var(--bg); border-left: 4px solid var(--accent);
      border-top: 1px solid var(--border); border-right: 1px solid var(--border); border-bottom: 1px solid var(--border);
    }
    .security-box.write { border-left-color: var(--warn); }

    .related-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
    .rel-card {
      display: flex; flex-direction: column; gap: 6px; padding: 14px;
      border-radius: 10px; background: var(--bg); border: 1px solid var(--border); color: var(--text);
    }
    .rel-card:hover { border-color: var(--brand); text-decoration: none; }
    .rel-title { font-weight: 700; font-size: 14.5px; display: flex; align-items: center; gap: 7px; }
    .rel-desc { font-size: 12.5px; color: var(--text-sec); }

    .pager { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 12px 0 36px; }
    footer { padding: 28px 0; border-top: 1px solid var(--border); font-size: 13px; color: var(--text-sec); }
    .footer-inner { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; justify-content: space-between; }
    .footer-links { display: flex; flex-wrap: wrap; gap: 16px; }

    @media (max-width: 780px) {
      .nav-links { display: none; }
      .hero-top { flex-direction: column; }
    }
`;

const THEME_AND_CORE_SCRIPT = `
  <script>
    const CORE_BASE = (() => {
      const qp = new URLSearchParams(location.search).get('core');
      if (qp) return qp.replace(/\\/+$/, '');
      if (location.hostname.endsWith('.github.io')) return '/dvot';
      if (location.port === '8787') return '';
      return 'https://dataverseopentools.github.io/dvot';
    })();
    function coreUrl(rel) {
      const clean = String(rel || '').replace(/^\\/+/, '');
      return CORE_BASE ? CORE_BASE + '/' + clean : clean;
    }
    document.querySelectorAll('[data-core-href]').forEach(el => {
      el.setAttribute('href', coreUrl(el.dataset.coreHref));
    });

    const themeBtn = document.getElementById('theme-toggle');
    function applyTheme(theme) {
      document.documentElement.setAttribute('data-theme', theme);
      if (themeBtn) themeBtn.textContent = theme === 'dark' ? '☀️' : '🌙';
      try { localStorage.setItem('dvopentools::homeTheme', theme); } catch {}
    }
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        applyTheme(next);
      });
    }
    try {
      const saved = localStorage.getItem('dvopentools::homeTheme');
      if (saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        applyTheme('dark');
      }
    } catch {}
  </script>
`;

function renderNav(prefixToRoot, activeKey) {
  return `
  <header class="nav">
    <div class="container nav-inner">
      <a href="${prefixToRoot}" class="brand">
        <span class="brand-icon">⚡</span>
        <span>DV Open Tools</span>
      </a>
      <nav class="nav-links">
        <a href="${prefixToRoot}#how-it-works">How It Works</a>
        <a href="${prefixToRoot}#tools">Tools Catalog</a>
        <a href="${prefixToRoot}guides/" class="${activeKey === 'guides' ? 'active' : ''}">Tool Guides</a>
        <a href="${GITHUB_DVOT_BLOB}/DV-Open-Tools-Developer-Guide.md" target="_blank" rel="noopener">Developer Guide</a>
        <a href="${GITHUB_DVOT_BLOB}/tools/dvot_template.html" target="_blank" rel="noopener">Tool Template</a>
      </nav>
      <div class="nav-actions">
        <button id="theme-toggle" class="btn icon-btn" title="Toggle light/dark theme" aria-label="Toggle theme">🌙</button>
        <a href="https://dataverseopentools.github.io/dvot/dvot_host.html" data-core-href="dvot_host.html" class="btn btn-primary">Open Host →</a>
      </div>
    </div>
  </header>`;
}

function renderFooter(prefixToRoot) {
  return `
  <footer>
    <div class="container footer-inner">
      <div>⚡ <strong>DV Open Tools</strong> · Zero-dependency open workbench for Dataverse</div>
      <div class="footer-links">
        <a href="${prefixToRoot}guides/">All Tool Guides</a>
        <a href="https://dataverseopentools.github.io/dvot/dvot_host.html" data-core-href="dvot_host.html">Host Workbench</a>
        <a href="${GITHUB_DVOT_BLOB}/tools/dvot_template.html" target="_blank" rel="noopener">Tool Template</a>
        <a href="${GITHUB_DVOT_BLOB}/dev-server/README.md" target="_blank" rel="noopener">Local Proxy Servers</a>
        <a href="${GITHUB_DVOT_BLOB}/DV-Open-Tools-Developer-Guide.md" target="_blank" rel="noopener">Developer Guide</a>
        <a href="https://github.com/DataverseOpenTools/dvot" target="_blank" rel="noopener">GitHub Repo</a>
      </div>
    </div>
  </footer>`;
}

function buildToolPage(tool, guide, index, orderedTools, byId) {
  const prev = index > 0 ? orderedTools[index - 1] : null;
  const next = index < orderedTools.length - 1 ? orderedTools[index + 1] : null;
  const isReadOnly = guide.securityMode === 'Read-Only';
  const sizeLabel = formatBytes(tool.sizeBytes);
  const canonicalUrl = `${SITE_ORIGIN}/tools/${tool.id}/`;
  const launchRel = `dvot_host.html?tool=${encodeURIComponent(tool.id)}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: `${tool.name} — DV Open Tools`,
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'Web Browser',
        softwareVersion: tool.version,
        description: tool.description,
        url: canonicalUrl,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Tool Guides', item: `${SITE_ORIGIN}/guides/` },
          { '@type': 'ListItem', position: 3, name: tool.name, item: canonicalUrl }
        ]
      }
    ]
  };

  const relatedCards = (guide.related || [])
    .map(rid => byId.get(rid))
    .filter(Boolean)
    .map(rt => `
      <a class="rel-card" href="../${esc(rt.id)}/">
        <div class="rel-title"><span>${rt.icon}</span><span>${esc(rt.name)}</span></div>
        <div class="rel-desc">${esc(rt.description)}</div>
      </a>`)
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(tool.name)} — Dataverse User Guide | DV Open Tools</title>
  ${FAVICON_TAG}
  <meta name="description" content="${esc(tool.description)}" />
  <link rel="canonical" href="${canonicalUrl}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="${esc(tool.name)} — Dataverse User Guide | DV Open Tools" />
  <meta property="og:description" content="${esc(tool.description)}" />
  <meta property="og:url" content="${canonicalUrl}" />
  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
  <style>${SHARED_CSS}</style>
</head>
<body>
  ${renderNav('../../', 'guides')}

  <main class="container">
    <nav class="crumbs" aria-label="Breadcrumb">
      <a href="../../">Home</a><span class="sep">/</span>
      <a href="../../guides/">Tool Guides</a><span class="sep">/</span>
      <span>${esc(tool.category)}</span><span class="sep">/</span>
      <strong>${esc(tool.name)}</strong>
    </nav>

    <section class="guide-hero">
      <div class="hero-top">
        <div class="tool-hero-ico">${tool.icon}</div>
        <div>
          <div class="meta-row">
            <span class="badge badge-brand">${esc(tool.category)}</span>
            <span class="badge ${isReadOnly ? 'badge-safe' : 'badge-write'}">${isReadOnly ? '🟢' : '🟡'} ${esc(guide.securityMode)}</span>
            <span class="badge"><code>${esc(tool.wrName)}</code> · v${esc(tool.version)} · ${esc(sizeLabel)}</span>
          </div>
          <h1>${esc(tool.name)} User Guide</h1>
          <p class="lead">${renderInline(guide.summary)}</p>
          <div class="hero-actions">
            <a href="https://dataverseopentools.github.io/dvot/${launchRel}" data-core-href="${launchRel}" class="btn btn-primary">🚀 Open in Workbench →</a>
            <a href="https://dataverseopentools.github.io/dvot/${esc(tool.file)}" data-core-href="${esc(tool.file)}" download="${esc(tool.wrName)}" class="btn">⬇ Download ${esc(tool.wrName)} (${esc(sizeLabel)})</a>
            <a href="${GITHUB_DVOT_BLOB}/${esc(tool.file)}" target="_blank" rel="noopener" class="btn">View Source on GitHub</a>
          </div>
        </div>
      </div>
    </section>

    <div class="jump-bar">
      <a class="jump-link" href="#prerequisites">Prerequisites</a>
      <a class="jump-link" href="#steps">Step-by-Step</a>
      <a class="jump-link" href="#features">Key Features</a>
      <a class="jump-link" href="#security">Security &amp; Permissions</a>
      <a class="jump-link" href="#tips">Tips &amp; Troubleshooting</a>
      <a class="jump-link" href="#related">Related Tools</a>
    </div>

    <div class="guide-grid">
      <section id="prerequisites" class="card">
        <h2>🔑 Prerequisites &amp; Dataverse Privileges</h2>
        <ul class="bullet-list">
          ${guide.prerequisites.map(p => `<li>${renderInline(p)}</li>`).join('\n          ')}
        </ul>
      </section>

      <section id="steps" class="card">
        <h2>🧭 Step-by-Step Usage</h2>
        <ol class="step-list">
          ${guide.steps.map(s => `<li><div>${renderInline(s)}</div></li>`).join('\n          ')}
        </ol>
      </section>

      <section id="features" class="card">
        <h2>✨ Key Features &amp; Controls</h2>
        <ul class="bullet-list">
          ${guide.features.map(f => `<li>${renderInline(f)}</li>`).join('\n          ')}
        </ul>
      </section>

      <section id="security" class="card">
        <h2>🛡️ Security Gateway &amp; Write Safety</h2>
        <div class="security-box${isReadOnly ? '' : ' write'}">
          <strong>${esc(guide.securityMode)}:</strong> ${renderInline(guide.securityNote)}
        </div>
      </section>

      <section id="tips" class="card">
        <h2>💡 Tips &amp; Troubleshooting</h2>
        <ul class="bullet-list">
          ${guide.tips.map(t => `<li>${renderInline(t)}</li>`).join('\n          ')}
        </ul>
      </section>

      <section id="related" class="card">
        <h2>🔗 Related Tools</h2>
        <div class="related-grid">
          ${relatedCards}
        </div>
      </section>
    </div>

    <div class="pager">
      <div>${prev ? `<a class="btn" href="../${esc(prev.id)}/">← ${prev.icon} ${esc(prev.name)}</a>` : '<a class="btn" href="../../guides/">← All Tool Guides</a>'}</div>
      <div>${next ? `<a class="btn" href="../${esc(next.id)}/">${next.icon} ${esc(next.name)} →</a>` : '<a class="btn" href="../../guides/">All Tool Guides →</a>'}</div>
    </div>
  </main>

  ${renderFooter('../../')}
  ${THEME_AND_CORE_SCRIPT}
</body>
</html>
`;
  const scripts = [...html.matchAll(/<script(?![^>]*type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  for (const s of scripts) new vm.Script(s, { filename: `tools/${tool.id}/index.html` });
  return html;
}

function buildGuidesIndex(orderedTools, guides) {
  const categories = ['All', ...new Set(orderedTools.map(t => t.category))];
  const cardsHtml = orderedTools.map(t => {
    const g = guides[t.id];
    const isReadOnly = g.securityMode === 'Read-Only';
    const launchRel = `dvot_host.html?tool=${encodeURIComponent(t.id)}`;
    return `
      <article class="card guide-card" data-cat="${esc(t.category)}" data-mode="${isReadOnly ? 'read' : 'write'}" data-search="${esc(`${t.name} ${t.category} ${t.description} ${g.summary} ${t.wrName}`.toLowerCase())}">
        <div class="meta-row" style="justify-content:space-between;">
          <div style="display:flex;align-items:center;gap:8px;">
            <span style="font-size:22px;">${t.icon}</span>
            <h2 style="font-size:16px;margin:0;">${esc(t.name)}</h2>
          </div>
          <span class="badge ${isReadOnly ? 'badge-safe' : 'badge-write'}">${esc(g.securityMode)}</span>
        </div>
        <div class="meta-row" style="margin-top:8px;">
          <span class="badge badge-brand">${esc(t.category)}</span>
          <span class="badge"><code>${esc(t.wrName)}</code></span>
        </div>
        <p style="font-size:13.5px;color:var(--text-sec);margin:8px 0 14px;">${esc(t.description)}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <a class="btn btn-sm btn-primary" href="../tools/${esc(t.id)}/">📖 Read User Guide</a>
          <a class="btn btn-sm" href="https://dataverseopentools.github.io/dvot/${launchRel}" data-core-href="${launchRel}">Open Tool →</a>
        </div>
      </article>`;
  }).join('\n');

  const html = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tool User Guides (All ${orderedTools.length} Dataverse Tools) | DV Open Tools</title>
  ${FAVICON_TAG}
  <meta name="description" content="Complete user guides, required Dataverse privileges, step-by-step instructions, and Security Gateway notes for all ${orderedTools.length} DV Open Tools." />
  <link rel="canonical" href="${SITE_ORIGIN}/guides/" />
  <style>
    ${SHARED_CSS}
    .guides-toolbar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; margin: 20px 0 16px; }
    .search-box { flex: 1; min-width: 240px; max-width: 380px; padding: 9px 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-elev); color: var(--text); font-size: 13.5px; outline: none; }
    .search-box:focus { border-color: var(--brand); }
    .pill-group { display: flex; flex-wrap: wrap; gap: 6px; }
    .cat-btn { padding: 6px 11px; border-radius: 999px; font-size: 12.5px; font-weight: 600; border: 1px solid var(--border); background: var(--bg-elev); color: var(--text-sec); cursor: pointer; }
    .cat-btn.active { background: var(--brand); border-color: var(--brand); color: #fff; }
    .guides-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(305px, 1fr)); gap: 16px; margin-bottom: 36px; }
    .guide-card { display: flex; flex-direction: column; justify-content: space-between; padding: 18px; }
    .guide-card.hidden { display: none; }
  </style>
</head>
<body>
  ${renderNav('../', 'guides')}

  <main class="container">
    <nav class="crumbs" aria-label="Breadcrumb">
      <a href="../">Home</a><span class="sep">/</span>
      <strong>Tool Guides (${orderedTools.length})</strong>
    </nav>

    <section class="guide-hero">
      <h1>Dataverse Open Tools — User Guides</h1>
      <p class="lead">Step-by-step documentation, required Dataverse security privileges, Security Gateway notes, and troubleshooting tips for all ${orderedTools.length} single-file tools.</p>
    </section>

    <div class="guides-toolbar">
      <input id="guide-search" class="search-box" type="search" placeholder="Search ${orderedTools.length} tool guides by name, API, or keyword…" />
      <div class="pill-group" id="guide-cats">
        ${categories.map((c, idx) => `<button type="button" class="cat-btn${idx === 0 ? ' active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('\n        ')}
      </div>
    </div>

    <div class="guides-grid" id="guides-grid">
      ${cardsHtml}
    </div>
  </main>

  ${renderFooter('../')}
  ${THEME_AND_CORE_SCRIPT}
  <script>
    (function () {
      let activeCat = 'All';
      const searchEl = document.getElementById('guide-search');
      const cards = [...document.querySelectorAll('.guide-card')];
      function applyFilters() {
        const q = (searchEl.value || '').trim().toLowerCase();
        for (const c of cards) {
          const catOk = activeCat === 'All' || c.dataset.cat === activeCat;
          const qOk = !q || (c.dataset.search || '').includes(q);
          c.classList.toggle('hidden', !(catOk && qOk));
        }
      }
      searchEl.addEventListener('input', applyFilters);
      document.querySelectorAll('#guide-cats .cat-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          activeCat = btn.dataset.cat;
          document.querySelectorAll('#guide-cats .cat-btn').forEach(b => b.classList.toggle('active', b === btn));
          applyFilters();
        });
      });
    })();
  </script>
</body>
</html>
`;
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  for (const s of scripts) new vm.Script(s, { filename: 'guides/index.html' });
  return html;
}

function buildSitemap(orderedTools) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${SITE_ORIGIN}/`, priority: '1.0', changefreq: 'weekly' },
    { loc: `${SITE_ORIGIN}/guides/`, priority: '0.9', changefreq: 'weekly' },
    ...orderedTools.map(t => ({ loc: `${SITE_ORIGIN}/tools/${t.id}/`, priority: '0.8', changefreq: 'monthly' }))
  ];
  const entries = urls.map(u => `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

function main() {
  const catalog = loadCatalog();
  const guides = JSON.parse(fs.readFileSync(GUIDES_PATH, 'utf8'));
  const orderedTools = [...catalog].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  const byId = new Map(orderedTools.map(t => [t.id, t]));

  for (const t of orderedTools) {
    assert(guides[t.id], `Missing guide entry in data/tool-guides.json for tool ID: ${t.id}`);
    const g = guides[t.id];
    assert(g.summary && Array.isArray(g.prerequisites) && Array.isArray(g.steps) && Array.isArray(g.features) && g.securityMode && g.securityNote && Array.isArray(g.tips), `Incomplete guide schema for ${t.id}`);
    for (const rid of g.related || []) {
      assert(byId.has(rid), `Unknown related tool ID "${rid}" referenced by "${t.id}"`);
    }
  }

  for (let i = 0; i < orderedTools.length; i++) {
    const tool = orderedTools[i];
    const outDir = path.join(SITE_ROOT, 'tools', tool.id);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), buildToolPage(tool, guides[tool.id], i, orderedTools, byId), 'utf8');
  }

  const guidesDir = path.join(SITE_ROOT, 'guides');
  fs.mkdirSync(guidesDir, { recursive: true });
  fs.writeFileSync(path.join(guidesDir, 'index.html'), buildGuidesIndex(orderedTools, guides), 'utf8');

  fs.writeFileSync(path.join(SITE_ROOT, 'sitemap.xml'), buildSitemap(orderedTools), 'utf8');

  console.log(`PASS: Built ${orderedTools.length} tool guide pages, guides/index.html, and sitemap.xml (${orderedTools.length + 2} URLs).`);
}

main();
