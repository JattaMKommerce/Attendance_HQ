const db = require('../config/db');
const { uploadPathFromUrl } = require('../config/paths');
const path = require('path');
const fs = require('fs');

exports.downloadDocument = async (req, res) => {
  try {
    const documentId = req.params.id;
    const organizationId = req.user?.organization_id || req.user?.organizationId;
    const userId = req.user?.id;

    if (!organizationId) {
      return res.status(401).json({ success: false, message: 'Organization context missing' });
    }

    // Safely normalize user roles array
    const userRoles = Array.isArray(req.user?.roles) 
      ? req.user.roles 
      : (req.user?.role ? [req.user.role] : []);

    // Find the document within the tenant boundary
    const [docs] = await db.query(
      `SELECT d.*, e.user_id as employee_user_id 
       FROM documents d
       LEFT JOIN employees e ON d.employee_id = e.id
       WHERE d.id = ? AND d.organization_id = ?`,
      [documentId, organizationId]
    );

    if (docs.length === 0) {
      return res.status(404).json({ success: false, message: 'Document not found' });
    }

    const doc = docs[0];

    // RBAC: Check if the user is authorized to view this document
    let isAuthorized = false;
    
    // 1. HR or Admin can view all documents in their organization
    const isAdminOrHr = userRoles.some(r => 
      ['ORG_ADMIN', 'HR_ADMIN', 'ADMIN', 'SUPER_ADMIN', 1, 2, '1', '2'].includes(r)
    );
    if (isAdminOrHr) {
      isAuthorized = true;
    } 
    // 2. The employee who owns the document can view it
    else if (doc.employee_user_id && doc.employee_user_id === userId) {
      isAuthorized = true;
    } else if (req.user?.employee_id && doc.employee_id === req.user.employee_id) {
      isAuthorized = true;
    }
    
    // 3. Check explicit access grants in document_access table
    if (!isAuthorized) {
      const [access] = await db.query(
        `SELECT da.can_view FROM document_access da
         LEFT JOIN employees e ON da.employee_id = e.id
         WHERE da.document_id = ? AND (e.user_id = ? OR da.employee_id = ?)`,
        [documentId, userId, req.user?.employee_id || 0]
      );
      if (access.length > 0 && access[0].can_view) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return res.status(403).json({ success: false, message: 'Unauthorized to view this document' });
    }

    // Only files inside the uploads folder (no directory traversal)
    const filePath = uploadPathFromUrl(doc.file_url);

    if (!filePath) {
      return res.status(403).json({ success: false, message: 'Invalid document file path' });
    }
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'File not found on server' });
    }

    res.sendFile(filePath);
  } catch (error) {
    console.error('Download document error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getDocuments = async (req, res) => {
  try {
    const organizationId = req.user.organization_id;
    const { employee_id, category, search } = req.query;
    let query = `
      SELECT d.*, u.first_name, u.last_name, e.employee_code, e.id as employee_db_id
      FROM documents d
      LEFT JOIN employees e ON d.employee_id = e.id
      LEFT JOIN users u ON e.user_id = u.id
      WHERE d.organization_id = ?
    `;
    const params = [organizationId];
    if (employee_id) { query += ` AND e.user_id = ?`; params.push(employee_id); }
    if (category) { query += ` AND d.document_type = ?`; params.push(category); }
    if (search) {
      query += ` AND (d.title LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    query += ` ORDER BY d.created_at DESC`;
    const [rows] = await db.query(query, params);
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.uploadDocument = async (req, res) => {
  try {
    const organizationId = req.user.organization_id;
    const { employee_id, title, document_type, description, expiry_date } = req.body;
    
    if (!req.file) return res.status(400).json({ success: false, message: 'File is required' });

    // Resolve employee DB id from user id
    let employeeDbId = null;
    if (employee_id) {
      // Accept either the employee's id or their login (user) id.
      const [emp] = await db.query(
        'SELECT id FROM employees WHERE organization_id = ? AND (id = ? OR user_id = ?) ORDER BY id = ? DESC LIMIT 1',
        [organizationId, employee_id, employee_id, employee_id]
      );
      if (emp.length) employeeDbId = emp[0].id;
    }

    const fileUrl = `/uploads/documents/${req.file.filename}`;
    const [result] = await db.query(`
      INSERT INTO documents (organization_id, employee_id, title, document_type, description, file_url, expiry_date, uploaded_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [organizationId, employeeDbId || null, title || req.file.originalname, document_type || 'Other',
        description || null, fileUrl, expiry_date || null, req.user.id]);

    res.status(201).json({ success: true, message: 'Document uploaded', data: { id: result.insertId, file_url: fileUrl } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteDocument = async (req, res) => {
  try {
    const organizationId = req.user.organization_id;
    const { id } = req.params;
    const [docs] = await db.query(`SELECT file_url FROM documents WHERE id = ? AND organization_id = ?`, [id, organizationId]);
    if (!docs.length) return res.status(404).json({ success: false, message: 'Document not found' });
    // Optionally remove file from disk
    try {
      const filePath = uploadPathFromUrl(docs[0].file_url);
      if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch (e) {}
    await db.query(`DELETE FROM documents WHERE id = ? AND organization_id = ?`, [id, organizationId]);
    res.json({ success: true, message: 'Document deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
