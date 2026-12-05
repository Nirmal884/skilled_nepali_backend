// Every email Kaamdaar sends. Each template returns { subject, html, text }.
// `text` is the plain-text version, for clients that do not show HTML and for spam filters.
const {
    BRAND, urls, esc, formatRole, formatDate,
    heading, paragraph, button, linkFallback, details, callout, pill, steps, codeBox,
    renderEmail,
} = require("./layout");

const firstName = (fullName, fallback = "there") => {
    const name = String(fullName || "").trim();
    return name ? name.split(/\s+/)[0] : fallback;
};

const NOT_YOU = "If you didn't create a Kaamdaar account, you can ignore this email.";

// --- Jobseeker sign-up: confirm the email address.
const emailVerification = ({ fullName, link, expiresInHours }) => {
    const name = firstName(fullName);
    const subject = "Confirm your email to activate your Kaamdaar account";
    const body = [
        heading(`Confirm your email, ${esc(name)}`),
        paragraph("Thanks for joining Kaamdaar. Confirm this is your email address and your account is ready: you can sign in, finish your profile and start applying for jobs."),
        button(link, "Confirm my email"),
        callout(`This link works for <strong>${expiresInHours} hours</strong> and can be used once. If it has expired, sign in and we'll send you a new one.`),
        linkFallback(link),
    ].join("");
    return {
        subject,
        html: renderEmail({ title: subject, preheader: "One click and your account is ready.", body, footerNote: NOT_YOU }),
        text: `Hi ${name},

Thanks for joining Kaamdaar. Confirm your email address to activate your account:

${link}

This link works for ${expiresInHours} hours and can be used once. If it has expired, sign in and we'll send you a new one.

${NOT_YOU}`,
    };
};

// --- Welcome. Sent to jobseekers once their email is confirmed,
// and to employers and training centres when they sign up.
const ROLE_WELCOME = {
    JOBSEEKER: {
        intro: "Your email is confirmed and your account is active.",
        steps: [
            ["Complete your profile", "Add your experience, education and skills. Employers look at complete profiles first."],
            ["Upload your CV", "A recent CV lets you apply in one click."],
            ["Apply for jobs", "Browse verified jobs in the Gulf and apply directly to employers."],
        ],
        cta: "Find jobs",
        path: "/jobs",
    },
    EMPLOYER: {
        intro: "Your employer account has been created. Before you can post jobs and contact candidates, our team checks your company.",
        steps: [
            ["Upload your business document", "Your company registration lets us approve your account. Upload it from your dashboard."],
            ["Our team reviews your account", "You can sign in and set up your company profile while you wait."],
            ["Post jobs and hire", "Once approved, post vacancies and review applications from skilled Nepali workers."],
        ],
        cta: "Sign in",
        path: "/login",
    },
    TRAINING_CENTRE: {
        intro: "Your training centre account has been created. Before you can publish courses and see enrollments, our team checks your centre.",
        steps: [
            ["Upload your registration document", "It lets us approve your centre. Upload it from your dashboard."],
            ["Our team reviews your account", "You can sign in and set up your centre profile while you wait."],
            ["Publish courses", "Once approved, list your courses and manage enquiries and enrollments."],
        ],
        cta: "Sign in",
        path: "/login",
    },
};

const welcome = ({ fullName, email, role }) => {
    const copy = ROLE_WELCOME[role] || ROLE_WELCOME.JOBSEEKER;
    const { site } = urls();
    const name = firstName(fullName);
    const subject = "Welcome to Kaamdaar";
    const link = `${site}${copy.path}`;
    const body = [
        heading(`Welcome to Kaamdaar, ${esc(name)}`),
        paragraph(esc(copy.intro)),
        details([["Name", fullName], ["Email", email], ["Account type", formatRole(role)]]),
        steps(copy.steps, "What happens next"),
        button(link, copy.cta),
    ].join("");
    return {
        subject,
        html: renderEmail({ title: subject, preheader: copy.intro, body, footerNote: NOT_YOU }),
        text: `Hi ${name},

${copy.intro}

What happens next:
${copy.steps.map(([t, d], i) => `${i + 1}. ${t}: ${d}`).join("\n")}

${copy.cta}: ${link}

${NOT_YOU}`,
    };
};

