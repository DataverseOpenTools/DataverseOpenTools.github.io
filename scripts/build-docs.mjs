#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITE_ROOT = path.resolve(__dirname, '..');
const GUIDES_PATH = path.join(SITE_ROOT, 'data', 'tool-guides.json');
const CATALOG_PATH = path.join(SITE_ROOT, 'data', 'catalog.json');
const ANALYTICS_PATH = path.join(SITE_ROOT, 'data', 'analytics.json');
const INDEX_HTML_PATH = path.join(SITE_ROOT, 'index.html');
const CORE_MANIFEST_PATH = path.resolve(SITE_ROOT, '..', 'dvot', 'tools', 'manifest.json');
const CORE_SITE_META_PATH = path.resolve(SITE_ROOT, '..', 'dvot', 'tools', 'site-meta.json');

const SITE_ORIGIN = 'https://dataverseopentools.github.io';
const CORE_ORIGIN = 'https://dataverseopentools.github.io/dvot';
const GITHUB_DVOT_BLOB = 'https://github.com/DataverseOpenTools/dvot/blob/main';
const OG_IMAGE_URL = `${SITE_ORIGIN}/assets/og-cover.png`;
const FAVICON_TAG = `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%2316213e'/%3E%3Cstop offset='100%25' stop-color='%230078d4'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='14' fill='url(%23g)'/%3E%3Cpath d='M36 8L14 36h15l-3 20 24-28H35z' fill='%2360b4ff' stroke='%23ffffff' stroke-width='2' stroke-linejoin='round'/%3E%3C/svg%3E" />`;

const CATEGORY_INFO = {
  Configuration: {
    slug: 'configuration',
    icon: '⚙️',
    headline: 'Dataverse Configuration, Apps, Views & Environment Variables Tools',
    summary: 'Inspect and manage Model-Driven Apps, SiteMaps, Environment Variables, User Settings, and cross-user Personal Views, Charts, and Dashboards in Microsoft Dataverse.'
  },
  Data: {
    slug: 'data',
    icon: '📊',
    headline: 'Dataverse Data Import, Bulk Operations & Storage Analysis Tools',
    summary: 'Inspect any hidden record fields, count rows across custom and standard tables, detect duplicates, import CSV/JSON records, analyze storage bloat, and execute safe bulk updates.'
  },
  Diagnostics: {
    slug: 'diagnostics',
    icon: '🕵️',
    headline: 'Dataverse Audit History, Plugin Traces & Automation Diagnostics Tools',
    summary: 'Trace multi-hop automation cascades, correlate Audits, Plugin Traces, Flow Runs, and System Jobs on a unified timeline, and map all automation per table.'
  },
  Extensibility: {
    slug: 'extensibility',
    icon: '🧩',
    headline: 'Dataverse Plugins, Custom APIs, Webhooks & Web Resource Tools',
    summary: 'Manage SDK Message Processing Steps, run Custom APIs and Actions, search or edit Web Resources inline, inspect Command Bar & Ribbon XML, and debug Webhooks.'
  },
  Flow: {
    slug: 'flow',
    icon: '🔄',
    headline: 'Power Automate Cloud Flow Diagnostics, Schedules & CodeView Tools',
    summary: 'Visualize Cloud Flow run calendars, decode Peek-Code/clientdata JSON with resolved labels and GUIDs, audit scheduled flow timelines, and detect broken Connection References.'
  },
  Metadata: {
    slug: 'metadata',
    icon: '📐',
    headline: 'Dataverse Schema Browser, ERD Diagram, FormXML & Translation Tools',
    summary: 'Explore EntityDefinitions and Global OptionSets, render pure-SVG ERD diagrams (or copy Mermaid), audit FormXML & ViewXML, and export multi-language labels.'
  },
  Query: {
    slug: 'query',
    icon: '🔍',
    headline: 'Dataverse FetchXML, SQL Query & OData Web API Tools',
    summary: 'Build FetchXML visually, execute FetchXML with paging-cookie pagination, run read-only T-SQL queries (?sql=), and test CRUD OData Web API requests with snippets.'
  },
  Security: {
    slug: 'security',
    icon: '🛡️',
    headline: 'Dataverse Security Role Matrix, Access Checker & Column Security Tools',
    summary: 'Diagnose effective record permissions via RetrievePrincipalAccess, compare Security Role privilege matrices side-by-side, manage Column Security Profiles, and explore Business Units & Queues.'
  },
  Solutions: {
    slug: 'solutions',
    icon: '📦',
    headline: 'Dataverse Solution Inspector, Missing Dependencies & Solution Layers Tools',
    summary: 'Inspect Managed vs. Active Unmanaged solution component layers, check delete blockers and missing dependencies, audit Solution History, and export solution ZIPs.'
  }
};

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripMd(s) {
  return String(s ?? '').replace(/`([^`]+)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').trim();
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

function categorySlug(cat) {
  return CATEGORY_INFO[cat]?.slug || String(cat || 'general').toLowerCase().replace(/[^a-z0-9]+/g, '-');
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

function loadAnalyticsConfig() {
  if (!fs.existsSync(ANALYTICS_PATH)) {
    return { provider: 'umami', scriptUrl: 'https://cloud.umami.is/script.js', websiteId: '', trackAllPages: true };
  }
  try {
    return JSON.parse(fs.readFileSync(ANALYTICS_PATH, 'utf8'));
  } catch {
    return { provider: 'umami', scriptUrl: 'https://cloud.umami.is/script.js', websiteId: '', trackAllPages: true };
  }
}

function renderAnalyticsTag(forceUpdates = false) {
  const cfg = loadAnalyticsConfig();
  const id = String(cfg?.websiteId || '').trim();
  const src = String(cfg?.scriptUrl || 'https://cloud.umami.is/script.js').trim();
  if (!id || !src) return '';
  if (!forceUpdates && cfg.trackAllPages === false) return '';
  return `<script defer src="${esc(src)}" data-website-id="${esc(id)}"></script>`;
}

function renderSeoMeta({ title, description, canonical, ogType = 'website', forceAnalytics = false }) {
  const umamiTag = renderAnalyticsTag(forceAnalytics);
  return `  <title>${esc(title)}</title>
  ${FAVICON_TAG}
  <meta name="description" content="${esc(description)}" />
  <meta name="robots" content="index, follow" />
  <meta name="theme-color" content="#0078d4" />
  <link rel="canonical" href="${esc(canonical)}" />
  <meta property="og:site_name" content="Dataverse Open Tools" />
  <meta property="og:type" content="${esc(ogType)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(canonical)}" />
  <meta property="og:image" content="${OG_IMAGE_URL}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${OG_IMAGE_URL}" />${umamiTag ? `\n  ${umamiTag}` : ''}`;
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
    .nav-links { display: flex; align-items: center; gap: 16px; font-size: 13.5px; font-weight: 500; flex-shrink: 0; }
    .nav-links a { color: var(--text-sec); }
    .nav-links a:hover, .nav-links a.active { color: var(--text); text-decoration: none; }
    .nav-search-wrap { position: relative; flex: 1; min-width: 140px; max-width: 270px; }
    .nav-search-input {
      width: 100%; padding: 7px 28px 7px 30px; border-radius: 8px;
      border: 1px solid var(--border); background: var(--bg); color: var(--text);
      font-size: 13px; outline: none; transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .nav-search-input:focus { border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-soft); }
    .nav-search-ico { position: absolute; left: 9px; top: 50%; transform: translateY(-50%); font-size: 13px; color: var(--text-sec); pointer-events: none; }
    .nav-search-kbd {
      position: absolute; right: 8px; top: 50%; transform: translateY(-50%);
      padding: 1px 5px; border-radius: 4px; font-size: 10.5px; font-family: ui-monospace, monospace;
      color: var(--text-sec); background: var(--bg-elev); border: 1px solid var(--border); pointer-events: none;
    }
    .nav-search-dropdown {
      position: absolute; top: calc(100% + 6px); left: 0; right: 0; min-width: 340px; max-width: 92vw;
      background: var(--bg-elev); border: 1px solid var(--border); border-radius: 10px;
      box-shadow: var(--shadow-md); overflow: hidden; z-index: 80;
    }
    .nav-search-item {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 9px 12px; border-bottom: 1px solid var(--border); font-size: 13px;
    }
    .nav-search-item:hover { background: var(--brand-soft); }
    .nav-search-main { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1; }
    .nav-search-title { font-weight: 600; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .nav-search-cat { font-size: 10.5px; font-weight: 600; padding: 1px 6px; border-radius: 999px; background: var(--brand-soft); color: var(--brand); flex-shrink: 0; }
    .nav-search-links { display: flex; gap: 6px; flex-shrink: 0; font-size: 11.5px; font-weight: 600; }
    .nav-search-foot {
      display: block; text-align: center; padding: 8px 12px; font-size: 12px; font-weight: 600;
      background: var(--bg); color: var(--brand);
    }
    .nav-actions { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }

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
    .jump-bar { display: flex; flex-wrap: wrap; gap: 8px; margin: 18px 0; }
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

    .related-grid, .guides-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; }
    .rel-card, .guide-card {
      display: flex; flex-direction: column; justify-content: space-between; gap: 8px; padding: 16px;
      border-radius: 10px; background: var(--bg-elev); border: 1px solid var(--border); color: var(--text);
    }
    .rel-card { background: var(--bg); }
    .rel-card:hover { border-color: var(--brand); text-decoration: none; }
    .rel-title { font-weight: 700; font-size: 14.5px; display: flex; align-items: center; gap: 7px; }
    .rel-desc { font-size: 12.5px; color: var(--text-sec); }

    .pager { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 12px 0 36px; }
    .callout {
      padding: 14px 16px; border-radius: 9px; margin: 12px 0;
      background: var(--bg); border: 1px solid var(--border); border-left: 4px solid var(--brand);
    }
    .callout.warn { border-left-color: var(--warn); background: var(--warn-soft); }
    .callout.tip { border-left-color: var(--accent); background: var(--accent-soft); }
    .callout strong { display: inline; }
    .setup-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin: 14px 0 4px; }
    .setup-card {
      background: var(--bg); border: 1px solid var(--border); border-radius: 10px;
      padding: 16px; display: flex; flex-direction: column; justify-content: space-between; gap: 10px;
    }
    .setup-card h3 { font-size: 15.5px; font-weight: 750; margin-bottom: 4px; }
    .setup-card p { font-size: 13px; color: var(--text-sec); }
    .code-block {
      position: relative; background: var(--code-bg); color: var(--code-fg);
      border-radius: 9px; padding: 12px 14px; margin: 10px 0; overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; line-height: 1.55;
    }
    .code-block pre { margin: 0; white-space: pre; }
    .code-block code { background: none; border: none; padding: 0; color: inherit; font-size: inherit; }
    .copy-mini {
      position: absolute; top: 8px; right: 8px;
      background: rgba(255,255,255,0.12); color: #fff; border: 1px solid rgba(255,255,255,0.2);
      border-radius: 5px; padding: 3px 8px; font-size: 11px; cursor: pointer; font-family: inherit;
    }
    .copy-mini:hover { background: rgba(255,255,255,0.22); }
    .doc-table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 13px; }
    .doc-table th, .doc-table td { border: 1px solid var(--border); padding: 9px 11px; text-align: left; vertical-align: top; }
    .doc-table th { background: var(--bg-muted); font-weight: 700; }
    .kbd-badge {
      display: inline-block; padding: 1px 6px; border-radius: 4px; font-size: 11.5px;
      font-family: ui-monospace, monospace; background: var(--bg-muted); border: 1px solid var(--border);
    }
    footer { padding: 28px 0; border-top: 1px solid var(--border); font-size: 13px; color: var(--text-sec); }
    .footer-inner { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; justify-content: space-between; }
    .footer-links { display: flex; flex-wrap: wrap; gap: 16px; }

    @media (max-width: 960px) {
      .nav-links { display: none; }
      .hero-top { flex-direction: column; }
      .setup-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 560px) {
      .brand-text, .nav-search-kbd { display: none; }
      .nav-search-dropdown { left: -40px; min-width: 280px; }
    }
