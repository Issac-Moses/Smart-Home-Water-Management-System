/* ═══════════════════════════════════════════════════
   HydroFlow Dashboard — script.js v7.0
   - Premium Dark UI Support
   - Calendar View for Logs
   - Motor + AC Logs Tabs
   - Per-tab Refresh
   - Duplicate refreshAll() fix
   - Mobile-optimised polling
═══════════════════════════════════════════════════ */

const SUPABASE_URL = 'https://ulyeoukxyaadfvekdmwc.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVseWVvdWt4eWFhZGZ2ZWtkbXdjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM5ODk1NTcsImV4cCI6MjA4OTU2NTU1N30.w_37uATvP3SFiWPUvUtzPaGTs4oYQQok1uW7RXe5luE';

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const wrapTimeout = (promise, ms = 15000) =>
    Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('Timeout')), ms))]);

// ── STATE ─────────────────────────────────────────────────────
let realtimeChannel = null;
let usageChart = null;
let currentTab = 'live';
let currentLogTab = 'motor';     // 'motor' | 'ac'
let currentLogView = 'list';     // 'list' | 'calendar'
let allMotorLogs = [];           // cached motor logs for calendar
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth(); // 0-indexed
let lastKnownData = { motor_status: false, water_level: 0 };
let lastKnownACData = { ac_status: false };
let localIp = localStorage.getItem('tanksync_local_ip') || '';
let localMode = localStorage.getItem('tanksync_local_mode') === 'true';

