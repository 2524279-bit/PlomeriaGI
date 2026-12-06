// 1. CONEXIÓN CON SUPABASE
// La clave publishable puede estar en el navegador. Las reglas RLS de la base
// de datos son las que protegen las filas de cada usuario.
const SUPABASE_URL = 'https://diahfosuonibsqligvmm.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_IsYKJW324oQDUssXqKl-Fw_AloE_Qmt';

const supabaseDisponible =
  window.supabase &&
  SUPABASE_URL.startsWith('https://') &&
  !SUPABASE_URL.includes('PEGA_AQUI');

const db = supabaseDisponible
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

// Atajo para buscar elementos del HTML por su selector.
const $ = (selector) => document.querySelector(selector);

// Datos que la interfaz necesita recordar mientras se usa la página.
const state = {
  user: null,
  profile: null,
  jobs: [],
  requests: [],
  profiles: [],
  view: 'agenda',
};

const statusLabels = {
  pending: 'Pendiente',
  confirmed: 'Confirmada',
  in_progress: 'En proceso',
  completed: 'Completada',
  cancelled: 'Cancelada',
};

// 2. FUNCIONES PEQUEÑAS DE APOYO
// Escapa texto para evitar insertar contenido HTML enviado por un usuario.
function escapeHtml(value = '') {
  const characters = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  return String(value).replace(/[&<>"']/g, (character) => characters[character]);
}

// Convierte una fecha YYYY-MM-DD en una fecha legible en español.
function formatDate(value) {
  if (!value) return 'Sin fecha';

  return new Date(`${value}T12:00:00`).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function showToast(text) {
  const element = $('#toast');
  element.textContent = text;
  element.classList.remove('hidden');

  setTimeout(() => element.classList.add('hidden'), 3000);
}

function showAuthMessage(text) {
  const element = $('#auth-message');
  element.textContent = text;
  element.classList.remove('hidden');
}

function createStatusBadge(status) {
  const label = statusLabels[status] || status;
  return `<span class="badge ${escapeHtml(status)}">${escapeHtml(label)}</span>`;
}

// 3. INICIO DE SESIÓN Y REGISTRO
// Cambia entre las pestañas “Iniciar sesión” y “Crear cuenta”.
document.querySelectorAll('[data-auth]').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-auth]').forEach((tab) => {
      tab.classList.toggle('active', tab === button);
    });

    $('#login-form').classList.toggle('hidden', button.dataset.auth !== 'login');
    $('#register-form').classList.toggle('hidden', button.dataset.auth !== 'register');
    $('#auth-message').classList.add('hidden');
  });
});

// Envía correo y contraseña a Supabase Auth para iniciar sesión.
$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();

  if (!db) {
    return showAuthMessage('Configura Supabase siguiendo README.md.');
  }

  const formData = Object.fromEntries(new FormData(event.currentTarget));
  const result = await db.auth.signInWithPassword({
    email: formData.email,
    password: formData.password,
  });

  if (result.error) {
    showAuthMessage(result.error.message);
    return;
  }

  await boot();
});

// Registra la cuenta. El trigger de la base de datos crea su perfil como cliente.
$('#register-form').addEventListener('submit', async (event) => {
  event.preventDefault();

  if (!db) {
    return showAuthMessage('Configura Supabase siguiendo README.md.');
  }

  const formData = Object.fromEntries(new FormData(event.currentTarget));
  const result = await db.auth.signUp({
    email: formData.email,
    password: formData.password,
    options: {
      data: {
        full_name: formData.name,
        phone: formData.phone,
      },
    },
  });

  if (result.error) {
    showAuthMessage(result.error.message);
    return;
  }

  // Si Supabase no exige confirmar el correo, la respuesta incluye una sesión.
  if (result.data.session) {
    await boot();
    return;
  }

  showAuthMessage('Cuenta creada. Confirma tu correo y después inicia sesión.');
});

