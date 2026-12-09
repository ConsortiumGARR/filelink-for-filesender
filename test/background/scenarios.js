// Drives src/background/*.js through every scenario (reuse, notifications,
// options window, aborts, cleanup of unsent mails) using the fakes in
// harness.js. Loaded via vm.runInContext in the SAME context as harness.js and
// the background scripts, right after them, in background.test.js. Add a step
// here when you add a branch to the background scripts.
var checks = [];
function check(name, ok, detail) {
  checks.push({ name: name, ok: !!ok, detail: detail });
}

var steps = [];
function step(fn) {
  steps.push(fn);
}

// 1. direct upload with the default options
step(function () {
  reset(baseConfig());
  start('a', file(1, 'a.txt'));
});
step(function () {
  check(
    'direct upload',
    S.results.a &&
      S.results.a.url &&
      S.uploads.length === 1 &&
      S.uploads[0].days === 7 &&
      S.windows === 0 &&
      S.notes.length === 0,
    [S.results, S.uploads, S.notes],
  );
  check(
    'expiry in templateInfo',
    S.results.a.templateInfo.download_expiry_date.timestamp > 0,
    S.results.a,
  );
});

// 2. terms not accepted, empty file, file too large
step(function () {
  reset(baseConfig({ aup: false }));
  start('b', file(2, 'b.txt'));
});
step(function () {
  check('aup required', S.results.b.error === 'errAupNotAccepted', S.results.b);
});
step(function () {
  reset(baseConfig());
  start('c', file(3, 'c.txt', 0));
});
step(function () {
  check('empty refused', S.results.c.error === 'errEmptyFile', S.results.c);
});
step(function () {
  reset(baseConfig());
  start('d', file(4, 'd.txt', 2000000));
});
step(function () {
  check(
    'too large refused',
    S.results.d.error === 'errTooLarge' && S.uploads.length === 0,
    S.results.d,
  );
});

// 3. reuse: valid for more than 24h
step(function () {
  reset(baseConfig());
  S.link = { transferId: 9, expires: NOW + 5 * 86400, encrypted: false, size: 10 };
  start('e', file(5, 'e.txt'), {
    url: 'https://fs.example.org/?s=download&token=old',
    dataChanged: false,
  });
});
step(function () {
  check(
    'reuse long',
    S.results.e.url.indexOf('token=old') > 0 && S.uploads.length === 0 && S.notes.length === 0,
    [S.results.e, S.notes],
  );
});

// 4. reuse: less than 24h -> question; "upload again" -> upload, no notification
step(function () {
  reset(baseConfig());
  S.link = { transferId: 9, expires: NOW + 3600, encrypted: false, size: 10 };
  start(
    'f',
    file(6, 'f.txt'),
    { url: 'https://fs.example.org/?s=download&token=old', dataChanged: false },
    { windowId: 3 },
  );
});
step(function () {});
step(function () {
  check('short -> question window', S.windows === 1 && !S.results.f, [S.windows, S.results]);
  check(
    'window centered on compose',
    S.lastCreate.left === 360 && S.lastCreate.top === 320,
    S.lastCreate,
  );
  msg({ type: 'reuse-init', accountId: 'acc1', fileId: '6' }).then(function (r) {
    S.rinit = r;
  });
});
step(function () {
  check(
    'question info',
    S.rinit && S.rinit.ok && S.rinit.info.name === 'f.txt' && S.rinit.info.when,
    S.rinit,
  );
  msg({ type: 'reuse-answer', accountId: 'acc1', fileId: '6', answer: 'reupload' });
});
step(function () {});
step(function () {
  check(
    'answer reupload',
    S.uploads.length === 1 && S.results.f.url.indexOf('token=new') > 0 && S.notes.length === 0,
    [S.results.f, S.notes],
  );
});

// 5. reuse: less than 24h -> question; "reuse" -> old link, no notification
step(function () {
  reset(baseConfig());
  S.link = { transferId: 9, expires: NOW + 3600, encrypted: true, size: 10 };
  start('g', file(7, 'g.txt'), {
    url: 'https://fs.example.org/?s=download&token=old',
    dataChanged: false,
  });
});
step(function () {
  msg({ type: 'reuse-answer', accountId: 'acc1', fileId: '7', answer: 'reuse' });
});
step(function () {});
step(function () {
  check(
    'answer reuse',
    S.uploads.length === 0 &&
      S.results.g.url.indexOf('token=old') > 0 &&
      S.results.g.templateInfo.download_password_protected === true &&
      S.notes.length === 0,
    [S.results.g, S.notes],
  );
});

