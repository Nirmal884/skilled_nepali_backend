// Building blocks for Kaamdaar emails.
//
// Email clients ignore most CSS, so everything here is tables and inline styles.
// Every value that comes from a user (names, job titles, emails) must go through `esc()`.

const BRAND = {
    name: "Kaamdaar",
    primary: "#1476bc",
    primaryDark: "#0d588e",
    primarySoft: "#e8f2fa",
    text: "#0f172a",
    body: "#334155",
    muted: "#64748b",
    faint: "#94a3b8",
    line: "#e2e8f0",
    page: "#f1f5f9",
    panel: "#f8fafc",
    success: "#047857",
    successSoft: "#ecfdf5",
    danger: "#b91c1c",
    dangerSoft: "#fef2f2",
    warning: "#b45309",
    warningSoft: "#fffbeb",
};

const FONT = "'Poppins', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const trimSlash = (url) => String(url || "").replace(/\/+$/, "");

const urls = () => {
    const site = trimSlash(process.env.CLIENT_URL || process.env.FRONTEND_URL || "https://kaamdaar.owlstip.com");
    const cms = trimSlash(process.env.CMS_URL || process.env.ADMIN_URL || "https://cms.kaamdaar.owlstip.com");
    return {
        site,
        cms,
        // The blue wordmark on a transparent background, served by the web site.
        logo: process.env.EMAIL_LOGO_URL || `${site}/kamdaar_f.png`,
        support: process.env.SUPPORT_EMAIL || process.env.EMAIL_USER || "",
    };
};

const esc = (value) =>
    String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

const formatRole = (role) =>
    role ? String(role).replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : "Member";

const formatDate = (date = new Date()) =>
    date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

// --- Blocks. Each returns an HTML string for the email body.

const heading = (text) =>
    `<h1 style="margin:0 0 12px;font-family:${FONT};font-size:22px;line-height:1.35;font-weight:700;color:${BRAND.text};">${text}</h1>`;

const paragraph = (html, { muted = false, small = false, center = false } = {}) =>
    `<p style="margin:0 0 16px;font-family:${FONT};font-size:${small ? 13 : 15}px;line-height:1.65;color:${muted ? BRAND.muted : BRAND.body};${center ? "text-align:center;" : ""}">${html}</p>`;

// A "bulletproof" button: the table cell carries the colour, so it shows even where links lose styles.
const button = (href, label) => `
<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;">
  <tr>
    <td align="center" bgcolor="${BRAND.primary}" style="border-radius:8px;">
      <a href="${esc(href)}" target="_blank" style="display:inline-block;padding:14px 32px;font-family:${FONT};font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:8px;">${esc(label)}</a>
    </td>
  </tr>
</table>`;

// For when the button does not work: the raw link, breakable on narrow screens.
const linkFallback = (href) =>
    paragraph(
        `If the button doesn't work, copy this link into your browser:<br><a href="${esc(href)}" style="color:${BRAND.primary};word-break:break-all;">${esc(href)}</a>`,
        { muted: true, small: true }
    );

// Label/value rows in a soft panel. Values are escaped unless passed as { html }.
const details = (rows, title) => {
    const cells = rows
        .filter(([, value]) => value !== undefined && value !== null && value !== "")
        .map(([label, value], i) => {
            const pad = i === 0 ? "0 0 8px" : "8px 0";
            const shown = typeof value === "object" && value.html ? value.html : esc(value);
            return `<tr>
  <td style="padding:${pad};font-family:${FONT};font-size:13px;color:${BRAND.muted};vertical-align:top;width:40%;">${esc(label)}</td>
  <td style="padding:${pad};font-family:${FONT};font-size:14px;font-weight:600;color:${BRAND.text};text-align:right;vertical-align:top;word-break:break-word;">${shown}</td>
</tr>`;
        })
        .join("");
    const head = title
        ? `<tr><td colspan="2" style="padding:0 0 12px;font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${BRAND.muted};">${esc(title)}</td></tr>`
        : "";
    return `
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:${BRAND.panel};border:1px solid ${BRAND.line};border-radius:10px;">
  <tr><td style="padding:18px 20px;">
    <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">${head}${cells}</table>
  </td></tr>
</table>`;
};

const TONES = {
    info: [BRAND.primarySoft, BRAND.primary, BRAND.primaryDark],
    success: [BRAND.successSoft, BRAND.success, BRAND.success],
    danger: [BRAND.dangerSoft, BRAND.danger, BRAND.danger],
    warning: [BRAND.warningSoft, BRAND.warning, BRAND.warning],
};

