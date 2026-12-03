/* ==========================================================================
   Альпсервис — ОДДС
   ========================================================================== */

/* ---------- PWA: service worker ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  });
}

/* ---------- Навигация: экраны входа/регистрации ---------- */
function showScreen(name) {
  document.querySelectorAll('#auth-wrap .screen').forEach(function (el) {
    el.hidden = el.id !== 'screen-' + name;
  });
  document.getElementById('back-btn').hidden = name !== 'register';
  document.getElementById('brand-sub').hidden = name === 'register';
  window.scrollTo(0, 0);
}

var activeLoginRole = 'sotr';

function setRole(role) {
  activeLoginRole = role;
  var isRuk = role === 'ruk';
  document.getElementById('tab-sotr').classList.toggle('active', role === 'sotr');
  document.getElementById('tab-buh').classList.toggle('active', role === 'buh');
  /* Вход руководителя — не отдельная вкладка рядом с "Сотрудник"/"Бухгалтер",
     а отдельная ссылка внизу экрана: на время входа руководителя сами вкладки
     прячем, остаются только поля почты/пароля. */
  document.getElementById('login-role-tabs').hidden = isRuk;
  document.getElementById('field-project').hidden = role !== 'sotr';
  document.getElementById('field-project-customer').hidden = role !== 'sotr';
  document.getElementById('role-hint').textContent = role === 'sotr'
    ? 'Добавляйте платежи и отправляйте отчет на проверку'
    : role === 'buh'
      ? 'Проверяйте платежи сотрудников и выгружайте отчеты'
      : 'Управляйте бухгалтерами и их доступом к проектам';
  document.getElementById('mail').placeholder = role === 'sotr' ? 'ivan@alpservice-group.ru' : role === 'buh' ? 'buh@alpservice-group.ru' : 'director@alpservice-group.ru';
  document.getElementById('director-link').textContent = isRuk ? 'Назад ко входу' : 'Войти как руководитель';
  document.getElementById('login-error').hidden = true;
}

function toggleDirectorLogin() {
  setRole(activeLoginRole === 'ruk' ? 'sotr' : 'ruk');
}

/* ---------- Связь с сервером ---------- */

function api(path, opts) {
  opts = opts || {};
  opts.credentials = 'include';
  if (opts.body && !(opts.body instanceof FormData)) {
    opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    opts.body = JSON.stringify(opts.body);
  }
  return fetch(path, opts).then(function (res) {
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (!res.ok) {
        var err = new Error((data && data.error) || 'Ошибка запроса');
        err.data = data;
        throw err;
      }
      return data;
    });
  });
}

var CURRENT_USER = null; // {id,email,role,fullName,projectCode,projectCustomer,advanceAmount}

function attemptLogin() {
  var mail = document.getElementById('mail').value.trim().toLowerCase();
  var pass = document.getElementById('pass').value;
  var errorEl = document.getElementById('login-error');
  var btn = document.querySelector('#screen-login .btn-primary');

  btn.disabled = true;
  api('/api/auth/login', { method: 'POST', body: { email: mail, password: pass, role: activeLoginRole } })
    .then(function (data) {
      errorEl.hidden = true;
      CURRENT_USER = data.user;
      maybeForcePasswordChange();
      var name = data.user.fullName || mail;
      if (activeLoginRole === 'sotr') return enterWorkspace(name);
      if (activeLoginRole === 'buh') return enterBuhWorkspace(name);
      return enterRukWorkspace(name);
    })
    .catch(function (e) {
      /* Показываем конкретный текст с сервера (например, "Доступ закрыт..."
         у удалённого/деактивированного сотрудника), а не всегда одну и ту же
         статичную надпись "Неверная почта или пароль". */
      errorEl.textContent = (e && e.message) || 'Неверная почта или пароль';
      errorEl.hidden = false;
    })
    .then(function () { btn.disabled = false; });
}

/* ---------- База знаний: видео-уроки ---------- */
/* Статичный список — без своей админки (так и договорились с Ириной): когда
   появляется новый урок, она присылает ссылку (видео на Яндекс.Облаке), и
   сюда просто добавляется ещё одна строка — без редеплоя всего остального.
   У сотрудников и бухгалтеров разные списки, каждый видит только свой. */
var KNOWLEDGE_BASE = {
  sotr: [
    { title: 'Вводное видео (кабинет, регистрация)', url: 'https://disk.yandex.ru/d/mLZ0pbpJkikb6Q/Вводное%20видео(кабинет%2C%20регистрация).mov' },
    { title: 'Как сдавать отчет (расход, приход, корректировка)', url: 'https://disk.yandex.ru/d/mLZ0pbpJkikb6Q/Как%20сдавать%20отчет%20(расход%2C%20приход%2C%20корректировка).mov' },
    { title: 'Установка приложения на ПК', url: 'https://disk.yandex.ru/d/mLZ0pbpJkikb6Q/Установка%20на%20ПК.mov' },
    { title: 'Установка приложения на телефон', url: 'https://disk.yandex.ru/d/mLZ0pbpJkikb6Q/Установка%20на%20телефон.MP4' },
  ],
  buh: [
    { title: 'Вводное видео для кабинета бухгалтера', url: 'https://disk.yandex.ru/d/pGaAL1WPntdU9A/Вводное%20видео%20для%20кабинета%20бухгалтера.mov' },
    { title: 'Проверка отчетов, фильтрация, выгрузка', url: 'https://disk.yandex.ru/d/pGaAL1WPntdU9A/Проверка%20отчетов%2C%20фильтрация%2C%20выгрузка.mov' },
    { title: 'Управление сотрудниками (добавление, удаление)', url: 'https://disk.yandex.ru/d/pGaAL1WPntdU9A/Управление%20сотрудниками%20(добавление%2C%20удаление).mov' },
    // Единые уроки для всех (одинаковые у сотрудников и бухгалтеров) — ссылка та же, что и в sotr выше
    { title: 'Установка приложения на ПК', url: 'https://disk.yandex.ru/d/mLZ0pbpJkikb6Q/Установка%20на%20ПК.mov' },
    { title: 'Установка приложения на телефон', url: 'https://disk.yandex.ru/d/mLZ0pbpJkikb6Q/Установка%20на%20телефон.MP4' },
  ],
};

function renderKnowledgeBase(role) {
  var containerId = role === 'buh' ? 'knowledge-list-buh' : 'knowledge-list-sotr';
  var container = document.getElementById(containerId);
  if (!container) return;
  var lessons = KNOWLEDGE_BASE[role] || [];
  if (!lessons.length) {
    container.innerHTML = '<div class="recent-empty">Уроки появятся здесь, как только их добавят.</div>';
    return;
  }
  // Без встроенного плеера — просто кнопка "Посмотреть", которая открывает
  // видео на Яндекс.Диске в новой вкладке (так просила Ирина).
  container.innerHTML = lessons.map(function (lesson) {
    return '<div class="card lesson-card">'
      + '<div class="lesson-title">' + escapeHtml(lesson.title) + '</div>'
      + '<a class="lesson-watch-btn" href="' + escapeHtml(lesson.url) + '" target="_blank" rel="noopener">Посмотреть</a>'
      + '</div>';
  }).join('');
}

function enterWorkspace(name) {
  document.getElementById('dash-employee-name').textContent = name;
  document.getElementById('dash-employee-name-side').textContent = name;
  document.getElementById('auth-wrap').hidden = true;
  document.getElementById('workspace').hidden = false;
  showView('dashboard');
  renderProjectSelect();
  renderKnowledgeBase('sotr');
  return loadEmployeeData();
}

function enterBuhWorkspace(name) {
  document.getElementById('buh-name').textContent = name;
  document.getElementById('buh-name-side').textContent = name;
  document.getElementById('auth-wrap').hidden = true;
  document.getElementById('workspace-buh').hidden = false;
  /* Поле "Шифр проекта" в форме регистрации сотрудника у бухгалтера —
     редактируемое (бухгалтер добавляет СОТРУДНИКА, а не себя, и может
     указать любой шифр), просто по умолчанию подставляем шифр проекта
     самого бухгалтера как самый частый случай — так меньше печатать. */
  var buhProjectField = document.getElementById('buh-emp-project');
  if (buhProjectField) buhProjectField.value = (CURRENT_USER && CURRENT_USER.projectCode) || '';
  buhFilter = 'all';
  document.querySelectorAll('#view-buh-all .tab').forEach(function (el, idx) {
    el.classList.toggle('active', idx === 0);
  });
  showView('buh-dashboard');
  initExportDates();
  loadBuhExportEmployees();
  renderKnowledgeBase('buh');
  return loadBuhData();
}

function enterRukWorkspace(name) {
  document.getElementById('ruk-name').textContent = name;
  document.getElementById('ruk-name-side').textContent = name;
  document.getElementById('auth-wrap').hidden = true;
  document.getElementById('workspace-ruk').hidden = false;
  showView('ruk-buh');
  return Promise.all([loadRukData(), loadRukEmployees()]);
}

function doLogout() {
  api('/api/auth/logout', { method: 'POST' }).catch(function () {});
  CURRENT_USER = null;
  document.getElementById('workspace').hidden = true;
  document.getElementById('workspace-buh').hidden = true;
  document.getElementById('workspace-ruk').hidden = true;
  document.getElementById('auth-wrap').hidden = false;
  showScreen('login');
}

/* Восстановление сессии при обновлении страницы (куки уже есть — просто спросим,
   кто вошёл, и откроем нужный кабинет без повторного ввода пароля). */
function tryRestoreSession() {
  return api('/api/auth/me').then(function (data) {
    var u = data.user;
    CURRENT_USER = {
      id: u.id, email: u.email, role: u.role, fullName: u.full_name,
      projectCode: u.project_code, projectCustomer: u.project_customer, advanceAmount: u.advance_amount,
      legalEntity: u.legal_entity, legalEntityOkpo: u.legal_entity_okpo, employeeCategory: u.employee_category,
      mustChangePassword: u.must_change_password, additionalProjects: u.additional_projects || [],
    };
    maybeForcePasswordChange();
    var name = u.full_name || u.email;
    if (u.role === 'sotr') return enterWorkspace(name);
    if (u.role === 'buh') return enterBuhWorkspace(name);
    return enterRukWorkspace(name);
  }).catch(function () { /* не вошли — остаёмся на экране входа */ });
}

/* ---------- Навигация: разделы кабинета ---------- */
function showView(name) {
  document.querySelectorAll('.view').forEach(function (el) {
    el.hidden = el.id !== 'view-' + name;
  });
  document.querySelectorAll('.side-nav-item, .bottom-nav-item').forEach(function (el) {
    el.classList.toggle('is-active', el.dataset.view === name);
  });
  if (name === 'report') { scrollChatToBottom(); }
  window.scrollTo(0, 0);
  closeHamburgerMenu();
}

/* ---------- Гамбургер-меню в шапке (мобильная версия кабинета сотрудника) ----------
   Дашборд/Архив открываются обычной ссылкой (data-view, см. обработчик выше),
   "Установить приложение" и "Выйти из кабинета" — отдельные действия. Меню
   закрывается после любого выбора, по клику вне меню и по Esc. */
function closeHamburgerMenu() {
  var menu = document.getElementById('hamburger-menu');
  var btn = document.getElementById('hamburger-btn');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function initHamburgerMenu() {
  var btn = document.getElementById('hamburger-btn');
  var menu = document.getElementById('hamburger-menu');
  if (!btn || !menu) return;
  btn.addEventListener('click', function (e) {
    e.stopPropagation();
    var willOpen = menu.hidden;
    menu.hidden = !willOpen;
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  });
  menu.querySelectorAll('.hamburger-item').forEach(function (item) {
    item.addEventListener('click', function () { closeHamburgerMenu(); });
  });
  document.addEventListener('click', function (e) {
    if (menu.hidden) return;
    if (menu.contains(e.target) || btn.contains(e.target)) return;
    closeHamburgerMenu();
  });
}

document.addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('[data-view]').forEach(function (el) {
    el.addEventListener('click', function () { showView(el.dataset.view); });
  });
  function openCompose() {
    showView('report');
    setComposeType(activeComposeType);
  }
  limitChatDateToToday();
  initInstallApp();
  document.getElementById('add-btn-desktop').addEventListener('click', openCompose);
  var topbarReportBtn = document.getElementById('topbar-report-btn');
  if (topbarReportBtn) topbarReportBtn.addEventListener('click', openCompose);
  document.getElementById('dashboard-send-btn').addEventListener('click', openCompose);
  initHamburgerMenu();
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var lb = document.getElementById('lightbox-overlay');
    var rm = document.getElementById('report-modal-overlay');
    var ih = document.getElementById('install-hint-overlay');
    var da = document.getElementById('delete-accountant-overlay');
    if (lb && !lb.hidden) { closeLightbox(); }
    else if (rm && !rm.hidden) { closeReportModal(); }
    else if (ih && !ih.hidden) { closeInstallHint(); }
    else if (da && !da.hidden) { closeDeleteAccountantModal(); }
    else { closeHamburgerMenu(); }
  });

  /* Enter в полях входа/регистрации/отправки отчета — как нажатие на основную
     кнопку, без необходимости кликать по ней мышкой. */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var el = e.target;
    if (!el || el.tagName !== 'INPUT') return;
    if (['checkbox', 'radio', 'file', 'date'].indexOf(el.type) !== -1) return;

    if (el.closest('#screen-login')) {
      e.preventDefault();
      attemptLogin();
      return;
    }
    if (el.closest('.chat-compose')) {
      e.preventDefault();
      var submitBtn = document.getElementById('chat-submit');
      if (submitBtn && !submitBtn.disabled) submitChatCard();
      return;
    }
  });
});

function openDatePicker(evt) {
  var input = document.getElementById('chat-date');
  if (input.showPicker) {
    try { input.showPicker(); } catch (e) { input.focus(); }
  } else {
    input.focus();
  }
}

/* ---------- Установка сайта как приложения (иконка на рабочий стол/телефон) ----------
   На Android и на компьютере (Chrome/Edge) браузер сам присылает событие
   "beforeinstallprompt" — мы его запоминаем и по нажатию кнопки показываем
   стандартное окно установки. На iPhone/iPad (Safari) такого окна у браузеров
   нет вообще — там единственный способ показать картинку с инструкцией
   "Поделиться → На экран «Домой»". Если сайт уже установлен и открыт как
   приложение — кнопку нигде не показываем. */
var deferredInstallPrompt = null;
var UA = navigator.userAgent;
// iPad в "десктопном" режиме Safari представляется как Mac — отличаем его от
// настоящего компьютера по тому, что у него есть сенсорный экран.
var IS_IOS = (/iphone|ipad|ipod/i.test(UA) && !window.MSStream) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
var IS_MAC_SAFARI = /Macintosh/.test(UA) && !IS_IOS && /^((?!chrome|crios|edg|opr|android).)*safari/i.test(UA);

function isRunningStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function setInstallButtonsVisible(visible) {
  document.querySelectorAll('.install-app-btn').forEach(function (btn) { btn.hidden = !visible; });
}

function initInstallApp() {
  if (isRunningStandalone()) { return; }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredInstallPrompt = e;
    setInstallButtonsVisible(true);
  });

  window.addEventListener('appinstalled', function () {
    deferredInstallPrompt = null;
    setInstallButtonsVisible(false);
  });

  // У Safari (и на iPhone/iPad, и на Mac) события "beforeinstallprompt" не
  // бывает в принципе — показываем кнопку сразу, по нажатию откроется подсказка.
  if (IS_IOS || IS_MAC_SAFARI) { setInstallButtonsVisible(true); }
}

function installApp() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    deferredInstallPrompt.userChoice.then(function () { deferredInstallPrompt = null; });
    return;
  }
  var text;
  if (IS_IOS) {
    text = 'Нажмите на значок «Поделиться» внизу экрана в Safari (квадрат со стрелкой вверх), затем выберите «На экран «Домой»» и нажмите «Добавить». На рабочем столе появится иконка — сайт будет открываться как обычное приложение, без адресной строки.';
  } else if (IS_MAC_SAFARI) {
    text = 'В Safari на Mac откройте меню «Файл» (вверху экрана) и выберите «Добавить в Dock...». Эта функция есть в Safari, начиная с macOS Sonoma (14) — если такого пункта в меню нет, значит версия Safari старее, и остаётся открывать сайт как обычную вкладку в браузере, через закладку.';
  } else {
    text = 'Откройте меню браузера (обычно три точки в правом верхнем углу) и выберите пункт «Установить приложение» или «Добавить на главный экран».';
  }
  document.getElementById('install-hint-text').textContent = text;
  document.getElementById('install-hint-overlay').hidden = false;
}

function closeInstallHint() {
  document.getElementById('install-hint-overlay').hidden = true;
}

function closeInstallHintOverlay(evt) {
  if (evt.target.id === 'install-hint-overlay') closeInstallHint();
}

function formatDate(iso) {
  var parts = iso.split('-');
  return parts[2] + '.' + parts[1] + '.' + parts[0];
}

