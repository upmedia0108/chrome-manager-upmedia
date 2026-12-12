// Tự động cài / tải lại / gỡ tiện ích GIẢI NÉN trong 1 Chrome bằng UI Automation của Windows (phiếu 4b, v1.11.13).
//
// Không require 'electron' → gọi được độc lập bằng script node (để thử trên hồ sơ Chrome tạm).
// Kỹ thuật đã thử đạt trên Chrome 158 (phiếu 4a): Chrome KHÔNG mở chrome://extensions từ dòng lệnh, nên gõ vào ô địa chỉ
// (UIA lớp OmniboxViewViews, ValuePattern + phím Enter), rồi chỉ dùng MÃ phần tử cố định (devMode, loadUnpacked, searchInput,
// dev-reload-button, removeButton) — không dựa chữ hiển thị nên chạy được cả giao diện tiếng Việt và tiếng Anh.
// Hộp chọn thư mục của Windows (lớp #32770): WM_SETTEXT vào ô id 1152 + BM_CLICK nút id 1.
//
// Mỗi lần gọi = 1 Chrome, 1 thao tác, 1 tiến trình PowerShell; script in ra đúng 1 dòng JSON { ok, step, verified, note }.
// Nhận diện cửa sổ của đúng profile: tái dùng chromeWindows.js (AppUserModelID, RelaunchCommand) — KHÔNG chọn theo tiêu đề.
// Đóng Chrome do app mở: chỉ WindowPattern.Close, KHÔNG diệt tiến trình (Chrome của người dùng có thể chung tiến trình).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const chromeWindows = require('./chromeWindows');

const ACTIONS = ['install', 'reload', 'remove', 'remove-dups', 'click-icon', 'close'];
const ID_RE = /^[a-p]{32}$/;
// Nhãn "Phiên bản" trên trang chi tiết (đổi theo ngôn ngữ giao diện của Chrome) — thêm ngôn ngữ khác ở đây
const VERSION_LABELS = ['Version', 'Phiên bản'];
const PIN_LABELS = ['Pin to toolbar', 'Ghim vào thanh công cụ'];
// Tab do tiện ích Claude tự mở khi tạo Chrome — đóng trước mỗi bước (khớp theo phần tên tab, không phân biệt hoa thường)
const CLAUDE_TAB_PATTERNS = ['Claude.ai'];
const STEP_LABELS = Object.freeze({
  'mo-chrome': 'Mở Chrome',
  'mo-trang': 'Mở trang Tiện ích',
  'bat-che-do-nha-phat-trien': 'Bật Chế độ nhà phát triển',
  'chon-thu-muc': 'Chọn thư mục gói',
  'kiem-lai': 'Kiểm tra kết quả',
  'tai-lai': 'Tải lại tiện ích',
  go: 'Gỡ tiện ích',
  'quet-ban-trung': 'Quét bản trùng tên',
  'go-ban-trung': 'Gỡ bản trùng tên',
  'ghim-bieu-tuong': 'Ghim biểu tượng tiện ích',
  cho: 'Chờ giữa các lần bấm',
  'bam-lan-1': 'Bấm biểu tượng lần 1',
  'bam-lan-2': 'Bấm biểu tượng lần 2',
  'bam-lan-3': 'Bấm biểu tượng lần 3',
  'bam-lan-4': 'Bấm biểu tượng lần 4',
  'bam-lan-5': 'Bấm biểu tượng lần 5',
  'bam-lan-6': 'Bấm biểu tượng lần 6',
  'bam-lan-7': 'Bấm biểu tượng lần 7',
  'bam-lan-8': 'Bấm biểu tượng lần 8',
  'bam-lan-9': 'Bấm biểu tượng lần 9',
  'bam-lan-10': 'Bấm biểu tượng lần 10',
  'dong-chrome': 'Đóng Chrome',
});

// ── Thoát chuỗi PowerShell ───────────────────────────────
// Chuỗi người dùng chỉ được đưa vào script dưới dạng chuỗi nháy đơn, nháy đơn nhân đôi.
// PowerShell coi cả 4 dấu nháy "cong" (‘ ’ ‚ ‛) là nháy đơn → nhân đôi luôn. Nháy kép, $, ` trong nháy đơn là chữ thường.
function psQuote(s) {
  const t = String(s === undefined || s === null ? '' : s).replace(/['‘’‚‛]/g, m => m + m);
  return "'" + t + "'";
}

// ── Script PowerShell ────────────────────────────────────
// Phần tĩnh (không chứa dấu backtick và "${" để đặt trong String.raw)
const PS_BODY = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
if (-not ([System.Management.Automation.PSTypeName]'UPMExt.W').Type) {
Add-Type -Namespace UPMExt -Name W -MemberDefinition @'
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string l);
[DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
[DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int n);
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr extra);
'@
}
$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]
$PC = [System.Windows.Automation.PropertyCondition]
$CT = [System.Windows.Automation.ControlType]
$VP = [System.Windows.Automation.ValuePattern]
$IP = [System.Windows.Automation.InvokePattern]
$TP = [System.Windows.Automation.TogglePattern]
$WP = [System.Windows.Automation.WindowPattern]
$script:UpmHwnd = [IntPtr][long]$hwndNum
$script:Res = @{ ok = $false; step = 'chua-lam'; verified = $false; note = '' }

function Fail([string]$step, [string]$note) { throw ('UPM|' + $step + '|' + $note) }
function Has-Text([string]$s, [string]$sub) { return ($s -and $sub -and ($s.IndexOf($sub, [StringComparison]::OrdinalIgnoreCase) -ge 0)) }

# Đưa cửa sổ Chrome của profile lên trước (khôi phục nếu thu nhỏ; mẹo phím Alt như chromeWindows.buildFocusScript); không được thì dừng
function Focus-Win {
  if ([UPMExt.W]::IsIconic($script:UpmHwnd)) { [void][UPMExt.W]::ShowWindowAsync($script:UpmHwnd, 9); Start-Sleep -Milliseconds 400 }
  for ($i = 0; $i -lt 3; $i++) {
    $ok = [UPMExt.W]::SetForegroundWindow($script:UpmHwnd)
    if (-not $ok) {
      [UPMExt.W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [UPMExt.W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
      $ok = [UPMExt.W]::SetForegroundWindow($script:UpmHwnd)
    }
    Start-Sleep -Milliseconds 250
    if ([UPMExt.W]::GetForegroundWindow() -eq $script:UpmHwnd) { return }
  }
  Fail 'khong-dua-len-truoc' 'Windows khong cho dua cua so Chrome len truoc'
}
# Chỉ gửi phím khi cửa sổ Chrome của profile đang ở trước (không gửi nhầm sang ứng dụng khác)
function Send-Safe([string]$keys) { Focus-Win; [System.Windows.Forms.SendKeys]::SendWait($keys) }

function Find-Id($root, [string]$id, [int]$sec) {
  $end = (Get-Date).AddSeconds($sec)
  while ((Get-Date) -lt $end) {
    $e = $root.FindFirst($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, $id)))
    if ($e) { return $e }
    Start-Sleep -Milliseconds 300
  }
  return $null
}
function Visible-List($root, [string]$id) {
  $all = $root.FindAll($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, $id)))
  $out = @()
  foreach ($e in $all) { if ((-not $e.Current.IsOffscreen) -and $e.Current.BoundingRectangle.Width -gt 0) { $out += $e } }
  return ,$out
}
function Do-Invoke($el) {
  $p = $null
  if ($el.TryGetCurrentPattern($IP::Pattern, [ref]$p)) { $p.Invoke(); return $true }
  if ($el.TryGetCurrentPattern($TP::Pattern, [ref]$p)) { $p.Toggle(); return $true }
  return $false
}
function Toggle-State($el) {
  $p = $null
  if ($el.TryGetCurrentPattern($TP::Pattern, [ref]$p)) { return $p.Current.ToggleState.ToString() }
  return 'n/a'
}