// --- Password reset
const passwordResetCode = ({ otp, expiresInMinutes = 10 }) => {
    const subject = `${otp} is your Kaamdaar password reset code`;
    const note = "If you didn't ask to reset your password, ignore this email. Your password stays the same.";
    const body = [
        heading("Reset your password"),
        paragraph("Enter this code on the password reset page to choose a new password."),
        codeBox(otp),
        paragraph(`The code expires in <strong>${expiresInMinutes} minutes</strong> and works once. Never share it: Kaamdaar staff will never ask you for it.`, { muted: true }),
    ].join("");
    return {
        subject,
        html: renderEmail({ title: "Reset your password", preheader: `Your code expires in ${expiresInMinutes} minutes.`, body, footerNote: esc(note) }),
        text: `Your Kaamdaar password reset code is: ${otp}

It expires in ${expiresInMinutes} minutes and works once. Never share it.

${note}`,
    };
};

const passwordChanged = () => {
    const { site, support } = urls();
    const subject = "Your Kaamdaar password was changed";
    const when = new Date().toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kathmandu" });
    const help = support
        ? `If this wasn't you, reset your password now and write to <a href="mailto:${esc(support)}" style="color:${BRAND.danger};">${esc(support)}</a>.`
        : "If this wasn't you, reset your password now.";
    const body = [
        heading("Your password was changed"),
        paragraph(`The password for your Kaamdaar account was changed on <strong>${esc(when)}</strong> (Nepal time). For your safety, you've been signed out on all devices.`),
        callout(help, "danger"),
        button(`${site}/login`, "Sign in"),
    ].join("");
    return {
        subject,
        html: renderEmail({ title: subject, preheader: "You've been signed out on all devices.", body }),
        text: `The password for your Kaamdaar account was changed on ${when} (Nepal time). You've been signed out on all devices.

If this wasn't you, reset your password now${support ? ` and write to ${support}` : ""}.

Sign in: ${site}/login`,
    };
};

// --- Admin alerts
const adminNewUser = (user) => {
    const { cms } = urls();
    const role = formatRole(user?.role);
    const name = user?.fullName?.trim() || "New user";
    const subject = `New ${role.toLowerCase()} sign-up: ${name}`;
    const needsReview = user?.role === "EMPLOYER" || user?.role === "TRAINING_CENTRE";
    const body = [
        heading("New account registered"),
        paragraph(`<strong>${esc(name)}</strong> signed up as ${pill(role)}.`),
        details([
            ["Name", name],
            ["Email", user?.email ? { html: `<a href="mailto:${esc(user.email)}" style="color:${BRAND.primary};text-decoration:none;">${esc(user.email)}</a>` } : "Not given"],
            ["Phone", user?.phone || "Not given"],
            ["Company", user?.companyName],
            ["Training centre", user?.centreName],
            ["Registered", formatDate(user?.createdAt ? new Date(user.createdAt) : new Date())],
        ]),
        needsReview ? callout("This account needs your approval before it can post jobs or courses.", "warning") : "",
        button(`${cms}/users`, "Open users in the CMS"),
    ].join("");
    return {
        subject,
        html: renderEmail({ title: subject, preheader: `${name} signed up as ${role}.`, body, audience: "admin" }),
        text: `${name} signed up as ${role}.
Email: ${user?.email || "Not given"}
Phone: ${user?.phone || "Not given"}
${user?.companyName ? `Company: ${user.companyName}\n` : ""}${user?.centreName ? `Training centre: ${user.centreName}\n` : ""}${needsReview ? "\nThis account needs your approval.\n" : ""}
Users in the CMS: ${cms}/users`,
    };
};