// 4. SOLICITUDES DEL CLIENTE
// Guarda una solicitud nueva asociándola al usuario que inició sesión.
$('#request-form').addEventListener('submit', async (event) => {
  event.preventDefault();

  const formData = Object.fromEntries(new FormData(event.currentTarget));
  const result = await db.from('service_requests').insert({
    ...formData,
    client_id: state.user.id,
  });

  if (result.error) {
    showToast(result.error.message);
    return;
  }

  event.currentTarget.reset();
  showToast('Solicitud enviada para confirmar.');
  await refreshData();
});

// Cierra sesión y vuelve a mostrar la pantalla de acceso.
$('#session-area').addEventListener('click', async (event) => {
  if (event.target.id !== 'logout') return;

  await db.auth.signOut();
  state.user = null;
  $('#auth-view').classList.remove('hidden');
  $('#app-view').classList.add('hidden');
  $('#session-area').innerHTML = '';
});

// 5. PESTAÑAS Y ACCIONES DEL ADMINISTRADOR
document.querySelectorAll('.admin-tab').forEach((button) => {
  button.addEventListener('click', () => {
    state.view = button.dataset.view;

    document.querySelectorAll('.admin-tab').forEach((tab) => {
      tab.classList.toggle('active', tab === button);
    });

    renderAdmin();
  });
});

$('#admin-actions').addEventListener('click', async (event) => {
  if (event.target.id !== 'refresh-button') return;

  await refreshData();
  showToast('Agenda actualizada');
});

// Agrega, edita o elimina tipos de trabajo y elimina solicitudes.
$('#admin-content').addEventListener('click', async (event) => {
  if (event.target.id === 'add-job') {
    const name = prompt('Nombre del tipo de trabajo:');
    if (!name) return;

    const result = await db.from('job_types').insert({ name: name.trim() });
    if (result.error) showToast(result.error.message);
    else await refreshData();
  }

  if (event.target.dataset.editJob) {
    const job = state.jobs.find((item) => item.id === event.target.dataset.editJob);
    const name = prompt('Editar tipo de trabajo:', job.name);
    if (!name?.trim()) return;

    const result = await db
      .from('job_types')
      .update({ name: name.trim() })
      .eq('id', job.id);

    if (result.error) showToast(result.error.message);
    else {
      await refreshData();
      showToast('Servicio actualizado');
    }
  }

  if (event.target.dataset.deleteJob) {
    const confirmed = confirm(
      '¿Eliminar este tipo de trabajo? Solo se puede eliminar si no tiene solicitudes asociadas.',
    );
    if (!confirmed) return;

    const result = await db
      .from('job_types')
      .delete()
      .eq('id', event.target.dataset.deleteJob);

    if (result.error) showToast(result.error.message);
    else await refreshData();
  }

  if (event.target.dataset.deleteRequest) {
    const confirmed = confirm('¿Eliminar definitivamente esta solicitud?');
    if (!confirmed) return;

    const result = await db
      .from('service_requests')
      .delete()
      .eq('id', event.target.dataset.deleteRequest);

    if (result.error) showToast(result.error.message);
    else {
      await refreshData();
      showToast('Solicitud eliminada');
    }
  }
});

// Guarda cambios de estado, fecha confirmada o rol de usuario.
$('#admin-content').addEventListener('change', async (event) => {
  if (event.target.dataset.status) {
    const result = await db
      .from('service_requests')
      .update({ status: event.target.value })
      .eq('id', event.target.dataset.status);

    if (result.error) showToast(result.error.message);
    else {
      await refreshData();
      showToast('Estado actualizado');
    }
  }

  if (event.target.dataset.date) {
    const result = await db
      .from('service_requests')
      .update({ scheduled_date: event.target.value || null })
      .eq('id', event.target.dataset.date);

    if (result.error) showToast(result.error.message);
    else {
      await refreshData();
      showToast('Fecha confirmada guardada');
    }
  }

  if (event.target.dataset.role) {
    const result = await db
      .from('profiles')
      .update({ role: event.target.value })
      .eq('id', event.target.dataset.role);

    if (result.error) showToast(result.error.message);
    else {
      await refreshData();
      showToast('Rol actualizado');
    }
  }
});

