const crypto = require('crypto');
const fs = require('fs/promises');
const fssync = require('fs');
const path = require('path');

const cookieParser = require('cookie-parser');
const express = require('express');
const multer = require('multer');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const OUTBOX_FILE = path.join(DATA_DIR, 'outbox.json');
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const PUBLIC_DIR = path.join(ROOT, 'public');

const PORT = Number(process.env.PORT || 6111);
const APP_SECRET = process.env.APP_SECRET || 'juice-lab-local-secret';
const RECOVERY_PEPPER = process.env.RECOVERY_PEPPER || 'support-desk-recovery-pepper';
const COUPON_DELAY_MS = Number(process.env.COUPON_DELAY_MS || 650);

const app = express();
const sessions = new Map();
let db;

app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => {
      const cleanOriginal = path.basename(file.originalname).replace(/[^\w.-]+/g, '_');
      cb(null, `${req.user.id}-${Date.now()}-${cleanOriginal}`);
    }
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) return cb(null, true);
    cb(new Error('Apenas imagens sao aceitas.'));
  }
});

function nowIso() {
  return new Date().toISOString();
}

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const digest = crypto.pbkdf2Sync(String(password), salt, 120000, 32, 'sha256').toString('hex');
  return `pbkdf2$${salt}$${digest}`;
}

function verifyPassword(password, stored) {
  const [scheme, salt, digest] = String(stored || '').split('$');
  if (scheme !== 'pbkdf2' || !salt || !digest) return false;
  return safeEqual(hashPassword(password, salt), stored);
}

function seedUser({ id, email, username, password, role, team, displayName, bio, recoveryEmail, publicProfile }) {
  const createdAt = nowIso();
  return {
    id,
    email,
    username,
    passwordHash: hashPassword(password, `seed-${id}`),
    role,
    team,
    createdAt,
    updatedAt: createdAt,
    recoveryEmail,
    profile: {
      displayName,
      bio,
      public: publicProfile,
      avatarUrl: '',
      title: role === 'qa_manager' ? 'QA Manager' : 'Analista de Pesquisa',
      location: 'Sao Paulo Lab'
    },
    wallet: {
      balance: role === 'qa_manager' ? 180 : 40,
      redeemedCodes: []
    },
    recovery: null
  };
}

function buildInitialDb() {
  const createdAt = nowIso();
  return {
    meta: {
      name: 'Juice Bounty Lab',
      seededAt: createdAt
    },
    users: [
      seedUser({
        id: 'usr_0b77d42f9001',
        email: 'admin@juice.local',
        username: 'admin',
        password: 'Admin!2345',
        role: 'qa_manager',
        team: 'alpha',
        displayName: 'Marina QA',
        bio: 'Responsavel por revisoes de qualidade e aprovacao de lotes sensiveis.',
        recoveryEmail: 'marina.recovery@juice.local',
        publicProfile: false
      }),
      seedUser({
        id: 'usr_d2a51c0e1029',
        email: 'lina@juice.local',
        username: 'lina',
        password: 'Lina!2345',
        role: 'analyst',
        team: 'alpha',
        displayName: 'Lina Souza',
        bio: 'Analista de acidez e estabilidade em lotes citricos.',
        recoveryEmail: 'lina.recovery@juice.local',
        publicProfile: true
      }),
      seedUser({
        id: 'usr_f35d6c72aa84',
        email: 'niko@juice.local',
        username: 'niko',
        password: 'Niko!2345',
        role: 'analyst',
        team: 'beta',
        displayName: 'Niko Ramos',
        bio: 'Cuida de blends experimentais com fornecedores externos.',
        recoveryEmail: 'niko.recovery@juice.local',
        publicProfile: true
      })
    ],
    samples: [
      {
        id: 'smp_7ab34f6ac002',
        name: 'Citrus Press Batch A17',
        batchCode: 'A17-CIT-2026',
        ownerId: 'usr_d2a51c0e1029',
        team: 'alpha',
        visibility: 'team',
        acidity: 3.4,
        brix: 11.8,
        status: 'review',
        notes: 'Blend de laranja lima com baixa oxidacao. Revisar estabilidade apos 48h.',
        createdAt,
        updatedAt: createdAt,
        approvedBy: null,
        comments: [
          {
            id: 'cmt_4e22c885d1a3',
            userId: 'usr_0b77d42f9001',
            body: 'Anotar variacao de cor antes da proxima bateria.',
            createdAt
          }
        ]
      },
      {
        id: 'smp_f19fd7cbb071',
        name: 'Green Detox Pilot',
        batchCode: 'GDX-PILOT-09',
        ownerId: 'usr_f35d6c72aa84',
        team: 'beta',
        visibility: 'public',
        acidity: 4.1,
        brix: 8.9,
        status: 'draft',
        notes: 'Amostra publica para comparar tolerancia de fornecedores em eventos.',
        createdAt,
        updatedAt: createdAt,
        approvedBy: null,
        comments: []
      }
    ],
    coupons: [
      {
        code: 'FRESH-2026',
        amount: 25,
        active: true,
        redemptions: []
      },
      {
        code: 'LAB-CREDIT-75',
        amount: 75,
        active: true,
        redemptions: []
      }
    ],
    integrations: [],
    audit: []
  };
}

