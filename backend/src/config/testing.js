/**
 * Company testing phase. Several people test the HRMS with shared admin logins, which are shown on
 * the sign-in page; the web app asks each person's name so the activity log shows who did what.
 *
 * Before real use: set SHARED_TEST_LOGINS=false on the server (stops creating these accounts),
 * build the web app with VITE_SHOW_TEST_ACCOUNTS=false (hides them on the sign-in page), and
 * deactivate or re-password admin1@ and admin2@ in the HRMS.
 */
const SHARED_LOGINS = [
  { email: 'admin1@jattamkommerce.com', password: 'admin123', firstName: 'Admin', lastName: 'One' },
  { email: 'admin2@jattamkommerce.com', password: 'admin123', firstName: 'Admin', lastName: 'Two' }
];

const sharedLoginsEnabled = () => process.env.SHARED_TEST_LOGINS !== 'false';

module.exports = { SHARED_LOGINS, sharedLoginsEnabled };