// 6. CARGA DE LA SESIÓN Y DEL PERFIL
// Decide qué panel mostrar según la sesión y el rol guardado en profiles.
async function boot() {
  if (!db) {
    $('#auth-view').classList.remove('hidden');
    showAuthMessage('Configura Supabase siguiendo README.md para activar el acceso.');
    return;
  }

  const sessionResult = await db.auth.getSession();
  const session = sessionResult.data.session;

  if (!session) {
    $('#auth-view').classList.remove('hidden');
    $('#app-view').classList.add('hidden');
    return;
  }

  state.user = session.user;

  const profileResult = await db
    .from('profiles')
    .select('*')
    .eq('id', state.user.id)
    .single();

  if (profileResult.error) {
    showAuthMessage(profileResult.error.message);
    return;
  }

  state.profile = profileResult.data;
  $('#auth-view').classList.add('hidden');
  $('#app-view').classList.remove('hidden');

  const isAdmin = state.profile.role === 'admin';
  $('#role-label').textContent = isAdmin ? 'PANEL DE ADMINISTRACIÓN' : 'ÁREA DE CLIENTE';
  $('#greeting').textContent = `Hola, ${(state.profile.full_name || 'bienvenido').split(' ')[0]}`;
  $('#page-description').textContent = isAdmin
    ? 'Revisa solicitudes y organiza los servicios.'
    : 'Solicita un servicio y revisa su estado.';

  $('#session-area').innerHTML =
    `<span>${escapeHtml(state.profile.full_name || state.user.email)}</span>` +
    '<button id="logout" class="small-btn">Cerrar sesión</button>';

  $('#client-panel').classList.toggle('hidden', isAdmin);
  $('#admin-panel').classList.toggle('hidden', !isAdmin);
  $('#admin-actions').innerHTML = isAdmin
    ? '<button id="refresh-button" class="button">Actualizar agenda ↻</button>'
    : '';

  await refreshData();
}

// 7. LECTURA DE DATOS
// Descarga los datos que el usuario tiene permiso de consultar.
async function refreshData() {
  if (!state.user) return;

  const results = await Promise.all([
    db.from('job_types').select('*').eq('active', true).order('name'),
    db
      .from('service_requests')
      .select('*,job_types(name),profiles!service_requests_client_id_fkey(full_name,email,phone)')
      .order('preferred_date'),
    state.profile.role === 'admin'
      ? db.from('profiles').select('*').order('full_name')
      : Promise.resolve({ data: [], error: null }),
  ]);

  const failedResult = results.find((result) => result.error);
  if (failedResult) {
    showToast(failedResult.error.message);
    return;
  }

  state.jobs = results[0].data;
  state.requests = results[1].data;
  state.profiles = results[2].data;
  renderApp();
}

// 8. VISTA DEL CLIENTE Y RESUMEN
function createStat(label, value) {
  return `<div class="stat"><span>${label}</span><b>${value}</b></div>`;
}

function renderApp() {
  const isClient = state.profile.role === 'client';
  const requests = isClient
    ? state.requests.filter((request) => request.client_id === state.user.id)
    : state.requests;

  if (isClient) {
    $('#stats').innerHTML =
      createStat(
        'Solicitudes activas',
        requests.filter((item) => !['completed', 'cancelled'].includes(item.status)).length,
      ) +
      createStat('Pendientes', requests.filter((item) => item.status === 'pending').length) +
      createStat('Completadas', requests.filter((item) => item.status === 'completed').length);

    renderClient(requests);
    return;
  }

  $('#stats').innerHTML =
    createStat('Solicitudes', requests.length) +
    createStat('Por confirmar', requests.filter((item) => item.status === 'pending').length) +
    createStat('Tipos de trabajo', state.jobs.length);

  renderAdmin();
}

