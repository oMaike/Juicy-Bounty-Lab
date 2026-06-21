const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const state = {
  user: null,
  samples: [],
  selectedSampleId: null,
  wallet: null
};

const dom = {
  authView: $('#authView'),
  appView: $('#appView'),
  toast: $('#toast'),
  sessionSummary: $('#sessionSummary'),
  logoutBtn: $('#logoutBtn'),
  sidebarAvatar: $('#sidebarAvatar'),
  sidebarName: $('#sidebarName'),
  sidebarMeta: $('#sidebarMeta'),
  sampleScope: $('#sampleScope'),
  sampleList: $('#sampleList'),
  sampleDetail: $('#sampleDetail'),
  sampleForm: $('#sampleForm'),
  profileForm: $('#profileForm'),
  avatarForm: $('#avatarForm'),
  avatarPreview: $('#avatarPreview'),
  directoryList: $('#directoryList'),
  directoryDetail: $('#directoryDetail'),
  previewResult: $('#previewResult'),
  walletBalance: $('#walletBalance'),
  couponList: $('#couponList')
};

async function api(path, options = {}) {
  const init = {
    credentials: 'same-origin',
    headers: {},
    ...options
  };

  if (init.body && !(init.body instanceof FormData)) {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(init.body);
  }

  const response = await fetch(path, init);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Falha HTTP ${response.status}`);
  }
  return payload;
}

function notify(message, isError = false) {
  dom.toast.textContent = message;
  dom.toast.classList.toggle('error', isError);
  dom.toast.classList.remove('hidden');
  window.clearTimeout(notify.timer);
  notify.timer = window.setTimeout(() => dom.toast.classList.add('hidden'), 3600);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function legacyRichText(value) {
  return String(value ?? '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(".*?"|'.*?')/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/\n/g, '<br>');
}

function formToObject(form) {
  const data = new FormData(form);
  const object = {};
  for (const [key, value] of data.entries()) object[key] = value;
  for (const checkbox of $$('input[type="checkbox"]', form)) {
    object[checkbox.name] = checkbox.checked;
  }
  return object;
}

function activateAuthTab(tab) {
  $$('[data-auth-tab]').forEach((button) => button.classList.toggle('active', button.dataset.authTab === tab));
  $$('[data-auth-panel]').forEach((panel) => panel.classList.toggle('hidden', panel.dataset.authPanel !== tab));
}

function activateView(viewName) {
  $$('[data-view-button]').forEach((button) => button.classList.toggle('active', button.dataset.viewButton === viewName));
  $$('[data-view]').forEach((view) => view.classList.toggle('hidden', view.dataset.view !== viewName));

  if (viewName === 'samples') loadSamples();
  if (viewName === 'directory') loadDirectory();
  if (viewName === 'wallet') loadWallet();
}

function showAuth() {
  dom.authView.classList.remove('hidden');
  dom.appView.classList.add('hidden');
  dom.logoutBtn.classList.add('hidden');
  dom.sessionSummary.textContent = 'Sessao anonima';
}

function showApp() {
  dom.authView.classList.add('hidden');
  dom.appView.classList.remove('hidden');
  dom.logoutBtn.classList.remove('hidden');
  renderUserChrome();
  fillProfileForm();
  activateView('samples');
}

function renderUserChrome() {
  if (!state.user) return;
  const avatar = state.user.profile.avatarUrl || '/juice-lab-mark.svg';
  dom.sessionSummary.textContent = `${state.user.email} · ${state.user.role}`;
  dom.sidebarAvatar.src = avatar;
  dom.sidebarName.textContent = state.user.profile.displayName || state.user.username;
  dom.sidebarMeta.textContent = `${state.user.team} · ${state.user.role}`;
  dom.avatarPreview.src = avatar;
}

function fillProfileForm() {
  if (!state.user) return;
  const fields = dom.profileForm.elements;
  fields.displayName.value = state.user.profile.displayName || '';
  fields.title.value = state.user.profile.title || '';
  fields.location.value = state.user.profile.location || '';
  fields.recoveryEmail.value = state.user.recoveryEmail || '';
  fields.bio.value = state.user.profile.bio || '';
  fields.public.checked = Boolean(state.user.profile.public);
}

async function loadMe() {
  const payload = await api('/api/me');
  state.user = payload.user;
  if (state.user) showApp();
  else showAuth();
}

function resetSampleForm() {
  dom.sampleForm.reset();
  const fields = dom.sampleForm.elements;
  fields.id.value = '';
  fields.acidity.value = '3.5';
  fields.brix.value = '10.0';
  fields.visibility.value = 'private';
}

async function loadSamples() {
  if (!state.user) return;
  const scope = dom.sampleScope.value || 'visible';
  const payload = await api(`/api/samples?scope=${encodeURIComponent(scope)}`);
  state.samples = payload.samples;
  if (!state.samples.some((sample) => sample.id === state.selectedSampleId)) {
    state.selectedSampleId = state.samples[0]?.id || null;
  }
  renderSamples();
}

function renderSamples() {
  if (!state.samples.length) {
    dom.sampleList.innerHTML = '<div class="empty">Nenhuma amostra encontrada.</div>';
    dom.sampleDetail.textContent = 'Crie uma amostra ou altere o filtro.';
    return;
  }

  dom.sampleList.innerHTML = state.samples.map((sample) => `
    <article class="sample-card ${sample.id === state.selectedSampleId ? 'selected' : ''}">
      <button type="button" data-select-sample="${escapeHtml(sample.id)}">
        <strong>${escapeHtml(sample.name)}</strong>
        <span>${escapeHtml(sample.batchCode)} · ${escapeHtml(sample.status)}</span>
      </button>
      <div class="card-actions">
        ${sample.canEdit ? `<button type="button" title="Editar" data-edit-sample="${escapeHtml(sample.id)}">Editar</button>` : ''}
        ${sample.canEdit ? `<button type="button" title="Apagar" data-delete-sample="${escapeHtml(sample.id)}">Apagar</button>` : ''}
      </div>
    </article>
  `).join('');

  renderSampleDetail();
}

function renderSampleDetail() {
  const sample = state.samples.find((item) => item.id === state.selectedSampleId);
  if (!sample) {
    dom.sampleDetail.textContent = 'Selecione uma amostra para abrir detalhes.';
    return;
  }

  const handoffHref = `/handoff?label=${encodeURIComponent(sample.name)}`;
  dom.sampleDetail.innerHTML = `
    <div class="detail-title">
      <div>
        <p class="eyebrow">${escapeHtml(sample.visibility)} · ${escapeHtml(sample.team)}</p>
        <h3>${escapeHtml(sample.name)}</h3>
      </div>
      <span class="status ${escapeHtml(sample.status)}">${escapeHtml(sample.status)}</span>
    </div>
    <dl class="metric-row">
      <div><dt>Acidez</dt><dd>${escapeHtml(sample.acidity)}</dd></div>
      <div><dt>Brix</dt><dd>${escapeHtml(sample.brix)}</dd></div>
      <div><dt>Lote</dt><dd>${escapeHtml(sample.batchCode)}</dd></div>
    </dl>
    <section class="rich-note">${legacyRichText(sample.notes || 'Sem notas tecnicas.')}</section>
    <div class="button-row">
      ${sample.canApprove ? '<button class="button secondary" type="button" data-approve-sample>Marcar aprovado</button>' : ''}
      <a class="button link-button" href="${handoffHref}" target="_blank" rel="noreferrer">Abrir handoff</a>
    </div>
    <section class="comments">
      <h4>Comentarios</h4>
      <div class="comment-list">
        ${sample.comments.length ? sample.comments.map((comment) => `
          <article class="comment">
            <strong>${escapeHtml(comment.author.displayName)}</strong>
            <span>${new Date(comment.createdAt).toLocaleString()}</span>
            <p>${legacyRichText(comment.body)}</p>
          </article>
        `).join('') : '<p class="muted">Nenhum comentario registrado.</p>'}
      </div>
      <form id="commentForm" class="inline-comment">
        <input name="body" placeholder="Adicionar comentario" maxlength="1200" required>
        <button class="button secondary" type="submit">Comentar</button>
      </form>
    </section>
  `;
}

async function saveSample(event) {
  event.preventDefault();
  const payload = formToObject(dom.sampleForm);
  const id = payload.id;
  delete payload.id;
  payload.acidity = Number(payload.acidity);
  payload.brix = Number(payload.brix);
  const method = id ? 'PATCH' : 'POST';
  const url = id ? `/api/samples/${encodeURIComponent(id)}` : '/api/samples';
  const result = await api(url, { method, body: payload });
  state.selectedSampleId = result.sample.id;
  resetSampleForm();
  notify('Amostra salva.');
  await loadSamples();
}

function editSample(id) {
  const sample = state.samples.find((item) => item.id === id);
  if (!sample) return;
  const fields = dom.sampleForm.elements;
  fields.id.value = sample.id;
  fields.name.value = sample.name;
  fields.batchCode.value = sample.batchCode;
  fields.acidity.value = sample.acidity;
  fields.brix.value = sample.brix;
  fields.visibility.value = sample.visibility;
  fields.notes.value = sample.notes || '';
  dom.sampleForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function deleteSample(id) {
  await api(`/api/samples/${encodeURIComponent(id)}`, { method: 'DELETE' });
  notify('Amostra apagada.');
  await loadSamples();
}

async function approveSelectedSample() {
  const sample = state.samples.find((item) => item.id === state.selectedSampleId);
  if (!sample) return;
  const result = await api(`/api/samples/${encodeURIComponent(sample.id)}/approve`, {
    method: 'POST',
    body: { batchCode: sample.batchCode }
  });
  state.selectedSampleId = result.sample.id;
  notify('Amostra aprovada.');
  await loadSamples();
}

async function saveComment(event) {
  event.preventDefault();
  const sample = state.samples.find((item) => item.id === state.selectedSampleId);
  if (!sample) return;
  const body = event.currentTarget.body.value;
  await api(`/api/samples/${encodeURIComponent(sample.id)}/comments`, {
    method: 'POST',
    body: { body }
  });
  notify('Comentario salvo.');
  await loadSamples();
}

async function saveProfile(event) {
  event.preventDefault();
  const payload = formToObject(dom.profileForm);
  const result = await api('/api/profile', { method: 'PATCH', body: payload });
  state.user = result.user;
  renderUserChrome();
  notify('Perfil atualizado.');
}

async function uploadAvatar(event) {
  event.preventDefault();
  const data = new FormData(dom.avatarForm);
  const result = await api('/api/profile/avatar', { method: 'POST', body: data });
  state.user = result.user;
  dom.avatarForm.reset();
  renderUserChrome();
  notify('Avatar atualizado.');
}

async function loadDirectory(term = '') {
  if (!state.user) return;
  const payload = await api(`/api/profiles?term=${encodeURIComponent(term)}`);
  dom.directoryList.innerHTML = payload.profiles.map((profile) => `
    <button class="directory-row" type="button" data-profile-id="${escapeHtml(profile.id)}">
      <img src="${escapeHtml(profile.avatarUrl || '/juice-lab-mark.svg')}" alt="">
      <span>
        <strong>${escapeHtml(profile.displayName)}</strong>
        <small>${escapeHtml(profile.team)} · ${escapeHtml(profile.title || 'Perfil')}</small>
      </span>
    </button>
  `).join('') || '<div class="empty">Nenhum perfil encontrado.</div>';
}

async function openProfile(id) {
  const payload = await api(`/api/profiles/${encodeURIComponent(id)}`);
  const profile = payload.profile;
  dom.directoryDetail.innerHTML = `
    <div class="detail-title">
      <div>
        <p class="eyebrow">${escapeHtml(profile.team)} · ${escapeHtml(profile.title || 'Perfil')}</p>
        <h3>${escapeHtml(profile.displayName)}</h3>
      </div>
      <img class="avatar" src="${escapeHtml(profile.avatarUrl || '/juice-lab-mark.svg')}" alt="">
    </div>
    <p>${escapeHtml(profile.bio || 'Sem bio publica.')}</p>
    <dl class="metric-row">
      <div><dt>Usuario</dt><dd>${escapeHtml(profile.username)}</dd></div>
      <div><dt>Local</dt><dd>${escapeHtml(profile.location || '-')}</dd></div>
      <div><dt>Desde</dt><dd>${escapeHtml(String(profile.createdAt || '').slice(0, 10))}</dd></div>
    </dl>
    ${profile.email ? `<p class="private-line">E-mail: ${escapeHtml(profile.email)}</p>` : ''}
  `;
}

async function runPreview(event) {
  event.preventDefault();
  const payload = formToObject(event.currentTarget);
  dom.previewResult.textContent = 'Gerando preview...';
  const result = await api('/api/integrations/preview', { method: 'POST', body: payload });
  const preview = result.preview;
  dom.previewResult.innerHTML = `
    <div class="detail-title">
      <div>
        <p class="eyebrow">HTTP ${escapeHtml(preview.status)}</p>
        <h3>${escapeHtml(preview.title || preview.url)}</h3>
      </div>
    </div>
    <p class="muted">${escapeHtml(preview.contentType || 'sem content-type')}</p>
    <pre></pre>
  `;
  $('pre', dom.previewResult).textContent = preview.body || '';
}

async function loadWallet() {
  if (!state.user) return;
  const payload = await api('/api/wallet');
  state.wallet = payload.wallet;
  dom.walletBalance.textContent = String(state.wallet.balance);
  dom.couponList.innerHTML = payload.coupons.map((coupon) => `
    <span class="coupon">${escapeHtml(coupon.code)}</span>
  `).join('');
}

async function redeemCoupon(event) {
  event.preventDefault();
  const payload = formToObject(event.currentTarget);
  const result = await api('/api/wallet/redeem', { method: 'POST', body: payload });
  state.wallet = result.wallet;
  dom.walletBalance.textContent = String(state.wallet.balance);
  event.currentTarget.reset();
  notify('Cupom resgatado.');
}

function bindEvents() {
  $$('[data-auth-tab]').forEach((button) => {
    button.addEventListener('click', () => activateAuthTab(button.dataset.authTab));
  });

  $('#loginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const result = await api('/api/auth/login', { method: 'POST', body: formToObject(event.currentTarget) });
      state.user = result.user;
      notify('Login realizado.');
      showApp();
    } catch (error) {
      notify(error.message, true);
    }
  });

  $('#registerForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const result = await api('/api/auth/register', { method: 'POST', body: formToObject(event.currentTarget) });
      state.user = result.user;
      notify('Conta criada.');
      showApp();
    } catch (error) {
      notify(error.message, true);
    }
  });

  $('#recoveryRequestForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api('/api/auth/recovery/request', { method: 'POST', body: formToObject(event.currentTarget) });
      notify('Solicitacao registrada.');
    } catch (error) {
      notify(error.message, true);
    }
  });

  $('#recoveryConfirmForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api('/api/auth/recovery/confirm', { method: 'POST', body: formToObject(event.currentTarget) });
      notify('Senha atualizada. Faca login novamente.');
      activateAuthTab('login');
    } catch (error) {
      notify(error.message, true);
    }
  });

  dom.logoutBtn.addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    state.user = null;
    showAuth();
  });

  $$('[data-view-button]').forEach((button) => {
    button.addEventListener('click', () => activateView(button.dataset.viewButton));
  });

  dom.sampleScope.addEventListener('change', loadSamples);
  dom.sampleForm.addEventListener('submit', (event) => saveSample(event).catch((error) => notify(error.message, true)));
  $('#resetSampleForm').addEventListener('click', resetSampleForm);
  dom.profileForm.addEventListener('submit', (event) => saveProfile(event).catch((error) => notify(error.message, true)));
  dom.avatarForm.addEventListener('submit', (event) => uploadAvatar(event).catch((error) => notify(error.message, true)));

  $('#directorySearch').addEventListener('submit', (event) => {
    event.preventDefault();
    loadDirectory(event.currentTarget.elements.term.value).catch((error) => notify(error.message, true));
  });

  $('#previewForm').addEventListener('submit', (event) => runPreview(event).catch((error) => {
    dom.previewResult.textContent = error.message;
    notify(error.message, true);
  }));

  $('#redeemForm').addEventListener('submit', (event) => redeemCoupon(event).catch((error) => notify(error.message, true)));

  document.addEventListener('click', (event) => {
    const selectButton = event.target.closest('[data-select-sample]');
    const editButton = event.target.closest('[data-edit-sample]');
    const deleteButton = event.target.closest('[data-delete-sample]');
    const approveButton = event.target.closest('[data-approve-sample]');
    const profileButton = event.target.closest('[data-profile-id]');

    if (selectButton) {
      state.selectedSampleId = selectButton.dataset.selectSample;
      renderSamples();
    }
    if (editButton) editSample(editButton.dataset.editSample);
    if (deleteButton) deleteSample(deleteButton.dataset.deleteSample).catch((error) => notify(error.message, true));
    if (approveButton) approveSelectedSample().catch((error) => notify(error.message, true));
    if (profileButton) openProfile(profileButton.dataset.profileId).catch((error) => notify(error.message, true));
  });

  document.addEventListener('submit', (event) => {
    if (event.target.id === 'commentForm') {
      saveComment(event).catch((error) => notify(error.message, true));
    }
  });
}

bindEvents();
loadMe().catch((error) => {
  notify(error.message, true);
  showAuth();
});
