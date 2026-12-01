window.__ModuleLoader__.load({
  id: '@local/session-cost-bar',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    // DeepSeek 官方价目，元 / 百万 tokens，[空闲时段, 高峰时段]。
    // 来源：https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
    const PRICES = {
      flash: { hit: [0.02, 0.04], miss: [1, 2], output: [4, 8] },
      pro: { hit: [0.15, 0.3], miss: [4.5, 9], output: [13.5, 27] },
    };

    // 高峰：北京时间周一至周五 09:00-12:00、14:00-18:00；其余（含周末、法定节假日）空闲。
    // 法定节假日未单独识别，节假日里会按高峰估算（偏高）。
    function isPeak(time) {
      const beijing = new Date((time || Date.now()) + 8 * 3600 * 1000);
      const day = beijing.getUTCDay();
      if (day === 0 || day === 6) return false;
      const minutes = beijing.getUTCHours() * 60 + beijing.getUTCMinutes();
      return (minutes >= 540 && minutes < 720) || (minutes >= 840 && minutes < 1080);
    }

    function tierOf(model) {
      return /pro/i.test(model || '') ? 'pro' : 'flash';
    }

    // 一次 assistant/message 事件 = 一步：inputTokens 是未命中缓存的输入（很小），
    // 缓存读单独记在 cacheReadTokens（每步都要重读整段上下文）。
    function costOf(usage, model, time) {
      const set = PRICES[tierOf(model)];
      const slot = isPeak(time) ? 1 : 0;
      const miss = usage.inputTokens || 0;
      const hit = usage.cacheReadTokens || 0;
      const write = usage.cacheWriteTokens || 0;
      return (miss * set.miss[slot] + hit * set.hit[slot] + write * set.miss[slot] + (usage.outputTokens || 0) * set.output[slot]) / 1e6;
    }

    function fmtCost(value) {
      if (value >= 1) return '¥' + value.toFixed(2);
      if (value >= 0.01) return '¥' + value.toFixed(3);
      return '¥' + value.toFixed(4);
    }

    function fmtTokens(value) {
      if (value >= 1e6) return (value / 1e6).toFixed(2) + 'M';
      if (value >= 1e3) return (value / 1e3).toFixed(1) + 'k';
      return String(value || 0);
    }

    function detectLang() {
      let raw = '';
      try {
        raw = document.documentElement.getAttribute('lang') || navigator.language || 'en';
      } catch {
        raw = 'en';
      }
      return String(raw).toLowerCase().startsWith('zh') ? 'zh' : 'en';
    }

    const TEXT = {
      zh: { peak: '高峰', off: '空闲', input: '输入', output: '输出', cached: '缓存读', steps: '步' },
      en: { peak: 'peak', off: 'off', input: 'in', output: 'out', cached: 'cached', steps: 'steps' },
    };

    // 每条回复底部显示的是「这一轮（turn）」的总花费：一轮里有很多步，
    // 只有把这一轮所有 assistant/message 加起来，才对得上面板里的 Token 用量。
    const stores = new Map();

    function indexOf(entries) {
      const byId = new Map();
      const byTurn = new Map();
      for (const entry of entries || []) {
        if (!entry || entry.type !== 'event') continue;
        const event = entry.event;
        if (!event || event.type !== 'assistant/message') continue;
        const data = event.data || {};
        const usage = data.usage;
        const message = data.message;
        if (!usage || !message || !message.id) continue;
        const model = (message.source && message.source.model) || '';
        byId.set(message.id, { turn: data.turn });
        const turn = byTurn.get(data.turn) || { turn: data.turn, cost: 0, miss: 0, hit: 0, out: 0, steps: 0, peak: 0, off: 0, flash: 0, pro: 0 };
        turn.cost += costOf(usage, model, event.time);
        turn.miss += usage.inputTokens || 0;
        turn.hit += usage.cacheReadTokens || 0;
        turn.out += usage.outputTokens || 0;
        turn.steps += 1;
        if (isPeak(event.time)) turn.peak += 1;
        else turn.off += 1;
        if (tierOf(model) === 'pro') turn.pro += 1;
        else turn.flash += 1;
        byTurn.set(data.turn, turn);
      }
      return { byId, byTurn };
    }

    function acquire(ctx, sessionId) {
      let store = stores.get(sessionId);
      if (store) return store;
      store = { byId: new Map(), byTurn: new Map(), listeners: new Set(), unsubscribe: null, retry: 0 };
      stores.set(sessionId, store);
      const sessions = ctx.get('sessions');
      const attach = () => {
        if (!sessions || typeof sessions.binding !== 'function') return;
        const binding = sessions.binding(sessionId);
        if (!binding) {
          if (store.retry < 5) {
            store.retry += 1;
            window.setTimeout(attach, 400);
          }
          return;
        }
        const source = binding.eventSource;
        const rebuild = () => {
          const index = indexOf(source.getSnapshot().entries);
          store.byId = index.byId;
          store.byTurn = index.byTurn;
          for (const listener of [...store.listeners]) listener();
        };
        rebuild();
        store.unsubscribe = source.subscribe(rebuild);
      };
      attach();
      return store;
    }

    const meta = {
      display: 'inline-flex',
      alignItems: 'center',
      color: 'var(--dsw-alias-label-secondary)',
      fontSize: '12px',
      lineHeight: '18px',
      whiteSpace: 'nowrap',
    };

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => () => {
          for (const store of stores.values()) {
            if (store.unsubscribe) store.unsubscribe();
          }
          stores.clear();
        });

        function Cost(props) {
          const sessionId = props.sessionId;
          const messageId = props.messageId;
          const [turn, setTurn] = React.useState(null);
          const [lang, setLang] = React.useState(detectLang);

          React.useEffect(() => {
            const dispose = ctx.on('locale/change', () => setLang(detectLang()));
            return () => {
              if (typeof dispose === 'function') dispose();
            };
          }, []);

          React.useEffect(() => {
            if (!sessionId || !messageId) return undefined;
            const store = acquire(ctx, sessionId);
            const read = () => {
              const ref = store.byId.get(messageId);
              setTurn(ref ? store.byTurn.get(ref.turn) || null : null);
            };
            store.listeners.add(read);
            read();
            return () => {
              store.listeners.delete(read);
            };
          }, [sessionId, messageId]);

          if (!turn) return null;
          const text = TEXT[lang] || TEXT.en;
          const peak = turn.peak > turn.off;
          const model = turn.pro > turn.flash ? 'pro' : 'flash';
          const title = [
            model,
            peak ? text.peak : text.off,
            `${text.input} ${fmtTokens(turn.miss)}`,
            `${text.cached} ${fmtTokens(turn.hit)}`,
            `${text.output} ${fmtTokens(turn.out)}`,
            `${turn.steps}${text.steps}`,
          ].join(' · ');
          return h('span', { style: meta, title }, `${fmtCost(turn.cost)} ${peak ? text.peak : text.off}`);
        }

        ctx.slots.inject('conversation.chat.assistant-actions', () =>
          ctx.slots.register({ name: 'conversation.chat.assistant-actions', id: 'assistant-cost', order: 5 }, Cost),
        );
      },
    };
  },
});
