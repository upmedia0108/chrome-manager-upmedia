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
const { execFile, spawn } = require('child_process');
const chromeWindows = require('./chromeWindows');

const ACTIONS = ['install', 'reload', 'remove', 'close'];
// Tab do tiện ích Claude tự mở khi tạo Chrome — đóng trước mỗi bước (khớp theo phần tên tab, không phân biệt hoa thường)
const CLAUDE_TAB_PATTERNS = ['Claude.ai'];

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
$H = [IntPtr][long]$hwndNum
$script:Res = @{ ok = $false; step = 'chua-lam'; verified = $false; note = '' }

function Fail([string]$step, [string]$note) { throw ('UPM|' + $step + '|' + $note) }
function Has-Text([string]$s, [string]$sub) { return ($s -and $sub -and ($s.IndexOf($sub, [StringComparison]::OrdinalIgnoreCase) -ge 0)) }

# Đưa cửa sổ Chrome của profile lên trước (khôi phục nếu thu nhỏ; mẹo phím Alt như chromeWindows.buildFocusScript); không được thì dừng
function Focus-Win {
  if ([UPMExt.W]::IsIconic($H)) { [void][UPMExt.W]::ShowWindowAsync($H, 9); Start-Sleep -Milliseconds 400 }
  for ($i = 0; $i -lt 3; $i++) {
    $ok = [UPMExt.W]::SetForegroundWindow($H)
    if (-not $ok) {
      [UPMExt.W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [UPMExt.W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
      $ok = [UPMExt.W]::SetForegroundWindow($H)
    }
    Start-Sleep -Milliseconds 250
    if ([UPMExt.W]::GetForegroundWindow() -eq $H) { return }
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
    Go-Url $w 'chrome://extensions'
    Start-Sleep -Milliseconds 700
    $last = Omni-Value $w
    if ($last.StartsWith('chrome://extensions') -or $last.Contains('extensions')) {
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

function Do-Install($w) {
  Open-Ext $w
  Ensure-Dev $w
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
  Search-Ext $w $extName
  $n = (Visible-List $w 'removeButton').Count
  if ($n -eq 1) { $script:Res = @{ ok = $true; step = 'cai'; verified = $true; note = '' } }
  else { $script:Res = @{ ok = $false; step = 'kiem-lai-that-bai'; verified = $false; note = ('sau khi tai, tim ra ' + $n + ' the (can dung 1)') } }
}

function Do-Reload($w) {
  Open-Ext $w
  Ensure-Dev $w
  Search-Ext $w $extName
  $cards = Visible-List $w 'removeButton'
  if ($cards.Count -ne 1) { Fail 'the-khac-1' ('loc ra ' + $cards.Count + ' the (can dung 1)') }
  $rl = Visible-List $w 'dev-reload-button'
  if ($rl.Count -lt 1) { Fail 'khong-thay-dev-reload-button' 'Khong thay nut Tai lai cua tien ich' }
  if (-not (Do-Invoke $rl[0])) { Fail 'khong-bam-duoc-tai-lai' 'Khong bam duoc nut Tai lai' }
  Start-Sleep -Milliseconds 1800
  $n = (Visible-List $w 'removeButton').Count
  $script:Res = @{ ok = ($n -eq 1); step = 'tai-lai'; verified = ($n -eq 1); note = ('the sau khi tai lai: ' + $n) }
}

# Hộp xác nhận gỡ: cửa sổ Chrome cấp cao KHÁC cửa sổ chính, cùng tiến trình, tên chứa tên tiện ích; phương án dự phòng: đi lên từ nút
function Find-Confirm($w, [string]$name, [string]$mainName) {
  $mdc = New-Object $PC($AE::ClassNameProperty, 'MdTextButton')
  foreach ($t in $AE::RootElement.FindAll($TS::Children, (New-Object $PC($AE::ClassNameProperty, 'Chrome_WidgetWin_1')))) {
    if ($t.Current.ProcessId -eq $w.Current.ProcessId -and $t.Current.Name -ne $mainName -and (Has-Text $t.Current.Name $name)) {
      $b = @($t.FindAll($TS::Descendants, $mdc))
      if ($b.Count -ge 2) { return $b[0] }
    }
  }
  $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
  foreach ($b in $w.FindAll($TS::Descendants, $mdc)) {
    $a = $walker.GetParent($b); $hit = $null
    for ($i = 0; $i -lt 6 -and $a; $i++) {
      if ((Has-Text $a.Current.Name $name) -and $a.Current.Name -ne $mainName) { $hit = $a; break }
      $a = $walker.GetParent($a)
    }
    if ($hit) {
      $grp = @($hit.FindAll($TS::Descendants, $mdc))
      if ($grp.Count -ge 2) { return $grp[0] }
    }
  }
  return $null
}
function Do-Remove($w) {
  Open-Ext $w
  Search-Ext $w $extName
  $rm = Visible-List $w 'removeButton'
  if ($rm.Count -ne 1) { Fail 'the-khac-1' ('loc ra ' + $rm.Count + ' the (can dung 1), khong go') }
  if (-not (Do-Invoke $rm[0])) { Fail 'khong-bam-duoc-nut-go' 'Khong bam duoc nut Go' }
  Start-Sleep -Milliseconds 1200
  $mainName = $w.Current.Name
  $btn = $null; $until = (Get-Date).AddSeconds(8)
  while ((-not $btn) -and (Get-Date) -lt $until) {
    $btn = Find-Confirm $w $extName $mainName
    if (-not $btn) { Start-Sleep -Milliseconds 300 }
  }
  if (-not $btn) { Fail 'khong-thay-hop-xac-nhan' 'Khong thay hop xac nhan go tien ich' }
  [void](Do-Invoke $btn)
  Start-Sleep -Milliseconds 1800
  $n = (Visible-List $w 'removeButton').Count
  $script:Res = @{ ok = ($n -eq 0); step = 'go'; verified = ($n -eq 0); note = ('the con lai: ' + $n) }
}
# Chốt chặn hồ sơ: dòng lệnh tiến trình sở hữu cửa sổ phải đúng user-data-dir mong đợi (không đoán, không đọc được thì dừng)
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
  $win = $AE::FromHandle($H)
  Check-Profile $win
  switch ($action) {
    'install' { Do-Install $win }
    'reload'  { Do-Reload $win }
    'remove'  { Do-Remove $win }
    'close'   { Do-Close $win }
    default   { Fail 'thao-tac-la' $action }
  }
} catch {
  $m = [string]$_.Exception.Message
  if ($m.StartsWith('UPM|')) { $p = $m.Split('|', 3); $script:Res = @{ ok = $false; step = $p[1]; verified = $false; note = $p[2] } }
  else { $script:Res = @{ ok = $false; step = 'loi-script'; verified = $false; note = $m } }
}
Write-Output (ConvertTo-Json -InputObject $script:Res -Compress)
`;

// Dựng script cho 1 thao tác. Mọi chuỗi người dùng đi qua psQuote; hwnd phải là số nguyên dương.
function defaultUserDataDir() { return path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'User Data'); }
// Hồ sơ mặc định = không truyền user-data-dir, hoặc trùng thư mục mặc định của Chrome
function isDefaultUserDataDir(userDataDir, defaultDir = defaultUserDataDir()) {
  return !String(userDataDir || '').trim() || normPath(userDataDir) === normPath(defaultDir);
}

function buildAutomationScript({ action, hwnd, folder = '', extName = '', claudePatterns = CLAUDE_TAB_PATTERNS, userDataDir = '', defaultUserDataDir: defDir } = {}) {
  if (!ACTIONS.includes(action)) throw new Error('Thao tác không hợp lệ: ' + action);
  if (!/^\d{1,19}$/.test(String(hwnd)) || /^0+$/.test(String(hwnd))) throw new Error('hwnd không hợp lệ');
  if (action === 'install' && !String(folder).trim()) throw new Error('Thiếu thư mục gói');
  if ((action === 'install' || action === 'reload' || action === 'remove') && !String(extName).trim()) throw new Error('Thiếu tên tiện ích');
  const pats = (claudePatterns || []).map(psQuote).join(',');
  const dDir = defDir || defaultUserDataDir();
  const udExpect = isDefaultUserDataDir(userDataDir, dDir) ? '' : String(userDataDir);
  return [
    `$hwndNum = ${String(hwnd)}`,
    `$action = ${psQuote(action)}`,
    `$folder = ${psQuote(folder)}`,
    `$extName = ${psQuote(extName)}`,
    `$claudePats = @(${pats})`,
    `$udExpect = ${psQuote(udExpect)}`,
    `$udDefault = ${psQuote(dDir)}`,
    PS_BODY.trim(),
  ].join('\n');
}

// Đọc dòng JSON cuối của stdout → { ok, step, verified, note }. Hỏng thì trả lỗi, không ném.
function parseResultLine(stdout) {
  const lines = String(stdout || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i][0] !== '{') continue;
    try {
      const o = JSON.parse(lines[i]);
      if (o && typeof o === 'object' && !Array.isArray(o)) {
        return { ok: o.ok === true, step: String(o.step || ''), verified: o.verified === true, note: String(o.note || '') };
      }
    } catch { /* thử dòng trước */ }
  }
  return { ok: false, step: 'khong-doc-duoc-ket-qua', verified: false, note: 'PowerShell không trả dòng kết quả hợp lệ' };
}

// ── Chạy PowerShell ──────────────────────────────────────
function encodePowerShell(script) { return Buffer.from(script, 'utf16le').toString('base64'); }

// Script dài quá giới hạn dòng lệnh Windows (~32k ký tự) thì ghi file tạm .ps1 rồi chạy -File
function runScript(script, { timeoutMs = 90000 } = {}) {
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
    execFile('powershell.exe', args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout, stderr) => {
        if (tmp) { try { fs.unlinkSync(tmp); } catch { /* bỏ qua */ } }
        resolve({ stdout: String(stdout || ''), stderr: String(stderr || ''), error: err ? err.message : null });
      });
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
async function runAction({ action, hwnd, folder, extName, userDataDir, timeoutMs = 90000 }) {
  let script;
  try { script = buildAutomationScript({ action, hwnd, folder, extName, userDataDir }); }
  catch (e) { return { ok: false, step: 'tham-so-sai', verified: false, note: e.message }; }
  const r = await runScript(script, { timeoutMs });
  const res = parseResultLine(r.stdout);
  if (!res.ok && res.step === 'khong-doc-duoc-ket-qua' && r.error) res.note = r.error;
  return res;
}

// Đóng êm cửa sổ (WindowPattern.Close), chờ cửa sổ biến mất và Chrome nhả file dữ liệu của profile (tối đa waitMs). KHÔNG diệt tiến trình.
async function closeProfileWindow({ profileDir, userDataDir, profilePath, hwnd, waitMs = 15000 }) {
  const res = await runAction({ action: 'close', hwnd, userDataDir, timeoutMs: 30000 });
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
  const o = Object.assign({ closeWhenOpenedByUs: true, timeoutMs: 90000, openWaitMs: 20000 }, opts || {});
  if (!['install', 'reload', 'remove'].includes(o.action)) return { ok: false, step: 'tham-so-sai', verified: false, note: 'Thao tác không hợp lệ', wasOpen: false, closed: false };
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
  const res = await runAction({ action: o.action, hwnd: win.hwnd, folder: o.folder, extName: o.extName, userDataDir: o.userDataDir, timeoutMs: o.timeoutMs });
  let closed = false;
  if (!wasOpen && o.closeWhenOpenedByUs) {
    const c = await closeProfileWindow({ profileDir: o.profileDir, userDataDir: o.userDataDir, profilePath: o.profilePath, hwnd: win.hwnd });
    closed = c.closed;
    if (!c.closed && c.note) res.note = (res.note ? res.note + ' | ' : '') + c.note;
  }
  return Object.assign({}, res, { wasOpen, closed });
}

module.exports = {
  ACTIONS, CLAUDE_TAB_PATTERNS,
  psQuote, parseUserDataDirArg, isDefaultUserDataDir, defaultUserDataDir, buildAutomationScript, parseResultLine, encodePowerShell,
  runScript, pickProfileWindow, findProfileWindow, waitForWindow, spawnChrome,
  runAction, closeProfileWindow, runOnChrome,
};
