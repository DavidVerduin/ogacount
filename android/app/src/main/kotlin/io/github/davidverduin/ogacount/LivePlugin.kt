package io.github.davidverduin.ogacount

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

private const val SILENCE = 60_000 // el servidor dice algo cada 25 s como mucho

/**
 * Avisos en vivo del servidor. En el navegador los da `EventSource`, que aquí no puede salir de la página. Solo hay una conexión abierta a la vez.
 * Cada una lleva el número que le pone la interfaz: lo que llegue tarde de la anterior se reconoce y no se mezcla.
 */
@CapacitorPlugin(name = "Live")
class LivePlugin : Plugin() {
    @Volatile private var now: HttpURLConnection? = null

    @PluginMethod
    fun open(call: PluginCall) {
        val id = call.getInt("id"); val url = call.getString("url"); val key = call.getString("key"); drop()
        val web = (URL(url).openConnection() as HttpURLConnection).apply {
            setRequestProperty("Accept", "text/event-stream"); setRequestProperty("Authorization", "Bearer $key")
            instanceFollowRedirects = false; useCaches = false; connectTimeout = 10_000; readTimeout = SILENCE
        }
        now = web; call.resolve()
        thread(name = "avisos") {
            try { if (web.responseCode == 200) web.inputStream.bufferedReader().forEachLine { if (it.startsWith("data:")) tell(id, it.substring(5).trim()) } } catch (_: Exception) { /* cortada: se avisa abajo */ }
            web.disconnect(); tell(id, null)
        }
    }

    @PluginMethod
    fun close(call: PluginCall) { drop(); call.resolve() }

    override fun handleOnDestroy() = drop()

    /** Fuera del hilo de la interfaz: cerrar una conexión también es hablar por la red. */
    private fun drop() { val old = now ?: return; now = null; thread { old.disconnect() } }

    /** Sin `data`, la conexión se ha cortado. */
    private fun tell(id: Int?, data: String?) = notifyListeners("event", JSObject().put("id", id).apply { if (data != null) put("data", data) })
}