// ── UTILS ──────────────────────────────────────────────────────
function fmtTime(d) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function fmtDate(d) {
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
function isoDate(d) {
    return d.toISOString().split('T')[0];
}

// ── TAB SWITCHING ──────────────────────────────────────────────
function switchTab(tabId) {
    currentTab = tabId;
    document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.nav-links li').forEach(l => l.classList.remove('active'));

    const activeTab = document.getElementById(`tab-${tabId}`);
    const activeLink = document.querySelector(`.nav-links li[data-tab="${tabId}"]`);
    if (activeTab) activeTab.classList.add('active');
    if (activeLink) activeLink.classList.add('active');

    if (tabId === 'analytics') fetchAnalytics();
    if (tabId === 'history')   fetchLogs();
    if (tabId === 'schedules') { fetchSchedules(); fetchACSchedules(); }
    if (tabId === 'weather')   fetchWeather();
}

// ── LOG TAB / VIEW SWITCHING ───────────────────────────────────
function switchLogTab(tab) {
    currentLogTab = tab;

    const motorBtn = document.getElementById('logTabMotor');
    const acBtn    = document.getElementById('logTabAC');
    const motorSec = document.getElementById('motorLogsSection');
    const acSec    = document.getElementById('acLogsSection');

    if (tab === 'motor') {
        motorBtn.className = 'log-tab-btn active';
        acBtn.className    = 'log-tab-btn';
        motorSec.style.display = '';
        acSec.style.display    = 'none';
        fetchLogs();
    } else {
        acBtn.className    = 'log-tab-btn active-ac active';
        motorBtn.className = 'log-tab-btn';
        motorSec.style.display = 'none';
        acSec.style.display    = '';
        renderACStatusLog();
    }
}

function switchLogView(view) {
    currentLogView = view;

    const listView = document.getElementById('listView');
    const calView  = document.getElementById('calendarView');
    const btnList  = document.getElementById('btnViewList');
    const btnCal   = document.getElementById('btnViewCal');

    if (view === 'list') {
        listView.classList.remove('hidden');
        calView.classList.remove('active');
        btnList.classList.add('active');
        btnCal.classList.remove('active');
    } else {
        listView.classList.add('hidden');
        calView.classList.add('active');
        btnList.classList.remove('active');
        btnCal.classList.add('active');
        renderCalendar();
    }
}

function refreshLogsTab() {
    const btn = document.querySelector('.btn-sm');
    if (btn) { btn.innerHTML = '<i class="fas fa-sync-alt fa-spin"></i> ...'; }
    fetchLogs().finally(() => {
        if (btn) btn.innerHTML = '<i class="fas fa-sync-alt"></i> Refresh';
    });
}

// ── CORE FETCH & UPDATE ────────────────────────────────────────
async function fetchState() {
    try {
        const { data, error } = await wrapTimeout(db.from('motor_system').select('*').eq('id', 1).single());
        if (!error && data) updateUI(data);

        const { data: acData, error: acError } = await wrapTimeout(db.from('ac_system').select('*').eq('id', 1).single());
        if (!acError && acData) updateACUI(acData);
    } catch (err) {
        console.error('[Sync Error]', err.message);
    }
}

function updateUI(data) {
    lastKnownData = data;
    const level     = data.water_level ?? 0;
    const isRunning = data.motor_status ?? false;
    const now       = new Date();

    const tankLastSeen  = data.tank_last_seen  ? new Date(data.tank_last_seen)  : new Date(0);
    const motorLastSeen = data.motor_last_seen ? new Date(data.motor_last_seen) : new Date(0);
    const tankOnline    = (now - tankLastSeen)  / 60000 < 3;
    const motorOnline   = (now - motorLastSeen) / 60000 < 3;

    // Water Level
    const levelEl    = document.getElementById('levelText');
    const waterFillEl = document.getElementById('waterFill');
    if (levelEl)    levelEl.innerText = `${level}%`;
    if (waterFillEl) waterFillEl.style.height = `${level}%`;

    // Motor Indicator
    const motorInd  = document.getElementById('motorIndicator');
    const motorTxt  = document.getElementById('motorStateText');
    const motorBadge = document.getElementById('motorBadge');
    if (motorInd) {
        motorInd.className = isRunning ? 'state-indicator on' : 'state-indicator off';
    }
    if (motorTxt)   motorTxt.innerText  = isRunning ? 'ON' : 'OFF';
    if (motorBadge) motorBadge.innerText = motorOnline ? (isRunning ? 'RUNNING' : 'ONLINE') : 'OFFLINE';

    // Last sync time
    const lastUpdEl = document.getElementById('lastUpdated');
    if (lastUpdEl) lastUpdEl.innerText = fmtTime(now);

    // Tank status badge
    const tankStatusCardEl = document.getElementById('tankStatus');
    const tankBadgeEl      = document.getElementById('tankStatusBadge');
    if (tankStatusCardEl) {
        tankStatusCardEl.innerText = tankOnline ? 'ACTIVE' : 'OFFLINE';
        tankStatusCardEl.className = `stat-val ${tankOnline ? 'active' : 'offline'}`;
    }
    if (tankBadgeEl) tankBadgeEl.innerText = tankOnline ? 'ONLINE' : 'OFFLINE';

    // Header node badges
    _updateNodeBadge('tankNodeStatus', tankOnline, 'SENSOR');
    _updateNodeBadge('motorNodeStatus', motorOnline, 'CTRL');
}

function updateACUI(data) {
    lastKnownACData = data;
    const isAcOn = data.ac_status ?? false;
    const now    = new Date();
    const acLastSeen = data.ac_last_seen ? new Date(data.ac_last_seen) : new Date(0);
    const acOnline   = (now - acLastSeen) / 60000 < 3;

    const acInd     = document.getElementById('acIndicator');
    const acTxt     = document.getElementById('acStateText');
    const acBadge   = document.getElementById('acBadge');
    const acStatus  = document.getElementById('acStatusText');
    const acUpdated = document.getElementById('acLastUpdated');

    if (acInd) acInd.className = isAcOn ? 'state-indicator on-ac' : 'state-indicator off';
    if (acTxt) acTxt.innerText = isAcOn ? 'ON' : 'OFF';
    if (acBadge) acBadge.innerText = acOnline ? (isAcOn ? 'COOLING' : 'STANDBY') : 'OFFLINE';
    if (acStatus) {
        acStatus.innerText = acOnline ? 'ACTIVE' : 'OFFLINE';
        acStatus.className = `stat-val ${acOnline ? 'active' : 'offline'}`;
    }
    if (acUpdated) acUpdated.innerText = fmtTime(now);

    const isAc2On = data.ac_status2 ?? false;
    const ac2Ind     = document.getElementById('ac2Indicator');
    const ac2Txt     = document.getElementById('ac2StateText');
    const ac2Badge   = document.getElementById('ac2Badge');
    const ac2Status  = document.getElementById('ac2StatusText');
    const ac2Updated = document.getElementById('ac2LastUpdated');

    if (ac2Ind) ac2Ind.className = isAc2On ? 'state-indicator on-ac' : 'state-indicator off';
    if (ac2Txt) ac2Txt.innerText = isAc2On ? 'ON' : 'OFF';
    if (ac2Badge) {
        ac2Badge.innerText = acOnline ? (isAc2On ? 'COOLING' : 'STANDBY') : 'OFFLINE';
        ac2Badge.className = `card-badge ${acOnline ? (isAc2On ? 'badge-running' : 'badge-online') : 'badge-offline'}`;
    }
    if (ac2Status) {
        ac2Status.innerText = acOnline ? 'ACTIVE' : 'OFFLINE';
        ac2Status.className = `stat-val ${acOnline ? 'active' : 'offline'}`;
    }
    if (ac2Updated) ac2Updated.innerText = fmtTime(now);

    _updateNodeBadge('acNodeStatus', acOnline, 'AC');
}

function _updateNodeBadge(id, online, label) {
    const el = document.getElementById(id);
    if (!el) return;
    const dot  = el.querySelector('.pulse-dot');
    const span = el.querySelector('span:last-child');
    el.classList.toggle('active', online);
    if (dot)  dot.className  = `pulse-dot${online ? '' : ' offline'}`;
    if (span) span.innerText = online ? ` ${label}` : ` ${label} [OFF]`;
}

// ── AC STATUS LOG ──────────────────────────────────────────────
function renderACStatusLog() {
    const el = document.getElementById('acLogList');
    if (!el) return;

    const now = new Date();
    const acLastSeen = lastKnownACData.ac_last_seen ? new Date(lastKnownACData.ac_last_seen) : null;
    const acOnline   = acLastSeen && (now - acLastSeen) / 60000 < 3;
    const isOn       = lastKnownACData.ac_status ?? false;

    el.innerHTML = `
        <div class="log-entry ${isOn ? 'ac-on' : 'ac-off'}" style="margin-bottom:16px;">
            <div class="log-icon"><i class="fas fa-snowflake"></i></div>
            <div class="log-content">
                <span class="status">AC System — ${isOn ? 'POWERED ON' : 'POWERED OFF'}</span>
                <span class="reason">Node: ${acOnline ? 'Online' : 'Offline'} · Mode: ${lastKnownACData.mode || 'STANDARD'}</span>
            </div>
            <div class="log-time">
                <span class="time">${acLastSeen ? fmtTime(acLastSeen) : '--:--'}</span>
                <span class="date">${acLastSeen ? fmtDate(acLastSeen) : 'No data'}</span>
            </div>
        </div>
        <div style="padding:24px 20px; background:var(--bg-elevated); border-radius:var(--radius-lg); border:1px solid var(--border-subtle); text-align:center;">
            <div style="font-size:2.8rem; margin-bottom:12px;">${isOn ? '❄️' : '💤'}</div>
            <div style="font-size:1rem; font-weight:800; color:${isOn ? 'var(--accent)' : 'var(--text-muted)'}; margin-bottom:6px;">
                AC is currently ${isOn ? 'POWERED ON' : 'POWERED OFF'}
            </div>
            <div style="font-size:0.75rem; color:var(--text-muted);">
                Last seen: ${acLastSeen ? acLastSeen.toLocaleString() : 'Never'}
            </div>
        </div>
        <div style="margin-top:12px; padding:14px; background:rgba(14,165,233,0.06); border-radius:var(--radius-md); border:1px solid rgba(14,165,233,0.15);">
            <span style="font-size:0.72rem; color:var(--text-muted);">ℹ️ AC activity logs will appear here once an <strong style="color:var(--primary)">ac_logs</strong> table is added to your database.</span>
        </div>
    `;
}

// ── MOTOR COMMANDS ─────────────────────────────────────────────
async function setMotor(status) {
    lastKnownData.motor_status = status;
    updateUI(lastKnownData);

    if (localMode && localIp) {
        try {
            const res = await fetch(`http://${localIp}${status ? '/on' : '/off'}`, { mode: 'cors' });
            if (!res.ok) throw new Error('Device unreachable');
            db.from('motor_system').update({ motor_status: status, manual_override: true, mode: 'LOCAL' }).eq('id', 1).then();
            return;
        } catch (err) {
            console.warn('[Local Mode Failed]', err.message);
        }
    }

    try {
        const { error } = await wrapTimeout(
            db.from('motor_system').update({ motor_status: status, manual_override: true, mode: 'STANDARD' }).eq('id', 1)
        );
        if (error) throw error;
    } catch (err) {
        console.error('Motor command failed:', err.message);
        fetchState();
    }
}

async function setAC(status) {
    lastKnownACData.ac_status = status;
    updateACUI(lastKnownACData);
    try {
        const { error } = await wrapTimeout(
            db.from('ac_system').update({ ac_status: status, mode: 'STANDARD' }).eq('id', 1)
        );
        if (error) throw error;
    } catch (err) {
        console.error('AC command failed:', err.message);
        fetchState();
    }
}

async function setAC2(status) {
    lastKnownACData.ac_status2 = status;
    updateACUI(lastKnownACData);
    try {
        const { error } = await wrapTimeout(
            db.from('ac_system').update({ ac_status2: status, mode: 'STANDARD' }).eq('id', 1)
        );
        if (error) throw error;
    } catch (err) {
        console.error('AC 2 command failed:', err.message);
        fetchState();
    }
}

// ── SCHEDULE MANAGEMENT ────────────────────────────────────────
async function fetchSchedules() {
    try {
        const { data, error } = await wrapTimeout(
            db.from('motor_schedules').select('*').order('on_time', { ascending: true })
        );
        if (error) throw error;
        renderSchedules(data || []);
    } catch (err) {
        const el = document.getElementById('scheduleList');
        if (el) el.innerHTML = `<div class="empty-state error-state">⚠ Failed to load. <button onclick="fetchSchedules()" style="background:none;border:none;color:var(--primary);font-weight:700;cursor:pointer;">RETRY</button></div>`;
    }
}

function renderSchedules(list) {
    const el = document.getElementById('scheduleList');
    if (!el) return;
    if (list.length === 0) { el.innerHTML = '<div class="empty-state">No active schedules.</div>'; return; }

    el.innerHTML = list.map(item => `
        <div class="schedule-item">
            <div class="schedule-item-info">
                <span class="time">${item.on_time}</span>
                <span>Daily Auto-Start</span>
            </div>
            <div class="schedule-item-actions">
                <label class="toggle-switch">
                    <input type="checkbox" ${item.enabled ? 'checked' : ''} onchange="toggleSchedule(${item.id}, this.checked)">
                    <span class="toggle-slider"></span>
                </label>
                <button class="btn-delete" onclick="deleteSchedule(${item.id})">✕</button>
            </div>
        </div>
    `).join('');
}

async function addSchedule() {
    const inp = document.getElementById('newScheduleTime');
    if (!inp || !inp.value) return;
    try {
        document.getElementById('btnAddSchedule').disabled = true;
        const { error } = await wrapTimeout(db.from('motor_schedules').insert([{ on_time: inp.value, enabled: true }]));
        if (error) throw error;
        inp.value = '';
        fetchSchedules();
    } catch (err) { alert('Add failed: ' + err.message); }
    finally { document.getElementById('btnAddSchedule').disabled = false; }
}

async function deleteSchedule(id) {
    if (!confirm('Delete this schedule?')) return;
    try {
        await wrapTimeout(db.from('motor_schedules').delete().eq('id', id));
        fetchSchedules();
    } catch (err) { alert('Delete failed: ' + err.message); }
}

async function toggleSchedule(id, enabled) {
    try {
        await wrapTimeout(db.from('motor_schedules').update({ enabled }).eq('id', id));
        fetchSchedules();
    } catch (err) { alert('Update failed: ' + err.message); }
}

async function fetchACSchedules() {
    try {
        const { data, error } = await wrapTimeout(
            db.from('ac_schedules').select('*').order('on_time', { ascending: true })
        );
        if (error) throw error;
        renderACSchedules(data || []);
    } catch (err) { console.error('[AC Schedule Error]', err.message); }
}

function renderACSchedules(list) {
    const el = document.getElementById('acScheduleList');
    if (!el) return;
    if (list.length === 0) { el.innerHTML = '<div class="empty-state">No AC schedules.</div>'; return; }

    el.innerHTML = list.map(item => {
        let targetLabel = "AC 1";
        if (item.target_ac === "2") targetLabel = "AC 2";
        else if (item.target_ac === "both") targetLabel = "Both ACs";

        return `
        <div class="schedule-item">
            <div class="schedule-item-info">
                <span class="time">${item.on_time} – ${item.off_time}</span>
                <span>${targetLabel} Operation Window</span>
            </div>
            <div class="schedule-item-actions">
                <label class="toggle-switch">
                    <input type="checkbox" ${item.enabled ? 'checked' : ''} onchange="toggleACSchedule(${item.id}, this.checked)">
                    <span class="toggle-slider"></span>
                </label>
                <button class="btn-delete" onclick="deleteACSchedule(${item.id})">✕</button>
            </div>
        </div>
        `;
    }).join('');
}

async function addACSchedule() {
    const on  = document.getElementById('acOnTime').value;
    const off = document.getElementById('acOffTime').value;
    const target = document.getElementById('acTarget') ? document.getElementById('acTarget').value : '1';
    if (!on || !off) return;
    try {
        const { error } = await wrapTimeout(db.from('ac_schedules').insert([{ on_time: on, off_time: off, enabled: true, target_ac: target }]));
        if (error) throw error;
        fetchACSchedules();
    } catch (err) { alert('Failed: ' + err.message); }
}

async function deleteACSchedule(id) {
    if (!confirm('Delete?')) return;
    try { await db.from('ac_schedules').delete().eq('id', id); fetchACSchedules(); }
    catch (err) { alert('Failed: ' + err.message); }
}

async function toggleACSchedule(id, enabled) {
    try { await db.from('ac_schedules').update({ enabled }).eq('id', id); fetchACSchedules(); }
    catch (err) { alert('Failed: ' + err.message); }
}

// ── ACTIVITY LOGS ──────────────────────────────────────────────
async function fetchLogs() {
    if (currentLogTab !== 'motor') return;

    const el = document.getElementById('logList');
    if (el) el.innerHTML = '<div class="schedule-loading">Loading activity logs...</div>';

    try {
        const { data, error } = await wrapTimeout(
            db.from('motor_logs').select('*').order('timestamp', { ascending: false }).limit(100)
        );
        if (error) throw error;

        allMotorLogs = data || [];
        renderLogs(allMotorLogs);

        // Re-render calendar if visible
        if (currentLogView === 'calendar') renderCalendar();

    } catch (err) {
        console.error('[Logs Error]', err.message);
        if (el) el.innerHTML = `<div class="empty-state error-state">⚠ Failed to load logs. <button onclick="fetchLogs()" style="background:none;border:none;color:var(--danger);font-weight:700;cursor:pointer;">RETRY</button></div>`;
    }
}

function renderLogs(logs, targetEl = null) {
    const el = targetEl || document.getElementById('logList');
    if (!el) return;

    if (logs.length === 0) {
        el.innerHTML = '<div class="empty-state">No recorded activity yet.</div>';
        return;
    }

    el.innerHTML = logs.map(log => {
        const t     = new Date(log.timestamp);
        const time  = fmtTime(t);
        const date  = fmtDate(t);
        const cls   = log.status ? 'on' : 'off';
        const icon  = log.status ? '<i class="fas fa-play"></i>' : '<i class="fas fa-stop"></i>';
        const label = log.status ? 'Motor STARTED' : 'Motor STOPPED';
        const detail = `Level: ${log.water_level ?? '--'}% · ${log.mode || 'STANDARD'} · ${log.reason || 'manual'}`;

        return `
        <div class="log-entry ${cls}">
            <div class="log-icon">${icon}</div>
            <div class="log-content">
                <span class="status">${label}</span>
                <span class="reason">${detail}</span>
            </div>
            <div class="log-time">
                <span class="time">${time}</span>
                <span class="date">${date}</span>
            </div>
        </div>`;
    }).join('');
}

// CSV Download
function downloadCSV() {
    db.from('motor_logs').select('*').order('timestamp', { ascending: false }).limit(500)
        .then(({ data }) => {
            if (!data || data.length === 0) return alert('No logs to download.');
            const header = 'Timestamp,Status,Water Level,Mode,Reason\n';
            const rows = data.map(r =>
                `${r.timestamp},${r.status ? 'ON' : 'OFF'},${r.water_level}%,${r.mode},${r.reason || 'manual'}`
            ).join('\n');
            const blob = new Blob([header + rows], { type: 'text/csv' });
            const url  = URL.createObjectURL(blob);
            const a    = document.createElement('a');
            a.href = url; a.download = 'hydroflow_motor_logs.csv'; a.click();
        });
}

// ── CALENDAR VIEW ──────────────────────────────────────────────
function renderCalendar() {
    const grid  = document.getElementById('calendarGrid');
    const label = document.getElementById('calMonthLabel');
    if (!grid || !label) return;

    const monthNames = ['January','February','March','April','May','June',
                        'July','August','September','October','November','December'];
    label.innerText = `${monthNames[calMonth]} ${calYear}`;

    // Build log event map: { 'YYYY-MM-DD': [logs] }
    const eventMap = {};
    allMotorLogs.forEach(log => {
        const key = isoDate(new Date(log.timestamp));
        if (!eventMap[key]) eventMap[key] = [];
        eventMap[key].push(log);
    });

    // Calendar math
    const firstDay  = new Date(calYear, calMonth, 1).getDay(); // 0=Sun
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const todayStr  = isoDate(new Date());

    let html = '';

    // Empty cells before month start
    for (let i = 0; i < firstDay; i++) {
        html += '<div class="cal-day empty"></div>';
    }

    // Day cells
    for (let d = 1; d <= daysInMonth; d++) {
        const dateObj = new Date(calYear, calMonth, d);
        const dateStr = isoDate(dateObj);
        const logs    = eventMap[dateStr] || [];
        const isToday = dateStr === todayStr;
        const hasEvt  = logs.length > 0;

        // Max 3 dots
        const dots = logs.slice(0, 3).map(l =>
            `<div class="cal-dot${l.status ? '' : ' off'}"></div>`
        ).join('');

        html += `
            <div class="cal-day${hasEvt ? ' has-events' : ''}${isToday ? ' today' : ''}"
                 onclick="calSelectDay('${dateStr}', ${JSON.stringify(logs).replace(/"/g, '&quot;')})">
                <span class="cal-date">${d}</span>
                ${hasEvt ? `<div class="cal-dots">${dots}</div>` : ''}
            </div>`;
    }

    grid.innerHTML = html;
    closeCalDayLogs();
}

function calSelectDay(dateStr, logs) {
    const dayLogsBox  = document.getElementById('calDayLogs');
    const dayTitle    = document.getElementById('calDayLogsTitle');
    const dayLogsList = document.getElementById('calDayLogsList');
    if (!dayLogsBox || !dayTitle || !dayLogsList) return;

    // Highlight selected
    document.querySelectorAll('.cal-day.selected').forEach(el => el.classList.remove('selected'));
    const allDays = document.querySelectorAll('.cal-day:not(.empty)');
    allDays.forEach(el => {
        if (el.querySelector('.cal-date')?.innerText == parseInt(dateStr.split('-')[2])) {
            el.classList.add('selected');
        }
    });

    const d = new Date(dateStr + 'T00:00:00');
    dayTitle.innerHTML = `
        <span>${d.toLocaleDateString([], { weekday:'long', month:'long', day:'numeric' })}
        <span style="color:var(--text-muted); font-weight:600; font-size:0.7rem; margin-left:8px;">${logs.length} event${logs.length !== 1 ? 's' : ''}</span></span>
        <button class="cal-close-btn" onclick="closeCalDayLogs()"><i class="fas fa-times"></i></button>
    `;

    renderLogs(logs, dayLogsList);
    dayLogsBox.classList.add('active');
}

function closeCalDayLogs() {
    const el = document.getElementById('calDayLogs');
    if (el) el.classList.remove('active');
    document.querySelectorAll('.cal-day.selected').forEach(el => el.classList.remove('selected'));
}

function calPrevMonth() {
    calMonth--;
    if (calMonth < 0) { calMonth = 11; calYear--; }
    renderCalendar();
}

function calNextMonth() {
    calMonth++;
    if (calMonth > 11) { calMonth = 0; calYear++; }
    renderCalendar();
}

// ── ANALYTICS ──────────────────────────────────────────────────
async function fetchAnalytics() {
    try {
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        const { data: logs, error } = await wrapTimeout(
            db.from('motor_logs').select('*')
                .gte('timestamp', sevenDaysAgo.toISOString())
                .order('timestamp', { ascending: true })
        );
        if (error) throw error;

        const { data: sys } = await wrapTimeout(
            db.from('motor_system').select('motor_status, water_level').eq('id', 1).single()
        );

        buildAnalytics(logs || [], sys);
    } catch (err) {
        console.error('[Analytics Error]', err.message);
    }
}

function buildAnalytics(logs, sys) {
    const dailyMinutes = {};
    const dailyStarts  = {};
    const displayLabels = [];
    const internalKeys  = [];

    for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key   = isoDate(d);
        const label = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
        internalKeys.push(key);
        displayLabels.push(label);
        dailyMinutes[key] = 0;
        dailyStarts[key]  = 0;
    }

    const totalLogs = logs.length;
    for (let i = 0; i < totalLogs; i++) {
        const log = logs[i];
        if (!log.status) continue;
        const onTime = new Date(log.timestamp);
        const dayKey = isoDate(onTime);
        if (dailyMinutes[dayKey] === undefined) continue;
        dailyStarts[dayKey]++;
        let nextOff = logs.slice(i + 1).find(l => !l.status && new Date(l.timestamp) > onTime);
        let endTime;
        if (nextOff) {
            endTime = new Date(nextOff.timestamp);
        } else if (i === 0 && sys && sys.motor_status) {
            endTime = new Date();
        } else { continue; }
        dailyMinutes[dayKey] += Math.max(0, Math.min((endTime - onTime) / 60000, 60));
    }

    const PUMP_WATT = 750, COST_PER_KWH = 8;
    const todayKey = isoDate(new Date());
    const totalMinsToday = dailyMinutes[todayKey] || 0;
    const totalMinsWeek  = Object.values(dailyMinutes).reduce((a, b) => a + b, 0);
    const kwhToday  = (PUMP_WATT * totalMinsToday) / 60 / 1000;
    const costToday = kwhToday * COST_PER_KWH;
    const kwhWeek   = (PUMP_WATT * totalMinsWeek)  / 60 / 1000;
    const costWeek  = kwhWeek  * COST_PER_KWH;
    const totalStarts = Object.values(dailyStarts).reduce((a, b) => a + b, 0);
    const avgDailyMins = (totalMinsWeek / 7).toFixed(1);
    const projBill = (costWeek / 7) * 30;

    const set = (id, val) => { const e = document.getElementById(id); if (e) e.innerText = val; };
    set('kwhUnits',   kwhToday.toFixed(3));
    set('totalCost',  `₹${costToday.toFixed(2)}`);
    set('todayTotal', `${Math.round(totalMinsToday)} min`);
    set('kwhWeek',    kwhWeek.toFixed(2));
    set('costWeek',   `₹${costWeek.toFixed(2)}`);
    set('projBill',   `₹${projBill.toFixed(0)}`);
    set('totalStarts', totalStarts);
    set('avgDaily',   `${avgDailyMins} min`);

    renderChart(displayLabels, internalKeys.map(k => dailyMinutes[k]), internalKeys.map(k => dailyStarts[k]));
}

