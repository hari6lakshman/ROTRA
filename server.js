const express = require('express');
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const cors = require('cors');
const multer = require('multer');
const mongoose = require('mongoose');

const app = express();
const PORT = process.env.PORT || 3000;

// ─── MongoDB Connection ───────────────────────────────────────────────────────
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/rotra';

mongoose.connect(MONGODB_URI)
  .then(async () => {
    console.log('✅ MongoDB connected:', MONGODB_URI);
    await seedDefaultAdmin();
    app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
  })
  .catch(err => {
    console.error('❌ MongoDB connection error:', err.message);
    console.error('Make sure MongoDB is running. Start it with: mongod');
    process.exit(1);
  });

// ─── Mongoose Schemas ─────────────────────────────────────────────────────────
const Mixed = mongoose.Schema.Types.Mixed;

const UserSchema = new mongoose.Schema({
  id: { type: Mixed, required: true },
  name:     { type: String, default: '' },
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role:     { type: String, default: 'people' },
  points:   { type: Number, default: 0 },
  verified: { type: Boolean, default: true },
  phone:    { type: String, default: '' },
  email:    { type: String, default: '' },
  district: { type: String, default: '' },
  state:    { type: String, default: '' },
  country:  { type: String, default: '' },
  tollNo:   { type: String },
  price:    { type: Number },
  hospital: { type: String },
});

const ComplaintSchema = new mongoose.Schema({
  id:                 { type: Number, required: true, unique: true },
  address:            { type: String },
  dimensions:         { type: Mixed },
  reporterId:         { type: Mixed },
  photoUrl:           { type: String },
  photoUrls:          [String],
  status:             { type: String, default: 'pending' },
  timestamp:          { type: String },
  locationInfo:       { type: Mixed },
  assignedTo:         { type: String },
  assignedToId:       { type: Mixed },
  deadline:           { type: String },
  history:            [Mixed],
  resolvedPhotoUrl:   { type: String },
  resolvedPhotoUrls:  [String],
  priorityAnalyzed:   { type: Boolean },
  priorityAnswer:     { type: String },
  adminApprovedAt:    { type: String },
  submittedAt:        { type: String },
  resolvedAt:         { type: String },
  rejectedAt:         { type: String },
  rejectionReason:    { type: String },
  reassignmentReason: { type: String },
  reassignedAt:       { type: String },
});

const ContractorSchema = new mongoose.Schema({
  id:       { type: Mixed, required: true, unique: true },
  name:     { type: String },
  credits:  { type: Number, default: 100 },
  projects: { type: Number, default: 0 },
  rating:   { type: Number, default: 5.0 },
});

const TransactionSchema = new mongoose.Schema({
  id:          { type: Number, unique: true },
  citizenId:   { type: Mixed },
  citizenName: { type: String },
  tollId:      { type: Mixed },
  tollName:    { type: String },
  tollNo:      { type: String },
  amount:      { type: Number },
  timestamp:   { type: String },
});

const SessionSchema = new mongoose.Schema({
  token:      { type: String, required: true, unique: true },
  userId:     { type: Mixed, required: true },
  portalRole: { type: String, required: true },
  createdAt:  { type: Date, default: Date.now },
  expiresAt:  { type: Date, required: true },
});
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const User        = mongoose.model('User',        UserSchema);
const Complaint   = mongoose.model('Complaint',   ComplaintSchema);
const Contractor  = mongoose.model('Contractor',  ContractorSchema);
const Transaction = mongoose.model('Transaction', TransactionSchema);
const Session     = mongoose.model('Session',     SessionSchema);

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function sanitizeUser(doc) {
  const o = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete o._id; delete o.__v; delete o.password;
  return o;
}

function newSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

async function createSession(userId, portalRole) {
  const token = newSessionToken();
  await Session.create({
    token,
    userId,
    portalRole: portalRole || 'people',
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
  });
  return token;
}