async function ensureStorage() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  if (!fssync.existsSync(DB_FILE)) {
    db = buildInitialDb();
    await saveDb();
  } else {
    db = JSON.parse(await fs.readFile(DB_FILE, 'utf8'));
  }
  if (!fssync.existsSync(OUTBOX_FILE)) {
    await fs.writeFile(OUTBOX_FILE, '[]\n');
  }
}

async function saveDb() {
  const tempFile = `${DB_FILE}.tmp`;
  await fs.writeFile(tempFile, `${JSON.stringify(db, null, 2)}\n`);
  await fs.rename(tempFile, DB_FILE);
}

async function appendOutbox(message) {
  let outbox = [];
  try {
    outbox = JSON.parse(await fs.readFile(OUTBOX_FILE, 'utf8'));
  } catch {
    outbox = [];
  }
  outbox.push(message);
  await fs.writeFile(OUTBOX_FILE, `${JSON.stringify(outbox.slice(-50), null, 2)}\n`);
}

function audit(event, details = {}) {
  db.audit.push({
    id: makeId('aud'),
    event,
    details,
    createdAt: nowIso()
  });
  if (db.audit.length > 250) db.audit.splice(0, db.audit.length - 250);
}

function findUserById(id) {
  return db.users.find((user) => user.id === id);
}

function findUserByEmail(email) {
  return db.users.find((user) => user.email.toLowerCase() === String(email || '').toLowerCase());
}

function privateUser(user) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    team: user.team,
    recoveryEmail: user.recoveryEmail,
    createdAt: user.createdAt,
    profile: user.profile,
    wallet: user.wallet
  };
}

function directoryUser(user) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.profile.displayName,
    title: user.profile.title,
    team: user.team,
    avatarUrl: user.profile.avatarUrl,
    public: user.profile.public
  };
}

function profileView(user, options = {}) {
  const base = directoryUser(user);
  base.bio = user.profile.bio;
  base.location = user.profile.location;
  base.createdAt = user.createdAt;

  if (options.includePrivate) {
    base.email = user.email;
    base.recoveryEmail = user.recoveryEmail;
    base.role = user.role;
    base.lastRecoveryRequestedAt = user.recovery?.requestedAt || null;
  }

  return base;
}

function makeRememberToken(user) {
  const signature = sha256(`${user.id}:${user.email}:${user.passwordHash}:${APP_SECRET}`).slice(0, 24);
  return Buffer.from(`${user.id}:${signature}`).toString('base64url');
}