function escapeHtml(str) {
  var div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function togglePass(id, btn) {
  var input = document.getElementById(id);
  var showing = input.type === 'text';
  input.type = showing ? 'password' : 'text';
  btn.innerHTML = showing
    ? '<svg class="icon"><use href="#i-eye"/></svg>'
    : '<svg class="icon"><use href="#i-eye-off"/></svg>';
}

/* ---------- Смена пароля — и обязательная, и по желанию ----------
   Одна и та же модалка используется в двух случаях:
   1) Обязательная смена временного пароля — если руководитель/бухгалтер
      только что завёл аккаунт (временный пароль, см. routes-accountants.js
      и routes-reports.js POST /employees), сервер присылает
      mustChangePassword: true, и модалка показывается поверх кабинета сама,
      без возможности её закрыть, не сменив пароль (см. maybeForcePasswordChange,
      вызывается и сразу после входа, и после восстановления сессии при
      обновлении страницы).
   2) По желанию — ссылка "Сменить пароль" внизу бокового меню (есть у
      сотрудника, бухгалтера и руководителя), доступна в любой момент.
   passwordChangeForced запоминает, в каком из двух случаев открыта модалка
   сейчас — от этого зависят тексты и поведение кнопки "Отмена"/"Выйти". */
var passwordChangeForced = false;

function openPasswordChangeModal(forced) {
  var overlay = document.getElementById('change-password-overlay');
  if (!overlay) return;
  passwordChangeForced = forced;
  document.getElementById('cp-current').value = '';
  document.getElementById('cp-new').value = '';
  document.getElementById('cp-confirm').value = '';
  document.getElementById('cp-error').hidden = true;
  document.getElementById('cp-title').textContent = forced ? 'Задайте свой пароль' : 'Смена пароля';
  document.getElementById('cp-desc').textContent = forced
    ? 'Пароль, который вам передали, — временный. Задайте свой собственный, чтобы продолжить.'
    : 'Введите текущий пароль и новый, которым хотите его заменить.';
  document.getElementById('cp-current-label').textContent = forced ? 'Временный пароль' : 'Текущий пароль';
  document.getElementById('cp-current').placeholder = forced ? 'Пароль, который вам передали' : 'Ваш текущий пароль';
  document.getElementById('cp-cancel-btn').textContent = forced ? 'Выйти' : 'Отмена';
  overlay.hidden = false;
}

function maybeForcePasswordChange() {
  var overlay = document.getElementById('change-password-overlay');
  if (!overlay) return;
  if (CURRENT_USER && CURRENT_USER.mustChangePassword) {
    openPasswordChangeModal(true);
  } else {
    overlay.hidden = true;
  }
}

/* Принудительная смена (временный пароль) — нажатие "Выйти" выходит из
   аккаунта, так как оставлять человека в кабинете со старым временным
   паролем нельзя. Добровольная смена — просто закрывает модалку, ничего
   не меняя. */
function cancelPasswordChange() {
  document.getElementById('change-password-overlay').hidden = true;
  if (passwordChangeForced) doLogout();
}

function submitPasswordChange() {
  var current = document.getElementById('cp-current').value;
  var pass1 = document.getElementById('cp-new').value;
  var pass2 = document.getElementById('cp-confirm').value;
  var errorEl = document.getElementById('cp-error');
  var btn = document.getElementById('cp-submit-btn');

  if (!current) {
    errorEl.textContent = passwordChangeForced
      ? 'Введите временный пароль, который вам передали.'
      : 'Введите текущий пароль.';
    errorEl.hidden = false;
    return;
  }
  if (pass1.length < 6) {
    errorEl.textContent = 'Новый пароль должен быть не короче 6 символов.';
    errorEl.hidden = false;
    return;
  }
  if (pass1 !== pass2) {
    errorEl.textContent = 'Пароли не совпадают, проверьте ещё раз.';
    errorEl.hidden = false;
    return;
  }

  errorEl.hidden = true;
  btn.disabled = true;
  api('/api/auth/change-password', { method: 'POST', body: { currentPassword: current, newPassword: pass1 } })
    .then(function () {
      var wasVoluntary = !passwordChangeForced;
      CURRENT_USER.mustChangePassword = false;
      document.getElementById('change-password-overlay').hidden = true;
      if (wasVoluntary) window.alert('Пароль изменён.');
    })
    .catch(function (e) {
      errorEl.textContent = (e.data && e.data.error) || 'Не удалось сменить пароль, попробуйте ещё раз.';
      errorEl.hidden = false;
    })
    .then(function () { btn.disabled = false; });
}

/* ---------- Юридические лица компании ----------
   Два реальных юрлица, под которыми оформлены сотрудники (ОКПО получены от
   Алексея). Если появится третье — добавить сюда новой строкой; при
   регистрации/редактировании сотрудника можно также выбрать "Другое" и
   ввести название и ОКПО вручную (на случай, если список тут еще не
   обновили). ОКПО нужен для бланка АО-1 (строка "по ОКПО") — раньше там
   стояло "ЗАПОЛНИТЬ", теперь подставляется само. */
var LEGAL_ENTITIES = [
  { name: 'ООО «ВТР ЗиС»', okpo: '36874476' },
  { name: 'ООО «ЦОТ и ТБ»', okpo: '55814646' }
];

function legalEntityOkpoFor(name) {
  var found = LEGAL_ENTITIES.filter(function (e) { return e.name === name; })[0];
  return found ? found.okpo : '';
}

/* options-разметка для <select> юрлица + "Другое" в конце. selected — текущее
   название (если оно не входит в LEGAL_ENTITIES, выбирается "Другое"). */
function legalEntityOptionsHtml(selected) {
  var known = LEGAL_ENTITIES.some(function (e) { return e.name === selected; });
  var opts = '<option value="">Выберите юридическое лицо</option>' +
    LEGAL_ENTITIES.map(function (e) {
      return '<option value="' + escapeHtml(e.name) + '"' + (selected === e.name ? ' selected' : '') + '>' +
        escapeHtml(e.name) + ' (ОКПО ' + escapeHtml(e.okpo) + ')</option>';
    }).join('');
  opts += '<option value="__other__"' + (selected && !known ? ' selected' : '') + '>Другое (ввести вручную)</option>';
  return opts;
}

/* ---------- Статьи и категории ---------- */

/* Полный список статей — прислан клиентом (файл "Статьи с разделами.xlsx"),
   сгруппирован по разделам ровно так, как в его файле. Раздел определяет и
   подпись в выпадающем списке, и цвет/иконку в карточках отчета. */
var CATEGORY_GROUPS = {
  vozvrat_pokupatelu: { label: 'Возврат покупателю',                color: '--g-other',          soft: '--g-other-soft',          icon: 'i-other' },
  dds:                { label: 'ДДС',                                color: '--g-comms',          soft: '--g-comms-soft',          icon: 'i-other' },
  invest:             { label: 'Инвестиционные расходы',             color: '--g-rent',            soft: '--g-rent-soft',           icon: 'i-building' },
  commercial:         { label: 'Коммерческие расходы',                color: '--g-representation', soft: '--g-representation-soft', icon: 'i-gift' },
  indirect:           { label: 'Постоянные косвенные расходы',        color: '--g-living',          soft: '--g-living-soft',         icon: 'i-users' },
  direct:             { label: 'Прямые переменные расходы',           color: '--g-transport',       soft: '--g-transport-soft',      icon: 'i-truck' },
  financial:          { label: 'Финансовые расходы',                  color: '--g-supply',          soft: '--g-supply-soft',         icon: 'i-archive' },
  return_dds:         { label: 'ДДС',                                 color: '--g-logistics',       soft: '--g-logistics-soft',      icon: 'i-other' },
  vozvrat_income:     { label: 'Возврат',                              color: '--g-income',          soft: '--g-income-soft',         icon: 'i-income' },
  invest_income:      { label: 'Доход от инвестиционной деятельности',color: '--g-rent',            soft: '--g-rent-soft',           icon: 'i-building' },
  main_income:        { label: 'Доход от основной деятельности',      color: '--g-income',          soft: '--g-income-soft',         icon: 'i-income' },
  other_income:       { label: 'Прочие доходы',                       color: '--g-other',           soft: '--g-other-soft',          icon: 'i-other' },
  other:              { label: 'Прочее',                              color: '--g-other',           soft: '--g-other-soft',          icon: 'i-other' }
};

/* Два списка статей — по категории сотрудника (ИТР / АУП), присланы Ириной
   в файле "Статьи с разделами отдельно на сотрудников" (две колонки файла:
   левая — "сотрудники ауп", правая — "сотрудники ИТР"). Какой из двух
   списков показать — решает employeeCategory у залогиненного сотрудника
   (поле заполняется при регистрации, см. кабинет руководителя/бухгалтера).
   У бухгалтера/в выгрузках названия статей не меняются — это обычный текст,
   старые отчеты со старыми названиями статей остаются как есть, их никто
   не трогает задним числом, даже если список на выбор потом поменяется. */
var ITR_STATYA_SECTIONS = {
  expense: [
    { key: 'commercial', label: 'Коммерческие расходы', items: [
      'БГ вознагрождение', 'тендерные расходы (КР)'
    ] },
    { key: 'direct', label: 'Прямые переменные расходы (общепроизводственные)', items: [
      'Разнарабочие',
      'аренда автотранспорта (прямые)', 'аренда оборудования (прямые)', 'аренда помещения (прямые)',
      'аренда спецтехники (прямые)', 'вывоз и утилизация мусора', 'ГСМ (прямые)', 'доставка документов (прямые)',
      'доставка материалов (тмц)', 'доставка оборудования (мтр)', 'доставка сотрудников (прямые)',
      'Покупка инструмента', 'канцтовары, типография (прямые)', 'комиссия за переводы (прямые)',
      'конвертация (прямые)', 'материалы', 'непредвиденные расходы',
      'обучение (ОТ и тд и тп)', 'питание исполнителя', 'питание итр', 'покупка оборудования',
      'представительские расходы', 'премия подрядчика', 'проживание исполнителя', 'проживание ИТР',
      'ремонт автотранспорта', 'ремонт оборудования (прямые)', 'связь, интернет (прямые)',
      'Покупка снаряжения', 'Покупка спецодежды', 'ФОТ исполнитель (подрядчик)(прямые)',
      'ФОТ ИТР (подрядчик)', 'ФОТ ПТО (подрядчик)', 'ФОТ РП (подрядчик)', 'штрафы (прямые)'
    ] },
    { key: 'financial', label: 'Финансовые расходы', items: [
      '% кредиты, займы', '% по факторингу', 'БГ на обеспечение аванса', 'БГ на обеспечение гарантийных обязательств',
      'БГ на обеспечение исполнение договора', 'БГ на обеспечение тендера', 'перечисление под отчет',
      'получение БГ', 'пошлины'
    ] }
  ],
  income: [
    { key: 'vozvrat_income', label: 'Возврат', items: ['Возврат'] },
    { key: 'return_dds', label: 'ДДС', items: [
      'поступление подотчетных средств (ДДС)', 'кредит, займ', 'Возврат от поставщика'
    ] },
    { key: 'other_income', label: 'Прочие доходы', items: ['Прочее поступление'] }
  ]
};

var AUP_STATYA_SECTIONS = {
  expense: [
    { key: 'vozvrat_pokupatelu', label: 'Возврат покупателю', items: ['Возврат покупателю'] },
    { key: 'dds', label: 'ДДС', items: [
      'дивиденды', 'кредит, займ', 'обеспечение на ЭТП (ДДС)'
    ] },
    { key: 'invest', label: 'Инвестиционные расходы', items: [
      '% по лизингу', 'лизинг', 'НМА (расходы на нематериальные активы)', 'обучение', 'покупка мебели',
      'покупка недвижимости', 'покупка оборудования (на склад)', 'покупка оргтехники', 'покупка ПО',
      'покупка транспора'
    ] },
    { key: 'commercial', label: 'Коммерческие расходы', items: [
      'PR (КР)', 'аренда автотранспорта (КР)', 'БГ вознагрождение', 'выставка (КР)', 'ГСМ (КР)',
      'доставка сотрудников (КР)', 'маркетинг (реклама) (КР)', 'питание сотрудников (КР)',
      'представительские расходы (КР)', 'проживание сотрудника (КР)', 'тендерные расходы (КР)'
    ] },
    { key: 'indirect', label: 'Постоянные косвенные расходы (общехозяйственные, операционные, административные)', items: [
      'аренда офиса', 'аренда склада', 'аренда спецтехники', 'аренда транспорта', 'ГСМ для нужд офиса',
      'доставка документов', 'канцтовары, типография (косв)', 'консалтинг', 'консультация',
      'Подбор персонала', 'премия АУП', 'Программное обеспечение', 'Расходы на офис', 'ремонт оборудования',
      'ремонт транспорта', 'связь, интернет', 'ФОТ АУП', 'ФОТ исполнителя (подрядчика)'
    ] },
    { key: 'direct', label: 'Прямые переменные расходы (общепроизводственные)', items: [
      'Разнарабочие',
      'аренда автотранспорта (прямые)', 'аренда оборудования (прямые)', 'аренда помещения (прямые)',
      'аренда спецтехники (прямые)', 'вывоз и утилизация мусора', 'ГСМ (прямые)', 'доставка документов (прямые)',
      'доставка материалов (тмц)', 'доставка оборудования (мтр)', 'доставка сотрудников (прямые)',
      'Покупка инструмента', 'канцтовары, типография (прямые)', 'комиссия за переводы (прямые)',
      'конвертация (прямые)', 'материалы', 'непредвиденные расходы',
      'обучение (ОТ и тд и тп)', 'питание исполнителя', 'питание итр', 'покупка оборудования',
      'представительские расходы', 'премия подрядчика', 'проживание исполнителя', 'проживание ИТР',
      'ремонт автотранспорта', 'ремонт оборудования (прямые)', 'связь, интернет (прямые)',
      'Покупка снаряжения', 'Покупка спецодежды', 'ФОТ исполнитель (подрядчик)(прямые)',
      'ФОТ ИТР (подрядчик)', 'ФОТ ПТО (подрядчик)', 'ФОТ РП (подрядчик)', 'штрафы (прямые)'
    ] },
    { key: 'financial', label: 'Финансовые расходы', items: [
      '% кредиты, займы', '% по факторингу', 'БГ на обеспечение аванса', 'БГ на обеспечение гарантийных обязательств',
      'БГ на обеспечение исполнение договора', 'БГ на обеспечение тендера', 'взносы', 'комиссия за переводы',
      'конвертация', 'перечисление депозита', 'перечисление под отчет', 'получение БГ', 'пошлины',
      'расходы на оптимизацию (УУ)', 'РКО', 'страхование'
    ] }
  ],
  income: [
    { key: 'vozvrat_income', label: 'Возврат', items: ['Возврат'] },
    { key: 'return_dds', label: 'ДДС', items: [
      'возврат депозита', 'возврат обеспечения с ЭТП', 'поступление подотчетных средств (ДДС)',
      'займ от собственика', 'кредит, займ'
    ] },
    { key: 'invest_income', label: 'Доход от инвестиционной деятельности', items: [
      'доход от инвестиционной деятельности', 'доход от НМА', 'продажа активов'
    ] },
    { key: 'main_income', label: 'Доход от основной деятельности', items: [
      'доход от основной деятельности компании', 'аванс', 'Возврат от поставщика', 'оплата'
    ] },
    { key: 'other_income', label: 'Прочие доходы', items: [
      'прочие доходы', '% от депозита', 'Прочее поступление'
    ] }
  ]
};

/* ВНИМАНИЕ (на всякий случай, перепроверить с Ириной): в её же файле колонка
   "сотрудники ауп" на самом деле ОКАЗАЛАСЬ длиннее и подробнее (8 разделов:
   + Инвестиционные расходы, Налоги, Постоянные косвенные — которых нет у
   ИТР), чем колонка "сотрудники ИТР" (3 раздела). В голосовом сообщении
   Ирина говорила наоборот — "у АУП короче, у ИТР подробнее". Сопоставление
   ниже сделано буквально по названиям колонок в файле (как написано в самом
   файле), а не по тому, что сказано голосом — если это не то, что имелось
   в виду, поменять местами (AUP_STATYA_SECTIONS ↔ ITR_STATYA_SECTIONS в
   функции statyaSectionsFor ниже) — это правка на одну строку. */
function statyaSectionsFor(employeeCategory) {
  return employeeCategory === 'itr' ? ITR_STATYA_SECTIONS : AUP_STATYA_SECTIONS;
}

var STATYA_GROUP = {};
[ITR_STATYA_SECTIONS, AUP_STATYA_SECTIONS].forEach(function (sections) {
  Object.keys(sections).forEach(function (type) {
    sections[type].forEach(function (section) {
      section.items.forEach(function (statya) { STATYA_GROUP[statya] = section.key; });
    });
  });
});

function groupFor(statya, type) {
  var key = STATYA_GROUP[statya];
  if (!key) key = type === 'income' ? 'other_income' : 'other';
  return CATEGORY_GROUPS[key] || CATEGORY_GROUPS.other;
}

function catIconChip(group, size) {
  /* Правило по всему сайту: серая плашка, тонкая красная иконка. */
  return '<span class="cat-icon-chip">' +
    '<svg class="icon' + (size === 'sm' ? ' icon-sm' : '') + '"><use href="#' + group.icon + '"/></svg></span>';
}

/* ---------- Лента отчетов (состояние) ---------- */

var ICON_PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>';

var THREAD = [];      // {kind:'divider', label} | {kind:'user', ...report} | {kind:'bot', status, text}
var ALL_REPORTS = []; // список отчетов (своих — у сотрудника, всех по проекту — у бухгалтера/руководителя)
var activeComposeType = 'expense';
var advanceMode = false;
var editingId = null;

var MONTHS_RU = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
function dateDividerLabel(iso) {
  var parts = iso.split('-');
  return Number(parts[2]) + ' ' + MONTHS_RU[Number(parts[1]) - 1];
}

/* ---------- Дата/время ОТПРАВКИ отчета (а не дата самой операции) ----------
   В ленте "Отчетность" заголовок дня и время под карточкой — это когда
   сотрудник по факту отправил отчет (createdAt с сервера, часовой пояс —
   локальный, браузера), а не дата расхода/прихода, которую он указал в
   форме (dateIso) — та дата показывается отдельной строкой внутри самой
   карточки, как часть содержимого. */
function localDateKeyFromTimestamp(ts) {
  var d = new Date(ts);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function createdAtDividerLabel(ts) {
  var d = new Date(ts);
  return d.getDate() + ' ' + MONTHS_RU[d.getMonth()];
}
function formatTimeFromTimestamp(ts) {
  var d = new Date(ts);
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function addDivider(label) { THREAD.push({ kind: 'divider', label: label }); }
function addBot(status, text) { THREAD.push({ kind: 'bot', status: status, text: text }); }

function findReport(id) {
  for (var i = 0; i < THREAD.length; i++) {
    if (THREAD[i].kind === 'user' && THREAD[i].id === id) return THREAD[i];
  }
  return null;
}

function botTextFor(report) {
  var isExpense = report.type === 'expense';
  if (report.status === 'approved') {
    return isExpense ? 'Отчет согласован бухгалтером.' : 'Приход согласован бухгалтером.';
  }
  if (report.status === 'rejected') {
    return (isExpense ? 'Отчет отклонен бухгалтером.' : 'Приход отклонен бухгалтером.') +
      (report.reviewerComment ? ' Комментарий: ' + report.reviewerComment : '');
  }
  return isExpense ? 'Отчет принят и отправлен на проверку бухгалтеру.' : 'Приход принят и отправлен на проверку бухгалтеру.';
}

/* ---------- Загрузка данных кабинета сотрудника с сервера ---------- */

function buildThreadFromReports(list) {
  THREAD = [];
  // Порядок в ленте — по времени ОТПРАВКИ (createdAt), а не по дате операции,
  // которую человек указал в форме. Самый новый отчет — сверху (сразу под
  // формой отправки, без прокрутки), более старые — ниже, по просьбе
  // Алексея (раньше было наоборот, как в переписке, но тут это история
  // отчетов, а не чат, и листать вниз ради последнего неудобно).
  var sorted = list.slice().sort(function (a, b) {
    return new Date(b.createdAt) - new Date(a.createdAt);
  });
  var lastDateKey = null;
  sorted.forEach(function (r) {
    var key = localDateKeyFromTimestamp(r.createdAt);
    if (key !== lastDateKey) { addDivider(createdAtDividerLabel(r.createdAt)); lastDateKey = key; }
    THREAD.push(Object.assign({ kind: 'user' }, r));
    addBot(r.status, botTextFor(r));
  });
}

function loadEmployeeData() {
  return api('/api/reports/mine').then(function (data) {
    ALL_REPORTS = data.reports;
    buildThreadFromReports(data.reports);
    renderAll();
    renderBalance();
  });
}

/* ---------- Рендер чат-ленты ---------- */

function renderThread() {
  var thread = document.getElementById('chat-thread');
  thread.innerHTML = '';
  THREAD.forEach(function (entry) {
    if (entry.kind === 'divider') {
      var el = document.createElement('div');
      el.className = 'chat-date';
      el.textContent = entry.label;
      thread.appendChild(el);
    } else if (entry.kind === 'bot') {
      var wrap = document.createElement('div');
      wrap.className = 'msg msg-bot';
      var icon = entry.status === 'pending' ? '⏳' : entry.status === 'approved' ? '✅' : '⚠️';
      wrap.innerHTML =
        '<div class="msg-avatar">А</div>' +
        '<div class="msg-bubble msg-bubble-' + entry.status + '">' + icon + ' ' + escapeHtml(entry.text) + '</div>';
      thread.appendChild(wrap);
    } else {
      thread.appendChild(renderReportCard(entry));
    }
  });
}

function renderReportCard(report) {
  var group = groupFor(report.statya, report.type);
  var wrap = document.createElement('div');
  wrap.className = 'msg msg-user';
  var card = document.createElement('div');
  card.className = 'msg-card';
  var editable = report.status !== 'approved';
  var typeLabel = report.isAdvance ? 'Поступление под отчет' : report.type === 'expense' ? 'Отчет по расходу' : 'Приход';
  card.innerHTML =
    (editable ? '<button class="msg-card-edit" type="button" onclick="startEditReport(\'' + report.id + '\')" aria-label="Редактировать">' + ICON_PENCIL + '</button>' : '') +
    '<div class="msg-card-head">' + catIconChip(group, 'sm') +
      '<div><div class="msg-card-type">' + typeLabel + ' №' + report.reportNo + '</div></div>' +
    '</div>' +
    (report.isAdvance ? '' : '<div class="msg-card-title">' + escapeHtml(report.statya) + '</div>') +
    '<div class="msg-card-sum">' + report.sum.toLocaleString('ru-RU') + ' ₽</div>' +
    '<div class="msg-card-comment">Дата операции: ' + formatDate(report.dateIso) + '</div>' +
    (!report.isAdvance && report.contractor ? '<div class="msg-card-comment">Контрагент: ' + escapeHtml(report.contractor) + '</div>' : '') +
    (report.comment ? '<div class="msg-card-comment">' + escapeHtml(report.comment) + '</div>' : '') +
    '<div class="msg-time">' + formatTimeFromTimestamp(report.createdAt) + '</div>';
  wrap.appendChild(card);
  return wrap;
}

/* Теперь самый новый отчет сверху ленты, поэтому "прокрутить к последнему"
   значит прокрутить к началу, а не к концу (имя функции оставлено прежним,
   чтобы не переписывать все вызовы). */
function scrollChatToBottom() {
  var thread = document.getElementById('chat-thread');
  thread.scrollTop = 0;
}

/* ---------- Компоновка формы ---------- */

function populateStatyaSelect(type) {
  var employeeCategory = CURRENT_USER ? CURRENT_USER.employeeCategory : 'aup';
  var sections = statyaSectionsFor(employeeCategory)[type] || [];
  var sel = document.getElementById('chat-statya');
  sel.innerHTML = '<option>Выберите статью</option>' + sections.map(function (section) {
    return '<optgroup label="' + escapeHtml(section.label) + '">' +
      section.items.map(function (s) { return '<option>' + escapeHtml(s) + '</option>'; }).join('') +
      '</optgroup>';
  }).join('');
}

/* ---------- Выбор проекта при отправке отчета ----------
   Сотрудник может работать сразу на нескольких проектах (основной —
   CURRENT_USER.projectCode, остальные — CURRENT_USER.additionalProjects,
   см. routes-auth.js). Если проект всего один — выпадающий список скрыт
   (показывать нечего), но значение в нём всё равно выставлено — его и
   отправляем на сервер вместе с отчетом (см. submitChatCard/submitAdvanceCard). */
function availableProjects() {
  var list = [];
  if (CURRENT_USER && CURRENT_USER.projectCode) {
    list.push({ code: CURRENT_USER.projectCode, customer: CURRENT_USER.projectCustomer });
  }
  (CURRENT_USER && CURRENT_USER.additionalProjects || []).forEach(function (p) {
    list.push({ code: p.projectCode, customer: p.projectCustomer });
  });
  return list;
}

function renderProjectSelect() {
  var field = document.getElementById('chat-project-field');
  var sel = document.getElementById('chat-project');
  if (!field || !sel) return;
  var projects = availableProjects();
  field.hidden = projects.length < 2;
  sel.innerHTML = projects.map(function (p) {
    var label = p.customer ? p.code + ' — ' + p.customer : p.code;
    return '<option value="' + escapeHtml(p.code) + '">' + escapeHtml(label) + '</option>';
  }).join('');
}

/* "Поступление под отчет" — не отдельная вкладка, а флажок внутри вкладки
   "Отправить приход" (см. index.html, #chat-advance-toggle-wrap): когда он
   включен — без статьи (своя фиксированная статья ставится на сервере), без
   контрагента и без обязательного файла — только сумма, дата и необязательный
   комментарий. Деньги зачтутся в остаток сотрудника только после того, как
   бухгалтер одобрит эту заявку (см. PATCH /api/reports/:id/decision). */
function activateComposeTab(type) {
  activeComposeType = type;
  document.getElementById('chat-tab-expense').classList.toggle('active', type === 'expense');
  document.getElementById('chat-tab-income').classList.toggle('active', type === 'income');
  document.getElementById('chat-advance-toggle-wrap').hidden = type !== 'income';
  document.getElementById('chat-advance-toggle').checked = false;
  advanceMode = false;
  document.getElementById('chat-advance-hint').hidden = true;
  document.getElementById('chat-statya-field').hidden = false;
  document.getElementById('chat-contractor-field').hidden = false;
  document.getElementById('chat-attach-wrap').hidden = false;
  var projectSel = document.getElementById('chat-project');
  if (projectSel) projectSel.selectedIndex = 0;
  populateStatyaSelect(type);
}

/* Флажок "Это поступление под отчет" внутри вкладки "Отправить приход" —
   включает/выключает упрощенный режим (см. комментарий выше). */
function toggleAdvanceMode() {
  advanceMode = document.getElementById('chat-advance-toggle').checked;
  document.getElementById('chat-advance-hint').hidden = !advanceMode;
  document.getElementById('chat-statya-field').hidden = advanceMode;
  document.getElementById('chat-contractor-field').hidden = advanceMode;
  document.getElementById('chat-attach-wrap').hidden = advanceMode;
  checkChatForm();
}

var ACCEPTED_FILE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
var selectedFiles = [];
var keepExistingAttachment = false;

/* Дата операции должна быть строго в пределах ТЕКУЩЕГО календарного месяца
   (по названию, а не "последние 30 дней") — например, 1 октября нельзя
   выбрать 29 сентября, а 1 ноября сразу можно выбрать 1 ноября. Поэтому
   у календаря одновременно два ограничения: min — первое число текущего
   месяца, max — сегодняшний день (в будущее всё равно нельзя). Пересчитываем
   заново при каждом открытии формы, т.к. "сегодня"/"текущий месяц" со
   временем меняются, а страница может оставаться открытой долго. */
function limitChatDateToToday() {
  var el = document.getElementById('chat-date');
  if (!el) return;
  var now = new Date();
  el.max = isoDate(now);
  el.min = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-01';
}

function resetComposeFields() {
  limitChatDateToToday();
  document.getElementById('chat-statya').selectedIndex = 0;
  document.getElementById('chat-sum').value = '';
  document.getElementById('chat-date').value = '';
  document.getElementById('chat-contractor').value = '';
  document.getElementById('chat-comment').value = '';
  document.getElementById('chat-file').value = '';
  selectedFiles = [];
  keepExistingAttachment = false;
  document.getElementById('chat-attach').classList.remove('attached');
  document.getElementById('chat-attach-label').textContent = activeComposeType === 'expense' ? 'Прикрепить чек' : 'Прикрепить документ';
  var attachHintEl = document.getElementById('chat-attach-hint');
  if (attachHintEl) attachHintEl.hidden = false;
  renderFilePreviews();
}

function checkAdvanceForm() {
  var sum = document.getElementById('chat-sum').value;
  var date = document.getElementById('chat-date').value;
  var currentMonth = isoDate(new Date()).slice(0, 7);
  var dateOk = date !== '' && date <= isoDate(new Date()) && date.slice(0, 7) === currentMonth;
  document.getElementById('chat-submit').disabled = !(sum !== '' && Number(sum) > 0 && dateOk);
}

function setComposeType(type) {
  editingId = null;
  document.getElementById('chat-submit').textContent = 'Отправить';
  document.getElementById('chat-cancel-edit').hidden = true;
  activateComposeTab(type);
  resetComposeFields();
  checkChatForm();
}

function checkChatForm() {
  if (activeComposeType === 'income' && advanceMode) { checkAdvanceForm(); return; }
  var statya = document.getElementById('chat-statya').value;
  var sum = document.getElementById('chat-sum').value;
  var date = document.getElementById('chat-date').value;
  var contractor = document.getElementById('chat-contractor').value.trim();
  var hasFile = selectedFiles.length > 0 || keepExistingAttachment;
  var currentMonth = isoDate(new Date()).slice(0, 7);
  var dateOk = date !== '' && date <= isoDate(new Date()) && date.slice(0, 7) === currentMonth;
  // Чек (файл) для расхода больше не обязателен технически — бывает оплата
  // наличными/неофициально, без документа. Кнопку не блокируем даже без файла;
  // явное подтверждение при отправке — см. submitChatCard(). Для прихода
  // (кроме "поступления под отчет", см. checkAdvanceForm выше) документ
  // всё ещё обязателен, как раньше.
  var fileOk = hasFile || activeComposeType === 'expense';
  var valid = statya && statya.indexOf('Выберите') !== 0 && sum !== '' && Number(sum) > 0 && dateOk && contractor !== '' && fileOk;
  document.getElementById('chat-submit').disabled = !valid;
}

function updateAttachLabel() {
  var btn = document.getElementById('chat-attach');
  var label = document.getElementById('chat-attach-label');
  var hint = document.getElementById('chat-attach-hint');
  var baseLabel = activeComposeType === 'expense' ? 'чек' : 'документ';
  if (selectedFiles.length) {
    btn.classList.add('attached');
    if (hint) hint.hidden = true;
    label.textContent = selectedFiles.length === 1 ? selectedFiles[0].name : selectedFiles.length + ' файла прикреплено';
  } else if (keepExistingAttachment) {
    btn.classList.add('attached');
    if (hint) hint.hidden = true;
    label.textContent = (activeComposeType === 'expense' ? 'Чек' : 'Документ') + ' уже прикреплен (нажмите, чтобы заменить)';
  } else {
    btn.classList.remove('attached');
    if (hint) hint.hidden = false;
    label.textContent = 'Прикрепить ' + baseLabel;
  }
}

function filePreviewIcon(file) {
  if (file.type === 'application/pdf') {
    return '<div class="file-preview-pdf"><svg class="icon"><use href="#i-file"/></svg><span>PDF</span></div>';
  }
  return '';
}

function renderFilePreviews() {
  var wrap = document.getElementById('chat-file-previews');
  if (!wrap) return;
  wrap.innerHTML = selectedFiles.map(function (file, idx) {
    var inner;
    if (file.type === 'application/pdf') {
      inner = filePreviewIcon(file);
    } else {
      inner = '<img src="' + URL.createObjectURL(file) + '" alt="">';
    }
    return '<div class="file-preview-item">' + inner +
      '<button type="button" class="file-preview-remove" onclick="removeSelectedFile(' + idx + ')" aria-label="Удалить файл">' +
      '<svg class="icon"><use href="#i-close"/></svg></button></div>';
  }).join('');
}

function removeSelectedFile(idx) {
  selectedFiles.splice(idx, 1);
  updateAttachLabel();
  renderFilePreviews();
  checkChatForm();
}

function handleChatFile(input) {
  var files = input.files ? Array.prototype.slice.call(input.files) : [];
  var accepted = files.filter(function (f) { return ACCEPTED_FILE_TYPES.indexOf(f.type) !== -1; });
  var rejectedCount = files.length - accepted.length;
  selectedFiles = selectedFiles.concat(accepted);
  input.value = '';
  if (rejectedCount > 0) {
    window.alert('Можно загружать только файлы PNG, JPEG, WebP и PDF. ' + rejectedCount + ' файл(а) пропущено.');
  }
  updateAttachLabel();
  renderFilePreviews();
  checkChatForm();
}

function startEditReport(id) {
  var report = findReport(id);
  if (!report) return;
  editingId = id;
  activateComposeTab(report.isAdvance ? 'income' : report.type);
  limitChatDateToToday();
  document.getElementById('chat-sum').value = report.sum;
  document.getElementById('chat-date').value = report.dateIso;
  document.getElementById('chat-comment').value = report.comment;
  if (report.isAdvance) {
    document.getElementById('chat-advance-toggle').checked = true;
    toggleAdvanceMode();
  } else {
    document.getElementById('chat-statya').value = report.statya;
    document.getElementById('chat-contractor').value = report.contractor || '';
    document.getElementById('chat-file').value = '';
    selectedFiles = [];
    keepExistingAttachment = !!(report.files && report.files.length);
    renderFilePreviews();
    updateAttachLabel();
  }

  document.getElementById('chat-submit').textContent = 'Сохранить изменения';
  document.getElementById('chat-cancel-edit').hidden = false;
  checkChatForm();
  showView('report');
  document.querySelector('.chat-compose').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function cancelEditReport() {
  setComposeType(activeComposeType);
}

function uploadSelectedFiles() {
  if (!selectedFiles.length) return Promise.resolve([]);
  var form = new FormData();
  selectedFiles.forEach(function (f) { form.append('files', f); });
  return api('/api/uploads', { method: 'POST', body: form }).then(function (data) {
    return data.files.map(function (f) { return f.id; });
  });
}

function submitAdvanceCard() {
  var sumEl = document.getElementById('chat-sum');
  var dateEl = document.getElementById('chat-date');
  var commentEl = document.getElementById('chat-comment');
  var submitBtn = document.getElementById('chat-submit');

  var sum = Number(sumEl.value);
  var comment = commentEl.value.trim();
  if (!sum || !dateEl.value) { return; }
  if (dateEl.value > isoDate(new Date())) {
    window.alert('Дата не может быть в будущем.');
    return;
  }
  var dateIso = dateEl.value;
  var editingReport = editingId ? findReport(editingId) : null;

  submitBtn.disabled = true;

  if (editingReport) {
    api('/api/reports/' + editingReport.id, {
      method: 'PATCH',
      body: { sum: sum, dateIso: dateIso, comment: comment },
    })
      .then(function () { return loadEmployeeData(); })
      .then(function () { setComposeType('income'); })
      .catch(function (e) { window.alert(e.message || 'Не удалось сохранить изменения'); })
      .then(function () { submitBtn.disabled = false; });
    return;
  }

  var projectSel = document.getElementById('chat-project');
  api('/api/reports', {
    method: 'POST',
    body: { isAdvance: true, sum: sum, dateIso: dateIso, comment: comment, projectCode: projectSel ? projectSel.value : undefined },
  })
    .then(function () { return loadEmployeeData(); })
    .then(function () {
      resetComposeFields();
      checkChatForm();
      scrollChatToBottom();
    })
    .catch(function (e) { window.alert(e.message || 'Не удалось отправить заявку'); })
    .then(function () { submitBtn.disabled = false; });
}

function submitChatCard() {
  if (activeComposeType === 'income' && advanceMode) { submitAdvanceCard(); return; }
  var statyaEl = document.getElementById('chat-statya');
  var sumEl = document.getElementById('chat-sum');
  var dateEl = document.getElementById('chat-date');
  var contractorEl = document.getElementById('chat-contractor');
  var commentEl = document.getElementById('chat-comment');
  var submitBtn = document.getElementById('chat-submit');

  var statya = statyaEl.value;
  var sum = Number(sumEl.value);
  var contractor = contractorEl.value.trim();
  var comment = commentEl.value.trim();
  if (!statya || statya.indexOf('Выберите') === 0 || !sum || !dateEl.value || !contractor) { return; }
  if (dateEl.value > isoDate(new Date())) {
    window.alert('Дата отчета не может быть в будущем.');
    return;
  }

  var editingReport = editingId ? findReport(editingId) : null;
  var hasFile = selectedFiles.length > 0 || keepExistingAttachment;
  if (!hasFile) {
    // Для расхода разрешаем отправку без чека (неофициальная/наличная оплата),
    // но только после явного подтверждения — чтобы не отправляли случайно,
    // забыв прикрепить чек. Для прихода файл остаётся обязательным.
    var confirmedNoFile = activeComposeType === 'expense'
      && window.confirm('Вы уверены, что хотите отправить без чека?');
    if (!confirmedNoFile) { return; }
  }
  var dateIso = dateEl.value;

  submitBtn.disabled = true;

  if (editingReport) {
    api('/api/reports/' + editingReport.id, {
      method: 'PATCH',
      body: { statya: statya, sum: sum, dateIso: dateIso, contractor: contractor, comment: comment },
    })
      .then(function () { return loadEmployeeData(); })
      .then(function () { setComposeType(activeComposeType); })
      .catch(function (e) { window.alert(e.message || 'Не удалось сохранить изменения'); })
      .then(function () { submitBtn.disabled = false; });
    return;
  }

  var reportProjectSel = document.getElementById('chat-project');
  uploadSelectedFiles()
    .then(function (fileIds) {
      return api('/api/reports', {
        method: 'POST',
        body: {
          type: activeComposeType, statya: statya, sum: sum, dateIso: dateIso, contractor: contractor, comment: comment, fileIds: fileIds,
          projectCode: reportProjectSel ? reportProjectSel.value : undefined,
        },
      });
    })
    .then(function () { return loadEmployeeData(); })
    .then(function () {
      resetComposeFields();
      checkChatForm();
      scrollChatToBottom();
    })
    .catch(function (e) { window.alert(e.message || 'Не удалось отправить отчет'); })
    .then(function () { submitBtn.disabled = false; });
}

/* ---------- Дашборд: статистика ---------- */

function reports() {
  return THREAD.filter(function (e) { return e.kind === 'user'; });
}

function fmtSum(n) { return Math.round(n).toLocaleString('ru-RU'); }

/* ---------- Остаток (сальдо) на главной странице сотрудника ----------
   Раньше сотрудник сам вручную вписывал, сколько ему выдали на руки (поле
   "Сколько выдали на руки" + кнопка "Сохранить"). Теперь так делать нельзя —
   это поле убрали совсем. "Выдано" теперь считается само, из его же
   отправленных отчетов прихода (type === 'income'), точно так же, как
   "потрачено" уже считалось из отчетов расхода — по всем отчетам, независимо
   от статуса проверки (деньги по факту уже получены/потрачены в момент
   отправки отчета, проверка бухгалтера это задним числом не отменяет). */
function renderBalance() {
  var card = document.getElementById('balance-card');
  if (!card) return;
  var advance = reports().filter(function (r) { return r.type === 'income'; })
    .reduce(function (acc, r) { return acc + r.sum; }, 0);
  var spent = reports().filter(function (r) { return r.type === 'expense'; })
    .reduce(function (acc, r) { return acc + r.sum; }, 0);
  var remain = advance - spent;
  document.getElementById('balance-advance').textContent = fmtSum(advance) + ' ₽';
  document.getElementById('balance-spent').textContent = fmtSum(spent) + ' ₽';
  var remainEl = document.getElementById('balance-remain');
  remainEl.textContent = fmtSum(remain) + ' ₽';
  remainEl.classList.toggle('balance-negative', remain < 0);
}

function renderStats() {
  var all = reports();
  var totalSum = 0, pendingSum = 0, pendingCount = 0, approvedSum = 0, approvedCount = 0, rejectedSum = 0, rejectedCount = 0;
  all.forEach(function (r) {
    totalSum += r.sum;
    if (r.status === 'pending') { pendingSum += r.sum; pendingCount++; }
    if (r.status === 'approved') { approvedSum += r.sum; approvedCount++; }
    if (r.status === 'rejected') { rejectedSum += r.sum; rejectedCount++; }
  });
  document.getElementById('stat-total-sum').textContent = fmtSum(totalSum);
  document.getElementById('stat-total-count').textContent = all.length + (all.length === 1 ? ' отчет' : ' отчетов');
  document.getElementById('stat-pending-sum').textContent = fmtSum(pendingSum);
  document.getElementById('stat-pending-count').textContent = pendingCount + ' шт.';
  document.getElementById('stat-approved-sum').textContent = fmtSum(approvedSum);
  document.getElementById('stat-approved-count').textContent = approvedCount + ' шт.';
  document.getElementById('stat-rejected-sum').textContent = fmtSum(rejectedSum);
  document.getElementById('stat-rejected-count').textContent = rejectedCount + ' шт.';
}

function renderProportion() {
  var bar = document.getElementById('proportion-bar');
  var legend = document.getElementById('proportion-legend');
  var countEl = document.getElementById('hero-count');
  var expenseReports = reports().filter(function (r) { return r.type === 'expense' && r.status !== 'rejected'; });

  countEl.textContent = expenseReports.length + (expenseReports.length === 1 ? ' операция' : ' операций');

  if (!expenseReports.length) {
    bar.innerHTML = '';
    legend.innerHTML = '<span class="proportion-empty">Пока нет принятых отчетов по расходам.</span>';
    return;
  }

  var totals = {};
  var order = [];
  expenseReports.forEach(function (r) {
    var group = groupFor(r.statya, r.type);
    var key = group.label;
    if (!totals[key]) { totals[key] = { sum: 0, group: group }; order.push(key); }
    totals[key].sum += r.sum;
  });
  var grand = order.reduce(function (acc, k) { return acc + totals[k].sum; }, 0);
  order.sort(function (a, b) { return totals[b].sum - totals[a].sum; });

  bar.innerHTML = order.map(function (k) {
    var pct = (totals[k].sum / grand) * 100;
    return '<span style="width:' + pct.toFixed(2) + '%;--seg-color:var(' + totals[k].group.color + ')"></span>';
  }).join('');

  legend.innerHTML = order.map(function (k) {
    var pct = Math.round((totals[k].sum / grand) * 100);
    return '<span class="leg-item"><span class="leg-dot" style="--seg-color:var(' + totals[k].group.color + ')"></span>' + escapeHtml(k) + ' · ' + pct + '%</span>';
  }).join('');
}

function renderRecent() {
  var list = document.getElementById('recent-list');
  var all = reports().slice().reverse().slice(0, 6);
  if (!all.length) {
    list.innerHTML = '<div class="recent-empty">Отчетов пока нет — отправьте первый в разделе «Отчетность».</div>';
    return;
  }
  list.innerHTML = all.map(function (r) {
    var group = groupFor(r.statya, r.type);
    var isRejected = r.status === 'rejected';
    var statusHtml = isRejected
      ? '<span class="recent-status-badge recent-status-rejected">Отклонено</span>'
      : (r.status === 'pending' ? 'На проверке' : 'Одобрено');
    var reasonHtml = (isRejected && r.reviewerComment)
      ? '<div class="recent-reject-reason"><span class="review-comment-label">Комментарий от бухгалтера:</span> ' + escapeHtml(r.reviewerComment) + '</div>'
      : '';
    var sign = r.type === 'income' ? '+' : '−';
    return '<div class="recent-row" onclick="openReportModal(\'' + r.id + '\')">' + catIconChip(group) +
      '<div class="recent-info"><div class="recent-title">' + escapeHtml(r.statya) + '</div>' +
      '<div class="recent-meta">' + formatDate(r.dateIso) + ' | ' + statusHtml + '</div>' +
      '<div class="recent-meta">Отчет №' + r.reportNo + '</div>' +
      reasonHtml +
      '</div>' +
      '<div class="recent-amount' + (r.type === 'income' ? ' is-income' : '') + '">' + sign + fmtSum(r.sum) + ' ₽</div></div>';
  }).join('');
}

/* ========================================================================
   Модалка с деталями отчета (кабинет сотрудника) — открывается кликом по
   строке "Последние отчеты" на дашборде.
   ========================================================================== */

function reportDetailBodyHtml(r) {
  var group = groupFor(r.statya, r.type);
  var sign = r.type === 'income' ? '+' : '−';
  var typeLabel = (r.type === 'expense' ? 'Отчет по расходу' : 'Приход') + ' №' + r.reportNo;
  var filesHtml = (r.files && r.files.length)
    ? '<div class="review-attachments">' + r.files.map(attachmentThumbHtml).join('') + '</div>'
    : '<div class="review-files-empty">Без вложения</div>';
  var statusBadge = r.status === 'rejected'
    ? '<span class="recent-status-badge recent-status-rejected">Отклонено</span>'
    : '<span class="status-pill status-pill-' + r.status + '">' + reportStatusLabel(r.status) + '</span>';
  var reasonHtml = (r.status === 'rejected' && r.reviewerComment)
    ? '<div class="modal-reject-reason"><span class="review-comment-label">Комментарий от бухгалтера:</span> ' + escapeHtml(r.reviewerComment) + '</div>'
    : '';
  var editable = r.status !== 'approved';
  return (
    '<div class="msg-card-head">' + catIconChip(group) + '<div><div class="msg-card-type">' + typeLabel + '</div></div></div>' +
    '<div class="review-title" style="margin-top:8px">' + escapeHtml(r.statya) + '</div>' +
    '<div class="review-meta" style="margin:4px 0 10px">Дата: ' + formatDate(r.dateIso) + '</div>' +
    '<div class="review-sum' + (r.type === 'income' ? ' is-income' : '') + '" style="margin-bottom:10px">' + sign + fmtSum(r.sum) + ' ₽</div>' +
    statusBadge +
    (r.contractor ? '<div class="review-comment" style="margin-top:12px"><span class="review-comment-label">Контрагент:</span> ' + escapeHtml(r.contractor) + '</div>' : '') +
    (r.comment ? '<div class="review-comment" style="margin-top:12px"><span class="review-comment-label">Комментарий:</span> ' + escapeHtml(r.comment) + '</div>' : '') +
    reasonHtml +
    filesHtml +
    (editable ? '<button class="btn-primary modal-edit-btn" type="button" onclick="editFromModal(\'' + r.id + '\')">Редактировать и отправить заново</button>' : '')
  );
}

function openReportModal(id) {
  var r = findReport(id);
  if (!r) return;
  document.getElementById('report-modal-body').innerHTML = reportDetailBodyHtml(r);
  document.getElementById('report-modal-overlay').hidden = false;
}

function closeReportModal() {
  document.getElementById('report-modal-overlay').hidden = true;
  document.getElementById('report-modal-body').innerHTML = '';
}

function closeReportModalOverlay(evt) {
  if (evt.target.id === 'report-modal-overlay') closeReportModal();
}

function editFromModal(id) {
  closeReportModal();
  showView('report');
  startEditReport(id);
}

function renderAll() {
  renderThread();
  renderStats();
  renderProportion();
  renderRecent();
}

/* ========================================================================
   Кабинет бухгалтера
   ========================================================================== */

var buhFilter = 'all';
var buhEmployeeFilter = 'all'; // 'all' или id сотрудника — фильтр по сотруднику в "Все отчеты"
var buhQueueEmployeeFilter = 'all'; // 'all' или id сотрудника — фильтр по сотруднику в "На проверке"
var expandedReviewIds = {}; // id -> true — отчеты в "Все отчеты", развёрнутые кликом для проверки/правки решения
var BUH_EMPLOYEES = []; // список сотрудников проекта — для страницы "Выгрузка отчетов" и фильтров по сотруднику

function findAnyReport(id) {
  for (var i = 0; i < ALL_REPORTS.length; i++) {
    if (ALL_REPORTS[i].id === id) return ALL_REPORTS[i];
  }
  return null;
}

function buhPending() {
  return ALL_REPORTS.filter(function (r) { return r.status === 'pending'; });
}

function reportStatusLabel(status) {
  return status === 'pending' ? 'На проверке' : status === 'approved' ? 'Одобрено' : 'Отклонено';
}

function renderBuhStats() {
  var pendingSum = 0, pendingCount = 0, approvedSum = 0, approvedCount = 0, rejectedSum = 0, rejectedCount = 0;
  var employees = {};
  ALL_REPORTS.forEach(function (r) {
    employees[r.employee] = true;
    if (r.status === 'pending') { pendingSum += r.sum; pendingCount++; }
    if (r.status === 'approved') { approvedSum += r.sum; approvedCount++; }
    if (r.status === 'rejected') { rejectedSum += r.sum; rejectedCount++; }
  });
  document.getElementById('buh-stat-pending-sum').textContent = fmtSum(pendingSum);
  document.getElementById('buh-stat-pending-count').textContent = pendingCount + (pendingCount === 1 ? ' отчет' : ' отчетов');
  document.getElementById('buh-stat-approved-sum').textContent = fmtSum(approvedSum);
  document.getElementById('buh-stat-approved-count').textContent = approvedCount + ' шт.';
  document.getElementById('buh-stat-rejected-sum').textContent = fmtSum(rejectedSum);
  document.getElementById('buh-stat-rejected-count').textContent = rejectedCount + ' шт.';
  document.getElementById('buh-stat-employees').textContent = Object.keys(employees).length;
}

function attachmentThumbHtml(file) {
  var safeUrl = escapeHtml(file.url);
  var safeName = escapeHtml(file.name);
  if (file.type === 'pdf') {
    return '<button type="button" class="review-attach-thumb review-attach-thumb-pdf" data-url="' + safeUrl + '" data-kind="pdf" data-name="' + safeName + '" onclick="openLightboxFromEl(this)" title="' + safeName + '">' +
      '<svg class="icon"><use href="#i-file"/></svg><span>PDF</span></button>';
  }
  return '<button type="button" class="review-attach-thumb" data-url="' + safeUrl + '" data-kind="image" data-name="' + safeName + '" onclick="openLightboxFromEl(this)" title="' + safeName + '">' +
    '<img src="' + file.url + '" alt="' + safeName + '"></button>';
}

/* ---------- Просмотр вложения (лайтбокс) ----------
   Открываем файл во встроенном окне поверх страницы вместо перехода в новую
   вкладку: target="_blank" на относительные/blob-ссылки ненадёжен внутри
   встроенной (iframe) версии сайта — там такая навигация блокируется. */
function openLightboxFromEl(el) {
  openLightbox({ url: el.dataset.url, kind: el.dataset.kind, name: el.dataset.name });
}

function openLightbox(file) {
  var body = document.getElementById('lightbox-body');
  if (file.kind === 'pdf') {
    body.innerHTML =
      '<iframe class="lightbox-pdf" src="' + file.url + '" title="' + escapeHtml(file.name) + '"></iframe>' +
      '<a class="text-link lightbox-fallback" href="' + file.url + '" target="_blank" rel="noopener">Открыть в новой вкладке</a>';
  } else {
    body.innerHTML = '<img class="lightbox-img" src="' + file.url + '" alt="' + escapeHtml(file.name) + '">';
  }
  document.getElementById('lightbox-overlay').hidden = false;
}

function closeLightbox() {
  document.getElementById('lightbox-overlay').hidden = true;
  document.getElementById('lightbox-body').innerHTML = '';
}

function closeLightboxOverlay(evt) {
  if (evt.target.id === 'lightbox-overlay') closeLightbox();
}

function reviewCardHtml(r, opts) {
  var group = groupFor(r.statya, r.type);
  var sign = r.type === 'income' ? '+' : '−';
  var typeLabel = r.type === 'expense' ? 'Отчет по расходу' : 'Приход';
  /* В очереди и в "Все отчеты" одна и та же запись может отрисовываться одновременно
     (разные <section>, просто один из них скрыт) — различаем id контекстом (queue/all),
     чтобы не дублировать id в документе. */
  var context = (opts && opts.context) || 'queue';
  var domId = context + '-' + r.id;
  /* В "На проверке" кнопки решения видны всегда; в "Все отчеты" — только после клика
     по карточке (или по ссылке "Редактировать"), чтобы можно было поправить любое,
     уже принятое, решение. */
  var showActions = context === 'queue' ? true : !!expandedReviewIds[r.id];
  var clickToExpand = context === 'all' && !showActions;

  var filesHtml = (r.files && r.files.length)
    ? '<div class="review-attachments">' + r.files.map(attachmentThumbHtml).join('') + '</div>'
    : '<div class="review-files-empty">Без вложения</div>';

  var reviewerCommentHtml = (r.status !== 'pending' && r.reviewerComment)
    ? '<div class="review-comment review-reviewer-comment"><span class="review-comment-label">Комментарий бухгалтера:</span> ' + escapeHtml(r.reviewerComment) + '</div>'
    : '';

  var statusArea;
  if (showActions) {
    statusArea =
      '<div class="review-actions" id="review-actions-' + domId + '">' +
        '<button class="btn-reject" type="button" onclick="startReject(\'' + r.id + '\',\'' + domId + '\')">Отклонить</button>' +
        '<button class="btn-approve" type="button" onclick="accountantApprove(\'' + r.id + '\')">Одобрить</button>' +
      '</div>' +
      (context === 'all' ? '<button class="text-link review-collapse" type="button" onclick="collapseReview(\'' + r.id + '\')">Свернуть</button>' : '');
  } else {
    statusArea =
      '<div class="status-pill status-pill-' + r.status + '">' + reportStatusLabel(r.status) + '</div>' +
      (context === 'all' ? '<button class="text-link review-edit-link" type="button">Редактировать</button>' : '');
  }

  return '<div class="review-card' + (clickToExpand ? ' review-card-clickable' : '') + '" id="review-' + domId + '"' +
      (clickToExpand ? ' onclick="toggleReviewExpand(\'' + r.id + '\', event)"' : '') + '>' +
    '<div class="review-head">' +
      '<div class="review-employee">' + escapeHtml(r.employee) + '</div>' +
      '<div class="review-meta">Дата: ' + formatDate(r.dateIso) + '</div>' +
    '</div>' +
    '<div class="review-body">' +
      '<div class="msg-card-head">' + catIconChip(group, 'sm') +
        '<div><div class="msg-card-type">' + typeLabel + ' №' + r.reportNo + '</div></div></div>' +
      '<div class="review-title">' + escapeHtml(r.statya) + '</div>' +
      '<div class="review-sum' + (r.type === 'income' ? ' is-income' : '') + '">' + sign + fmtSum(r.sum) + ' ₽</div>' +
      (r.contractor ? '<div class="review-comment"><span class="review-comment-label">Контрагент:</span> ' + escapeHtml(r.contractor) + '</div>' : '') +
      (r.comment ? '<div class="review-comment"><span class="review-comment-label">Комментарий:</span> ' + escapeHtml(r.comment) + '</div>' : '') +
      reviewerCommentHtml +
      filesHtml +
    '</div>' +
    statusArea +
  '</div>';
}

/* Клик по свёрнутой карточке в "Все отчеты" разворачивает кнопки решения —
   кроме клика по вложению (там своё действие — открыть лайтбокс). */
function toggleReviewExpand(id, evt) {
  if (evt && evt.target && evt.target.closest && evt.target.closest('.review-attach-thumb')) return;
  if (expandedReviewIds[id]) { delete expandedReviewIds[id]; } else { expandedReviewIds[id] = true; }
  renderBuhAllList();
}

function collapseReview(id) {
  delete expandedReviewIds[id];
  renderBuhAllList();
}

function renderBuhDashboardQueue() {
  var wrap = document.getElementById('buh-dashboard-queue');
  var items = buhPending().slice(0, 5);
  if (!items.length) {
    wrap.innerHTML = '<div class="recent-empty">Нет отчетов, ожидающих проверки.</div>';
    return;
  }
  wrap.innerHTML = items.map(function (r) {
    var group = groupFor(r.statya, r.type);
    return '<div class="recent-row" onclick="showView(\'buh-queue\')">' + catIconChip(group) +
      '<div class="recent-info"><div class="recent-title">' + escapeHtml(r.employee) + ' · ' + escapeHtml(r.statya) + '</div>' +
      '<div class="recent-meta">' + formatDate(r.dateIso) + ' | На проверке</div>' +
      '<div class="recent-meta">Отчет по расходу №' + r.reportNo + '</div></div>' +
      '<div class="recent-amount">' + fmtSum(r.sum) + ' ₽</div></div>';
  }).join('');
}

function setBuhQueueEmployeeFilter(employeeId) {
  buhQueueEmployeeFilter = employeeId;
  renderBuhQueue();
}

function renderBuhQueue() {
  renderBuhEmployeeFilterOptions();
  var wrap = document.getElementById('buh-queue-list');
  var items = buhPending();
  if (buhQueueEmployeeFilter !== 'all') {
    items = items.filter(function (r) { return r.employeeId === buhQueueEmployeeFilter; });
  }
  if (!items.length) {
    wrap.innerHTML = '<div class="recent-empty">' +
      (buhQueueEmployeeFilter !== 'all' ? 'У этого сотрудника нет отчетов на проверке.' : 'Все отчеты проверены — очередь пуста.') +
      '</div>';
    return;
  }
  wrap.innerHTML = items.map(function (r) { return reviewCardHtml(r, { context: 'queue' }); }).join('');
}

function setBuhFilter(filter) {
  buhFilter = filter;
  var order = ['all', 'pending', 'approved', 'rejected'];
  document.querySelectorAll('#view-buh-all .tab').forEach(function (el, idx) {
    el.classList.toggle('active', order[idx] === filter);
  });
  renderBuhAllList();
}

function setBuhEmployeeFilter(employeeId) {
  buhEmployeeFilter = employeeId;
  renderBuhAllList();
}

/* Список сотрудников в select-ах "Сотрудник" (в "На проверке" и в "Все
   отчеты") берём из BUH_EMPLOYEES (уже загружен для страницы "Выгрузка
   отчетов") — просто перерисовываем select, если он ещё пустой или
   отличается по составу. */
function fillEmployeeFilterSelect(selectId) {
  var sel = document.getElementById(selectId);
  if (!sel || !BUH_EMPLOYEES.length) return;
  if (sel.options.length - 1 === BUH_EMPLOYEES.length) return; // уже заполнен
  var current = sel.value || 'all';
  sel.innerHTML = '<option value="all">Все сотрудники</option>' +
    BUH_EMPLOYEES.map(function (emp) {
      return '<option value="' + emp.id + '">' + escapeHtml(emp.fullName) + '</option>';
    }).join('');
  sel.value = current;
}

function renderBuhEmployeeFilterOptions() {
  fillEmployeeFilterSelect('buh-all-employee-filter');
  fillEmployeeFilterSelect('buh-queue-employee-filter');
}

function renderBuhAllList() {
  renderBuhEmployeeFilterOptions();
  var wrap = document.getElementById('buh-all-list');
  var items = ALL_REPORTS.slice().sort(function (a, b) { return b.dateIso.localeCompare(a.dateIso); });
  if (buhFilter !== 'all') items = items.filter(function (r) { return r.status === buhFilter; });
  if (buhEmployeeFilter !== 'all') items = items.filter(function (r) { return r.employeeId === buhEmployeeFilter; });
  if (!items.length) {
    wrap.innerHTML = '<div class="recent-empty">Отчетов нет.</div>';
    return;
  }
  wrap.innerHTML = items.map(function (r) { return reviewCardHtml(r, { context: 'all' }); }).join('');
}

function loadBuhData() {
  return api('/api/reports').then(function (data) {
    ALL_REPORTS = data.reports.map(function (r) {
      return Object.assign({}, r, {
        employeeId: r.employee ? r.employee.id : null,
        employee: r.employee ? r.employee.fullName : '—',
      });
    });
    renderBuhAll();
  });
}

/* ---------- Выгрузка в Excel для управленческого учета (кабинет бухгалтера) ---------- */

function pad2(n) { return n < 10 ? '0' + n : '' + n; }
function isoDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

/* Поля периода остаются пустыми, пока бухгалтер сам их не выберет — пустой
   период на сервере (routes-reports.js, /export) означает "за всё время".
   Раньше тут автоматически подставлялся период "с начала этого месяца по
   сегодня", из-за чего выгрузка по сотруднику со старыми (например,
   перенесенными с прошлого хостинга) отчетами на первый взгляд выглядела
   пустой — хотя отчеты были, просто вне этого месяца. */
function initExportDates() {}

/* Список сотрудников для страницы "Выгрузка отчетов" — один раз при входе
   в кабинет бухгалтера (список почти не меняется, перезагружать не нужно). */
function loadBuhExportEmployees() {
  return api('/api/reports/employees').then(function (data) {
    BUH_EMPLOYEES = data.employees || [];
    renderBuhExportList();
    renderBuhEmployeeFilterOptions(); // чтобы select-фильтры по сотруднику ("На проверке" и "Все отчеты") заполнились
    renderBuhAllList();
    renderBuhEmployeeList(); // вкладка "Сотрудники"
  }).catch(function () { /* страница просто останется пустой, не критично */ });
}

/* Сбросить пароль сотруднику — на случай, если временный пароль при
   регистрации потерялся/не был передан (он показывается только один раз,
   см. addEmployeeFromForm) и сотрудник не может зайти вообще никак, чтобы
   сменить его самостоятельно. Выдаёт новый временный пароль тем же способом,
   что и при регистрации — его снова нужно передать сотруднику лично, а он
   при следующем входе будет обязан сразу задать свой собственный. */
function resetEmpPassword(id) {
  if (!window.confirm('Старый пароль сотрудника перестанет работать — понадобится новый. Продолжить?')) return;
  api('/api/reports/employees/' + id + '/reset-password', { method: 'POST' })
    .then(function (data) {
      window.alert(
        'Новый временный пароль: ' + data.tempPassword +
        '\n\nСообщите его сотруднику лично (телефон, мессенджер) — после входа он должен будет сразу задать свой собственный пароль. Этот пароль больше нигде не показывается, сохраните его сейчас, если нужно.'
      );
    })
    .catch(function (e) { window.alert(e.message || 'Не удалось сбросить пароль'); });
}

/* Удаление сотрудника — если у него уже есть отправленные отчеты, сервер
   НЕ удаляет его насовсем (иначе вместе с ним пропали бы и все его отчеты —
   они ссылаются на employee_id, см. schema.sql), а просто скрывает из
   списков и закрывает вход; если отчетов нет вообще (завели по ошибке/для
   теста) — удаляется окончательно. Какой из двух вариантов сработал, видно
   из ответа сервера (data.mode), заранее мы этого не знаем. */
function deleteEmployee(id) {
  var emp = BUH_EMPLOYEES.concat(RUK_EMPLOYEES).find(function (e) { return e.id === id; });
  var name = emp ? emp.fullName : '';
  if (!window.confirm(
    'Удалить сотрудника' + (name ? ' ' + name : '') + '?\n\n' +
    'Если у него уже есть отправленные отчеты — они никуда не денутся, сотрудник просто будет скрыт из списка и не сможет войти. ' +
    'Если отчетов ещё не было — удалится полностью.'
  )) return;
  api('/api/reports/employees/' + id, { method: 'DELETE' })
    .then(function (data) {
      window.alert(data.mode === 'deactivated'
        ? 'У сотрудника уже были отчеты, поэтому его не стали удалять совсем — он скрыт из списка и не сможет войти, а его отчеты остались как были.'
        : 'Сотрудник удалён.');
      return reloadEmployeesForCurrentRole();
    })
    .catch(function (e) { window.alert(e.message || 'Не удалось удалить сотрудника'); });
}

var empEditOpenId = null; // id сотрудника, у которого сейчас открыта форма "Проект/юрлицо"

function renderBuhExportList() {
  var wrap = document.getElementById('buh-export-list');
  if (!wrap) return;
  if (!BUH_EMPLOYEES.length) {
    wrap.innerHTML = '<div class="recent-empty">В проекте пока нет ни одного сотрудника.</div>';
    return;
  }
  wrap.innerHTML = BUH_EMPLOYEES.map(function (emp) {
    var meta = [emp.projectCode, emp.legalEntity].filter(Boolean).join(' · ');
    var isEditing = empEditOpenId === emp.id;
    var row = '<div class="export-emp-row">' +
      '<span class="export-emp-icon"><svg class="icon"><use href="#i-users"/></svg></span>' +
      '<div class="export-emp-info"><div class="export-emp-name">' + escapeHtml(emp.fullName || '—') + '</div>' +
        (meta ? '<div class="export-emp-meta">' + escapeHtml(meta) + '</div>' : '') +
        extraProjectsMetaHtml(emp) +
      '</div>' +
      '<div class="export-emp-actions">' +
        '<button class="btn-uo" type="button" onclick="downloadExport(\'' + emp.id + '\')">УО</button>' +
        '<button class="btn-ao1" type="button" onclick="downloadAo1(\'' + emp.id + '\')">АО-1</button>' +
        /* Пока форма редактирования открыта — эта кнопка не показывается:
           иначе повторное нажатие по ней молча закрывало форму и стирало
           всё введённое, не сохранив (это и было причиной бага "данные
           сбрасываются после сохранения" — на самом деле не сохранялись
           вообще). Закрыть/сохранить теперь можно только явными кнопками
           "Отмена"/"Сохранить" внутри самой формы. */
        (isEditing ? '' : '<button class="btn-ao1" type="button" onclick="toggleEmpEdit(\'' + emp.id + '\')">Проект/юрлицо</button>') +
        (isEditing ? '' : '<button class="btn-ao1" type="button" onclick="resetEmpPassword(\'' + emp.id + '\')">Сбросить пароль</button>') +
        (isEditing ? '' : '<button class="ruk-delete-btn" type="button" onclick="deleteEmployee(\'' + emp.id + '\')" aria-label="Удалить сотрудника"><svg class="icon icon-sm"><use href="#i-close"/></svg></button>') +
      '</div></div>';
    var editForm = isEditing ? empEditFormHtml(emp, 'exp') : '';
    return row + editForm;
  }).join('');
}

/* Форма смены проекта/юрлица/заказчика у сотрудника — открывается под его
   строкой по кнопке "Проект/юрлицо". Пароль и почту сотрудника здесь не
   трогаем вообще, меняются только эти три поля.

   ВАЖНО про "scope": один и тот же сотрудник может одновременно присутствовать
   в разметке НЕСКОЛЬКИХ списков сразу (например, в кабинете бухгалтера —
   и в "Выгрузке отчетов", и в "Сотрудниках" — оба списка отрисовываются в
   DOM всегда, просто показывается то одна вкладка, то другая). Раньше id
   полей формы строились только из emp.id, поэтому при открытой форме в DOM
   оказывалось ДВА элемента с одинаковым id — document.getElementById брал
   всегда первый (скрытый, непросмотренный пользователем), и сохранялось
   именно то, что было в НЕМ, то есть старые значения. Из-за этого изменения
   "не сохранялись", хотя запрос на сервер уходил и отвечал успехом. Теперь
   каждый список передаёт свой уникальный "scope" ('exp' / 'buh' / 'ruk'),
   и все id в форме становятся уникальными во всём документе. */
function empEditFormHtml(emp, scope) {
  var p = scope + '-' + emp.id;
  return '<div class="emp-edit-form" id="emp-edit-' + p + '" data-original-project="' + escapeHtml(emp.projectCode || '') + '">' +
    '<div class="emp-edit-note">Отправленные ранее отчеты сотрудника не изменятся — поменяется только то, куда будут попадать его будущие отчеты.</div>' +
    '<div class="field"><label>Шифр проекта</label><input id="emp-edit-project-' + p + '" type="text" value="' + escapeHtml(emp.projectCode || '') + '"></div>' +
    '<div class="field"><label>Заказчик по проекту</label><input id="emp-edit-customer-' + p + '" type="text" value="' + escapeHtml(emp.projectCustomer || '') + '"></div>' +
    '<div class="field"><label>Дополнительные проекты</label>' +
      '<div class="extra-projects-list" id="emp-edit-extra-projects-' + p + '">' +
        (emp.additionalProjects || []).map(function (ep) { return extraProjectRowHtml(ep.projectCode, ep.projectCustomer); }).join('') +
      '</div>' +
      '<button class="text-link" type="button" onclick="addExtraProjectRow(\'emp-edit-extra-projects-' + p + '\')">' +
        '<svg class="icon icon-sm"><use href="#i-plus"/></svg>Добавить проект</button>' +
    '</div>' +
    '<div class="field"><label>Юридическое лицо</label>' +
      '<div class="select-wrap"><select id="emp-edit-legal-' + p + '" onchange="onEmpEditLegalChange(\'' + emp.id + '\', \'' + scope + '\')">' +
        legalEntityOptionsHtml(emp.legalEntity) +
      '</select><svg class="icon icon-sm select-chevron"><use href="#i-chevron"/></svg></div>' +
    '</div>' +
    '<div class="field" id="emp-edit-legal-other-wrap-' + p + '"' + (LEGAL_ENTITIES.some(function (e) { return e.name === emp.legalEntity; }) || !emp.legalEntity ? ' hidden' : '') + '>' +
      '<label>Название юрлица (вручную)</label><input id="emp-edit-legal-other-' + p + '" type="text" value="' + escapeHtml(LEGAL_ENTITIES.some(function (e) { return e.name === emp.legalEntity; }) ? '' : (emp.legalEntity || '')) + '">' +
    '</div>' +
    '<div class="field"><label>ОКПО (для бланка АО-1)</label><input id="emp-edit-okpo-' + p + '" type="text" value="' + escapeHtml(emp.legalEntityOkpo || '') + '"></div>' +
    '<div class="field"><label>Категория</label>' +
      '<div class="select-wrap"><select id="emp-edit-category-' + p + '">' +
        '<option value="aup"' + (emp.employeeCategory !== 'itr' ? ' selected' : '') + '>АУП</option>' +
        '<option value="itr"' + (emp.employeeCategory === 'itr' ? ' selected' : '') + '>ИТР</option>' +
      '</select><svg class="icon icon-sm select-chevron"><use href="#i-chevron"/></svg></div>' +
    '</div>' +
    '<div class="emp-edit-actions">' +
      '<button class="text-link" type="button" onclick="toggleEmpEdit(\'' + emp.id + '\')">Отмена</button>' +
      '<button class="btn-save-confirm" type="button" onclick="saveEmpEdit(\'' + emp.id + '\', \'' + scope + '\')">Сохранить</button>' +
    '</div></div>';
}

/* При выборе известного юрлица в форме редактирования — поле ОКПО
   подставляется само (но остаётся редактируемым вручную, если нужно). */
function onEmpEditLegalChange(employeeId, scope) {
  var p = scope + '-' + employeeId;
  var sel = document.getElementById('emp-edit-legal-' + p);
  var otherWrap = document.getElementById('emp-edit-legal-other-wrap-' + p);
  var isOther = sel.value === '__other__';
  otherWrap.hidden = !isOther;
  if (!isOther && sel.value) {
    document.getElementById('emp-edit-okpo-' + p).value = legalEntityOkpoFor(sel.value);
  }
}

function toggleEmpEdit(employeeId) {
  empEditOpenId = empEditOpenId === employeeId ? null : employeeId;
  renderBuhExportList();
  renderBuhEmployeeList();
  renderRukEmployeeList();
}

function reloadEmployeesForCurrentRole() {
  if (CURRENT_USER && CURRENT_USER.role === 'ruk') return loadRukEmployees();
  return loadBuhExportEmployees();
}

function saveEmpEdit(employeeId, scope) {
  var p = scope + '-' + employeeId;
  var projectCode = document.getElementById('emp-edit-project-' + p).value.trim();
  var projectCustomer = document.getElementById('emp-edit-customer-' + p).value.trim();
  var legalSel = document.getElementById('emp-edit-legal-' + p).value;
  var legalEntity = legalSel === '__other__'
    ? document.getElementById('emp-edit-legal-other-' + p).value.trim()
    : legalSel;
  var legalEntityOkpo = document.getElementById('emp-edit-okpo-' + p).value.trim();
  var employeeCategory = document.getElementById('emp-edit-category-' + p).value;
  if (!projectCode) {
    window.alert('Укажите шифр проекта');
    return;
  }
  /* Было: искали "исходный" шифр проекта поиском по BUH_EMPLOYEES — но этот
     список пуст/не обновлён в кабинете руководителя (там свой, RUK_EMPLOYEES),
     поэтому для руководителя сравнение иногда работало некорректно. Теперь
     исходный шифр проекта читаем прямо из формы (проставлен туда при её
     открытии, см. empEditFormHtml) — так надёжнее и не зависит от роли. */
  var originalProjectCode = document.getElementById('emp-edit-' + p).getAttribute('data-original-project') || '';
  var movingToOtherProject = originalProjectCode !== projectCode;
  if (movingToOtherProject && !window.confirm(
    'Сотрудник перестанет отображаться у вас в кабинете и перейдет в проект "' + projectCode + '". ' +
    'Проверьте, что в этом проекте уже заведен бухгалтер в разделе «Бухгалтеры» — иначе его будущие отчеты ' +
    'некому будет проверять. Продолжить?'
  )) {
    /* Явно сообщаем, что ничего не сохранилось — иначе непонятно, почему
       форма просто закрылась/осталась как была. */
    window.alert('Изменения не сохранены — перевод в другой проект отменён.');
    return;
  }
  var additionalProjects = collectExtraProjects('emp-edit-extra-projects-' + p);
  var saveBtn = document.querySelector('#emp-edit-' + p + ' .btn-save-confirm');
  if (saveBtn) saveBtn.disabled = true;
  api('/api/reports/employees/' + employeeId, {
    method: 'PATCH',
    body: { projectCode: projectCode, projectCustomer: projectCustomer, legalEntity: legalEntity, legalEntityOkpo: legalEntityOkpo, employeeCategory: employeeCategory, additionalProjects: additionalProjects },
  })
    .then(function () {
      empEditOpenId = null;
      return reloadEmployeesForCurrentRole();
    })
    .then(function () { window.alert('Сохранено.'); })
    .catch(function (e) {
      if (saveBtn) saveBtn.disabled = false;
      window.alert(e.message || 'Не удалось сохранить изменения');
    });
}

/* Выгрузка Excel (управленческий учет) по одному сотруднику — общей выгрузки
   по всем сотрудникам сразу нет (решили не делать, это усложнение). */
function downloadExport(employeeId) {
  if (!employeeId) return;
  var from = document.getElementById('export-from').value;
  var to = document.getElementById('export-to').value;
  var params = ['employeeId=' + encodeURIComponent(employeeId)];
  if (from) params.push('from=' + encodeURIComponent(from));
  if (to) params.push('to=' + encodeURIComponent(to));
  window.location.href = '/api/reports/export?' + params.join('&');
}

/* Официальный бланк АО-1 по одному сотруднику за выбранный период —
   тот же общий период сверху страницы, что и для "УО". */
function downloadAo1(employeeId) {
  if (!employeeId) return;
  var from = document.getElementById('export-from').value;
  var to = document.getElementById('export-to').value;
  var params = ['employeeId=' + encodeURIComponent(employeeId)];
  if (from) params.push('from=' + encodeURIComponent(from));
  if (to) params.push('to=' + encodeURIComponent(to));
  window.location.href = '/api/reports/ao1?' + params.join('&');
}

/* ---------- Сотрудник: скачать свой отчет ОДДС (раздел "Архив") ----------
   Та же выгрузка, что у бухгалтера, но только по своим отчетам — период
   необязателен, пустые поля значат "за всё время". */
function downloadMyExport() {
  var fromEl = document.getElementById('my-export-from');
  var toEl = document.getElementById('my-export-to');
  var from = fromEl ? fromEl.value : '';
  var to = toEl ? toEl.value : '';
  var params = [];
  if (from) params.push('from=' + encodeURIComponent(from));
  if (to) params.push('to=' + encodeURIComponent(to));
  window.location.href = '/api/reports/export/mine' + (params.length ? '?' + params.join('&') : '');
}

function renderBuhAll() {
  renderBuhStats();
  renderBuhDashboardQueue();
  renderBuhQueue();
  renderBuhAllList();
}

function applyDecision(id, status, comment) {
  delete expandedReviewIds[id]; // после решения сворачиваем карточку обратно к плашке статуса
  return api('/api/reports/' + id + '/decision', { method: 'PATCH', body: { status: status, reviewerComment: comment || '' } })
    .then(function () { return loadBuhData(); })
    .catch(function (e) { window.alert(e.message || 'Не удалось сохранить решение'); });
}

function accountantApprove(id) {
  applyDecision(id, 'approved', '');
}

function startReject(id, domId) {
  var actionsEl = document.getElementById('review-actions-' + domId);
  if (!actionsEl) return;
  var report = findAnyReport(id);
  var prefill = (report && report.status === 'rejected' && report.reviewerComment) ? escapeHtml(report.reviewerComment) : '';
  actionsEl.outerHTML =
    '<div class="reject-form" id="review-actions-' + domId + '">' +
      '<textarea id="reject-comment-' + domId + '" placeholder="Причина отклонения (обязательно)" rows="2">' + prefill + '</textarea>' +
      '<div class="reject-form-actions">' +
        '<button class="text-link" type="button" onclick="cancelReject()">Отмена</button>' +
        '<button class="btn-reject-confirm" type="button" onclick="confirmReject(\'' + id + '\',\'' + domId + '\')">Подтвердить отклонение</button>' +
      '</div>' +
    '</div>';
}

function cancelReject() {
  renderBuhAll();
}

function confirmReject(id, domId) {
  var ta = document.getElementById('reject-comment-' + domId);
  var comment = ta ? ta.value.trim() : '';
  if (!comment) { ta.focus(); return; }
  applyDecision(id, 'rejected', comment);
}

/* ========================================================================
   Кабинет руководителя — управление бухгалтерами
   Только почта и шифр проекта, к которому привязан бухгалтер: пароль
   бухгалтер при необходимости сбрасывает сам, руководителю он не нужен и
   не показывается — ни здесь, ни где-либо ещё в приложении.
   ========================================================================== */

var ACCOUNTANTS = [];

function loadRukData() {
  return api('/api/accountants').then(function (data) {
    ACCOUNTANTS = data.accountants;
    renderRukAll();
  });
}

function renderRukStats() {
  document.getElementById('ruk-stat-count').textContent = ACCOUNTANTS.length;
  var codes = {};
  ACCOUNTANTS.forEach(function (a) { if (a.projectCode) codes[a.projectCode] = true; });
  document.getElementById('ruk-stat-projects').textContent = Object.keys(codes).length;
}

/* Открытая форма редактирования доп. проектов бухгалтера (id или null) —
   та же идея, что empEditOpenId у сотрудников, см. toggleEmpEdit. */
var accEditOpenId = null;

function toggleAccEdit(id) {
  accEditOpenId = accEditOpenId === id ? null : id;
  renderRukList();
}

/* Почта меняется сразу своей кнопкой (см. changeAccEmail) — это логин
   бухгалтера, поэтому отдельно от "Сохранить" ниже, у которой своё
   подтверждение. "Сохранить" сохраняет только дополнительные проекты. */
function accEditFormHtml(acc) {
  return '<div class="emp-edit-form" id="acc-edit-' + acc.id + '">' +
    '<div class="field"><label>Почта для входа</label>' +
      '<div class="acc-email-row">' +
        '<input type="email" id="acc-edit-email-' + acc.id + '" value="' + escapeHtml(acc.email) + '">' +
        '<button class="btn-ao1" type="button" onclick="changeAccEmail(\'' + acc.id + '\')">Изменить почту</button>' +
      '</div>' +
    '</div>' +
    '<div class="field"><label>Дополнительные проекты</label>' +
      '<div class="extra-projects-list" id="acc-edit-extra-projects-' + acc.id + '">' +
        (acc.additionalProjects || []).map(function (ep) { return extraProjectRowHtml(ep.projectCode, ep.projectCustomer); }).join('') +
      '</div>' +
      '<button class="text-link" type="button" onclick="addExtraProjectRow(\'acc-edit-extra-projects-' + acc.id + '\')">' +
        '<svg class="icon icon-sm"><use href="#i-plus"/></svg>Добавить проект</button>' +
    '</div>' +
    '<div class="emp-edit-actions">' +
      '<button class="btn-ghost-cancel" type="button" onclick="toggleAccEdit(\'' + acc.id + '\')">Отмена</button>' +
      '<button class="btn-save-confirm" type="button" onclick="saveAccEdit(\'' + acc.id + '\')">Сохранить проекты</button>' +
    '</div>' +
  '</div>';
}

function changeAccEmail(id) {
  var input = document.getElementById('acc-edit-email-' + id);
  var newEmail = input ? input.value.trim() : '';
  if (!newEmail) { window.alert('Укажите почту.'); return; }
  if (!window.confirm('Бухгалтер будет входить под новой почтой (' + newEmail + ') с тем же паролем, что и раньше. Продолжить?')) return;
  var btn = input.closest('.acc-email-row') ? input.closest('.acc-email-row').querySelector('button') : null;
  if (btn) btn.disabled = true;
  api('/api/accountants/' + id + '/email', { method: 'PATCH', body: { email: newEmail } })
    .then(function () {
      window.alert('Почта изменена. Сообщите бухгалтеру новый адрес для входа — пароль остался прежним.');
      return loadRukData();
    })
    .catch(function (e) {
      window.alert(e.message || 'Не удалось изменить почту');
      if (btn) btn.disabled = false;
    });
}

function saveAccEdit(id) {
  var additionalProjects = collectExtraProjects('acc-edit-extra-projects-' + id);
  var saveBtn = document.querySelector('#acc-edit-' + id + ' .btn-save-confirm');
  if (saveBtn) saveBtn.disabled = true;
  api('/api/accountants/' + id, { method: 'PATCH', body: { additionalProjects: additionalProjects } })
    .then(function () {
      accEditOpenId = null;
      return loadRukData();
    })
    .catch(function (e) {
      window.alert(e.message || 'Не удалось сохранить проекты');
      if (saveBtn) saveBtn.disabled = false;
    });
}

function renderRukList() {
  var wrap = document.getElementById('ruk-list');
  if (!ACCOUNTANTS.length) {
    wrap.innerHTML = '<div class="recent-empty">Бухгалтеров пока нет — добавьте первого выше.</div>';
    return;
  }
  wrap.innerHTML = ACCOUNTANTS.map(function (a) {
    var isEditing = accEditOpenId === a.id;
    var row = '<div class="ruk-row">' +
      '<span class="cat-icon-chip"><svg class="icon"><use href="#i-users"/></svg></span>' +
      '<div class="recent-info">' +
        '<div class="recent-title">' + escapeHtml(a.email) + '</div>' +
        '<div class="recent-meta">Проект: ' + escapeHtml(a.projectCode || '—') + '</div>' +
        extraProjectsMetaHtml(a) +
      '</div>' +
      (isEditing ? '' : '<button class="btn-ao1" type="button" onclick="toggleAccEdit(\'' + a.id + '\')">Доп. проекты</button>') +
      '<button class="ruk-delete-btn" type="button" onclick="deleteAccountant(\'' + a.id + '\')" aria-label="Удалить бухгалтера">' +
        '<svg class="icon icon-sm"><use href="#i-close"/></svg>' +
      '</button>' +
    '</div>';
    return row + (isEditing ? accEditFormHtml(a) : '');
  }).join('');
}

function renderRukAll() {
  renderRukStats();
  renderRukList();
}

function checkRukForm() {
  var mail = document.getElementById('ruk-new-mail').value.trim().toLowerCase();
  var code = document.getElementById('ruk-new-code').value.trim();
  var errorEl = document.getElementById('ruk-form-error');
  var validMail = mail.indexOf('@') > 0 && mail.lastIndexOf('.') > mail.indexOf('@');
  var duplicate = mail !== '' && ACCOUNTANTS.some(function (a) { return a.email === mail; });
  errorEl.hidden = !duplicate;
  document.getElementById('ruk-add-btn').disabled = !(validMail && code !== '' && !duplicate);
}

function addAccountantFromForm() {
  var mailEl = document.getElementById('ruk-new-mail');
  var codeEl = document.getElementById('ruk-new-code');
  var mail = mailEl.value.trim().toLowerCase();
  var code = codeEl.value.trim();
  var additionalProjects = collectExtraProjects('ruk-new-extra-projects');
  if (!mail || !code) return;
  var btn = document.getElementById('ruk-add-btn');
  btn.disabled = true;
  api('/api/accountants', { method: 'POST', body: { email: mail, projectCode: code, additionalProjects: additionalProjects } })
    .then(function (data) {
      mailEl.value = '';
      codeEl.value = '';
      var extraWrap = document.getElementById('ruk-new-extra-projects');
      if (extraWrap) extraWrap.innerHTML = '';
      document.getElementById('ruk-form-error').hidden = true;
      window.alert(
        'Бухгалтер добавлен.\n\nВременный пароль: ' + data.tempPassword +
        '\n\nСообщите его бухгалтеру лично (телефон, мессенджер) — после первого входа он должен сменить пароль сам. Этот пароль больше нигде не показывается, сохраните его сейчас, если нужно.'
      );
      return loadRukData();
    })
    .catch(function (e) { window.alert(e.message || 'Не удалось добавить бухгалтера'); })
    .then(function () { btn.disabled = false; });
}

/* Удаление бухгалтера теперь идёт через окно подтверждения (а не сразу по
   нажатию на крестик) — чтобы нельзя было удалить бухгалтера случайно. */
var deleteAccountantPendingId = null;

function deleteAccountant(id) {
  var acc = ACCOUNTANTS.find(function (a) { return a.id === id; });
  deleteAccountantPendingId = id;
  document.getElementById('delete-accountant-text').textContent =
    'Вы удаляете бухгалтера ' + (acc ? acc.email : '') + '. Это действие нельзя отменить.';
  document.getElementById('delete-accountant-overlay').hidden = false;
}

function closeDeleteAccountantModal() {
  document.getElementById('delete-accountant-overlay').hidden = true;
  deleteAccountantPendingId = null;
}

function closeDeleteAccountantOverlay(e) {
  if (e.target.id === 'delete-accountant-overlay') closeDeleteAccountantModal();
}

function confirmDeleteAccountant() {
  if (!deleteAccountantPendingId) return;
  var id = deleteAccountantPendingId;
  var btn = document.getElementById('delete-accountant-confirm-btn');
  btn.disabled = true;
  api('/api/accountants/' + id, { method: 'DELETE' })
    .then(function () {
      closeDeleteAccountantModal();
      return loadRukData();
    })
    .catch(function (e) { window.alert(e.message || 'Не удалось удалить бухгалтера'); })
    .then(function () { btn.disabled = false; });
}

/* ========================================================================
   Регистрация сотрудников (кабинет руководителя — вкладка "Сотрудники",
   и кабинет бухгалтера — вкладка "Сотрудники").
   Раньше сотрудник мог зарегистрироваться сам с главного экрана входа —
   теперь эта возможность убрана, завести сотрудника может только
   руководитель (в любой проект) или бухгалтер (только в свой собственный
   проект — поле проекта в его форме не показывается, подставляется само
   на сервере). Поля формы одинаковые для обоих кабинетов, с разными
   id-префиксами ('ruk-emp-' / 'buh-emp-'), поэтому большинство функций ниже
   принимают этот префикс параметром и работают для обоих кабинетов.
   ========================================================================== */

var RUK_EMPLOYEES = [];

function loadRukEmployees() {
  return api('/api/reports/employees').then(function (data) {
    RUK_EMPLOYEES = data.employees || [];
    renderRukEmployeeList();
  }).catch(function () { /* страница просто останется пустой, не критично */ });
}

function renderRukEmployeeList() {
  var wrap = document.getElementById('ruk-employee-list');
  if (!wrap) return;
  if (!RUK_EMPLOYEES.length) {
    wrap.innerHTML = '<div class="recent-empty">Сотрудников пока нет — добавьте первого выше.</div>';
    return;
  }
  wrap.innerHTML = RUK_EMPLOYEES.map(function (emp) {
    var catLabel = emp.employeeCategory === 'itr' ? 'ИТР' : 'АУП';
    var meta = [emp.projectCode, emp.legalEntity, catLabel].filter(Boolean).join(' · ');
    var isEditing = empEditOpenId === emp.id;
    var row = '<div class="export-emp-row">' +
      '<span class="export-emp-icon"><svg class="icon"><use href="#i-users"/></svg></span>' +
      '<div class="export-emp-info"><div class="export-emp-name">' + escapeHtml(emp.fullName || '—') + '</div>' +
        (meta ? '<div class="export-emp-meta">' + escapeHtml(meta) + '</div>' : '') +
        empBalanceMetaHtml(emp) +
        extraProjectsMetaHtml(emp) +
      '</div>' +
      '<div class="export-emp-actions">' +
        /* См. комментарий в renderBuhExportList — кнопка скрыта, пока форма
           открыта, иначе повторное нажатие молча закрывало её и стирало
           несохранённые изменения. */
        (isEditing ? '' : '<button class="btn-ao1" type="button" onclick="toggleEmpEdit(\'' + emp.id + '\')">Проект/юрлицо</button>') +
        (isEditing ? '' : '<button class="btn-ao1" type="button" onclick="resetEmpPassword(\'' + emp.id + '\')">Сбросить пароль</button>') +
        (isEditing ? '' : '<button class="ruk-delete-btn" type="button" onclick="deleteEmployee(\'' + emp.id + '\')" aria-label="Удалить сотрудника"><svg class="icon icon-sm"><use href="#i-close"/></svg></button>') +
      '</div></div>';
    var editForm = isEditing ? empEditFormHtml(emp, 'ruk') : '';
    return row + editForm;
  }).join('');
}

/* Строка "выдано/потрачено/остаток" под именем сотрудника — для сверки
   бухгалтером и руководителем. emp.advanceAmount/spent/remain приходят с
   сервера (GET /api/reports/employees), доступны только буху и руку. */
function empBalanceMetaHtml(emp) {
  if (emp.advanceAmount === undefined) return '';
  return '<div class="export-emp-meta">Выдано ' + fmtSum(emp.advanceAmount) + ' ₽ · Потрачено ' +
    fmtSum(emp.spent) + ' ₽ · Остаток ' + fmtSum(emp.remain) + ' ₽</div>';
}

/* Та же самая кнопка "Сотрудники" в кабинете бухгалтера — отдельный, простой
   список (без кнопок УО/АО-1, они уже есть в "Выгрузке отчетов") плюс форма
   регистрации нового сотрудника. Использует тот же BUH_EMPLOYEES, что и
   "Выгрузка отчетов" — отдельного запроса не делает. */
function renderBuhEmployeeList() {
  var wrap = document.getElementById('buh-employee-list');
  if (!wrap) return;
  if (!BUH_EMPLOYEES.length) {
    wrap.innerHTML = '<div class="recent-empty">Сотрудников пока нет — добавьте первого выше.</div>';
    return;
  }
  wrap.innerHTML = BUH_EMPLOYEES.map(function (emp) {
    var catLabel = emp.employeeCategory === 'itr' ? 'ИТР' : 'АУП';
    var meta = [emp.legalEntity, catLabel].filter(Boolean).join(' · ');
    var isEditing = empEditOpenId === emp.id;
    var row = '<div class="export-emp-row">' +
      '<span class="export-emp-icon"><svg class="icon"><use href="#i-users"/></svg></span>' +
      '<div class="export-emp-info"><div class="export-emp-name">' + escapeHtml(emp.fullName || '—') + '</div>' +
        (meta ? '<div class="export-emp-meta">' + escapeHtml(meta) + '</div>' : '') +
        empBalanceMetaHtml(emp) +
        extraProjectsMetaHtml(emp) +
      '</div>' +
      '<div class="export-emp-actions">' +
        /* См. комментарий в renderBuhExportList — кнопка скрыта, пока форма
           открыта, иначе повторное нажатие молча закрывало её и стирало
           несохранённые изменения. */
        (isEditing ? '' : '<button class="btn-ao1" type="button" onclick="toggleEmpEdit(\'' + emp.id + '\')">Проект/юрлицо</button>') +
        (isEditing ? '' : '<button class="btn-ao1" type="button" onclick="resetEmpPassword(\'' + emp.id + '\')">Сбросить пароль</button>') +
        (isEditing ? '' : '<button class="ruk-delete-btn" type="button" onclick="deleteEmployee(\'' + emp.id + '\')" aria-label="Удалить сотрудника"><svg class="icon icon-sm"><use href="#i-close"/></svg></button>') +
      '</div></div>';
    var editForm = isEditing ? empEditFormHtml(emp, 'buh') : '';
    return row + editForm;
  }).join('');
}

/* ---------- Дополнительные проекты сотрудника (форма регистрации и форма
   редактирования — используют одни и те же хелперы, просто с разным
   containerId: 'buh-emp-extra-projects' / 'ruk-emp-extra-projects' для
   регистрации, 'emp-edit-extra-projects-<scope>-<id>' для редактирования,
   см. empEditFormHtml). Один сотрудник может работать сразу на нескольких
   проектах — кроме основного шифра можно добавить любое число
   дополнительных, и при отправке отчета сотрудник сам выбирает нужный
   (см. #chat-project-field выше). */
function extraProjectRowHtml(code, customer) {
  return '<div class="extra-project-row">' +
    '<input type="text" class="extra-project-code" placeholder="Шифр проекта" value="' + escapeHtml(code || '') + '">' +
    '<input type="text" class="extra-project-customer" placeholder="Заказчик (необязательно)" value="' + escapeHtml(customer || '') + '">' +
    '<button type="button" class="extra-project-remove" onclick="this.parentElement.remove()" aria-label="Убрать проект">' +
      '<svg class="icon icon-sm"><use href="#i-close"/></svg></button></div>';
}

function addExtraProjectRow(containerId, code, customer) {
  var wrap = document.getElementById(containerId);
  if (!wrap) return;
  wrap.insertAdjacentHTML('beforeend', extraProjectRowHtml(code, customer));
}

function collectExtraProjects(containerId) {
  var wrap = document.getElementById(containerId);
  if (!wrap) return [];
  return Array.prototype.slice.call(wrap.querySelectorAll('.extra-project-row')).map(function (row) {
    return {
      projectCode: row.querySelector('.extra-project-code').value.trim(),
      projectCustomer: row.querySelector('.extra-project-customer').value.trim(),
    };
  }).filter(function (p) { return p.projectCode; });
}

/* Короткая строка под именем сотрудника в списках "Выгрузка отчетов" /
   "Сотрудники" — чтобы было видно, на каких ещё проектах он работает, не
   открывая форму редактирования. */
function extraProjectsMetaHtml(emp) {
  if (!emp.additionalProjects || !emp.additionalProjects.length) return '';
  var codes = emp.additionalProjects.map(function (p) {
    return p.projectCustomer ? p.projectCode + ' (' + p.projectCustomer + ')' : p.projectCode;
  }).join(', ');
  return '<div class="export-emp-meta">Доп. проекты: ' + escapeHtml(codes) + '</div>';
}

/* При выборе известного юрлица в форме добавления сотрудника (и руководителя,
   и бухгалтера) — поле ОКПО подставляется само. prefix — 'ruk-emp' или 'buh-emp'. */
function onAddEmpLegalChange(prefix) {
  var sel = document.getElementById(prefix + '-legal');
  var otherWrap = document.getElementById(prefix + '-legal-other-wrap');
  var isOther = sel.value === '__other__';
  otherWrap.hidden = !isOther;
  if (!isOther && sel.value) {
    document.getElementById(prefix + '-okpo').value = legalEntityOkpoFor(sel.value);
  }
}

/* isRuk = true — форма в кабинете руководителя (есть поле "Шифр проекта",
   можно зарегистрировать в любой проект); false — форма в кабинете
   бухгалтера (поля проекта нет вообще, сервер сам подставит текущий проект
   этого бухгалтера). */
function addEmployeeFromForm(prefix, isRuk) {
  function val(id) {
    var el = document.getElementById(prefix + '-' + id);
    return el ? el.value.trim() : '';
  }
  var mail = val('mail').toLowerCase();
  var fio = val('fio');
  var legalSel = document.getElementById(prefix + '-legal').value;
  var legalEntity = legalSel === '__other__' ? val('legal-other') : legalSel;
  var legalEntityOkpo = val('okpo');
  var category = document.getElementById(prefix + '-category').value;
  var projectCode = val('project');
  var projectCustomer = val('customer');
  var additionalProjects = collectExtraProjects(prefix + '-extra-projects');

  if (!mail || !fio) { window.alert('Заполните ФИО и почту.'); return; }
  if (!legalEntity) { window.alert('Укажите юридическое лицо.'); return; }
  if (!projectCode) { window.alert('Укажите шифр проекта.'); return; }

  var btn = document.getElementById(prefix + '-add-btn');
  btn.disabled = true;
  api('/api/reports/employees', {
    method: 'POST',
    body: {
      email: mail, fullName: fio, phone: val('phone'), position: val('position'), tabelNumber: val('tabel'),
      projectCode: projectCode, projectCustomer: projectCustomer,
      legalEntity: legalEntity, legalEntityOkpo: legalEntityOkpo, employeeCategory: category,
      additionalProjects: additionalProjects,
    },
  })
    .then(function (data) {
      ['mail', 'fio', 'phone', 'position', 'tabel', 'project', 'customer', 'legal-other', 'okpo'].forEach(function (id) {
        var el = document.getElementById(prefix + '-' + id);
        if (el) el.value = '';
      });
      /* Поле "Шифр проекта" у бухгалтера редактируемое, но после регистрации
         сотрудника удобнее снова подставить шифр самого бухгалтера как
         значение по умолчанию для следующего — общий сброс выше его тоже
         очищает, возвращаем значение обратно. */
      if (!isRuk) {
        var buhProjectField = document.getElementById(prefix + '-project');
        if (buhProjectField) buhProjectField.value = (CURRENT_USER && CURRENT_USER.projectCode) || '';
      }
      document.getElementById(prefix + '-legal').value = '';
      document.getElementById(prefix + '-legal-other-wrap').hidden = true;
      var extraWrap = document.getElementById(prefix + '-extra-projects');
      if (extraWrap) extraWrap.innerHTML = '';
      window.alert(
        'Сотрудник зарегистрирован.\n\nВременный пароль: ' + data.tempPassword +
        '\n\nСообщите его сотруднику лично (телефон, мессенджер) — после первого входа он должен сменить пароль сам. Этот пароль больше нигде не показывается, сохраните его сейчас, если нужно.'
      );
      return isRuk ? loadRukEmployees() : loadBuhExportEmployees();
    })
    .catch(function (e) { window.alert(e.message || 'Не удалось зарегистрировать сотрудника'); })
    .then(function () { btn.disabled = false; });
}

/* ---------- Инициализация ---------- */
setComposeType('expense');
tryRestoreSession();
