# PWA de Despega Tu Carrera

La instalación se inicia en `/instalar`, desde el pie del sitio o Configuración.
El ícono usa el logo DTC, abre `/despega/recorrido` y respeta el acceso por cuenta
e invitación del sitio. No hay APK, tienda, inicio de sesión nativo ni un segundo backend.

## Prueba de entrega en un teléfono

1. En el dominio HTTPS de la versión que se quiere probar, abrir `/instalar`.
   Con Chrome, usar el botón si se ofrece o instalar desde el menú. Con Safari
   en iPhone, usar Compartir → Agregar a inicio. No instalar desde el navegador
   integrado de mensajería si no ofrece la opción.
2. Cerrar la pestaña y abrir el ícono DTC. Sin sesión, iniciar sesión con Google
   y confirmar el regreso a Mi Recorrido. Usar una cuenta autorizada y verificar
   que muestra sus propios entregables, también después de cerrar y reabrir.
3. Con el sitio ya abierto en línea al menos una vez, desactivar la red y recargar
   una página del recorrido. Debe aparecer el aviso de conexión, nunca un informe
   previamente consultado. Reconectar y usar «Reintentar en Mi Recorrido».
4. Cerrar sesión desde DTC y volver a abrir desde el ícono. No debe mostrarse
   contenido privado sin una nueva sesión válida.

El service worker solo ofrece un aviso al fallar la red para navegaciones GET
del recorrido o de entrada. No usa Cache Storage, no guarda documentos, no
intercepta OAuth ni encola escrituras. No modifica los borradores ni la política
de sesión que ya tiene cada módulo del sitio. El comportamiento de instalación
y la disponibilidad de cookies dependen del navegador.

Validación de contrato: `npm run test:pwa`. Probar la instalación de navegador
contra `npm run build` + `npm run start`; no se registra el worker en desarrollo.