# Ô địa chỉ
function Get-Omni($w) {
  $o = $w.FindFirst($TS::Descendants, (New-Object $PC($AE::ClassNameProperty, 'OmniboxViewViews')))
  if (-not $o) { Fail 'khong-thay-o-dia-chi' 'Khong tim thay o dia chi cua Chrome' }
  return $o
}
function Omni-Value($w) {
  try { return [string]((Get-Omni $w).GetCurrentPattern($VP::Pattern).Current.Value) } catch { return '' }
}
function Go-Url($w, [string]$url) {
  Focus-Win
  $o = Get-Omni $w
  $o.SetFocus(); Start-Sleep -Milliseconds 250
  $o.GetCurrentPattern($VP::Pattern).SetValue($url)
  Send-Safe '{ENTER}'
}

# Đóng các tab Claude.ai (nếu tất cả tab đều là tab Claude thì mở tab mới trước để cửa sổ không tắt)
function Get-Tabs($w) { return ,@($w.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, $CT::TabItem)))) }
function Is-ClaudeTab($t) {
  $n = $t.Current.Name
  foreach ($p in $claudePats) { if (Has-Text $n $p) { return $true } }
  return $false
}
function Close-ClaudeTabs($w) {
  $closed = 0
  for ($i = 0; $i -lt 8; $i++) {
    $tabs = Get-Tabs $w
    $cl = @($tabs | Where-Object { Is-ClaudeTab $_ })
    if ($cl.Count -eq 0) { break }
    if ($cl.Count -eq $tabs.Count) { Send-Safe '^t'; Start-Sleep -Milliseconds 900; continue }
    $btn = $cl[0].FindFirst($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, $CT::Button)))
    if (-not $btn) { break }
    $p = $null
    if ($btn.TryGetCurrentPattern($IP::Pattern, [ref]$p)) { $p.Invoke(); $closed++ } else { break }
    Start-Sleep -Milliseconds 600
  }
  return $closed
}

# Mở trang Tiện ích: đóng tab Claude.ai, gõ địa chỉ, KIỂM ô địa chỉ, chờ phần tử trang; thử lại tối đa 3 lần
function Open-Ext($w) {
  $last = ''
  for ($try = 1; $try -le 3; $try++) {
    [void](Close-ClaudeTabs $w)
    if ($try -eq 1) { Go-Url $w 'chrome://extensions' } else { Go-Url $w 'chrome://extensions/' }
    Start-Sleep -Milliseconds 700
    $last = Omni-Value $w
    # Phải là trang danh sách: ô địa chỉ có extensions và KHÔNG còn ?id=; nút quay lại (closeButton) của trang chi tiết phải vắng mặt
    if ($last.Contains('extensions') -and -not $last.Contains('?id=')) {
      $gone = $false; $endGone = (Get-Date).AddSeconds(8)
      while ((Get-Date) -lt $endGone) {
        if (-not $w.FindFirst($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, 'closeButton')))) { $gone = $true; break }
        Start-Sleep -Milliseconds 300
      }
      if (-not $gone) { continue }
      $end = (Get-Date).AddSeconds(10)
      while ((Get-Date) -lt $end) {
        foreach ($id in @('devMode', 'searchInput')) {
          if ($w.FindFirst($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, $id)))) { return }
        }
        Start-Sleep -Milliseconds 300
      }
    }
  }
  Fail 'khong-mo-duoc-trang-tien-ich' ('gia tri o dia chi: ' + $last)
}
function Ensure-Dev($w) {
  $d = Find-Id $w 'devMode' 10
  if (-not $d) { Fail 'khong-thay-devMode' 'Khong thay nut Che do nha phat trien' }
  if ((Toggle-State $d) -ne 'On') {
    [void](Do-Invoke $d); Start-Sleep -Milliseconds 800
    $d2 = Find-Id $w 'devMode' 5
    if ($d2 -and (Toggle-State $d2) -eq 'Off') { Fail 'khong-bat-duoc-devMode' 'Khong bat duoc Che do nha phat trien' }
  }
}
# Gõ tên vào ô tìm của trang Tiện ích
function Search-Ext($w, [string]$name) {
  Focus-Win
  $s = Find-Id $w 'searchInput' 6
  if (-not $s) { Fail 'khong-thay-o-tim' 'Khong thay o tim tien ich' }
  $s.SetFocus(); Start-Sleep -Milliseconds 200
  $s.GetCurrentPattern($VP::Pattern).SetValue($name)
  Start-Sleep -Milliseconds 1300
}

$script:Extra = @{ version = ''; versionMatch = $false; dupIds = @(); removed = @(); skipped = @(); scanNote = '' }
$mdcCond = New-Object $PC($AE::ClassNameProperty, 'MdTextButton')