async function getValidSession(token) {
  if (!token) return null;
  const session = await Session.findOne({ token });
  if (!session || session.expiresAt < new Date()) {
    if (session) await Session.deleteOne({ token });
    return null;
  }
  const user = await User.findOne({
    $or: [{ id: session.userId }, { id: String(session.userId) }],
  });
  if (!user) {
    await Session.deleteOne({ token });
    return null;
  }
  return { session, user };
}

async function findUserById(id) {
  if (id == null || id === '') return null;
  const candidates = [id];
  const num = Number(id);
  if (!Number.isNaN(num)) candidates.push(num);
  candidates.push(String(id));
  return User.findOne({ id: { $in: [...new Set(candidates)] } });
}

const REPORT_POINTS = 50;

// ─── Seed Default Admin ───────────────────────────────────────────────────────
async function seedDefaultAdmin() {
  const count = await User.countDocuments();
  if (count === 0) {
    await User.create({
      id: 'admin1', name: 'Admin One', role: 'admin',
      username: 'admin.com', password: 'admin@123', verified: true,
    });
    console.log('🌱 Default admin seeded (username: admin.com / password: admin@123)');
  }
}

// ─── Helper: strip Mongoose internals ────────────────────────────────────────
function clean(docs) {
  return docs.map(d => {
    const o = typeof d.toObject === 'function' ? d.toObject() : { ...d };
    delete o._id; delete o.__v;
    return o;
  });
}

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ─── Multer ───────────────────────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const p = path.join(__dirname, 'uploads');
    if (!fs.existsSync(p)) fs.mkdirSync(p);
    cb(null, p);
  },
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname),
});
const upload = multer({ storage });

// Auto-resolve runs at most every 5 minutes (not on every /api/data hit)
let lastAutoResolveAt = 0;
const AUTO_RESOLVE_INTERVAL_MS = 5 * 60 * 1000;

async function autoResolveStaleApprovals() {
  const now = new Date();
  const cutoffMs = now.getTime() - 2 * 24 * 60 * 60 * 1000;
  const pendingApproval = await Complaint.find({ status: 'citizen_approval', adminApprovedAt: { $exists: true, $ne: null } }).lean();
  for (const row of pendingApproval) {
    const approvedAt = new Date(row.adminApprovedAt);
    if (Number.isNaN(approvedAt.getTime()) || approvedAt.getTime() > cutoffMs) continue;
    const c = await Complaint.findOne({ id: row.id });
    if (!c || c.status !== 'citizen_approval') continue;
    c.status = 'resolved';
    c.resolvedAt = now.toISOString();
    if (!c.history) c.history = [];
    c.history.push({ event: 'auto_approved', timestamp: now.toISOString() });
    await c.save();
    if (c.assignedToId) {
      const eng = await Contractor.findOne({ id: c.assignedToId });
      if (eng) {
        eng.projects = (eng.projects || 0) + 1;
        eng.credits = Math.min(100, (eng.credits || 0) + 5);
        await eng.save();
      }
    }
  }
}