`;

function renderThemeAndCoreScript(prefixToRoot) {
  return `
  <script src="${prefixToRoot}data/search-index.js"></script>
  <script>
    const CORE_BASE = (() => {
      const qp = new URLSearchParams(location.search).get('core');
      if (qp) return qp.replace(/\\/+$/, '');
      if (location.hostname.endsWith('.github.io')) return '/dvot';
      if (location.port === '8787') return '';
      return '${CORE_ORIGIN}';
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

    (function () {
      const navSearchEl = document.getElementById('nav-tool-search');
      const navDropEl = document.getElementById('nav-search-results');
      const rootPrefix = document.querySelector('header.nav')?.dataset.root ?? '${prefixToRoot}';
      const items = Array.isArray(window.__DVOT_TOOLS) ? window.__DVOT_TOOLS : [];
      const hEsc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      if (!navSearchEl || !navDropEl) return;

      function renderDrop() {
        const raw = navSearchEl.value.trim();
        const q = raw.toLowerCase();
        if (!q) { navDropEl.hidden = true; navDropEl.innerHTML = ''; return; }
        const matches = items.filter(t => (t.name + ' ' + t.category + ' ' + t.description + ' ' + t.id).toLowerCase().includes(q));
        if (!matches.length) {
          navDropEl.innerHTML = '<div class="nav-search-item"><span style="color:var(--text-sec);">No matching tools for "' + hEsc(raw) + '"</span></div>';
          navDropEl.hidden = false;
          return;
        }
        const rows = matches.slice(0, 8).map(t =>
          '<div class="nav-search-item" role="option">' +
            '<div class="nav-search-main">' +
              '<span>' + hEsc(t.icon || '🔧') + '</span>' +
              '<span class="nav-search-title" title="' + hEsc(t.name) + '">' + hEsc(t.name) + '</span>' +
              '<span class="nav-search-cat">' + hEsc(t.category) + '</span>' +
            '</div>' +
            '<div class="nav-search-links">' +
              '<a href="' + hEsc(rootPrefix) + 'tools/' + encodeURIComponent(t.id) + '/">Guide</a>' +
              '<a href="' + hEsc(coreUrl('dvot_host.html?tool=' + encodeURIComponent(t.id))) + '">Open →</a>' +
            '</div>' +
          '</div>'
        ).join('');
        const foot = '<a href="' + hEsc(rootPrefix) + '?q=' + encodeURIComponent(raw) + '#tools" class="nav-search-foot">Show ' + matches.length + ' match' + (matches.length === 1 ? '' : 'es') + ' in Catalog →</a>';
        navDropEl.innerHTML = rows + foot;
        navDropEl.hidden = false;
      }

      navSearchEl.addEventListener('input', renderDrop);
      navSearchEl.addEventListener('focus', () => { if (navSearchEl.value.trim()) renderDrop(); });
      navSearchEl.addEventListener('keydown', e => {
        if (e.key === 'Escape') { navDropEl.hidden = true; navSearchEl.blur(); }
        else if (e.key === 'Enter' && navSearchEl.value.trim()) {
          e.preventDefault();
          location.href = rootPrefix + '?q=' + encodeURIComponent(navSearchEl.value.trim()) + '#tools';
        }
      });
      document.addEventListener('click', e => {
        if (!e.target.closest?.('.nav-search-wrap')) navDropEl.hidden = true;
      });
      document.addEventListener('keydown', e => {
        if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const tag = (document.activeElement?.tagName || '').toLowerCase();
          if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
            e.preventDefault();
            navSearchEl.focus();
          }
        }
      });
    })();
  </script>
`;
}

function renderNav(prefixToRoot, activeKey) {
  return `
  <header class="nav" data-root="${prefixToRoot}">
    <div class="container nav-inner">
      <a href="${prefixToRoot}" class="brand">
        <span class="brand-icon">⚡</span>
        <span class="brand-text">Dataverse Open Tools</span>
      </a>
      <nav class="nav-links">
        <a href="${prefixToRoot}#tools">Tools</a>
        <a href="${prefixToRoot}guides/" class="${activeKey === 'guides' ? 'active' : ''}">Guides</a>
        <a href="${prefixToRoot}setup/" class="${activeKey === 'setup' ? 'active' : ''}">Setup</a>
        <a href="${prefixToRoot}updates/" class="${activeKey === 'updates' ? 'active' : ''}">Updates</a>
        <a href="${GITHUB_DVOT_BLOB}/DV-Open-Tools-Developer-Guide.md" target="_blank" rel="noopener">Dev Guide</a>
      </nav>
      <div class="nav-search-wrap">
        <span class="nav-search-ico">🔍</span>
        <input id="nav-tool-search" class="nav-search-input" type="search" placeholder="Search tools…" autocomplete="off" aria-label="Search Dataverse Open Tools" />
        <kbd class="nav-search-kbd">/</kbd>
        <div id="nav-search-results" class="nav-search-dropdown" role="listbox" hidden></div>
      </div>
      <div class="nav-actions">
        <button id="theme-toggle" class="btn icon-btn" title="Toggle light/dark theme" aria-label="Toggle theme">🌙</button>
        <a href="${CORE_ORIGIN}/dvot_host.html" data-core-href="dvot_host.html" class="btn btn-primary">Open Host →</a>
      </div>
    </div>
  </header>`;
}

function renderFooter(prefixToRoot) {
  return `
  <footer>
    <div class="container footer-inner">
      <div>⚡ <strong>Dataverse Open Tools</strong> · Zero-trust open workbench for Dataverse</div>
      <div class="footer-links">
        <a href="${prefixToRoot}setup/">Setup &amp; Usage Guide</a>
        <a href="${prefixToRoot}guides/">All Tool Guides</a>
        <a href="${prefixToRoot}updates/">Check for Updates</a>
        <a href="${CORE_ORIGIN}/dvot_host.html" data-core-href="dvot_host.html">Host Workbench</a>
        <a href="${GITHUB_DVOT_BLOB}/tools/dvot_template.html" target="_blank" rel="noopener">Tool Template</a>
        <a href="${GITHUB_DVOT_BLOB}/dev-server/README.md" target="_blank" rel="noopener">Local Proxy Servers</a>
        <a href="${GITHUB_DVOT_BLOB}/DV-Open-Tools-Developer-Guide.md" target="_blank" rel="noopener">Developer Guide</a>
        <a href="https://github.com/DataverseOpenTools/dvot" target="_blank" rel="noopener">GitHub Repo</a>
      </div>
    </div>
  </footer>`;
}

function validateInlineScripts(html, filename) {
  const scripts = [...html.matchAll(/<script(?![^>]*type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  for (const s of scripts) new vm.Script(s, { filename });
}

function buildToolPage(tool, guide, index, orderedTools, byId) {
  const prev = index > 0 ? orderedTools[index - 1] : null;
  const next = index < orderedTools.length - 1 ? orderedTools[index + 1] : null;
  const isReadOnly = guide.securityMode === 'Read-Only';
  const sizeLabel = formatBytes(tool.sizeBytes);
  const catSlug = categorySlug(tool.category);
  const canonicalUrl = `${SITE_ORIGIN}/tools/${tool.id}/`;
  const launchRel = `dvot_host.html?tool=${encodeURIComponent(tool.id)}`;
  const seoTitle = `${tool.name} — Free Dataverse ${tool.category} Tool & Guide | Dataverse Open Tools`;
  const seoDesc = `${tool.description} Free, zero-trust Dataverse browser & Web Resource tool.`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: `${tool.name} — Dataverse Open Tools`,
        applicationCategory: 'DeveloperApplication',
        applicationSubCategory: `Microsoft Dataverse ${tool.category}`,
        operatingSystem: 'Any (Web Browser)',
        softwareVersion: tool.version,
        description: tool.description,
        url: canonicalUrl,
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
      },
      {
        '@type': 'HowTo',
        name: `How to use ${tool.name} in Microsoft Dataverse`,
        description: stripMd(guide.summary),
        step: guide.steps.map((s, idx) => ({
          '@type': 'HowToStep',
          position: idx + 1,
          name: `Step ${idx + 1}`,
          text: stripMd(s)
        }))
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Tool Guides', item: `${SITE_ORIGIN}/guides/` },
          { '@type': 'ListItem', position: 3, name: tool.category, item: `${SITE_ORIGIN}/categories/${catSlug}/` },
          { '@type': 'ListItem', position: 4, name: tool.name, item: canonicalUrl }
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
${renderSeoMeta({ title: seoTitle, description: seoDesc, canonical: canonicalUrl, ogType: 'article' })}
  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
  <style>${SHARED_CSS}</style>
</head>
<body>
  ${renderNav('../../', 'guides')}

  <main class="container">
    <nav class="crumbs" aria-label="Breadcrumb">
      <a href="../../">Home</a><span class="sep">/</span>
      <a href="../../guides/">Tool Guides</a><span class="sep">/</span>
      <a href="../../categories/${esc(catSlug)}/">${esc(tool.category)}</a><span class="sep">/</span>
      <strong>${esc(tool.name)}</strong>
    </nav>

    <section class="guide-hero">
      <div class="hero-top">
        <div class="tool-hero-ico">${tool.icon}</div>
        <div>
          <div class="meta-row">
            <a class="badge badge-brand" href="../../categories/${esc(catSlug)}/">${esc(tool.category)}</a>
            <span class="badge ${isReadOnly ? 'badge-safe' : 'badge-write'}">${isReadOnly ? '🟢' : '🟡'} ${esc(guide.securityMode)}</span>
            <span class="badge"><code>${esc(tool.wrName)}</code> · v${esc(tool.version)} · ${esc(sizeLabel)}</span>
          </div>
          <h1>${esc(tool.name)} User Guide</h1>
          <p class="lead">${renderInline(guide.summary)}</p>
          <div class="hero-actions">
            <a href="${CORE_ORIGIN}/${launchRel}" data-core-href="${launchRel}" class="btn btn-primary">🚀 Open in Workbench →</a>
            <a href="${CORE_ORIGIN}/${esc(tool.file)}" data-core-href="${esc(tool.file)}" download="${esc(tool.wrName)}" class="btn">⬇ Download ${esc(tool.wrName)} (${esc(sizeLabel)})</a>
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
  ${renderThemeAndCoreScript('../../')}
</body>
</html>
`;
  validateInlineScripts(html, `tools/${tool.id}/index.html`);
  return html;
}

