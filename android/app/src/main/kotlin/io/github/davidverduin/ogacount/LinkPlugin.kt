package io.github.davidverduin.ogacount

import android.content.Intent
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

private const val MAX = 2000 // un enlace, quizá con una frase delante

/** Enlaces. Los que llegan de otra aplicación, y los textos que se comparten con otra. Qué hacer con cada uno lo decide la interfaz. */
@CapacitorPlugin(name = "Link")
class LinkPlugin : Plugin() {
    override fun load() { if ((activity as MainActivity).fresh) take(activity.intent) }

    override fun handleOnNewIntent(intent: Intent) = take(intent)

    /** Se entrega una sola vez: Android vuelve a dar el mismo enlace al abrir desde las recientes. La interfaz puede no haber cargado aún, así que espera a que lo pida. */
    private fun take(intent: Intent) {
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        val text = when (intent.action) { Intent.ACTION_VIEW -> intent.dataString; Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT); else -> null } ?: return
        intent.setAction(Intent.ACTION_MAIN).setData(null).removeExtra(Intent.EXTRA_TEXT)
        notifyListeners("open", JSObject().put("text", text.take(MAX)), true)
    }

    /** Abre el menú de compartir de Android con ese texto. */
    @PluginMethod
    fun share(call: PluginCall) {
        activity.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, call.getString("text")), null))
        call.resolve()
    }
}