// ─── API: Get all data ────────────────────────────────────────────────────────
app.get('/api/data', async (req, res) => {
  try {
    if (Date.now() - lastAutoResolveAt >= AUTO_RESOLVE_INTERVAL_MS) {
      lastAutoResolveAt = Date.now();
      autoResolveStaleApprovals().catch(err => console.error('[auto-resolve]', err.message));
    }

    const [users, complaints, contractors, transactions] = await Promise.all([
      User.find().lean(),
      Complaint.find().lean(),
      Contractor.find().lean(),
      Transaction.find().lean(),
    ]);

    const strip = arr => arr.map(o => { const c = { ...o }; delete c._id; delete c.__v; return c; });

    const tolls = users
      .filter(u => u.role === 'toll')
      .map(u => ({ id: u.id, name: u.name, price: u.price || 0, tollNo: u.tollNo, verified: u.verified }));

    res.json({
      users: strip(users),
      complaints: strip(complaints),
      contractors: strip(contractors),
      tolls,
      transactions: strip(transactions),
      accidents: [],
    });
  } catch (err) {
    console.error('[GET /api/data]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── API: Projects (static JSON) ─────────────────────────────────────────────
app.get('/api/projects', (req, res) => {
  try {
    const projects = JSON.parse(fs.readFileSync(path.join(__dirname, 'projects.json')));
    res.json(projects);
  } catch (err) {
    res.status(500).json({ error: 'Could not load projects' });
  }
});

// ─── API: Sign Up ─────────────────────────────────────────────────────────────
app.post('/api/signup', async (req, res) => {
  try {
    const { name, username, password, role, phone, email, district, state, country } = req.body;
    const existing = await User.findOne({ username: { $regex: new RegExp(`^${username.trim()}$`, 'i') } });
    if (existing) return res.status(400).json({ success: false, message: 'Username already exists' });

    const isAmbulance = role === 'ambulance';
    const newUser = await User.create({
      id: Date.now(), name, username: username.trim(), password,
      role: role || 'people', points: 0,
      phone: phone || '', email: email || '',
      district: district || '', state: state || '', country: country || '',
      verified: !isAmbulance,
    });
    const obj = newUser.toObject(); delete obj._id; delete obj.__v;
    res.json({ success: true, user: obj });
  } catch (err) {
    console.error('[POST /api/signup]', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Login ───────────────────────────────────────────────────────────────
app.post('/api/login', async (req, res) => {
  try {
    const { username, password, portalRole } = req.body;
    if (!username || !password)
      return res.status(400).json({ success: false, message: 'Username and password are required' });

    const user = await User.findOne({
      username: { $regex: new RegExp(`^${username.trim()}$`, 'i') },
      password,
    });
    if (!user) return res.status(401).json({ success: false, message: 'Invalid credentials' });

    const sessionToken = await createSession(user.id, portalRole || user.role);
    res.json({ success: true, user: sanitizeUser(user), sessionToken });
  } catch (err) {
    console.error('[POST /api/login]', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Session (MongoDB-backed auth) ───────────────────────────────────────
app.get('/api/session', async (req, res) => {
  try {
    const token = req.headers['x-session-token'] || req.query.token;
    const result = await getValidSession(token);
    if (!result)
      return res.status(401).json({ success: false, message: 'Session expired or invalid' });

    res.json({
      success: true,
      user: sanitizeUser(result.user),
      portalRole: result.session.portalRole,
    });
  } catch (err) {
    console.error('[GET /api/session]', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Logout ────────────────────────────────────────────────────────────────
app.post('/api/logout', async (req, res) => {
  try {
    const token = req.body.sessionToken || req.headers['x-session-token'];
    if (token) await Session.deleteOne({ token });
    res.json({ success: true });
  } catch (err) {
    console.error('[POST /api/logout]', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Verify User (Ambulance) ─────────────────────────────────────────────
app.post('/api/verify-user', async (req, res) => {
  try {
    const { userId } = req.body;
    const user = await User.findOneAndUpdate({ id: userId }, { verified: true });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Admin Add User (Toll / Ambulance) ───────────────────────────────────
app.post('/api/admin/add-user', async (req, res) => {
  try {
    const { name, username, password, role, price, hospital, phone, district, state } = req.body;
    if (!name || !username || !password || !role)
      return res.status(400).json({ success: false, message: 'Name, username, password and role are required.' });

    const existing = await User.findOne({ username: { $regex: new RegExp(`^${username.trim()}$`, 'i') } });
    if (existing) return res.status(400).json({ success: false, message: 'Username already exists.' });

    const newId = Date.now();
    const userData = {
      id: newId, name, username: username.trim(), password, role,
      points: 0, verified: true,
      phone: phone || '', district: district || '', state: state || '',
    };

    if (role === 'toll') {
      const existingTolls = await User.countDocuments({ role: 'toll', tollNo: { $exists: true } });
      userData.tollNo = `T${(existingTolls + 1).toString().padStart(5, '0')}`;
      userData.price = parseInt(price) || 0;
    } else if (role === 'ambulance') {
      userData.hospital = hospital || '';
    }

    const newUser = await User.create(userData);
    const obj = newUser.toObject(); delete obj._id; delete obj.__v;
    res.json({ success: true, user: obj });
  } catch (err) {
    console.error('[POST /api/admin/add-user]', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Toll Self-Signup (disabled) ────────────────────────────────────────
app.post('/api/tolls/signup', (req, res) => {
  res.status(403).json({ success: false, message: 'Self-registration is disabled. Contact administrator.' });
});

// ─── API: Verify Toll ─────────────────────────────────────────────────────────
app.post('/api/tolls/verify', async (req, res) => {
  try {
    const { userId } = req.body;
    const user = await User.findOne({ id: userId, role: 'toll' });
    if (!user) return res.status(404).json({ success: false, message: 'Toll account not found' });

    const verifiedCount = await User.countDocuments({ role: 'toll', tollNo: { $exists: true } });
    const tollNo = `T${(verifiedCount + 1).toString().padStart(5, '0')}`;
    user.verified = true;
    user.tollNo = tollNo;
    await user.save();
    res.json({ success: true, tollNo });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Pay Toll ────────────────────────────────────────────────────────────
app.post('/api/tolls/pay', async (req, res) => {
  try {
    const { citizenId, tollIdOrNo } = req.body;
    const citizen = await User.findOne({ id: citizenId });
    const toll = await User.findOne({
      role: 'toll', verified: true,
      $or: [{ tollNo: tollIdOrNo }, { name: { $regex: new RegExp(`^${tollIdOrNo}$`, 'i') } }],
    });

    if (!citizen) return res.status(404).json({ success: false, message: 'Citizen not found' });
    if (!toll)    return res.status(404).json({ success: false, message: 'Toll not found or not verified' });

    const price = toll.price || 0;
    if ((citizen.points || 0) < price)
      return res.status(400).json({ success: false, message: `Insufficient points. Required: ${price}, You have: ${citizen.points}` });

    citizen.points = (citizen.points || 0) - price;
    toll.points    = (toll.points    || 0) + price;
    await citizen.save();
    await toll.save();

    const tx = await Transaction.create({
      id: Date.now(),
      citizenId: citizen.id, citizenName: citizen.name,
      tollId: toll.id,       tollName: toll.name, tollNo: toll.tollNo,
      amount: price, timestamp: new Date().toISOString(),
    });
    const obj = tx.toObject(); delete obj._id; delete obj.__v;
    res.json({ success: true, transaction: obj });
  } catch (err) {
    console.error('[POST /api/tolls/pay]', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Delete User ─────────────────────────────────────────────────────────
app.delete('/api/delete-user', async (req, res) => {
  try {
    const { userId } = req.body;
    const user = await User.findOneAndDelete({ id: userId });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    await Contractor.deleteOne({ id: userId });
    res.json({ success: true, message: 'User deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Submit Complaint ────────────────────────────────────────────────────
app.post('/api/complaints', upload.array('photos', 5), async (req, res) => {
  try {
    const { address, dimensions, locationInfo } = req.body;
    const rawReporterId = req.body.reporterId;
    let reporterId = isNaN(Number(rawReporterId)) ? rawReporterId : Number(rawReporterId);

    const sessionToken = req.headers['x-session-token'];
    const sessionResult = sessionToken ? await getValidSession(sessionToken) : null;
    if (sessionResult) reporterId = sessionResult.user.id;

    const locData = locationInfo ? JSON.parse(locationInfo) : null;

    const existing = await Complaint.findOne({
      address: { $regex: new RegExp(`^${address.trim()}$`, 'i') },
      status: { $ne: 'resolved' },
    });
    if (existing)
      return res.status(400).json({ success: false, message: 'An active complaint already exists for this address.' });

    const newComplaint = await Complaint.create({
      id: Date.now(),
      address,
      dimensions: typeof dimensions === 'string' ? JSON.parse(dimensions) : dimensions,
      reporterId,
      photoUrl:  req.files && req.files[0] ? `/uploads/${req.files[0].filename}` : null,
      photoUrls: req.files ? req.files.map(f => `/uploads/${f.filename}`) : [],
      status: 'pending',
      timestamp: new Date().toISOString(),
      locationInfo: locData,
    });

    const reporter = await findUserById(reporterId);
    let updatedUser = null;
    if (reporter) {
      reporter.points = (reporter.points || 0) + REPORT_POINTS;
      updatedUser = await reporter.save();
    } else {
      console.warn('[WARN] Could not find user to award points. reporterId:', reporterId);
    }

    const obj = newComplaint.toObject(); delete obj._id; delete obj.__v;
    res.json({
      success: true,
      complaint: obj,
      pointsAwarded: REPORT_POINTS,
      userPoints: updatedUser ? updatedUser.points : null,
    });
  } catch (err) {
    console.error('[POST /api/complaints]', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Register Engineer ───────────────────────────────────────────────────
app.post('/api/engineers', async (req, res) => {
  try {
    const { name, username, password, phone, email, district, state, country } = req.body;
    const existing = await User.findOne({ username: { $regex: new RegExp(`^${username}$`, 'i') } });
    if (existing) return res.status(400).json({ success: false, message: 'Username already exists' });

    const engineerId = Date.now();
    await User.create({
      id: engineerId, name, username, password,
      role: 'contractor', points: 0, verified: true,
      phone: phone || '', email: email || '',
      district: district || '', state: state || '', country: country || '',
    });

    const eng = await Contractor.create({ id: engineerId, name, credits: 100, projects: 0, rating: 5.0 });
    const obj = eng.toObject(); delete obj._id; delete obj.__v;
    res.json({ success: true, engineer: obj });
  } catch (err) {
    console.error('[POST /api/engineers]', err.message);
    res.status(500).json({ success: false, message: 'Internal Server Error: ' + err.message });
  }
});

// ─── API: Delete Engineer ─────────────────────────────────────────────────────
app.delete('/api/engineers/:id', async (req, res) => {
  try {
    const id = req.params.id;
    await User.deleteOne({ id });
    await Contractor.deleteOne({ id });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Assign Complaint ────────────────────────────────────────────────────
app.post('/api/assign', async (req, res) => {
  try {
    const { complaintId, contractorId, reason, deadline } = req.body;
    const complaint  = await Complaint.findOne({ id: parseInt(complaintId) });
    const contractor = await Contractor.findOne({ id: parseInt(contractorId) });

    if (!complaint || !contractor) {
      const msg = `Not found: ${!complaint ? 'Complaint ' : ''}${!contractor ? 'Engineer' : ''}`;
      return res.status(404).json({ success: false, message: msg.trim() });
    }

    const isReassignment = complaint.status === 'assigned' || complaint.status === 'rejected';
    const prevEngineer   = complaint.assignedTo || null;

    complaint.status      = 'assigned';
    complaint.assignedTo  = contractor.name;
    complaint.assignedToId = contractor.id;
    if (deadline) complaint.deadline = deadline;
    if (!complaint.history) complaint.history = [];

    if (isReassignment) {
      complaint.reassignmentReason = reason || 'No reason provided';
      complaint.reassignedAt = new Date().toISOString();
      complaint.history.push({
        event: 'reassigned', from: prevEngineer,
        to: contractor.name, toId: contractor.id,
        reason: reason || 'No reason provided', timestamp: new Date().toISOString(),
      });
    } else {
      complaint.history.push({
        event: 'assigned', to: contractor.name, toId: contractor.id,
        timestamp: new Date().toISOString(),
      });
    }

    await complaint.save();
    console.log(`[STATUS] Complaint ${complaintId} assigned to ${contractor.name}`);
    res.json({ success: true, isReassignment });
  } catch (err) {
    console.error('[POST /api/assign]', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Submit Repair Proof ─────────────────────────────────────────────────
app.post('/api/resolve', upload.array('photos', 5), async (req, res) => {
  try {
    const { complaintId } = req.body;
    if (!complaintId)
      return res.status(400).json({ success: false, message: 'Complaint ID is required.' });

    const idNum = Number(complaintId);
    const complaint = await Complaint.findOne({
      id: { $in: [complaintId, idNum, String(complaintId)].filter(v => v != null && v !== '' && !Number.isNaN(v)) },
    });
    if (!complaint) return res.status(404).json({ success: false, message: 'Complaint not found' });

    if (!req.files || req.files.length === 0)
      return res.status(400).json({ success: false, message: 'Please upload at least one evidence photo.' });

    complaint.status = 'submitted';
    complaint.submittedAt = new Date().toISOString();
    complaint.resolvedPhotoUrl  = `/uploads/${req.files[0].filename}`;
    complaint.resolvedPhotoUrls = req.files.map(f => `/uploads/${f.filename}`);
    await complaint.save();
    res.json({ success: true });
  } catch (err) {
    console.error('[POST /api/resolve]', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Admin Approve Submission ───────────────────────────────────────────
app.post('/api/approve', async (req, res) => {
  try {
    const { complaintId } = req.body;
    const complaint = await Complaint.findOne({ id: parseInt(complaintId) || complaintId });
    if (!complaint) return res.status(404).json({ success: false, message: 'Complaint not found' });

    complaint.status = 'citizen_approval';
    complaint.adminApprovedAt = new Date().toISOString();
    if (!complaint.history) complaint.history = [];
    complaint.history.push({ event: 'admin_approved', by: complaint.assignedTo, timestamp: new Date().toISOString() });
    await complaint.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Citizen Approve ─────────────────────────────────────────────────────
app.post('/api/citizen-approve', async (req, res) => {
  try {
    const { complaintId } = req.body;
    const complaint = await Complaint.findOne({ id: parseInt(complaintId) || complaintId });
    if (!complaint || complaint.status !== 'citizen_approval')
      return res.status(404).json({ success: false, message: 'Complaint not found or invalid status' });

    complaint.status = 'resolved';
    complaint.resolvedAt = new Date().toISOString();
    if (!complaint.history) complaint.history = [];
    complaint.history.push({ event: 'citizen_approved', timestamp: new Date().toISOString() });
    await complaint.save();

    if (complaint.assignedToId) {
      const eng = await Contractor.findOne({ id: complaint.assignedToId });
      if (eng) {
        eng.projects = (eng.projects || 0) + 1;
        eng.credits  = Math.min(100, (eng.credits  || 0) + 5);
        await eng.save();
      }
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Citizen Reject ──────────────────────────────────────────────────────
app.post('/api/citizen-reject', async (req, res) => {
  try {
    const { complaintId, reason } = req.body;
    const complaint = await Complaint.findOne({ id: parseInt(complaintId) || complaintId });
    if (!complaint || complaint.status !== 'citizen_approval')
      return res.status(404).json({ success: false, message: 'Complaint not found or invalid status' });

    const prevEngineer   = complaint.assignedTo   || 'Unknown';
    const prevEngineerId = complaint.assignedToId || null;
    complaint.status = 'rejected';
    complaint.rejectionReason = reason || 'Citizen rejected the repair';
    complaint.rejectedAt = new Date().toISOString();
    if (!complaint.history) complaint.history = [];
    complaint.history.push({
      event: 'rejected', engineer: prevEngineer, engineerId: prevEngineerId,
      reason: complaint.rejectionReason, timestamp: new Date().toISOString(),
    });
    await complaint.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Admin Reject Submission ─────────────────────────────────────────────
app.post('/api/reject', async (req, res) => {
  try {
    const { complaintId, reason, reassignToId, deadline } = req.body;
    const complaint = await Complaint.findOne({ id: parseInt(complaintId) || complaintId });
    if (!complaint) return res.status(404).json({ success: false, message: 'Complaint not found' });

    const prevEngineer   = complaint.assignedTo   || 'Unknown';
    const prevEngineerId = complaint.assignedToId || null;
    complaint.rejectionReason = reason;
    complaint.rejectedAt = new Date().toISOString();
    if (!complaint.history) complaint.history = [];
    if (deadline) complaint.deadline = deadline;

    if (reassignToId) {
      const contractor = await Contractor.findOne({ id: parseInt(reassignToId) });
      if (contractor) {
        complaint.history.push({
          event: 'rejected_and_reassigned',
          rejectedEngineer: prevEngineer, rejectedEngineerId: prevEngineerId,
          reassignedTo: contractor.name, reassignedToId: contractor.id,
          reason: reason || 'No reason provided', deadline: deadline || null,
          timestamp: new Date().toISOString(),
        });
        complaint.assignedTo   = contractor.name;
        complaint.assignedToId = contractor.id;
        complaint.status = 'assigned';
      } else {
        complaint.status = 'rejected';
        complaint.history.push({
          event: 'rejected', engineer: prevEngineer, engineerId: prevEngineerId,
          reason: reason || 'No reason provided', timestamp: new Date().toISOString(),
        });
      }
    } else {
      complaint.status = 'rejected';
      complaint.history.push({
        event: 'rejected', engineer: prevEngineer, engineerId: prevEngineerId,
        reason: reason || 'No reason provided', timestamp: new Date().toISOString(),
      });
    }

    await complaint.save();
    res.json({ success: true });
  } catch (err) {
    console.error('[POST /api/reject]', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── API: Analyze Priority ────────────────────────────────────────────────────
app.post('/api/analyze-priority', async (req, res) => {
  try {
    const { complaintId, address, dimensions } = req.body;
    if (!address) return res.status(400).json({ success: false, message: 'Address required' });

    const complaint = complaintId
      ? (await Complaint.findOne({ id: parseInt(complaintId) || complaintId }))
      : null;

    let trafficWeight = 10, roadTypeLabel = 'Local/City Road';
    const addr = address.toLowerCase();
    if (addr.includes('nh') || addr.includes('national highway')) {
      if (addr.includes('sh') || addr.includes('state highway')) {
        trafficWeight = 30; roadTypeLabel = 'NH-SH Connector';
      } else {
        trafficWeight = 40; roadTypeLabel = 'National Highway';
      }
    } else if (addr.includes('sh') || addr.includes('state highway')) {
      trafficWeight = 25; roadTypeLabel = 'State Highway';
    }

    let volFactor = 0;
    if (dimensions) {
      const l = parseFloat(dimensions.l) || 0;
      const w = parseFloat(dimensions.w) || 0;
      const d = parseFloat(dimensions.d) || 0;
      volFactor = Math.min(40, (l * w * d / 7.5) * 40);
    }

    let rejectionCount = 0;
    if (complaint && complaint.history) {
      rejectionCount = complaint.history.filter(h =>
        h.event === 'rejected' || h.event === 'rejected_and_reassigned').length;
    }
    if (complaint && complaint.status === 'rejected' && rejectionCount === 0) rejectionCount = 1;

    const rejectionPenalty = rejectionCount * 15;
    const finalScore = Math.min(100, trafficWeight + volFactor + rejectionPenalty);

    let label = 'LOW';
    if (finalScore >= 75) label = 'CRITICAL';
    else if (finalScore >= 50) label = 'HIGH';
    else if (finalScore >= 30) label = 'MEDIUM';

    let answerText = `Priority: ${label} - ${Math.round(finalScore)}%\n\n`;
    answerText += `This pothole is located on a ${roadTypeLabel} (Traffic Weight: ${trafficWeight}/40 points). `;
    answerText += `The physical volume contributes ${Math.round(volFactor)}/40 points. `;
    if (rejectionCount > 0) answerText += `Rejection penalty: ${rejectionPenalty} points (${rejectionCount} time(s)). `;
    if (finalScore === 100) answerText += `Critical emergency status reached.`;

    if (complaint) {
      complaint.priorityAnalyzed = true;
      complaint.priorityAnswer = answerText;
      await complaint.save();
    }

    res.json({ success: true, answer: answerText });
  } catch (err) {
    console.error('[POST /api/analyze-priority]', err.message);
    res.status(500).json({ success: false, message: 'Failed to analyze priority' });
  }
});

// ─── API: Tavily Contract Search ──────────────────────────────────────────────
const TAVILY_API_KEY = process.env.TAVILY_API_KEY;

app.post('/api/tavily-search', async (req, res) => {
  const { roadName, context } = req.body;
  if (!roadName) return res.status(400).json({ success: false, message: 'Road name required' });

  if (roadName.toLowerCase().includes('selected point') || roadName.toLowerCase().includes('identifying road')) {
    return res.json({ success: true, answer: 'Please click on a specific road on the map to get contract details.' });
  }

  try {
    const fullQuery = context
      ? `Provide the EXACT contractor name, project fund allocation (in Crores), and award year for the "${roadName}" road segment in ${context}, India. Specify the managing authority (e.g., NHAI, State PWD). CRITICAL: '4L/6L/8L' means LANES, not Lakhs.`
      : `Provide the EXACT contractor name and managing authority for the "${roadName}" road project in India. CRITICAL: '4L/6L/8L' means LANES, not Lakhs.`;

    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: TAVILY_API_KEY, query: fullQuery, search_depth: 'advanced', include_answer: true, max_results: 8 }),
    });
    const data = await response.json();
    if (!data.answer && data.error) return res.status(400).json({ success: false, message: data.error });
    res.json({ success: true, answer: data.answer || 'No specific details found for this road segment.', sources: data.results });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Tavily search failed' });
  }
});

// ─── API: Tavily Route Context ────────────────────────────────────────────────
app.post('/api/tavily-route-context', async (req, res) => {
  const { query } = req.body;
  if (!query) return res.status(400).json({ success: false, message: 'Query required' });
  try {
    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY_2, query, search_depth: 'basic', include_answer: true, max_results: 3 }),
    });
    const data = await response.json();
    res.json({ success: true, answer: data.answer, results: data.results });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Tavily route analysis failed' });
  }
});

// ─── API: ORS Routing ─────────────────────────────────────────────────────────
app.post('/api/ors-route', async (req, res) => {
  const { coordinates, options } = req.body;
  if (!coordinates || coordinates.length < 2)
    return res.status(400).json({ success: false, message: 'Coordinates required' });

  const getRoute = async (useAlternatives, opts) => {
    const body = { coordinates, instructions: true, units: 'm' };
    if (useAlternatives) body.alternative_routes = { target_count: 3, share_factor: 0.6 };
    if (opts) body.options = opts;
    return fetch('https://api.openrouteservice.org/v2/directions/driving-car/geojson', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: process.env.ORS_API_KEY ? process.env.ORS_API_KEY.trim() : '' },
      body: JSON.stringify(body),
    });
  };

  try {
    let response = await getRoute(true, options);
    if (!response.ok) {
      const errData = await response.json();
      if (errData.error && errData.error.code === 2003) {
        response = await getRoute(false, options);
      } else {
        throw new Error(errData.error?.message || `ORS Error: ${response.status}`);
      }
    }
    if (!response.ok) {
      const finalErr = await response.json();
      throw new Error(finalErr.error?.message || 'Routing failed after retry');
    }
    const data = await response.json();
    res.json({ success: true, data });
  } catch (err) {
    console.error('[POST /api/ors-route]', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});