function buildCategoryPage(category, toolsInCat, allCategories, guides) {
  const info = CATEGORY_INFO[category] || { slug: categorySlug(category), icon: '🔧', headline: `Dataverse ${category} Tools`, summary: `Free single-file Dataverse tools in the ${category} category.` };
  const canonicalUrl = `${SITE_ORIGIN}/categories/${info.slug}/`;
  const seoTitle = `${info.headline} | Dataverse Open Tools`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: info.headline,
        description: info.summary,
        url: canonicalUrl
      },
      {
        '@type': 'ItemList',
        itemListElement: toolsInCat.map((t, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: t.name,
          url: `${SITE_ORIGIN}/tools/${t.id}/`
        }))
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Tool Guides', item: `${SITE_ORIGIN}/guides/` },
          { '@type': 'ListItem', position: 3, name: category, item: canonicalUrl }
        ]
      }
    ]
  };

  const cardsHtml = toolsInCat.map(t => {
    const g = guides[t.id];
    const isReadOnly = g.securityMode === 'Read-Only';
    const launchRel = `dvot_host.html?tool=${encodeURIComponent(t.id)}`;
    return `
      <article class="guide-card">
        <div>
          <div class="meta-row" style="justify-content:space-between;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span style="font-size:22px;">${t.icon}</span>
              <h2 style="font-size:16px;margin:0;">${esc(t.name)}</h2>
            </div>
            <span class="badge ${isReadOnly ? 'badge-safe' : 'badge-write'}">${esc(g.securityMode)}</span>
          </div>
          <div class="meta-row" style="margin-top:8px;">
            <span class="badge"><code>${esc(t.wrName)}</code> · ${esc(formatBytes(t.sizeBytes))}</span>
          </div>
          <p style="font-size:13.5px;color:var(--text-sec);margin:8px 0 14px;">${esc(t.description)}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <a class="btn btn-sm btn-primary" href="../../tools/${esc(t.id)}/">📖 Read User Guide</a>
          <a class="btn btn-sm" href="${CORE_ORIGIN}/${launchRel}" data-core-href="${launchRel}">Open Tool →</a>
        </div>
      </article>`;
  }).join('\n');

  const otherCats = allCategories
    .map(c => `<a class="jump-link" style="${c === category ? 'border-color:var(--brand);color:var(--text);' : ''}" href="../${esc(categorySlug(c))}/">${CATEGORY_INFO[c]?.icon || '🔧'} ${esc(c)}</a>`)
    .join('\n      ');

  const html = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${renderSeoMeta({ title: seoTitle, description: info.summary, canonical: canonicalUrl, ogType: 'website' })}
  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
  <style>${SHARED_CSS}</style>
</head>
<body>
  ${renderNav('../../', 'guides')}

  <main class="container">
    <nav class="crumbs" aria-label="Breadcrumb">
      <a href="../../">Home</a><span class="sep">/</span>
      <a href="../../guides/">Tool Guides</a><span class="sep">/</span>
      <strong>${esc(category)}</strong>
    </nav>

    <section class="guide-hero">
      <div class="hero-top">
        <div class="tool-hero-ico">${info.icon}</div>
        <div>
          <div class="meta-row">
            <span class="badge badge-brand">${esc(category)} · ${toolsInCat.length} Tools</span>
            <span class="badge badge-safe">Free &amp; Zero-Trust</span>
          </div>
          <h1>${esc(info.headline)}</h1>
          <p class="lead">${esc(info.summary)}</p>
        </div>
      </div>
    </section>

    <div class="jump-bar" aria-label="Browse categories">
      ${otherCats}
    </div>

    <div class="guides-grid" style="margin-bottom:36px;">
      ${cardsHtml}
    </div>
  </main>

  ${renderFooter('../../')}
  ${renderThemeAndCoreScript('../../')}
</body>
</html>
`;
  validateInlineScripts(html, `categories/${info.slug}/index.html`);
  return html;
}

function buildGuidesIndex(orderedTools, guides) {
  const categories = ['All', ...new Set(orderedTools.map(t => t.category))];
  const realCategories = categories.filter(c => c !== 'All');
  const canonicalUrl = `${SITE_ORIGIN}/guides/`;
  const seoTitle = `Tool User Guides (All ${orderedTools.length} Dataverse Tools) | Dataverse Open Tools`;
  const seoDesc = `Step-by-step user guides, required Dataverse security privileges, and Zero-Trust / Safe Mode notes for all ${orderedTools.length} free browser-based Dataverse Open Tools.`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: seoTitle,
        description: seoDesc,
        url: canonicalUrl
      },
      {
        '@type': 'ItemList',
        itemListElement: orderedTools.map((t, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: t.name,
          url: `${SITE_ORIGIN}/tools/${t.id}/`
        }))
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Tool Guides', item: canonicalUrl }
        ]
      }
    ]
  };

  const categoryHubLinks = realCategories
    .map(c => `<a class="jump-link" href="../categories/${esc(categorySlug(c))}/">${CATEGORY_INFO[c]?.icon || '🔧'} ${esc(c)}</a>`)
    .join('\n      ');

  const cardsHtml = orderedTools.map(t => {
    const g = guides[t.id];
    const isReadOnly = g.securityMode === 'Read-Only';
    const launchRel = `dvot_host.html?tool=${encodeURIComponent(t.id)}`;
    return `
      <article class="card guide-card" data-cat="${esc(t.category)}" data-mode="${isReadOnly ? 'read' : 'write'}" data-search="${esc(`${t.name} ${t.category} ${t.description} ${g.summary} ${t.wrName}`.toLowerCase())}">
        <div>
          <div class="meta-row" style="justify-content:space-between;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span style="font-size:22px;">${t.icon}</span>
              <h2 style="font-size:16px;margin:0;">${esc(t.name)}</h2>
            </div>
            <span class="badge ${isReadOnly ? 'badge-safe' : 'badge-write'}">${esc(g.securityMode)}</span>
          </div>
          <div class="meta-row" style="margin-top:8px;">
            <a class="badge badge-brand" href="../categories/${esc(categorySlug(t.category))}/">${esc(t.category)}</a>
            <span class="badge"><code>${esc(t.wrName)}</code></span>
          </div>
          <p style="font-size:13.5px;color:var(--text-sec);margin:8px 0 14px;">${esc(t.description)}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <a class="btn btn-sm btn-primary" href="../tools/${esc(t.id)}/">📖 Read User Guide</a>
          <a class="btn btn-sm" href="${CORE_ORIGIN}/${launchRel}" data-core-href="${launchRel}">Open Tool →</a>
        </div>
      </article>`;
  }).join('\n');

  const html = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${renderSeoMeta({ title: seoTitle, description: seoDesc, canonical: canonicalUrl, ogType: 'website' })}
  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
  <style>
    ${SHARED_CSS}
    .guides-toolbar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; margin: 16px 0; }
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
      <p class="lead">Step-by-step documentation, required Dataverse security privileges, Zero-Trust &amp; Safe Mode Security Gateway notes, and troubleshooting tips for all ${orderedTools.length} single-file tools.</p>
      <div class="callout tip" style="margin-top:14px;margin-bottom:0;">
        <strong>First time here?</strong> Looking for how to install, authenticate, or connect to your Dataverse org? Read the <a href="../setup/"><strong>Setup &amp; Usage Guide →</strong></a>
      </div>
    </section>

    <div class="jump-bar" aria-label="Category hub pages">
      ${categoryHubLinks}
    </div>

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
  ${renderThemeAndCoreScript('../')}
  <script>
    (function () {
      const params = new URLSearchParams(location.search);
      let activeCat = params.get('cat') || 'All';
      const searchEl = document.getElementById('guide-search');
      if (params.get('q')) searchEl.value = params.get('q');
      const cards = [...document.querySelectorAll('.guide-card')];
      function syncButtons() {
        document.querySelectorAll('#guide-cats .cat-btn').forEach(b => b.classList.toggle('active', b.dataset.cat === activeCat));
      }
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
          syncButtons();
          applyFilters();
        });
      });
      syncButtons();
      applyFilters();
    })();
  </script>
</body>
</html>
`;
  validateInlineScripts(html, 'guides/index.html');
  return html;
}

function buildSetupPage(orderedTools) {
  const canonicalUrl = `${SITE_ORIGIN}/setup/`;
  const seoTitle = 'Setup & Usage Guide — How to Install, Connect & Use Dataverse Open Tools';
  const seoDesc = `Step-by-step setup and usage guide for Dataverse Open Tools: deploy ${orderedTools.length} single-file tools inside Dynamics 365 as Web Resources, or run from GitHub Pages / localhost with PowerShell, .NET, or Node.js.`;

  let hostSizeLabel = '163 KB';
  if (fs.existsSync(CORE_SITE_META_PATH)) {
    const meta = JSON.parse(fs.readFileSync(CORE_SITE_META_PATH, 'utf8'));
    if (typeof meta.hostSizeBytes === 'number' && meta.hostSizeBytes > 0) {
      hostSizeLabel = formatBytes(meta.hostSizeBytes);
    }
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TechArticle',
        headline: seoTitle,
        description: seoDesc,
        url: canonicalUrl
      },
      {
        '@type': 'HowTo',
        name: 'How to set up Dataverse Open Tools',
        description: seoDesc,
        step: [
          { '@type': 'HowToStep', position: 1, name: 'Choose a mode', text: 'Run inside Dynamics 365 as Web Resources (no local CLI required), or run from GitHub Pages / local clone using the dev-server auth proxy.' },
          { '@type': 'HowToStep', position: 2, name: 'Connect to Dataverse', text: 'Upload dvot_all_in_one.html in Power Apps and publish, or sign in with az login, start dev-server, and connect http://127.0.0.1:8787.' },
          { '@type': 'HowToStep', position: 3, name: 'Run tools safely', text: 'Use the sidebar or Ctrl+K Command Palette to open tools under Safe Mode or Zero Trust Security Gateway protection.' }
        ]
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Setup & Usage', item: canonicalUrl }
        ]
      }
    ]
  };

  const html = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${renderSeoMeta({ title: seoTitle, description: seoDesc, canonical: canonicalUrl, ogType: 'article' })}
  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
  <style>${SHARED_CSS}</style>
