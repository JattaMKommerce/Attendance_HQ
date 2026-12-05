const db = require('../config/db');

class HolidayController {
  async getHolidays(req, res, next) {
    try {
      const organizationId = req.user.organization_id;
      const { year, type } = req.query;
      
      let query = `
        SELECT h.id, h.name, DATE_FORMAT(h.holiday_date, '%Y-%m-%d') as holiday_date, h.description, h.type, h.location, h.is_active, h.created_at 
        FROM holidays h
        INNER JOIN (
          SELECT MIN(id) as id
          FROM holidays
          WHERE organization_id = ?
          GROUP BY holiday_date, name
        ) u ON h.id = u.id
        WHERE h.organization_id = ?
      `;
      const params = [organizationId, organizationId];

      if (year) {
        query += ` AND YEAR(h.holiday_date) = ?`;
        params.push(year);
      }
      
      if (type && type !== 'All') {
        query += ` AND h.type = ?`;
        params.push(type);
      }
      
      query += ` ORDER BY h.holiday_date ASC`;

      const [holidays] = await db.query(query, params);

      res.status(200).json({
        success: true,
        data: holidays
      });
    } catch (error) {
      next(error);
    }
  }

  async createHoliday(req, res, next) {
    try {
      const organizationId = req.user.organization_id;
      const { name, holiday_date, description, type, location, is_active } = req.body;

      if (!name || !holiday_date || !type) {
        return res.status(400).json({ success: false, message: 'Name, Date, and Type are required.' });
      }

      // One holiday per date. The same name in the same year is treated as a date correction;
      // the same name in another year (Diwali 2026 vs 2027) is a separate holiday.
      const [sameDate] = await db.query(
        'SELECT id, name FROM holidays WHERE organization_id = ? AND holiday_date = ? LIMIT 1',
        [organizationId, holiday_date]
      );
      if (sameDate.length && sameDate[0].name.trim().toLowerCase() !== String(name).trim().toLowerCase()) {
        return res.status(409).json({
          success: false,
          message: `${holiday_date} is already a holiday (${sameDate[0].name}). Edit that holiday instead.`
        });
      }
      const [sameNameYear] = sameDate.length ? [sameDate] : await db.query(
        'SELECT id FROM holidays WHERE organization_id = ? AND name = ? AND YEAR(holiday_date) = YEAR(?) LIMIT 1',
        [organizationId, name, holiday_date]
      );
      const existing = sameNameYear;

      if (existing.length > 0) {
        await db.query(`
          UPDATE holidays 
          SET name = ?, holiday_date = ?, description = ?, type = ?, location = ?, is_active = ?
          WHERE id = ? AND organization_id = ?
        `, [name, holiday_date, description || '', type, location || 'All', is_active !== false, existing[0].id, organizationId]);

        return res.status(200).json({
          success: true,
          message: 'Holiday updated successfully',
          data: { id: existing[0].id }
        });
      }

      const [result] = await db.query(`
        INSERT INTO holidays (organization_id, name, holiday_date, description, type, location, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [organizationId, name, holiday_date, description || '', type, location || 'All', is_active !== false]);

      try {
        const notificationService = require('../services/notificationService');
        await notificationService.notifyOrganization(organizationId, {
          title: `New Holiday Declared: ${name} 🌴`,
          message: `${name} has been added for ${holiday_date} (${type || 'Official'}). Check your holiday calendar.`,
          type: 'holiday',
          actionUrl: '/app/employee/leave'
        });
      } catch (notifErr) {
        console.warn('[HolidayController] Failed to notify organization of new holiday:', notifErr.message);
      }

      res.status(201).json({
        success: true,
        message: 'Holiday created successfully',
        data: { id: result.insertId }
      });
    } catch (error) {
      console.error('Create Holiday Error:', error);
      next(error);
    }
  }

  async updateHoliday(req, res, next) {
    try {
      const organizationId = req.user.organization_id;
      const { id } = req.params;
      const { name, holiday_date, description, type, location, is_active } = req.body;

      if (!name || !holiday_date || !type) {
        return res.status(400).json({ success: false, message: 'Name, Date, and Type are required.' });
      }

      // Check ownership
      const [holiday] = await db.query(`SELECT id FROM holidays WHERE id = ? AND organization_id = ?`, [id, organizationId]);
      if (holiday.length === 0) {
        return res.status(404).json({ success: false, message: 'Holiday not found' });
      }

      // Check for duplicate active holidays on the same date (excluding self)
      if (is_active !== false) {
        const [existing] = await db.query(`
          SELECT id FROM holidays 
          WHERE organization_id = ? AND holiday_date = ? AND is_active = TRUE AND id != ?
        `, [organizationId, holiday_date, id]);

        if (existing.length > 0) {
          return res.status(400).json({ success: false, message: 'Another active holiday already exists on this date.' });
        }
      }

      await db.query(`
        UPDATE holidays 
        SET name = ?, holiday_date = ?, description = ?, type = ?, location = ?, is_active = ?
        WHERE id = ? AND organization_id = ?
      `, [name, holiday_date, description || '', type, location || 'All', is_active !== false, id, organizationId]);

      try {
        const notificationService = require('../services/notificationService');
        await notificationService.notifyOrganization(organizationId, {
          title: `Holiday Schedule Updated: ${name} 🌴`,
          message: `${name} has been rescheduled or updated for ${holiday_date}. Check your holiday calendar.`,
          type: 'holiday',
          actionUrl: '/app/employee/leave'
        });
      } catch (notifErr) {
        console.warn('[HolidayController] Failed to notify organization of updated holiday:', notifErr.message);
      }

      res.status(200).json({
        success: true,
        message: 'Holiday updated successfully'
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteHoliday(req, res, next) {
    try {
      const organizationId = req.user.organization_id;
      const { id } = req.params;

      const [result] = await db.query(`
        DELETE FROM holidays WHERE id = ? AND organization_id = ?
      `, [id, organizationId]);

      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, message: 'Holiday not found' });
      }

      res.status(200).json({
        success: true,
        message: 'Holiday deleted successfully'
      });
    } catch (error) {
      next(error);
    }
  }

  async seedIndianHolidays(req, res, next) {
    try {
      const organizationId = req.user.organization_id;
      const targetYear = parseInt(req.body.year, 10) || new Date().getFullYear();

      const FIXED = [
        ['Republic Day', '01-26', 'National', 'National Holiday celebrating the Constitution of India'],
        ['Dr. B.R. Ambedkar Jayanti', '04-14', 'Gazetted', 'Birth anniversary of Dr. B.R. Ambedkar'],
        ['May Day (Labour Day)', '05-01', 'National', 'International Workers Day'],
        ['Independence Day', '08-15', 'National', 'Indian Independence Day'],
        ['Mahatma Gandhi Jayanti', '10-02', 'National', 'Birth anniversary of Father of the Nation Mahatma Gandhi'],
        ['Christmas Day', '12-25', 'Festival', 'Celebration of the birth of Jesus Christ']
      ];
      // Festivals follow the lunar calendar, so their dates change every year. Add a year here from the
      // central government list (DoP&T) when it is published; 2027 is from O.M. 12/2/2023-JCA dated 16.07.2026.
      const MOVING = {
        2026: {
          'Maha Shivratri': '02-15', 'Holi (Festival of Colors)': '03-04', 'Id-ul-Fitr (Ramzan Eid)': '03-20',
          'Mahavir Jayanti': '03-31', 'Good Friday': '04-03', 'Eid-ul-Adha (Bakrid)': '05-27', 'Muharram': '06-26',
          'Milad-un-Nabi (Id-e-Milad)': '08-26', 'Ganesh Chaturthi': '09-14', 'Dussehra (Vijay Dashami)': '10-20',
          'Diwali (Deepavali)': '11-08', 'Govardhan Puja / Bhai Dooj': '11-10', 'Guru Nanak Jayanti': '11-24'
        },
        2027: {
          'Maha Shivratri': '03-06', 'Holi (Festival of Colors)': '03-23', 'Id-ul-Fitr (Ramzan Eid)': '03-10',
          'Mahavir Jayanti': '04-19', 'Good Friday': '03-26', 'Eid-ul-Adha (Bakrid)': '05-17', 'Muharram': '06-16',
          'Milad-un-Nabi (Id-e-Milad)': '08-15', 'Ganesh Chaturthi': '09-04', 'Dussehra (Vijay Dashami)': '10-09',
          'Diwali (Deepavali)': '10-29', 'Govardhan Puja / Bhai Dooj': '10-30', 'Guru Nanak Jayanti': '11-14'
        }
      };
      const FESTIVAL_INFO = {
        'Maha Shivratri': ['Festival', 'Celebration of Lord Shiva'],
        'Holi (Festival of Colors)': ['Festival', 'Festival of Colors and Spring'],
        'Id-ul-Fitr (Ramzan Eid)': ['Festival', 'Islamic festival marking the end of Ramadan'],
        'Mahavir Jayanti': ['Gazetted', 'Birth anniversary of Lord Mahavira'],
        'Good Friday': ['Gazetted', 'Christian holiday commemorating the crucifixion of Jesus'],
        'Eid-ul-Adha (Bakrid)': ['Festival', 'Feast of the Sacrifice'],
        'Muharram': ['Gazetted', 'First month of Islamic calendar'],
        'Milad-un-Nabi (Id-e-Milad)': ['Gazetted', 'Birthday of Prophet Muhammad'],
        'Ganesh Chaturthi': ['Festival', 'Celebration of Lord Ganesha'],
        'Dussehra (Vijay Dashami)': ['Festival', 'Celebration of triumph of Good over Evil'],
        'Diwali (Deepavali)': ['Festival', 'Festival of Lights'],
        'Govardhan Puja / Bhai Dooj': ['Festival', 'Post-Diwali Festival'],
        'Guru Nanak Jayanti': ['Gazetted', 'Birth anniversary of Guru Nanak Dev Ji']
      };

      const festivals = MOVING[targetYear];
      const template = [
        ...FIXED.map(([name, md, type, desc]) => ({ name, date: `${targetYear}-${md}`, type, desc })),
        ...Object.entries(festivals || {}).map(([name, md]) => ({ name, date: `${targetYear}-${md}`, type: FESTIVAL_INFO[name][0], desc: FESTIVAL_INFO[name][1] }))
      ].sort((a, b) => a.date.localeCompare(b.date));

      let addedCount = 0;
      for (const h of template) {
        // Skip a date that already has a holiday, and a holiday already added for this year.
        const [existing] = await db.query(
          'SELECT id FROM holidays WHERE organization_id = ? AND (holiday_date = ? OR (name = ? AND YEAR(holiday_date) = ?)) LIMIT 1',
          [organizationId, h.date, h.name, targetYear]
        );
        if (existing.length === 0) {
          await db.query(
            "INSERT INTO holidays (organization_id, name, holiday_date, type, location, description, is_active) VALUES (?, ?, ?, ?, 'All', ?, 1)",
            [organizationId, h.name, h.date, h.type, h.desc]
          );
          addedCount++;
        }
      }

      if (!festivals) {
        return res.status(200).json({
          success: true,
          message: `Added ${addedCount} fixed-date national holidays for ${targetYear}. Festival dates for ${targetYear} are not loaded yet; add them from the official government list.`,
          addedCount
        });
      }

      res.status(200).json({
        success: true,
        message: `Successfully populated ${addedCount} Indian National and Festival holidays for ${targetYear}`,
        addedCount
      });
    } catch (error) {
      console.error('Seed Indian Holidays Error:', error);
      next(error);
    }
  }
}

module.exports = new HolidayController();