# ── Trang chi tiết theo MÃ tiện ích (chrome://extensions/?id=<mã>) ──
function Texts-Of($w) {
  $out = @()
  foreach ($e in $w.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, $CT::Text)))) { $out += [string]$e.Current.Name }
  return ,$out
}
# Có mặt = có closeButton (nút quay lại) VÀ Text đúng bằng mã. Mã không tồn tại thì Chrome hiện trang danh sách (không có closeButton)
function Detail-Present($w, [string]$id) {
  $cb = $w.FindFirst($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, 'closeButton')))
  if (-not $cb) { return $false }
  $c = New-Object System.Windows.Automation.AndCondition((New-Object $PC($AE::NameProperty, $id)), (New-Object $PC($AE::ControlTypeProperty, $CT::Text)))
  return [bool]($w.FindFirst($TS::Descendants, $c))
}
# Gõ địa chỉ, KIỂM ô địa chỉ (thử lại 3 lần), chờ tối đa 8 giây. true = có mặt, false = vắng mặt
function Open-Detail($w, [string]$id) {
  $last = ''
  for ($try = 1; $try -le 3; $try++) {
    [void](Close-ClaudeTabs $w)
    Go-Url $w ('chrome://extensions/?id=' + $id)
    Start-Sleep -Milliseconds 700
    $last = Omni-Value $w
    if ($last.Contains('extensions')) {
      $end = (Get-Date).AddSeconds(8)
      while ((Get-Date) -lt $end) {
        if (Detail-Present $w $id) { return $true }
        Start-Sleep -Milliseconds 300
      }
      return $false
    }
  }
  Fail 'khong-mo-duoc-trang-chi-tiet' ('gia tri o dia chi: ' + $last)
}
# Phiên bản trên trang chi tiết: Text ngay sau Text nhãn (Version / Phiên bản...); dự phòng: Text đúng bằng phiên bản mong đợi
function Get-Version($w, [string]$expect) {
  $t = Texts-Of $w
  $ver = ''
  for ($i = 0; $i -lt ($t.Count - 1); $i++) {
    $n = ([string]$t[$i]).Trim().TrimEnd(':').Trim()
    foreach ($l in $verLabels) { if ($n -ieq $l) { $ver = ([string]$t[$i + 1]).Trim(); break } }
    if ($ver) { break }
  }
  $match = $false
  if ($ver) { $match = ($expect -ne '' -and $ver -eq $expect) }
  elseif ($expect -ne '' -and ($t -contains $expect)) { $ver = $expect; $match = $true }
  return @{ version = $ver; match = $match }
}
function Note-Version($w) {
  $v = Get-Version $w $expectVersion
  $script:Extra.version = [string]$v.version
  $script:Extra.versionMatch = [bool]$v.match
}
# Bản trùng tên: trang danh sách lọc theo tên, đọc các Text mã (32 ký tự a-p) khác mã của gói. Không tự gỡ; lỗi thì ghi chú, không làm hỏng kết quả
function Scan-Dups($w) {
  Write-Output 'UPMSTEP|quet-ban-trung'
  try {
    Open-Ext $w
    Ensure-Dev $w
    Search-Ext $w $extName
    # Trang danh sách: Text mã là chuỗi liền "ID: <mã>" (nhãn đổi theo ngôn ngữ) — cùng logic extractIdsFromTexts trong JS
    $ids = @(); $seen = 0
    foreach ($n in (Texts-Of $w)) {
      if ($n.Length -le 80 -and $n -cmatch '(?:^|[\s:])([a-p]{32})$') {
        $seen++
        $found = $Matches[1]
        if ($found -ne $extId -and -not ($ids -contains $found)) { $ids += $found }
      }
    }
    if ($seen -eq 0) { $script:Extra.scanNote = 'khong doc duoc ma tren trang danh sach' }
    $script:Extra.dupIds = @($ids)
  } catch { $script:Extra.dupIds = @(); $script:Extra.scanNote = [string]$_.Exception.Message }
}

function Do-Install($w) {
  Write-Output 'UPMSTEP|mo-trang'
  if (Open-Detail $w $extId) {
    Note-Version $w
    $script:Res = @{ ok = $true; step = 'da-co-san'; verified = $true; note = 'Tien ich ma nay da co san, khong tai lai goi' }
    Scan-Dups $w
    return
  }
  Open-Ext $w
  Write-Output 'UPMSTEP|bat-che-do-nha-phat-trien'
  Ensure-Dev $w
  Write-Output 'UPMSTEP|chon-thu-muc'
  $load = Find-Id $w 'loadUnpacked' 6
  if (-not $load) { Fail 'khong-thay-loadUnpacked' 'Khong thay nut Tai tien ich da giai nen' }
  if (-not (Do-Invoke $load)) { Fail 'khong-bam-duoc-loadUnpacked' 'Khong bam duoc nut Tai tien ich da giai nen' }
  $dlg = $null; $wpid = $w.Current.ProcessId; $end = (Get-Date).AddSeconds(10)
  while ((-not $dlg) -and (Get-Date) -lt $end) {
    foreach ($c in $AE::RootElement.FindAll($TS::Children, (New-Object $PC($AE::ClassNameProperty, '#32770')))) {
      if ($c.Current.ProcessId -eq $wpid) { $dlg = $c; break }
    }
    if (-not $dlg) { $dlg = $w.FindFirst($TS::Descendants, (New-Object $PC($AE::ClassNameProperty, '#32770'))) }
    if (-not $dlg) { Start-Sleep -Milliseconds 250 }
  }
  if (-not $dlg) { Fail 'khong-thay-hop-thoai' 'Khong thay hop chon thu muc' }
  $edit = $dlg.FindFirst($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, '1152')))
  if (-not $edit) { Fail 'khong-thay-o-thu-muc' 'Khong thay o nhap thu muc trong hop thoai' }
  [void][UPMExt.W]::SendMessage([IntPtr]$edit.Current.NativeWindowHandle, 0x000C, [IntPtr]::Zero, $folder)
  $okBtn = [UPMExt.W]::GetDlgItem([IntPtr]$dlg.Current.NativeWindowHandle, 1)
  if ($okBtn -eq [IntPtr]::Zero) { Fail 'khong-thay-nut-ok' 'Khong thay nut OK trong hop thoai' }
  [void][UPMExt.W]::SendMessage($okBtn, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 2000
  Write-Output 'UPMSTEP|kiem-lai'
  if (Open-Detail $w $extId) {
    Note-Version $w
    $script:Res = @{ ok = $true; step = 'cai'; verified = $true; note = '' }
  } else {
    $script:Res = @{ ok = $false; step = 'kiem-lai-that-bai'; verified = $false; note = ('sau khi tai, khong thay tien ich ma ' + $extId) }
  }
  Scan-Dups $w
}

function Do-Reload($w) {
  Write-Output 'UPMSTEP|mo-trang'
  if (-not (Open-Detail $w $extId)) { Fail 'khong-thay-tien-ich' ('Chrome nay khong co tien ich ma ' + $extId) }
  $rl = Find-Id $w 'dev-reload-button' 3
  if (-not $rl) {
    Open-Ext $w
    Write-Output 'UPMSTEP|bat-che-do-nha-phat-trien'
    Ensure-Dev $w
    if (-not (Open-Detail $w $extId)) { Fail 'khong-thay-tien-ich' ('Chrome nay khong co tien ich ma ' + $extId) }
    $rl = Find-Id $w 'dev-reload-button' 6
  }
  if (-not $rl) { Fail 'khong-thay-dev-reload-button' 'Khong thay nut Tai lai cua tien ich' }
  Write-Output 'UPMSTEP|tai-lai'
  if (-not (Do-Invoke $rl)) { Fail 'khong-bam-duoc-tai-lai' 'Khong bam duoc nut Tai lai' }
  Start-Sleep -Milliseconds 2000
  Write-Output 'UPMSTEP|kiem-lai'
  $pres = $false; $end = (Get-Date).AddSeconds(8)
  while ((-not $pres) -and (Get-Date) -lt $end) { if (Detail-Present $w $extId) { $pres = $true } else { Start-Sleep -Milliseconds 300 } }
  if ($pres) { Note-Version $w }
  $script:Res = @{ ok = $pres; step = 'tai-lai'; verified = $pres; note = '' }
  Scan-Dups $w
}