// 5b. question window closed -> aborted
step(function () {
  reset(baseConfig());
  S.link = { transferId: 9, expires: NOW + 3600, encrypted: false, size: 10 };
  start('g2', file(71, 'g2.txt'), {
    url: 'https://fs.example.org/?s=download&token=old',
    dataChanged: false,
  });
});
step(function () {
  S.removedListeners.forEach(function (fn) {
    fn(101);
  });
});
step(function () {
  check(
    'question closed -> aborted',
    S.results.g2 && S.results.g2.aborted && S.uploads.length === 0,
    S.results.g2,
  );
});

// 5c. reuse of a long-valid encrypted link -> question, no notification
step(function () {
  reset(baseConfig());
  S.link = { transferId: 9, expires: NOW + 5 * 86400, encrypted: true, size: 10 };
  start('g3', file(72, 'g3.txt'), {
    url: 'https://fs.example.org/?s=download&token=old',
    dataChanged: false,
  });
});
step(function () {
  check('long encrypted -> question', S.windows === 1 && !S.results.g3, [S.windows, S.results]);
  msg({ type: 'reuse-init', accountId: 'acc1', fileId: '72' }).then(function (r) {
    S.rinit = r;
  });
});
step(function () {
  check(
    'question says valid+encrypted',
    S.rinit.info.short === false && S.rinit.info.encrypted === true,
    S.rinit,
  );
  msg({ type: 'reuse-answer', accountId: 'acc1', fileId: '72', answer: 'reuse' });
});
step(function () {});
step(function () {
  check(
    'long encrypted reuse',
    S.results.g3.url.indexOf('token=old') > 0 && S.notes.length === 0 && S.uploads.length === 0,
    [S.results.g3, S.notes],
  );
});

// 5d. name or extension not allowed -> error before any window
step(function () {
  reset(baseConfig({ askOptions: true }));
  start('x1', file(73, 'a=b.txt'));
  start('x2', file(74, 'v.exe'));
});
step(function () {
  check(
    'bad name/extension',
    S.results.x1.error === 'errFileName' &&
      S.results.x2.error === 'errFileExtension|exe' &&
      S.windows === 0,
    [S.results, S.windows],
  );
});

// 6. link no longer valid (server error) -> upload + notification
step(function () {
  reset(baseConfig());
  S.link = new Error('transfer_not_found');
  start('h', file(8, 'h.txt'), {
    url: 'https://fs.example.org/?s=download&token=old',
    dataChanged: false,
  });
});
step(function () {
  check(
    'invalid -> reupload + note',
    S.uploads.length === 1 &&
      S.notes.length === 1 &&
      S.notes[0].indexOf('ntfReuploadInvalid') === 0,
    S.notes,
  );
});

// 6b. file changed (size differs from the server) -> upload + notification
step(function () {
  reset(baseConfig());
  S.link = { transferId: 9, expires: NOW + 5 * 86400, encrypted: false, size: 99 };
  start('h2', file(9, 'h2.txt'), {
    url: 'https://fs.example.org/?s=download&token=old',
    dataChanged: false,
  });
});
step(function () {
  check(
    'changed size -> reupload + note',
    S.uploads.length === 1 &&
      S.notes.length === 1 &&
      S.notes[0].indexOf('ntfReuploadChanged') === 0,
    S.notes,
  );
});

// 6c. credential check from the account page
step(function () {
  reset(baseConfig());
  msg({ type: 'check-credentials', baseUrl: 'fs.example.org', username: 'u', apikey: 'good' }).then(
    function (r) {
      S.cc1 = r;
    },
  );
  msg({ type: 'check-credentials', baseUrl: 'fs.example.org', username: 'u', apikey: 'bad' }).then(
    function (r) {
      S.cc2 = r;
    },
  );
});
step(function () {
  check(
    'credentials check',
    S.cc1 &&
      S.cc1.ok === true &&
      S.cc1.options.email_download_complete === false &&
      S.cc1.options.must_be_logged_in_to_download === true &&
      !('get_a_link' in S.cc1.options) &&
      !('email_me_on_expire' in S.cc1.options) &&
      S.cc2 &&
      S.cc2.ok === false &&
      S.cc2.auth === true,
    [S.cc1, S.cc2],
  );
});

