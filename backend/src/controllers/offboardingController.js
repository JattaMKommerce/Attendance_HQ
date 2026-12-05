const db = require('../config/db');
const notificationService = require('../services/notificationService');

const CHECKLIST_TEMPLATE = [
  { id: 'resignation',    label: 'Resignation Letter Received',          category: 'Documentation' },
  { id: 'exit_interview', label: 'Exit Interview Scheduled',             category: 'Documentation' },
  { id: 'kt',             label: 'Knowledge Transfer Completed',         category: 'Knowledge' },
  { id: 'assets',         label: 'Company Assets Returned',              category: 'Assets' },
  { id: 'access',         label: 'System Access Revoked',                category: 'IT & Security' },
  { id: 'email',          label: 'Official Email Deactivated',           category: 'IT & Security' },
  { id: 'payroll',        label: 'Final Payroll Processed',              category: 'Finance' },
  { id: 'pf',             label: 'PF / Gratuity Settlement',             category: 'Finance' },
  { id: 'relieving',      label: 'Relieving / Experience Letter Issued', category: 'Documentation' },
  { id: 'noc',            label: 'NOC / Clearance Certificate Issued',   category: 'Documentation' }
];

const parseChecklist = (value) => (typeof value === 'string' ? JSON.parse(value) : (value || []));

/**
 * Exit process for an employee. The Offboarding screen sends the employee's id as `user_id`;
 * it is stored as employee_id.
 */
class OffboardingController {
  async getOffboardingRecords(req, res, next) {
    try {
      const { search } = req.query;
      let query = `
        SELECT ob.*, ob.employee_id AS user_id, e.first_name, e.last_name, e.employee_code,
          d.name AS department_name, deg.name AS designation_name
        FROM offboarding ob
        JOIN employees e ON e.id = ob.employee_id
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN designations deg ON deg.id = e.designation_id
        WHERE ob.organization_id = ?`;
      const params = [req.user.organization_id];
      if (search) {
        query += ' AND (e.first_name LIKE ? OR e.last_name LIKE ? OR e.employee_code LIKE ?)';
        params.push(`%${search}%`, `%${search}%`, `%${search}%`);
      }
      query += ' ORDER BY ob.created_at DESC';
      const [rows] = await db.query(query, params);
      res.json({ success: true, data: rows.map(r => ({ ...r, checklist: parseChecklist(r.checklist) })) });
    } catch (err) { next(err); }
  }

  async createOffboarding(req, res, next) {
    try {
      const organizationId = req.user.organization_id;
      const { type, reason, notice_date, last_working_date, notes } = req.body || {};
      const employeeId = req.body?.employee_id || req.body?.user_id;
      if (!employeeId || !last_working_date) {
        return res.status(400).json({ success: false, message: 'Employee and last working date are required' });
      }
      const [[emp]] = await db.query('SELECT id FROM employees WHERE id = ? AND organization_id = ?', [employeeId, organizationId]);
      if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' });

      const [[existing]] = await db.query(
        "SELECT id FROM offboarding WHERE employee_id = ? AND organization_id = ? AND status <> 'Completed'",
        [emp.id, organizationId]
      );
      if (existing) return res.status(400).json({ success: false, message: 'Active offboarding already exists for this employee' });

      const checklist = CHECKLIST_TEMPLATE.map(item => ({ ...item, done: false, done_at: null }));
      const [result] = await db.query(
        `INSERT INTO offboarding (organization_id, employee_id, type, reason, notice_date, last_working_date, notes, status, checklist, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'In Progress', ?, ?)`,
        [organizationId, emp.id, type || 'Resignation', reason || null, notice_date || null, last_working_date,
          notes || null, JSON.stringify(checklist), req.user.id]
      );

      await notificationService.notifyEmployee(emp.id, {
        title: 'Offboarding started',
        message: `Your offboarding (${type || 'Resignation'}) has started. Last working day: ${last_working_date}. HR will guide you through the clearance checklist.`,
        type: 'offboarding',
        actionUrl: '/app/employee/profile'
      });
      res.status(201).json({ success: true, message: 'Offboarding initiated', data: { id: result.insertId } });
    } catch (err) { next(err); }
  }

  async updateChecklist(req, res, next) {
    try {
      const organizationId = req.user.organization_id;
      const { id } = req.params;
      const { item_id, done } = req.body || {};
      if (!item_id) return res.status(400).json({ success: false, message: 'item_id is required' });
      const [[record]] = await db.query('SELECT id, checklist, employee_id FROM offboarding WHERE id = ? AND organization_id = ?', [id, organizationId]);
      if (!record) return res.status(404).json({ success: false, message: 'Record not found' });

      const checklist = parseChecklist(record.checklist);
      const item = checklist.find(i => i.id === item_id);
      if (!item) return res.status(404).json({ success: false, message: 'Checklist item not found' });
      item.done = Boolean(done);
      item.done_at = done ? new Date().toISOString() : null;
      const allDone = checklist.every(i => i.done);

      await db.query(
        'UPDATE offboarding SET checklist = ?, status = ? WHERE id = ? AND organization_id = ?',
        [JSON.stringify(checklist), allDone ? 'Completed' : 'In Progress', id, organizationId]
      );
      if (done) {
        await notificationService.notifyEmployee(record.employee_id, {
          title: `Offboarding: ${item.label}`,
          message: allDone
            ? 'All clearance items are complete. Your offboarding is done. Thank you for your time with us.'
            : `HR marked "${item.label}" as complete.`,
          type: 'offboarding',
          actionUrl: '/app/employee/profile'
        });
      }
      res.json({ success: true, message: 'Checklist updated', allDone });
    } catch (err) { next(err); }
  }

  async deleteOffboarding(req, res, next) {
    try {
      await db.query('DELETE FROM offboarding WHERE id = ? AND organization_id = ?', [req.params.id, req.user.organization_id]);
      res.json({ success: true, message: 'Record deleted' });
    } catch (err) { next(err); }
  }

  async getOffboardingStats(req, res, next) {
    try {
      const [[stats]] = await db.query(
        `SELECT COUNT(*) AS total,
           COALESCE(SUM(status = 'In Progress'), 0) AS in_progress,
           COALESCE(SUM(status = 'Completed'), 0) AS completed,
           COALESCE(SUM(status = 'Not Started'), 0) AS not_started
         FROM offboarding WHERE organization_id = ?`,
        [req.user.organization_id]
      );
      res.json({ success: true, data: stats });
    } catch (err) { next(err); }
  }
}

module.exports = new OffboardingController();
