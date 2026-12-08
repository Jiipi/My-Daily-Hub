/**
 * Google Apps Script — Cầu nối Lịch Google Calendar sang My Daily Hub
 * Lớp 1 Rào chắn Quyền riêng tư: Xóa sạch người tham dự, email, mô tả, link họp và địa chỉ nhà
 * trước khi gửi payload ký HMAC-SHA256 sang máy chủ hub.tranngochung.id.vn.
 *
 * Cách cài đặt khi chuyển sang Live:
 * 1. Mở https://script.google.com -> Dự án mới -> Dán file này.
 * 2. Vào Project Settings -> Script Properties, thêm:
 *    - HUB_WEBHOOK_URL: https://hub.tranngochung.id.vn/api/webhooks/calendar
 *    - GAS_WEBHOOK_SECRET: <chuỗi bí mật trùng với GAS_WEBHOOK_SECRET trong /etc/my-daily-hub/hub.env>
 * 3. Chạy hàm installDailyTriggers() 1 lần duy nhất để cài 2 nhịp đẩy (22:30 tối & 04:30 sáng).
 */

function syncCalendarToDailyHub() {
  const props = PropertiesService.getScriptProperties();
  const webhookUrl =
    props.getProperty('HUB_WEBHOOK_URL') ||
    props.getProperty('WORKER_WEBHOOK_URL') ||
    'https://hub.tranngochung.id.vn/api/webhooks/calendar';
  const secret = props.getProperty('GAS_WEBHOOK_SECRET');
  if (!webhookUrl || !secret) {
    throw new Error('Thiếu HUB_WEBHOOK_URL hoặc GAS_WEBHOOK_SECRET trong Script Properties');
  }

  const tz = 'Asia/Ho_Chi_Minh';
  const now = new Date();
  const hourVn = Number(Utilities.formatDate(now, tz, 'H'));
  // Nếu chạy khung 22:30 tối, lấy trước lịch ngày mai; nếu chạy sáng sớm 04:30, lấy lịch hôm nay.
  const targetDate = hourVn >= 20 ? new Date(now.getTime() + 8 * 3600 * 1000) : now;
  const dateVn = Utilities.formatDate(targetDate, tz, 'yyyy-MM-dd');

  const startOfDay = new Date(dateVn + 'T00:00:00+07:00');
  const endOfDay = new Date(dateVn + 'T23:59:59+07:00');

  const events = CalendarApp.getDefaultCalendar().getEvents(startOfDay, endOfDay);
  const sanitizedEvents = events
    .filter(function (ev) { return !ev.isAllDayEvent(); })
    .map(function (ev) {
      const title = (ev.getTitle() || '').trim();
      const loc = (ev.getLocation() || '').toLowerCase();
      const startStr = Utilities.formatDate(ev.getStartTime(), tz, 'HH:mm');
      const endStr = Utilities.formatDate(ev.getEndTime(), tz, 'HH:mm');

      const lower = title.toLowerCase();
      let category = 'general';
      let formality = 'casual';
      let locationMode = 'indoor';

      if (/họp|meeting|call|sync|client|đối tác|phỏng vấn/.test(lower)) {
        category = 'work_meeting';
        formality = 'smart_casual';
      } else if (/gym|chạy|bơi|thể thao|cầu lông|đá bóng|workout/.test(lower)) {
        category = 'workout';
        formality = 'sporty';
      } else if (/cafe|ăn tối|bạn bè|sinh nhật|hẹn|date/.test(lower)) {
        category = 'social';
        formality = 'smart_casual';
      } else if (/quay|dựng|viết|deep work|code/.test(lower)) {
        category = 'deep_work';
        formality = 'casual';
      }

      if (/ngoài trời|biển|dạo|chợ|ship|đi đường|sân/.test(lower) || /biển|công viên|sân/.test(loc)) {
        locationMode = 'outdoor';
      } else if (/bay|ga|xe|di chuyển/.test(lower)) {
        locationMode = 'transit';
      }

      return {
        eventUid: ev.getId() + '_' + startStr,
        timeSlot: startStr + '-' + endStr,
        privateTitle: (title || 'Lịch cá nhân').slice(0, 80), // Chỉ hiển thị trên UI cá nhân, bị chặn khỏi AI Airlock
        sanitizedCategory: category,
        locationMode: locationMode,
        formality: formality
      };
    });

  const body = JSON.stringify({
    dateVn: dateVn,
    events: sanitizedEvents
  });

  const timestamp = Math.floor(Date.now() / 1000).toString();
  const sigBytes = Utilities.computeHmacSha256Signature(
    timestamp + '.' + body,
    secret,
    Utilities.Charset.UTF_8
  );
  const sigHex = sigBytes
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); })
    .join('');

  const res = UrlFetchApp.fetch(webhookUrl, {
    method: 'post',
    contentType: 'application/json; charset=utf-8',
    payload: body,
    headers: {
      'X-Hub-Timestamp': timestamp,
      'X-Hub-Signature': sigHex
    },
    muteHttpExceptions: true
  });

  Logger.log('Sync status ' + res.getResponseCode() + ': ' + res.getContentText());
}

function installDailyTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    ScriptApp.deleteTrigger(t);
  });
  // Nhịp 1: 22:30 tối chuẩn bị trước lịch ngày mai
  ScriptApp.newTrigger('syncCalendarToDailyHub')
    .timeBased()
    .everyDays(1)
    .atHour(22)
    .nearMinute(30)
    .inTimezone('Asia/Ho_Chi_Minh')
    .create();
  // Nhịp 2: 04:30 sáng chốt lại lịch mới trước khi Worker chạy 05:50 sáng
  ScriptApp.newTrigger('syncCalendarToDailyHub')
    .timeBased()
    .everyDays(1)
    .atHour(4)
    .nearMinute(30)
    .inTimezone('Asia/Ho_Chi_Minh')
    .create();
}
