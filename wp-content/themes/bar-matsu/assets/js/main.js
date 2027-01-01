/**
 * BAR MATSU — main.js
 * ナビスクロール / スクロールリビール / ドリンクタブ / ハンバーガー / SP固定バー
 */

document.addEventListener('DOMContentLoaded', () => {
  /* ━━━ スクロールロック（iOS Safari 対応） ━━━
     スクロール位置を data 属性に保存することで JS 変数の上書きを防ぐ。
     既にロック中の場合は何もしない（二重ロック防止）。 */
  function lockBodyScroll() {
    // SP（540px以下）のみ適用。PCはブラウザのネイティブ挙動に任せる
    if (window.innerWidth > 540) return;
    if (document.body.dataset.scrollLock !== undefined) return;
    const y = window.scrollY;
    document.body.dataset.scrollLock = y;
    document.body.style.position = 'fixed';
    document.body.style.top = '-' + y + 'px';
    document.body.style.width = '100%';
  }
  function unlockBodyScroll() {
    // ロックされていなければ何もしない（PC含む）
    if (document.body.dataset.scrollLock === undefined) return;
    const y = parseInt(document.body.dataset.scrollLock, 10);
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
    delete document.body.dataset.scrollLock;
    window.scrollTo(0, y);
  }

  /* ━━━ ナビ：スクロールで背景を出す ━━━ */
  const nav = document.getElementById('nav');
  if (nav) {
    window.addEventListener(
      'scroll',
      () => { nav.classList.toggle('scroll', window.scrollY > 50); },
      { passive: true },
    );
  }

  /* ━━━ スムーズスクロール ━━━ */
  function goTo(id) {
    const el = document.querySelector(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }

  document.querySelectorAll('[data-goto]').forEach((el) => {
    el.addEventListener('click', () => goTo(el.dataset.goto));
  });

  // アンカーリンクのスムーズスクロール（iOS Safari対応）
  document.querySelectorAll('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href');
      if (id === '#') return;
      const target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth' });
    });
  });

  /* ━━━ スクロールリビール (IntersectionObserver) ━━━ */
  const revealObs = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('is-visible');
          revealObs.unobserve(e.target);
          // アニメーション完了後に will-change を解放してメモリを節約
          e.target.addEventListener(
            'transitionend',
            () => { e.target.style.willChange = 'auto'; },
            { once: true },
          );
        }
      });
    },
    { threshold: 0.1 },
  );

  document.querySelectorAll('.fade-in').forEach((el) => revealObs.observe(el));

  /* ━━━ ドリンクタブ絞り込み ━━━ */
  const drinkCards = document.querySelectorAll('.drinks-card');
  const drinksTabs = document.querySelectorAll('.drinks-tab'); // キャッシュ（複数箇所で使用）

  function filterDrinks(category) {
    drinkCards.forEach((card) => {
      const match = category === 'recommend'
        ? card.dataset.showInAll === '1'
        : card.dataset.category === category;
      if (match) {
        card.hidden = false;
        // アニメーションをリセットして再生
        card.style.animation = 'none';
        void card.offsetWidth;
        card.style.animation = '';
      } else {
        card.hidden = true;
      }
    });
  }

  const shochuNotice = document.getElementById('notice-shochu');
  const wineNotice   = document.getElementById('notice-wine');

  drinksTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      drinksTabs.forEach((t) => t.classList.remove('is-active'));
      tab.classList.add('is-active');
      filterDrinks(tab.dataset.category);
      if (shochuNotice) shochuNotice.hidden = tab.dataset.category !== 'Shochu';
      if (wineNotice)   wineNotice.hidden   = tab.dataset.category !== 'Wine';
    });
  });

  // 初期表示: おすすめタブ（show_in_all のみ表示）
  filterDrinks('recommend');

  // ドリンクナビリンクをクリックしたらおすすめタブにリセット
  document.querySelectorAll('[href="#drinks"]').forEach((link) => {
    link.addEventListener('click', () => {
      const recTab = document.querySelector('.drinks-tab[data-category="recommend"]');
      if (recTab && !recTab.classList.contains('is-active')) {
        drinksTabs.forEach((t) => t.classList.remove('is-active'));
        recTab.classList.add('is-active');
        filterDrinks('recommend');
        if (shochuNotice) shochuNotice.hidden = true;
        if (wineNotice)   wineNotice.hidden   = true;
      }
    });
  });

  /* ━━━ ドリンク詳細モーダル ━━━ */
  // SP ナビ用：現在表示中のカテゴリ内カードID一覧と現在位置
  let _dmNavIds = [];
  let _dmCurIdx = 0;

  function _dmGetVisibleIds() {
    return [...document.querySelectorAll('.drinks-card')]
      .filter((c) => !c.hidden && c.dataset.drinkId !== undefined)
      .map((c) => String(c.dataset.drinkId));
  }

  // 小窓は <template> に入っている。初めて開くときにページへ組み立て、操作を付ける
  function getDrinkModal(id) {
    const existing = document.getElementById('drink-modal-' + id);
    if (existing) return existing;
    const tpl = document.getElementById('drink-modal-tpl-' + id);
    if (!tpl) return null;
    tpl.after(tpl.content.cloneNode(true));
    const modal = document.getElementById('drink-modal-' + id);
    if (!modal) return null;
    const isEn = document.body.classList.contains('lang-en');
    [modal, ...modal.querySelectorAll('[data-aria-ja]')].forEach((el) => {
      el.setAttribute('aria-label', isEn ? el.dataset.ariaEn : el.dataset.ariaJa);
    });
    setupDrinkModal(modal);
    return modal;
  }

  // prev/next・スワイプ専用：scroll lock と sp-fix 状態に触れず表示だけ切り替える
  // close→open の unlock/lock 往復で window.scrollY が 0 になるバグを防ぐ
  function _dmSwap(fromModal, toId) {
    fromModal.hidden = true;
    const toModal = getDrinkModal(toId);
    if (!toModal) return;
    _dmSetupNav(toModal, toId);
    toModal.hidden = false;
    toModal.querySelector('.drink-modal-close').focus();
  }

  function _dmSetupNav(modal, id) {
    _dmNavIds = _dmGetVisibleIds();
    _dmCurIdx = _dmNavIds.indexOf(String(id));

    const prevBtn = modal.querySelector('.drink-modal-prev');
    const nextBtn = modal.querySelector('.drink-modal-next');
    const counter = modal.querySelector('.drink-modal-counter');

    if (prevBtn) {
      prevBtn.disabled = _dmCurIdx <= 0;
      prevBtn.onclick = () => {
        if (_dmCurIdx > 0) _dmSwap(modal, _dmNavIds[_dmCurIdx - 1]);
      };
    }
    if (nextBtn) {
      nextBtn.disabled = _dmCurIdx >= _dmNavIds.length - 1;
      nextBtn.onclick = () => {
        if (_dmCurIdx < _dmNavIds.length - 1) _dmSwap(modal, _dmNavIds[_dmCurIdx + 1]);
      };
    }
    if (counter) {
      counter.textContent =
        _dmNavIds.length > 1 ? `${_dmCurIdx + 1} / ${_dmNavIds.length}` : '';
    }
  }

  const _spFix = document.getElementById('sp-fix');

  function openDrinkModal(id) {
    const modal = getDrinkModal(id);
    if (!modal) return;
    _dmSetupNav(modal, id);
    modal.hidden = false;
    modal.querySelector('.drink-modal-close').focus();
    if (_spFix) _spFix.classList.remove('is-visible');

    // GA4: どのドリンクが何回見られたか計測
    const card = document.querySelector(`.drinks-card[data-drink-id="${id}"]`);
    if (card && typeof gtag === 'function') {
      const isEn = document.body.classList.contains('lang-en');
      const itemName = isEn
        ? (card.dataset.drinkNameEn || card.dataset.drinkName || String(id))
        : (card.dataset.drinkName || String(id));
      gtag('event', 'menu_drink_view', { item_name: itemName });
    }
  }
  function closeDrinkModal(modal) {
    modal.hidden = true;
    if (_spFix) _spFix.classList.add('is-visible');
  }

  drinkCards.forEach((card) => {
    if (!card.classList.contains('has-detail')) return;
    const open = () => openDrinkModal(card.dataset.drinkId);
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  });

  function setupDrinkModal(modal) {
    modal
      .querySelector('.drink-modal-close')
      .addEventListener('click', () => closeDrinkModal(modal));
    modal
      .querySelector('.drink-modal-backdrop')
      .addEventListener('click', () => closeDrinkModal(modal));

    // SP スワイプ対応
    let _touchX = 0;
    const panel = modal.querySelector('.drink-modal-panel');
    panel.addEventListener(
      'touchstart',
      (e) => { _touchX = e.touches[0].clientX; },
      { passive: true },
    );
    panel.addEventListener(
      'touchend',
      (e) => {
        const dx = e.changedTouches[0].clientX - _touchX;
        if (Math.abs(dx) < 50) return;
        if (dx < 0 && _dmCurIdx < _dmNavIds.length - 1) {
          _dmSwap(modal, _dmNavIds[_dmCurIdx + 1]);
        } else if (dx > 0 && _dmCurIdx > 0) {
          _dmSwap(modal, _dmNavIds[_dmCurIdx - 1]);
        }
      },
      { passive: true },
    );

    // SP：小窓の画像を押すと全画面で見る
    const viewer = document.getElementById('img-viewer');
    const img = modal.querySelector('.drink-modal-img');
    if (viewer && img && window.matchMedia('(hover: none)').matches) {
      img.addEventListener('click', () => {
        const viewerImg = viewer.querySelector('.img-viewer-img');
        viewerImg.src = img.src;
        viewerImg.alt = img.alt;
        viewer.hidden = false;
      });
    }
  }
  // 前の形のページ（小窓が最初から置いてある HTML）がキャッシュから出たときも動くように
  document.querySelectorAll('.drink-modal').forEach(setupDrinkModal);

  /* ━━━ SP 画像フルスクリーンビューア ━━━ */
  const imgViewer = document.getElementById('img-viewer');
  if (imgViewer && window.matchMedia('(hover: none)').matches) {
    const viewerImg = imgViewer.querySelector('.img-viewer-img');
    const viewerBackdrop = imgViewer.querySelector('.img-viewer-backdrop');

    // ドリンク小窓の画像のクリックは setupDrinkModal で付ける（小窓は開くときに組み立てるため）

    viewerBackdrop.addEventListener('click', () => {
      imgViewer.hidden = true;
      viewerImg.src = '';
    });
  }

  /* ━━━ ハンバーガー / SPドロワー ━━━ */
  const hamBtn = document.getElementById('hamBtn');
  const drawer = document.getElementById('drawer');
  const dClose = document.getElementById('dClose');

  function openDrawer() {
    drawer.classList.add('open');
    lockBodyScroll();
    if (hamBtn) hamBtn.setAttribute('aria-expanded', 'true');
  }
  function closeDrawer() {
    drawer.classList.remove('open');
    unlockBodyScroll();
    if (hamBtn) hamBtn.setAttribute('aria-expanded', 'false');
  }

  if (hamBtn) hamBtn.addEventListener('click', openDrawer);
  if (dClose) dClose.addEventListener('click', closeDrawer);

  if (drawer) {
    drawer.querySelectorAll('a').forEach((a) => {
      a.addEventListener('click', (e) => {
        const href = a.getAttribute('href');
        if (href && href.startsWith('#') && href !== '#') {
          e.preventDefault();
          closeDrawer();
          const target = document.querySelector(href);
          if (target) setTimeout(() => target.scrollIntoView({ behavior: 'smooth' }), 10);
        } else {
          closeDrawer();
        }
      });
    });
  }

  /* ━━━ SP固定バー：Hero通過後に表示 ━━━ */
  const heroSec = document.getElementById('hero');
  const spFix = document.getElementById('sp-fix');

  if (heroSec && spFix) {
    new IntersectionObserver(
      ([entry]) => { spFix.classList.toggle('is-visible', !entry.isIntersecting); },
      { threshold: 0.05 },
    ).observe(heroSec);
  }

  /* ━━━ 言語切り替え ━━━ */
  // updateImgAlts + updateAriaLabels を統合（querySelectorAll の呼び出しを削減）
  function updateLangAttrs(lang) {
    document.querySelectorAll('img[data-alt-ja]').forEach((img) => {
      img.alt = lang === 'en' ? img.dataset.altEn : img.dataset.altJa;
    });
    document.querySelectorAll('[data-aria-ja]').forEach((el) => {
      el.setAttribute(
        'aria-label',
        lang === 'en' ? el.dataset.ariaEn : el.dataset.ariaJa,
      );
    });
  }

  const initLang = localStorage.getItem('bm-lang') || 'ja';
  updateLangAttrs(initLang);

  const langBtn = document.getElementById('langToggle');
  if (langBtn) {
    langBtn.addEventListener('click', () => {
      const isEn = document.body.classList.contains('lang-en');
      document.body.classList.toggle('lang-ja', isEn);
      document.body.classList.toggle('lang-en', !isEn);
      const newLang = isEn ? 'ja' : 'en';
      localStorage.setItem('bm-lang', newLang);
      updateLangAttrs(newLang);
    });
  }

  /* ━━━ ギャラリーライトボックス ━━━ */
  const lb         = document.getElementById('lightbox');
  const lbImg      = lb && lb.querySelector('.lightbox-img');
  const lbCap      = lb && lb.querySelector('.lightbox-caption');
  const lbCount    = lb && lb.querySelector('.lightbox-counter');
  const lbCloseBtn = lb && lb.querySelector('.lightbox-close');   // キャッシュ
  const lbBackdrop = lb && lb.querySelector('.lightbox-backdrop'); // キャッシュ
  const lbPrevBtn  = lb && lb.querySelector('.lightbox-prev');    // キャッシュ
  const lbNextBtn  = lb && lb.querySelector('.lightbox-next');    // キャッシュ
  const images = window.GALLERY_IMAGES || [];
  let lbCurrent = 0;

  function lbShow(idx) {
    if (!lb || !lbImg || !lbCap || !lbCount || !images.length) return;
    lbCurrent = (idx + images.length) % images.length;
    const item = images[lbCurrent];
    // アニメーションリセット
    lbImg.classList.remove('lb-anim');
    void lbImg.offsetWidth;
    lbImg.classList.add('lb-anim');
    lbImg.src = item.src;
    lbImg.alt = item.alt;
    lbCap.textContent = '';
    lbCount.textContent = `${lbCurrent + 1} / ${images.length}`;
    lb.hidden = false;
    lbCloseBtn.focus();
  }

  function lbClose() {
    if (!lb) return;
    lb.hidden = true;
  }

  if (lb) {
    document.querySelectorAll('.gallery-thumb-btn').forEach((btn) => {
      btn.addEventListener('click', () => lbShow(Number(btn.dataset.lightbox)));
    });
    lbCloseBtn.addEventListener('click', lbClose);
    lbBackdrop.addEventListener('click', lbClose);
    lbPrevBtn.addEventListener('click', () => lbShow(lbCurrent - 1));
    lbNextBtn.addEventListener('click', () => lbShow(lbCurrent + 1));
  }

  /* ━━━ お知らせモーダル ━━━ */
  function openNoticeModal(id) {
    const modal = document.getElementById('notice-modal-' + id);
    if (!modal) return;
    modal.hidden = false;
    modal.querySelector('.notice-modal-close').focus();
  }

  function closeNoticeModal(modal) {
    modal.hidden = true;
  }

  document.querySelectorAll('.notice-bar-btn').forEach((btn) => {
    btn.addEventListener('click', () => openNoticeModal(btn.dataset.noticeId));
  });

  document.querySelectorAll('.notice-modal').forEach((modal) => {
    modal
      .querySelector('.notice-modal-close')
      .addEventListener('click', () => closeNoticeModal(modal));
    modal
      .querySelector('.notice-modal-backdrop')
      .addEventListener('click', () => closeNoticeModal(modal));
  });

  /* ━━━ プライバシーポリシーモーダル ━━━ */
  const privacyModal = document.getElementById('privacy-modal');
  const privacyBtn   = document.getElementById('privacyBtn');

  function openPrivacyModal() {
    if (!privacyModal) return;
    privacyModal.hidden = false;
    privacyModal.querySelector('.privacy-modal-close').focus();
  }
  function closePrivacyModal() {
    if (!privacyModal) return;
    privacyModal.hidden = true;
    if (privacyBtn) privacyBtn.focus();
  }

  if (privacyBtn) privacyBtn.addEventListener('click', openPrivacyModal);

  if (privacyModal) {
    privacyModal.querySelector('.privacy-modal-close').addEventListener('click', closePrivacyModal);
    privacyModal.querySelector('.privacy-modal-backdrop').addEventListener('click', closePrivacyModal);
  }

  /* ━━━ キーボード操作（Escape / Arrow）— 3つのリスナーを統合 ━━━ */
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.drink-modal:not([hidden])').forEach((m) => closeDrinkModal(m));
      document.querySelectorAll('.notice-modal:not([hidden])').forEach((m) => closeNoticeModal(m));
      if (lb && !lb.hidden) lbClose();
      closePrivacyModal();
    }
    if (lb && !lb.hidden) {
      if (e.key === 'ArrowLeft')  lbShow(lbCurrent - 1);
      if (e.key === 'ArrowRight') lbShow(lbCurrent + 1);
    }
  });

  /* ━━━ Google Map ボタン ━━━ */
  const mapBtn = document.getElementById('openMap');
  if (mapBtn) {
    mapBtn.addEventListener('click', () => {
      if (typeof gtag === 'function') {
        const mapEvent = document.body.classList.contains('lang-en') ? 'map_click_en' : 'map_click_ja';
        gtag('event', mapEvent, { event_category: 'outbound', event_label: 'google_maps' });
      }
      window.open('https://maps.google.com/?q=Matsu151+東京都台東区花川戸1-15-1', '_blank');
    });
  }

  /* ━━━ Instagram リンク クリック計測 ━━━ */
  document.querySelectorAll('a[href*="instagram.com"]').forEach(function(el) {
    el.addEventListener('click', function() {
      if (typeof gtag === 'function') {
        gtag('event', 'instagram_click_ja', { event_category: 'outbound', event_label: 'instagram' });
      }
    });
  });

  /* ━━━ 営業ステータス — 日本時間で1分ごとに判定し直す ━━━ */
  // 判定ロジックは inc/helpers.php の bar_matsu_day_for() / bar_matsu_resolve_status() と同じ
  function dayFor(date, dow, schedule, exceptions) {
    const ex = exceptions[date];
    if (!ex) return schedule[dow];
    return ex.same_as !== undefined ? schedule[ex.same_as] : ex;
  }

  function resolveStatus(prev, day, min) {
    // 前日の営業が日付をまたいで続いている間だけ前日扱い
    if (prev && prev.open && prev.end > 1440 && min < prev.end - 1440) {
      return { state: 'now', ja: prev.now, en: prev.now_en };
    }
    if (!day) return null;
    if (!day.open) return { state: 'closed', ja: day.label, en: day.label_en };
    if (min < day.start) return { state: 'before', ja: day.before, en: day.before_en };
    if (min < day.end) return { state: 'now', ja: day.now, en: day.now_en };
    // 現行スケジュールでは到達しない（保険）
    return { state: 'after', ja: '本日の営業は終了しました', en: 'Closed for today' };
  }

  // 日本時間（UTC+9・夏時間なし）の当日・前日の日付と曜日、時刻（分）を返す
  // ms を渡すとその時刻で計算する（テスト用）
  function tokyoNow(ms = Date.now()) {
    const t = new Date(ms + 9 * 60 * 60 * 1000);
    const y = new Date(t.getTime() - 24 * 60 * 60 * 1000);
    return {
      date: t.toISOString().slice(0, 10), dow: t.getUTCDay(),
      ydate: y.toISOString().slice(0, 10), ydow: y.getUTCDay(),
      min: t.getUTCHours() * 60 + t.getUTCMinutes(),
    };
  }

  function statusAt(ms, schedule, exceptions) {
    const n = tokyoNow(ms);
    return resolveStatus(
      dayFor(n.ydate, n.ydow, schedule, exceptions),
      dayFor(n.date, n.dow, schedule, exceptions),
      n.min,
    );
  }

  const statusEl = document.getElementById('heroStatus');

  if (statusEl) {
    let schedule = [];
    let exceptions = {};
    try {
      schedule = JSON.parse(statusEl.dataset.schedule || '[]');
      exceptions = JSON.parse(statusEl.dataset.exceptions || '{}');
    } catch (e) {
      console.warn('[BAR MATSU] schedule parse error:', e);
    }

    function updateStatus() {
      const status = statusAt(Date.now(), schedule, exceptions);
      if (!status) return;

      const dot = statusEl.querySelector('.hero-status-dot');
      const jaEl = statusEl.querySelector('.hero-status-text .ja-text');
      const enEl = statusEl.querySelector('.hero-status-text .en-text');
      if (!dot || !jaEl || !enEl) return;

      dot.classList.toggle('is-closed', status.state === 'closed' || status.state === 'after');
      jaEl.textContent = status.ja;
      enEl.textContent = status.en;
    }

    // 読み込み時に1度実行（ページキャッシュで PHP の出力が古い場合の補正）
    updateStatus();

    // 分の切り替わりに合わせて1分ごとに再判定（開店・閉店の瞬間に表示を切り替える）
    setTimeout(() => {
      updateStatus();
      setInterval(updateStatus, 60 * 1000);
    }, (60 - new Date().getSeconds()) * 1000 + 50);
  }

  /* ━━━ ポップアップバナー（SP固定バーと同タイミングで表示） ━━━ */
  const igBanner = document.getElementById('ig-follow-banner');
  if (igBanner) {
    const showJa = igBanner.dataset.showJa === 'true';
    const showEn = igBanner.dataset.showEn === 'true';

    function getCurLang() {
      return document.body.classList.contains('lang-ja') ? 'ja' : 'en';
    }
    function bannerShouldShow() {
      return getCurLang() === 'ja' ? showJa : showEn;
    }

    const igTab = document.getElementById('ig-follow-banner-tab');

    function bannerShow() {
      if (!bannerShouldShow()) return;
      igBanner.hidden = false;
      igBanner.classList.add('is-visible');
    }

    let userOpenedBanner = false;
    const closedLangs = new Set(); // 言語ごとにバナーを閉じたか管理

    function bannerCollapse() {
      igBanner.classList.add('is-collapsing');
      igBanner.addEventListener('animationend', () => {
        igBanner.classList.remove('is-collapsing', 'is-bottom');
        igBanner.hidden = true;
        closedLangs.add(getCurLang());
        if (igTab && bannerShouldShow()) {
          igTab.style.animation = 'none';
          void igTab.offsetWidth;
          igTab.style.animation = userOpenedBanner
            ? 'tabPress 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)'
            : 'tabPopIn 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)';
          igTab.addEventListener('animationend', () => {
            igTab.style.animation = 'none';
          }, { once: true });
          igTab.hidden = false;
        }
      }, { once: true });
    }

    let spHeroVisible = true; // SP用：hero が画面内にあるかどうか

    if (window.innerWidth <= 600) {
      // SP：最初はバナーを画面下部に全幅で固定表示
      if (bannerShouldShow()) {
        igBanner.classList.add('is-bottom');
        igBanner.hidden = false;
      }
      // SP固定バーの出入りに合わせてバナー位置を制御
      if (heroSec) {
        new IntersectionObserver(
          ([entry]) => {
            spHeroVisible = entry.isIntersecting;
            if (!entry.isIntersecting) {
              // hero退場 → SP固定バー出現
              if (igTab) igTab.classList.remove('no-sp-bar');
              if (!igBanner.hidden) {
                if (userOpenedBanner) {
                  // 一度開いた人：消さずに通常位置（固定バーの上）へ移動
                  igBanner.classList.remove('is-bottom');
                  igBanner.classList.add('is-visible');
                } else {
                  // 初回自動表示：ギフトアイコンに縮む
                  bannerCollapse();
                }
              }
            } else {
              // hero再登場 → SP固定バー消滅：バナーが表示中なら下部固定に戻す
              if (igTab) igTab.classList.add('no-sp-bar');
              if (!igBanner.hidden) {
                igBanner.classList.remove('is-visible', 'is-collapsing');
                igBanner.classList.add('is-bottom');
              }
            }
          },
          { threshold: 0.05 },
        ).observe(heroSec);
      }
    } else {
      // PC：HeroセクションのIntersectionObserverと同タイミングで表示（初回のみ）
      if (heroSec) {
        const bannerObs = new IntersectionObserver(
          ([entry]) => {
            if (!entry.isIntersecting) {
              if (bannerShouldShow()) bannerShow();
              bannerObs.disconnect();
            }
          },
          { threshold: 0.05 },
        );
        bannerObs.observe(heroSec);
      } else {
        setTimeout(bannerShow, 3000);
      }
    }

    // 言語切替時に表示/非表示を連動
    const langBtn = document.getElementById('langToggle');
    if (langBtn) {
      langBtn.addEventListener('click', () => {
        setTimeout(() => {
          const shouldShow = bannerShouldShow();
          const lang = getCurLang();
          if (!shouldShow) {
            // 新言語にバナーなし → 両方隠す
            igBanner.hidden = true;
            if (igTab) igTab.hidden = true;
          } else if (closedLangs.has(lang)) {
            // 新言語で既に閉じた → ギフトアイコン表示
            igBanner.hidden = true;
            if (igTab) igTab.hidden = false;
          } else {
            // 新言語で未閉じ → バナーを表示
            if (igTab) igTab.hidden = true;
            igBanner.classList.remove('is-visible', 'is-bottom', 'is-collapsing');
            void igBanner.offsetWidth;
            if (window.innerWidth <= 600 && spHeroVisible) {
              igBanner.classList.add('is-bottom');
            } else {
              igBanner.classList.add('is-visible');
            }
            igBanner.hidden = false;
          }
        }, 0);
      });
    }

    igBanner.querySelector('.ig-follow-banner-close').addEventListener('click', () => {
      bannerCollapse();
    });

    if (igTab) {
      igTab.addEventListener('click', () => {
        userOpenedBanner = true;
        closedLangs.delete(getCurLang()); // 再開封したので閉じ状態をリセット
        igTab.style.animation = 'none';
        void igTab.offsetWidth;
        igTab.style.animation = 'tabPress 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)';
        igTab.addEventListener('animationend', () => {
          igTab.style.animation = 'none';
          igTab.hidden = true;
          igBanner.classList.remove('is-visible', 'is-bottom', 'is-collapsing');
          void igBanner.offsetWidth;
          igBanner.hidden = false;
          if (window.innerWidth <= 600 && spFix && !spFix.classList.contains('is-visible')) {
            igBanner.classList.add('is-bottom');
          } else {
            igBanner.classList.add('is-visible');
          }
        }, { once: true });
      });

      // 10〜15秒ごとにギフトアイコンを振動させて注目を促す
      function shakeTab() {
        if (igTab.hidden || userOpenedBanner) return;
        igTab.style.animation = 'none';
        void igTab.offsetWidth;
        igTab.style.animation = 'tabShake 0.6s ease';
        igTab.addEventListener('animationend', () => {
          igTab.style.animation = 'none';
        }, { once: true });
      }
      function scheduleShake() {
        const delay = 10000;
        setTimeout(() => { shakeTab(); scheduleShake(); }, delay);
      }
      scheduleShake();
    }
  }
});
