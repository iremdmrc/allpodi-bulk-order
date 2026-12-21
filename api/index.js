// Vercel serverless entry. Re-exports the Express app from backend/server.js,
// so the API runs on the same domain as the frontend. server.js only calls
// listen() when started directly (node server.js), never when imported here.
module.exports = require("../backend/server.js");
