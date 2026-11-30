import { ref } from 'vue'

export const DEFAULT_SAVED_MESSAGE = 'Guardado correctamente'
const VISIBLE_MS = 2500

export const saveConfirmation = ref({ visible: false, message: DEFAULT_SAVED_MESSAGE })

let hideTimer

/**
 * Muestra la confirmación de guardado durante 2,5 segundos. Si ya hay una
 * visible, reemplaza el mensaje y reinicia el tiempo. El mensaje se conserva
 * al ocultarse para que no desaparezca durante la animación de salida.
 * @version 1.0
 * @author Thiago
 */
export function showSaved(message = DEFAULT_SAVED_MESSAGE) {
  window.clearTimeout(hideTimer)
  saveConfirmation.value = { visible: true, message }
  hideTimer = window.setTimeout(() => {
    saveConfirmation.value.visible = false
  }, VISIBLE_MS)
}