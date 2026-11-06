const { PrismaClient } = require("@prisma/client");
// One shared client for the whole app.
module.exports = new PrismaClient();
