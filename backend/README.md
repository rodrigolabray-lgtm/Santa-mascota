# Santa Mascota y CJ API V2.0

Ejecutar en un servidor privado con Node.js 22 o superior, desde la raíz del repositorio. GitHub Pages solo sirve archivos estáticos. No incluir secretos ni informes en el directorio publicado, ni siquiera en archivos ignorados por Git.

1. Ejecutar `node backend/cj.test.mjs` para las pruebas sin red.
2. Vincular la clave de API de CJ como secreto de ejecución `CJ_API_KEY`. No pasarla por argumentos ni registrarla.
3. Ejecutar `node backend/check.mjs` en una terminal privada. Se solicita un token por ejecución y se conserva solo en memoria. Evitar ejecuciones repetidas por los límites de autenticación de CJ.

La salida JSON consulta candidatos por PID, SKU y color. Los SKU asociados a Santa Hunt y Santa Motion se conservan solo como ejemplos para reproducir las pruebas. Se descartaron como coincidencias comerciales. Santa Fetch queda sin asignar. Para consultar los modelos definitivos, actualizar `references` en `backend/cj.mjs` con el PID, SKU y color confirmados por CJ y ajustar los datos simulados. El inventario total de China puede incluir existencias de fábrica. Un valor nulo indica falta de datos para China. Solo con stock positivo se cotiza una unidad a Chile sin código postal. Los importes en USD no determinan el precio final en CLP ni incluyen una estimación propia de impuestos.

El código de salida 0 indica una cotización con precio positivo para todas las referencias. 2 indica cobertura incompleta y 1 indica error de configuración, red o API. No hay operaciones de compra ni cambios automáticos en los productos conceptuales de la tienda.

En Cloud con Node.js 24.5 o posterior y proxy HTTPS configurado, usar `node --use-env-proxy --use-system-ca backend/check.mjs`.

## Verificación realizada

- Las siete pruebas locales con respuestas simuladas comprobaron la selección de variantes y el flete CN–CL, el inventario cero y el ausente, el precio inválido, la falta de clave, la protección de los mensajes de error y el rechazo de sustituciones.
- En la prueba con la API V2.0 se obtuvo un token en memoria y se consultaron precios, inventario y tarifas para dos variantes de prueba. CJ devolvió opciones de 15 a 45 y de 9 a 13 días. Son estimaciones de aquella consulta. La ejecución con estos ejemplos devuelve 2 porque Santa Fetch sigue en estado `pending_match`.
- El backend es una herramienta de terminal privada. No se despliega al subir la rama. No almacena tokens, no publica el informe ni llama a endpoints de pedidos o pagos. Mantener la salida fuera del repositorio y del sitio web.