const adminNewJob = ({ employerEmail, jobTitle, companyName, employerName }) => {
    const { cms } = urls();
    const subject = `Job waiting for approval: ${jobTitle}`;
    const body = [
        heading("A job is waiting for approval"),
        paragraph(`<strong>${esc(companyName || employerName || "An employer")}</strong> posted a new job. It stays hidden until you approve it.`),
        details([
            ["Job title", jobTitle],
            ["Company", companyName],
            ["Posted by", employerName],
            ["Employer email", employerEmail],
            ["Submitted", formatDate()],
        ]),
        button(`${cms}/job-management`, "Review in the CMS"),
    ].join("");
    return {
        subject,
        html: renderEmail({ title: subject, preheader: `${jobTitle} from ${companyName || employerName || "an employer"} needs review.`, body, audience: "admin" }),
        text: `A new job is waiting for approval.
Job title: ${jobTitle}
Company: ${companyName || "-"}
Posted by: ${employerName || "-"} (${employerEmail || "-"})

Review in the CMS: ${cms}/job-management`,
    };
};

// --- Employer job emails
const employerJobSubmitted = ({ jobTitle, companyName, employerName }) => {
    const { cms } = urls();
    const name = firstName(employerName, "there");
    const subject = `We received your job: ${jobTitle}`;
    const body = [
        heading("Your job is in review"),
        paragraph(`Hi ${esc(name)}, thanks for posting <strong>${esc(jobTitle)}</strong>. Our team checks every job before it goes live, to keep Kaamdaar safe for workers.`),
        details([["Job title", jobTitle], ["Company", companyName], ["Status", { html: pill("In review", "warning") }], ["Submitted", formatDate()]]),
        steps([
            ["We review the job", "We check the job details."],
            ["It goes live", "Once approved, job seekers can find it and apply. We'll email you."],
            ["Review applicants", "Applications appear in your dashboard."],
        ], "What happens next"),
        button(`${cms}/my-jobs`, "Go to my jobs"),
    ].join("");
    return {
        subject,
        html: renderEmail({ title: subject, preheader: "We'll email you as soon as it's approved.", body }),
        text: `Hi ${name},

Thanks for posting "${jobTitle}". Our team reviews every job before it goes live. We'll email you when it's approved.

Your jobs: ${cms}/my-jobs`,
    };
};

const employerJobReviewed = ({ status, jobTitle, companyName, employerName }) => {
    const { cms } = urls();
    const approved = String(status).toUpperCase() === "APPROVED";
    const name = firstName(employerName, "there");
    const subject = approved ? `Your job is live: ${jobTitle}` : `Your job needs changes: ${jobTitle}`;
    const body = approved
        ? [
            heading("Your job is live"),
            paragraph(`Hi ${esc(name)}, good news: <strong>${esc(jobTitle)}</strong> is approved and job seekers can now find it and apply.`),
            details([["Job title", jobTitle], ["Company", companyName], ["Status", { html: pill("Live", "success") }], ["Approved on", formatDate()]]),
            steps([
                ["Review applications", "Applicants and their CVs appear in your dashboard."],
                ["Shortlist candidates", "Update each application's status as you review it."],
            ], "Next steps"),
            button(`${cms}/received-applications`, "View applications"),
        ].join("")
        : [
            heading("Your job wasn't approved"),
            paragraph(`Hi ${esc(name)}, we reviewed <strong>${esc(jobTitle)}</strong> and couldn't publish it as it is. This usually means some details are missing or don't meet our job posting rules.`),
            details([["Job title", jobTitle], ["Company", companyName], ["Status", { html: pill("Not approved", "danger") }], ["Reviewed on", formatDate()]]),
            callout("Check that the job has a clear description, the salary, the location and the company's real details. Then edit the job and submit it again from your dashboard.", "warning"),
            button(`${cms}/my-jobs`, "Edit my job"),
        ].join("");
    const text = approved
        ? `Hi ${name},\n\n"${jobTitle}" is approved and live. Job seekers can now find it and apply.\n\nView applications: ${cms}/received-applications`
        : `Hi ${name},\n\nWe couldn't approve "${jobTitle}" as it is. Check that it has a clear description, the salary, the location and the company's real details, then edit and resubmit it.\n\nYour jobs: ${cms}/my-jobs`;
    return {
        subject,
        html: renderEmail({ title: subject, preheader: approved ? "Job seekers can now apply." : "Edit the job and submit it again.", body }),
        text,
    };
};

module.exports = {
    emailVerification, welcome, passwordResetCode, passwordChanged,
    adminNewUser, adminNewJob, employerJobSubmitted, employerJobReviewed,
};