// A tinted note with a faint border in the same colour.
const callout = (html, tone = "info") => {
    const [bg, edge, text] = TONES[tone] || TONES.info;
    return `
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
  <tr><td style="background:${bg};border:1px solid ${edge}33;border-radius:8px;padding:14px 16px;font-family:${FONT};font-size:14px;line-height:1.6;color:${text};">${html}</td></tr>
</table>`;
};

// Small coloured label, e.g. a status.
const pill = (text, tone = "info") => {
    const [bg, , color] = TONES[tone] || TONES.info;
    return `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${bg};color:${color};font-size:12px;font-weight:600;">${esc(text)}</span>`;
};

// Numbered steps: [[title, text], ...]. Both are escaped.
const steps = (items, title) => {
    const rows = items
        .map(([name, text], i) => `<tr>
  <td width="32" style="padding:0 12px 14px 0;vertical-align:top;">
    <div style="width:26px;height:26px;line-height:26px;border-radius:50%;background:${BRAND.primarySoft};color:${BRAND.primary};font-family:${FONT};font-size:13px;font-weight:700;text-align:center;">${i + 1}</div>
  </td>
  <td style="padding:2px 0 14px;font-family:${FONT};font-size:14px;line-height:1.55;color:${BRAND.body};vertical-align:top;"><strong style="color:${BRAND.text};">${esc(name)}</strong><br>${esc(text)}</td>
</tr>`)
        .join("");
    const head = title
        ? `<p style="margin:0 0 14px;font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${BRAND.muted};">${esc(title)}</p>`
        : "";
    return `${head}<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:0 0 12px;">${rows}</table>`;
};

// A one-time code, large and spaced for easy reading and copying.
const codeBox = (code) => `
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;">
  <tr><td align="center" style="background:${BRAND.primarySoft};border:1px dashed ${BRAND.primary};border-radius:10px;padding:20px;">
    <span style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:10px;color:${BRAND.primaryDark};">${esc(code)}</span>
  </td></tr>
</table>`;

const divider = () =>
    `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0"><tr><td style="padding:8px 0 20px;"><div style="border-top:1px solid ${BRAND.line};font-size:0;line-height:0;">&nbsp;</div></td></tr></table>`;

/**
 * The full email: logo header, white card, footer.
 *   preheader  the grey preview line shown in the inbox list
 *   body       HTML built from the blocks above
 *   footerNote why the person got this email (shown small, above the footer)
 *   audience   'member' (default) or 'admin': admin alerts get a plain internal footer
 */
const renderEmail = ({ title, preheader = "", body, footerNote = "", audience = "member" }) => {
    const { site, logo, support } = urls();
    const year = new Date().getFullYear();
    const supportLine = support
        ? `Questions? Write to <a href="mailto:${esc(support)}" style="color:${BRAND.muted};text-decoration:underline;">${esc(support)}</a>.`
        : "";
    const footer = audience === "admin"
        ? `Internal notification from the ${BRAND.name} platform.`
        : `${BRAND.name} connects skilled Nepali workers with employers and training centres.<br>${supportLine}`;

    return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(title)}</title>
<style>
  @media only screen and (max-width: 480px) {
    .kd-card { padding: 28px 20px 12px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${BRAND.page};-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${BRAND.page};">${esc(preheader)}&#847; &zwnj;&nbsp;&#847; &zwnj;&nbsp;&#847; &zwnj;&nbsp;</div>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="background:${BRAND.page};">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="max-width:600px;">
      <tr><td align="center" style="padding:0 0 20px;">
        <a href="${esc(site)}" target="_blank" style="text-decoration:none;">
          <img src="${esc(logo)}" width="168" alt="${BRAND.name}" style="display:block;width:168px;max-width:168px;height:auto;border:0;font-family:${FONT};font-size:24px;font-weight:700;color:${BRAND.primary};">
        </a>
      </td></tr>
      <tr><td class="kd-card" style="background:#ffffff;border:1px solid ${BRAND.line};border-radius:12px;padding:36px 36px 20px;">
        ${body}
      </td></tr>
      ${footerNote ? `<tr><td style="padding:20px 24px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${BRAND.faint};text-align:center;">${footerNote}</td></tr>` : ""}
      <tr><td style="padding:16px 24px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${BRAND.muted};text-align:center;">
        ${footer}<br>
        &copy; ${year} ${BRAND.name} &middot; <a href="${esc(site)}" target="_blank" style="color:${BRAND.muted};text-decoration:underline;">${esc(site.replace(/^https?:\/\//, ""))}</a>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
};

module.exports = {
    BRAND, urls, esc, formatRole, formatDate,
    heading, paragraph, button, linkFallback, details, callout, pill, steps, codeBox, divider,
    renderEmail,
};
