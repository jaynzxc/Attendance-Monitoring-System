/**
 * analytics.js - Academic Official Department & Predictive AI Analytics
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { showToast } from '../../components/toast.js';

let aiChartInstance = null;

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

/**
 * Trains an Ordinary Least Squares (OLS) linear regression model over daily attendance rates.
 * @param {Array<{scanned_at?: string, status?: string}>} logs
 */
function trainPredictiveModel(logs) {
  const byDay = new Map();
  (logs || []).forEach((l) => {
    const day = l.scanned_at ? String(l.scanned_at).slice(0, 10) : null;
    if (!day) return;
    const entry = byDay.get(day) || { total: 0, onTime: 0 };
    entry.total += 1;
    if (l.status === 'present' || l.status === 'excused') entry.onTime += 1;
    byDay.set(day, entry);
  });

  const sortedDays = [...byDay.keys()].sort();
  const points = sortedDays.map((day, idx) => {
    const { total, onTime } = byDay.get(day);
    return { day, x: idx, y: total > 0 ? Number(((onTime / total) * 100).toFixed(1)) : 0 };
  });

  const n = points.length;
  let slope = 0;
  let intercept = n === 1 ? points[0].y : 85;
  let r2 = 0;

  if (n >= 2) {
    const sumX = points.reduce((acc, p) => acc + p.x, 0);
    const sumY = points.reduce((acc, p) => acc + p.y, 0);
    const sumXY = points.reduce((acc, p) => acc + p.x * p.y, 0);
    const sumX2 = points.reduce((acc, p) => acc + p.x * p.x, 0);
    const denom = n * sumX2 - sumX * sumX;
    if (denom !== 0) {
      slope = (n * sumXY - sumX * sumY) / denom;
      intercept = (sumY - slope * sumX) / n;
    } else {
      intercept = sumY / n;
    }

    const meanY = sumY / n;
    const ssTot = points.reduce((acc, p) => acc + (p.y - meanY) ** 2, 0);
    const ssRes = points.reduce((acc, p) => acc + (p.y - (slope * p.x + intercept)) ** 2, 0);
    r2 = ssTot > 0 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 1;
  } else if (n === 1) {
    r2 = 1;
  }

  const nextX = Math.max(n, 1) + 4;
  const forecastRate = Math.max(0, Math.min(100, Number((slope * nextX + intercept).toFixed(1))));

  const statusEl = document.getElementById('aiModelStatus');
  const forecastEl = document.getElementById('aiForecastRate');
  const fitEl = document.getElementById('aiModelFit');
  const sampleEl = document.getElementById('aiSampleCount');

  if (statusEl) statusEl.textContent = n > 0 ? 'Auto-Trained (OLS)' : 'Baseline Ready';
  if (forecastEl) forecastEl.textContent = `${forecastRate}%`;
  if (fitEl) fitEl.textContent = r2.toFixed(2);
  if (sampleEl) sampleEl.textContent = `${logs.length} logs (${n} day${n === 1 ? '' : 's'})`;

  const ctx = document.getElementById('aiForecastChart');
  if (ctx && typeof Chart !== 'undefined') {
    if (aiChartInstance) aiChartInstance.destroy();
    const labels = [...points.map((p) => p.day), 'Next Week (AI Forecast)'];
    const actualSeries = [...points.map((p) => p.y), null];
    const trendSeries = [
      ...points.map((p) => Math.max(0, Math.min(100, Number((slope * p.x + intercept).toFixed(1))))),
      forecastRate
    ];

    aiChartInstance = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Actual Punctuality (%)',
            data: actualSeries,
            borderColor: '#2196F3',
            backgroundColor: 'rgba(33, 150, 243, 0.14)',
            tension: 0.25,
            fill: true
          },
          {
            label: 'AI Regression & Forecast (%)',
            data: trendSeries,
            borderColor: '#10B981',
            borderDash: [6, 4],
            tension: 0.15,
            fill: false
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, max: 100 } }
      }
    });
  }

  return { forecastRate, r2, sampleCount: logs.length };
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['acad_official', 'admin', 'super_admin']);
  const sb = getSupabase();
  if (!sb) return;

  const [{ data: sections }, { data: logs }] = await Promise.all([
    sb.from('sections').select('id, name, grade_level').order('name', { ascending: true }),
    sb.from('attendance_logs').select('section_id, status, scanned_at').order('scanned_at', { ascending: true }).limit(1000)
  ]);

  const secList = Array.isArray(sections) ? sections : [];
  const logList = Array.isArray(logs) ? logs : [];

  const stats = secList.map((s) => {
    const secLogs = logList.filter((l) => l.section_id === s.id);
    const present = secLogs.filter((l) => l.status === 'present' || l.status === 'excused').length;
    const late = secLogs.filter((l) => l.status === 'late').length;
    const total = secLogs.length;
    const rate = total > 0 ? Number(((present / total) * 100).toFixed(1)) : 0;
    return { ...s, total, present, late, rate };
  });

  const tbody = document.getElementById('deptAnalyticsBody');
  tbody.replaceChildren();
  if (!stats.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No sections found.', 'text-center');
    td.colSpan = 6;
    tr.appendChild(td);
    tbody.appendChild(tr);
  } else {
    stats.forEach((row) => {
      const tr = document.createElement('tr');
      tr.appendChild(tdCell(row.name || '--', 'tabular-nums font-medium'));
      tr.appendChild(tdCell(row.grade_level || '--'));
      tr.appendChild(tdCell(String(row.total), 'tabular-nums'));
      tr.appendChild(tdCell(String(row.present), 'tabular-nums'));
      tr.appendChild(tdCell(String(row.late), 'tabular-nums'));
      tr.appendChild(tdCell(`${row.rate}%`, 'tabular-nums font-medium'));
      tbody.appendChild(tr);
    });
  }

  const ctx = document.getElementById('deptComparisonChart');
  if (ctx && typeof Chart !== 'undefined') {
    new Chart(ctx, {
      type: 'bar',
      data: {
        labels: stats.map((s) => s.name),
        datasets: [{
          label: 'Punctuality Rate (%)',
          data: stats.map((s) => s.rate),
          backgroundColor: '#2196F3',
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, max: 100 } }
      }
    });
  }

  // Initial AI model pass + manual retrain trigger
  trainPredictiveModel(logList);
  document.getElementById('btnTrainAiModel')?.addEventListener('click', () => {
    const btn = document.getElementById('btnTrainAiModel');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Refreshing...';
    }
    const res = trainPredictiveModel(logList);
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Refresh AI Forecast';
    }
    showToast(`AI model trained on ${res.sampleCount} logs. Next-week forecast: ${res.forecastRate}% (R² = ${res.r2.toFixed(2)}).`, 'success');
  });
});
