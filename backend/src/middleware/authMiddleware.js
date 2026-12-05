const { verifyAccessToken } = require('../utils/tokenUtils');
const db = require('../config/db');

// Signed-in context per user (status, roles, permissions, employee link), cached briefly so a busy
// server does not run the same 5-7 queries on every request. A role change or deactivation takes
// effect within AUTH_CACHE_TTL_MS (default 60 s); call invalidateAuthCache(userId) to apply it at once.
const AUTH_CACHE_TTL_MS = parseInt(process.env.AUTH_CACHE_TTL_MS || '60000', 10);
const AUTH_CACHE_MAX = 50000;
const authCache = new Map();
const PASSWORD_CHANGE_ALLOWED = /\/(employee\/change-password|auth\/me|auth\/logout)\/?$/;

let firstOrg = null;
async function defaultOrgId() {
  if (!firstOrg) {
    const [rows] = await db.execute('SELECT id FROM organizations ORDER BY id ASC LIMIT 1');
    firstOrg = rows.length ? rows[0].id : 1;
  }
  return firstOrg;
}

function invalidateAuthCache(userId) {
  if (userId === undefined) authCache.clear();
  else authCache.delete(Number(userId));
}

async function loadAuthContext(userId, email) {
  let users;
  try {
    [users] = await db.execute('SELECT id, organization_id, status, must_change_password FROM users WHERE id = ?', [userId]);
  } catch (err) {
    if (err.code !== 'ER_BAD_FIELD_ERROR') throw err; // before the migration adds the column
    [users] = await db.execute('SELECT id, organization_id, status FROM users WHERE id = ?', [userId]);
  }
  if (users.length === 0) return null;
  const user = users[0];

  const [roles] = await db.execute(
    'SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?',
    [user.id]
  );
  const [rolePermissions] = await db.execute(
    `SELECT p.name FROM permissions p
     JOIN role_permissions rp ON p.id = rp.permission_id
     JOIN user_roles ur ON rp.role_id = ur.role_id
     WHERE ur.user_id = ?`,
    [user.id]
  );
  const [userDirectPermissions] = await db.execute(
    'SELECT p.name FROM permissions p JOIN user_permissions up ON p.id = up.permission_id WHERE up.user_id = ?',
    [user.id]
  );

  let [empRes] = await db.execute('SELECT id, organization_id FROM employees WHERE user_id = ? LIMIT 1', [user.id]);
  let employeeId = empRes.length > 0 ? empRes[0].id : null;
  if (!employeeId && user.organization_id && email) {
    // Link the employee record with the same email, if it is not linked to anyone yet
    const [byEmail] = await db.execute(
      'SELECT id FROM employees WHERE email = ? AND organization_id = ? AND user_id IS NULL LIMIT 1',
      [email, user.organization_id]
    );
    if (byEmail.length > 0) {
      employeeId = byEmail[0].id;
      await db.execute('UPDATE employees SET user_id = ? WHERE id = ?', [user.id, employeeId]);
    }
  }

  return {
    id: user.id,
    status: user.status,
    must_change_password: Boolean(user.must_change_password),
    organization_id: user.organization_id || (empRes[0] && empRes[0].organization_id) || null,
    employee_id: employeeId,
    roles: Array.from(new Set(roles.map(r => r.name))),
    permissions: Array.from(new Set([...rolePermissions.map(p => p.name), ...userDirectPermissions.map(p => p.name)]))
  };
}

// Authenticate user by verifying JWT
const authenticate = async (req, res, next) => {
  try {
    let token;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else if (req.query.token) {
      token = req.query.token;
    }
    if (!token) {
      return res.status(401).json({ success: false, message: 'Authentication required. No token provided.' });
    }

    const decoded = verifyAccessToken(token);
    if (!decoded) {
      return res.status(401).json({ success: false, message: 'Invalid or expired access token.' });
    }

    const key = Number(decoded.id);
    let entry = authCache.get(key);
    if (!entry || entry.expires < Date.now()) {
      const ctx = await loadAuthContext(decoded.id, decoded.email);
      entry = { ctx, expires: Date.now() + AUTH_CACHE_TTL_MS };
      if (authCache.size >= AUTH_CACHE_MAX) authCache.delete(authCache.keys().next().value);
      authCache.set(key, entry);
    }
    const ctx = entry.ctx;
    if (!ctx) {
      return res.status(401).json({ success: false, message: 'User not found.' });
    }
    if (ctx.status !== 'active') {
      return res.status(403).json({ success: false, message: 'User account is not active.' });
    }
    // Signed in with an HR-generated temporary password: nothing else works until they set their own.
    if (ctx.must_change_password && !PASSWORD_CHANGE_ALLOWED.test(req.originalUrl.split('?')[0])) {
      return res.status(403).json({
        success: false,
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'Please create your own password to continue.'
      });
    }

    // Users always act inside their own organisation. Only a platform super admin may pick another
    // organisation (X-Organization-Id), so one company can never read another company's data.
    let orgId = ctx.organization_id;
    const requestedOrg = req.headers['x-organization-id'] || req.query.organization_id;
    if (requestedOrg && ctx.roles.includes('SUPER_ADMIN')) orgId = parseInt(requestedOrg, 10) || orgId;
    if (!orgId) {
      if (!ctx.roles.includes('SUPER_ADMIN')) {
        return res.status(403).json({ success: false, message: 'Your account is not linked to an organization. Please contact HR.' });
      }
      orgId = await defaultOrgId();
    }

    req.user = {
      id: ctx.id,
      organization_id: orgId,
      employee_id: ctx.employee_id,
      roles: [...ctx.roles],
      permissions: [...ctx.permissions]
    };
    next();
  } catch (error) {
    next(error);
  }
};

// Authorize by Role
const authorizeRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Not authenticated.' });
    }

    const hasRole = req.user.roles.some(role => allowedRoles.includes(role));
    if (!hasRole) {
      return res.status(403).json({ success: false, message: 'Forbidden. Required role not found.' });
    }

    next();
  };
};

// Authorize by Permission
const authorizePermission = (requiredPermission) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Not authenticated.' });
    }

    if (
      req.user.roles.includes('SUPER_ADMIN') || 
      req.user.roles.includes('ORG_ADMIN') || 
      req.user.roles.includes('HR_ADMIN') || 
      req.user.roles.includes('ADMIN') ||
      req.user.roles.includes('HR')
    ) {
       return next();
    }

    const hasPermission = req.user.permissions.includes(requiredPermission);
    if (!hasPermission) {
      return res.status(403).json({ success: false, message: 'Forbidden. Required permission not found.' });
    }

    next();
  };
};

// Validate request body middleware helper
const validateRequest = (schema) => {
    return (req, res, next) => {
       // Placeholder for actual validation logic (e.g., Joi or express-validator)
       // This will be implemented inside the controller for now, or using a library if added later.
       next();
    }
}

module.exports = {
  invalidateAuthCache,
  authenticate,
  authorizeRole,
  authorizePermission,
  validateRequest
};
