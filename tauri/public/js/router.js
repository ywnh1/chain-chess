/* ==================== ROUTER ==================== */
const Router = {
  _registry: {},
  _current: null,
  _prev: null,
  // 逻辑页面栈：只记真实页面层级（不含为安卓返回键垫的重复历史条目）。
  // 后退时必须从栈里恢复「进入目标页之前的页面」，不能把刚离开的子页当成
  // 新来源，否则「关于 → 许可证 → 返回关于 → 再返回」会反复跳回许可证。
  _stack: [],

  register(id, config) {
    this._registry[id] = config;
  },

  /// 固定页会锁视口，body 不再承担外层滚动/padding；由页面自己的滚动容器负责底部安全区。
  _setBodyFixed(id) {
    try {
      const page = this._registry[id];
      document.body.classList.toggle('fixed-page', !!(page && page.fixed));
    } catch (e) {}
  },

  navigate(id, ...args) {
    const page = this._registry[id];
    if (!page || this._current === id) return;

    const doSwitch = () => {
      // 按钮 active 状态清理
      try{document.activeElement?.blur()}catch(e){}
      // Leave current page
      if (this._current && this._registry[this._current]?.leave) {
        this._registry[this._current].leave();
      }

      // Update state
      const from = this._current || 'welcome';
      if (!this._stack.length) this._stack = [from];
      this._prev = from;
      this._stack.push(id);
      this._current = id;

      // Remove old leaving class, deactivate all, activate new
      document.querySelectorAll('.screen').forEach(e => e.classList.remove('leaving','active'));
      const el = document.getElementById(id);
      if (el) el.classList.add('active');
      this._setBodyFixed(id);

      // Enter new page
      if (page.enter) page.enter(...args);

      // Sync hash（双 pushState 保证侧滑时始终有历史条目可 pop）
      if (location.hash !== '#' + id) {
        history.pushState(null, '', '#' + id);
        history.pushState(null, '', '#' + id);
      }
    };

    // Animate leave → switch
    const currentEl = this._current ? document.getElementById(this._current) : null;
    if (currentEl) {
      currentEl.classList.add('leaving');
      currentEl.addEventListener('animationend', () => { doSwitch(); }, { once: true });
      // 超时保护
      setTimeout(() => { if (currentEl.classList.contains('leaving')) doSwitch(); }, 400);
    } else {
      doSwitch();
    }
  },

  // 侧滑/返回导航专用（使用 replaceState，不会创建新历史条目）
  switchPage(id, ...args) {
    const page = this._registry[id];
    if (!page || this._current === id) return;

    const doSwitch = () => {
      try{document.activeElement?.blur()}catch(e){}
      if (this._current && this._registry[this._current]?.leave) {
        this._registry[this._current].leave();
      }
      // 后退：把逻辑栈弹到目标页，恢复目标页当初的来源页
      if (!this._stack.length) this._stack = [this._current || 'welcome'];
      while (this._stack.length && this._stack[this._stack.length - 1] !== id) {
        this._stack.pop();
      }
      if (!this._stack.length) this._stack = [id];
      this._prev = this._stack.length > 1 ? this._stack[this._stack.length - 2] : null;
      this._current = id;
      document.querySelectorAll('.screen').forEach(e => e.classList.remove('leaving','active'));
      const el = document.getElementById(id);
      if (el) el.classList.add('active');
      this._setBodyFixed(id);
      if (page.enter) page.enter(...args);
      if (location.hash !== '#' + id) {
        history.pushState(null, "", "#" + id);
        history.pushState(null, "", "#" + id);
      }
    };

    const currentEl = this._current ? document.getElementById(this._current) : null;
    if (currentEl) {
      currentEl.classList.add('leaving');
      currentEl.addEventListener('animationend', () => { doSwitch(); }, { once: true });
      setTimeout(() => { if (currentEl.classList.contains('leaving')) doSwitch(); }, 400);
    } else {
      doSwitch();
    }
  },

  back() {
    const page = this._registry[this._current];
    if (page && page.back) {
      const target = typeof page.back === 'function' ? page.back() : page.back;
      if (target && target !== this._current) this.switchPage(target);
    } else {
      if (this._current && this._current !== 'welcome') this.switchPage('welcome');
    }
  },

  /// 解析某个页面的返回目标。
  ///
  /// 优先用注册表里声明的 back —— 它可以是函数，从而做到「从哪进就回哪」。
  /// 二级页（AI 介绍、AI 评测、许可证…）能从多个入口进来，写死一个
  /// 目标必然有一边回错地方。返回 null 表示无处可回。
  _resolveBack(id, fallback) {
    const p = this._registry[id];
    const fb = (fallback === undefined) ? 'welcome' : fallback;
    if (!p || !p.back) return fb;
    const t = (typeof p.back === 'function') ? p.back() : p.back;
    return t || fb;
  },

  getPrev() { return this._prev; }
};

