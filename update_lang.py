import os
import re

html_path = 'www/index.html'
with open(html_path, 'r', encoding='utf-8') as f:
    html = f.read()

settings_html = """
                        <div class="card">
                            <div class="card-title"><h2 data-i18n="preferences">Preferences</h2></div>
                            <div class="settings-group">
                                <div class="settings-toggle-row" style="display:flex; justify-content:space-between; align-items:center;">
                                    <span data-i18n="language">Dashboard Language</span>
                                    <button id="btnLangToggleS" class="btn btn-on" style="padding: 8px 16px; border-radius: 8px; width: auto;" onclick="toggleLanguage()">🌐 EN</button>
                                </div>
                            </div>
                        </div>
"""
if "btnLangToggleS" not in html:
    html = html.replace('</div>\n                        <div class="settings-group">', '</div>\n' + settings_html + '                        <div class="settings-group">')

replacements = {
    '<span class="label">Live</span>': '<span class="label" data-i18n="nav_live">Live</span>',
    '<span class="label">Stats</span>': '<span class="label" data-i18n="nav_stats">Stats</span>',
    '<span class="label">Logs</span>': '<span class="label" data-i18n="nav_logs">Logs</span>',
    '<span class="label">Auto</span>': '<span class="label" data-i18n="nav_auto">Auto</span>',
    '<span class="label">Sky</span>': '<span class="label" data-i18n="nav_sky">Sky</span>',
    '<span class="label">Setup</span>': '<span class="label" data-i18n="nav_setup">Setup</span>',
    '<h2>Water Level</h2>': '<h2 data-i18n="water_level">Water Level</h2>',
    '<h2>Motor Unit</h2>': '<h2 data-i18n="motor_unit">Motor Unit</h2>',
    '<h2>AC System</h2>': '<h2 data-i18n="ac_system">AC System</h2>',
    '<h2>Atmospheric</h2>': '<h2 data-i18n="atmospheric">Atmospheric</h2>',
    '<h2>Efficiency Analytics</h2>': '<h2 data-i18n="analytics">Efficiency Analytics</h2>',
    '<h2>Motor Automation</h2>': '<h2 data-i18n="motor_auto">Motor Automation</h2>',
    '<h2>AC Automation</h2>': '<h2 data-i18n="ac_auto">AC Automation</h2>',
    '<h2>7-Day Forecast</h2>': '<h2 data-i18n="forecast">7-Day Forecast</h2>',
    '<h2>Node Settings</h2>': '<h2 data-i18n="node_settings">Node Settings</h2>',
    '<label>Sync Status</label>': '<label data-i18n="sync_status">Sync Status</label>',
    '<label>Recorded At</label>': '<label data-i18n="recorded_at">Recorded At</label>',
    '<label>Control</label>': '<label data-i18n="control">Control</label>',
    '<label>Uptime</label>': '<label data-i18n="uptime">Uptime</label>',
    '<label>Node Status</label>': '<label data-i18n="node_status">Node Status</label>',
    '<label>Heartbeat</label>': '<label data-i18n="heartbeat">Heartbeat</label>',
    '<label>Controller Local IP Address</label>': '<label data-i18n="local_ip">Controller Local IP Address</label>',
    '<span>Local Control Mode</span>': '<span data-i18n="local_mode">Local Control Mode</span>',
    '<button id="btnOn" class="btn btn-on">\n                                        <i class="fas fa-play"></i> ACTIVATE\n                                    </button>': '<button id="btnOn" class="btn btn-on" data-i18n="btn_activate">\n                                        <i class="fas fa-play"></i> ACTIVATE\n                                    </button>',
    '<button id="btnOff" class="btn btn-off">\n                                        <i class="fas fa-stop"></i> STOP\n                                    </button>': '<button id="btnOff" class="btn btn-off" data-i18n="btn_stop">\n                                        <i class="fas fa-stop"></i> STOP\n                                    </button>',
    '<button id="btnAcOn" class="btn btn-on">\n                                        <i class="fas fa-snowflake"></i> POWER ON\n                                    </button>': '<button id="btnAcOn" class="btn btn-on" data-i18n="btn_ac_on">\n                                        <i class="fas fa-snowflake"></i> POWER ON\n                                    </button>',
    '<button id="btnAcOff" class="btn btn-off">\n                                        <i class="fas fa-power-off"></i> POWER OFF\n                                    </button>': '<button id="btnAcOff" class="btn btn-off" data-i18n="btn_ac_off">\n                                        <i class="fas fa-power-off"></i> POWER OFF\n                                    </button>'
}