// Dibuja el formulario y las solicitudes propias del cliente.
function renderClient(requests) {
  $('#job-select').innerHTML =
    '<option value="">Selecciona un servicio</option>' +
    state.jobs
      .map((job) => `<option value="${job.id}">${escapeHtml(job.name)}</option>`)
      .join('');

  $('#client-requests').innerHTML = requests.length
    ? requests
        .map(
          (request) =>
            '<article class="request-card">' +
            '<div class="request-top">' +
            `<h3>${escapeHtml(request.job_types?.name)}</h3>` +
            createStatusBadge(request.status) +
            '</div>' +
            `<p>${escapeHtml(request.description)}</p>` +
            '<div class="request-meta">' +
            `<span>▦ ${formatDate(request.preferred_date)}</span>` +
            `<span>⌖ ${escapeHtml(request.address)}</span>` +
            '</div>' +
            (request.status === 'pending'
              ? '<div class="request-actions">' +
                `<button class="small-btn" data-edit="${request.id}">Cambiar fecha</button>` +
                `<button class="small-btn" data-cancel="${request.id}">Cancelar</button>` +
                '</div>'
              : '') +
            '</article>',
        )
        .join('')
    : '<div class="empty">Aún no tienes solicitudes.</div>';

  // Un cliente puede cambiar la fecha propuesta o cancelar mientras está pendiente.
  $('#client-requests').onclick = async (event) => {
    const cancelId = event.target.dataset.cancel;

    if (cancelId && confirm('¿Cancelar la solicitud?')) {
      const result = await db
        .from('service_requests')
        .update({ status: 'cancelled' })
        .eq('id', cancelId);

      if (result.error) showToast(result.error.message);
      await refreshData();
    }

    const editId = event.target.dataset.edit;
    if (editId) {
      const request = requests.find((item) => item.id === editId);
      const newDate = prompt('Nueva fecha (AAAA-MM-DD):', request.preferred_date);
      if (!newDate) return;

      const result = await db
        .from('service_requests')
        .update({ preferred_date: newDate })
        .eq('id', editId);

      if (result.error) showToast(result.error.message);
      await refreshData();
    }
  };
}

// 9. PANTALLAS DEL ADMINISTRADOR
function renderAdmin() {
  const host = $('#admin-content');
  const requests = state.requests;

  if (state.view === 'agenda') {
    renderAgenda(host, requests);
    return;
  }

  if (state.view === 'requests') {
    renderRequestsTable(host, requests);
    return;
  }

  if (state.view === 'services') {
    renderJobsTable(host);
    return;
  }

  renderUsersTable(host);
}

function renderAgenda(host, requests) {
  const upcoming = requests.filter(
    (request) => !['cancelled', 'completed'].includes(request.status),
  );

  host.innerHTML =
    '<div class="toolbar">' +
    '<h2>Próximos servicios</h2>' +
    `<span class="muted">${upcoming.length} en agenda</span>` +
    '</div>' +
    (upcoming.length
      ? '<div class="calendar-list">' +
        upcoming
          .map(
            (request) =>
              '<article class="admin-request">' +
              `<div class="admin-date">${formatDate(request.scheduled_date || request.preferred_date)}</div>` +
              '<div>' +
              `<h3>${escapeHtml(request.job_types?.name)} · ${escapeHtml(request.profiles?.full_name)}</h3>` +
              `<p>${escapeHtml(request.profiles?.phone || request.profiles?.email)} · ${escapeHtml(request.address)}</p>` +
              `<p>${escapeHtml(request.description)}</p>` +
              '</div>' +
              createStatusBadge(request.status) +
              '</article>',
          )
          .join('') +
        '</div>'
      : '<div class="empty">Las solicitudes nuevas aparecerán aquí.</div>');
}

