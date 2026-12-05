// MegaStore Command OS — Live Hybrid AI & Action Copilot Engine
// Zero emojis — crisp typography, safe Markdown, live Gemini 3.5 proxy + deep local analytical engine
(function () {
  'use strict';

  const CONFIG_KEY = 'megastore_ai_config_v1';
  const HISTORY_KEY_PREFIX = 'megastore_ai_history_v1_';

  const DEFAULT_CONFIG = {
    tone: 'egyptian', // 'egyptian' | 'cfo' | 'concise'
    model: 'gemini-3.5-flash-lite', // 'gemini-3.5-flash-lite' | 'gemini-3.5-flash'
    deepMode: false,
    autoSpeak: false,
    streaming: true,
    byokMode: 'auto', // 'auto' | 'gemini-client' | 'webhook' | 'local-only'
    clientGeminiKey: '',
    clientWebhookUrl: ''
  };

  function loadConfig() {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      if (raw) return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
    } catch (_) {}
    return { ...DEFAULT_CONFIG };
  }

  function saveConfig(cfg) {
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify({ ...DEFAULT_CONFIG, ...cfg }));
    } catch (_) {}
  }

  function loadHistory(storeId) {
    try {
      const raw = localStorage.getItem(HISTORY_KEY_PREFIX + storeId);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr.slice(-40);
      }
    } catch (_) {}
    return [];
  }

  function saveHistory(storeId, messages) {
    try {
      localStorage.setItem(HISTORY_KEY_PREFIX + storeId, JSON.stringify(messages.slice(-40)));
    } catch (_) {}
  }

  function clearHistory(storeId) {
    try {
      localStorage.removeItem(HISTORY_KEY_PREFIX + storeId);
    } catch (_) {}
  }

  // Arabic normalization & fuzzy helpers
  function normAr(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670]/g, '') // tashkeel
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/[٠-٩]/g, d => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
      .replace(/\s+/g, ' ')
      .trim();
  }

  function fmtNum(n, dec = 0) {
    return Number(n || 0).toLocaleString('en-US', {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec
    });
  }

  function escHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Strip unicode emoji ranges to preserve the crisp 0-emoji architectural aesthetic
  function stripEmoji(str) {
    return String(str || '').replace(
      /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F900}-\u{1F9FF}]/gu,
      ''
    );
  }

  function extractNumbers(text) {
    const clean = normAr(text);
    const matches = clean.match(/-?\d[\d,]*(?:\.\d+)?/g) || [];
    return matches
      .map(m => Number(m.replace(/,/g, '')))
      .filter(n => Number.isFinite(n));
  }

  // Safe rich Markdown renderer (headings, tables, lists, bold, italic, code, quotes)
  function renderRichMarkdown(rawText) {
    const cleaned = stripEmoji(rawText || '').replace(/\r\n/g, '\n').trim();
    if (!cleaned) return '';

    const lines = cleaned.split('\n');
    const out = [];
    let i = 0;

    function inlineFmt(line) {
      let s = escHtml(line);
      s = s.replace(/`([^`]+)`/g, '<code class="ai-inline-code">$1</code>');
      s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
      return s;
    }

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Horizontal rule
      if (/^[-*_]{3,}$/.test(trimmed)) {
        out.push('<hr class="ai-md-hr" />');
        i++;
        continue;
      }

      // Markdown table
      if (trimmed.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
        const parseRow = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
        const headers = parseRow(trimmed);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().includes('|')) {
          const r = lines[i].trim();
          if (/^[\s:|-]+$/.test(r)) { i++; continue; }
          rows.push(parseRow(r));
          i++;
        }
        out.push(
          '<div class="ai-table-wrap"><table class="ai-md-table"><thead><tr>' +
          headers.map(h => `<th>${inlineFmt(h)}</th>`).join('') +
          '</tr></thead><tbody>' +
          rows.map(r => '<tr>' + headers.map((_, ci) => `<td>${inlineFmt(r[ci] ?? '')}</td>`).join('') + '</tr>').join('') +
          '</tbody></table></div>'
        );
        continue;
      }

      // Headings
      const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        const lvl = Math.min(4, Math.max(2, hMatch[1].length));
        out.push(`<h${lvl + 1} class="ai-md-h">${inlineFmt(hMatch[2])}</h${lvl + 1}>`);
        i++;
        continue;
      }

      // Blockquote
      if (trimmed.startsWith('>')) {
        const qLines = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          qLines.push(inlineFmt(lines[i].trim().replace(/^>\s?/, '')));
          i++;
        }
        out.push(`<blockquote class="ai-md-quote">${qLines.join('<br/>')}</blockquote>`);
        continue;
      }

      // Unordered list
      if (/^([-*•])\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^([-*•])\s+/.test(lines[i].trim())) {
          items.push(`<li>${inlineFmt(lines[i].trim().replace(/^([-*•])\s+/, ''))}</li>`);
          i++;
        }
        out.push(`<ul class="ai-md-list">${items.join('')}</ul>`);
        continue;
      }

      // Ordered list
      if (/^\d+[.)]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
          items.push(`<li>${inlineFmt(lines[i].trim().replace(/^\d+[.)]\s+/, ''))}</li>`);
          i++;
        }
        out.push(`<ol class="ai-md-list ordered">${items.join('')}</ol>`);
        continue;
      }

      // Regular paragraph
      const pLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,4})\s+/.test(lines[i].trim()) &&
        !/^([-*•])\s+/.test(lines[i].trim()) &&
        !/^\d+[.)]\s+/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith('>') &&
        !(lines[i].trim().includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1]))
      ) {
        pLines.push(inlineFmt(lines[i].trim()));
        i++;
      }
      out.push(`<p class="ai-md-p">${pLines.join('<br/>')}</p>`);
    }

    return out.join('');
  }

  // Parse ```actions and ```followups blocks from LLM response
  function parseStructuredResponse(rawText) {
    let text = String(rawText || '');
    const actions = [];
    let followUps = [];

    text = text.replace(/```actions\s*([\s\S]*?)```/gi, (_, jsonBody) => {
      try {
        const parsed = JSON.parse(jsonBody.trim());
        const list = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === 'object' ? [parsed] : []);
        for (const a of list) {
          if (a && typeof a === 'object') {
            const t = a.type || a.action;
            if (typeof t === 'string') actions.push({ ...a, type: t });
          }
        }
      } catch (_) {}
      return '';
    });

    text = text.replace(/```followups\s*([\s\S]*?)```/gi, (_, jsonBody) => {
      try {
        const parsed = JSON.parse(jsonBody.trim());
        if (Array.isArray(parsed)) {
          followUps = parsed.map(x => stripEmoji(String(x || '')).trim()).filter(Boolean).slice(0, 4);
        }
      } catch (_) {}
      return '';
    });

    return {
      cleanText: stripEmoji(text).replace(/\n{3,}/g, '\n\n').trim(),
      actions,
      followUps
    };
  }

  // Proactive diagnostic insights computed live from active store
  function computeSmartAlerts(store) {
    const k = store.kpis || {};
    if (!k.totalSales && !(store.products || []).length) {
      return [
        {
          severity: 'medium',
          icon: 'refresh',
          title: 'المخزن بانتظار أول مزامنة',
          metric: 'Standby',
          prompt: `اعمل مزامنة وتدوير للنسخ لمخزن ${store.name} واشرح لي حالة المساحة المعزولة`
        },
        {
          severity: 'positive',
          icon: 'shield',
          title: 'عزل سياق 100% مفعّل',
          metric: store.id,
          prompt: '/stores'
        }
      ];
    }

    const alerts = [];
    const suppliers = (store.accounts || []).filter(a => a.type === 'supplier' && a.balance > 0);
    const totalSupDebt = suppliers.reduce((s, a) => s + a.balance, 0);
    const topSup = suppliers.sort((a, b) => b.balance - a.balance)[0];

    if (topSup && totalSupDebt > 0) {
      const share = Math.round((topSup.balance / totalSupDebt) * 100);
      if (share >= 45) {
        alerts.push({
          severity: 'high',
          icon: 'alert',
          title: `تركّز ${share}% من مديونية الموردين عند ${topSup.name}`,
          metric: `${fmtNum(topSup.balance)} ج.م`,
          prompt: `اعمل خطة سداد عملية على 6 شهور لمديونية ${topSup.name} (${fmtNum(topSup.balance)} ج.م) بدون ما نضغط السيولة`
        });
      }
    }

    const safeNet = (k.safeInflows || 0) - (k.safeOutflows || 0);
    if (safeNet < 0) {
      alerts.push({
        severity: 'high',
        icon: 'wallet',
        title: 'منصرف الخزنة أعلى من الوارد المسجل',
        metric: `${fmtNum(safeNet)} ج.م`,
        prompt: 'حلّل سبب فرق الخزنة بين الوارد والمنصرف وقولي فين راحت أكبر المبالغ النقدية؟'
      });
    }

    if (k.zeroSkus > 0) {
      const zeroPct = k.inventorySkus ? Math.round((k.zeroSkus / k.inventorySkus) * 100) : 0;
      alerts.push({
        severity: 'medium',
        icon: 'box',
        title: `${k.zeroSkus} صنف برصيد صفري (${zeroPct}%)`,
        metric: 'إعادة طلب',
        prompt: 'إيه أكتر الأصناف السريعة اللي قربت تخلص وتنصحني أطلب منها كام قطعة؟'
      });
    }

    const lowStock = (store.products || []).filter(p => p.stock <= 50 && p.sold >= 50);
    if (lowStock.length > 0) {
      alerts.push({
        severity: 'medium',
        icon: 'flame',
        title: `${lowStock.length} أصناف رابحة رصيدها أقل من 50 قطعة`,
        metric: lowStock[0].name.split(' ').slice(0, 2).join(' '),
        prompt: `قارن بين الأصناف ذات الرصيد المنخفض (${lowStock.map(p => p.name).join('، ')}) وحدد أولوية الشراء والتكلفة`
      });
    }

    const unrealized = Math.max(0, (k.inventoryRetailValue || 0) - (k.inventoryCostValue || 0));
    if (unrealized > 0) {
      alerts.push({
        severity: 'positive',
        icon: 'trend',
        title: 'ربح كامن ضخم داخل المخزون الحالي',
        metric: `+${fmtNum(unrealized)} ج.م`,
        prompt: 'ازاي أسيّل 30% من المخزون الحالي عشان أسدد الموردين وأزوّد الكاش؟'
      });
    }

    return alerts.slice(0, 4);
  }

  // Build full live system instruction for Gemini / OpenAI / n8n Webhook
  function buildSystemInstruction(state, store, opts = {}) {
    const tone = opts.tone || 'egyptian';
    const toneRule =
      tone === 'egyptian'
        ? 'تحدث بلهجة مصرية شبابية ذكية ومحترفة ومباشرة كأنك شريك إداري ومحلل بيانات عبقري قاعد جنب صاحب المحل. كن ودوداً لكن دقيقاً جداً في الأرقام، وابدأ دائماً بالخلاصة المباشرة.'
        : tone === 'cfo'
        ? 'تحدث بأسلوب مدير مالي تنفيذي (CFO) بعربية فصحى سلسة ومنظمة، مع نسب مالية ومؤشرات مخاطر وتوصيات عملية قابلة للقياس.'
        : 'أجب بأقصى اختصار تنفيذي واضح: خلاصة في سطر، ثم 3-5 نقاط رقمية دقيقة بدون حشو.';

    const allStoresSummary = Object.values(state.stores || {}).map(s => ({
      id: s.id,
      name: s.name,
      command: s.command,
      active: s.id === state.activeStoreId,
      cagStatus: s.cagStatus,
      totalSales: s.kpis?.totalSales || 0
    }));

    const snapshot = {
      storeId: store.id,
      storeName: store.name,
      category: store.category,
      owner: store.owner,
      location: store.location,
      period: store.period,
      lastSync: store.lastSync,
      cagStatus: store.cagStatus,
      cagHits: store.cagHits,
      kpis: store.kpis,
      monthly: store.monthly,
      categories: store.categories,
      products: store.products,
      accounts: store.accounts,
      expenses: store.expenses,
      safePayouts: store.safePayouts,
      backups: store.backups,
      pinnedItems: state.pinnedItems || [],
      workflows: (state.n8nConfig?.workflows || []).map(w => ({
        code: w.code, name: w.name, active: w.active, needsOAuth: !!w.needsOAuth, executions: w.executions
      })),
      otherStoresMetaOnly: allStoresSummary
    };

    const selectedCtx = opts.selectedContext
      ? `\nالنص الذي حدده المستخدم حالياً من الصفحة:\n"""${opts.selectedContext.slice(0, 1200)}"""\n`
      : '';

    return [
      `أنت المساعد الذكي التفاعلي (CAG Copilot) المدمج داخل نظام "${store.name} · Command OS" والمرتبط بمعمارية n8n Multi-Store.`,
      store.systemPrompt ? `توجيه صاحب المخزن: ${store.systemPrompt}` : '',
      toneRule,
      '',
      'قواعد صارمة:',
      '1. ممنوع استخدام أي إيموجي (Emoji) نهائياً — اعتمد على التنسيق النظيف (عناوين ###، جداول Markdown، **أرقام بارزة**، قوائم مرتبة).',
      '2. اعتمد فقط على الأرقام الحية للمخزن النشط أدناه ولا تخترع أرقاماً غير موجودة؛ إذا حسبت نسبة أو توقعاً وضّح أنه محسوب من البيانات.',
      '3. احترم عزل المخازن تماماً: لا تخلط بيانات أي Store آخر في تحليلات هذا المخزن.',
      '4. إذا طلب المستخدم تنفيذ إجراء فعلي على لوحة التحكم (تسجيل مصروف، سداد لمورد، تحصيل من عميل، تعديل سعر/رصيد صنف، إضافة صنف، زيادة/خصم أسعار، فلترة جدول، تبديل مخزن، تبديل المظهر، تشغيل مزامنة 1+3، تثبيت رقم للمقارنة، التنقل لقسم، تصدير JSON)، نفّذه بإرجاع كتلة ```actions تحتوي مصفوفة JSON صالحة في نهاية الرد (ولا تضع فيها إجراءات إلا إذا طلبها المستخدم أو أشار بوضوح لتنفيذها):',
      '   - {"type":"add_expense","title":"...","amount":1500,"category":"تشغيل شهري"}',
      '   - {"type":"record_payment","accountName":"ايمن القاضي","amount":5000,"direction":"pay"}  (direction: "pay" لسداد/تحصيل يخفض الرصيد، "charge" لإضافة مديونية)',
      '   - {"type":"update_product","productName":"اسكرينه فاميه","price":95,"stock":400,"cost":18} (مرر فقط الحقول المطلوب تغييرها)',
      '   - {"type":"add_product","name":"...","group":"جراب","price":150,"cost":60,"stock":40}',
      '   - {"type":"bulk_price_change","pct":10}  (لتعديل أسعار جميع الأصناف بنسبة مئوية)',
      '   - {"type":"simulate_margin","pct":12}  (لمحاكاة تعديل الهامش بدون تغيير الأسعار الفعلية)',
      '   - {"type":"filter_inventory","query":"شاحن","category":""}',
      '   - {"type":"filter_ledger","tab":"supplier"}  (all | supplier | customer | employee)',
      '   - {"type":"switch_store","storeId":"store_2"}',
      '   - {"type":"switch_theme","theme":"apple-dark"}  (instinct | apple-dark)',
      '   - {"type":"navigate","section":"sec-finance"}  (sec-instinct | sec-n8n | sec-finance | sec-inventory | sec-ledger | sec-assistant)',
      '   - {"type":"run_backup_rotation"}',
      '   - {"type":"reset_cache"}',
      '   - {"type":"pin_metric","label":"...","value":"..."}',
      '   - {"type":"export_json"}',
      '5. في نهاية كل رد، أضف دائماً كتلة ```followups تحتوي مصفوفة JSON من 3 أسئلة متابعة ذكية وقصيرة ومناسبة جداً للسياق لكي يضغط عليها المستخدم بنقرة واحدة:',
      '   ```followups',
      '   ["سؤال قصير 1","سؤال قصير 2","سؤال قصير 3"]',
      '   ```',
      selectedCtx,
      '=== اللقطة الحية لبيانات المخزن النشط (JSON) ===',
      JSON.stringify(snapshot)
    ].filter(Boolean).join('\n');
  }

  // Deep fuzzy finders for Local Engine
  function findProduct(store, normQ) {
    const prods = store.products || [];
    let best = null;
    let bestScore = 0;
    for (const p of prods) {
      const np = normAr(p.name);
      if (normQ.includes(np)) return p;
      const words = np.split(/\s+/).filter(w => w.length >= 2);
      let score = 0;
      for (const w of words) {
        if (normQ.includes(w)) score += w.length >= 4 ? 3 : 2;
      }
      if (normQ.includes('ايربودز') && np.includes('airpods')) score += 5;
      if (normQ.includes('سلكون') && np.includes('سلكون')) score += 4;
      if (normQ.includes('ايفون') && np.includes('ايفون')) score += 3;
      if (normQ.includes('25w') && np.includes('25w')) score += 5;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return bestScore >= 2 ? best : null;
  }

  function findAccount(store, normQ) {
    const accs = store.accounts || [];
    let best = null;
    let bestScore = 0;
    for (const a of accs) {
      const na = normAr(a.name);
      if (normQ.includes(na)) return a;
      const words = na.replace(/[()]/g, '').split(/\s+/).filter(w => w.length >= 2);
      let score = 0;
      for (const w of words) {
        if (w === 'القاضي' && normQ.includes('القاضي 5g')) continue;
        if (normQ.includes(w)) score += w.length >= 4 ? 3 : 2;
      }
      if ((normQ.includes('o.b') || normQ.includes('او بي') || normQ.includes('اوبي')) && na.includes('او بي')) score += 5;
      if (normQ.includes('جيلاني') && na.includes('جيلاني')) score += 5;
      if (normQ.includes('ايمن') && na === 'ايمن القاضي') score += 5;
      if (normQ.includes('2222') && na.includes('2222')) score += 7;
      if (score > bestScore) {
        bestScore = score;
        best = a;
      }
    }
    return bestScore >= 3 ? best : null;
  }

  function findMonths(store, normQ) {
    const map = [
      { keys: ['اكتوبر', '10', 'oct'], code: '2025-10' },
      { keys: ['نوفمبر', '11', 'nov'], code: '2025-11' },
      { keys: ['ديسمبر', '12', 'dec'], code: '2025-12' },
      { keys: ['يناير', 'jan'], code: '2026-01' },
      { keys: ['فبراير', 'feb'], code: '2026-02' },
      { keys: ['مارس', 'mar'], code: '2026-03' },
      { keys: ['ابريل', 'apr'], code: '2026-04' },
      { keys: ['مايو', 'may'], code: '2026-05' },
      { keys: ['يونيو', 'jun'], code: '2026-06' },
      { keys: ['يوليو', 'jul'], code: '2026-07' },
      { keys: ['اغسطس', 'aug'], code: '2026-08' },
      { keys: ['سبتمبر', 'sep'], code: '2026-09' }
    ];
    const found = [];
    for (const m of map) {
      if (m.keys.some(k => {
        if (/^\d+$/.test(k)) return new RegExp(`شهر\\s*${k}\\b`).test(normQ);
        return normQ.includes(k);
      })) {
        const obj = (store.monthly || []).find(x => x.month === m.code);
        if (obj && !found.includes(obj)) found.push(obj);
      }
    }
    return found;
  }

  // Deep Local Smart Analytical + Command Engine (works offline & on GitHub Pages with 0 secrets)
  function runLocalSmartEngine(rawQuery, state, store, history = [], opts = {}) {
    const query = String(rawQuery || '').trim();
    const q = normAr(query);
    const k = store.kpis || {};
    const nums = extractNumbers(query);
    const isEgyptian = (opts.tone || 'egyptian') === 'egyptian';

    // 1. Slash commands
    if (q === '/help' || q === 'مساعده' || q === 'الاوامر') {
      return {
        cleanText: [
          '### الأوامر والقدرات التفاعلية المتاحة',
          'يمكنك الكتابة بالعربية العادية أو المصرية لتسأل أو تنفّذ أوامر مباشرة على بياناتك:',
          '',
          '| النوع | أمثلة جاهزة |',
          '| --- | --- |',
          '| **تحليل مالي** | `اديني تقرير تنفيذي شامل` · `قارن يناير ويوليو` · `توقع الشهر الجاي` |',
          '| **الموردون والديون** | `خطة سداد ايمن القاضي على 6 شهور` · `كام علينا للموردين؟` |',
          '| **المخزون والأصناف** | `ايه اكتر صنف بيكسب؟` · `أصناف محتاجة إعادة طلب` · `تفاصيل اسكرينه فاميه` |',
          '| **أوامر تنفيذية حية** | `سجل مصروف كهرباء 1500` · `سدد 5000 لايمن القاضي` · `ارفع سعر اسكرينه فاميه لـ 95` |',
          '| **التحكم بالواجهة** | `بدل للوضع الداكن` · `فلتر المخزون على شاحن` · `اعمل مزامنة وتدوير` |',
          '| **أوامر النظام** | `/stores` · `/status` · `/resetcache` · `/export` |'
        ].join('\n'),
        actions: [],
        followUps: [
          'اديني تقرير تنفيذي وتقييم صحة المحل',
          'قارن بين يناير ويوليو',
          'سجل مصروف كهرباء 1200 جنيه'
        ]
      };
    }

    if (q === '/stores' || (q.includes('خريطه') && q.includes('مخازن')) || q === 'المخازن') {
      const rows = Object.values(state.stores || {}).map(s =>
        `| **${s.name}** | \`${s.id}\` | ${s.id === state.activeStoreId ? '**نشط الآن**' : 'معزول'} | ${fmtNum(s.kpis?.totalSales || 0)} ج.م | ${s.lastSync} |`
      );
      return {
        cleanText: [
          '### خريطة المخازن المعزولة (Multi-Store Router)',
          '',
          '| المخزن | المعرّف | الحالة | المبيعات | آخر مزامنة |',
          '| --- | --- | --- | --- | --- |',
          ...rows,
          '',
          'كل مخزن له ذاكرة محادثة وكاش `CAG` مستقل تماماً.'
        ].join('\n'),
        actions: [],
        followUps: ['بدّل إلى Second Store', 'اعمل مزامنة وتدوير (1+3)', '/status']
      };
    }

    if (q === '/status' || (q.includes('حاله') && (q.includes('كاش') || q.includes('النظام') || q.includes('سيرفر')))) {
      const activeWf = (state.n8nConfig?.workflows || []).filter(w => w.active).length;
      return {
        cleanText: [
          `### حالة النظام — ${store.name} (\`${store.id}\`)`,
          `- **النموذج المعتمد:** \`${state.n8nConfig?.cagModel || 'gemini-3.5-flash-lite'}\``,
          `- **وضع الكاش:** ${state.n8nConfig?.cagMode || 'Hybrid CAG'}`,
          `- **حالة السياق:** ${store.cagStatus === 'active-hybrid' ? 'نشط ومعزول' : 'Standby — بانتظار أول مزامنة'}`,
          `- **استعلامات CAG المعزولة:** **${fmtNum(store.cagHits || 0)}** استعلام`,
          `- **السجلات النشطة:** **${store.backups?.activeFile ? fmtNum(store.backups.activeFile.records) : 0}** سجل`,
          `- **خزنة التدوير (1+3):** **${(store.backups?.archives || []).length} / 3** نسخ مضغوطة (محذوف أقدم: ${store.backups?.purgedCount || 0})`,
          `- **مسارات n8n المفعّلة:** **${activeWf} / ${(state.n8nConfig?.workflows || []).length}**`
        ].join('\n'),
        actions: [],
        followUps: ['اعمل مزامنة وتدوير الآن', 'امسح الكاش /resetcache', 'اديني تقرير تنفيذي شامل']
      };
    }

    if (q === '/resetcache' || (q.includes('امسح') && q.includes('كاش'))) {
      return {
        cleanText: `تم تصفير وإعادة تهيئة كاش **CAG** الخاص بمخزن **${store.name}** (\`${store.id}\`) دون المساس بباقي المخازن.`,
        actions: [{ type: 'reset_cache' }],
        followUps: ['/status', 'اديني ملخص الأرباح', 'اعمل مزامنة وتدوير']
      };
    }

    if (q === '/export' || ((q.includes('صدر') || q.includes('تصدير') || q.includes('حمل')) && q.includes('json'))) {
      return {
        cleanText: `جهّزت تحميل النسخة النشطة الكاملة \`Latest_Backup_${store.id}.json\` فوراً.`,
        actions: [{ type: 'export_json' }],
        followUps: ['/status', 'اعمل مزامنة وتدوير']
      };
    }

    // 2. Interactive UI & State-Mutating Commands
    if ((q.includes('بدل') || q.includes('حول') || q.includes('شغل') || q.includes('فعل')) && (q.includes('داكن') || q.includes('ليل') || q.includes('اسود') || q.includes('dark'))) {
      return {
        cleanText: 'تم تفعيل مظهر **Apple Dark التيتانيوم** بنجاح. تقدر ترجع للوضع الدافئ في أي وقت.',
        actions: [{ type: 'switch_theme', theme: 'apple-dark' }],
        followUps: ['رجّع الوضع الفاتح', 'اديني ملخص صحة المحل']
      };
    }
    if ((q.includes('بدل') || q.includes('حول') || q.includes('شغل') || q.includes('رجع')) && (q.includes('فاتح') || q.includes('ابيض') || q.includes('دافئ') || q.includes('light') || q.includes('instinct'))) {
      return {
        cleanText: 'تم التبديل إلى مظهر **Instinct الدافئ** بنجاح.',
        actions: [{ type: 'switch_theme', theme: 'instinct' }],
        followUps: ['بدّل للوضع الداكن', 'اديني ملخص صحة المحل']
      };
    }

    // Switch store
    if (q.includes('بدل') || q.includes('افتح مخزن') || q.includes('روح ل') || /^\/store\d+/.test(q)) {
      const targetStore = Object.values(state.stores || {}).find(s =>
        s.id !== store.id && (
          q.includes(normAr(s.id)) ||
          q.includes(normAr(s.id.replace('_', ' '))) ||
          q.includes(normAr(s.name.split('(')[0].trim())) ||
          (s.aliases || []).some(a => q.includes(normAr(a)))
        )
      );
      if (targetStore) {
        return {
          cleanText: `تم تحويل وعزل السياق بالكامل إلى **${targetStore.name}** (\`${targetStore.id}\`). أي سؤال أو تعديل الآن يخص هذا المخزن فقط.`,
          actions: [{ type: 'switch_store', storeId: targetStore.id }],
          followUps: ['/status', '/stores', 'اعمل مزامنة وتدوير']
        };
      }
    }

    // Backup rotation command
    if ((q.includes('اعمل') || q.includes('شغل') || q.includes('نفذ')) && (q.includes('مزامنه') || q.includes('تدوير') || q.includes('نسخه') || q.includes('1+3'))) {
      return {
        cleanText: `تم تشغيل **سحب النسخة النشطة وتدوير خزنة (1+3)** لمخزن **${store.name}** مع تحديث السياق تلقائياً وإبطال الكاش القديم.`,
        actions: [{ type: 'run_backup_rotation' }],
        followUps: ['/status', 'صدّر نسخة JSON', 'اديني تقرير تنفيذي']
      };
    }

    // Add Expense command: "سجل مصروف كهرباء 1500"
    if ((q.includes('سجل') || q.includes('اضف') || q.includes('ضيف') || q.includes('قيد') || q.includes('خصم')) && (q.includes('مصروف') || q.includes('مصاريف') || q.includes('فاتوره كهرباء') || q.includes('نت') || q.includes('ايجار')) && nums.length > 0) {
      const amount = Math.abs(nums.find(n => n > 0) || 0);
      if (amount > 0) {
        let title = query
          .replace(/^(سجل|سجّل|اضف|أضف|ضيف|قيد|قيّد)\s*/i, '')
          .replace(/(مصروف|مصاريف|جنيه|ج\.م|جم|بمبلغ|بقيمه|بقيمة|قدره|قدرها|من الخزنه|من الخزنة)/gi, '')
          .replace(/-?\d[\d,]*(?:\.\d+)?/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (!title || title.length < 2) title = 'مصروف تشغيلي جديد';
        const afterExp = (k.recordedExpenses || 0) + amount;
        return {
          cleanText: [
            `تم تنفيذ قيد المصروف على خزنة **${store.name}** فوراً:`,
            `- **البند:** ${title}`,
            `- **المبلغ:** **${fmtNum(amount)} ج.م**`,
            `- **إجمالي المصروفات بعد القيد:** **${fmtNum(afterExp)} ج.م**`,
            '',
            'يمكنك الضغط على زر **تراجع** أسفل هذه الرسالة إذا أردت إلغاء القيد.'
          ].join('\n'),
          actions: [{ type: 'add_expense', title, amount, category: 'تشغيل شهري' }],
          followUps: ['كم إجمالي المصروفات الآن؟', 'حلّل وضع الخزنة', 'تقرير الأرباح الصافية']
        };
      }
    }

    // Record payment / collection: "سدد 5000 لايمن القاضي" or "حصل 200 من ميدو"
    if ((q.includes('سدد') || q.includes('ادفع') || q.includes('دفعه') || q.includes('دفع') || q.includes('حصل') || q.includes('استلم')) && nums.length > 0) {
      const acc = findAccount(store, q);
      const amount = Math.abs(nums.find(n => n > 0 && n !== 2222) || 0);
      if (acc && amount > 0) {
        const after = acc.balance - amount;
        const verb = acc.type === 'customer' ? 'تحصيل دفعة من' : 'سداد دفعة لحساب';
        return {
          cleanText: [
            `تم **${verb} ${acc.name}** بنجاح:`,
            `- **المبلغ المسجل:** **${fmtNum(amount)} ج.م**`,
            `- **الرصيد قبل العملية:** ${fmtNum(acc.balance)} ج.م`,
            `- **الرصيد المتبقي الآن:** **${fmtNum(after)} ج.م**`
          ].join('\n'),
          actions: [{ type: 'record_payment', accountName: acc.name, amount, direction: 'pay' }],
          followUps: ['كم إجمالي المديونية المتبقية للموردين؟', `خطة سداد باقي رصيد ${acc.name}`, 'ورّيني حالة الخزنة']
        };
      }
    }

    // Update product price or stock: "ارفع سعر اسكرينه فاميه ل 95" or "عدل رصيد شاحن 25W ل 80"
    if ((q.includes('ارفع') || q.includes('نزل') || q.includes('خفض') || q.includes('عدل') || q.includes('غير') || q.includes('خلي')) && (q.includes('سعر') || q.includes('رصيد') || q.includes('كميه') || q.includes('مخزون')) && nums.length > 0) {
      // Bulk percentage price update
      if ((q.includes('كل') || q.includes('جميع') || q.includes('الاصناف') || q.includes('الاسعار')) && (q.includes('%') || q.includes('بالميه') || q.includes('في الميه'))) {
        const rawPct = Math.abs(nums[0]);
        const pct = (q.includes('نزل') || q.includes('خفض') || q.includes('خصم')) ? -rawPct : rawPct;
        if (q.includes('لو') || q.includes('احسب') || q.includes('محاكاه') || q.includes('توقع')) {
          const newRetail = Math.round((k.inventoryRetailValue || 0) * (1 + pct / 100));
          const diff = newRetail - (k.inventoryRetailValue || 0);
          return {
            cleanText: [
              `### محاكاة تعديل الأسعار بنسبة **${pct > 0 ? '+' : ''}${pct}%**`,
              `- **القيمة البيعية الحالية للمخزون:** ${fmtNum(k.inventoryRetailValue)} ج.م`,
              `- **القيمة البيعية المتوقعة:** **${fmtNum(newRetail)} ج.م** (${diff >= 0 ? '+' : ''}${fmtNum(diff)} ج.م)`,
              `- **الربح الكامن الجديد:** **${fmtNum(newRetail - (k.inventoryCostValue || 0))} ج.م**`,
              '',
              'حرّكت لك شريط المحاكاة في قسم المخزون للمعاينة دون تعديل الأسعار الفعلية.'
            ].join('\n'),
            actions: [{ type: 'simulate_margin', pct }],
            followUps: [`طبّق تعديل الأسعار ${pct > 0 ? '+' : ''}${pct}% فعلياً`, 'قارن بأرباح الصيف', 'ايه أكتر صنف بهامش عالي؟']
          };
        }
        return {
          cleanText: `تم تعديل أسعار جميع أصناف **${store.name}** بنسبة **${pct > 0 ? '+' : ''}${pct}%** وإعادة حساب قيمة المخزون تلقائياً.`,
          actions: [{ type: 'bulk_price_change', pct }],
          followUps: ['كم قيمة المخزون الآن؟', 'ورّيني جدول المخزون', 'تصدير نسخة JSON']
        };
      }

      const prd = findProduct(store, q);
      if (prd) {
        const filteredNums = nums.filter(n => !(q.includes('25w') && n === 25) && !(q.includes('5c') && n === 5));
        const val = filteredNums[filteredNums.length - 1];
        if (Number.isFinite(val) && val >= 0) {
          if (q.includes('سعر')) {
            const margin = prd.cost > 0 ? Math.round(((val - prd.cost) / val) * 100) : 0;
            return {
              cleanText: [
                `تم تحديث سعر **${prd.name}**:`,
                `- **السعر السابق:** ${fmtNum(prd.price)} ج.م`,
                `- **السعر الجديد:** **${fmtNum(val)} ج.م** (التكلفة ${fmtNum(prd.cost)} ج.م · هامش ربح **${margin}%**)`
              ].join('\n'),
              actions: [{ type: 'update_product', productName: prd.name, price: val }],
              followUps: ['ورّيني أكتر الأصناف ربحية', 'كم قيمة المخزون بعد التعديل؟']
            };
          } else {
            return {
              cleanText: [
                `تم تحديث رصيد المخزون لصنف **${prd.name}**:`,
                `- **الرصيد السابق:** ${fmtNum(prd.stock)} قطعة`,
                `- **الرصيد الجديد:** **${fmtNum(val)} قطعة**`
              ].join('\n'),
              actions: [{ type: 'update_product', productName: prd.name, stock: Math.round(val) }],
              followUps: ['الأصناف اللي محتاجة إعادة طلب', 'كم إجمالي قطع المخزون؟']
            };
          }
        }
      }
    }

    // Add product command
    if ((q.includes('اضف صنف') || q.includes('ضيف صنف') || q.includes('اضافه صنف')) && nums.length >= 1) {
      const priceMatch = q.match(/سعره?\s*(\d+(?:\.\d+)?)/);
      const costMatch = q.match(/تكلفت?ه?\s*(\d+(?:\.\d+)?)/);
      const stockMatch = q.match(/(?:كميه?|رصيد|عدد)\s*(\d+)/);
      const price = priceMatch ? Number(priceMatch[1]) : nums[0];
      const cost = costMatch ? Number(costMatch[1]) : Math.round(price * 0.45);
      const stock = stockMatch ? Number(stockMatch[1]) : 25;
      const nameClean = query
        .replace(/^(اضف|أضف|ضيف|اضافة|إضافة)\s+صنف\s*/i, '')
        .replace(/(سعره?|تكلفته?|كمية|كميه|رصيد|عدد|جنيه|قطعة|قطعه)\s*\d*(?:\.\d+)?/gi, '')
        .replace(/\s+/g, ' ')
        .trim() || 'صنف جديد';
      return {
        cleanText: [
          `تمت إضافة الصنف الجديد إلى مخزون **${store.name}**:`,
          `- **الاسم:** ${nameClean}`,
          `- **سعر البيع:** **${fmtNum(price)} ج.م** | **التكلفة:** ${fmtNum(cost)} ج.م`,
          `- **الرصيد الافتتاحي:** **${fmtNum(stock)} قطعة**`
        ].join('\n'),
        actions: [{ type: 'add_product', name: nameClean, group: 'عام', price, cost, stock }],
        followUps: ['افتح قسم المخزون', 'كم قيمة المخزون الآن؟']
      };
    }

    // Filter inventory / navigate
    if (q.includes('فلتر') || (q.includes('ابحث') && q.includes('مخزون'))) {
      const cats = (store.categories || []).map(c => c.name);
      const matchedCat = cats.find(c => q.includes(normAr(c)));
      const searchWord = matchedCat || query.replace(/(فلتر|المخزون|ابحث|عن|على|في|الجدول|الجداول)/gi, '').trim().split(/\s+/)[0] || '';
      return {
        cleanText: `تمت فلترة جدول المخزون على **"${searchWord || 'الكل'}"** ونقلك مباشرة للقسم.`,
        actions: [{ type: 'filter_inventory', query: matchedCat ? '' : searchWord, category: matchedCat || '' }],
        followUps: ['إلغاء الفلترة وعرض كل الأصناف', 'أصناف محتاجة إعادة طلب']
      };
    }

    if ((q.includes('افتح') || q.includes('وريني') || q.includes('روح') || q.includes('انتقل')) && (q.includes('قسم') || q.includes('جدول') || q.includes('صفحه'))) {
      if (q.includes('مبيعات') || q.includes('خزنه') || q.includes('شارت') || q.includes('مالي')) {
        return { cleanText: 'نقلتك إلى قسم **المبيعات والخزنة والمنحنى الشهري**.', actions: [{ type: 'navigate', section: 'sec-finance' }], followUps: ['قارن يناير ويوليو', 'حلّل وضع الخزنة'] };
      }
      if (q.includes('مخزون') || q.includes('اصناف') || q.includes('تسعير')) {
        return { cleanText: 'نقلتك إلى قسم **المخزون والتسعير الذكي**.', actions: [{ type: 'navigate', section: 'sec-inventory' }], followUps: ['أكتر صنف بيكسب', 'أصناف قريبة من النفاد'] };
      }
      if (q.includes('مورد') || q.includes('عملاء') || q.includes('موظف') || q.includes('دفتر') || q.includes('رواتب')) {
        const tab = q.includes('مورد') ? 'supplier' : (q.includes('عملاء') ? 'customer' : (q.includes('موظف') || q.includes('رواتب') ? 'employee' : 'all'));
        return { cleanText: 'نقلتك إلى **دفتر الحسابات والموردين والرواتب** مع تطبيق الفلتر المناسب.', actions: [{ type: 'filter_ledger', tab }, { type: 'navigate', section: 'sec-ledger' }], followUps: ['خطة سداد الموردين', 'كام لينا عند العملاء؟'] };
      }
      if (q.includes('n8n') || q.includes('مسار') || q.includes('نسخ') || q.includes('كاش')) {
        return { cleanText: 'نقلتك إلى **مركز تحكم n8n وخزنة التدوير (1+3)**.', actions: [{ type: 'navigate', section: 'sec-n8n' }], followUps: ['/status', 'اعمل مزامنة وتدوير الآن'] };
      }
    }

    // Check standby empty store
    if (!k.totalSales && !(store.products || []).length) {
      return {
        cleanText: `المخزن النشط حالياً **${store.name}** (\`${store.id}\`) في وضع **Standby** معزول تماماً بدون بيانات متزامنة بعد.\n\nتقدر تطلب مني **"بدّل إلى القاضى 5G"** لتحليل البيانات الحقيقية أو **"اعمل مزامنة وتدوير"** لمحاكاة سحب أول نسخة.`,
        actions: [],
        followUps: ['بدّل إلى القاضى 5G', 'اعمل مزامنة وتدوير الآن', '/stores']
      };
    }

    // 3. Conversational greetings
    if (/^(اهلا|مرحبا|ازيك|عامل ايه|السلام عليكم|هاي|hello|hi|صباح|مساء)/.test(q) && q.split(' ').length <= 5) {
      const intro = isEgyptian
        ? `أهلاً بيك يا بطل! أنا جاهز ومتصل بسياق **${store.name}** الحي لحظة بلحظة.`
        : `أهلاً بك. أنا جاهز لتحليل بيانات **${store.name}** وتنفيذ أوامرك المباشرة.`;
      return {
        cleanText: [
          intro,
          '',
          `نظرة سريعة الآن: مبيعات **${fmtNum(k.totalSales)} ج.م** · ربح تقديري **${fmtNum(k.estimatedProfit, 2)} ج.م** (${k.profitMarginPct}%) · مخزون بيعي **${fmtNum(k.inventoryRetailValue)} ج.م**.`,
          '',
          'اسألني أي سؤال عن الأرباح أو الموردين أو الشهور، أو اديني أمر مباشر زي **`سجل مصروف كهرباء 1500`** أو **`سدد 5000 لايمن القاضي`**.'
        ].join('\n'),
        actions: [],
        followUps: [
          'اديني تقرير تنفيذي وتقييم صحة المحل',
          'إيه أهم المخاطر اللي لازم أنتبه لها؟',
          'اعمل خطة سداد لأيمن القاضي على 6 شهور'
        ]
      };
    }

    // 4. Simulation / What-if
    if ((q.includes('لو زودت') || q.includes('لو رفعت') || q.includes('لو خصمت') || q.includes('لو نزلت') || q.includes('محاكاه') || q.includes('سيوله') && q.includes('%')) && nums.length > 0) {
      const pctRaw = Math.abs(nums[0]);
      if (q.includes('سيل') || q.includes('بعت')) {
        const cash = Math.round((k.inventoryRetailValue || 0) * (pctRaw / 100));
        const costPart = Math.round((k.inventoryCostValue || 0) * (pctRaw / 100));
        const supTotal = (store.accounts || []).filter(a => a.type === 'supplier' && a.balance > 0).reduce((s, a) => s + a.balance, 0);
        const coverage = supTotal ? Math.round((cash / supTotal) * 100) : 100;
        return {
          cleanText: [
            `### سيناريو تسييل **${pctRaw}%** من المخزون الحالي`,
            `- **السيولة المتوقع دخولها (بسعر البيع):** **${fmtNum(cash)} ج.م**`,
            `- **تكلفة البضاعة المبيعة:** ${fmtNum(costPart)} ج.م`,
            `- **صافي الربح المحقق من التسييل:** **${fmtNum(cash - costPart)} ج.م**`,
            `- **تغطية مديونية الموردين (${fmtNum(supTotal)} ج.م):** يغطي **${coverage}%** من كامل ديون الموردين!`,
            '',
            isEgyptian
              ? '**نصيحة عملية:** ركّز التصفية والعروض على **الجرابات** (151,180 ج.م مخزون) و**الاسكرينات** (هامش فوق 300%) بباقات Bundle (جراب + اسكرينه + كابل) بخصم 10% لتسريع الكاش بدون حرق الهامش.'
              : '**التوصية:** استهدف حزم البيع المجمّعة لفئتي الجرابات والاسكرينات لتسريع دوران النقدية.'
          ].join('\n'),
          actions: [],
          followUps: ['اعمل خطة سداد للموردين', 'ورّيني توزيع الفئات في المخزون', 'لو عملت خصم 10% على الأسعار؟']
        };
      }
      const pct = (q.includes('خصم') || q.includes('نزلت') || q.includes('خفض')) ? -pctRaw : pctRaw;
      const newRetail = Math.round((k.inventoryRetailValue || 0) * (1 + pct / 100));
      const newProfit = newRetail - (k.inventoryCostValue || 0);
      const diff = newRetail - (k.inventoryRetailValue || 0);
      return {
        cleanText: [
          `### محاكاة تعديل الأسعار (${pct > 0 ? '+' : ''}${pct}%)`,
          '',
          '| المؤشر | الوضع الحالي | بعد التعديل | الفرق |',
          '| --- | --- | --- | --- |',
          `| قيمة المخزون البيعية | ${fmtNum(k.inventoryRetailValue)} ج.م | **${fmtNum(newRetail)} ج.م** | ${diff >= 0 ? '+' : ''}${fmtNum(diff)} ج.م |`,
          `| الربح الكامن | ${fmtNum(k.inventoryRetailValue - k.inventoryCostValue)} ج.م | **${fmtNum(newProfit)} ج.م** | ${diff >= 0 ? '+' : ''}${fmtNum(diff)} ج.م |`,
          `| المبيعات السنوية المكافئة | ${fmtNum(k.totalSales)} ج.م | **${fmtNum(Math.round(k.totalSales * (1 + pct / 100)))} ج.م** | ${diff >= 0 ? '+' : ''}${fmtNum(Math.round(k.totalSales * (pct / 100)))} ج.م |`
        ].join('\n'),
        actions: [{ type: 'simulate_margin', pct }],
        followUps: [`عدّل كل الأسعار بنسبة ${pct}% فعلياً`, 'لو سيّلت 30% من المخزون؟', 'اديني تقرير تنفيذي']
      };
    }

    // 5. Compare two months or inspect specific month
    const matchedMonths = findMonths(store, q);
    if (matchedMonths.length >= 2) {
      const [m1, m2] = matchedMonths;
      const mg1 = m1.sales ? ((m1.profit / m1.sales) * 100).toFixed(1) : '0.0';
      const mg2 = m2.sales ? ((m2.profit / m2.sales) * 100).toFixed(1) : '0.0';
      const avg1 = m1.invoices ? Math.round(m1.sales / m1.invoices) : 0;
      const avg2 = m2.invoices ? Math.round(m2.sales / m2.invoices) : 0;
      const winner = m1.profit >= m2.profit ? m1.label : m2.label;
      return {
        cleanText: [
          `### مقارنة تفصيلية: **${m1.label}** مقابل **${m2.label}**`,
          '',
          `| المؤشر | ${m1.label} | ${m2.label} | الفرق |`,
          '| --- | --- | --- | --- |',
          `| إجمالي المبيعات | ${fmtNum(m1.sales)} ج.م | ${fmtNum(m2.sales)} ج.م | ${m1.sales - m2.sales >= 0 ? '+' : ''}${fmtNum(m1.sales - m2.sales)} ج.م |`,
          `| صافي الربح | **${fmtNum(m1.profit, 1)} ج.م** | **${fmtNum(m2.profit, 1)} ج.م** | ${m1.profit - m2.profit >= 0 ? '+' : ''}${fmtNum(m1.profit - m2.profit, 1)} ج.م |`,
          `| هامش الربح | ${mg1}% | ${mg2}% | ${(Number(mg1) - Number(mg2)).toFixed(1)}% |`,
          `| عدد الفواتير | ${m1.invoices} | ${m2.invoices} | ${m1.invoices - m2.invoices >= 0 ? '+' : ''}${m1.invoices - m2.invoices} |`,
          `| متوسط الفاتورة | ${fmtNum(avg1)} ج.م | ${fmtNum(avg2)} ج.م | ${avg1 - avg2 >= 0 ? '+' : ''}${fmtNum(avg1 - avg2)} ج.م |`,
          `| المشتريات | ${fmtNum(m1.purchases)} ج.م | ${fmtNum(m2.purchases)} ج.م | ${m1.purchases - m2.purchases >= 0 ? '+' : ''}${fmtNum(m1.purchases - m2.purchases)} ج.م |`,
          '',
          `**الخلاصة:** شهر **${winner}** يتفوق في صافي الربح. ${Number(mg2) > Number(mg1) + 5 ? `لكن **${m2.label}** أعلى كفاءة في هامش الربح (${mg2}% مقابل ${mg1}%) بفضل البيع من المخزون عالي الهامش.` : ''}`
        ].join('\n'),
        actions: [],
        followUps: ['اعرض جدول الـ 12 شهر كامل', 'توقع مبيعات الشهر القادم', 'ليه هامش الصيف ارتفع؟']
      };
    } else if (matchedMonths.length === 1) {
      const m = matchedMonths[0];
      const mg = m.sales ? ((m.profit / m.sales) * 100).toFixed(1) : '0.0';
      const avg = m.invoices ? Math.round(m.sales / m.invoices) : 0;
      return {
        cleanText: [
          `### تقرير شهر **${m.label}** — ${store.name}`,
          `- **المبيعات:** **${fmtNum(m.sales)} ج.م** (${m.invoices} فاتورة · متوسط الفاتورة **${fmtNum(avg)} ج.م**)`,
          `- **الربح التقديري:** **${fmtNum(m.profit, 1)} ج.م** (هامش **${mg}%**)`,
          `- **المشتريات:** ${fmtNum(m.purchases)} ج.م`,
          `- **الملاحظة التشغيلية:** ${m.note}`
        ].join('\n'),
        actions: [],
        followUps: [`قارن ${m.label.split(' ')[0]} مع يناير`, 'أعلى 3 شهور ربحية', 'توقع الشهر الجاي']
      };
    }

    // 6. Executive Report / Health Score / Risks
    if (q.includes('تقرير') || q.includes('صحه') || q.includes('تقييم') || q.includes('مخاطر') || q.includes('انتبه') || q.includes('ملخص شامل') || q.includes('وضع المحل')) {
      const suppliers = (store.accounts || []).filter(a => a.type === 'supplier' && a.balance > 0);
      const totalSup = suppliers.reduce((s, a) => s + a.balance, 0);
      const customers = (store.accounts || []).filter(a => a.type === 'customer' && a.balance > 0);
      const totalCust = customers.reduce((s, a) => s + a.balance, 0);
      const safeNet = (k.safeInflows || 0) - (k.safeOutflows || 0);
      const netAfterExp = (k.estimatedProfit || 0) - (k.recordedExpenses || 0);
      const unrealized = (k.inventoryRetailValue || 0) - (k.inventoryCostValue || 0);
      const score = Math.max(55, Math.min(94, Math.round(
        70 + (k.profitMarginPct >= 40 ? 12 : 4) + (unrealized > totalSup ? 10 : 0) - (safeNet < 0 ? 7 : 0) - (k.zeroSkus > 150 ? 6 : 0)
      )));
      return {
        cleanText: [
          `### التقرير التنفيذي وتقييم الصحة — ${store.name}`,
          `> **درجة صحة النشاط الحالية: ${score} / 100** (ربحية تشغيلية ممتازة · تحتاج ضبط سيولة وجدولة موردين)`,
          '',
          '| المؤشر الرئيسي | القيمة الحية | التقييم |',
          '| --- | --- | --- |',
          `| إجمالي المبيعات (${k.salesInvoices} فاتورة) | **${fmtNum(k.totalSales)} ج.م** | قوي |`,
          `| إجمالي الربح التقديري | **${fmtNum(k.estimatedProfit, 2)} ج.م** (${k.profitMarginPct}%) | ممتاز |`,
          `| الصافي بعد المصروفات (${fmtNum(k.recordedExpenses)} ج) | **${fmtNum(netAfterExp, 2)} ج.م** | إيجابي |`,
          `| قيمة المخزون (بيع / تكلفة) | **${fmtNum(k.inventoryRetailValue)}** / ${fmtNum(k.inventoryCostValue)} ج.م | غطاء أصول قوي |`,
          `| مديونية الموردين المستحقة | **${fmtNum(totalSup)} ج.م** | يحتاج جدولة |`,
          `| مستحقات لدى العملاء | ${fmtNum(totalCust)} ج.م | منخفض المخاطر |`,
          `| صافي حركة الخزنة المسجلة | **${fmtNum(safeNet)} ج.م** | يحتاج تدقيق كاش |`,
          '',
          '### أهم 3 أولويات فورية:',
          `1. **جدولة مديونية ايمن القاضي:** تمثل الجزء الأكبر من ديون الموردين (${fmtNum(suppliers[0]?.balance || 0)} ج.م).`,
          `2. **تنظيف وتجديد المخزون:** يوجد **${k.zeroSkus} صنفاً برصيد صفري** (${Math.round((k.zeroSkus / Math.max(1, k.inventorySkus)) * 100)}%)؛ ركّز على إعادة طلب السريع فقط وتسييل الراكد.`,
          `3. **تسييل 25–30% من المخزون:** يوفر سيولة ~**${fmtNum(Math.round(k.inventoryRetailValue * 0.3))} ج.م** تغطي كامل ديون الموردين.`
        ].join('\n'),
        actions: [],
        followUps: [
          'اعمل خطة سداد لأيمن القاضي على 6 شهور',
          'لو سيّلت 30% من المخزون هيحصل إيه؟',
          'إيه الأصناف اللي قربت تخلص؟'
        ]
      };
    }

    // 7. Forecasting
    if (q.includes('توقع') || q.includes('مستقبل') || q.includes('الجاي') || q.includes('القادم') || q.includes('تنبؤ')) {
      const fullMonths = (store.monthly || []).filter(m => m.invoices >= 10);
      const recent = fullMonths.slice(-4);
      const avgSalesAll = fullMonths.reduce((s, m) => s + m.sales, 0) / Math.max(1, fullMonths.length);
      const avgSalesRecent = recent.reduce((s, m) => s + m.sales, 0) / Math.max(1, recent.length);
      const avgProfitRecent = recent.reduce((s, m) => s + m.profit, 0) / Math.max(1, recent.length);
      const projSales = Math.round(avgSalesRecent * 0.65 + avgSalesAll * 0.35);
      const projMargin = avgSalesRecent ? (avgProfitRecent / avgSalesRecent) : 0.45;
      const projProfit = Math.round(projSales * projMargin);
      return {
        cleanText: [
          `### توقعات الأداء — ${store.name} (محسوبة من متوسط آخر 4 شهور كاملة + المتوسط العام)`,
          '',
          '| الأفق الزمني | المبيعات المتوقعة | الربح المتوقع | هامش مرجّح |',
          '| --- | --- | --- | --- |',
          `| الشهر القادم (سيناريو محافظ) | ${fmtNum(Math.round(avgSalesRecent))} ج.م | ${fmtNum(Math.round(avgProfitRecent))} ج.م | ${(projMargin * 100).toFixed(1)}% |`,
          `| الشهر القادم (سيناريو مرجّح) | **${fmtNum(projSales)} ج.م** | **${fmtNum(projProfit)} ج.م** | ${(projMargin * 100).toFixed(1)}% |`,
          `| ربع سنة (3 شهور قادمة) | **${fmtNum(projSales * 3)} ج.م** | **${fmtNum(projProfit * 3)} ج.م** | ${(projMargin * 100).toFixed(1)}% |`,
          '',
          isEgyptian
            ? `**ملاحظة ذكية:** لو استمرينا على ربح ~**${fmtNum(projProfit)} ج.م/شهر** وخصصنا 60% منه للسداد (~${fmtNum(Math.round(projProfit * 0.6))} ج.م)، نقدر نسد جزء كبير من الموردين بدون ما نسحب من رأس المال.`
            : 'يمكن تخصيص 50%–60% من الربح الشهري المتوقع لسداد التزامات الموردين بشكل منتظم.'
        ].join('\n'),
        actions: [],
        followUps: ['قارن بين يناير ويوليو', 'خطة سداد الموردين على 6 شهور', 'لو زودت الأسعار 10%؟']
      };
    }

    // 8. Specific Account Lookup or Custom Payoff Plan
    const acc = findAccount(store, q);
    if (acc) {
      const monthsMatch = q.match(/(?:علي|على|في|خلال)\s*(\d+)\s*(?:شهر|شهور|اشهر|دفعه|دفعات|اقساط)/);
      const nMonths = monthsMatch ? Math.max(1, Math.min(24, Number(monthsMatch[1]))) : 6;
      const installment = acc.balance > 0 ? Math.ceil(acc.balance / nMonths) : 0;
      const lines = [
        `### ملف حساب: **${acc.name}** (${acc.role})`,
        `- **الرصيد المستحق الحالي:** **${fmtNum(acc.balance)} ج.م** ${acc.balance < 0 ? '(رصيد دائن / مدفوع مقدماً)' : ''}`,
        `- **إجمالي المشتريات / التعاملات:** ${fmtNum(acc.purchases || acc.salary || 0)} ج.م`,
        acc.withdrawals ? `- **المسحوبات:** ${fmtNum(acc.withdrawals)} ج.م` : '',
        `- **المدفوع سابقاً:** ${fmtNum(acc.paid || 0)} ج.م`,
        `- **ملاحظة الدفتر:** ${acc.note}`
      ].filter(Boolean);

      if (acc.type === 'supplier' && acc.balance > 0 && (q.includes('خطه') || q.includes('جدول') || q.includes('سداد') || q.includes('قسط') || monthsMatch)) {
        const avgMonthlyProfit = 19400;
        const pctOfProfit = Math.round((installment / avgMonthlyProfit) * 100);
        lines.push('', `### جدول سداد مقترح على **${nMonths} شهور**:`);
        lines.push('| القسط | القيمة الشهرية | الرصيد المتبقي بعد الدفع |');
        lines.push('| --- | --- | --- |');
        let rem = acc.balance;
        for (let m = 1; m <= nMonths; m++) {
          const pay = m === nMonths ? rem : Math.min(rem, installment);
          rem -= pay;
          lines.push(`| الدفعة #${m} | **${fmtNum(pay)} ج.م** | ${fmtNum(Math.max(0, rem))} ج.م |`);
        }
        lines.push('', `**نسبة القسط من متوسط الربح الشهري:** ~**${pctOfProfit}%** ${pctOfProfit > 80 ? '(مرتفعة — يُنصح بتمديد المدة إلى 8–10 شهور أو تسييل جزء من المخزون).' : '(مريحة ومتوازنة مع التدفق النقدي).'}`);
      }

      return {
        cleanText: lines.join('\n'),
        actions: [],
        followUps: acc.balance > 0
          ? [
              `سدد ${fmtNum(Math.min(acc.balance, 5000)).replace(/,/g, '')} لـ ${acc.name}`,
              `جدول سداد ${acc.name} على 8 شهور`,
              'اعرض كل حسابات الموردين'
            ]
          : ['اعرض كل الحسابات في الدفتر', 'اديني تقرير تنفيذي']
      };
    }

    // 9. Suppliers / Customers / Employees summary
    if (q.includes('مورد') || q.includes('مديون') || q.includes('سداد') || q.includes('علينا') || q.includes('ديون')) {
      const sups = (store.accounts || []).filter(a => a.type === 'supplier');
      const total = sups.reduce((s, a) => s + a.balance, 0);
      return {
        cleanText: [
          `### ملخص مديونيات الموردين — ${store.name} (الإجمالي: **${fmtNum(total)} ج.م**)`,
          '',
          '| المورد | المدفوع سابقاً | الرصيد المستحق | الحصة | الأولوية |',
          '| --- | --- | --- | --- | --- |',
          ...sups.map(a => {
            const pct = total ? Math.round((a.balance / total) * 100) : 0;
            return `| **${a.name}** | ${fmtNum(a.paid)} ج.م | **${fmtNum(a.balance)} ج.م** | ${pct}% | ${pct >= 50 ? 'عاجل' : (pct >= 15 ? 'متوسط' : 'عادي')} |`;
          }),
          '',
          'تقدر تقولي مباشرة: **`سدد 10000 لايمن القاضي`** لتسجيل دفعة حية الآن، أو **`خطة سداد ايمن القاضي على 8 شهور`**.'
        ].join('\n'),
        actions: [],
        followUps: [
          'اعمل خطة سداد لأيمن القاضي على 6 شهور',
          'طب ومحمد الجيلاني؟',
          'كام لينا عند العملاء؟'
        ]
      };
    }

    if (q.includes('عميل') || q.includes('عملاء') || q.includes('لينا') || q.includes('اجل') || q.includes('تحصيل')) {
      const custs = (store.accounts || []).filter(a => a.type === 'customer');
      const owed = custs.filter(a => a.balance > 0).reduce((s, a) => s + a.balance, 0);
      return {
        cleanText: [
          `### حسابات العملاء الآجل (مستحق للتحصيل: **${fmtNum(owed)} ج.م**)`,
          '',
          '| العميل | المدفوع | الرصيد | الملاحظة |',
          '| --- | --- | --- | --- |',
          ...custs.map(a => `| **${a.name}** | ${fmtNum(a.paid)} ج.م | **${fmtNum(a.balance)} ج.م** | ${a.note} |`)
        ].join('\n'),
        actions: [],
        followUps: ['حصّل 570 من ميدو مجدي', 'اعرض حسابات الموظفين', 'كام علينا للموردين؟']
      };
    }

    if (q.includes('موظف') || q.includes('رواتب') || q.includes('مرتب') || q.includes('ايجار')) {
      const emps = (store.accounts || []).filter(a => a.type === 'employee');
      return {
        cleanText: [
          `### الموظفون والالتزامات الثابتة — ${store.name}`,
          '',
          '| الحساب | الدور | الراتب/الالتزام | المدفوع | الرصيد الحالي |',
          '| --- | --- | --- | --- | --- |',
          ...emps.map(a => `| **${a.name}** | ${a.role} | ${fmtNum(a.salary || 0)} ج.م | ${fmtNum(a.paid || 0)} ج.م | **${fmtNum(a.balance)} ج.م** |`)
        ].join('\n'),
        actions: [],
        followUps: ['كام علينا للموردين؟', 'حلّل المصروفات التشغيلية']
      };
    }

    // 10. Specific product lookup
    const prd = findProduct(store, q);
    if (prd && !q.includes('كل الاصناف')) {
      const unitProfit = prd.price - prd.cost;
      const marginPct = prd.price ? ((unitProfit / prd.price) * 100).toFixed(1) : '0';
      const markupPct = prd.cost ? Math.round((unitProfit / prd.cost) * 100) : 0;
      const revEst = prd.sold * prd.price;
      const profitEst = prd.sold * unitProfit;
      const monthsCover = prd.sold > 0 ? ((prd.stock / (prd.sold / 11))).toFixed(1) : '∞';
      return {
        cleanText: [
          `### بطاقة تحليل صنف: **${prd.name}** (\`${prd.group}\`)`,
          `- **سعر البيع:** **${fmtNum(prd.price)} ج.م** | **التكلفة:** ${fmtNum(prd.cost)} ج.م | **ربح القطعة:** **${fmtNum(unitProfit)} ج.م**`,
          `- **هامش الربح:** **${marginPct}%** (نسبة زيادة فوق التكلفة **${markupPct}%**)`,
          `- **المباع:** **${fmtNum(prd.sold)} قطعة** (~${fmtNum(revEst)} ج.م إيراد · ~**${fmtNum(profitEst)} ج.م** ربح)`,
          `- **الرصيد الحالي:** **${fmtNum(prd.stock)} قطعة** (يكفي تقريباً **${monthsCover} شهر** بنفس معدل البيع)`,
          Number(monthsCover) < 6 ? '\n> **تنبيه:** معدل التغطية منخفض نسبياً — يُنصح بتحضير طلبية إعادة تزويد قريباً.' : ''
        ].filter(Boolean).join('\n'),
        actions: [],
        followUps: [
          `ارفع سعر ${prd.name.split(' ').slice(0, 2).join(' ')} لـ ${prd.price + 10}`,
          'ايه أكتر صنف بيكسب؟',
          'أصناف محتاجة إعادة طلب'
        ]
      };
    }

    // 11. Categories breakdown
    if (q.includes('فئه') || q.includes('فئات') || q.includes('اقسام') || q.includes('قسم') || q.includes('مجموعات')) {
      const cats = [...(store.categories || [])].sort((a, b) => b.retailValue - a.retailValue);
      return {
        cleanText: [
          `### توزيع فئات المخزون — ${store.name}`,
          '',
          '| الفئة | أصناف | القطع | التكلفة | قيمة البيع | الربح الكامن |',
          '| --- | --- | --- | --- | --- | --- |',
          ...cats.map(c => `| **${c.name}** | ${c.skus} | ${fmtNum(c.units)} | ${fmtNum(c.costValue)} ج | **${fmtNum(c.retailValue)} ج** | **+${fmtNum(c.retailValue - c.costValue)} ج** |`),
          '',
          `**أقوى فئة في الربح الكامن:** **${cats.slice().sort((a, b) => (b.retailValue - b.costValue) - (a.retailValue - a.costValue))[0]?.name || '—'}**.`
        ].join('\n'),
        actions: [],
        followUps: ['أكتر أصناف مبيعاً وربحية', 'لو سيّلت 30% من المخزون؟', 'فلتر المخزون على اسكرينه']
      };
    }

    // 12. Inventory / top products / reorder
    if (q.includes('مخزون') || q.includes('صنف') || q.includes('اصناف') || q.includes('طلب') || q.includes('خلص') || q.includes('نفاد') || q.includes('بيكسب') || q.includes('ربحيه')) {
      const prods = [...(store.products || [])];
      if (q.includes('طلب') || q.includes('خلص') || q.includes('نفاد') || q.includes('منخفض') || q.includes('ناقص')) {
        const urgent = prods.map(p => {
          const monthlyRate = p.sold / 11;
          const cover = monthlyRate > 0 ? p.stock / monthlyRate : 99;
          const sugQty = Math.max(0, Math.ceil(monthlyRate * 6 - p.stock));
          return { ...p, cover, sugQty, sugCost: sugQty * p.cost };
        }).sort((a, b) => a.cover - b.cover).slice(0, 6);

        return {
          cleanText: [
            `### أولويات إعادة الطلب — ${store.name} (+ **${k.zeroSkus} صنف صفري** بالقاعدة)`,
            '',
            '| الصنف | الرصيد | المباع | تغطية (شهور) | كمية مقترحة | التكلفة |',
            '| --- | --- | --- | --- | --- | --- |',
            ...urgent.map(p => `| **${p.name}** | ${p.stock} | ${p.sold} | ${p.cover.toFixed(1)} | **${p.sugQty || 20}** | ${fmtNum((p.sugQty || 20) * p.cost)} ج |`)
          ].join('\n'),
          actions: [],
          followUps: ['ورّيني توزيع الفئات في المخزون', 'ايه أكتر صنف بيكسب؟', 'كام علينا للموردين؟']
        };
      }

      const byProfit = prods
        .map(p => ({ ...p, unitProfit: p.price - p.cost, totalProfit: (p.price - p.cost) * p.sold, margin: p.price ? Math.round(((p.price - p.cost) / p.price) * 100) : 0 }))
        .sort((a, b) => b.totalProfit - a.totalProfit);

      return {
        cleanText: [
          `### أعلى الأصناف تحقيقاً للربح في **${store.name}**`,
          `إجمالي المخزون: **${fmtNum(k.inventoryUnits)} قطعة** · قيمة بيعية **${fmtNum(k.inventoryRetailValue)} ج.م** · تكلفة **${fmtNum(k.inventoryCostValue)} ج.م**.`,
          '',
          '| الصنف | المباع | السعر | ربح القطعة | الهامش | إجمالي الربح |',
          '| --- | --- | --- | --- | --- | --- |',
          ...byProfit.slice(0, 6).map(p => `| **${p.name}** | ${p.sold} | ${p.price} ج | ${p.unitProfit} ج | ${p.margin}% | **${fmtNum(p.totalProfit)} ج** |`)
        ].join('\n'),
        actions: [],
        followUps: ['أصناف محتاجة إعادة طلب فوري', 'توزيع فئات المخزون', 'لو زودت الأسعار 10%؟']
      };
    }

    // 13. Safe cashflow & expenses
    if (q.includes('خزنه') || q.includes('مصروف') || q.includes('مصاريف') || q.includes('سيوله') || q.includes('كاش') || q.includes('درج') || q.includes('نقد')) {
      const safeNet = (k.safeInflows || 0) - (k.safeOutflows || 0);
      const payouts = (store.safePayouts || []).slice(0, 5);
      return {
        cleanText: [
          `### تحليل الخزنة والمصروفات — ${store.name}`,
          `- **إجمالي الوارد المسجل:** **${fmtNum(k.safeInflows)} ج.م**`,
          `- **إجمالي المنصرف المسجل:** **${fmtNum(k.safeOutflows)} ج.م**`,
          `- **الفرق (الصافي الدفتري للخزنة):** **${fmtNum(safeNet)} ج.م** ${safeNet < 0 ? '(يعني وجود مدفوعات من خارج الدرج أو مبيعات غير مرحّلة للخزنة)' : ''}`,
          `- **إجمالي المصروفات المسجلة:** **${fmtNum(k.recordedExpenses)} ج.م** (${(store.expenses || []).length} بنود)`,
          '',
          '### أكبر 5 جهات منصرف نقدي من الخزنة:',
          ...payouts.map((p, idx) => `${idx + 1}. **${p.party}:** ${fmtNum(p.amount)} ج.م`),
          '',
          'تقدر تقيد مصروف جديد فوراً بكتابة: **`سجل مصروف إنترنت 600 جنيه`**.'
        ].join('\n'),
        actions: [],
        followUps: ['سجل مصروف كهرباء 1000 جنيه', 'اديني تقرير تنفيذي شامل', 'كام علينا للموردين؟']
      };
    }

    // 14. Returns & Damages
    if (q.includes('مرتجع') || q.includes('تالف') || q.includes('هالك') || q.includes('خساره')) {
      const retPct = k.totalSales ? ((k.salesReturns / k.totalSales) * 100).toFixed(2) : '0';
      return {
        cleanText: [
          `### تحليل المرتجعات والتوالف — ${store.name}`,
          `- **مرتجعات المبيعات:** **${fmtNum(k.salesReturns)} ج.م** (${k.returnInvoices} فاتورة / ${k.returnUnits} قطعة — تمثل **${retPct}%** من المبيعات، وهي نسبة صحية جداً تحت 3%).`,
          `- **مرتجعات المشتريات:** ${fmtNum(k.purchaseReturns)} ج.م.`,
          `- **التوالف والهالك:** **${fmtNum(k.damagedValue, 2)} ج.م** (${k.damagedOps} عمليات / ${k.damagedUnits} قطعة).`
        ].join('\n'),
        actions: [],
        followUps: ['اديني تقرير تنفيذي شامل', 'تحليل شهور الذروة والأرباح']
      };
    }

    // 15. Monthly trends / all 12 months / peak / summer margin
    if (q.includes('شهر') || q.includes('شهور') || q.includes('ذرو') || q.includes('صيف') || q.includes('هامش') || q.includes('ربح') || q.includes('مبيعات') || q.includes('12')) {
      const ms = store.monthly || [];
      if (q.includes('12') || q.includes('كامل') || q.includes('جدول') || q.includes('كل الشهور')) {
        return {
          cleanText: [
            `### الأداء الشهري الكامل (12 شهراً) — ${store.name}`,
            '',
            '| الشهر | فواتير | المبيعات | الربح | الهامش | المشتريات |',
            '| --- | --- | --- | --- | --- | --- |',
            ...ms.map(m => `| ${m.label} | ${m.invoices} | ${fmtNum(m.sales)} ج | **${fmtNum(m.profit, 1)} ج** | ${m.sales ? ((m.profit / m.sales) * 100).toFixed(1) : 0}% | ${fmtNum(m.purchases)} ج |`)
          ].join('\n'),
          actions: [],
          followUps: ['قارن يناير ويوليو', 'توقع مبيعات الشهر القادم', 'ليه هامش الصيف ارتفع؟']
        };
      }
      const top3 = [...ms].sort((a, b) => b.profit - a.profit).slice(0, 3);
      return {
        cleanText: [
          `### تحليل المبيعات والربحية — ${store.name}`,
          `- **إجمالي المبيعات:** **${fmtNum(k.totalSales)} ج.م** عبر **${fmtNum(k.salesInvoices)} فاتورة** (${fmtNum(k.soldUnits)} قطعة).`,
          `- **إجمالي الربح التقديري:** **${fmtNum(k.estimatedProfit, 2)} ج.م** (هامش متوسط **${k.profitMarginPct}%**).`,
          '',
          '### أعلى 3 شهور ربحية:',
          ...top3.map((m, i) => `${i + 1}. **${m.label}:** ربح **${fmtNum(m.profit, 1)} ج.م** (مبيعات ${fmtNum(m.sales)} ج · ${m.invoices} فاتورة · هامش ${((m.profit / m.sales) * 100).toFixed(1)}%).`),
          '',
          '**لماذا قفز الهامش في الصيف (مايو–أغسطس إلى 51%–56%)؟**',
          'بسبب البيع المباشر من المخزون عالي الهامش (الاسكرينات والجرابات المدفوعة مسبقاً) مع تقليص المشتريات الجديدة (صفر مشتريات في يونيو وأغسطس).'
        ].join('\n'),
        actions: [],
        followUps: ['اعرض جدول الـ 12 شهر كامل', 'قارن يناير ويوليو', 'توقع الشهر الجاي']
      };
    }

    // 16. Selected text analysis / math expression
    if (nums.length >= 2 && (q.includes('احسب') || q.includes('مجموع') || q.includes('حلل هذا النص'))) {
      const sum = nums.reduce((s, n) => s + n, 0);
      const avg = sum / nums.length;
      return {
        cleanText: [
          `### تحليل النص والأرقام المحددة — ${store.name}`,
          `تم استخراج **${nums.length}** أرقام من النص المحدد:`,
          `- **المجموع (` + '∑' + `):** **${fmtNum(sum, 2)}**`,
          `- **المتوسط:** **${fmtNum(avg, 2)}**`,
          `- **الأكبر / الأصغر:** ${fmtNum(Math.max(...nums), 2)} / ${fmtNum(Math.min(...nums), 2)}`,
          '',
          `للمقارنة مع إجمالي مبيعات **${store.name}** (${fmtNum(k.totalSales)} ج.م): يمثل المجموع **${k.totalSales ? ((sum / k.totalSales) * 100).toFixed(1) : 0}%**.`
        ].join('\n'),
        actions: [],
        followUps: ['ثبّت النتيجة للمقارنة', 'اديني تقرير تنفيذي شامل', 'تحليل الربحية الشهرية']
      };
    }

    // 17. Pin metric command
    if (q.includes('ثبت') && q.includes('مقارن')) {
      return {
        cleanText: `تم تثبيت ملخص مؤشر **${store.name}** في لوحة المقارنة السفلية.`,
        actions: [{ type: 'pin_metric', label: store.name, value: `ربح ${fmtNum(k.estimatedProfit)} ج (${k.profitMarginPct}%)` }],
        followUps: ['اديني تقرير تنفيذي', 'قارن يناير ويوليو']
      };
    }

    // 18. Context-aware fallback using last assistant message
    const lastTopic = history.slice(-2).map(m => normAr(m.text)).join(' ');
    if ((q.includes('تفاصيل') || q.includes('اكتر') || q.includes('ايه تاني') || q.includes('وضح')) && lastTopic) {
      if (lastTopic.includes('مورد') || lastTopic.includes('ايمن')) {
        return runLocalSmartEngine('خطة سداد ايمن القاضي على 6 شهور', state, store, [], opts);
      }
      if (lastTopic.includes('مخزون') || lastTopic.includes('صنف')) {
        return runLocalSmartEngine('أصناف محتاجة إعادة طلب', state, store, [], opts);
      }
      if (lastTopic.includes('شهر') || lastTopic.includes('مبيعات')) {
        return runLocalSmartEngine('اعرض جدول الـ 12 شهر كامل', state, store, [], opts);
      }
    }

    // 19. Helpful smart catch-all summarizing relevant context
    return {
      cleanText: [
        isEgyptian
          ? `فهمت سؤالك بخصوص **"${query.slice(0, 80)}"** داخل سياق **${store.name}** (\`${store.id}\`).`
          : `تحليل سريع مرتبط بطلبك **"${query.slice(0, 80)}"** في **${store.name}**:`,
        '',
        `- **المبيعات / الربح:** **${fmtNum(k.totalSales)} ج.م** / **${fmtNum(k.estimatedProfit, 2)} ج.م** (${k.profitMarginPct}%).`,
        `- **المخزون:** ${fmtNum(k.inventoryUnits)} قطعة بقيمة بيعية **${fmtNum(k.inventoryRetailValue)} ج.م** (ربح كامن **+${fmtNum(k.inventoryRetailValue - k.inventoryCostValue)} ج.م**).`,
        `- **مديونية الموردين:** **${fmtNum((store.accounts || []).filter(a => a.type === 'supplier').reduce((s, a) => s + a.balance, 0))} ج.م**.`,
        '',
        '> **تلميح:** يمكنك الآن طرح سؤال أكثر تحديداً (أو الضغط على أحد الاقتراحات بالأسفل)، أو ربط مفتاح **Gemini API** من زر الإعدادات بالأعلى للحصول على محادثة حرة كاملة عند الفتح من رابط خارجي.'
      ].join('\n'),
      actions: [],
      followUps: [
        'اديني تقرير تنفيذي وتقييم صحة المحل',
        'قارن بين يناير ويوليو',
        'ايه الأوامر اللي تقدر تنفذها؟ (/help)'
      ]
    };
  }

  // Call Gemini directly from browser ONLY when user explicitly provided their own BYOK key
  async function callBrowserGemini(apiKey, model, systemInstruction, history, userMessage, deepMode) {
    const cleanModel = String(model || 'gemini-3.5-flash-lite').replace(/^models\//, '');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`;
    const contents = history.slice(-14).map(m => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: String(m.text || '').slice(0, 5000) }]
    }));
    contents.push({ role: 'user', parts: [{ text: userMessage }] });

    const t0 = Date.now();
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          temperature: deepMode ? 0.5 : 0.4,
          maxOutputTokens: cleanModel === 'gemini-3.5-flash' ? 2400 : 1600
        }
      })
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const reply = parts.filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('').trim()
      || parts.map(p => p.text || '').join('').trim();
    if (!reply) throw new Error('empty_reply');
    return { reply, model: cleanModel, latencyMs: Date.now() - t0, provider: 'gemini-byok' };
  }

  // Main Smart Query Router
  async function ask({ query, state, store, history, config, selectedContext }) {
    const cfg = config || loadConfig();
    const trimmed = String(query || '').trim();
    const lower = normAr(trimmed);

    // Instant deterministic slash commands
    if (['/stores', '/status', '/resetcache', '/help', '/export'].includes(lower)) {
      const local = runLocalSmartEngine(trimmed, state, store, history, cfg);
      return { ...local, provider: 'command', model: 'cag-router', latencyMs: 12 };
    }

    const systemInstruction = buildSystemInstruction(state, store, {
      tone: cfg.tone,
      selectedContext
    });

    // Mode 1: Forced local-only
    if (cfg.byokMode === 'local-only') {
      const local = runLocalSmartEngine(trimmed, state, store, history, cfg);
      return { ...local, provider: 'local', model: 'smart-cag-local', latencyMs: 35 };
    }

    // Mode 2: Browser BYOK Gemini key
    if (cfg.byokMode === 'gemini-client' && cfg.clientGeminiKey && cfg.clientGeminiKey.trim()) {
      try {
        const res = await callBrowserGemini(
          cfg.clientGeminiKey.trim(),
          cfg.deepMode ? 'gemini-3.5-flash' : cfg.model,
          systemInstruction,
          history,
          trimmed,
          cfg.deepMode
        );
        const parsed = parseStructuredResponse(res.reply);
        return { ...parsed, provider: res.provider, model: res.model, latencyMs: res.latencyMs };
      } catch (_) { /* fall through */ }
    }

    // Mode 3: Custom n8n Webhook
    if (cfg.byokMode === 'webhook' && cfg.clientWebhookUrl && cfg.clientWebhookUrl.trim()) {
      try {
        const t0 = Date.now();
        const r = await fetch(cfg.clientWebhookUrl.trim(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ storeId: store.id, message: trimmed, history: history.slice(-10), systemInstruction })
        });
        if (r.ok) {
          const txt = await r.text();
          let reply = txt;
          try {
            const j = JSON.parse(txt);
            reply = j.reply || j.output || j.text || j.answer || txt;
          } catch (_) {}
          const parsed = parseStructuredResponse(reply);
          return { ...parsed, provider: 'n8n-webhook', model: 'n8n-cag', latencyMs: Date.now() - t0 };
        }
      } catch (_) { /* fall through */ }
    }

    // Mode 4: Auto -> Secure Server-Side Proxy (/api/ai/chat)
    try {
      const isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
      if (isHttp) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 30000);
        const r = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            storeId: store.id,
            model: cfg.deepMode ? 'gemini-3.5-flash' : cfg.model,
            deepMode: Boolean(cfg.deepMode),
            message: trimmed,
            history: history.slice(-14).map(m => ({ role: m.role, text: m.text })),
            systemInstruction
          })
        });
        clearTimeout(timer);
        if (r.ok) {
          const j = await r.json();
          if (j.ok && j.reply) {
            const parsed = parseStructuredResponse(j.reply);
            return {
              ...parsed,
              provider: j.provider || 'gemini-server',
              model: j.model || cfg.model,
              latencyMs: j.latencyMs || 0
            };
          }
        }
      }
    } catch (_) { /* static/offline fallback */ }

    // Also try saved BYOK key in auto mode if server wasn't reachable (e.g., GitHub Pages!)
    if (cfg.clientGeminiKey && cfg.clientGeminiKey.trim()) {
      try {
        const res = await callBrowserGemini(
          cfg.clientGeminiKey.trim(),
          cfg.deepMode ? 'gemini-3.5-flash' : cfg.model,
          systemInstruction,
          history,
          trimmed,
          cfg.deepMode
        );
        const parsed = parseStructuredResponse(res.reply);
        return { ...parsed, provider: res.provider, model: res.model, latencyMs: res.latencyMs };
      } catch (_) {}
    }

    // Mode 5: Deep Local Smart Analytical Engine (always works!)
    const local = runLocalSmartEngine(trimmed, state, store, history, cfg);
    return { ...local, provider: 'local', model: 'smart-cag-local', latencyMs: 28 };
  }

  async function checkServerStatus() {
    try {
      if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
        return { ok: false, serverConfigured: false, provider: 'local' };
      }
      const r = await fetch('/api/ai/status', { method: 'GET' });
      if (r.ok) return await r.json();
    } catch (_) {}
    return { ok: false, serverConfigured: false, provider: 'local' };
  }

  window.MegaStoreAI = {
    loadConfig,
    saveConfig,
    loadHistory,
    saveHistory,
    clearHistory,
    renderRichMarkdown,
    computeSmartAlerts,
    stripEmoji,
    normAr,
    ask,
    checkServerStatus
  };
})();
