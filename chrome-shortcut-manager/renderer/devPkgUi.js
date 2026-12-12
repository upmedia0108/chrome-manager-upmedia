// Giao diện "Gói tiện ích thử nghiệm" (phiếu 4b, v1.11.13) — nạp SAU renderer.js (dùng eh, showToast, allProfiles, currentFiltered).
// Luồng: nhập gói → chọn gói → Cài / Tải lại / Gỡ cho Chrome đang lọc → hộp xác nhận → bảng tiến độ (main gửi sự kiện dev-pkg-progress).
(function () {
  const STATE_LABEL = {
    cho: 'Chờ', 'dang-lam': 'Đang làm', xong: 'Xong', 'bo-qua': 'Bỏ qua',
    'bo-qua-khoa': 'Bỏ qua vì khóa', 'can-lam-tay': 'Cần làm tay', loi: 'Lỗi', 'da-dung': 'Đã dừng',
  };
  const STATUS_LABEL = { 'da-cai': 'Đã cài', 'can-lam-tay': 'Cần làm tay', loi: 'Lỗi' };
  const ACTION_LABEL = { install: 'Cài', reload: 'Tải lại', remove: 'Gỡ', 'remove-dups': 'Gỡ bản cũ trùng tên', 'click-icon': 'Bấm biểu tượng' };

  let packages = [];
  let baseDir = '';
  let selected = null;       // slug
  let running = false;
  let pendingRun = null;     // { slug, action, dirs } đang chờ xác nhận
  let progress = null;       // { slug, action, order: [dir], rows: { dir: { name, state, note } } }

  const $ = id => document.getElementById(id);
  const nameOf = dir => {
    const p = (typeof allProfiles !== 'undefined' ? allProfiles : []).find(x => x.profileDirectory === dir);
    return (p && (p.shortcutName || p.chromeProfileName)) || dir;
  };
  const filteredDirs = () => (typeof currentFiltered !== 'undefined' ? currentFiltered : []).map(p => p.profileDirectory);
  const pkgOf = slug => packages.find(p => p.slug === slug) || null;
  const dupDirs = pkg => Object.entries((pkg && pkg.profiles) || {}).filter(([, v]) => v && Array.isArray(v.dupIds) && v.dupIds.length).map(([d]) => d);
  const installedDirs = pkg => Object.entries((pkg && pkg.profiles) || {}).filter(([, v]) => v && v.status === 'da-cai').map(([d]) => d);
  const installedFilteredDirs = pkg => {
    const filtered = new Set(filteredDirs());
    return installedDirs(pkg).filter(dir => filtered.has(dir));
  };
  const formatDuration = ms => {
    const value = Math.max(0, Number(ms) || 0);
    if (value < 10000) return 'dưới 10 giây';
    const total = Math.ceil(value / 10000) * 10;
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return minutes ? `khoảng ${minutes} phút${seconds ? ` ${seconds} giây` : ''}` : `khoảng ${seconds} giây`;
  };

  async function load() {
    const r = await window.app.devPkgList();
    packages = (r && r.packages) || [];
    baseDir = (r && r.baseDir) || '';
    running = !!(r && r.running);
    if (selected && !pkgOf(selected)) selected = null;
    if (!selected && packages.length) selected = packages[0].slug;
    render();
  }

  function permsHtml(pkg) {
    const perms = pkg.permissions || [];
    const hosts = pkg.hostPermissions || [];
    if (!perms.length && !hosts.length) return '<span class="text-muted">Không xin quyền nào</span>';
    const chips = list => list.map(x => `<span class="dp-chip">${eh(x)}</span>`).join('');
    return (perms.length ? `<div class="dp-perm-row"><b>Quyền:</b> ${chips(perms)}</div>` : '')
      + (hosts.length ? `<div class="dp-perm-row"><b>Truy cập trang:</b> ${chips(hosts)}</div>` : '');
  }

  function renderList() {
    const ul = $('dp-list');
    if (!packages.length) { ul.innerHTML = '<li class="dp-empty">Chưa có gói nào. Bấm "Nhập thư mục" hoặc "Nhập file .zip" để thêm gói nhà phát triển gửi.</li>'; return; }
    ul.innerHTML = '';
    packages.forEach(pkg => {
      const li = document.createElement('li');
      li.className = 'dp-item' + (pkg.slug === selected ? ' active' : '');
      const n = installedDirs(pkg).length;
      li.innerHTML = `
        <div class="dp-item-main">
          <div class="dp-item-name">${eh(pkg.name)} <span class="dp-ver">v${eh(pkg.version)}</span></div>
          <div class="dp-item-meta">${pkg.hasKey ? 'Có key (mã tiện ích cố định)' : 'Không có key'} · đã cài ${n} Chrome</div>
        </div>`;
      li.addEventListener('click', () => { if (running) return; selected = pkg.slug; render(); });
      ul.appendChild(li);
    });
  }

  function rowsHtml(pkg) {
    const entries = Object.entries(pkg.profiles || {});
    if (!entries.length) return '<div class="text-muted dp-small">Chưa Chrome nào ghi nhận gói này.</div>';
    entries.sort((a, b) => nameOf(a[0]).localeCompare(nameOf(b[0])));
    return `<table class="dp-table"><thead><tr><th>Chrome</th><th>Trạng thái</th><th>Bản</th><th>Bản trùng tên</th><th>Ghi chú</th></tr></thead><tbody>${
      entries.map(([dir, v]) => {
        const old = v.status === 'da-cai' && v.version && v.version !== pkg.version;
        return `<tr><td>${eh(nameOf(dir))}</td><td>${eh(STATUS_LABEL[v.status] || v.status)}${old ? ' <span class="dp-warn">cần tải lại</span>' : ''}</td><td>${eh(v.version || '')}</td><td>${(v.dupIds || []).length ? '<span class="dp-warn">' + (v.dupIds || []).length + '</span>' : '0'}</td><td class="dp-note-cell">${eh(v.note || '')}</td></tr>`;
      }).join('')}</tbody></table>`;
  }

  function manualHtml(pkg) {
    const bad = Object.entries(pkg.profiles || {}).filter(([, v]) => v && v.status === 'can-lam-tay');
    const hasOther = Object.entries(pkg.profiles || {}).some(([, v]) => v && v.status === 'da-cai' && v.note);
    if (!bad.length && !hasOther) return '';
    return `<div class="dp-guide">
      <div class="dp-guide-title">Làm tay cho Chrome cần làm tay</div>
      <ol>
        <li>Mở Chrome đó, gõ <b>chrome://extensions</b> vào thanh địa chỉ rồi Enter.</li>
        <li>Bật <b>Chế độ nhà phát triển</b> (góc trên bên phải).</li>
        <li>Bấm <b>Tải tiện ích đã giải nén</b>.</li>
        <li>Dán đường dẫn thư mục gói (nút bên dưới) rồi bấm Chọn thư mục.</li>
      </ol>
      <div class="dp-path">${eh(pkg.folder)}</div>
      <button class="btn btn-outline btn-sm" id="dp-copy-path">Chép đường dẫn thư mục gói</button>
    </div>`;
  }

  function renderDetail() {
    const box = $('dp-detail');
    const pkg = pkgOf(selected);
    if (!pkg) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.classList.remove('hidden');
    const nFiltered = filteredDirs().length;
    const nInstalled = installedDirs(pkg).length;
    const clickDirs = installedFilteredDirs(pkg);
    const nDup = dupDirs(pkg).length;
    box.innerHTML = `
      <div class="dp-detail-head">
        <div><b>${eh(pkg.name)}</b> <span class="dp-ver">v${eh(pkg.version)}</span></div>
        <div class="dp-detail-actions">
          <button class="btn btn-outline btn-xs" id="dp-update-folder">Cập nhật (thư mục)</button>
          <button class="btn btn-outline btn-xs" id="dp-update-zip">Cập nhật (.zip)</button>
          <button class="btn btn-danger btn-xs" id="dp-delete">Xóa gói khỏi app</button>
        </div>
      </div>
      ${pkg.hasKey ? '' : '<div class="dp-hint">Gói không có key: mã tiện ích sẽ khác giữa các máy.</div>'}
      <div class="dp-perms">${permsHtml(pkg)}</div>
      <div class="dp-runbar">
        <button class="btn btn-primary btn-sm" id="dp-run-install" ${nFiltered ? '' : 'disabled'}>Cài cho ${nFiltered} Chrome đang lọc</button>
        <button class="btn btn-secondary btn-sm" id="dp-run-reload" ${nInstalled ? '' : 'disabled'}>Tải lại bản mới cho ${nInstalled} Chrome đã cài</button>
        <button class="btn btn-danger btn-sm" id="dp-run-remove" ${nFiltered ? '' : 'disabled'}>Gỡ khỏi ${nFiltered} Chrome đang lọc</button>
      </div>
      <div class="dp-runbar"><button class="btn btn-secondary btn-sm" id="dp-run-click-icon" ${clickDirs.length ? '' : 'disabled'}>Bấm biểu tượng cho ${clickDirs.length} Chrome đã cài</button></div>
      ${nDup ? `<div class="dp-runbar"><button class="btn btn-outline btn-sm" id="dp-run-dups">Gỡ bản cũ trùng tên (${nDup} Chrome)</button></div>` : ''}
      ${rowsHtml(pkg)}
      ${manualHtml(pkg)}`;
    const on = (id, fn) => { const el = $(id); if (el) el.addEventListener('click', fn); };
    on('dp-update-folder', () => doUpdate('folder'));
    on('dp-update-zip', () => doUpdate('zip'));
    on('dp-delete', doDelete);
    on('dp-run-install', () => askRun('install', filteredDirs()));
    on('dp-run-reload', () => askRun('reload', installedDirs(pkg)));
    on('dp-run-remove', () => askRun('remove', filteredDirs()));
    on('dp-run-click-icon', () => askRun('click-icon', clickDirs));
    on('dp-run-dups', () => askRun('remove-dups', dupDirs(pkg)));
    on('dp-copy-path', () => {
      const done = () => showToast('Đã chép đường dẫn thư mục gói', 'success');
      try { navigator.clipboard.writeText(pkg.folder).then(done, () => showToast(pkg.folder, 'info')); } catch { showToast(pkg.folder, 'info'); }
    });
  }

  function render() {
    renderList();
    const busy = running || (!!progress && !progress.done);
    $('dp-import-folder').disabled = busy; $('dp-import-zip').disabled = busy;
    renderDetail();
    document.querySelectorAll('#dp-detail button').forEach(b => { if (busy) b.disabled = true; });
  }

  async function doImport(kind) {
    const r = await window.app.devPkgImport(kind);
    if (r.cancelled) return;
    if (!r.success) { showToast(r.error || 'Không nhập được gói', 'error'); return; }
    selected = r.slug;
    showToast(`Đã nhập gói "${r.name}" v${r.version}`, 'success');
    await load();
  }
  async function doUpdate(kind) {
    const r = await window.app.devPkgUpdate(selected, kind);
    if (r.cancelled) return;
    if (!r.success) { showToast(r.error || 'Không cập nhật được gói', 'error'); return; }
    showToast(`Đã cập nhật gói lên v${r.version}. Bấm "Tải lại bản mới" để áp cho Chrome đã cài.`, 'success');
    await load();
  }
  async function doDelete() {
    const pkg = pkgOf(selected);
    if (!pkg) return;
    let r = await window.app.devPkgDelete(pkg.slug, false);
    if (r.needConfirm) {
      if (!confirm(`Còn ${r.installed} Chrome ghi nhận đã cài gói "${pkg.name}".\n\nChỉ nên xóa khỏi app khi đã gỡ gói khỏi các Chrome đó (nút "Gỡ khỏi ... Chrome đang lọc").\nXóa khỏi app ngay bây giờ?`)) return;
      r = await window.app.devPkgDelete(pkg.slug, true);
    }
    if (!r.success) { showToast(r.error || 'Không xóa được gói', 'error'); return; }
    showToast('Đã xóa gói khỏi app', 'success');
    selected = null;
    await load();
  }

  // ── Xác nhận trước khi chạy ──
  function askRun(action, dirs) {
    const pkg = pkgOf(selected);
    if (!pkg || !dirs.length) return;
    pendingRun = { slug: pkg.slug, action, dirs, options: action === 'click-icon' ? { clicks: 2, intervalMs: 10000, keepOpen: false } : {} };
    const verb = { 'remove-dups': `Gỡ bản cũ trùng tên của gói "${pkg.name}" khỏi`, install: `Cài gói "${pkg.name}" v${pkg.version} cho`, reload: `Tải lại bản mới của gói "${pkg.name}" (v${pkg.version}) cho`, remove: `Gỡ gói "${pkg.name}" khỏi`, 'click-icon': `Bấm biểu tượng gói "${pkg.name}" trên` }[action];
    const box = $('dp-confirm');
    box.innerHTML = `
      <div class="dp-box-title">Xác nhận</div>
      <p><b>${verb} ${dirs.length} Chrome.</b></p>
      ${action === 'click-icon' ? `<div class="dp-perms">
        <label>Số lần bấm <input id="dp-click-count" type="number" min="1" max="10" value="2"></label>
        <label>Khoảng cách (giây) <input id="dp-click-interval" type="number" min="3" max="120" value="10"></label>
        <label><input id="dp-click-keep-open" type="checkbox"> Giữ Chrome mở sau khi xong</label>
        <p>Chạy lần lượt từng Chrome: popup tiện ích tự đóng khi chuyển sang Chrome khác.</p>
        <p id="dp-click-estimate">Thời gian dự kiến: ${eh(formatDuration(dirs.length * 35000))}.</p>
      </div>` : ''}
      ${action === 'remove' || action === 'remove-dups' ? '' : `<div class="dp-perms">${permsHtml(pkg)}</div>`}
      ${action === 'remove-dups' ? '<p>Chỉ gỡ tiện ích GIẢI NÉN có cùng tên với gói, nằm ở thư mục khác thư mục gói của app. Bản của gói và mọi tiện ích khác giữ nguyên.</p>' : ''}
      <ul class="dp-warn-list">
        <li>Trong lúc chạy, không dùng chuột và bàn phím.</li>
        <li>Chạy lần lượt từng Chrome; Chrome đang khóa sẽ bị bỏ qua.</li>
        <li>${action === 'click-icon' ? 'Chrome chưa mở sẽ được mở rồi đóng lại sau khi xong, trừ khi chọn giữ mở; Chrome đang mở sẵn giữ nguyên.' : 'Chrome chưa mở sẽ được mở rồi đóng lại sau khi xong; Chrome đang mở sẵn giữ nguyên.'}</li>
        <li>Các tab có chữ Claude.ai trong Chrome đó sẽ bị đóng.</li>
        <li>Chế độ nhà phát triển của Chrome đó sẽ được bật.</li>
      </ul>
      <div class="dp-box-actions">
        <button class="btn btn-outline" id="dp-confirm-no">Hủy</button>
        <button class="btn btn-primary" id="dp-confirm-yes">Bắt đầu</button>
      </div>`;
    box.classList.remove('hidden');
    try { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch { /* bỏ qua */ }
    $('dp-confirm-no').addEventListener('click', () => { pendingRun = null; box.classList.add('hidden'); });
    if (action === 'click-icon') {
      const updateEstimate = () => {
        const clicks = Math.max(1, Math.min(10, Number($('dp-click-count').value) || 2));
        const seconds = Math.max(3, Math.min(120, Number($('dp-click-interval').value) || 10));
        $('dp-click-estimate').textContent = `Thời gian dự kiến: ${formatDuration(dirs.length * (25000 + (clicks - 1) * seconds * 1000))}.`;
      };
      $('dp-click-count').addEventListener('input', updateEstimate);
      $('dp-click-interval').addEventListener('input', updateEstimate);
    }
    $('dp-confirm-yes').addEventListener('click', startRun);
  }

  async function startRun() {
    const job = pendingRun;
    pendingRun = null;
    $('dp-confirm').classList.add('hidden');
    if (!job) return;
    if (job.action === 'click-icon') {
      const clicks = Number($('dp-click-count').value);
      const seconds = Number($('dp-click-interval').value);
      if (!Number.isInteger(clicks) || clicks < 1 || clicks > 10 || !Number.isInteger(seconds) || seconds < 3 || seconds > 120) {
        showToast('Số lần bấm phải từ 1–10; khoảng cách phải từ 3–120 giây.', 'error');
        pendingRun = job;
        $('dp-confirm').classList.remove('hidden');
        return;
      }
      job.options = { clicks, intervalMs: seconds * 1000, keepOpen: $('dp-click-keep-open').checked };
    }
    const r = await window.app.devPkgRun(job.slug, job.action, job.dirs, job.options);
    if (!r.success) { showToast(r.error || 'Không chạy được', 'error'); return; }
    running = true;
    progress = { slug: job.slug, action: job.action, order: job.dirs.slice(), rows: {}, done: false, doneCount: 0, total: job.dirs.length, elapsedMs: 0, etaMs: 0, etaIsGuess: true, progressRatio: 0 };
    job.dirs.forEach(d => { progress.rows[d] = { name: nameOf(d), state: 'cho', note: '', durationMs: null }; });
    renderProgress();
    render();
  }

  function renderProgress() {
    const box = $('dp-progress');
    if (!progress) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    const wasHidden = box.classList.contains('hidden');
    box.classList.remove('hidden');
    if (wasHidden) { try { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch { /* bỏ qua */ } }
    const rows = progress.order.map(d => {
      const r = progress.rows[d];
      return `<tr class="dp-st-${eh(r.state)}"><td>${eh(r.name)}</td><td>${eh(STATE_LABEL[r.state] || r.state)}</td><td>${r.durationMs == null ? '—' : eh(formatDuration(r.durationMs))}</td><td class="dp-note-cell">${eh(r.note || '')}</td></tr>`;
    }).join('');
    const ratio = progress.done ? 1 : Math.max(0, Math.min(1, Number(progress.progressRatio) || 0));
    const percent = Math.round(ratio * 100);
    const current = progress.currentName ? `<div class="dp-current-step"><span class="dp-spinner"></span><b>${eh(progress.currentName)}</b> · ${eh(progress.stepLabel || 'Đang xử lý')}</div>` : '';
    const eta = progress.done ? `Tổng thời gian: ${eh(formatDuration(progress.elapsedMs))}` : `${progress.etaIsGuess ? 'Ước tính còn ' : 'Còn '}${eh(formatDuration(progress.etaMs))} · đã chạy ${eh(formatDuration(progress.elapsedMs))}`;
    box.innerHTML = `
      <div class="dp-box-title">${eh(ACTION_LABEL[progress.action] || '')}: tiến độ ${progress.done ? '(đã kết thúc)' : '(đang chạy)'}</div>
      <div class="dp-progress-track"><div class="dp-progress-fill" style="width:${percent}%"></div></div>
      <div class="dp-progress-meta"><span>${progress.doneCount || 0}/${progress.total || progress.order.length} Chrome · ${eta}</span><b>${percent}%</b></div>
      ${progress.done ? '' : `<div class="dp-no-input">Không dùng chuột và bàn phím cho tới khi xong</div>${current}`}
      <table class="dp-table"><thead><tr><th>Chrome</th><th>Trạng thái</th><th>Thời gian</th><th>Ghi chú</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="dp-box-actions">
        ${progress.done ? '<button class="btn btn-outline" id="dp-progress-close">Ẩn bảng tiến độ</button>' : '<button class="btn btn-danger" id="dp-stop">Dừng sau Chrome đang làm</button>'}
      </div>`;
    const stop = $('dp-stop');
    if (stop) stop.addEventListener('click', async () => { stop.disabled = true; stop.textContent = 'Đang dừng...'; await window.app.devPkgStop(); });
    const close = $('dp-progress-close');
    if (close) close.addEventListener('click', () => { progress = null; renderProgress(); render(); });
  }

  function onProgress(d) {
    if (!d) return;
    if (d.state === 'ket-thuc') {
      running = false;
      if (progress && progress.slug === d.slug) {
        Object.assign(progress, { done: true, counts: d.counts || {}, doneCount: d.doneCount, total: d.total, elapsedMs: d.elapsedMs, etaMs: 0, progressRatio: 1, currentName: '', stepLabel: '' });
        renderProgress();
      }
      const c = d.counts || {};
      const parts = Object.keys(c).map(k => `${STATE_LABEL[k] || k}: ${c[k]}`);
      if (typeof showToast === 'function') showToast(`${ACTION_LABEL[d.action] || 'Chạy'} xong. ${parts.join(', ')}`, (c['can-lam-tay'] || c.loi) ? 'warning' : 'success');
      load();
      return;
    }
    if (!progress || progress.slug !== d.slug) return;
    Object.assign(progress, {
      doneCount: d.doneCount, total: d.total, elapsedMs: d.elapsedMs, etaMs: d.etaMs, etaIsGuess: d.etaIsGuess,
      progressRatio: d.progressRatio, currentName: d.state === 'dang-lam' ? (d.name || nameOf(d.dir)) : '', stepLabel: d.stepLabel || '',
    });
    progress.rows[d.dir] = { ...(progress.rows[d.dir] || {}), name: d.name || nameOf(d.dir), state: d.state, note: d.note || '', durationMs: d.durationMs == null ? null : d.durationMs };
    renderProgress();
  }

  function open() {
    $('modal-devpkg').classList.remove('hidden');
    load();
  }
  function close() { $('modal-devpkg').classList.add('hidden'); }

  document.getElementById('btn-dev-pkgs').addEventListener('click', open);
  $('modal-devpkg-close').addEventListener('click', close);
  $('btn-close-devpkg').addEventListener('click', close);
  $('dp-import-folder').addEventListener('click', () => doImport('folder'));
  $('dp-import-zip').addEventListener('click', () => doImport('zip'));
  window.app.onDevPkgProgress(onProgress);
})();
