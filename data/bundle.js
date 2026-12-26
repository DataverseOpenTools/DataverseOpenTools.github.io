(function (global) {
  'use strict';

  const _JS_REGEX_KW = new Set(['return', 'throw', 'case', 'delete', 'void', 'typeof', 'in', 'of', 'instanceof', 'new', 'await', 'yield', 'else', 'do']);
  const _JS_CTRL_KW = new Set(['if', 'while', 'for', 'with']);
  const _JS_ASI_KW = new Set(['return', 'throw', 'break', 'continue', 'yield']);
  const htmlCache = new Map();

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function estimateBundleBytes(items, includeHost = true, gzip = true, hostSizeBytes = 236255) {
    if (!items.length) return 0;
    const raw = items.reduce((s, t) => s + (t.sizeBytes || 0), 0);
    if (gzip) {
      return Math.round(raw * 0.242) + (includeHost ? 42500 : 4500);
    }
    const rawPayload = Math.round(raw * 0.805) + (includeHost ? 200 : 1500);
    const minHostBytes = Math.round(hostSizeBytes * 0.735);
    return includeHost ? (minHostBytes + rawPayload) : rawPayload;
  }

  function _minifyCss(css) {
    let out = '';
    for (let i = 0, n = css.length; i < n;) {
      const ch = css[i];
      if (ch === '/' && css[i + 1] === '*') {
        i += 2;
        while (i < n && !(css[i] === '*' && css[i + 1] === '/')) i++;
        i += 2; continue;
      }
      if (ch === '\'' || ch === '"') {
        const q = ch; let s = q; i++;
        while (i < n) { const c = css[i++]; s += c; if (c === '\\' && i < n) s += css[i++]; else if (c === q) break; }
        out += s; continue;
      }
      if (/\s/.test(ch)) {
        while (i < n && /\s/.test(css[i])) i++;
        const prev = out[out.length - 1] || '', next = css[i] || '';
        if (!out.length || !next || '{}:;,'.includes(prev) || '{}:;,'.includes(next)) continue;
        out += ' '; continue;
      }
      if (ch === '}' && out.endsWith(';')) out = out.slice(0, -1);
      out += ch; i++;
    }
    return out.trim();
  }

  function _minifyJsSeg(code, start, out, stopOnBrace) {
    const n = code.length;
    let i = start, prevKind = 'start', lastPunct = '', braceDepth = 0;
    const parenStack = [];
    const isIdCh = c => /[A-Za-z0-9_$\u0080-\uffff]/.test(c);
    while (i < n) {
      const ch = code[i], next = code[i + 1];
      if (stopOnBrace && ch === '}' && braceDepth === 0) return i;
      if (ch === '/' && next === '/') { i += 2; while (i < n && code[i] !== '\n') i++; continue; }
      if (ch === '/' && next === '*') { i += 2; while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i++; i += 2; continue; }
      if (ch === '\'' || ch === '"') {
        const q = ch; out.push(q); i++;
        while (i < n) { const c = code[i++]; out.push(c); if (c === '\\' && i < n) out.push(code[i++]); else if (c === q) break; }
        prevKind = 'str'; lastPunct = ch; continue;
      }
      if (ch === '`') {
        out.push('`'); i++;
        while (i < n) {
          const c = code[i++]; out.push(c);
          if (c === '\\' && i < n) { out.push(code[i++]); continue; }
          if (c === '$' && code[i] === '{') {
            out.push('{'); i = _minifyJsSeg(code, i + 1, out, true);
            if (code[i] === '}') { out.push('}'); i++; }
            continue;
          }
          if (c === '`') break;
        }
        prevKind = 'str'; lastPunct = '`'; continue;
      }
      if (ch === '/') {
        const isRegex = prevKind === 'start' || prevKind === 'punct' || prevKind === 'regexKw' || prevKind === 'asiKw' ||
          (prevKind === 'close' && lastPunct === ')' && parenStack._lastCtrl === true);
        if (isRegex) {
          out.push('/'); i++; let inClass = false;
          while (i < n) {
            const c = code[i++]; out.push(c);
            if (c === '\\' && i < n) { out.push(code[i++]); continue; }
            if (c === '[') inClass = true; else if (c === ']') inClass = false;
            else if (c === '/' && !inClass) break;
            if (c === '\n') break;
          }
          while (i < n && /[gimsuvy]/.test(code[i])) out.push(code[i++]);
          prevKind = 'str'; lastPunct = '/'; continue;
        }
      }
      if (/\s/.test(ch)) {
        let hasNl = false;
        while (i < n && /\s/.test(code[i])) { if (code[i++] === '\n') hasNl = true; }
        if (!out.length || i >= n) continue;
        const lastCh = out[out.length - 1], nextCh = code[i];
        if (hasNl) {
          const safeJoin = prevKind !== 'asiKw' && (';,{([?:='.includes(lastCh) || '}),;]'.includes(nextCh));
          if (!safeJoin) { out.push('\n'); continue; }
        }
        if ((isIdCh(lastCh) && isIdCh(nextCh)) || (lastCh === '+' && nextCh === '+') || (lastCh === '-' && nextCh === '-')) out.push(' ');
        continue;
      }
      if (isIdCh(ch) && !/[0-9]/.test(ch)) {
        let w = ''; while (i < n && isIdCh(code[i])) w += code[i++];
        out.push(w); lastPunct = '';
        prevKind = _JS_ASI_KW.has(w) ? 'asiKw' : (_JS_REGEX_KW.has(w) ? 'regexKw' : (_JS_CTRL_KW.has(w) ? 'ctrlKw' : 'id'));
        continue;
      }
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(next))) {
        let num = '';
        while (i < n && /[0-9a-fA-FxXoObBn._eE]/.test(code[i])) {
          num += ((code[i] === 'e' || code[i] === 'E') && (code[i + 1] === '+' || code[i + 1] === '-')) ? code[i++] + code[i++] : code[i++];
        }
        out.push(num); lastPunct = ''; prevKind = 'num'; continue;
      }
      if ((ch === '+' && next === '+') || (ch === '-' && next === '-')) {
        out.push(ch, next); i += 2;
        prevKind = (prevKind === 'id' || prevKind === 'close' || prevKind === 'postfix') ? 'postfix' : 'punct';
        lastPunct = ch + next; continue;
      }
      if (stopOnBrace) { if (ch === '{') braceDepth++; else if (ch === '}') braceDepth--; }
      if (ch === '(') parenStack.push(prevKind === 'ctrlKw');
      if (ch === ')') parenStack._lastCtrl = parenStack.length ? parenStack.pop() : false;
      out.push(ch); i++; lastPunct = ch;
      prevKind = (ch === ')' || ch === ']') ? 'close' : 'punct';
    }
    return i;
  }

  function minifyHtmlDoc(html) {
    const src = String(html || ''), parts = [];
    let last = 0, m;
    const tagRx = new RegExp('<(style|script|pre|textarea)\\b([^>]*)>([\\s\\S]*?)<\\/\\1>', 'gi');
    const compactMarkup = s => s
      .replace(/<!--(?!\s*DVOT_)[\s\S]*?-->/g, '')
      .replace(/^[ \t]+/gm, '')
      .replace(/>\s*\n+\s*</g, '><')
      .replace(/\n{2,}/g, '\n');
    while ((m = tagRx.exec(src))) {
      if (m.index > last) parts.push(compactMarkup(src.slice(last, m.index)));
      const tag = m[1].toLowerCase(), attrs = m[2] || '', inner = m[3] || '';
      if (tag === 'style') parts.push(`<style${attrs}>${_minifyCss(inner)}</style>`);
      else if (tag === 'script') {
        let body = inner;
        if (/application\/json/i.test(attrs)) { try { body = JSON.stringify(JSON.parse(inner)); } catch { body = inner.trim(); } }
        else {
          const jsOut = []; _minifyJsSeg(inner, 0, jsOut, false);
          body = jsOut.join('').replace(/(const\s+SHARED_TOOL_CSS\s*=\s*`)([\s\S]*?)(`;)/, (_, p1, cssText, p3) => `${p1}${_minifyCss(cssText)}${p3}`);
        }
        parts.push(`<script${attrs}>${body}</` + 'script>');
      } else parts.push(m[0]);
      last = m.index + m[0].length;
    }
    if (last < src.length) parts.push(compactMarkup(src.slice(last)));
    return parts.join('').trim();
  }

  const _B91_ALPHA = (() => {
    let s = '';
    for (let c = 33; c <= 126; c++) if (c !== 38 && c !== 60 && c !== 62) s += String.fromCharCode(c);
    return s;
  })();

  function encodeBase91(bytes) {
    const out = [];
    let b = 0, n = 0;
    for (let i = 0; i < bytes.length; i++) {
      b |= bytes[i] << n; n += 8;
      if (n > 13) {
        let v = b & 8191;
        if (v > 88) { b >>= 13; n -= 13; } else { v = b & 16383; b >>= 14; n -= 14; }
        out.push(_B91_ALPHA[v % 91], _B91_ALPHA[(v / 91) | 0]);
      }
    }
    if (n) {
      out.push(_B91_ALPHA[b % 91]);
      if (n > 7 || b > 90) out.push(_B91_ALPHA[(b / 91) | 0]);
    }
    return out.join('');
  }

  async function deflateRawTextToBase91(text) {
    const cs = new CompressionStream('deflate-raw');
    const stream = new Blob([new TextEncoder().encode(text)]).stream().pipeThrough(cs);
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    return encodeBase91(bytes);
  }

  function buildSelfExtractingAioHtml(encodedBody) {
    const endSc = '</' + 'script>';
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Dataverse Open Tools</title><link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%23066fcb'/%3E%3Cstop offset='100%25' stop-color='%230e7679'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='14' fill='url(%23g)'/%3E%3Cg fill='%23f59f0c'%3E%3Cpath d='M19 18L5 32l14 14v-4l-10-10 10-10z'/%3E%3Cpath d='M45 18l14 14-14 14v-4l10-10-10-10z'/%3E%3Cpath d='M41 8L18 35.5h12.8L22.5 56 46 28.5H33.2z'/%3E%3C/g%3E%3C/svg%3E"><style>body{margin:0;font-family:Segoe UI,system-ui,sans-serif;background:#1e1e1e;color:#d4d4d4;display:grid;place-items:center;height:100vh;font-size:13px}</style></head><body><div>Loading Dataverse Open Tools...</div><script type="text/plain" id="dvopentools-bundle">DVOTAIO1\n${encodedBody}${endSc}<script>(async()=>{let B='';for(let c=33;c<=126;c++)if(c!==38&&c!==60&&c!==62)B+=String.fromCharCode(c);const D=new Int8Array(128).fill(-1);for(let i=0;i<91;i++)D[B.charCodeAt(i)]=i;const s=document.getElementById('dvopentools-bundle').textContent,r=s.slice(s.indexOf('\\n')+1),o=[];let v=-1,b=0,n=0;for(let i=0;i<r.length;i++){const k=r.charCodeAt(i),c=k<128?D[k]:-1;if(c<0)continue;if(v<0)v=c;else{v+=c*91;b|=v<<n;n+=(v&8191)>88?13:14;do{o.push(b&255);b>>=8;n-=8}while(n>7);v=-1}}if(v>=0)o.push((b|(v<<n))&255);const j=JSON.parse(await new Response(new Blob([new Uint8Array(o)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()),t='<script type="application/json" id="dvopentools-bundle">'+JSON.stringify({bundleVersion:1,tools:j.t}).replace(/</g,'\\\\u003c')+'${endSc}',x=j.h.includes('<!-- DVOT_ALL_IN_ONE_BUNDLE_SLOT -->')?j.h.replace('<!-- DVOT_ALL_IN_ONE_BUNDLE_SLOT -->',()=>t):j.h.replace(new RegExp('<\\\\/body>','i'),()=>t+'</body>');document.open();document.write(x);document.close()})().catch(e=>{document.body.textContent='Failed to load Dataverse Open Tools: '+(e?.message||e)})${endSc}</body></html>\n`;
  }

  function normalizeBundleFilename(raw, fallbackName = 'dvot_bundle_custom') {
    let clean = String(raw || fallbackName)
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/\.html?$/i, '');
    if (!clean) clean = fallbackName;
    if (!clean.toLowerCase().startsWith('dvot_')) clean = 'dvot_' + clean;
    return `${clean}.html`;
  }

  async function fetchTextCached(coreUrlFn, relPath) {
    if (htmlCache.has(relPath)) return htmlCache.get(relPath);
    const res = await fetch(coreUrlFn(relPath), { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${relPath}`);
    const text = await res.text();
    htmlCache.set(relPath, text);
    return text;
  }

  function triggerBlobDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function downloadToolBundle(opts) {
    const {
      coreUrl,
      targetTools = [],
      filenameRaw,
      includeHost = true,
      gzip = true,
      statusEl = null,
      disableEls = [],
      onFinally = null
    } = opts || {};
    if (!targetTools.length) return;
    disableEls.forEach(b => { if (b) b.disabled = true; });
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.className = 'bundle-status';
      statusEl.textContent = includeHost
        ? `Packing compressed All-in-One (${targetTools.length} tool${targetTools.length === 1 ? '' : 's'} + dvot_host.html)…`
        : `Packing ${targetTools.length} tool${targetTools.length === 1 ? '' : 's'} into single Web Resource bundle…`;
    }
    try {
      const hostPromise = includeHost ? fetchTextCached(coreUrl, 'dvot_host.html') : Promise.resolve('');
      const [hostSource, bundled] = await Promise.all([
        hostPromise,
        Promise.all(targetTools.map(async t => ({
          id: t.id,
          wrName: t.file.replace('tools/', ''),
          html: minifyHtmlDoc(await fetchTextCached(coreUrl, t.file))
        })))
      ]);
      const hostRaw = includeHost ? minifyHtmlDoc(hostSource) : '';
      const fallbackName = includeHost ? 'dvot_all_in_one_custom' : 'dvot_bundle_custom';
      const fileName = normalizeBundleFilename(filenameRaw, fallbackName);
      const canComp = Boolean(gzip) && typeof CompressionStream !== 'undefined';
      const createdAt = new Date().toISOString();
      const bundleTitle = fileName.replace(/\.html$/i, '');

      let outHtml;
      if (includeHost && !hostRaw.includes('discoverEmbeddedBundleTools')) {
        throw new Error('Fetched dvot_host.html is an older build without All-in-One unpacking support (uncheck Include Host to export a standalone bundle).');
      }
      if (canComp && includeHost) {
        const encoded = await deflateRawTextToBase91(JSON.stringify({ h: hostRaw, t: bundled }));
        outHtml = buildSelfExtractingAioHtml(encoded);
      } else if (canComp) {
        const encoded = await deflateRawTextToBase91(JSON.stringify({ tools: bundled }));
        const scriptTag = `<script type="text/plain" id="dvopentools-bundle">DVOT3\t${bundleTitle}\t${createdAt}\t${bundled.length}\n${encoded}</` + 'script>';
        const rowsHtml = targetTools.map(t =>
          `<tr><td>${esc(t.icon)} ${esc(t.name)}</td><td><code>${esc(t.file.replace('tools/', ''))}</code></td><td>${esc(t.category)}</td><td>v${esc(t.version)}</td><td>${esc(formatBytes(t.sizeBytes))}</td></tr>`
        ).join('\n      ');
        outHtml = [
          '<!DOCTYPE html>', '<html lang="en">', '<head>', '  <meta charset="UTF-8">',
          `  <title>Dataverse Open Tools - Bundled Tool Pack (${bundled.length} tools)</title>`,
          '  <style>body{font-family:Segoe UI,system-ui,sans-serif;max-width:900px;margin:32px auto;padding:0 16px;color:#1e293b}table{width:100%;border-collapse:collapse;margin-top:16px;font-size:13px}th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left}th{background:#f1f5f9}</style>',
          '</head>', '<body>',
          `  <h1>📦 Dataverse Open Tools - Bundled Tool Pack (${bundled.length} tools)</h1>`,
          '  <p>Upload this single HTML Web Resource alongside independent <code>dvot_host.html</code> (name starting with <code>dvot_</code>), or import it in Host via <strong>Load Tool from File</strong>. <strong>Deflate+Base91 compressed payload</strong>.</p>',
          '  <table>', '    <thead><tr><th>Tool</th><th>Source File</th><th>Category</th><th>Version</th><th>Size</th></tr></thead>',
          `    <tbody>\n      ${rowsHtml}\n    </tbody>`, '  </table>', `  ${scriptTag}`, '</body>', '</html>\n'
        ].join('\n');
      } else {
        const payload = { bundleVersion: 1, name: bundleTitle, createdAt, tools: bundled };
        const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
        const scriptTag = `<script type="application/json" id="dvopentools-bundle">${safeJson}</` + 'script>';
        if (includeHost) {
          const slotMarker = '<!-- DVOT_ALL_IN_ONE_BUNDLE_SLOT -->';
          if (hostRaw.includes(slotMarker)) outHtml = hostRaw.replace(slotMarker, () => scriptTag);
          else {
            const bodyIdx = hostRaw.lastIndexOf('</body>');
            outHtml = bodyIdx >= 0 ? `${hostRaw.slice(0, bodyIdx)}  ${scriptTag}\n${hostRaw.slice(bodyIdx)}` : `${hostRaw}\n${scriptTag}\n`;
          }
        } else {
          const rowsHtml = targetTools.map(t =>
            `<tr><td>${esc(t.icon)} ${esc(t.name)}</td><td><code>${esc(t.file.replace('tools/', ''))}</code></td><td>${esc(t.category)}</td><td>v${esc(t.version)}</td><td>${esc(formatBytes(t.sizeBytes))}</td></tr>`
          ).join('\n      ');
          outHtml = [
            '<!DOCTYPE html>', '<html lang="en">', '<head>', '  <meta charset="UTF-8">',
            `  <title>Dataverse Open Tools - Bundled Tool Pack (${bundled.length} tools)</title>`,
            '  <style>body{font-family:Segoe UI,system-ui,sans-serif;max-width:900px;margin:32px auto;padding:0 16px;color:#1e293b}table{width:100%;border-collapse:collapse;margin-top:16px;font-size:13px}th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left}th{background:#f1f5f9}</style>',
            '</head>', '<body>',
            `  <h1>📦 Dataverse Open Tools - Bundled Tool Pack (${bundled.length} tools)</h1>`,
            '  <p>Upload this single HTML Web Resource alongside independent <code>dvot_host.html</code> (name starting with <code>dvot_</code>), or import it in Host via <strong>Load Tool from File</strong>.</p>',
            '  <table>', '    <thead><tr><th>Tool</th><th>Source File</th><th>Category</th><th>Version</th><th>Size</th></tr></thead>',
            `    <tbody>\n      ${rowsHtml}\n    </tbody>`, '  </table>', `  ${scriptTag}`, '</body>', '</html>\n'
          ].join('\n');
        }
      }

      const blob = new Blob([outHtml], { type: 'text/html;charset=utf-8' });
      triggerBlobDownload(blob, fileName);

      if (statusEl) {
        statusEl.className = 'bundle-status ok';
        const modeNote = canComp ? 'deflate+Base91 compressed' : 'uncompressed';
        statusEl.textContent = includeHost
          ? `Downloaded single All-in-One file ${fileName} (Host + ${bundled.length} tools · ${formatBytes(blob.size)}, ${modeNote}). Upload as 1 HTML Web Resource in Dataverse.`
          : `Downloaded ${fileName} (${bundled.length} tools · ${formatBytes(blob.size)}, ${modeNote}). Upload alongside slim dvot_host.html or load in Host.`;
      }
    } catch (err) {
      if (statusEl) {
        statusEl.className = 'bundle-status err';
        statusEl.textContent = location.protocol === 'file:'
          ? 'Browser file:// security blocks fetching ./tools/*.html for bundling. Serve via GitHub Pages or dev-server (http://127.0.0.1:8787).'
          : `Bundle build failed: ${err.message}`;
      }
    } finally {
      disableEls.forEach(b => { if (b) b.disabled = false; });
      if (typeof onFinally === 'function') onFinally();
    }
  }

  async function downloadAllInOneFast(opts) {
    const { coreUrl, tools = [], statusEl = null, disableEls = [] } = opts || {};
    disableEls.forEach(b => { if (b) b.disabled = true; });
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.className = 'bundle-status';
      statusEl.textContent = 'Downloading compressed All-in-One file (dvot_all_in_one.html)…';
    }
    try {
      const res = await fetch(coreUrl('dvot_all_in_one.html'), { cache: 'no-store' });
      if (res.ok) {
        const text = await res.text();
        if ((text.includes('discoverEmbeddedBundleTools') || text.includes('DVOTAIO1')) && text.includes('id="dvopentools-bundle"')) {
          const blob = new Blob([text], { type: 'text/html;charset=utf-8' });
          triggerBlobDownload(blob, 'dvot_all_in_one.html');
          if (statusEl) {
            statusEl.className = 'bundle-status ok';
            statusEl.textContent = `Downloaded dvot_all_in_one.html (Host + ${tools.length} tools · ${formatBytes(blob.size)}, compressed). Upload as 1 HTML Web Resource in Dataverse.`;
          }
          return;
        }
      }
    } catch {} finally {
      disableEls.forEach(b => { if (b) b.disabled = false; });
    }
    return downloadToolBundle({ coreUrl, targetTools: tools, filenameRaw: 'dvot_all_in_one', includeHost: true, gzip: true, statusEl, disableEls });
  }

  global.DVOTBundle = {
    formatBytes,
    estimateBundleBytes,
    downloadToolBundle,
    downloadAllInOneFast
  };
})(window);