// 6d. cleanup: mail closed without sending -> transfer deleted
step(function () {
  reset(baseConfig());
  S.session = {};
  S.deleted = [];
  start('p1', file(81, 'p1.txt'), undefined, { id: 5, windowId: 1 });
});
step(function () {});
step(function () {
  S.listeners.tabRemoved(5);
});
step(function () {});
step(function () {
  check('unsent mail -> transfer deleted', JSON.stringify(S.deleted) === '["T-p1.txt"]', S.deleted);
});

// 6e. mail sent -> kept (also when the tab closes before the send result)
step(function () {
  reset(baseConfig());
  S.session = {};
  S.deleted = [];
  start('p2', file(82, 'p2.txt'), undefined, { id: 6, windowId: 1 });
  start('p3', file(83, 'p3.txt'), undefined, { id: 7, windowId: 1 });
});
step(function () {});
step(function () {
  S.listeners.afterSend({ id: 6 }, { mode: 'sendNow' });
  S.listeners.tabRemoved(6);
  S.listeners.beforeSend({ id: 7 });
});
step(function () {
  S.listeners.tabRemoved(7);
});
step(function () {
  S.listeners.afterSend({ id: 7 }, { mode: 'sendNow' });
});
step(function () {});
step(function () {
  check('sent mails -> kept', S.deleted.length === 0, S.deleted);
});

// 6f. send failed after the tab closed -> deleted; draft saved -> kept
step(function () {
  reset(baseConfig());
  S.session = {};
  S.deleted = [];
  start('p4', file(84, 'p4.txt'), undefined, { id: 8, windowId: 1 });
  start('p5', file(85, 'p5.txt'), undefined, { id: 9, windowId: 1 });
});
step(function () {});
step(function () {
  S.listeners.beforeSend({ id: 8 });
  S.listeners.afterSave({ id: 9 }, { mode: 'draft' });
});
step(function () {
  S.listeners.tabRemoved(8);
  S.listeners.tabRemoved(9);
});
step(function () {
  S.listeners.afterSend({ id: 8 }, { error: 'smtp down' });
});
step(function () {});
step(function () {
  check('failed send deleted, draft kept', JSON.stringify(S.deleted) === '["T-p4.txt"]', S.deleted);
});

// 6g. attachment removed -> deleted
step(function () {
  reset(baseConfig());
  S.session = {};
  S.deleted = [];
  start('p6', file(86, 'p6.txt'), undefined, { id: 10, windowId: 1 });
});
step(function () {});
step(function () {
  S.listeners.fileDeleted({ id: 'acc1' }, 86);
});
step(function () {});
step(function () {
  check('attachment removed -> deleted', JSON.stringify(S.deleted) === '["T-p6.txt"]', S.deleted);
});

// 6h. link reused by another mail: deleted only when no mail uses it anymore
step(function () {
  reset(baseConfig());
  S.session = {};
  S.deleted = [];
  start('p7', file(87, 'p7.txt'), undefined, { id: 11, windowId: 1 });
});
step(function () {});
step(function () {
  S.link = { transferId: 'T-p7.txt', expires: NOW + 5 * 86400, encrypted: false, size: 10 };
  start(
    'p8',
    file(88, 'p7.txt'),
    { url: 'https://fs.example.org/?s=download&token=new-p7.txt', dataChanged: false },
    { id: 12, windowId: 1 },
  );
});
step(function () {});
step(function () {
  S.listeners.tabRemoved(11);
});
step(function () {});
step(function () {
  check(
    'still used by other mail -> kept',
    S.deleted.length === 0 && S.results.p8.url.indexOf('new-p7') > 0,
    [S.deleted, S.results.p8],
  );
  S.listeners.tabRemoved(12);
});
step(function () {});
step(function () {
  check('last holder closed -> deleted', JSON.stringify(S.deleted) === '["T-p7.txt"]', S.deleted);
});

// 6i. reused link not created in this session -> never deleted
step(function () {
  reset(baseConfig());
  S.session = {};
  S.deleted = [];
  S.link = { transferId: 'OLD', expires: NOW + 5 * 86400, encrypted: false, size: 10 };
  start(
    'p9',
    file(89, 'old.txt'),
    { url: 'https://fs.example.org/?s=download&token=old', dataChanged: false },
    { id: 13, windowId: 1 },
  );
});
step(function () {});
step(function () {
  S.listeners.tabRemoved(13);
});
step(function () {});
step(function () {
  check('old reused link never deleted', S.deleted.length === 0, S.deleted);
});