function verifyRememberToken(token) {
  try {
    const [userId, signature] = Buffer.from(String(token || ''), 'base64url').toString('utf8').split(':');
    const user = findUserById(userId);
    if (!user) return null;
    const expected = sha256(`${user.id}:${user.email}:${user.passwordHash}:${APP_SECRET}`).slice(0, 24);
    return safeEqual(signature, expected) ? user : null;
  } catch {
    return null;
  }
}

function issueSession(res, user, remember = false) {
  const sid = makeId('ses');
  sessions.set(sid, { userId: user.id, createdAt: Date.now() });
  res.cookie('sid', sid, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 6
  });
  if (remember) {
    res.cookie('remember_device', makeRememberToken(user), {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 24 * 30
    });
  }
}

function attachUser(req, res, next) {
  const sid = req.cookies.sid;
  const session = sid ? sessions.get(sid) : null;
  if (session) {
    const user = findUserById(session.userId);
    if (user) req.user = user;
  }

  if (!req.user && req.cookies.remember_device) {
    const user = verifyRememberToken(req.cookies.remember_device);
    if (user) {
      issueSession(res, user, true);
      req.user = user;
    }
  }

  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Autenticacao necessaria.' });
  next();
}

function canReadSample(user, sample) {
  if (!user || !sample) return false;
  if (sample.ownerId === user.id) return true;
  if (user.role === 'qa_manager') return true;
  if (sample.visibility === 'public') return true;
  if (sample.visibility === 'team' && sample.team === user.team) return true;
  return false;
}

function sampleView(sample, user) {
  const owner = findUserById(sample.ownerId);
  return {
    ...sample,
    owner: owner ? directoryUser(owner) : null,
    comments: sample.comments.map((comment) => ({
      ...comment,
      author: directoryUser(findUserById(comment.userId) || {
        id: 'deleted',
        username: 'deleted',
        team: 'unknown',
        profile: { displayName: 'Usuario removido', title: '', avatarUrl: '', public: false }
      })
    })),
    canEdit: sample.ownerId === user.id,
    canApprove: user.role === 'qa_manager'
  };
}

function validateSamplePayload(body) {
  const name = String(body.name || '').trim();
  const batchCode = String(body.batchCode || '').trim();
  const notes = String(body.notes || '').trim();
  const visibility = ['private', 'team', 'public'].includes(body.visibility) ? body.visibility : 'private';
  const acidity = Number(body.acidity);
  const brix = Number(body.brix);

  if (name.length < 3 || name.length > 80) throw new Error('Nome deve ter entre 3 e 80 caracteres.');
  if (batchCode.length < 3 || batchCode.length > 40) throw new Error('Codigo do lote deve ter entre 3 e 40 caracteres.');
  if (!Number.isFinite(acidity) || acidity < 0 || acidity > 14) throw new Error('Acidez invalida.');
  if (!Number.isFinite(brix) || brix < 0 || brix > 40) throw new Error('Brix invalido.');

  return { name, batchCode, notes, visibility, acidity, brix };
}

function buildReviewLane(sample) {
  const day = String(sample.createdAt || '').slice(0, 10);
  return sha256(`${sample.batchCode}:${day}:field-kit`).slice(0, 10);
}

function buildRecoveryCode(user) {
  const bucket = Math.floor(Date.now() / (1000 * 60 * 10));
  return sha256(`${user.email.toLowerCase()}:${bucket}:${RECOVERY_PEPPER}`).slice(0, 8).toUpperCase();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isBlockedPreviewHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '127.0.0.1' || host.startsWith('127.')) return true;
  if (host === '0.0.0.0') return true;
  if (host.startsWith('10.')) return true;
  if (host.startsWith('192.168.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
  return false;
}

async function fetchPreview(targetUrl) {
  const parsed = new URL(targetUrl);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Somente HTTP e HTTPS sao aceitos.');
  }
  if (isBlockedPreviewHost(parsed.hostname)) {
    throw new Error('Host bloqueado pela politica de preview.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(parsed.toString(), {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'user-agent': 'JuiceBountyLab/1.0 preview-bot'
      }
    });
    const contentType = response.headers.get('content-type') || '';
    const text = await response.text();
    const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text)?.[1]?.replace(/\s+/g, ' ').trim() || '';
    return {
      url: response.url,
      status: response.status,
      contentType,
      title,
      body: text.slice(0, 1200)
    };
  } finally {
    clearTimeout(timeout);
  }
}