</head>
<body>
  ${renderNav('../', 'setup')}

  <main class="container">
    <nav class="crumbs" aria-label="Breadcrumb">
      <a href="../">Home</a><span class="sep">/</span>
      <strong>Setup &amp; Usage Guide</strong>
    </nav>

    <section class="guide-hero">
      <div class="hero-top">
        <div class="tool-hero-ico">🚀</div>
        <div>
          <div class="meta-row">
            <span class="badge badge-brand">Getting Started</span>
            <span class="badge badge-safe">Zero Build Steps · Zero Browser Tokens</span>
            <span class="badge">${orderedTools.length} Tools Included</span>
          </div>
          <h1>Setup &amp; Usage Guide</h1>
          <p class="lead">Dataverse Open Tools is a single-file HTML workbench (<code>dvot_host.html</code>) plus ${orderedTools.length} modular tools. Run inside Dynamics 365 with zero terminal setup, connect directly from <strong>dataverseopentools.github.io/dvot/</strong> via an in-memory Bearer token, or use the zero-token local proxy.</p>
          <div class="hero-actions">
            <a class="btn btn-primary" href="${CORE_ORIGIN}/dvot_all_in_one.html" data-core-href="dvot_all_in_one.html" download="dvot_all_in_one.html">📦 Download All-in-One (~585 KB)</a>
            <a href="#power-platform" class="btn">☁️ Option A: Inside Dynamics 365</a>
            <a href="#hosted-direct" class="btn">🌐 Option B: Direct Token (HTTPS)</a>
            <a href="#hosted-proxy" class="btn">🔌 Option C: Local Proxy</a>
            <a href="#local-repo" class="btn">💻 Option D: Clone Repo</a>
            <a href="#using-workbench" class="btn">🧭 Using the Workbench</a>
          </div>
        </div>
      </div>
    </section>

    <div class="jump-bar">
      <a class="jump-link" href="#choose">Which Mode?</a>
      <a class="jump-link" href="#power-platform">A. Dynamics 365 Web Resources</a>
      <a class="jump-link" href="#hosted-direct">B. Hosted Direct Token (HTTPS)</a>
      <a class="jump-link" href="#hosted-proxy">C. Hosted + Local Proxy</a>
      <a class="jump-link" href="#local-repo">D. Cloned Repo</a>
      <a class="jump-link" href="#using-workbench">Using the Workbench</a>
      <a class="jump-link" href="#security">Security Gateway</a>
      <a class="jump-link" href="#troubleshooting">Troubleshooting</a>
    </div>

    <div class="guide-grid">
      <section id="choose" class="card">
        <h2>🧭 1. Which Setup Mode Should I Choose?</h2>
        <p style="color:var(--text-sec);margin-bottom:12px;">Every mode runs the exact same workbench and tools. Choose based on whether you want to upload into an environment once, connect straight from HTTPS with a pasted Bearer token, or run a local proxy.</p>
        <div class="setup-grid">
          <div class="setup-card">
            <div>
              <h3>☁️ A. Inside Dynamics 365</h3>
              <p><strong>Best for teams &amp; makers</strong> who do not want any CLI, tokens, or local server.</p>
              <ul class="bullet-list" style="margin-top:8px;font-size:12.5px;">
                <li>Upload 1 All-in-One HTML Web Resource (or Host + Bundle)</li>
                <li>Uses your existing Dynamics 365 browser login</li>
                <li>Zero CORS, zero terminal, works in any browser</li>
              </ul>
            </div>
            <a class="btn btn-sm btn-primary" href="#power-platform">Jump to Option A ↓</a>
          </div>
          <div class="setup-card">
            <div>
              <h3>🌐 B. Hosted Direct Token (No Local Proxy)</h3>
              <p><strong>Fastest external option</strong> on <code>dataverseopentools.github.io/dvot/</code> with zero local server setup.</p>
              <ul class="bullet-list" style="margin-top:8px;font-size:12.5px;">
                <li>Calls Dataverse Web API (<code>/api/data/v9.2/*</code>) directly via CORS</li>
                <li>Paste org-scoped Bearer token into tab RAM only</li>
                <li>Never saved to <code>localStorage</code>, <code>sessionStorage</code>, or URLs</li>
              </ul>
            </div>
            <a class="btn btn-sm btn-primary" href="#hosted-direct">Jump to Option B ↓</a>
          </div>
          <div class="setup-card">
            <div>
              <h3>🔌 C. Hosted UI + Local Proxy</h3>
              <p><strong>Best for long sessions &amp; impersonation</strong> (Dev / UAT / Prod) with auto-refreshed CLI auth.</p>
              <ul class="bullet-list" style="margin-top:8px;font-size:12.5px;">
                <li>Auto-acquires/refreshes tokens via <code>az</code> CLI or App Registration</li>
                <li>Supports cross-user <code>MSCRMCallerID</code>, Conditional Access &amp; <code>--read-only</code></li>
                <li>OAuth tokens stay strictly in local proxy memory</li>
              </ul>
            </div>
            <a class="btn btn-sm btn-primary" href="#hosted-proxy">Jump to Option C ↓</a>
          </div>
          <div class="setup-card">
            <div>
              <h3>💻 D. Clone Repo Locally</h3>
              <p><strong>Best for tool authors &amp; offline use</strong> (or browsers blocking <code>https://</code> → <code>http://127.0.0.1</code>).</p>
              <ul class="bullet-list" style="margin-top:8px;font-size:12.5px;">
                <li>Serves UI + tools from <code>http://127.0.0.1:8787</code></li>
                <li>Same-origin (no CORS prompts or mixed content)</li>
                <li>Edit files in <code>tools/</code> and reload immediately</li>
              </ul>
            </div>
            <a class="btn btn-sm btn-primary" href="#local-repo">Jump to Option D ↓</a>
          </div>
        </div>
        <div class="callout" style="margin-top:14px;margin-bottom:0;">
          <strong>Wait — why does clicking “Open Host →” open a Connect popup?</strong>
          Outside Dynamics 365, the hosted workbench needs either an org-scoped <strong>Bearer token</strong> (in the default <strong>🌐 Direct Token</strong> tab — stored strictly in JavaScript memory and cleared on tab close) or a <strong>Local Proxy URL</strong> (for automatic token refresh and impersonation). If you only want to preview tool layouts offline without connecting to Dataverse, click <strong>Cancel</strong> on the popup.
        </div>
      </section>

      <section id="power-platform" class="card">
        <h2>☁️ 2. Option A — Deploy Inside Dynamics 365 / Power Platform</h2>
        <p style="color:var(--text-sec);margin-bottom:12px;">No terminal, no CLI, and no local server required. Deploy the whole suite as <strong>one single All-in-One Web Resource</strong> (<code>dvot_all_in_one.html</code>, ~585 KB — recommended), or upload slim <code>dvot_host.html</code> + a separate tool bundle (<code>dvot_bundle_all.html</code>, ~415 KB).</p>
        <ol class="step-list">
          <li><div>
            <strong>Download All-in-One (Recommended) or Slim Host + Bundle:</strong>
            <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:8px;">
              <a class="btn btn-sm btn-primary" href="${CORE_ORIGIN}/dvot_all_in_one.html" data-core-href="dvot_all_in_one.html" download="dvot_all_in_one.html">📦 Download All-in-One (~585 KB)</a>
              <a class="btn btn-sm" href="${CORE_ORIGIN}/dvot_host.html" data-core-href="dvot_host.html" download="dvot_host.html">⬇️ Download Slim Host (${esc(hostSizeLabel)})</a>
              <a class="btn btn-sm" href="../#tools">🧰 Customize Subset in Bundle Builder →</a>
            </div>
            <p style="margin-top:6px;font-size:13px;color:var(--text-sec);"><strong>Why All-in-One is easiest:</strong> All ${orderedTools.length} tools are gzip-compressed right inside <code>dvot_all_in_one.html</code> (~11% of Dataverse's 5 MB limit). It requires only 1 upload, works under any publisher prefix without Settings edits, and skips scanning <code>dvot_*</code> Web Resources at startup.</p>
          </div></li>
          <li><div>
            <strong>Upload as an HTML Web Resource in Power Apps:</strong>
            <br>Open <a href="https://make.powerapps.com" target="_blank" rel="noopener">make.powerapps.com</a> → select your environment → <strong>Solutions</strong> → open an unmanaged Solution → <strong>+ New → More → Web resource</strong>.
            <ul class="bullet-list" style="margin-top:6px;font-size:13px;">
              <li><strong>Single-file option:</strong> Upload <code>dvot_all_in_one.html</code> with <strong>Type = Webpage (HTML)</strong> and name ending in <code>.html</code>.</li>
              <li><strong>2-file modular option:</strong> Upload slim <code>dvot_host.html</code> alongside <code>dvot_bundle_all.html</code> (or individual custom <code>dvot_*.html</code> Web Resources), with <strong>Type = Webpage (HTML)</strong> and <code>.html</code> at the end of each Name.</li>
            </ul>
          </div></li>
          <li><div>
            <strong>Publish All Customizations</strong> in the solution (or publish the new Web Resource).
          </div></li>
          <li><div>
            <strong>Open the Workbench:</strong>
            Open your uploaded Web Resource in the solution and click its <strong>URL</strong> link (e.g. <code>https://yourorg.crm.dynamics.com/WebResources/dvot_all_in_one.html</code>), or add it as a Web Resource / URL page inside any Model-Driven App SiteMap for 1-click access.
          </div></li>
        </ol>

        <div class="callout tip" style="margin-top:14px;margin-bottom:0;">
          <strong>Note on Publisher Prefix (<code>new_</code> / <code>contoso_</code>) &amp; Refresh (↻):</strong><br>
          With <strong>All-in-One</strong> (<code>dvot_all_in_one.html</code>), all tools are embedded so publisher prefixes do not matter and startup queries zero Web Resources. Only if you deploy the <strong>2-file modular setup</strong> under a non-<code>dvot</code> publisher prefix (e.g. <code>new_dvot_host.html</code> + <code>new_dvot_bundle_all.html</code>), open <strong>⚙️ Settings</strong>, set <strong>Tool Web Resource Prefix</strong> to <code>new_dvot_</code>, and click <strong>Save &amp; Apply</strong> (or use <strong>↻</strong> in the sidebar whenever you add custom standalone Web Resources).
        </div>
      </section>

      <section id="hosted-direct" class="card">
        <h2>🌐 3. Option B — Hosted Workbench Direct Token (HTTPS CORS · Zero Local Proxy)</h2>
        <p style="color:var(--text-sec);margin-bottom:12px;">Use this mode to connect directly from <strong>https://dataverseopentools.github.io/dvot/dvot_host.html</strong> to any Dataverse environment via CORS — without running <code>dev-server</code> on your machine or uploading Web Resources.</p>
        <ol class="step-list">
          <li><div>
            <strong>Step 1 — Get an org-scoped Dataverse Bearer token:</strong>
            <p style="font-size:13px;color:var(--text-sec);margin-top:4px;">Sign in once with Azure CLI (<code>az</code>) or Az PowerShell and copy a Bearer token scoped to your exact Dataverse org URL:</p>
            <div class="code-block"><button type="button" class="copy-mini" data-copy-block>Copy</button><pre><code># Azure CLI (recommended)
az login
az account get-access-token --resource https://yourorg.crm.dynamics.com --query accessToken -o tsv

# PowerShell (Az.Accounts)
(Get-AzAccessToken -ResourceUrl https://yourorg.crm.dynamics.com).Token</code></pre></div>
            <p style="font-size:12.5px;color:var(--text-sec);margin-top:4px;"><em>Important:</em> Use your Dataverse org URL (<code>https://yourorg.crm*.dynamics.com</code>) as the resource — do <strong>not</strong> paste an <code>api.powerplatform.com</code> token here.</p>
          </div></li>
          <li><div>
            <strong>Step 2 — Connect in the Hosted Workbench:</strong>
            <div style="margin-top:6px;margin-bottom:6px;"><a class="btn btn-sm btn-primary" href="${CORE_ORIGIN}/dvot_host.html" data-core-href="dvot_host.html">Launch Hosted Workbench →</a></div>
            <ul class="bullet-list" style="font-size:13px;">
              <li>Stay on the <strong>🌐 Direct Token (Online HTTPS)</strong> tab and paste your org-scoped Bearer token — the <strong>Dataverse Environment URL</strong> auto-fills directly from the token's <code>aud</code> claim.</li>
              <li>The host validates JWT format, expiration, and <code>aud</code> audience locally before connecting — your token lives strictly in tab RAM and is never saved to <code>localStorage</code>, <code>sessionStorage</code>, or URLs.</li>
              <li>Click <strong>Test &amp; Connect</strong> — the header pill turns green (<code>🟢 Direct: yourorg.crm.dynamics.com</code>).</li>
            </ul>
          </div></li>
        </ol>
        <div class="callout tip" style="margin-top:14px;margin-bottom:0;">
          <strong>Direct CORS Limitations vs. Local Proxy:</strong><br>
          • Works over <code>https://</code> (or <code>localhost</code>) only — opening local <code>file://</code> files sends <code>Origin: null</code>, which Dataverse CORS rejects.<br>
          • Access tokens expire after ~60 minutes (because Dataverse returns CORS-less <code>401</code> responses on bad/expired tokens, the host checks JWT expiry locally and opens the reconnect dialog to paste a fresh token).<br>
          • Cross-user <code>MSCRMCallerID</code> impersonation (in Personal Views Manager), custom <code>/WebResources</code> scanning, and strict Conditional Access / IP restrictions may require <a href="#hosted-proxy">Option C (Local Proxy)</a>.
        </div>
      </section>

      <section id="hosted-proxy" class="card">
        <h2>🔌 4. Option C — Hosted Workbench + Local Proxy (<code>dev-server</code>)</h2>
        <p style="color:var(--text-sec);margin-bottom:12px;">Use this mode when you want automatic CLI/secret token acquisition across multiple environments, <code>--read-only</code> Guardrails, <code>MSCRMCallerID</code> impersonation, or local <code>file://</code> support from <strong>https://dataverseopentools.github.io/dvot/dvot_host.html</strong>.</p>
        <ol class="step-list">
          <li><div>
            <strong>Step 1 — Sign in locally with Azure CLI (required unless using a static token):</strong>
            <p style="font-size:13px;color:var(--text-sec);margin-top:4px;">The local proxy acquires org-scoped OAuth tokens on your machine — browser JS never sees them. Sign in with Azure CLI (<code>az</code>):</p>
            <div class="code-block"><button type="button" class="copy-mini" data-copy-block>Copy</button><pre><code># Sign in with Azure CLI (issues org-scoped Dataverse tokens cleanly)
az login

# Install Azure CLI first if missing:
#   macOS:   brew install azure-cli
#   Windows: winget install Microsoft.AzureCLI</code></pre></div>
            <p style="font-size:12.5px;color:var(--text-sec);margin-top:4px;"><em>Alternatives without Azure CLI:</em> Pass a Bearer <code>--token &lt;jwt&gt;</code>, or pass App Registration credentials <code>--client-id &lt;id&gt; --client-secret &lt;secret&gt;</code> (tenant ID is auto-discovered unless <code>--tenant</code> is set) — or set them in <code>dev-server.config.json</code> as fallback.</p>
          </div></li>
          <li><div>
            <strong>Step 2 — Download &amp; Start the Local Proxy (<code>dev-server</code>):</strong>
            <p style="font-size:13px;color:var(--text-sec);margin-top:4px;">Download a proxy from the <a href="../#local-proxy">Home Page Local Proxy section</a> (PowerShell, .NET 8+, or Node.js 18+). Choose the command that matches what you downloaded:</p>
            <div class="code-block"><button type="button" class="copy-mini" data-copy-block>Copy</button><pre><code># If you downloaded and extracted a .zip (files live inside a dev-server/ folder):
.\\dev-server\\dev-server.ps1 -Env https://yourorg.crm.dynamics.com        # Windows PowerShell
dotnet run --project dev-server -- --env https://yourorg.crm.dynamics.com # C# .NET 8+
node dev-server/dev-server.js --env https://yourorg.crm.dynamics.com      # Node.js 18+

# If you downloaded a single script directly (e.g. inside ~/Downloads):
.\\dev-server.ps1 -Env https://yourorg.crm.dynamics.com
node dev-server.js --env https://yourorg.crm.dynamics.com</code></pre></div>
            <p style="font-size:12.5px;color:var(--text-sec);margin-top:4px;">You should see <code>Server-side Bearer token acquired via ...</code> and <code>Local Server running at: http://127.0.0.1:8787</code>.</p>
          </div></li>
          <li><div>
            <strong>Step 3 — Connect from the Hosted Workbench:</strong>
            <div style="margin-top:6px;margin-bottom:6px;"><a class="btn btn-sm btn-primary" href="${CORE_ORIGIN}/dvot_host.html" data-core-href="dvot_host.html">Launch Hosted Workbench →</a></div>
            <ul class="bullet-list" style="font-size:13px;">
              <li>When the <strong>🔌 Connect to Dataverse</strong> popup appears (or click <strong>🔑 Connect</strong> in the top header), switch to the <strong>🔌 Local Proxy (127.0.0.1)</strong> tab, keep <code>http://127.0.0.1:8787</code>, and click <strong>Test &amp; Connect</strong>.</li>
              <li>If Chrome or Edge asks <em>"Look for and connect to any device on your local network"</em>, click <strong>Allow</strong>.</li>
              <li>The top header will turn green (<code>🟢 Proxy: 127.0.0.1:8787</code>) and show your Dataverse org and user name.</li>
            </ul>
          </div></li>
        </ol>

        <div class="callout tip" style="margin-top:14px;margin-bottom:0;">
          <strong>Optional: Named Profiles (Dev / UAT / Prod Read-Only)</strong><br>
          Download <code>dev-server.config.json</code> next to your proxy script (or into <code>dev-server/</code>), replace the sample <code>yourorg-*</code> URLs with your real environment URLs, and start with <code>--env dev</code>, <code>--env uat</code>, or <code>--env prod</code> (which locks writes via <code>"readOnly": true</code> and <code>"minSecurityPolicy": "STRICT"</code>).
        </div>
        <div class="callout" style="margin-top:12px;margin-bottom:0;">
          <strong>Note — Dataverse (<code>az login</code>) vs. Power Platform API (<code>pac auth token</code>):</strong><br>
          <code>dev-server</code> acquires org-scoped <strong>Dataverse</strong> tokens (<code>https://&lt;yourorg&gt;.crm*.dynamics.com</code>) via <code>az login</code> or App Registration <code>clientSecret</code>. The two optional features that call <code>https://api.powerplatform.com</code> directly from the browser via CORS (<strong>Power Platform API</strong> and <strong>Environment Timeline → ⚡ Live Flows</strong>) instead accept a pasted <code>pac auth token</code> held strictly in page memory (never saved to browser storage).
        </div>
      </section>

      <section id="local-repo" class="card">
        <h2>💻 5. Option D — Clone Repository for Offline Use or Tool Development</h2>
        <p style="color:var(--text-sec);margin-bottom:10px;">Cloning the full repo lets the local proxy serve <code>dvot_host.html</code> and all <code>tools/dvot_*.html</code> directly from disk at <code>http://127.0.0.1:8787</code> — zero CORS, zero browser mixed-content prompts, and instant reload after editing tools.</p>
        <div class="code-block"><button type="button" class="copy-mini" data-copy-block>Copy</button><pre><code>git clone https://github.com/DataverseOpenTools/dvot.git
cd dvot
az login
node dev-server/dev-server.js --env https://yourorg.crm.dynamics.com</code></pre></div>
        <p style="font-size:13.5px;">Then open <a href="http://127.0.0.1:8787/dvot_host.html" target="_blank" rel="noopener"><code>http://127.0.0.1:8787/dvot_host.html</code></a> in any browser.</p>
      </section>

      <section id="using-workbench" class="card">
        <h2>🧭 6. How to Use the Workbench</h2>
        <p style="color:var(--text-sec);margin-bottom:12px;">Once connected (green status in the bottom bar and header), all ${orderedTools.length} tools load in the left sidebar grouped by category.</p>
        <table class="doc-table">
          <thead><tr><th>Feature</th><th>How to Use It</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>Open &amp; Pin Tools</strong></td>
              <td>Click any tool in the sidebar to open it. Hover a tool and click <strong>☆</strong> to pin favorites to the top, or click <strong>+</strong> (or <span class="kbd-badge">Ctrl</span> / Middle-click) to open a second tab of the same tool.</td>
            </tr>
            <tr>
              <td><strong>Tab Controls</strong></td>
              <td>Hover an open tab for <strong>?</strong> (opens that tool's User Guide), <strong>⧉</strong> (duplicate tab), <strong>↻</strong> (reload tool), or <strong>×</strong> (close). Up to 5 tabs open by default (adjustable 1–10 in <strong>⚙️ Settings</strong>).</td>
            </tr>
            <tr>
              <td><strong>Keyboard Shortcuts</strong></td>
              <td>
                <span class="kbd-badge">Ctrl+K</span> / <span class="kbd-badge">Cmd+K</span> Quick Open Command Palette ·
                <span class="kbd-badge">Ctrl+B</span> Collapse/expand sidebar ·
                <span class="kbd-badge">Ctrl+W</span> Close active tab ·
                <span class="kbd-badge">Ctrl+,</span> Open Settings ·
                <span class="kbd-badge">Ctrl+O</span> Load local <code>.html</code> tool or bundle
              </td>
            </tr>
            <tr>
              <td><strong>Load Local Tool / Bundle</strong></td>
              <td>Click <strong>📂 Load from File</strong> (or <strong>+</strong> in the tab bar, or drag-and-drop an <code>.html</code> file onto the window) to load a custom tool or unpack a <code>dvot_bundle_*.html</code> file into your sidebar.</td>
            </tr>
            <tr>
              <td><strong>Central Network Console</strong></td>
              <td>Click <strong>📡 API calls</strong> in the bottom status bar to open the live audit drawer. Filter by tool, click <strong>View</strong> on any request to inspect endpoint, latency, response headers, and payload, or click <strong>📥 Export CSV</strong>.</td>
            </tr>
            <tr>
              <td><strong>Preview / Sample Mode</strong></td>
              <td>Tools with a <strong>🧪 Sample</strong> button can be explored safely offline before connecting to a live Dataverse org.</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section id="security" class="card">
        <h2>🛡️ 6. Security Gateway &amp; Write Protection</h2>
        <p style="color:var(--text-sec);margin-bottom:10px;">Every Dataverse Web API call made by any tool passes through the Host Security Gateway. Change the policy anytime via <strong>⚙️ Settings</strong> (or click <strong>🛡️ Safe Mode</strong> in the bottom status bar):</p>
        <table class="doc-table">
          <thead><tr><th>Policy Mode</th><th>What Happens on API Calls</th><th>Best For</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>🟡 Safe Mode</strong> <em>(Default)</em></td>
              <td>Read queries (<code>GET</code>) run automatically. Any write/mutating call (<code>POST</code>, <code>PATCH</code>, <code>PUT</code>, <code>DELETE</code>) pauses and opens an approval dialog showing the exact endpoint and JSON payload.</td>
              <td>Daily Dev &amp; UAT work</td>
            </tr>
            <tr>
              <td><strong>🟢 Audit Only</strong></td>
              <td>All calls execute immediately and are logged in the Central Network Console.</td>
              <td>Rapid sandbox testing</td>
            </tr>
            <tr>
              <td><strong>🔴 Zero Trust (Strict)</strong></td>
              <td><strong>Every</strong> request — including <code>GET</code> reads — pauses for explicit approval before leaving the browser.</td>
              <td>Production inspection</td>
            </tr>
          </tbody>
        </table>
        <div class="callout" style="margin-top:12px;margin-bottom:0;">
          <strong>Note on Read-Only Proxy Lock &amp; <code>$batch</code> Queries:</strong><br>
          • If your local proxy was started with <code>--read-only</code> (or <code>"readOnly": true</code> in config), the proxy rejects all non-<code>GET</code> calls with HTTP <code>403</code> and locks the browser UI so it cannot downgrade below <code>minSecurityPolicy</code>.<br>
          • In Dataverse, very long FetchXML queries or certain functions automatically use <code>POST /$batch</code> or Dataverse actions; under Safe Mode, those will show the approval popup so you can verify the query payload before approving.
        </div>
      </section>

      <section id="troubleshooting" class="card">
        <h2>🧯 7. Troubleshooting Common Issues</h2>
        <table class="doc-table">
          <thead><tr><th>Symptom</th><th>Cause &amp; Fix</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>“No tools found” inside Dynamics 365</strong></td>
              <td>If you deployed separate <code>dvot_host.html</code> + <code>dvot_bundle_all.html</code>, your Solution Publisher prefix (e.g. <code>new_dvot_bundle_all.html</code>) may differ from the default <code>dvot_</code>. Open <strong>⚙️ Settings</strong> in the host, set <strong>Tool Web Resource Prefix</strong> to <code>new_dvot_</code>, and click <strong>Save &amp; Apply</strong> (and ensure Web Resource names end in <code>.html</code>). Or deploy the single <strong>All-in-One</strong> file (<code>dvot_all_in_one.html</code>), which embeds all tools and works under any prefix automatically.</td>
            </tr>
            <tr>
              <td><strong><code>401 Unauthorized</code> / <code>No token source succeeded</code></strong></td>
              <td>Your Azure CLI session expired or targets a different tenant/environment. Run <strong><code>az login</code></strong> and verify your target URL with <code>--env https://yourorg.crm.dynamics.com</code> — or paste an org-scoped Bearer token into <code>"token"</code> in <code>dev-server.config.json</code> — then click <strong>Test &amp; Retry Connection</strong>.</td>
            </tr>
            <tr>
              <td><strong>Token audience mismatch (<code>api.powerplatform.com</code> vs. Dataverse)</strong></td>
              <td><code>pac auth token</code> issues tokens for <code>https://api.powerplatform.com</code>, which Dataverse (<code>*.dynamics.com</code>) rejects. Use <code>az login</code> for Dataverse / <code>dev-server</code>, and paste <code>pac auth token</code> only inside <strong>Power Platform API</strong> or <strong>Environment Timeline → ⚡ Live Flows</strong>.</td>
            </tr>
            <tr>
              <td><strong><code>Could not reach proxy at http://127.0.0.1:8787</code></strong></td>
              <td>
                1. Confirm your terminal proxy is still running.<br>
                2. In Chrome/Edge, accept the <strong>Local Network Access</strong> permission prompt.<br>
                3. Disable <strong>Brave Shields</strong> or strict privacy blockers for <code>dataverseopentools.github.io</code>.<br>
                4. If using Safari or Firefox and <code>https://</code> → <code>http://127.0.0.1</code> is blocked, <a href="#local-repo">clone the repo</a> and open <code>http://127.0.0.1:8787/dvot_host.html</code> directly.
              </td>
            </tr>
            <tr>
              <td><strong><code>404 Not Found</code> at <code>http://127.0.0.1:8787/dvot_host.html</code></strong></td>
              <td>You downloaded only the <code>dev-server</code> proxy files without cloning the full <code>dvot</code> repository. Keep your proxy running in the terminal and open the hosted workbench at <a href="${CORE_ORIGIN}/dvot_host.html" data-core-href="dvot_host.html">https://dataverseopentools.github.io/dvot/dvot_host.html</a> instead!</td>
            </tr>
            <tr>
              <td><strong><code>dev-server.ps1</code> cannot be loaded (running scripts is disabled)</strong></td>
              <td>Run <code>Unblock-File .\\dev-server.ps1</code> once, or start PowerShell with <code>powershell -ExecutionPolicy Bypass -File .\\dev-server\\dev-server.ps1 -Env https://yourorg.crm.dynamics.com</code>.</td>
            </tr>
            <tr>
              <td><strong><code>az</code> is not recognized</strong></td>
              <td>Install Azure CLI (<code>winget install Microsoft.AzureCLI</code> on Windows or <code>brew install azure-cli</code> on macOS), restart your terminal, and run <code>az login</code> — or supply a static token in <code>dev-server.config.json</code>.</td>
            </tr>
            <tr>
              <td><strong>Opening <code>dvot_host.html</code> from <code>file://</code> fails with <code>403</code></strong></td>
              <td>Browser <code>file://</code> pages send <code>Origin: null</code>. Start the proxy with <code>--allow-origin null</code> (Node/.NET) or <code>-AllowOrigin null</code> (PowerShell), or open <code>http://127.0.0.1:8787/dvot_host.html</code> instead.</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  </main>

  ${renderFooter('../')}
  ${renderThemeAndCoreScript('../')}
  <script>
    document.querySelectorAll('[data-copy-block]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const codeEl = btn.parentElement?.querySelector('code');
        if (!codeEl) return;
        try {
          await navigator.clipboard.writeText(codeEl.textContent.trim());
          const prev = btn.textContent;
          btn.textContent = 'Copied!';
          setTimeout(() => { btn.textContent = prev; }, 1500);
        } catch {}
      });
    });
  </script>
</body>
</html>
`;
  validateInlineScripts(html, 'setup/index.html');
  return html;
}

function buildUpdatesPage(orderedTools) {
  const canonicalUrl = `${SITE_ORIGIN}/updates/`;
  const seoTitle = 'Check for Updates — Host & Tool Versions | Dataverse Open Tools';
  const seoDesc = `Compare your installed Dataverse Open Tools Host and tool versions against the latest ${orderedTools.length} releases and download updated Web Resources or custom bundles.`;
  const siteMeta = fs.existsSync(CORE_SITE_META_PATH)
    ? JSON.parse(fs.readFileSync(CORE_SITE_META_PATH, 'utf8'))
    : { hostVersion: '2025.11.1', hostSizeBytes: 0, toolCount: orderedTools.length };
  const analyticsCfg = loadAnalyticsConfig();
  const umamiEnabled = Boolean(String(analyticsCfg?.websiteId || '').trim());

  const initialTools = orderedTools.map(t => ({
    id: t.id,
    wrName: t.wrName,
    name: t.name,
    icon: t.icon || '🔧',
    category: t.category || 'General',
    version: t.version || '1.0.0',
    sizeBytes: t.sizeBytes || 0,
    description: t.description || ''
  }));

  const html = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${renderSeoMeta({ title: seoTitle, description: seoDesc, canonical: canonicalUrl, ogType: 'website', forceAnalytics: true })}
  <style>${SHARED_CSS}
    .upd-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 12px; margin: 18px 0; }
    .upd-stat { background: var(--bg-elev); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; box-shadow: var(--shadow-sm); }
    .upd-stat-lbl { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px; color: var(--text-sec); }
    .upd-stat-val { font-size: 24px; font-weight: 800; margin-top: 4px; color: var(--text); }
    .upd-stat-val.warn { color: var(--warn); }
    .upd-stat-val.ok { color: var(--accent); }
    .upd-actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 14px; }
    .upd-pill-used { background: var(--brand-soft); color: var(--brand); border-color: transparent; }
    .upd-ver-arrow { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
    .upd-empty { padding: 18px; text-align: center; color: var(--text-sec); font-size: 14px; border: 1px dashed var(--border); border-radius: 10px; }
    details summary { cursor: pointer; font-weight: 700; font-size: 15px; }
  </style>
</head>
<body>
  ${renderNav('../', 'updates')}

  <main class="container">
    <nav class="crumbs" aria-label="Breadcrumb">
      <a href="../">Home</a><span class="sep">/</span>
      <strong>Check for Updates</strong>
    </nav>

    <section class="guide-hero">
      <div class="hero-top">
        <div class="tool-hero-ico">🔄</div>
        <div style="flex:1;">
          <div class="meta-row">
            <span class="badge badge-brand" id="upd-mode-badge">Latest Release Directory</span>
            <span class="badge badge-safe" id="upd-host-badge">Latest Host v${esc(siteMeta.hostVersion || '2025.11.1')}</span>
            <span class="badge badge-safe" title="Inside Dynamics 365, DV Open Tools never sends telemetry">Zero Background Telemetry in D365</span>
          </div>
          <h1 id="upd-heading">Dataverse Open Tools — Update Checker</h1>
          <p class="lead" id="upd-lead">Comparing latest available tool versions. Launch this page from inside Host Workbench (<code>⚙️ Settings → Check for Updates</code>) to diff your exact deployed versions.</p>
          <div class="upd-actions" id="upd-cta-row">
            <a class="btn btn-primary" href="${CORE_ORIGIN}/dvot_all_in_one.html" data-core-href="dvot_all_in_one.html" download="dvot_all_in_one.html" data-umami-event="download-all-in-one">📦 Download Latest All-in-One</a>
            <a class="btn" id="btn-rebuild-subset" href="../#bundle-builder" style="display:none;" data-umami-event="open-custom-bundle">🧩 Rebuild Your Custom Bundle →</a>
            <a class="btn" id="btn-dl-host" href="${CORE_ORIGIN}/dvot_host.html" data-core-href="dvot_host.html" download="dvot_host.html" data-umami-event="download-host">⚡ Download Slim Host (dvot_host.html)</a>
          </div>
        </div>
      </div>
    </section>

    <div class="upd-stats" id="upd-stats"></div>

    <div id="upd-sections"></div>

    <section class="card" style="margin-bottom:36px;">
      <p style="font-size:13px;color:var(--text-sec);margin:0;">
        <strong>Privacy Note:</strong> Tools running inside Dynamics 365 / local proxy never make telemetry or update calls. When you open this page from Host Settings, only your Host version, deploy mode, and installed/used tool IDs are shared — never your org URL, environment ID, or user details.
      </p>
    </section>
  </main>

  ${renderFooter('../')}
  ${renderThemeAndCoreScript('../')}
  <script>
    (function () {
      let LATEST_TOOLS = ${JSON.stringify(initialTools).replace(/</g, '\\u003c')};
      let LATEST_META = ${JSON.stringify({ hostVersion: siteMeta.hostVersion || '2025.11.1', hostSizeBytes: siteMeta.hostSizeBytes || 0 }).replace(/</g, '\\u003c')};
      const UMAMI_ENABLED = ${umamiEnabled ? 'true' : 'false'};
      const MODE_LABELS = { aio: 'All-in-One Bundle', bundle: 'Slim Host + Bundle', wr: 'Individual Web Resources', hosted: 'Hosted / Local Workbench' };

      function hEsc(s) {
        return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      }
      function fmtBytes(b) {
        const n = Number(b) || 0;
        if (n < 1024) return n + ' B';
        if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
        return (n / (1024 * 1024)).toFixed(2) + ' MB';
      }
      function semverGt(a, b) {
        const pa = String(a || '0.0.0').split('.').map(Number);
        const pb = String(b || '0.0.0').split('.').map(Number);
        for (let i = 0; i < 3; i++) {
          if ((pa[i] || 0) > (pb[i] || 0)) return true;
          if ((pa[i] || 0) < (pb[i] || 0)) return false;
        }
        return false;
      }
      function coreHref(rel) {
        const qp = new URLSearchParams(location.search).get('core');
        const base = qp ? qp.replace(/\\/+$/, '') : (location.hostname.endsWith('.github.io') ? '/dvot' : (location.port === '8787' ? '' : 'https://dataverseopentools.github.io/dvot'));
        return base ? base + '/' + rel : '../' + rel;
      }

      function parseClientPayload() {
        const raw = (location.hash && location.hash.length > 1)
          ? location.hash.slice(1)
          : (location.search && location.search.length > 1 ? location.search.slice(1) : '');
        const p = new URLSearchParams(raw);
        const hostVersion = p.get('h') || '';
        const mode = p.get('m') || '';
        const tRaw = p.get('t') || '';
        const uRaw = p.get('u') || '';
        const installed = [];
        for (const token of tRaw.split(',').map(x => x.trim()).filter(Boolean)) {
          const at = token.lastIndexOf('@');
          if (at > 0) installed.push({ id: token.slice(0, at).toLowerCase(), version: token.slice(at + 1) });
          else installed.push({ id: token.toLowerCase(), version: '0.0.0' });
        }
        const usedSet = new Set(uRaw.split(',').map(x => x.trim().toLowerCase()).filter(Boolean));
        return { hasPayload: Boolean(hostVersion || installed.length), hostVersion, mode, installed, usedSet };
      }

      function trackUmamiReport(payload, report) {
        if (!UMAMI_ENABLED || !payload.hasPayload) return;
        const dedupKey = 'dvot_upd_tracked::' + (location.hash || location.search);
        try { if (sessionStorage.getItem(dedupKey)) return; } catch {}

        let tries = 0;
        const timer = setInterval(() => {
          tries++;
          if (typeof window.umami?.track === 'function') {
            clearInterval(timer);
            try { sessionStorage.setItem(dedupKey, '1'); } catch {}
            try {
              window.umami.track('updates-check', {
                hostVersion: String(payload.hostVersion || 'unknown').slice(0, 40),
                latestHost: String(LATEST_META.hostVersion || 'unknown').slice(0, 40),
                hostOutdated: Boolean(report.hostOutdated),
                deployMode: String(payload.mode || 'unknown').slice(0, 40),
                installedCount: report.installedCount,
                outdatedCount: report.outdated.length,
                missingCount: report.missing.length,
                usedCount: payload.usedSet.size
              });
              for (const item of report.installedAll) {
                window.umami.track('tool-inventory', {
                  tool: String(item.id).slice(0, 60),
                  version: String(item.installedVer).slice(0, 30),
                  status: item.status,
                  mode: String(payload.mode || 'unknown').slice(0, 30)
                });
              }
              for (const uid of payload.usedSet) {
                const match = report.installedAll.find(x => x.id === uid);
                window.umami.track('tool-used', {
                  tool: String(uid).slice(0, 60),
                  version: String(match?.installedVer || 'unknown').slice(0, 30),
                  mode: String(payload.mode || 'unknown').slice(0, 30)
                });
              }
            } catch {}
          } else if (tries > 40) {
            clearInterval(timer);
          }
        }, 120);
      }

      function computeReport(payload) {
        const latestById = new Map(LATEST_TOOLS.map(t => [t.id.toLowerCase(), t]));
        const installedById = new Map(payload.installed.map(x => [x.id, x]));
        const outdated = [];
        const current = [];
        const custom = [];
        const installedAll = [];

        for (const inst of payload.installed) {
          const lt = latestById.get(inst.id);
          const used = payload.usedSet.has(inst.id);
          if (!lt) {
            custom.push({ id: inst.id, installedVer: inst.version, used });
            installedAll.push({ id: inst.id, installedVer: inst.version, status: 'custom' });
            continue;
          }
          const isOld = inst.version === '0.0.0' || semverGt(lt.version, inst.version);
          const row = { ...lt, installedVer: inst.version, used };
          if (isOld) {
            outdated.push(row);
            installedAll.push({ id: lt.id, installedVer: inst.version, status: 'outdated' });
          } else {
            current.push(row);
            installedAll.push({ id: lt.id, installedVer: inst.version, status: 'current' });
          }
        }

        const missing = payload.hasPayload
          ? LATEST_TOOLS.filter(t => !installedById.has(t.id.toLowerCase()))
          : [];
        const hostOutdated = Boolean(payload.hostVersion && LATEST_META.hostVersion && semverGt(LATEST_META.hostVersion, payload.hostVersion));
        return {
          hostOutdated,
          installedCount: payload.installed.length,
          outdated,
          current,
          missing,
          custom,
          installedAll
        };
      }

      function renderToolRows(rows, kind) {
        return rows.map(t => {
          const usedTag = t.used ? ' <span class="badge upd-pill-used">Used this session</span>' : '';
          const verCol = kind === 'outdated'
            ? '<td class="upd-ver-arrow">v' + hEsc(t.installedVer) + ' &rarr; <strong>v' + hEsc(t.version) + '</strong></td>'
            : (kind === 'current'
              ? '<td class="upd-ver-arrow">v' + hEsc(t.installedVer) + '</td>'
              : '<td class="upd-ver-arrow"><strong>v' + hEsc(t.version) + '</strong></td>');
          const fileUrl = coreHref('tools/' + t.wrName);
          return '<tr>' +
            '<td><strong>' + hEsc(t.icon) + ' ' + hEsc(t.name) + '</strong>' + usedTag + '<div style="font-size:12px;color:var(--text-sec);margin-top:2px;">' + hEsc(t.description) + '</div></td>' +
            '<td><span class="badge">' + hEsc(t.category) + '</span></td>' +
            verCol +
            '<td>' + hEsc(fmtBytes(t.sizeBytes)) + '</td>' +
            '<td style="white-space:nowrap;">' +
              '<a class="btn btn-sm" href="../tools/' + encodeURIComponent(t.id) + '/">📖 Guide</a> ' +
              '<a class="btn btn-sm btn-primary" href="' + hEsc(fileUrl) + '" download="' + hEsc(t.wrName) + '" data-umami-event="download-tool" data-umami-event-tool="' + hEsc(t.id) + '">⬇ Save</a>' +
            '</td>' +
          '</tr>';
        }).join('');
      }

      function renderTableCard(title, sub, rows, kind, collapsible = false) {
        if (!rows.length) return '';
        const tbl = '<table class="doc-table"><thead><tr><th>Tool</th><th>Category</th><th>Version</th><th>Size</th><th>Actions</th></tr></thead><tbody>' +
          renderToolRows(rows, kind) +
          '</tbody></table>';
        if (collapsible) {
          return '<section class="card"><details><summary>' + hEsc(title) + ' (' + rows.length + ')</summary><p style="color:var(--text-sec);margin:8px 0 12px;">' + sub + '</p>' + tbl + '</details></section>';
        }
        return '<section class="card"><h2>' + hEsc(title) + ' (' + rows.length + ')</h2><p style="color:var(--text-sec);margin-bottom:10px;">' + sub + '</p>' + tbl + '</section>';
      }

      function renderPage(triggerUmami) {
        const payload = parseClientPayload();
        const report = computeReport(payload);
        const modeLabel = MODE_LABELS[payload.mode] || 'Latest Release Directory';
        document.getElementById('upd-mode-badge').textContent = payload.hasPayload ? ('Deployment: ' + modeLabel) : 'Latest Release Directory';

        const hostBadge = document.getElementById('upd-host-badge');
        if (payload.hostVersion) {
          hostBadge.textContent = report.hostOutdated
            ? ('Host Update Available: v' + payload.hostVersion + ' → v' + LATEST_META.hostVersion)
            : ('Host Up to Date (v' + payload.hostVersion + ')');
          hostBadge.className = 'badge ' + (report.hostOutdated ? 'badge-write' : 'badge-safe');
        } else {
          hostBadge.textContent = 'Latest Host v' + (LATEST_META.hostVersion || '2025.11.1');
        }

        const subsetBtn = document.getElementById('btn-rebuild-subset');
        if (payload.hasPayload && payload.installed.length && payload.installed.length < LATEST_TOOLS.length) {
          const ids = payload.installed.map(x => x.id).join(',');
          const modeQs = payload.mode === 'bundle' ? '&mode=bundle' : '';
          subsetBtn.href = '../?tools=' + encodeURIComponent(ids) + modeQs + '#bundle-builder';
          subsetBtn.textContent = '🧩 Rebuild Your ' + payload.installed.length + '-Tool Bundle →';
          subsetBtn.style.display = 'inline-flex';
        } else {
          subsetBtn.style.display = 'none';
        }

        const lead = document.getElementById('upd-lead');
        const heading = document.getElementById('upd-heading');
        if (!payload.hasPayload) {
          heading.textContent = 'Latest Releases & Update Checker';
          lead.innerHTML = 'Browse current versions across all <strong>' + LATEST_TOOLS.length + '</strong> tools. To diff your exact installed tools automatically, click <strong>⚙️ Settings → Check for Updates</strong> inside Host Workbench.';
        } else if (report.outdated.length === 0 && !report.hostOutdated) {
          heading.textContent = 'You are up to date!';
          lead.innerHTML = 'All <strong>' + report.installedCount + '</strong> installed tools and Host <code>v' + hEsc(payload.hostVersion) + '</code> match the latest release.' +
            (report.missing.length ? ' Plus <strong>' + report.missing.length + '</strong> additional tool(s) are available if you want them.' : '');
        } else {
          heading.textContent = (report.outdated.length + (report.hostOutdated ? 1 : 0)) + ' Update(s) Available';
          lead.innerHTML = 'Checked <strong>' + report.installedCount + '</strong> installed tools under <strong>' + hEsc(modeLabel) + '</strong>. Download individual updated Web Resources below or upgrade in one step.';
        }

        const statsHtml = payload.hasPayload
          ? '<div class="upd-stat"><div class="upd-stat-lbl">Installed Tools</div><div class="upd-stat-val">' + report.installedCount + ' / ' + LATEST_TOOLS.length + '</div></div>' +
            '<div class="upd-stat"><div class="upd-stat-lbl">Updates Available</div><div class="upd-stat-val ' + (report.outdated.length ? 'warn' : 'ok') + '">' + report.outdated.length + '</div></div>' +
            '<div class="upd-stat"><div class="upd-stat-lbl">Up to Date</div><div class="upd-stat-val ok">' + report.current.length + '</div></div>' +
            '<div class="upd-stat"><div class="upd-stat-lbl">Not Installed Yet</div><div class="upd-stat-val">' + report.missing.length + '</div></div>'
          : '<div class="upd-stat"><div class="upd-stat-lbl">Latest Host</div><div class="upd-stat-val">v' + hEsc(LATEST_META.hostVersion) + '</div></div>' +
            '<div class="upd-stat"><div class="upd-stat-lbl">Built-in Tools</div><div class="upd-stat-val">' + LATEST_TOOLS.length + '</div></div>';
        document.getElementById('upd-stats').innerHTML = statsHtml;

        let sections = '';
        if (payload.hasPayload) {
          sections += renderTableCard('⬆ Updates Available', 'These installed tools have a newer version available.', report.outdated, 'outdated', false);
          sections += renderTableCard('✨ New Tools Not in Your Deployment', 'These built-in tools are not currently in your bundle or Web Resource prefix.', report.missing, 'missing', true);
          sections += renderTableCard('✔ Up to Date', 'Your deployed version already matches the latest release.', report.current, 'current', report.outdated.length > 0);
          if (report.custom.length) {
            sections += '<section class="card"><h2>🧩 Custom / Local Tools (' + report.custom.length + ')</h2><p style="color:var(--text-sec);margin-bottom:8px;">Tools in your deployment not listed in the standard catalog:</p><p><code>' +
              report.custom.map(c => hEsc(c.id + ' v' + c.installedVer)).join('</code>, <code>') + '</code></p></section>';
          }
        } else {
          sections += renderTableCard('📦 All Built-in Tools & Current Versions', 'Download individual HTML Web Resources or pack a custom bundle on the home page.', LATEST_TOOLS, 'latest', false);
        }
        document.getElementById('upd-sections').innerHTML = sections || '<div class="upd-empty">No tools found to compare.</div>';

        if (triggerUmami) trackUmamiReport(payload, report);
      }

      renderPage(false);
      if (location.protocol !== 'file:') {
        Promise.all([
          fetch(coreHref('tools/manifest.json'), { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null),
          fetch(coreHref('tools/site-meta.json'), { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
        ]).then(([list, meta]) => {
          if (Array.isArray(list) && list.length) {
            LATEST_TOOLS = list.map(m => ({
              id: m.id, wrName: m.wrName, name: m.name, icon: m.icon || '🔧',
              category: m.category || 'General', version: m.version || '1.0.0',
              sizeBytes: m.sizeBytes || 0, description: m.description || ''
            }));
          }
          if (meta && meta.hostVersion) LATEST_META = meta;
          renderPage(true);
        });
      } else {
        renderPage(true);
      }
      window.addEventListener('hashchange', () => renderPage(true));
    })();
  </script>
</body>
</html>
`;
  validateInlineScripts(html, 'updates/index.html');
  return html;
}

function buildSitemap(orderedTools, categories) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${SITE_ORIGIN}/`, priority: '1.0', changefreq: 'weekly' },
    { loc: `${SITE_ORIGIN}/setup/`, priority: '0.95', changefreq: 'weekly' },
    { loc: `${SITE_ORIGIN}/guides/`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${SITE_ORIGIN}/updates/`, priority: '0.75', changefreq: 'weekly' },
    ...categories.map(c => ({ loc: `${SITE_ORIGIN}/categories/${categorySlug(c)}/`, priority: '0.85', changefreq: 'weekly' })),
    ...orderedTools.map(t => ({ loc: `${SITE_ORIGIN}/tools/${t.id}/`, priority: '0.8', changefreq: 'monthly' }))
  ];
  const entries = urls.map(u => `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

function buildLlmsTxt(orderedTools, categories) {
  const lines = [
    '# Dataverse Open Tools',
    '',
    `> ${orderedTools.length} free, zero-trust single-file HTML developer tools for Microsoft Dataverse & Power Platform.`,
    '',
    `- Public Site & Bundle Builder: ${SITE_ORIGIN}/`,
    `- Setup & Usage Guide: ${SITE_ORIGIN}/setup/`,
    `- All Tool Guides: ${SITE_ORIGIN}/guides/`,
    `- Update Checker: ${SITE_ORIGIN}/updates/`,
    `- Hosted Workbench: ${CORE_ORIGIN}/dvot_host.html`,
    `- Core Source Repository: https://github.com/DataverseOpenTools/dvot`,
    '',
    '## Categories',
    ...categories.map(c => `- [${c}](${SITE_ORIGIN}/categories/${categorySlug(c)}/): ${CATEGORY_INFO[c]?.summary || ''}`),
    '',
    '## Tools',
    ...orderedTools.map(t => `- [${t.name}](${SITE_ORIGIN}/tools/${t.id}/) (${t.category}) — ${t.description} | Launch: ${CORE_ORIGIN}/dvot_host.html?tool=${t.id}`)
  ];
  return lines.join('\n') + '\n';
}

function syncHomeHtml(orderedTools, guides, categories) {
  if (!fs.existsSync(INDEX_HTML_PATH)) return;
  let html = fs.readFileSync(INDEX_HTML_PATH, 'utf8');

  const ssrCats = ['All', ...categories].map(c => {
    const count = c === 'All' ? orderedTools.length : orderedTools.filter(t => t.category === c).length;
    return `<button class="cat-pill${c === 'All' ? ' active' : ''}" data-cat="${esc(c)}">${esc(c)} (${count})</button>`;
  }).join('');

  const ssrCards = orderedTools.map(t => {
    const fileName = t.wrName;
    const sizeLbl = formatBytes(t.sizeBytes);
    const launchUrl = `${CORE_ORIGIN}/dvot_host.html?tool=${encodeURIComponent(t.id)}`;
    const fileUrl = `${CORE_ORIGIN}/${t.file}`;
    return `
        <article class="tool-card">
          <div>
            <div class="tool-top">
              <div class="tool-ico">${t.icon}</div>
              <div>
                <div class="tool-title-row">
                  <span class="tool-title">${esc(t.name)}</span>
                  <span class="tool-cat">${esc(t.category)}</span>
                  <span class="tool-size">${esc(sizeLbl)}</span>
                </div>
                <p class="tool-desc">${esc(t.description)}</p>
              </div>
              <label class="tool-chk-wrap" title="Include in custom tool bundle">
                <input type="checkbox" class="tool-chk" data-tool-id="${esc(t.id)}" />
              </label>
            </div>
          </div>
          <div class="tool-foot">
            <span class="tool-file" title="${esc(t.file)}">${esc(fileName)} · v${esc(t.version)}</span>
            <div class="tool-links">
              <a class="btn btn-sm" href="tools/${encodeURIComponent(t.id)}/" title="Read user guide for ${esc(t.name)}">📖 Guide</a>
              <a class="btn btn-sm" href="${esc(fileUrl)}" download="${esc(fileName)}" title="Download single HTML file (${esc(sizeLbl)})">⬇ Save</a>
              <a class="btn btn-sm btn-primary" href="${esc(launchUrl)}">Open →</a>
            </div>
          </div>
        </article>`;
  }).join('');

  const analyticsTag = renderAnalyticsTag(false);
  html = html.replace(
    /<!-- SSR_ANALYTICS_START -->[\s\S]*?<!-- SSR_ANALYTICS_END -->/,
    `<!-- SSR_ANALYTICS_START -->${analyticsTag}<!-- SSR_ANALYTICS_END -->`
  );
  html = html.replace(
    /<!-- SSR_CATS_START -->[\s\S]*?<!-- SSR_CATS_END -->/,
    `<!-- SSR_CATS_START -->${ssrCats}<!-- SSR_CATS_END -->`
  );
  html = html.replace(
    /<!-- SSR_TOOLS_START -->[\s\S]*?<!-- SSR_TOOLS_END -->/,
    `<!-- SSR_TOOLS_START -->${ssrCards}\n        <!-- SSR_TOOLS_END -->`
  );
  html = html.replace(/(<strong id="hero-tools-count">)[^<]*(<\/strong>)/, `$1${orderedTools.length}$2`);
  html = html.replace(/(<span id="tools-count">)[^<]*(<\/span>)/, `$1${orderedTools.length}$2`);
  html = html.replace(/(<span id="all-count">)[^<]*(<\/span>)/, `$1${orderedTools.length}$2`);

  if (fs.existsSync(CORE_SITE_META_PATH)) {
    const meta = JSON.parse(fs.readFileSync(CORE_SITE_META_PATH, 'utf8'));
    if (typeof meta.hostSizeBytes === 'number' && meta.hostSizeBytes > 0) {
      html = html.replace(/let HOST_SIZE_BYTES = \d+;/, `let HOST_SIZE_BYTES = ${meta.hostSizeBytes};`);
      html = html.replace(/(<span id="host-size-lbl">)[^<]*(<\/span>)/, `$1${formatBytes(meta.hostSizeBytes)}$2`);
    }
    if (Array.isArray(meta.devServerFiles) && meta.devServerFiles.length) {
      const dsFormatted = JSON.stringify(meta.devServerFiles, null, 6)
        .replace(/^\[/, '[\n      ')
        .replace(/\n\]$/, '\n    ]');
      const prettyEntries = meta.devServerFiles.map(d =>
        `      { path: '${d.path}', archivePath: '${d.archivePath}', group: '${d.group}', sizeBytes: ${d.sizeBytes} }`
      ).join(',\n');
      void dsFormatted;
      html = html.replace(
        /let DEV_SERVER_FILES = \[[\s\S]*?\n\s{4}\];/,
        `let DEV_SERVER_FILES = [\n${prettyEntries}\n    ];`
      );
      for (const d of meta.devServerFiles) {
        const escapedPath = d.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(data-core-href="${escapedPath}"[^>]*>[^<]*\\()[^)]+(\\))`);
        html = html.replace(re, `$1${formatBytes(d.sizeBytes)}$2`);
      }
      const formatDevZipLabel = files => {
        const coreRoot = path.resolve(SITE_ROOT, '..', 'dvot');
        let allPresent = files.length > 0;
        let zipBytes = 22; // End of Central Directory record
        for (const f of files) {
          const fullPath = path.join(coreRoot, f.path);
          if (!fs.existsSync(fullPath)) { allPresent = false; break; }
          const raw = fs.readFileSync(fullPath);
          const comp = zlib.deflateRawSync(raw);
          const useDeflate = comp.length < raw.length;
          const nameLen = Buffer.byteLength(f.archivePath, 'utf8');
          zipBytes += (30 + nameLen) + (useDeflate ? comp.length : raw.length) + (46 + nameLen);
        }
        if (allPresent) return `~${formatBytes(zipBytes)}`;
        const rawTotal = files.reduce((s, f) => s + (f.sizeBytes || 0), 0);
        return `${formatBytes(rawTotal)} raw`;
      };
      const dotnetFiles = meta.devServerFiles.filter(f => f.group === 'dotnet' || f.group === 'cfg' || f.group === 'doc');
      html = html.replace(/(id="btn-dl-ds-dotnet"[^>]*>📦 C# \.NET Project \(\.zip · )[^)]+(\)<\/button>)/, `$1${formatDevZipLabel(dotnetFiles)}$2`);
      html = html.replace(/(id="btn-dl-ds-all"[^>]*>📦 All Dev Servers \(\.zip · )[^)]+(\)<\/button>)/, `$1${formatDevZipLabel(meta.devServerFiles)}$2`);
    }
  }

  validateInlineScripts(html, 'index.html');
  fs.writeFileSync(INDEX_HTML_PATH, html, 'utf8');
}

function main() {
  const catalog = loadCatalog();
  const guides = JSON.parse(fs.readFileSync(GUIDES_PATH, 'utf8'));
  const orderedTools = [...catalog].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  const byId = new Map(orderedTools.map(t => [t.id, t]));
  const categories = [...new Set(orderedTools.map(t => t.category))];

  const searchIndex = orderedTools.map(t => ({
    id: t.id,
    name: t.name,
    icon: t.icon || '🔧',
    category: t.category,
    description: t.description || ''
  }));
  fs.writeFileSync(path.join(SITE_ROOT, 'data', 'search-index.js'), `window.__DVOT_TOOLS = ${JSON.stringify(searchIndex)};\n`, 'utf8');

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

  for (const cat of categories) {
    const slug = categorySlug(cat);
    const outDir = path.join(SITE_ROOT, 'categories', slug);
    fs.mkdirSync(outDir, { recursive: true });
    const toolsInCat = orderedTools.filter(t => t.category === cat);
    fs.writeFileSync(path.join(outDir, 'index.html'), buildCategoryPage(cat, toolsInCat, categories, guides), 'utf8');
  }

  const setupDir = path.join(SITE_ROOT, 'setup');
  fs.mkdirSync(setupDir, { recursive: true });
  fs.writeFileSync(path.join(setupDir, 'index.html'), buildSetupPage(orderedTools), 'utf8');

  const guidesDir = path.join(SITE_ROOT, 'guides');
  fs.mkdirSync(guidesDir, { recursive: true });
  fs.writeFileSync(path.join(guidesDir, 'index.html'), buildGuidesIndex(orderedTools, guides), 'utf8');

  const updatesDir = path.join(SITE_ROOT, 'updates');
  fs.mkdirSync(updatesDir, { recursive: true });
  fs.writeFileSync(path.join(updatesDir, 'index.html'), buildUpdatesPage(orderedTools), 'utf8');

  fs.writeFileSync(path.join(SITE_ROOT, 'sitemap.xml'), buildSitemap(orderedTools, categories), 'utf8');
  fs.writeFileSync(path.join(SITE_ROOT, 'llms.txt'), buildLlmsTxt(orderedTools, categories), 'utf8');

  syncHomeHtml(orderedTools, guides, categories);

  console.log(`PASS: Built setup/index.html, updates/index.html, ${orderedTools.length} tool guides, ${categories.length} category hubs, guides/index.html, llms.txt, and sitemap.xml (${orderedTools.length + categories.length + 4} URLs).`);
}

main();