// 6j. account removed -> settings deleted
step(function () {
  S.removedKeys = [];
  S.listeners.accountDeleted('acc9');
});
step(function () {
  check('account settings removed', JSON.stringify(S.removedKeys) === '["acc9"]', S.removedKeys);
});

// 6k. logs: tokens, signatures, keys and emails are redacted
step(function () {
  var r = redact(
    'POST https://fs/rest.php/transfer?key=PUID123&remote_user=https://idp!x!y=&signature=abcdef123456&timestamp=1 ' +
      'url https://fs/?s=download&token=bbdf3d2c-db97 from jane.roe@example.org',
  );
  check(
    'redact',
    r.indexOf('PUID123') < 0 &&
      r.indexOf('idp!x') < 0 &&
      r.indexOf('signature=abcd…') > 0 &&
      r.indexOf('token=bbdf…') > 0 &&
      r.indexOf('3d2c') < 0 &&
      r.indexOf('j…@example.org') > 0 &&
      r.indexOf('roe') < 0 &&
      r.indexOf('timestamp=1') > 0,
    r,
  );
});

// 7. options window: two files in one window, submit with a choice
step(function () {
  reset(baseConfig({ askOptions: true }));
  start('i1', file(10, 'i1.txt'));
  start('i2', file(11, 'i2.txt'));
});
step(function () {
  check('one window for batch', S.windows === 1, S.windows);
  var init = msg({ type: 'options-init', accountId: 'acc1' });
  init.then(function (r) {
    S.init = r;
  });
});
step(function () {
  check(
    'init has 2 files',
    S.init &&
      S.init.ok &&
      S.init.files.length === 2 &&
      S.init.days === 7 &&
      S.init.maxDays === 14 &&
      S.init.encryption.enabled === true,
    S.init,
  );
  msg({
    type: 'options-submit',
    accountId: 'acc1',
    choice: {
      days: 99,
      options: { email_download_complete: false, must_be_logged_in_to_download: true },
      password: 'Abcdefgh123!',
    },
  });
});
step(function () {});
step(function () {
  check(
    'batch uploaded',
    S.uploads.length === 2 &&
      S.uploads.every(function (u) {
        return (
          u.days === 14 &&
          u.encrypted &&
          u.options.must_be_logged_in_to_download === true &&
          u.options.email_download_complete === false
        );
      }),
    S.uploads,
  );
  check(
    'encrypted flag',
    S.results.i1 && S.results.i1.templateInfo.download_password_protected === true,
    S.results.i1,
  );
  check('window removed', S.removed.length === 1, S.removed);
});

// 8. window closed -> all files aborted
step(function () {
  reset(baseConfig({ askOptions: true }));
  start('j1', file(12, 'j1.txt'));
  start('j2', file(13, 'j2.txt'));
});
step(function () {
  S.removedListeners.forEach(function (fn) {
    fn(101);
  });
});
step(function () {
  check(
    'window closed -> aborted',
    S.results.j1 &&
      S.results.j1.aborted &&
      S.results.j2 &&
      S.results.j2.aborted &&
      S.uploads.length === 0,
    S.results,
  );
});

// 9. one file aborted while the window is open
step(function () {
  reset(baseConfig({ askOptions: true }));
  start('k1', file(14, 'k1.txt'));
  start('k2', file(15, 'k2.txt'));
});
step(function () {
  S.listeners.abort({ id: 'acc1' }, 14);
});
step(function () {
  check('abort one -> aborted', S.results.k1 && S.results.k1.aborted && !S.results.k2, S.results);
  msg({ type: 'options-submit', accountId: 'acc1', choice: { days: 3, options: {} } });
});
step(function () {});
step(function () {
  check(
    'other still uploads',
    S.results.k2 && S.results.k2.url && S.uploads.length === 1 && S.uploads[0].days === 3,
    [S.results, S.uploads],
  );
});

