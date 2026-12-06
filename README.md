# Plomerías GI · Agenda de servicios

Aplicación web sencilla para que clientes soliciten trabajos y el equipo administre usuarios, tipos de trabajo, fechas y estados. Está hecha con HTML, CSS y JavaScript sin proceso de compilación. La autenticación y la base de datos usan Supabase.

## Archivos

- `index.html`, `styles.css`, `app.js`: la aplicación y su interfaz adaptable a móvil.
- `supabase/schema.sql`: tablas, datos iniciales, permisos y protección de solicitudes.
- `GUIA-PARA-VIDEO.md`: recorrido en español para explicar el código en una grabación.

## Preparar la base de datos

1. Crea un proyecto en Supabase.
2. Abre **SQL Editor**, crea una consulta, pega el contenido de `supabase/schema.sql` y ejecútala.
3. En **Project Settings > API**, copia **Project URL** y la clave pública **anon/publishable**.
4. Abre `app.js` en VS Code y reemplaza `PEGA_AQUI_TU_PROJECT_URL` y `PEGA_AQUI_TU_ANON_KEY`.
5. En **Authentication > URL Configuration**, registra la URL local que uses para desarrollo. Para correo de confirmación, configura también una URL de redirección local.
6. Abre la carpeta en VS Code y sirve `index.html` con la extensión **Live Server**. El CDN de Supabase y Google Fonts requieren conexión a internet.
7. Registra tu usuario desde la pantalla. Confirma el correo si Supabase lo solicita.
8. En **SQL Editor**, cambia tu cuenta a administrador (sustituye el correo):

   ```sql
   update public.profiles set role = 'admin' where email = 'tu-correo@ejemplo.com';
   ```

   Cierra sesión y vuelve a entrar para cargar el panel de administrador.

## Flujo de uso

- El cliente crea una cuenta y manda una solicitud con el tipo de trabajo, fecha preferida, domicilio y descripción. Solo ve sus solicitudes y puede cambiar la fecha propuesta o cancelar mientras siga pendiente.
- El administrador ve la agenda, todas las solicitudes y los perfiles registrados. En **Solicitudes** asigna una fecha confirmada y cambia el estado: pendiente, confirmada, en proceso, completada o cancelada.
- Los tipos de trabajo iniciales son ejemplos; el administrador puede agregar otros. Para quitar un servicio que ya está asociado a solicitudes, primero conserva el registro histórico o marca el servicio como inactivo desde la base de datos.

## Publicar para abrir desde otros dispositivos

La carpeta `site/` contiene solamente la página, los estilos y el JavaScript que se publican; los archivos SQL se quedan fuera.

1. Inicia sesión en Netlify y abre [Netlify Drop](https://app.netlify.com/drop).
2. Arrastra la carpeta `site/` a la zona de publicación. Netlify te dará una dirección pública `https://...netlify.app`.
3. En Supabase abre **Authentication > URL Configuration**. Pon esa dirección como **Site URL** y agrégala también a **Redirect URLs**.
4. Abre la dirección de Netlify desde otro dispositivo y prueba iniciar sesión.

Para publicar cambios más adelante, copia los archivos actualizados `index.html`, `styles.css` y `app.js` a `site/` y vuelve a subir esa carpeta desde la sección de Deploys en Netlify.

## Seguridad y alcance

La clave pública de Supabase se usa en el navegador; las políticas RLS de `schema.sql` limitan el acceso a los datos. Nunca pegues una clave `service_role` en `app.js`. Para un sitio público real, configura el dominio y las redirecciones de autenticación en Supabase y usa HTTPS. La agenda muestra la fecha confirmada cuando existe; si no, muestra la fecha preferida. La disponibilidad todavía se confirma manualmente por el administrador, así se evita prometer una hora que aún no se validó.
