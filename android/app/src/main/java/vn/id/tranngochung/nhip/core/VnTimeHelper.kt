package vn.id.tranngochung.nhip.core

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

object VnTimeHelper {
    private val vnTz: TimeZone = TimeZone.getTimeZone("Asia/Ho_Chi_Minh")

    fun todayDateVn(): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        fmt.timeZone = vnTz
        return fmt.format(Date())
    }

    fun defaultEventWindow(): Pair<String, String> {
        val cal = Calendar.getInstance(vnTz)
        val startHour = (cal.get(Calendar.HOUR_OF_DAY) + 1).coerceAtMost(22)
        val endHour = (startHour + 1).coerceAtMost(23)
        return String.format(Locale.US, "%02d:00", startHour) to
            String.format(Locale.US, "%02d:00", endHour)
    }
}