for k, v in replacements.items():
    html = html.replace(k, v)

with open(html_path, 'w', encoding='utf-8') as f:
    f.write(html)


js_path = 'www/script.js'
with open(js_path, 'r', encoding='utf-8') as f:
    js = f.read()

i18n_code = """
let lang = localStorage.getItem('tanksync_lang') || 'en';

const I18N = {
    en: {
        nav_live: "Live", nav_stats: "Stats", nav_logs: "Logs", nav_auto: "Auto", nav_sky: "Sky", nav_setup: "Setup",
        water_level: "Water Level", motor_unit: "Motor Unit", ac_system: "AC System", atmospheric: "Atmospheric",
        analytics: "Efficiency Analytics", motor_auto: "Motor Automation", ac_auto: "AC Automation",
        forecast: "7-Day Forecast", node_settings: "Node Settings", preferences: "Preferences",
        language: "Dashboard Language", sync_status: "Sync Status", recorded_at: "Recorded At",
        control: "Control", uptime: "Uptime", node_status: "Node Status", heartbeat: "Heartbeat",
        local_ip: "Controller Local IP Address", local_mode: "Local Control Mode",
        btn_activate: "ACTIVATE", btn_stop: "STOP", btn_ac_on: "POWER ON", btn_ac_off: "POWER OFF"
    },
    ta: {
        nav_live: "முகப்பு", nav_stats: "புள்ளிவிவரம்", nav_logs: "பதிவுகள்", nav_auto: "தானியங்கி", nav_sky: "வானிலை", nav_setup: "அமைப்புகள்",
        water_level: "நீர் மட்டம்", motor_unit: "மோட்டார்", ac_system: "ஏசி அமைப்பு", atmospheric: "சுற்றுச்சூழல்",
        analytics: "செயல்திறன் பகுப்பாய்வு", motor_auto: "மோட்டார் தானியங்கி", ac_auto: "ஏசி தானியங்கி",
        forecast: "7-நாள் வானிலை", node_settings: "சாதன அமைப்புகள்", preferences: "விருப்பங்கள்",
        language: "மொழியை மாற்று", sync_status: "இணைப்பு நிலை", recorded_at: "கடைசி பதிவு",
        control: "கட்டுப்பாடு", uptime: "இயங்கும் நேரம்", node_status: "சாதன நிலை", heartbeat: "கடைசி தகவல்",
        local_ip: "கட்டுப்பாட்டு ஐபி முகவரி", local_mode: "உள்ளூர் கட்டுப்பாடு முறை",
        btn_activate: "இயக்கு", btn_stop: "நிறுத்து", btn_ac_on: "ஏசி ஆன்", btn_ac_off: "ஏசி ஆஃப்"
    }
};

function applyLanguage() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (I18N[lang] && I18N[lang][key]) {
            // Check if it has icon
            if (el.innerHTML.includes('<i ')) {
                const iconHtml = el.innerHTML.match(/<i.*?<\\/i>/)[0];
                el.innerHTML = iconHtml + ' ' + I18N[lang][key];
            } else {
                el.innerText = I18N[lang][key];
            }
        }
    });
    const btn = document.getElementById('btnLangToggleS');
    if (btn) btn.innerText = lang === 'en' ? '🌐 EN' : '🌐 தமிழ்';
}

function toggleLanguage() {
    lang = lang === 'en' ? 'ta' : 'en';
    localStorage.setItem('tanksync_lang', lang);
    applyLanguage();
}

document.addEventListener('DOMContentLoaded', applyLanguage);
"""

if "const I18N =" not in js:
    js = js.replace('// ── STATE ─────────────────────────────────────────────────────', '// ── STATE ─────────────────────────────────────────────────────\n' + i18n_code)

with open(js_path, 'w', encoding='utf-8') as f:
    f.write(js)

print("Done")
