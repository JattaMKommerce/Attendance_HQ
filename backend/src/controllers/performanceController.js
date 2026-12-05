const db = require('../config/db');
const notificationService = require('../services/notificationService');

/**
 * Review cycles, goals and reviews.
 * Tables store employee_id / performance_cycle_id / target_date / progress_percentage; the API keeps
 * the field names the Performance screen uses (user_id = the employee's id, cycle_id, due_date, progress).
 */
const employeeIdFrom = (src) => src.employee_id ?? src.user_id ?? null;

async function assertEmployee(organizationId, employeeId) {
  if (!employeeId) return null;
  const [[emp]] = await db.query('SELECT id FROM employees WHERE id = ? AND organization_id = ?', [employeeId, organizationId]);
  return emp || null;
}

class PerformanceController {
  // ─── Cycles ───────────────────────────────────────────────────────────────
  async getCycles(req, res, next) {
    try {
      const [rows] = await db.query(
        `SELECT pc.*,
           (SELECT COUNT(*) FROM performance_reviews pr WHERE pr.performance_cycle_id = pc.id) AS review_count,
           (SELECT COUNT(*) FROM performance_reviews pr WHERE pr.performance_cycle_id = pc.id AND pr.status = 'Completed') AS completed_count
         FROM performance_cycles pc
         WHERE pc.organization_id = ?
         ORDER BY pc.created_at DESC`,
        [req.user.organization_id]
      );
      res.json({ success: true, data: rows });
    } catch (err) { next(err); }
  }

  async createCycle(req, res, next) {
    try {
      const { name, cycle_type, start_date, end_date, description } = req.body || {};
      if (!name || !start_date || !end_date) {
        return res.status(400).json({ success: false, message: 'Name, start date and end date are required' });
      }
      if (new Date(end_date) < new Date(start_date)) {
        return res.status(400).json({ success: false, message: 'End date must be after the start date' });
      }
      const [result] = await db.query(
        `INSERT INTO performance_cycles (organization_id, name, cycle_type, start_date, end_date, description, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, 'Active', ?)`,
        [req.user.organization_id, name, cycle_type || 'Annual', start_date, end_date, description || null, req.user.id]
      );
      res.status(201).json({ success: true, message: 'Review cycle created', data: { id: result.insertId } });
    } catch (err) { next(err); }
  }

  async updateCycle(req, res, next) {
    try {
      const { name, cycle_type, start_date, end_date, description, status } = req.body || {};
      await db.query(
        `UPDATE performance_cycles SET
           name = COALESCE(?, name), cycle_type = COALESCE(?, cycle_type),
           start_date = COALESCE(?, start_date), end_date = COALESCE(?, end_date),
           description = COALESCE(?, description), status = COALESCE(?, status)
         WHERE id = ? AND organization_id = ?`,
        [name, cycle_type, start_date, end_date, description, status, req.params.id, req.user.organization_id]
      );
      res.json({ success: true, message: 'Cycle updated' });
    } catch (err) { next(err); }
  }

  // ─── Goals ────────────────────────────────────────────────────────────────
  async getGoals(req, res, next) {
    try {
      const { cycle_id, status } = req.query;
      const employeeId = employeeIdFrom(req.query);
      let query = `
        SELECT g.*, g.employee_id AS user_id, g.performance_cycle_id AS cycle_id, g.target_date AS due_date,
          g.progress_percentage AS progress, e.first_name, e.last_name, e.employee_code,
          d.name AS department_name, pc.name AS cycle_name
        FROM goals g
        LEFT JOIN employees e ON e.id = g.employee_id
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN performance_cycles pc ON pc.id = g.performance_cycle_id
        WHERE g.organization_id = ?`;
      const params = [req.user.organization_id];
      if (employeeId) { query += ' AND g.employee_id = ?'; params.push(employeeId); }
      if (cycle_id) { query += ' AND g.performance_cycle_id = ?'; params.push(cycle_id); }
      if (status) { query += ' AND g.status = ?'; params.push(status); }
      query += ' ORDER BY g.created_at DESC';
      const [rows] = await db.query(query, params);
      res.json({ success: true, data: rows });
    } catch (err) { next(err); }
  }

