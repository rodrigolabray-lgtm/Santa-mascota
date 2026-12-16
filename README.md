# Santa Mascota · Plataforma de pruebas

Tienda y panel propios en Node.js y PostgreSQL. Funciona en un solo proceso, sin Shopify, servicios de pago, API de pedidos de proveedores ni procesamiento de cobros. Los pedidos reservan exclusivamente inventario de simulación. Usar una base dedicada y correos ficticios.

## Arranque local

Se requiere Node.js 22 o posterior, npm y PostgreSQL con una base vacía o el esquema original de `operations-core`. Hacer copia de seguridad antes de migrar una base existente. Ejecutar desde la raíz.

1. Instalar con `npm ci --ignore-scripts`.
2. Configurar las variables de la tabla mediante un gestor de secretos o el entorno del proceso. No escribir valores en Git, comandos compartidos ni HTML.
3. Ejecutar `npm run migrate`. Las migraciones se serializan mediante un bloqueo de PostgreSQL y registran la versión en `sm_versions`. Se pueden repetir. El usuario de migración debe poder crear y modificar las tablas del esquema.
4. Ejecutar `npm start`. Para operación normal usar un rol sin privilegios de administración, con acceso al esquema, lectura y escritura de las tablas de aplicación y uso de sus secuencias.
5. Abrir [la tienda](http://127.0.0.1:3000/) o [el panel](http://127.0.0.1:3000/admin). Introducir la clave de administración únicamente en el panel privado. `GET /healthz` verifica la conexión con PostgreSQL.

| Variable | Uso |
| --- | --- |
| DATABASE_URL | URI de la base PostgreSQL dedicada. Exigir TLS verificado al conectar con otro equipo. |
| ADMIN_TOKEN | Clave aleatoria de 32 a 256 caracteres, idealmente generada con un gestor de contraseñas. Obligatoria. |
| PORT | Puerto local. Por defecto 3000. |
| PUBLIC_ORIGIN | Opcional para un proxy privado HTTPS en el mismo equipo. Origen exacto sin ruta ni barra final. Conservar el encabezado Host. Activa cookies Secure. |
| CJ_API_KEY | Opcional. Secreto de CJ V2.0 para cotizaciones manuales. |
| OLLAMA_MODEL | Opcional. Nombre de un modelo ya instalado localmente en Ollama. Dejar sin definir para usar el clasificador local y las recomendaciones por reglas. |
| TEST_DATABASE_URL | Base de pruebas con permiso de crear esquemas. Las pruebas crean y eliminan su propio esquema aleatorio. |
| CHROMIUM_PATH | Ruta al ejecutable local de Chromium para las pruebas móviles. |

El proceso escucha en 127.0.0.1. Para probar en un celular usar un túnel privado o un proxy HTTPS privado. La autenticación admite una sola clave de operador. Sesiones de una hora en memoria, cookies HttpOnly y SameSite Strict, control de origen y Host, CSP, límites de tamaño y frecuencia. Reiniciar invalida las sesiones. Los límites de frecuencia se aplican al par de red inmediato, compartido detrás de un proxy. Mantener este entorno de pruebas fuera de Internet público. La ruta de borradores permite a visitantes de la tienda reservar inventario de prueba sin iniciar sesión.

## Operación

- **Productos.** Hunt, Fetch y Motion se crean como borradores sin referencia de proveedor. Las fotos originales de la portada siguen siendo ilustrativas. Con el catálogo vacío aparece la demostración original y se deshabilita el registro de pedidos. Crear un producto de prueba, asignar categoría, precio y estado Activo. La URL de imagen es opcional. Se permiten URL HTTPS públicas sin parámetros de cf.cjdropshipping.com, oss-cf.cjdropshipping.com, images.onlinepets.com y www.cheerble.com. Para retirar una ficha, archivarla.
- **Inventario.** Registrar entradas y salidas con motivo. Cada ajuste, reserva y cancelación deja un movimiento. Las ediciones validan la revisión para evitar sobrescribir cambios simultáneos.
- **Carrito y clientes.** El carrito local guarda identificadores y cantidades. La tienda valida precios y stock en el servidor. El pedido de prueba crea o reutiliza el cliente por correo. Se pueden editar nombre y correo en el panel. Usar correos del dominio example.invalid.
- **Pedidos.** Los estados admitidos son borrador, revisado y cancelado. Una transacción conserva los importes históricos y reserva existencias. Los reintentos con la misma clave y contenido devuelven el mismo pedido. Cancelar repone las unidades una vez. Los borradores permanecen reservados hasta su cancelación.
- **Rentabilidad.** Margen bruto unitario en CLP = precio − costo − flete unitario. Porcentaje = 100 × margen / precio. El panel suma el margen histórico por cantidad de los pedidos sin cancelar. Excluye impuestos, devoluciones, comisiones y otros gastos. No representa ingresos cobrados.
- **CJdropshipping.** Registrar PID, SKU de variante y opción exacta de CJ. Cotizar desde Productos. El proceso comprueba la coincidencia, consulta existencias de China y obtiene tarifas para una unidad a Chile sin código postal. Esperar cinco minutos entre consultas. Los valores en USD no modifican automáticamente costos en CLP, disponibilidad local ni precios. El ejemplo histórico de la herramienta de terminal no identifica los modelos definitivos. Ver [notas del cliente CJ](backend/README.md).

## Agentes y registro

Los siete agentes comienzan apagados. En Agentes se administra la habilitación y los permisos de análisis y envío por separado. Al habilitar un agente, revisar ambas casillas antes de guardar. La revocación conserva las tareas históricas. El operador inicia cada análisis y selecciona el destinatario opcional. En la bandeja se puede analizar un mensaje desde el área destinataria. No hay cadenas de ejecución automática ni canales externos.

El enrutador local utiliza Naive Bayes multinomial con vocabulario en español y suavizado de Laplace. Una consulta sin términos reconocidos va a administración. Cada área utiliza una consulta SQL fija y recomendaciones por reglas. Administración revisa borradores, soporte revisa pendientes, ventas revisa disponibilidad, logística detecta stock bajo, marketing filtra oportunidades con margen, finanzas calcula margen potencial y seguridad revisa rechazos de acceso.

Con Ollama, el proceso solicita una respuesta en español a 127.0.0.1:11434 con los indicadores del área, la consulta y el mensaje seleccionado. El modelo no recibe herramientas ni acceso directo a la base. No incluir secretos ni datos personales en las consultas, que quedan registradas. El panel muestra actividad reciente, tareas y mensajes. Antes de tratar información real se requieren políticas de retención, usuarios individuales, aislamiento de datos y revisión de despliegue.

## Pruebas reproducibles

- `npm test` ejecuta la suite. Sin TEST_DATABASE_URL omite la integración con PostgreSQL y sin CHROMIUM_PATH omite el navegador. Definir ambas variables para la ejecución completa.
- `node operations/cj-live.mjs` realiza una consulta real opcional con TEST_DATABASE_URL y CJ_API_KEY. Utiliza una ficha temporal, comprueba el precio, stock, tarifas y ausencia de pedidos. Puede consumir cuota de consulta de CJ. Con proxy del entorno y Node 24.5 o posterior se puede usar `node --use-env-proxy --use-system-ca operations/cj-live.mjs`.
- `npm audit` revisa avisos conocidos de las dependencias.

Verificación realizada con Node 24, PostgreSQL local y Chromium a 375 × 820. Pasaron 19 pruebas sin omisiones, incluidas migración repetida, control de acceso, CSRF, validación de URL, costos históricos, idempotencia, concurrencia, cancelación, permisos y mensajes. La prueba móvil creó un producto, ajustó existencias, recargó el carrito, registró y canceló una simulación y comprobó la reposición. El contrato de Ollama se probó con una respuesta simulada. La prueba independiente con CJ devolvió dos opciones de envío. La auditoría npm no informó vulnerabilidades conocidas.

## Compatibilidad

El punto de entrada integrado es `operations/server.mjs`. Se conservaron el prototipo `operations/admin.mjs`, el servidor previo de solo lectura `backend/server.mjs` y el archivo estático `index.html` para GitHub Pages. El servidor integrado reutiliza la plantilla y los recursos originales y carga el carrito de `operations/ui/shop.js`. GitHub Pages por sí solo no ejecuta Node ni PostgreSQL. Los cambios de plantilla deben verificarse con la prueba móvil.
