-- ============================================================
-- Schema 22: Offboarding table + asset_type column additions
-- ============================================================

-- Offboarding records table
CREATE TABLE IF NOT EXISTS offboarding (
  id INT AUTO_INCREMENT PRIMARY KEY,
  organization_id INT NOT NULL,
  user_id INT NOT NULL,
  type ENUM('Resignation','Termination','Retirement','Contract End','Layoff') NOT NULL DEFAULT 'Resignation',
  reason VARCHAR(255),
  notice_date DATE,
  last_working_date DATE NOT NULL,
  notes TEXT,
  status ENUM('Not Started','In Progress','Completed') NOT NULL DEFAULT 'In Progress',
  checklist JSON,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Add missing columns to assets table if not present
ALTER TABLE assets
  ADD COLUMN IF NOT EXISTS asset_type VARCHAR(50) DEFAULT 'Other',
  ADD COLUMN IF NOT EXISTS asset_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS serial_no VARCHAR(100),
  ADD COLUMN IF NOT EXISTS asset_tag VARCHAR(100),
  ADD COLUMN IF NOT EXISTS condition_status VARCHAR(50) DEFAULT 'Good',
  ADD COLUMN IF NOT EXISTS purchase_date DATE,
  ADD COLUMN IF NOT EXISTS purchase_cost DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS vendor VARCHAR(255),
  ADD COLUMN IF NOT EXISTS warranty_expiry DATE,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS assigned_to_user_id INT,
  ADD COLUMN IF NOT EXISTS assigned_date DATE,
  ADD COLUMN IF NOT EXISTS created_by INT;

-- Ensure candidates table has needed columns
ALTER TABLE candidates
  ADD COLUMN IF NOT EXISTS organization_id INT,
  ADD COLUMN IF NOT EXISTS name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS email VARCHAR(255),
  ADD COLUMN IF NOT EXISTS phone VARCHAR(30),
  ADD COLUMN IF NOT EXISTS current_company VARCHAR(255),
  ADD COLUMN IF NOT EXISTS `current_role` VARCHAR(255),
  ADD COLUMN IF NOT EXISTS experience_years DECIMAL(4,1),
  ADD COLUMN IF NOT EXISTS expected_salary DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS source VARCHAR(100) DEFAULT 'Direct',
  ADD COLUMN IF NOT EXISTS stage VARCHAR(50) DEFAULT 'Sourced',
  ADD COLUMN IF NOT EXISTS rating TINYINT DEFAULT 3,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS created_by INT;

-- Ensure interviews table has needed columns  
ALTER TABLE interviews
  ADD COLUMN IF NOT EXISTS organization_id INT,
  ADD COLUMN IF NOT EXISTS interview_type VARCHAR(50) DEFAULT 'In-Person',
  ADD COLUMN IF NOT EXISTS interviewer_user_id INT,
  ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'Scheduled',
  ADD COLUMN IF NOT EXISTS feedback TEXT,
  ADD COLUMN IF NOT EXISTS rating TINYINT;

-- Ensure performance_reviews has submitted_at
ALTER TABLE performance_reviews
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMP;

-- Ensure review_competencies has duplicate key prevention
ALTER TABLE review_competencies
  ADD COLUMN IF NOT EXISTS competency_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS rating TINYINT,
  ADD COLUMN IF NOT EXISTS comments TEXT;

-- Payroll runs table (if not exists)
CREATE TABLE IF NOT EXISTS payroll_runs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  organization_id INT NOT NULL,
  run_month VARCHAR(20) NOT NULL,
  run_year VARCHAR(10) NOT NULL,
  status VARCHAR(50) DEFAULT 'Draft',
  total_gross DECIMAL(15,2) DEFAULT 0,
  total_net DECIMAL(15,2) DEFAULT 0,
  processed_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Payslips table (if not exists)
CREATE TABLE IF NOT EXISTS payslips (
  id INT AUTO_INCREMENT PRIMARY KEY,
  payroll_run_id INT NOT NULL,
  user_id INT NOT NULL,
  organization_id INT NOT NULL,
  payable_days INT DEFAULT 0,
  gross_pay DECIMAL(12,2) DEFAULT 0,
  deductions DECIMAL(12,2) DEFAULT 0,
  net_pay DECIMAL(12,2) DEFAULT 0,
  status VARCHAR(50) DEFAULT 'Pending',
  breakdown JSON,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
