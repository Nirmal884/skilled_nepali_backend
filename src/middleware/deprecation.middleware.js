// Marks a v1 route as replaced by a v2 one. The route keeps working; responses carry
// standard headers so clients can find the successor, and each route is logged once
// so you can tell when old callers have gone and the v1 route can be removed.
// Headers: RFC 9745 (Deprecation) and RFC 8288 (Link rel="successor-version").
const warned = new Set();

// `successor` is the v2 path, optionally followed by its method: '/api/v2/skills/:id (DELETE)'.
const deprecated = (successor) => (req, res, next) => {
    const successorPath = successor.split(' (')[0];
    res.set('Deprecation', 'true');
    res.set('Link', `<${successorPath}>; rel="successor-version"`);
    const key = `${req.method} ${req.baseUrl}${req.route?.path || req.path}`;
    if (!warned.has(key)) {
        warned.add(key);
        console.warn(`[deprecated] ${key} was called; use ${successor} instead`);
    }
    next();
};

module.exports = { deprecated };
