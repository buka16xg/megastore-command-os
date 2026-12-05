(function () {
  'use strict';

  // Deep clone initial state safely
  let state = JSON.parse(JSON.stringify(window.MEGASTORE_INITIAL_STATE));
  let chartMode = 'sales-profit';
  let activeCategoryFilter = null;
  let productSearchQuery = '';
  let ledgerTab = 'all';
  let currentSelectedText = '';
  let hoveredMonthIdx = 3; // Default highlight: Jan 2026 peak invoices

  // Safe Persistence Layer (works in Node server, standalone browser, and locked sandbox)
  function loadSavedState() {
    try {
      const raw = window.localStorage.getItem('megastore_cmd_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.stores && parsed.stores.store_1) {
          state = parsed;
        }
      }
    } catch (_) { /* sandbox mode */ }

    // Try live backend state if running via server.js
    try {
      fetch('/api/state', { method: 'GET' })
        .then(r => (r.ok ? r.json() : null))
        .then(serverState => {
          if (serverState && serverState.stores && serverState.stores.store_1) {
            state = serverState;
            applyTheme(state.theme || 'instinct');
            renderAll(false);
          }
        })
        .catch(() => {});
    } catch (_) {}
  }

  function persistState() {
    try {
      window.localStorage.setItem('megastore_cmd_state_v1', JSON.stringify(state));
    } catch (_) {}
    try {
      fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state)
      }).catch(() => {});
    } catch (_) {}
  }

  function getStore() {
    return state.stores[state.activeStoreId] || state.stores.store_1;
  }

  function fmtNum(n, decimals = 0) {
    const val = Number(n || 0);
    return val.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function hydrateStaticIcons(root = document) {
    if (typeof window.uiIcon !== 'function') return;
    root.querySelectorAll('[data-ui-icon]').forEach(el => {
      const name = el.getAttribute('data-ui-icon');
      const size = Number(el.getAttribute('data-ui-size') || 15);
      el.innerHTML = window.uiIcon(name, size);
    });
  }

  function showToast(msg, iconName = 'sparkles') {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'spring-toast';
    const svg = typeof window.uiIcon === 'function' ? window.uiIcon(iconName, 16) : '';
    el.innerHTML = `${svg}<span>${escapeHtml(msg)}</span>`;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(10px) scale(0.92)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }

  function openExternalUrl(url) {
    if (window.mausbot && typeof window.mausbot.open === 'function') {
      window.mausbot.open(url);
      return;
    }
    try {
      window.open(url, '_blank', 'noopener');
    } catch (_) {
      showToast(`الرابط: ${url}`, 'external');
    }
  }

  // =========================================================================
  // Theme Switcher (Instinct Warm Ivory <-> Apple Titanium Dark)
  // =========================================================================
  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    const iconEl = document.getElementById('theme-icon');
    const labelEl = document.getElementById('theme-label');
    if (theme === 'apple-dark') {
      if (iconEl && window.uiIcon) iconEl.innerHTML = window.uiIcon('sun', 15);
      if (labelEl) labelEl.textContent = 'Instinct Warm';
    } else {
      if (iconEl && window.uiIcon) iconEl.innerHTML = window.uiIcon('moon', 15);
      if (labelEl) labelEl.textContent = 'Apple Dark';
    }
  }

  // =========================================================================
  // Animated Rolling Numbers (Apple Showcase Counter)
  // =========================================================================
  function animateNumbers() {
    document.querySelectorAll('[data-count-to]').forEach(el => {
      const target = parseFloat(el.getAttribute('data-count-to')) || 0;
      const decimals = parseInt(el.getAttribute('data-decimals') || '0', 10);
      const suffix = el.getAttribute('data-suffix') || '';
      const duration = 780;
      const start = performance.now();

      function tick(now) {
        const p = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - p, 4);
        const cur = target * eased;
        el.textContent = fmtNum(cur, decimals) + suffix;
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  // =========================================================================
  // 1. Render Store Switcher + Instinct Editorial Narrative + KPIs
  // =========================================================================
  function renderStoreSwitcher() {
    const wrap = document.getElementById('store-switcher');
    const stores = Object.values(state.stores);
    wrap.innerHTML = stores.map(s => `
      <button class="store-tab-btn ${s.id === state.activeStoreId ? 'active' : ''}" data-switch-store="${escapeHtml(s.id)}">
        <span>${window.uiIcon ? window.uiIcon(s.id === state.activeStoreId ? 'statusDot' : 'layers', 13) : ''}</span>
        <span>${escapeHtml(s.name)}</span>
        <span class="mono" style="font-size:0.7rem; opacity:0.75">${escapeHtml(s.command)}</span>
      </button>
    `).join('') + `
      <button class="store-tab-btn add-store-btn" id="btn-new-store">${window.uiIcon ? window.uiIcon('plus', 14) : ''}<span>إضافة Store (N+1)</span></button>
    `;

    document.getElementById('header-store-title').textContent = `${getStore().name} · Command OS`;
  }

  function tokenHtml(text, opts) {
    return `<span class="instinct-token brush-ready"
      data-tone="${escapeHtml(opts.tone || 'teal')}"
      data-icon="${escapeHtml(opts.icon || 'sparkles')}"
      data-tag="${escapeHtml(opts.tag || 'بيانات حية')}"
      data-chip="${escapeHtml(opts.chip || '')}"
      data-title="${escapeHtml(opts.title || text)}"
      data-sub="${escapeHtml(opts.sub || '')}"
      data-bar="${escapeHtml(opts.bar || 72)}"
      data-jump="${escapeHtml(opts.jump || '')}"
      data-filter="${escapeHtml(opts.filter || '')}">${escapeHtml(text)}</span>`;
  }

  function renderNarrative() {
    const s = getStore();
    const el = document.getElementById('instinct-narrative');

    if (!s.kpis.totalSales && s.products.length === 0) {
      el.innerHTML = `
        المساحة المعزولة ${tokenHtml(s.name, {
          tone: 'indigo', icon: 'layers', tag: s.id, chip: 'Isolated Slot',
          title: s.name, sub: 'مساحة سياق مستقلة تماماً جاهزة لاستقبال أول ملف Latest_Backup عبر عامل المزامنة 4.0', bar: 35, jump: 'sec-n8n'
        })} مفعّلة الآن داخل موجّه ${tokenHtml('n8n Store Router', {
          tone: 'teal', icon: 'shield', tag: 'Azure HTTPS', chip: 'Zero-Leakage',
          title: 'عزل تام بين المخازن', sub: 'لا يمكن لنموذج الذكاء الاصطناعي قراءة أي رقم من القاضى 5G أثناء التواجد هنا.', bar: 100, jump: 'sec-n8n'
        })}. يمكنك حقن بيانات تجريبية أو تشغيل مزامنة جديدة من قسم التحكم بالأسفل، أو العودة إلى ${tokenHtml('القاضى 5G (/store1)', {
          tone: 'terracotta', icon: 'store', tag: '554,844 ج.م مبيعات', chip: '4,963 سجل',
          title: 'العودة إلى بيانات القاضى 5G الكاملة', sub: 'انقر للتبديل الفوري إلى المخزن الأول بكامل فواتيره ومخزونه.', bar: 92, jump: 'switch:store_1'
        })}.
      `;
      return;
    }

    const k = s.kpis;
    const totalSupplierDebt = s.accounts.filter(a => a.type === 'supplier').reduce((sum, a) => sum + a.balance, 0);

    el.innerHTML = `
      يعمل ${tokenHtml(s.name, {
        tone: 'teal', icon: 'store', tag: 'الترخيص والموقع', chip: s.phone,
        title: `${s.name} — ${s.owner}`,
        sub: `${s.location} · جهاز ${s.device} · آخر نسخة: ${s.lastSync}`,
        bar: 94, jump: 'sec-n8n'
      })} بنشاط متكامل، محققاً <span id="sentence-profit">إجمالي مبيعات قدره ${tokenHtml(`${fmtNum(k.totalSales)} ج.م`, {
        tone: 'teal', icon: 'trend', tag: 'إجمالي المبيعات', chip: `${fmtNum(k.salesInvoices)} فاتورة`,
        title: `متوسط الفاتورة ${fmtNum(k.totalSales / Math.max(1, k.salesInvoices), 0)} ج.م`,
        sub: `بيع ${fmtNum(k.soldUnits)} قطعة فعلية مع مرتجعات محدودة (${fmtNum(k.salesReturns)} ج فقط).`,
        bar: 86, jump: 'sec-finance'
      })} وصافي ربح تشغيلي تقديري ${tokenHtml(`${fmtNum(k.estimatedProfit, 2)} ج.م`, {
        tone: 'ochre', icon: 'gem', tag: 'هامش الربح الإجمالي', chip: `${k.profitMarginPct}%`,
        title: 'ربحية قوية تفوق 42% من المبيعات',
        sub: 'أعلى شهر ربحية كان يناير 2026 (28,434 ج) يليه يوليو 2026 (26,356 ج).',
        bar: 82, jump: 'sec-finance'
      })}</span>. وفي المخزن حالياً <span id="sentence-stock">${tokenHtml(`${fmtNum(k.inventoryUnits)} قطعة`, {
        tone: 'indigo', icon: 'box', tag: `${k.inventorySkus} صنفاً في ${k.inventoryGroups} مجموعة`, chip: `${k.activeSkus} صنف متوفر`,
        title: `تكلفة الشراء: ${fmtNum(k.inventoryCostValue)} ج.م`,
        sub: 'صفر أصناف برصيد سالب — تتصدرها الاسكرينات والجرابات والكابلات.',
        bar: 78, jump: 'sec-inventory'
      })} بقيمة بيعية تصل إلى ${tokenHtml(`${fmtNum(k.inventoryRetailValue)} ج.م`, {
        tone: 'teal', icon: 'tag', tag: 'القيمة السوقية للمخزون', chip: `+${fmtNum(k.inventoryRetailValue - k.inventoryCostValue)} ج ربح كامن`,
        title: 'مضاعف قيمة المخزون 2.5x عن سعر التكلفة',
        sub: 'انقر للانتقال إلى محاكي التسعير وتعديل أسعار الأصناف مباشرة.',
        bar: 90, jump: 'sec-inventory'
      })} تتصدرها ${tokenHtml('اسكرينه فاميه (316 قطعة)', {
        tone: 'terracotta', icon: 'flame', tag: 'الأكثر مبيعاً #1', chip: 'هامش 372%',
        title: 'تليها اسكرينه HD (303) واسكرينه غزاله (162)',
        sub: 'انقر لفلترة جدول المخزون على مجموعة الاسكرينات فوراً.',
        bar: 95, jump: 'sec-inventory', filter: 'اسكرينه'
      })}</span>، بينما تُدار <span id="sentence-debt">مستحقات الموردين البالغة ${tokenHtml(`${fmtNum(totalSupplierDebt)} ج.م`, {
        tone: 'terracotta', icon: 'users', tag: 'دفتر الموردين', chip: '4 موردين نشطين',
        title: `يتصدرها ايمن القاضي (${fmtNum(s.accounts[0]?.balance || 0)} ج.م)`,
        sub: 'انقر لفتح دفتر الحسابات وتسجيل دفعة سداد فورية.',
        bar: 68, jump: 'sec-ledger'
      })}</span> بالتكامل المباشر مع ${tokenHtml('سيرفر Azure n8n & Hybrid CAG', {
        tone: 'indigo', icon: 'bolt', tag: 'n8n.cloud-gateway.internal.sslip.io', chip: '@Yozhi16_bot',
        title: 'منظومة التوجيه المأمّنة وتدوير النسخ 1+3',
        sub: 'انقر للتحكم في مسارات n8n وتحديث كاش Gemini وتجربة التدوير التلقائي.',
        bar: 100, jump: 'sec-n8n'
      })}.
    `;
  }

  function renderKpis() {
    const s = getStore();
    const k = s.kpis;
    const unrealized = Math.max(0, k.inventoryRetailValue - k.inventoryCostValue);
    const cards = [
      {
        label: 'إجمالي المبيعات المحققة',
        icon: 'wallet',
        val: k.totalSales,
        decimals: 0,
        suffix: ' ج.م',
        meta: `${fmtNum(k.salesInvoices)} فاتورة · ${fmtNum(k.soldUnits)} قطعة`,
        badge: `${k.profitMarginPct}% ربح`,
        badgeCls: 'up'
      },
      {
        label: 'صافي الربح التقديري',
        icon: 'trend',
        val: k.estimatedProfit,
        decimals: 0,
        suffix: ' ج.م',
        meta: `التكلفة: ${fmtNum(k.estimatedCost, 0)} ج.م`,
        badge: 'يناير الأعلى',
        badgeCls: 'up'
      },
      {
        label: 'قيمة المخزون بسعر البيع',
        icon: 'box',
        val: k.inventoryRetailValue,
        decimals: 0,
        suffix: ' ج.م',
        meta: `ربح كامن: +${fmtNum(unrealized, 0)} ج.م`,
        badge: `${fmtNum(k.inventorySkus)} صنف`,
        badgeCls: 'warn'
      },
      {
        label: 'حركة الخزنة والمصروفات',
        icon: 'vault',
        val: k.safeOutflows,
        decimals: 0,
        suffix: ' ج.م',
        meta: `توريد للخزنة: ${fmtNum(k.safeInflows)} ج`,
        badge: `مصروفات ${fmtNum(k.recordedExpenses)} ج`,
        badgeCls: 'hot'
      }
    ];

    const row = document.getElementById('kpi-bento-row');
    row.innerHTML = cards.map((c, idx) => `
      <article class="bento-card apple-reveal revealed" style="--delay:${idx * 55}ms">
        <div class="kpi-label-row">
          <span>${escapeHtml(c.label)}</span>
          <span class="kpi-icon-pill">${window.uiIcon ? window.uiIcon(c.icon, 17) : ''}</span>
        </div>
        <div class="kpi-big-value mono" data-count-to="${c.val}" data-decimals="${c.decimals}" data-suffix="${c.suffix}">
          ${fmtNum(c.val, c.decimals)}${c.suffix}
        </div>
        <div class="kpi-meta-row">
          <span>${escapeHtml(c.meta)}</span>
          <span class="trend-badge ${c.badgeCls}">${escapeHtml(c.badge)}</span>
        </div>
      </article>
    `).join('');
  }

  // =========================================================================
  // 2. Render n8n Workflows, CAG Prompt & 1+3 Backup Vault
  // =========================================================================
  function renderN8nSection() {
    const s = getStore();
    const wfList = document.getElementById('workflow-list');
    wfList.innerHTML = state.n8nConfig.workflows.map((wf, i) => `
      <div class="wf-row">
        <div class="wf-top">
          <div style="display:flex; align-items:center; gap:9px; flex-wrap:wrap;">
            <span class="wf-code-badge">${escapeHtml(wf.code)}</span>
            <strong style="font-size:0.86rem;">${escapeHtml(wf.name)}</strong>
            ${wf.needsOAuth && !s.driveLinked ? '<span class="trend-badge warn">بانتظار OAuth Drive</span>' : '<span class="trend-badge up">متصل وجاهز</span>'}
          </div>
          <button class="ios-switch ${wf.active ? 'on' : ''}" data-toggle-wf="${i}" aria-label="تفعيل المسار"></button>
        </div>
        <div style="font-size:0.77rem; color:var(--ink-2);">${escapeHtml(wf.description)}</div>
        <div style="display:flex; justify-content:space-between; font-size:0.72rem; color:var(--ink-3);" class="mono">
          <span>Endpoint: ${escapeHtml(wf.webhook)}</span>
          <span>Executions: ${wf.executions} · ~${wf.avgLatencyMs}ms</span>
        </div>
      </div>
    `).join('');

    document.getElementById('store-prompt-input').value = s.systemPrompt || '';
    document.getElementById('cag-badge-status').textContent =
      s.cagStatus === 'active-hybrid' ? `Hybrid CAG · ${s.cagHits} استعلام معزول` : 'CAG Standby · بانتظار نسخة';

    document.getElementById('purged-counter').textContent = `محذوف تلقائياً (>3): ${s.backups.purgedCount}`;

    const vaultEl = document.getElementById('vault-slots');
    const active = s.backups.activeFile;
    const archives = s.backups.archives || [];

    let html = '';
    if (active) {
      html += `
        <div class="vault-slot active-backup fresh-pop">
          <div>
            <div style="font-weight:700; color:var(--accent-primary); display:flex; align-items:center; gap:6px;">${window.uiIcon ? window.uiIcon('statusDot', 15) : ''}<span>النسخة النشطة (1 Active Read-Only)</span></div>
            <div class="mono" style="font-size:0.77rem; margin-top:2px;">${escapeHtml(active.name)}</div>
            <div style="font-size:0.72rem; color:var(--ink-2);">المصدر: ${escapeHtml(active.sourceSql)} · ${fmtNum(active.records)} سجل</div>
          </div>
          <span class="mono" style="font-size:0.73rem; font-weight:700;">${escapeHtml(active.updatedAt)}</span>
        </div>
      `;
    } else {
      html += `
        <div class="vault-slot">
          <span style="color:var(--ink-2);">لا توجد نسخة نشطة لهذا المخزن بعد — اضغط زر التشغيل بالأسفل لتوليد أول نسخة.</span>
        </div>
      `;
    }

    for (let slot = 1; slot <= 3; slot++) {
      const arch = archives[slot - 1];
      if (arch) {
        html += `
          <div class="vault-slot fresh-pop">
            <div>
              <div style="font-weight:600; display:flex; align-items:center; gap:6px;">${window.uiIcon ? window.uiIcon('archive', 14) : ''}<span>أرشيف مضغوط #${slot}</span> <span style="font-size:0.71rem; color:var(--ink-3);">(ضمن حد الاحتفاظ 3)</span></div>
              <div class="mono" style="font-size:0.75rem; color:var(--ink-2);">${escapeHtml(arch.name)}</div>
            </div>
            <div style="text-align:left;">
              <div class="mono" style="font-size:0.73rem; font-weight:600;">${escapeHtml(arch.sizeMb)}</div>
              <div class="mono" style="font-size:0.69rem; color:var(--ink-3);">${escapeHtml(arch.date)}</div>
            </div>
          </div>
        `;
      } else {
        html += `
          <div class="vault-slot" style="opacity:0.55; border-style:dashed;">
            <span>خانة أرشيف .zip رقم #${slot} — فارغة</span>
            <span class="mono" style="font-size:0.72rem;">متاحة</span>
          </div>
        `;
      }
    }
    vaultEl.innerHTML = html;
  }

  // =========================================================================
  // 3. Render Interactive Apple-Fluid SVG Monthly Chart + Safe & Expenses
  // =========================================================================
  function buildSmoothPath(pts) {
    if (!pts.length) return '';
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = (p0.x + p1.x) / 2;
      d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  }

  function renderFinanceChart() {
    const s = getStore();
    const stage = document.getElementById('finance-svg-stage');
    const readout = document.getElementById('chart-hover-readout');
    const months = s.monthly || [];

    if (!months.length) {
      stage.innerHTML = `<div style="height:100%;display:grid;place-items:center;color:var(--ink-3);">لا توجد بيانات شهرية في هذا المخزن بعد — بدّل إلى القاضى 5G أو شغّل مزامنة.</div>`;
      readout.innerHTML = '';
      return;
    }

    const W = 760, H = 265, padL = 44, padR = 24, padT = 22, padB = 38;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    let primaryVals = [];
    let secondaryVals = [];
    let maxVal = 100;

    if (chartMode === 'sales-profit') {
      primaryVals = months.map(m => m.sales);
      secondaryVals = months.map(m => m.profit);
      maxVal = Math.max(...primaryVals, 10000) * 1.12;
    } else if (chartMode === 'purchases') {
      primaryVals = months.map(m => m.sales);
      secondaryVals = months.map(m => m.purchases);
      maxVal = Math.max(...primaryVals, ...secondaryVals, 10000) * 1.1;
    } else {
      primaryVals = months.map(m => +(m.profit / Math.max(1, m.sales) * 100).toFixed(1));
      secondaryVals = months.map(m => m.invoices / 3.5);
      maxVal = 70;
    }

    const stepX = plotW / Math.max(1, months.length - 1);
    // Right-to-left chronological flow or Left-to-right: standard left-to-right timeline is clearest for charts
    const p1 = primaryVals.map((v, i) => ({
      x: padL + i * stepX,
      y: padT + plotH - (v / maxVal) * plotH,
      v
    }));
    const p2 = secondaryVals.map((v, i) => ({
      x: padL + i * stepX,
      y: padT + plotH - (v / maxVal) * plotH,
      v
    }));

    const line1 = buildSmoothPath(p1);
    const area1 = `${line1} L ${p1[p1.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${p1[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
    const line2 = buildSmoothPath(p2);

    const gridLines = [0, 0.25, 0.5, 0.75, 1].map(g => {
      const y = padT + plotH * (1 - g);
      const label = chartMode === 'margin' ? `${Math.round(maxVal * g)}%` : `${Math.round((maxVal * g) / 1000)}k`;
      return `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border-hairline)" stroke-dasharray="3 3" />
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--ink-3)" font-size="10" font-family="JetBrains Mono">${label}</text>
      `;
    }).join('');

    const idx = Math.min(months.length - 1, Math.max(0, hoveredMonthIdx));
    const activeX = p1[idx].x;

    stage.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" style="overflow:visible">
        <defs>
          <linearGradient id="gradPrimary" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--accent-primary)" stop-opacity="0.34" />
            <stop offset="100%" stop-color="var(--accent-primary)" stop-opacity="0.0" />
          </linearGradient>
        </defs>
        ${gridLines}
        <path d="${area1}" fill="url(#gradPrimary)" />
        <path d="${line1}" fill="none" stroke="var(--accent-primary)" stroke-width="3" stroke-linecap="round" />
        ${chartMode !== 'margin' ? `<path d="${line2}" fill="none" stroke="var(--accent-terracotta)" stroke-width="2.4" stroke-dasharray="5 4" stroke-linecap="round" />` : ''}

        <line x1="${activeX}" y1="${padT}" x2="${activeX}" y2="${padT + plotH}" stroke="var(--ink-3)" stroke-width="1.2" stroke-dasharray="3 3" />

        ${p1.map((pt, i) => `
          <g class="chart-hit-col" data-m-idx="${i}" style="cursor:pointer">
            <rect x="${pt.x - stepX / 2}" y="${padT}" width="${stepX}" height="${plotH + 28}" fill="transparent" />
            <circle cx="${pt.x}" cy="${pt.y}" r="${i === idx ? 6.5 : 4}" fill="var(--accent-primary)" stroke="var(--bg-surface-solid)" stroke-width="2" />
            ${chartMode !== 'margin' ? `<circle cx="${p2[i].x}" cy="${p2[i].y}" r="${i === idx ? 5.5 : 3.2}" fill="var(--accent-terracotta)" stroke="var(--bg-surface-solid)" stroke-width="1.5" />` : ''}
            <text x="${pt.x}" y="${H - 10}" text-anchor="middle" fill="${i === idx ? 'var(--ink-1)' : 'var(--ink-3)'}" font-weight="${i === idx ? '700' : '500'}" font-size="10.5">${months[i].month.slice(2)}</text>
          </g>
        `).join('')}
      </svg>
    `;

    updateMonthReadout(idx);
  }

  function updateMonthReadout(idx) {
    const s = getStore();
    const readout = document.getElementById('chart-hover-readout');
    const m = (s.monthly || [])[idx];
    if (!m || !readout) return;
    const margin = ((m.profit / Math.max(1, m.sales)) * 100).toFixed(1);
    readout.innerHTML = `
      <div>
        <strong style="display:inline-flex; align-items:center; gap:6px;">${window.uiIcon ? window.uiIcon('calendar', 14) : ''}<span>${escapeHtml(m.label)}</span></strong>
        <span style="color:var(--ink-2); margin-right:8px;">${escapeHtml(m.note)}</span>
      </div>
      <div class="mono" style="display:flex; gap:14px; flex-wrap:wrap; font-size:0.78rem;">
        <span>المبيعات: <strong>${fmtNum(m.sales)} ج</strong></span>
        <span style="color:var(--accent-primary)">الربح: <strong>${fmtNum(m.profit, 1)} ج (${margin}%)</strong></span>
        <span style="color:var(--accent-terracotta)">المشتريات: <strong>${fmtNum(m.purchases)} ج</strong></span>
        <span>الفواتير: <strong>${m.invoices}</strong></span>
      </div>
    `;
  }

  function renderSafeAndExpenses() {
    const s = getStore();
    const box = document.getElementById('safe-and-expenses-box');
    const k = s.kpis;
    const netSafe = k.safeInflows - k.safeOutflows;

    box.innerHTML = `
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px;">
        <div style="padding:10px; border-radius:12px; background:var(--bg-subtle);">
          <div style="font-size:0.72rem; color:var(--ink-2);">توريدات الخزنة</div>
          <div class="mono" style="font-weight:700; font-size:0.92rem; color:var(--accent-primary);">${fmtNum(k.safeInflows)} ج</div>
        </div>
        <div style="padding:10px; border-radius:12px; background:var(--bg-subtle);">
          <div style="font-size:0.72rem; color:var(--ink-2);">مسحوبات وسدادات</div>
          <div class="mono" style="font-weight:700; font-size:0.92rem; color:var(--accent-terracotta);">${fmtNum(k.safeOutflows)} ج</div>
        </div>
      </div>

      <div style="font-size:0.76rem; font-weight:700; margin-bottom:6px; color:var(--ink-2);">
        أبرز بنود المصروفات (${fmtNum(k.recordedExpenses)} ج.م) ومسحوبات الخزنة (${ netSafe >= 0 ? '+' : ''}${fmtNum(netSafe)} ج فرق):
      </div>
      <div style="display:flex; flex-direction:column; gap:6px; max-height:225px; overflow-y:auto; padding-left:2px;">
        ${(s.expenses || []).map(ex => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:7px 10px; border-radius:10px; background:var(--bg-surface-solid); border:1px solid var(--border-hairline); font-size:0.77rem;">
            <div>
              <div style="font-weight:600;">${escapeHtml(ex.title)}</div>
              <div style="font-size:0.69rem; color:var(--ink-3);">${escapeHtml(ex.category)} · ${escapeHtml(ex.date)}</div>
            </div>
            <span class="mono" style="font-weight:700;">${fmtNum(ex.amount)} ج</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  // =========================================================================
  // 4. Render Inventory Categories, Margin Simulator & Editable Products
  // =========================================================================
  function renderInventory() {
    const s = getStore();
    const catBox = document.getElementById('category-bars');
    const clearBtn = document.getElementById('btn-clear-cat-filter');
    const maxRetail = Math.max(1, ...(s.categories || []).map(c => c.retailValue));

    if (clearBtn) clearBtn.style.display = activeCategoryFilter ? 'inline-flex' : 'none';

    catBox.innerHTML = (s.categories || []).map(c => {
      const pct = Math.round((c.retailValue / maxRetail) * 100);
      const isSel = activeCategoryFilter === c.name;
      return `
        <div class="cat-bar-item ${isSel ? 'selected' : ''}" data-cat-filter="${escapeHtml(c.name)}">
          <div style="display:flex; justify-content:space-between; font-size:0.8rem;">
            <strong>${escapeHtml(c.name)} <span style="font-weight:400; color:var(--ink-3);">(${c.skus} صنف · ${fmtNum(c.units)} قطعة)</span></strong>
            <span class="mono" style="font-weight:700;">${fmtNum(c.retailValue)} ج</span>
          </div>
          <div class="cat-bar-track">
            <div class="cat-bar-fill" style="width:${pct}%; background:${c.accent}"></div>
          </div>
        </div>
      `;
    }).join('') || `<div style="color:var(--ink-3); font-size:0.82rem;">لا توجد فئات مسجلة بعد.</div>`;

    renderProductsTable();
    updateMarginSimulator();
  }

  function renderProductsTable() {
    const s = getStore();
    const tbody = document.getElementById('products-tbody');
    const q = productSearchQuery.trim().toLowerCase();

    const filtered = (s.products || []).filter(p => {
      if (activeCategoryFilter && !p.group.includes(activeCategoryFilter)) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.group.toLowerCase().includes(q) || (p.badge || '').toLowerCase().includes(q);
    });

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--ink-3);">لا توجد أصناف مطابقة للفلتر الحالي.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(p => {
      const unitProfit = p.price - p.cost;
      const marginPct = p.price > 0 ? Math.round((unitProfit / p.price) * 100) : 0;
      const hoverTok = tokenHtml(p.name, {
        tone: 'teal',
        icon: 'tag',
        tag: p.group,
        chip: p.badge || 'صنف نشط',
        title: `${p.name} — ربح القطعة ${fmtNum(unitProfit)} ج`,
        sub: `قيمة الرصيد الحالي بسعر البيع: ${fmtNum(p.stock * p.price)} ج.م`,
        bar: Math.min(100, Math.max(25, marginPct))
      });

      return `
        <tr>
          <td>
            ${hoverTok}
            ${p.badge ? `<span class="trend-badge up" style="margin-right:6px;">${escapeHtml(p.badge)}</span>` : ''}
          </td>
          <td>${escapeHtml(p.group)}</td>
          <td class="mono" style="font-weight:700;">${fmtNum(p.sold)}</td>
          <td>
            <input type="number" class="inline-num-input" data-edit-prd="${escapeHtml(p.id)}" data-field="stock" value="${p.stock}" min="0" />
          </td>
          <td class="mono">${fmtNum(p.cost)} ج</td>
          <td>
            <input type="number" class="inline-num-input" data-edit-prd="${escapeHtml(p.id)}" data-field="price" value="${p.price}" min="1" />
          </td>
          <td class="mono" style="color:var(--accent-primary); font-weight:700;">+${fmtNum(unitProfit)} ج (${marginPct}%)</td>
        </tr>
      `;
    }).join('');
  }

  function updateMarginSimulator() {
    const s = getStore();
    const slider = document.getElementById('margin-sim-slider');
    const pct = parseInt(slider?.value || '0', 10);
    document.getElementById('sim-pct-label').textContent = `${pct >= 0 ? '+' : ''}${pct}%`;

    const newRetail = Math.round(s.kpis.inventoryRetailValue * (1 + pct / 100));
    const newProfit = Math.round(newRetail - s.kpis.inventoryCostValue);
    document.getElementById('sim-retail-out').textContent = `${fmtNum(newRetail)} ج`;
    document.getElementById('sim-profit-out').textContent = `${fmtNum(newProfit)} ج`;
  }

  // =========================================================================
  // 5. Render Dealers, Customers & Employees Ledger
  // =========================================================================
  function renderLedger() {
    const s = getStore();
    const tbody = document.getElementById('ledger-tbody');
    const list = (s.accounts || []).filter(a => ledgerTab === 'all' || a.type === ledgerTab);

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--ink-3);">لا توجد حسابات مسجلة في هذا التصنيف.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map(acc => {
      const tone = acc.type === 'supplier' ? 'terracotta' : acc.type === 'employee' ? 'indigo' : 'teal';
      const tok = tokenHtml(acc.name, {
        tone,
        emoji: acc.type === 'supplier' ? 'truck' : acc.type === 'employee' ? 'user' : 'receipt',
        tag: acc.role,
        chip: `${fmtNum(acc.balance)} ج.م`,
        title: `${acc.name} (${acc.role})`,
        sub: acc.note,
        bar: acc.balance > 20000 ? 88 : 48
      });

      const baseAmount = acc.salary ? `راتب: ${fmtNum(acc.salary)} ج` : `${fmtNum(acc.purchases || 0)} ج`;
      const balColor = acc.balance > 0 ? 'var(--accent-terracotta)' : 'var(--accent-primary)';

      return `
        <tr>
          <td>${tok}</td>
          <td><span class="trend-badge ${acc.type === 'supplier' ? 'hot' : 'up'}">${escapeHtml(acc.role)}</span></td>
          <td class="mono">${baseAmount}</td>
          <td class="mono">${fmtNum(acc.paid || 0)} ج</td>
          <td class="mono" style="font-weight:700; color:${balColor}">${fmtNum(acc.balance)} ج.م</td>
          <td style="color:var(--ink-2); font-size:0.77rem;">${escapeHtml(acc.note)}</td>
          <td>
            <button class="action-btn" style="padding:5px 10px; font-size:0.74rem;" data-pay-acc="${escapeHtml(acc.id)}">
              ${window.uiIcon ? window.uiIcon('card', 14) : ''}<span>تسجيل سداد/تحصيل</span>
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  // =========================================================================
  // 6. Smart CAG Assistant & Telegram @Yozhi16_bot Console
  // =========================================================================
  function initChatWelcome() {
    const stream = document.getElementById('cag-chat-stream');
    if (stream.children.length > 0) return;
    appendChatBubble('bot', 'أهلاً بك في وحدة الاستعلام والتحكم المباشر المرتبطة بـ **Hybrid Gemini CAG** وبوت **`@Yozhi16_bot`**. يمكنك تحديد أي نص في الصفحة والضغط على **"حلّل عبر CAG"** أو كتابة أي سؤال مالي أو أمر مثل `/status` أو `/stores` هنا.');
  }

  function appendChatBubble(role, text) {
    const stream = document.getElementById('cag-chat-stream');
    const div = document.createElement('div');
    div.className = `chat-bubble ${role}`;
    div.innerHTML = escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br/>');
    stream.appendChild(div);
    stream.scrollTop = stream.scrollHeight;
  }

  function generateSmartCagReply(query) {
    const s = getStore();
    const k = s.kpis;
    const q = query.trim().toLowerCase();

    if (q === '/stores') {
      return Object.values(state.stores)
        .map((st, i) => `${i + 1}. **${st.name}** [${st.id}] ${st.id === state.activeStoreId ? '[نشط حالياً]' : ''}\n   └ آخر مزامنة: ${st.lastSync}`)
        .join('\n');
    }
    if (q === '/status') {
      return `حالة **${s.name}** [${s.id}]:\n• النموذج: **${state.n8nConfig.cagModel}**\n• وضع الكاش: **${state.n8nConfig.cagMode}**\n• السجلات المحمّلة: **${s.backups.activeFile ? fmtNum(s.backups.activeFile.records) : 0}** سجل\n• النسخ المضغوطة المحفوظة: **${(s.backups.archives || []).length} / 3** (.zip)`;
    }
    if (q === '/resetcache') {
      s.cagHits = 0;
      persistState();
      renderN8nSection();
      return `تم مسح وإعادة بناء كاش الـ CAG للمخزن **${s.name}** بنجاح.`;
    }
    if (!k.totalSales && s.products.length === 0) {
      return `المخزن الحالي **${s.name}** معزول تماماً وبانتظار أول مزامنة بيانات. بدّل إلى **القاضى 5G** أو اضغط زر **"تشغيل سحب نسخة جديدة وتدوير (1+3)"**.`;
    }
    if (q.includes('ايمن') || q.includes('مورد') || q.includes('سداد') || q.includes('مديون')) {
      const sup = s.accounts.filter(a => a.type === 'supplier');
      const total = sup.reduce((sum, a) => sum + a.balance, 0);
      return `تحليل مديونية الموردين في **${s.name}** (الإجمالي: **${fmtNum(total)} ج.م**):\n` +
        `1. **ايمن القاضي:** ${fmtNum(s.accounts[0]?.balance || 0)} ج.م (أولوية قصوى — يُقترح جدولة 4 دفعات شهرية بقيمة ~15,000 ج من فائض ربح المبيعات الشهري البالغ متوسطه ~19,400 ج).\n` +
        `2. **محمد الجيلاني:** ${fmtNum(s.accounts[1]?.balance || 0)} ج.م.\n` +
        `3. **او بي:** ${fmtNum(s.accounts[2]?.balance || 0)} ج.م (دوران نقدي سريع).`;
    }
    if (q.includes('شهر') || q.includes('ذرو') || q.includes('صيف') || q.includes('هامش') || q.includes('ربح')) {
      return `تحليل الربحية الشهرية لـ **${s.name}**:\n` +
        `• **إجمالي المبيعات:** ${fmtNum(k.totalSales)} ج.م | **إجمالي الربح:** ${fmtNum(k.estimatedProfit, 2)} ج.م (**${k.profitMarginPct}%**).\n` +
        `• **أعلى 3 شهور ربحاً:** يناير 2026 (**28,434 ج** عبر 243 فاتورة)، يوليو 2026 (**26,356 ج**)، وأبريل 2026 (**25,248 ج**).\n` +
        `• **سبب قفزة الهامش في الصيف (مايو–أغسطس إلى +52%):** الاعتماد على تصريف المخزون عالي الهامش (اسكرينات وجرابات بتكلفة مسبقة مدفوعة) مع تقليل فواتير الشراء الجديدة.`;
    }
    if (q.includes('مخزون') || q.includes('صنف') || q.includes('اسكرين') || q.includes('طلب')) {
      return `توصيات المخزون في **${s.name}** (${fmtNum(k.inventoryUnits)} قطعة بقيمة بيعية **${fmtNum(k.inventoryRetailValue)} ج.م**):\n` +
        `• **الأصناف الأعلى دوراناً وربحية:** اسكرينه فاميه (316 مباعة)، اسكرينه HD (303 مباعة)، اسكرينه غزاله (162 مباعة)، وجراب أشكال أندرويد (141 مباعة).\n` +
        `• **تنبيه إعادة طلب:** راجع الأصناف ذات الرصيد الصفري (**${k.zeroSkus} صنفاً** من أصل ${k.inventorySkus}) وبطاريات نوكيا وشواحن 25W السريعة قبل ذروة الموسم.`;
    }

    s.cagHits += 1;
    renderN8nSection();
    return `تحليل سياق **${s.name}** حول طلبك ("${query.slice(0, 70)}"):\n` +
      `• المبيعات المعتمدة: **${fmtNum(k.totalSales)} ج.م** بصافي ربح **${fmtNum(k.estimatedProfit, 2)} ج.م** (${k.profitMarginPct}%).\n` +
      `• قيمة المخزون الحالي بسعر البيع: **${fmtNum(k.inventoryRetailValue)} ج.م** مقابل تكلفة **${fmtNum(k.inventoryCostValue)} ج.م**.\n` +
      `• السياق معزول 100% لـ \`${s.id}\` عبر مسار \`Yozhi16RouterCAG02\`.`;
  }

  // =========================================================================
  // 7. Instinct Hover-on-Text & Smart Text Selection Controllers
  // =========================================================================
  function setupInstinctHover() {
    const portal = document.getElementById('instinct-hover-portal');
    const prose = document.getElementById('instinct-narrative');
    let activeToken = null;

    function positionPortal(clientX, clientY) {
      const pad = 16;
      const pw = Math.min(350, window.innerWidth - 32);
      let x = clientX - pw / 2;
      let y = clientY - 132;
      if (x < pad) x = pad;
      if (x + pw > window.innerWidth - pad) x = window.innerWidth - pw - pad;
      if (y < pad) y = clientY + 24;
      portal.style.left = `${x}px`;
      portal.style.top = `${y}px`;
    }

    document.addEventListener('mouseover', e => {
      const tok = e.target.closest('.instinct-token');
      if (!tok) return;
      activeToken = tok;
      tok.classList.add('is-active-token');
      if (prose && prose.contains(tok)) prose.classList.add('has-hovered-token');

      document.getElementById('hover-emoji').innerHTML = window.uiIcon ? window.uiIcon(tok.dataset.icon || 'sparkles', 18) : '';
      document.getElementById('hover-tag').textContent = tok.dataset.tag || 'بيانات حية';
      document.getElementById('hover-metric-chip').textContent = tok.dataset.chip || '';
      document.getElementById('hover-title').textContent = tok.dataset.title || tok.textContent;
      document.getElementById('hover-sub').textContent = tok.dataset.sub || '';
      document.getElementById('hover-bar').style.width = `${tok.dataset.bar || 70}%`;

      positionPortal(e.clientX, e.clientY);
      portal.classList.add('visible');
    });

    document.addEventListener('mousemove', e => {
      if (!activeToken) return;
      positionPortal(e.clientX, e.clientY);
    });

    document.addEventListener('mouseout', e => {
      const tok = e.target.closest('.instinct-token');
      if (!tok) return;
      if (e.relatedTarget && tok.contains(e.relatedTarget)) return;
      tok.classList.remove('is-active-token');
      if (prose) prose.classList.remove('has-hovered-token');
      activeToken = null;
      portal.classList.remove('visible');
    });

    // Clicking an instinct-token jumps to or filters its target section!
    document.addEventListener('click', e => {
      const tok = e.target.closest('.instinct-token');
      if (!tok) return;
      // Don't hijack if user dragged a text selection
      const sel = window.getSelection();
      if (sel && sel.toString().trim().length > 2) return;

      const jump = tok.dataset.jump || '';
      const filter = tok.dataset.filter || '';
      if (jump.startsWith('switch:')) {
        const targetStore = jump.split(':')[1];
        if (state.stores[targetStore]) {
          state.activeStoreId = targetStore;
          persistState();
          renderAll(true);
          showToast(`تم التبديل إلى ${getStore().name}`, 'store');
        }
        return;
      }
      if (filter) {
        activeCategoryFilter = filter;
        renderInventory();
      }
      if (jump) {
        const sec = document.getElementById(jump);
        if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

  function showSelectionIslandForRange(range, text) {
    const island = document.getElementById('selection-island');
    const rect = range.getBoundingClientRect();
    currentSelectedText = text;

    document.getElementById('sel-quote').textContent = text;

    // Extract numbers inside selection for instant Instinct math badge!
    const nums = (text.match(/\d[\d,]*(\.\d+)?/g) || [])
      .map(s => parseFloat(s.replace(/,/g, '')))
      .filter(n => !isNaN(n));
    const mathEl = document.getElementById('sel-math-pill');
    if (nums.length >= 2) {
      const sum = nums.reduce((a, b) => a + b, 0);
      mathEl.style.display = 'inline-block';
      mathEl.textContent = `∑ ${nums.length} أرقام = ${fmtNum(sum, sum % 1 ? 2 : 0)}`;
    } else if (nums.length === 1) {
      mathEl.style.display = 'inline-block';
      mathEl.textContent = `# ${fmtNum(nums[0], nums[0] % 1 ? 2 : 0)}`;
    } else {
      mathEl.style.display = 'none';
    }

    const x = Math.min(window.innerWidth - 210, Math.max(210, rect.left + rect.width / 2));
    let y = rect.top - 92;
    if (y < 82) y = rect.bottom + 14;

    island.style.left = `${x}px`;
    island.style.top = `${y}px`;
    island.classList.add('visible');
  }

  function setupInstinctSelection() {
    const island = document.getElementById('selection-island');

    function checkSelection() {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        island.classList.remove('visible');
        return;
      }
      const text = sel.toString().trim();
      if (text.length < 2) {
        island.classList.remove('visible');
        return;
      }
      const anchorEl = sel.anchorNode?.parentElement;
      if (anchorEl && (anchorEl.closest('#selection-island') || anchorEl.closest('input, textarea'))) {
        return;
      }
      showSelectionIslandForRange(sel.getRangeAt(0), text);
    }

    document.addEventListener('mouseup', e => {
      if (e.target.closest('#selection-island') || e.target.closest('[data-demo-select]')) return;
      setTimeout(checkSelection, 20);
    });

    document.addEventListener('keyup', () => setTimeout(checkSelection, 20));

    // Demo one-click selection triggers
    document.querySelectorAll('[data-demo-select]').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-demo-select');
        const targetNode = document.getElementById(targetId) || document.getElementById('instinct-narrative');
        if (!targetNode) return;
        targetNode.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => {
          const range = document.createRange();
          range.selectNodeContents(targetNode);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          showSelectionIslandForRange(range, range.toString().trim());
        }, 260);
        return;
      });
    });

    // Selection Island Action Buttons
    island.addEventListener('click', e => {
      const btn = e.target.closest('[data-sel-act]');
      if (!btn || !currentSelectedText) return;
      const act = btn.getAttribute('data-sel-act');
      const snippet = currentSelectedText;

      if (act === 'ask-cag') {
        document.getElementById('sec-assistant').scrollIntoView({ behavior: 'smooth' });
        const q = `حلّل هذا النص المحدد: "${snippet.slice(0, 140)}"`;
        appendChatBubble('user', q);
        setTimeout(() => appendChatBubble('bot', generateSmartCagReply(snippet)), 220);
        showToast('تم إرسال النص المحدد لتحليل CAG', 'sparkles');
      } else if (act === 'filter') {
        const firstWord = snippet.split(/\s+/)[0].replace(/[^\u0600-\u06FFa-zA-Z0-9]/g, '');
        productSearchQuery = firstWord;
        document.getElementById('product-search').value = firstWord;
        activeCategoryFilter = null;
        renderInventory();
        document.getElementById('sec-inventory').scrollIntoView({ behavior: 'smooth' });
        showToast(`تمت الفلترة على: "${firstWord}"`, 'search');
      } else if (act === 'telegram') {
        const msg = `[${getStore().command}] استعلام سريع من لوحة التحكم:\n"${snippet.slice(0, 220)}"`;
        if (window.mausbot && typeof window.mausbot.send === 'function') {
          window.mausbot.send(`أرسل لبوت @Yozhi16_bot: ${msg}`);
        }
        copyTextSafe(msg);
        showToast('تم تجهيز ونسخ الرسالة لبوت @Yozhi16_bot', 'send');
      } else if (act === 'pin') {
        state.pinnedItems.unshift({
          id: 'pin-' + Date.now(),
          label: getStore().name,
          value: snippet.slice(0, 58) + (snippet.length > 58 ? '…' : ''),
          source: 'تحديد نصي'
        });
        state.pinnedItems = state.pinnedItems.slice(0, 6);
        persistState();
        renderPinnedDock();
        showToast('تم تثبيت العنصر في لوحة المقارنة السفلية', 'pin');
      } else if (act === 'copy') {
        copyTextSafe(`${snippet} — [${getStore().name}]`);
        showToast('تم نسخ النص المحدد مع مصدر المخزن', 'copy');
      }

      window.getSelection()?.removeAllRanges();
      island.classList.remove('visible');
    });
  }

  function copyTextSafe(txt) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).catch(() => fallbackCopy(txt));
        return;
      }
    } catch (_) {}
    fallbackCopy(txt);
  }

  function fallbackCopy(txt) {
    const ta = document.createElement('textarea');
    ta.value = txt;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_) {}
    ta.remove();
  }

  // =========================================================================
  // 8. Pinned Comparison Dock & Universal Modals
  // =========================================================================
  function renderPinnedDock() {
    const dock = document.getElementById('pinned-dock');
    const chips = document.getElementById('pinned-chips');
    if (!state.pinnedItems || state.pinnedItems.length === 0) {
      dock.classList.add('empty');
      chips.innerHTML = '';
      return;
    }
    dock.classList.remove('empty');
    chips.innerHTML = state.pinnedItems.map(p => `
      <span class="pin-chip">
        <strong style="color:var(--accent-primary)">${escapeHtml(p.label)}:</strong>
        <span>${escapeHtml(p.value)}</span>
        <button class="pin-remove" data-del-pin="${escapeHtml(p.id)}" style="display:inline-flex;align-items:center;">${window.uiIcon ? window.uiIcon('close', 12) : '×'}</button>
      </span>
    `).join('');
  }

  function openModal(html) {
    const modal = document.getElementById('universal-modal');
    document.getElementById('universal-modal-body').innerHTML = html;
    modal.classList.add('open');
  }

  function closeModal() {
    document.getElementById('universal-modal').classList.remove('open');
  }

  // =========================================================================
  // 9. Live Control Actions (1+3 Rotation, Add Store, Add Product, Pay, Cmd+K)
  // =========================================================================
  function triggerBackupRotation() {
    const s = getStore();
    const now = new Date();
    const stamp = now.toISOString().slice(0, 16).replace('T', ' ');
    const fileStamp = stamp.replace(/[: ]/g, '-');

    if (!s.backups.activeFile) {
      s.backups.activeFile = {
        name: `Latest_Backup_${s.id}.json`,
        sourceSql: 'Live Command Sync',
        updatedAt: stamp,
        sizeKb: 184,
        records: Math.max(120, s.products.length * 14)
      };
    } else {
      s.backups.activeFile.updatedAt = stamp;
      s.backups.activeFile.records += 4;
    }

    s.backups.archives = s.backups.archives || [];
    s.backups.archives.unshift({
      id: 'zip-' + Date.now(),
      name: `${s.id}_${fileStamp}.zip`,
      date: stamp,
      sizeMb: '4.9 MB',
      slot: 1
    });

    let purgedMsg = '';
    if (s.backups.archives.length > 3) {
      const removed = s.backups.archives.pop();
      s.backups.purgedCount = (s.backups.purgedCount || 0) + 1;
      purgedMsg = ` وحذف النسخة الرابعة الأقدم (${removed.name})`;
    }

    s.lastSync = stamp;
    s.cagStatus = 'active-hybrid';
    state.n8nConfig.workflows[2].executions += 1;

    // Notify backend n8n bridge if running on server.js
    try {
      fetch('/api/n8n/cag-refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store_id: s.id, store_name: s.name, synced_at: stamp })
      }).catch(() => {});
    } catch (_) {}

    persistState();
    renderN8nSection();
    renderNarrative();
    showToast(`تم تحديث Latest_Backup${purgedMsg} وإبطال الكاش القديم!`, 'bolt');
  }

  function openNewStoreModal() {
    const nextNum = Object.keys(state.stores).length + 1;
    openModal(`
      <h3 style="font-size:1.1rem; font-weight:700; margin-bottom:6px;">${window.uiIcon('plus', 18)} <span>إضافة Store أو مشروع جديد (N+1)</span></h3>
      <p class="section-desc" style="margin-bottom:14px;">يُنشئ مساحة معزولة تماماً في موجّه n8n وطبقة Gemini CAG بدون خلط البيانات.</p>
      <form id="form-new-store" style="display:flex; flex-direction:column; gap:10px;">
        <input class="form-input" name="id" value="store_${nextNum}" placeholder="معرّف المخزن (مثال: store_4)" required />
        <input class="form-input" name="name" placeholder="اسم المحل أو المشروع (مثال: فرع الإسماعيلية 2)" required />
        <label style="font-size:0.8rem; display:flex; align-items:center; gap:8px;">
          <input type="checkbox" name="seedDemo" checked />
          <span>تجهيز هيكل مبدئي جاهز للتجربة الفورية</span>
        </label>
        <div class="btn-row" style="justify-content:flex-end;">
          <button type="button" class="action-btn" data-close-modal>إلغاء</button>
          <button type="submit" class="action-btn solid">إنشاء وتفعيل الآن</button>
        </div>
      </form>
    `);

    document.getElementById('form-new-store').addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const rawId = String(fd.get('id') || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || `store_${nextNum}`;
      const name = String(fd.get('name') || '').trim() || `Store ${nextNum}`;
      const seed = fd.get('seedDemo') === 'on';

      state.stores[rawId] = {
        id: rawId,
        command: `/${rawId.replace('_', '')}`,
        name,
        enName: name,
        category: 'مساحة مشروع/محل مضافة ديناميكياً',
        owner: 'إدارة المنظومة',
        location: 'معزول عبر n8n Router',
        phone: '—',
        device: 'Sync Worker Ready',
        dbEngine: 'Hybrid CAG Context',
        period: 'بدءاً من اليوم',
        lastSync: seed ? 'نسخة تأسيسية جاهزة' : 'بانتظار المزامنة',
        cagStatus: seed ? 'active-hybrid' : 'standby',
        cagHits: 0,
        driveLinked: false,
        systemPrompt: `أنت مساعد ذكي مخصص حصرياً لـ ${name} (${rawId}). التزم بعزل السياق 100%.`,
        aliases: [`/${rawId}`, rawId, name],
        kpis: seed ? {
          totalSales: 124500, salesInvoices: 210, soldUnits: 640, estimatedCost: 71000, estimatedProfit: 53500,
          profitMarginPct: 42.9, salesReturns: 900, returnInvoices: 4, returnUnits: 5,
          totalPurchases: 98000, purchaseInvoices: 28, purchasedUnits: 1120, purchaseReturns: 0,
          damagedValue: 0, damagedOps: 0, damagedUnits: 0, recordedExpenses: 14500,
          safeInflows: 88000, safeOutflows: 74000, inventorySkus: 145, activeSkus: 132, zeroSkus: 13,
          inventoryGroups: 14, inventoryUnits: 980, inventoryCostValue: 64000, inventoryRetailValue: 149000,
          lastInvoiceNo: 210, lastInvoiceAmount: 850
        } : JSON.parse(JSON.stringify(state.stores.store_2.kpis)),
        backups: { activeFile: null, archives: [], purgedCount: 0 },
        monthly: seed ? [
          { month: '2026-09', label: 'سبتمبر 26', invoices: 58, sales: 34200, profit: 14800, purchases: 42000, note: 'افتتاح الفرع الجديد' },
          { month: '2026-10', label: 'أكتوبر 26', invoices: 72, sales: 41800, profit: 18100, purchases: 29000, note: 'نمو مستمر في العملاء' },
          { month: '2026-11', label: 'نوفمبر 26', invoices: 80, sales: 48500, profit: 20600, purchases: 27000, note: 'أعلى شهر مبيعات للفرع' }
        ] : [],
        categories: seed ? [
          { id: 'c1', name: 'إكسسوارات رئيسية', skus: 85, units: 620, costValue: 38000, retailValue: 92000, accent: '#539383' },
          { id: 'c2', name: 'شواحن وكابلات', skus: 60, units: 360, costValue: 26000, retailValue: 57000, accent: '#d96146' }
        ] : [],
        products: seed ? [
          { id: 'np-1', name: 'باقة حماية متكاملة 5G', group: 'إكسسوارات رئيسية', sold: 92, stock: 140, cost: 45, price: 130, badge: 'جديد' }
        ] : [],
        accounts: [],
        expenses: seed ? [{ id: 'ne-1', title: 'تجهيز وتشغيل أولي', category: 'تشغيل', amount: 14500, date: '2026-09' }] : [],
        safePayouts: []
      };

      state.activeStoreId = rawId;
      hoveredMonthIdx = 0;
      persistState();
      closeModal();
      renderAll(true);
      showToast(`تم إنشاء وتفعيل ${name} [${rawId}] بنجاح`, 'check');
    });
  }

  function openAddProductModal() {
    openModal(`
      <h3 style="font-size:1.08rem; font-weight:700; margin-bottom:10px;">${window.uiIcon('box', 18)} <span>إضافة صنف جديد إلى مخزون</span> ${escapeHtml(getStore().name)}</h3>
      <form id="form-add-prd" style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
        <input class="form-input" name="name" placeholder="اسم الصنف" style="grid-column:span 2" required />
        <input class="form-input" name="group" placeholder="المجموعة (مثال: اسكرينه، جراب)" required />
        <input class="form-input" type="number" name="stock" placeholder="الرصيد بالمخزن" required min="0" />
        <input class="form-input" type="number" name="cost" placeholder="سعر التكلفة (ج)" required min="1" />
        <input class="form-input" type="number" name="price" placeholder="سعر البيع (ج)" required min="1" />
        <div class="btn-row" style="grid-column:span 2; justify-content:flex-end;">
          <button type="button" class="action-btn" data-close-modal>إلغاء</button>
          <button type="submit" class="action-btn solid">حفظ الصنف وتحديث القيمة</button>
        </div>
      </form>
    `);

    document.getElementById('form-add-prd').addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const s = getStore();
      const stock = Number(fd.get('stock')) || 0;
      const cost = Number(fd.get('cost')) || 0;
      const price = Number(fd.get('price')) || 0;
      const prd = {
        id: 'prd-' + Date.now(),
        name: String(fd.get('name')).trim(),
        group: String(fd.get('group')).trim(),
        sold: 0,
        stock,
        cost,
        price,
        badge: 'مضاف حديثاً'
      };
      s.products.unshift(prd);
      s.kpis.inventorySkus += 1;
      if (stock > 0) s.kpis.activeSkus += 1;
      s.kpis.inventoryUnits += stock;
      s.kpis.inventoryCostValue += stock * cost;
      s.kpis.inventoryRetailValue += stock * price;

      persistState();
      closeModal();
      renderAll(false);
      showToast(`تمت إضافة "${prd.name}" وتحديث قيمة المخزون`, 'box');
    });
  }

  function openPaymentModal(accId) {
    const s = getStore();
    const acc = (s.accounts || []).find(a => a.id === accId);
    if (!acc) return;
    openModal(`
      <h3 style="font-size:1.08rem; font-weight:700; margin-bottom:6px;">${window.uiIcon('card', 18)} <span>تسجيل عملية مالية —</span> ${escapeHtml(acc.name)}</h3>
      <p class="section-desc" style="margin-bottom:12px;">الرصيد الحالي المسجل بالدفتر: <strong class="mono">${fmtNum(acc.balance)} ج.م</strong> (${escapeHtml(acc.role)})</p>
      <form id="form-pay-acc" style="display:flex; flex-direction:column; gap:10px;">
        <input class="form-input" type="number" name="amount" placeholder="المبلغ بالجنيه المصري" required min="1" value="${Math.min(5000, Math.max(100, Math.abs(acc.balance)))}" />
        <input class="form-input" name="note" placeholder="بيان العملية (مثال: دفعة نقدية من الخزنة)" value="دفعة مسجلة من مركز التحكم" />
        <div class="btn-row" style="justify-content:flex-end;">
          <button type="button" class="action-btn" data-close-modal>إلغاء</button>
          <button type="submit" class="action-btn solid">اعتماد وخصم من الرصيد</button>
        </div>
      </form>
    `);

    document.getElementById('form-pay-acc').addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const amt = Number(fd.get('amount')) || 0;
      const note = String(fd.get('note') || '').trim();
      acc.balance -= amt;
      acc.paid = (acc.paid || 0) + amt;
      if (note) acc.note = `${note} (${fmtNum(amt)} ج)`;
      if (acc.type === 'customer') {
        s.kpis.safeInflows += amt;
      } else {
        s.kpis.safeOutflows += amt;
      }
      persistState();
      closeModal();
      renderAll(false);
      showToast(`تم تسجيل ${fmtNum(amt)} ج.م وتحديث حساب ${acc.name}`, 'check');
    });
  }

  function openAddExpenseModal() {
    openModal(`
      <h3 style="font-size:1.08rem; font-weight:700; margin-bottom:10px;">${window.uiIcon('receipt', 18)} <span>تسجيل قيد مصروف جديد</span></h3>
      <form id="form-add-exp" style="display:flex; flex-direction:column; gap:10px;">
        <input class="form-input" name="title" placeholder="بيان المصروف (مثال: فاتورة كهرباء وإنترنت)" required />
        <input class="form-input" name="category" placeholder="التصنيف" value="تشغيل شهري" required />
        <input class="form-input" type="number" name="amount" placeholder="القيمة بالجنيه" required min="1" />
        <div class="btn-row" style="justify-content:flex-end;">
          <button type="button" class="action-btn" data-close-modal>إلغاء</button>
          <button type="submit" class="action-btn solid">إضافة للخزنة والمصروفات</button>
        </div>
      </form>
    `);

    document.getElementById('form-add-exp').addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const s = getStore();
      const amt = Number(fd.get('amount')) || 0;
      s.expenses.unshift({
        id: 'exp-' + Date.now(),
        title: String(fd.get('title')).trim(),
        category: String(fd.get('category')).trim(),
        amount: amt,
        date: new Date().toISOString().slice(0, 10)
      });
      s.kpis.recordedExpenses += amt;
      s.kpis.safeOutflows += amt;
      persistState();
      closeModal();
      renderAll(false);
      showToast(`تم قيد مصروف بقيمة ${fmtNum(amt)} ج.م`, 'receipt');
    });
  }

  function openCommandPalette() {
    openModal(`
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <h3 style="font-size:1.05rem; font-weight:700;">${window.uiIcon('bolt', 17)} <span>لوحة الأوامر السريعة (Command Palette)</span></h3>
        <span class="kbd-badge">ESC</span>
      </div>
      <div style="display:flex; flex-direction:column; gap:7px;">
        <button class="action-btn" data-cmd="sync">${window.uiIcon('refresh', 15)} <span>تشغيل مزامنة وتدوير النسخ الاحتياطية (1+3) الآن</span></button>
        <button class="action-btn" data-cmd="theme">${window.uiIcon('moon', 15)} <span>تبديل المظهر (Instinct Warm ↔ Apple Dark)</span></button>
        <button class="action-btn" data-cmd="new-store">${window.uiIcon('plus', 15)} <span>إنشاء Store جديد معزول (N+1)</span></button>
        <button class="action-btn" data-cmd="add-prd">${window.uiIcon('box', 15)} <span>إضافة صنف جديد إلى المخزون</span></button>
        <button class="action-btn" data-cmd="export">${window.uiIcon('download', 15)} <span>تصدير النسخة النشطة كاملة بصيغة JSON</span></button>
        <button class="action-btn" data-cmd="reset-demo">${window.uiIcon('refresh', 15)} <span>استعادة البيانات الأصلية المستخرجة من megastore.sql</span></button>
      </div>
    `);
  }

  // =========================================================================
  // 10. Event Listeners, Scroll Choreography & Master Render
  // =========================================================================
  function bindEvents() {
    // Theme toggle
    document.getElementById('btn-theme-toggle').addEventListener('click', () => {
      const next = state.theme === 'instinct' ? 'apple-dark' : 'instinct';
      applyTheme(next);
      persistState();
      showToast(next === 'apple-dark' ? 'تم تفعيل مظهر Apple Dark التيتانيوم' : 'تم تفعيل مظهر Instinct الدافئ', 'palette');
    });

    // Command palette
    document.getElementById('btn-cmd-palette').addEventListener('click', openCommandPalette);
    document.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCommandPalette();
      } else if (e.key === 'Escape') {
        closeModal();
      }
    });

    // Modal backdrop & commands
    document.getElementById('universal-modal').addEventListener('click', e => {
      if (e.target.id === 'universal-modal' || e.target.closest('[data-close-modal]')) {
        closeModal();
        return;
      }
      const cmdBtn = e.target.closest('[data-cmd]');
      if (cmdBtn) {
        const cmd = cmdBtn.getAttribute('data-cmd');
        closeModal();
        if (cmd === 'sync') triggerBackupRotation();
        else if (cmd === 'theme') document.getElementById('btn-theme-toggle').click();
        else if (cmd === 'new-store') openNewStoreModal();
        else if (cmd === 'add-prd') openAddProductModal();
        else if (cmd === 'export') document.getElementById('btn-export-json').click();
        else if (cmd === 'reset-demo') {
          state = JSON.parse(JSON.stringify(window.MEGASTORE_INITIAL_STATE));
          persistState();
          applyTheme(state.theme);
          renderAll(true);
          showToast('تمت استعادة البيانات الأصلية من megastore.sql', 'refresh');
        }
      }
    });

    // Top Navigation Pills
    document.querySelectorAll('[data-goto]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-goto]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const sec = document.getElementById(btn.getAttribute('data-goto'));
        if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    // Delegated clicks across dynamic UI
    document.addEventListener('click', e => {
      const switchBtn = e.target.closest('[data-switch-store]');
      if (switchBtn) {
        state.activeStoreId = switchBtn.getAttribute('data-switch-store');
        activeCategoryFilter = null;
        hoveredMonthIdx = 0;
        persistState();
        renderAll(true);
        showToast(`تم عزل السياق على: ${getStore().name}`, 'shield');
        return;
      }

      if (e.target.closest('#btn-new-store')) {
        openNewStoreModal();
        return;
      }

      const wfBtn = e.target.closest('[data-toggle-wf]');
      if (wfBtn) {
        const idx = Number(wfBtn.getAttribute('data-toggle-wf'));
        const wf = state.n8nConfig.workflows[idx];
        if (wf) {
          wf.active = !wf.active;
          persistState();
          renderN8nSection();
          showToast(`${wf.active ? 'تم تفعيل' : 'تم إيقاف'} مسار ${wf.code}`, 'settings');
        }
        return;
      }

      const catItem = e.target.closest('[data-cat-filter]');
      if (catItem) {
        const cName = catItem.getAttribute('data-cat-filter');
        activeCategoryFilter = activeCategoryFilter === cName ? null : cName;
        renderInventory();
        return;
      }

      const payBtn = e.target.closest('[data-pay-acc]');
      if (payBtn) {
        openPaymentModal(payBtn.getAttribute('data-pay-acc'));
        return;
      }

      const delPin = e.target.closest('[data-del-pin]');
      if (delPin) {
        const pid = delPin.getAttribute('data-del-pin');
        state.pinnedItems = state.pinnedItems.filter(p => p.id !== pid);
        persistState();
        renderPinnedDock();
      }
    });

    // Chart hover scrubbing
    document.getElementById('finance-svg-stage').addEventListener('mouseover', e => {
      const col = e.target.closest('[data-m-idx]');
      if (!col) return;
      hoveredMonthIdx = Number(col.getAttribute('data-m-idx'));
      renderFinanceChart();
    });

    // Chart mode tabs
    document.getElementById('chart-mode-tabs').addEventListener('click', e => {
      const btn = e.target.closest('[data-chart-mode]');
      if (!btn) return;
      chartMode = btn.getAttribute('data-chart-mode');
      document.querySelectorAll('[data-chart-mode]').forEach(b => b.classList.toggle('active', b === btn));
      renderFinanceChart();
    });

    // Ledger filter tabs
    document.getElementById('ledger-filter-tabs').addEventListener('click', e => {
      const btn = e.target.closest('[data-ledger-tab]');
      if (!btn) return;
      ledgerTab = btn.getAttribute('data-ledger-tab');
      document.querySelectorAll('[data-ledger-tab]').forEach(b => b.classList.toggle('active', b === btn));
      renderLedger();
    });

    // Product inline editing
    document.getElementById('products-tbody').addEventListener('change', e => {
      const inp = e.target.closest('[data-edit-prd]');
      if (!inp) return;
      const s = getStore();
      const prd = (s.products || []).find(p => p.id === inp.getAttribute('data-edit-prd'));
      if (!prd) return;
      const field = inp.getAttribute('data-field');
      const val = Math.max(0, Number(inp.value) || 0);
      const oldRetail = prd.stock * prd.price;
      const oldCost = prd.stock * prd.cost;
      const oldUnits = prd.stock;

      prd[field] = val;

      s.kpis.inventoryUnits += (prd.stock - oldUnits);
      s.kpis.inventoryCostValue += (prd.stock * prd.cost - oldCost);
      s.kpis.inventoryRetailValue += (prd.stock * prd.price - oldRetail);

      persistState();
      renderKpis();
      renderNarrative();
      renderInventory();
      showToast(`تم تحديث ${prd.name} وحساب هامش الربح الجديد`, 'edit');
    });

    document.getElementById('product-search').addEventListener('input', e => {
      productSearchQuery = e.target.value;
      renderProductsTable();
    });

    document.getElementById('btn-clear-cat-filter').addEventListener('click', () => {
      activeCategoryFilter = null;
      renderInventory();
    });

    document.getElementById('margin-sim-slider').addEventListener('input', updateMarginSimulator);

    // Action buttons
    document.getElementById('btn-trigger-rotation').addEventListener('click', triggerBackupRotation);
    document.getElementById('btn-sync-now-top').addEventListener('click', triggerBackupRotation);
    document.getElementById('btn-add-product').addEventListener('click', openAddProductModal);
    document.getElementById('btn-add-expense').addEventListener('click', openAddExpenseModal);

    document.getElementById('btn-save-prompt').addEventListener('click', () => {
      const s = getStore();
      s.systemPrompt = document.getElementById('store-prompt-input').value.trim();
      s.cagHits = 0;
      persistState();
      renderN8nSection();
      showToast('تم حفظ توجيه النظام وإبطال كاش CAG لإعادة بنائه تلقائياً', 'save');
    });

    document.getElementById('btn-copy-oauth').addEventListener('click', () => {
      copyTextSafe(state.n8nConfig.oauthRedirectUri);
      showToast('تم نسخ رابط Google Drive OAuth Callback', 'key');
    });

    document.getElementById('btn-open-n8n').addEventListener('click', () => openExternalUrl(state.n8nConfig.baseUrl));
    document.getElementById('btn-open-telegram').addEventListener('click', () => openExternalUrl(state.n8nConfig.telegramUrl));

    document.getElementById('btn-ping-n8n').addEventListener('click', async () => {
      showToast('جارٍ فحص استجابة سيرفر Azure n8n...', 'radar');
      try {
        const r = await fetch('/api/n8n/health', { method: 'POST' });
        if (r.ok) {
          const data = await r.json();
          document.getElementById('header-server-status').textContent = `Azure n8n متصل (${data.latencyMs || 120}ms) · HTTP ${data.status || 200}`;
          showToast(`سيرفر Azure n8n يعمل بكفاءة (${data.latencyMs || 120}ms)`, 'statusDot');
          return;
        }
      } catch (_) {}
      showToast('واجهة العرض متصلة بسياق n8n.cloud-gateway.internal.sslip.io المعتمد', 'statusDot');
    });

    document.getElementById('btn-export-json').addEventListener('click', () => {
      const s = getStore();
      const blob = new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Latest_Backup_${s.id}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`تم تصدير Latest_Backup_${s.id}.json بنجاح`, 'download');
    });

    document.getElementById('btn-clear-pins').addEventListener('click', () => {
      state.pinnedItems = [];
      persistState();
      renderPinnedDock();
    });

    // Chat form & quick prompts
    document.getElementById('cag-chat-form').addEventListener('submit', e => {
      e.preventDefault();
      const inp = document.getElementById('cag-chat-input');
      const val = inp.value.trim();
      if (!val) return;
      inp.value = '';
      appendChatBubble('user', val);
      setTimeout(() => appendChatBubble('bot', generateSmartCagReply(val)), 200);
    });

    document.getElementById('quick-cag-prompts').addEventListener('click', e => {
      const btn = e.target.closest('[data-cag-q]');
      if (!btn) return;
      const q = btn.getAttribute('data-cag-q');
      appendChatBubble('user', q);
      setTimeout(() => appendChatBubble('bot', generateSmartCagReply(q)), 200);
    });

    // Apple Scroll Progress, Island Compacting & Specular Card Spotlight
    window.addEventListener('scroll', () => {
      const sc = window.scrollY;
      const maxSc = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      document.getElementById('scroll-progress').style.width = `${(sc / maxSc) * 100}%`;
      document.getElementById('top-island').classList.toggle('is-scrolled', sc > 30);
    }, { passive: true });

    document.addEventListener('pointermove', e => {
      const card = e.target.closest('.bento-card');
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    }, { passive: true });
  }

  function setupScrollReveals() {
    if (!('IntersectionObserver' in window)) {
      document.querySelectorAll('.apple-reveal').forEach(el => el.classList.add('revealed'));
      return;
    }
    const io = new IntersectionObserver(entries => {
      entries.forEach(ent => {
        if (ent.isIntersecting) {
          ent.target.classList.add('revealed');
          io.unobserve(ent.target);
        }
      });
    }, { threshold: 0.08 });

    document.querySelectorAll('.apple-reveal').forEach(el => io.observe(el));
  }

  function renderAll(withCounterAnim = false) {
    renderStoreSwitcher();
    renderNarrative();
    renderKpis();
    renderN8nSection();
    renderFinanceChart();
    renderSafeAndExpenses();
    renderInventory();
    renderLedger();
    renderPinnedDock();
    if (withCounterAnim) animateNumbers();
  }

  // Boot
  hydrateStaticIcons();
  loadSavedState();
  applyTheme(state.theme || 'instinct');
  initChatWelcome();
  renderAll(true);
  bindEvents();
  setupInstinctHover();
  setupInstinctSelection();
  setupScrollReveals();
})();
