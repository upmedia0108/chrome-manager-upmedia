// Giao diện "Hạn mức hsa" (ucp v2.2.0, mô-đun han-muc) — nạp SAU renderer.js.
// Nút ở header chỉ hiện khi lõi báo mô-đun han-muc đang chạy (máy chủ). Chữ bảng hsa đưa vào bằng textContent,
// không dùng innerHTML. Không tự chạy định kỳ: chỉ đọc khi mở modal hoặc bấm "Làm mới".
(function () {
  const $ = id => document.getElementById(id);
  let dangDoc = false;

  function datTrangThai(tt) {
    const el = $('hm-trang-thai');
    const nutMo = $('hm-mo-bang');
    const nutLamMoi = $('hm-lam-moi');
    el.classList.remove('hm-on', 'hm-off', 'hm-err');
    if (!tt) { el.textContent = 'Không đọc được trạng thái bảng hsa.'; el.classList.add('hm-err'); nutMo.classList.add('hidden'); return; }
    if (!tt.coScript) {
      el.textContent = 'Máy này không có bảng hsa (không thấy bang_han_muc.py).';
      el.classList.add('hm-err');
    } else if (!tt.coPython) {
      el.textContent = 'Không tìm thấy Python để chạy bảng hsa.';
      el.classList.add('hm-err');
    } else if (tt.bangDangChay) {
      el.textContent = 'Bảng hsa đang chạy';
      el.classList.add('hm-on');
    } else {
      el.textContent = 'Bảng hsa đang tắt';
      el.classList.add('hm-off');
    }
    nutMo.classList.toggle('hidden', !!tt.bangDangChay || !tt.coScript);
    nutLamMoi.disabled = dangDoc || !tt.coScript || !tt.coPython;
  }

  async function lamMoiTrangThai() {
    try { datTrangThai(await window.app.hanMucTrangThai()); }
    catch { datTrangThai(null); }
  }

  function veNoiDung(dong) {
    const khung = $('hm-noi-dung');
    khung.textContent = '';
    (dong || []).forEach(text => {
      const d = document.createElement('div');
      d.className = 'hm-line' + (String(text).startsWith('* ') ? ' hm-active' : '');
      d.textContent = String(text);
      khung.appendChild(d);
    });
  }

  function veThongBao(text, loi) {
    const khung = $('hm-noi-dung');
    khung.textContent = '';
    const d = document.createElement('div');
    d.className = loi ? 'hm-msg hm-msg-err' : 'hm-msg';
    d.textContent = text;
    khung.appendChild(d);
  }

  async function doc() {
    if (dangDoc) return;
    dangDoc = true;
    const nut = $('hm-lam-moi');
    nut.disabled = true;
    nut.textContent = 'Đang đọc…';
    if (!$('hm-noi-dung').childElementCount) veThongBao('Đang đọc bảng hsa (có thể mất tới khoảng 20 giây)…', false);
    try {
      const r = await window.app.hanMucDoc();
      if (r && r.ok) {
        veNoiDung(r.dong);
        const luc = r.luc ? new Date(r.luc) : new Date();
        $('hm-luc').textContent = `Đọc lần cuối: ${luc.toLocaleTimeString('vi-VN')} ${luc.toLocaleDateString('vi-VN')}`;
      } else {
        veThongBao((r && r.loi) || 'Không đọc được bảng hsa.', true);
      }
    } catch (e) {
      veThongBao((e && e.message) || 'Không đọc được bảng hsa.', true);
    } finally {
      dangDoc = false;
      nut.textContent = 'Làm mới';
      await lamMoiTrangThai();
    }
  }

  async function moBang() {
    const nut = $('hm-mo-bang');
    nut.disabled = true;
    const cu = nut.textContent;
    nut.textContent = 'Đang mở…';
    try {
      const r = await window.app.hanMucMoBang();
      if (!r || !r.ok) showToast((r && r.loi) || 'Không mở được bảng hsa.', 'error');
      else if (r.daChay) showToast('Bảng hsa đang chạy sẵn.', 'info');
      else if (r.dangChay) showToast('Đã mở bảng hsa.', 'success');
      else showToast('Đã gửi lệnh mở bảng hsa, chưa thấy bảng lên sau 5 giây.', 'info');
    } catch (e) {
      showToast((e && e.message) || 'Không mở được bảng hsa.', 'error');
    } finally {
      nut.disabled = false;
      nut.textContent = cu;
      await lamMoiTrangThai();
    }
  }

  function open() {
    $('modal-hanmuc').classList.remove('hidden');
    lamMoiTrangThai().then(doc);
  }
  function close() { $('modal-hanmuc').classList.add('hidden'); }

  $('btn-hanmuc').addEventListener('click', open);
  $('modal-hanmuc-close').addEventListener('click', close);
  $('btn-close-hanmuc').addEventListener('click', close);
  $('modal-hanmuc').addEventListener('click', e => { if (e.target === e.currentTarget) close(); });
  $('hm-lam-moi').addEventListener('click', doc);
  $('hm-mo-bang').addEventListener('click', moBang);

  // Hiện nút chỉ khi mô-đun han-muc đang chạy (máy chủ)
  (async () => {
    try {
      if (!window.app || typeof window.app.getModuleStatus !== 'function') return;
      const ds = await window.app.getModuleStatus();
      const md = (ds || []).find(m => m && m.ten === 'han-muc');
      if (md && md.trangThai === 'chay') $('hanmuc-btn-wrap').classList.remove('hidden');
    } catch { /* lõi không trả trạng thái: giữ ẩn nút */ }
  })();
})();
