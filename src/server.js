const process = require('node:process');
process.loadEnvFile('.env');

const { getAccessSecret } = require('./config/jwt');
getAccessSecret(); // fail fast if the JWT secret is missing

const { httpServer } = require('./app');
const { initSchedulers } = require('./utils/scheduler');

const port = process.env.PORT;

httpServer.listen(port, () => {
    initSchedulers();
    console.log(`Server running on port ${port}🦄`)
})