function renderChart(labels, minuteData, startData) {
    const canvas = document.getElementById('usageChart');
    if (!canvas) return;
    if (usageChart) usageChart.destroy();

    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, 280);
    gradient.addColorStop(0, 'rgba(14, 165, 233, 0.25)');
    gradient.addColorStop(1, 'rgba(14, 165, 233, 0.02)');

    usageChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels,
            datasets: [{
                label: 'Run Time (min)',
                data: minuteData,
                backgroundColor: gradient,
                borderColor: '#0ea5e9',
                borderWidth: 2.5,
                fill: true,
                tension: 0.4,
                pointBackgroundColor: '#0ea5e9',
                pointBorderColor: '#ffffff',
                pointBorderWidth: 2,
                pointRadius: 5,
                pointHoverRadius: 8,
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: '#ffffff',
                    borderColor: 'rgba(14,165,233,0.25)',
                    borderWidth: 1,
                    titleColor: '#0c2340',
                    bodyColor: '#4a7a9b',
                    padding: 12,
                    boxShadow: '0 4px 20px rgba(14,165,233,0.15)',
                    bodyFont: { family: 'JetBrains Mono', size: 12 },
                    titleFont: { family: 'Outfit', size: 13, weight: '700' },
                }
            },
            scales: {
                x: {
                    ticks: { color: '#4a7a9b', font: { family: 'Outfit', size: 11 } },
                    grid: { color: 'rgba(14,165,233,0.06)' }
                },
                y: {
                    beginAtZero: true,
                    ticks: { color: '#4a7a9b', font: { family: 'JetBrains Mono', size: 11 } },
                    grid: { color: 'rgba(14,165,233,0.08)' }
                }
            }
        }
    });
}