  async createGoal(req, res, next) {
    try {
      const organizationId = req.user.organization_id;
      const { cycle_id, title, description, target_value, unit, due_date, weight } = req.body || {};
      const emp = await assertEmployee(organizationId, employeeIdFrom(req.body || {}));
      if (!emp || !title) return res.status(400).json({ success: false, message: 'Employee and goal title are required' });

      const [result] = await db.query(
        `INSERT INTO goals (organization_id, employee_id, performance_cycle_id, title, description, target_value, unit,
           target_date, weight, status, progress_percentage, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 0, ?)`,
        [organizationId, emp.id, cycle_id || null, title, description || null, target_value || null, unit || null,
          due_date || null, weight || 1, req.user.id]
      );
      await notificationService.notifyEmployee(emp.id, {
        title: 'New goal assigned',
        message: `"${title}"${due_date ? ` (due ${due_date})` : ''} was added to your goals.`,
        type: 'performance',
        actionUrl: '/app/employee/dashboard'
      });
      res.status(201).json({ success: true, message: 'Goal created', data: { id: result.insertId } });
    } catch (err) { next(err); }
  }

  async updateGoal(req, res, next) {
    try {
      const { title, description, target_value, current_value, status, due_date, weight } = req.body || {};
      const progress = req.body?.progress === undefined ? null : Math.max(0, Math.min(100, Number(req.body.progress) || 0));
      await db.query(
        `UPDATE goals SET
           title = COALESCE(?, title), description = COALESCE(?, description),
           target_value = COALESCE(?, target_value), current_value = COALESCE(?, current_value),
           progress_percentage = COALESCE(?, progress_percentage), status = COALESCE(?, status),
           target_date = COALESCE(?, target_date), weight = COALESCE(?, weight)
         WHERE id = ? AND organization_id = ?`,
        [title, description, target_value, current_value, progress, status, due_date, weight, req.params.id, req.user.organization_id]
      );
      res.json({ success: true, message: 'Goal updated' });
    } catch (err) { next(err); }
  }

  // ─── Reviews ──────────────────────────────────────────────────────────────
  async getReviews(req, res, next) {
    try {
      const { cycle_id, reviewer_id, status } = req.query;
      const employeeId = employeeIdFrom(req.query);
      let query = `
        SELECT pr.*, pr.employee_id AS user_id, pr.performance_cycle_id AS cycle_id,
          e.first_name AS employee_first, e.last_name AS employee_last, e.employee_code,
          d.name AS department_name, ru.first_name AS reviewer_first, ru.last_name AS reviewer_last,
          pc.name AS cycle_name
        FROM performance_reviews pr
        LEFT JOIN employees e ON e.id = pr.employee_id
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN users ru ON ru.id = pr.reviewer_id
        LEFT JOIN performance_cycles pc ON pc.id = pr.performance_cycle_id
        WHERE pr.organization_id = ?`;
      const params = [req.user.organization_id];
      if (cycle_id) { query += ' AND pr.performance_cycle_id = ?'; params.push(cycle_id); }
      if (employeeId) { query += ' AND pr.employee_id = ?'; params.push(employeeId); }
      if (reviewer_id) { query += ' AND pr.reviewer_id = ?'; params.push(reviewer_id); }
      if (status) { query += ' AND pr.status = ?'; params.push(status); }
      query += ' ORDER BY pr.created_at DESC';
      const [rows] = await db.query(query, params);
      res.json({ success: true, data: rows });
    } catch (err) { next(err); }
  }

