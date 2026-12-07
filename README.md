# SERTEC · Proapsis

App instalable (PWA) para actas de servicio técnico. Funciona sin señal: guarda las actas en el teléfono, genera el PDF firmado (Rev 01) y las envía a la planilla "Servicio Técnico (respuestas)" cuando vuelve la conexión.

- `index.html`, `app.js`: la app
- `sync.js`: almacenamiento local y envío
- `sw.js`: funcionamiento sin conexión y envío en segundo plano
- `config.js`: dirección del motor (Apps Script "SERTEC Backend", implementación "SERTEC app") y versión

El acceso se controla con el código personal de cada técnico (pestaña SERTEC_Config de la planilla).
