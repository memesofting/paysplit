import {prisma} from "./db.js";

async function testDatabaseConnection() {
  try {
    await prisma.$connect();

    console.log("Successfully connected to PostgreSQL!");

    const result = await prisma.$queryRaw`SELECT NOW()`;

    console.log("Database response:", result);
  } catch (error) {
    console.error("Database connection failed:", error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

testDatabaseConnection();
