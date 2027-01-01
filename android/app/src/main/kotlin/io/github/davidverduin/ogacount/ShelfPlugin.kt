package io.github.davidverduin.ogacount

import android.content.Context
import android.webkit.JavascriptInterface
import com.getcapacitor.Plugin
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject

/**
 * Lo que no se puede perder: lo apuntado sin enviar, la llave de la sesión y lo que está a medio escribir.
 * El almacén de la interfaz tarda unos segundos en llegar al disco: si la aplicación se cierra de golpe antes, se pierde. Aquí, cuando `set` contesta ya está escrito.
 * La interfaz lo llama sin esperar (`core/shelf.ts`), y por eso no es un método de Capacitor como los demás.
 */
@CapacitorPlugin(name = "Shelf")
class ShelfPlugin : Plugin() {
    override fun load() {
        val box = context.getSharedPreferences("ogacount", Context.MODE_PRIVATE)
        bridge.webView.addJavascriptInterface(object {
            @JavascriptInterface
            fun all(): String = JSONObject(box.all).toString()

            /** Con `null` lo quita. `sure`: no contesta hasta que está en el disco, y si no cabe lo deja como estaba. */
            @JavascriptInterface
            fun set(key: String, value: String?, sure: Boolean): Boolean {
                val before = box.getString(key, null)
                val edit = box.edit().putString(key, value)
                if (!sure) edit.apply() else if (!edit.commit()) { box.edit().putString(key, before).apply(); return false }
                return true
            }
        }, "OgaShelf")
    }
}