function renderRequestsTable(host, requests) {
  const rows = requests
    .map(
      (request) =>
        '<tr>' +
        `<td>${escapeHtml(request.profiles?.full_name || request.profiles?.email)}</td>` +
        `<td>${escapeHtml(request.job_types?.name)}</td>` +
        `<td>${formatDate(request.preferred_date)}</td>` +
        '<td>' +
        `<input type="date" class="inline-select" value="${request.scheduled_date || ''}" data-date="${request.id}">` +
        '</td>' +
        `<td>${escapeHtml(request.address)}</td>` +
        '<td>' +
        `<select class="inline-select" data-status="${request.id}">` +
        Object.keys(statusLabels)
          .map(
            (status) =>
              `<option value="${status}" ${request.status === status ? 'selected' : ''}>${statusLabels[status]}</option>`,
          )
          .join('') +
        '</select>' +
        '</td>' +
        `<td><button class="small-btn" data-delete-request="${request.id}">Borrar</button></td>` +
        '</tr>',
    )
    .join('');

  host.innerHTML =
    '<div class="toolbar"><h2>Todas las solicitudes</h2></div>' +
    '<div class="table-wrap"><table>' +
    '<thead><tr><th>Cliente</th><th>Trabajo</th><th>Fecha propuesta</th><th>Fecha confirmada</th><th>Dirección</th><th>Estado</th><th></th></tr></thead>' +
    `<tbody>${rows}</tbody>` +
    '</table></div>';
}

function renderJobsTable(host) {
  const rows = state.jobs
    .map(
      (job) =>
        '<tr>' +
        `<td>${escapeHtml(job.name)}</td>` +
        '<td>Activo</td>' +
        '<td>' +
        `<button class="small-btn" data-edit-job="${job.id}">Editar</button> ` +
        `<button class="small-btn" data-delete-job="${job.id}">Eliminar</button>` +
        '</td>' +
        '</tr>',
    )
    .join('');

  host.innerHTML =
    '<div class="toolbar">' +
    '<h2>Tipos de trabajo</h2>' +
    '<button id="add-job" class="button primary">+ Agregar tipo</button>' +
    '</div>' +
    '<div class="table-wrap"><table>' +
    '<thead><tr><th>Servicio</th><th>Estado</th><th>Acciones</th></tr></thead>' +
    `<tbody>${rows}</tbody>` +
    '</table></div>';
}

function renderUsersTable(host) {
  const rows = state.profiles
    .map(
      (profile) =>
        '<tr>' +
        `<td>${escapeHtml(profile.full_name)}</td>` +
        `<td>${escapeHtml(profile.email)}</td>` +
        `<td>${escapeHtml(profile.phone)}</td>` +
        '<td>' +
        `<select class="inline-select" data-role="${profile.id}" ${profile.id === state.user.id ? 'disabled' : ''}>` +
        `<option value="client" ${profile.role === 'client' ? 'selected' : ''}>Cliente</option>` +
        `<option value="admin" ${profile.role === 'admin' ? 'selected' : ''}>Administrador</option>` +
        '</select>' +
        '</td>' +
        '</tr>',
    )
    .join('');

  host.innerHTML =
    '<div class="toolbar">' +
    '<h2>Usuarios registrados</h2>' +
    `<span class="muted">${state.profiles.length} cuentas</span>` +
    '</div>' +
    '<div class="table-wrap"><table>' +
    '<thead><tr><th>Nombre</th><th>Correo</th><th>Teléfono</th><th>Rol</th></tr></thead>' +
    `<tbody>${rows}</tbody>` +
    '</table></div>' +
    '<p class="muted">No puedes cambiar tu propio rol desde esta pantalla.</p>';
}

// Ejecuta el arranque al terminar de cargar este archivo.
boot();
