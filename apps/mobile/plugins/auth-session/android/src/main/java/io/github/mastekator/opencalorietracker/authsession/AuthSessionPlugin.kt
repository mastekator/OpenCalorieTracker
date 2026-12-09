package io.github.mastekator.opencalorietracker.authsession

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.net.HttpURLConnection
import java.net.URL
import java.net.UnknownHostException
import java.security.cert.CertificateException
import javax.net.ssl.SSLException
import kotlin.concurrent.thread

@CapacitorPlugin(name = "AuthSession")
class AuthSessionPlugin : Plugin() {
    // The sign-in waiting for the browser to come back; main thread only.
    private var pending: PluginCall? = null

    @PluginMethod
    fun start(call: PluginCall) {
        val url = call.getString("url") ?: return call.reject("A valid url is required")
        // On the UI thread, like the intent and resume callbacks: `pending` is only touched there.
        activity.runOnUiThread {
            pending?.resolve(JSObject().put("cancelled", true))
            pending = call
            CustomTabsIntent.Builder().build().launchUrl(activity, Uri.parse(url))
        }
    }

    // MainActivity is singleTask, so the opencalorietracker://auth callback arrives here.
    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        val data = intent.data ?: return
        if (data.scheme != SCHEME || data.host != "auth") return
        val call = pending ?: return
        pending = null
        val code = data.getQueryParameter("code")
        if (code == null) call.reject("The callback has no code")
        else call.resolve(JSObject().put("code", code))
    }

    // Custom Tabs report no cancel: back in the app without the callback means the user closed the tab.
    override fun handleOnResume() {
        super.handleOnResume()
        pending?.resolve(JSObject().put("cancelled", true))
        pending = null
    }

    // Session token in EncryptedSharedPreferences, keyed by the Android Keystore.

    private val prefs: SharedPreferences by lazy {
        val key = MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build()
        EncryptedSharedPreferences.create(
            context,
            "oct_auth",
            key,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    }

    @PluginMethod
    fun getToken(call: PluginCall) {
        call.resolve(JSObject().put("token", prefs.getString(TOKEN, null)))
    }

    @PluginMethod
    fun setToken(call: PluginCall) {
        val token = call.getString("token") ?: return call.reject("token is required")
        prefs.edit().putString(TOKEN, token).apply()
        call.resolve()
    }

    @PluginMethod
    fun clearToken(call: PluginCall) {
        prefs.edit().remove(TOKEN).apply()
        call.resolve()
    }

    @PluginMethod
    fun probe(call: PluginCall) {
        val url = call.getString("url") ?: return call.reject("A valid url is required")
        thread {
            val conn = try {
                URL(url).openConnection() as HttpURLConnection
            } catch (e: Exception) {
                return@thread call.reject("A valid url is required")
            }
            try {
                conn.connectTimeout = TIMEOUT_MS
                conn.readTimeout = TIMEOUT_MS
                val status = conn.responseCode
                val stream = if (status >= 400) conn.errorStream else conn.inputStream
                val body = ByteArray(BODY_LIMIT)
                var size = 0
                stream?.use {
                    while (size < BODY_LIMIT) {
                        val read = it.read(body, size, BODY_LIMIT - size)
                        if (read < 0) break
                        size += read
                    }
                }
                call.resolve(JSObject().put("status", status).put("body", String(body, 0, size, Charsets.UTF_8)))
            } catch (e: Exception) {
                call.resolve(JSObject().put("error", kind(e)))
            } finally {
                conn.disconnect()
            }
        }
    }

    private fun kind(e: Exception): String {
        if (!online()) return "offline"
        // A dead DNS name with a live network is the server's problem, not the phone's.
        if (e is UnknownHostException) return "down"
        var cause: Throwable? = e
        while (cause != null) {
            if (cause is SSLException || cause is CertificateException) return "cert"
            cause = cause.cause
        }
        return "down"
    }

    private fun online(): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private companion object {
        const val SCHEME = "opencalorietracker"
        const val TOKEN = "session"
        const val TIMEOUT_MS = 10_000
        const val BODY_LIMIT = 64 * 1024
    }
}