// 9b. abort while the configuration is still loading -> aborted, nothing uploaded
step(function () {
  reset(baseConfig());
  start('k3', file(170, 'k3.txt'));
  S.listeners.abort({ id: 'acc1' }, 170);
});
step(function () {
  check(
    'abort before setup -> aborted',
    S.results.k3 && S.results.k3.aborted && S.uploads.length === 0,
    [S.results, S.uploads],
  );
});

// 10. invalid password submitted -> error
step(function () {
  reset(baseConfig({ askOptions: true }));
  start('l', file(16, 'l.txt'));
});
step(function () {
  msg({ type: 'options-submit', accountId: 'acc1', choice: { password: 'short' } });
});
step(function () {});
step(function () {
  check(
    'bad password refused',
    S.results.l && S.results.l.error === 'errPasswordInvalid' && S.uploads.length === 0,
    S.results.l,
  );
});

// 11. option ignored by the server -> notification
step(function () {
  reset(baseConfig());
  S.dropOption = 'email_me_on_expire';
  start('m', file(17, 'm.txt'));
});
step(function () {
  check(
    'ignored option note',
    S.notes.length === 1 && S.notes[0].indexOf('ntfOptionsIgnored') === 0,
    S.notes,
  );
});

// 12. reupload through the options window: reason shown there, no notification
step(function () {
  reset(baseConfig({ askOptions: true }));
  S.link = new Error('gone');
  start('n', file(18, 'n.txt'), {
    url: 'https://fs.example.org/?s=download&token=old',
    dataChanged: false,
  });
});
step(function () {
  msg({ type: 'options-init', accountId: 'acc1' }).then(function (r) {
    S.init = r;
  });
});
step(function () {
  check(
    'reason in window',
    S.init.files[0].reason &&
      S.init.files[0].reason.indexOf('ntfReuploadInvalid') === 0 &&
      S.notes.length === 0,
    [S.init, S.notes],
  );
  msg({ type: 'options-cancel', accountId: 'acc1' });
});
step(function () {});
step(function () {
  check('cancel -> aborted', S.results.n && S.results.n.aborted, S.results.n);
});

// 13. startup: known accounts get "configured" and size limit re-asserted
step(function () {
  S.config = baseConfig();
  S.allAccounts = [{ id: 'acc1' }];
  S.updateAccountCalls = [];
  refreshAllAccounts();
});
step(function () {});
step(function () {
  check(
    'startup re-asserts configured',
    S.updateAccountCalls.some(function (c) {
      return c.id === 'acc1' && c.props.configured === true;
    }),
    S.updateAccountCalls,
  );
  check(
    'startup applies size limit',
    S.updateAccountCalls.some(function (c) {
      return c.id === 'acc1' && c.props.uploadSizeLimit === 1000000;
    }),
    S.updateAccountCalls,
  );
});

// 13b. startup: account with terms not accepted is left alone
step(function () {
  S.config = baseConfig({ aup: false });
  S.allAccounts = [{ id: 'acc1' }];
  S.updateAccountCalls = [];
  refreshAllAccounts();
});
step(function () {});
step(function () {
  check(
    'startup skips account without accepted terms',
    S.updateAccountCalls.length === 0,
    S.updateAccountCalls,
  );
});

// 13c. an onStartup listener exists: it is what makes Thunderbird start the event page
// at app startup, so that the refresh above runs
step(function () {
  check(
    'onStartup listener registered',
    S.startupListeners.length === 1,
    S.startupListeners.length,
  );
});

// 14. insecure http:// base url refused before any request is signed
step(function () {
  reset(baseConfig({ baseUrl: 'http://fs.example.org/rest.php' }));
  start('q1', file(90, 'q1.txt'));
});
step(function () {
  check(
    'insecure url refused',
    S.results.q1.error === 'errInsecureUrl' && S.uploads.length === 0,
    S.results.q1,
  );
});

// 14b. credential check over http:// refused before signing the request
step(function () {
  reset(baseConfig());
  msg({
    type: 'check-credentials',
    baseUrl: 'http://fs.example.org',
    username: 'u',
    apikey: 'good',
  }).then(function (r) {
    S.cc3 = r;
  });
});
step(function () {
  check(
    'insecure credential check refused',
    S.cc3 && S.cc3.ok === false && S.cc3.error === 'errInsecureUrl',
    S.cc3,
  );
});