# Gỡ tiện ích của trang chi tiết đang mở: bấm Hyperlink trong remove-extension; hộp xác nhận hiện TRONG cửa sổ chính
# (2 nút MdTextButton mới: Remove/Cancel hay Xóa/Hủy) → bấm nút MỚI đầu tiên
function Remove-Current($w) {
  $before = @{}
  foreach ($b in $w.FindAll($TS::Descendants, $mdcCond)) { $before[(($b.GetRuntimeId()) -join '.')] = $true }
  $grp = Find-Id $w 'remove-extension' 4
  if (-not $grp) { Fail 'khong-thay-remove-extension' 'Khong thay khoi go tien ich tren trang chi tiet' }
  $link = $grp.FindFirst($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, $CT::Hyperlink)))
  if (-not $link) { Fail 'khong-thay-remove-extension' 'Khong thay lien ket Go tien ich' }
  if (-not (Do-Invoke $link)) { Fail 'khong-bam-duoc-nut-go' 'Khong bam duoc lien ket Go tien ich' }
  $new = @(); $end = (Get-Date).AddSeconds(8)
  while ((Get-Date) -lt $end) {
    $new = @()
    foreach ($b in $w.FindAll($TS::Descendants, $mdcCond)) { if (-not $before.ContainsKey((($b.GetRuntimeId()) -join '.'))) { $new += $b } }
    if ($new.Count -ge 2) { break }
    Start-Sleep -Milliseconds 300
  }
  if ($new.Count -lt 2) { Fail 'khong-thay-hop-xac-nhan' 'Khong thay hop xac nhan go tien ich' }
  # Hộp xác nhận cần ~1 giây để hiện xong; bấm sớm hơn Chrome bỏ qua (đo 12/12/2026). Bấm, kiểm hộp đã đóng, chưa đóng thì bấm lại (tối đa 3 lần)
  $ids = @($new | ForEach-Object { (($_.GetRuntimeId()) -join '.') })
  for ($k = 1; $k -le 3; $k++) {
    Start-Sleep -Milliseconds 1000
    try { [void](Do-Invoke $new[0]) } catch { }
    Start-Sleep -Milliseconds 800
    $still = $false
    foreach ($b in $w.FindAll($TS::Descendants, $mdcCond)) { if ($ids -contains (($b.GetRuntimeId()) -join '.')) { $still = $true; break } }
    if (-not $still) { break }
  }
  Start-Sleep -Milliseconds 1000
}
function Do-Remove($w) {
  Write-Output 'UPMSTEP|mo-trang'
  if (-not (Open-Detail $w $extId)) {
    $script:Res = @{ ok = $true; step = 'da-vang'; verified = $true; note = 'Chrome nay khong con tien ich ma nay' }
    return
  }
  Write-Output 'UPMSTEP|go'
  Remove-Current $w
  Write-Output 'UPMSTEP|kiem-lai'
  $gone = -not (Open-Detail $w $extId)
  $script:Res = @{ ok = $gone; step = 'go'; verified = $gone; note = $(if ($gone) { '' } else { 'tien ich van con sau khi go' }) }
}
# Gỡ bản trùng tên: CHỈ khi trang chi tiết có Text tên (id 'name') đúng bằng tên gói VÀ là tiện ích giải nén (Hyperlink đường dẫn ~\ hoặc X:\). Không bao giờ gỡ mã của gói
function Do-RemoveDups($w) {
  Write-Output 'UPMSTEP|quet-ban-trung'
  $removed = New-Object System.Collections.ArrayList
  $skipped = New-Object System.Collections.ArrayList
  $failed = 0
  foreach ($id in $dupIds) {
    if ($id -eq $extId) { [void]$skipped.Add($id + ':ma-cua-goi'); continue }
    try {
      if (-not (Open-Detail $w $id)) { [void]$skipped.Add($id + ':khong-con'); continue }
      $nm = $w.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.AndCondition((New-Object $PC($AE::AutomationIdProperty, 'name')), (New-Object $PC($AE::ControlTypeProperty, $CT::Text)))))
      $nmv = ''
      if ($nm) { $nmv = [string]$nm.Current.Name }
      if (-not [string]::Equals($nmv.Trim(), $extName.Trim(), [StringComparison]::Ordinal)) { [void]$skipped.Add($id + ':khac-ten'); continue }
      $unp = $false
      foreach ($lnk in $w.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, $CT::Hyperlink)))) {
        if ([string]$lnk.Current.Name -match '^(~\\|[A-Za-z]:\\)') { $unp = $true; break }
      }
      if (-not $unp) { [void]$skipped.Add($id + ':khong-phai-giai-nen'); continue }
      Write-Output 'UPMSTEP|go-ban-trung'
      Remove-Current $w
      if (Open-Detail $w $id) { $failed++; [void]$skipped.Add($id + ':van-con-sau-khi-go') } else { [void]$removed.Add($id) }
    } catch { $failed++; [void]$skipped.Add($id + ':loi: ' + [string]$_.Exception.Message) }
  }
  $script:Extra.removed = @($removed.ToArray())
  $script:Extra.skipped = @($skipped.ToArray())
  $script:Res = @{ ok = ($failed -eq 0); step = 'go-ban-trung'; verified = ($failed -eq 0); note = ('da go ' + $removed.Count + ', bo qua ' + $skipped.Count) }
}
# Chốt chặn hồ sơ: dòng lệnh tiến trình sở hữu cửa sổ phải đúng user-data-dir mong đợi (không đoán, không đọc được thì dừng)
# Bấm đúng biểu tượng tiện ích đã ghim. Không dùng InvokePattern trên ToolbarActionView và không thao tác trong popup.
function Snapshot-DocumentRuntimeIds($w) {
  try {
    $ids = @{}
    $procId = $w.Current.ProcessId
    $topCond = New-Object $PC($AE::ProcessIdProperty, $procId)
    $documentCond = New-Object $PC($AE::ControlTypeProperty, $CT::Document)
    foreach ($topWin in $AE::RootElement.FindAll($TS::Children, $topCond)) {
      foreach ($documentEl in $topWin.FindAll($TS::Descendants, $documentCond)) {
        $runtimeId = (($documentEl.GetRuntimeId()) -join '.')
        if ($runtimeId) { $ids[$runtimeId] = $true }
      }
    }
    return @{ ok = $true; ids = $ids }
  } catch { return @{ ok = $false; ids = @{} } }
}
function Find-NewPopupDocument($w, $before, $iconRect) {
  if (-not $before.ok) { return @{ open = $null; title = '' } }
  try {
    $procId = $w.Current.ProcessId
    $topCond = New-Object $PC($AE::ProcessIdProperty, $procId)
    $documentCond = New-Object $PC($AE::ControlTypeProperty, $CT::Document)
    $regionLeft = $iconRect.X - 500
    $regionRight = $iconRect.X + $iconRect.Width + 500
    $regionTop = $iconRect.Y + $iconRect.Height
    $regionBottom = $regionTop + 700
    $end = (Get-Date).AddSeconds(3)
    while ((Get-Date) -lt $end) {
      foreach ($topWin in $AE::RootElement.FindAll($TS::Children, $topCond)) {
        foreach ($documentEl in $topWin.FindAll($TS::Descendants, $documentCond)) {
          $runtimeId = (($documentEl.GetRuntimeId()) -join '.')
          if (-not $runtimeId -or $before.ids.ContainsKey($runtimeId)) { continue }
          $documentRect = $documentEl.Current.BoundingRectangle
          $intersects = ($documentRect.Width -gt 0 -and $documentRect.Height -gt 0 -and
            $documentRect.X -lt $regionRight -and ($documentRect.X + $documentRect.Width) -gt $regionLeft -and
            $documentRect.Y -lt $regionBottom -and ($documentRect.Y + $documentRect.Height) -gt $regionTop)
          if ($intersects) {
            $popupTitle = [string]$documentEl.Current.Name
            if ($popupTitle.Length -gt 80) { $popupTitle = $popupTitle.Substring(0, 80) }
            return @{ open = $true; title = $popupTitle }
          }
        }
      }
      Start-Sleep -Milliseconds 200
    }
    return @{ open = $false; title = '' }
  } catch { return @{ open = $null; title = '' } }
}
function Ensure-Pinned($w) {
  $pinButton = $null
  foreach ($buttonEl in $w.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, $CT::Button)))) {
    if ($pinLabels -contains [string]$buttonEl.Current.Name) { $pinButton = $buttonEl; break }
  }
  if (-not $pinButton) { Fail 'khong-thay-nut-ghim' 'Khong thay nut ghim bieu tuong tren trang chi tiet' }
  if ((Toggle-State $pinButton) -eq 'Off') {
    Write-Output 'UPMSTEP|ghim-bieu-tuong'
    if (-not (Do-Invoke $pinButton)) { Fail 'khong-ghim-duoc-bieu-tuong' 'Khong bat duoc nut ghim bieu tuong' }
    Start-Sleep -Milliseconds 800
    if ((Toggle-State $pinButton) -eq 'Off') { Fail 'khong-ghim-duoc-bieu-tuong' 'Nut ghim van dang tat' }
  }
}
function Find-ToolbarIcon($w) {
  $iconMatches = @()
  foreach ($toolbarEl in $w.FindAll($TS::Descendants, (New-Object $PC($AE::ClassNameProperty, 'ToolbarActionView')))) {
    if ($toolbarEl.Current.Name -eq $extName) { $iconMatches += $toolbarEl }
  }
  if ($iconMatches.Count -ne 1) { Fail 'bieu-tuong-khac-1' ('Tim thay ' + $iconMatches.Count + ' bieu tuong cung ten') }
  return $iconMatches[0]
}
function Do-ClickIcon($w) {
  Write-Output 'UPMSTEP|mo-trang'
  if (-not (Open-Detail $w $extId)) { Fail 'khong-co-tien-ich' ('Chrome nay khong co tien ich ma ' + $extId) }
  Ensure-Pinned $w
  Send-Safe '^t'
  Start-Sleep -Milliseconds 500
  Go-Url $w 'chrome://newtab'
  Start-Sleep -Milliseconds 1000
  $clickRows = New-Object System.Collections.ArrayList
  for ($clickNo = 1; $clickNo -le $clickCount; $clickNo++) {
    Write-Output ('UPMSTEP|bam-lan-' + $clickNo)
    Focus-Win
    $iconEl = Find-ToolbarIcon $w
    $iconRect = $iconEl.Current.BoundingRectangle
    $pointX = [int]($iconRect.X + $iconRect.Width / 2)
    $pointY = [int]($iconRect.Y + $iconRect.Height / 2)
    $atPoint = $AE::FromPoint((New-Object System.Windows.Point($pointX, $pointY)))
    if ($atPoint.Current.ClassName -ne 'ToolbarActionView' -or $atPoint.Current.Name -ne $extName) {
      Fail 'diem-bam-khong-khop' 'Phan tu tai tam bieu tuong khong khop ten va lop can bam'
    }
    $documentsBefore = Snapshot-DocumentRuntimeIds $w
    $clickStarted = Get-Date
    [void][UPMExt.W]::SetCursorPos($pointX, $pointY)
    Start-Sleep -Milliseconds 100
    [UPMExt.W]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
    [UPMExt.W]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
    $popupResult = Find-NewPopupDocument $w $documentsBefore $iconRect
    [void]$clickRows.Add(@{ at = $clickStarted.ToUniversalTime().ToString('o'); popupOpen = $popupResult.open; popupTitle = $popupResult.title })
    if ($clickNo -lt $clickCount) {
      Write-Output 'UPMSTEP|cho'
      $remainMs = $intervalValue - [int]((Get-Date) - $clickStarted).TotalMilliseconds
      if ($remainMs -gt 0) { Start-Sleep -Milliseconds $remainMs }
    }
  }
  Write-Output 'UPMSTEP|kiem-lai'
  $script:Res = @{ ok = $true; step = 'bam-bieu-tuong'; verified = $true; clicks = @($clickRows); note = '' }
}

