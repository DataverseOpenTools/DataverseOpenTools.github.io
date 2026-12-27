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
const FAVICON_TAG = `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%23066fcb'/%3E%3Cstop offset='100%25' stop-color='%230e7679'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='14' fill='url(%23g)'/%3E%3Cg fill='%23f59f0c'%3E%3Cpath d='M19 18L5 32l14 14v-4l-10-10 10-10z'/%3E%3Cpath d='M45 18l14 14-14 14v-4l10-10-10-10z'/%3E%3Cpath d='M41 8L18 35.5h12.8L22.5 56 46 28.5H33.2z'/%3E%3C/g%3E%3C/svg%3E" />`;

const CATEGORY_INFO = {
  Configuration: {
    slug: 'configuration',
    icon: '⚙️',
    headline: 'Microsoft Dataverse Configuration, Apps, Views & Environment Variables Tools',
    summary: 'Inspect and manage Model-Driven Apps, SiteMaps, Environment Variables, User Settings, and cross-user Personal Views, Charts, and Dashboards in Microsoft Dataverse.'
  },
  Data: {
    slug: 'data',
    icon: '📊',
    headline: 'Microsoft Dataverse Data Import, Bulk Operations & Storage Analysis Tools',
    summary: 'Inspect any hidden record fields, count rows across custom and standard tables, detect duplicates, import CSV/JSON records, analyze storage bloat, and execute safe bulk updates.'
  },
  Diagnostics: {
    slug: 'diagnostics',
    icon: '🕵️',
    headline: 'Microsoft Dataverse Audit History, Plugin Traces & Automation Diagnostics Tools',
    summary: 'Trace multi-hop automation cascades, correlate Audits, Plugin Traces, Flow Runs, and System Jobs on a unified timeline, and map all automation per table.'
  },
  Extensibility: {
    slug: 'extensibility',
    icon: '🧩',
    headline: 'Microsoft Dataverse Plugins, Custom APIs, Webhooks & Web Resource Tools',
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
    headline: 'Microsoft Dataverse Schema Browser, ERD Diagram, FormXML & Translation Tools',
    summary: 'Explore EntityDefinitions and Global OptionSets, render pure-SVG ERD diagrams (or copy Mermaid), audit FormXML & ViewXML, and export multi-language labels.'
  },
  Query: {
    slug: 'query',
    icon: '🔍',
    headline: 'Microsoft Dataverse FetchXML, SQL Query & OData Web API Tools',
    summary: 'Build FetchXML visually, execute FetchXML with paging-cookie pagination, run read-only T-SQL queries (?sql=), and test CRUD OData Web API requests with snippets.'
  },
  Security: {
    slug: 'security',
    icon: '🛡️',
    headline: 'Microsoft Dataverse Security Role Matrix, Access Checker & Column Security Tools',
    summary: 'Diagnose effective record permissions via RetrievePrincipalAccess, compare Security Role privilege matrices side-by-side, manage Column Security Profiles, and explore Business Units & Queues.'
  },
  Solutions: {
    slug: 'solutions',
    icon: '📦',
    headline: 'Microsoft Dataverse Solution Inspector, Missing Dependencies & Solution Layers Tools',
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
  <meta property="og:image:alt" content="Dataverse Open Tools - 40+ zero-trust single-file HTML utilities for Microsoft Dataverse" />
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
      display: inline-flex; align-items: center; justify-content: center;
      overflow: hidden; flex-shrink: 0;
      box-shadow: 0 4px 12px rgba(6, 111, 203, 0.25);
    }
    .brand-icon img { width: 100%; height: 100%; display: block; }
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
              '<a href="' + hEsc(coreUrl('?tool=' + encodeURIComponent(t.id))) + '">Open →</a>' +
            '</div>' +
          '</div>'
        ).join('');
        const foot = '<a href="' + hEsc(rootPrefix) + 'tools/?q=' + encodeURIComponent(raw) + '" class="nav-search-foot">Show ' + matches.length + ' match' + (matches.length === 1 ? '' : 'es') + ' in All Tools →</a>';
        navDropEl.innerHTML = rows + foot;
        navDropEl.hidden = false;
      }

      navSearchEl.addEventListener('input', renderDrop);
      navSearchEl.addEventListener('focus', () => { if (navSearchEl.value.trim()) renderDrop(); });
      navSearchEl.addEventListener('keydown', e => {
        if (e.key === 'Escape') { navDropEl.hidden = true; navSearchEl.blur(); }
        else if (e.key === 'Enter' && navSearchEl.value.trim()) {
          e.preventDefault();
          location.href = rootPrefix + 'tools/?q=' + encodeURIComponent(navSearchEl.value.trim());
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
        <span class="brand-icon"><img src="${prefixToRoot}assets/logo.svg" alt="" width="32" height="32" /></span>
        <span class="brand-text">Dataverse Open Tools</span>
      </a>
      <nav class="nav-links">
        <a href="${prefixToRoot}tools/" class="${activeKey === 'tools' ? 'active' : ''}">Tools</a>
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
        <a href="${CORE_ORIGIN}/" data-core-href="" class="btn btn-primary">Open Host →</a>
      </div>
    </div>
  </header>`;
}

function renderFooter(prefixToRoot) {
  return `
  <footer>
    <div class="container footer-inner">
      <div><img src="${prefixToRoot}assets/logo.svg" alt="" width="18" height="18" style="vertical-align:-3px;border-radius:4px;margin-right:5px;" /><strong>Dataverse Open Tools</strong> · Zero-trust open workbench for Dataverse</div>
      <div class="footer-links">
        <a href="${prefixToRoot}setup/">Setup &amp; Usage Guide</a>
        <a href="${prefixToRoot}guides/">All Tool Guides</a>
        <a href="${prefixToRoot}updates/">Check for Updates</a>
        <a href="${CORE_ORIGIN}/" data-core-href="">Host Workbench</a>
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
  const launchRel = `?tool=${encodeURIComponent(tool.id)}`;
  const seoTitle = `${tool.name} - Microsoft Dataverse ${tool.category} Tool & Guide | Dataverse Open Tools`;
  const seoDesc = `${tool.description} Free, zero-trust Microsoft Dataverse & Power Platform browser/Web Resource tool.`;

  const validYtId = /^[A-Za-z0-9_-]{11}$/.test(String(guide.youtubeId || '').trim()) ? String(guide.youtubeId).trim() : '';
  const videoTitle = String(guide.youtubeTitle || `${tool.name} Walkthrough - Microsoft Dataverse`).trim();
  const videoLd = validYtId ? [{
    '@type': 'VideoObject',
    name: videoTitle,
    description: stripMd(guide.summary),
    thumbnailUrl: `https://i.ytimg.com/vi/${validYtId}/hqdefault.jpg`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${validYtId}`,
    contentUrl: `https://www.youtube.com/watch?v=${validYtId}`
  }] : [];
  const videoSectionHtml = validYtId ? `<section id="video" class="card" style="grid-column: 1 / -1;">
        <h2>🎬 Video Walkthrough</h2>
        <div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:10px;border:1px solid var(--border);background:#000;">
          <iframe src="https://www.youtube-nocookie.com/embed/${esc(validYtId)}?rel=0" title="${esc(videoTitle)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;"></iframe>
        </div>
      </section>
      ` : '';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      ...videoLd,
      {
        '@type': 'SoftwareApplication',
        name: `${tool.name} - Dataverse Open Tools`,
        applicationCategory: 'DeveloperApplication',
        applicationSubCategory: `Microsoft Dataverse ${tool.category}`,
        operatingSystem: 'Any (Web Browser)',
        keywords: `Microsoft Dataverse, Power Platform, Dynamics 365, ${tool.category}, ${tool.name}`,
        about: {
          '@type': 'Thing',
          name: 'Microsoft Dataverse',
          sameAs: 'https://www.microsoft.com/en-us/power-platform/products/dataverse'
        },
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
      ${validYtId ? '<a class="jump-link" href="#video">Video</a>\n      ' : ''}<a class="jump-link" href="#prerequisites">Prerequisites</a>
      <a class="jump-link" href="#steps">Step-by-Step</a>
      <a class="jump-link" href="#features">Key Features</a>
      <a class="jump-link" href="#security">Security &amp; Permissions</a>
      <a class="jump-link" href="#tips">Tips &amp; Troubleshooting</a>
      <a class="jump-link" href="#related">Related Tools</a>
    </div>

    <div class="guide-grid">
      ${videoSectionHtml}<section id="prerequisites" class="card">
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
    const launchRel = `?tool=${encodeURIComponent(t.id)}`;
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
  const seoTitle = `Tool User Guides (40+ Dataverse Utilities) | Dataverse Open Tools`;
  const seoDesc = `Step-by-step user guides, required Dataverse security privileges, and Zero-Trust / Safe Mode notes for 40+ free browser-based Dataverse Open Tools utilities across ${orderedTools.length} unified tools.`;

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
    const launchRel = `?tool=${encodeURIComponent(t.id)}`;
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
      <h1>Dataverse Open Tools - User Guides</h1>
      <p class="lead">Step-by-step documentation, required Dataverse security privileges, Zero-Trust &amp; Safe Mode Security Gateway notes, and troubleshooting tips for 40+ utilities organized into ${orderedTools.length} unified single-file tools.</p>
      <div class="callout tip" style="margin-top:14px;margin-bottom:0;">
        <strong>First time here?</strong> Looking for how to install, authenticate, or connect to your Dataverse org? Read the <a href="../setup/"><strong>Setup &amp; Usage Guide →</strong></a>
      </div>
    </section>

    <div class="jump-bar" aria-label="Category hub pages">
      ${categoryHubLinks}
    </div>

    <div class="guides-toolbar">
      <input id="guide-search" class="search-box" type="search" placeholder="Search tool guides by name, API, or keyword..." />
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
  const seoTitle = 'Setup & Usage Guide - How to Install, Connect & Use Dataverse Open Tools';
  const seoDesc = `Setup guide for Dataverse Open Tools: upload 1 ~419 KB HTML Web Resource with 40+ utilities in Dynamics 365, or run online using an in-memory Bearer token (plus optional Pro-Code local proxy).`;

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
          { '@type': 'HowToStep', position: 1, name: 'Choose how to run', text: 'Upload the 1-file ~419 KB Web Resource inside Dynamics 365 (zero tokens or CLI), or open the Online Workbench in your browser with a Bearer token.' },
          { '@type': 'HowToStep', position: 2, name: 'Connect to Dataverse', text: 'Inside Dynamics 365, open the published Web Resource URL. Online, paste an org-scoped Bearer token from Azure Cloud Shell or Azure CLI to auto-fill your org URL (or connect a Pro-Code local proxy).' },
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
            <span class="badge">40+ Utilities Included</span>
          </div>
          <h1>Setup &amp; Usage Guide</h1>
          <p class="lead">Dataverse Open Tools runs two easy ways: upload <strong>1 All-in-One HTML file</strong> inside Dynamics 365, or run <strong>online in your browser</strong> with a pasted Bearer token. Pro-code local proxy &amp; custom bundle options are tucked neatly below.</p>
          <div class="hero-actions">
            <a class="btn btn-primary" href="${CORE_ORIGIN}/dvot_all_in_one.html" data-core-href="dvot_all_in_one.html" download="dvot_all_in_one.html">📦 1. Download D365 Web Resource (~419 KB)</a>
            <a href="#power-platform" class="btn">☁️ Option A: Inside Dynamics 365</a>
            <a href="#hosted-direct" class="btn">🌐 Option B: Grab Token &amp; Run Online</a>
            <a href="#hosted-proxy" class="btn">👩‍💻 Pro-Code: Local Proxy &amp; Repo</a>
            <a href="#using-workbench" class="btn">🧭 Using the Workbench</a>
          </div>
        </div>
      </div>
    </section>

    <div class="jump-bar">
      <a class="jump-link" href="#choose">Overview</a>
      <a class="jump-link" href="#power-platform">A. 1-File All-in-One (D365)</a>
      <a class="jump-link" href="#hosted-direct">B. Grab Bearer Token (Online)</a>
      <a class="jump-link" href="#using-workbench">Using the Workbench</a>
      <a class="jump-link" href="#security">Security Gateway</a>
      <a class="jump-link" href="#hosted-proxy">Pro-Code: Local Proxy</a>
      <a class="jump-link" href="#local-repo">Pro-Code: Clone Repo</a>
      <a class="jump-link" href="#troubleshooting">Troubleshooting</a>
    </div>

    <div class="guide-grid">
      <section id="choose" class="card">
        <h2>🧭 1. Two Main Ways to Use Dataverse Open Tools</h2>
        <p style="color:var(--text-sec);margin-bottom:12px;">Both run the exact same workbench and 40+ utilities - pick whichever fits your environment best:</p>
        <div class="setup-grid" style="grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));">
          <div class="setup-card">
            <div>
              <h3>📦 Way 1 - 1-File All-in-One (Inside Dynamics 365)</h3>
              <p><strong>Easiest for teams &amp; makers</strong> - zero CLI, zero tokens, zero CORS.</p>
              <ul class="bullet-list" style="margin-top:8px;font-size:12.5px;">
                <li>Download 1 compressed file (<code>dvot_all_in_one.html</code>, ~419 KB)</li>
                <li>Upload as a single HTML Web Resource &amp; Publish</li>
                <li>Uses your active Dynamics 365 browser session</li>
              </ul>
            </div>
            <a class="btn btn-sm btn-primary" href="#power-platform">View Dynamics 365 Steps ↓</a>
          </div>
          <div class="setup-card">
            <div>
              <h3>🌐 Way 2 - Run Online with a Bearer Token</h3>
              <p><strong>Fastest across Dev / UAT / Prod</strong> - nothing uploaded into Dataverse.</p>
              <ul class="bullet-list" style="margin-top:8px;font-size:12.5px;">
                <li>Open <code>dataverseopentools.github.io/dvot/</code> and paste a token</li>
                <li>Environment URL auto-fills from the token's <code>aud</code> claim</li>
                <li>Token lives strictly in tab RAM and clears on close</li>
              </ul>
            </div>
            <a class="btn btn-sm btn-primary" href="#hosted-direct">How to Grab a Bearer Token ↓</a>
          </div>
        </div>
        <div class="callout" style="margin-top:14px;margin-bottom:0;">
          <strong>Other options:</strong> Want only a few specific tools? Expand the <a href="../tools/#custom-bundle-details">Custom Bundle Builder</a> on the Tools page. Building custom tools or want multi-env CLI proxy auth? Jump to <a href="#hosted-proxy">Pro-Code: Local Proxy &amp; Dev Repo ↓</a>.
        </div>
      </section>

      <section id="power-platform" class="card">
        <h2>📦 2. Way 1 - Single-File All-in-One Inside Dynamics 365</h2>
        <p style="color:var(--text-sec);margin-bottom:12px;">No terminal, no CLI, and no local server required. Deploy the entire suite as <strong>one single HTML Web Resource</strong> (<code>dvot_all_in_one.html</code>, ~419 KB - ~8% of Dataverse's 5 MB limit).</p>
        <ol class="step-list">
          <li><div>
            <strong>Download All-in-One HTML:</strong>
            <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:8px;">
              <a class="btn btn-sm btn-primary" href="${CORE_ORIGIN}/dvot_all_in_one.html" data-core-href="dvot_all_in_one.html" download="dvot_all_in_one.html">📦 Download D365 Web Resource (~419 KB)</a>
            </div>
            <p style="margin-top:6px;font-size:13px;color:var(--text-sec);">All 40+ utilities (${orderedTools.length} unified single-file tools) are gzip-compressed inside <code>dvot_all_in_one.html</code>. It works under any solution publisher prefix with zero settings changes.</p>
          </div></li>
          <li><div>
            <strong>Upload as an HTML Web Resource in Power Apps:</strong>
            <br>Open <a href="https://make.powerapps.com" target="_blank" rel="noopener">make.powerapps.com</a> → select your environment → <strong>Solutions</strong> → open an unmanaged Solution → <strong>+ New → More → Web resource</strong> → upload <code>dvot_all_in_one.html</code> with <strong>Type = Webpage (HTML)</strong> and a name ending in <code>.html</code>.
          </div></li>
          <li><div>
            <strong>Publish All Customizations</strong> in the solution (or publish the new Web Resource).
          </div></li>
          <li><div>
            <strong>Open the Workbench:</strong>
            Open your uploaded Web Resource in the solution and click its <strong>URL</strong> link (e.g. <code>https://yourorg.crm.dynamics.com/WebResources/new_dvot_all_in_one.html</code>), or add it as a Web Resource page inside any Model-Driven App SiteMap for 1-click access.
          </div></li>
        </ol>

        <details style="margin-top:14px;border:1px solid var(--border);border-radius:10px;padding:10px 14px;background:var(--bg);">
          <summary style="cursor:pointer;font-weight:600;font-size:13px;color:var(--text-sec);">Optional: Prefer Slim Host + Custom Subset Bundle or Individual Tools?</summary>
          <div style="margin-top:10px;font-size:13px;color:var(--text-sec);">
            <p>You can download <a href="${CORE_ORIGIN}/dvot_host.html" data-core-href="dvot_host.html" download="dvot_host.html">slim <code>dvot_host.html</code> (${esc(hostSizeLabel)})</a> alongside a smaller subset built in the <a href="../tools/#custom-bundle-details">Custom Bundle Builder</a>, or save individual <code>tools/dvot_*.html</code> files directly.</p>
            <p style="margin-top:6px;">If you deploy separate modular Web Resources under a non-<code>dvot</code> publisher prefix (e.g. <code>new_dvot_host.html</code> + <code>new_dvot_bundle_custom.html</code>), open <strong>⚙️ Settings</strong> in the Host, set <strong>Tool Web Resource Prefix</strong> to <code>new_dvot_</code>, and click <strong>Save &amp; Apply</strong> (or click <strong>↻</strong> in the sidebar).</p>
          </div>
        </details>
      </section>

      <section id="hosted-direct" class="card">
        <h2>🌐 3. Way 2 - Grab a Bearer Token &amp; Run Online (HTTPS · Zero Upload)</h2>
        <p style="color:var(--text-sec);margin-bottom:12px;">Use <strong>https://dataverseopentools.github.io/dvot/</strong> directly from your browser without installing a local server or uploading Web Resources.</p>
        <ol class="step-list">
          <li><div>
            <strong>Step 1 - Grab an org-scoped Dataverse Bearer token:</strong>
            <p style="font-size:13px;color:var(--text-sec);margin-top:4px;"><strong>Easiest (zero local install):</strong> Open <a href="https://shell.azure.com" target="_blank" rel="noopener">Azure Cloud Shell (<code>shell.azure.com</code>)</a> in your browser (Bash or PowerShell) - or run locally using Azure CLI / Az PowerShell - and replace <code>https://yourorg.crm.dynamics.com</code> with your Dataverse environment URL:</p>
            <div class="code-block"><button type="button" class="copy-mini" data-copy-block>Copy</button><pre><code># Browser Cloud Shell (shell.azure.com) or local Azure CLI:
az account get-access-token --resource https://yourorg.crm.dynamics.com --query accessToken -o tsv

# If running Azure CLI locally for the first time:
# az login

# Or PowerShell (Az.Accounts):
(Get-AzAccessToken -ResourceUrl https://yourorg.crm.dynamics.com).Token</code></pre></div>
            <p style="font-size:12.5px;color:var(--text-sec);margin-top:4px;"><em>Important:</em> Use your Dataverse org URL (<code>https://yourorg.crm*.dynamics.com</code>) as the resource - do <strong>not</strong> paste an <code>api.powerplatform.com</code> token here.</p>
          </div></li>
          <li><div>
            <strong>Step 2 - Paste into the Online Workbench:</strong>
            <div style="margin-top:6px;margin-bottom:6px;"><a class="btn btn-sm btn-primary" href="${CORE_ORIGIN}/" data-core-href="">🌐 Launch Online Workbench →</a></div>
            <ul class="bullet-list" style="font-size:13px;">
              <li>Stay on the default <strong>🌐 Direct Token (Online)</strong> tab and paste your token (accepts raw JWT, <code>Bearer &lt;jwt&gt;</code>, or JSON output from <code>az</code>).</li>
              <li>Your <strong>Dataverse Environment URL</strong> auto-fills directly from the token's <code>aud</code> claim.</li>
              <li>Click <strong>Test &amp; Connect</strong> - the header turns green (<code>🟢 Direct: yourorg.crm.dynamics.com</code>). Token lives strictly in tab RAM and clears when the tab closes.</li>
            </ul>
          </div></li>
        </ol>
        <div class="callout tip" style="margin-top:14px;margin-bottom:0;">
          <strong>Good to know:</strong> Access tokens expire after ~60 minutes (when expired, the workbench prompts you to paste a fresh token). Works on <code>https://</code> or <code>localhost</code> only - opening local <code>file://</code> HTML files is blocked by browser CORS. Need impersonation (<code>MSCRMCallerID</code>) or Conditional Access CLI auth? See <a href="#hosted-proxy">Pro-Code Local Proxy ↓</a>.
        </div>
      </section>

      <section id="hosted-proxy" class="card">
        <h2>👩‍💻 4. Pro-Code - Local Proxy (<code>dev-server</code>)</h2>
        <p style="color:var(--text-sec);margin-bottom:12px;">Built for pro-code developers and admins who want multi-environment profiles (<code>Dev / UAT / Prod --read-only</code>), automatic <code>az</code> token refresh, App Registration <code>clientSecret</code> auth, cross-user <code>MSCRMCallerID</code> impersonation, or local <code>file://</code> support.</p>
        <ol class="step-list">
          <li><div>
            <strong>Step 1 - Sign in locally (or configure App Registration / token):</strong>
            <div class="code-block"><button type="button" class="copy-mini" data-copy-block>Copy</button><pre><code>az login
# Install Azure CLI if missing:
#   macOS:   brew install azure-cli
#   Windows: winget install Microsoft.AzureCLI</code></pre></div>
            <p style="font-size:12.5px;color:var(--text-sec);margin-top:4px;"><em>Alternatives:</em> Pass <code>--token &lt;jwt&gt;</code> or <code>--client-id &lt;id&gt; --client-secret &lt;secret&gt;</code> via CLI or <code>dev-server.config.json</code>.</p>
          </div></li>
          <li><div>
            <strong>Step 2 - Download &amp; Start <code>dev-server</code>:</strong>
            <div style="margin:6px 0 8px;display:flex;flex-wrap:wrap;gap:6px;">
              <a class="btn btn-sm" href="${CORE_ORIGIN}/dev-server/dev-server.ps1" data-core-href="dev-server/dev-server.ps1" download="dev-server.ps1">PowerShell (dev-server.ps1)</a>
              <a class="btn btn-sm" href="${CORE_ORIGIN}/dev-server/dev-server.js" data-core-href="dev-server/dev-server.js" download="dev-server.js">Node.js (dev-server.js)</a>
              <a class="btn btn-sm" href="${CORE_ORIGIN}/dev-server/DvOpenTools.Proxy.csproj" data-core-href="dev-server/DvOpenTools.Proxy.csproj" download="DvOpenTools.Proxy.csproj">C# .csproj</a>
              <a class="btn btn-sm" href="${CORE_ORIGIN}/dev-server/Program.cs" data-core-href="dev-server/Program.cs" download="Program.cs">C# Program.cs</a>
              <a class="btn btn-sm" href="${CORE_ORIGIN}/dev-server/dev-server.config.example.json" data-core-href="dev-server/dev-server.config.example.json" download="dev-server.config.json">dev-server.config.json</a>
            </div>
            <div class="code-block"><button type="button" class="copy-mini" data-copy-block>Copy</button><pre><code># Single-file download commands (or prefix with dev-server/ inside cloned repo):
.\\dev-server.ps1 -Env https://yourorg.crm.dynamics.com          # Windows PowerShell
dotnet run --project dev-server -- --env https://yourorg.crm.dynamics.com # C# .NET 8+
node dev-server.js --env https://yourorg.crm.dynamics.com        # Node.js 18+</code></pre></div>
            <p style="font-size:12.5px;color:var(--text-sec);margin-top:4px;">See the <a href="https://github.com/DataverseOpenTools/dvot/tree/main/dev-server" target="_blank" rel="noopener"><code>dev-server/</code> folder on GitHub →</a> for all flags and <code>dev-server.config.json</code> options.</p>
          </div></li>
          <li><div>
            <strong>Step 3 - Connect the Host:</strong>
            <div style="margin-top:6px;margin-bottom:6px;"><a class="btn btn-sm btn-primary" href="${CORE_ORIGIN}/" data-core-href="">Launch Hosted Workbench →</a></div>
            <ul class="bullet-list" style="font-size:13px;">
              <li>Switch to the <strong>🔌 Local Proxy (Pro-Code)</strong> tab, keep <code>http://127.0.0.1:8787</code>, and click <strong>Test &amp; Connect</strong>.</li>
              <li>If Chrome or Edge asks <em>"Look for and connect to any device on your local network"</em>, click <strong>Allow</strong>.</li>
            </ul>
          </div></li>
        </ol>
        <div class="callout tip" style="margin-top:14px;margin-bottom:0;">
          <strong>Named Profiles &amp; Production Read-Only Lock:</strong> Use <code>dev-server.config.json</code> with <code>--env dev</code>, <code>--env uat</code>, or <code>--env prod</code> (which locks writes server-side via <code>"readOnly": true</code> and <code>"minSecurityPolicy": "STRICT"</code>).
        </div>
      </section>

      <section id="local-repo" class="card">
        <h2>💻 5. Pro-Code - Clone Repo for Tool Development</h2>
        <p style="color:var(--text-sec);margin-bottom:10px;">For developers authoring or customizing tools: cloning the repo serves <code>dvot_host.html</code> and <code>tools/dvot_*.html</code> directly from disk at <code>http://127.0.0.1:8787</code> with zero CORS and instant reload.</p>
        <div class="code-block"><button type="button" class="copy-mini" data-copy-block>Copy</button><pre><code>git clone https://github.com/DataverseOpenTools/dvot.git
cd dvot
az login
node dev-server/dev-server.js --env https://yourorg.crm.dynamics.com</code></pre></div>
        <p style="font-size:13.5px;">Open <a href="http://127.0.0.1:8787/dvot_host.html" target="_blank" rel="noopener"><code>http://127.0.0.1:8787/dvot_host.html</code></a>, and check the <a href="https://github.com/DataverseOpenTools/dvot/blob/main/DV-Open-Tools-Developer-Guide.md" target="_blank" rel="noopener">Developer Guide →</a> to build new tools from <code>tools/dvot_template.html</code>.</p>
      </section>

      <section id="using-workbench" class="card">
        <h2>🧭 6. How to Use the Workbench</h2>
        <p style="color:var(--text-sec);margin-bottom:12px;">Once connected (green status in the bottom bar and header), all 40+ utilities (${orderedTools.length} unified tools) load in the left sidebar grouped by collapsible category.</p>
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
        <h2>🛡️ 7. Security Gateway &amp; Write Protection</h2>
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
              <td><strong>Every</strong> request - including <code>GET</code> reads - pauses for explicit approval before leaving the browser.</td>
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
        <h2>🧯 8. Troubleshooting Common Issues</h2>
        <table class="doc-table">
          <thead><tr><th>Symptom</th><th>Cause &amp; Fix</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>“No tools found” inside Dynamics 365</strong></td>
              <td>If you deployed separate <code>dvot_host.html</code> + <code>dvot_bundle_all.html</code>, your Solution Publisher prefix (e.g. <code>new_dvot_bundle_all.html</code>) may differ from the default <code>dvot_</code>. Open <strong>⚙️ Settings</strong> in the host, set <strong>Tool Web Resource Prefix</strong> to <code>new_dvot_</code>, and click <strong>Save &amp; Apply</strong> (and ensure Web Resource names end in <code>.html</code>). Or deploy the single <strong>All-in-One</strong> file (<code>dvot_all_in_one.html</code>), which embeds all tools and works under any prefix automatically.</td>
            </tr>
            <tr>
              <td><strong><code>401 Unauthorized</code> / <code>No token source succeeded</code></strong></td>
              <td>Your Azure CLI session expired or targets a different tenant/environment. Run <strong><code>az login</code></strong> and verify your target URL with <code>--env https://yourorg.crm.dynamics.com</code> - or paste an org-scoped Bearer token into <code>"token"</code> in <code>dev-server.config.json</code> - then click <strong>Test &amp; Retry Connection</strong>.</td>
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
              <td>You downloaded only the <code>dev-server</code> proxy files without cloning the full <code>dvot</code> repository. Keep your proxy running in the terminal and open the hosted workbench at <a href="${CORE_ORIGIN}/" data-core-href="">https://dataverseopentools.github.io/dvot/</a> instead!</td>
            </tr>
            <tr>
              <td><strong><code>dev-server.ps1</code> cannot be loaded (running scripts is disabled)</strong></td>
              <td>Run <code>Unblock-File .\\dev-server.ps1</code> once, or start PowerShell with <code>powershell -ExecutionPolicy Bypass -File .\\dev-server\\dev-server.ps1 -Env https://yourorg.crm.dynamics.com</code>.</td>
            </tr>
            <tr>
              <td><strong><code>az</code> is not recognized</strong></td>
              <td>Install Azure CLI (<code>winget install Microsoft.AzureCLI</code> on Windows or <code>brew install azure-cli</code> on macOS), restart your terminal, and run <code>az login</code> - or supply a static token in <code>dev-server.config.json</code>.</td>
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
  const seoTitle = 'Check for Updates - Host & Tool Versions | Dataverse Open Tools';
  const seoDesc = `Compare your installed Dataverse Open Tools Host and tool versions against the latest releases (40+ utilities across ${orderedTools.length} unified tools) and download updated Web Resources or custom bundles.`;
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
          <h1 id="upd-heading">Dataverse Open Tools - Update Checker</h1>
          <p class="lead" id="upd-lead">Comparing latest available tool versions. Launch this page from inside Host Workbench (<code>⚙️ Settings → Check for Updates</code>) to diff your exact deployed versions.</p>
          <div class="upd-actions" id="upd-cta-row">
            <a class="btn btn-primary" href="${CORE_ORIGIN}/dvot_all_in_one.html" data-core-href="dvot_all_in_one.html" download="dvot_all_in_one.html" data-umami-event="download-all-in-one">📦 Download Latest All-in-One</a>
            <a class="btn" id="btn-rebuild-subset" href="../tools/#custom-bundle-details" style="display:none;" data-umami-event="open-custom-bundle">🧩 Rebuild Your Custom Bundle →</a>
            <a class="btn" id="btn-dl-host" href="${CORE_ORIGIN}/dvot_host.html" data-core-href="dvot_host.html" download="dvot_host.html" data-umami-event="download-host">⚡ Download Slim Host (dvot_host.html)</a>
          </div>
        </div>
      </div>
    </section>

    <div class="upd-stats" id="upd-stats"></div>

    <div id="upd-sections"></div>

    <section class="card" style="margin-bottom:36px;">
      <p style="font-size:13px;color:var(--text-sec);margin:0;">
        <strong>Privacy Note:</strong> Tools running inside Dynamics 365 / local proxy never make telemetry or update calls. When you open this page from Host Settings, only your Host version, deploy mode, and installed/used tool IDs are shared - never your org URL, environment ID, or user details.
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
          subsetBtn.href = '../tools/?tools=' + encodeURIComponent(ids) + modeQs + '#custom-bundle-details';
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
          sections += renderTableCard('📦 All Built-in Tools & Current Versions', 'Download individual HTML Web Resources or pack a custom bundle on the Tools page.', LATEST_TOOLS, 'latest', false);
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

function buildToolsCatalogPage(orderedTools, categories) {
  const canonicalUrl = `${SITE_ORIGIN}/tools/`;
  const seoTitle = `All 40+ Microsoft Dataverse & Power Platform Utilities | Dataverse Open Tools`;
  const seoDesc = `Search, filter, launch online, or bundle 40+ utilities packaged into ${orderedTools.length} single-file HTML tools for Microsoft Dataverse and Power Platform.`;
  const siteMeta = fs.existsSync(CORE_SITE_META_PATH)
    ? JSON.parse(fs.readFileSync(CORE_SITE_META_PATH, 'utf8'))
    : { hostSizeBytes: 236255 };
  const hostSizeBytes = Number(siteMeta.hostSizeBytes) || 236255;

  const ssrCats = ['All', ...categories].map(c => {
    const count = c === 'All' ? orderedTools.length : orderedTools.filter(t => t.category === c).length;
    return `<button type="button" class="cat-pill${c === 'All' ? ' active' : ''}" data-cat="${esc(c)}">${esc(c)} (${count})</button>`;
  }).join('');

  const ssrCards = orderedTools.map(t => {
    const fileName = t.wrName;
    const sizeLbl = formatBytes(t.sizeBytes);
    const launchUrl = `${CORE_ORIGIN}/?tool=${encodeURIComponent(t.id)}`;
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
              <a class="btn btn-sm" href="${encodeURIComponent(t.id)}/" title="Read user guide for ${esc(t.name)}">📖 Guide</a>
              <a class="btn btn-sm" href="${esc(fileUrl)}" download="${esc(fileName)}" title="Download single HTML file (${esc(sizeLbl)})">⬇ Save</a>
              <a class="btn btn-sm btn-primary" href="${esc(launchUrl)}">Open →</a>
            </div>
          </div>
        </article>`;
  }).join('');

  const categoryHubLinks = categories.map(c =>
    `<a class="hub-link" href="../categories/${categorySlug(c)}/">${CATEGORY_INFO[c]?.icon || '📁'} ${esc(c)}</a>`
  ).join('\n      ');

  const initialTools = orderedTools.map(t => ({
    id: t.id,
    file: t.file,
    name: t.name,
    icon: t.icon || '🔧',
    category: t.category,
    version: t.version || '1.0.0',
    sizeBytes: t.sizeBytes || 0,
    description: t.description || ''
  }));

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `Dataverse Open Tools - 40+ Utilities`,
    description: seoDesc,
    url: canonicalUrl,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: orderedTools.length,
      itemListElement: orderedTools.map((t, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: t.name,
        url: `${SITE_ORIGIN}/tools/${t.id}/`
      }))
    }
  };

  const html = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${renderSeoMeta({ title: seoTitle, description: seoDesc, canonical: canonicalUrl, ogType: 'website' })}
  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
  <style>
    ${SHARED_CSS}
    .toolbar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; margin: 18px 0 14px; }
    .search-wrap { position: relative; flex: 1; min-width: 240px; max-width: 380px; }
    .search-input {
      width: 100%; padding: 9px 14px 9px 36px; border-radius: 9px;
      border: 1px solid var(--border); background: var(--bg-elev); color: var(--text);
      font-size: 14px; outline: none;
    }
    .search-input:focus { border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-soft); }
    .search-ico { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: var(--text-sec); font-size: 14px; }
    .cat-pills { display: flex; flex-wrap: wrap; gap: 6px; }
    .cat-pill {
      padding: 6px 12px; border-radius: 999px; font-size: 12.5px; font-weight: 600;
      border: 1px solid var(--border); background: var(--bg-elev); color: var(--text-sec); cursor: pointer;
    }
    .cat-pill:hover { border-color: var(--brand); color: var(--text); }
    .cat-pill.active { background: var(--brand); border-color: var(--brand); color: #fff; }
    .hub-links { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
    .hub-link {
      font-size: 12.5px; font-weight: 600; padding: 4px 10px; border-radius: 999px;
      background: var(--bg-elev); border: 1px solid var(--border); color: var(--text-sec);
    }
    .hub-link:hover { border-color: var(--brand); color: var(--text); text-decoration: none; }
    .tools-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(305px, 1fr)); gap: 15px; margin-bottom: 24px; }
    .tool-card {
      background: var(--bg-elev); border: 1px solid var(--border); border-radius: 12px;
      padding: 16px; display: flex; flex-direction: column; justify-content: space-between; gap: 12px;
      transition: transform 0.14s ease, border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .tool-card:hover { transform: translateY(-2px); border-color: var(--brand); box-shadow: var(--shadow-sm); }
    .tool-card.selected { border-color: var(--brand); background: var(--brand-soft); }
    .tool-top { display: flex; align-items: flex-start; gap: 11px; position: relative; }
    .tool-chk-wrap { margin-left: auto; display: none; align-items: center; gap: 4px; cursor: pointer; flex-shrink: 0; padding: 2px; }
    body.custom-bundle-open .tool-chk-wrap { display: flex; }
    .tool-chk { width: 16px; height: 16px; accent-color: var(--brand); cursor: pointer; }
    .tool-ico {
      width: 38px; height: 38px; border-radius: 9px; background: var(--bg); border: 1px solid var(--border);
      display: grid; place-items: center; font-size: 19px; flex-shrink: 0;
    }
    .tool-title-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .tool-title { font-size: 15px; font-weight: 700; color: var(--text); }
    .tool-cat { font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 999px; background: var(--brand-soft); color: var(--brand); }
    .tool-size {
      font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 999px;
      background: var(--bg); border: 1px solid var(--border); color: var(--text-sec); font-family: ui-monospace, monospace;
    }
    .tool-desc { font-size: 13px; color: var(--text-sec); margin-top: 4px; }
    .tool-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 10px; border-top: 1px solid var(--border); }
    .tool-file { font-family: ui-monospace, monospace; font-size: 11px; color: var(--text-sec); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tool-links { display: flex; gap: 6px; flex-shrink: 0; }
    .custom-bundle-details {
      margin: 8px 0 42px; background: var(--bg-elev); border: 1px solid var(--border); border-radius: 12px; overflow: hidden;
    }
    .custom-bundle-details summary {
      padding: 13px 16px; cursor: pointer; font-size: 13.5px; font-weight: 600; color: var(--text-sec);
      list-style: none; display: flex; align-items: center; justify-content: space-between; gap: 10px;
    }
    .custom-bundle-details summary::-webkit-details-marker { display: none; }
    .custom-bundle-details summary:hover { color: var(--text); }
    .bundle-bar { padding: 12px 16px 14px; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; }
    .bundle-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
    .bundle-left, .bundle-right { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .bundle-name-input {
      padding: 6px 10px; border-radius: 7px; border: 1px solid var(--border);
      background: var(--bg); color: var(--text); font-size: 12.5px; font-family: ui-monospace, monospace; width: 220px; outline: none;
    }
    .size-pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px;
      font-size: 12px; font-weight: 600; background: var(--bg); border: 1px solid var(--border); color: var(--text);
    }
    .size-pill.warn { border-color: #d97706; color: #d97706; }
    .size-meter { width: 100%; height: 5px; border-radius: 999px; background: var(--border); overflow: hidden; }
    .size-meter-fill { height: 100%; background: var(--brand); transition: width 0.2s ease, background 0.2s ease; }
    .bundle-status { font-size: 12.5px; color: var(--text-sec); }
    .bundle-status.ok { color: #0f766e; font-weight: 600; }
    .bundle-status.err { color: #dc2626; font-weight: 600; }
  </style>
</head>
<body>
  ${renderNav('../', 'tools')}

  <main class="container">
    <nav class="crumbs" aria-label="Breadcrumb">
      <a href="../">Home</a><span class="sep">/</span>
      <strong>All Tools (<span id="tools-count">${orderedTools.length}</span>)</strong>
    </nav>

    <section class="guide-hero">
      <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;">
        <div>
          <div class="meta-row">
            <span class="badge badge-brand">40+ Utilities · ${orderedTools.length} Unified Tools</span>
            <span class="badge badge-safe">Zero Trust · Zero Install</span>
          </div>
          <h1 style="margin:6px 0 4px;">40+ Included Utilities</h1>
          <p class="lead" style="margin:0;">Packaged into ${orderedTools.length} clean single-file HTML tools (10 multi-tab suites + 19 standalone tools) inside both the 1-file D365 Web Resource and Online Workbench, with collapsible categories, Recents, and a Task Launchpad.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="btn-dl-all-in-one" class="btn btn-primary" data-umami-event="download-all-in-one"><span>📦 Download D365 Web Resource (<span id="all-in-one-size-lbl" data-locked="1">~419 KB</span>)</span></button>
          <a href="${CORE_ORIGIN}/" data-core-href="" class="btn" data-umami-event="launch-online">🌐 Run Online Without Upload →</a>
        </div>
      </div>
      <div id="catalog-aio-status" class="bundle-status" style="display:none;margin-top:10px;"></div>
    </section>

    <div class="toolbar">
      <div class="search-wrap">
        <span class="search-ico">🔍</span>
        <input id="tool-search" class="search-input" type="search" placeholder="Filter tools by name, category, or keyword..." />
      </div>
      <div id="cat-pills" class="cat-pills">${ssrCats}</div>
    </div>

    <nav class="hub-links" aria-label="Browse tool category pages">
      <span style="font-size:12.5px;font-weight:600;color:var(--text-sec);align-self:center;">Category Guides:</span>
      ${categoryHubLinks}
    </nav>

    <div id="tools-grid" class="tools-grid">${ssrCards}</div>

    <details id="custom-bundle-details" class="custom-bundle-details" style="scroll-margin-top:84px;">
      <summary>
        <span>🧰 <strong>Optional:</strong> Build a Custom Tool Subset or Download Slim Host + Individual Files</span>
        <span style="font-size:12px;font-weight:500;">Expand ▾</span>
      </summary>
      <div id="bundle-builder" class="bundle-bar" aria-label="Tool Bundle Builder">
        <div class="bundle-row">
          <div class="bundle-left">
            <button type="button" id="btn-sel-all" class="btn btn-sm">Select All (<span id="all-count">${orderedTools.length}</span>)</button>
            <button type="button" id="btn-sel-filtered" class="btn btn-sm">Select Filtered</button>
            <button type="button" id="btn-sel-none" class="btn btn-sm">Clear</button>
            <span id="bundle-size-pill" class="size-pill">0 selected · 0 KB</span>
          </div>
          <div class="bundle-right">
            <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--text-sec);cursor:pointer;white-space:nowrap;" title="Include dvot_host.html so the output is a single Web Resource"><input id="chk-include-host" type="checkbox" checked /> Include Host (1-File)</label>
            <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--text-sec);cursor:pointer;white-space:nowrap;" title="Deflate + Base91 compress the bundle payload"><input id="chk-bundle-gzip" type="checkbox" checked /> Compress (Deflate+B91)</label>
            <input id="bundle-name" class="bundle-name-input" type="text" value="dvot_all_in_one_custom" title="Web Resource filename (saved as .html)" aria-label="Bundle filename" />
            <button type="button" id="btn-dl-selected" class="btn btn-sm btn-primary" disabled>📦 Download Selected (<span id="btn-sel-size">0 KB</span>)</button>
            <button type="button" id="btn-dl-all" class="btn btn-sm"><span>📥 <span id="btn-all-mode-lbl">Download D365 Web Resource</span> (<span id="all-size-lbl">~419 KB</span>)</span></button>
            <a id="download-host-btn" href="${CORE_ORIGIN}/dvot_host.html" data-core-href="dvot_host.html" download="dvot_host.html" class="btn btn-sm">⬇️ Slim Host (<span id="host-size-lbl">${esc(formatBytes(hostSizeBytes))}</span>)</a>
          </div>
        </div>
        <div class="size-meter" title="Estimated file size vs Dataverse 5 MB default Web Resource limit">
          <div id="bundle-meter-fill" class="size-meter-fill" style="width:0%"></div>
        </div>
        <div id="bundle-status" class="bundle-status">Select tools via the checkboxes above to pack only the tools you want - or download a single tool file via <code>⬇ Save</code>. Uncheck <strong>Include Host</strong> to export standalone <code>dvot_bundle_*.html</code> alongside slim <code>dvot_host.html</code>.</div>
      </div>
    </details>
  </main>

  ${renderFooter('../')}
  ${renderThemeAndCoreScript('../')}
  <script src="../data/bundle.js"></script>
  <script>
    (function () {
      let HOST_SIZE_BYTES = ${hostSizeBytes};
      const DATAVERSE_DEFAULT_WR_LIMIT = 5 * 1024 * 1024;
      let TOOLS = ${JSON.stringify(initialTools).replace(/</g, '\\u003c')};
      let activeCat = 'All';
      let searchQuery = '';
      const selectedIds = new Set();

      const hEsc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const isIncludeHostEnabled = () => Boolean(document.getElementById('chk-include-host')?.checked);
      const isBundleGzipEnabled = () => Boolean(document.getElementById('chk-bundle-gzip')?.checked);

      function getFilteredTools() {
        const q = searchQuery.trim().toLowerCase();
        return TOOLS.filter(t => {
          if (activeCat !== 'All' && t.category !== activeCat) return false;
          if (!q) return true;
          return (t.name + ' ' + t.category + ' ' + t.description + ' ' + t.file).toLowerCase().includes(q);
        });
      }

      function renderCategories() {
        const cats = ['All', ...new Set(TOOLS.map(t => t.category))];
        const el = document.getElementById('cat-pills');
        el.innerHTML = cats.map(c => {
          const count = c === 'All' ? TOOLS.length : TOOLS.filter(t => t.category === c).length;
          return '<button type="button" class="cat-pill' + (c === activeCat ? ' active' : '') + '" data-cat="' + hEsc(c) + '">' + hEsc(c) + ' (' + count + ')</button>';
        }).join('');
        el.querySelectorAll('.cat-pill').forEach(btn => {
          btn.addEventListener('click', () => {
            activeCat = btn.dataset.cat;
            renderCategories();
            renderTools();
          });
        });
      }

      function renderBundleBar() {
        const selected = TOOLS.filter(t => selectedIds.has(t.id));
        const incHost = isIncludeHostEnabled();
        const gzip = isBundleGzipEnabled();
        const estSel = window.DVOTBundle.estimateBundleBytes(selected, incHost, gzip, HOST_SIZE_BYTES);
        const estAll = window.DVOTBundle.estimateBundleBytes(TOOLS, incHost, gzip, HOST_SIZE_BYTES);
        const estAio = window.DVOTBundle.estimateBundleBytes(TOOLS, true, gzip, HOST_SIZE_BYTES);

        const hostLbl = document.getElementById('host-size-lbl');
        if (hostLbl) hostLbl.textContent = window.DVOTBundle.formatBytes(HOST_SIZE_BYTES);
        const aioLbl = document.getElementById('all-in-one-size-lbl');
        if (aioLbl && !aioLbl.dataset.locked) aioLbl.textContent = '~' + window.DVOTBundle.formatBytes(estAio);
        const allModeLbl = document.getElementById('btn-all-mode-lbl');
        if (allModeLbl) allModeLbl.textContent = incHost ? 'Download D365 Web Resource' : 'Download Complete Bundle';
        document.getElementById('all-count').textContent = String(TOOLS.length);
        document.getElementById('all-size-lbl').textContent = '~' + window.DVOTBundle.formatBytes(estAll);
        document.getElementById('btn-sel-size').textContent = selected.length ? '~' + window.DVOTBundle.formatBytes(estSel) : '0 KB';

        const pill = document.getElementById('bundle-size-pill');
        const pct = Math.min(100, (estSel / DATAVERSE_DEFAULT_WR_LIMIT) * 100);
        pill.textContent = selected.length
          ? selected.length + ' / ' + TOOLS.length + ' selected · Est. ' + window.DVOTBundle.formatBytes(estSel) + ' (' + pct.toFixed(1) + '% of 5 MB limit)'
          : '0 / ' + TOOLS.length + ' selected · All ' + TOOLS.length + ' total: ~' + window.DVOTBundle.formatBytes(estAll);
        pill.classList.toggle('warn', estSel > DATAVERSE_DEFAULT_WR_LIMIT * 0.9);

        const fill = document.getElementById('bundle-meter-fill');
        fill.style.width = pct.toFixed(1) + '%';
        fill.style.background = estSel > DATAVERSE_DEFAULT_WR_LIMIT ? '#dc2626' : (estSel > DATAVERSE_DEFAULT_WR_LIMIT * 0.8 ? '#d97706' : 'var(--brand)');
        document.getElementById('btn-dl-selected').disabled = selected.length === 0;
      }

      function renderTools() {
        const filtered = getFilteredTools();
        document.getElementById('tools-count').textContent = String(TOOLS.length);
        const grid = document.getElementById('tools-grid');
        if (!filtered.length) {
          grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:36px;color:var(--text-sec);">No tools match your filter.</div>';
          renderBundleBar();
          return;
        }
        grid.innerHTML = filtered.map(t => {
          const isSel = selectedIds.has(t.id);
          const fileName = t.file.replace('tools/', '');
          const sizeLbl = window.DVOTBundle.formatBytes(t.sizeBytes);
          return '<article class="tool-card' + (isSel ? ' selected' : '') + '">' +
            '<div><div class="tool-top">' +
              '<div class="tool-ico">' + t.icon + '</div>' +
              '<div><div class="tool-title-row"><span class="tool-title">' + hEsc(t.name) + '</span><span class="tool-cat">' + hEsc(t.category) + '</span><span class="tool-size">' + hEsc(sizeLbl) + '</span></div>' +
              '<p class="tool-desc">' + hEsc(t.description) + '</p></div>' +
              '<label class="tool-chk-wrap" title="Include in custom tool bundle"><input type="checkbox" class="tool-chk" data-tool-id="' + hEsc(t.id) + '"' + (isSel ? ' checked' : '') + ' /></label>' +
            '</div></div>' +
            '<div class="tool-foot"><span class="tool-file" title="' + hEsc(t.file) + '">' + hEsc(fileName) + ' · v' + hEsc(t.version) + '</span>' +
              '<div class="tool-links">' +
                '<a class="btn btn-sm" href="' + encodeURIComponent(t.id) + '/" title="Read user guide">📖 Guide</a>' +
                '<a class="btn btn-sm" href="' + hEsc(coreUrl(t.file)) + '" download="' + hEsc(fileName) + '" title="Download single HTML file (' + hEsc(sizeLbl) + ')">⬇ Save</a>' +
                '<a class="btn btn-sm btn-primary" href="' + hEsc(coreUrl('?tool=' + encodeURIComponent(t.id))) + '">Open →</a>' +
              '</div></div></article>';
        }).join('');

        grid.querySelectorAll('.tool-chk').forEach(chk => {
          chk.addEventListener('change', () => {
            const id = chk.dataset.toolId;
            if (chk.checked) selectedIds.add(id);
            else selectedIds.delete(id);
            chk.closest('.tool-card')?.classList.toggle('selected', chk.checked);
            renderBundleBar();
          });
        });
        renderBundleBar();
      }

      const detailsEl = document.getElementById('custom-bundle-details');
      detailsEl?.addEventListener('toggle', () => {
        document.body.classList.toggle('custom-bundle-open', Boolean(detailsEl.open));
      });

      const toolSearchEl = document.getElementById('tool-search');
      toolSearchEl?.addEventListener('input', e => {
        searchQuery = e.target.value || '';
        if (searchQuery && activeCat !== 'All') { activeCat = 'All'; renderCategories(); }
        renderTools();
      });

      document.getElementById('chk-include-host').addEventListener('change', () => {
        const inp = document.getElementById('bundle-name');
        const v = inp.value.trim();
        if (isIncludeHostEnabled() && (v === '' || v === 'dvot_bundle_custom')) inp.value = 'dvot_all_in_one_custom';
        else if (!isIncludeHostEnabled() && (v === '' || v === 'dvot_all_in_one_custom')) inp.value = 'dvot_bundle_custom';
        renderBundleBar();
      });
      document.getElementById('chk-bundle-gzip').addEventListener('change', renderBundleBar);
      document.getElementById('btn-sel-all').addEventListener('click', () => { TOOLS.forEach(t => selectedIds.add(t.id)); renderTools(); });
      document.getElementById('btn-sel-filtered').addEventListener('click', () => { getFilteredTools().forEach(t => selectedIds.add(t.id)); renderTools(); });
      document.getElementById('btn-sel-none').addEventListener('click', () => { selectedIds.clear(); renderTools(); });

      const getDisables = () => [document.getElementById('btn-dl-selected'), document.getElementById('btn-dl-all'), document.getElementById('btn-dl-all-in-one')];
      document.getElementById('btn-dl-selected').addEventListener('click', () => {
        window.DVOTBundle.downloadToolBundle({
          coreUrl,
          targetTools: TOOLS.filter(t => selectedIds.has(t.id)),
          filenameRaw: document.getElementById('bundle-name').value,
          includeHost: isIncludeHostEnabled(),
          gzip: isBundleGzipEnabled(),
          statusEl: document.getElementById('bundle-status'),
          disableEls: getDisables(),
          onFinally: renderBundleBar
        });
      });
      document.getElementById('btn-dl-all').addEventListener('click', () => {
        const incHost = isIncludeHostEnabled();
        window.DVOTBundle.downloadToolBundle({
          coreUrl,
          targetTools: TOOLS,
          filenameRaw: incHost ? 'dvot_all_in_one' : 'dvot_bundle_all',
          includeHost: incHost,
          gzip: isBundleGzipEnabled(),
          statusEl: document.getElementById('bundle-status'),
          disableEls: getDisables(),
          onFinally: renderBundleBar
        });
      });
      document.getElementById('btn-dl-all-in-one')?.addEventListener('click', () => {
        window.DVOTBundle.downloadAllInOneFast({
          coreUrl,
          tools: TOOLS,
          statusEl: document.getElementById('catalog-aio-status'),
          disableEls: getDisables()
        });
      });

      const initParams = new URLSearchParams(location.search);
      const initQ = initParams.get('q');
      const initCat = initParams.get('cat');
      const initToolsParam = (initParams.get('tools') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
      const initModeParam = initParams.get('mode');
      if (initQ) { searchQuery = initQ; if (toolSearchEl) toolSearchEl.value = initQ; }
      if (initCat && TOOLS.some(t => t.category.toLowerCase() === initCat.toLowerCase())) {
        activeCat = TOOLS.find(t => t.category.toLowerCase() === initCat.toLowerCase()).category;
      }
      if (initModeParam === 'bundle') {
        document.getElementById('chk-include-host').checked = false;
        const bNameEl = document.getElementById('bundle-name');
        if (bNameEl && bNameEl.value === 'dvot_all_in_one_custom') bNameEl.value = 'dvot_bundle_custom';
      }
      if (initModeParam === 'bundle' || initToolsParam.length) {
        if (detailsEl) detailsEl.open = true;
        document.body.classList.add('custom-bundle-open');
      }
      function applyPreselectedTools(scrollToBuilder) {
        if (!initToolsParam.length) return;
        const byLower = new Map(TOOLS.map(t => [t.id.toLowerCase(), t.id]));
        for (const id of initToolsParam) { if (byLower.has(id)) selectedIds.add(byLower.get(id)); }
        if (scrollToBuilder && selectedIds.size && detailsEl) {
          detailsEl.open = true;
          document.body.classList.add('custom-bundle-open');
          detailsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
      applyPreselectedTools(true);

      if (location.protocol !== 'file:') {
        Promise.all([
          fetch(coreUrl('tools/manifest.json'), { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null),
          fetch(coreUrl('tools/site-meta.json'), { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
        ]).then(([list, meta]) => {
          if (meta && typeof meta.hostSizeBytes === 'number' && meta.hostSizeBytes > 0) HOST_SIZE_BYTES = meta.hostSizeBytes;
          if (Array.isArray(list) && list.length) {
            TOOLS = list.map(m => ({
              id: m.id, file: 'tools/' + m.wrName, name: m.name, icon: m.icon || '🔧',
              category: m.category || 'General', version: m.version || '1.0.0',
              sizeBytes: m.sizeBytes || 0, description: m.description || ''
            }));
            renderCategories();
            applyPreselectedTools(false);
            renderTools();
          } else {
            renderBundleBar();
          }
        });
      }

      renderCategories();
      renderTools();
    })();
  </script>
</body>
</html>
`;
  validateInlineScripts(html, 'tools/index.html');
  return html;
}

function buildSitemap(orderedTools, categories) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${SITE_ORIGIN}/`, priority: '1.0', changefreq: 'weekly' },
    { loc: `${SITE_ORIGIN}/tools/`, priority: '0.95', changefreq: 'weekly' },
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
    `> 40+ free, zero-trust browser utilities (packaged in ${orderedTools.length} single-file HTML tools) for Microsoft Dataverse & Power Platform.`,
    '',
    '> Disambiguation: Built exclusively for **Microsoft Dataverse** (Power Platform / Dynamics 365). Not related to the Harvard Dataverse research data repository at https://dataverse.org/.',
    '',
    `- Public Site: ${SITE_ORIGIN}/`,
    `- Tools Catalog & Custom Bundle Builder: ${SITE_ORIGIN}/tools/`,
    `- Setup & Usage Guide: ${SITE_ORIGIN}/setup/`,
    `- All Tool Guides: ${SITE_ORIGIN}/guides/`,
    `- Update Checker: ${SITE_ORIGIN}/updates/`,
    `- Hosted Workbench: ${CORE_ORIGIN}/`,
    `- Core Source Repository: https://github.com/DataverseOpenTools/dvot`,
    '',
    '## Categories',
    ...categories.map(c => `- [${c}](${SITE_ORIGIN}/categories/${categorySlug(c)}/): ${CATEGORY_INFO[c]?.summary || ''}`),
    '',
    '## Tools',
    ...orderedTools.map(t => `- [${t.name}](${SITE_ORIGIN}/tools/${t.id}/) (${t.category}) - ${t.description} | Launch: ${CORE_ORIGIN}/?tool=${t.id}`)
  ];
  return lines.join('\n') + '\n';
}

function syncHomeHtml(orderedTools, guides, categories) {
  if (!fs.existsSync(INDEX_HTML_PATH)) return;
  let html = fs.readFileSync(INDEX_HTML_PATH, 'utf8');

  const analyticsTag = renderAnalyticsTag(false);
  html = html.replace(
    /<!-- SSR_ANALYTICS_START -->[\s\S]*?<!-- SSR_ANALYTICS_END -->/,
    `<!-- SSR_ANALYTICS_START -->${analyticsTag}<!-- SSR_ANALYTICS_END -->`
  );
  html = html.replace(/(<strong id="hero-tools-count">)[^<]*(<\/strong>)/, `$140+$2`);
  html = html.replace(/(<span id="tools-count">)[^<]*(<\/span>)/, `$140+$2`);

  if (fs.existsSync(CORE_SITE_META_PATH)) {
    const meta = JSON.parse(fs.readFileSync(CORE_SITE_META_PATH, 'utf8'));
    if (typeof meta.hostSizeBytes === 'number' && meta.hostSizeBytes > 0) {
      html = html.replace(/let HOST_SIZE_BYTES = \d+;/, `let HOST_SIZE_BYTES = ${meta.hostSizeBytes};`);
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

  const toolsRootDir = path.join(SITE_ROOT, 'tools');
  fs.mkdirSync(toolsRootDir, { recursive: true });
  fs.writeFileSync(path.join(toolsRootDir, 'index.html'), buildToolsCatalogPage(orderedTools, categories), 'utf8');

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

  console.log(`PASS: Built tools/index.html, setup/index.html, updates/index.html, ${orderedTools.length} tool guides, ${categories.length} category hubs, guides/index.html, llms.txt, and sitemap.xml (${orderedTools.length + categories.length + 5} URLs).`);
}

main();