// 15. two FileSender accounts: Thunderbird numbers uploads per account, so both
// accounts' files can have the same id at the same time
function twoAccounts(extra) {
  reset(baseConfig(extra));
  S.configs = {
    acc1: baseConfig(extra),
    acc2: baseConfig(Object.assign({ baseUrl: 'https://other.example.net/rest.php' }, extra)),
  };
}

// 15a. attachment removed on one account -> only that account's transfer deleted
step(function () {
  twoAccounts();
  S.session = {};
  S.deleted = [];
  startOn('acc1', 't1', file(1, 't1.txt'), undefined, { id: 20, windowId: 1 });
  startOn('acc2', 't2', file(1, 't2.txt'), undefined, { id: 20, windowId: 1 });
});
step(function () {});
step(function () {
  S.listeners.fileDeleted({ id: 'acc1' }, 1);
});
step(function () {});
step(function () {
  check(
    'same id, two accounts: removal deletes only its own transfer',
    JSON.stringify(S.deleted) === '["T-t1.txt"]',
    S.deleted,
  );
  S.listeners.tabRemoved(20);
});
step(function () {});
step(function () {
  check(
    'same id, two accounts: the other transfer goes with its mail',
    JSON.stringify(S.deleted) === '["T-t1.txt","T-t2.txt"]',
    S.deleted,
  );
});

// 15b. abort while uploading -> only that account's upload is stopped
step(function () {
  twoAccounts();
  S.hold = true;
  startOn('acc1', 'u1', file(2, 'u1.txt'));
  startOn('acc2', 'u2', file(2, 'u2.txt'));
});
step(function () {
  S.listeners.abort({ id: 'acc1' }, 2);
});
step(function () {
  var h1 = S.held.find(function (h) {
    return h.name === 'u1.txt';
  });
  var h2 = S.held.find(function (h) {
    return h.name === 'u2.txt';
  });
  check(
    'same id, two accounts: abort stops only its own upload',
    h1 && h2 && h1.signal.aborted === true && h2.signal.aborted === false,
    [h1 && h1.signal, h2 && h2.signal],
  );
  S.held.forEach(function (h) {
    h.release();
  });
});
step(function () {});
step(function () {
  check('held uploads completed', S.results.u1 && S.results.u2, S.results);
});

// 15c. abort in the options windows -> only that account's file leaves its batch
step(function () {
  twoAccounts({ askOptions: true });
  startOn('acc1', 'v1', file(3, 'v1.txt'));
  startOn('acc2', 'v2', file(3, 'v2.txt'));
});
step(function () {
  check('one options window per account', S.windows === 2, S.windows);
  S.listeners.abort({ id: 'acc2' }, 3);
});
step(function () {
  check(
    'same id, two accounts: abort removes only its own file',
    S.results.v2 && S.results.v2.aborted && !S.results.v1,
    S.results,
  );
  msg({ type: 'options-submit', accountId: 'acc1', choice: { days: 3, options: {} } });
});
step(function () {});
step(function () {
  check(
    'same id, two accounts: the other file still uploads',
    S.results.v1 && S.results.v1.url && S.uploads.length === 1 && S.uploads[0].name === 'v1.txt',
    [S.results, S.uploads],
  );
});

// 15d. reuse questions -> each answer reaches its own account
step(function () {
  twoAccounts();
  S.link = { transferId: 9, expires: NOW + 3600, encrypted: false, size: 10 };
  startOn('acc1', 'w1', file(4, 'w1.txt'), {
    url: 'https://fs.example.org/?s=download&token=old1',
    dataChanged: false,
  });
  startOn('acc2', 'w2', file(4, 'w2.txt'), {
    url: 'https://other.example.net/?s=download&token=old2',
    dataChanged: false,
  });
});
step(function () {});
step(function () {
  check('one question per account', S.windows === 2, S.windows);
  msg({ type: 'reuse-init', accountId: 'acc1', fileId: '4' }).then(function (r) {
    S.rinit1 = r;
  });
  msg({ type: 'reuse-init', accountId: 'acc2', fileId: '4' }).then(function (r) {
    S.rinit2 = r;
  });
});
step(function () {
  check(
    'same id, two accounts: each question shows its own file',
    S.rinit1 && S.rinit1.info.name === 'w1.txt' && S.rinit2 && S.rinit2.info.name === 'w2.txt',
    [S.rinit1, S.rinit2],
  );
  msg({ type: 'reuse-answer', accountId: 'acc2', fileId: '4', answer: 'reuse' });
});
step(function () {});
step(function () {
  check(
    'same id, two accounts: answer reaches its own question',
    S.results.w2 && S.results.w2.url.indexOf('token=old2') > 0 && !S.results.w1,
    S.results,
  );
  msg({ type: 'reuse-answer', accountId: 'acc1', fileId: '4', answer: 'reupload' });
});
step(function () {});
step(function () {
  check(
    'same id, two accounts: the other question answered too',
    S.results.w1 && S.results.w1.url.indexOf('token=new-w1.txt') > 0,
    S.results.w1,
  );
});

