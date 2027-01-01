import { Capacitor, type PluginListenerHandle, registerPlugin } from '@capacitor/core';

/** Verdadero dentro de la aplicación de Android. En el navegador, nada de lo de aquí se usa. */
export const native = Capacitor.isNativePlatform();
export const APK = 'https://github.com/DavidVerduin/ogacount/releases/latest/download/ogacount.apk';

/** Lo que hace la parte de Android (`android/app/src/main/kotlin`). */
export const Version = registerPlugin<{ get(): Promise<{ code: number }> }>('Version');
export const Screen = registerPlugin<{ /** Color de los iconos de las barras del sistema. */ bars(o: { dark: boolean }): Promise<void> }>('Screen');
export const Files = registerPlugin<{ /** Pregunta dónde guardarlo. */ save(o: { name: string; type: string; text: string }): Promise<{ saved: boolean }> }>('Files');
export const Link = registerPlugin<{ share(o: { text: string }): Promise<void>; /** Un enlace que se abre o se comparte con esta aplicación. */ addListener(name: 'open', f: (x: { text: string }) => void): Promise<PluginListenerHandle> }>('Link');
/** Avisos en vivo. Sin `data`, esa conexión se ha cortado. */
export const Events = registerPlugin<{ open(o: { id: number; url: string; key: string }): Promise<void>; close(): Promise<void>; addListener(name: 'event', f: (x: { id: number; data?: string }) => void): Promise<PluginListenerHandle> }>('Live');