// ─── 页面注册 ───
Router.register('welcome', {
  back: null,
  enter() {
    document.body.style.background='';
  },
  leave() {}
});

Router.register('gameSetup', {
  back: 'welcome',
  enter() {
    document.body.style.background='';
    restoreLastSetup();          // 先恢复上次选择，再由 setupLobbySync 校验兼容性
    // 规则类设置有独立预设（game-config 页），进页面时同步到控件
    // 用草稿而不是已保存的预设：未保存的改动不该被重置
    setTimeout(function(){ applyGameConfigToDom(getGameConfigDraft()); }, 0);
    setTimeout(initShapeMode, 20);
    setTimeout(updateModeConflictUI, 20);
  },
  leave() {}
});

Router.register('history', {
  back: 'welcome',
  fixed: true,
  enter() { document.body.style.background=''; loadHistoryList(); },
  leave() { if(_multiSelectActive)exitMultiSelect(); }
});

Router.register('history-rank', {
  back: 'history',
  fixed: true,
  enter() { document.body.style.background=''; renderHistoryRankPage(); },
  leave() {}
});




Router.register('settings', {
  back: 'welcome',
  fixed: true,
  enter() { document.body.style.background=''; renderSettingsPage(); },
  leave() {}
});

Router.register('game', {
  back: null,
  enter() {},
  leave() { document.body.style.background='' }
});

Router.register('about', {
  back() { return Router.getPrev() || 'settings'; },   // 首页图标 / 更多 都能进
  fixed: true,
  enter() { document.body.style.background=''; },
  leave() {}
});
Router.register('about-ai', {
  back() { return Router.getPrev() || 'about'; },   // 更多 / 关于都能进得来
  fixed: true,

  enter() { document.body.style.background=''; },
  leave() {}
});
// ── 规则页：每一节可折叠，默认全部收起来 ──
// 点标题展开/收起。折叠只隐藏 h3 之后的同级子元素，不动卡片本身。
function initRulesCollapse(){
  document.querySelectorAll('#about-rules .about-card > h3').forEach(h3=>{
    if(h3.dataset.collapsible)return;   // 已初始化过：保持用户当前的展开状态
    h3.dataset.collapsible='1';
    h3.setAttribute('role','button');
    h3.setAttribute('tabindex','0');
    const card=h3.parentElement;
    if(card)card.classList.add('collapsed');   // 默认折叠
    h3.setAttribute('aria-expanded','false');
    const toggle=()=>{
      const c=h3.parentElement;
      if(!c)return;
      const collapsed=c.classList.toggle('collapsed');
      h3.setAttribute('aria-expanded',collapsed?'false':'true');
      vibrate(6);
    };
    h3.addEventListener('click',toggle);
    h3.addEventListener('keydown',e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle();}
    });
  });
}

Router.register('about-rules', {
  back() { return Router.getPrev() || 'settings'; },   // 更多 / 更新弹窗都能进
  fixed: true,

  enter() { document.body.style.background=''; initRulesCollapse(); },
  leave() {}
});
Router.register('about-changelog', {
  back() { return Router.getPrev() || 'about'; },   // 从「更多 → 更新详情」或「关于」进来都能原路返回
  fixed: true,
  enter() { document.body.style.background=''; renderChangelogCards(); },
  leave() { var cc=document.getElementById('changelogContainer');if(cc)cc.querySelectorAll('.cl-card').forEach(function(e){e.remove()}); }
});
Router.register('about-license', {
  back() { return Router.getPrev() || 'about'; },
  fixed: true,

  enter() { document.body.style.background=''; },
  leave() {}
});
Router.register('about-thirdparty', {
  back() { return Router.getPrev() || 'about'; },
  fixed: true,

  enter() { document.body.style.background=''; },
  leave() {}
});

Router.register('device-bench', {
  back: 'settings',
  fixed: true,
  enter() { document.body.style.background=''; initDeviceBenchPage(); },
  leave() { teardownDeviceBenchPage(); }
});

Router.register('custom-sound', {
  back: 'settings',
  fixed: true,
  enter() { document.body.style.background=''; initCustomSoundPage(); },
  leave() { csDraft=null; }   // 没保存的草稿不留到下次进来
});

Router.register('board-editor', {
  back: 'gameSetup',
  fixed: true,
  enter() { document.body.style.background=''; initBoardEditor(); },
  leave() {}
});

Router.register('checkout', {
  back() { return Router._checkoutPrev || 'welcome'; },
  fixed: true,
  enter(prevPage) { document.body.style.background=''; Router._checkoutPrev = prevPage || 'welcome'; },
  leave() { document.getElementById('checkoutContent').innerHTML = ''; document.getElementById('chkOuterTitle').textContent=''; },
  _checkoutPrev: 'welcome'
});

// ════════════════════════════════════════════════════════