function localOnly(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || '';
  if (ip === '::1' || ip === '127.0.0.1' || ip === '::ffff:127.0.0.1') return next();
  return res.status(404).send('Not found');
}

function legacyReflect(value) {
  return String(value || '')
    .replace(/<script/gi, '&lt;script')
    .replace(/<\/script>/gi, '&lt;/script&gt;')
    .replace(/javascript:/gi, '')
    .replace(/\sonerror\s*=/gi, ' data-blocked=');
}

app.use(attachUser);
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(PUBLIC_DIR));

app.get('/handoff', (req, res) => {
  const label = legacyReflect(req.query.label || 'Relatorio de handoff');
  res.type('html').send(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Handoff - Juice Bounty Lab</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body class="handoff-page">
  <main class="handoff">
    <img src="/juice-lab-mark.svg" alt="" class="handoff-mark">
    <p class="eyebrow">Exportacao rapida</p>
    <h1>${label}</h1>
    <p>Pagina legada usada para repassar nomes de relatorios entre equipes internas.</p>
    <a class="button secondary" href="/">Voltar ao laboratorio</a>
  </main>
</body>
</html>`);
});

app.get('/internal/admin-snapshot', localOnly, async (_req, res) => {
  let outbox = [];
  try {
    outbox = JSON.parse(await fs.readFile(OUTBOX_FILE, 'utf8'));
  } catch {
    outbox = [];
  }
  res.json({
    service: 'internal-admin-snapshot',
    generatedAt: nowIso(),
    users: db.users.map((user) => ({
      id: user.id,
      email: user.email,
      role: user.role,
      team: user.team,
      publicProfile: user.profile.public
    })),
    lastRecoveryDeliveries: outbox.slice(-5).map((item) => ({
      to: item.to,
      createdAt: item.createdAt,
      deliveryId: item.id
    })),
    pendingReviews: db.samples.filter((sample) => sample.status === 'review').length
  });
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'juice-bounty-lab', port: PORT });
});

app.get('/api/me', (req, res) => {
  res.json({ user: req.user ? privateUser(req.user) : null });
});

app.post('/api/auth/register', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const username = String(req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'E-mail invalido.' });
  if (!/^[a-z0-9_.-]{3,24}$/.test(username)) return res.status(400).json({ error: 'Usuario deve ter 3 a 24 caracteres.' });
  if (password.length < 8) return res.status(400).json({ error: 'Senha deve ter ao menos 8 caracteres.' });
  if (findUserByEmail(email) || db.users.some((user) => user.username === username)) {
    return res.status(409).json({ error: 'Usuario ou e-mail ja cadastrado.' });
  }

  const createdAt = nowIso();
  const user = {
    id: makeId('usr'),
    email,
    username,
    passwordHash: hashPassword(password),
    role: 'analyst',
    team: 'alpha',
    createdAt,
    updatedAt: createdAt,
    recoveryEmail: email,
    profile: {
      displayName: username,
      bio: '',
      public: true,
      avatarUrl: '',
      title: 'Analista de Pesquisa',
      location: 'Sao Paulo Lab'
    },
    wallet: { balance: 0, redeemedCodes: [] },
    recovery: null
  };

  db.users.push(user);
  audit('user.registered', { userId: user.id });
  await saveDb();
  issueSession(res, user, true);
  res.status(201).json({ user: privateUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const user = findUserByEmail(req.body.email);
  if (!user || !verifyPassword(req.body.password, user.passwordHash)) {
    return res.status(401).json({ error: 'Credenciais invalidas.' });
  }
  issueSession(res, user, Boolean(req.body.remember));
  res.json({ user: privateUser(user) });
});

app.post('/api/auth/logout', (req, res) => {
  if (req.cookies.sid) sessions.delete(req.cookies.sid);
  res.clearCookie('sid');
  res.clearCookie('remember_device');
  res.json({ ok: true });
});

app.post('/api/auth/recovery/request', async (req, res) => {
  const user = findUserByEmail(req.body.email);
  if (user) {
    const code = buildRecoveryCode(user);
    user.recovery = {
      codeHash: sha256(`${user.email}:${code}`),
      requestedAt: nowIso(),
      expiresAt: new Date(Date.now() + 1000 * 60 * 15).toISOString(),
      requestedFrom: req.ip,
      userAgent: req.get('user-agent') || ''
    };
    await appendOutbox({
      id: makeId('mail'),
      to: user.email,
      subject: 'Codigo de recuperacao Juice Bounty Lab',
      body: `Codigo de recuperacao: ${code}`,
      createdAt: nowIso()
    });
    audit('auth.recovery.requested', { userId: user.id });
    await saveDb();
  }
  res.json({ message: 'Se o e-mail existir, um codigo de recuperacao sera entregue.' });
});

app.post('/api/auth/recovery/confirm', async (req, res) => {
  const user = findUserByEmail(req.body.email);
  const code = String(req.body.code || '').trim().toUpperCase();
  const newPassword = String(req.body.newPassword || '');
  if (!user || !user.recovery || !code || newPassword.length < 8) {
    return res.status(400).json({ error: 'Dados de recuperacao invalidos.' });
  }
  if (new Date(user.recovery.expiresAt).getTime() < Date.now()) {
    return res.status(400).json({ error: 'Codigo expirado.' });
  }
  if (!safeEqual(user.recovery.codeHash, sha256(`${user.email}:${code}`))) {
    audit('auth.recovery.failed', { email: req.body.email, ip: req.ip });
    return res.status(400).json({ error: 'Codigo invalido.' });
  }

  user.passwordHash = hashPassword(newPassword);
  user.updatedAt = nowIso();
  user.recovery = null;
  audit('auth.recovery.completed', { userId: user.id });
  await saveDb();
  res.json({ ok: true });
});

app.get('/api/profiles', requireAuth, (req, res) => {
  const term = String(req.query.term || '').trim().toLowerCase();
  const results = db.users
    .filter((user) => user.profile.public || user.team === req.user.team || user.id === req.user.id)
    .filter((user) => {
      if (!term) return true;
      return [user.username, user.email, user.profile.displayName, user.team].join(' ').toLowerCase().includes(term);
    })
    .slice(0, 20)
    .map(directoryUser);
  res.json({ profiles: results });
});

app.get('/api/profiles/:id', requireAuth, (req, res) => {
  const user = findUserById(req.params.id);
  if (!user) return res.status(404).json({ error: 'Perfil nao encontrado.' });

  const isOwner = req.user.id === user.id;
  const visibleDirectoryProfile = user.profile.public || user.team === req.user.team || req.user.role === 'qa_manager';
  const exportView = req.query.view === 'audit' && req.get('x-client-build') === 'profile-sync/2.7';

  if (!isOwner && !visibleDirectoryProfile && !exportView) {
    return res.status(404).json({ error: 'Perfil nao encontrado.' });
  }

  res.json({ profile: profileView(user, { includePrivate: isOwner || exportView }) });
});

app.patch('/api/profile', requireAuth, async (req, res) => {
  const displayName = String(req.body.displayName || '').trim();
  const bio = String(req.body.bio || '').trim();
  const title = String(req.body.title || '').trim();
  const location = String(req.body.location || '').trim();
  const recoveryEmail = String(req.body.recoveryEmail || '').trim().toLowerCase();

  if (displayName.length < 2 || displayName.length > 80) return res.status(400).json({ error: 'Nome publico invalido.' });
  if (bio.length > 600) return res.status(400).json({ error: 'Bio muito longa.' });
  if (recoveryEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recoveryEmail)) {
    return res.status(400).json({ error: 'E-mail de recuperacao invalido.' });
  }

  req.user.profile.displayName = displayName;
  req.user.profile.bio = bio;
  req.user.profile.title = title.slice(0, 80) || req.user.profile.title;
  req.user.profile.location = location.slice(0, 80) || req.user.profile.location;
  req.user.profile.public = Boolean(req.body.public);
  req.user.recoveryEmail = recoveryEmail || req.user.recoveryEmail;
  req.user.updatedAt = nowIso();
  audit('profile.updated', { userId: req.user.id });
  await saveDb();
  res.json({ user: privateUser(req.user) });
});

app.post('/api/profile/avatar', requireAuth, upload.single('avatar'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Arquivo nao enviado.' });
  req.user.profile.avatarUrl = `/uploads/${req.file.filename}`;
  req.user.updatedAt = nowIso();
  audit('profile.avatar.updated', { userId: req.user.id, file: req.file.filename });
  await saveDb();
  res.json({ user: privateUser(req.user) });
});

app.get('/api/samples', requireAuth, (req, res) => {
  const scope = String(req.query.scope || 'visible');
  let samples = db.samples.filter((sample) => canReadSample(req.user, sample));
  if (scope === 'mine') samples = samples.filter((sample) => sample.ownerId === req.user.id);
  if (scope === 'review') samples = samples.filter((sample) => sample.status === 'review');
  samples.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ samples: samples.map((sample) => sampleView(sample, req.user)) });
});

app.post('/api/samples', requireAuth, async (req, res) => {
  let payload;
  try {
    payload = validateSamplePayload(req.body);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const createdAt = nowIso();
  const sample = {
    id: makeId('smp'),
    ...payload,
    ownerId: req.user.id,
    team: req.user.team,
    status: 'draft',
    createdAt,
    updatedAt: createdAt,
    approvedBy: null,
    comments: []
  };
  db.samples.push(sample);
  audit('sample.created', { sampleId: sample.id, userId: req.user.id });
  await saveDb();
  res.status(201).json({ sample: sampleView(sample, req.user) });
});

app.get('/api/samples/:id', requireAuth, (req, res) => {
  const sample = db.samples.find((item) => item.id === req.params.id);
  if (!canReadSample(req.user, sample)) return res.status(404).json({ error: 'Amostra nao encontrada.' });
  res.json({ sample: sampleView(sample, req.user) });
});

app.patch('/api/samples/:id', requireAuth, async (req, res) => {
  const sample = db.samples.find((item) => item.id === req.params.id);
  if (!sample) return res.status(404).json({ error: 'Amostra nao encontrada.' });
  if (sample.ownerId !== req.user.id) return res.status(403).json({ error: 'Somente o dono pode editar a amostra.' });

  let payload;
  try {
    payload = validateSamplePayload(req.body);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  Object.assign(sample, payload, { updatedAt: nowIso() });
  if (sample.status === 'approved') sample.status = 'review';
  audit('sample.updated', { sampleId: sample.id, userId: req.user.id });
  await saveDb();
  res.json({ sample: sampleView(sample, req.user) });
});

app.delete('/api/samples/:id', requireAuth, async (req, res) => {
  const index = db.samples.findIndex((item) => item.id === req.params.id);
  const sample = db.samples[index];
  if (!sample) return res.status(404).json({ error: 'Amostra nao encontrada.' });
  if (sample.ownerId !== req.user.id) return res.status(403).json({ error: 'Somente o dono pode apagar a amostra.' });
  db.samples.splice(index, 1);
  audit('sample.deleted', { sampleId: sample.id, userId: req.user.id });
  await saveDb();
  res.json({ ok: true });
});

app.post('/api/samples/:id/comments', requireAuth, async (req, res) => {
  const sample = db.samples.find((item) => item.id === req.params.id);
  if (!canReadSample(req.user, sample)) return res.status(404).json({ error: 'Amostra nao encontrada.' });
  const body = String(req.body.body || '').trim();
  if (body.length < 1 || body.length > 1200) return res.status(400).json({ error: 'Comentario invalido.' });
  const comment = {
    id: makeId('cmt'),
    userId: req.user.id,
    body,
    createdAt: nowIso()
  };
  sample.comments.push(comment);
  sample.updatedAt = nowIso();
  audit('sample.comment.created', { sampleId: sample.id, userId: req.user.id });
  await saveDb();
  res.status(201).json({ sample: sampleView(sample, req.user) });
});

app.post('/api/samples/:id/approve', requireAuth, async (req, res) => {
  const sample = db.samples.find((item) => item.id === req.params.id);
  if (!canReadSample(req.user, sample)) return res.status(404).json({ error: 'Amostra nao encontrada.' });

  const managerPath = req.user.role === 'qa_manager' && req.user.team === sample.team;
  const fieldKitPath =
    req.get('x-lab-client') === 'field-kit' &&
    String(req.body.reviewLane || '') === buildReviewLane(sample) &&
    String(req.body.batchCode || '') === sample.batchCode;

  if (!managerPath && !fieldKitPath) {
    return res.status(403).json({ error: 'Permissao de aprovacao insuficiente.' });
  }

  sample.status = 'approved';
  sample.approvedBy = req.user.id;
  sample.updatedAt = nowIso();
  audit('sample.approved', { sampleId: sample.id, userId: req.user.id, channel: managerPath ? 'manager' : 'field-kit' });
  await saveDb();
  res.json({ sample: sampleView(sample, req.user) });
});

app.get('/api/wallet', requireAuth, (req, res) => {
  res.json({ wallet: req.user.wallet, coupons: db.coupons.map((coupon) => ({ code: coupon.code, active: coupon.active })) });
});

app.post('/api/wallet/redeem', requireAuth, async (req, res) => {
  const code = String(req.body.code || '').trim().toUpperCase();
  const coupon = db.coupons.find((item) => item.code === code && item.active);
  if (!coupon) return res.status(404).json({ error: 'Cupom nao encontrado.' });
  if (req.user.wallet.redeemedCodes.includes(code)) {
    return res.status(409).json({ error: 'Cupom ja resgatado para este usuario.' });
  }

  await sleep(COUPON_DELAY_MS);

  req.user.wallet.balance += coupon.amount;
  req.user.wallet.redeemedCodes.push(code);
  coupon.redemptions.push({ userId: req.user.id, createdAt: nowIso(), requestId: makeId('redeem') });
  audit('wallet.coupon.redeemed', { userId: req.user.id, code });
  await saveDb();
  res.json({ wallet: req.user.wallet });
});

app.post('/api/integrations/preview', requireAuth, async (req, res) => {
  const url = String(req.body.url || '').trim();
  if (url.length > 500) return res.status(400).json({ error: 'URL muito longa.' });
  try {
    const preview = await fetchPreview(url);
    db.integrations.push({
      id: makeId('int'),
      userId: req.user.id,
      url,
      resolvedUrl: preview.url,
      status: preview.status,
      createdAt: nowIso()
    });
    if (db.integrations.length > 100) db.integrations.splice(0, db.integrations.length - 100);
    await saveDb();
    res.json({ preview });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Falha ao gerar preview.' });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint nao encontrado.' });
});

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError || error.message === 'Apenas imagens sao aceitas.') {
    return res.status(400).json({ error: error.message });
  }
  console.error(error);
  res.status(500).json({ error: 'Erro interno do laboratorio.' });
});

ensureStorage()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Juice Bounty Lab rodando em http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Falha ao iniciar laboratorio:', error);
    process.exit(1);
  });