// 16. a link of another server is never looked up on this one (its token would be
// sent there): new upload, and the reason says the link is not on the base URL
step(function () {
  reset(baseConfig());
  S.link = { transferId: 9, expires: NOW + 5 * 86400, encrypted: false, size: 10 };
  start('x', file(30, 'x.txt'), {
    url: 'https://other.example.net/?s=download&token=foreign',
    dataChanged: false,
  });
});
step(function () {
  check(
    'link of another server -> not looked up, new upload',
    S.linkCalls.length === 0 &&
      S.uploads.length === 1 &&
      S.results.x.url.indexOf('foreign') < 0 &&
      S.notes.length === 1 &&
      S.notes[0].indexOf('ntfReuploadAddress') === 0,
    [S.linkCalls, S.results.x, S.notes],
  );
});

// 16b. base URL on an alias host name, while the server declares another site_url:
// only the base URL of the settings counts, so the links on site_url are not looked up
step(function () {
  reset(baseConfig({ baseUrl: 'https://alias.example.org/rest.php' }));
  S.link = { transferId: 9, expires: NOW + 5 * 86400, encrypted: false, size: 10 };
  start('x2', file(31, 'x2.txt'), {
    url: 'https://fs.example.org/?s=download&token=mine',
    dataChanged: false,
  });
});
step(function () {
  check(
    'base url on an alias host -> declared site_url not trusted, new upload',
    S.linkCalls.length === 0 &&
      S.uploads.length === 1 &&
      S.notes.length === 1 &&
      S.notes[0].indexOf('ntfReuploadAddress') === 0,
    [S.linkCalls, S.results.x2, S.notes],
  );
});

// 16c. same host, another path (another instance on the same server): not looked up
step(function () {
  reset(baseConfig());
  S.link = { transferId: 9, expires: NOW + 5 * 86400, encrypted: false, size: 10 };
  start('x3', file(32, 'x3.txt'), {
    url: 'https://fs.example.org/other/?s=download&token=foreign',
    dataChanged: false,
  });
});
step(function () {
  check(
    'link of another path on the same host -> not looked up',
    S.linkCalls.length === 0 && S.uploads.length === 1,
    [S.linkCalls, S.results.x3],
  );
});

// 16d. the settings page warns when the site_url declared by the server differs from
// the base URL entered there
step(function () {
  var a = globalThis.fsAccount;
  var warns = function (declared, base) {
    return !a.sameSite(declared, a.siteUrlOf(base));
  };
  check(
    'site_url warning',
    !warns('https://fs.example.org/', 'fs.example.org') &&
      !warns('https://fs.example.org/', 'https://FS.example.org/rest.php') &&
      !warns('https://fs.example.org/filesender/', 'fs.example.org/filesender/') &&
      warns('https://fs.example.org/', 'alias.example.org') &&
      warns('https://fs.example.org/filesender/', 'fs.example.org'),
  );
});

// 17. instance configuration over http:// refused without fetching it
step(function () {
  reset(baseConfig());
  msg({ type: 'instance-config', baseUrl: 'http://fs.example.org' }).then(function (r) {
    S.ic = r;
  });
});
step(function () {
  check('insecure instance config refused', S.ic && S.ic.ok === false && S.instanceCalls === 0, [
    S.ic,
    S.instanceCalls,
  ]);
});

// 18. an upper-case scheme is normalized: the signature covers the host without it
step(function () {
  var a = globalThis.fsAccount;
  check(
    'scheme lower-cased',
    a.normalizeBaseUrl('HTTPS://FS.example.org/') === 'https://FS.example.org/rest.php' &&
      a.isInsecureUrl(a.normalizeBaseUrl('HTTP://fs.example.org')),
    a.normalizeBaseUrl('HTTPS://FS.example.org/'),
  );
});
