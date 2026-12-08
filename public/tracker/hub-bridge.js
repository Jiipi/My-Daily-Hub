{
  const $ = (s) => document.querySelector(s);

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  async function loadDaNangWeatherAndHubSummary() {
    const metaEl = $('#hub-w-meta');
    const tempEl = $('#hub-w-temp');
    const summaryEl = $('#hub-w-summary');
    const extraEl = $('#hub-w-extra');
    if (!metaEl || !tempEl || !summaryEl) return;

    try {
      const res = await fetch('/api/weather/public', { credentials: 'same-origin' });
      if (res.ok) {
        const w = await res.json();
        tempEl.textContent = `${Math.round(w.tempCurrentC)}°C`;
        metaEl.textContent = `${w.climateLabel} · ${Math.round(w.tempMinC)}–${Math.round(w.tempMaxC)}°C · Mưa ${w.maxRainProbPct}% · Ẩm ${w.humidityPct}%`;
        summaryEl.textContent = w.summary;
      } else {
        metaEl.textContent = 'Trạm Điều Phối Đà Nẵng · Phối đồ, Sáng tạo & Săn deal';
      }
    } catch {
      metaEl.textContent = 'Trạm Điều Phối Đà Nẵng · Phối đồ, Sáng tạo & Săn deal';
    }

    try {
      const authRes = await fetch('/api/auth/status', { credentials: 'same-origin' });
      if (!authRes.ok) return;
      const auth = await authRes.json();
      if (!auth.authenticated) return;

      const brRes = await fetch('/api/briefing/today', { credentials: 'same-origin' });
      if (!brRes.ok) return;
      const b = await brRes.json();

      const chips = [];
      const doneMits = Array.isArray(b.mits) ? b.mits.filter((m) => m.status === 'done').length : 0;
      const totalMits = Array.isArray(b.mits) ? b.mits.length : 0;
      if (totalMits > 0) {
        chips.push(`MITs: ${doneMits}/${totalMits}`);
      }
      if (b.wardrobeStats && b.wardrobeStats.totalActive > 0) {
        chips.push(`Tủ đồ sạch: ${b.wardrobeStats.cleanCount}/${b.wardrobeStats.totalActive}`);
      }
      if (b.phase2Stats && b.phase2Stats.dealHitCount > 0) {
        chips.push(`Game chạm đáy: ${b.phase2Stats.dealHitCount}`);
      }
      if (b.phase2Stats && b.phase2Stats.dueMaintenanceCount > 0) {
        chips.push(`Bảo dưỡng tới hạn: ${b.phase2Stats.dueMaintenanceCount}`);
      }

      const topPick = Array.isArray(b.outfitPicks) && b.outfitPicks.length > 0 ? b.outfitPicks[0] : null;
      if (extraEl && (chips.length > 0 || topPick)) {
        let html = '';
        if (topPick && Array.isArray(topPick.items) && topPick.items.length > 0) {
          const names = topPick.items.map((it) => it.name).join(' + ');
          html += `<p class="hub-outfit"><b>Gợi ý set đồ:</b> ${escapeHtml(names)}</p>`;
        }
        if (chips.length > 0) {
          html += `<div class="hub-pills">${chips.map((c) => `<span>${escapeHtml(c)}</span>`).join('')}</div>`;
        }
        extraEl.innerHTML = html;
        extraEl.hidden = false;
      }
    } catch {
      // keep public weather view cleanly
    }
  }

  function formatIsoVn(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      });
    } catch {
      return iso;
    }
  }

  async function initVpsBackup() {
    const infoEl = $('#vps-backup-info');
    const msgEl = $('#vps-backup-msg');
    const saveBtn = $('#vps-save');
    const restoreBtn = $('#vps-restore');
    const unlockLink = $('#vps-unlock-link');
    if (!saveBtn || !restoreBtn || !msgEl) return;

    const setNeedUnlock = () => {
      if (unlockLink) unlockLink.hidden = false;
      msgEl.textContent = 'Cần mở khóa bằng mã PIN ở tab Daily Hub trước khi lưu/khôi phục bản sao trên VPS.';
    };

    const refreshMeta = async () => {
      try {
        const res = await fetch('/api/tracker/backup', { credentials: 'same-origin' });
        if (res.status === 401) {
          if (unlockLink) unlockLink.hidden = false;
          if (infoEl) {
            infoEl.textContent = 'Lưu toàn bộ dữ liệu Lộ trình 90 ngày vào SQLite trên VPS hub.tranngochung.id.vn. Mở khóa PIN ở tab Daily Hub để kích hoạt.';
          }
          return false;
        }
        if (!res.ok) return false;
        const data = await res.json();
        if (unlockLink) unlockLink.hidden = true;
        if (infoEl) {
          infoEl.textContent = data.exists
            ? `Bản sao trên VPS hiện có ${data.dayCount} ngày và ${data.appCount} CV (lưu lúc ${formatIsoVn(data.updatedAt)}).`
            : 'Chưa có bản sao nào trên VPS. Bấm "Lưu bản sao lên VPS" để tạo bản dự phòng đầu tiên.';
        }
        return true;
      } catch {
        return false;
      }
    };

    await refreshMeta();

    saveBtn.addEventListener('click', async () => {
      const bridge = window.__LT90_BRIDGE__;
      if (!bridge || typeof bridge.exportSnapshot !== 'function') return;
      saveBtn.disabled = true;
      msgEl.textContent = 'Đang lưu bản sao lên VPS SQLite…';
      try {
        const snapshot = bridge.exportSnapshot();
        const res = await fetch('/api/tracker/backup', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(snapshot)
        });
        if (res.status === 401) {
          setNeedUnlock();
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          msgEl.textContent = 'Không lưu được lên VPS: ' + (data.message || res.status);
          return;
        }
        msgEl.textContent = `Đã lưu ${data.dayCount} ngày và ${data.appCount} CV lên VPS lúc ${formatIsoVn(data.updatedAt)}.`;
        await refreshMeta();
      } catch (err) {
        msgEl.textContent = 'Lỗi kết nối VPS: ' + (err && err.message ? err.message : String(err));
      } finally {
        saveBtn.disabled = false;
      }
    });

    restoreBtn.addEventListener('click', async () => {
      const bridge = window.__LT90_BRIDGE__;
      if (!bridge || typeof bridge.importSnapshot !== 'function') return;
      restoreBtn.disabled = true;
      msgEl.textContent = 'Đang tải bản sao từ VPS SQLite…';
      try {
        const res = await fetch('/api/tracker/backup', { credentials: 'same-origin' });
        if (res.status === 401) {
          setNeedUnlock();
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          msgEl.textContent = 'Không tải được từ VPS: ' + (data.message || res.status);
          return;
        }
        if (!data.exists || !data.payload) {
          msgEl.textContent = 'Chưa có bản sao nào được lưu trên VPS.';
          return;
        }
        const result = bridge.importSnapshot(data.payload);
        msgEl.textContent = `Đã khôi phục ${result.days} ngày và ${result.apps} CV từ bản sao VPS (${formatIsoVn(data.updatedAt)}).`;
      } catch (err) {
        msgEl.textContent = 'Lỗi khôi phục từ VPS: ' + (err && err.message ? err.message : String(err));
      } finally {
        restoreBtn.disabled = false;
      }
    });
  }

  loadDaNangWeatherAndHubSummary();
  initVpsBackup();
}
