// Giao diện "Thông số máy" (ucp v2.3.0, mô-đun thong-so-may) — nạp SAU hanMucUi.js.
// Nút ở header chỉ hiện khi lõi báo mô-đun thong-so-may đang chạy. Dữ liệu máy đưa vào bằng textContent,
// không dùng innerHTML. Không tự chạy định kỳ: chỉ đọc khi mở modal hoặc bấm "Đọc lại".
// Sao chép, lưu file dùng báo cáo của lần đọc gần nhất ở tiến trình chính (giao diện không gửi chữ xuống).
(function () {
  const $ = id => document.getElementById(id);
  let dangDoc = false;
  let daDoc = false;

  const LOP_MUC = { tot: 'tsm-tot', 'trung-binh': 'tsm-tb', yeu: 'tsm-yeu', 'khong-ro': 'tsm-kr' };
  const LOP_LY_DO = { tot: 'tsm-ld-tot', 'trung-binh': 'tsm-ld-tb', 'canh-bao': 'tsm-ld-cb', yeu: 'tsm-ld-yeu', 'goi-y': 'tsm-ld-gy' };

  function soHoSoChrome() {
    try {
      // allProfiles khai báo ở renderer.js (cùng phạm vi script chung của trang)
      // eslint-disable-next-line no-undef
      return typeof allProfiles !== 'undefined' && Array.isArray(allProfiles) ? allProfiles.length : undefined;
    } catch { return undefined; }
  }

  function datNut() {
    $('tsm-doc-lai').disabled = dangDoc;
    $('tsm-doc-lai').textContent = dangDoc ? 'Đang đọc…' : 'Đọc lại';
    $('tsm-sao-chep').disabled = dangDoc || !daDoc;
    $('tsm-luu').disabled = dangDoc || !daDoc;
    $('tsm-dang-doc').classList.toggle('hidden', !dangDoc);
  }

  function xoa(el) { el.textContent = ''; }

  function veMuc(dg) {
    const el = $('tsm-muc');
    el.className = 'tsm-muc';
    if (!dg) { el.classList.add('hidden'); return; }
    el.classList.add(LOP_MUC[dg.muc] || 'tsm-kr');
    el.textContent = `Mức chung: ${dg.nhan || 'Không đủ dữ liệu'}`;
  }

  function veLyDo(dg) {
    const ul = $('tsm-ly-do');
    xoa(ul);
    ((dg && dg.lyDo) || []).forEach(l => {
      const li = document.createElement('li');
      li.className = 'tsm-ld ' + (LOP_LY_DO[l.muc] || '');
      li.textContent = String(l.noiDung || '');
      ul.appendChild(li);
    });
  }

  function veBang(bang) {
    const khung = $('tsm-bang');
    xoa(khung);
    (bang || []).forEach(nhom => {
      const box = document.createElement('div');
      box.className = 'tsm-nhom';
      const h = document.createElement('div');
      h.className = 'tsm-nhom-tieu-de';
      h.textContent = String(nhom.tieuDe || '');
      box.appendChild(h);
      const tb = document.createElement('table');
      tb.className = 'tsm-table';
      (nhom.dong || []).forEach(([nhan, gt]) => {
        const tr = document.createElement('tr');
        const th = document.createElement('th');
        th.textContent = String(nhan == null ? '' : nhan);
        const td = document.createElement('td');
        td.textContent = String(gt == null ? '' : gt);
        tr.appendChild(th);
        tr.appendChild(td);
        tb.appendChild(tr);
      });
      box.appendChild(tb);
      khung.appendChild(box);
    });
  }

  function veLoi(text) {
    veMuc(null);
    xoa($('tsm-ly-do'));
    const khung = $('tsm-bang');
    xoa(khung);
    const d = document.createElement('div');
    d.className = 'tsm-loi';
    d.textContent = text;
    khung.appendChild(d);
  }

  async function doc() {
    if (dangDoc) return;
    dangDoc = true;
    datNut();
    try {
      const r = await window.app.thongSoMayDoc({ soHoSoChrome: soHoSoChrome() });
      if (r && r.ok) {
        daDoc = true;
        veMuc(r.danhGia);
        veLyDo(r.danhGia);
        veBang(r.bang);
        const luc = r.luc ? new Date(r.luc) : new Date();
        $('tsm-luc').textContent = `Đọc lúc: ${luc.toLocaleTimeString('vi-VN')} ${luc.toLocaleDateString('vi-VN')}`;
      } else {
        veLoi((r && r.loi) || 'Không đọc được thông số máy.');
      }
    } catch (e) {
      veLoi((e && e.message) || 'Không đọc được thông số máy.');
    } finally {
      dangDoc = false;
      datNut();
    }
  }

  async function saoChep() {
    try {
      const r = await window.app.thongSoMaySaoChep();
      if (r && r.ok) showToast('Đã sao chép báo cáo. Dán vào Fiine để gửi Sếp.', 'success');
      else showToast((r && r.loi) || 'Không sao chép được báo cáo.', 'error');
    } catch (e) { showToast((e && e.message) || 'Không sao chép được báo cáo.', 'error'); }
  }

  async function luu() {
    const nut = $('tsm-luu');
    nut.disabled = true;
    try {
      const r = await window.app.thongSoMayLuu();
      if (r && r.ok) showToast(`Đã lưu ra Desktop: ${String(r.duongDan || '').split(/[\\/]/).pop()}`, 'success');
      else showToast((r && r.loi) || 'Không lưu được tệp.', 'error');
    } catch (e) {
      showToast((e && e.message) || 'Không lưu được tệp.', 'error');
    } finally { datNut(); }
  }

  function open() {
    $('modal-thongsomay').classList.remove('hidden');
    doc();
  }
  function close() { $('modal-thongsomay').classList.add('hidden'); }

  $('btn-thongsomay').addEventListener('click', open);
  $('modal-thongsomay-close').addEventListener('click', close);
  $('btn-close-thongsomay').addEventListener('click', close);
  $('modal-thongsomay').addEventListener('click', e => { if (e.target === e.currentTarget) close(); });
  $('tsm-doc-lai').addEventListener('click', doc);
  $('tsm-sao-chep').addEventListener('click', saoChep);
  $('tsm-luu').addEventListener('click', luu);

  // Hiện nút chỉ khi mô-đun thong-so-may đang chạy
  (async () => {
    try {
      if (!window.app || typeof window.app.getModuleStatus !== 'function') return;
      const ds = await window.app.getModuleStatus();
      const md = (ds || []).find(m => m && m.ten === 'thong-so-may');
      if (md && md.trangThai === 'chay') $('thongsomay-btn-wrap').classList.remove('hidden');
    } catch { /* lõi không trả trạng thái: giữ ẩn nút */ }
  })();
})();
