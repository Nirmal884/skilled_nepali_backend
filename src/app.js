const express = require('express')
const cors = require('cors')
const http = require('http');
const cookieParser = require('cookie-parser')
const { attachSocket } = require('./socket')
const apiRoutes = require('./routes/v1')
const webhookRoutes = require('./routes/webhooks')

// Sites allowed to call the API and open a socket with cookies.
const ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://localhost:5173",
    "https://cms.kaamdaar.owlstip.com",
    "https://kaamdaar.owlstip.com"
];

const app = express();
const httpServer = http.createServer(app);

app.set('trust proxy', 1);

app.use(cors({ origin: ALLOWED_ORIGINS, credentials: true }))

// Webhooks need the raw body to check the signature, so they go before express.json().
app.use(
    '/api/v1/webhooks',
    express.raw({ type: 'application/json' }),
    webhookRoutes
);

app.use(express.json())
app.use(cookieParser())

app.use('/api/v1', apiRoutes)

app.get("/", (req, res) => {
    res.json({
        message: "Welcome to skilled nepali backend api"
    })
})

app.get("/health", (req, res) => {
    res.status(200).json({
        status: "OK", message: "Server running..."
    })
})

const io = attachSocket(httpServer, ALLOWED_ORIGINS);

module.exports = { app, httpServer, io };