// ── WEATHER ────────────────────────────────────────────────────
async function fetchWeather() {
    const el     = document.getElementById('weatherContent');
    const fullEl = document.getElementById('weatherFullContent');
    try {
        const lat = 13.0827, lon = 80.2707;
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&hourly=precipitation_probability&timezone=auto&forecast_days=7`;
        const res  = await fetch(url);
        const data = await res.json();

        const temp = data.current.temperature_2m;
        const hum  = data.current.relative_humidity_2m;
        const rain = data.hourly.precipitation_probability[new Date().getHours()];
        const code = data.current.weather_code;

        if (document.getElementById('weatherTemp')) document.getElementById('weatherTemp').innerText = `${temp}°C`;
        if (document.getElementById('weatherHum'))  document.getElementById('weatherHum').innerText  = `${hum}%`;
        if (document.getElementById('weatherRain')) document.getElementById('weatherRain').innerText = `${rain}%`;

        let icon = '☀️', desc = 'Clear';
        if (code > 0)  { icon = '⛅'; desc = 'Cloudy'; }
        if (code > 50) { icon = '🌧️'; desc = 'Rainy'; }
        if (code > 80) { icon = '⛈️'; desc = 'Storm'; }

        if (el) el.innerHTML = `<div class="weather-main-info"><span class="weather-icon">${icon}</span><span class="weather-desc">${desc}</span></div>`;

        if (fullEl) {
            let html = '';
            for (let i = 0; i < 7; i++) {
                const day   = new Date(data.daily.time[i]);
                const name  = i === 0 ? 'Today' : day.toLocaleDateString([], { weekday: 'short' });
                const dc    = data.daily.weather_code[i];
                const maxT  = data.daily.temperature_2m_max[i];
                const minT  = data.daily.temperature_2m_min[i];
                const prob  = data.daily.precipitation_probability_max[i];
                let di = '☀️';
                if (dc > 0)  di = '⛅';
                if (dc > 50) di = '🌧️';
                if (dc > 80) di = '⛈️';
                html += `
                    <div class="forecast-day">
                        <span class="day-name">${name}</span>
                        <span class="day-icon">${di}</span>
                        <span class="day-temp">${Math.round(maxT)}° / ${Math.round(minT)}°</span>
                        <span class="day-rain">💧 ${prob}%</span>
                    </div>`;
            }
            fullEl.innerHTML = html;
            fullEl.className = 'forecast-grid';
        }
    } catch (err) {
        if (el) el.innerHTML = '<div class="empty-state">Weather unavailable</div>';
    }
}

// ── REALTIME ───────────────────────────────────────────────────
function setupRealtime() {
    if (realtimeChannel) db.removeChannel(realtimeChannel);
    realtimeChannel = db.channel('hydroflow-live-v7')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'motor_system' }, p => {
            if (p.new) updateUI(p.new);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ac_system' }, p => {
            if (p.new) updateACUI(p.new);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'motor_schedules' }, () => {
            if (currentTab === 'schedules') fetchSchedules();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ac_schedules' }, () => {
            if (currentTab === 'schedules') fetchACSchedules();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'motor_logs' }, () => {
            if (currentTab === 'history') fetchLogs();
            if (currentTab === 'analytics') fetchAnalytics();
        })
        .subscribe(s => console.log('[Realtime]', s));
}

// ── REFRESH ────────────────────────────────────────────────────
function refreshAll() {
    const btn = document.getElementById('refreshBtn');
    if (btn) { btn.style.opacity = '0.6'; btn.querySelector('i').style.animation = 'spin 0.8s linear infinite'; }

    fetchState();
    setupRealtime();
    if (currentTab === 'analytics') fetchAnalytics();
    if (currentTab === 'history')   fetchLogs();
    if (currentTab === 'schedules') { fetchSchedules(); fetchACSchedules(); }
    if (currentTab === 'weather')   fetchWeather();

    setTimeout(() => {
        if (btn) {
            btn.style.opacity = '';
            btn.querySelector('i').style.animation = '';
        }
    }, 1500);
}

// ── HEARTBEAT WATCHDOG ─────────────────────────────────────────
function checkHeartbeats() {
    if (lastKnownData)   updateUI(lastKnownData);
    if (lastKnownACData) updateACUI(lastKnownACData);
}

// ── VISIBILITY ─────────────────────────────────────────────────
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        fetchState();
        setupRealtime();
    }
});

// ── BOOTSTRAP ──────────────────────────────────────────────────
window.onload = () => {

    // Tab switching
    document.querySelectorAll('.nav-links li[data-tab]').forEach(li => {
        li.addEventListener('click', () => switchTab(li.dataset.tab));
    });

    // Initial data fetch
    fetchState();
    fetchSchedules();
    fetchLogs();
    setupRealtime();
    fetchWeather();

    // Motor controls
    const btnOn  = document.getElementById('btnOn');
    const btnOff = document.getElementById('btnOff');
    if (btnOn)  btnOn.onclick  = () => setMotor(true);
    if (btnOff) btnOff.onclick = () => setMotor(false);

    // AC controls
    const btnAcOn  = document.getElementById('btnAcOn');
    const btnAcOff = document.getElementById('btnAcOff');
    if (btnAcOn)  btnAcOn.onclick  = () => setAC(true);
    if (btnAcOff) btnAcOff.onclick = () => setAC(false);

    const btnAc2On  = document.getElementById('btnAc2On');
    const btnAc2Off = document.getElementById('btnAc2Off');
    if (btnAc2On)  btnAc2On.onclick  = () => setAC2(true);
    if (btnAc2Off) btnAc2Off.onclick = () => setAC2(false);

    // Schedule controls
    const btnAddSch = document.getElementById('btnAddSchedule');
    if (btnAddSch) btnAddSch.onclick = addSchedule;

    const btnAddACSch = document.getElementById('btnAddACSchedule');
    if (btnAddACSch) btnAddACSch.onclick = addACSchedule;

    // Settings: Local IP
    const ipInp = document.getElementById('localIpInputS');
    if (ipInp) {
        ipInp.value    = localIp;
        ipInp.onchange = e => {
            localIp = e.target.value.trim();
            localStorage.setItem('tanksync_local_ip', localIp);
        };
    }

    // Settings: Local mode toggle
    const modeTgl = document.getElementById('localModeToggleS');
    if (modeTgl) {
        modeTgl.checked  = localMode;
        modeTgl.onchange = e => {
            localMode = e.target.checked;
            localStorage.setItem('tanksync_local_mode', localMode);
        };
    }

    // Maintenance timers
    setInterval(fetchState,        15000);  // Poll every 15s
    setInterval(checkHeartbeats,   30000);  // Node watchdog every 30s
    setInterval(fetchWeather,    1800000);  // Weather refresh every 30min
};
