package vn.id.tranngochung.nhip.core

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

data class ApiResult<T>(
    val ok: Boolean,
    val data: T? = null,
    val error: String? = null,
    val statusCode: Int = 0
)

data class SavedLinkSummary(
    val id: String,
    val title: String,
    val url: String,
    val platform: String,
    val duplicate: Boolean,
    val restored: Boolean
)

data class PreparedVideoResult(
    val downloadUrl: String,
    val fileName: String,
    val title: String,
    val platform: String,
    val engine: String
)

data class MitItem(
    val id: String,
    val slot: Int,
    val title: String,
    val status: String
)

class NhipApiClient(private val prefs: NhipPrefs) {

    private data class RawHttpResponse(
        val statusCode: Int,
        val body: String,
        val setCookies: List<String>
    )

    private suspend fun request(
        method: String,
        path: String,
        jsonBody: JSONObject? = null,
        readTimeoutMs: Int = 25_000
    ): RawHttpResponse = withContext(Dispatchers.IO) {
        val baseUrl = prefs.serverOrigin.trimEnd('/')
        val fullUrl = "$baseUrl$path"
        val conn = (URL(fullUrl).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 8_000
            readTimeout = readTimeoutMs
            instanceFollowRedirects = true
            setRequestProperty("Accept", "application/json")
            setRequestProperty("User-Agent", "NhipAndroid/1.0")
            val token = prefs.sessionToken
            if (token != null) {
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("Cookie", "mdh_session=$token")
            }
            if (jsonBody != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
        }
        try {
            if (jsonBody != null) {
                OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                    writer.write(jsonBody.toString())
                    writer.flush()
                }
            }
            val code = conn.responseCode
            val stream = if (code in 200..399) conn.inputStream else conn.errorStream
            val text = if (stream != null) {
                BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }
            } else {
                ""
            }
            val cookies = conn.headerFields
                .filterKeys { it.equals("Set-Cookie", ignoreCase = true) }
                .values
                .flatten()
            cookies.forEach { rawCookie ->
                NhipPrefs.extractSessionFromCookieHeader(rawCookie)?.let { freshToken ->
                    prefs.sessionToken = freshToken
                }
            }
            RawHttpResponse(code, text, cookies)
        } finally {
            conn.disconnect()
        }
    }

    private fun parseError(resp: RawHttpResponse, fallback: String): String {
        if (resp.statusCode == 401) {
            return "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại tài khoản Nhịp."
        }
        return try {
            val obj = JSONObject(resp.body)
            obj.optString("message").takeIf { it.isNotBlank() }
                ?: obj.optString("error").takeIf { it.isNotBlank() }
                ?: fallback
        } catch (_: Exception) {
            if (resp.statusCode > 0) "$fallback (HTTP ${resp.statusCode})" else fallback
        }
    }

    suspend fun checkAuthenticated(): ApiResult<Boolean> = try {
        val resp = request("GET", "/api/auth/status")
        if (resp.statusCode in 200..299) {
            val json = JSONObject(resp.body)
            ApiResult(true, json.optBoolean("authenticated", false), statusCode = resp.statusCode)
        } else {
            ApiResult(false, error = parseError(resp, "Không kiểm tra được trạng thái đăng nhập."), statusCode = resp.statusCode)
        }
    } catch (e: Exception) {
        ApiResult(false, error = "Không kết nối được tới máy chủ Nhịp: ${e.localizedMessage ?: "Lỗi mạng"}")
    }

    suspend fun loginMobile(email: String, password: String): ApiResult<String> = try {
        val payload = JSONObject().put("email", email.trim()).put("password", password)
        val resp = request("POST", "/api/auth/mobile/login", payload)
        if (resp.statusCode in 200..299) {
            val json = JSONObject(resp.body)
            val token = json.optString("sessionToken").trim()
            if (token.length >= 32) {
                prefs.sessionToken = token
                ApiResult(true, token, statusCode = resp.statusCode)
            } else {
                ApiResult(false, error = "Máy chủ không trả về mã phiên hợp lệ.", statusCode = resp.statusCode)
            }
        } else {
            ApiResult(false, error = parseError(resp, "Đăng nhập thất bại."), statusCode = resp.statusCode)
        }
    } catch (e: Exception) {
        ApiResult(false, error = "Không kết nối được tới máy chủ: ${e.localizedMessage ?: "Lỗi mạng"}")
    }

    suspend fun exchangeMobileTicket(ticket: String): ApiResult<String> = try {
        val payload = JSONObject().put("ticket", ticket.trim())
        val resp = request("POST", "/api/auth/mobile/exchange", payload)
        if (resp.statusCode in 200..299) {
            val json = JSONObject(resp.body)
            val token = json.optString("sessionToken").trim()
            if (token.length >= 32) {
                prefs.sessionToken = token
                ApiResult(true, token, statusCode = resp.statusCode)
            } else {
                ApiResult(false, error = "Không nhận được mã phiên từ máy chủ.", statusCode = resp.statusCode)
            }
        } else {
            ApiResult(false, error = parseError(resp, "Không đổi được mã đăng nhập Google."), statusCode = resp.statusCode)
        }
    } catch (e: Exception) {
        ApiResult(false, error = "Lỗi kết nối khi hoàn tất Google OAuth: ${e.localizedMessage ?: "Lỗi mạng"}")
    }

    suspend fun getSavedLists(): ApiResult<List<CachedLinkList>> = try {
        val resp = request("GET", "/api/saved-links")
        if (resp.statusCode in 200..299) {
            val json = JSONObject(resp.body)
            val arr = json.optJSONArray("lists") ?: JSONArray()
            val items = buildList {
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val id = obj.optString("id").trim()
                    val name = obj.optString("name").trim()
                    if (id.isNotEmpty() && name.isNotEmpty()) {
                        add(CachedLinkList(id, name, obj.optInt("linkCount", 0)))
                    }
                }
            }
            prefs.saveCachedLists(items)
            ApiResult(true, items, statusCode = resp.statusCode)
        } else {
            ApiResult(false, error = parseError(resp, "Không tải được thể loại."), statusCode = resp.statusCode)
        }
    } catch (e: Exception) {
        ApiResult(false, error = "Lỗi mạng: ${e.localizedMessage ?: "Không kết nối được"}")
    }

    suspend fun saveLink(
        url: String,
        titleHint: String? = null,
        note: String? = null,
        listIds: List<String> = emptyList()
    ): ApiResult<SavedLinkSummary> = try {
        val payload = JSONObject().put("url", url.trim())
        if (!titleHint.isNullOrBlank()) payload.put("titleHint", titleHint.trim().take(280))
        if (!note.isNullOrBlank()) payload.put("note", note.trim().take(280))
        if (listIds.isNotEmpty()) payload.put("listIds", JSONArray(listIds))

        val resp = request("POST", "/api/saved-links", payload, readTimeoutMs = 20_000)
        if (resp.statusCode in 200..299) {
            val json = JSONObject(resp.body)
            val linkObj = json.optJSONObject("link")
            val summary = SavedLinkSummary(
                id = linkObj?.optString("id") ?: "",
                title = linkObj?.optString("title")?.takeIf { it.isNotBlank() } ?: "Đã lưu",
                url = linkObj?.optString("url")?.takeIf { it.isNotBlank() } ?: url,
                platform = linkObj?.optString("platform") ?: "other",
                duplicate = json.optBoolean("duplicate", false),
                restored = json.optBoolean("restored", false)
            )
            ApiResult(true, summary, statusCode = resp.statusCode)
        } else {
            ApiResult(false, error = parseError(resp, "Chưa lưu được link."), statusCode = resp.statusCode)
        }
    } catch (e: Exception) {
        ApiResult(false, error = "Lỗi kết nối khi lưu link: ${e.localizedMessage ?: "Lỗi mạng"}")
    }

    suspend fun prepareVideoDownload(
        url: String,
        savedLinkId: String? = null,
        titleHint: String? = null
    ): ApiResult<PreparedVideoResult> = try {
        val payload = JSONObject().put("url", url.trim())
        if (!savedLinkId.isNullOrBlank()) payload.put("savedLinkId", savedLinkId)
        if (!titleHint.isNullOrBlank()) payload.put("titleHint", titleHint.trim().take(200))

        val resp = request("POST", "/api/video/prepare", payload, readTimeoutMs = 65_000)
        if (resp.statusCode in 200..299) {
            val json = JSONObject(resp.body)
            ApiResult(
                true,
                PreparedVideoResult(
                    downloadUrl = json.optString("downloadUrl"),
                    fileName = json.optString("fileName", "nhip-video.mp4"),
                    title = json.optString("title", "Video Nhịp"),
                    platform = json.optString("platform", "video"),
                    engine = json.optString("engine", "direct")
                ),
                statusCode = resp.statusCode
            )
        } else {
            ApiResult(false, error = parseError(resp, "Không tải được file video (.mp4) từ link này."), statusCode = resp.statusCode)
        }
    } catch (e: Exception) {
        ApiResult(false, error = "Lỗi mạng khi chuẩn bị video: ${e.localizedMessage ?: "Timeout"}")
    }

    suspend fun getTodayMits(): ApiResult<List<MitItem>> = try {
        val resp = request("GET", "/api/mits")
        if (resp.statusCode in 200..299) {
            val json = JSONObject(resp.body)
            val arr = json.optJSONArray("mits") ?: JSONArray()
            val items = buildList {
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    add(
                        MitItem(
                            id = obj.optString("id"),
                            slot = obj.optInt("slot", i + 1),
                            title = obj.optString("title"),
                            status = obj.optString("status", "todo")
                        )
                    )
                }
            }
            ApiResult(true, items, statusCode = resp.statusCode)
        } else {
            ApiResult(false, error = parseError(resp, "Không tải được 3 MIT hôm nay."), statusCode = resp.statusCode)
        }
    } catch (e: Exception) {
        ApiResult(false, error = "Lỗi kết nối: ${e.localizedMessage ?: "Lỗi mạng"}")
    }

    suspend fun toggleMit(id: String, done: Boolean): ApiResult<Boolean> = try {
        val payload = JSONObject().put("status", if (done) "done" else "todo")
        val resp = request("PATCH", "/api/mits/$id", payload)
        if (resp.statusCode in 200..299) {
            ApiResult(true, done, statusCode = resp.statusCode)
        } else {
            ApiResult(false, error = parseError(resp, "Không cập nhật được MIT."), statusCode = resp.statusCode)
        }
    } catch (e: Exception) {
        ApiResult(false, error = "Lỗi kết nối: ${e.localizedMessage ?: "Lỗi mạng"}")
    }

    suspend fun createQuickTask(
        rawTitle: String,
        dueDateVn: String? = null,
        notes: String = ""
    ): ApiResult<String> = try {
        val payload = JSONObject()
            .put("title", rawTitle.trim())
            .put("notes", notes.trim())
            .put("parseNaturalLanguage", true)
        if (!dueDateVn.isNullOrBlank()) {
            payload.put("dueDateVn", dueDateVn)
        }
        val resp = request("POST", "/api/tasks", payload)
        if (resp.statusCode in 200..299) {
            val json = JSONObject(resp.body)
            val savedTitle = json.optJSONObject("task")?.optString("title") ?: rawTitle.trim()
            ApiResult(true, savedTitle, statusCode = resp.statusCode)
        } else {
            ApiResult(false, error = parseError(resp, "Không tạo được công việc mới."), statusCode = resp.statusCode)
        }
    } catch (e: Exception) {
        ApiResult(false, error = "Lỗi kết nối: ${e.localizedMessage ?: "Lỗi mạng"}")
    }

    suspend fun createCoolingItem(
        title: String,
        priceVnd: Long,
        category: String,
        sourceUrl: String? = null
    ): ApiResult<Int> = try {
        val payload = JSONObject()
            .put("title", title.trim())
            .put("priceVnd", priceVnd)
            .put("category", category)
            .put("isPlannedNeed", false)
        if (!sourceUrl.isNullOrBlank()) {
            payload.put("sourceUrl", sourceUrl.trim())
        }
        val resp = request("POST", "/api/cooling", payload)
        if (resp.statusCode in 200..299) {
            val json = JSONObject(resp.body)
            ApiResult(true, json.optInt("coolingDays", 3), statusCode = resp.statusCode)
        } else {
            ApiResult(false, error = parseError(resp, "Không lưu được món chờ mua."), statusCode = resp.statusCode)
        }
    } catch (e: Exception) {
        ApiResult(false, error = "Lỗi kết nối: ${e.localizedMessage ?: "Lỗi mạng"}")
    }

    suspend fun createQuickEvent(
        title: String,
        dateVn: String,
        startHm: String,
        endHm: String
    ): ApiResult<String> = try {
        val payload = JSONObject()
            .put("title", title.trim())
            .put("startAt", "${dateVn}T$startHm")
            .put("endAt", "${dateVn}T$endHm")
            .put("allDay", false)
            .put("color", "cobalt")
            .put("locationMode", "indoor")
            .put("formality", "casual")
            .put("category", "general")
        val resp = request("POST", "/api/events", payload)
        if (resp.statusCode in 200..299) {
            ApiResult(true, title.trim(), statusCode = resp.statusCode)
        } else {
            ApiResult(false, error = parseError(resp, "Không lưu được sự kiện lịch."), statusCode = resp.statusCode)
        }
    } catch (e: Exception) {
        ApiResult(false, error = "Lỗi kết nối: ${e.localizedMessage ?: "Lỗi mạng"}")
    }
}