function Norm-Path([string]$p) { return ($p -replace '"', '' -replace "'", '' -replace '/', '\').TrimEnd('\').ToLowerInvariant() }
# Đọc --user-data-dir từ dòng lệnh (cùng logic với parseUserDataDirArg trong JS): 3 dạng
#   --user-data-dir="D:\a b\ud"   "--user-data-dir=D:\a b\ud"   --user-data-dir=D:\ab\ud
# Dạng hỏng (không có dấu =, thiếu nháy đóng, giá trị rỗng) → ok=false
function Get-UdArg([string]$cmd) {
  $r = @{ present = $false; value = ''; ok = $true }
  $m = [regex]::Match($cmd, '--user-data-dir', 'IgnoreCase')
  if (-not $m.Success) { return $r }
  $r.present = $true
  $s = $m.Index + $m.Length
  if ($s -ge $cmd.Length -or $cmd[$s] -ne '=') { $r.ok = $false; return $r }
  $s++
  $v = ''
  if ($m.Index -gt 0 -and $cmd[$m.Index - 1] -eq '"') {
    $e = $cmd.IndexOf('"', $s)
    if ($e -lt 0) { $r.ok = $false; return $r }
    $v = $cmd.Substring($s, $e - $s)
  } elseif ($s -lt $cmd.Length -and $cmd[$s] -eq '"') {
    $e = $cmd.IndexOf('"', $s + 1)
    if ($e -lt 0) { $r.ok = $false; return $r }
    $v = $cmd.Substring($s + 1, $e - $s - 1)
  } else {
    $e = $s
    while ($e -lt $cmd.Length -and -not [char]::IsWhiteSpace($cmd[$e])) { $e++ }
    $v = $cmd.Substring($s, $e - $s)
  }
  if (-not $v.Trim()) { $r.ok = $false; return $r }
  $r.value = $v
  return $r
}
function Check-Profile($w) {
  $cmd = ''
  try { $cmd = [string](Get-CimInstance Win32_Process -Filter ('ProcessId=' + [int]$w.Current.ProcessId)).CommandLine } catch { Fail 'sai-ho-so-chrome' 'Khong doc duoc dong lenh cua tien trinh Chrome' }
  if (-not $cmd) { Fail 'sai-ho-so-chrome' 'Dong lenh cua tien trinh Chrome rong' }
  $a = Get-UdArg $cmd
  if ($a.present -and -not $a.ok) { Fail 'sai-ho-so-chrome' 'Khong doc duoc doi so --user-data-dir trong dong lenh Chrome' }
  $f = Norm-Path $a.value
  if ($udExpect -ne '') {
    if ($f -ne (Norm-Path $udExpect)) { Fail 'sai-ho-so-chrome' 'Cua so khong thuoc thu muc du lieu Chrome da chon' }
  } elseif ($f -ne '' -and $f -ne (Norm-Path $udDefault)) { Fail 'sai-ho-so-chrome' 'Cua so thuoc thu muc du lieu Chrome khac, khong phai mac dinh' }
}
function Do-Close($w) {
  $p = $null
  if ($w.TryGetCurrentPattern($WP::Pattern, [ref]$p)) { $p.Close(); $script:Res = @{ ok = $true; step = 'dong'; verified = $false; note = '' } }
  else { Fail 'khong-co-WindowPattern' 'Cua so Chrome khong ho tro dong bang UIA' }
}

try {
  $win = $AE::FromHandle($script:UpmHwnd)
  Check-Profile $win
  switch ($action) {
    'install' { Do-Install $win }
    'reload'  { Do-Reload $win }
    'remove'  { Do-Remove $win }
    'remove-dups' { Do-RemoveDups $win }
    'click-icon' { Do-ClickIcon $win }
    'close'   { Do-Close $win }
    default   { Fail 'thao-tac-la' $action }
  }
} catch {
  $m = [string]$_.Exception.Message
  if ($m.StartsWith('UPM|')) { $p = $m.Split('|', 3); $script:Res = @{ ok = $false; step = $p[1]; verified = $false; note = $p[2] } }
  else { $script:Res = @{ ok = $false; step = 'loi-script'; verified = $false; note = $m } }
}
foreach ($k in @($script:Extra.Keys)) { $script:Res[$k] = $script:Extra[$k] }
Write-Output (ConvertTo-Json -InputObject $script:Res -Compress)
`;

// Dựng script cho 1 thao tác. Mọi chuỗi người dùng đi qua psQuote; hwnd phải là số nguyên dương.
function defaultUserDataDir() { return path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'User Data'); }
// Hồ sơ mặc định = không truyền user-data-dir, hoặc trùng thư mục mặc định của Chrome
function isDefaultUserDataDir(userDataDir, defaultDir = defaultUserDataDir()) {
  return !String(userDataDir || '').trim() || normPath(userDataDir) === normPath(defaultDir);
}

function normalizeClickOptions(options = {}) {
  const clicks = options.clicks === undefined ? 2 : Number(options.clicks);
  const intervalMs = options.intervalMs === undefined ? 10000 : Number(options.intervalMs);
  if (!Number.isInteger(clicks) || clicks < 1 || clicks > 10) throw new Error('Số lần bấm phải từ 1 đến 10');
  if (!Number.isInteger(intervalMs) || intervalMs < 3000 || intervalMs > 120000) throw new Error('Khoảng cách phải từ 3000 đến 120000 ms');
  return { clicks, intervalMs, keepOpen: options.keepOpen === true };
}

function buildAutomationScript({ action, hwnd, folder = '', extName = '', extId = '', expectVersion = '', dupIds = [], clicks = 2, intervalMs = 10000, claudePatterns = CLAUDE_TAB_PATTERNS, userDataDir = '', defaultUserDataDir: defDir } = {}) {
  if (!ACTIONS.includes(action)) throw new Error('Thao tác không hợp lệ: ' + action);
  if (!/^\d{1,19}$/.test(String(hwnd)) || /^0+$/.test(String(hwnd))) throw new Error('hwnd không hợp lệ');
  if (action === 'install' && !String(folder).trim()) throw new Error('Thiếu thư mục gói');
  if (['install', 'reload', 'remove', 'remove-dups', 'click-icon'].includes(action) && !String(extName).trim()) throw new Error('Thiếu tên tiện ích');
  if (['install', 'reload', 'remove', 'remove-dups', 'click-icon'].includes(action) && !ID_RE.test(String(extId))) throw new Error('Mã tiện ích không hợp lệ (cần 32 ký tự a-p)');
  const clickOpts = normalizeClickOptions({ clicks, intervalMs });
  const clickCount = clickOpts.clicks;
  const intervalValue = clickOpts.intervalMs;
  const dups = Array.isArray(dupIds) ? dupIds.map(String) : [];
  for (const d of dups) {
    if (!ID_RE.test(d)) throw new Error('Mã bản trùng không hợp lệ');
    if (d === String(extId)) throw new Error('Không được gỡ mã của chính gói');
  }
  if (action === 'remove-dups' && !dups.length) throw new Error('Thiếu danh sách mã bản trùng');
  const pats = (claudePatterns || []).map(psQuote).join(',');
  const dDir = defDir || defaultUserDataDir();
  const udExpect = isDefaultUserDataDir(userDataDir, dDir) ? '' : String(userDataDir);
  return [
    `$hwndNum = ${String(hwnd)}`,
    `$action = ${psQuote(action)}`,
    `$folder = ${psQuote(folder)}`,
    `$extName = ${psQuote(extName)}`,
    `$claudePats = @(${pats})`,
    `$extId = ${psQuote(extId)}`,
    `$expectVersion = ${psQuote(expectVersion)}`,
    `$dupIds = @(${dups.map(psQuote).join(',')})`,
    `$verLabels = @(${VERSION_LABELS.map(psQuote).join(',')})`,
    `$pinLabels = @(${PIN_LABELS.map(psQuote).join(',')})`,
    `$clickCount = ${clickCount}`,
    `$intervalValue = ${intervalValue}`,
    `$udExpect = ${psQuote(udExpect)}`,
    `$udDefault = ${psQuote(dDir)}`,
    PS_BODY.trim(),
  ].join('\n');
}

// Mã tiện ích trong các Text của trang danh sách (cùng logic Scan-Dups): Text dài tối đa 80 ký tự, kết thúc bằng mã 32 ký tự a-p
// đứng sau đầu chuỗi, khoảng trắng hoặc dấu ":" (ví dụ "ID: <mã>"). Phân biệt hoa thường. Trả mảng mã, không trùng.
function extractIdsFromTexts(names) {
  const out = [];
  for (const n of Array.isArray(names) ? names : []) {
    const s = String(n === undefined || n === null ? '' : n);
    if (s.length > 80) continue;
    const m = /(?:^|[\s:])([a-p]{32})$/.exec(s);
    if (m && !out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

// Đọc dòng JSON cuối của stdout → { ok, step, verified, note }. Hỏng thì trả lỗi, không ném.
function parseResultLine(stdout) {
  const lines = String(stdout || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i][0] !== '{') continue;
    try {
      const o = JSON.parse(lines[i]);
      if (o && typeof o === 'object' && !Array.isArray(o)) {
        const arr = v => (Array.isArray(v) ? v : (typeof v === 'string' && v ? [v] : [])).map(String);
        const res = { ok: o.ok === true, step: String(o.step || ''), verified: o.verified === true, note: String(o.note || '') };
        if (o.version !== undefined) res.version = String(o.version || '');
        if (o.versionMatch !== undefined) res.versionMatch = o.versionMatch === true;
        if (o.dupIds !== undefined) res.dupIds = arr(o.dupIds).filter(x => ID_RE.test(x));
        if (o.removed !== undefined) res.removed = arr(o.removed).filter(x => ID_RE.test(x));
        if (o.skipped !== undefined) res.skipped = arr(o.skipped);
        if (o.scanNote) res.scanNote = String(o.scanNote);
        if (o.clicks !== undefined) res.clicks = (Array.isArray(o.clicks) ? o.clicks : [o.clicks]).map(x => ({
          at: String((x && x.at) || ''), popupOpen: x && typeof x.popupOpen === 'boolean' ? x.popupOpen : null,
          popupTitle: String((x && x.popupTitle) || '').slice(0, 80),
        }));
        return res;
      }
    } catch { /* thử dòng trước */ }
  }
  return { ok: false, step: 'khong-doc-duoc-ket-qua', verified: false, note: 'PowerShell không trả dòng kết quả hợp lệ' };
}

function parseStepLine(line) {
  const match = /^UPMSTEP\|([a-z0-9-]+)$/.exec(String(line || '').trim());
  return match && STEP_LABELS[match[1]] ? match[1] : null;
}

// ── Chạy PowerShell ──────────────────────────────────────
function encodePowerShell(script) { return Buffer.from(script, 'utf16le').toString('base64'); }

// Script dài quá giới hạn dòng lệnh Windows (~32k ký tự) thì ghi file tạm .ps1 rồi chạy -File
function runScript(script, { timeoutMs = 90000, onStep } = {}) {
  return new Promise(resolve => {
    if (process.platform !== 'win32') return resolve({ stdout: '', stderr: '', error: 'Chỉ chạy trên Windows' });
    const base = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass'];
    const enc = encodePowerShell(script);
    let args, tmp = null;
    if (enc.length <= 24000) args = [...base, '-EncodedCommand', enc];
    else {
      tmp = path.join(os.tmpdir(), `upm-ext-${process.pid}-${Date.now()}-${Math.floor(Math.random() * 1e6)}.ps1`);
      try { fs.writeFileSync(tmp, '﻿' + script, 'utf8'); } catch (e) { return resolve({ stdout: '', stderr: '', error: e.message }); }
      args = [...base, '-File', tmp];
    }
    const child = spawn('powershell.exe', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let pendingLine = '';
    let settled = false;
    let timedOut = false;
    let timer = null;
    const clean = () => { if (tmp) { try { fs.unlinkSync(tmp); } catch { /* bỏ qua */ } } };
    const emitLines = chunk => {
      pendingLine += chunk;
      const lines = pendingLine.split(/\r?\n/);
      pendingLine = lines.pop() || '';
      for (const line of lines) {
        const code = parseStepLine(line.replace(/^\uFEFF/, ''));
        if (code && typeof onStep === 'function') { try { onStep(code); } catch { /* tiến trình không phụ thuộc giao diện */ } }
      }
    };
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      stdout += chunk;
      emitLines(chunk);
      if (stdout.length > 4 * 1024 * 1024) child.kill();
    });
    child.stderr.on('data', chunk => { stderr += chunk; if (stderr.length > 4 * 1024 * 1024) child.kill(); });
    child.on('error', err => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clean();
      resolve({ stdout, stderr, error: err.message });
    });
    child.on('close', code => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (pendingLine) emitLines('\n');
      clean();
      const error = timedOut ? `PowerShell quá hạn ${timeoutMs} ms` : (code === 0 ? null : `PowerShell thoát với mã ${code}`);
      resolve({ stdout, stderr, error });
    });
    timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
  });
}

// ── Tìm cửa sổ của đúng profile ──────────────────────────
function normPath(p) { return String(p || '').replace(/["']/g, '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase(); }

// Hàm thuần: chọn cửa sổ trình duyệt của profile trong danh sách chromeWindows.parseWindowList().windows
// userDataDir (nếu có): ưu tiên cửa sổ có RelaunchCommand chứa đúng --user-data-dir đó
// KHÔNG BAO GIỜ lùi sang cửa sổ của hồ sơ (user-data-dir) khác — không khớp thì trả null.
// Đo thật Chrome 158: thư mục mặc định → AUMID "Chrome" / "Chrome.UserData.ProfileN"; thư mục tùy chỉnh → "Chrome.<tên thư mục cuối, bỏ khoảng trắng>.ProfileN" (relaunch rỗng).
// Đọc --user-data-dir từ dòng lệnh, 3 dạng: --user-data-dir="D:\a b\ud" · "--user-data-dir=D:\a b\ud" · --user-data-dir=D:\ab\ud
// → { present, ok, value }. Dạng hỏng (không có "=", thiếu nháy đóng, giá trị rỗng) → present=true, ok=false. Logic giống Get-UdArg trong script.
function parseUserDataDirArg(cmd) {
  const s0 = String(cmd || '');
  const m = /--user-data-dir/i.exec(s0);
  if (!m) return { present: false, ok: true, value: '' };
  const bad = { present: true, ok: false, value: '' };
  let s = m.index + m[0].length;
  if (s >= s0.length || s0[s] !== '=') return bad;
  s++;
  let v;
  if (m.index > 0 && s0[m.index - 1] === '"') {
    const e = s0.indexOf('"', s);
    if (e < 0) return bad;
    v = s0.slice(s, e);
  } else if (s0[s] === '"') {
    const e = s0.indexOf('"', s + 1);
    if (e < 0) return bad;
    v = s0.slice(s + 1, e);
  } else {
    let e = s;
    while (e < s0.length && !/\s/.test(s0[e])) e++;
    v = s0.slice(s, e);
  }
  if (!v.trim()) return bad;
  return { present: true, ok: true, value: v };
}
function aumidTag(aumid) {
  const m = /^Chrome\..*?([^.]+)\.(?:Default|Profile\d+)$/i.exec(aumid || '');
  return m ? m[1].toLowerCase() : '';
}
function pickProfileWindow(windows, profileDir, userDataDir, defaultDir = defaultUserDataDir()) {
  const target = String(profileDir || '').toLowerCase();
  if (!target) return null;
  const dirOf = w => w.dir || (/\.Default$/i.test(w.aumid || '') ? 'Default' : null);
  const cand = (windows || []).filter(w => String(dirOf(w) || '').toLowerCase() === target);
  const isDef = isDefaultUserDataDir(userDataDir, defaultDir);
  const defN = normPath(defaultDir);
  const ud = normPath(userDataDir);
  const tagWant = path.win32.basename(String(userDataDir || '').replace(/[\\/]+$/, '')).replace(/\s+/g, '').toLowerCase();
  const ok = cand.filter(w => {
    const pa = parseUserDataDirArg(w.relaunch);
    if (pa.present && !pa.ok) return false;              // không đọc được thì không đoán
    const rel = pa.present ? normPath(pa.value) : '';
    const tag = aumidTag(w.aumid);
    if (isDef) {
      if (rel && rel !== defN) return false;
      return !tag || tag === 'userdata';
    }
    if (rel) return rel === ud;                         // relaunch có đường dẫn: phải đúng đường dẫn
    return !!tag && tag === tagWant && tag !== 'userdata';
  });
  ok.sort((a, b) => (a.relaunch ? 0 : 1) - (b.relaunch ? 0 : 1));   // cửa sổ trình duyệt trước, app PWA sau
  return ok[0] || null;
}

async function findProfileWindow(profileDir, userDataDir) {
  const r = await chromeWindows.listChromeWindows();
  return pickProfileWindow(r.windows, profileDir, userDataDir);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitForWindow(profileDir, userDataDir, timeoutMs = 20000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const w = await findProfileWindow(profileDir, userDataDir);
    if (w) return w;
    await sleep(500);
  }
  return null;
}

function spawnChrome({ chromePath, userDataDir, profileDir }) {
  const args = [`--profile-directory=${profileDir}`, '--no-first-run', '--no-default-browser-check'];
  if (userDataDir) args.unshift(`--user-data-dir=${userDataDir}`);
  spawn(chromePath, args, { detached: true, stdio: 'ignore' }).unref();
}

// Chạy 1 thao tác trên cửa sổ đã biết hwnd → { ok, step, verified, note }
async function runAction({ action, hwnd, folder, extName, extId, expectVersion, dupIds, clicks, intervalMs, userDataDir, timeoutMs = 90000, onStep }) {
  let script;
  try { script = buildAutomationScript({ action, hwnd, folder, extName, extId, expectVersion, dupIds, clicks, intervalMs, userDataDir }); }
  catch (e) { return { ok: false, step: 'tham-so-sai', verified: false, note: e.message }; }
  const r = await runScript(script, { timeoutMs, onStep });
  const res = parseResultLine(r.stdout);
  if (!res.ok && res.step === 'khong-doc-duoc-ket-qua' && r.error) res.note = r.error;
  return res;
}

// Đóng êm cửa sổ (WindowPattern.Close), chờ cửa sổ biến mất và Chrome nhả file dữ liệu của profile (tối đa waitMs). KHÔNG diệt tiến trình.
async function closeProfileWindow({ profileDir, userDataDir, profilePath, hwnd, waitMs = 30000, onStep }) {
  if (typeof onStep === 'function') onStep('dong-chrome');
  const res = await runAction({ action: 'close', hwnd, userDataDir, timeoutMs: 30000, onStep });
  if (!res.ok) return { closed: false, note: res.step + ': ' + res.note };
  const end = Date.now() + waitMs;
  while (Date.now() < end) {
    const w = await findProfileWindow(profileDir, userDataDir);
    const loaded = profilePath ? chromeWindows.isProfileLoaded(profilePath) : false;
    if (!w && !loaded) return { closed: true, note: '' };
    await sleep(500);
  }
  return { closed: false, note: 'Chrome chưa thoát hẳn sau ' + Math.round(waitMs / 1000) + ' giây (không diệt tiến trình)' };
}

// Gọi trọn bộ cho 1 Chrome. Dùng độc lập (script node) hoặc từ main.js.
//  opts: { chromePath, userDataDir, profileDir, action: 'install'|'reload'|'remove', folder, extName,
//          openFn?: () => void  (mặc định: mở chromePath với đúng user-data-dir và profile),
//          closeWhenOpenedByUs = true, timeoutMs = 90000, openWaitMs = 20000, profilePath? (để chờ Chrome nhả file khi đóng) }
//  → { ok, step, verified, note, wasOpen, closed }
async function runOnChrome(opts) {
  const o = Object.assign({ closeWhenOpenedByUs: true, timeoutMs: 90000, openWaitMs: 20000, clicks: 2, intervalMs: 10000 }, opts || {});
  if (!['install', 'reload', 'remove', 'remove-dups', 'click-icon'].includes(o.action)) return { ok: false, step: 'tham-so-sai', verified: false, note: 'Thao tác không hợp lệ', wasOpen: false, closed: false };
  if (typeof o.onStep === 'function') o.onStep('mo-chrome');
  let win = await findProfileWindow(o.profileDir, o.userDataDir);
  const wasOpen = !!win;
  if (!win) {
    try {
      if (o.openFn) o.openFn();
      else if (o.chromePath) spawnChrome(o);
      else return { ok: false, step: 'khong-co-chrome', verified: false, note: 'Thiếu đường dẫn chrome.exe', wasOpen, closed: false };
    } catch (e) { return { ok: false, step: 'khong-mo-duoc-chrome', verified: false, note: e.message, wasOpen, closed: false }; }
    win = await waitForWindow(o.profileDir, o.userDataDir, o.openWaitMs);
    if (!win) return { ok: false, step: 'khong-thay-cua-so', verified: false, note: 'Không thấy cửa sổ Chrome sau ' + Math.round(o.openWaitMs / 1000) + ' giây', wasOpen, closed: false };
    await sleep(2000);   // để Chrome và tiện ích khởi động xong (tiện ích Claude mở tab riêng)
  }
  const res = await runAction({ action: o.action, hwnd: win.hwnd, folder: o.folder, extName: o.extName, extId: o.extId, expectVersion: o.expectVersion, dupIds: o.dupIds, clicks: o.clicks, intervalMs: o.intervalMs, userDataDir: o.userDataDir, timeoutMs: o.timeoutMs, onStep: o.onStep });
  let closed = false;
  if (o.action === 'click-icon') await sleep(3000);
  if (!wasOpen && o.closeWhenOpenedByUs) {
    const c = await closeProfileWindow({ profileDir: o.profileDir, userDataDir: o.userDataDir, profilePath: o.profilePath, hwnd: win.hwnd, onStep: o.onStep });
    closed = c.closed;
    if (!c.closed && c.note) res.note = (res.note ? res.note + ' | ' : '') + c.note;
  }
  return Object.assign({}, res, { wasOpen, closed });
}

module.exports = {
  ACTIONS, CLAUDE_TAB_PATTERNS, VERSION_LABELS, PIN_LABELS, STEP_LABELS, ID_RE, extractIdsFromTexts,
  psQuote, parseUserDataDirArg, isDefaultUserDataDir, defaultUserDataDir, normalizeClickOptions, buildAutomationScript, parseResultLine, parseStepLine, encodePowerShell,
  runScript, pickProfileWindow, findProfileWindow, waitForWindow, spawnChrome,
  runAction, closeProfileWindow, runOnChrome,
};