  async createReview(req, res, next) {
    try {
      const organizationId = req.user.organization_id;
      const { cycle_id, reviewer_id, review_type, due_date } = req.body || {};
      const emp = await assertEmployee(organizationId, employeeIdFrom(req.body || {}));
      if (!emp) return res.status(400).json({ success: false, message: 'Employee is required' });
      const [result] = await db.query(
        `INSERT INTO performance_reviews
           (organization_id, performance_cycle_id, employee_id, reviewer_id, review_type, due_date, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?)`,
        [organizationId, cycle_id || null, emp.id, reviewer_id || req.user.id, review_type || 'Manager Review', due_date || null, req.user.id]
      );
      res.status(201).json({ success: true, message: 'Review created', data: { id: result.insertId } });
    } catch (err) { next(err); }
  }

  async submitReview(req, res, next) {
    try {
      const organizationId = req.user.organization_id;
      const { id } = req.params;
      const { overall_rating, strengths, improvements, comments, competencies, goals_rating } = req.body || {};
      const [[review]] = await db.query('SELECT id, employee_id FROM performance_reviews WHERE id = ? AND organization_id = ?', [id, organizationId]);
      if (!review) return res.status(404).json({ success: false, message: 'Review not found' });

      await db.query(
        `UPDATE performance_reviews SET overall_rating = ?, strengths = ?, improvements = ?, comments = ?,
           goals_rating = ?, status = 'Completed', submitted_at = NOW()
         WHERE id = ? AND organization_id = ?`,
        [overall_rating || null, strengths || null, improvements || null, comments || null, goals_rating || null, id, organizationId]
      );
      if (Array.isArray(competencies)) {
        for (const comp of competencies) {
          if (!comp?.name) continue;
          await db.query(
            `INSERT INTO review_competencies (review_id, competency_name, rating, comments) VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE rating = VALUES(rating), comments = VALUES(comments)`,
            [id, comp.name, comp.rating || null, comp.comments || null]
          );
        }
      }
      await notificationService.notifyEmployee(review.employee_id, {
        title: 'Performance review completed',
        message: `Your performance review has been submitted${overall_rating ? ` with an overall rating of ${overall_rating}` : ''}.`,
        type: 'performance',
        actionUrl: '/app/employee/dashboard'
      });
      res.json({ success: true, message: 'Review submitted' });
    } catch (err) { next(err); }
  }

  // ─── Stats ────────────────────────────────────────────────────────────────
  async getPerformanceStats(req, res, next) {
    try {
      const organizationId = req.user.organization_id;
      const [[cycles]] = await db.query('SELECT COUNT(*) AS total FROM performance_cycles WHERE organization_id = ?', [organizationId]);
      const [[goals]] = await db.query(
        `SELECT COUNT(*) AS total, COALESCE(SUM(status = 'Completed'), 0) AS completed,
           COALESCE(SUM(status = 'Active'), 0) AS active, AVG(progress_percentage) AS avg_progress
         FROM goals WHERE organization_id = ?`,
        [organizationId]
      );
      const [[reviews]] = await db.query(
        `SELECT COUNT(*) AS total, COALESCE(SUM(status = 'Completed'), 0) AS completed,
           COALESCE(SUM(status = 'Pending'), 0) AS pending, AVG(overall_rating) AS avg_rating
         FROM performance_reviews WHERE organization_id = ?`,
        [organizationId]
      );
      const [deptStats] = await db.query(
        `SELECT d.name AS department, COUNT(DISTINCT e.id) AS employees, AVG(pr.overall_rating) AS avg_rating,
           COUNT(pr.id) AS review_count, COALESCE(SUM(pr.status = 'Completed'), 0) AS completed_reviews
         FROM departments d
         JOIN employees e ON e.department_id = d.id
         LEFT JOIN performance_reviews pr ON pr.employee_id = e.id
         WHERE d.organization_id = ?
         GROUP BY d.id, d.name
         ORDER BY avg_rating DESC`,
        [organizationId]
      );
      res.json({ success: true, data: { cycles: cycles.total, goals, reviews, deptStats } });
    } catch (err) { next(err); }
  }
}

module.exports = new PerformanceController();
