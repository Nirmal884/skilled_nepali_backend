// Sends Kaamdaar emails. The content lives in src/emails/templates.js.
//
// Two kinds of sends:
//   - Ones the user is waiting for (reset code, verification link) throw on failure,
//     so the caller can tell the user to try again.
//   - Notifications (welcome, admin alerts, job status) only log a failure: the action
//     that triggered them has already succeeded and must not fail because of email.
const transporter = require("../utils/mailer");
const templates = require("../emails/templates");

const from = (label = "Kaamdaar") => `"${label}" <${process.env.EMAIL_USER}>`;

const send = async (to, { subject, html, text }, label) => {
    await transporter.sendMail({ from: from(label), to, subject, html, text });
};

const notify = async (to, message, label) => {
    try {
        await send(to, message, label);
    } catch (error) {
        console.error(`Email "${message.subject}" could not be sent:`, error.message);
    }
};

// --- Sends the user is waiting for (throw on failure)
const sendOtpEmail = (email, otp) => send(email, templates.passwordResetCode({ otp }));

const sendEmailVerification = (email, { fullName, link, expiresInHours }) =>
    send(email, templates.emailVerification({ fullName, link, expiresInHours }));

// --- Notifications (never throw)
const sendPasswordResetConfirmationEmail = (email) => notify(email, templates.passwordChanged());

// Jobseekers get this after confirming their email; employers and training centres at sign-up.
const sendAccountCreationConfirmationEmail = (fullName, email, role) =>
    notify(email, templates.welcome({ fullName, email, role }));

const sendMailToAdminWhenNewUserCreated = async (user) => {
    const adminEmail = process.env.ADMIN_EMAIL;
    if (!adminEmail) {
        console.warn("ADMIN_EMAIL is not set. Skipping the new-user email to the admin.");
        return;
    }
    await notify(adminEmail, templates.adminNewUser(user), "Kaamdaar Alerts");
};

const sendEmailToAdminOnJobPosting = async (employerEmail, jobTitle, companyName, employerName) => {
    const adminEmail = process.env.ADMIN_EMAIL;
    if (!adminEmail) {
        console.warn("ADMIN_EMAIL is not set. Skipping the new-job email to the admin.");
        return;
    }
    await notify(adminEmail, templates.adminNewJob({ employerEmail, jobTitle, companyName, employerName }), "Kaamdaar Alerts");
};

const sendJobCreationMailToEmployer = (email, jobTitle, companyName = "", employerName = "") =>
    notify(email, templates.employerJobSubmitted({ jobTitle, companyName, employerName }));

const sendAdminJobApprovalMail = (status, email, jobTitle, companyName = "", employerName = "") =>
    notify(email, templates.employerJobReviewed({ status, jobTitle, companyName, employerName }));

module.exports = {
    sendOtpEmail,
    sendEmailVerification,
    sendPasswordResetConfirmationEmail,
    sendAccountCreationConfirmationEmail,
    sendMailToAdminWhenNewUserCreated,
    sendEmailToAdminOnJobPosting,
    sendJobCreationMailToEmployer,
    sendAdminJobApprovalMail,
};
